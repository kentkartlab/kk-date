// Dates with the name of a month in the order and with the words of their language: "Ağustos 23, 2024", "23 de agosto de
// 2024", "2026年1月1日木曜日". detect.js asks for this after everything else, for a text that would be invalid.
//
// A text is only read when a pattern accounts for all of it, names, words and signs. Nothing is skipped: "Calle 2 de Mayo"
// is a street.

const { TIME_WORDS, isDisputedMonth, languageOfParse, languagesOfMonths, languageTable } = require('../locale/names');
const { DAY, MONTH, YEAR, WEEKDAY, TIME, DAY_PERIOD, isGap, plainText, datesOf, timePatterns, dayPeriods } = require('../locale/date-patterns');
const { getOrdinal, isRealDate } = require('../calendar/fields');
const { boundedSet } = require('../core/bounded-set');

// No text of a date comes close to this length
const MAX_LENGTH = 128;
// "Set 12", "out 5": abbreviations that are everyday words in other languages
const SHORT_NAME_REGEX = /^[a-z\d]{1,3}\.?$/;
const TIME_IN_TEXT_REGEX = /\d[:.][0-5]\d(?!\d)/;
// (all of these are used at one position of the text)
const GAP_REGEX = / ?\.? ?[,،、፣]? ?/y;
const DAY_REGEX = /(0?[1-9]|[12]\d|3[01])(?!\d)/y;
const ORDINAL_REGEX = /(?:er|ème|te|º|ª|-й)(?=[ .,])/y;
const ORDINALS = new Set(['st', 'nd', 'rd', 'th', 'er', 'ème', 'te', 'º', 'ª', 'й']);
const ENGLISH_ORDINAL_REGEX = /^(?:st|nd|rd|th)(?![a-z])/;
// The years the formats with names take. 1447 is one of the Islamic calendar, 2569 one of the Buddhist
const YEAR_REGEX = /((?:1[7-9]|2[01])\d\d)(?!\d)/y;
const TIME_REGEX = /([01]?\d|2[0-3])([:.])([0-5]\d)(?:\2([0-5]\d))?(?![\d:])/y;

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
 * The names of a table as they are looked for: longest first, and those with a period without it, too ("janv", but not "out"), for the
 * global language and English.
 *
 * @param {Map<string, number>} names - by their folded form
 * @returns {Array<{text: string, value: number, name: string, isCut: boolean}>}
 */
function searchedNames(names) {
	const searched = [];
	for (const [name, value] of names) {
		const text = plainText(name);
		searched.push({ text, value, name, isCut: false });
		if (/^\d\D/.test(text)) {
			searched.push({ text: `0${text}`, value, name, isCut: false }); // "2026年01月01日"
		}
		if (text.endsWith('.') && !SHORT_NAME_REGEX.test(name)) {
			searched.push({ text: text.slice(0, -1), value, name, isCut: true });
		}
	}
	return searched.sort((a, b) => b.text.length - a.text.length);
}

// language -> its names (bounded)
const searched_months = new Map();
const searched_weekdays = new Map();
const searched_periods = new Map();

function monthsOf(language) {
	let months = searched_months.get(language);
	if (months === undefined) {
		months = searchedNames(languageTable(language).months);
		boundedSet(searched_months, language, months);
	}
	return months;
}

function weekdaysOf(language) {
	let weekdays = searched_weekdays.get(language);
	if (weekdays === undefined) {
		weekdays = searchedNames(new Map([...languageTable(language).weekday_sets, ...datesOf(language).weekdays]));
		boundedSet(searched_weekdays, language, weekdays);
	}
	return weekdays;
}

