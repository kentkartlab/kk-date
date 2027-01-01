// UTC offset of a timezone at an instant, with its cache and the Hermes fallback.

const { presentDate } = require('../core/now');
const { WHOLE_MINUTE_OFFSETS_FROM, DAY_MS, HOUR_MS, MINUTE_MS, CYCLE_MS, MAX_DATE_MS } = require('../core/numbers');
const { boundedSet, TIMEZONE_CACHE_LIMIT } = require('../core/bounded-set');
const { intl, askIntl, dateTimeFormat, instantForIntl, noteIntl, mapOfAnswers, onIntlForgotten } = require('../core/intl');
const { shown } = require('../core/errors');
const { daysFromCivil } = require('../calendar/fields');
const { system, UTC_ZONE_NAMES, noteDate, followSystemTimezone } = require('./system');
const { timezone_cache, long_timezone_cache, fallback_formatters, timezone_check_cache } = require('../../constants');

/**
 * Enhanced timezone offset calculation with DST support
 *
 * @param {string} timezone - IANA timezone identifier
 * @param {Date} date - Date for which to calculate offset (defaults to current date)
 * @returns {number} - Offset in milliseconds
 */
function getTimezoneOffset(timezone, date = presentDate()) {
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
		zoneOffsetEntries--;
		return known;
	}
	const offset = instantOffset(timezone, number * BLOCK_MS);
	countZoneOffsetEntry();
	zone.edges.set(number, offset);
	return offset;
}

// Intl throws beyond the range of Date, where the first and the last block, and wall clocks and probes next
// to its ends, can lie: the offset at the end applies. (It gets the number: a Date can be one of a test, which has another time)
function instantOffset(timezone, ms) {
	return exactTimezoneOffset(timezone, instantForIntl(Math.max(-MAX_DATE_MS, Math.min(MAX_DATE_MS, ms))));
}

// Entries held by the per-zone records (blocks and edges, all zones together), at most about 4 MB. The two years
// of prepare() take 187: every timezone (420, or 600 with their other names) fits in.
const ZONE_OFFSET_ENTRY_LIMIT = 120000;
let zoneOffsetEntries = 0;

/**
 * Counts one new per-zone entry. When the limit is passed, the timezones with the most entries are forgotten
 * until a quarter is free: one that is asked for in every century does not cost the others theirs.
 */
function countZoneOffsetEntry() {
	if (++zoneOffsetEntries <= ZONE_OFFSET_ENTRY_LIMIT) {
		return;
	}
	const sizes = [...timezone_cache].map(([timezone, { blocks, edges }]) => ({ timezone, size: blocks.size + edges.size }));
	// (counted anew: entries of a record that was forgotten while it was used are in no record)
	zoneOffsetEntries = sizes.reduce((sum, { size }) => sum + size, 1);
	sizes.sort((a, b) => b.size - a.size);
	for (const { timezone, size } of sizes) {
		if (zoneOffsetEntries <= ZONE_OFFSET_ENTRY_LIMIT * 0.75) {
			break;
		}
		timezone_cache.delete(timezone);
		zoneOffsetEntries -= size;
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

// How the timezones that exist were spelt first, by their id in small letters. (As many as there are, so it has no limit of its own)
const firstSpellings = mapOfAnswers();

/**
 * Intl reads "europe/BERLIN", too. One formatter for each spelling would be thousands for a server that takes the timezone of its visitors, and
 * V8 does not see how large they are: the process grew until it was ended.
 *
 * @param {string} timezone
 * @returns {string} the spelling the formatters of this timezone are kept for
 */
const firstSpelling = (timezone) => (hasKelvinSign(timezone) ? timezone : (firstSpellings.get(timezone.toLowerCase()) ?? timezone));

// (it is a k in small letters, but not for Intl)
const hasKelvinSign = (timezone) => timezone.includes('\u212a');

// Whether the engine does, undefined until it is asked
let hasLongOffset;
onIntlForgotten(() => {
	hasLongOffset = undefined;
});

function knowsLongOffset() {
	hasLongOffset = hasLongOffset ?? askIntl((timeZoneName) => dateTimeFormat('en-US', { timeZoneName }), 'longOffset', undefined) !== null;
	return hasLongOffset;
}

/**
 * @param {string} timezone
 * @returns {Intl.DateTimeFormat|null} null when the engine has no longOffset
 */
function longOffsetFormatter(timezone) {
	let formatter = long_timezone_cache.get(timezone);
	if (formatter === undefined) {
		const first = firstSpelling(timezone);
		if (first !== timezone) {
			return longOffsetFormatter(first);
		}
		if (!knowsLongOffset()) {
			return null;
		}
		try {
			// (the narrow weekday instead of the date Intl would add: the shortest text is the fastest)
			formatter = dateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'longOffset', weekday: 'narrow' });
		} catch {
			return null; // (the fallback says what is wrong with it)
		}
		boundedSet(long_timezone_cache, timezone, formatter, TIMEZONE_CACHE_LIMIT);
	}
	return formatter;
}

