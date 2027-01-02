// Dates with the name of a month in the order and with the words of their language: "Ağustos 23, 2024", "23 de agosto de
// 2024", "2026年1月1日木曜日". detect.js asks for this when no template fits and readDateText() does not read the text.
//
// A text is only read when a pattern accounts for all of it, names, words and signs. Nothing is skipped: "Calle 2 de Mayo"
// is a street.

const {
	TIME_WORDS,
	configuredLanguage,
	foldName,
	irregularNamesIn,
	isDisputedMonth,
	isEnglishWord,
	isOwnWeekday,
	isValidDayName,
	languageOfParse,
	languagesOfMonths,
	languageTable,
} = require('../locale/names');
const {
	DAY,
	MONTH,
	YEAR,
	WEEKDAY,
	TIME,
	SHORT_TIME,
	DAY_PERIOD,
	isGap,
	plainText,
	datesOf,
	timePatterns,
	dayPeriods,
	hasShortYearFirst,
} = require('../locale/date-patterns');
const { getOrdinal, isRealDate } = require('../calendar/fields');
const { escapeForRegex } = require('../validate/dynamic');
const { noteOwnPeriod } = require('./capture');
const { boundedSet, remembered } = require('../core/bounded-set');
const { late, LETTER_REGEX, WORD_REGEX, DIGIT_REGEX } = require('../core/letters');
const { MAX_DATE_LENGTH } = require('../core/numbers');
const { mapOfAnswers, onIntlForgotten } = require('../core/intl');
const { common_languages, other_languages } = require('../../constants');

// "Set 12", "out 5": abbreviations that are everyday words in other languages
const SHORT_NAME_REGEX = /^[a-z\d]{1,3}\.?$/;
const WORD_OF_DATE_REGEX = late(String.raw`[\p{L}\p{M}']+`, 'gu');
const TIME_IN_TEXT_REGEX = /\d[:.][0-5]\d(?!\d)|\d:\d(?!\d)/;
// (all of these are used at one position of the text)
const GAP_REGEX = / ?\.? ?[,،、፣⹁]? ?/y;
const DAY_REGEX = /(0?[1-9]|[12]\d|3[01])(?!\d)/y;
const ORDINAL_REGEX = /(?:er|ème|te|º|ª|-й)(?=[ .,])/y;
const ORDINALS = new Set(['st', 'nd', 'rd', 'th', 'er', 'ème', 'te', 'º', 'ª', 'й']);
const ENGLISH_ORDINAL_REGEX = /^(?:st|nd|rd|th)(?![a-z])/;
// The years the formats with names take. 1447 is one of the Islamic calendar, 2569 one of the Buddhist
const YEAR_REGEX = /((?:1[7-9]|2[01])\d\d)(?!\d)/y;
const TIME_REGEX = /([01]?\d|2[0-3])([:.])([0-5]\d)(?:\2([0-5]\d))?(?![\d:])/y;
const SHORT_TIME_REGEX = /([01]?\d|2[0-3])(:)([0-5]?\d)(?::([0-5]?\d))?(?![\d:])/y;

// The orders that are read in all of the common languages, with the month in front as in English, too: "Ağustos 23, 2024", "mardi, mai
// 14, 2024" (and with "de", as the names of Romance languages are often the same: "4 de decembro de 2024" is Galician). Those without a
// year only in the global language
const COMMON_ORDERS = [
	[DAY, ' ', MONTH, ' ', YEAR],
	[WEEKDAY, ' ', DAY, ' ', MONTH, ' ', YEAR],
	[DAY, ' ', MONTH, ' ', YEAR, ' ', WEEKDAY],
	[DAY, ' ', 'de', ' ', MONTH, ' ', 'de', ' ', YEAR],
	[WEEKDAY, ' ', DAY, ' ', 'de', ' ', MONTH, ' ', 'de', ' ', YEAR],
	[MONTH, ' ', DAY, ' ', YEAR],
	[WEEKDAY, ' ', MONTH, ' ', DAY, ' ', YEAR],
	[YEAR, ' ', MONTH, ' ', DAY],
	[YEAR, ' ', MONTH, ' ', DAY, ' ', WEEKDAY],
	[DAY, '-', MONTH, '-', YEAR],
	[DAY, '/', MONTH, '/', YEAR],
	[MONTH, ' ', YEAR],
	[YEAR, ' ', MONTH],
	[DAY, ' ', MONTH],
	[WEEKDAY, ' ', DAY, ' ', MONTH],
	[DAY, ' ', MONTH, ' ', WEEKDAY],
	[MONTH, ' ', DAY],
	[WEEKDAY, ' ', MONTH, ' ', DAY],
];
// The length of [MONTH, ' ', DAY]
const MONTH_AND_DAY = 3;
const LEAP_YEAR = 2000;
const MAY = 5;
// What is common besides the ways of Intl: "23rd of August 2024", and what the locales of moment print ("3 tháng 1 năm 2024",
// "3 d’abril de 2024", "tirsdag d. 23. januar 2024")
const OTHER_ORDERS = {
	__proto__: null, // (see minWeekdayNames)
	en: [
		[DAY, ' ', 'of', ' ', MONTH],
		[DAY, ' ', 'of', ' ', MONTH, ' ', YEAR],
		[WEEKDAY, ' ', DAY, ' ', 'of', ' ', MONTH, ' ', YEAR],
	],
	ca: [
		[DAY, ' ', MONTH, ' ', 'de', ' ', YEAR],
		[WEEKDAY, ' ', DAY, ' ', MONTH, ' ', 'de', ' ', YEAR],
	],
	vi: [
		[DAY, ' ', MONTH, ' ', 'năm', ' ', YEAR],
		[WEEKDAY, ' ', DAY, ' ', MONTH, ' ', 'năm', ' ', YEAR],
	],
	da: [[WEEKDAY, ' ', 'd', '. ', DAY, '. ', MONTH, ' ', YEAR]],
};

