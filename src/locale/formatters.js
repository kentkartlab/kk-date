// Intl name formatters (dddd, MMMM, ...) and the locale/options of the toLocale*() methods.

const { boundedSet } = require('../core/bounded-set');
const { effectiveTimezone } = require('../core/instance');
const { nameFormatter } = require('./names');
const { displayed_names, global_config } = require('../../constants');

// Intl options per locale-aware name token. dd is a formatting-only token (never in
// format_types): the short weekday name, sliced to 2 chars by displayedName.
const name_token_options = {
	dddd: { weekday: 'long' },
	ddd: { weekday: 'short' },
	dd: { weekday: 'short' },
	MMMM: { month: 'long' },
	MMM: { month: 'short' },
};
const LETTER_REGEX = /\p{L}/u;
// The same behind a day ("15 января"), see compileFormat()
const IN_DATE = { 'MMMM in date': 'MMMM', 'MMM in date': 'MMM' };
const displayed_tokens = [...Object.keys(name_token_options), ...Object.keys(IN_DATE)];

/**
 * The name of a month or a weekday as format() prints it. It depends on nothing but the language: Intl is
 * asked once, for all names of the token.
 *
 * @param {string} locale
 * @param {string} token - one of displayed_tokens
 * @param {number} index - month 0-11, or weekday 0-6 (0 = Sunday)
 * @returns {string}
 */
function displayedName(locale, token, index) {
	let tables = displayed_names.get(locale);
	if (tables === undefined) {
		tables = {};
		boundedSet(displayed_names, locale, tables);
	}
	let names = tables[token];
	if (names === undefined && IN_DATE[token] !== undefined) {
		names = monthsInDate(locale, IN_DATE[token]);
		tables[token] = names;
	}
	if (names === undefined) {
		const formatter = nameFormatter(locale, { ...name_token_options[token], timeZone: 'UTC' });
		names = [];
		for (let i = 0; i < (token[0] === 'M' ? 12 : 7); i++) {
			// 2024-01-07 is a Sunday
			const name = formatter.format(token[0] === 'M' ? Date.UTC(2024, i, 15) : Date.UTC(2024, 0, 7 + i));
			names.push(token === 'dd' ? name.slice(0, 2) : name); // (the closest to moment's "min" weekday names)
		}
		tables[token] = names;
	}
	return names[index];
}

/**
 * The months as they are written behind a day. Most languages have no other form for that. The one Intl
 * prints is not taken when it is only a number ("1", with a separate "月"), nor when it only has a preposition
 * in front (Catalan "de gener", "d’abril": it belongs to the template). Neither has an abbreviation another form: a short
 * name is only inflected when it is the full one ("май", "15 мая").
 *
 * @param {string} locale
 * @param {string} token - MMMM or MMM
 * @returns {string[]}
 */
function monthsInDate(locale, token) {
	const formatter = nameFormatter(locale, { ...name_token_options[token], day: 'numeric', timeZone: 'UTC' });
	return Array.from({ length: 12 }, (_, month) => {
		const alone = displayedName(locale, token, month);
		if (typeof formatter.formatToParts !== 'function' || alone !== displayedName(locale, 'MMMM', month)) {
			return alone;
		}
		const inDate = formatter.formatToParts(Date.UTC(2024, month, 15)).find(({ type }) => type === 'month')?.value;
		if (inDate === undefined || !LETTER_REGEX.test(inDate)) {
			return alone;
		}
		const hasPreposition = inDate.endsWith(alone) && /[\s'’]$/.test(inDate.slice(0, -alone.length));
		return hasPreposition ? alone : inDate;
	});
}

/**
 * The Intl formatter of a name token in the language and timezone of an instance. Only kept for
 * require('kk-date/functions'): format() uses displayedName().
 *
 * @param {KkDate} orj_this
 * @param {string} template - dddd, ddd, dd, MMMM or MMM
 * @returns {{value: Intl.DateTimeFormat, id: string}}
 */
function dateTimeFormat(orj_this, template) {
	const options = name_token_options[template];
	if (options === undefined) {
		throw new Error('unkown template for dateTimeFormat !');
	}
	const locale = orj_this.temp_config.locale || global_config.locale;
	const timeZone = effectiveTimezone(orj_this) || undefined;
	return { value: nameFormatter(locale, { ...options, timeZone }), id: `${locale}_${timeZone}_${template}` };
}

// locale tag -> its Intl.RelativeTimeFormat, or null in engines without: the tags Intl accepts (bounded)
const relative_formatters = new Map();

/**
 * The formatter of fromNow(). Asking for it is also the check of a locale: Intl is asked once for each tag.
 *
 * @param {string} locale
 * @returns {Intl.RelativeTimeFormat|null} null in engines without Intl.RelativeTimeFormat
 * @throws {Error} the one of Intl for a tag it rejects
 */
function relativeFormatter(locale) {
	let formatter = relative_formatters.get(locale);
	// (null is asked for again: an app can load a polyfill later)
	if (formatter === undefined || (formatter === null && typeof Intl.RelativeTimeFormat === 'function')) {
		if (typeof Intl.Locale === 'function') {
			new Intl.Locale(locale);
		}
		nameFormatter(locale, { month: 'long' });
		formatter = typeof Intl.RelativeTimeFormat === 'function' ? new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }) : null;
		if (typeof locale === 'string') {
			boundedSet(relative_formatters, locale, formatter);
		}
	}
	return formatter;
}

