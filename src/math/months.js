// Month and year arithmetic: adding with a clamped month end, differences like moment.

const { DAY_MS } = require('../core/numbers');
const { daysInMonth, daysFromCivil } = require('../calendar/fields');
const { offsetAt, isSystemZone } = require('../timezone/offset');
const { toWallClock, wallClockToInstant, wallClockOf, keepOriginalSide } = require('../timezone/wall-clock');

/**
 * A new Date: `original` (system zone, year >= 100) moved by whole calendar months, month-end
 * clamped like moment (Jan 31 + 1 month = Feb 29), DST overlaps resolved like add().
 *
 * @param {Date} original
 * @param {number} months
 * @returns {Date}
 */
function addMonthsLocal(original, months) {
	const time = original.getTime();
	const year = original.getFullYear();
	const month = original.getMonth();
	const day = original.getDate();
	const target = month + months;
	const targetYear = year + Math.floor(target / 12);
	const targetMonth = ((target % 12) + 12) % 12;
	const targetDay = Math.min(day, daysInMonth(targetYear, targetMonth));
	const local = new Date(time);
	local.setFullYear(targetYear, targetMonth, targetDay);
	return keepOriginalSide(local, original, (daysFromCivil(targetYear, targetMonth, targetDay) - daysFromCivil(year, month, day)) * DAY_MS);
}

/**
 * Adds whole months to a UTC-encoded wall clock in place, clamping the day to the target month's
 * length (Jan 31 + 1 month = Feb 29, like moment).
 *
 * @param {Date} wall
 * @param {number} months
 */
function addMonthsToWall(wall, months) {
	const day = wall.getUTCDate();
	wall.setUTCDate(1);
	wall.setUTCMonth(wall.getUTCMonth() + months);
	wall.setUTCDate(Math.min(day, daysInMonth(wall.getUTCFullYear(), wall.getUTCMonth())));
}

/**
 * Sets year and month of a UTC-encoded wall clock in place, clamping the day to the target month's
 * length like moment (set('months', 1) on Jan 31 gives Feb 29, not Mar 2). A month outside 0-11
 * rolls into the neighbouring year; a non-numeric value leaves an Invalid Date.
 *
 * @param {Date} wall
 * @param {number} year
 * @param {number} month
 */
function setYearMonthClamped(wall, year, month) {
	const day = wall.getUTCDate();
	wall.setUTCDate(1);
	wall.setUTCFullYear(year, month);
	if (!Number.isNaN(wall.getTime())) {
		wall.setUTCDate(Math.min(day, daysInMonth(wall.getUTCFullYear(), wall.getUTCMonth())));
	}
}

/**
 * The month (0-11, or beyond the year) at the same place in another quarter, like moment's quarter(n): August,
 * the second month of its quarter, is February in quarter 1 and November in quarter 4.
 *
 * @param {number} quarter - 1-4; others are in the years before and after, a fraction counts as its integer part
 * @param {number} month - 0-11
 * @returns {number}
 */
function monthInQuarter(quarter, month) {
	return (Math.trunc(quarter) - 1) * 3 + (month % 3);
}

/**
 * Instant (ms) of `ms` plus whole calendar months in `timezone` (wall-clock, month-end clamped).
 *
 * @param {number} ms
 * @param {number} months
 * @param {string|undefined} timezone
 * @returns {number}
 */
function addMonthsInstant(ms, months, timezone) {
	if (isSystemZone(timezone)) {
		const original = new Date(ms);
		if (original.getFullYear() >= 100) {
			return addMonthsLocal(original, months).getTime();
		}
	}
	const offset = offsetAt(timezone, ms);
	const wall = new Date(ms + offset);
	addMonthsToWall(wall, months);
	return wallClockToInstant(timezone, wall.getTime(), offset);
}

/**
 * Calendar-aware month difference from date `aDate` to `bDate` in `timezone` (positive when b is
 * later): moment's anchor arithmetic, including its swap when a's day of month is smaller than b's,
 * which keeps month-end pairs symmetric (Jan 30 -> Feb 29 next year is 13 months both ways).
 *
 * @param {Date} aDate
 * @param {Date} bDate
 * @param {string|undefined} timezone
 * @returns {number} fractional months
 */