const OTHER_WORDS = new Set(Object.values(OTHER_ORDERS).flat(2).concat('de'));
const NO_TIMES = { patterns: [], words: new Set() };
// No date with weekday and time has more words: in Dzongkha it can have 17
const MAX_WORDS = 24;

// Whether a character belongs to a script that has no spaces between words, or where they are often left out: Thai, Lao,
// Burmese, Khmer, Chinese, Japanese and Korean
const isUnspaced = (code) => (code >= 0xe00 && code < 0x10a0) || (code >= 0x1780 && code < 0x1800) || (code >= 0x2e80 && code < 0xe000);

/**
 * The names of a table as they are looked for: longest first, and those with a period without it, too ("janv"), for the global language.
 *
 * @param {Map<string, number>} names - by their folded form
 * @param {boolean} [isEveryName] - also those of up to three letters ("out"): not the parts of the day, which are looked for in all languages
 * @returns {Array<{text: string, value: number, name: string, isCut: boolean}>}
 */
function searchedNames(names, isEveryName = true) {
	const searched = [];
	for (const [name, value] of names) {
		const text = plainText(name);
		searched.push({ text, value, name, isCut: false });
		if (/^\d\D/.test(text)) {
			searched.push({ text: `0${text}`, value, name, isCut: false }); // "2026年01月01日"
		}
		if (text.endsWith('.') && (isEveryName || !SHORT_NAME_REGEX.test(name))) {
			searched.push({ text: text.slice(0, -1), value, name, isCut: true });
		}
	}
	return searched.sort((a, b) => b.text.length - a.text.length);
}

// language -> its names (bounded)
const searchedMonths = mapOfAnswers();
const searchedWeekdays = mapOfAnswers();
const searchedOwnWeekdays = mapOfAnswers();
const searchedPeriods = mapOfAnswers();

const monthsOf = remembered(searchedMonths, (language) => searchedNames(languageTable(language).months));
const weekdaysOf = remembered(searchedWeekdays, (language) =>
	searchedNames(new Map([...languageTable(language).weekdaySets, ...datesOf(language).weekdays])),
);

// Those of the global language and of English, with the shortest ones, which format('dd') prints. (In other languages, these are everyday words)
const ownWeekdaysOf = remembered(searchedOwnWeekdays, (language) =>
	[...weekdaysOf(language), ...searchedNames(languageTable(language).minWeekdaySets)].sort((a, b) => b.text.length - a.text.length),
);

// The names of the parts of the day, "am" and "pm" in every spelling: "p.m." in Mexico, "p. m." in Colombia
const periodsOf = remembered(searchedPeriods, (language) => {
	const names = new Map();
	for (const [name, hours] of dayPeriods(language).names) {
		const letters = /^([ap])\.? ?m\.?$/.exec(name)?.[1];
		for (const spelling of letters === undefined ? [name] : [`${letters}m`, `${letters}.m.`, `${letters}. m.`]) {
			names.set(spelling, hours);
		}
	}
	return searchedNames(names, false);
});

// language, with its shortest names or without them -> its names of months and weekdays in one piece (bounded)
const joinedNames = mapOfAnswers();

/**
 * @param {string} language
 * @param {boolean} isKnown - see readIn()
 * @returns {{regex: RegExp, text: string}} regex: finds any of the names in a word; text: all of them, to find a word in one
 */
function namesOf(language, isKnown) {
	const key = `${language} ${isKnown}`;
	let names = joinedNames.get(key);
	if (names === undefined) {
		const texts = [...monthsOf(language), ...(isKnown ? ownWeekdaysOf : weekdaysOf)(language)].map(({ text }) => text);
		names = { regex: new RegExp(texts.map(escapeForRegex).join('|')), text: texts.join('\n') };
		boundedSet(joinedNames, key, names);
	}
	return names;
}

const ASCII_REGEX = /^[ -~]*$/;
// The parts of the day in the common languages, and in all others, made for the first text that needs them. Without those that can be an
// everyday word elsewhere: "du" is the afternoon in Hungarian, and a word in French ("du." is not)
let commonPeriods = null;
let otherPeriods = null;
// The last words, as a list often has the same in every line
const last = { words: '', language: '', period: undefined };

// "Du." is Thursday in Swiss German and in Colognian. Hungarian has "du." for the afternoon, and writes it small
const DAY_OR_AFTERNOON = 'du.';
const THURSDAY_REGEX = late(String.raw`(?:^|[^\p{L}\p{M}])D[Uu]\.`, 'u');

// "I am 12:15", but not "Fri am 12:15". (Only looked for where a word starts, as the time would grow with the square of its length)
const VERB_REGEX = late(String.raw`(?:^|[^\p{L}\p{M}])([\p{L}\p{M}]+)[.,:]?\s+am\s*$`, 'u');

const LETTER_AT_END_REGEX = late(String.raw`[\p{L}\p{M}.]$`, 'u');
const NO_LETTER_IN_FRONT_REGEX = late(String.raw`^(?![\p{L}\p{M}])`, 'u');
const WORDS_WITH_SLASH_REGEX = late(String.raw`[\p{L}\p{M}.] ?\/ ?\p{L}`, 'u');

