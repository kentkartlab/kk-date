// What the tables in this folder can say about an example of the documentation, see ../prose.test.js.

const kk_date = require('../../index');

/** The text names no date. */
const INVALID = 'Invalid Date';
/** The example is of another library, of an application or of the tests: there is nothing of kk-date to run. */
const OTHER = null;

/** What a call gives, or the message of its error. */
const resultOf = (call) => {
	try {
		return call();
	} catch (error) {
		return error.message;
	}
};

/** A date as its wall clock in the global timezone, to the millisecond. In the tables, zeros at its end can be left out. */
const shown = (date) => date.format('YYYY-MM-DD HH:mm:ss.SSS');
const completed = (value) => (/^-?\d{4}-\d\d/.test(value) ? value + '0000-00-00 00:00:00.000'.slice(value.replace(/^-/, '').length) : value);

const readAs = (...args) => resultOf(() => shown(new kk_date(...args)));
/** true, or what was found instead. */
const compared = (found, expected) => found === completed(expected) || String(found);

// (each value of a list is asked for on its own: the settings only hold for one)
const forEach = (value, wrap) => (Array.isArray(value) ? value.map((one) => forEach(one, wrap)) : wrap(value));
/** The same with other global settings: `within({ locale: 'tr' }, '2026-04-12')`. */
const within = (settings, values) => forEach(values, (value) => ({ settings, value }));
/** The example is the end of a text: `behind('2024-08-23 10:30 ', '2024-08-23 07:30')`. */
const behind = (start, values) => forEach(values, (value) => ({ start, value }));
/** A date in this timezone, and none in UTC. */
const onlyIn = (timezone, value) => [INVALID, within({ timezone }, value)];

/**
 * The value where `Intl` has this name: `whereCalled('Thứ 6', 'vi', { weekday: 'short' }, '2024-08-23', …)`. That of Node.js 22.0 has older data with other
 * names ("Th 6"), so that the sentence is not about it.
 */
const whereCalled = (name, locale, options, date, value) =>
	new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(new Date(date)) === name ? value : OTHER;

/** The example, read with a format or options: `read('YYYY-DD-MM', '2026-03-05')`. */
const read =
	(...args) =>
	(text) =>
		compared(readAs(text, ...args.slice(0, -1)), args.at(-1));

/** What isValid() says about the example. */
const valid = (format, is_strict) => (text) => kk_date.isValid(text, format, is_strict) === true;
const notValid = (format, is_strict) => (text) => kk_date.isValid(text, format, is_strict) === false;

/** The example is a template. */
const prints =
	(expected, settings = {}) =>
	(template) => {
		const found = resultOf(() => new kk_date('2024-08-23 10:30:45').config(settings).format(template));
		return found === expected || found;
	};

/** The example is what a call gives, or the message of its error. */
const resultOfCall = (call) => (text) => compared(String(resultOf(call)), text);

/** What the example is about: `is(-5, () => …)`. An error is its message. */
const is = (expected, call) => () => {
	const found = JSON.stringify(resultOf(call));
	return found === JSON.stringify(expected) || found;
};

module.exports = {
	INVALID,
	OTHER,
	resultOf,
	shown,
	completed,
	readAs,
	compared,
	within,
	behind,
	onlyIn,
	whereCalled,
	read,
	valid,
	notValid,
	prints,
	resultOfCall,
	is,
};
