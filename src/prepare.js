// Asks Intl for everything kk-date needs only once: kk_date.prepare(), and most of it on its own in Node.js.

const { presentMs } = require('./core/now');
const { DAY_MS } = require('./core/numbers');
const { settingNames, checkSpelling } = require('./core/settings');
const { prepareNames } = require('./locale/names');
const { displayedTokens, displayedName, relativeFormatter } = require('./locale/formatters');
const { resolveLocale } = require('./locale/resolve');
const { datesOf, timePatterns, dayPeriods } = require('./locale/date-patterns');
const { BLOCK_MS, checkTimezone, zoneOffsetMs, isUtcZone } = require('./timezone/offset');
const { getTimezoneAbbreviation } = require('./timezone/info');
const { followSystemTimezone } = require('./timezone/system');
const { getCompiledTemplate } = require('./format/compile');
const { global_config, format_types } = require('../constants');

const YEAR_MS = 366 * DAY_MS;
// (the names of config() are the first ones that come to mind)
const rightName = settingNames(['timezones', 'locales', ['timezone', 'timezones'], ['locale', 'locales']]);

/**
 * @param {Object|null|undefined} options
 * @param {'timezones'|'locales'} name
 * @returns {Iterable<string>} what is given, nothing for null as in config()
 */
function listOf(options, name) {
	const list = options?.[name] ?? [];
	if (typeof list === 'string' || typeof list[Symbol.iterator] !== 'function') {
		throw new Error(`${name} must be an array`);
	}
	return list;
}

/**
 * The work of prepare().
 *
 * @param {{timezones?: string[], locales?: string[]}} [options]
 * @param {boolean} [everyLanguage] - false: without the names of the languages few texts are in
 * @yields {undefined} after about a millisecond, for the caller to do something else
 */
function* prepareSteps(options, everyLanguage = true) {
	followSystemTimezone();
	const allTimezones = new Set([global_config.timezone, ...listOf(options, 'timezones')]);
	const allLocales = new Set([global_config.locale, ...listOf(options, 'locales')]);
	allTimezones.forEach(checkTimezone);
	allLocales.forEach(relativeFormatter); // throws for a tag Intl rejects
	yield;

	// What is displayed first, as it is needed most
	for (const locale of allLocales) {
		for (const token of displayedTokens) {
			displayedName(resolveLocale(locale), token, 0);
		}
		yield;
	}
	const now = presentMs();
	for (const timezone of allTimezones) {
		if (!isUtcZone(timezone)) {
			for (let ms = now - YEAR_MS; ms <= now + YEAR_MS; ms += BLOCK_MS) {
				zoneOffsetMs(timezone, ms);
			}
		}
		getTimezoneAbbreviation(timezone, new Date(now));
		yield;
	}
	Object.keys(format_types).forEach(getCompiledTemplate);
	yield* prepareNames(everyLanguage);
	if (everyLanguage) {
		for (const locale of new Set(['en', ...[...allLocales].map(resolveLocale)])) {
			datesOf(locale);
			timePatterns(locale);
			dayPeriods(locale);
			yield;
		}
	}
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
	if ((options ?? null) !== null && (typeof options !== 'object' || Array.isArray(options))) {
		throw new Error("prepare() takes an object of settings, e.g. { locales: ['de'] }");
	}
	for (const name in options) {
		checkSpelling(options, name, rightName(name));
	}
	const work = prepareSteps(options);
	while (!work.next().done) {
		// (all at once)
	}
	return true;
}

// The background: one step of about a millisecond at a time, the first when the application has had time to start,
// and then with pauses of 30 times what the last step took. So it is not noticed in the first requests of a server,
// and a program that ends before has not paid for it.
const START_MS = 1000;
const PAUSE_MS = 30;
const PAUSE_FACTOR = 30;
const LATE_MS = 20;
// Those the module was loaded with, also when a test replaces them later
const startTimer = globalThis.setTimeout;
const { DateTimeFormat } = Intl;
let prepared = false;

/**
 * Whether this is Node.js itself. Cloudflare Workers have a process.versions.node, too, but no version of libuv and
 * the other parts of Node.js: there a timer throws while a module is loaded, and later it would use up the 10 ms
 * a request may take. Nor is it Node.js when a test has replaced the timers: it would count this one, too.
 *
 * @returns {boolean}
 */
function isNodeJs() {
	const versions = typeof process === 'object' ? process.versions : undefined;
	if (!versions?.uv || versions.deno !== undefined || versions.bun !== undefined) {
		return false;
	}
	// A startup snapshot would keep the timer, and Node.js then loses the later ones of the application (up to 26). (isBuildingSnapshot()
	// answers with 1; Node.js 22.0 to 22.2 have no getBuiltinModule())
	const isInOptions = process.execArgv?.join(' ').includes('--build-snapshot');
	if (isInOptions || process.getBuiltinModule?.('node:v8')?.startupSnapshot?.isBuildingSnapshot()) {
		return false;
	}
	if (typeof globalThis.HermesInternal !== 'undefined' || typeof globalThis.WebSocketPair !== 'undefined') {
		return false; // (WebSocketPair is a global of Cloudflare, should they give versions one day)
	}
	// The setTimeout() of Node.js has a form for util.promisify(). Those of jest, vitest and sinon copy it, but have a
	// clock, or are a mock function (the old ones of jest).
	const isOriginal = startTimer?.[Symbol.for('nodejs.util.promisify.custom')] !== undefined;
	return isOriginal && startTimer.clock === undefined && startTimer._isMockFunction === undefined;
}

/**
 * Prepares the global settings and the names of the common languages after the application has started. Only
 * in Node.js: apps and pages would be slowed down when they start, for names they may never read (in
 * Hermes it is about a second). The other languages are left out: they would take as much memory again, for names
 * that hardly any text has. It neither keeps a program running nor fails: a call that needs something before does
 * it itself.
 */
function prepareInBackground() {
	const work = prepareSteps({}, false);
	let due = 0;
	const later = (pause) => {
		due = performance.now() + pause;
		startTimer(run, pause).unref();
	};
	function run() {
		try {
			const start = performance.now();
			if (start - due > LATE_MS) {
				// The process is busy, or was asleep until a request came (AWS Lambda)
				later(START_MS);
			} else if (Intl.DateTimeFormat === DateTimeFormat) {
				prepared = work.next().done;
				if (!prepared) {
					later(Math.max(PAUSE_MS, PAUSE_FACTOR * (performance.now() - start)));
				}
			}
		} catch {
			// (the call that needs it gets the error)
		}
	}
	try {
		if (isNodeJs()) {
			later(START_MS);
		}
	} catch {
		// (whatever it is: the application can do without)
	}
}

/**
 * @returns {boolean} whether prepareInBackground() has finished
 */
const isPrepared = () => prepared;

module.exports = { prepare, prepareSteps, prepareInBackground, isPrepared };