// Whether a name is one of the words, not the end of an abbreviation ("م." in "غ.م."). One in ASCII has to be the last ("I am late 12:30")
function isWordOf(text, name) {
	const at = text.lastIndexOf(name);
	if (at === -1) {
		return false;
	}
	if (isUnspaced(name.charCodeAt(0))) {
		return true;
	}
	const behind = text.slice(at + name.length);
	return !LETTER_AT_END_REGEX.test(text.slice(0, at)) && (ASCII_REGEX.test(name) ? /^[^a-z]*$/ : NO_LETTER_IN_FRONT_REGEX).test(behind);
}

/**
 * The part of the day some words name. What is a weekday in the global language is none of another one.
 *
 * @param {string} words
 * @param {string} language - the global one
 * @param {function(string, string): boolean} isIn - whether the name of a part of the day is in the text (both in their plain form)
 * @param {boolean} [isCommonOnly] - none of the rare languages, whose names take a tenth of a second once
 * @returns {{text: string, value: Map<number, number>, isPlain: boolean|undefined}|undefined} the part of the day; isPlain: whether it is of another
 * language, which has one in plain letters (see withoutPeriod())
 */
function findPeriod(words, language, isIn, isCommonOnly = false) {
	const text = plainText(words);
	const isAscii = ASCII_REGEX.test(text);
	const isWeekday = (name) => isOwnWeekday(name.replace(/\.$/, '')) || (name === DAY_OR_AFTERNOON && THURSDAY_REGEX.test(words));
	const isPeriod = ({ text: name }) => isIn(text, name) && !isWeekday(name);
	let period = [language, 'en'].flatMap(periodsOf).find(({ text: name }) => isIn(text, name));
	if (period === undefined && (!isAscii || text.includes('.')) && !isWeekday(text)) {
		commonPeriods =
			commonPeriods ??
			common_languages.map(periodsOf).flatMap((names) => {
				const isPlain = names.some((other) => ASCII_REGEX.test(other.text) && !/^[ap]\.? ?m/.test(other.text));
				return names.filter((other) => !ASCII_REGEX.test(other.text) || other.text.includes('.')).map((other) => ({ ...other, isPlain }));
			});
		period = commonPeriods.find(isPeriod);
	}
	if (period === undefined && !isAscii && !isCommonOnly) {
		otherPeriods = otherPeriods ?? other_languages.flatMap(periodsOf).filter((other) => !ASCII_REGEX.test(other.text));
		period = otherPeriods.find(isPeriod);
	}
	return period;
}

/**
 * @param {string} words
 * @param {string} language - the global one
 * @returns {{text: string, value: Map<number, number>}|undefined} the part of the day that is one of the words
 */
function periodIn(words, language) {
	const text = plainText(words);
	const verb = VERB_REGEX.exec(words);
	// ("AM/PM: 10:30" has a label. Kangri has a name with a slash)
	const isChoice = WORDS_WITH_SLASH_REGEX.test(text) && !periodsOf(language).some(({ text: name }) => name.includes('/') && text.includes(name));
	if (isChoice || (verb !== null && !isValidDayName(verb[1]))) {
		return undefined;
	}
	return findPeriod(words, language, isWordOf);
}

// Notes that a text with this part of the day is in the global language. (AM and PM can be in a text of every language)
function noteLanguage(period) {
	if (!/^[ap]\.? ?m/.test(period.text) && periodsOf(languageOfParse()).some(({ text }) => text === period.text)) {
		noteOwnPeriod();
	}
}

/**
 * @param {string} words
 * @param {boolean} [isCommonOnly] - see findPeriod()
 * @returns {{text: string, value: Map<number, number>, isPlain: boolean|undefined}|undefined} the part of the day that is written there, and nothing
 * else
 */
const periodNamed = (words, isCommonOnly) => findPeriod(words, languageOfParse(), (text, name) => text === name, isCommonOnly);

/**
 * @param {string} word
 * @returns {boolean} whether it is a part of the day in the global language or in English
 */
function isOwnPeriod(word) {
	const plain = plainText(word.trim());
	return [languageOfParse(), 'en'].some((language) => periodsOf(language).some(({ text }) => text === plain));
}

/**
 * @param {Map<number, number>} hours - of a part of the day
 * @param {number} hour - the one next to it
 * @returns {number|undefined} the hour of 24. "오전 00:30" is midnight as well, but "PM 0:30" could be that or noon
 */
const hourWith = (hours, hour) => hours.get(hour) ?? (hour === 0 && hours.get(12) === 0 ? 0 : undefined);

// The words some languages have for a weekday that are a timezone or a sign of ISO 8601 for all others: "ut" is Tuesday in Slovak and Croatian, "mst"
// Wednesday in Lingala, "Est" Saturday in Gusii and "T" Tuesday in Estonian. And "UT" is PM in Embu.
const ZONE_WORDS = new Set(['ut', 'est', 'mst', 't']);
const ZONE_WORD_REGEX = /(?:^|[^a-z])(?:ut|est|mst|t)(?![a-z])/i;
const IN_FRONT_OF_TIME_REGEX = /^ ?\d\d?:/;
// ("Thứ 3, 06/08/2024" is 6 August, and would be 8 June)
const IN_FRONT_OF_NUMBER_REGEX = /^[.,]* \d(?!\d?\/\d)/;

