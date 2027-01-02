// Pure calendar arithmetic on year/month/day fields (no timezone, no Intl).

const { DAY_MS } = require('../core/numbers');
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
 * Day of week for a wall-clock date (0 = Sunday .. 6 = Saturday).
 *
 * @param {number} y
 * @param {number} m 1-based month
 * @param {number} d
 * @returns {number}
 */
function getDayOfWeek(y, m, d) {
	return weekdayOf(daysFromCivil(y, m - 1, d));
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
	return daysFromCivil(y, m - 1, d) - daysFromCivil(y, 0, 1) + 1;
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
	const day = daysFromCivil(y, m - 1, d);
	const thursday = day + 4 - (weekdayOf(day) || 7);
	const isoYear = civilFromDays(thursday) >> 9;
	return { week: Math.floor((thursday - daysFromCivil(isoYear, 0, 1)) / 7) + 1, year: isoYear };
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
	const day = daysFromCivil(y, m - 1, d);
	const weekStart = startOfWeek(day, weekStartDay);
	const weekYear = civilFromDays(weekStart + 6) >> 9;
	const jan1 = daysFromCivil(weekYear, 0, 1);
	return { week: (weekStart - startOfWeek(jan1, weekStartDay)) / 7 + 1, year: weekYear };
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

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/**
 * Whether a date exists in the calendar (false for any month or day out of range).
 *
 * @param {number} year
 * @param {number} month - 1-based month
 * @param {number} day
 * @returns {boolean}
 */
function isRealDate(year, month, day) {
	if (day <= DAYS_IN_MONTH[month - 1]) {
		return day >= 1;
	}
	return month === 2 && day === 29 && year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

/**
 * Whether four digits in a text without a format are a year: "1250W12" and "23 Ağustos 2500" are rather numbers of something else. (With a format, each
 * number of four digits is one: 9999-12-31 stands for "no end")
 *
 * @param {number} year
 * @returns {boolean}
 */
const isUsualYear = (year) => year >= 1700 && year <= 2199;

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

/**
 * The proleptic Gregorian date of a day counted from 1970-01-01 (any year; H. Hinnant's
 * civil_from_days), packed into one integer: year = date >> 9, month (1-12) = (date >> 5) & 15,
 * day = date & 31.
 *
 * @param {number} days
 * @returns {number}
 */
function civilFromDays(days) {
	const shifted = days + 719468; // days since 0000-03-01
	const era = Math.floor(shifted / 146097);
	const dayOfEra = shifted - era * 146097;
	const yearOfEra = ((dayOfEra - ((dayOfEra / 1460) | 0) + ((dayOfEra / 36524) | 0) - ((dayOfEra / 146096) | 0)) / 365) | 0;
	const dayOfYear = dayOfEra - (365 * yearOfEra + (yearOfEra >> 2) - ((yearOfEra / 100) | 0)); // from 1 March
	const monthIndex = ((5 * dayOfYear + 2) / 153) | 0;
	const day = dayOfYear - (((153 * monthIndex + 2) / 5) | 0) + 1;
	const month = monthIndex < 10 ? monthIndex + 3 : monthIndex - 9;
	const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0);
	return (year << 9) | (month << 5) | day;
}

/**
 * The weekday (0 = Sunday) of a day counted from 1970-01-01, a Thursday.
 *
 * @param {number} days
 * @returns {number}
 */
function weekdayOf(days) {
	const weekday = (days + 4) % 7;
	return weekday < 0 ? weekday + 7 : weekday;
}

/**
 * @param {number} day - from 1970-01-01, like the result
 * @param {number} weekStartDay - 0 = Sunday .. 6 = Saturday
 * @returns {number} the first day of its week
 */
function startOfWeek(day, weekStartDay) {
	return day - ((weekdayOf(day) - weekStartDay + 7) % 7);
}

/**
 * Whether a month of UTC begins with the second after an instant. A second with the number 60 can only be there: leap seconds are inserted
 * at the end of a month in UTC (RFC 3339, section 5.7).
 *
 * @param {number} ms
 * @returns {boolean}
 */
function isBeforeNewMonth(ms) {
	const next = (Math.floor(ms / 1000) + 1) * 1000;
	return next % DAY_MS === 0 && (civilFromDays(next / DAY_MS) & 31) === 1;
}

module.exports = {
	getOrdinal,
	getDayOfWeek,
	getDayOfYear,
	getIsoWeekInfo,
	getLocaleWeekInfo,
	daysInMonth,
	isRealDate,
	isUsualYear,
	isoWeeksInYear,
	localeWeeksInYear,
	daysFromCivil,
	civilFromDays,
	weekdayOf,
	startOfWeek,
	isBeforeNewMonth,
};
