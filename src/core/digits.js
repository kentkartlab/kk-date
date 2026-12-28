// Reading ASCII digits straight from character codes.

const { ZERO, NINE } = require('./characters');

/**
 * @param {number} code - a charCode (NaN past the end of a string)
 * @returns {boolean} true for '0'-'9'
 */
function isDigitCode(code) {
	return code >= ZERO && code <= NINE;
}

// Two ASCII digits at offset i as an int, or -1 when either char is not a digit.
function num2(s, i) {
	// >>> 0 folds the two range checks per digit into one unsigned compare. Callers always
	// length-check first, so charCodeAt never returns NaN here.
	const a = (s.charCodeAt(i) - ZERO) >>> 0;
	const b = (s.charCodeAt(i + 1) - ZERO) >>> 0;
	if (a > 9 || b > 9) {
		return -1;
	}
	return a * 10 + b;
}

// Four ASCII digits at offset i as an int, or -1.
function num4(s, i) {
	const a = (s.charCodeAt(i) - ZERO) >>> 0;
	const b = (s.charCodeAt(i + 1) - ZERO) >>> 0;
	const c = (s.charCodeAt(i + 2) - ZERO) >>> 0;
	const d = (s.charCodeAt(i + 3) - ZERO) >>> 0;
	if (a > 9 || b > 9 || c > 9 || d > 9) {
		return -1;
	}
	return a * 1000 + b * 100 + c * 10 + d;
}

/**
 * The text of an input that is to be validated. A list and what has no text have none that could be valid, as in the
 * constructor.
 *
 * @param {*} input
 * @returns {string}
 */
function asString(input) {
	if (typeof input === 'string') {
		return input;
	}
	try {
		return typeof input === 'symbol' || Array.isArray(input) ? '' : String(input);
	} catch {
		return '';
	}
}

/**
 * Two ASCII digits at offset i as an int. Only called on strings whose shape was already
 * confirmed by a template validator, so no digit re-checking is needed.
 *
 * @param {string} s
 * @param {number} i
 * @returns {number}
 */
function cc2(s, i) {
	return (s.charCodeAt(i) - ZERO) * 10 + (s.charCodeAt(i + 1) - ZERO);
}

/**
 * Four ASCII digits at offset i as an int (validated shapes only).
 *
 * @param {string} s
 * @param {number} i
 * @returns {number}
 */
function cc4(s, i) {
	return cc2(s, i) * 100 + cc2(s, i + 2);
}

module.exports = { isDigitCode, num2, num4, asString, cc2, cc4 };
