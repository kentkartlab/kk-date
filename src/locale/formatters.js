// The names format() prints (dddd, MMMM, ...) and the locale/options of the toLocale*() methods.

const { boundedSet } = require('../core/bounded-set');
const { effectiveTimezone } = require('../core/instance');
const { GREEK_REGEX, nameFormatter, monthNames, monthsAmong, weekdayNames } = require('./printed-names');
const { resolveLocale } = require('./resolve');
const { displayed_names, global_config } = require('../../constants');

// Intl options per locale-aware name token. dd is a formatting-only token (never in
// format_types), made of the short weekday name (see weekdayNames()).
const name_token_options = {
	dddd: { weekday: 'long' },
	ddd: { weekday: 'short' },
	dd: { weekday: 'short' },
	MMMM: { month: 'long' },
	MMM: { month: 'short' },
};
const LETTER_REGEX = /\p{L}/u;
// A month next to a day, see compileFormat()
const IN_DATE = { 'MMMM in date': 'MMMM', 'MMM in date': 'MMM' };
const BEFORE_DAY = { 'MMMM before day': 'MMMM', 'MMM before day': 'MMM' };
const displayed_tokens = [...Object.keys(name_token_options), ...Object.keys(IN_DATE), ...Object.keys(BEFORE_DAY)];

/**
 * The name of a month or a weekday as format() prints it.
 *
 * @param {string} locale
 * @param {string} token - one of displayed_tokens
 * @param {number} index - month 0-11, or weekday 0-6 (0 = Sunday)
 * @returns {string}
 */
function displayedName(locale, token, index) {
	return displayedNames(locale, token)[index];
}

/**
 * All names of a token. They depend on nothing but the language: Intl is asked once.
 *
 * @param {string} locale
 * @param {string} token - one of displayed_tokens
 * @returns {string[]}
 */
function displayedNames(locale, token) {
	let tables = displayed_names.get(locale);
	if (tables === undefined) {
		tables = {};
		boundedSet(displayed_names, locale, tables);
	}
	let names = tables[token];
	if (names === undefined) {
		if (IN_DATE[token] !== undefined) {
			names = monthsInDate(locale, IN_DATE[token]);
		} else if (BEFORE_DAY[token] !== undefined) {
			tables.isInflected = tables.isInflected ?? isInflectedBeforeDay(locale);
			names = displayedNames(locale, tables.isInflected ? `${BEFORE_DAY[token]} in date` : BEFORE_DAY[token]);
		} else {
			names = token[0] === 'M' ? monthNames(locale, token) : weekdayNames(locale, token);
		}
		tables[token] = names;
	}
	return names;
}

/**
 * The months as they are written in a date. Most languages have no other form for that. The one Intl
 * prints is not taken when it is only a number ("1", with a separate "月"), nor when it only has a preposition
 * in front (Catalan "de gener", "d’abril": it belongs to the template). An abbreviation is the same everywhere, also
 * where Intl writes another one in a date ("15. Jan." in German, "Jan" alone): of the short names, only those that are
 * the full ones take the form of a date ("май", "15 мая").
 *
 * @param {string} locale
 * @param {string} token - MMMM or MMM
 * @returns {string[]}
 */
