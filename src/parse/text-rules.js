// What kk-date makes of the texts readDateText() reads: the parser it follows reads numeric dates month first,
// takes every word that starts like an English month for it, skips words and signs, and fills in whatever is missing.

const { isDigitCode } = require('../core/digits');
const { SPACE, OPENING, CLOSING, SLASH, DASH, DOT, COLON, UPPER_A } = require('../core/characters');
const { late, LETTER_REGEX, WORD_REGEX } = require('../core/letters');
const { hasOtherDigits, latinDigits, withPlainSigns } = require('../core/signs');
const { getDayOfWeek, isRealDate, isUsualYear } = require('../calendar/fields');
const {
	TIME_WORDS,
	foldName,
	languageOfParse,
	languageTable,
	isNameOfForm,
	isValidDayName,
	isOwnMinWeekday,
	isOwnWeekday,
	ownWeekdays,
	weekdaysOfName,
	getMonthNumber,
	isCommonMonth,
	isCommonName,
	irregularNamesIn,
	monthUnlikeEnglish,
	weekdaysInTemplate,
} = require('../locale/names');
const { isOfToday, isAfterChrist, isOtherEra } = require('../locale/eras');
const { isWhiteSpaceCode, wallClockOfText } = require('./date-text');
const { namesWrongWeekday, hasWrongWeekdayInComment, withWholeName } = require('./weekday');
const { namesOtherOffset, namesOtherTimezone } = require('./zone-remark');
const { periodIn, periodNamed } = require('./word-order');
const { hasOwnPeriod } = require('./capture');
const { dayPeriods, hasShortYearFirst, isMonthFirst } = require('../locale/date-patterns');
const { month_numbers } = require('../../constants');

