// Month and weekday names in every language Intl has, for parsing and strict validation.

const { boundedSet } = require('../core/bounded-set');
const { nameFormatter, printedBy, monthNames, minWeekdayNames } = require('./printed-names');
const { isSupported, configuredLanguage } = require('./resolve');
const { iso6391_languages, other_languages, month_numbers, day_numbers } = require('../../constants');

const REGULAR_NAME_REGEX = /^[\p{L}\p{M}.]+$/u;
const LETTER_REGEX = /\p{L}/u;
// Words that go with a time. In some languages one is a month as well ("PM", "Est"): it only counts as a name
// when that language is the global one.
const TIME_WORDS = new Set(['t', 'am', 'pm', 'z', 'ut', 'utc', 'gmt', 'est', 'edt', 'cst', 'cdt', 'mst', 'mdt', 'pst', 'pdt']);
// Abbreviations that are common in English besides those of CLDR ("Tue", "Wed", "Thu"): 1 (Monday) - 7
const ENGLISH_WEEKDAYS = { tues: 2, weds: 3, thur: 4, thurs: 4 };
// "out", "no", "ok", "tom": the short names of many languages are everyday words in others
const SHORT_WORD_REGEX = /^[a-z]{1,3}\.?$/;
// The accents and other characters Unicode joins with the letter in front of them ("g" + U+0306 is "ğ"), and the letters
// it always takes apart. A text without any of them is composed; the names of Intl have none, except in languages of India.
const COMPOSABLE = [
	'\u0300-\u036f\u0653-\u0655\u093c\u0958-\u095f\u09be\u09d7\u09dc-\u09df\u0a33\u0a36\u0a59-\u0a5e\u0b3e\u0b56-\u0b5d\u0bbe\u0bd7',
	'\u0c56\u0cc2\u0cd5\u0cd6\u0d3e\u0d57\u0dca\u0dcf\u0ddf\u0f43-\u0fb9\u102e\u1161-\u11c2\u1b35\u3099\u309a\ufb1d-\ufb4e\ud804-\ud806',
].join('');
const COMPOSABLE_REGEX = new RegExp(`[${COMPOSABLE}]`);

/**
 * A text with every accent as part of its letter (Unicode NFC). In file names of macOS, for example, accents are
 * characters of their own ("g" + U+0306), which looks the same.
 *
 * @param {string} text
 * @returns {string}
 */
function composed(text) {
	return COMPOSABLE_REGEX.test(text) ? text.normalize('NFC') : text;
}

/**
 * The form names are compared in: lower case, with accents as part of the letters, one kind of i and one of space.
 * Upper-casing a Turkish or Azeri name turns ı into I and i into İ, whose lower case is i and i + U+0307 ("KASIM",
 * "NİSAN"). Greek has no accents in capitals ("ΑΥΓΟΥΣΤΟΥ"), and a dialytika instead ("ΜΑΪΟΣ" for "Μάιος"), so both are left out,
 * and ß becomes SS.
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
			.replace(/[\u0301\u0308]/g, '')
			.normalize('NFC');
	}
	// (a loop: a regular expression would compare every letter that is not Latin with all ranges of COMPOSABLE)
	let has_letter = false;
	let has_space = false;
	let has_accent = false;
	for (let i = 0; i < lower.length; i++) {
		const code = lower.charCodeAt(i);
		if (code < 0x300) {
			has_letter = has_letter || code === 0x131 || code === 0xdf; // ı, ß
			has_space = has_space || code === 0xa0;
		} else if (code < 0x370) {
			has_letter = true; // (i + U+0307)
			has_accent = true;
		} else if (code > 0x652) {
			has_accent = true; // perhaps. Greek, Cyrillic, Armenian, Hebrew and the common Arabic letters are below
		}
	}
	let folded = has_accent ? composed(lower) : lower;
	if (has_letter) {
		folded = folded.replace(/ı|i\u0307/g, 'i').replace(/ß/g, 'ss');
	}
	return has_space ? folded.replace(/\u00a0/g, ' ') : folded;
}

/**
 * Names by their folded form. Asking Intl for them costs about a tenth of a millisecond for each kind of
 * name, so nothing is asked for before a text needs it.
 *
 * @returns {{months: Map<string, number>, weekdays: Map<string, number>, weekday_sets: Map<string, number>,
 * min_weekday_sets: Map<string, number>, forms: Object<string, Set<string>>, irregular: Map<string, Map<string, string>>,
 * languages: Map<string, string>, disputed: Set<string>}} months:
 * 1-12, or 0 for a name that is a different month in two languages; weekdays: 1 (Monday) - 7 (Sunday); weekday_sets:
 * the days a name stands for in any of the languages, as bits (Sunday = 1 << 0): "so" is Sunday in German and Saturday in
 * Czech; min_weekday_sets: the same for the names of dd, which only a template with dd reads; forms: the names format()
 * prints for a token, for strict validation (like moment: MMMM and dddd long, MMM and ddd short); irregular: names of
 * more than one word of letters, as printed ("tháng 1", "segunda-feira", "1月"), with their folded form, by the first two
 * characters of that; languages: those that have the name of a month, separated by spaces ("agosto": "it pt es"); disputed: the names
 * that are different months in them ("listopada" is October in Croatian and November in Polish)
 */
