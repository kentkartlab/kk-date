// What kk-date makes of the texts readDateText() reads: the parser it follows reads numeric dates month first,
// takes every word that starts like an English month for it, and fills in whatever is missing.

const { isRealDate } = require('../calendar/fields');
const { TIME_WORDS, isValidDayName, getMonthNumber } = require('../locale/names');
const { namesWrongWeekday } = require('./weekday');

// A numeric date with dots, dashes or spaces: after words and at most one time, "4.1.2024",
// "04-01-24", "4. 1. 2024". Every quantifier is followed by characters it cannot match itself, so the
// pattern runs in linear time.
const DAY_FIRST_REGEX = /^([^\d(]*(?:\d{1,2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?[^\d(]+)?)(\d{1,2})([\s.-]+)(\d{1,2})([\s.-]+)(\d{4}|\d{2})(?!\d)/;
const MONTH_WORD_REGEX = /(?:^|[^\p{L}\p{M}])(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/iu;
// Words that count as a month because of their first three letters, longer than an abbreviation
const LONG_MONTH_WORD_REGEX = /(?:^|[^\p{L}\p{M}])((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[\p{L}\p{M}]+)/giu;
const ENGLISH_MONTH_REGEX = /\b(?:january|february|march|april|june|july|august|september|october|november|december)\b/i;
const FIRST_WORD_REGEX = /^\s*([\p{L}\p{M}]+)[.,]?\s+/u;
const WORD_REGEX = /[\p{L}\p{M}]+/gu;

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

// The text without comments in parentheses, which are skipped.
function withoutComments(text) {
	let out = '';
	let depth = 0;
	for (const character of text) {
		if (character === '(') {
			depth++;
		} else if (character === ')' && depth > 0) {
			depth--;
		} else if (depth === 0) {
			out += character;
		}
	}
	return out;
}

/**
 * readDateText() reads a numeric date month first whatever separates its parts. kk-date reads it day
 * first unless it is written with slashes, as in its own templates (DD.MM.YYYY, DD-MM-YYYY): such a
 * date is handed over as "month/day/year", the rest of the text (time, zone) unchanged. A date that
 * only exists month first ("12-25-2024") is left as it is.
 *
 * @param {string} text
 * @returns {string|null} null for a date that would be misread and nobody writes that way
 */
function dayFirstText(text) {
	const source = text.indexOf('(') === -1 ? text : withoutComments(text);
	const match = DAY_FIRST_REGEX.exec(source);
	if (match === null) {
		return text;
	}
	const day = +match[2];
	const month = +match[4];
	const year = match[6].length === 2 ? fullYear(+match[6]) : +match[6];
	if (!isRealDate(year, month, day)) {
		if (day > 31) {
			return text; // "99.12.31" can only start with the year
		}
		// "12-25-2024" can only be month first, but "04-31-2024" is no date in any order, and "12.30.45" is
		// rather a time than December 30, 2045
		const isTime = match[6].length === 2 && match[3].includes('.');
		return !isTime && isRealDate(year, day, month) ? text : null;
	}
	if (year < 100) {
		return null; // (the years 0-99 would become 1950-2049)
	}
	let before = match[1];
	const word = FIRST_WORD_REGEX.exec(before);
	if (word !== null && isValidDayName(word[1])) {
		// a weekday says nothing new, and in some languages it starts like a month ("Marți")
		before = before.slice(word[0].length);
	}
	if (MONTH_WORD_REGEX.test(before)) {
		return text;
	}
	return `${before}${month}/${day}/${String(year).padStart(4, '0')}${source.slice(match[0].length)}`;
}

/**
 * The month of a text with a month name. readDateText() reads it from the first three letters of a word:
 * "marraskuu", Finnish for November, is March for it.
 *
 * @param {string} text
 * @param {DateText} read
 * @returns {number} 1-12
 */
function realMonth(text, read) {
	if (read.monthLength <= 3 || ENGLISH_MONTH_REGEX.test(text)) {
		return read.month; // no month name, or an English one
	}
	let month = 0;
	for (const [, word] of text.matchAll(LONG_MONTH_WORD_REGEX)) {
		month = monthOfWord(word); // the last one counts
	}
	return month === 0 ? read.month : month;
}

// The longest name of a month Intl has is 30 characters long (in Makonde)
const MAX_MONTH_NAME_LENGTH = 40;

/**
 * The month a word names, also with an ending ("marraskuun").
 *
 * @param {string} word
 * @returns {number} 1-12, or 0
 */
function monthOfWord(word) {
	for (let length = Math.min(word.length, MAX_MONTH_NAME_LENGTH); length > 3; length--) {
		const month = getMonthNumber(word.slice(0, length));
		if (month !== 0) {
			return month;
		}
	}
	return 0;
}

/**
 * What the date of a text lacks. readDateText() completes whatever is missing, like `Date`: a lone "5" is
 * May 1, 2001, "Jan 15" is in 2001, "12:60" is 1960, and it skips words it does not know ("Agustos 2024" is
 * January 1, 2024).
 *
 * @param {string} text - after dayFirstText()
 * @param {DateText} read
 * @returns {string|null} null when the text names a date (at least a year); 'year' for a month name
 * and a day; 'date' when it names none, or none that can be trusted
 */
function missingDatePart(text, { iso, numbers, lengths, monthLength }) {
	if (iso) {
		return null;
	}
	const count = numbers.length;
	const first = numbers[0];
	const named = monthLength > 0;
	// Days and months have one or two digits, years two or four; more only after a month name, as Date
	// itself prints them ("Sat Sep 13 275760"). "0023" would be 2023.
	if (lengths.some((length, i) => length === 3 || (length === 4 && numbers[i] < 100) || (length > 4 && !named))) {
		return 'date';
	}
	if (named) {
		if (count > 2) {
			return 'date';
		}
		if (count === 1 && lengths[0] <= 2) {
			return first >= 1 && first <= 31 ? 'year' : 'date'; // ("January 32" is not January 2032)
		}
		return null;
	}
	if (count === 3) {
		// Without slashes, a day and a month that could have been swapped are left only when
		// dayFirstText() did not recognize the spelling ("11Z10.2023").
		return lengths[0] <= 2 && first <= 12 && numbers[1] <= 12 && !text.includes('/') ? 'date' : null;
	}
	if (count === 2) {
		return lengths[0] === 4 ? null : 'date'; // "2024/05" is a month, "1/15" and "99/05" are no dates
	}
	if (count !== 1 || lengths[0] !== 4) {
		return 'date'; // a lone number is only a year when it is written like one
	}
	const words = withoutComments(text).match(WORD_REGEX);
	return words === null || words.every((word) => TIME_WORDS.has(word.toLowerCase())) ? null : 'date';
}

/**
 * Whether the date a text names exists (30 February does not) and is on the weekday it names.
 *
 * @param {string} text - as it was written
 * @param {DateText} read
 * @returns {boolean}
 */
function namesRealDate(text, { iso, numbers, year, month, day }) {
	// (a 0 in front is neither a day nor a month, and nobody writes the year 2000 like that)
	return (iso || numbers[0] !== 0) && isRealDate(year, month, day) && !namesWrongWeekday(withoutComments(text), year, month, day);
}

module.exports = { fullYear, dayFirstText, realMonth, missingDatePart, namesRealDate };