// A numeric date with dots, dashes or spaces: after words and at most one time, which has to be complete ("14:30:15.5 23 August 2024" has no
// 15.5.23), "4.1.2024", "04-01-24", "4. 1. 2024". Every quantifier is followed by characters it cannot match itself, so the
// pattern runs in linear time.
const DAY_FIRST_REGEX =
	/^([^\d(]*(?:\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?![.:]\d)[^\d(]+)?)(\d{1,2})([\s.-]+)(\d{1,2})([\s.-]+)(\d{4}|\d{2})(?![\d:])/;
// "24. 1. 13." and "24.01.13 14:05", which are 13 January 2024 where the short date of the global language has the year first: in Korean
const SHORT_YEAR_FIRST_REGEX =
	/^([^\d(]*(?:\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?![.:]\d)[^\d(]+)?)(\d\d)\. ?(\d{1,2})\. ?(\d{1,2})(?:\.(?!\d)|(?![\d.:]))/;
// What is in front of all others: "mar. 2026-08-18", "10:30 mar 8/18/2026"
const FRONT_OF_DATE_REGEX =
	/^[^\d(]*(?:\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?![.:]\d)[^\d(]+)?(?=\d{4}([-/.])\d{1,2}\1\d{1,2}(?!\d)|(\d{1,2})\/(\d{1,2})\/(\d{4}|\d\d)(?!\d))/;
const WORD_AND_SIGNS_REGEX = late(String.raw`[\p{L}\p{M}]+[.,]*`, 'gu');
const DIGIT_AND_WORD_REGEX = late(String.raw`\p{Nd}[\p{L}\p{M}]+`, 'gu');
const SHORTEST_DATE_LENGTH = '1.1.24'.length;
const DOT_AND_SPACE_REGEX = /^\.\s/;
const SIGNS_IN_FRONT_REGEX = late(String.raw`^[^\p{L}]+`, 'u');
const FIRST_WORD_REGEX = late(String.raw`^\s*([\p{L}\p{M}]+)[.,]*\s+(?=[\p{L}\d])`, 'u');
// (with the time behind it: "15 august 2023 mar. 10:30")
const LAST_WORD_REGEX = late(String.raw`^(.*[^\s,])[, ]+([\p{L}\p{M}]{2,})\.?( \d{1,2}:.*)?$`, 'u');
const YEAR_AT_END_REGEX = /\d{4}$/;
const DAY_IN_FRONT_REGEX = /\d\D/;
const WORD_AT_END_REGEX = late(String.raw`[\p{L}\p{M}]\.? *$`, 'u');
const THREE_NUMBERS_REGEX = /^\d+\s+\d+\s+\d/;
// "§ 1.2.10", "# 1.2.10", "№ 1.2.10"
const NUMBER_SIGN_REGEX = /[#§№]/;
// "㉓ August 2024", "½ August 2024", "Ⅷ August 2024": a number in signs that are no digits, which readDateText() skips
const NUMBER_IN_FRONT_REGEX = late(String.raw`[\p{No}\p{Nl}]`, 'u');
// "10.10.10.10:53" is an address with its port
const PORT_REGEX = /^\.\d{1,3}:/;
// "10NOV05:03:49:19", "23/Aug/21:10:30:00": SAS writes the year in front of the first colon
const TIME_AT_MONTH_REGEX = /^[-/.]?\d{1,2}:\d/;
// "10:30 08-Nov.-14": behind the period of an abbreviation, readDateText() takes the year for an offset
const YEAR_AT_PERIOD_REGEX = /^\.-\d/;
// Date itself is the only one to write years with more than four digits: "Sat Sep 13 275760 00:00:00 GMT+0000 (…)"
const DATE_OUTPUT_REGEX = /^[A-Z][a-z]{2}(?: [A-Z][a-z]{2} \d{2}|, \d{2} [A-Z][a-z]{2}) \d{5,6}(?: \d{2}:\d{2}:\d{2} GMT.*)?$/;
// What can be between the name of a month and the number behind it: "Aug. 23", "Aug-23", "Aug '24"; in front of a year
// also the "of" of the Romance languages, "marzo de 2024", "març del 2024", "dec. de 2024"
const MONTH_AND_NUMBER_REGEX = /^(?:[\s.,/'-]*\d|\.?\s+(?:d[ei]|d[ae]l|de su)\s+\d{4}(?!\d))/i;
// Signs a date without a day or a year has nothing to do with: "May 5%", "#5 May"
const OTHER_SIGN_REGEX = /[!-&*;-@]/;
// "May 5-10", "Aug 23/24", "Mar, 10-12", "mar 14.30" (a Tuesday), "August (Friday), 17.30": what is behind the month, and in front of the number
const TWO_DAYS_REGEX = /^\d{1,2}\s*[-/.]\s*\d{2}(?!\d)/;
const GAP_BEHIND_MONTH_REGEX = /^[\s.,]*\s$/;
// "Mar 14-Oct 27", where "Mar" is no Tuesday
const RANGE_OF_MONTHS_REGEX = late(String.raw`^[\p{L}\p{M}]+\.? \d{1,2} ?- ?[\p{L}\p{M}]+\.? \d{1,2}$`, 'u');
const SPACED_COLON_REGEX = /\d\s+:\s*\d/;
// A second sign in front of a year is a minus: before Christ. (Not behind the period of an abbreviation: "Aug.-2024")
const MINUS_AND_YEAR_REGEX = late(String.raw`(?:[/-]|(?:^|[^\p{L}])\.)\s?-\d{4}(?!\d)`, 'u');
// An apostrophe stands for the century ("Aug '24"), two of them are quotation marks
const APOSTROPHE_REGEX = /^[^']*'(\d+)(?!\d)[^']*$/;
const ENGLISH_MONTHS = Object.values(month_numbers).map((name) => name.toLowerCase());
// (most texts have none of these letters: there is no need to look at every word)
const ENGLISH_MONTH_REGEX = new RegExp(ENGLISH_MONTHS.map((name) => name.slice(0, 3)).join('|'), 'i');
// No name of a weekday is longer than this
const MAX_DAY_NAME_LENGTH = 64;
// 14 hours, in seconds: no timezone is further ahead of UTC (see STRICT_OFFSET_SRC in validate/dynamic.js)
const MAX_OFFSET = 14 * 3600;
// No timezone is further behind UTC, except for the local mean time of Alaska and Manila in the 19th century
const MIN_OFFSET = -12 * 3600;
const TIME_AND_HYPHEN_REGEX = /(?:^|[^T\d:])\d{1,2}:\d\d(?: ?[ap]\.?m\.?)?-\d/i;
const FIRST_YEAR_OF_TIMEZONES = 1900;
const TIME_BEHIND_T_REGEX = /\dT\d/i;
// "9:00-12:30", "9:00-12"
const TWO_TIMES_REGEX = /(?:^|[^T\d:])\d{1,2}:\d\d-\d{1,2}(?::\d\d)?(?![\d:])/i;
const ISO_DATE_REGEX = /^\d{4}-\d\d-\d\d/;

/**
 * The year a 2-digit year stands for in a text without a template, as `Date` reads it ("1/4/24",
 * "15-Jan-65"): 00-49 are 2000-2049, 50-99 are 1950-1999. (A forced template reads it like moment.)
 *
 * @param {number} year - 0-99
 * @returns {number}
 */
function fullYear(year) {
	return year + (year > 49 ? 1900 : 2000);
}

/**
 * Comments in parentheses are skipped. One that does not end goes on to the end of the text.
 *
 * @param {string} text
 * @returns {{plain: string, comments: string}} plain: the text with spaces instead of the comments; comments: the reverse
 */
function splitComments(text) {
	let plain = '';
	let comments = '';
	let depth = 0;
	let from = 0;
	const cut = (to, isComment) => {
		const blank = ' '.repeat(to - from);
		plain += isComment ? blank : text.slice(from, to);
		comments += isComment ? text.slice(from, to) : blank;
		from = to;
	};
	for (let i = text.indexOf('('); i !== -1 && i < text.length; i++) {
		const code = text.charCodeAt(i);
		if (code === OPENING) {
			if (depth === 0) {
				cut(i, false);
			}
			depth++;
		} else if (code === CLOSING && depth > 0) {
			depth--;
			if (depth === 0) {
				cut(i + 1, true);
			}
		}
	}
	cut(text.length, depth > 0);
	return { plain, comments };
}

// The text with spaces instead of the comments
const withoutComments = (text) => (text.indexOf('(') === -1 ? text : splitComments(text).plain);

/**
 * The names of months a word can be: as it is written, an abbreviation without its period ("janv"), the genitive the
 * Finnish names have in front of a day ("marraskuun 15."), and the name with its preposition ("de febrièr" in Occitan).
 *
 * @param {string} word
 * @returns {string[]}
 */
function monthNamesOf(word) {
	return /kuun$/i.test(word) ? [word.slice(0, -1)] : [word, `${word}.`, `de ${word}`];
}

// Whether a word is the name of a month in English, or the beginning of it ("Sept", "Febr")
const isEnglishMonth = (word, month) => word === month_numbers[month] || ENGLISH_MONTHS[month - 1].startsWith(word.toLowerCase());

/**
 * The month of a word that starts with the first three letters of an English one, which is all readDateText()
 * looks at. It is a month when it is the beginning of the English name or a name in another
 * language, whichever month that is there: "marraskuu" is November in Finnish. "Marketing" is none.
 *
 * @param {string} word - may end with characters that are no letters ("Jan—2024")
 * @param {number} english - 1-12, the month its first three letters stand for
 * @returns {number} 1-12, or 0
 */
function monthOfWord(word, english) {
	if (isEnglishMonth(word, english)) {
		return english;
	}
	const words = word.match(WORD_REGEX);
	if (words.length > 1) {
		return 0; // "Jan–Mar"
	}
	if (words[0].length < word.length) {
		return monthOfWord(words[0], english);
	}
	// (the names of the rare languages take a fifth of a second once. "mardi 6 février 2024" and "5 janv 2024" do not need them)
	const names = monthNamesOf(word);
	const common = names.find(isCommonName);
	if (common !== undefined) {
		return getMonthNumber(common);
	}
	for (const name of names) {
		const month = getMonthNumber(name);
		if (month !== 0) {
			return month;
		}
	}
	return 0;
}

/**
 * @param {string} text
 * @returns {boolean} whether one of its words is a month for readDateText()
 */
function hasMonth(text) {
	const words = ENGLISH_MONTH_REGEX.test(text) ? text.match(WORD_REGEX) : null;
	return (
		words?.some((word) => {
			const start = word.slice(0, 3).toLowerCase();
			const english = start.length < 3 ? 0 : ENGLISH_MONTHS.findIndex((name) => name.startsWith(start)) + 1;
			return english !== 0 && monthOfWord(word, english) !== 0;
		}) === true
	);
}

/**
 * What is in front of a date, without the weekdays readDateText() would take for a month: "mar" is Tuesday in Spanish.
 *
 * @param {string} front
 * @param {number} [weekday] - 0-6 when it has to be this one
 * @returns {string|null} null when it has the name of a month: that of the date is behind it
 */
function withoutDaysLikeMonths(front, weekday = -1) {
	if (!hasMonth(front)) {
		return front;
	}
	const isDay = (word) => {
		const plain = word.replace(/[.,]+$/, '');
		const days = hasMonth(plain) ? weekdaysOfName(plain) | weekdaysOfName(`${plain}.`) : 0;
		return weekday === -1 ? days !== 0 : (days & (1 << weekday)) !== 0;
	};
	const rest = front.replace(WORD_AND_SIGNS_REGEX, (word) => (isDay(word) ? '' : word));
	return hasMonth(rest) ? null : rest;
}

/**
 * @param {string} word
 * @param {{year: number, month: number, day: number}} date - month: 1-12
 * @returns {boolean} whether it is the weekday of the date in any language, with or without the period of an abbreviation
 */
function namesDayOf(word, { year, month, day }) {
	const bit = 1 << getDayOfWeek(year, month, day);
	return ((weekdaysOfName(word) | weekdaysOfName(`${word}.`)) & bit) !== 0;
}

/**
 * Whether a word is the name of a weekday in any language, also one that goes with a time ("ut" is Tuesday in Slovak).
 *
 * @param {string} word
 * @returns {boolean}
 */
function isDayName(word) {
	return isValidDayName(word) !== false || (TIME_WORDS.has(word.toLowerCase()) && weekdaysOfName(word) !== 0);
}

const isDayNameInFront = (word) => isDayName(word) || isDayName(`${word}.`) || isOwnMinWeekday(word);

// "Ara" is Wednesday in Bambara, but December in Turkish: "Ara-Mar 2024" are four months
const isOnlyMonth = (word) => {
	const language = languageOfParse();
	return language !== 'en' && languageTable(language).months.has(foldName(word)) && !isOwnWeekday(word) && !isOwnMinWeekday(word);
};

const CHINESE_WEEKDAY_REGEX = /^[日一二三四五六]$/;
// Whether a word in front of a date with a part missing is a weekday. Of the shortest ones, only those of the global language and of English:
// "v. 1.2.10" is a version, though V is Sunday in Hungarian, and "PO 3/4/24" an order, though Po is Monday in Czech (in languages that write
// their dates with slashes, the names are longer). In Japanese and Korean, one character is a word; in Chinese a weekday is a number
const isWeekdayOfPart = (word, hasSlashes) =>
	word.length > (hasSlashes ? 2 : 1) || word.charCodeAt(0) >= 0x2e80
		? (isDayNameInFront(word) && !isOnlyMonth(word)) || CHINESE_WEEKDAY_REGEX.test(word)
		: isOwnWeekday(word) || isOwnMinWeekday(word);

const isMonthName = (word) => monthNamesOf(word).some((name) => getMonthNumber(name) !== 0);

/**
 * The month of a text whose name of it is another one in the global language: "Jan" is June in Sesotho. A weekday that is right in only one of them
 * decides. Else it is this language when all words are in it, or the text had one of its parts of the day, and English in a text with a timezone, as
 * programs print it everywhere ("06 Jan 2024 13:25:00 +0000"), or with any other word. For a strict parse, that is not enough (see hasTwoMonths).
 *
 * @param {string} text
 * @param {DateText} read - with the English month
 * @returns {number} 1-12
 */
function monthOfTwo(text, read) {
	const { year, month, day, monthStart } = read;
	const name = text.slice(monthStart, monthStart + 3);
	const own = monthUnlikeEnglish(name, month);
	if (own === 0) {
		return month;
	}
	const { weekdaySets } = languageTable(languageOfParse());
	const words = [...text.match(WORD_REGEX), ...irregularNamesIn(text, false)].filter((word) => word !== name);
	const weekdayIn = (number) => getDayOfWeek(year, number, day);
	if (words.some((word) => (weekdaySets.get(foldName(word)) & (1 << weekdayIn(own))) !== 0)) {
		return own;
	}
	if (words.some((word) => !TIME_WORDS.has(word.toLowerCase()) && (weekdaysInTemplate(word, 'dddd') & (1 << weekdayIn(month))) !== 0)) {
		return month;
	}
	const isOwn = (word) => /^[ap]m$/i.test(word) || [...weekdaySets.keys()].some((day) => day.includes(foldName(word)));
	if (hasOwnPeriod() || (read.offset === null && words.every(isOwn))) {
		return own;
	}
	read.hasTwoMonths = true;
	return month;
}

const HALF_DAY_WITH_PERIODS_REGEX = /(\d ?[ap])\. ?m\./gi;

/**
 * Whether what is in front of a date is more than a weekday. That does not matter for a whole date
 * ("Tarih: 04.01.2024"), but one with a part missing can be something else: "Version 1.2.10".
 *
 * @param {string} front - can have a time, with AM, PM or a timezone behind it, and end with the "de" of "de marso 12"
 * @param {boolean} [hasSlashes] - whether the date has
 * @returns {boolean}
 */
function hasOtherWords(front, hasSlashes = false) {
	const plain = withoutComments(front).replace(HALF_DAY_WITH_PERIODS_REGEX, '$1m'); // (else "a" and "m" would be words)
	if (NUMBER_SIGN_REGEX.test(plain)) {
		return true;
	}
	const words = plain.match(WORD_REGEX);
	if (words === null) {
		return false;
	}
	if (words[words.length - 1] === 'de') {
		words.pop();
	}
	const hasTime = /\d/.test(plain);
	if (words.every((word) => (hasTime && TIME_WORDS.has(word.toLowerCase())) || isWeekdayOfPart(word, hasSlashes))) {
		return false;
	}
	// a name of several words: "segunda-feira", "Thứ Hai"
	return plain.length > MAX_DAY_NAME_LENGTH || !isWeekdayOfPart(plain.replace(/^[\s.,]+|[\s.,]+$/g, ''), hasSlashes);
}

// No name of an era has more characters, and none more words
const MAX_ERA_LENGTH = 64;
const MAX_ERA_WORDS = 8;
const LAST_WORDS_REGEX = /\D*$/;
const SHORT_FRONT_REGEX = /^[A-Za-z]{1,3},?$/;

/**
 * Whether the last words in front of a date are an era before Christ or the name of another calendar: "MÖ 23.08.1200", "Hicri 01.09.1447", "Fri, BC
 * 1200-08-23". They are no label.
 *
 * @param {string} front
 * @param {number} year
 * @returns {boolean}
 */
function isBehindOtherEra(front, year) {
	const end = front.slice(-MAX_ERA_LENGTH).trimEnd();
	if (isOfToday(year) && (end.endsWith(':') || SHORT_FRONT_REGEX.test(end))) {
		return false; // "Due: 23.08.2024", "Fri, 23 Aug 2024"
	}
	const words = LAST_WORDS_REGEX.exec(end)[0].match(/\S+/g)?.slice(-MAX_ERA_WORDS) ?? [];
	const isAlone = (i) => i === 0 || words[i - 1].endsWith(':') || (words[i - 1].endsWith(',') && isDayName(words[i - 1].slice(0, -1)));
	const names = words.map((_, i) => words.slice(i).join(''));
	// (the longest one counts: "до н. э." is before Christ in Russian, and "н. э." after)
	const index = names.findIndex((name, i) => isOtherEra(name, year, isAlone(i)) || isAfterChrist(name));
	return index !== -1 && isOtherEra(names[index], year, isAlone(index));
}

// (one sign, with spaces around it: "23.05.-2020" is before Christ)
const DATE_SIGNS_REGEX = /^[./-]?\s*'?$/;
const TIME_BETWEEN_REGEX = /\s\d{1,2}:.*/;

/**
 * Whether three numbers are written like a date: with dashes, dots, slashes or spaces between them. "10,20,30" is a list. When the last one is
 * no year of four digits, both signs have to be the same: "1 3/16" is a fraction, "8-16.00" are opening hours, and "2015 2/2" is a part of two.
 *
 * @param {string} first - what is between the first two
 * @param {string} second - what is between the other two, with the apostrophe of a year ("8/23/'24")
 * @param {boolean} hasYearBehind - whether the last number has four digits
 * @returns {boolean}
 */
function areDateSigns(first, second, hasYearBehind) {
	// (trimmed first: a comment has become as many spaces, and the pattern would look at all of them from each)
	const [one, other] = [first.trim(), second.trim()];
	const areSigns = DATE_SIGNS_REGEX.test(one) && DATE_SIGNS_REGEX.test(other);
	return areSigns && (hasYearBehind || one === other.replace("'", ''));
}

/**
 * Whether there are two different signs between the numbers of a date, which no language writes: behind another word they can be anything,
 * two days ("Ekim 5-11 2024"), a version ("Ubuntu 10.04 2024"). (But "5. 11 2024" only lacks a dot)
 *
 * @param {string} first
 * @param {string} second
 * @returns {boolean}
 */
const haveTwoSigns = (first, second) => first.trim() !== second.trim() && (second.trim() !== '' || !DOT_AND_SPACE_REGEX.test(first));

/**
 * @param {string} front - what is in front of a date
 * @param {boolean} hasSlashes - whether the date has some (see hasOtherWords()). A label with one ("PO/ 3-11 2024") counts like them
 * @returns {boolean} whether there is more than a weekday, or it can be a month as well: "Mar" is Tuesday in Spanish, "Ara" Wednesday in Bambara
 */
const hasOtherWordsOrMonth = (front, hasSlashes) =>
	hasOtherWords(front, hasSlashes || front.includes('/')) || (front.match(WORD_REGEX)?.some(isMonthName) ?? false);

// What stands where a month does, with a word in front of it ("mis Est"): between two numbers that are no time, "3 Ut 2024", "2024-Ut-03", and in front
// of a day and a year, "Ut 3, 2024"
const MONTH_BETWEEN_REGEX = /(?:^|\s)(?:\d\d?(?:st|nd|rd|th)?|\d{4})[.,]?[ /-]((?:[a-z]{2,9} )?[a-z]{2,3})(?=[.,]*[ /-]'?\d{1,4}(?![\d:]))/iu;
const MONTH_IN_FRONT_REGEX = late(
	String.raw`(?:^|[^\p{L}\p{M}])((?:[a-z]{2,9} )?[a-z]{2,3})(?=\.?[ /-]\d\d?(?:st|nd|rd|th)?,?[ /-]\d{4}(?!\d))`,
	'iu',
);

/**
 * A text with the English name of its month when it is a timezone everywhere else: "Ut" is August in Wolof, "Est" in Cornish. The place tells them
 * apart: "3 Ut 2024 01:25 PM", but "23 août 2024 10:30 EST" and "Aug 23 EST 2024".
 *
 * @param {string} text
 * @returns {string|null} null when there is no such name
 */
function withPlainMonth(text) {
	const match = MONTH_BETWEEN_REGEX.exec(text) ?? MONTH_IN_FRONT_REGEX.exec(text);
	const word = match?.[1].slice(match[1].lastIndexOf(' ') + 1);
	// (PM belongs to its time)
	if (match === null || !TIME_WORDS.has(word.toLowerCase()) || /m$/i.test(word)) {
		return null;
	}
	const name = [match[1], word].find(getMonthNumber); // (only the global language can have "Est")
	if (name === undefined) {
		return null;
	}
	const front = `${text.slice(0, match.index)} ${match[1].slice(0, -name.length)}`;
	const end = match.index + match[0].length;
	// (what a time in front has behind it is for the parser of the whole text)
	const isOther = hasOtherWords(front.replace(/^\d.*?,/, '')) || hasMonth(front);
	return isOther ? null : text.slice(0, end - name.length) + month_numbers[getMonthNumber(name)] + text.slice(end);
}

/**
 * The signs between the three numbers readDateText() has read.
 *
 * @param {string} text
 * @param {DateText} read
 * @returns {string[]}
 */
function signsBetween(text, { positions, lengths }) {
	const [first, second] = [0, 1].map((i) => text.slice(positions[i] + lengths[i], positions[i + 1]));
	// (the time can be in front of the year, "1/5 09:05 2024", but not between the month and the day: "3 / 4: 5/12/2024")
	return [first, second.replace(TIME_BETWEEN_REGEX, ' ')];
}

/**
 * areDateSigns() for a text readDateText() has read.
 *
 * @param {string} text
 * @param {DateText} read - with three numbers and no month
 * @returns {boolean}
 */
function haveDateSigns(text, read) {
	const { positions, lengths } = read;
	const from = positions[0] + lengths[0];
	const next = positions[1] + lengths[1];
	const code = text.charCodeAt(from);
	const isUsual = (code === SLASH || code === DOT || code === DASH) && code === text.charCodeAt(next);
	if (isUsual && positions[1] === from + 1 && positions[2] === next + 1) {
		return true; // "8/23/2024"
	}
	// "3/27'21" in the files of Quicken, "08/23 07:30:45AM '24" of Go: behind a slash, the apostrophe is sign enough
	const isMarked = lengths[2] === 2 && text[positions[2] - 1] === "'" && text.slice(from, positions[1]).trim() === '/';
	if (
		isMarked &&
		text
			.slice(next, positions[2] - 1)
			.replace(TIME_BETWEEN_REGEX, ' ')
			.trim() === ''
	) {
		return true;
	}
	return areDateSigns(...signsBetween(text, read), lengths[2] === 4);
}

/**
 * Whether the weekday in front of a date is not its own, but that of the date the same numbers are in another order.
 *
 * @param {string} front - what is in front of the date
 * @param {number[]} date - year, month (1-12), day
 * @param {number[]} other - the same
 * @returns {boolean}
 */
const isOnlyOn = (front, date, other) => isRealDate(...other) && namesWrongWeekday(front, ...date) && !namesWrongWeekday(front, ...other);

/**
 * Whether the weekday in front of a date with slashes only fits when the day is the first number: "martes, 06/08/2024" is 6 August, and would be read
 * as 8 June.
 *
 * @param {string} front - what is in front of the date
 * @param {number} year
 * @param {number} month - 1-12, the first number
 * @param {number} day
 * @returns {boolean}
 */
const isOtherOrder = (front, year, month, day) => isOnlyOn(front, [year, month, day], [year, day, month]);

const withSlashes = (year, month, day) => `${month}/${day}/${String(year).padStart(4, '0')}`;

/**
 * readDateText() reads a numeric date month first whatever separates its parts. kk-date reads it day
 * first unless it is written with slashes, as in its own templates (DD.MM.YYYY, DD-MM-YYYY): such a
 * date is handed over as "month/day/year", the rest of the text (time, zone) unchanged. A date that
 * only exists month first ("12-25-2024") is left as it is.
 *
 * In Korean, two digits of a year come first ("24. 1. 13."), with and without spaces: nobody writes another order there.
 *
 * @param {string} text
 * @returns {string|null} null for a date that would be misread and nobody writes that way
 */
function dayFirstText(text) {
	if (text.length < SHORTEST_DATE_LENGTH) {
		return text; // "2024"
	}
	let digits = 0;
	let code = text.charCodeAt(0);
	while (isDigitCode(code)) {
		code = text.charCodeAt(++digits);
	}
	if (digits > 0 && (code === SLASH || (code !== OPENING && text.charCodeAt(digits + 1) >= UPPER_A))) {
		return text; // "4/1/2024", "4-Jan-24"
	}
	const source = withoutComments(text);
	const shortYear = SHORT_YEAR_FIRST_REGEX.exec(source);
	if (shortYear !== null && hasShortYearFirst(languageOfParse())) {
		const [all, front, digitsOfYear, month, day] = shortYear;
		const year = fullYear(+digitsOfYear);
		// ("Fri, 23.08.24" was 23 August 2024, and would be 24 August 2023)
		const isOther = front !== '' && isOnlyOn(front, [year, +month, +day], [fullYear(+day), +month, +digitsOfYear]);
		const isDate = isRealDate(year, +month, +day) && !hasOtherWords(front) && !isOther;
		return isDate ? `${front}${withSlashes(year, +month, +day)}${source.slice(all.length)}` : null;
	}
	const match = DAY_FIRST_REGEX.exec(source);
	if (match === null) {
		const [front, , month, day, digitsOfYear] = (digits > 0 && code !== COLON ? null : FRONT_OF_DATE_REGEX.exec(source)) ?? [''];
		const year = digitsOfYear?.length === 2 ? fullYear(+digitsOfYear) : +digitsOfYear;
		if (month !== undefined && isOtherOrder(front, year, +month, +day)) {
			return null;
		}
		// (with slashes, the month is the first number. The languages with this Tuesday have the day there: "mar 06/08/2024" was no 8 June)
		const weekday = month === undefined ? -1 : getDayOfWeek(year, +month, +day);
		const plain = front === '' ? front : withoutDaysLikeMonths(front, weekday);
		return plain === null || plain === front ? text : `${plain}${source.slice(front.length)}`;
	}
	let before = match[1];
	const isShortYear = match[6].length === 2;
	if (!areDateSigns(match[3], match[5], !isShortYear)) {
		return null;
	}
	const year = isShortYear ? fullYear(+match[6]) : +match[6];
	const rest = source.slice(match[0].length);
	if (isShortYear && PORT_REGEX.test(rest)) {
		return null;
	}
	if (before !== '') {
		if (haveTwoSigns(match[3], match[5]) && hasOtherWordsOrMonth(before, false)) {
			return null;
		}
		before = withoutDaysLikeMonths(before);
		if (before === null) {
			return text;
		}
		const hasSpaces = match[3].trim() === '' && match[5].trim() === '';
		const word = before.slice(before.lastIndexOf(' ', before.length - 2) + 1).replace(SIGNS_IN_FRONT_REGEX, '');
		const lastWord = before.length - word.length;
		const month = before.endsWith(' ') ? getMonthNumber(`${word}${match[2]}`) : 0;
		if (month !== 0) {
			// Vietnamese numbers its months: "tháng 1 5 2024" and "tháng 1-05-2024" are 5 January
			before = before.slice(0, lastWord);
			return isRealDate(year, month, +match[4]) ? `${before}${withSlashes(year, month, +match[4])}${rest}` : null;
		}
		if ((hasSpaces || isShortYear) && hasOtherWords(match[1])) {
			return null; // "Flat 1 5 2024", "Version 1.2.10"
		}
	}
	const day = +match[2];
	const month = +match[4];
	if (!isRealDate(year, month, day)) {
		if (day > 31) {
			// "99.12.31" can only start with the year
			return isShortYear && !isRealDate(fullYear(day), month, +match[6]) ? null : text;
		}
		// "12-25-2024" can only be month first, but "04-31-2024" is no date in any order, and "12.30.45" is
		// rather a time than December 30, 2045
		const isTime = isShortYear && match[3].includes('.');
		return !isTime && isRealDate(year, day, month) ? text : null;
	}
	// (the years 0-99 would become 1950-2049)
	return year < 100 ? null : `${before}${withSlashes(year, month, day)}${rest}`;
}

/**
 * @param {string} text - starts with a word that can be a weekday and a month
 * @returns {boolean} whether it is the month: "Mar 14-Oct 27"
 */
const isRangeOfMonths = (text) => RANGE_OF_MONTHS_REGEX.test(text);

const isCompleteDate = (text) => YEAR_AT_END_REGEX.test(text) && DAY_IN_FRONT_REGEX.test(text.slice(0, -4));

/**
 * A text without the weekday it starts or ends with, for one that has two names of months: "mar" is also Tuesday in
 * Spanish ("mar, 2 jul 2024").
 *
 * @param {string} text
 * @returns {string} the same text when neither is a weekday
 */
function withoutWeekday(text) {
	const word = FIRST_WORD_REGEX.exec(text);
	if (word !== null && isDayNameInFront(word[1])) {
		return isRangeOfMonths(text) ? text : text.slice(word[0].length);
	}
	// "3 mars mardi", "14-mar-2023, mar"
	const last = LAST_WORD_REGEX.exec(text);
	const isWeekday = last !== null && isDayNameInFront(last[2]) && (!isMonthName(last[2]) || isCompleteDate(last[1]));
	return isWeekday ? `${last[1]}${last[3] ?? ''}` : text;
}

/**
 * Whether a text is a year, or a year with the number of a month, and nothing else: "2024", "2024-05", "2024/5". With a dot,
 * the year has to be one of the formats with dots, YYYY.MM.DD ("2024.05"): "1250.10" is an amount.
 *
 * @param {string} text
 * @param {DateText} read - one or two numbers
 * @returns {boolean}
 */
function isYearOrMonth(text, { numbers, lengths }) {
	const length = numbers.length === 1 ? 4 : 5 + lengths[1];
	const plain = text.length === length ? text : text.trim();
	if (lengths[0] !== 4 || numbers[0] < 100 || lengths[1] > 2 || plain.length !== length) {
		return false;
	}
	const separator = plain.charAt(4);
	return separator === '' || separator === '-' || separator === '/' || (separator === '.' && isUsualYear(numbers[0]));
}

// (the colon of "Due: 23.08.2024" is not one of a time)
const HAS_TIME_REGEX = /\d:/;
// A time in a comment, but no offset ("(GMT+03:00)"), and a year ("(1955)", "('55)")
const TIME_IN_COMMENT_REGEX = /(?:^|[^\d:+-])\d{1,2}:[0-5]\d(?!\d)/;
const YEAR_IN_COMMENT_REGEX = /(?:^|\D)\d{4}(?!\d)|['\u2018\u2019]\d\d(?!\d)/;
// "Friday, ": one word that is no abbreviation (.NET writes "Utc")
const ORDINARY_WORD_REGEX = /^(?![Uu]tc|[Gg]mt)[A-Z]?[a-z]+\W*$/;
// (no name of a part of the day is longer)
const SHORT_COMMENT_REGEX = /\(([^()]{1,24})(?:\)|$)/g;
// "(PM)" behind a time, and the same in Chinese, Japanese and Korean
const HALF_DAY_IN_COMMENT_REGEX = /\(\s*(?:[ap]\.?\s?m\.?|[\u4e0a\u4e0b]\u5348|\u5348[\u524d\u5f8c]|\uc624[\uc804\ud6c4])\s*(?:\)|$)/i;

const WORD_OR_NUMBER_REGEX = late(String.raw`[\p{L}\p{M}\d]+`, 'gu');

/**
 * Whether comments are nothing but the name of a month, a day or both: "(August)", "(May 5)", "(15th)".
 *
 * @param {string} comments
 * @returns {boolean}
 */
function isPartOfDate(comments) {
	const words = comments.length > MAX_DAY_NAME_LENGTH ? null : comments.match(WORD_OR_NUMBER_REGEX);
	return words?.every((word) => /^\d{1,2}(?:st|nd|rd|th)?$/i.test(word) || (word.length > 2 && isMonthName(word))) === true;
}

/**
 * A text without the white space around it, and without the NUL characters a field of a fixed length is filled up with.
 *
 * @param {string} text
 * @returns {string}
 */
function withoutPadding(text) {
	let end = text.length;
	while (end > 0 && (text.charCodeAt(end - 1) === 0 || isWhiteSpaceCode(text.charCodeAt(end - 1)))) {
		end--;
	}
	return text.slice(0, end).trimStart();
}

/**
 * readDateText() stops at a NUL character like V8: "23 August\0 2024" would lose its year.
 *
 * @param {string} text - after withoutPadding()
 * @returns {boolean}
 */
const goesOnBehindNul = (text) => text.indexOf('\u0000') !== -1;

// splitComments() with the digits and signs of ASCII in the comments: "(\uff11\uff19\uff15\uff15)", "(\u0661\u0669\u0665\u0665)"
function commentsOf(text) {
	const { plain, comments } = splitComments(text);
	return { plain, comments: latinDigits(withPlainSigns(comments)) };
}

/**
 * @param {string} text
 * @returns {boolean} whether a comment has what can be the year of a date without one: "10 August (1955)"
 */
const hasYearInComment = (text) => text.indexOf('(') !== -1 && YEAR_IN_COMMENT_REGEX.test(commentsOf(text).comments);

/**
 * What the date of a text lacks (see missingInText()). A comment in parentheses is skipped, but not when it has what the text
 * lacks: "10 August (1955)" is not in this year, "2024 (August)" not in January, "23 August 2024 (10:30)" not at midnight.
 *
 * @param {string} text - after dayFirstText()
 * @param {DateText} read - of this text, with monthOfWord()
 * @param {string} source - the text as it was written
 * @returns {'year'|'day'|'date'|null}
 */
function missingDatePart(text, read, source) {
	if (source.indexOf('(') === -1) {
		return missingInText(text, read);
	}
	const { plain, comments } = commentsOf(source);
	const missing = missingInText(text === source ? plain : withoutComments(text), read);
	const isInComment =
		(!isOfToday(read.year) && [...comments.matchAll(SHORT_COMMENT_REGEX)].some(([, comment]) => isOtherEra(comment, read.year, true))) ||
		(missing === 'year' && YEAR_IN_COMMENT_REGEX.test(comments)) ||
		(missing !== 'year' && read.months + read.numbers.length < 3 && isPartOfDate(comments)) ||
		(HAS_TIME_REGEX.test(plain) ? hasHalfDay(comments, read) : TIME_IN_COMMENT_REGEX.test(comments));
	return isInComment ? 'date' : missing;
}

/**
 * Whether a text names a timezone where readDateText() skips it, and not the one it is read in: "23 August 2024 10:30 (CET)",
 * "UTC 2024-08-23 10:30".
 *
 * @param {string} front - what is in front of the date
 * @param {DateText} read - with the day and the year the text lacks
 * @param {string} source - the text as it was written
 * @returns {boolean}
 */
function hasOtherTimezone(front, read, source) {
	const isOrdinary = front === '' || ORDINARY_WORD_REGEX.test(front);
	const hasComment = source.indexOf('(') !== -1;
	if (read.offset !== null || (isOrdinary && !hasComment)) {
		return false;
	}
	const { plain, comments } = splitComments(source);
	return HAS_TIME_REGEX.test(plain) && namesOtherTimezone(comments, isOrdinary ? '' : withoutComments(front), wallClockOfText(read), plain);
}

// (with nothing else in front of it than quotation marks, brackets and marks of direction)
const MINUS_IN_FRONT_REGEX = /^[\s"'\u201c\u201d\u201e\u2018\u2019\u00ab([\u200e\u200f\ufeff]*-$/;
const NAME_SIGNS_REGEX = /^(?:[\s,/'-]|\.(?!\.))*$/;

/**
 * Whether the day, the name of the month and the two digits of the year have nothing else between them than spaces, dots, commas, dashes,
 * slashes, an apostrophe, and the time ("5 January 09:05 24"). Two dots in a row are those of a range ("October 23...24"). (A year of four
 * digits cannot be anything else)
 *
 * @param {string} text
 * @param {DateText} read - with a month and two numbers
 * @returns {boolean}
 */
function haveNameSigns(text, { positions, lengths, monthStart, monthLength }) {
	const parts = [...positions.map((at, i) => [at, at + lengths[i]]), [monthStart, monthStart + monthLength]].sort(([a], [b]) => a - b);
	return [1, 2].every((i) => NAME_SIGNS_REGEX.test(text.slice(parts[i - 1][1], parts[i][0]).replace(TIME_BETWEEN_REGEX, ' ')));
}

// "10 : 30 : 45", but not "2024-08-23 : 10:30"
const isSpacedTime = (text) => text.includes(' :') && SPACED_COLON_REGEX.test(text) && !HAS_TIME_REGEX.test(text);

/**
 * Whether what looks like the offset of a time is none: a range ("23.08.2024 19:00-21:00"), or a number no timezone has as its offset
 * ("2024-08-23 09:00-17:30", "2024-08-23 10:30 +25"). Behind a date like in ISO 8601, programs write an offset without seconds, too
 * (Python: "2024-08-23 09:00-04:00"). With a T in front of the time, a text is one of a program, whose offset only has to be less than a day.
 *
 * @param {string} text
 * @param {number|null} offset - in seconds
 * @param {number} year - of the date
 * @returns {boolean}
 */
function isNoOffset(text, offset, year) {
	if (offset === null || Math.abs(offset) >= 24 * 3600) {
		return offset !== null;
	}
	if (offset < 0 && !ISO_DATE_REGEX.test(text) && TWO_TIMES_REGEX.test(text)) {
		return true;
	}
	const isTooFar = Math.abs(offset) > MAX_OFFSET || (offset < MIN_OFFSET && TIME_AND_HYPHEN_REGEX.test(text));
	return isTooFar && year >= FIRST_YEAR_OF_TIMEZONES && !TIME_BEHIND_T_REGEX.test(text);
}

/**
 * Whether one of the comments is a part of the day: "(PM)", "(오후)", "(μ.μ.)". Next to an offset, a time is one of a program, with hours of 24.
 *
 * @param {string} comments - see splitComments()
 * @param {DateText} read
 * @returns {boolean}
 */
function hasHalfDay(comments, read) {
	if (HALF_DAY_IN_COMMENT_REGEX.test(comments)) {
		return true;
	}
	return read.offset === null && [...comments.matchAll(SHORT_COMMENT_REGEX)].some(([, comment]) => periodNamed(comment.trim(), true) !== undefined);
}

// (behind the colon of a time that is written in one piece, there is no space)
const SPACED_MINUTE_REGEX = /:\s+\d{1,2}\D*$/;
// (a year is no hour: "2024: August 23")
const HOUR_REGEX = /(?:^|\D)\d{1,2}:/;

/**
 * Whether the number in front of the name of a month was taken for a part of a time: "Version 5.2: 23 August 2024" would be 5 August, 02:23. The time
 * of a date is in front of it, behind it or in front of its year, and never between its day and its month.
 *
 * @param {string} front - what is in front of the name, from the number of the date on that is there
 * @param {boolean} hasNumber - whether there is one
 * @returns {boolean}
 */
const isTimeAtDay = (front, hasNumber) => (hasNumber ? HOUR_REGEX : SPACED_MINUTE_REGEX).test(front);

/**
 * Whether a text has a number readDateText() does not see as one: "٢٣ August 2024" has digits that are a word for it, which it skips (but "۲ش
 * 17.08.2026" has a weekday of Persian), and "Jan--1999" is before Christ (but "10:30 23.08.2024. -0500" has an offset).
 *
 * @param {string} text
 * @param {DateText} read
 * @returns {boolean}
 */
function hasOtherNumber(text, { positions }) {
	if (hasOtherDigits(text) && hasOtherDigits(text.replace(DIGIT_AND_WORD_REGEX, (word) => (isNameOfForm(word, 'dd') ? '' : word)))) {
		return true;
	}
	const minus = text.includes('-') ? MINUS_AND_YEAR_REGEX.exec(text) : null;
	return minus !== null && positions.includes(minus.index + minus[0].length - 4);
}

/**
 * Whether the numbers and the names of months are no parts of one date: there are too many, or something else is between them.
 *
 * @param {string} text
 * @param {DateText} read - with a month, or with three numbers
 * @returns {boolean}
 */
function areNoParts(text, read) {
	const { start, numbers, lengths, positions, months, monthIndex, monthStart, monthLength } = read;
	if (months > 1 || (months === 1 && numbers.length > 2) || read.hasWrongTime || text.includes('%')) {
		return true; // "Jan - Mar 2024", "Jan 15 2024 12", "5 Jan 12:30:90", "5 Jan 2024 12::30", "5% May 2024", "1 1 20%"
	}
	if (months === 0) {
		return (numbers[0] === 0 && lengths[0] < 3) || isSpacedTime(text) || !haveDateSigns(text, read); // "00, 4, 6", "10 : 30 : 45", "10,20,30"
	}
	if (isTimeAtDay(text.slice(monthIndex === 0 ? 0 : positions[monthIndex - 1], monthStart), monthIndex > 0)) {
		return true; // "Version 5.2: 23 August 2024", "10:30: 23 Aug 24"
	}
	if (monthIndex === 0) {
		const end = monthStart + monthLength;
		const isNext = text.charCodeAt(end) === SPACE && isDigitCode(text.charCodeAt(end + 1)); // "Aug 23", no need to look closer
		return !isNext && !MONTH_AND_NUMBER_REGEX.test(text.slice(end)); // "You may pay 20", "Marion, IN 46952"
	}
	// "Version 2, June 1991"
	return (
		monthIndex === 1 && numbers.length === 2 && start > 0 && text.slice(positions[0], monthStart).includes(',') && hasOtherWords(text.slice(0, start))
	);
}

/**
 * Which of the numbers is the year. The order is that of setDate() in date-text.js.
 *
 * @param {DateText} read
 * @returns {number} -1 for a single number of up to two digits, which is a day
 */
function yearIndexOf({ numbers, lengths }) {
	if (numbers.length === 1) {
		return lengths[0] > 2 ? 0 : -1;
	}
	return numbers[0] >= 1 && numbers[0] <= 31 ? numbers.length - 1 : 0;
}

/**
 * Whether the numbers are not in an order somebody writes, or have not the digits of a date: days and months have one or two, years two or four
 * ("0023" would be 2023).
 *
 * @param {string} text
 * @param {DateText} read
 * @param {number} yearIndex - see yearIndexOf()
 * @returns {boolean}
 */
function isOutOfOrder(text, { start, numbers, lengths, positions, months, monthIndex }, yearIndex) {
	if (yearIndex === 0 && start > 0 && MINUS_IN_FRONT_REGEX.test(text.slice(0, start))) {
		return true; // "-2020-01-01" is before Christ: java.time, SQLite and format() write it like that
	}
	for (let i = 0; i < numbers.length; i++) {
		const length = lengths[i];
		if (i === yearIndex ? length !== 2 && (length !== 4 || numbers[i] < 100) && !DATE_OUTPUT_REGEX.test(text) : length > 2) {
			return true;
		}
	}
	if (months === 0) {
		// Without slashes, a day and a month that could have been swapped are left only when
		// dayFirstText() did not recognize the spelling ("11Z10.2023").
		return numbers[0] >= 1 && numbers[0] <= 12 && numbers[1] <= 12 && !text.includes('/', positions[0]);
	}
	// Two digits in front of a name are the day: "24 Jan 23" is the 24th, so that "32 Jan 23" and "00 Jan 23" are a wrong day, and not in 2032 or 2000
	const isWrongDay = yearIndex === 0 && lengths[0] === 2;
	// the year is between the month and the day ("Mart 1250.10") or the day and the month ("5-10 May")
	return numbers.length > 1 && (isWrongDay || monthIndex === 2 * yearIndex);
}

/**
 * Whether the two digits in the place of the year are none: two days ("May 5-10"), a time ("August 10 : 30"), and an apostrophe in front of another
 * number ("'24 Aug 23").
 *
 * @param {string} text
 * @param {DateText} read
 * @param {number} year - these digits
 * @returns {boolean}
 */
function isNoShortYear(text, read, year) {
	const { start, positions, months, monthIndex, monthStart, monthLength } = read;
	if (months === 1) {
		const areTwoDays =
			monthIndex === 0 &&
			TWO_DAYS_REGEX.test(text.slice(positions[0])) &&
			GAP_BEHIND_MONTH_REGEX.test(text.slice(monthStart + monthLength, positions[0]));
		if (areTwoDays || !haveNameSigns(text, read)) {
			return true;
		}
	}
	const marked = text.includes("'") ? APOSTROPHE_REGEX.exec(text) : null;
	// (behind a time, two digits can be anything: "5 January 09:05 07")
	if (marked === null ? read.isYearBehindTime : +marked[1] !== year) {
		return true;
	}
	const front = text.slice(0, start);
	return start > 0 && (hasOtherWords(front, text.includes('/')) || isBehindOtherEra(front, year));
}

/**
 * Whether what is in front of a whole date makes something else of it.
 *
 * @param {string} text
 * @param {DateText} read - with a year of four digits
 * @returns {boolean}
 */
function isBehindOther(text, read) {
	if (read.start === 0) {
		return false;
	}
	const front = text.slice(0, read.start);
	if (isBehindOtherEra(front, read.year)) {
		return true;
	}
	if (read.months === 0) {
		// (numbers between spaces need no other word to be something else: "Room 2024 5 6")
		return THREE_NUMBERS_REGEX.test(text.slice(read.start))
			? hasOtherWords(front)
			: haveTwoSigns(...signsBetween(text, read)) && hasOtherWordsOrMonth(front, text.includes('/'));
	}
	// "mar" is also Tuesday in Spanish and other languages: "ene 2 mar 2024" is in January. (But "Date: Sen 2 Mar 2015" was a Monday in Indonesian, and
	// "sen" is September in Azeri)
	const canBeTuesday = read.month === 3 && read.monthLength === 3 && read.monthIndex === 1 && WORD_AT_END_REGEX.test(front);
	return canBeTuesday && front.match(WORD_REGEX).some((word) => isMonthName(word) && !namesDayOf(word, read));
}

/**
 * What the date of a text lacks. readDateText() completes whatever is missing, like `Date`: a lone "5" is
 * May 1, 2001, "Jan 15" is in 2001, "12:60" is 1960, and it skips what it does not know ("Agustos 2024" and
 * "$ 2024" are January 1, 2024, "May contain 5%" is May 5).
 *
 * @param {string} text - after dayFirstText(), with spaces instead of comments
 * @param {DateText} read - of this text, with monthOfWord()
 * @returns {'year'|'day'|'date'|null} null when the text names a date (at least a year); 'year' for the name of a month and a
 * day, 'day' for one and a year with an apostrophe; 'date' when it names none, or none that can be trusted
 */
function missingInText(text, read) {
	const { start, numbers, lengths, months } = read;
	if (read.iso) {
		return numbers.length === 1 && lengths[0] === 6 ? 'date' : null; // "-150000" is an amount
	}
	if (hasOtherNumber(text, read)) {
		return 'date';
	}
	if (months === 0 && numbers.length < 3) {
		return isYearOrMonth(text, read) ? null : 'date';
	}
	const yearIndex = yearIndexOf(read);
	if (areNoParts(text, read) || isOutOfOrder(text, read, yearIndex)) {
		return 'date';
	}
	if (numbers.length === 1) {
		const front = text.slice(0, start);
		return start > 0 && (NUMBER_IN_FRONT_REGEX.test(front) || hasOtherWords(front)) ? 'date' : missingInPart(text, read);
	}
	const isOther = lengths[yearIndex] === 2 ? isNoShortYear(text, read, numbers[yearIndex]) : isBehindOther(text, read);
	return isOther ? 'date' : null;
}

/**
 * missingInText() for the name of a month and one number.
 *
 * @param {string} text
 * @param {DateText} read
 * @returns {'year'|'day'|'date'|null}
 */
function missingInPart(text, { month, monthIndex, numbers, lengths, positions, monthStart, monthLength, offset }) {
	const behind = text.slice(monthStart + monthLength);
	if (OTHER_SIGN_REGEX.test(text) || Math.abs(offset) > MAX_OFFSET || TIME_AT_MONTH_REGEX.test(behind) || YEAR_AT_PERIOD_REGEX.test(behind)) {
		return 'date'; // ("10:30 26-nov.-2024" has an offset of 20:24 instead of a year)
	}
	// (behind the month: "'28-Apr" is a text in a spreadsheet, whose sign for it is an apostrophe in front)
	const isMarked = monthIndex === 0 && text[positions[0] - 1] === "'";
	const isYear = lengths[0] > 2 || isMarked;
	if (isYear && text.includes(':')) {
		return 'date'; // "14:30-23 Aug 2024": the day was taken for an offset
	}
	if (lengths[0] > 2) {
		return null; // "May 2024"
	}
	if (isMarked) {
		// "Aug '24", also between quotation marks: "'Aug '24'". (But "Aug '24'" could be the 24th as well)
		const isQuoted = text[positions[0] + lengths[0]] === "'" && text[0] !== "'";
		return lengths[0] === 2 && !isQuoted ? 'day' : 'date';
	}
	if (numbers[0] < 1 || numbers[0] > 31) {
		return 'date'; // ("January 32" is not January 2032)
	}
	// Without a year, only names of the common languages and the global one count (see isCommonMonth)
	const word = text.slice(monthStart, monthStart + monthLength);
	return isEnglishMonth(word, month) || word.match(WORD_REGEX).every((name) => monthNamesOf(name).some(isCommonMonth)) ? 'year' : 'date';
}

/**
 * Whether the date a text names is on the weekday it names, and has an offset a timezone can have, at most 14 hours like in isValid(), and no other
 * one in parentheses. And whether its month is certain. (Every parse asks whether the date exists, see checkDay() in capture.js.)
 *
 * @param {string} text - as it was written, or in English when all its words belong to the date
 * @param {DateText} read
 * @param {string} source - as it was written
 * @returns {boolean}
 */
function namesRealDate(text, { year, month, day, offset, offsetMinutes, hasTwoMonths }, source) {
	if (hasTwoMonths || (offset !== null && (Math.abs(offset) > MAX_OFFSET || offsetMinutes > 59))) {
		return false;
	}
	const { plain, comments } = text.indexOf('(') === -1 ? { plain: text, comments: '' } : splitComments(text);
	if (offset !== null && namesOtherOffset(comments, offset)) {
		return false;
	}
	return (
		!namesWrongWeekday(plain, year, month, day) && !(comments !== '' && hasWrongWeekdayInComment(comments, withoutComments(source), year, month, day))
	);
}

// A date with slashes whose first two numbers can both be the month. (Not "1/01/2024", which is the same day in both orders)
const MONTH_OR_DAY_REGEX = /(?:^|\D)0?([1-9]|1[0-2]) ?\/ ?(?!0?\1 ?\/)(0?[1-9]|1[0-2]) ?\/ ?(\d{4}|\d\d)(?!\d)/;
// Words, the quotation marks of French and Russian, and the signs of Chinese and Japanese keyboards
const WORD_OR_SIGN_REGEX = late(String.raw`\p{L}(?:[.'’-]?[\p{L}\p{M}\u200c])*\.?|[«»\u3000-\u303f\uff01-\uff5e]`, 'gu');
const AMERICAN_WORD_REGEX = /^(?:at|(?:mon|tues?|wed(?:s|nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?)$/;
const PERIODS_REGEX = /[ap]\. ?m/i;

/**
 * A text without the words Americans write next to a date and a time. "p.m." is none of these where the global language writes it itself and has the day
 * first ("3/1/2024, 2:05 p.m." in Mexico), and "p. m." only where it has the month first (Puerto Rico).
 *
 * @param {string} text
 * @returns {string}
 */
function withoutAmericanWords(text) {
	let periods = /([ap])\.m\.?/gi;
	if (PERIODS_REGEX.test(text)) {
		const language = languageOfParse();
		if (!/^en\b/.test(language) && [...dayPeriods(language).names.keys()].some((name) => PERIODS_REGEX.test(name))) {
			periods = isMonthFirst(language) ? /([ap])\. ?m\.?/gi : /(?!)/;
		}
	}
	return text.replace(periods, '$1m').replace(WORD_OR_SIGN_REGEX, (spelling) => {
		const word = spelling.replace(/\.$/, '').toLowerCase();
		return TIME_WORDS.has(word) || AMERICAN_WORD_REGEX.test(word) ? '' : spelling;
	});
}

/**
 * Whether nobody can know the month of a date with slashes: both numbers can be it, and there is something in the text that is not American, as in
 * "05/08/2024 saat 14:30", "2/12/24, 2:05 p. m." and "3/1/2024（週三）". Without it, slashes are month first. What is in front of the first number
 * says nothing ("Tarih: 05/08/2024"), except for a part of the day, and a weekday can tell which one it is.
 *
 * @param {string} text
 * @returns {boolean}
 */
function isMonthUnclear(text) {
	const match = MONTH_OR_DAY_REGEX.exec(withPlainSigns(text));
	const wordsOf = (part) => withoutAmericanWords(part).match(WORD_OR_SIGN_REGEX);
	if (match === null || (!text.includes('(') && wordsOf(text) === null)) {
		return false;
	}
	const [month, day, digits] = match.slice(1).map(Number);
	const year = match[3].length === 2 ? fullYear(digits) : digits;
	const isOn = (days, ofMonth, ofDay) => (days & (1 << getDayOfWeek(year, ofMonth, ofDay))) !== 0;
	const start = text.search(/[\d\uff10-\uff19]/);
	const { plain, comments } = splitComments(text);
	// (and the sign in front of it: "（注）05/08/2024")
	const words = wordsOf(plain.slice(Math.max(start - 1, 0)));
	if (words !== null) {
		// ("14:30 h" has no Monday, though "H" is one in Hungarian)
		const days = /^[a-z]$/i.test(words[0]) ? 0 : ownWeekdays(words.join(' '), false);
		return !isOn(days, month, day) || isOn(days, day, month);
	}
	const front = withoutAmericanWords(plain.slice(0, start));
	if (LETTER_REGEX.test(front) && /^\d\d?:/.test(text.slice(start)) && periodIn(front, languageOfParse()) !== undefined) {
		return true;
	}
	// (a short word in plain letters is a day only in the global language and in English: "(so)". The rare ones are not asked for theirs)
	const daysOf = (name) => ownWeekdays(name, false) || (/[^ -~]|.{5}/.test(name) && isCommonName(name) ? weekdaysOfName(name) : 0);
	const days = comments.split(/[(),]/).reduce((all, name) => all | daysOf(withWholeName(name.trim(), () => [])), 0);
	return isOn(days, day, month) && !isOn(days, month, day);
}

module.exports = {
	fullYear,
	isDayName,
	isDayNameInFront,
	isEnglishMonth,
	dayFirstText,
	monthOfWord,
	isRangeOfMonths,
	isNoOffset,
	withoutWeekday,
	withoutDaysLikeMonths,
	monthOfTwo,
	namesDayOf,
	withPlainMonth,
	isMonthUnclear,
	missingDatePart,
	hasYearInComment,
	withoutComments,
	hasOtherTimezone,
	namesRealDate,
	withoutPadding,
	goesOnBehindNul,
};
