// The signs of a text: people and programs write others than those of ASCII, which look the same or cannot be seen.

const { late, DIGIT_REGEX } = require('./letters');

// Marks of the direction of a text, which Windows and Internet Explorer have around every part of a date and Fluent around every value, and
// places where a word can be divided. (Not U+200C and U+200D: the names of Persian and of languages of India have them)
const INVISIBLE_REGEX = /[\u00ad\u061c\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069]/g;
const OTHER_DIGIT_REGEX = late(String.raw`[^\P{Nd}0-9]`, 'u');
const OTHER_DIGITS_REGEX = late(String.raw`[^\P{Nd}0-9]`, 'gu');
// (all of them are behind the Latin, Greek, Cyrillic and Hebrew letters: most texts need no closer look)
const CAN_HAVE_DIGITS_REGEX = /[\u0660-\uffff]/;
// "２０２４", "（金）", "：": the forms Chinese and Japanese keyboards have of the signs of ASCII, as wide as a character
const FULL_WIDTH_REGEX = /[\uff01-\uff5e]/g;
const FULL_WIDTH_OFFSET = 0xfee0;
const SLASHES_REGEX = /\d\/\d+\/\d/;
// "2024 年 8 月 23 日", "2024 년 8 월 23 일"
const SPACED_UNIT_REGEX = /(\d) (?=[年月日년월일])/g;
// Whether withPlainSigns() has anything to do
const OTHER_SIGN_REGEX =
	/[\u00ab\u00ad\u00bb\u061c\u200b\u200e\u200f\u2010\u2011\u201c-\u201f\u2026\u202a-\u202e\u2060\u2066-\u2069\uff01-\uff5e]|\u2212\d|\d [年月日년월일]/;

const withoutInvisible = (text) => text.replace(INVISIBLE_REGEX, '');

/**
 * @param {string} text
 * @returns {boolean} whether it has digits of another script than 0-9
 */
const hasOtherDigits = (text) => CAN_HAVE_DIGITS_REGEX.test(text) && OTHER_DIGIT_REGEX.test(text);

/**
 * @param {string} text
 * @returns {string} with the digits 0-9 instead of those of other scripts
 */
const latinDigits = (text) => (CAN_HAVE_DIGITS_REGEX.test(text) ? text.replace(OTHER_DIGITS_REGEX, latinDigit) : text);

function latinDigit(character) {
	// (every script has its ten digits one behind the other, and two scripts can follow each other)
	const code = character.codePointAt(0);
	let before = 0;
	while (DIGIT_REGEX.test(String.fromCodePoint(code - before - 1))) {
		before++;
	}
	return String(before % 10);
}

/**
 * A text with the signs of ASCII, for one that could not be read as it is. (Not the dashes, which stand for a range between two numbers.)
 *
 * With marks between its numbers, a date with slashes stays as it is, and is invalid: Intl writes "03\u200f/01\u200f/2026" in Arabic, which is
 * 3 January, but a date with slashes is read month first.
 *
 * @param {string} text
 * @returns {string}
 */
function withPlainSigns(text) {
	if (!OTHER_SIGN_REGEX.test(text)) {
		return text;
	}
	const visible = withoutInvisible(text);
	return (SLASHES_REGEX.test(visible) && !SLASHES_REGEX.test(text) ? text : visible)
		.replace(FULL_WIDTH_REGEX, (sign) => String.fromCharCode(sign.charCodeAt(0) - FULL_WIDTH_OFFSET))
		.replace(/[“”„‟«»]/g, '"')
		.replace(/…/g, '...')
		.replace(/(\d)[\u2010\u2011]|[\u2010\u2011\u2212](?=\d)/g, '$1-')
		.replace(SPACED_UNIT_REGEX, '$1');
}

module.exports = { withoutInvisible, hasOtherDigits, latinDigits, withPlainSigns };
