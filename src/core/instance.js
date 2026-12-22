// Helpers around a KkDate instance: its config, validity and effective timezone.

const { global_config } = require('../../constants');

// Shared frozen per-instance config: most instances never call config()/tz()/fromNow(), so the
// constructor assigns this sentinel instead of allocating a fresh { rtf: {} } per instance.
// Readers behave exactly as with a fresh object (every property is undefined); the few methods
// that write per-instance config go through ownTempConfig() first (copy-on-write).
const EMPTY_RTF = Object.freeze({});
const EMPTY_TEMP_CONFIG = Object.freeze({ timezone: undefined, locale: undefined, weekStartDay: undefined, rtf: EMPTY_RTF });

/**
 * Copy-on-write escape from the shared temp_config sentinel; call before any temp_config write.
 *
 * @param {KkDate} kkDate
 * @returns {object} the instance's own (writable) temp_config
 */
function ownTempConfig(kkDate) {
	if (kkDate.temp_config === EMPTY_TEMP_CONFIG) {
		kkDate.temp_config = { timezone: undefined, locale: undefined, weekStartDay: undefined, rtf: {} };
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

module.exports = { EMPTY_TEMP_CONFIG, ownTempConfig, isInvalid, moveTo, effectiveTimezone, effectiveWeekStartDay, isValidWeekStartDay };
