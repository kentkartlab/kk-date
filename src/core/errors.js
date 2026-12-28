// The messages of wrong arguments: the same words in every method.

const { timeInMilliseconds } = require('../../constants');

const UNITS = Object.keys(timeInMilliseconds).reverse();

/**
 * A value in the message of an error. (In a template, a symbol and an object without a prototype throw themselves.)
 *
 * @param {*} value
 * @returns {string}
 */
function shown(value) {
	try {
		return String(value);
	} catch {
		return Object.prototype.toString.call(value);
	}
}

/**
 * @param {string} method
 * @param {*} unit - none of its units
 * @returns {Error}
 */
function invalidUnit(method, unit) {
	// (a date has no single number of the week)
	const units = method === 'set' || method === 'get' ? UNITS.filter((name) => name !== 'weeks') : UNITS;
	return new Error(`Invalid unit for ${method}: ${shown(unit)}. Must be one of: ${units.join(', ')}`);
}

/**
 * @param {string} method
 * @param {*} amount - no number, or one it does not take
 * @returns {Error}
 */
function invalidAmount(method, amount) {
	// ("5 (string)", which would look like a right one)
	const kind = typeof amount === 'number' || amount === null || amount === undefined ? '' : ` (${typeof amount})`;
	return new Error(`Invalid amount for ${method}: ${shown(amount)}${kind}`);
}

module.exports = { shown, invalidUnit, invalidAmount };
