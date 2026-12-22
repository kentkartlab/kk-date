// Timezone information for display: DST, abbreviations, names, the list of timezones.

const { boundedSet } = require('../core/bounded-set');
const { DAY_MS } = require('../core/numbers');
const { daysInMonth, daysFromCivil } = require('../calendar/fields');
const { getTimezoneOffset, checkTimezone } = require('./offset');
const { wallClockToInstant } = require('./wall-clock');
const { timezone_abbreviation_cache, global_config, COMMON_TIMEZONES, timezone_long_name_cache } = require('../../constants');

/**
 * Get timezone information including DST status
 *
 * @param {string} timezone - IANA timezone identifier
 * @param {Date} date - Date for which to get info (defaults to current date)
 * @returns {object} - Timezone information
 */
function getTimezoneInfo(timezone, date = new Date()) {
	try {
		checkTimezone(timezone);

		// Get current offset
		const currentOffset = getTimezoneOffset(timezone, date);

		const wall = new Date(date.getTime() + currentOffset);

		// Standard/daylight offsets: whichever of January 1 and July 1 has the smaller UTC offset is
		// standard time (DST adds time), which holds in both hemispheres — Sydney Jan +11/Jul +10
		// -> standard +10; New York Jan -5/Jul -4 -> standard -5.
		const year = wall.getUTCFullYear();
		const januaryOffset = getTimezoneOffset(timezone, new Date(daysFromCivil(year, 0, 1) * DAY_MS));
		const julyOffset = getTimezoneOffset(timezone, new Date(daysFromCivil(year, 6, 1) * DAY_MS));
		const standardOffset = Math.min(januaryOffset, julyOffset);
		const daylightOffset = Math.max(januaryOffset, julyOffset);

		return {
			timezone,
			offset: currentOffset,
			isDST: isDaylightOffset(timezone, wall, currentOffset),
			abbreviation: abbreviationAt(timezone, date),
			standardOffset,
			daylightOffset,
		};
	} catch (error) {
		throw new Error(`Failed to get timezone info for ${timezone}: ${error.message}`);
	}
}

/**
 * moment's definition of daylight saving time: the current offset exceeds the offset in force at the
 * same wall-clock day and time in January or in June of the same (zone-local) year. For regular zones
 * this equals "current > standard"; sampling the same day also keeps years where a zone changed its
 * base offset mid-year in line with moment (e.g. Africa/Sao_Tome 2018).
 *
 * @param {string} timezone
 * @param {Date} wall - UTC-encoded wall clock
 * @param {number} offset - the offset in force there
 * @returns {boolean}
 */
function isDaylightOffset(timezone, wall, offset) {
	return offset > offsetAtWallMonth(timezone, wall, 0) || offset > offsetAtWallMonth(timezone, wall, 5);
}

/**
 * The short English name of `timezone` in force at `date` ("EDT", "GMT+3"), the timezone itself when
 * the engine has none.
 *
 * @param {string} timezone - valid
 * @param {Date} date
 * @returns {string}
 */
function abbreviationAt(timezone, date) {
	let formatter = timezone_abbreviation_cache.get(timezone);
	if (formatter === undefined) {
		// the narrow weekday instead of the date Intl would add: the shortest text is the fastest
		formatter = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'short', weekday: 'narrow' });
		boundedSet(timezone_abbreviation_cache, timezone, formatter);
	}
	const { format } = formatter;
	if (typeof format === 'function') {
		// "M, EDT": several times faster than formatToParts
		const text = format(date);
		const name = text.slice(text.indexOf(', ') + 2);
		if (name.length < text.length - 1 && name !== '') {
			return name;
		}
	}
	return formatter.formatToParts(date).find((part) => part.type === 'timeZoneName')?.value || timezone;
}

/**
 * Offset of `timezone` at the wall-clock reading `wall` moved to `month0` of the same year
 * (day clamped to the month length, time of day kept) — moment's `clone().month(m)`.
 *
 * @param {string} timezone
 * @param {Date} wall - UTC-encoded wall clock
 * @param {number} month0
 * @returns {number}
 */
function offsetAtWallMonth(timezone, wall, month0) {
	const year = wall.getUTCFullYear();
	const sample = new Date(wall.getTime());
	sample.setUTCFullYear(year, month0, Math.min(wall.getUTCDate(), daysInMonth(year, month0)));
	return getTimezoneOffset(timezone, new Date(wallClockToInstant(timezone, sample.getTime())));
}

