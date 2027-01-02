// The state of the present parse: its options, and what it records besides its date (wall clock, "today", a mismatch for a strict one), for the
// constructor and the parse cache. And how its Date is made, see localFromFields().

const { intl } = require('../core/intl');
const { presentMs } = require('../core/now');
const { DAY_MS, HOUR_MS, MINUTE_MS, CYCLE_YEARS, MAX_DATE_MS } = require('../core/numbers');
const { civilFromDays, daysFromCivil, isRealDate, isBeforeNewMonth } = require('../calendar/fields');
const { takeLocaleNamesUsed } = require('../locale/names');
const { LAST_YEAR_WITH_SPLIT_GAP, toWallClock, wallClockToInstant, dayToInstant } = require('../timezone/wall-clock');
const { system, followSystemTimezone, onSystemTimezoneChange } = require('../timezone/system');
const { global_config } = require('../../constants');

// Date (UTC-encoded midnight) the most recent parse took as "today" (see parseToday), NaN when it
// used no current date: the constructor's parse cache only reuses such a parse on that date.
let parsedToday = Number.NaN;

// Wall clock (UTC-encoded ms) of the most recent local construction by a parser. Parsers build
// system-local Dates; when the global timezone differs from the system zone the constructor
// reinterprets that wall clock in the global zone, and reading it back from the local Date would
// be wrong whenever the reading falls in a system-zone DST gap (the local Date shifts forward).
let parsedWall = Number.NaN;
// The Date that was made of it (see isDateOfParsedWall)
let parsedLocal = null;
// Whether it was asked for a date without a time (see hasNoTime)
let isDayOnly = false;
// The day (month 0-based) the most recent local construction was asked for, whatever the timezone of the system made of it
const parsedDay = { year: 0, month: 0, day: 0 };
// Needed while the global timezone differs from the system one (the default, kept in sync by
// kk-date.js) and for a parse the constructor caches (enabled for that parse, see captureWallForParse).
let captureDefault = false;
let captureWall = false;

/**
 * Sets whether parses record their wall clock by default (see takeParsedWall). The present one does it as before: a change of the timezone can be
 * noticed in the middle of it.
 *
 * @param {boolean} enabled
 */
function setWallCapture(enabled) {
	captureDefault = enabled;
	captureWall = captureWall || enabled;
}

/**
 * Records the wall clock of the current parse even when the default is off (a cached parse must
 * still reinterpret exactly if the global timezone changes later). resetParseCapture() restores
 * the default.
 */
function captureWallForParse() {
	captureWall = true;
}

// The timezone the current parse reads its text in, whose date "today" is (see ensureToday).
let parseTimezone;

// Whether the current parse is only right in this timezone (see noteTimezoneUsed).
let timezoneUsed = false;

/**
 * The timezone the current parse reads its text in.
 *
 * @returns {string}
 */
function timezoneOfParse() {
	followInParse();
	return parseTimezone ?? global_config.timezone;
}

/**
 * Records that the text of the current parse names the timezone it is read in, and would be wrong in another one: the constructor's
 * parse cache does not keep it.
 */
function noteTimezoneUsed() {
	timezoneUsed = true;
}

/**
 * @returns {boolean} see noteTimezoneUsed()
 */
function isTimezoneUsed() {
	return timezoneUsed;
}

// Which instant a wall clock stands for that a clock change repeats or skips, when the text itself names its timezone, and
// whether the current parse has asked. (For every other text the constructor decides, when it is read in a timezone.)
let parseDisambiguation = 'compatible';
let disambiguationUsed = false;

/**
 * @returns {'compatible'|'earlier'|'later'|'reject'} the option of the current parse, on which its result now depends
 */
function disambiguationOfParse() {
	disambiguationUsed = true;
	return parseDisambiguation;
}

/**
 * The option of the current parse, for what does not depend on it.
 *
 * @returns {'compatible'|'earlier'|'later'|'reject'}
 */
function givenDisambiguation() {
	return parseDisambiguation;
}

/**
 * Returns the option the result of the last parse depends on, for the constructor's parse cache.
 *
 * @returns {string|null} null when it is the same with every one
 */
function usedDisambiguation() {
	return disambiguationUsed ? parseDisambiguation : null;
}

// Whether the current parse is strict, and whether its date is not the one the text names. Every parse looks for a day that does not exist (30
// February), a strict one also for an hour that does not (25:30), and for another weekday.
let strictParse = false;
let parseMismatch = false;

/**
 * Whether the current parse has to be checked for more than its day (see noteMismatch).
 *
 * @returns {boolean}
 */
function isStrictParse() {
	return strictParse;
}

