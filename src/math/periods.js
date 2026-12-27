// startOf/endOf: the period of a unit that contains an instant.

const { offsetAt, isSystemZone } = require('../timezone/offset');
const { toWallClock, wallClockToInstant, transitionInstant } = require('../timezone/wall-clock');
const { timeInMilliseconds } = require('../../constants');

// Elapsed-time units: fixed lengths, so arithmetic on them is absolute (DST-independent).
const { milliseconds, seconds, minutes, hours } = timeInMilliseconds;
const ELAPSED_UNIT_MS = { milliseconds, seconds, minutes, hours };

/**
 * Start of the period (unit) containing instant `ms` in `timezone`. A millisecond is a period of its own
 * (moment, Luxon). Seconds/minutes/hours take the
 * wall-clock unit start under the instant's own offset (moment), so an hour inside a fall-back
 * repeat starts within that same repeat; when a transition falls inside the unit (30-minute DST
 * shifts, 45-minute offsets) the period starts at that transition — periods never straddle an offset
 * change. Days/weeks/months/quarters/years take the wall-clock start and resolve it to an instant; a midnight
 * skipped by DST resolves forward to the first instant of the day.
 *
 * @param {number} ms
 * @param {string} unit
 * @param {string|undefined} timezone
 * @param {number} weekStartDay
 * @returns {number}
 */
function startOfPeriod(ms, unit, timezone, weekStartDay) {
	const elapsed = ELAPSED_UNIT_MS[unit];
	if (typeof elapsed === 'number') {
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
		if (year >= 100) {
			// One Date construction resolves the period start like wallClockToInstant would.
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
					throw new Error(`Invalid unit for startOf: ${unit}`);
			}
		}
	}
	const wall = new Date(toWallClock(timezone, ms));
	switch (unit) {
		case 'days':
			break;
		case 'weeks':
			wall.setUTCDate(wall.getUTCDate() - ((wall.getUTCDay() - weekStartDay + 7) % 7));
			break;
		case 'months':
			wall.setUTCDate(1);
			break;
		case 'quarters':
			wall.setUTCMonth(wall.getUTCMonth() - (wall.getUTCMonth() % 3), 1);
			break;
		case 'years':
			wall.setUTCMonth(0, 1);
			break;
		default:
			throw new Error(`Invalid unit for startOf: ${unit}`);
	}
	wall.setUTCHours(0, 0, 0, 0);
	return wallClockToInstant(timezone, wall.getTime());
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
	if (typeof elapsed === 'number') {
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
		if (year >= 100) {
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
					throw new Error(`Invalid unit for endOf: ${unit}`);
			}
		}
	}
	const wall = new Date(toWallClock(timezone, ms));
	switch (unit) {
		case 'days':
			wall.setUTCDate(wall.getUTCDate() + 1);
			break;
		case 'weeks':
			wall.setUTCDate(wall.getUTCDate() - ((wall.getUTCDay() - weekStartDay + 7) % 7) + 7);
			break;
		case 'months':
			wall.setUTCMonth(wall.getUTCMonth() + 1, 1);
			break;
		case 'quarters':
			wall.setUTCMonth(wall.getUTCMonth() - (wall.getUTCMonth() % 3) + 3, 1);
			break;
		case 'years':
			wall.setUTCFullYear(wall.getUTCFullYear() + 1, 0, 1);
			break;
		default:
			throw new Error(`Invalid unit for endOf: ${unit}`);
	}
	wall.setUTCHours(0, 0, 0, 0);
	return wallClockToInstant(timezone, wall.getTime()) - 1;
}

module.exports = { ELAPSED_UNIT_MS, startOfPeriod, endOfPeriod };
