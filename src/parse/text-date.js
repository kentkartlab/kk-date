// Dates with a month name in any supported language ("15 January 2024").

const { COMMA } = require('../core/characters');
const { isDigitCode } = require('../core/digits');
const { daysFromCivil, weekdayOf } = require('../calendar/fields');
const { getMonthNumber, isCommonMonth, haveCommonLanguage, isOwnWeekday, weekdaysOfName } = require('../locale/names');
const { localFromFields, parseToday, isStrictParse, noteMismatch } = require('./capture');
const { namesWrongWeekday } = require('./weekday');
const { fullYear, isDayName, isEnglishMonth } = require('./text-rules');
const { format_types, format_types_regex } = require('../../constants');

// Ordinal day tokens accepted by the 'Do MMM YYYY' template ("1st", "3.", "1er", "3-й", ...).
const ORDINAL_DAY_TOKEN = /^\d{1,2}(st|nd|rd|th|\.|er|ème|te|º|ª|-й|वां|日|일|z|день)$/u;

// Length of an all-ASCII-digit token, or 0 when any character is not a digit.
function digitCount(token) {
	const len = token.length;
	for (let i = 0; i < len; i++) {
		if (!isDigitCode(token.charCodeAt(i))) {
			return 0;
		}
	}
	return len;
}

// "15 января 2024 г." is for word-order.js: no need to look for a weekday of this name in all languages
const YEAR_WORDS = new Set(['г.', 'г', 'р.', 'р']);

// Short names that are everyday words or abbreviations in other languages: they have to be in the language of the month
const SHORT_WORD_REGEX = /^[a-z]{1,3}\.?$/i;

// "Mar" is Tuesday in a dozen languages. ("5 Jan Mar" has two months in English, though Albanian has both, too)
const isMarchOrTuesday = (month, word) =>
	/^mar\.?$/i.test(word) && !isOwnWeekday('mar') && isEnglishMonth(month.replace('.', ''), getMonthNumber(month) || 1);

/**
 * Whether the word behind a day and a month is a weekday name (any language): "15 Temmuz Meydanı" is a square, and
 * "15 Temmuz Sk" a street, though "sk" is Sunday in Lithuanian. A short name has to be in the language of the month, or the weekday
 * of the date ("20 favrer 2026 ve"): "15 May St 2024" is a street as well, and no Wednesday in Czech.
 *
 * @param {string} word
 * @param {string} month - as it is written
 * @param {number} [year] - none without it
 * @param {number} [day]
 * @returns {boolean}
 */
function isDayNameBehind(word, month, year = -1, day = 0) {
	const other = word.endsWith('.') ? word.slice(0, -1) : `${word}.`;
	const isShort = word.length < 5 && SHORT_WORD_REGEX.test(word);
	if (year === -1 && isMarchOrTuesday(month, word)) {
		return false;
	}
	if (haveCommonLanguage(month, word) || (!isShort && (isDayName(word) || isDayName(other)))) {
		return true;
	}
	const monthNumber = getMonthNumber(month);
	if (year === -1 || monthNumber === 0 || (word.length < 3 && isEnglishMonth(month, monthNumber))) {
		return false;
	}
	const weekday = weekdayOf(daysFromCivil(year, monthNumber - 1, day));
	return ((weekdaysOfName(word) | weekdaysOfName(other)) & (1 << weekday)) !== 0;
}

/**
 * Claims a text-month input for `template` when — and only when — the happy path is certain:
 * the template's own legacy regex accepts the whole string, the month name is known, and the
 * day is 1-31 (one the month does not have rolls over).
 * Every other shape returns false so the caller's legacy ladder handles it byte-identically.
 *
 * @param {KkDate} kkDate
 * @param {string} input - the full raw input (regex verification target)
 * @param {string} template - key into format_types / format_types_regex
 * @param {number} year
 * @param {string} monthToken - month name token, any supported language
 * @param {number} day
 * @returns {boolean} true when claimed (kkDate.date and kkDate.detected_format are set)
 */
function claimTextDate(kkDate, input, template, year, monthToken, day) {
	if (day < 1 || day > 31 || !format_types_regex[template].test(input)) {
		return false;
	}
	const monthNumber = getMonthNumber(monthToken);
	if (!monthNumber) {
		return false;
	}
	if (isStrictParse() && namesWrongWeekday(input, year, monthNumber, day)) {
		noteMismatch();
	}
	kkDate.date = localFromFields(year, monthNumber - 1, day, 0, 0, 0, 0);
	kkDate.detected_format = format_types[template];
	return true;
}

// Whether a word is the number of a day: one or two digits
function isDayNumber(token) {
	const digits = digitCount(token);
	return digits === 1 || digits === 2;
}

const endsWithComma = (token) => token.charCodeAt(token.length - 1) === COMMA;

/**
 * tryParseTextDate() for "15 January" and "January 2024".
 *
 * @param {KkDate} kkDate
 * @param {string} input
 * @param {string[]} words - of the input
 * @returns {boolean}
 */
