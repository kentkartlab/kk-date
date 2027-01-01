const { test, expect, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { iso6391_languages, other_languages } = require('../constants');
const { TOKENS, NAME_TOKENS } = require('./helpers/strict-model');

// The name of a month or a weekday next to every kind of token and text, in every language of Intl: token-pairs.test.js does this in English. In 170
// languages some name is in nearly every word ("v" is Sunday in Hungarian, "n" Thursday in Estonian), and some are two words, or end in a digit. The
// numbers can be divided in two ways, and only the second one is right.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' }));

const LANGUAGES = [...Object.keys(iso6391_languages), ...other_languages, 'ff-Adlm'].filter(
	(locale) => Intl.DateTimeFormat.supportedLocalesOf(locale).length > 0,
);
// Azeri and Vietnamese: names of two words that begin alike. Estonian, Hungarian, Zulu: of one letter. Hawaiian: with a digit. Hebrew, Persian: signs.
// Fula in Adlam: letters of two units
const DIFFICULT = ['az', 'vi', 'et', 'hu', 'zu', 'haw', 'he', 'fa', 'ja', 'lt', 'bo', 'ff-Adlm'];

// (without what needs something between it and a name)
const NEIGHBOURS = TOKENS.filter((token) => !/^(?:S{4,8}|A|a|ZZ?|z{1,3})$/.test(token) && !NAME_TOKENS.includes(token));
const GAPS = ['', 'x', '.', '', ' ', 'n', '', '日', '-', '', 'da', '5'];
const at = (...date) => new kk_date(Date.UTC(...date));

/** Asks about the name of one date between two tokens and behind the numbers of another one, which can be the same. */
function ask(token, [before, behind], gaps, [numbers, date], named) {
	const write = (template) => String(date.format(template)).replace(/ [AP]M$/, ''); // (h and hh have it at the end of a template)
	const text = `${write(numbers)} ${write(before)}${gaps[0]}${named.format(token)}${gaps[1]}${write(behind)}`;
	const template = `${numbers} ${before}[${gaps[0]}]${token}[${gaps[1]}]${behind}`;
	return { text: `${text} (${template})`, answer: kk_date.isValid(text, template, true) };
}

test('a name is the same one with a token, a letter, a sign or a space next to it', () => {
	const wrong = [];
	const counts = { right: 0, refused: 0, taken: 0 };
	for (const [i, locale] of LANGUAGES.entries()) {
		kk_date.config({ timezone: 'UTC', locale, weekStartDay: i % 7 });
		// 2024111 is 11 January, a Thursday, or 1 November, a Friday; 20240112401 is 1 January 24:01, which does not exist, or 12 January 4:01
		const [friday, january] = [at(2024, 10, 1, 17, 44, 9, 123), at(2024, 0, 12, 4, 1, 59, 999)];
		// (30 November was a Saturday, and November has no 31st)
		const [november, lastOfJanuary] = [at(2024, 10, 30), at(2024, 0, 31, 4, 1, 59, 999)];
		for (const [j, token] of NAME_TOKENS.entries()) {
			const isMonth = token[0] === 'M';
			for (let k = 0; k < (DIFFICULT.includes(locale) ? 30 : 4); k++) {
				const n = i * 5 + j + k * 11;
				const tokens = [NEIGHBOURS[n % NEIGHBOURS.length], NEIGHBOURS[(n * 7 + 3) % NEIGHBOURS.length]];
				const gaps = [GAPS[n % GAPS.length], GAPS[(n * 5 + 2) % GAPS.length]];
				const right = isMonth ? ['YYYYMMDHmm', january] : ['YYYYMD', friday];
				const own = ask(token, tokens, gaps, right, right[1]);
				counts.right++;
				if (!own.answer) {
					wrong.push(`${locale}: ${own.text} is refused`);
				}
				// "Tháng 115" can be the 15th in January, too
				if (/\p{Nd}/u.test(november.format(token))) {
					continue;
				}
				// (the name of another day can be that of the right one in a second language: with something clear around it, the answer is the same)
				const numbers = isMonth ? ['YYYYMD', lastOfJanuary] : right;
				const [other, spaced] = [gaps, [' | ', ' | ']].map((around) => ask(token, tokens, around, numbers, november));
				counts[spaced.answer ? 'taken' : 'refused']++;
				if (other.answer !== spaced.answer) {
					wrong.push(`${locale}: ${other.text} is ${other.answer}, but ${spaced.text} is ${spaced.answer}`);
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(new Set(LANGUAGES).size).toBeGreaterThan(200);
	expect(counts.right).toBeGreaterThan(5000);
	expect(counts.refused).toBeGreaterThan(4000);
});
