// Month and weekday names in every language Intl has, for parsing and strict validation.

const { boundedSet, remembered } = require('../core/bounded-set');
const { UPPER_A } = require('../core/characters');
const { getDayOfWeek, isRealDate } = require('../calendar/fields');
const { intl, noteIntl, mapOfAnswers, onIntlForgotten, forgetIntl } = require('../core/intl');
const { late, LETTER_REGEX } = require('../core/letters');
const { NO_NAME, REGULAR_NAME_REGEX, nameFormatter, printedBy, monthNames, minWeekdayNames } = require('./printed-names');
const { otherNames } = require('./other-names');
const { isSupported, configuredLanguage } = require('./resolve');
const { common_languages, other_languages, day_numbers } = require('../../constants');

// The days of a week as bits
const EVERY_DAY = 0b1111111;
const ARABIC_REGEX = /[\u0600-\u06ff]/;
// Words that go with a time. In some languages one is a month as well ("PM", "Est"): it only counts as a name
// when that language is the global one.
const TIME_WORDS = new Set(['t', 'am', 'pm', 'z', 'ut', 'utc', 'gmt', 'est', 'edt', 'cst', 'cdt', 'mst', 'mdt', 'pst', 'pdt']);
// Abbreviations that are common in English besides those of CLDR ("Tue", "Wed", "Thu"): 1 (Monday) - 7
const ENGLISH_WEEKDAYS = { tues: 2, weds: 3, thur: 4, thurs: 4 };
// "out", "no", "ok", "tom": the short names of many languages are everyday words in others, and "m2" is February in Rombo
const SHORT_WORD_REGEX = /^[a-z]{1,3}\d{0,2}\.?$/;
const LATIN_WORD_REGEX = /^[a-z]+\.?$/;
// The accents and other characters Unicode joins with the letter in front of them ("g" + U+0306 is "ğ"), and the letters
// it always takes apart. A text without any of them is composed; the names of Intl have none, except in languages of India. And what can be
// left out (see OPTIONAL_REGEX).
// (With two backslashes: a tool that makes the source smaller writes the characters themselves otherwise, and in a page that is not in
// UTF-8 they are no range)
const COMPOSABLE = [
	'\\u0300-\\u036f\\u0640\\u064b-\\u0655\\u093c\\u0958-\\u095f\\u09be\\u09d7\\u09dc-\\u09df\\u0a33\\u0a36\\u0a59-\\u0a5e\\u0b3e\\u0b56-\\u0b5d\\u0bbe\\u0bd7',
	'\\u0c56\\u0cc2\\u0cd5\\u0cd6\\u0d3e\\u0d57\\u0dca\\u0dcf\\u0ddf\\u0f43-\\u0fb9\\u102e\\u1161-\\u11c2\\u1b35\\u200c\\u200d\\u3099\\u309a\\ufb1d-\\ufb4e\\ud804-\\ud806',
].join('');
const COMPOSABLE_REGEX = new RegExp(`[${COMPOSABLE}]`);
// The vowel signs of Arabic, which are hardly ever written ("تمّوز"), its line that makes a word longer, and the two characters that only say
// whether two letters are joined, which many keyboards do not have ("سه‌شنبه", "തിങ്കളാഴ്‌ച"). Unicode ignores all of them when it compares texts
const OPTIONAL_REGEX = /[\u0640\u064b-\u0652\u200c\u200d]/g;
// Letters that are written with one of several characters, by what a keyboard has: the apostrophe of a word (Ukrainian, Breton, Hawaiian) and
// the geresh of Hebrew; the comma and the cedilla below s and t in Romanian; yeh, kaf and heh, which Arabic and Persian have characters of their
// own for; the alef, whose hamza or madda is often left out; and the period of an abbreviation, which Hindi has a sign of its own for. The first of
// each group is the one names are compared with
const SAME_LETTERS = [
	"'\u2019\u2018\u02bc\u02bb\u05f3",
	'şș',
	'ţț',
	'\u064a\u0649\u06cc',
	'\u0643\u06a9',
	'\u0647\u0629',
	'\u0627\u0623\u0625\u0622',
	'.\u0970',
];
const lettersLike = new Map(SAME_LETTERS.flatMap((letters) => [...letters].map((letter) => [letter, letters])));
// the character codes of all but the first of each group -> the first
const firstLetters = new Map(SAME_LETTERS.flatMap(([first, ...others]) => others.map((letter) => [letter.charCodeAt(0), first])));

/**
 * A text with the first letter of each group of SAME_LETTERS. (Without a regular expression, which takes twice as long for a name)
 *
 * @param {string} text
 * @returns {string}
 */
function withFirstLetters(text) {
	let changed = '';
	let from = 0;
	for (let i = 0; i < text.length; i++) {
		const first = firstLetters.get(text.charCodeAt(i));
		if (first !== undefined) {
			changed += text.slice(from, i) + first;
			from = i + 1;
		}
	}
	return from === 0 ? text : changed + text.slice(from);
}

/**
 * A text with every accent as part of its letter (Unicode NFC), and without the marks nobody has to write. In file names of macOS, for
 * example, accents are characters of their own ("g" + U+0306), which looks the same.
 *
 * @param {string} text
 * @returns {string}
 */
function composed(text) {
	return COMPOSABLE_REGEX.test(text) ? text.normalize('NFC').replace(OPTIONAL_REGEX, '') : text;
}

