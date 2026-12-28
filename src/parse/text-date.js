// Dates with a month name in any supported language ("15 January 2024").

const { daysFromCivil, weekdayOf } = require('../calendar/fields');
const { getMonthNumber, isCommonMonth, haveCommonLanguage, weekdaysOfName } = require('../locale/names');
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
		const code = token.charCodeAt(i);
		if (code < 48 || code > 57) {
			return 0;
		}
	}
	return len;
}

// "15 января 2024 г." is for word-order.js: no need to look for a weekday of this name in all languages
const YEAR_WORDS = new Set(['г.', 'г', 'р.', 'р']);

// Short names that are everyday words or abbreviations in other languages: they have to be in the language of the month
const SHORT_WORD_REGEX = /^[a-z]{1,3}\.?$/i;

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
	if (haveCommonLanguage(month, word) || (!isShort && (isDayName(word) || isDayName(other)))) {
		return true;
	}
	const month_number = getMonthNumber(month);
	if (year === -1 || month_number === 0 || (word.length < 3 && isEnglishMonth(month, month_number))) {
		return false;
	}
	const weekday = weekdayOf(daysFromCivil(year, month_number - 1, day));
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
	const parts = input.split(' ');
	const count = parts.length;
	if (count === 3) {
		const dayDigits = digitCount(parts[0]);
		const lastDigits = digitCount(parts[2]);
		if (dayDigits >= 1 && dayDigits <= 2) {
			if (lastDigits === 4) {
				// "15 January 2024" — the zero-padded single-digit day belongs to D MMMM YYYY
				return (
					claimTextDate(kkDate, input, 'DD MMMM YYYY', +parts[2], parts[1], +parts[0]) ||
					claimTextDate(kkDate, input, 'D MMMM YYYY', +parts[2], parts[1], +parts[0])
				);
			}
			if (lastDigits === 2) {
				// "15 Jan 24"
				return claimTextDate(kkDate, input, 'D MMMM YYYY', fullYear(+parts[2]), parts[1], +parts[0]);
			}
			if (lastDigits === 0) {
				// "15 January Monday" — a real weekday name is required ("15 Temmuz Meydanı" is a square)
				return (
					isCommonMonth(parts[1]) &&
					isDayNameBehind(parts[2], parts[1]) &&
					claimTextDate(kkDate, dayDigits === 1 ? `0${input}` : input, 'DD MMMM dddd', parseToday().year, parts[1], +parts[0])
				);
			}
			return false;
		}
		if (dayDigits === 4 && lastDigits === 2) {
			// "2024 Jan 15"
			return claimTextDate(kkDate, input, 'YYYY MMM DD', +parts[0], parts[1], +parts[2]);
		}
		if (dayDigits === 0 && lastDigits === 4 && ORDINAL_DAY_TOKEN.test(parts[0])) {
			// "1st Jan 2024" — legacy 'Do MMM YYYY' accepts any 4-digit year
			return claimTextDate(kkDate, input, 'Do MMM YYYY', +parts[2], parts[1], parseInt(parts[0], 10));
		}
		return false;
	}
	if (count === 4) {
		if (digitCount(parts[3]) !== 4) {
			// "15 January 2024 Monday" — the weekday must be a real weekday name (no legacy rung ever
			// claimed this shape, so junk words keep failing)
			const dayDigits = digitCount(parts[0]);
			if (
				dayDigits >= 1 &&
				dayDigits <= 2 &&
				digitCount(parts[2]) === 4 &&
				!YEAR_WORDS.has(parts[3]) &&
				isDayNameBehind(parts[3], parts[1], +parts[2], +parts[0])
			) {
				return claimTextDate(kkDate, input, 'DD MMMM YYYY dddd', +parts[2], parts[1], +parts[0]);
			}
			return false;
		}
		const day = digitCount(parts[1]) ? +parts[1] : +parts[0];
		if (parts[0].charCodeAt(parts[0].length - 1) === 44) {
			// "Monday, 15 January 2024"
			return claimTextDate(kkDate, input, 'dddd, DD MMMM YYYY', +parts[3], parts[2], day);
		}
		if (parts[2].charCodeAt(parts[2].length - 1) === 44) {
			// "15 January Monday, 2024" — detected_format is the real template here; the legacy
			// rung historically mislabeled it (see the constructor ladder). A real weekday name is required.
			return (
				isDayNameBehind(parts[2].slice(0, -1), parts[1], +parts[3], +parts[0]) &&
				claimTextDate(kkDate, input, 'DD MMMM dddd, YYYY', +parts[3], parts[1], +parts[0])
			);
		}
		const dayDigits = digitCount(parts[0]);
		if (dayDigits >= 1 && dayDigits <= 2 && isDayNameBehind(parts[2], parts[1], +parts[3], +parts[0])) {
			// "15 January Monday 2024" — a real weekday name is required (new shape, see above)
			return claimTextDate(kkDate, input, 'DD MMMM dddd YYYY', +parts[3], parts[1], +parts[0]);
		}
		return false;
	}
	if (count === 2) {
		const dayDigits = digitCount(parts[0]);
		if (dayDigits >= 1 && dayDigits <= 2) {
			// "15 January" — current year in the global timezone (legacy behavior)
			return isCommonMonth(parts[1]) && claimTextDate(kkDate, input, 'DD MMMM', parseToday().year, parts[1], +parts[0]);
		}
		if (dayDigits === 0 && digitCount(parts[1]) === 4) {
			// "January 2024"
			return claimTextDate(kkDate, input, 'MMMM YYYY', +parts[1], parts[0], 1);
		}
	}
	return false;
}

module.exports = { isDayNameBehind, tryParseTextDate };