function monthDiff(aDate, bDate, timezone) {
	const a = new Date(wallClockOf(timezone, aDate));
	const b = new Date(wallClockOf(timezone, bDate));
	if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) {
		throw new Error('Invalid Date'); // a wall clock beyond the range of Date
	}
	if (a.getUTCDate() < b.getUTCDate()) {
		return -monthDiff(bDate, aDate, timezone);
	}
	const bMs = bDate.getTime();
	const wholeMonthDiff = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
	const anchor = monthAnchor(aDate, wholeMonthDiff, timezone);
	let adjust;
	if (bMs - anchor < 0) {
		const anchor2 = monthAnchor(aDate, wholeMonthDiff - 1, timezone);
		adjust = (bMs - anchor) / (anchor - anchor2);
	} else {
		const anchor2 = monthAnchor(aDate, wholeMonthDiff + 1, timezone);
		adjust = (bMs - anchor) / (anchor2 - anchor);
	}
	if (Number.isNaN(adjust)) {
		// next to the ends of the Date range an anchor is no Date: the same on the wall clocks
		const timeOfDay = a.getTime() - Math.floor(a.getTime() / DAY_MS) * DAY_MS;
		const wallAnchor = (months) => daysFromCivilMonths(a, months) * DAY_MS + timeOfDay;
		const wall = wallAnchor(wholeMonthDiff);
		const other = wallAnchor(wholeMonthDiff + (b.getTime() < wall ? -1 : 1));
		adjust = (b.getTime() - wall) / Math.abs(other - wall);
	}
	return wholeMonthDiff + adjust || 0;
}

/**
 * Days from 1970-01-01 to the date of a UTC-encoded wall clock plus whole months (month end clamped).
 *
 * @param {Date} wall
 * @param {number} months
 * @returns {number}
 */
function daysFromCivilMonths(wall, months) {
	const target = wall.getUTCMonth() + months;
	const year = wall.getUTCFullYear() + Math.floor(target / 12);
	const month = ((target % 12) + 12) % 12;
	return daysFromCivil(year, month, Math.min(wall.getUTCDate(), daysInMonth(year, month)));
}

/**
 * Instant (ms) of `date` plus whole calendar months in `timezone` (see addMonthsInstant), reading
 * the system-zone fields straight from the Date.
 *
 * @param {Date} date
 * @param {number} months
 * @param {string|undefined} timezone
 * @returns {number}
 */
function monthAnchor(date, months, timezone) {
	if (isSystemZone(timezone) && date.getFullYear() >= 100) {
		return addMonthsLocal(date, months).getTime();
	}
	return addMonthsInstant(date.getTime(), months, timezone);
}

/**
 * Length in months of the span between two instants the way moment's relative time measures it:
 * whole calendar months from the earlier instant (month-end clamped) plus the remaining days
 * converted at the average month length (146097 / 4800 days).
 *
 * @param {number} aMs
 * @param {number} bMs
 * @param {string|undefined} timezone
 * @returns {number} non-negative fractional months
 */
function durationMonths(aMs, bMs, timezone) {
	const earlier = Math.min(aMs, bMs);
	const later = Math.max(aMs, bMs);
	const e = new Date(toWallClock(timezone, earlier));
	const l = new Date(toWallClock(timezone, later));
	let months = (l.getUTCFullYear() - e.getUTCFullYear()) * 12 + (l.getUTCMonth() - e.getUTCMonth());
	let anchor = addMonthsInstant(earlier, months, timezone);
	if (anchor > later) {
		months--;
		anchor = addMonthsInstant(earlier, months, timezone);
	}
	return months + ((later - anchor) / 86400000) * (4800 / 146097);
}

module.exports = { addMonthsLocal, addMonthsToWall, setYearMonthClamped, monthInQuarter, monthDiff, durationMonths };