/**
 * Convert date to specific timezone
 *
 * @param {Date} date - Date to convert
 * @param {string} targetTimezone - Target timezone
 * @param {string} sourceTimezone - Source timezone (optional, defaults to user timezone)
 * @returns {Date} - Converted date
 */
function convertToTimezone(date, targetTimezone, sourceTimezone = global_config.userTimezone) {
	try {
		checkTimezone(targetTimezone);
		checkTimezone(sourceTimezone);

		const targetOffset = getTimezoneOffset(targetTimezone, date);
		const sourceOffset = getTimezoneOffset(sourceTimezone, date);

		const timezoneDiff = targetOffset - sourceOffset;
		return new Date(date.getTime() + timezoneDiff);
	} catch (error) {
		throw new Error(`Failed to convert timezone: ${error.message}`);
	}
}

// The list and the function of the engine it came from
let available_timezones = null;

/**
 * Get all available timezones (if supported by the environment)
 *
 * @returns {string[]} - Array of available timezone identifiers
 */
function getAvailableTimezones() {
	if (available_timezones === null || available_timezones.source !== Intl.supportedValuesOf) {
		available_timezones = { source: Intl.supportedValuesOf, names: listTimezones() };
	}
	return available_timezones.names.slice();
}

function listTimezones() {
	// Every IANA zone the engine supports (Node 18+, modern browsers). V8 omits the "UTC" alias
	// from the list, so it is added. Engines without Intl.supportedValuesOf (e.g. older Hermes)
	// fall back to the common-zone list below.
	if (typeof Intl.supportedValuesOf === 'function') {
		try {
			const zones = Intl.supportedValuesOf('timeZone');
			if (zones.length > 0) {
				return zones.includes('UTC') ? zones.slice() : ['UTC', ...zones];
			}
		} catch {
			// fall through to the static list
		}
	}
	try {
		return COMMON_TIMEZONES.filter((tz) => {
			try {
				checkTimezone(tz);
				return true;
			} catch {
				return false;
			}
		});
	} catch {
		return ['UTC']; // Fallback to UTC only
	}
}

/**
 * Check if a date is in DST for a given timezone
 *
 * @param {string} timezone - IANA timezone identifier
 * @param {Date} date - Date to check (defaults to current date)
 * @returns {boolean} - True if DST is active
 */
function isDST(timezone, date = new Date()) {
	try {
		const offset = getTimezoneOffset(timezone, date);
		return isDaylightOffset(timezone, new Date(date.getTime() + offset), offset);
	} catch {
		return false;
	}
}

/**
 * Get timezone abbreviation
 *
 * @param {string} timezone - IANA timezone identifier
 * @param {Date} date - Date for abbreviation (defaults to current date)
 * @returns {string} - Timezone abbreviation
 */
function getTimezoneAbbreviation(timezone, date = new Date()) {
	try {
		checkTimezone(timezone);
		return abbreviationAt(timezone, date);
	} catch {
		return timezone;
	}
}

/**
 * Long localized timezone name (e.g. 'Eastern Standard Time') for the zzz
 * token. Falls back to the abbreviation on engines without timeZoneName
 * support (Hermes-style degrade, same pattern as getTimezoneAbbreviation).
 *
 * @param {string} timezone
 * @param {Date} date
 * @param {string} locale
 * @returns {string}
 */
function getTimezoneLongName(timezone, date = new Date(), locale = 'en') {
	try {
		checkTimezone(timezone);
		const cacheKey = `${locale}_${timezone}`;
		let formatter = timezone_long_name_cache.get(cacheKey);
		if (formatter === undefined) {
			formatter = new Intl.DateTimeFormat(locale, { timeZone: timezone, timeZoneName: 'long' });
			boundedSet(timezone_long_name_cache, cacheKey, formatter);
		}
		const parts = formatter.formatToParts(date);
		for (let i = 0; i < parts.length; i++) {
			if (parts[i].type === 'timeZoneName' && parts[i].value) {
				return parts[i].value;
			}
		}
		return getTimezoneAbbreviation(timezone, date);
	} catch {
		return getTimezoneAbbreviation(timezone, date);
	}
}

module.exports = { getTimezoneInfo, convertToTimezone, getAvailableTimezones, isDST, getTimezoneAbbreviation, getTimezoneLongName };
