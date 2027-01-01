// biome-ignore lint/suspicious/noRedundantUseStrict: a CommonJS file is not strict by itself, and a frozen instance would ignore its new date without a word
'use strict';

// Helpers around a KkDate instance: its config, validity and effective timezone.

const { intl } = require('./intl');
const { system, followSystemTimezone } = require('../timezone/system');
const { global_config } = require('../../constants');

let lastSettingsNumber = 0;

/**
 * `number` belongs to this object alone and is never given again: with it, format() finds what it has
 * calculated for these settings without writing to the instance. It is not enumerable, because it says nothing
 * to anybody who compares or prints an instance.
 */
function createSettings(timezone, locale, weekStartDay) {
	lastSettingsNumber++;
	return Object.freeze(Object.defineProperty({ timezone, locale, weekStartDay }, 'number', { value: lastSettingsNumber }));
}

// Instances with equal settings share one frozen object, and a change gives an instance another one. Most
// have no settings of their own, and those of a list or a table mostly the same.
const EMPTY_TEMP_CONFIG = createSettings(undefined, undefined, undefined);
const MAX_SETTINGS = 1024;
const sharedSettings = new Map(); // timezone -> locale -> [one for each week start, and one without]
const WITHOUT_WEEK_START = 7;
let settingsCount = 0;
// How many have found no room there
let unshared = 0;
let lastSettings = EMPTY_TEMP_CONFIG;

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
	if (lastSettings.timezone !== timezone || lastSettings.locale !== locale || lastSettings.weekStartDay !== weekStartDay) {
		lastSettings = findSettings(timezone, locale, weekStartDay);
	}
	return lastSettings;
}

function findSettings(timezone, locale, weekStartDay) {
	let ofTimezone = sharedSettings.get(timezone);
	if (ofTimezone === undefined) {
		ofTimezone = new Map();
		sharedSettings.set(timezone, ofTimezone);
	}
	let ofLocale = ofTimezone.get(locale);
	if (ofLocale === undefined) {
		ofLocale = [];
		ofTimezone.set(locale, ofLocale);
	}
	const index = weekStartDay ?? WITHOUT_WEEK_START;
	if (ofLocale[index] === undefined) {
		if (settingsCount === MAX_SETTINGS) {
			// (two equal ones are only a little more work. A table that needs some more would make all of them anew on every pass, and they would live
			// just long enough to be garbage that is collected late)
			if (++unshared < 16 * MAX_SETTINGS) {
				return createSettings(timezone, locale, weekStartDay);
			}
			sharedSettings.clear();
			settingsCount = 0;
			unshared = 0;
		}
		settingsCount++;
		ofLocale[index] = createSettings(timezone, locale, weekStartDay);
	}
	return ofLocale[index];
}

/**
 * @param {Date|undefined} date - of an instance
 * @throws {Error} 'Invalid Date' when it is none, or an invalid one
 */
function checkDate(date) {
	if (!date || Number.isNaN(date.getTime())) {
		throw new Error('Invalid Date');
	}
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
	// (not whether it is this object: behind a Proxy that puts one around everything, it is another one)
	if (kk.date.getTime() !== date.getTime()) {
		throw new TypeError("Cannot assign to read only property 'date' of a frozen date"); // (some tools leave out 'use strict')
	}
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
	if ((timezone === system.timezone || intl.isReplaced) && followSystemTimezone()) {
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
	checkDate,
	timeOfDate,
	moveTo,
	effectiveTimezone,
	effectiveWeekStartDay,
	hasWeekStartDay,
};
