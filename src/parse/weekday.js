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
const { plainName, timezoneOfCity, withoutTimezoneIds } = require('../timezone/names');

// Words, with the digit in front of an ordinal suffix ("1st", "st" being Wednesday in Czech) and the
// periods of an abbreviation ("Mon.", "B.E.": Monday in Azeri)
const WORD_REGEX = /\d?[\p{L}\p{M}]+(?:\.[\p{L}\p{M}]+)*\.?/gu;
const DIGIT_REGEX = /^\d/;
const INNER_PERIOD_REGEX = /\.(?!$)/;
const TWO_DIGITS_REGEX = /^\d\d$/;
// What is in front of the first number: "Due: ", "Monday, "
const FRONT_REGEX = /^\D+/;
// No label with the name of a city or a timezone is longer, and no date without a space between its words
const MAX_NAME_LENGTH = 100;
const ENGLISH_ABBREVIATION_REGEX = /^(?:mon|tue|wed|thu|fri|sat|sun)$/i;

// What a word says about a weekday
const UNKNOWN = 0;
const FITS = 1;
const DIFFERS = 2;

/**
 * @param {string} word - can end with a period
 * @returns {number} 1-12, or 0 when it is no name of a month
 */
const monthNamed = (word) => getMonthNumber(word) || (word.endsWith('.') ? getMonthNumber(word.slice(0, -1)) : 0);

/**
 * Whether a word is a weekday name that does not stand for the weekday of a date. The name of its month ("mar"), and one that is the
 * right day in another language, do not count.
 *
 * @param {string} word
 * @param {number} weekday - 0-6, Sunday = 0
 * @param {number} month - 1-12, that of the date
 * @returns {number} UNKNOWN for a word that is no name at all
 */
function compareWeekday(word, weekday, month) {
	if (DIGIT_REGEX.test(word) || TIME_WORDS.has(word.toLowerCase())) {
		return FITS;
	}
	const plain = word.endsWith('.') ? word.slice(0, -1) : word;
	const days = weekdaysOfName(word);
	const plainDays = plain === word ? days : weekdaysOfName(plain);
	const bit = 1 << weekday;
	const differs = (days !== 0 && (days & bit) === 0) || (plainDays !== 0 && (plainDays & bit) === 0);
	if (!differs && (days !== 0 || plainDays !== 0)) {
		return FITS;
	}
	// (first the month: the short names are looked up in 250 languages, which takes a fifth of a second once)
	const named = monthNamed(word);
	if (named === month || (named !== 0 && !differs)) {
		return FITS; // (but "mar" is a Tuesday next to another month)
	}
	if (isMinWeekday(plain, weekday)) {
		return FITS; // "Pe" is Thursday for format('dd') in Turkish, and Friday in Finnish
	}
	if (!differs && plain.length <= MAX_NAME_LENGTH && INNER_PERIOD_REGEX.test(plain)) {
		// "Mon.23.Aug." has no space between its words
		return plain.split('.').some((part) => compareWeekday(part, weekday, month) === DIFFERS) ? DIFFERS : UNKNOWN;
	}
	return differs || isOwnMinWeekday(plain) ? DIFFERS : UNKNOWN;
}

/**
 * A text without what cannot be a weekday in front of its date: the id of a timezone, a city ("La Paz"), and next to ordinary words or a
 * whole name the short ones, which are the abbreviation of a weekday in some language ("Son tarih", "Due to", "St. Moritz"). They still
 * count in front of a comma ("Mo, den 5. Januar"), and the English ones right in front of the date ("Meeting Mon 5 January").
 *
 * @param {string} text
 * @param {number} weekday - 0-6
 * @param {number} month - 1-12
 * @returns {string}
 */
function withoutLabel(text, weekday, month) {
	const front = FRONT_REGEX.exec(text)?.[0];
	if (front === undefined) {
		return text;
	}
	const rest = text.slice(front.length);
	// (the patterns are not made for long texts)
	const isShort = front.length <= MAX_NAME_LENGTH;
	const label = isShort ? withoutTimezoneIds(front) : front;
	if (isShort && timezoneOfCity(plainName(label)) !== undefined) {
		return rest;
	}
	const words = label.match(WORD_REGEX) ?? [];
	const isLong = (word) => word.replace('.', '').length > 3;
	const isOrdinary = (word) => compareWeekday(word, weekday, month) === UNKNOWN || (words.length > 1 && isLong(word) && weekdaysOfName(word) !== 0);
	if (!words.some(isOrdinary)) {
		return `${label}${rest}`;
	}
	// (the month can be between it and the day: "Meeting Mon January 5")
	let last = words.length - 1;
	while (last > 0 && getMonthNumber(words[last]) !== 0) {
		last--;
	}
	let index = -1;
	const isWeekday = (word, at) => {
		index++;
		return isLong(word) || label[at + word.length] === ',' || (index === last && ENGLISH_ABBREVIATION_REGEX.test(word));
	};
	return `${label.replace(WORD_REGEX, (word, at) => (isWeekday(word, at) ? word : ' '))}${rest}`;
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
 * @param {string} source - without comments in parentheses
 * @param {number} year
 * @param {number} month - 1-12
 * @param {number} day
 * @returns {boolean}
 */
function namesWrongWeekday(source, year, month, day) {
	const words = source.match(WORD_REGEX);
	if (words === null) {
		return false;
	}
	const weekday = weekdayOf(daysFromCivil(year, month - 1, day));
	const isWrong = (word) => compareWeekday(word, weekday, month) === DIFFERS;
	if (words.every((word) => compareWeekday(word, weekday, month) === FITS)) {
		// ("mar 14 mar 2024" was a Thursday: only one of them is the month)
		const months = words.filter((word) => monthNamed(word) === month);
		return months.length > 1 && months.some((word) => compareWeekday(word, weekday, 0) === DIFFERS);
	}
	const names = irregularNamesIn(source, true);
	if (names.length === 0) {
		return (withoutLabel(source, weekday, month).match(WORD_REGEX) ?? []).some(isWrong);
	}
	// The unknown word can be part of a name of several ("segunda-feira"), and so can the wrong one: "çərşənbə" is
	// Wednesday in Azeri, "çərşənbə axşamı" Tuesday.
	let rest = foldName(source);
	for (const name of names) {
		const others = withoutName(rest, foldName(name));
		if (others !== rest && isWrong(name)) {
			return true;
		}
		rest = others;
	}
	return (rest.match(WORD_REGEX) ?? []).some(isWrong);
}

module.exports = { namesWrongWeekday };
