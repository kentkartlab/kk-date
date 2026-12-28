// The weekday in a text, for strict parsing.

const { weekdayOf, daysFromCivil } = require('../calendar/fields');
const {
	REGULAR_NAME_REGEX,
	TIME_WORDS,
	foldName,
	getMonthNumber,
	irregularNamesIn,
	isMinWeekday,
	isOwnMinWeekday,
	weekdaysOfName,
} = require('../locale/names');

// Words, with the digit in front of an ordinal suffix ("1st", "st" being Wednesday in Czech) and the
// periods of an abbreviation ("Mon.", "B.E.": Monday in Azeri)
const WORD_REGEX = /\d?[\p{L}\p{M}]+(?:\.[\p{L}\p{M}]+)*\.?/gu;
const DIGIT_REGEX = /^\d/;
const INNER_PERIOD_REGEX = /\.(?!$)/;
const TWO_DIGITS_REGEX = /^\d\d$/;

// What a word says about a weekday
const UNKNOWN = 0;
const FITS = 1;
const DIFFERS = 2;

/**
 * Whether a word is a weekday name that does not stand for a weekday. A word that can also be a month ("mar"), or the
 * right day in another language, does not count.
 *
 * @param {string} word
 * @param {number} weekday - 0-6, Sunday = 0
 * @returns {number} UNKNOWN for a word that is no name at all
 */
function compareWeekday(word, weekday) {
	if (DIGIT_REGEX.test(word) || TIME_WORDS.has(word.toLowerCase())) {
		return FITS;
	}
	const plain = word.endsWith('.') ? word.slice(0, -1) : word;
	const days = weekdaysOfName(word);
	const plain_days = plain === word ? days : weekdaysOfName(plain);
	const bit = 1 << weekday;
	const differs = (days !== 0 && (days & bit) === 0) || (plain_days !== 0 && (plain_days & bit) === 0);
	if (!differs && (days !== 0 || plain_days !== 0)) {
		return FITS;
	}
	if (isMinWeekday(plain, weekday)) {
		return FITS; // "Pe" is Thursday for format('dd') in Turkish, and Friday in Finnish
	}
	if (getMonthNumber(word) !== 0 || (plain !== word && getMonthNumber(plain) !== 0)) {
		return FITS;
	}
	if (!differs && INNER_PERIOD_REGEX.test(plain)) {
		// "Mon.23.Aug." has no space between its words
		return plain.split('.').some((part) => compareWeekday(part, weekday) === DIFFERS) ? DIFFERS : UNKNOWN;
	}
	return differs || isOwnMinWeekday(plain) ? DIFFERS : UNKNOWN;
}

/**
 * Whether two characters belong to the same word or number. (With the pattern of names, as each one with all letters of
 * Unicode takes time when the library is loaded.)
 *
 * @param {string} pair - one character only at an end of the text
 * @returns {boolean}
 */
function isInsideWord(pair) {
	return TWO_DIGITS_REGEX.test(pair) || (pair.length === 2 && REGULAR_NAME_REGEX.test(pair) && !pair.includes('.'));
}

/**
 * A text without a name, wherever it is not a part of something longer ("tháng 1" in "tháng 10").
 *
 * @param {string} text
 * @param {string} name - both folded
 * @returns {string} with a semicolon for each
 */
function withoutName(text, name) {
	let rest = '';
	let from = 0;
	for (let start = text.indexOf(name); start !== -1; start = text.indexOf(name, start + name.length)) {
		const end = start + name.length;
		if (!isInsideWord(text.slice(Math.max(start - 1, 0), start + 1)) && !isInsideWord(text.slice(end - 1, end + 1))) {
			rest += `${text.slice(from, start)};`;
			from = end;
		}
	}
	return rest + text.slice(from);
}

/**
 * Whether a text names a weekday other than that of its date ("Monday, 23 August 2024" was a Friday).
 *
 * @param {string} text - without comments in parentheses
 * @param {number} year
 * @param {number} month - 1-12
 * @param {number} day
 * @returns {boolean}
 */
function namesWrongWeekday(text, year, month, day) {
	const words = text.match(WORD_REGEX);
	if (words === null) {
		return false;
	}
	const weekday = weekdayOf(daysFromCivil(year, month - 1, day));
	if (words.every((word) => compareWeekday(word, weekday) === FITS)) {
		return false;
	}
	// The unknown word can be part of a name of several ("segunda-feira"), and so can the wrong one: "çərşənbə" is
	// Wednesday in Azeri, "çərşənbə axşamı" Tuesday.
	let rest = foldName(text);
	for (const name of irregularNamesIn(text, true)) {
		const others = withoutName(rest, foldName(name));
		if (others !== rest && compareWeekday(name, weekday) === DIFFERS) {
			return true;
		}
		rest = others;
	}
	return (rest.match(WORD_REGEX) ?? []).some((word) => compareWeekday(word, weekday) === DIFFERS);
}

module.exports = { namesWrongWeekday };
