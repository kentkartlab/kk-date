// Asks Intl for everything kk-date needs only once: kk_date.prepare(), and on its own in Node.js.

const { prepareNames } = require('./locale/names');
const { displayed_tokens, displayedName, relativeFormatter } = require('./locale/formatters');
const { resolveLocale } = require('./locale/resolve');
const { BLOCK_MS, checkTimezone, zoneOffsetMs, isUtcZone } = require('./timezone/offset');
const { getTimezoneAbbreviation } = require('./timezone/info');
const { getCompiledTemplate } = require('./format/compile');
const { global_config, format_types } = require('../constants');

const YEAR_MS = 366 * 86400000;

/**
 * The work of prepare().
 *
 * @param {{timezones?: string[], locales?: string[]}} [options]
 * @yields {undefined} after at most about a millisecond, for the caller to do something else
 */
function* prepareSteps({ timezones = [], locales = [] } = {}) {
	const all_timezones = new Set([global_config.timezone, ...timezones]);
	const all_locales = new Set([global_config.locale, ...locales]);
	all_timezones.forEach(checkTimezone);
	all_locales.forEach(relativeFormatter); // throws for a tag Intl rejects
	yield;

	// What is displayed first, as it is needed most
	for (const locale of all_locales) {
		for (const token of displayed_tokens) {
			displayedName(resolveLocale(locale), token, 0);
		}
		yield;
	}
	const now = Date.now();
	for (const timezone of all_timezones) {
		if (!isUtcZone(timezone)) {
			for (let ms = now - YEAR_MS; ms <= now + YEAR_MS; ms += BLOCK_MS) {
				zoneOffsetMs(timezone, ms);
			}
		}
		getTimezoneAbbreviation(timezone, new Date(now));
		yield;
	}
	Object.keys(format_types).forEach(getCompiledTemplate);
	yield* prepareNames();
}

/**
 * Asks Intl for what kk-date needs of it, and keeps the answers: the names of months and weekdays in every
 * language, and the offsets of timezones from a year ago to a year ahead. Whatever is not prepared is asked for by
 * the first call that needs it. Nothing else changes.
 *
 * @param {{timezones?: string[], locales?: string[]}} [options] - those that will be displayed, besides the
 * global ones
 * @returns {boolean} true
 */
function prepare(options) {
	const work = prepareSteps(options);
	while (!work.next().done) {
		// (all at once)
	}
	return true;
}

// The timer of the engine, also when a test replaces it later
const startTimer = globalThis.setTimeout;
const SLICE_MS = 2;
let prepared = false;

/**
 * Prepares the global settings after the application has started, a few milliseconds at a time. Only in
 * Node.js: apps and pages would be slowed down when they start, for names they may never read (in Hermes it is
 * about a second). It neither keeps a program running nor fails: a call that needs something before does it
 * itself.
 */
function prepareInBackground() {
	const isNode = typeof process === 'object' && typeof process.versions?.node === 'string' && typeof globalThis.HermesInternal === 'undefined';
	if (!isNode || typeof startTimer !== 'function') {
		return;
	}
	const work = prepareSteps();
	const later = () => startTimer(run, 0)?.unref?.();
	function run() {
		try {
			const end = performance.now() + SLICE_MS;
			while (!prepared && performance.now() < end) {
				prepared = work.next().done;
			}
		} catch {
			return; // (the call that needs it gets the error)
		}
		if (!prepared) {
			later();
		}
	}
	later();
}

/**
 * @returns {boolean} whether prepareInBackground() has finished
 */
const isPrepared = () => prepared;

module.exports = { prepare, prepareSteps, prepareInBackground, isPrepared };