function claimTwoWords(kkDate, input, [first, second]) {
	if (isDayNumber(first)) {
		// "15 January" — current year in the global timezone (legacy behavior)
		return isCommonMonth(second) && claimTextDate(kkDate, input, 'DD MMMM', parseToday().year, second, +first);
	}
	return digitCount(first) === 0 && digitCount(second) === 4 && claimTextDate(kkDate, input, 'MMMM YYYY', +second, first, 1);
}

/**
 * tryParseTextDate() for a day, a month and a year or a weekday.
 *
 * @param {KkDate} kkDate
 * @param {string} input
 * @param {string[]} words - of the input
 * @returns {boolean}
 */
function claimThreeWords(kkDate, input, [first, second, third]) {
	const lastDigits = digitCount(third);
	if (isDayNumber(first)) {
		switch (lastDigits) {
			case 4:
				// "15 January 2024" — the zero-padded single-digit day belongs to D MMMM YYYY
				return (
					claimTextDate(kkDate, input, 'DD MMMM YYYY', +third, second, +first) || claimTextDate(kkDate, input, 'D MMMM YYYY', +third, second, +first)
				);
			case 2:
				// "15 Jan 24"
				return claimTextDate(kkDate, input, 'D MMMM YYYY', fullYear(+third), second, +first);
			case 0:
				// "15 January Monday" — a real weekday name is required ("15 Temmuz Meydanı" is a square)
				return (
					isCommonMonth(second) &&
					isDayNameBehind(third, second) &&
					claimTextDate(kkDate, first.length === 1 ? `0${input}` : input, 'DD MMMM dddd', parseToday().year, second, +first)
				);
			default:
				return false;
		}
	}
	const firstDigits = digitCount(first);
	if (firstDigits === 4 && lastDigits === 2) {
		// "2024 Jan 15"
		return claimTextDate(kkDate, input, 'YYYY MMM DD', +first, second, +third);
	}
	// "1st Jan 2024" — legacy 'Do MMM YYYY' accepts any 4-digit year
	return (
		firstDigits === 0 &&
		lastDigits === 4 &&
		ORDINAL_DAY_TOKEN.test(first) &&
		claimTextDate(kkDate, input, 'Do MMM YYYY', +third, second, parseInt(first, 10))
	);
}

/**
 * tryParseTextDate() for a day, a month, a year and a weekday. Behind the day, a real weekday name is required; in front of it, with a
 * comma, any word counts as one ("Meeting, 15 January 2024").
 *
 * @param {KkDate} kkDate
 * @param {string} input
 * @param {string[]} words - of the input
 * @returns {boolean}
 */
function claimFourWords(kkDate, input, [first, second, third, fourth]) {
	if (digitCount(fourth) !== 4) {
		// "15 January 2024 Monday"
		return (
			isDayNumber(first) &&
			digitCount(third) === 4 &&
			!YEAR_WORDS.has(fourth) &&
			isDayNameBehind(fourth, second, +third, +first) &&
			claimTextDate(kkDate, input, 'DD MMMM YYYY dddd', +third, second, +first)
		);
	}
	if (endsWithComma(first)) {
		// "Monday, 15 January 2024"
		return claimTextDate(kkDate, input, 'dddd, DD MMMM YYYY', +fourth, third, +second);
	}
	if (endsWithComma(third)) {
		// "15 January Monday, 2024"
		return (
			isDayNameBehind(third.slice(0, -1), second, +fourth, +first) && claimTextDate(kkDate, input, 'DD MMMM dddd, YYYY', +fourth, second, +first)
		);
	}
	// "15 January Monday 2024"
	return (
		isDayNumber(first) &&
		isDayNameBehind(third, second, +fourth, +first) &&
		claimTextDate(kkDate, input, 'DD MMMM dddd YYYY', +fourth, second, +first)
	);
}

/**
 * Fast path for common text-month inputs ("15 January 2024", "Monday, 15 January 2024", ...):
 * predicts the template from the token layout, then delegates to claimTextDate which verifies
 * with the template's original regex — so acceptance is bit-identical to the legacy ladder.
 * Prediction order mirrors the ladder's claim precedence for overlapping layouts
 * (DD MMMM YYYY before D MMMM YYYY, ordinal Do before the 4-token forms).
 *
 * Declined shapes (unknown month names, day tokens with junk, extra tokens, ...) return false and
 * MUST keep falling through (see parseOtherText in detect.js).
 *
 * @param {KkDate} kkDate
 * @param {string} input - constructor string input containing at least one space
 * @returns {boolean} true when claimed
 */
function tryParseTextDate(kkDate, input) {
	const words = input.split(' ');
	switch (words.length) {
		case 2:
			return claimTwoWords(kkDate, input, words);
		case 3:
			return claimThreeWords(kkDate, input, words);
		case 4:
			return claimFourWords(kkDate, input, words);
		default:
			return false;
	}
}

module.exports = { isDayNameBehind, tryParseTextDate };
