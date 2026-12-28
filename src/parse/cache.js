// Which parses the constructor's cache may store and reuse, and the settings of caching().

const { cc2 } = require('../core/digits');
const { configuredLanguage } = require('../locale/names');
const { ensureToday } = require('./capture');
const { isTimeText } = require('./numeric');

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
 * @param {string|null} template - the forced template of this construction (null: auto-detected)
 * @param {boolean} strict - whether this construction is strict (`s`: the one that stored the entry)
 * @param {string} disambiguation - of this construction (`a`: the one the entry depends on, or null)
 * @returns {boolean}
 */
function isCachedParseCurrent(cached, template, strict, disambiguation) {
	if (cached.p !== template || cached.s !== strict || (cached.a !== null && cached.a !== disambiguation)) {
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
 * cheaper than a lookup; "YYYY-DD-MM" with a day above 12 is not), nor are very long texts; skipping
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
		return !UNCACHED_FORMATS.has(template);
	}
	// (":" behind "14", "9" and "T14")
	if (date.charCodeAt(2) === 58 || ((date.charCodeAt(1) === 58 || date.charCodeAt(3) === 58) && isTimeText(date))) {
		return false;
	}
	return !(date.length === 10 && date.charCodeAt(4) === 45 && date.charCodeAt(7) === 45 && cc2(date, 5) <= 12);
}

const isGiven = (value) => value !== undefined && value !== null;
const foldName = (name) => name.replace(/[-_]/g, '').toLowerCase();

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
		const meant = ['status', 'defaultTtl'].find((known) => foldName(known) === foldName(name));
		if (meant !== undefined && isGiven(options[name]) && !isGiven(options[meant])) {
			throw new Error(`Unknown option '${name}': did you mean '${meant}'?`);
		}
	}
	if (isGiven(status) && typeof status !== 'boolean') {
		throw new Error('status must be a boolean');
	}
	if (isGiven(defaultTtl) && !(typeof defaultTtl === 'number' && defaultTtl > 0)) {
		throw new Error('defaultTtl must be a number of seconds above 0');
	}
	return { status, defaultTtl };
}

module.exports = { UNCACHED_FORMATS, isCachedParseCurrent, isCacheableInput, readCachingOptions };
