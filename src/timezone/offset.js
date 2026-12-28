// UTC offset of a timezone at an instant, with its cache and the Hermes fallback.

const { WHOLE_MINUTE_OFFSETS_FROM, DAY_MS, HOUR_MS, MAX_DATE_MS } = require('../core/numbers');
const { boundedSet } = require('../core/bounded-set');
const { daysFromCivil } = require('../calendar/fields');
const { timezone_cache, long_timezone_cache, fallback_formatters, timezone_check_cache, systemTimezone, dateTimezone } = require('../../constants');

/**
 * Enhanced timezone offset calculation with DST support
 *
 * @param {string} timezone - IANA timezone identifier
 * @param {Date} date - Date for which to calculate offset (defaults to current date)
 * @returns {number} - Offset in milliseconds
 */
function getTimezoneOffset(timezone, date = new Date()) {
	// Validate timezone first (outside try-catch for proper error handling)
	checkTimezone(timezone);
	const ms = date.getTime();
	if (Number.isNaN(ms)) {
		throw new Error('Invalid Date');
	}
	return zoneOffsetMs(timezone, ms);
}

// Offsets are looked up in blocks of four days. No two changes of an offset are that close in any timezone
// (the closest are 6.96 days apart: Recife had summer time for one week in October 2000; a test checks
// this), so a block has one offset when it is the same at both ends, and else exactly one change.
const BLOCK_MS = 4 * DAY_MS;

/**
 * Offset (ms) of an already validated `timezone` at instant `ms` — the cached core of getTimezoneOffset,
 * used directly by the internal arithmetic (no validation).
 *
 * Intl is asked for the ends of a block when an instant in it is first asked for, and neighbouring blocks
 * share an end: at most one call for four days.
 *
 * @param {string} timezone
 * @param {number} ms
 * @returns {number} NaN for NaN
 */
function zoneOffsetMs(timezone, ms) {
	// Per-zone record, stored in timezone_cache under the zone name so that clearing timezone_cache
	// resets everything. blocks: number of a block -> its offset, or { at, before, after } around its
	// change; edges: number of a block -> the offset at its start, until the blocks on both sides are known.
	let zone = timezone_cache.get(timezone);
	if (zone === undefined) {
		zone = { blocks: new Map(), edges: new Map() };
		boundedTimezoneCacheSet(timezone, zone);
	}
	const number = Math.floor(ms / BLOCK_MS);
	let block = zone.blocks.get(number);
	if (block === undefined) {
		if (Number.isNaN(ms)) {
			return Number.NaN;
		}
		block = readBlock(timezone, zone, number);
		countZoneOffsetEntry();
		zone.blocks.set(number, block);
	}
	if (typeof block === 'number') {
		return block;
	}
	return ms < block.at ? block.before : block.after;
}

/**
 * @param {string} timezone
 * @param {{edges: Map<number, number>}} zone
 * @param {number} number - of the block
 * @returns {number|{at: number, before: number, after: number}} its offset, or its change
 */
function readBlock(timezone, zone, number) {
	const before = edgeOffset(timezone, zone, number);
	const after = edgeOffset(timezone, zone, number + 1);
	if (before === after) {
		return before;
	}
	// The change, which is at a full second: the first instant with the offset of the end
	let lo = (number * BLOCK_MS) / 1000;
	let hi = lo + BLOCK_MS / 1000;
	while (hi - lo > 1) {
		const middle = Math.floor((lo + hi) / 2);
		if (instantOffset(timezone, middle * 1000) === before) {
			lo = middle;
		} else {
			hi = middle;
		}
	}
	return { at: hi * 1000, before, after };
}

function edgeOffset(timezone, zone, number) {
	const known = zone.edges.get(number);
	if (known !== undefined) {
		// It was kept for this block, the one on the other side: nobody will ask for it again
		zone.edges.delete(number);
		zone_offset_entries--;
		return known;
	}
	const offset = instantOffset(timezone, number * BLOCK_MS);
	countZoneOffsetEntry();
	zone.edges.set(number, offset);
	return offset;
}