/**
 * The form names are compared in: lower case, with accents as part of the letters, one kind of i, of space and of SAME_LETTERS.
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
	let hasLetter = false;
	let hasSpace = false;
	let hasAccent = false;
	let hasOther = false;
	for (let i = 0; i < lower.length; i++) {
		const code = lower.charCodeAt(i);
		if (code < 0x300) {
			hasLetter = hasLetter || code === 0x131 || code === 0xdf; // ı, ß
			hasSpace = hasSpace || code === 0xa0;
			hasOther = hasOther || code > 0x218; // perhaps: ș, ț, ʻ, ʼ
		} else if (code < 0x370) {
			hasLetter = true; // (i + U+0307)
			hasAccent = true;
		} else if (code > 0x5f2) {
			hasOther = true; // perhaps
			hasAccent = hasAccent || code > 0x64a || code === 0x640; // perhaps. Cyrillic, Armenian, Hebrew and the common Arabic letters are below
		}
	}
	let folded = hasAccent ? composed(lower) : lower;
	if (hasOther || hasAccent) {
		folded = withFirstLetters(folded); // (a comma below can have become a part of its letter)
	}
	if (hasLetter) {
		folded = folded.replace(/ı|i\u0307/g, 'i').replace(/ß/g, 'ss');
	}
	return hasSpace ? folded.replace(/\u00a0/g, ' ') : folded;
}

/**
 * Names by their folded form. Asking Intl for them costs about a tenth of a millisecond for each kind of
 * name, so nothing is asked for before a text needs it.
 *
 * @returns {{months: Map<string, number>, weekdays: Map<string, number>, weekdaySets: Map<string, number>,
 * minWeekdaySets: Map<string, number>, printedMin: Map<string, number>, forms: Object<string, Set<string>>, irregular: Map<number, Map<string, string>>,
 * languages: Map<string, string>, disputed: Set<string>, longer: Object<string, Map<string, string[]>>}} months:
 * 1-12, or 0 for a name that is a different month in two languages; weekdays: 1 (Monday) - 7 (Sunday); weekdaySets:
 * the days a name stands for in any of the languages, as bits (Sunday = 1 << 0): "so" is Sunday in German and Saturday in
 * Czech; minWeekdaySets: the same for the names of dd, which only a template with dd reads; printedMin: those of them format('dd') prints; forms: the names format()
 * prints for a token, for strict validation (like moment: MMMM and dddd long, MMM and ddd short); irregular: names of
 * more than one word of letters, as printed ("tháng 1", "segunda-feira", "1月"), with their folded form, by startAt() of
 * that; languages: those that have the name of a month, separated by spaces ("agosto": "it pt es"); disputed: the names
 * that are different months in them ("listopada" is October in Croatian and November in Polish); longer: the answers of longerNames()
 */
function emptyTable() {
	return {
		months: new Map(),
		weekdays: new Map(),
		weekdaySets: new Map(),
		minWeekdaySets: new Map(),
		printedMin: new Map(),
		forms: { MMMM: new Set(), MMM: new Set(), dddd: new Set(), ddd: new Set() },
		irregular: new Map(),
		languages: new Map(),
		disputed: new Set(),
		longer: { months: new Map(), weekdaySets: new Map(), minWeekdaySets: new Map() },
	};
}

/**
 * Hands every month name of a language to `add`, as it is printed alone.
 *
 * @param {string} language
 * @param {(name: string, month: number, token: string) => void} add
 * @returns {boolean} false when the engine does not have the names of this language (that of the weekdays is "Thu" then, in every form)
 */
function eachMonthName(language, add) {
	const long = monthNames(language, 'MMMM');
	if (long[0] === NO_NAME) {
		return false;
	}
	const short = monthNames(language, 'MMM');
	for (let month = 1; month < 13; month++) {
		add(long[month - 1], month, 'MMMM');
		add(short[month - 1], month, 'MMM');
	}
	return true;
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

// The languages in which a weekday has another form in a date, too: "sunnuntaina 18. elokuuta" in Finnish, for "sunnuntai". (The others are not
// asked for it, which would take as long as for all their names. Ukrainian has it only in older data of Intl: "неділю, 18 серпня")
const LANGUAGES_WITH_WEEKDAY_IN_DATE = new Set(['brx', 'cy', 'fi', 'km', 'nn', 'shn', 'uk', 'xh', 'yo']);

// In the place of a token: a name that is read like those of dd, and not printed
const NOT_PRINTED_DD = 'dd not printed';

/**
 * Hands every weekday name of a language to `add`, alone and as in a date.
 *
 * @param {string} language
 * @param {(name: string, weekday: number, token: string, short?: string) => void} add - weekday: 1 (Monday) - 7; short: the
 * short name of the day, for the token dd
 */
function eachWeekdayName(language, add) {
	const long = nameFormatter(language, { weekday: 'long' });
	const short = nameFormatter(language, { weekday: 'short' });
	const shortNames = [];
	for (let weekday = 1; weekday < 8; weekday++) {
		const date = Date.UTC(2021, 1, weekday); // 1 February 2021 was a Monday
		const name = printedBy(short, date);
		add(printedBy(long, date), weekday, 'dddd');
		add(name, weekday, 'ddd');
		shortNames[weekday % 7] = name;
	}
	if (LANGUAGES_WITH_WEEKDAY_IN_DATE.has(language.split('-')[0]) && typeof long.formatToParts === 'function') {
		for (const [style, token] of [
			['long', 'dddd'],
			['short', 'ddd'],
		]) {
			const formatter = nameFormatter(language, { weekday: style, day: 'numeric', month: style, year: 'numeric' });
			for (let weekday = 1; weekday < 8; weekday++) {
				const { value } = formatter.formatToParts(Date.UTC(2021, 1, weekday)).find(({ type }) => type === 'weekday');
				add(value, weekday, token);
			}
		}
	}
	// Up to 5.2.0, dd was the first two letters in every language. They are still read ("qu", Wednesday and Thursday in Portuguese), unless
	// they are another day now ("B." is Sunday in Azeri, "B.E." Monday).
	const minNames = minWeekdayNames(short.resolvedOptions().locale, shortNames);
	shortNames.forEach((name, i) => {
		const letters = name.slice(0, 2);
		add(minNames[i], i || 7, 'dd', name);
		if (!minNames.includes(letters)) {
			add(letters, i || 7, NOT_PRINTED_DD, name);
		}
	});
}

// Five days are a number and "شنبه", Saturday, in Persian: "پنجشنبه". People also write them as two words
const PERSIAN_WEEKDAY_REGEX = /(.)\u200c?(\u0634\u0646\u0628\u0647)$/;
// What can be left out behind an abbreviation: the geresh of Hebrew ("אוג׳"), and the period of one that is not only letters ("de gen." in Catalan;
// for all others see otherSpelling())
const SIGN_AT_END_REGEX = late(String.raw`\u05f3$|[^\p{L}\p{M}.].*\.$`, 'u');

/**
 * A name as it is printed, and as people write it as well.
 *
 * @param {string} name
 * @returns {string[]}
 */
function spellingsOf(name) {
	if (PERSIAN_WEEKDAY_REGEX.test(name)) {
		return [name, name.replace(PERSIAN_WEEKDAY_REGEX, '$1 $2')];
	}
	return SIGN_AT_END_REGEX.test(name) ? [name, name.slice(0, -1)] : [name];
}

/**
 * Two characters of a text as a number: to look at every place of a text that way takes a fifth of the time of texts of two characters. (Two places
 * can have the same one)
 *
 * @param {string} text
 * @param {number} at
 * @returns {number}
 */
const startAt = (text, at) => (text.charCodeAt(at) << 14) ^ text.charCodeAt(at + 1);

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
	// (the apostrophe of "пʼятниця" is a letter for Unicode, and the others are none)
	if (!(REGULAR_NAME_REGEX.test(name) && REGULAR_NAME_REGEX.test(folded)) && LETTER_REGEX.test(name)) {
		const start = startAt(folded, 0);
		table.irregular.set(start, (table.irregular.get(start) ?? new Map()).set(name, folded));
	}
}

