// add() and set() in units of the calendar, and the steps of diff_range(). They work on the wall clock of a timezone.

const { DAY_MS, HOUR_MS, MINUTE_MS, CYCLE_YEARS, CYCLE_MS, MAX_DATE_MS, absRound } = require('../core/numbers');
const { invalidUnit } = require('../core/errors');
const { daysFromCivil } = require('../calendar/fields');
const { offsetAt, isUtcZone, isSystemZone } = require('../timezone/offset');
const { toWallClock, wallClockToInstant, wallClockOf, keepOriginalSide } = require('../timezone/wall-clock');
const { addMonthsLocal, addMonthsToWall, setYearMonthClamped, monthInQuarter } = require('./months');

// Whether the local setters of Date do the work. (Years below 100, which its constructor takes for others, go the general way)
const hasLocalSetters = (date, timezone) => isSystemZone(timezone) && date.getFullYear() >= 100;

/**
 * A decimal amount of a unit in milliseconds. 1.15 * 3600000 is 4139999.9999999995 for the processor, a little less than the 69 minutes it
 * is, and Date would cut off a whole millisecond. (Parts of a millisecond that are meant, as in 2.5 milliseconds, it does cut off, like moment.)
 *
 * @param {number} amount
 * @param {number} length - of the unit, a whole number
 * @returns {number}
 */
function exactProduct(amount, length) {
	const product = amount * length;
	const nearest = Math.round(product);
	// (both the amount and the product are rounded to 53 binary digits)
	return Math.abs(product - nearest) <= Math.abs(product) * 2 ** -51 ? nearest : product;
}

/**
 * A date some units of the calendar later. Like in moment, fractional amounts are rounded (weeks first become days,
 * quarters and years months).
 *
 * @param {Date} date
 * @param {number} amount
 * @param {'days'|'weeks'|'months'|'quarters'|'years'} unit
 * @param {string|undefined} timezone
 * @returns {Date} the same one when the amount rounds to nothing; an invalid one beyond the range of Date
 */
function addCalendarUnits(date, amount, unit, timezone) {
	const days = unit === 'days' || unit === 'weeks' ? absRound(unit === 'weeks' ? amount * 7 : amount) : 0;
	const months = days === 0 ? absRound(unit === 'years' ? amount * 12 : unit === 'quarters' ? amount * 3 : amount) : 0;
	if (days === 0 && months === 0) {
		return date;
	}
	const time = date.getTime();
	if (hasLocalSetters(date, timezone)) {
		// One local-time setter resolves the new wall clock like wallClockToInstant (gap -> forward) without offset
		// lookups; keepOriginalSide() handles a DST overlap.
		if (days === 0) {
			return addMonthsLocal(date, months);
		}
		const local = new Date(time);
		local.setDate(date.getDate() + days);
		return keepOriginalSide(local, date, days * DAY_MS);
	}
	// (by arithmetic: next to the ends of the range of Date, the wall clock can lie beyond it)
	const offset = offsetAt(timezone, time);
	// months, quarters and years share the end-of-month clamp (Feb 29 + 1 year = Feb 28, Jan 31 + 1 month = Feb 29)
	const wall = days !== 0 ? time + offset + days * DAY_MS : addMonthsToWall(time + offset, months);
	// a wall clock that occurs twice (DST overlap) keeps the side of the original instant
	return new Date(wallClockToInstant(timezone, wall, offset));
}

/**
 * A date with another value of one unit. The new wall clock is resolved to an instant at the new date's own offset (a DST
 * change between the two dates keeps the wall-clock time).
 *
 * @param {Date} date
 * @param {'milliseconds'|'seconds'|'minutes'|'hours'|'days'|'months'|'quarters'|'years'} unit
 * @param {number} value - its integer part counts, like for the setters of Date
 * @param {string|undefined} timezone
 * @returns {Date} an invalid one for NaN, and beyond the range of Date
 * @throws {Error} for another unit
 */
function withUnit(date, unit, value, timezone) {
	return hasLocalSetters(date, timezone) ? withLocalUnit(date, unit, value) : withWallUnit(date, unit, value, timezone);
}

// How many months away another month, quarter or year is; undefined for the other units. Integer parts like the native setters (and
// withWallUnit()): -0.5 is month 0
function monthsUntil(date, unit, value) {
	switch (unit) {
		case 'months':
			return Math.trunc(value) - date.getMonth();
		case 'quarters':
			return monthInQuarter(value, date.getMonth()) - date.getMonth();
		case 'years':
			return (Math.trunc(value) - date.getFullYear()) * 12;
		default:
			return undefined;
	}
}

// withUnit() with a single local-time setter (one resolution, like wallClockToInstant)
function withLocalUnit(date, unit, value) {
	const months = monthsUntil(date, unit, value);
	if (months !== undefined) {
		return addMonthsLocal(date, months);
	}
	const local = new Date(date.getTime());
	let wallDelta;
	switch (unit) {
		case 'milliseconds':
			wallDelta = Math.trunc(value) - date.getMilliseconds();
			local.setMilliseconds(value);
			break;
		case 'seconds':
			wallDelta = (Math.trunc(value) - date.getSeconds()) * 1000;
			local.setSeconds(value);
			break;
		case 'minutes':
			wallDelta = (Math.trunc(value) - date.getMinutes()) * MINUTE_MS;
			local.setMinutes(value);
			break;
		case 'hours':
			wallDelta = (Math.trunc(value) - date.getHours()) * HOUR_MS;
			local.setHours(value);
			break;
		case 'days':
			wallDelta = (Math.trunc(value) - date.getDate()) * DAY_MS;
			local.setDate(value);
			break;
		default:
			throw invalidUnit('set', unit);
	}
	return keepOriginalSide(local, date, wallDelta);
}

