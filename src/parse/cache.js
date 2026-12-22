// Which parses the constructor's cache may store and reuse.

const { cc2 } = require('../core/digits');
const { configuredLanguage } = require('../locale/names');
const { ensureToday } = require('./capture');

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

/**
 * Whether a cached entry is a parse of this input that still holds. Keys are the raw text, so a
 * text can equal another input's key (a forced template's `${template}\u0001${text}`, a format
 * memo key): the entry must come from the same kind of parse (`p`: the forced template, or null).
 * A parse that depended on today's date or on the global locale's language (month/weekday names)
 * is only reused on the same date and under the same language.
 *
 * @param {{p: string|null, s: boolean, d: number, l: string|null}} cached
 * @param {string|null} template - the forced template of this construction (null: auto-detected)
 * @param {boolean} strict - whether this construction is strict (`s`: the one that stored the entry)
 * @returns {boolean}
 */
function isCachedParseCurrent(cached, template, strict) {
	if (cached.p !== template || cached.s !== strict || (cached.l !== null && cached.l !== configuredLanguage())) {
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
 * cheaper than a lookup; "YYYY-DD-MM" with a day above 12 is not); skipping their lookup also
 * keeps the cache's miss statistics meaningful.
 *
 * @param {string} date
 * @param {string|null} template
 * @returns {boolean}
 */
function isCacheableInput(date, template) {
	if (template !== null) {
		return !UNCACHED_FORMATS.has(template);
	}
	if (date.charCodeAt(2) === 58) {
		return false;
	}
	return !(date.length === 10 && date.charCodeAt(4) === 45 && date.charCodeAt(7) === 45 && cc2(date, 5) <= 12);
}

module.exports = { UNCACHED_FORMATS, isCachedParseCurrent, isCacheableInput };
