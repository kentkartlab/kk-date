// The wall clock an instance displays, and its fields.

const { DAY_MS } = require('../core/numbers');
const { civilFromDays } = require('../calendar/fields');
const { zoneOffsetMs } = require('../timezone/offset');
const { wallClockOf } = require('../timezone/wall-clock');
const { global_config, dateTimezone } = require('../../constants');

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
 * In the system timezone Date answers without Intl, where it can be trusted (see dateTimezone).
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
	if (!timezone) {
		return kk.detected_format === 'ISO8601' ? ms : wallClockOf(undefined, date);
	}
	return timezone === dateTimezone ? wallClockOf(timezone, date) : ms + zoneOffsetMs(timezone, ms);
}

/**
 * The requested fields of a date, on the wall clock of its display timezone. (Kept for
 * kk-date/functions; format() reads displayedWallClock() itself.)
 *
 * @param {Date} date
 * @param {string[]} to - 'year', 'month', 'day', 'hours', 'minutes', 'seconds', 'milliseconds'
 * @param {{pad?: boolean, isUTC?: boolean, detectedFormat?: string|null, orj_this?: KkDate}} [options] -
 * pad: two (milliseconds: three) digit strings instead of numbers, except for the year (default true)
 * @returns {{year?: number, month?: string|number, day?: string|number, hours?: string|number, minutes?: string|number, seconds?: string|number, milliseconds?: string|number}}
 */
function converter(date, to, options = {}) {
	const pad = options.pad !== false;
	let wall;
	if (options.orj_this) {
		const detected_format = options.isUTC ? 'ISO8601' : options.detectedFormat;
		wall = displayedWallClock({ date, detected_format, temp_config: options.orj_this.temp_config });
	} else {
		wall = options.isUTC ? date.getTime() : wallClockOf(undefined, date);
	}
	const days = Math.floor(wall / DAY_MS);
	const time = wall - days * DAY_MS;
	const civil = civilFromDays(days);
	const values = {
		year: civil >> 9,
		month: (civil >> 5) & 15,
		day: civil & 31,
		hours: Math.floor(time / 3600000),
		minutes: Math.floor(time / 60000) % 60,
		seconds: Math.floor(time / 1000) % 60,
		milliseconds: time % 1000,
	};
	const result = {};
	for (const field of to) {
		const value = values[field];
		if (value !== undefined) {
			result[field] = pad && field !== 'year' ? (field === 'milliseconds' ? pad3(value) : PAD2[value]) : value;
		}
	}
	return result;
}

module.exports = { PAD2, pad3, displayedWallClock, converter };
