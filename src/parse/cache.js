// The cache of parsed texts: which parses the constructor may store and reuse, and caching().

const { cc2 } = require('../core/digits');
const { DASH, COLON } = require('../core/characters');
const { isGiven, settingNames, checkSpelling } = require('../core/settings');
const { configuredLanguage, takeLocaleNamesUsed } = require('../locale/names');
const { system, noteDate, followSystemTimezone } = require('../timezone/system');
const { ensureToday, givenDisambiguation, usedDisambiguation, hasNoTime, isStrictParse, isTimezoneUsed, takeParsedToday } = require('./capture');
const { isTimeText } = require('./numeric');
const nopeRedis = require('../../nope-redis');

nopeRedis.config({ defaultTtl: 1300 });

// Mirrors nope-redis service status. When caching is disabled (the default), nothing
// is read or written, and not even the text of a key is made.
let cachingEnabled = false;

// Parses that are never cached: bare times are cheaper to parse than a date-checked cache lookup,
// and a bare weekday name also depends on the global weekStartDay.
const UNCACHED_FORMATS = new Set([
	'HH:mm',
	'HH:mm:ss',
	'HH:mm:ss.SSS',
	'hh:mm',
	'hh:mm:ss',
	'hh:mm:ss.SSS',
	'mm:ss',
	'HH',
	'mm',
	'ss',
	'ddd',
	'dddd',
]);

// Longer texts are not kept, because 10,000 of them could fill the memory. No text of a date comes close: the longest
// that format() writes, with weekday, time and offset, has 86 characters (in Makonde), that of Date#toString() 76.
const MAX_CACHED_TEXT_LENGTH = 128;

/**
 * Whether a cached entry is a parse of this input that still holds. Keys are the raw text, so a
 * text can equal another input's key (a forced template's `${template}\u0001${text}`, a format
 * memo key): the entry must come from the same kind of parse (`p`: the forced template, or null).
 * A parse that depended on today's date or on the global locale's language (month/weekday names)
 * is only reused on the same date and under the same language, one that depended on the option disambiguation only with the
 * same value of it.
 *
 * @param {{p: string|null, s: boolean, a: string|null, d: number, l: string|null}} cached
 * (`s`: whether the construction that stored it was strict, `a`: its disambiguation when the entry depends on it, or null)
 * @param {string|null} template - the forced template of this construction (null: auto-detected)
 * @returns {boolean}
 */
function isCachedParseCurrent(cached, template) {
	if (cached.p !== template || cached.s !== isStrictParse() || (cached.a !== null && cached.a !== givenDisambiguation())) {
		return false;
	}
	if (cached.l !== null && cached.l !== configuredLanguage()) {
		return false;
	}
	if (Number.isNaN(cached.d)) {
		return true;
	}
	return cached.d === ensureToday().stamp;
}

/**
 * Whether a string input may use the constructor's parse cache. Bare times and weekday names are
 * never cached (see UNCACHED_FORMATS), and auto-detected "YYYY-MM-DD" never was (parsing it is
 * cheaper than a lookup; "YYYY-DD-MM" with a day above 12 is not), nor are very long texts and templates; skipping
 * their lookup also keeps the cache's miss statistics meaningful.
 *
 * @param {string} date
 * @param {string|null} template
 * @returns {boolean}
 */
function isCacheableInput(date, template) {
	if (date.length > MAX_CACHED_TEXT_LENGTH) {
		return false;
	}
	if (template !== null) {
		return !UNCACHED_FORMATS.has(template) && template.length <= MAX_CACHED_TEXT_LENGTH;
	}
	// (":" behind "14", "9" and "T14")
	if (date.charCodeAt(2) === COLON || ((date.charCodeAt(1) === COLON || date.charCodeAt(3) === COLON) && isTimeText(date))) {
		return false;
	}
	return !(date.length === 10 && date.charCodeAt(4) === DASH && date.charCodeAt(7) === DASH && cc2(date, 5) <= 12);
}

/**
 * The key of a parse in the cache. The forced template is part of it: the same text is a different instant under a
 * different template ('2024-05-03' is May 3 auto-detected but March 5 as YYYY-DD-MM).
 *
 * @param {*} input - of the constructor
 * @param {string|null} template - the forced template (null: auto-detected)
 * @returns {string|null} null when it is not cached
 */
