// Intl, which can become another one while a program runs: a test puts a mock in its place and takes it away again, an app loads a polyfill.
// What a mock has answered must not outlive it, and what the engine did not have can be there later.

const { isOfEngine } = require('./now');

const formatOf = (prototype) => prototype && Object.getOwnPropertyDescriptor(prototype, 'format')?.get;

/**
 * What tests and polyfills replace, and the function that makes the instants Intl is asked for. (fromNow() looks for its own constructor: in React
 * Native only that one comes from a polyfill, and no other call has to look for anything there)
 *
 * @param {Function} [DateTimeFormat]
 * @returns {Object<string, Function|undefined>}
 */
function partsOfIntl(DateTimeFormat = Intl.DateTimeFormat) {
	const { prototype, supportedLocalesOf } = DateTimeFormat;
	return {
		DateTimeFormat,
		supportedLocalesOf,
		supportedValuesOf: Intl.supportedValuesOf,
		UTC: Date.UTC,
		resolvedOptions: prototype?.resolvedOptions,
		formatToParts: prototype?.formatToParts,
		format: formatOf(prototype),
	};
}

/**
 * Whether Intl still has these parts, with this constructor. (Written out: where there is a polyfill, every call asks, and a list of them would take
 * longer to make than most calls)
 *
 * @param {Object<string, Function|undefined>} parts - see partsOfIntl()
 * @param {Function} [DateTimeFormat]
 * @returns {boolean}
 */
function isMadeOf(parts, DateTimeFormat = Intl.DateTimeFormat) {
	const { prototype } = DateTimeFormat;
	return (
		DateTimeFormat === parts.DateTimeFormat &&
		DateTimeFormat.supportedLocalesOf === parts.supportedLocalesOf &&
		Intl.supportedValuesOf === parts.supportedValuesOf &&
		Date.UTC === parts.UTC &&
		prototype?.resolvedOptions === parts.resolvedOptions &&
		prototype?.formatToParts === parts.formatToParts &&
		formatOf(prototype) === parts.format
	);
}

/**
 * The parts of the engine. When kk-date is loaded with fake timers, their constructor is there, whose prototype inherits from that of the engine.
 *
 * @returns {Object<string, Function|undefined>|null} null when something else was there before kk-date
 */
function findOwnParts() {
	const { DateTimeFormat } = Intl;
	const inherited = DateTimeFormat.prototype && Object.getPrototypeOf(DateTimeFormat.prototype)?.constructor;
	const candidates = [DateTimeFormat, inherited].filter((value) => typeof value?.prototype?.resolvedOptions === 'function').map(partsOfIntl);
	return candidates.find((parts) => Object.values(parts).every((part) => part === undefined || isOfEngine(part))) ?? null;
}

const ownParts = findOwnParts();
// Those that were asked last
let askedParts = partsOfIntl();

// What kk-date asks for, in some languages and timezones: a mock that has a timezone, a language or a text of its own gives other answers
const SAMPLE = Date.UTC(2024, 7, 23, 10, 30);
const SAMPLES = [
	['tr', 'Asia/Tokyo'],
	['de', 'America/New_York'],
	['en-US', 'UTC'],
];
const PARTS = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: 'numeric', timeZoneName: 'long' };

const answersOf = (DateTimeFormat) =>
	JSON.stringify([
		DateTimeFormat().resolvedOptions(),
		DateTimeFormat.supportedLocalesOf(['tr', 'xx']),
		...SAMPLES.map(([language, timeZone]) => {
			const formatter = new DateTimeFormat(language, { ...PARTS, timeZone });
			return [formatter.format(SAMPLE), formatter.formatToParts(SAMPLE), formatter.resolvedOptions()];
		}),
	]);

/**
 * Whether the present Intl is another object that answers like that of the engine. The fake timers of Jest and Vitest put one in its place for each
 * test, and nothing has to be forgotten then.
 *
 * @returns {boolean}
 */
