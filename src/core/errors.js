// The messages of wrong arguments: the same words in every method.

const { timeInMilliseconds } = require('../../constants');

const UNITS = Object.keys(timeInMilliseconds).reverse();

// Longer texts are cut
const MAX_SHOWN_LENGTH = 100;

const cut = (text) => (text.length > MAX_SHOWN_LENGTH ? `${text.slice(0, MAX_SHOWN_LENGTH)}…` : text);

/**
 * A value in the message of an error. (In a template, a symbol and an object without a prototype throw themselves.)
 *
 * @param {*} value
 * @returns {string} its type for an object without any text: a Proxy that has been revoked, one whose methods throw
 */
function shown(value) {
	try {
		return cut(String(value));
	} catch {
		try {
			return cut(Object.prototype.toString.call(value));
		} catch {
			return `(${typeof value})`;
		}
	}
}

/**
 * shown() with the type when it is another one than expected: "5 (string)" and "days (object)" would look like right ones.
 *
 * @param {*} value
 * @param {string} expected - type
 * @returns {string}
 */
function shownWithType(value, expected) {
	const text = shown(value);
	if (typeof value === expected || value === undefined || value === null) {
		return text;
	}
	const type = `(${typeof value})`;
	return text === '' || text === type ? type : `${text} ${type}`;
}

/**
 * @param {string} method
 * @param {*} unit - none of its units
 * @returns {Error}
 */
function invalidUnit(method, unit) {
	// (a date has no single number of the week)
	const units = method === 'set' || method === 'get' ? UNITS.filter((name) => name !== 'weeks') : UNITS;
	return new Error(`Invalid unit for ${method}: ${shownWithType(unit, 'string')}. Must be one of: ${units.join(', ')}`);
}

/**
 * @param {string} method
 * @param {*} amount - no number, or one it does not take
 * @returns {Error}
 */
function invalidAmount(method, amount) {
	return new Error(`Invalid amount for ${method}: ${shownWithType(amount, 'number')}`);
}

module.exports = { shown, invalidUnit, invalidAmount };
