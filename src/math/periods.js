// startOf/endOf: the period of a unit that contains an instant.

const { DAY_MS } = require('../core/numbers');
const { shown } = require('../core/settings');
const { daysFromCivil, civilFromDays, weekdayOf } = require('../calendar/fields');
const { offsetAt, isSystemZone } = require('../timezone/offset');
const { dayStartToInstant, hasPlainMidnights, transitionInstant } = require('../timezone/wall-clock');
const { timeInMilliseconds } = require('../../constants');

// Elapsed-time units: fixed lengths, so arithmetic on them is absolute (DST-independent).
const { milliseconds, seconds, minutes, hours } = timeInMilliseconds;
const ELAPSED_UNIT_MS = { milliseconds, seconds, minutes, hours };

// The units that are whole months, counted from January.
const MONTHS_OF_UNIT = { months: 1, quarters: 3, years: 12 };

/**
 * The first day of the calendar period (unit) that contains a day, or of the one `count` periods later.
 *
 * @param {number} day - days from 1970-01-01, like the result
 * @param {string} unit
 * @param {number} weekStartDay
 * @param {number} count
 * @returns {number} NaN when there is no such unit
 */
function firstDayOfPeriod(day, unit, weekStartDay, count) {
	if (unit === 'days') {
		return day + count;
	}
	if (unit === 'weeks') {
		return day - ((weekdayOf(day) - weekStartDay + 7) % 7) + 7 * count;
	}
	const length = MONTHS_OF_UNIT[unit];
	if (typeof length !== 'number' || typeof unit !== 'string') {
		return Number.NaN;
	}
	const civil = civilFromDays(day);
	const month = ((civil >> 5) & 15) - 1;
	const first = month - (month % length) + length * count; // (12 at most: January of the next year)
	return first < 12 ? daysFromCivil(civil >> 9, first, 1) : daysFromCivil((civil >> 9) + 1, 0, 1);
}

/**
 * Start of the period (unit) containing instant `ms` in `timezone`. A millisecond is a period of its own
 * (moment, Luxon). Seconds/minutes/hours take the
 * wall-clock unit start under the instant's own offset (moment), so an hour inside a fall-back
 * repeat starts within that same repeat; when a transition falls inside the unit (30-minute DST
 * shifts, 45-minute offsets) the period starts at that transition — periods never straddle an offset
 * change. Days/weeks/months/quarters/years start with the start of their first day (dayStartToInstant).
 *
 * @param {number} ms
 * @param {string} unit
 * @param {string|undefined} timezone
 * @param {number} weekStartDay
 * @returns {number}
 */
function startOfPeriod(ms, unit, timezone, weekStartDay) {
	const elapsed = ELAPSED_UNIT_MS[unit];
	if (typeof elapsed === 'number' && typeof unit === 'string') {
		const offset = offsetAt(timezone, ms);
		const wall = ms + offset;
		const start = ms - (((wall % elapsed) + elapsed) % elapsed);
		if (Number.isNaN(start) || offsetAt(timezone, start) === offset) {
			return start;
		}
		return transitionInstant(timezone, start, ms, offset);
	}
	if (isSystemZone(timezone)) {
		const local = new Date(ms);
		const year = local.getFullYear();
		if (hasPlainMidnights(year)) {
			// One Date construction resolves the period start like dayStartToInstant would.
			switch (unit) {
				case 'days':
					return new Date(year, local.getMonth(), local.getDate()).getTime();
				case 'weeks':
					return new Date(year, local.getMonth(), local.getDate() - ((local.getDay() - weekStartDay + 7) % 7)).getTime();
				case 'months':
					return new Date(year, local.getMonth(), 1).getTime();
				case 'quarters':
					return new Date(year, local.getMonth() - (local.getMonth() % 3), 1).getTime();
				case 'years':
					return new Date(year, 0, 1).getTime();
				default:
					throw new Error(`Invalid unit for startOf: ${shown(unit)}`);
			}
		}
	}
	const day = firstDayOfPeriod(Math.floor((ms + offsetAt(timezone, ms)) / DAY_MS), unit, weekStartDay, 0);
	if (Number.isNaN(day)) {
		throw new Error(`Invalid unit for startOf: ${shown(unit)}`);
	}
	const start = dayStartToInstant(timezone, day * DAY_MS);
	// The clock shows the first day already, but goes back to the day before: that is not over yet.
	return start <= ms ? start : dayStartToInstant(timezone, firstDayOfPeriod(day - 1, unit, weekStartDay, 0) * DAY_MS);
}

/**
 * End of the period (unit) containing instant `ms` in `timezone`: the last millisecond before the
 * next period starts (moment). Unlike "23:59:59.999 on the wall clock", this is right on days whose
 * end is repeated or skipped by a DST transition at midnight.
 *
 * @param {number} ms
 * @param {string} unit
 * @param {string|undefined} timezone
 * @param {number} weekStartDay
 * @returns {number}
 */
function endOfPeriod(ms, unit, timezone, weekStartDay) {
	const elapsed = ELAPSED_UNIT_MS[unit];
	if (typeof elapsed === 'number' && typeof unit === 'string') {
		const offset = offsetAt(timezone, ms);
		const wall = ms + offset;
		const end = ms - (((wall % elapsed) + elapsed) % elapsed) + elapsed - 1;
		if (Number.isNaN(end) || offsetAt(timezone, end) === offset) {
			return end;
		}
		// A transition cuts the unit after this instant: the period ends just before it.
		return transitionInstant(timezone, ms, end, offsetAt(timezone, end)) - 1;
	}
	if (isSystemZone(timezone)) {
		const local = new Date(ms);
		const year = local.getFullYear();
		if (hasPlainMidnights(year)) {
			// The next period's start in one Date construction, minus 1 ms.
			switch (unit) {
				case 'days':
					return new Date(year, local.getMonth(), local.getDate() + 1).getTime() - 1;
				case 'weeks':
					return new Date(year, local.getMonth(), local.getDate() - ((local.getDay() - weekStartDay + 7) % 7) + 7).getTime() - 1;
				case 'months':
					return new Date(year, local.getMonth() + 1, 1).getTime() - 1;
				case 'quarters':
					return new Date(year, local.getMonth() - (local.getMonth() % 3) + 3, 1).getTime() - 1;
				case 'years':
					return new Date(year + 1, 0, 1).getTime() - 1;
				default:
					throw new Error(`Invalid unit for endOf: ${shown(unit)}`);
			}
		}
	}
	const offset = offsetAt(timezone, ms);
	const day = Math.floor((ms + offset) / DAY_MS);
	const next = firstDayOfPeriod(day, unit, weekStartDay, 1);
	if (Number.isNaN(next)) {
		throw new Error(`Invalid unit for endOf: ${shown(unit)}`);
	}
	if (firstDayOfPeriod(day, unit, weekStartDay, 0) === day && offsetAt(timezone, ms + DAY_MS) !== offset) {
		// The clocks change soon: when they go back to the day before, that is not over yet (see startOfPeriod)
		const start = dayStartToInstant(timezone, day * DAY_MS);
		if (start > ms) {
			return start - 1;
		}
	}
	return dayStartToInstant(timezone, next * DAY_MS) - 1;
}

module.exports = { ELAPSED_UNIT_MS, startOfPeriod, endOfPeriod };
