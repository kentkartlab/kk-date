// Month and weekday names in every language Intl has, for parsing and strict validation.

const { boundedSet } = require('../core/bounded-set');
const { iso6391_languages, other_languages, global_config, month_numbers, day_numbers } = require('../../constants');

const REGULAR_NAME_REGEX = /^[\p{L}\p{M}.]+$/u;
const LETTER_REGEX = /\p{L}/u;
// Words that go with a time. In some languages one is a month as well ("PM", "Est"): it only counts as a name
// when that language is the global one.
const TIME_WORDS = new Set(['t', 'am', 'pm', 'z', 'ut', 'utc', 'gmt', 'est', 'edt', 'cst', 'cdt', 'mst', 'mdt', 'pst', 'pdt']);
// "out", "no", "ok", "tom": the short names of many languages are everyday words in others
const SHORT_WORD_REGEX = /^[a-z]{1,3}\.?$/;
const SPECIAL_LETTER_REGEX = /ı|ß|\u0307/;

/**
 * The form names are compared in: lower case, with one kind of i. Upper-casing a Turkish or Azeri
 * name turns ı into I and i into İ, whose lower case is i and i + U+0307 ("KASIM", "NİSAN"). Greek has no
 * accents in capitals ("ΑΥΓΟΥΣΤΟΥ"), so they are left out, and ß becomes SS.
 *
 * @param {string} name
 * @returns {string}
 */
function foldName(name) {
	const lower = name.toLowerCase();
	const first = lower.charCodeAt(0);
	if (first >= 0x370 && first <= 0x3ff) {
		return lower
			.normalize('NFD')
			.replace(/\u0301/g, '')
			.normalize('NFC');
	}
	return SPECIAL_LETTER_REGEX.test(lower) ? lower.replace(/ı|i\u0307/g, 'i').replace(/ß/g, 'ss') : lower;
}

/**
 * A formatter for the names kk-date prints and reads. Dates are always Gregorian here, so the month
 * has to be, too: some locales default to another calendar ("fa": 15 January is in the month of Dey).
 *
 * @param {string} locale
 * @param {Intl.DateTimeFormatOptions} options
 * @returns {Intl.DateTimeFormat}
 */
function nameFormatter(locale, options) {
	return new Intl.DateTimeFormat(locale, { ...options, calendar: 'gregory' });
}

/**
 * Names by their folded form. Asking Intl for them costs about a tenth of a millisecond for each kind of
 * name, so nothing is asked for before a text needs it.
 *
 * @returns {{months: Map<string, number>, weekdays: Map<string, number>, weekday_sets: Map<string, number>,
 * forms: Object<string, Set<string>>, irregular: Map<string, Set<string>>}} months: 1-12, or 0 for a name that is a
 * different month in two languages; weekdays: 1 (Monday) - 7 (Sunday); weekday_sets: the days a name stands
 * for in any of the languages, as bits (Sunday = 1 << 0): "so" is Sunday in German and Saturday in Czech;
 * forms: the names format() prints for a token, for strict validation (like moment: MMMM and dddd long, MMM
 * and ddd short, dd the first two letters); irregular: names of more than one word of letters, as printed
 * ("tháng 1", "segunda-feira", "1月"), by the first two characters of their folded form
 */
function emptyTable() {
	return {
		months: new Map(),
		weekdays: new Map(),
		weekday_sets: new Map(),
		forms: { MMMM: new Set(), MMM: new Set(), dddd: new Set(), ddd: new Set(), dd: new Set() },
		irregular: new Map(),
	};
}

/**
 * Whether the engine has the names of a language (for others, Intl answers in the language of the system).
 *
 * @param {string} language
 * @returns {boolean}
 */
function isSupported(language) {
	const { supportedLocalesOf } = Intl.DateTimeFormat;
	return typeof supportedLocalesOf !== 'function' || supportedLocalesOf.call(Intl.DateTimeFormat, [language]).length > 0;
}

/**
 * Hands every month name of a language to `add`, as it is printed alone.
 *
 * @param {string} language
 * @param {(name: string, month: number, token: string) => void} add
 */
function eachMonthName(language, add) {
	const long = nameFormatter(language, { month: 'long' });
	const short = nameFormatter(language, { month: 'short' });
	for (let month = 1; month < 13; month++) {
		const date = new Date(2021, month, 0);
		add(long.format(date), month, 'MMMM');
		add(short.format(date), month, 'MMM');
	}
}

