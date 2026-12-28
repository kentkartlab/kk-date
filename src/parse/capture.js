// What a parse records besides its date (wall clock, "today"), for the global timezone and the parse cache.

const { daysInMonth, daysFromCivil } = require('../calendar/fields');
const { takeLocaleNamesUsed } = require('../locale/names');
const { toWallClock, wallClockToInstant } = require('../timezone/wall-clock');
const { system, followSystemTimezone, onSystemTimezoneChange } = require('../timezone/system');
const { global_config } = require('../../constants');

// Date (UTC-encoded midnight) the most recent parse took as "today" (see parseToday), NaN when it
// used no current date: the constructor's parse cache only reuses such a parse on that date.
let parsed_today = Number.NaN;

// Wall clock (UTC-encoded ms) of the most recent local construction by a parser. Parsers build
// system-local Dates; when the global timezone differs from the system zone the constructor
// reinterprets that wall clock in the global zone, and reading it back from the local Date would
// be wrong whenever the reading falls in a system-zone DST gap (the local Date shifts forward).
let parsed_wall = Number.NaN;
// The day (month 0-based) the most recent local construction was asked for, whatever the timezone of the system made of it
const parsed_day = { year: 0, month: 0, day: 0 };
// Needed while the global timezone differs from the system one (the default, kept in sync by
// kk-date.js) and for a parse the constructor caches (enabled for that parse, see captureWallForParse).
let capture_default = false;
let capture_wall = false;

/**
 * Sets whether parses record their wall clock by default (see takeParsedWall).
 *
 * @param {boolean} enabled
 */
function setWallCapture(enabled) {
	capture_default = enabled;
	capture_wall = enabled;
}

/**
 * Records the wall clock of the current parse even when the default is off (a cached parse must
 * still reinterpret exactly if the global timezone changes later). resetParseCapture() restores
 * the default.
 */
function captureWallForParse() {
	capture_wall = true;
}

// The timezone the current parse reads its text in, whose date "today" is (see ensureToday).
let parse_timezone;

// Which instant a wall clock stands for that a clock change repeats or skips, when the text itself names its timezone, and
// whether the current parse has asked. (For every other text the constructor decides, when it is read in a timezone.)
let parse_disambiguation = 'compatible';
let disambiguation_used = false;

/**
 * @returns {'compatible'|'earlier'|'later'|'reject'} the option of the current parse, on which its result now depends
 */
function disambiguationOfParse() {
	disambiguation_used = true;
	return parse_disambiguation;
}

/**
 * Returns the option the result of the last parse depends on, for the constructor's parse cache.
 *
 * @returns {string|null} null when it is the same with every one
 */
function usedDisambiguation() {
	return disambiguation_used ? parse_disambiguation : null;
}

// Whether the current parse is strict, and whether its date is not the one the text names: a day or an
// hour that does not exist was rolled over (30 February, 25:30), or the weekday is another one. Only a
// strict parse looks for it.
let strict_parse = false;
let parse_mismatch = false;

/**
 * Whether the current parse has to be checked (see noteMismatch).
 *
 * @returns {boolean}
 */
function isStrictParse() {
	return strict_parse;
}

/**
 * Records that the date of the current parse is not the one its text names: a strict parse fails.
 */
function noteMismatch() {
	parse_mismatch = true;
}

/**
 * Whether the current parse has recorded a mismatch.
 *
 * @returns {boolean}
 */
function hasMismatch() {
	return parse_mismatch;
}

/**
 * Whether Date moves these fields to another date: a day the month does not have, or an hour above 23
 * other than 24:00.
 *
 * @returns {boolean}
 */
function rollsOver(y, mo, d, h, mi, s, ms) {
	return d > daysInMonth(y, mo) || h > 24 || (h === 24 && (mi !== 0 || s !== 0 || ms !== 0));
}

/**
 * followSystemTimezone(), for a parse that reads its text in the timezone of the system.
 */
function followInParse() {
	if (global_config.timezone === system.timezone || parse_timezone === system.timezone) {
		// (a change sets the default of the wall-clock capture again, which must not end that of the current parse)
		const capturing = capture_wall;
		if (followSystemTimezone() && capturing) {
			capture_wall = true;
		}
	}
}

// 400 Gregorian years: the calendar (leap years, weekdays) repeats with this period.
const GREGORIAN_CYCLE_YEARS = 400;
const GREGORIAN_CYCLE_MS = 146097 * 86400000;

/**
 * new Date(y, mo, d, h, mi, s, ms) (system-local) that also records the requested wall clock for
 * the constructor's timezone reinterpretation (see takeParsedWall). The Date constructor and
 * Date.UTC read years 0-99 as 1900-1999, so such a year is built one 400-year cycle later and
 * moved back: '1st Jan 0050' is the year 50.
 *
 * Without any settings the Date built here is the result, and Date knows a new timezone of the system by itself: only a
 * parse with some has to notice it. (V8 also is right in the short periods in this direction, see zonesWithShortPeriods.)
 *
 * @returns {Date}
 */