// Intl throws beyond the range of Date, where the first and the last block, and wall clocks and probes next
// to its ends, can lie: the offset at the end applies.
function instantOffset(timezone, ms) {
	return exactTimezoneOffset(timezone, new Date(Math.max(-MAX_DATE_MS, Math.min(MAX_DATE_MS, ms))));
}

// Entries held by the per-zone records (blocks and edges, all zones together), at most about 4 MB. The two years
// of prepare() take 187: every timezone (420, or 600 with their other names) fits in.
const ZONE_OFFSET_ENTRY_LIMIT = 120000;
let zone_offset_entries = 0;

/**
 * Counts one new per-zone entry. When the limit is passed, the timezones with the most entries are forgotten
 * until a quarter is free: one that is asked for in every century does not cost the others theirs.
 */
function countZoneOffsetEntry() {
	if (++zone_offset_entries <= ZONE_OFFSET_ENTRY_LIMIT) {
		return;
	}
	const sizes = Array.from(timezone_cache, ([timezone, { blocks, edges }]) => ({ timezone, size: blocks.size + edges.size }));
	// (counted anew: entries of a record that was forgotten while it was used are in no record)
	zone_offset_entries = sizes.reduce((sum, { size }) => sum + size, 1);
	sizes.sort((a, b) => b.size - a.size);
	for (const { timezone, size } of sizes) {
		if (zone_offset_entries <= ZONE_OFFSET_ENTRY_LIMIT * 0.75) {
			break;
		}
		timezone_cache.delete(timezone);
		zone_offset_entries -= size;
	}
}

/**
 * Bounded write to timezone_cache (cleared wholesale above 10,000 entries).
 *
 * @param {string} key
 * @param {*} value
 */
function boundedTimezoneCacheSet(key, value) {
	if (timezone_cache.size > 10000) {
		timezone_cache.clear();
	}
	timezone_cache.set(key, value);
}

const OFFSET_REGEX = /^([+-])(\d{1,2})(?::(\d{2}))?(?::(\d{2}))?$/;

/**
 * Offset of `timezone` at exactly `date` from Intl (longOffset), with the Hermes fallback.
 *
 * @param {string} timezone
 * @param {Date} date
 * @returns {number}
 */
function exactTimezoneOffset(timezone, date) {
	let formatter = long_timezone_cache.get(timezone);
	if (formatter === undefined) {
		try {
			formatter = new Intl.DateTimeFormat('en-US', {
				timeZone: timezone,
				timeZoneName: 'longOffset',
				weekday: 'narrow', // instead of the date Intl would add: the shortest text is the fastest
			});
		} catch {
			formatter = null; // longOffset is not supported: do not ask again
		}
		boundedSet(long_timezone_cache, timezone, formatter);
	}
	if (formatter === null) {
		return getTimezoneOffsetFallback(timezone, date);
	}
	try {
		const { format } = formatter; // an accessor that returns a bound function
		if (typeof format === 'function') {
			// "M, GMT-04:00": four times faster than formatToParts
			const text = format(date);
			const match = OFFSET_REGEX.exec(text.slice(text.lastIndexOf('GMT') + 3));
			if (match !== null) {
				// Historical local mean time carries seconds ("GMT+01:55:52"); they are part of the offset.
				const seconds = +match[2] * 3600 + (+match[3] || 0) * 60 + (+match[4] || 0);
				return (match[1] === '-' ? -seconds : seconds) * 1000;
			}
		}
		const parts = formatter.formatToParts(date);
		const offsetPart = parts.find((part) => part.type === 'timeZoneName');

		if (!offsetPart) {
			throw new Error('Could not determine timezone offset');
		}

		let offsetStr = offsetPart.value.replace('GMT', '');

		// Handle Hermes/React Native where GMT offset is split into multiple parts
		// e.g., [timeZoneName: "GMT"], [literal: "+"], [literal: "03"], [literal: ":"], [timeZoneName: "00"]
		if (offsetStr === '') {
			// Try to reconstruct offset from split parts
			let reconstructed = '';
			for (const part of parts.slice(parts.indexOf(offsetPart) + 1)) {
				const isNumber = /^\d+$/.test(part.value);
				// Stop at another name of a timezone
				if (part.type === 'timeZoneName' && !isNumber) {
					break;
				}
				// Collect literals (+, -, :, digits) and numeric timeZoneName parts
				if (part.type === 'literal' || part.type === 'timeZoneName') {
					reconstructed += part.value;
				}
			}
			offsetStr = reconstructed;
		}

		// If still empty or invalid, fallback
		if (offsetStr === '') {
			throw new Error('Invalid offset parsing - falling back');
		}

		const isNegative = offsetStr.startsWith('-');
		const timeStr = offsetStr.replace(/[+-]/, '');
		// Historical local mean time carries seconds ("GMT+01:55:52"); they are part of the offset.
		const [hours, minutes = 0, seconds = 0] = timeStr.split(':').map(Number);

		const totalSeconds = hours * 3600 + minutes * 60 + seconds;

		// Check for NaN (Hermes splits timeZoneName into multiple parts)
		if (Number.isNaN(totalSeconds)) {
			throw new Error('Invalid offset parsing - falling back');
		}

		// For timezone conversion, we need the offset from UTC to the target timezone
		// GMT-05:00 means the timezone is 5 hours behind UTC, so offset should be -5
		// GMT+08:00 means the timezone is 8 hours ahead of UTC, so offset should be +8
		const offsetMs = (isNegative ? -totalSeconds : totalSeconds) * 1000;

		return offsetMs;
	} catch {
		// Fallback: Use date comparison method (Hermes/React Native compatible)
		return getTimezoneOffsetFallback(timezone, date);
	}
}