/**
 * Like eachMonthName(), for the form a month has in a date: "15 января", not "15 январь".
 *
 * @param {string} language
 * @param {(name: string, month: number, token: string) => void} add
 */
function eachMonthNameInDate(language, add) {
	for (const [style, token] of [
		['long', 'MMMM'],
		['short', 'MMM'],
	]) {
		const formatter = nameFormatter(language, { day: 'numeric', month: style, year: 'numeric' });
		if (typeof formatter.formatToParts !== 'function') {
			return;
		}
		for (let month = 1; month < 13; month++) {
			const part = formatter.formatToParts(new Date(2021, month, 0)).find(({ type }) => type === 'month');
			if (part !== undefined) {
				add(part.value, month, token);
			}
		}
	}
}

/**
 * Hands every weekday name of a language to `add`.
 *
 * @param {string} language
 * @param {(name: string, weekday: number, token: string) => void} add - weekday: 1 (Monday) - 7
 */
function eachWeekdayName(language, add) {
	const long = nameFormatter(language, { weekday: 'long' });
	const short = nameFormatter(language, { weekday: 'short' });
	for (let weekday = 1; weekday < 8; weekday++) {
		const date = new Date(2021, 1, weekday); // 1 February 2021 was a Monday
		add(long.format(date), weekday, 'dddd');
		add(short.format(date), weekday, 'ddd');
	}
}

/**
 * Notes that a table has a name.
 *
 * @param {Object} table
 * @param {string} name - as printed
 * @param {string} folded
 * @param {string} token
 */
function addForm(table, name, folded, token) {
	table.forms[token].add(folded);
	if (!REGULAR_NAME_REGEX.test(name) && LETTER_REGEX.test(name)) {
		const start = folded.slice(0, 2);
		table.irregular.set(start, (table.irregular.get(start) ?? new Set()).add(name));
	}
}

function addWeekday(table, name, weekday, token) {
	const folded = foldName(name);
	table.weekdays.set(folded, weekday);
	table.weekday_sets.set(folded, (table.weekday_sets.get(folded) ?? 0) | (1 << (weekday % 7)));
	addForm(table, name, folded, token);
	if (token === 'ddd') {
		addForm(table, name.slice(0, 2), foldName(name.slice(0, 2)), 'dd');
	}
}

/**
 * Adds a month name. One without any letter is none: some languages print the number of the month.
 *
 * @param {Object} table
 * @param {string} name
 * @param {number} month
 * @param {string} token
 */
function addMonth(table, name, month, token) {
	if (LETTER_REGEX.test(name)) {
		const folded = foldName(name);
		table.months.set(folded, month);
		addForm(table, name, folded, token);
	}
}

/**
 * The names of several languages. When two of them have the same one for different months, that of the
 * later language wins, and a name as it is printed alone wins over the form of another in a date.
 *
 * @param {string[]} languages
 * @yields {undefined} after each language, for the caller to do something else
 * @returns {Object} see emptyTable()
 */
function* tableOf(languages) {
	const table = emptyTable();
	for (const language of languages) {
		eachMonthName(language, (name, month, token) => addMonth(table, name, month, token));
		eachWeekdayName(language, (name, weekday, token) => addWeekday(table, name, weekday, token));
		yield;
	}
	const alone = new Map(table.months);
	for (const language of languages) {
		eachMonthNameInDate(language, (name, month, token) => {
			const known = alone.get(foldName(name));
			if (known === undefined || known === month) {
				addMonth(table, name, month, token);
			}
		});
		yield;
	}
	return table;
}

/**
 * A value that is calculated when it is needed, or in steps before.
 *
 * @param {() => Generator} calculate - returns the value
 * @returns {{step: () => boolean, get: () => *}} step: false once there is nothing left to do; get: the
 * value, after doing whatever is left
 */
function inSteps(calculate) {
	let work = null;
	let result = null;
	const step = () => {
		if (result === null) {
			work = work ?? calculate();
			const { done, value } = work.next();
			if (done) {
				result = value;
				work = null;
			}
		}
		return result === null;
	};
	const get = () => {
		while (result === null) {
			step();
		}
		return result;
	};
	return { step, get };
}

// The names of the common languages
const common_table = inSteps(() => tableOf(Object.keys(iso6391_languages).filter(isSupported)));

const knows = (table, folded) => table.months.has(folded) || table.weekdays.has(folded);

/**
 * The names of the other languages. One that is a different month in two of them is none: guessing would be
 * wrong half of the time. Neither are their short names in plain Latin letters (see SHORT_WORD_REGEX).
 *
 * @yields {undefined} after each language
 * @returns {Object} see emptyTable()
 */
