// The wall clock an instance displays, and the texts of small numbers.

const { zoneOffsetMs } = require('../timezone/offset');
const { wallClockOf } = require('../timezone/wall-clock');
const { system } = require('../timezone/system');
const { global_config } = require('../../constants');

// '00' to '99'
const PAD2 = Array.from({ length: 100 }, (_, value) => String(value).padStart(2, '0'));

/**
 * @param {number} value - 0-999
 * @returns {string} three digits
 */
function pad3(value) {
	return value < 100 ? `0${PAD2[value]}` : String(value);
}

/**
 * The wall clock an instance displays: UTC-encoded milliseconds, which may lie beyond the range of
 * Date (read them with arithmetic).
 *
 * In the system timezone Date answers without Intl, where it can be trusted (see system.dateTimezone).
 *
 * @param {KkDate} kk
 * @returns {number}
 */
function displayedWallClock(kk) {
	const date = kk.date;
	const ms = date.getTime();
	const timezone = kk.temp_config.timezone || global_config.timezone;
	if (timezone === 'UTC') {
		return ms;
	}
	return timezone === system.dateTimezone ? wallClockOf(timezone, date) : ms + zoneOffsetMs(timezone, ms);
}

module.exports = { PAD2, pad3, displayedWallClock };