/**
 * The name the engine has for a timezone, in small letters. Intl also takes short names the IANA database does not have: "NST" is "pacific/auckland".
 *
 * @param {string} timezone - valid, in any spelling
 * @returns {string}
 */
function engineName(timezone) {
	noteIntl(); // (a test often replaces resolvedOptions())
	return (longOffsetFormatter(timezone)?.resolvedOptions().timeZone ?? timezone).toLowerCase();
}

/**
 * The offset in the parts of a date, for Hermes: "GMT" is a part of its own there, e.g. [timeZoneName: "GMT"], [literal: "+"],
 * [literal: "03"], [literal: ":"], [timeZoneName: "00"].
 *
 * @param {Array<{type: string, value: string}>} parts
 * @returns {string} "+03:00"; '' when there is none
 */
function offsetInParts(parts) {
	const first = parts.findIndex((part) => part.type === 'timeZoneName');
	if (first === -1) {
		return '';
	}
	const own = parts[first].value.replace('GMT', '');
	if (own !== '') {
		return own;
	}
	let text = '';
	for (const { type, value } of parts.slice(first + 1)) {
		// Stop at another name of a timezone
		if (type === 'timeZoneName' && !/^\d+$/.test(value)) {
			break;
		}
		// Collect literals (+, -, :, digits) and numeric timeZoneName parts
		if (type === 'literal' || type === 'timeZoneName') {
			text += value;
		}
	}
	return text;
}

/**
 * @param {string} text - "+03:00", "-3", "+01:55:52"
 * @returns {number} in milliseconds, NaN for another text
 */
function offsetOfText(text) {
	// Historical local mean time carries seconds ("GMT+01:55:52"); they are part of the offset.
	const [hours, minutes = 0, seconds = 0] = text === '' ? [Number.NaN] : text.replace(/[+-]/, '').split(':').map(Number);
	const total = (hours * 3600 + minutes * 60 + seconds) * 1000;
	return text.startsWith('-') ? -total : total;
}

/**
 * Offset of `timezone` at exactly `ms` from Intl (longOffset), with the Hermes fallback.
 *
 * @param {string} timezone
 * @param {number} ms
 * @returns {number} in milliseconds: -5 hours for "GMT-05:00", which is behind UTC
 */
function exactTimezoneOffset(timezone, ms) {
	const formatter = longOffsetFormatter(timezone);
	if (formatter === null) {
		return getTimezoneOffsetFallback(timezone, ms);
	}
	try {
		const { format } = formatter; // an accessor that returns a bound function
		if (typeof format === 'function') {
			// "M, GMT-04:00": four times faster than formatToParts
			const text = format(ms);
			const match = OFFSET_REGEX.exec(text.slice(text.lastIndexOf('GMT') + 3));
			if (match !== null) {
				// (with the seconds of local mean time, see offsetOfText())
				const seconds = +match[2] * 3600 + (+match[3] || 0) * 60 + (+match[4] || 0);
				return (match[1] === '-' ? -seconds : seconds) * 1000;
			}
		}
		const offset = offsetOfText(offsetInParts(formatter.formatToParts(ms)));
		if (!Number.isNaN(offset)) {
			return offset;
		}
	} catch {
		// (no parts either)
	}
	// Fallback: Use date comparison method (Hermes/React Native compatible)
	return getTimezoneOffsetFallback(timezone, ms);
}

const YEAR_1600_MS = Date.UTC(1600, 0, 1);

/**
 * Fallback method for timezone offset calculation
 * Used when longOffset is not supported (e.g., React Native Hermes)
 *
 * @param {string} timezone - IANA timezone identifier
 * @param {number} instant - in milliseconds
 * @returns {number} - Offset in milliseconds
 */