/**
 * Records that the date of the current parse is not the one its text names: the parse fails.
 */
function noteMismatch() {
	parseMismatch = true;
}

/**
 * Notes a day its month does not have: a text with one is no date. (Date makes one of the next month of it.) Everything that makes a date of the
 * fields of a text asks for it: localFromFields(), and the parsers of instants.
 *
 * @param {number} year
 * @param {number} month - 1-12
 * @param {number} day
 */
function checkDay(year, month, day) {
	if (day > 28 && !isRealDate(year, month, day)) {
		parseMismatch = true;
	}
}

/** For a text that is read from the start again: what the first attempt noted is about a date it is not. */
function forgetMismatch() {
	parseMismatch = false;
}

/**
 * Whether the current parse has recorded a mismatch.
 *
 * @returns {boolean}
 */
function hasMismatch() {
	return parseMismatch;
}

// Whether the text of the current parse has a part of the day of the global language (see noteOwnPeriod).
let ownPeriod = false;

/**
 * Records that the time of the current parse had a part of the day with a name of the global language, and not AM or PM: the text is in this language,
 * also when nothing else in it says so (see monthOfTwo() in text-rules.js). The word itself is replaced before the date is read.
 */
function noteOwnPeriod() {
	ownPeriod = true;
}

/**
 * @returns {boolean} see noteOwnPeriod()
 */
function hasOwnPeriod() {
	return ownPeriod;
}

// Whether the local time of the current parse is a leap second (see noteLeapSecond).
let leapSecond = false;

/**
 * Records that the text of the current parse names a leap second in a local time. Only the instant says whether there can be one, and the
 * constructor chooses it (see isWrongLeapSecond). In another timezone it is another one, so that the parse is not cached.
 */
function noteLeapSecond() {
	leapSecond = true;
	noteTimezoneUsed();
}

/**
 * Whether the last parse has recorded a leap second (see noteLeapSecond), and there can be none at its instant.
 *
 * @param {Date} date - of the parse, in the timezone its text is read in
 * @returns {boolean}
 */
function isWrongLeapSecond(date) {
	return leapSecond && !isBeforeNewMonth(date.getTime());
}

/**
 * followSystemTimezone(), for a parse that reads its text in the timezone of the system.
 *
 * @param {boolean} [always] - also for one that reads it in another one, but asks for the clock of the system
 */
function followInParse(always = false) {
	if (always || global_config.timezone === system.timezone || parseTimezone === system.timezone) {
		followSystemTimezone();
	}
}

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
	isDayOnly = false;
	if (captureWall || global_config.timezoneConfigured) {
		followInParse();
	}
	checkDay(y, mo + 1, d);
	if (strictParse && h > 23 && (h > 24 || mi !== 0 || s !== 0 || ms !== 0)) {
		parseMismatch = true; // (only 24:00 is a time)
	}
	parsedDay.year = y;
	parsedDay.month = mo;
	parsedDay.day = d;
	if (captureWall) {
		// (not by Date.UTC(): it can lie beyond the range of Date and the instant in it, as Tokyo reaches the last one at 09:00)
		parsedWall = daysFromCivil(y, mo, d) * DAY_MS + h * HOUR_MS + mi * MINUTE_MS + s * 1000 + ms;
	}
	if (y >= 0 && y < 100) {
		const local = new Date(y + CYCLE_YEARS, mo, d, h, mi, s, ms);
		local.setFullYear(local.getFullYear() - CYCLE_YEARS);
		return local;
	}
	const local = new Date(y, mo, d, h, mi, s, ms);
	if (captureWall) {
		parsedLocal = local;
	}
	return local;
}

/**
 * localFromFields() for a text without a time: the first moment of the day. Date moves a skipped midnight forward by the whole gap, which is another
 * time when that began before midnight. To ask each Date for its clock would take up to as long as the rest of a parse, so that later ones are not asked.
 *
 * @param {number} y
 * @param {number} mo - 0-based
 * @param {number} d
 * @returns {Date}
 */
function localFromDay(y, mo, d) {
	const local = localFromFields(y, mo, d, 0, 0, 0, 0);
	isDayOnly = true;
	if (y > LAST_YEAR_WITH_SPLIT_GAP || local.getHours() === 0) {
		return local;
	}
	followInParse(true);
	parsedLocal = new Date(dayToInstant(system.timezone, daysFromCivil(y, mo, d) * DAY_MS));
	return parsedLocal;
}

/**
 * Whether the text of the last parse is a date without a time. Its wall clock is midnight, but it stands for the first moment of the day.
 *
 * @returns {boolean}
 */
