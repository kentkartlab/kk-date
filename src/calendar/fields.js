// Pure calendar arithmetic on year/month/day fields (no timezone, no Intl).

const { ordinal_suffix } = require('../../constants');

/**
 * Returns ordinal suffix for a number (1st, 2nd, 3rd, 4th, etc.)
 * @param {number} n - The number to get ordinal suffix for
 * @returns {string} The number with ordinal suffix
 */
function getOrdinal(n) {
	const v = n % 100;
	return n + (ordinal_suffix[(v - 20) % 10] || ordinal_suffix[v] || ordinal_suffix[0]);
}

/**
 * UTC timestamp of a wall-clock calendar day. Years 0-99 need the
 * setUTCFullYear round-trip because Date.UTC maps them to 1900-1999.
 *
 * @param {number} y
 * @param {number} m 1-based month
 * @param {number} d
 * @returns {number}
 */
function dayTimestampUTC(y, m, d) {
	let ts = Date.UTC(y, m - 1, d);
	if (y >= 0 && y <= 99) {
		const t = new Date(ts);
		t.setUTCFullYear(y);
		ts = t.getTime();
	}
	return ts;
}

/**
 * Day of week for a wall-clock date (0 = Sunday .. 6 = Saturday).
 *
 * @param {number} y
 * @param {number} m 1-based month
 * @param {number} d
 * @returns {number}
 */
function getDayOfWeek(y, m, d) {
	return new Date(dayTimestampUTC(y, m, d)).getUTCDay();
}

/**
 * Day of year for a wall-clock date (1..366).
 *
 * @param {number} y
 * @param {number} m 1-based month
 * @param {number} d
 * @returns {number}
 */
function getDayOfYear(y, m, d) {
	return (dayTimestampUTC(y, m, d) - dayTimestampUTC(y, 1, 1)) / 86400000 + 1;
}

/**
 * ISO-8601 week of year: weeks start on Monday, week 1 is the week
 * containing the first Thursday. The week-year comes from that Thursday
 * and can differ from the calendar year at year boundaries.
 *
 * @param {number} y
 * @param {number} m 1-based month
 * @param {number} d
 * @returns {{week: number, year: number}}
 */
function getIsoWeekInfo(y, m, d) {
	const t = dayTimestampUTC(y, m, d);
	const dow = new Date(t).getUTCDay() || 7;
	const thursday = t + (4 - dow) * 86400000;
	const isoYear = new Date(thursday).getUTCFullYear();
	const week = Math.floor((thursday - dayTimestampUTC(isoYear, 1, 1)) / 604800000) + 1;
	return { week, year: isoYear };
}

/**
 * Locale week of year: weeks start on weekStartDay, week 1 is the week
 * containing Jan 1 (moment 'en' behavior with dow=0/doy=6). The week-year
 * is the year of the week's last day — the week straddling a year boundary
 * always contains Jan 1 and belongs to the new year.
 *
 * @param {number} y
 * @param {number} m 1-based month
 * @param {number} d
 * @param {number} weekStartDay 0 = Sunday .. 6 = Saturday
 * @returns {{week: number, year: number}}
 */
function getLocaleWeekInfo(y, m, d, weekStartDay) {
	const t = dayTimestampUTC(y, m, d);
	const diff = (new Date(t).getUTCDay() - weekStartDay + 7) % 7;
	const weekStart = t - diff * 86400000;
	const weekYear = new Date(weekStart + 6 * 86400000).getUTCFullYear();
	const jan1 = dayTimestampUTC(weekYear, 1, 1);
	const week1Start = jan1 - ((new Date(jan1).getUTCDay() - weekStartDay + 7) % 7) * 86400000;
	return { week: (weekStart - week1Start) / 604800000 + 1, year: weekYear };
}

/**
 * Number of days in a month of a (proleptic Gregorian) year. Works for any year, including
 * 0-99 which Date.UTC would map to 1900-1999; month overflow is normalized.
 *
 * @param {number} year
 * @param {number} month0 - 0-based month
 * @returns {number}
 */
function daysInMonth(year, month0) {
	// integer parts like the Date setters; NaN in, NaN out
	const months = Math.trunc(year) * 12 + Math.trunc(month0);
	if (Number.isNaN(months)) {
		return Number.NaN;
	}
	const y = Math.floor(months / 12);
	const m = months - y * 12;
	if (m === 1) {
		return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28;
	}
	return m === 3 || m === 5 || m === 8 || m === 10 ? 30 : 31;
}

/*
 * ---------------------------------------------------------------------------
 * Template validators (static isValid hot path).
 *
 * Every validator replicates its legacy regex in `constants.format_types_regex`
 * bit-for-bit when `is_strict` is false — including the deliberate quirks
 * (hour 20-29 day-overflow support, `HH:mm` accepting an optional `:ss` tail,
 * the empty-year-alternative that also matches 2-digit years). They are plain
 * charCode/integer checks so they beat the multi-alternation regexes without
 * allocating.
 *
 * `is_strict` layers wall-clock semantics on top of the shape check (moment
 * strict parity): 4-digit years only (1700-2199), real calendar days with leap
 * years, hours 00-23 plus exactly `24:00[:00[.000]]`, and no `:ss` tail on
 * `HH:mm`. Strict always accepts a subset of the default mode.
 * ---------------------------------------------------------------------------
 */

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/**
 * Real-calendar check for an already range-checked date (month 1-12, day 1-31).
 *
 * @param {number} year
 * @param {number} month - 1-based month
 * @param {number} day
 * @returns {boolean}
 */
function isRealDate(year, month, day) {
	if (day <= DAYS_IN_MONTH[month - 1]) {
		return true;
	}
	return month === 2 && day === 29 && year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

/**
 * ISO-8601 weeks in an ISO week-year (52 or 53): the year has 53 weeks when Dec 28 falls in week 53.
 *
 * @param {number} year
 * @returns {number}
 */
function isoWeeksInYear(year) {
	return getIsoWeekInfo(year, 12, 28).week;
}

/**
 * Locale weeks (weekStartDay-based, week 1 contains Jan 1) in a week-year: the week of the last
 * day of the week-year's final week.
 *
 * @param {number} year
 * @param {number} weekStartDay
 * @returns {number}
 */
function localeWeeksInYear(year, weekStartDay) {
	// Dec 31 is either in the last week of `year` or in week 1 of the next week-year; in the latter
	// case the last week of `year` is the one just before it.
	const info = getLocaleWeekInfo(year, 12, 31, weekStartDay);
	return info.year === year ? info.week : getLocaleWeekInfo(year, 12, 24, weekStartDay).week;
}

/**
 * Days from 1970-01-01 to a proleptic Gregorian date (any year; H. Hinnant's days_from_civil).
 *
 * @param {number} year
 * @param {number} month0 - 0-11
 * @param {number} day - 1-31
 * @returns {number}
 */
function daysFromCivil(year, month0, day) {
	const y = month0 < 2 ? year - 1 : year;
	const era = Math.floor(y / 400);
	const yearOfEra = y - era * 400;
	const dayOfYear = Math.floor((153 * (month0 < 2 ? month0 + 10 : month0 - 2) + 2) / 5) + day - 1;
	return era * 146097 + yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear - 719468;
}

module.exports = {
	getOrdinal,
	getDayOfWeek,
	getDayOfYear,
	getIsoWeekInfo,
	getLocaleWeekInfo,
	daysInMonth,
	isRealDate,
	isoWeeksInYear,
	localeWeeksInYear,
	daysFromCivil,
};