const YEAR_1000_MS = Date.UTC(1000, 0, 1);

/**
 * Fallback method for timezone offset calculation
 * Used when longOffset is not supported (e.g., React Native Hermes)
 *
 * @param {string} timezone - IANA timezone identifier
 * @param {Date} date - Date for which to calculate offset
 * @returns {number} - Offset in milliseconds
 */
function getTimezoneOffsetFallback(timezone, date) {
	// Every zone is on its constant local mean time before the 1800s: earlier instants are read at
	// year 1000, where the year Intl prints needs no era and Date.UTC() takes it literally (it maps
	// years 0-99 to 1900-1999).
	if (date.getTime() < YEAR_1000_MS) {
		date = new Date(YEAR_1000_MS);
	}
	try {
		let formatter = fallback_formatters.get(timezone);
		if (formatter === undefined) {
			formatter = new Intl.DateTimeFormat('en-CA', {
				timeZone: timezone,
				year: 'numeric',
				month: '2-digit',
				day: '2-digit',
				hour: '2-digit',
				minute: '2-digit',
				second: '2-digit',
				hour12: false,
			});
			boundedSet(fallback_formatters, timezone, formatter);
		}

		const parts = formatter.formatToParts(date);
		const p = {};
		for (const part of parts) {
			p[part.type] = part.value;
		}

		// Engines that resolve hour12:false to the h24 cycle render midnight as "24" on the SAME
		// calendar day (CLDR "k" pattern), so it is hour 0 of that day. Adding a day here would skew the
		// offset by +24h.
		let hour = parseInt(p.hour, 10);
		if (hour === 24) {
			hour = 0;
		}

		const tzTimeAsUtc = Date.UTC(
			parseInt(p.year, 10),
			parseInt(p.month, 10) - 1,
			parseInt(p.day, 10),
			hour,
			parseInt(p.minute, 10),
			parseInt(p.second, 10),
		);

		// Add milliseconds from original date (formatter doesn't include ms)
		return tzTimeAsUtc - (date.getTime() - date.getMilliseconds());
	} catch {
		throw new Error(`Invalid timezone: ${timezone}`);
	}
}

/**
 * Check if timezone is valid
 *
 * @param {string} timezone - IANA timezone identifier
 * @returns {boolean}
 */
