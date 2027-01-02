// Reads a text without a timezone of its own in the one it is meant in.

const { wallClockToInstant, dayToInstant } = require('../timezone/wall-clock');
const { hasNoTime } = require('./capture');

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

module.exports = { ABSOLUTE_FORMATS, instantOfParse };