// language -> its short names of weekdays with a number, by the whole name (bounded)
const numberedDays = mapOfAnswers();

/**
 * "Thứ 2" and "T2" are Monday in Vietnamese, where a number in front of a date in numbers would be one of the date.
 *
 * @param {string} language
 * @returns {Array<[string, string]>} name and whole name, folded, the longest first; none in nearly all languages
 */
const numberedDaysOf = remembered(numberedDays, (language) => {
	const { weekdaySets, minWeekdaySets } = languageTable(language);
	return [...weekdaySets, ...minWeekdaySets]
		.filter(([name]) => /\d/.test(name))
		.map(([name, days]) => [name, wholeDayName(language, days)])
		.filter(([, whole]) => whole !== undefined && !/\d/.test(whole))
		.sort(([a], [b]) => b.length - a.length);
});

// The whole name of a weekday, which is given as bits
function wholeDayName(language, days) {
	const { weekdays, forms } = languageTable(language);
	return [...forms.dddd].find((day) => 1 << (weekdays.get(day) % 7) === days);
}

/**
 * A text with the whole names of the weekdays in the global language instead of those a date cannot be read with: these words, and names with a number
 * in front of a date. And with PM. In capitals and with a time, "UT" stays a timezone where it is a weekday, as that is written small.
 *
 * @param {string} text
 * @param {boolean} [hasTime] - whether there is a time, for a part of a longer text
 * @returns {string} the same text in nearly all languages
 */
function withOwnWords(text, hasTime = /\d:\d\d/.test(text)) {
	const own = configuredLanguage();
	const isInFront = ([name]) => IN_FRONT_OF_NUMBER_REGEX.test(text.slice(name.length)) && foldName(text.slice(0, name.length)) === name;
	const numbered = own === 'en' ? undefined : numberedDaysOf(own).find(isInFront);
	if (numbered === undefined && !ZONE_WORD_REGEX.test(text)) {
		return text;
	}
	const language = languageOfParse(); // (what the text says depends on it)
	if (numbered !== undefined) {
		return `${numbered[1]}${text.slice(numbered[0].length)}`;
	}
	if (language === 'en') {
		return text;
	}
	const { weekdaySets, minWeekdaySets, months } = languageTable(language);
	const isEnglish = () => text.match(WORD_REGEX).some((word) => languageTable('en').months.has(foldName(word)) && !months.has(foldName(word)));
	return text.replace(WORD_REGEX, (word, at) => {
		const name = word.toLowerCase();
		if (!ZONE_WORDS.has(name)) {
			return word;
		}
		const days = weekdaySets.get(name) ?? minWeekdaySets.get(name);
		if (days === undefined) {
			return dayPeriods(language).names.has(name) && !isEnglish() ? 'PM' : word;
		}
		// ("2024-08-20T10:30", "2024-08-20 T 10:30". Only what is next to it: a long text can have thousands of them)
		const isT = () => /\d/.test(text.charAt(at - 1)) || IN_FRONT_OF_TIME_REGEX.test(text.slice(at + 1, at + 5));
		const isTime = name === 't' ? isT() : hasTime;
		return isTime && word === word.toUpperCase() ? word : wholeDayName(language, days);
	});
}

/**
 * A text without the part of the day next to its time: that of the global language or of English, or what hourOfPeriod() finds in front of the time.
 *
 * @param {string} text
 * @returns {string} the same text when there is none
 */
function withoutDayPeriod(text) {
	if (!text.includes(':')) {
		return text;
	}
	const language = languageOfParse();
	const other = findPeriod(/^\D*/.exec(text)[0], language, isWordOf);
	const periods = [language, 'en'].flatMap(periodsOf).concat(other ?? []);
	const name = `(?:${periods.map((period) => escapeForRegex(period.text)).join('|')})`;
	const plain = plainText(text);
	const rest = plain.replace(new RegExp(`(^|[^\\p{L}\\p{M}])${name} ?(?=\\d{1,2}:\\d\\d)|(:\\d\\d) ?${name}(?![\\p{L}\\p{M}])`, 'gu'), '$1$2 ');
	return rest === plain ? text : rest;
}

// "2024. 8. 23. 오후 2:30:05", as toLocaleString() writes it, and "오후 2:30"
const PERIOD_AND_TIME_REGEX =
	/^(?<front>(?:\d[\d./ -]*\d\.?,? ?)?)(?<words>[^\d\s:,][^\d:]*?) ?(?<hour>\d{1,2})(?<minutes>:\d\d(?::\d\d(?:[.,]\d+)?)?)$/;
// "23 Ağustos 2024 2:30 ÖS": many write it behind the time, also where Intl has it in front. (Up to three words: "к. у." is the morning in Chuvash. Not AM
// or PM, which are read there without this: what withoutPeriod() returns has one, and comes back here when it cannot be read)
const TIME_AND_PERIOD_REGEX = late(
	String.raw`^(?<front>[^:]*?)(?<hour>\d{1,2})(?<minutes>:\d\d(?::\d\d(?:[.,]\d+)?)?) ?(?![ap]\.?m)(?<words>\p{L}[^\s\d:,،()−]*(?: [^\s\d:,،()−]+){0,2})(?<rest>.*)$`,
	'iu',
);
const AGAIN_REGEX = /^[ ,]*[ap]\.?m/i;

