// Time constants and small number helpers.

// From 1973 on every zone's offset is a whole number of minutes (Liberia, the last zone on a
// local-mean-time offset with seconds, moved to GMT in 1972).
const WHOLE_MINUTE_OFFSETS_FROM = Date.UTC(1973, 0, 1);

const DAY_MS = 86400000;
const HOUR_MS = 3600000;
const MINUTE_MS = 60000;
// The calendar (leap years, weekdays) repeats after 400 years
const CYCLE_YEARS = 400;
const CYCLE_MS = 146097 * DAY_MS;
// The last instant a Date can hold (year 275760); the first one is its negative.
const MAX_DATE_MS = 8.64e15;
// A longer text is no date, whatever it has in it: that of format() has 98 characters at most, with all names a language has.
const MAX_TEXT_LENGTH = 100000;

/**
 * absFloor function
 *
 * @param {number} number
 * @returns {number}
 */
function absFloor(number) {
	if (number < 0) {
		return Math.ceil(number) || 0;
	}
	return Math.floor(number);
}

/**
 * Rounds half away from zero (moment's absRound): 1.5 -> 2, -1.5 -> -2.
 *
 * @param {number} number
 * @returns {number}
 */
function absRound(number) {
	return number < 0 ? -Math.round(-number) : Math.round(number);
}

/**
 * A decimal amount times a whole number, without the rounding error of the processor: 1.15 * 3600000 is 4139999.9999999995 for it, a little
 * less than the 69 minutes it is, and Date would cut off a whole millisecond. What is really behind the point stays.
 *
 * @param {number} amount
 * @param {number} factor - a whole number
 * @returns {number}
 */
function exactProduct(amount, factor) {
	const product = amount * factor;
	const nearest = Math.round(product);
	// (The amount and the product are rounded to 53 binary digits each, and an amount can be a sum of rounded ones: ten hours as a hundred times
	// 0.1 are 9.99999999999998. Half a microsecond is left out for that, less than the last digit of what programs give as seconds)
	return Math.abs(product - nearest) <= Math.max(Math.abs(product) * 2 ** -52, 5e-4) ? nearest : product;
}

/**
 * The number a text is ('5', ' 07 ', '-1.5'). Number() alone makes one of everything: '', ' ' and null are 0, true and
 * [1] are 1.
 *
 * @param {*} value
 * @returns {number} NaN for every other text, and for what is no text
 */
function numberInText(value) {
	return typeof value === 'string' && value.trim() !== '' ? Number(value) : Number.NaN;
}

module.exports = {
	WHOLE_MINUTE_OFFSETS_FROM,
	DAY_MS,
	HOUR_MS,
	MINUTE_MS,
	CYCLE_YEARS,
	CYCLE_MS,
	MAX_DATE_MS,
	MAX_TEXT_LENGTH,
	absFloor,
	absRound,
	exactProduct,
	numberInText,
};
