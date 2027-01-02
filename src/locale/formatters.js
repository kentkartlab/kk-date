// What is displayed in a language: the names format() prints (dddd, MMMM, ...), the texts of fromNow() and those of the toLocale*() methods.

const { boundedSet, makeRoom, TIMEZONE_CACHE_LIMIT } = require('../core/bounded-set');
const { dateTimeFormat, instantForIntl, mapOfAnswers } = require('../core/intl');
const { effectiveTimezone } = require('../core/instance');
const { LETTER_REGEX } = require('../core/letters');
const { MAX_DATE_MS } = require('../core/numbers');
const { firstSpelling, isTimezone } = require('../timezone/offset');
const { toWallClock } = require('../timezone/wall-clock');
const { GREEK_REGEX, WEEKDAYS, nameFormatter, monthNames, monthsAmong, weekdayNames } = require('./printed-names');
const { resolveLocale } = require('./resolve');
const { displayed_names, global_config } = require('../../constants');

// Intl options per locale-aware name token. dd is a formatting-only token (never in
// format_types), made of the short weekday name (see weekdayNames()).
const nameTokenOptions = {
	dddd: { weekday: 'long' },
	ddd: { weekday: 'short' },
	dd: { weekday: 'short' },
	MMMM: { month: 'long' },
	MMM: { month: 'short' },
};
// A month next to a day and a weekday next to anything, see compileFormat()
const IN_DATE = { 'MMMM in date': 'MMMM', 'MMM in date': 'MMM', 'dddd in date': 'dddd' };
const BEFORE_DAY = { 'MMMM before day': 'MMMM', 'MMM before day': 'MMM' };
const displayedTokens = [...Object.keys(nameTokenOptions), ...Object.keys(IN_DATE), ...Object.keys(BEFORE_DAY)];

/**
 * The name of a month or a weekday as format() prints it.
 *
 * @param {string} locale
 * @param {string} token - see displayedNames()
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
 * @param {string} token - one of displayedTokens, and with a period behind it: the names without theirs, which the template has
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
		if (token.endsWith('.')) {
			names = displayedNames(locale, token.slice(0, -1)).map((name) => (name.endsWith('.') ? name.slice(0, -1) : name));
		} else if (IN_DATE[token] !== undefined) {
			names = token === 'dddd in date' ? weekdaysInDate(locale) : monthsInDate(locale, IN_DATE[token]);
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
 * The months as they are written in a date: "15 мая" in Russian ("май" alone), "3. März" and "3. Okt." in German, where "Mär" and "Okt" are
 * the abbreviations that stand alone. Most languages have no other form for that. What Intl prints is not taken when it is only a number
 * ("1") or a part of the name that stands alone ("八", with a separate "月"), nor when it only has a preposition in front (Catalan "de gener",
 * "d’abril": it belongs to the template).
 *
 * @param {string} locale
 * @param {string} token - MMMM or MMM
 * @returns {string[]}
 */