/**
 * A text with a part of the day next to its time: in front of it with nothing else than a date in numbers, or behind it.
 *
 * @param {string} text
 * @returns {string|null} the same with the hour of 24, or with AM or PM behind the time; null when it is another text, or the hour does not go with the
 * part of the day
 */
function withoutPeriod(text) {
	const match = text.length > MAX_DATE_LENGTH ? null : (PERIOD_AND_TIME_REGEX.exec(text) ?? TIME_AND_PERIOD_REGEX.exec(text));
	if (match === null) {
		return null;
	}
	const { front, words, hour, minutes, rest } = match.groups;
	const isBehind = rest !== undefined;
	const names = isBehind ? [3, 2, 1].map((count) => words.split(' ', count).join(' ')) : [words];
	const name = names.find((some) => periodNamed(some, isBehind) !== undefined);
	if (name === undefined) {
		return null;
	}
	const period = periodNamed(name, isBehind);
	const behind = isBehind ? words.slice(name.length) + rest : '';
	const date = `${front}${behind}`.trim();
	// ("24. 8. 23." is a day of 2024 in Korean and one of 2023 in German, and nobody writes "5/1/24 AM 12:30" in English)
	const hasWholeYear = /(?:^|[. /]|\d-)\d{4}(?!\d)/.test(date) || (isBehind && date.includes('/'));
	const isClear = hasWholeYear || !/\d[. /-]+\d/.test(date) || (/^\d\d\. ?\d/.test(date) && hasShortYearFirst(languageOfParse()));
	const found = hourWith(period.value, +hour);
	// (behind a time, "ip." is PM in Finnish and AM in Inari Sami, and "popiet" a word as any other, though not in Lithuanian)
	if (!isClear || found === undefined || (isBehind && (period.isPlain || AGAIN_REGEX.test(behind)))) {
		return null;
	}
	noteLanguage(period);
	return isBehind
		? `${front}${found % 12 || 12}${minutes} ${found < 12 ? 'AM' : 'PM'}${behind}`
		: `${front}${String(found).padStart(2, '0')}${minutes}`;
}

/**
 * The hour of a time with the words in front of it: 14 for "오후 2:30" and "PM 2:30". Korean, Chinese, Japanese and Ewe write it like that.
 *
 * @param {string} words
 * @param {number} hour
 * @param {boolean} isOneOf24 - "14:30", and "2:30 PM" with the part of the day behind the time as well: the hour has to be the same then
 * @returns {number} the hour itself when none of the words is a part of the day; -1 when one is and does not go with it ("PM 0:30", "PM 2:30 AM")
 */
function hourOfPeriod(words, hour, isOneOf24) {
	const language = languageOfParse();
	if (last.words !== words || last.language !== language) {
		last.period = periodIn(words, language);
		last.words = words;
		last.language = language;
	}
	// (with such an hour, a small "am" is only a word: "am 10:30 PM", in German)
	if (last.period === undefined || (isOneOf24 && /(?:^|\s)am\s*$/.test(words))) {
		return hour;
	}
	noteLanguage(last.period);
	const found = hourWith(last.period.value, isOneOf24 ? hour % 12 || 12 : hour) ?? -1;
	return isOneOf24 && found !== hour ? -1 : found;
}

/**
 * What is read from a text, and how.
 *
 * @typedef {Object} Reading
 * @property {string} text - in its plain form (see plainText)
 * @property {boolean} isExact - whether the spaces, periods and commas have to be those of the pattern
 * @property {boolean} canBeCut - whether the period of an abbreviation can be missing
 * @property {Object<number, Array>} names - those of the text, by the part they stand for
 * @property {Array} found - by the part: the name of a month, of a weekday or of a part of the day, the match of a time
 */

/**
 * Where an item of a pattern ends in the text.
 *
 * @param {Reading} reading
 * @param {number|string} item - no name
 * @param {number} at
 * @returns {number} -1 when it is not there
 */
function endOf({ text, isExact, found }, item, at) {
	if (isGap(item)) {
		if (isExact) {
			return text.startsWith(item, at) ? at + item.length : -1;
		}
		GAP_REGEX.lastIndex = at;
		GAP_REGEX.test(text);
		const end = GAP_REGEX.lastIndex;
		const isNeeded = at > 0 && at < text.length && !isGap(text[at - 1]) && !isUnspaced(text.charCodeAt(at - 1)) && !isUnspaced(text.charCodeAt(at));
		return end === at && isNeeded ? -1 : end;
	}
	if (typeof item === 'string') {
		return text.startsWith(item, at) ? at + item.length : -1;
	}
	const regex = item === DAY ? DAY_REGEX : item === YEAR ? YEAR_REGEX : item === SHORT_TIME ? SHORT_TIME_REGEX : TIME_REGEX;
	regex.lastIndex = at;
	const match = regex.exec(text);
	if (match === null || (item === TIME && match[2] !== ':')) {
		return -1;
	}
	const end = regex.lastIndex;
	if (item === DAY) {
		const day = +match[1];
		found[DAY] = day;
		ORDINAL_REGEX.lastIndex = end;
		if (ORDINAL_REGEX.test(text)) {
			return ORDINAL_REGEX.lastIndex;
		}
		// (the ordinals of format() are English in every language)
		const isOrdinal = !isExact && ENGLISH_ORDINAL_REGEX.test(text.slice(end, end + 3)) && getOrdinal(day).endsWith(text.slice(end, end + 2));
		return isOrdinal ? end + 2 : end;
	}
	if (item === YEAR) {
		found[YEAR] = +match[1];
	} else {
		found[TIME] = match;
	}
	return end;
}

