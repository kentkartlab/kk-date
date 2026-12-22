// Helpers around a KkDate instance: its config, validity and effective timezone.

const { global_config } = require('../../constants');

// Shared frozen per-instance config: most instances never call config()/tz(), so the
// constructor assigns this sentinel instead of allocating a fresh object per instance.
// Readers behave exactly as with a fresh object (every property is undefined); the few methods
// that write per-instance config go through ownTempConfig() first (copy-on-write).
const EMPTY_TEMP_CONFIG = Object.freeze({ timezone: undefined, locale: undefined, weekStartDay: undefined });

/**
 * Copy-on-write escape from the shared temp_config sentinel; call before any temp_config write.
 *
 * @param {KkDate} kkDate
 * @returns {object} the instance's own (writable) temp_config
 */
function ownTempConfig(kkDate) {
	if (kkDate.temp_config === EMPTY_TEMP_CONFIG) {
		kkDate.temp_config = { timezone: undefined, locale: undefined, weekStartDay: undefined };
	}
	return kkDate.temp_config;
}

/**
 *
 * @param {KkDate.date|Date} date
 * @returns
 */
function isInvalid(date) {
	try {
		if (!date) {
			throw new Error('Invalid Date');
		}
		if (Number.isNaN(date.valueOf())) {
			throw new Error('Invalid Date');
		}
	} catch {
		throw new Error('Invalid Date');
	}
	return true;
}

/**
 * Whether a value is a Date, also one of another realm (an iframe, a vm context), which instanceof
 * does not recognize.
 *
 * @param {*} value
 * @returns {boolean}
 */
function isDateObject(value) {
	return Object.prototype.toString.call(value) === '[object Date]';
}

/**
 * Gives an instance its new date. A result a Date cannot hold (a value that is not a number, an
 * amount past the year ±271821) throws and leaves the instance as it was.
 *
 * @param {KkDate} kk
 * @param {Date} date
 * @returns {KkDate} the same instance
 */
function moveTo(kk, date) {
	if (Number.isNaN(date.getTime())) {
		throw new Error('Invalid Date');
	}
	kk.date = date;
	return kk;
}

/**
 * The timezone an instance computes and displays in: its own .tz()/.config() zone, else the global one.
 *
 * @param {KkDate} kk
 * @returns {string|undefined}
 */
function effectiveTimezone(kk) {
	return kk.temp_config.timezone || global_config.timezone;
}

/**
 * The week start an instance uses: its own config, else the global one (an instance 0 wins).
 *
 * @param {KkDate} kk
 * @returns {number}
 */
function effectiveWeekStartDay(kk) {
	return kk.temp_config.weekStartDay ?? global_config.weekStartDay;
}

/**
 * Whether options have a weekStartDay. (undefined and null leave the setting as it is.)
 *
 * @param {{weekStartDay?: number}} options
 * @returns {boolean}
 * @throws {Error} when it is no number from 0 to 6
 */
function hasWeekStartDay({ weekStartDay }) {
	return weekStartDay !== undefined && weekStartDay !== null && isValidWeekStartDay(weekStartDay);
}

/**
 * @description checks the number of week start day
 * @param {number} weekStartDay
 * @returns {boolean}
 */
function isValidWeekStartDay(weekStartDay) {
	if (typeof weekStartDay !== 'number' || !Number.isInteger(weekStartDay)) {
		throw new Error('weekStartDay must be an integer');
	}
	if (weekStartDay < 0 || weekStartDay > 6) {
		throw new Error('weekStartDay must be between 0 and 6');
	}
	return true;
}

module.exports = {
	EMPTY_TEMP_CONFIG,
	ownTempConfig,
	isInvalid,
	isDateObject,
	moveTo,
	effectiveTimezone,
	effectiveWeekStartDay,
	isValidWeekStartDay,
	hasWeekStartDay,
};