// withUnit() with the setters for UTC on the wall clock of a timezone
function withWallUnit(date, unit, value, timezone) {
	const time = date.getTime();
	const offset = offsetAt(timezone, time);
	// Next to the ends of the range of Date the wall clock can lie beyond it: there it is edited a cycle of the calendar nearer
	const cycle = Math.abs(time) > MAX_DATE_MS - CYCLE_MS ? Math.sign(time) : 0;
	const wall = new Date(time + offset - cycle * CYCLE_MS);
	switch (unit) {
		case 'milliseconds':
			wall.setUTCMilliseconds(value);
			break;
		case 'seconds':
			wall.setUTCSeconds(value);
			break;
		case 'minutes':
			wall.setUTCMinutes(value);
			break;
		case 'hours':
			wall.setUTCHours(value);
			break;
		case 'days':
			wall.setUTCDate(value);
			break;
		case 'months':
			setYearMonthClamped(wall, wall.getUTCFullYear(), value);
			break;
		case 'quarters':
			setYearMonthClamped(wall, wall.getUTCFullYear(), monthInQuarter(value, wall.getUTCMonth()));
			break;
		case 'years':
			setYearMonthClamped(wall, Math.trunc(value) - cycle * CYCLE_YEARS, wall.getUTCMonth());
			break;
		default:
			throw invalidUnit('set', unit);
	}
	// a wall clock that occurs twice (DST overlap) keeps the side of the original instant
	return new Date(wallClockToInstant(timezone, wall.getTime() + cycle * CYCLE_MS, offset));
}

/**
 * The day that is some units after another one, month ends clamped like in add(): Jan 31 -> Feb 29 -> Mar 31.
 *
 * @param {number} day - days from 1970-01-01, like the result
 * @param {number} count
 * @param {string} unit
 * @returns {number}
 */
function dayAfter(day, count, unit) {
	if (unit === 'days' || unit === 'weeks') {
		return day + (unit === 'weeks' ? 7 * count : count);
	}
	return addMonthsToWall(day * DAY_MS, count * (unit === 'years' ? 12 : unit === 'quarters' ? 3 : 1)) / DAY_MS;
}

/**
 * Whether a date is on another day than the one it was calculated for: its time of day does not exist there, or the day.
 *
 * @param {Date} date - from addCalendarUnits()
 * @param {number} day - days from 1970-01-01
 * @param {number} timeOfDay - in milliseconds
 * @param {string|undefined} timezone
 * @returns {boolean}
 */
function isMoved(date, day, timeOfDay, timezone) {
	if (isUtcZone(timezone)) {
		return false; // (a fixed offset never moves a wall clock)
	}
	if (isSystemZone(timezone)) {
		// the local getters compute the fields the formatter reads next
		return daysFromCivil(date.getFullYear(), date.getMonth(), date.getDate()) !== day;
	}
	// The wall clock was resolved with the offsets a day either side of it (cached): when they agree no offset change is near, so
	// it was kept
	const wall = day * DAY_MS + timeOfDay;
	const probe = wall - (((wall % HOUR_MS) + HOUR_MS) % HOUR_MS);
	return (
		offsetAt(timezone, probe - DAY_MS) !== offsetAt(timezone, probe + DAY_MS) && Math.floor(toWallClock(timezone, date.getTime()) / DAY_MS) !== day
	);
}

/**
 * The dates that are 1, 2, 3 … units of the calendar after a date, for every such day up to that of another one in this
 * timezone: the time of day does not drop the last one (10:00 -> 09:00 two days later is two steps).
 *
 * @param {Date} date
 * @param {Date} end
 * @param {'days'|'weeks'|'months'|'quarters'|'years'} unit
 * @param {string|undefined} timezone
 * @yields {Date}
 * @throws {Error} 'Invalid Date' when one lies beyond the range of Date
 */
function* calendarSteps(date, end, unit, timezone) {
	const wall = wallClockOf(timezone, date);
	const firstDay = Math.floor(wall / DAY_MS);
	const timeOfDay = wall - firstDay * DAY_MS;
	const lastDay = Math.floor(wallClockOf(timezone, end) / DAY_MS);
	for (let count = 1, day = dayAfter(firstDay, 1, unit); day <= lastDay; day = dayAfter(firstDay, ++count, unit)) {
		const step = addCalendarUnits(date, count, unit, timezone);
		const time = step.getTime();
		if (Number.isNaN(time)) {
			throw new Error('Invalid Date');
		}
		if (!isMoved(step, day, timeOfDay, timezone)) {
			yield step;
			continue;
		}
		// The time of day does not exist on that date and was moved forward by the DST gap into the next date
		// (America/Nuuk skips 23:00-24:00 on 2024-03-30): read it with the offset after the gap instead, which moves it
		// back by the gap and keeps the date.
		const earlier = new Date(day * DAY_MS + timeOfDay - (wallClockOf(timezone, step) - time));
		if (Math.floor(wallClockOf(timezone, earlier) / DAY_MS) === day) {
			yield earlier;
		} else if (unit !== 'days') {
			// The date itself does not exist in this timezone (Pacific/Apia skipped 2011-12-30): days leave it out, a
			// week, month, quarter or year has the next existing date
			yield step;
		}
	}
}

module.exports = { addCalendarUnits, exactProduct, withUnit, calendarSteps };