/**
 * Whether the text goes on with a pattern, and then with what `goesOn` wants.
 *
 * @param {Reading} reading
 * @param {Array<number|string>} pattern
 * @param {number} at
 * @param {(end: number) => boolean} goesOn
 * @param {number} [first] - the item of the pattern to start with
 * @returns {boolean}
 */
function matches(reading, pattern, at, goesOn, first = 0) {
	let position = at;
	for (let i = first; i < pattern.length; i++) {
		const item = pattern[i];
		if (!reading.isExact && !isGap(item) && reading.text[position] === ' ' && isUnspaced(reading.text.charCodeAt(position - 1))) {
			position++; // "2026年1月1日 木曜日"
		}
		const names = reading.names[item];
		if (names !== undefined) {
			return names.some((name) => {
				if (!reading.text.startsWith(name.text, position) || (name.isCut && !reading.canBeCut)) {
					return false;
				}
				reading.found[item] = name;
				return matches(reading, pattern, position + name.text.length, goesOn, i + 1);
			});
		}
		const end = endOf(reading, item, position);
		if (end !== -1) {
			position = end;
		} else if (reading.isExact || !isGap(item) || !(pattern[i + 1] === DAY_PERIOD || pattern[i - 1] === YEAR)) {
			return false; // (the space can be missing in "10:30PM" and "2024г.")
		}
	}
	return goesOn(position);
}

/**
 * Whether a text is a date in the order of a pattern, with or without a time.
 *
 * @param {Reading} reading
 * @param {Array<number|string>} pattern
 * @param {Array<{isFront: boolean, items: Array<number|string>}>} times - how the language writes a time next to it
 * @returns {boolean}
 */
function isDateOf(reading, pattern, times) {
	const { text, found } = reading;
	// (a period or a comma at the end in every language: if only Croatian took them, they would decide which month "listopada" is)
	const isEnd = (at) => at === text.length || (!reading.isExact && at === text.length - 1 && (text[at] === '.' || text[at] === ','));
	const isTimeAt = (at) => times.some(({ isFront, items }) => !isFront && matches(reading, items, at, isEnd));
	const isBehindTime = ({ isFront, items }) => isFront && matches(reading, items, 0, (at) => matches(reading, pattern, at, isEnd));
	found[TIME] = undefined;
	found[DAY_PERIOD] = undefined;
	// (the date is looked for once, and not again for every way to write a time behind it)
	return matches(reading, pattern, 0, (at) => isEnd(at) || isTimeAt(at)) || times.some(isBehindTime);
}

/**
 * Reads a text in one language.
 *
 * @param {{text: string, words: string[]}} plain - the text in its plain form, and its words
 * @param {string} language
 * @param {{isKnown: boolean, isRare: boolean, isExact: boolean}} rules - isKnown: it is the global language, or English
 * @returns {{year: number, month: number, day: number, time: number[]|null, weekday: {name: string, value: number}|null,
 * name: string, pattern: Array<number|string>}|null} year, day: 0 when the text has none; time: hour, minute, second, or null;
 * weekday: its name, folded, and the days it stands for, as bits (Sunday = 1 << 0), or null; name: that of the month, folded
 */
