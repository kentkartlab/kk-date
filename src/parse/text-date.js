// Dates with a month name in any supported language ("15 January 2024").

const { COMMA } = require('../core/characters');
const { isDigitCode } = require('../core/digits');
const { late, LETTER_REGEX } = require('../core/letters');
const { MAX_DATE_LENGTH } = require('../core/numbers');
const { ORDINAL_SUFFIX_ALTS } = require('../core/ordinals');
const { getDayOfWeek, isUsualYear } = require('../calendar/fields');
const {
	TIME_WORDS,
	foldName,
	getMonthNumber,
	isCommonMonth,
	isEnglishWord,
	isDisputedMonth,
	isNameOfForm,
	haveCommonLanguage,
	irregularNamesIn,
	isOwnWeekday,
	languageOfParse,
	languageTable,
	monthOfDate,
	monthOfText,
	weekdaysOfName,
} = require('../locale/names');
const { localFromDay, parseToday, isStrictParse, noteMismatch } = require('./capture');
const { namesWrongWeekday } = require('./weekday');
const { fullYear, isDayName, isDayNameInFront, isEnglishMonth, withoutComments } = require('./text-rules');
const { format_types, format_types_regex, month_numbers } = require('../../constants');

// Ordinal day tokens accepted by the 'Do MMM YYYY' template ("1st", "3.", "1er", "3-й", ...).
const ORDINAL_DAY_TOKEN = new RegExp(`^\\d{1,2}(?:${ORDINAL_SUFFIX_ALTS})$`, 'u');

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
	const isShort = SHORT_WORD_REGEX.test(word);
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
	const weekday = getDayOfWeek(year, monthNumber, day);
	return ((weekdaysOfName(word) | weekdaysOfName(other)) & (1 << weekday)) !== 0;
}

/**
 * Claims a text-month input for `template` when — and only when — the happy path is certain:
 * the template's own legacy regex accepts the whole string, the month name is known, and the
 * day is 1-31 (one the month does not have is refused later, see checkDay() in capture.js).
 * Every other shape returns false so the caller's legacy ladder handles it byte-identically.
 *
 * @param {KkDate} kkDate
 * @param {string} input - the full raw input (regex verification target)
 * @param {string} template - key into format_types / format_types_regex
 * @param {number} year
 * @param {string} monthToken - month name token, any supported language
 * @param {number} day
 * @param {string|null} [dayToken] - weekday name token
 * @param {string} [written] - the text itself, where input is without a period of it
 * @returns {boolean} true when claimed (kkDate.date and kkDate.detected_format are set)
 */
function claimTextDate(kkDate, input, template, year, monthToken, day, dayToken = null, written = input) {
	if (day < 1 || day > 31 || !format_types_regex[template].test(input)) {
		return false;
	}
	const monthNumber = monthOfDate(getMonthNumber(monthToken), monthToken, dayToken, year, day);
	if (!monthNumber) {
		return false;
	}
	if (isStrictParse() && namesWrongWeekday(written, year, monthNumber, day)) {
		noteMismatch();
	}
	kkDate.date = localFromDay(year, monthNumber - 1, day);
	kkDate.detected_format = format_types[template];
	return true;
}

// Whether a word is the number of a day: one or two digits
function isDayNumber(token) {
	const digits = digitCount(token);
	return digits === 1 || digits === 2;
}

// Whether a word is a year: four digits, from 1700 to 2199
const isYear = (token) => digitCount(token) === 4 && isUsualYear(+token);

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
		return isCommonMonth(second) && !isEnglishWord(second) && claimTextDate(kkDate, input, 'DD MMMM', parseToday().year, second, +first);
	}
	return digitCount(first) === 0 && isYear(second) && claimTextDate(kkDate, input, 'MMMM YYYY', +second, first, 1);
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
				// "15 January 2024"
				return isYear(third) && claimTextDate(kkDate, input, 'DD MMMM YYYY', +third, second, +first);
			case 2:
				// "15 Jan 24"
				return claimTextDate(kkDate, input, 'D MMMM YYYY', fullYear(+third), second, +first);
			case 0:
				// "15 January Monday" — a real weekday name is required ("15 Temmuz Meydanı" is a square)
				return (
					isCommonMonth(second) &&
					!isEnglishWord(second, third) &&
					isDayNameBehind(third, second) &&
					claimTextDate(kkDate, first.length === 1 ? `0${input}` : input, 'DD MMMM dddd', parseToday().year, second, +first, third)
				);
			default:
				return false;
		}
	}
	if (isYear(first) && lastDigits === 2) {
		// "2024 Jan 15"
		return claimTextDate(kkDate, input, 'YYYY MMM DD', +first, second, +third);
	}
	// "1st Jan 2024" — legacy 'Do MMM YYYY' accepts any 4-digit year
	return lastDigits === 4 && ORDINAL_DAY_TOKEN.test(first) && claimTextDate(kkDate, input, 'Do MMM YYYY', +third, second, parseInt(first, 10));
}

