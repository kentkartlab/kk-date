// biome-ignore lint/suspicious/noRedundantUseStrict: a CommonJS file is not strict by itself, and a frozen instance would ignore its new date without a word
'use strict';

// Helpers around a KkDate instance: its config, validity and effective timezone.

const { system, followSystemTimezone } = require('../timezone/system');
const { global_config } = require('../../constants');

let last_settings_number = 0;

/**
 * `number` belongs to this object alone and is never given again: with it, format() finds what it has
 * calculated for these settings without writing to the instance. It is not enumerable, because it says nothing
 * to anybody who compares or prints an instance.
 */
function createSettings(timezone, locale, weekStartDay) {
	last_settings_number++;
	return Object.freeze(Object.defineProperty({ timezone, locale, weekStartDay }, 'number', { value: last_settings_number }));
}

// Instances with equal settings share one frozen object, and a change gives an instance another one. Most
// have no settings of their own, and those of a list or a table mostly the same.
const EMPTY_TEMP_CONFIG = createSettings(undefined, undefined, undefined);
const MAX_SETTINGS = 1024;
const shared_settings = new Map(); // timezone -> locale -> [one for each week start, and one without]
const WITHOUT_WEEK_START = 7;
let settings_count = 0;
let last_settings = EMPTY_TEMP_CONFIG;

/**
 * The settings of an instance (its temp_config); undefined stands for the global one.
 *
 * @param {string|undefined} timezone
 * @param {string|undefined} locale
 * @param {number|undefined} weekStartDay
 * @returns {{timezone: string|undefined, locale: string|undefined, weekStartDay: number|undefined}}
 */
function settingsOf(timezone, locale, weekStartDay) {
	// (a list or a table asks for the same ones again and again)
	if (last_settings.timezone !== timezone || last_settings.locale !== locale || last_settings.weekStartDay !== weekStartDay) {
		last_settings = findSettings(timezone, locale, weekStartDay);
	}
	return last_settings;
}

function findSettings(timezone, locale, weekStartDay) {
	let of_timezone = shared_settings.get(timezone);
	if (of_timezone === undefined) {
		of_timezone = new Map();
		shared_settings.set(timezone, of_timezone);
	}
	let of_locale = of_timezone.get(locale);
	if (of_locale === undefined) {
		of_locale = [];
		of_timezone.set(locale, of_locale);
	}
	const index = weekStartDay ?? WITHOUT_WEEK_START;
	if (of_locale[index] === undefined) {
		if (settings_count === MAX_SETTINGS) {
			// (the instances keep theirs: two equal ones are only a little more work)
			shared_settings.clear();
			settings_count = 0;
		}
		settings_count++;
		of_locale[index] = createSettings(timezone, locale, weekStartDay);
	}
	return of_locale[index];
}

/**
 *
 * @param {KkDate.date|Date} date
 * @returns
 */
function isInvalid(date) {
	if (!date || Number.isNaN(date.getTime())) {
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
 * The time of a Date, also of one of another realm.
 *
 * @param {*} value
 * @returns {number|undefined} NaN for an invalid Date, undefined for everything else, also for what only looks
 * like a Date (a Proxy of one, an object with its prototype or its tag)
 */
function timeOfDate(value) {
	try {
		const time = value instanceof Date || isDateObject(value) ? value.getTime() : undefined;
		return typeof time === 'number' ? time : undefined;
	} catch {
		return undefined;
	}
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
 * Methods ask for it before anything else that depends on a timezone: this is where they notice that the one of the
 * system has changed.
 *
 * @param {KkDate} kk
 * @returns {string|undefined}
 */
function effectiveTimezone(kk) {
	const timezone = kk.temp_config.timezone || global_config.timezone;
	if (timezone === system.timezone && followSystemTimezone()) {
		return kk.temp_config.timezone || global_config.timezone;
	}
	return timezone;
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
 * Whether a weekStartDay is given. (undefined and null leave the setting as it is.)
 *
 * @param {number|null|undefined} weekStartDay
 * @returns {boolean}
 * @throws {Error} when it is no number from 0 to 6
 */
function hasWeekStartDay(weekStartDay) {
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
	MAX_SETTINGS,
	settingsOf,
	isInvalid,
	timeOfDate,
	moveTo,
	effectiveTimezone,
	effectiveWeekStartDay,
	isValidWeekStartDay,
	hasWeekStartDay,
};
