// UTC offset of a timezone at an instant, with its cache and the Hermes fallback.

const { WHOLE_MINUTE_OFFSETS_FROM, DAY_MS, HOUR_MS } = require('../core/numbers');
const { boundedSet } = require('../core/bounded-set');
const { timezone_cache, long_timezone_cache, timezone_check_cache, systemTimezone } = require('../../constants');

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
	return zoneOffsetMs(timezone, date.getTime(), date);
}

/**
 * Offset (ms) of an already validated `timezone` at instant `ms` — the cached core of
 * getTimezoneOffset, used directly by the internal arithmetic (no validation, and a Date is only
 * allocated when Intl must actually be asked).
 *
 * @param {string} timezone
 * @param {number} ms
 * @param {Date} [date] - the same instant as a Date, when the caller has one
 * @returns {number}
 */
function zoneOffsetMs(timezone, ms, date) {
	// Per-zone record, stored in timezone_cache under the zone name so that clearing timezone_cache
	// resets everything: `days` maps a UTC day to its offset once the day is verified to have a
	// constant one (see verifyConstantDay), to false for a day with a transition, and to null for a
	// day seen once; `exact` maps instants to offsets (a repeated instant needs no Intl call and no
	// string key).
	let zone = timezone_cache.get(timezone);
	if (zone === undefined) {
		zone = { days: new Map(), exact: new Map() };
		boundedTimezoneCacheSet(timezone, zone);
	}
	const day = Math.floor(ms / DAY_MS);
	const dayOffset = zone.days.get(day);
	if (typeof dayOffset === 'number') {
		return dayOffset;
	}
	const cachedOffset = zone.exact.get(ms);
	if (cachedOffset !== undefined) {
		return cachedOffset;
	}
	if (Number.isNaN(day)) {
		return exactTimezoneOffset(timezone, date || new Date(ms));
	}
	if (dayOffset === null) {
		// A second instant on this day: verify the day once, so later lookups are free.
		return verifyConstantDay(timezone, zone, day, ms, date || new Date(ms));
	}
	if (dayOffset === undefined) {
		countZoneOffsetEntry();
		zone.days.set(day, null);
	}
	return rememberExactOffset(zone, ms, exactTimezoneOffset(timezone, date || new Date(ms)));
}

// Entries held by the per-zone records (days + exact instants, all zones together): above this
// many, timezone_cache is cleared wholesale like the other result caches.
const ZONE_OFFSET_ENTRY_LIMIT = 50000;
let zone_offset_entries = 0;

/**
 * Counts one new per-zone entry, clearing timezone_cache when the limit is passed.
 */
function countZoneOffsetEntry() {
	if (++zone_offset_entries > ZONE_OFFSET_ENTRY_LIMIT) {
		timezone_cache.clear();
		zone_offset_entries = 1;
	}
}

/**
 * Stores the offset of instant `ms` in a per-zone record.
 *
 * @returns {number} the offset
 */
