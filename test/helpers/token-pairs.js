// Every token next to every other one, in front of and behind a date without separators: see token-pairs.test.js and token-pairs-with-texts.test.js.

const { TOKENS, UTC, endsInHalf, fieldsAt, write, isRight, templateOf } = require('./strict-model');
const kk_date = require('../../index');

const WEEK_START = 1; // (so that e, w and gg are other numbers than d, W and GG)

// (four to eight digits of a second are the same rule as nine)
const PAIR_TOKENS = TOKENS.filter((token) => !/^S{4,8}$/.test(token));
const PAIRS = PAIR_TOKENS.flatMap((first) => PAIR_TOKENS.map((second) => [first, second]));

const at = (...date) => fieldsAt(Date.UTC(...date), WEEK_START);
const inUtc = (...date) => fieldsAt(Date.UTC(...date), WEEK_START, UTC);
// The first way to divide each of these numbers is another date: 11 January, 1 November, and 1 January 24:01, which does not exist. Where the first
// way is right, nobody looks at the others: a rule that is missing there only shows with such a date
const DATES = [
	{ numbers: ['YYYY', 'M', 'D'], fields: at(2024, 10, 1, 17, 44, 9, 123) },
	{ numbers: ['D', 'M', 'YYYY'], fields: at(2024, 0, 11, 0, 5, 30, 7) },
	{ numbers: ['YYYY', 'MM', 'D', 'H', 'mm'], fields: inUtc(2024, 0, 12, 4, 1, 59, 999) },
];
// Dates with other values in every field: the first one far away, the second one the next day
const OTHERS = [at(1999, 4, 17, 3, 3, 3, 3), at(2024, 10, 2, 18, 45, 10, 124)];
const PLACES = ['in front', 'behind'];

/**
 * Asks about the text of a pair next to a date: first as it is written, then with the values of another date in each of the three parts.
 *
 * @param {[string, string]} pair
 * @param {string} gap - the text between the two
 * @param {Object} date - one of DATES
 * @param {string} place - of the pair, one of PLACES
 * @param {Object} other - the other date, one of OTHERS
 * @returns {Array<{text: string, expected: boolean, answer: boolean}>}
 */
function ask([first, second], gap, { numbers, fields }, place, other) {
	const date = numbers.map((token) => ({ token }));
	const pair = [{ token: first }, { text: gap }, { token: second }];
	const parts = place === 'behind' ? [...date, { text: ' ' }, ...pair] : [...pair, { text: ' ' }, ...date];
	const template = templateOf(parts);
	const half = endsInHalf(parts.map(({ token }) => token)) ? ' AM' : '';
	return ['nothing', 'date', first, second].map((_, wrong) => {
		const written = parts.map((part) => {
			const isWrong = (wrong === 1 && date.includes(part)) || (wrong === 2 && part === pair[0]) || (wrong === 3 && part === pair[2]);
			return part.text ?? write(part.token, isWrong ? other : fields);
		});
		const text = written.join('') + half;
		return {
			text: `${text} (${template})`,
			expected: isRight(parts, text, { weekStartDay: WEEK_START }),
			answer: kk_date.isValid(text, template, true),
		};
	});
}

module.exports = { WEEK_START, PAIRS, DATES, OTHERS, PLACES, ask };
