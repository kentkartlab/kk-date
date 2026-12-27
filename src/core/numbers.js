// Time constants and small number helpers.

// From 1973 on every zone's offset is a whole number of minutes (Liberia, the last zone on a
// local-mean-time offset with seconds, moved to GMT in 1972).
const WHOLE_MINUTE_OFFSETS_FROM = Date.UTC(1973, 0, 1);

const DAY_MS = 86400000;
const HOUR_MS = 3600000;
// The last instant a Date can hold (year 275760); the first one is its negative.
const MAX_DATE_MS = 8.64e15;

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
 * padZero
 *
 * @param {number} num
 * @returns {string}
 */
const padZero = (num) => String(num).padStart(2, '0');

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
 * The number a text is, when it is a plain decimal number and nothing else ('5', '-1', '07', '5.5'). Number() makes
 * one of everything: '' and null are 0, true and [1] are 1.
 *
 * @param {*} value
 * @returns {number} NaN for every other text, and for what is no text
 */
function decimalNumber(value) {
	return typeof value === 'string' && /^[+-]?\d+(\.\d+)?$/.test(value) ? Number(value) : Number.NaN;
}

module.exports = { WHOLE_MINUTE_OFFSETS_FROM, DAY_MS, HOUR_MS, MAX_DATE_MS, absFloor, padZero, absRound, decimalNumber };