function addWeekday(table, printed, weekday, token) {
	const { weekdays, weekdaySets, minWeekdaySets, printedMin } = table;
	const isShortest = token === 'dd' || token === NOT_PRINTED_DD;
	const sets = isShortest ? minWeekdaySets : weekdaySets;
	for (const name of spellingsOf(printed)) {
		const folded = foldName(name);
		sets.set(folded, (sets.get(folded) ?? 0) | (1 << (weekday % 7)));
		if (token === 'dd') {
			printedMin.set(folded, sets.get(folded));
		} else if (!isShortest) {
			weekdays.set(folded, weekday);
			addForm(table, name, folded, token);
		}
	}
}

/**
 * Adds a month name. One without any letter is none: some languages print the number of the month.
 *
 * @param {Object} table
 * @param {string} printed
 * @param {number} month
 * @param {string} token
 * @param {string} language
 */
function addMonth(table, printed, month, token, language) {
	if (LETTER_REGEX.test(printed)) {
		for (const name of spellingsOf(printed)) {
			const folded = foldName(name);
			addLanguage(table, folded, month, language);
			table.months.set(folded, month);
			addForm(table, name, folded, token);
		}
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

const REGION_REGEX = /-[A-Z]{2}$/;

/**
 * Whether the abbreviation of a region is no name in the rest of its language: "jui." is June in Morocco, and MySQL prints "jui" in July. "Set" is
 * September in Peru, and "Set 1" for all others the first set of a match. Three plain letters can be anything, longer names and others are clear.
 *
 * @param {string} name
 * @param {string} locale
 * @returns {boolean}
 */
const isOnlyInRegion = (name, locale) => REGION_REGEX.test(locale) && SHORT_WORD_REGEX.test(foldName(name));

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
	const named = [];
	const own = languages[languages.length - 1];
	const addMonthOf = (language, name, month, token) => {
		if (language === own || !isOnlyInRegion(name, language)) {
			addMonth(table, name, month, token, language);
		}
	};
	for (const language of languages) {
		if (!eachMonthName(language, (name, month, token) => addMonthOf(language, name, month, token))) {
			yield;
			continue;
		}
		named.push(language);
		eachWeekdayName(language, (name, weekday, token) => addWeekday(table, name, weekday, token));
		if (language === 'en') {
			for (const [name, weekday] of Object.entries(ENGLISH_WEEKDAYS)) {
				table.weekdays.set(name, weekday);
				table.weekdaySets.set(name, 1 << weekday);
			}
		}
		yield;
	}
	const alone = new Map(table.months);
	for (const language of named) {
		eachMonthNameInDate(language, (name, month, token) => {
			const folded = foldName(name);
			const known = alone.get(folded);
			if (known === undefined || known === month) {
				addMonthOf(language, name, month, token);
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
 * @returns {{step: () => boolean, get: () => *, forget: () => void}} step: false once there is nothing left to do; get: the
 * value, after doing whatever is left; forget: the next call starts again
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
	const forget = () => {
		work = null;
		result = null;
	};
	return { step, get, forget };
}

// The names of the common languages, and those of them the engine did not have
let missingLanguages = [];
const commonTable = inSteps(() => {
	missingLanguages = common_languages.filter((language) => !isSupported(language));
	return tableOf(common_languages.filter((language) => !missingLanguages.includes(language)));
});
onIntlForgotten(commonTable.forget);

const TWO_PERIODS_REGEX = /\.\.$/;
// The last answer of otherSpelling(): a word is looked for in several tables, each of them by the same text (whose hash is calculated once)
const lastSpelling = { folded: '', other: '.' };

/**
 * The other spelling of an abbreviation: "janv" for "janv.", and "janv." for "janv". People write both, whichever a language prints.
 *
 * @param {string} folded
 * @returns {string} itself with more than one period at its end
 */
function otherSpelling(folded) {
	if (lastSpelling.folded !== folded) {
		lastSpelling.other = !folded.endsWith('.') ? `${folded}.` : TWO_PERIODS_REGEX.test(folded) ? folded : folded.slice(0, -1);
		lastSpelling.folded = folded;
	}
	return lastSpelling.other;
}

/**
 * What a table has for a name.
 *
 * @param {Map<string, number>} names
 * @param {string} folded
 * @param {boolean} [isEither] - whether it can be in its other spelling
 * @returns {number|undefined}
 */
const inEither = (names, folded, isEither = true) => names.get(folded) ?? (isEither ? names.get(otherSpelling(folded)) : undefined);

const knows = (table, folded, isEither) => (inEither(table.months, folded, isEither) ?? inEither(table.weekdays, folded, isEither)) !== undefined;

/**
 * The names of the other languages. One that is a different month in two of them is none: guessing would be
 * wrong half of the time. Neither are their short names in plain Latin letters (see SHORT_WORD_REGEX).
 *
 * @yields {undefined} after each language
 * @returns {Object} see emptyTable(); leftOut: another one, with these short names
 */
function* tableOfOthers() {
	const table = { ...emptyTable(), leftOut: emptyTable() };
	let current = '';
	const month = (name, number, token) => {
		const folded = foldName(name);
		const known = table.months.get(folded) ?? number;
		addMonth(SHORT_WORD_REGEX.test(folded) ? table.leftOut : table, name, known === number ? number : 0, token, current);
	};
	const weekday = (name, number, token, short = name) =>
		addWeekday(SHORT_WORD_REGEX.test(foldName(short)) ? table.leftOut : table, name, number, token);
	for (const language of other_languages.filter(isSupported)) {
		current = language;
		if (eachMonthName(language, month)) {
			eachMonthNameInDate(language, month);
			eachWeekdayName(language, weekday);
		}
		yield;
	}
	return table;
}

const otherTable = inSteps(tableOfOthers);
onIntlForgotten(otherTable.forget);

// All names that are different months in two of the common languages begin like this: "lipanj" is June in Croatian and "lipiec" July in Polish,
// "srpanj" July and "srpen" August in Czech, "listopad" October in Croatian and November in both. (No language is asked for its names to know it)
const DISPUTED_REGEX = /^(?:lip|lis|srp)/i;

// The abbreviations that are a name or an everyday word of another language without their period: "Gwen" (September in Breton), and in Russian those of
// Ukrainian ("лист": a sheet, "трав": of herbs, "серп": a sickle, "груд": of heaps, "лип": of lime trees), Kazakh ("там": there, "мам": of mothers)
// and Chuvash ("нар": of bunks). They are found in what Intl prints for all languages
const EVERYDAY_WORDS = new Set(['gwen', 'груд', 'лип', 'лист', 'мам', 'нар', 'серп', 'там', 'трав']);

/**
 * Whether a name of another language than the global one is also taken in its other spelling. In a text, a word of up to three Latin letters
 * can be anything ("out" is no "out.", October in Portuguese, and "mag." no "mag", May in Italian), and so can EVERYDAY_WORDS; in a template, its
 * place says that it is a name. A disputed one only counts as it is printed: "lip." is neither the "lip" of Croatian, June, nor that of Polish, July.
 *
 * @param {string} folded
 * @param {boolean} isInTemplate
 * @returns {boolean}
 */
const hasTwoSpellings = (folded, isInTemplate) =>
	(isInTemplate ? folded.length > 1 : !SHORT_WORD_REGEX.test(folded) && !EVERYDAY_WORDS.has(folded)) &&
	!TIME_WORDS.has(otherSpelling(folded)) &&
	!DISPUTED_REGEX.test(folded);

/**
 * What a name means when the global language does not have it. A name the common languages have keeps its meaning, whatever
 * it is in another one ("Mac" is March in Malay, and in Basaa).
 *
 * @template T
 * @param {string} folded
 * @param {boolean} isInTemplate - see hasTwoSpellings()
 * @param {(table: Object, isEither: boolean) => T} find - table: see emptyTable(); isEither: whether the name can be in its other spelling
 * @returns {T}
 */
function findShared(folded, isInTemplate, find) {
	const isEither = hasTwoSpellings(folded, isInTemplate);
	const common = commonTable.get();
	if (knows(common, folded, isEither)) {
		return find(common, isEither);
	}
	noteIntl();
	if (intl.isReplaced && missingLanguages.some(isSupported)) {
		forgetIntl(); // (a polyfill has loaded another language)
		return findShared(folded, isInTemplate, find);
	}
	// ("sett." is September in Romansh, and "sett" a word in English)
	return find(otherTable.get(), isEither && (isInTemplate || !LATIN_WORD_REGEX.test(folded)));
}

// The regions and scripts in which a language has other names than those it prints without them, as Intl has them. (Not Konkani in Latin letters,
// whose "Mon" is a Tuesday, and not Persian in Afghanistan, which is one of the other languages. For their short names see isOnlyInRegion())
const regionalNames = {
	__proto__: null, // (see minWeekdayNames)
	ar: 'DZ IQ MA MR',
	az: 'Cyrl',
	bn: 'IN',
	bs: 'Cyrl',
	de: 'AT',
	es: 'PE',
	ff: 'Adlm',
	fr: 'CA MA',
	hi: 'Latn',
	kk: 'Arab',
	ks: 'Deva',
	kxv: 'Deva Orya Telu',
	pa: 'Arab',
	pt: 'PT',
	sd: 'Deva',
	se: 'FI',
	shi: 'Latn',
	sr: 'Latn Cyrl-BA Cyrl-ME',
	uz: 'Arab Cyrl',
	yo: 'BJ',
	zh: 'Hant',
};

/**
 * Adds the names other libraries write in a language ("Mrz" in German, "Cts" in Turkish).
 *
 * @param {Object} table - of the language
 * @param {string} language
 */
function addOtherNames(table, language) {
	for (const [token, names] of Object.entries(otherNames[language] ?? {})) {
		for (const [, name, number] of names.matchAll(/(\D+)(\d+) ?/g)) {
			if (token[0] === 'M') {
				addMonth(table, name, +number, token, language);
			} else {
				addWeekday(table, name, +number, token === 'dd' ? NOT_PRINTED_DD : token);
			}
		}
	}
}

// locale -> the names of that locale alone (bounded)
const languageTables = mapOfAnswers();

/**
 * The names of one locale, and those its language has in other regions: "Jänner" is January in Austria, and "تموز" July in Lebanon.
 *
 * @param {string} locale
 * @returns {Object} see emptyTable()
 */
const languageTable = remembered(languageTables, (locale) => {
	const [language] = locale.split('-');
	const regions = regionalNames[language]?.split(' ').map((region) => `${language}-${region}`) ?? [];
	// (its own names win, see tableOf())
	const table = inSteps(() => tableOf([...regions.filter(isSupported), locale])).get();
	addOtherNames(table, language);
	return table;
});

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
	for (const table of everyLanguage ? [commonTable, otherTable] : [commonTable]) {
		while (table.step()) {
			yield;
		}
	}
}

// Set whenever a name is resolved with the global language's preference: such a parse depends on the
// global locale, so the constructor's parse cache records it (see takeLocaleNamesUsed).
let localeNamesUsed = false;

/**
 * The names of the global locale, for a parse.
 *
 * @returns {Object} see emptyTable()
 */
function ownTable() {
	localeNamesUsed = true;
	return languageTable(configuredLanguage());
}

/**
 * The global language, for a parse (see ownTable()).
 *
 * @returns {string}
 */
function languageOfParse() {
	localeNamesUsed = true;
	return configuredLanguage();
}

/**
 * What a name means: in the global language, else in English, else in any other.
 *
 * @param {string} name
 * @param {'months'|'weekdays'} kind
 * @param {boolean} [isInTemplate] - see hasTwoSpellings()
 * @returns {number} 0 when it is unknown
 */
function numberOfName(name, kind, isInTemplate = false) {
	const folded = foldName(name);
	// (no English name has a period)
	const own = inEither(ownTable()[kind], folded, configuredLanguage() !== 'en');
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
	if (!canBeName(folded)) {
		return 0;
	}
	const common = commonTable.get()[kind].get(folded);
	if (common !== undefined) {
		return common; // (nearly always, and there is no need to look for another spelling)
	}
	return findShared(folded, isInTemplate, (table, isEither) => inEither(table[kind], folded, isEither)) ?? 0;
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
	return folded.charCodeAt(0) >= UPPER_A || LETTER_REGEX.test(folded);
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
 * @param {boolean} [isInTemplate] - see hasTwoSpellings()
 * @returns {number} 1-12, or 0 when the name is unknown
 */
function getMonthNumber(monthName, isInTemplate) {
	return numberOfName(monthName, 'months', isInTemplate);
}

/**
 * The month an English abbreviation is in the global language when that is another one: "Jan" is June in Sesotho.
 *
 * @param {string} name
 * @param {number} month - what it is in English
 * @returns {number} 1-12; 0 in nearly all languages
 */
function monthUnlikeEnglish(name, month) {
	const own = languageTable(languageOfParse()).months.get(name.toLowerCase()) ?? month;
	return own === month ? 0 : own;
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
	return (inEither(ownTable().months, folded) ?? inEither(commonTable.get().months, folded, hasTwoSpellings(folded, false))) !== undefined;
}

// The names of months that are everyday words of English and can stand behind a number: November in Sorbian ("5 now"), January in Czech ("5 LED"),
// September in Italian ("5 Set"). "here" is October in Breton, which writes it without a period. (Not "ago", August in Spanish and Italian: in English
// it needs a unit, and "5 ago" can only be a date. And not "set." and "out.", as Portuguese writes them)
const ENGLISH_WORDS = new Set(['here', 'here.', 'led', 'lip', 'mat', 'me', 'met', 'now', 'pro', 'set']);

/**
 * Whether the month of a text without a year is rather a word of English. It is a month when its language is the global one, and next to the whole name
 * of a weekday in it: "Mercʼher 21 Here" can only be Breton.
 *
 * @param {string} monthName
 * @param {string|null} [dayName] - null when the text has none
 * @returns {boolean}
 */
function isEnglishWord(monthName, dayName = null) {
	const folded = foldName(monthName);
	if (!ENGLISH_WORDS.has(folded) || inEither(ownTable().months, folded) !== undefined) {
		return false;
	}
	const isWholeDay = dayName !== null && dayName.length > 3 && !languageTable('en').weekdays.has(foldName(dayName));
	return !(isWholeDay && haveCommonLanguage(monthName, dayName));
}

/**
 * @param {string} name
 * @returns {boolean} whether it is one of a month or a weekday in the global language or in a common one
 */
function isCommonName(name) {
	const folded = foldName(name);
	return knows(ownTable(), folded, true) || knows(commonTable.get(), folded, hasTwoSpellings(folded, false));
}

/**
 * Whether a text ends with the name of a month or a weekday, in the global language or a common one.
 *
 * @param {string} text
 * @returns {boolean}
 */
function endsWithCommonName(text) {
	const word = text.slice(text.lastIndexOf(' ') + 1);
	return knows(languageTable('en'), foldName(word), true) || isCommonName(word);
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
		return [folded, otherSpelling(folded)];
	};
	const [monthsOfText, daysOfText] = [spellings(monthName), spellings(dayName)];
	const day = daysOfText[0];
	const hasBoth = ({ months, weekdays, minWeekdaySets }) =>
		monthsOfText.some((name) => months.has(name)) && daysOfText.some((name) => weekdays.has(name) || minWeekdaySets.has(name));
	if (!canBeName(day)) {
		return false;
	}
	if (languageTable('en').weekdays.has(day) || hasBoth(languageTable('en')) || hasBoth(ownTable())) {
		return true;
	}
	// Only the languages that have the month are asked for their own names, and none for a word that is a weekday nowhere
	const common = commonTable.get();
	if (!daysOfText.some((name) => common.weekdaySets.has(name) || common.minWeekdaySets.has(name))) {
		return false;
	}
	return languagesWithMonth(monthsOfText).some((language) => hasBoth(languageTable(language)));
}

/**
 * @param {string[]} spellings - of the name of a month, folded
 * @returns {string[]} the common languages that have it
 */
const languagesWithMonth = (spellings) => spellings.flatMap((name) => commonTable.get().languages.get(name)?.split(' ') ?? []);

/**
 * The month of a date whose name is another month in a second common language. A weekday next to it is in one of the two: "ponedjeljak,
 * 21 listopada 2024" is Croatian. If both languages have it ("pon"), it has to be that of the date. If neither has ("Monday"), the global language
 * decides about a name of its own, else the date has to be on this day, and without a weekday it has to exist: only October has a 31st.
 *
 * @param {number} month - 1-12, what getMonthNumber() says
 * @param {string} monthName
 * @param {string|null} dayName - null when the text has none
 * @param {number} year - -1 when the text has none
 * @param {number} day - the same
 * @returns {number} 1-12, or 0 when the weekday is wrong in both
 */
function monthOfDate(month, monthName, dayName, year, day) {
	if (!DISPUTED_REGEX.test(monthName)) {
		return month;
	}
	const [name, weekday] = [foldName(monthName), foldName(dayName ?? '')];
	const hasWeekday = ({ weekdaySets, minWeekdaySets }) => (inEither(weekdaySets, weekday) ?? inEither(minWeekdaySets, weekday)) !== undefined;
	const own = ownTable();
	const isOwn = inEither(own.months, name) !== undefined;
	const tables = languagesWithMonth([name, otherSpelling(name)]).map(languageTable);
	const withWeekday = isOwn && hasWeekday(own) ? [own] : tables.filter(hasWeekday);
	const months = [...new Set((withWeekday.length > 0 ? withWeekday : tables).map((table) => inEither(table.months, name)))];
	if (months.length === 1) {
		return months[0];
	}
	if (months.length === 0 || (isOwn && withWeekday.length === 0) || day === -1) {
		return month;
	}
	const days = dayName === null ? 0 : weekdaysOfName(dayName, true) | minWeekdays(weekday);
	const isRight = (each) => (days === 0 || year === -1 ? isRealDate(2000, each, day) : (days & (1 << getDayOfWeek(year, each, day))) !== 0);
	const right = months.filter(isRight);
	return right.length === 1 ? right[0] : days === 0 || year === -1 ? month : 0; // (any other word is a label: "Meeting, 21 listopada 2024")
}

/**
 * Whether a word is a timezone, or AM or PM, and no weekday of the global language: "EST" in all languages. In capitals also where it is one, as "ut" in
 * Slovak. It is never a month, as "Est" of Cornish: see withPlainMonth() in parse/text-rules.js.
 *
 * @param {string} word
 * @returns {boolean}
 */
const isWordOfTime = (word) => TIME_WORDS.has(word.toLowerCase()) && (!isOwnWeekday(word) || (word.length > 1 && word === word.toUpperCase()));

const NUMBER_AND_WORD_REGEX = late(String.raw`\d?[\p{L}\p{M}]+\.?`, 'gu');

/**
 * monthOfDate() for a text that can have its weekday anywhere: "3. lip 2024 (ponedjeljak)", "środa, 2024-lip-03".
 *
 * @param {number} month - 1-12, what getMonthNumber() says
 * @param {string} text
 * @param {number} year - -1 when the text has none
 * @param {number} day - the same
 * @returns {number} 1-12, or 0 when the weekday is wrong in both languages
 */
function monthOfText(month, text, year, day) {
	// (with a digit in front of it, a word is the suffix of an ordinal, "31st", or the month, "31lip2024")
	// (next to a time, "UT" is a timezone, and not the Tuesday of Croatian: "5 lis 2008 07:14 UT")
	const hasTime = /\d:\d\d/.test(text);
	const words = text.match(NUMBER_AND_WORD_REGEX).filter((word) => !(hasTime && isWordOfTime(word)));
	const monthName = words.map((word) => word.replace(/^\d/, '')).find((word) => DISPUTED_REGEX.test(word));
	if (monthName === undefined) {
		return month;
	}
	const isWeekday = (word) => haveCommonLanguage(monthName, word) || (word.length > 4 && isValidDayName(word) !== false);
	const weekday = words.find((word) => word !== monthName && !/^\d/.test(word) && isWeekday(word));
	return weekday === undefined ? month : monthOfDate(month, monthName, weekday, year, day);
}

// The same name is written with other letters in Pashto and Urdu ("جنوري", "جنوری"), in Dogri and Hindi ("जन.", "जन॰")
const OTHER_LETTERS_REGEX = /[\u0600-\u06ff\u0900-\u097f]/;
// ("ม.ค.")
const WORD_WITH_PERIODS_REGEX = late(String.raw`[\p{L}\p{M}]+(?:\.[\p{L}\p{M}]+)*`, 'gu');

/**
 * The languages that have one of the months a text names: the common ones, or else the others.
 *
 * @param {string} text
 * @param {boolean} areCommon - false: the others, for the names no common language has (see findShared())
 * @returns {string[]}
 */
function languagesOfMonths(text, areCommon) {
	const common = commonTable.get();
	const { languages, months } = areCommon ? common : otherTable.get();
	const isOnlyCommon = (form) => common.languages.has(form) && !(OTHER_LETTERS_REGEX.test(form) && common.months.get(form) === months.get(form));
	const words = text.match(WORD_WITH_PERIODS_REGEX) ?? [];
	const names = [...words, ...irregularNamesIn(text, !areCommon)].map(foldName);
	const found = new Set();
	for (const name of names) {
		for (const form of [name, `${name}.`]) {
			if (languages.has(form) && (areCommon || !isOnlyCommon(form))) {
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
	return (areCommon ? commonTable : otherTable).get().disputed.has(folded);
}

/**
 * Whether a month or weekday name has the form a token formats (any language). An abbreviation has it with and without its period. A name the global
 * language has in another form only when it means the same: "May" is the full name in English and the short one in Turkish, but "Pt" is Monday for
 * format('dd') in Turkish, and Friday for "ddd" in Polish.
 *
 * @param {string} name
 * @param {string} token - MMMM, MMM, dddd, ddd or dd
 * @returns {boolean}
 */
function isNameOfForm(name, token) {
	const folded = foldName(name);
	const isShortest = token === 'dd';
	const isAbbreviation = token.length === 3;
	const own = ownTable();
	const hasForm = ({ forms, minWeekdaySets }, isEither) =>
		isShortest
			? inEither(minWeekdaySets, folded) !== undefined
			: forms[token].has(folded) || (isAbbreviation && isEither && forms[token].has(otherSpelling(folded)));
	if (hasForm(own, true)) {
		return true;
	}
	const isMonth = token[0] === 'M';
	if (isMonth && TIME_WORDS.has(folded)) {
		return false; // ("Est" is August in Cornish)
	}
	const meaning = isMonth ? inEither(own.months, folded) : (inEither(own.weekdaySets, folded) ?? inEither(own.minWeekdaySets, folded));
	if (isShortest) {
		return (minWeekdays(folded) & (meaning ?? EVERY_DAY)) !== 0;
	}
	const isSame = (table) => (isMonth ? inEither(table.months, folded) === meaning : (inEither(table.weekdaySets, folded) & meaning) !== 0);
	return findShared(folded, true, (table, isEither) => hasForm(table, isEither) && (meaning === undefined || isSame(table)));
}

/**
 * Whether a text is the name of a month or a weekday in any language and any form, also one that is none for kk-date (see tableOfOthers()).
 *
 * @param {string} name
 * @param {boolean} isMonth
 * @returns {boolean}
 */
function isAnyName(name, isMonth) {
	const folded = foldName(name);
	const other = otherTable.get();
	const tables = [ownTable(), commonTable.get(), other, other.leftOut];
	const isIn = (kind) => tables.some((table) => inEither(table[kind], folded) !== undefined);
	return isMonth ? isIn('months') : isIn('weekdaySets') || isIn('minWeekdaySets');
}

/**
 * The names that begin or end with another one and mean something else: "bazar ertəsi", Monday in Azeri, for "bazar", Sunday. They are those of the
 * global language, and of the common ones, or else of the others, when it does not have the short one.
 *
 * @param {string} name - of the form of the token (see isNameOfForm())
 * @param {string} token - MMMM, MMM, dddd, ddd or dd
 * @returns {string[]} folded; none for nearly all names
 */
function longerNames(name, token) {
	const kind = token[0] === 'M' ? 'months' : token === 'dd' ? 'minWeekdaySets' : 'weekdaySets';
	const own = ownTable();
	let longer = own.longer[kind].get(name);
	if (longer === undefined) {
		const folded = foldName(name);
		const meaningIn = (each) => inEither(each[kind], folded);
		let table = own;
		if (meaningIn(own) === undefined) {
			table = meaningIn(commonTable.get()) !== undefined ? commonTable.get() : otherTable.get();
		}
		const names = [own, table].flatMap((each) => (kind === 'months' ? [...each.months] : [...each.weekdaySets, ...each.minWeekdaySets]));
		const isLonger = (other) => other.length > folded.length && (other.startsWith(folded) || other.endsWith(folded));
		longer = names.filter(([other, meaning]) => isLonger(other) && meaning !== meaningIn(table)).map(([other]) => other);
		boundedSet(own.longer[kind], name, longer);
	}
	return longer;
}

/**
 * Whether the name of a month or a weekday is only a part of a longer one (see longerNames()), and the text next to it has the rest.
 *
 * @param {string} name - see longerNames()
 * @param {string} token
 * @param {string} gap - what is between it and the text of the next token
 * @param {string} next - this text
 * @param {boolean} isInFront - whether the name is in front of it
 * @returns {boolean}
 */
function isPartOfName(name, token, gap, next, isInFront) {
	const isRest = (longer) => {
		const text = foldName(isInFront ? name + gap + next : next + gap + name);
		return longer.length > foldName(name + gap).length && (isInFront ? text.startsWith(longer) : text.endsWith(longer));
	};
	return longerNames(name, token).some(isRest);
}

// The names are looked for at every place of a text. None of the texts that can have one is longer (see
// MAX_VALIDATION_INPUT_LENGTH in validate/dynamic.js).
const MAX_LENGTH_WITH_NAMES = 256;
// The last answers of irregularNamesIn(): a text is matched against several templates in a row
const lastIrregular = { text: null, locale: null, common: null, all: null };
onIntlForgotten(() => {
	lastIrregular.text = null;
});

/**
 * The names in a text that are not a single word of letters, longest first.
 *
 * @param {string} text
 * @param {boolean} everyLanguage - false: only those of the common languages and of the global locale
 * @returns {string[]} as format() prints them; none for a text that is too long to be a date
 */
function irregularNamesIn(text, everyLanguage) {
	if (text.length > MAX_LENGTH_WITH_NAMES) {
		return [];
	}
	const locale = configuredLanguage();
	localeNamesUsed = true;
	if (lastIrregular.text !== text || lastIrregular.locale !== locale) {
		lastIrregular.common = findIrregularNames(text, [commonTable.get(), languageTable(locale)]);
		lastIrregular.all = null;
		lastIrregular.text = text; // (after them: Intl can fail)
		lastIrregular.locale = locale;
	}
	if (!everyLanguage) {
		return lastIrregular.common;
	}
	if (lastIrregular.all === null) {
		// (nearly always none)
		const hasOthers = findIrregularNames(text, [otherTable.get()]).length > 0;
		lastIrregular.all = hasOthers ? findIrregularNames(text, [commonTable.get(), languageTable(locale), otherTable.get()]) : lastIrregular.common;
	}
	return lastIrregular.all;
}

function findIrregularNames(text, tables) {
	const folded = foldName(text);
	const names = new Set();
	for (let i = 0; i < folded.length - 1; i++) {
		const start = startAt(folded, i);
		for (const table of tables) {
			const candidates = table.irregular.get(start);
			if (candidates !== undefined) {
				for (const [name, foldedName] of candidates) {
					if (folded.startsWith(foldedName, i)) {
						names.add(name);
					}
				}
			}
		}
	}
	return [...names].sort((a, b) => b.length - a.length);
}

/**
 * The days a weekday name (long or short) stands for in any language: "so" is Sunday in German and Saturday in Czech.
 *
 * @param {string} name
 * @param {boolean} [isInTemplate] - see hasTwoSpellings()
 * @returns {number} as bits (Sunday = 1 << 0), 0 for a word that is no weekday name
 */
function weekdaysOfName(name, isInTemplate = false) {
	const folded = foldName(name);
	if (!canBeName(folded)) {
		return 0;
	}
	const others = findShared(folded, isInTemplate, ({ weekdaySets }, isEither) => inEither(weekdaySets, folded, isEither));
	return (inEither(ownTable().weekdaySets, folded) ?? 0) | (others ?? 0);
}

/**
 * The days a name stands for where a template has that of a weekday: in the global language, when it has the name in any form, else in English, else in any
 * other. "Pt" is Monday for format('dd') in Turkish, and not the Polish Friday of "ddd".
 *
 * @param {string} name
 * @param {string} token - dddd, ddd or dd: what has this form comes first
 * @returns {number} as bits (Sunday = 1 << 0), 0 for a word that is no weekday name
 */
function weekdaysInTemplate(name, token) {
	const folded = foldName(name);
	const { weekdaySets, minWeekdaySets, printedMin } = ownTable();
	// ("ကြာ" is Friday for dd in Burmese, and Thursday for Moment.js)
	for (const names of token === 'dd' ? [printedMin, minWeekdaySets, weekdaySets] : [weekdaySets, printedMin, minWeekdaySets]) {
		const own = inEither(names, folded);
		if (own !== undefined) {
			return own;
		}
	}
	return token === 'dd' ? minWeekdays(folded) : (languageTable('en').weekdaySets.get(folded) ?? weekdaysOfName(name, true));
}

/**
 * The English name of a weekday in any language.
 *
 * @param {string} dayname
 * @param {boolean} [isInTemplate] - see hasTwoSpellings()
 * @returns {string|false} false for a word that is no weekday
 */
function isValidDayName(dayname, isInTemplate) {
	const number = numberOfName(dayname, 'weekdays', isInTemplate);
	return number ? day_numbers[number] : false;
}

/**
 * Returns and clears whether a month/weekday name was resolved with the configured language's
 * preference since the last reset (see getMonthNumber/getWeekdayIndex).
 *
 * @returns {boolean}
 */
function takeLocaleNamesUsed() {
	const used = localeNamesUsed;
	localeNamesUsed = false;
	return used;
}

/**
 * The days a name of dd ("Fr") stands for: in the language of the configured locale, else in English, else in any other
 * ("Th" is Thursday in English, but up to 5.2.0 it was Monday to Saturday in Vietnamese).
 *
 * @param {string} folded
 * @returns {number} as bits (Sunday = 1 << 0), 0 when it is none
 */
function minWeekdays(folded) {
	const own = inEither(ownTable().minWeekdaySets, folded) ?? languageTable('en').minWeekdaySets.get(folded);
	if (own !== undefined) {
		return own;
	}
	const common = commonTable.get().minWeekdaySets.get(folded);
	// (in Arabic letters, "پي" is Thursday in Pashto, and with one kind of yeh also Monday in Urdu)
	const isOnlyCommon = common !== undefined && !ARABIC_REGEX.test(folded);
	return isOnlyCommon ? common : (common ?? 0) | (otherTable.get().minWeekdaySets.get(folded) ?? 0);
}

/**
 * Whether a word is a name of dd in the global language or in English ("Tu"). In all languages, too many everyday words are.
 *
 * @param {string} word
 * @returns {boolean}
 */
function isOwnMinWeekday(word) {
	const folded = foldName(word);
	return [ownTable(), languageTable('en')].some(({ minWeekdaySets }) => inEither(minWeekdaySets, folded) !== undefined);
}

/**
 * Whether a word is the long or the short name of a weekday in the global language or in English, with or without its period. (For those of dd see
 * isOwnMinWeekday())
 *
 * @param {string} word
 * @returns {boolean}
 */
function isOwnWeekday(word) {
	const folded = foldName(word);
	return [ownTable(), languageTable('en')].some(({ weekdays }) => inEither(weekdays, folded) !== undefined);
}

/**
 * The days a weekday name stands for in the global language or in English, with or without its period.
 *
 * @param {string} name
 * @param {boolean} withShortest - also the names of dd
 * @returns {number} as bits (Sunday = 1 << 0), 0 when it is none
 */
function ownWeekdays(name, withShortest) {
	const folded = foldName(name);
	const spellings = [folded, folded.endsWith('.') ? folded.slice(0, -1) : `${folded}.`];
	const sets = [ownTable(), languageTable('en')].flatMap((table) => (withShortest ? [table.weekdaySets, table.minWeekdaySets] : [table.weekdaySets]));
	return sets.reduce((days, set) => days | (set.get(spellings[0]) ?? 0) | (set.get(spellings[1]) ?? 0), 0);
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
	EVERY_DAY,
	TIME_WORDS,
	nameFormatter,
	composed,
	lettersLike,
	withFirstLetters,
	foldName,
	languageTable,
	languageOfParse,
	languagesOfMonths,
	isDisputedMonth,
	monthOfDate,
	isWordOfTime,
	monthOfText,
	isCommonMonth,
	isEnglishWord,
	isCommonName,
	endsWithCommonName,
	haveCommonLanguage,
	prepareNames,
	irregularNamesIn,
	isNameOfForm,
	isAnyName,
	isPartOfName,
	configuredLanguage,
	getWeekdayIndex,
	getMonthNumber,
	monthUnlikeEnglish,
	isValidDayName,
	weekdaysOfName,
	weekdaysInTemplate,
	takeLocaleNamesUsed,
	isMinWeekday,
	isOwnMinWeekday,
	isOwnWeekday,
	ownWeekdays,
};