function readIn({ text, words }, language, { isKnown, isRare, isExact }) {
	const isInText = (name) => text.includes(name.text);
	if (isKnown && !monthsOf(language).some(isInText)) {
		return null;
	}
	const hasTime = TIME_IN_TEXT_REGEX.test(text);
	const { patterns: times, words: timeWords } = hasTime ? timePatterns(language) : NO_TIMES;
	const periods = hasTime ? periodsOf(language).filter(isInText) : [];
	const { patterns: ownOrders, words: dateWords } = datesOf(language);
	const isOfDate = (word, names) =>
		dateWords.has(word) ||
		timeWords.has(word) ||
		OTHER_WORDS.has(word) ||
		isUnspaced(word.charCodeAt(0)) ||
		names.some((name) => name.text.includes(word) || word.includes(name.text));
	// Most texts that are no dates have a word that is none of these: "19 Mayıs Mahallesi". (Compared with all names of the language at once first, as
	// "Jan" alone is a month in more than twenty of them)
	const { regex, text: allNames } = namesOf(language, isKnown);
	if (!words.every((word) => regex.test(word) || allNames.includes(word) || isOfDate(word, periods))) {
		return null;
	}
	const months = monthsOf(language).filter(isInText);
	const weekdays = (isKnown ? ownWeekdaysOf : weekdaysOf)(language).filter(isInText);
	const names = [...months, ...weekdays, ...periods];
	if (!words.every((word) => isOfDate(word, names))) {
		return null;
	}
	const found = [];
	const reading = { text, isExact, canBeCut: isKnown, names: { [MONTH]: months, [WEEKDAY]: weekdays, [DAY_PERIOD]: periods }, found };
	const orders = isRare ? ownOrders : ownOrders.concat(OTHER_ORDERS[language.split('-')[0]] ?? [], COMMON_ORDERS);
	for (const pattern of orders) {
		const hasYear = pattern.includes(YEAR);
		if ((isRare && !hasYear) || !isDateOf(reading, pattern, times)) {
			continue;
		}
		const day = pattern.indexOf(DAY);
		const isMonthFirst = day > pattern.indexOf(MONTH);
		const isOwn = ownOrders.includes(pattern);
		const weekday = pattern.includes(WEEKDAY) ? found[WEEKDAY] : null;
		const { name, value: month } = found[MONTH];
		if (day === -1 && !isKnown && (TIME_WORDS.has(name) || (isRare && !languageTable(language).forms.MMMM.has(name)))) {
			continue; // "2024 EST" has a timezone, though "Est" is August in Cornish, and "1984 mies." are months in Polish
		}
		if (!hasYear && isEnglishWord(name, weekday?.name)) {
			continue; // "5 now", "5. LED"
		}
		// ("mai", "maj" and "mei" are whole names, "maj." is none of theirs)
		const isMay = month === MAY && languageTable(language).forms.MMMM.has(name) && !text.includes(`${name}.`);
		const isShort = SHORT_NAME_REGEX.test(name) && !isMay;
		if (!isOwn && isMonthFirst && /\d/.test(name) && !isRealDate(hasYear ? found[YEAR] : LEAP_YEAR, month, found[DAY])) {
			continue; // (two numbers in a row have to be right, as in text-rules.js: "tháng 2 31, 2024")
		}
		const canBeOther =
			!hasYear || (weekday === null ? isShort : SHORT_NAME_REGEX.test(weekday.name)) || (found[TIME] !== undefined && found[TIME][2] === '.');
		if (!isKnown && canBeOther) {
			// Only read as the language writes it: "1. Mai" is German, but "here 12", "Set 12", "12. set" and "10 August St." are no dates
			// ("here" is October in Breton, "set" September in Filipino, "M8" August in Rombo), and "23 August 2024 10.30" can have an amount
			// ("1898 DU" and "2024 MET" are no months, though Cornish has them behind the year; but "jan. de 2024" is Portuguese)
			const isMonthAndYear = day === -1 && pattern.every((item) => typeof item !== 'string' || item === ' ');
			const isAmbiguous = !isOwn || (isShort && (isMonthAndYear || (!hasYear && isMonthFirst && pattern.length === MONTH_AND_DAY)));
			if (isAmbiguous || !isDateOf({ ...reading, isExact: true, canBeCut: false }, pattern, times)) {
				continue;
			}
		}
		const time = found[TIME] === undefined ? null : timeOf(found);
		if (time === null || (time[0] !== -1 && day !== -1)) {
			return { year: hasYear ? found[YEAR] : 0, month, day: day === -1 ? 0 : found[DAY], time, weekday, name, pattern };
		}
	}
	return null;
}

/**
 * The time that was found. With a part of the day, the hour is the one the language shows that way.
 *
 * @param {Array} found - see Reading
 * @returns {number[]} hour (-1 for one that does not exist: "15:00 PM"), minute, second
 */
function timeOf(found) {
	const [, hour, , minute, second = 0] = found[TIME];
	const period = found[DAY_PERIOD];
	return [period === undefined ? +hour : (hourWith(period.value, +hour) ?? -1), +minute, +second];
}

const HYPHEN_AT_END_REGEX = /[-\u2013]$/;
// A time in front of the date or behind it, without the numbers it has
const TIME_IN_FRONT_REGEX = /^\D*\d{1,2}([:.])\d{1,2}(?:\1\d{1,2})?(?!\d)/;
const TIME_BEHIND_REGEX = /(\D)\d{1,2}([:.])\d{1,2}(?:\2\d{1,2})?\D*$/;
// A day, a year, a time with seconds, and names of a month and a weekday with a number ("T6, 23 tháng 8, 2024 10:30:15")
const MAX_NUMBERS = 7;
const DAY_OR_YEAR_REGEX = /^(?:0?[1-9]|[12]\d|3[01]|(?:1[7-9]|2[01])\d\d)$/;

function areDayAndYear(text) {
	const numbers = text.match(/\d+/g) ?? [];
	const years = numbers.filter((number) => number.length > 2).length;
	return years <= 1 && numbers.length - years <= 1 && numbers.length > 0 && numbers.every((number) => DAY_OR_YEAR_REGEX.test(number));
}

/**
 * Whether the numbers of a text can be those of a date with the name of its month: a day, a year or both, and a time in front of them or
 * behind them. Everything else is refused here at once ("21.5 Mai", "Marseille 1 - 9 Mar"), as to try the orders of all languages with this
 * month takes half a millisecond.
 *
 * @param {string} text - in its plain form
 * @returns {boolean} (when a name has a number itself, "8月" or "tháng 8", they can be others)
 */
function hasNumbersOfDate(text) {
	const front = text.replace(TIME_BEHIND_REGEX, '$1');
	const behind = text.replace(TIME_IN_FRONT_REGEX, '');
	return (
		areDayAndYear(text) ||
		(front !== text && areDayAndYear(front) && LETTER_REGEX.test(front)) || // (not "21.5.20 December")
		(behind !== text && areDayAndYear(behind))
	);
}

// The last text, which comes back for other languages
const lastPlain = { source: '', plain: null };

/**
 * @param {string} source
 * @returns {{text: string, words: string[], hasNumbers: boolean}|null} the text in its plain form, its words, and hasNumbersOfDate(); null when it
 * is no date in any language
 */