function cacheKeyOf(input, template) {
	if (!cachingEnabled || typeof input !== 'string' || !isCacheableInput(input, template)) {
		return null;
	}
	return template === null ? input : `${template}\u0001${input}`;
}

/**
 * @param {string} key - see cacheKeyOf()
 * @param {string|null} template
 * @returns {Object|null} what keepParse() stored, null when there is none that still holds
 */
function cachedParse(key, template) {
	const cached = nopeRedis.getItem(key);
	if (!cached) {
		return null;
	}
	// (a parse notices it itself, see localFromFields)
	followSystemTimezone();
	if (cached.z !== system.changes || !isCachedParseCurrent(cached, template)) {
		nopeRedis.countAsMiss(key);
		return null;
	}
	return cached;
}

/**
 * Stores a parse, unless its format is one that is never cached, or it only holds in the timezone of this one.
 *
 * @param {string} key - see cacheKeyOf()
 * @param {KkDate} kk - with the date of the parse
 * @param {number} wall - its wall clock
 * @param {string|null} template
 */
function keepParse(key, kk, wall, template) {
	if (UNCACHED_FORMATS.has(kk.detected_format) || isTimezoneUsed()) {
		return;
	}
	// (a parse in another timezone than that of the system does not notice a change, but its date is one of the present timezone)
	noteDate();
	followSystemTimezone();
	// n: whether the text has no time, so that its wall clock stands for the first moment of the day.
	// z: the timezone of the system the instant was read in, by the number of its changes.
	// p: the forced template (null: auto-detected), s: whether it was parsed strictly, a: the option disambiguation, when
	// it chose the instant (null if not: a text with a timezone in it), d: the date a parse took as "today"
	// ('15 March', forced 'MM', ...; NaN if none), l: the language its month/weekday names
	// were resolved in (null if none).
	nopeRedis.setItemSync(key, {
		t: kk.date.getTime(),
		f: kk.detected_format,
		w: wall,
		n: hasNoTime(),
		z: system.changes,
		p: template,
		s: isStrictParse(),
		a: usedDisambiguation(),
		d: takeParsedToday(),
		l: takeLocaleNamesUsed() ? configuredLanguage() : null,
	});
}

const rightName = settingNames(['status', 'defaultTtl']);

/**
 * Checks the settings of caching(). undefined and null are no value: the setting stays as it is.
 *
 * @param {{status?: boolean|null, defaultTtl?: number|null}} options
 * @returns {{status: boolean|null|undefined, defaultTtl: number|null|undefined}}
 * @throws {Error} for what would otherwise be ignored without a word
 */
function readCachingOptions(options) {
	if (typeof options !== 'object' || options === null || Array.isArray(options)) {
		throw new Error('caching() takes an object of settings, e.g. { status: true, defaultTtl: 3600 }');
	}
	const { status, defaultTtl } = options;
	for (const name in options) {
		checkSpelling(options, name, rightName(name));
	}
	if (isGiven(status) && typeof status !== 'boolean') {
		throw new Error('status must be a boolean');
	}
	if (isGiven(defaultTtl) && !(typeof defaultTtl === 'number' && defaultTtl > 0)) {
		throw new Error('defaultTtl must be a number of seconds above 0');
	}
	return { status, defaultTtl };
}

/**
 * Turns the cache of parsed texts on or off, and sets its time to live. A setting that is not given (or null) stays
 * as it is. Without any argument it turns the cache off.
 *
 * @param {object} [options]
 * @param {boolean|null} [options.status]
 * @param {number|null} [options.defaultTtl] - whole seconds, at least 1 (Infinity: entries never expire)
 * @returns {boolean}
 * @throws {Error} when a setting is wrong; nothing changes then
 */
function caching(options = { status: false }) {
	const { status, defaultTtl } = readCachingOptions(options);
	if (status === true) {
		nopeRedis.SERVICE_START();
		cachingEnabled = true;
	} else if (status === false) {
		nopeRedis.SERVICE_KILL_SYNC();
		cachingEnabled = false;
	}
	nopeRedis.config({ defaultTtl });
	return true;
}

/**
 * The state of the cache of parsed texts.
 *
 * @returns {object}
 */
function caching_status() {
	return nopeRedis.stats({ showKeys: false, showTotal: true, showSize: true });
}

module.exports = { cacheKeyOf, cachedParse, keepParse, caching, caching_status, cachingFlush: nopeRedis.flushAll };
