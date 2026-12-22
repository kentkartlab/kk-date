// The weekday in a text, for strict parsing.

const { weekdayOf, daysFromCivil } = require('../calendar/fields');
const { TIME_WORDS, getMonthNumber, namesOtherWeekday } = require('../locale/names');

// Words, with the digit in front of an ordinal suffix ("1st", "st" being Wednesday in Czech) and the
// period after an abbreviation
const WORD_REGEX = /\d?[\p{L}\p{M}]+\.?/gu;
const DIGIT_REGEX = /^\d/;

/**
 * Whether a text names a weekday other than that of its date ("Monday, 23 August 2024" was a Friday).
 * A word that can also be a month ("mar"), or the right day in another language, does not count.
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
	return words.some((word) => {
		if (DIGIT_REGEX.test(word) || TIME_WORDS.has(word.toLowerCase())) {
			return false;
		}
		const plain = word.endsWith('.') ? word.slice(0, -1) : word;
		return (namesOtherWeekday(word, weekday) || namesOtherWeekday(plain, weekday)) && getMonthNumber(word) === 0 && getMonthNumber(plain) === 0;
	});
}

module.exports = { namesWrongWeekday };