/**
 * Locale for the toLocale*() methods: the instance locale, else the global locale once it was
 * configured, else undefined (the runtime default — the behavior before any configuration).
 *
 * @param {KkDate} kk
 * @returns {string|undefined}
 */
function displayLocale(kk) {
	return kk.temp_config.locale || (global_config.localeConfigured ? global_config.locale : undefined);
}

const DATE_FIELDS = ['weekday', 'year', 'month', 'day'];
const TIME_FIELDS = ['dayPeriod', 'hour', 'minute', 'second', 'fractionalSecondDigits'];
const DATE_DEFAULTS = { year: 'numeric', month: 'numeric', day: 'numeric' };
const TIME_DEFAULTS = { hour: 'numeric', minute: 'numeric', second: 'numeric' };
// What each method of Date shows when none of the fields are in its options, and the style it does not take
const LOCALE_METHODS = {
	toLocaleString: { fields: [...DATE_FIELDS, ...TIME_FIELDS], defaults: { ...DATE_DEFAULTS, ...TIME_DEFAULTS }, not: null },
	toLocaleDateString: { fields: DATE_FIELDS, defaults: DATE_DEFAULTS, not: 'timeStyle' },
	toLocaleTimeString: { fields: TIME_FIELDS, defaults: TIME_DEFAULTS, not: 'dateStyle' },
};
// method, locale and options -> formatter (bounded)
const locale_formatters = new Map();

/**
 * The text of a toLocale*() method of Date. Date creates a formatter for each call, which takes a hundred
 * times as long as using it: here it is kept.
 *
 * @param {KkDate} kk
 * @param {'toLocaleString'|'toLocaleDateString'|'toLocaleTimeString'} method
 * @param {Intl.DateTimeFormatOptions|undefined} options - the timezone is that of the instance unless they
 * have one
 * @returns {string}
 */
function localeText(kk, method, options) {
	const locale = displayLocale(kk);
	const given = {};
	for (const name in options) {
		if (options[name] !== undefined) {
			given[name] = options[name];
		}
	}
	given.timeZone = given.timeZone ?? effectiveTimezone(kk);
	const key = `${method} ${locale} ${JSON.stringify(given)}`;
	let formatter = locale_formatters.get(key);
	if (formatter === undefined) {
		const { fields, defaults, not } = LOCALE_METHODS[method];
		const isComplete = given.dateStyle !== undefined || given.timeStyle !== undefined || fields.some((name) => given[name] !== undefined);
		try {
			formatter = given[not] === undefined ? new Intl.DateTimeFormat(locale, isComplete ? given : { ...given, ...defaults }) : null;
		} catch {
			formatter = null;
		}
		if (formatter === null) {
			return kk.date[method](locale, given); // throws the error of Date
		}
		boundedSet(locale_formatters, key, formatter);
	}
	return formatter.format(kk.date);
}

module.exports = { displayed_tokens, displayedName, dateTimeFormat, relativeFormatter, localeText };