// The names of the parts of the day, "am" and "pm" in every spelling: "p.m." in Mexico, "p. m." in Colombia
function periodsOf(language) {
	let periods = searched_periods.get(language);
	if (periods === undefined) {
		const names = new Map();
		for (const [name, hours] of dayPeriods(language).names) {
			const letters = /^([ap])\.? ?m\.?$/.exec(name)?.[1];
			for (const spelling of letters === undefined ? [name] : [`${letters}m`, `${letters}.m.`, `${letters}. m.`]) {
				names.set(spelling, hours);
			}
		}
		periods = searchedNames(names);
		boundedSet(searched_periods, language, periods);
	}
	return periods;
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
	const regex = item === DAY ? DAY_REGEX : item === YEAR ? YEAR_REGEX : TIME_REGEX;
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
	const isWithTime = ({ isFront, items }) =>
		isFront
			? matches(reading, items, 0, (at) => matches(reading, pattern, at, isEnd))
			: matches(reading, pattern, 0, (at) => matches(reading, items, at, isEnd));
	found[TIME] = undefined;
	found[DAY_PERIOD] = undefined;
	return matches(reading, pattern, 0, isEnd) || times.some(isWithTime);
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
	const months = monthsOf(language).filter(isInText);
	if (months.length === 0) {
		return null;
	}
	const weekdays = weekdaysOf(language).filter(isInText);
	const hasTime = TIME_IN_TEXT_REGEX.test(text);
	const { patterns: times, words: time_words } = hasTime ? timePatterns(language) : NO_TIMES;
	const periods = hasTime ? periodsOf(language).filter(isInText) : [];
	const { patterns: own_orders, words: date_words } = datesOf(language);
	// Most texts that are no dates have a word that is none of these: "19 Mayıs Mahallesi"
	const names = [...months, ...weekdays, ...periods];
	const isOfDate = (word) =>
		date_words.has(word) ||
		time_words.has(word) ||
		OTHER_WORDS.has(word) ||
		isUnspaced(word.charCodeAt(0)) ||
		names.some((name) => name.text.includes(word) || word.includes(name.text));
	if (!words.every(isOfDate)) {
		return null;
	}
	const found = [];
	const reading = { text, isExact, canBeCut: isKnown, names: { [MONTH]: months, [WEEKDAY]: weekdays, [DAY_PERIOD]: periods }, found };
	const orders = isRare ? own_orders : own_orders.concat(OTHER_ORDERS[language.split('-')[0]] ?? [], COMMON_ORDERS);
	for (const pattern of orders) {
		const hasYear = pattern.includes(YEAR);
		if ((isRare && !hasYear) || !isDateOf(reading, pattern, times)) {
			continue;
		}
		const day = pattern.indexOf(DAY);
		const isMonthFirst = day > pattern.indexOf(MONTH);
		const isOwn = own_orders.includes(pattern);
		const weekday = pattern.includes(WEEKDAY) ? found[WEEKDAY] : null;
		const { name, value: month } = found[MONTH];
		if (day === -1 && !isKnown && TIME_WORDS.has(name)) {
			continue; // "2024 EST" has a timezone, though "Est" is August in Cornish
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
			const isAmbiguous = !isOwn || (isShort && !hasYear && isMonthFirst && pattern.length === MONTH_AND_DAY);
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
	return [period === undefined ? +hour : (period.value.get(+hour) ?? -1), +minute, +second];
}

const KNOWN = { isKnown: true, isRare: false, isExact: false };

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
	const readAs = (language, isExact) => readIn(plain, language, { isKnown: false, isRare: !areCommon, isExact });
	for (const language of languages) {
		const read = readAs(language, false);
		if (read !== null) {
			if (!isDisputedMonth(read.name, areCommon)) {
				return read;
			}
			const exact = languages.map((other) => readAs(other, true)).filter(Boolean);
			const reads = exact.length > 0 ? exact : languages.map((other) => readAs(other, false)).filter(Boolean);
			return areCommon && reads.every(({ month }) => month === reads[0].month) ? reads[0] : null;
		}
	}
	return null;
}

// The last text that is not English: every text is tried in English first, and most invalid ones come back
let not_english = '';

/**
 * Reads a date in the order and with the words of its language: the global one first, then English, then all others.
 *
 * @param {string} source
 * @param {'en'|'common'|'all'} languages - which ones to look for, as asking for the names of others takes time ('common': also the
 * global one)
 * @returns {Object|null} see readIn(); null for a text that is anything else
 */
function readWords(source, languages) {
	if (source.length > MAX_LENGTH || !/\p{L}/u.test(source)) {
		return null;
	}
	const text = plainText(source);
	if (!/\d/.test(text)) {
		return null;
	}
	const plain = { text, words: (text.match(/[\p{L}\p{M}']+/gu) ?? []).filter((word) => !ORDINALS.has(word)) };
	if (plain.words.length > MAX_WORDS) {
		return null; // (before a language is asked for its names and patterns, which takes some milliseconds for each)
	}
	const language = languageOfParse();
	if (languages === 'en') {
		const read = readIn(plain, 'en', KNOWN);
		if (read === null) {
			not_english = source;
			return null;
		}
		// (the name can be another month in the global language)
		return (languageTable(language).months.get(read.name) ?? read.month) === read.month ? read : null;
	}
	return (
		(language === 'en' ? null : readIn(plain, language, KNOWN)) ??
		(source === not_english ? null : readIn(plain, 'en', KNOWN)) ??
		readInOthers(source, plain, true) ??
		(languages === 'all' ? readInOthers(source, plain, false) : null)
	);
}

module.exports = { readWords };