function* tableOfOthers() {
	const table = emptyTable();
	const month = (name, number, token) => {
		const folded = foldName(name);
		if (!SHORT_WORD_REGEX.test(folded)) {
			const known = table.months.get(folded);
			addMonth(table, name, known === undefined || known === number ? number : 0, token);
		}
	};
	const weekday = (name, number, token) => {
		if (!SHORT_WORD_REGEX.test(foldName(name))) {
			addWeekday(table, name, number, token);
		}
	};
	for (const language of other_languages.filter(isSupported)) {
		eachMonthName(language, month);
		eachMonthNameInDate(language, month);
		eachWeekdayName(language, weekday);
		yield;
	}
	return table;
}

const other_table = inSteps(tableOfOthers);

/**
 * The table that says what a name means when the global language does not have it. A name the common
 * languages have keeps its meaning, whatever it is in another one ("Mac" is March in Malay, and in Basaa).
 *
 * @param {string} folded
 * @returns {Object} see emptyTable()
 */
function sharedTable(folded) {
	const common = common_table.get();
	return knows(common, folded) ? common : other_table.get();
}

/**
 * The global locale: its month and weekday names win when parsing.
 *
 * @returns {string}
 */
function configuredLanguage() {
	return global_config.locale || 'en';
}

// locale -> the names of that locale alone (bounded)
const language_tables = new Map();

/**
 * The names of one locale, which can be other ones than those of its language: "Jänner" in de-AT.
 *
 * @param {string} locale
 * @returns {Object} see emptyTable()
 */
function languageTable(locale) {
	let table = language_tables.get(locale);
	if (table === undefined) {
		table = inSteps(() => tableOf([locale])).get();
		boundedSet(language_tables, locale, table);
	}
	return table;
}

/**
 * Asks for the names of all languages, which otherwise happens when a text needs them.
 *
 * @yields {undefined} after each language
 */
function* prepareNames() {
	languageTable('en');
	languageTable(configuredLanguage());
	for (const table of [common_table, other_table]) {
		while (table.step()) {
			yield;
		}
	}
}

// Set whenever a name is resolved with the global language's preference: such a parse depends on the
// global locale, so the constructor's parse cache records it (see takeLocaleNamesUsed).
let locale_names_used = false;

/**
 * What a name means: in the global language, else in English, else in any other.
 *
 * @param {string} name
 * @param {'months'|'weekdays'} kind
 * @returns {number} 0 when it is unknown
 */
function numberOfName(name, kind) {
	const folded = foldName(name);
	locale_names_used = true;
	const own = languageTable(configuredLanguage())[kind].get(folded);
	if (own !== undefined) {
		return own;
	}
	if (TIME_WORDS.has(folded)) {
		return 0;
	}
	// English names mean the same in every language: no need for the tables of all languages yet
	return languageTable('en')[kind].get(folded) ?? sharedTable(folded)[kind].get(folded) ?? 0;
}

/**
 * Weekday name (any language of Intl, long or short form) to its day number, Sunday = 0.
 *
 * @param {string} dayName
 * @returns {number} 0-6, or -1 when the name is unknown
 */
function getWeekdayIndex(dayName) {
	const number = numberOfName(dayName, 'weekdays');
	return number === 0 ? -1 : number % 7;
}

/**
 * Month name (any language of Intl, long or short form, alone or as in a date) to its 1-based number.
 *
 * @param {string} monthName
 * @returns {number} 1-12, or 0 when the name is unknown
 */
function getMonthNumber(monthName) {
	return numberOfName(monthName, 'months');
}

/**
 * Whether a month name is one of the global language or of the common ones. Without a year, the name of any other
 * language is too little to make a date of a text: "5 masa" is 5 June in Ewe, and five tables in Turkish.
 *
 * @param {string} monthName
 * @returns {boolean}
 */
function isCommonMonth(monthName) {
	const folded = foldName(monthName);
	return languageTable(configuredLanguage()).months.has(folded) || common_table.get().months.has(folded);
}

/**
 * Whether a month or weekday name has the form a token formats (any language).
 *
 * @param {string} name
 * @param {string} token - MMMM, MMM, dddd, ddd or dd
 * @returns {boolean}
 */
function isNameOfForm(name, token) {
	const folded = foldName(name);
	return languageTable(configuredLanguage()).forms[token].has(folded) || sharedTable(folded).forms[token].has(folded);
}