function emptyTable() {
	return {
		months: new Map(),
		weekdays: new Map(),
		weekday_sets: new Map(),
		min_weekday_sets: new Map(),
		forms: { MMMM: new Set(), MMM: new Set(), dddd: new Set(), ddd: new Set() },
		irregular: new Map(),
		languages: new Map(),
		disputed: new Set(),
	};
}

/**
 * Hands every month name of a language to `add`, as it is printed alone.
 *
 * @param {string} language
 * @param {(name: string, month: number, token: string) => void} add
 */
function eachMonthName(language, add) {
	const long = monthNames(language, 'MMMM');
	const short = monthNames(language, 'MMM');
	for (let month = 1; month < 13; month++) {
		add(long[month - 1], month, 'MMMM');
		add(short[month - 1], month, 'MMM');
	}
}

// What is written as one word with a month: "ב" in front of it, "ren" behind
const PREFIX_REGEX = /\s(\S+)$/;
const SUFFIX_REGEX = /^(\S+)(?=\s|$)/;

/**
 * The letters of the text next to a month that are in the same word.
 *
 * @param {{value: string}|undefined} part - of formatToParts()
 * @param {RegExp} regex
 * @returns {string} '' when there are none
 */
function lettersIn(part, regex) {
	const text = part === undefined ? null : regex.exec(part.value);
	return text !== null && LETTER_REGEX.test(text[1]) && REGULAR_NAME_REGEX.test(text[1]) ? text[1] : '';
}

/**
 * Like eachMonthName(), for the form a month has in a date: "15 января", not "15 январь". Some languages have a
 * preposition or an ending in the same word, which is no part of the month for Intl: "15 בינואר" in Hebrew,
 * "urtarrilaren 15" in Basque.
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
			const parts = formatter.formatToParts(Date.UTC(2021, month, 0));
			const i = parts.findIndex(({ type }) => type === 'month');
			if (i !== -1) {
				const name = parts[i].value;
				const word = lettersIn(parts[i - 1], PREFIX_REGEX) + name + lettersIn(parts[i + 1], SUFFIX_REGEX);
				add(name, month, token);
				if (word !== name && LETTER_REGEX.test(name)) {
					add(word, month, token);
				}
			}
		}
	}
}

/**
 * Hands every weekday name of a language to `add`.
 *
 * @param {string} language
 * @param {(name: string, weekday: number, token: string, short?: string) => void} add - weekday: 1 (Monday) - 7; short: the
 * short name of the day, for the token dd
 */
function eachWeekdayName(language, add) {
	const long = nameFormatter(language, { weekday: 'long' });
	const short = nameFormatter(language, { weekday: 'short' });
	const short_names = [];
	for (let weekday = 1; weekday < 8; weekday++) {
		const date = Date.UTC(2021, 1, weekday); // 1 February 2021 was a Monday
		const name = printedBy(short, date);
		add(printedBy(long, date), weekday, 'dddd');
		add(name, weekday, 'ddd');
		short_names[weekday % 7] = name;
	}
	// Up to 5.2.0, dd was the first two letters in every language. They are still read ("Pz", Monday in Turkish), unless
	// they are another day now ("B." is Sunday in Azeri, "B.E." Monday).
	const min_names = minWeekdayNames(short.resolvedOptions().locale, short_names);
	short_names.forEach((name, i) => {
		const letters = name.slice(0, 2);
		add(min_names[i], i || 7, 'dd', name);
		if (!min_names.includes(letters)) {
			add(letters, i || 7, 'dd', name);
		}
	});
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
		table.irregular.set(start, (table.irregular.get(start) ?? new Map()).set(name, folded));
	}
}

