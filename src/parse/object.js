// Inputs that are neither a text nor a number.

const { HOUR_MS, MINUTE_MS } = require('../core/numbers');
const { timeOfDate } = require('../core/instance');
const { resetParseCapture } = require('./capture');
const { readDateText, wallClockOfText } = require('./date-text');
const { parseStringInput } = require('./detect');
const { ABSOLUTE_FORMATS } = require('./global-timezone');
const { readTemporal } = require('./temporal');

// The clocks of two timezones are at most this far apart (UTC+14 and UTC-12).
const MAX_CLOCK_DIFFERENCE_MS = 26 * HOUR_MS;
// "Timestamp(seconds=1724409045, nanoseconds=0)", "[object Object]": what many objects give for their text
const NO_DATE_REGEX = /[=([{]/;

/**
 * Reads an input that is neither a text nor a number, and no instance of this class. It is recognized by what
 * it can do: another realm, a Proxy or another copy of a library has classes of its own.
 *
 * Its methods can be the caller's, who may construct dates in them: call this before a parse starts.
 *
 * @param {KkDate} kk - gets the date when the input is an instant (a Date, a date of another library)
 * @param {*} value
 * @returns {string|number[]|null} null for an instant; else what has to be parsed: a text, or the fields of an
 * object of Temporal (see parseTemporalFields)
 * @throws {Error} 'Invalid Date' when it has neither; `cause` is the error of a method that threw
 */
function readObject(kk, value) {
	let meaning = timeOfDate(value);
	kk.detected_format = 'now';
	if (meaning === undefined) {
		try {
			if (isOtherInstance(value)) {
				meaning = timeOfDate(value.date);
				kk.detected_format = 'kkDate';
			} else {
				meaning = readTemporal(value) ?? readConvertible(value);
			}
		} catch (cause) {
			throw new Error('Invalid Date', { cause });
		}
	}
	if (typeof meaning !== 'number') {
		kk.detected_format = null;
		return meaning;
	}
	kk.date = new Date(meaning);
	if (Number.isNaN(kk.date.getTime())) {
		throw new Error('Invalid Date');
	}
	return null;
}

/**
 * Whether a value is an instance of another copy of this library, or what is left of an instance after
 * structuredClone().
 */
function isOtherInstance(value) {
	return typeof value === 'object' && value !== null && value.detected_format !== undefined && timeOfDate(value.date) !== undefined;
}

const isListOfNumbers = (list, text) => Array.isArray(list) && `${list}` === text && !list.some((item) => typeof item === 'string');

/**
 * The instant of an object of another library, which its text does not have to the millisecond (moment, Day.js) or
 * not at all (the timestamps of Firestore and Protocol Buffers); the text of everything else.
 *
 * - toDate() or valueOf() gives a Date: this is the instant. When the text names nearly the same time without a
 *   timezone, the object is a calendar date or a wall clock, though, and its Date only one reading of it: in the
 *   timezone of the system, which need not be the one texts are read in. It stays its text.
 * - valueOf() gives a number: this is the instant when the text names it, too (Luxon). A number alone could be
 *   anything: a duration, a length, a box around 20240823.
 *
 * @param {*} value
 * @returns {number|string}
 */
function readConvertible(value) {
	const text = textOf(value);
	if (typeof value !== 'object' || value === null) {
		return text;
	}
	const date = timeOfDate(call(value, 'toDate')) ?? timeOfDate(call(value, 'valueOf'));
	if (date === undefined && isListOfNumbers(call(value, 'toArray'), text)) {
		throw new TypeError('A list is no date'); // (a message of Protocol Buffers: a Duration of 3600 seconds has the text "3600")
	}
	const time = date ?? numberOf(value);
	if (date === undefined && Number.isNaN(time)) {
		return text;
	}
	const read = readDateText(text);
	if (read !== null && read.offset !== null) {
		const named = wallClockOfText(read) - read.offset * 1000;
		// (a text has whole seconds or minutes, and so has an offset in it: that of Istanbul was +01:55:52 until 1880)
		return date !== undefined || Math.abs(named - time) < MINUTE_MS ? time : text;
	}
	return date === undefined || (!NO_DATE_REGEX.test(text) && namesWallClock(text, time)) ? text : time;
}

/**
 * Whether a text is a date without a timezone, which is `time` in one of the timezones there are.
 *
 * @param {string} text
 * @param {number} time
 * @returns {boolean}
 */
function namesWallClock(text, time) {
	const named = { date: null, detected_format: null };
	resetParseCapture(false, undefined, 'compatible');
	parseStringInput(named, text);
	// (the difference is NaN when the text is no date. One with a day its month does not have is still near, and refused when it is parsed)
	return !ABSOLUTE_FORMATS.has(named.detected_format) && Math.abs(named.date.getTime() - time) <= MAX_CLOCK_DIFFERENCE_MS;
}

/**
 * The text of a value. A list and a function have none of their own but their elements with commas and
 * their source code: [2024, 7, 23] would be a day in July, which is August for moment.
 *
 * @param {*} value
 * @returns {string}
 * @throws {TypeError} for them, a symbol and an object without a text
 */
function textOf(value) {
	if (typeof value === 'function') {
		throw new TypeError('A function is no date');
	}
	if (Array.isArray(value) || value?.toString === Array.prototype.toString) {
		throw new TypeError('A list is no date');
	}
	return ''.concat(value); // (some tools make `'' + value` of a template, which asks valueOf() first: a number for Luxon)
}

/**
 * Calls a method that converts an object. One that throws has nothing to say: valueOf() of an object that does
 * not want to be compared, a toDate() that needs a timezone.
 */
function call(value, method) {
	try {
		return typeof value[method] === 'function' ? value[method]() : undefined;
	} catch {
		return undefined;
	}
}

function numberOf(value) {
	try {
		return Number(value);
	} catch {
		return Number.NaN;
	}
}

module.exports = { readObject };