// The last answers of irregularNamesIn(): a text is matched against several templates in a row
const last_irregular = { text: null, locale: null, common: null, all: null };

/**
 * The names in a text that are not a single word of letters, longest first.
 *
 * @param {string} text
 * @param {boolean} everyLanguage - false: only those of the common languages and of the global locale
 * @returns {string[]} as format() prints them
 */
function irregularNamesIn(text, everyLanguage) {
	const locale = configuredLanguage();
	if (last_irregular.text !== text || last_irregular.locale !== locale) {
		last_irregular.text = text;
		last_irregular.locale = locale;
		last_irregular.common = findIrregularNames(text, [common_table.get(), languageTable(locale)]);
		last_irregular.all = null;
	}
	if (!everyLanguage) {
		return last_irregular.common;
	}
	if (last_irregular.all === null) {
		last_irregular.all = findIrregularNames(text, [common_table.get(), languageTable(locale), other_table.get()]);
	}
	return last_irregular.all;
}

function findIrregularNames(text, tables) {
	const folded = foldName(text);
	const names = new Set();
	for (let i = 0; i < folded.length - 1; i++) {
		const start = folded.slice(i, i + 2);
		for (const table of tables) {
			const candidates = table.irregular.get(start);
			if (candidates !== undefined) {
				for (const name of candidates) {
					if (folded.startsWith(foldName(name), i)) {
						names.add(name);
					}
				}
			}
		}
	}
	return [...names].sort((a, b) => b.length - a.length);
}

/**
 * if valid will be turn english month name
 *
 * @param {string} monthName
 * @returns {string|Boolean}
 */
function isValidMonth(monthName) {
	const monthNumber = getMonthNumber(monthName);
	return monthNumber ? month_numbers[monthNumber] : false;
}

/**
 * Whether a word is a weekday name (long or short, any language) that does not stand for the given day in
 * any of them.
 *
 * @param {string} word
 * @param {number} weekday - 0-6, Sunday = 0
 * @returns {boolean} false for a word that is no weekday name
 */
function namesOtherWeekday(word, weekday) {
	const folded = foldName(word);
	const possible = (languageTable(configuredLanguage()).weekday_sets.get(folded) ?? 0) | (sharedTable(folded).weekday_sets.get(folded) ?? 0);
	return possible !== 0 && (possible & (1 << weekday)) === 0;
}

/**
 * if valid will be turn english day name
 *
 * @param {string} dayname
 * @returns {string|Boolean}
 */
function isValidDayName(dayname) {
	const number = numberOfName(dayname, 'weekdays');
	return number ? day_numbers[number] : false;
}

/**
 * Returns and clears whether a month/weekday name was resolved with the configured language's
 * preference since the last reset (see getMonthNumber/getWeekdayIndex).
 *
 * @returns {boolean}
 */
function takeLocaleNamesUsed() {
	const used = locale_names_used;
	locale_names_used = false;
	return used;
}

/**
 * Two-letter weekday form ("Fr") to its day number via the short names it abbreviates; the
 * configured locale's language first (across languages "Th" is Thursday in English but the
 * Vietnamese "Th 2".."Th 7" are Monday..Saturday).
 *
 * @param {string} name
 * @returns {number} 0-6, or -1 when ambiguous/unknown
 */
function getMinWeekdayIndex(name) {
	const start = foldName(name);
	const common = common_table.get();
	const table = common.forms.dd.has(start) ? common : other_table.get();
	const own = dayStartingWith(languageTable(configuredLanguage()), start);
	return own === -1 ? dayStartingWith(table, start) : own;
}

/**
 * The day all short weekday names that start with a text stand for.
 *
 * @param {Object} table
 * @param {string} start - folded
 * @returns {number} 0-6, or -1 when there is none or more than one
 */
function dayStartingWith(table, start) {
	let found = -1;
	for (const short of table.forms.ddd) {
		if (short.slice(0, 2) === start) {
			const index = getWeekdayIndex(short);
			if (found !== -1 && found !== index) {
				return -1;
			}
			found = index;
		}
	}
	return found;
}

module.exports = {
	TIME_WORDS,
	nameFormatter,
	isCommonMonth,
	prepareNames,
	irregularNamesIn,
	isNameOfForm,
	configuredLanguage,
	getWeekdayIndex,
	getMonthNumber,
	isValidMonth,
	isValidDayName,
	namesOtherWeekday,
	takeLocaleNamesUsed,
	getMinWeekdayIndex,
};