function getTimezoneOffsetFallback(timezone, instant) {
	// Every zone is on its constant local mean time before the 1800s: earlier instants are read in the year 1600, whose
	// number needs no era and is taken literally by Date.UTC() (it maps years 0-99 to 1900-1999). And on Android, Intl
	// shows the dates before 15 October 1582 in the Julian calendar, up to 10 days behind this one.
	let ms = Math.max(instant, YEAR_1600_MS);
	if (ms > MAX_DATE_MS - DAY_MS) {
		// The clocks in the east show a time no Date can hold; the rules for the future repeat with the calendar
		ms -= CYCLE_MS;
	}
	let offset = Number.NaN;
	try {
		const first = firstSpelling(timezone);
		let formatter = fallback_formatters.get(first);
		if (formatter === undefined) {
			formatter = dateTimeFormat('en-CA', {
				timeZone: timezone,
				year: 'numeric',
				month: '2-digit',
				day: '2-digit',
				hour: '2-digit',
				minute: '2-digit',
				second: '2-digit',
				hour12: false,
			});
			boundedSet(fallback_formatters, first, formatter, TIMEZONE_CACHE_LIMIT);
		}

		const parts = formatter.formatToParts(ms);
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

		// (the formatter doesn't include milliseconds)
		offset = tzTimeAsUtc - Math.floor(ms / 1000) * 1000;
	} catch {
		// (no parts, either)
	}
	if (Number.isNaN(offset)) {
		throw new Error(`Invalid timezone: ${timezone}`); // (it would be kept)
	}
	return offset;
}

/**
 * Check if timezone is valid
 *
 * @param {string} timezone - IANA timezone identifier
 * @returns {boolean}
 */
function checkTimezone(timezone) {
	if (intl.isReplaced) {
		followSystemTimezone();
	}
	if (!isTimezone(timezone)) {
		throw new Error(`Invalid timezone: ${shown(timezone)}`);
	}
	return true;
}

/**
 * @param {*} timezone
 * @returns {boolean} whether Intl takes it
 * @throws {Error} that of an Intl that cannot say
 */
function isTimezone(timezone) {
	if (timezone_check_cache.has(timezone)) {
		return true;
	}
	// Intl treats an undefined timeZone as "use the default zone", so non-strings must be
	// rejected explicitly or setTimezone(undefined)/tz(undefined) would silently pass.
	if (typeof timezone !== 'string' || timezone === '') {
		return false;
	}
	const id = timezone.toLowerCase();
	const isKnown = firstSpellings.has(id);
	// Test if timezone is valid by trying to format a date
	if ((!isKnown || hasKelvinSign(timezone)) && askIntl((timeZone) => dateTimeFormat('en-US', { timeZone }).format(0), timezone, 'UTC') === null) {
		return false;
	}
	if (!isKnown) {
		firstSpellings.set(id, timezone);
	}
	boundedSet(timezone_check_cache, timezone, true, TIMEZONE_CACHE_LIMIT);
	return true;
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
	const zone = timezone || system.timezone;
	return zone === system.dateTimezone ? systemOffsetAt(ms) : zoneOffsetMs(zone, ms);
}

/**
 * Whether `timezone` (undefined = system) has a constant zero offset, so wall clock = UTC.
 *
 * @param {string|undefined} timezone
 * @returns {boolean}
 */
function isUtcZone(timezone) {
	return !timezone || timezone === system.timezone ? system.isUtc : UTC_ZONE_NAMES.has(timezone);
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
	noteDate();
	const d = new Date(ms);
	if (!(ms < WHOLE_MINUTE_OFFSETS_FROM)) {
		return -d.getTimezoneOffset() * MINUTE_MS;
	}
	// (by arithmetic: at the start of the range of Date, these fields read as UTC are beyond it)
	const time = d.getHours() * HOUR_MS + d.getMinutes() * MINUTE_MS + d.getSeconds() * 1000 + d.getMilliseconds();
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
	return (timezone || system.timezone) === system.dateTimezone && !system.isUtc;
}

module.exports = {
	BLOCK_MS,
	getTimezoneOffset,
	zoneOffsetMs,
	checkTimezone,
	isTimezone,
	firstSpelling,
	engineName,
	offsetAt,
	isUtcZone,
	systemOffsetAt,
	isSystemZone,
};