/**
 * Whether the month of "Termin, 15 Okt. 2024" is an abbreviation with its period, which the patterns do not have: then the text is read like the one
 * without it. Not when the word in front is a month as well ("Nov, 10 Okt. 2024"): text-rules.js looks at those ("mar" is Tuesday, too).
 *
 * @param {string} month
 * @param {string} label
 * @returns {boolean}
 */
const isBehindLabel = (month, label) => month.endsWith('.') && getMonthNumber(month) !== 0 && getMonthNumber(label) === 0;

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
	if (!isYear(fourth)) {
		// "15 January 2024 Monday"
		return (
			isDayNumber(first) &&
			isYear(third) &&
			!YEAR_WORDS.has(fourth) &&
			isDayNameBehind(fourth, second, +third, +first) &&
			claimTextDate(kkDate, input, 'DD MMMM YYYY dddd', +third, second, +first, fourth)
		);
	}
	if (endsWithComma(first)) {
		// "Monday, 15 January 2024"
		const label = first.slice(0, -1);
		const plain = isBehindLabel(third, label) ? `${first} ${second} ${third.slice(0, -1)} ${fourth}` : input;
		return claimTextDate(kkDate, plain, 'dddd, DD MMMM YYYY', +fourth, third, +second, label, input);
	}
	if (endsWithComma(third)) {
		// "15 January Monday, 2024"
		const weekday = third.slice(0, -1);
		return isDayNameBehind(weekday, second, +fourth, +first) && claimTextDate(kkDate, input, 'DD MMMM dddd, YYYY', +fourth, second, +first, weekday);
	}
	// "15 January Monday 2024"
	return (
		isDayNumber(first) &&
		isDayNameBehind(third, second, +fourth, +first) &&
		claimTextDate(kkDate, input, 'DD MMMM dddd YYYY', +fourth, second, +first, third)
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

// A word with its periods ("ม.ค."), unless the last one separates it from a number ("23.Ağu.2024")
const WORD_REGEX = late(String.raw`[\p{L}\p{M}]+(?:\.[\p{L}\p{M}]+)*(?:\.(?!\d))?`, 'gu');
const TIME_AT_END_REGEX = /\d{1,2}:.*$/;
const YEAR_REGEX = /(?:^|\D)(\d{4})(?!\d)/;
const BEGINNING_REGEX = /^[a-z]{4,}$/i;
const MONTH_NUMBERS = Object.keys(month_numbers).map(Number);
const ORDINAL_REGEX = /^(?:st|nd|rd|th)$/i;
// Those of the texts with a name (see YEAR_REGEX in word-order.js)
const USUAL_YEAR_REGEX = /^(?:1[7-9]|2[01])/;
const TWO_NUMBERS_REGEX = /\d\D+\d/;
const TWO_DIGITS_REGEX = /^\d\d$/;
// Between a month in numbers and anything else than a year, "12月" is the 12th and a Monday: 月 is the sign of the month and of this day in Japanese,
// and so is 월 in Korean
const NUMBER_OF_MONTH_REGEX = /(?:^|\D)(?:0?[1-9]|1[0-2])\D+$/;
const YEAR_BEHIND_REGEX = /^[\s./-]*(?:\d{4}|\d\d)(?![\d:])/;
// What is next to the name of a month when the number there is no day: "août-24", "Eki/24", "GEN5", and "5" in front of it
const NUMBER_BEHIND_REGEX = /^(?:\s*[-/.]\s*)?\d/;
const DIGIT_AT_END_REGEX = /\d$/;
const DIGIT_AT_START_REGEX = /^\d/;
// A number that can be a month, next to a name that has one ("7-8月", "tháng 7-8")
const MONTH_IN_FRONT_REGEX = /(?:^|\D)(?:0?[1-9]|1[0-2])\s*[-/]\s*$/;
const MONTH_BEHIND_REGEX = /^\s*[-/]\s*(?:0?[1-9]|1[0-2])(?!\d)/;
const YEAR_IN_FRONT_REGEX = /\d{4}[-/]$/;
const LETTER_OR_DIGIT_REGEX = late(String.raw`[\p{L}\p{M}\d]`, 'u');
const MAY = 5;

/**
 * The month a word names where a text with the English name would be read: one of the global language or of English, with or without its period, or
 * one of a common language, when it is no everyday word elsewhere, there is a year, and all these languages have the same month.
 *
 * @param {string} word
 * @param {boolean} hasYear
 * @returns {number} 1-12, or 0
 */
function monthInAnyNotation(word, hasYear) {
	const plain = word.endsWith('.') ? word.slice(0, -1) : word;
	const names = [word, plain, `${plain}.`];
	const known = [languageOfParse(), 'en'].flatMap((language) => names.filter((name) => languageTable(language).months.has(foldName(name))));
	if (known.length > 0) {
		return getMonthNumber(known[0]);
	}
	const month = hasYear && isCommonMonth(word) && !isDisputedMonth(foldName(word), true) ? getMonthNumber(word) : 0;
	// ("mai", "maj" and "mei" are whole names)
	return SHORT_WORD_REGEX.test(word) && !(month === MAY && isNameOfForm(word, 'MMMM')) ? 0 : month;
}

// "Octo", but not "Oct", which every table has: the beginning of an English name. (Only next to a year: "5 nove" are five new ones in Croatian, and
// "3 dece" three children in Serbian)
const monthOfBeginning = (word) => (BEGINNING_REGEX.test(word) ? MONTH_NUMBERS.find((month) => isEnglishMonth(word, month)) : undefined) ?? 0;

/**
 * The name of a month in a text that is not a single word of letters: "tháng 8", "8월", "अग॰". None when a digit of it is next to one of the text:
 * "112月2025" is the 11th of February or the 1st of December. Nor when its number is that of the day: "2024-08-12 月" and "8/12 月" are a
 * Monday in August.
 *
 * @param {string} text
 * @param {(word: {0: string, index: number}) => boolean} isRight
 * @returns {{0: string, index: number}|undefined} like a match of WORD_REGEX
 */
function irregularMonthIn(text, isRight) {
	const name = irregularNamesIn(text, false).find((spelling) => getMonthNumber(spelling) !== 0 && text.includes(spelling));
	if (name === undefined) {
		return undefined;
	}
	const index = text.indexOf(name);
	const end = index + name.length;
	const isClear = !TWO_DIGITS_REGEX.test(text.slice(index - 1, index + 1)) && !TWO_DIGITS_REGEX.test(text.slice(end - 1, end + 1));
	const isDay = isDigitCode(name.charCodeAt(0)) && NUMBER_OF_MONTH_REGEX.test(text.slice(0, index)) && !YEAR_BEHIND_REGEX.test(text.slice(end));
	const word = { 0: name, index };
	return isClear && !isDay && isRight(word) ? word : undefined;
}

/**
 * Whether the number next to a name with a number in it is a month as well: "7-8月 2024" and "tháng 7-8" are July and August, and "1-3월" is the
 * first quarter. ("17-8월-2026" and "2024-tháng 10-05" have a day there)
 *
 * @param {string} front - what is in front of the name
 * @param {string} name
 * @param {string} behind
 * @returns {boolean}
 */
const hasMonthBeside = (front, name, behind) =>
	(DIGIT_AT_START_REGEX.test(name) && MONTH_IN_FRONT_REGEX.test(front)) ||
	(DIGIT_AT_END_REGEX.test(name) && MONTH_BEHIND_REGEX.test(behind) && !YEAR_IN_FRONT_REGEX.test(front));

/**
 * A text with the English name of its month, for the notations that word-order.js does not know: a name with a dash, a slash or a digit next to
 * it ("2024-Ağu-23", "17-Dez-26", "Ağu/2024", "23Ağu2024"), a remark in a text without a time ("(Cuma) 23 Ağustos 2024", "Ağustos 2024 (x)"),
 * and an English name that is cut off ("5 Octo 2024"). They are read like in English then. Every other word outside of parentheses has to be a
 * weekday or one of the time.
 *
 * @param {string} text
 * @returns {string|null} null for any other text
 */
function withEnglishMonth(text) {
	if (text.length > MAX_DATE_LENGTH || !LETTER_REGEX.test(text)) {
		return null;
	}
	const plain = withoutComments(text);
	const date = plain.replace(TIME_AT_END_REGEX, '');
	const year = YEAR_REGEX.exec(date);
	if (year !== null && !USUAL_YEAR_REGEX.test(year[1])) {
		return null;
	}
	const hasYear = year !== null || TWO_NUMBERS_REGEX.test(date);
	const own = languageTable(languageOfParse()).months;
	// (in a text with a time, the name of the month can say what a remark means: "2024, утӑ, 18, 17:15:16 (IST Indian)" is Chuvash)
	const hasRemark = plain !== text && date === plain;
	const isIn = (word) => hasRemark || /[\d/-]/.test(plain.charAt(word.index - 1) + plain.charAt(word.index + word[0].length));
	const monthOf = (word) => (hasYear ? monthOfBeginning(word[0]) : 0) || (isIn(word) ? monthInAnyNotation(word[0], hasYear) : 0);
	// "Ara-Oca 2024" is December and January in Turkish, though "ara" is Wednesday in Bambara. "Maw 5-Ion-2024" has a weekday, and "Maw-Ion 2024" two
	// months: "maw" is both in Welsh
	const isSecondMonth = (word, month) => isCommonMonth(word) && !(year !== null && TWO_NUMBERS_REGEX.test(date) && haveCommonLanguage(month, word));
	const areOfDate = (others, month) =>
		others.every(
			([word]) => TIME_WORDS.has(word.toLowerCase()) || ORDINAL_REGEX.test(word) || (isDayNameInFront(word) && !isSecondMonth(word, month)),
		);
	const weekdays = irregularNamesIn(plain, false).filter((spelling) => isDayName(spelling));
	// (not in a word: "17 Mawrth 2026" has no "Th 2" in it, which is Monday in Vietnamese in older data of Intl)
	const folded = foldName(plain);
	const isWord = (spelling) => !LETTER_OR_DIGIT_REGEX.test(folded.charAt(folded.indexOf(foldName(spelling)) - 1));
	if (weekdays.some((spelling) => /\d/.test(spelling) && isWord(spelling))) {
		return null; // ("Thứ 6 tháng 8-2024": this is a Friday, and not the 6th)
	}
	// (without the weekdays of several words, "sexta-feira" and "Thứ Sáu")
	const rest = weekdays.reduce((others, spelling) => others.replace(spelling, ' '.repeat(spelling.length)), plain);
	const words = [...rest.matchAll(WORD_REGEX)];
	// ("Calle 2-Abril-2024" and "A-5-Mayıs-2024" have a word that is none of a date. Names of more than letters first, as they can have others in them)
	const name =
		irregularMonthIn(rest, (word) => {
			// (a digit of the name is none of the date)
			const isClear = year !== null || TWO_NUMBERS_REGEX.test(date.replace(word[0], ' ')) || own.has(foldName(word[0]));
			return isClear && isIn(word) && areOfDate([...rest.replace(word[0], ' ').matchAll(WORD_REGEX)], word[0]);
		}) ??
		words.find((word) => {
			const others = words.filter((other) => other !== word);
			return monthOf(word) !== 0 && areOfDate(others, word[0]);
		});
	if (name === undefined) {
		return null;
	}
	const [front, behind] = [rest.slice(0, name.index), rest.slice(name.index + name[0].length)];
	if (hasMonthBeside(front, name[0], behind)) {
		return null;
	}
	// ("août-24" is what Excel makes of August 2024. These languages have the day in front: "24-août")
	const isDayAlone = year === null && !TWO_NUMBERS_REGEX.test(date.replace(name[0], ' '));
	if (isDayAlone && (DIGIT_AT_END_REGEX.test(front) || NUMBER_BEHIND_REGEX.test(behind))) {
		return null;
	}
	const numbers = date.match(/\d+/g) ?? [];
	const yearOfText = year !== null ? +year[1] : numbers.length > 1 ? fullYear(+numbers[numbers.length - 1]) : -1;
	const month = monthOfText(monthOf(name), text, yearOfText, +(numbers.find((number) => number.length < 3) ?? -1));
	const english = month_numbers[month];
	if (month === 0 || (own.get(foldName(english)) ?? month) !== month) {
		return null; // ("May" is November in Basaa)
	}
	const other = text.slice(0, name.index) + english + text.slice(name.index + name[0].length);
	return other === text ? null : other;
}

module.exports = { isDayNameBehind, tryParseTextDate, withEnglishMonth };