function isLikeOwn() {
	// (a mock is in the place of one function, in the object of the engine: only that has a tag of its own)
	if (Object.getOwnPropertyDescriptor(Intl, Symbol.toStringTag) !== undefined) {
		return false;
	}
	try {
		const { DateTimeFormat } = ownParts;
		// (with the prototype of the engine as it was: it is part of both)
		return isMadeOf(ownParts, DateTimeFormat) && answersOf(Intl.DateTimeFormat) === answersOf(DateTimeFormat);
	} catch {
		return false; // (one of the two gives no answer)
	}
}

/**
 * @returns {boolean} false also where each look at Intl gives other functions: nobody can see there whether it still is the same one
 */
const isForeign = () => isMadeOf(askedParts) && (ownParts === null || !(isMadeOf(ownParts) || isLikeOwn()));

// Read from it, never from a copy.
const intl = {
	// Whether something else than the Intl of the engine was asked: only then somebody has to look whether it still is there, which
	// all public functions do. For the others, this is a look at a constant.
	isReplaced: isForeign(),
};
// Whether one that is not there any more has given some of the answers that are kept. (They are not forgotten in the middle of a call)
let hasOldAnswers = false;

/**
 * Notes which Intl is asked. Whoever keeps an answer calls it first.
 */
function noteIntl() {
	if (!isMadeOf(askedParts)) {
		askedParts = partsOfIntl();
		hasOldAnswers = intl.isReplaced;
		intl.isReplaced = hasOldAnswers || isForeign();
	}
}

/**
 * An instant for format() and formatToParts(). In the fake timers of Jest and Vitest, 0 is no date, and they print the present one. (What is
 * smaller than a millisecond is cut off)
 *
 * @param {number} ms
 * @returns {number}
 */
const instantForIntl = (ms) => (ms === 0 ? 0.1 : ms);

/**
 * new Intl.DateTimeFormat() for everything that is kept.
 *
 * @param {string|string[]|undefined} locale
 * @param {Intl.DateTimeFormatOptions} options
 * @returns {Intl.DateTimeFormat}
 */
function dateTimeFormat(locale, options) {
	noteIntl();
	return new Intl.DateTimeFormat(locale, options);
}

// "Maximum call stack size exceeded" (V8, Safari, Hermes), "too much recursion" (Firefox). What needs a little less room would still work
const STACK_REGEX = /call stack|recursion/;

/**
 * A question Intl can say no to: a timezone it does not have, an option an older engine does not know. It does so with a RangeError, but throws one
 * for want of memory and with a full stack as well. A no names what it is about in most engines. In the others it is asked twice, as an error can
 * have passed, and then for something that it knows.
 *
 * @template T, V
 * @param {(value: V) => T} ask
 * @param {V} value
 * @param {V} known - a value every engine takes
 * @returns {T|null} null: no
 * @throws {Error} when Intl does not take that, either: nothing is known then
 */
function askIntl(ask, value, known) {
	try {
		return ask(value);
	} catch (error) {
		if (error instanceof RangeError && error.message.includes(value)) {
			return null;
		}
		if (STACK_REGEX.test(error?.message)) {
			throw error;
		}
		try {
			return ask(value);
		} catch {
			ask(known);
			return null;
		}
	}
}

const maps = [];
const listeners = [];

/**
 * @returns {Map} for answers of Intl and what is made of them: it is emptied when they are forgotten
 */
function mapOfAnswers() {
	const map = new Map();
	maps.push(map);
	return map;
}

/**
 * @param {() => void} listener - forgets what is not in a map
 */
function onIntlForgotten(listener) {
	listeners.push(listener);
}

function forgetIntl() {
	for (const map of maps) {
		map.clear();
	}
	for (const listener of listeners) {
		listener();
	}
}

/**
 * Forgets the answers of an Intl that is not there any more. (Those of the engine stay when a mock comes: they are right)
 *
 * @returns {boolean} whether there were some
 */
function followIntl() {
	if (!intl.isReplaced || (isMadeOf(askedParts) && !hasOldAnswers)) {
		return false;
	}
	askedParts = partsOfIntl();
	hasOldAnswers = false;
	intl.isReplaced = isForeign();
	forgetIntl();
	return true;
}

module.exports = { intl, noteIntl, instantForIntl, dateTimeFormat, askIntl, mapOfAnswers, onIntlForgotten, forgetIntl, followIntl };