function monthsInDate(locale, token) {
	const formatter = nameFormatter(locale, { ...name_token_options[token], day: 'numeric', timeZone: 'UTC' });
	const names = displayedNames(locale, token);
	if (typeof formatter.formatToParts !== 'function') {
		return names;
	}
	const full_names = displayedNames(locale, 'MMMM');
	return monthsAmong(formatter).map(({ name, behind }, month) => {
		const alone = names[month];
		if (alone !== full_names[month] || !LETTER_REGEX.test(name)) {
			return alone;
		}
		// (Japanese numbers can be letters, too: "八", with a separate "月")
		const isNumber = alone === name + behind.slice(0, Math.max(alone.length - name.length, 0));
		const hasPreposition = name.endsWith(alone) && /[\s'’]$/.test(name.slice(0, -alone.length));
		return isNumber || hasPreposition ? alone : name;
	});
}

/**
 * Whether a month has the form of a date in front of a day as well. It has in the languages whose own dates are
 * written that way ("2024 m. sausio 15 d." in Lithuanian), and in Greek, where Intl has that form everywhere but in
 * front of a year. In all others "январь 15" is no date of the language, and the month is printed as it stands
 * alone, like in moment.
 *
 * @param {string} locale
 * @returns {boolean}
 */
function isInflectedBeforeDay(locale) {
	const date = nameFormatter(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
	if (typeof date.formatToParts !== 'function') {
		return false;
	}
	const order = date.formatToParts(0).map(({ type }) => type);
	return order.indexOf('month') < order.indexOf('day') || GREEK_REGEX.test(displayedNames(locale, 'MMMM')[0]);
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
	const locale = resolveLocale(orj_this.temp_config.locale);
	const timeZone = effectiveTimezone(orj_this);
	return { value: nameFormatter(locale, { ...options, timeZone }), id: `${locale}_${timeZone}_${template}` };
}

// locale tag -> what relativeFormatter() returns: the tags Intl accepts (bounded)
const relative_formatters = new Map();
const RELATIVE_UNITS = { second: 0, minute: 1, hour: 2, day: 3, month: 4, year: 5 };

/**
 * What fromNow() has of a language: the formatter with words ("yesterday"), the one without ("1 day ago"), which is
 * null until a text needs it, and the texts they gave. Asking for it is also the check of a locale: Intl is asked
 * once for each tag.
 *
 * @param {string} locale
 * @returns {{locale: string, words: Intl.RelativeTimeFormat, numbers: Intl.RelativeTimeFormat|null, texts: Map<number, string>}|null}
 * null in engines without Intl.RelativeTimeFormat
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
		formatter =
			typeof Intl.RelativeTimeFormat === 'function'
				? { locale, words: new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }), numbers: null, texts: new Map() }
				: null;
		if (typeof locale === 'string') {
			boundedSet(relative_formatters, locale, formatter);
		}
	}
	return formatter;
}

/**
 * A text of fromNow(). Intl takes most of the time of a call, so it is asked once for each text (bounded; all but the
 * years are fewer than 400).
 *
 * @param {object} formatter - of relativeFormatter()
 * @param {number} value
 * @param {'second'|'minute'|'hour'|'day'|'month'|'year'} unit
 * @param {boolean} inWords - whether it can be a word, where the language has one: "yesterday" instead of "1 day ago"
 * @returns {string}
 */
function relativeText(formatter, value, unit, inWords) {
	const key = value * 16 + RELATIVE_UNITS[unit] + (inWords ? 0 : 8);
	let text = formatter.texts.get(key);
	if (text === undefined) {
		if (!inWords && formatter.numbers === null) {
			formatter.numbers = new Intl.RelativeTimeFormat(formatter.locale, { numeric: 'always' });
		}
		text = (inWords ? formatter.words : formatter.numbers).format(value, unit);
		boundedSet(formatter.texts, key, text);
	}
	return text;
}

/**
 * Locale for the toLocale*() methods: the instance locale, else the global locale once it was
 * configured, else undefined (the runtime default — the behavior before any configuration).
 *
 * @param {KkDate} kk
 * @returns {string|undefined}
 */
function displayLocale(kk) {
	const { locale } = kk.temp_config;
	return locale || global_config.localeConfigured ? resolveLocale(locale) : undefined;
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
// What Intl.DateTimeFormat reads of its options, in the same order. Nothing else in them counts.
const INTL_OPTIONS = [
	'localeMatcher',
	'calendar',
	'numberingSystem',
	'hour12',
	'hourCycle',
	'timeZone',
	'weekday',
	'era',
	'year',
	'month',
	'day',
	'dayPeriod',
	'hour',
	'minute',
	'second',
	'fractionalSecondDigits',
	'timeZoneName',
	'formatMatcher',
	'dateStyle',
	'timeStyle',
];
const TIMEZONE = INTL_OPTIONS.indexOf('timeZone');
const NO_OPTIONS = {};
// method, locale and options -> formatter (bounded)
const locale_formatters = new Map();

/**
 * Whether the only argument of a toLocale*() method is the language: options are neither a text nor a list.
 *
 * @param {*} value
 * @returns {boolean}
 */
function isLanguage(value) {
	return typeof value === 'string' || Array.isArray(value) || (typeof Intl.Locale === 'function' && value instanceof Intl.Locale);
}

/**
 * The values of INTL_OPTIONS in an object, each read once. (Written out: looking the names up from the list, or
 * making an object of them, would make a call a fifth slower.)
 *
 * @param {Intl.DateTimeFormatOptions} options
 * @returns {Array<*>}
 */
function intlOptionValues(options) {
	return [
		options.localeMatcher,
		options.calendar,
		options.numberingSystem,
		options.hour12,
		options.hourCycle,
		options.timeZone,
		options.weekday,
		options.era,
		options.year,
		options.month,
		options.day,
		options.dayPeriod,
		options.hour,
		options.minute,
		options.second,
		options.fractionalSecondDigits,
		options.timeZoneName,
		options.formatMatcher,
		options.dateStyle,
		options.timeStyle,
	];
}

/**
 * The text of a toLocale*() method of Date. Date creates a formatter for each call, which takes a hundred
 * times as long as using it: here it is kept.
 *
 * @param {KkDate} kk
 * @param {'toLocaleString'|'toLocaleDateString'|'toLocaleTimeString'} method
 * @param {string|string[]|Intl.Locale|Intl.DateTimeFormatOptions|null} [locales] - the language, or the options
 * when they are the only argument. Without a language, also in an empty list, it is that of the instance
 * @param {Intl.DateTimeFormatOptions|null} [options] - the timezone is that of the instance unless they have one
 * @returns {string}
 */
function localeText(kk, method, locales, options = null) {
	const isOnlyOptions = options === null && !isLanguage(locales);
	let locale = isOnlyOptions ? null : (locales ?? null);
	if (locale !== null && typeof locale !== 'string') {
		const tags = Intl.getCanonicalLocales(locale);
		locale = tags.length === 0 ? null : tags;
	}
	locale = locale ?? displayLocale(kk);
	const values = intlOptionValues((isOnlyOptions ? locales : options) ?? NO_OPTIONS);
	values[TIMEZONE] = values[TIMEZONE] ?? effectiveTimezone(kk);

	// Texts are written with their length, so that no other language and options have the same key
	let key = typeof locale === 'string' ? `${method} ${locale.length} ${locale}` : `${method} [${locale}]`;
	let isKept = true;
	for (let i = 0; i < values.length; i++) {
		const value = values[i];
		if (value === undefined) {
			continue;
		}
		if (typeof value === 'string') {
			key += ` ${i} "${value.length} ${value}`;
		} else if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
			key += ` ${i} ${value}`;
		} else {
			isKept = false; // an object: Intl asks it for its text, which can be another one each time
		}
	}
	let formatter = isKept ? locale_formatters.get(key) : undefined;
	if (formatter === undefined) {
		const given = {};
		INTL_OPTIONS.forEach((name, i) => {
			given[name] = values[i];
		});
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
		if (isKept) {
			boundedSet(locale_formatters, key, formatter);
		}
	}
	return formatter.format(kk.date);
}

module.exports = { displayed_tokens, displayedName, dateTimeFormat, relativeFormatter, relativeText, localeText };