function checkTimezone(timezone) {
	// Intl treats an undefined timeZone as "use the default zone", so non-strings must be
	// rejected explicitly or setTimezone(undefined)/tz(undefined) would silently pass.
	if (typeof timezone !== 'string' || timezone === '') {
		throw new Error(`Invalid timezone: ${timezone}`);
	}
	try {
		if (timezone_check_cache.has(timezone)) {
			return true;
		}
		// Test if timezone is valid by trying to format a date
		new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date());
		boundedSet(timezone_check_cache, timezone, true);
		return true;
	} catch {
		throw new Error(`Invalid timezone: ${timezone}`);
	}
}

/**
 * UTC offset (ms) of `timezone` at instant `ms`. The system zone (and an unset zone) use the
 * native Date offset — identical to Intl there, without a call of it — and UTC is 0.
 *
 * @param {string|undefined} timezone
 * @param {number} ms
 * @returns {number}
 */
function offsetAt(timezone, ms) {
	if (isUtcZone(timezone)) {
		return 0;
	}
	// Internal callers only pass zones validated by tz()/config()/setTimezone().
	const zone = timezone || systemTimezone;
	return zone === dateTimezone ? systemOffsetAt(ms) : zoneOffsetMs(zone, ms);
}

// Names of the zero-offset zone; when the system zone is one of them, local time is UTC.
const UTC_ZONE_NAMES = new Set([
	'UTC',
	'Etc/UTC',
	'Etc/UCT',
	'UCT',
	'Etc/Universal',
	'Universal',
	'Etc/Zulu',
	'Zulu',
	'Etc/GMT',
	'GMT',
	'Etc/GMT0',
	'GMT0',
	'Etc/GMT+0',
	'GMT+0',
	'Etc/GMT-0',
	'GMT-0',
	'Etc/Greenwich',
	'Greenwich',
]);
const SYSTEM_IS_UTC = UTC_ZONE_NAMES.has(systemTimezone);

/**
 * Whether `timezone` (undefined = system) has a constant zero offset, so wall clock = UTC.
 *
 * @param {string|undefined} timezone
 * @returns {boolean}
 */
function isUtcZone(timezone) {
	return timezone ? UTC_ZONE_NAMES.has(timezone) : SYSTEM_IS_UTC;
}

/**
 * UTC offset (ms) of the system timezone at instant `ms`. Date#getTimezoneOffset truncates
 * historical local-mean-time offsets to whole minutes (Istanbul 1869: +01:55:52 reads as 115
 * minutes) while the local field getters use the exact offset, so before 1973 the offset is
 * derived from the fields to stay consistent with them.
 *
 * @param {number} ms
 * @returns {number}
 */
function systemOffsetAt(ms) {
	if (ms > MAX_DATE_MS || ms < -MAX_DATE_MS) {
		// a wall clock or a probe next to the ends of the range of Date: the offset at the end applies
		return systemOffsetAt(ms > 0 ? MAX_DATE_MS : -MAX_DATE_MS);
	}
	const d = new Date(ms);
	if (!(ms < WHOLE_MINUTE_OFFSETS_FROM)) {
		return -d.getTimezoneOffset() * 60000;
	}
	// (by arithmetic: at the start of the range of Date, these fields read as UTC are beyond it)
	const time = d.getHours() * HOUR_MS + d.getMinutes() * 60000 + d.getSeconds() * 1000 + d.getMilliseconds();
	return daysFromCivil(d.getFullYear(), d.getMonth(), d.getDate()) * DAY_MS + time - ms;
}

/**
 * Whether calendar arithmetic in `timezone` can use the local-time methods of Date directly.
 *
 * @param {string|undefined} timezone
 * @returns {boolean}
 */
function isSystemZone(timezone) {
	// A UTC system zone takes the generic path instead: its conversions are the identity there,
	// cheaper than the engine's local-time resolution.
	return (timezone || systemTimezone) === dateTimezone && !isUtcZone(timezone);
}

module.exports = { BLOCK_MS, getTimezoneOffset, zoneOffsetMs, checkTimezone, offsetAt, isUtcZone, systemOffsetAt, isSystemZone };