function rememberExactOffset(zone, ms, offset) {
	countZoneOffsetEntry();
	zone.exact.set(ms, offset);
	return offset;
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

/**
 * Offset of `timezone` at exactly `date` from Intl (longOffset), with the Hermes fallback.
 *
 * @param {string} timezone
 * @param {Date} date
 * @returns {number}
 */
function exactTimezoneOffset(timezone, date) {
	try {
		let formatter = long_timezone_cache.get(timezone);
		if (formatter === undefined) {
			formatter = new Intl.DateTimeFormat('en-US', {
				timeZone: timezone,
				timeZoneName: 'longOffset',
			});
			boundedSet(long_timezone_cache, timezone, formatter);
		}
		// Get timezone offset using Intl.DateTimeFormat with timeZoneName
		const parts = formatter.formatToParts(date);
		const offsetPart = parts.find((part) => part.type === 'timeZoneName');

		if (!offsetPart) {
			throw new Error('Could not determine timezone offset');
		}

		let offsetStr = offsetPart.value.replace('GMT', '');

		// Handle Hermes/React Native where GMT offset is split into multiple parts
		// e.g., [timeZoneName: "GMT"], [literal: "+"], [literal: "03"], [literal: ":"], [timeZoneName: "00"]
		if (offsetStr === '' || offsetStr === 'GMT') {
			// Try to reconstruct offset from split parts
			const gmtIndex = parts.findIndex((p) => p.type === 'timeZoneName' && (p.value === 'GMT' || p.value.startsWith('GMT')));
			if (gmtIndex !== -1) {
				// Collect subsequent parts that form the offset
				let reconstructed = '';
				for (let i = gmtIndex + 1; i < parts.length; i++) {
					const part = parts[i];
					// Stop if we hit a non-offset part (another timeZoneName that's not numeric)
					if (part.type === 'timeZoneName' && !/^\d+$/.test(part.value)) {
						break;
					}
					// Collect literals (+, -, :, digits) and numeric timeZoneName parts
					if (part.type === 'literal' || (part.type === 'timeZoneName' && /^\d+$/.test(part.value))) {
						reconstructed += part.value;
					}
				}
				if (reconstructed) {
					offsetStr = reconstructed;
				}
			}
		}

		// If still empty or invalid, fallback
		if (!offsetStr || offsetStr === '' || offsetStr === 'GMT') {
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

/**
 * Exact offset for `date` plus a one-time check of its UTC day: when the offset is identical at
 * the day's start, every six hours and its last millisecond, no transition happens that day (two
 * transitions cancelling out within six hours do not occur in tzdata) and all later lookups on
 * that day are answered from the cache without Intl.
 *
 * @returns {number}
 */
function verifyConstantDay(timezone, zone, day, ms, date) {
	const start = day * DAY_MS;
	const probes = [start, start + 6 * HOUR_MS, start + 12 * HOUR_MS, start + 18 * HOUR_MS, start + DAY_MS - 1];
	const offsets = probes.map((probe) => exactTimezoneOffset(timezone, new Date(probe)));
	const constant = offsets.every((offset) => offset === offsets[0]);
	zone.days.set(day, constant ? offsets[0] : false);
	return constant ? offsets[0] : rememberExactOffset(zone, ms, exactTimezoneOffset(timezone, date));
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
		const formatter = new Intl.DateTimeFormat('en-CA', {
			timeZone: timezone,
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit',
			hour12: false,
		});

		const parts = formatter.formatToParts(date);
		const p = {};
		for (const part of parts) {
			p[part.type] = part.value;
		}

		// Engines that resolve hour12:false to the h24 cycle render midnight as "24" on the SAME
		// calendar day (CLDR "k" pattern), so it is hour 0 of that day — exactly how converter()
		// reads it. Adding a day here would skew the offset by +24h.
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

// The last instant a Date can hold (year 275760); the first one is its negative.
const MAX_DATE_MS = 8.64e15;

/**
 * UTC offset (ms) of `timezone` at instant `ms`. The system zone (and an unset zone) use the
 * native Date offset — identical to Intl there, without a formatToParts call — and UTC is 0.
 *
 * @param {string|undefined} timezone
 * @param {number} ms
 * @returns {number}
 */
function offsetAt(timezone, ms) {
	if (isUtcZone(timezone)) {
		return 0;
	}
	if (!timezone || timezone === systemTimezone) {
		return systemOffsetAt(ms);
	}
	// Internal callers only pass zones validated by tz()/config()/setTimezone(). A wall clock or a
	// probe next to the ends of the Date range can lie past them, where Intl throws: the offset at
	// the end applies.
	if (ms > MAX_DATE_MS || ms < -MAX_DATE_MS) {
		return zoneOffsetMs(timezone, ms > 0 ? MAX_DATE_MS : -MAX_DATE_MS);
	}
	return zoneOffsetMs(timezone, ms);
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
	const d = new Date(ms);
	if (!(ms < WHOLE_MINUTE_OFFSETS_FROM)) {
		return -d.getTimezoneOffset() * 60000;
	}
	const utc = new Date(0);
	utc.setUTCFullYear(d.getFullYear(), d.getMonth(), d.getDate());
	utc.setUTCHours(d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
	return utc.getTime() - ms;
}

/**
 * Whether calendar arithmetic in `timezone` can use the engine's local-time methods directly.
 *
 * @param {string|undefined} timezone
 * @returns {boolean}
 */
function isSystemZone(timezone) {
	// A UTC system zone takes the generic path instead: its conversions are the identity there,
	// cheaper than the engine's local-time resolution.
	return (!timezone || timezone === systemTimezone) && !isUtcZone(timezone);
}

module.exports = { getTimezoneOffset, checkTimezone, offsetAt, isUtcZone, systemOffsetAt, isSystemZone };