function localFromFields(y, mo, d, h, mi, s, ms) {
	if (capture_wall || global_config.timezoneConfigured) {
		followInParse();
	}
	if (strict_parse && (d > 28 || h > 23) && rollsOver(y, mo, d, h, mi, s, ms)) {
		parse_mismatch = true;
	}
	parsed_day.year = y;
	parsed_day.month = mo;
	parsed_day.day = d;
	if (y >= 0 && y < 100) {
		const local = new Date(y + GREGORIAN_CYCLE_YEARS, mo, d, h, mi, s, ms);
		local.setFullYear(local.getFullYear() - GREGORIAN_CYCLE_YEARS);
		if (capture_wall) {
			parsed_wall = Date.UTC(y + GREGORIAN_CYCLE_YEARS, mo, d, h, mi, s, ms) - GREGORIAN_CYCLE_MS;
		}
		return local;
	}
	if (capture_wall) {
		parsed_wall = Date.UTC(y, mo, d, h, mi, s, ms);
		if (Number.isNaN(parsed_wall)) {
			// beyond the range of Date, where the instant can still lie in it: Tokyo reaches the last one at 09:00
			parsed_wall = daysFromCivil(y, mo, d) * 86400000 + h * 3600000 + mi * 60000 + s * 1000 + ms;
		}
	}
	return new Date(y, mo, d, h, mi, s, ms);
}

/**
 * The day the last localFromFields() call was asked for. It can be one the month does not have (31 February).
 *
 * @returns {{year: number, month: number, day: number}} month is 0-based; a copy
 */
function lastParsedDay() {
	return { year: parsed_day.year, month: parsed_day.month, day: parsed_day.day };
}

/**
 * Returns and clears the wall clock recorded by the last localFromFields() call (NaN if none).
 *
 * @returns {number}
 */
function takeParsedWall() {
	const wall = parsed_wall;
	parsed_wall = Number.NaN;
	return wall;
}

/**
 * Returns and clears the date the last parse took as "today" (NaN when it used no current date).
 *
 * @returns {number}
 */
function takeParsedToday() {
	const stamp = parsed_today;
	parsed_today = Number.NaN;
	return stamp;
}

/**
 * Starts a parse: clears what a previous (possibly throwing) parse recorded — its wall clock, name
 * resolution, mismatch and current date — and restores the default wall-clock capture.
 *
 * @param {boolean} strict - see isStrictParse
 * @param {string|undefined} timezone - the timezone the text is read in, when it is not the global one
 * @param {'compatible'|'earlier'|'later'|'reject'} disambiguation - see disambiguationOfParse
 */
function resetParseCapture(strict, timezone, disambiguation) {
	strict_parse = strict;
	parse_timezone = timezone;
	parse_disambiguation = disambiguation;
	disambiguation_used = false;
	parse_mismatch = false;
	parsed_wall = Number.NaN;
	takeLocaleNamesUsed();
	parsed_today = Number.NaN;
	capture_wall = capture_default;
}

// Today's date in the global timezone, the zone naive inputs are interpreted in (a server running
// in UTC with setTimezone('Europe/Istanbul') must resolve '14:30' onto Istanbul's date, not UTC's).
// Valid while Date.now() lies inside [from, until) and the global zone is unchanged; both
// boundaries are real instants of that zone's midnights, so the window stays exact across DST
// transitions (23/25-hour days). stamp is the date as a UTC-encoded midnight.
const today = { year: 0, month: 0, day: 0, stamp: Number.NaN, from: 1, until: 0, zone: null };

// (calculated with the Date of the new timezone when the change is noticed late, see hasIntlNameChanged)
onSystemTimezoneChange(() => {
	today.zone = null;
});

function refreshToday(nowMs, zone) {
	const wall = new Date(toWallClock(zone, nowMs));
	today.year = wall.getUTCFullYear();
	today.month = wall.getUTCMonth();
	today.day = wall.getUTCDate();
	today.stamp = Date.UTC(today.year, today.month, today.day);
	today.from = wallClockToInstant(zone, today.stamp);
	today.until = wallClockToInstant(zone, Date.UTC(today.year, today.month, today.day + 1));
	today.zone = zone;
}

/**
 * Today's date in the timezone texts are read in (the global one, or the option of the current parse),
 * refreshed when the day or the timezone changed.
 *
 * @returns {{year: number, month: number, day: number, stamp: number}} month is 0-based
 */
function ensureToday() {
	const nowMs = Date.now();
	followInParse();
	const zone = parse_timezone ?? global_config.timezone;
	if (nowMs < today.from || nowMs >= today.until || today.zone !== zone) {
		refreshToday(nowMs, zone);
	}
	return today;
}

/**
 * ensureToday() for a parse that depends on the current date: the date is also recorded as the
 * one the parse used (see takeParsedToday), so the constructor's parse cache reuses the result on
 * that date only.
 *
 * @returns {{year: number, month: number, day: number, stamp: number}} month is 0-based
 */
function parseToday() {
	ensureToday();
	parsed_today = today.stamp;
	return today;
}

module.exports = {
	setWallCapture,
	captureWallForParse,
	disambiguationOfParse,
	usedDisambiguation,
	isStrictParse,
	noteMismatch,
	hasMismatch,
	localFromFields,
	lastParsedDay,
	takeParsedWall,
	takeParsedToday,
	resetParseCapture,
	ensureToday,
	parseToday,
};