function hasNoTime() {
	return isDayOnly;
}

/**
 * hasNoTime() for a parse that comes from the cache.
 *
 * @param {boolean} value
 */
function setNoTime(value) {
	isDayOnly = value;
}

/**
 * The day the last localFromFields() call was asked for. It can be one the month does not have (31 February).
 *
 * @returns {{year: number, month: number, day: number}} month is 0-based; a copy
 */
function lastParsedDay() {
	return { year: parsedDay.year, month: parsedDay.month, day: parsedDay.day };
}

/**
 * Returns and clears the wall clock recorded by the last localFromFields() call (NaN if none).
 *
 * @returns {number}
 */
function takeParsedWall() {
	const wall = parsedWall;
	parsedWall = Number.NaN;
	return wall;
}

/**
 * Whether a date without a time value is the one localFromFields() made of the wall clock of the parse, which lies beyond the range of Date in the
 * timezone of the system. Another one says that the text is no date: a reading that has noted its wall clock was given up.
 *
 * @param {Date} date - of the parse
 * @returns {boolean}
 */
function isDateOfParsedWall(date) {
	return date === parsedLocal;
}

/**
 * Returns and clears the date the last parse took as "today" (NaN when it used no current date).
 *
 * @returns {number}
 */
function takeParsedToday() {
	const stamp = parsedToday;
	parsedToday = Number.NaN;
	return stamp;
}

/**
 * Starts a parse: clears what a previous (possibly throwing) parse recorded — its wall clock, name
 * resolution, mismatch, part of the day, leap second and current date — and restores the default wall-clock capture.
 *
 * @param {boolean} strict - see isStrictParse
 * @param {string|undefined} timezone - the timezone the text is read in, when it is not the global one
 * @param {'compatible'|'earlier'|'later'|'reject'} disambiguation - see disambiguationOfParse
 */
function resetParseCapture(strict, timezone, disambiguation) {
	if (intl.isReplaced) {
		followSystemTimezone();
	}
	strictParse = strict;
	parseTimezone = timezone;
	parseDisambiguation = disambiguation;
	disambiguationUsed = false;
	timezoneUsed = false;
	leapSecond = false;
	ownPeriod = false;
	parseMismatch = false;
	parsedWall = Number.NaN;
	isDayOnly = false;
	takeLocaleNamesUsed();
	parsedToday = Number.NaN;
	captureWall = captureDefault;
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
	if (!(Math.abs(nowMs) <= MAX_DATE_MS)) {
		throw new Error('Invalid Date'); // (a test can have replaced the clock by one that says nothing)
	}
	const days = Math.floor(toWallClock(zone, nowMs) / DAY_MS);
	const civil = civilFromDays(days);
	today.year = civil >> 9;
	today.month = ((civil >> 5) & 15) - 1;
	today.day = civil & 31;
	today.stamp = days * DAY_MS;
	const from = wallClockToInstant(zone, today.stamp);
	const until = wallClockToInstant(zone, today.stamp + DAY_MS);
	// (a day with a change of the clocks is looked at again every second: in St. John's, they went from one minute after midnight back to the
	// evening before until 2010)
	const isUsual = until - from === DAY_MS && nowMs >= from && nowMs < until;
	today.from = isUsual ? from : nowMs;
	today.until = isUsual ? until : (Math.floor(nowMs / 1000) + 1) * 1000;
	today.zone = zone;
}

/**
 * Today's date in the timezone texts are read in (the global one, or the option of the current parse),
 * refreshed when the day or the timezone changed.
 *
 * @returns {{year: number, month: number, day: number, stamp: number}} month is 0-based
 */
function ensureToday() {
	const nowMs = presentMs();
	const zone = timezoneOfParse();
	if (!(nowMs >= today.from && nowMs < today.until) || today.zone !== zone) {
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
	parsedToday = today.stamp;
	return today;
}

module.exports = {
	setWallCapture,
	captureWallForParse,
	disambiguationOfParse,
	givenDisambiguation,
	usedDisambiguation,
	timezoneOfParse,
	followInParse,
	noteTimezoneUsed,
	isTimezoneUsed,
	isStrictParse,
	noteMismatch,
	checkDay,
	forgetMismatch,
	hasMismatch,
	noteOwnPeriod,
	hasOwnPeriod,
	noteLeapSecond,
	isWrongLeapSecond,
	localFromFields,
	localFromDay,
	hasNoTime,
	setNoTime,
	lastParsedDay,
	takeParsedWall,
	isDateOfParsedWall,
	takeParsedToday,
	resetParseCapture,
	ensureToday,
	parseToday,
};