function monthsInDate(locale, token) {
	const formatter = nameFormatter(locale, { ...nameTokenOptions[token], day: 'numeric' });
	const names = displayedNames(locale, token);
	if (typeof formatter.formatToParts !== 'function') {
		return names;
	}
	return monthsAmong(formatter).map(({ name, front, behind }, month) => {
		const alone = names[month];
		const isPart = !name.includes(alone) && (front + name + behind).includes(alone);
		const hasPreposition = name.endsWith(alone) && /[\s'’]$/.test(name.slice(0, -alone.length));
		return !LETTER_REGEX.test(name) || isPart || hasPreposition ? alone : name;
	});
}

/**
 * The full names of the weekdays as they are written in a date: the same words, but in small letters in Latvian, Mongolian, Turkmen and
 * Ossetian. Where Intl has another word or spelling there ("Ọjọ́ Ajé" for "Ajé" in Yoruba, "maanantaina" for "maanantai" in Finnish), it is the
 * name alone, which is right in both places.
 *
 * @param {string} locale
 * @returns {string[]} Sunday first
 */
function weekdaysInDate(locale) {
	const names = displayedNames(locale, 'dddd');
	const formatter = nameFormatter(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
	if (typeof formatter.formatToParts !== 'function') {
		return names;
	}
	return WEEKDAYS.map((date, i) => {
		const name = formatter.formatToParts(date).find(({ type }) => type === 'weekday')?.value;
		return name?.toLowerCase() === names[i].toLowerCase() ? name : names[i];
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
	const date = nameFormatter(locale, { day: 'numeric', month: 'long', year: 'numeric' });
	if (typeof date.formatToParts !== 'function') {
		return false;
	}
	const order = date.formatToParts(0).map(({ type }) => type);
	return order.indexOf('month') < order.indexOf('day') || GREEK_REGEX.test(displayedNames(locale, 'MMMM')[0]);
}

// locale tag -> what relativeFormatter() returns: the tags Intl accepts (bounded)
const relativeFormatters = mapOfAnswers();
const RELATIVE_UNITS = { second: 0, minute: 1, hour: 2, day: 3, month: 4, year: 5 };

/**
 * What fromNow() has of a language: the formatter with words ("yesterday"), the one without ("1 day ago"), which is
 * null until a text needs it, and the texts they gave. Asking for it is also the check of a locale: Intl is asked
 * once for each tag.
 *
 * @param {string} locale
 * @returns {{RelativeTimeFormat: Function, print: Function|undefined, locale: string, words: Intl.RelativeTimeFormat,
 * numbers: Intl.RelativeTimeFormat|null, texts: Map<number, string>}|null} the first two say who answers (for all others, intl.js knows it);
 * null in engines without Intl.RelativeTimeFormat
 * @throws {Error} the one of Intl for a tag it rejects
 */
function relativeFormatter(locale) {
	const RelativeTimeFormat = globalThis.Intl?.RelativeTimeFormat;
	const print = RelativeTimeFormat?.prototype?.format;
	let formatter = relativeFormatters.get(locale);
	// (an app can load a polyfill later, and a test takes a mock away again)
	if (formatter === undefined || formatter.RelativeTimeFormat !== RelativeTimeFormat || formatter.print !== print) {
		// (used, as Rollup takes a `new Intl.Locale()` on its own for one without an effect, and removes it)
		const tag = typeof Intl.Locale === 'function' ? String(new Intl.Locale(locale)) : locale;
		nameFormatter(tag, { month: 'long' });
		const words = typeof RelativeTimeFormat === 'function' ? new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }) : null;
		formatter = { RelativeTimeFormat, print, locale, words, numbers: null, texts: new Map() };
		if (typeof locale === 'string') {
			boundedSet(relativeFormatters, locale, formatter);
		}
	}
	return formatter.words && formatter;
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
const [TIMEZONE, TIMEZONE_NAME, TIME_STYLE] = ['timeZone', 'timeZoneName', 'timeStyle'].map((name) => INTL_OPTIONS.indexOf(name));
const STYLES_WITHOUT_TIMEZONE = new Set([undefined, 'short', 'medium']);
const NO_OPTIONS = {};
// method, locale and options -> formatter (bounded)
const localeFormatters = mapOfAnswers();

/**
 * Whether the only argument of a toLocale*() method is the language: options are neither a text nor a list, nor an Intl.Locale. (That one by its
 * name, as one of an iframe is no instance of the Intl.Locale here. Nothing is read from options but what Date reads.)
 *
 * @param {*} value
 * @returns {boolean}
 */
function isLanguage(value) {
	if (typeof value === 'string' || Array.isArray(value)) {
		return true;
	}
	const isPlain = typeof value !== 'object' || value === null || Object.getPrototypeOf(value) === Object.prototype;
	return !isPlain && Object.prototype.toString.call(value) === '[object Intl.Locale]';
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
	const ownTimezone = effectiveTimezone(kk); // (notices that Intl is another one)
	const isOnlyOptions = options === null && !isLanguage(locales);
	let locale = isOnlyOptions ? null : (locales ?? null);
	if (locale !== null && typeof locale !== 'string') {
		const tags = Intl.getCanonicalLocales(locale);
		locale = tags.length === 0 ? null : tags;
	}
	locale = locale ?? displayLocale(kk);
	const values = intlOptionValues((isOnlyOptions ? locales : options) ?? NO_OPTIONS);
	const timezone = values[TIMEZONE] ?? ownTimezone;
	values[TIMEZONE] = typeof timezone === 'string' ? firstSpelling(timezone) : timezone;
	let ms = kk.date.getTime();
	if (typeof timezone === 'string' && values[TIMEZONE_NAME] === undefined && STYLES_WITHOUT_TIMEZONE.has(values[TIME_STYLE])) {
		// The text does not name the timezone: one formatter prints the clocks of all of them. (Each one needs 25 to 50 KB, and takes as long to
		// make as twenty texts. Not next to the ends of the range of Date, where the clock can show a time beyond it)
		const wall = isTimezone(timezone) ? toWallClock(timezone, ms) : Number.NaN;
		if (Math.abs(wall) <= MAX_DATE_MS) {
			values[TIMEZONE] = 'UTC';
			ms = wall;
		}
	}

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
	let formatter = isKept ? localeFormatters.get(key) : undefined;
	if (formatter === undefined) {
		const given = {};
		INTL_OPTIONS.forEach((name, i) => {
			given[name] = values[i];
		});
		const { fields, defaults, not } = LOCALE_METHODS[method];
		const isComplete = given.dateStyle !== undefined || given.timeStyle !== undefined || fields.some((name) => given[name] !== undefined);
		try {
			if (isKept && given[not] === undefined && makeRoom(localeFormatters, TIMEZONE_CACHE_LIMIT)) {
				formatter = dateTimeFormat(locale, isComplete ? given : { ...given, ...defaults });
				localeFormatters.set(key, formatter);
			}
		} catch {
			// (Date throws the same)
		}
		if (formatter === undefined) {
			// (not a formatter of our own: V8 keeps one that was asked for its format() until it looks for all garbage)
			return kk.date[method](locale, { ...given, timeZone: timezone });
		}
	}
	return formatter.format(instantForIntl(ms));
}

module.exports = { displayedTokens, displayedName, relativeFormatter, relativeText, localeText };
