// Reads a naive parse in the global timezone.

const { toWallClock, wallClockToInstant, dayToInstant } = require('../timezone/wall-clock');
const { system } = require('../timezone/system');
const { hasNoTime } = require('./capture');
const { global_config } = require('../../constants');

// detected_format values that denote absolute instants: never reinterpreted in the global zone.
const ABSOLUTE_FORMATS = new Set(['ISO8601', 'RFC2822', 'now', 'Xx', 'kkDate']);

/**
 * The instant of the wall clock the last parse has recorded: the first moment of the day when the text has no time.
 *
 * @param {string} timezone
 * @param {number} wall - UTC-encoded ms
 * @returns {number}
 */
function instantOfParse(timezone, wall) {
	return hasNoTime() ? dayToInstant(timezone, wall) : wallClockToInstant(timezone, wall);
}

/**
 * The instant of a parsed input: a wall clock without a zone of its own ("2024-01-15 14:30") is read
 * in the global timezone. The date of an instance with its own display timezone (.tz(), .config())
 * and of an absolute input stays as it is.
 *
 * @param {KkDate} kkDate - KkDate instance
 * @param {number} [wallHint=NaN] - the wall clock the input denoted (UTC-encoded ms) when the
 * parser knows it; otherwise it is read back from the system-local date.
 * @returns {Date}
 */
function parseWithTimezone(kkDate, wallHint = Number.NaN) {
	const timezone = global_config.timezone;
	if (kkDate.temp_config.timezone || !timezone || timezone === system.dateTimezone || ABSOLUTE_FORMATS.has(kkDate.detected_format)) {
		return kkDate.date;
	}
	// The offset is resolved at the target instant itself (wallClockToInstant), not at the
	// system-parsed instant, so readings near a DST transition of either zone land on the right side.
	if (Number.isNaN(wallHint)) {
		return new Date(wallClockToInstant(timezone, toWallClock(system.timezone, kkDate.date.getTime())));
	}
	return new Date(instantOfParse(timezone, wallHint));
}

module.exports = { ABSOLUTE_FORMATS, instantOfParse, parseWithTimezone };
