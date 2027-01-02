// Month and year arithmetic: adding with a clamped month end, differences like moment and in the calendar.

const { DAY_MS } = require('../core/numbers');
const { daysInMonth, daysFromCivil, civilFromDays } = require('../calendar/fields');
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
 * A UTC-encoded wall clock plus whole months, clamping the day to the target month's length
 * (Jan 31 + 1 month = Feb 29, like moment). By arithmetic: next to the ends of the range of Date the wall
 * clock can lie beyond it.
 *
 * @param {number} wall
 * @param {number} months
 * @returns {number}
 */
function addMonthsToWall(wall, months) {
	const day = Math.floor(wall / DAY_MS);
	const civil = civilFromDays(day);
	const target = ((civil >> 5) & 15) - 1 + months;
	const year = (civil >> 9) + Math.floor(target / 12);
	const month = ((target % 12) + 12) % 12;
	return daysFromCivil(year, month, Math.min(civil & 31, daysInMonth(year, month))) * DAY_MS + (wall - day * DAY_MS);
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
	wall.setUTCDate(Math.min(day, daysInMonth(wall.getUTCFullYear(), wall.getUTCMonth()))); // (an Invalid Date stays one)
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
 * Instant (ms) of `date` plus whole calendar months in `timezone` (wall-clock, month-end clamped). It may
 * lie beyond the range of Date, for a difference that is measured to it.
 *
 * @param {Date} date
 * @param {number} months
 * @param {string|undefined} timezone
 * @returns {number}
 */
function monthAnchor(date, months, timezone) {
	if (isSystemZone(timezone) && date.getFullYear() >= 100) {
		const anchor = addMonthsLocal(date, months).getTime();
		if (!Number.isNaN(anchor)) {
			return anchor;
		}
	}
	const offset = offsetAt(timezone, date.getTime());
	return wallClockToInstant(timezone, addMonthsToWall(date.getTime() + offset, months), offset);
}

/**
 * monthAnchor() next to another instant. Where the clocks show the time of the anchor twice, both have to be on the same side of the change: 25 October
 * 2026 has two midnights in the Azores, and is nine months after 25 January at the first of them, too.
 *
 * @param {Date} date
 * @param {number} months
 * @param {string|undefined} timezone
 * @param {number} ms - the other instant
 * @returns {number}
 */
function monthAnchorAt(date, months, timezone, ms) {
	const anchor = monthAnchor(date, months, timezone);
	return anchor !== ms && Math.abs(anchor - ms) < DAY_MS
		? wallClockToInstant(timezone, toWallClock(timezone, anchor), offsetAt(timezone, ms))
		: anchor;
}

/**
 * Whole months from the month of one date to that of another, whatever the days.
 *
 * @param {number} from - from civilFromDays()
 * @param {number} to - from civilFromDays()
 * @returns {number}
 */
function monthsBetween(from, to) {
	return ((to >> 9) - (from >> 9)) * 12 + ((to >> 5) & 15) - ((from >> 5) & 15);
}

/**
 * Calendar-aware month difference from date `aDate` to `bDate` in `timezone` (positive when b is later): moment's anchor arithmetic, including its
 * swap when a's day of month is smaller than b's, which keeps month-end pairs symmetric (Jan 30 -> Feb 29 next year is 13 months both ways).
 *
 * @param {Date} aDate
 * @param {Date} bDate
 * @param {string|undefined} timezone
 * @returns {number} fractional months
 */
function monthsOfMoment(aDate, bDate, timezone) {
	const a = civilFromDays(Math.floor(wallClockOf(timezone, aDate) / DAY_MS));
	const b = civilFromDays(Math.floor(wallClockOf(timezone, bDate) / DAY_MS));
	if ((a & 31) < (b & 31)) {
		return -monthsOfMoment(bDate, aDate, timezone);
	}
	const bMs = bDate.getTime();
	const wholeMonthDiff = monthsBetween(a, b);
	const anchor = monthAnchorAt(aDate, wholeMonthDiff, timezone, bMs);
	let adjust;
	if (bMs - anchor < 0) {
		const anchor2 = monthAnchor(aDate, wholeMonthDiff - 1, timezone);
		adjust = (bMs - anchor) / (anchor - anchor2);
	} else {
		const anchor2 = monthAnchor(aDate, wholeMonthDiff + 1, timezone);
		adjust = (bMs - anchor) / (anchor2 - anchor);
	}
	return wholeMonthDiff + adjust;
}

// The number of moment can be on the wrong side of a whole one by a day, which is less than this part of a month: where the clocks skip the last hour of
// a day or the whole day, and at the end of a shorter month
const NEAR = 0.1;

/**
 * The difference in units of one or more months: the decimal number of moment, but the whole number is as many as add() can add to the first date without
 * passing the second one. Moment says
 * - one less at the end of a shorter month: from 31 August, 11:00, four months back is 30 April, 11:00, which is before 30 April, 12:00, although four
 *   months after that it is 30 August;
 * - one more where a month ends in an hour the clocks skip, behind midnight: in Nuuk, 27 February 2027, 23:30, and a month is 28 March, 00:30.
 * Backward, a whole unit counts when it is one in either direction: in New York, 8 March 2026, 03:00, is less than a month after 8 February, 02:30 (a
 * month ends at 03:30, as 02:30 is skipped), and that is more than a month before it. Temporal counts so, too.
 *
 * @param {Date} aDate
 * @param {Date} bDate
 * @param {string|undefined} timezone
 * @param {number} length - of the unit, in months
 * @returns {number} fractional units
 */
function monthDiff(aDate, bDate, timezone, length) {
	const isForward = aDate.getTime() <= bDate.getTime();
	const [earlier, later] = isForward ? [aDate, bDate.getTime()] : [bDate, aDate.getTime()];
	const months = monthsOfMoment(aDate, bDate, timezone);
	// (less than an hour in the one that occurs twice can have the other sign: the clocks count)
	const sign = months < 0 ? -1 : 1;
	const exact = Math.abs(months) / length;
	const whole = Math.floor(exact);
	const part = (exact - whole) * length; // (in months)
	const endOf = (count) => monthAnchorAt(earlier, count * length, timezone, later);
	const isOver = (count) =>
		endOf(count) <= later || (!isForward && monthAnchorAt(aDate, -count * length, timezone, bDate.getTime()) >= bDate.getTime());
	if (length - part < NEAR && isOver(whole + 1)) {
		return sign * (whole + 1);
	}
	if (isForward && whole > 0 && part < NEAR) {
		const end = endOf(whole);
		if (end > later) {
			return whole - (end - later) / (end - endOf(whole - 1));
		}
	}
	return sign * exact || 0;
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
	const earlier = new Date(Math.min(aMs, bMs));
	const later = Math.max(aMs, bMs);
	const from = civilFromDays(Math.floor(wallClockOf(timezone, earlier) / DAY_MS));
	let months = monthsBetween(from, civilFromDays(Math.floor(toWallClock(timezone, later) / DAY_MS)));
	let anchor = monthAnchor(earlier, months, timezone);
	if (anchor > later) {
		months--;
		anchor = monthAnchor(earlier, months, timezone);
	}
	return months + ((later - anchor) / DAY_MS) * (4800 / 146097);
}

/**
 * How many days, months or years of the calendar the date of an instant is after the one of another, whatever the
 * time of day: from 31 December 23:59 to 1 January 00:00 it is one of each.
 *
 * @param {number} fromMs
 * @param {number} toMs
 * @param {'day'|'month'|'year'} unit
 * @param {string|undefined} timezone
 * @returns {number} negative when it is before
 */
function calendarDistance(fromMs, toMs, unit, timezone) {
	const fromDay = Math.floor(toWallClock(timezone, fromMs) / DAY_MS);
	const toDay = Math.floor(toWallClock(timezone, toMs) / DAY_MS);
	if (unit === 'day') {
		return toDay - fromDay;
	}
	const from = civilFromDays(fromDay);
	const to = civilFromDays(toDay);
	return unit === 'year' ? (to >> 9) - (from >> 9) : monthsBetween(from, to);
}

module.exports = { addMonthsLocal, addMonthsToWall, setYearMonthClamped, monthInQuarter, monthDiff, durationMonths, calendarDistance };
