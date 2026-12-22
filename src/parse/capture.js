// What a parse records besides its date (wall clock, "today"), for the global timezone and the parse cache.

const { takeLocaleNamesUsed } = require('../locale/names');
const { toWallClock, wallClockToInstant } = require('../timezone/wall-clock');
const { global_config } = require('../../constants');

// Date (UTC-encoded midnight) the most recent parse took as "today" (see parseToday), NaN when it
// used no current date: the constructor's parse cache only reuses such a parse on that date.
let parsed_today = Number.NaN;

// Wall clock (UTC-encoded ms) of the most recent local construction by a parser. Parsers build
// system-local Dates; when the global timezone differs from the system zone the constructor
// reinterprets that wall clock in the global zone, and reading it back from the local Date would
// be wrong whenever the reading falls in a system-zone DST gap (the local Date shifts forward).
let parsed_wall = Number.NaN;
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

/**
 * Whether the current parse records its wall clock.
 *
 * @returns {boolean}
 */
function isWallCaptureEnabled() {
	return capture_wall;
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
 * @returns {Date}
 */
function localFromFields(y, mo, d, h, mi, s, ms) {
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
	}
	return new Date(y, mo, d, h, mi, s, ms);
}

/**
 * Records the wall clock (UTC-encoded ms) of a local parse that did not go through localFromFields.
 *
 * @param {number} wall
 */
function recordParsedWall(wall) {
	parsed_wall = wall;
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
 * resolution and current date — and restores the default wall-clock capture.
 */
function resetParseCapture() {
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

function refreshToday(nowMs) {
	const zone = global_config.timezone;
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
 * Today's date in the global timezone, refreshed when the day or the global timezone changed.
 *
 * @returns {{year: number, month: number, day: number, stamp: number}} month is 0-based
 */
function ensureToday() {
	const nowMs = Date.now();
	if (nowMs < today.from || nowMs >= today.until || today.zone !== global_config.timezone) {
		refreshToday(nowMs);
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
	isWallCaptureEnabled,
	localFromFields,
	recordParsedWall,
	takeParsedWall,
	takeParsedToday,
	resetParseCapture,
	ensureToday,
	parseToday,
};