function addWeekday(table, name, weekday, token) {
	const folded = foldName(name);
	const sets = token === 'dd' ? table.min_weekday_sets : table.weekday_sets;
	sets.set(folded, (sets.get(folded) ?? 0) | (1 << (weekday % 7)));
	if (token !== 'dd') {
		table.weekdays.set(folded, weekday);
		addForm(table, name, folded, token);
	}
}

/**
 * Adds a month name. One without any letter is none: some languages print the number of the month.
 *
 * @param {Object} table
 * @param {string} name
 * @param {number} month
 * @param {string} token
 * @param {string} language
 */
function addMonth(table, name, month, token, language) {
	if (LETTER_REGEX.test(name)) {
		const folded = foldName(name);
		addLanguage(table, folded, month, language);
		table.months.set(folded, month);
		addForm(table, name, folded, token);
	}
}

// Notes that a language has a name of a month (before it is added to the months)
function addLanguage(table, folded, month, language) {
	if ((table.months.get(folded) ?? month) !== month) {
		table.disputed.add(folded);
	}
	const known = table.languages.get(folded);
	if (known === undefined) {
		table.languages.set(folded, language);
	} else if (!known.split(' ').includes(language)) {
		table.languages.set(folded, `${known} ${language}`);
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
		eachMonthName(language, (name, month, token) => addMonth(table, name, month, token, language));
		eachWeekdayName(language, (name, weekday, token) => addWeekday(table, name, weekday, token));
		if (language === 'en') {
			for (const [name, weekday] of Object.entries(ENGLISH_WEEKDAYS)) {
				table.weekdays.set(name, weekday);
				table.weekday_sets.set(name, 1 << weekday);
			}
		}
		yield;
	}
	const alone = new Map(table.months);
	for (const language of languages) {
		eachMonthNameInDate(language, (name, month, token) => {
			const folded = foldName(name);
			const known = alone.get(folded);
			if (known === undefined || known === month) {
				addMonth(table, name, month, token, language);
			} else {
				addLanguage(table, folded, month, language);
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
			const generator = work ?? calculate();
			work = null; // (one that throws cannot go on: the next call starts again)
			const { done, value } = generator.next();
			if (done) {
				result = value;
			} else {
				work = generator;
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
	let current = '';
	const month = (name, number, token) => {
		const folded = foldName(name);
		if (!SHORT_WORD_REGEX.test(folded)) {
			const known = table.months.get(folded);
			addMonth(table, name, known === undefined || known === number ? number : 0, token, current);
		}
	};
	const weekday = (name, number, token, short = name) => {
		if (!SHORT_WORD_REGEX.test(foldName(short))) {
			addWeekday(table, name, number, token);
		}
	};
	for (const language of other_languages.filter(isSupported)) {
		current = language;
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
 * Asks for the names of the languages, which otherwise happens when a text needs them.
 *
 * @param {boolean} everyLanguage - false: only English, the global language and the common ones
 * @yields {undefined} after each language
 */
function* prepareNames(everyLanguage) {
	languageTable('en');
	languageTable(configuredLanguage());
	yield;
	for (const table of everyLanguage ? [common_table, other_table] : [common_table]) {
		while (table.step()) {
			yield;
		}
	}
}

// Set whenever a name is resolved with the global language's preference: such a parse depends on the
// global locale, so the constructor's parse cache records it (see takeLocaleNamesUsed).
let locale_names_used = false;

/**
 * The names of the global locale, for a parse.
 *
 * @returns {Object} see emptyTable()
 */
function ownTable() {
	locale_names_used = true;
	return languageTable(configuredLanguage());
}

/**
 * The global language, for a parse (see ownTable()).
 *
 * @returns {string}
 */
function languageOfParse() {
	locale_names_used = true;
	return configuredLanguage();
}

/**
 * What a name means: in the global language, else in English, else in any other.
 *
 * @param {string} name
 * @param {'months'|'weekdays'} kind
 * @returns {number} 0 when it is unknown
 */
function numberOfName(name, kind) {
	const folded = foldName(name);
	const own = ownTable()[kind].get(folded);
	if (own !== undefined) {
		return own;
	}
	if (TIME_WORDS.has(folded)) {
		return 0;
	}
	// English names mean the same in every language: no need for the tables of all languages yet
	const english = languageTable('en')[kind].get(folded);
	if (english !== undefined) {
		return english;
	}
	return canBeName(folded) ? (sharedTable(folded)[kind].get(folded) ?? 0) : 0;
}

/**
 * Whether a word has a letter, as all names have ("۱ش" is Sunday in Persian). The tables of all languages are not needed for the time
 * in "15 January 2024 10:30", which is looked up where a weekday can be. (Digits and signs are characters up to 64: names that
 * start with a letter need no regular expression)
 *
 * @param {string} folded
 * @returns {boolean}
 */
function canBeName(folded) {
	return folded.charCodeAt(0) > 64 || LETTER_REGEX.test(folded);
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
	return ownTable().months.has(folded) || common_table.get().months.has(folded);
}

/**
 * Whether a text ends with the name of a month or a weekday, in the global language or a common one.
 *
 * @param {string} text
 * @returns {boolean}
 */
function endsWithCommonName(text) {
	const folded = foldName(text.slice(text.lastIndexOf(' ') + 1));
	return knows(ownTable(), folded) || knows(languageTable('en'), folded) || knows(common_table.get(), folded);
}

/**
 * Whether one of the common languages or the global one has both names (that of the weekday also as dd prints it), or the weekday is
 * English. A short name of a weekday is an everyday word in other languages: "St" is Wednesday in Czech, but "15 May St" a street.
 *
 * @param {string} monthName
 * @param {string} dayName
 * @returns {boolean}
 */
function haveCommonLanguage(monthName, dayName) {
	// ("feb" and "tis" are "feb." and "tis" in Swedish, "mag" and "ven." are "mag" and "ven" in Italian)
	const spellings = (name) => {
		const folded = foldName(name);
		return [folded, folded.endsWith('.') ? folded.slice(0, -1) : `${folded}.`];
	};
	const [months_of_text, days_of_text] = [spellings(monthName), spellings(dayName)];
	const day = days_of_text[0];
	const hasBoth = ({ months, weekdays, min_weekday_sets }) =>
		months_of_text.some((name) => months.has(name)) && days_of_text.some((name) => weekdays.has(name) || min_weekday_sets.has(name));
	if (!canBeName(day)) {
		return false;
	}
	if (languageTable('en').weekdays.has(day) || hasBoth(languageTable('en')) || hasBoth(ownTable())) {
		return true;
	}
	// Only the languages that have the month are asked for their own names, and none for a word that is a weekday nowhere
	const common = common_table.get();
	if (!days_of_text.some((name) => common.weekday_sets.has(name) || common.min_weekday_sets.has(name))) {
		return false;
	}
	const languages = months_of_text.flatMap((name) => common.languages.get(name)?.split(' ') ?? []);
	return languages.some((language) => hasBoth(languageTable(language)));
}

/**
 * The languages that have one of the months a text names: the common ones, or else the others.
 *
 * @param {string} text
 * @param {boolean} areCommon - false: the others, for the names no common language has (see sharedTable())
 * @returns {string[]}
 */
function languagesOfMonths(text, areCommon) {
	const common = common_table.get();
	const { languages } = areCommon ? common : other_table.get();
	const words = text.match(/[\p{L}\p{M}]+(?:\.[\p{L}\p{M}]+)*/gu) ?? []; // ("ม.ค.")
	const names = [...words, ...irregularNamesIn(text, !areCommon)].map(foldName);
	const found = new Set();
	for (const name of names) {
		for (const form of [name, `${name}.`]) {
			if (languages.has(form) && (areCommon || !common.languages.has(form))) {
				for (const language of languages.get(form).split(' ')) {
					found.add(language);
				}
			}
		}
	}
	return [...found];
}

/**
 * Whether two languages have a name for different months.
 *
 * @param {string} folded
 * @param {boolean} areCommon - see languagesOfMonths()
 * @returns {boolean}
 */
function isDisputedMonth(folded, areCommon) {
	return (areCommon ? common_table : other_table).get().disputed.has(folded);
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
	if (token === 'dd') {
		return minWeekdays(folded) !== 0;
	}
	return ownTable().forms[token].has(folded) || sharedTable(folded).forms[token].has(folded);
}

// The names are looked for at every place of a text. None of the texts that can have one is longer (see
// MAX_VALIDATION_INPUT_LENGTH in validate/dynamic.js).
const MAX_TEXT_LENGTH = 256;
// The last answers of irregularNamesIn(): a text is matched against several templates in a row
const last_irregular = { text: null, locale: null, common: null, all: null };

/**
 * The names in a text that are not a single word of letters, longest first.
 *
 * @param {string} text
 * @param {boolean} everyLanguage - false: only those of the common languages and of the global locale
 * @returns {string[]} as format() prints them; none for a text that is too long to be a date
 */
function irregularNamesIn(text, everyLanguage) {
	if (text.length > MAX_TEXT_LENGTH) {
		return [];
	}
	const locale = configuredLanguage();
	locale_names_used = true;
	if (last_irregular.text !== text || last_irregular.locale !== locale) {
		last_irregular.common = findIrregularNames(text, [common_table.get(), languageTable(locale)]);
		last_irregular.all = null;
		last_irregular.text = text; // (after them: Intl can fail)
		last_irregular.locale = locale;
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
				for (const [name, folded_name] of candidates) {
					if (folded.startsWith(folded_name, i)) {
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
 * The days a weekday name (long or short) stands for in any language: "so" is Sunday in German and Saturday in Czech.
 *
 * @param {string} name
 * @returns {number} as bits (Sunday = 1 << 0), 0 for a word that is no weekday name
 */
function weekdaysOfName(name) {
	const folded = foldName(name);
	if (!canBeName(folded)) {
		return 0;
	}
	return (ownTable().weekday_sets.get(folded) ?? 0) | (sharedTable(folded).weekday_sets.get(folded) ?? 0);
}

/**
 * Whether a weekday name can be that of a date: in the global language when it has the name, else in English, else in
 * any other.
 *
 * @param {string} name
 * @param {number} weekday - 0-6, Sunday = 0
 * @returns {boolean}
 */
function canBeWeekday(name, weekday) {
	const folded = foldName(name);
	const english = languageTable('en').weekday_sets;
	const days = ownTable().weekday_sets.get(folded) ?? english.get(folded) ?? sharedTable(folded).weekday_sets.get(folded) ?? 0;
	return (days & (1 << weekday)) !== 0;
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
 * The days a name of dd ("Fr") stands for: in the language of the configured locale, else in any other (across
 * languages "Th" is Thursday in English, but up to 5.2.0 it was Monday to Saturday in Vietnamese).
 *
 * @param {string} folded
 * @returns {number} as bits (Sunday = 1 << 0), 0 when it is none
 */
function minWeekdays(folded) {
	const own = ownTable().min_weekday_sets.get(folded);
	return own ?? common_table.get().min_weekday_sets.get(folded) ?? other_table.get().min_weekday_sets.get(folded) ?? 0;
}

/**
 * Whether a word is a name of dd in the global language or in English ("Tu"). In all languages, too many everyday words are.
 *
 * @param {string} word
 * @returns {boolean}
 */
function isOwnMinWeekday(word) {
	const folded = foldName(word);
	return ownTable().min_weekday_sets.has(folded) || languageTable('en').min_weekday_sets.has(folded);
}

/**
 * Whether a name of dd stands for a weekday.
 *
 * @param {string} name
 * @param {number} weekday - 0-6, Sunday = 0
 * @returns {boolean}
 */
function isMinWeekday(name, weekday) {
	return (minWeekdays(foldName(name)) & (1 << weekday)) !== 0;
}

module.exports = {
	REGULAR_NAME_REGEX,
	TIME_WORDS,
	nameFormatter,
	composed,
	foldName,
	languageTable,
	languageOfParse,
	languagesOfMonths,
	isDisputedMonth,
	isCommonMonth,
	endsWithCommonName,
	haveCommonLanguage,
	prepareNames,
	irregularNamesIn,
	isNameOfForm,
	configuredLanguage,
	getWeekdayIndex,
	getMonthNumber,
	isValidMonth,
	isValidDayName,
	weekdaysOfName,
	canBeWeekday,
	takeLocaleNamesUsed,
	isMinWeekday,
	isOwnMinWeekday,
};