function plainOf(source) {
	if (source.length > MAX_DATE_LENGTH) {
		return null;
	}
	if (lastPlain.source !== source) {
		// ("12 Mai 2012 AM 12:46 EST": "am" is "at" in Welsh, which nobody writes in capitals)
		const text = LETTER_REGEX.test(source) ? plainText(source.replace(/ AM (?=\d)/, ' A.M. ')) : '';
		const count = text.match(/\d+/g)?.length ?? 0;
		const words = (text.match(WORD_OF_DATE_REGEX) ?? []).filter((word) => !ORDINALS.has(word));
		// ("Mar 5, 2024 10:30 -", of a range of times)
		const isNone = count === 0 || count > MAX_NUMBERS || words.length > MAX_WORDS || HYPHEN_AT_END_REGEX.test(text);
		lastPlain.plain = isNone ? null : { text, words, hasNumbers: hasNumbersOfDate(text) };
		lastPlain.source = source; // (at last: what throws for want of memory has no answer)
	}
	return lastPlain.plain;
}

/**
 * @param {string} text
 * @returns {boolean} whether its length and the count of its words and numbers can be those of a date
 */
const hasSizeOfDate = (text) => plainOf(text) !== null;

const KNOWN = { isKnown: true, isRare: false, isExact: false };

const isRealRead = ({ year, month, day }) => isRealDate(year || LEAP_YEAR, month, day || 1);

/**
 * Reads a text in the languages that have a month it names. When a name is another month in two of the common ones, the spaces and
 * signs decide: "15. listopada 2026." is the way of Croatian (October), and "czwartek, 15 listopada 2026" that of Polish (November).
 * If they do not, or the languages are two of the others, the text is invalid.
 *
 * @param {string} source - as it was written
 * @param {{text: string, words: string[]}} plain
 * @param {boolean} areCommon - whether the languages are the common ones
 * @returns {Object|null} see readIn()
 */
function readInOthers(source, plain, areCommon) {
	const languages = languagesOfMonths(source, areCommon);
	const own = languageTable(languageOfParse());
	const readAs = (language, isExact) => {
		const read = readIn(plain, language, { isKnown: false, isRare: !areCommon, isExact });
		if (read === null || (own.months.get(read.name) ?? read.month) === read.month) {
			return read;
		}
		// It is another month in the global language ("lis" is October in Croatian, and November in Czech): only with a weekday that is none there
		// is the text certainly of the other one
		const day = read.weekday?.name;
		return day === undefined || own.weekdaySets.has(day) || own.minWeekdaySets.has(day) ? null : read;
	};
	for (const language of languages) {
		const read = readAs(language, false);
		if (read !== null) {
			if (!isDisputedMonth(read.name, areCommon)) {
				return read;
			}
			const exact = languages.map((other) => readAs(other, true)).filter(Boolean);
			const loose = languages.map((other) => readAs(other, false)).filter(Boolean);
			// (a day that exists first: only the listopad of Croatian, October, has a 31st)
			const reads = [exact.filter(isRealRead), loose.filter(isRealRead), exact].find((list) => list.length > 0) ?? loose;
			return areCommon && reads.every(({ month }) => month === reads[0].month) ? reads[0] : null;
		}
	}
	return null;
}

// The last text that is not English: every text is tried in English first, and most invalid ones come back
let notEnglish = '';
// The last texts that are no dates, as an invalid text and its parts come back several times on the way through detect.js
const refused = new Set();
const MAX_REFUSED = 32;
onIntlForgotten(() => {
	commonPeriods = null;
	otherPeriods = null;
	last.words = '';
	notEnglish = '';
	refused.clear();
});

/**
 * Reads a date in the order and with the words of its language: the global one first, then English, then all others.
 *
 * @param {string} source
 * @param {'en'|'common'|'all'} languages - which ones to look for, as asking for the names of others takes time ('common': also the
 * global one)
 * @returns {Object|null} see readIn(); null for a text that is anything else
 */
function readWords(source, languages) {
	const plain = plainOf(source);
	if (plain === null || !(plain.hasNumbers || irregularNamesIn(source, languages === 'all').some((name) => DIGIT_REGEX.test(name)))) {
		return null; // (before a language is asked for its names and patterns, which takes some milliseconds for each)
	}
	const language = languageOfParse();
	const rest = `${language} ${source}`;
	const key = `${languages} ${rest}`;
	if (refused.has(key)) {
		return null;
	}
	const areOthersLeft = languages === 'all' && refused.has(`common ${rest}`);
	const read = areOthersLeft ? readInOthers(source, plain, false) : readPlainWords(source, plain, languages, language);
	if (read === null) {
		if (refused.size >= MAX_REFUSED) {
			refused.clear();
		}
		refused.add(key);
	}
	return read;
}

/**
 * readWords() for a text that can be a date.
 *
 * @param {string} source
 * @param {{text: string, words: string[]}} plain
 * @param {'en'|'common'|'all'} languages
 * @param {string} language - the global one
 * @returns {Object|null} see readIn()
 */
function readPlainWords(source, plain, languages, language) {
	if (languages === 'en') {
		const read = readIn(plain, 'en', KNOWN);
		if (read === null) {
			notEnglish = source;
			return null;
		}
		// (the name can be another month in the global language)
		return (languageTable(language).months.get(read.name) ?? read.month) === read.month ? read : null;
	}
	return (
		(language === 'en' ? null : readIn(plain, language, KNOWN)) ??
		(source === notEnglish ? null : readIn(plain, 'en', KNOWN)) ??
		readInOthers(source, plain, true) ??
		(languages === 'all' ? readInOthers(source, plain, false) : null)
	);
}

module.exports = { readWords, hasSizeOfDate, hourOfPeriod, periodIn, isOwnPeriod, periodNamed, withoutPeriod, withOwnWords, withoutDayPeriod };
