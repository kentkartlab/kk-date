const { test, expect, beforeAll, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { NAME_TOKENS, UTC, fieldsAt, isRight, templateOf, textOf } = require('./helpers/strict-model');
const { WEEK_START, PAIRS, DATES, OTHERS, PLACES, ask } = require('./helpers/token-pairs');

// Every token next to every other one with nothing between them. Three times a rule that was written for one token was missing for the others of its
// family: 'Cumadır', '1stFriday' and '44thFriday' were each found from outside. The expected answers are those of a second validator, which tries
// every way to divide a text (test/helpers/strict-model.js), and what kk-date refuses on purpose is a list here, which has to be complete.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
beforeAll(() => kk_date.config({ timezone: 'UTC', locale: 'en', weekStartDay: WEEK_START }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', weekStartDay: 0 }));

const pairsOf = (firsts, seconds) => firsts.flatMap((first) => seconds.map((second) => `${first} ${second}`));
const ZONE_NAMES = ['z', 'zz', 'zzz'];
const LETTERS = ['A', 'a', 'Z', 'ZZ'];
// docs/API-REFERENCE.md: "Two names next to one another, also that of a timezone, need something between them"
const TWO_NAMES = [...pairsOf(NAME_TOKENS, NAME_TOKENS), ...pairsOf(NAME_TOKENS, ZONE_NAMES), ...pairsOf(ZONE_NAMES, NAME_TOKENS)].sort();
// "Put something between a name and A, a, Z or ZZ, too: with numbers that can be divided in several ways …"
const WITH_LETTERS = [...pairsOf(NAME_TOKENS, LETTERS), ...pairsOf(LETTERS, NAME_TOKENS)];
const NEED_A_TEXT = [...TWO_NAMES, ...WITH_LETTERS].sort();

test.each(PLACES)('%s of a date whose first division is wrong: valid when one of all divisions is right', (place) => {
	const refused = new Set();
	const wrong = [];
	const counts = { valid: 0, invalid: 0 };
	for (const [i, pair] of PAIRS.entries()) {
		const name = pair.join(' ');
		for (const [j, date] of DATES.entries()) {
			const answers = ask(pair, '', date, place, OTHERS[(i + j) % OTHERS.length]);
			for (const { text, expected, answer } of answers) {
				counts[expected ? 'valid' : 'invalid']++;
				if (expected && !answer) {
					refused.add(name);
				} else if (!expected && answer) {
					wrong.push(`accepted: ${text}`);
				}
			}
			// (24:01 is none, whatever the pair says: only the second division can be right)
			if (date === DATES[2] && answers[0].answer === NEED_A_TEXT.includes(name)) {
				wrong.push(`${answers[0].answer ? 'accepted' : 'refused'}, against the documentation: ${answers[0].text}`);
			}
		}
	}
	expect(wrong).toEqual([]);
	expect([...refused].sort()).toEqual(NEED_A_TEXT);
	expect(counts.valid + counts.invalid).toBe(55 * 55 * 3 * 4);
	expect(counts.invalid).toBeGreaterThan(4000);
});

test('behind a date that can be divided in one way: only two names need something between them', () => {
	const refused = [];
	const date = [{ token: 'YYYY' }, { text: '-' }, { token: 'MM' }, { text: '-' }, { token: 'DD' }, { text: ' ' }];
	const fields = fieldsAt(Date.UTC(2024, 7, 23, 17, 30, 15, 123), WEEK_START, UTC);
	for (const [first, second] of PAIRS) {
		const parts = [...date, { token: first }, { text: '' }, { token: second }];
		const text = textOf(parts, fields);
		const template = templateOf(parts);
		expect([text, template, isRight(parts, text, { weekStartDay: WEEK_START }), kk_date.isValid(text, template)]).toEqual([
			text,
			template,
			true,
			true,
		]);
		if (!kk_date.isValid(text, template, true)) {
			refused.push(`${first} ${second}`);
		}
	}
	expect(refused.sort()).toEqual(TWO_NAMES);
});

// Above, the numbers of the date share their digits whatever the pair does. Here the two tokens are the only ones that can: "2024-11 124:01 4" with
// YYYY-MM W[]H:mm E is week 12, 4:01, as there is no 24:01 in week 1
test('two tokens of one or more digits, and nothing else that can be divided', () => {
	const tokens = ['M', 'Mo', 'D', 'DDD', 'DDDo', 'H', 'h', 'k', 'm', 's', 'w', 'wo', 'W', 'Wo', 'X', 'x']; // (an ordinal can be without its suffix)
	const DIGITS = Array.from({ length: 1000 }, (_, number) => String(number)).filter((digits, number) => digits.length === 2 || number % 29 === 0);
	const wrong = [];
	const counts = { valid: 0, invalid: 0 };
	for (const first of tokens) {
		for (const second of tokens) {
			const pair = [{ token: first }, { text: '' }, { token: second }];
			const parts = [
				{ token: 'YYYY' },
				{ text: '-' },
				{ token: 'MM' },
				{ text: ' ' },
				...pair,
				{ text: ':' },
				{ token: 'mm' },
				{ text: ' ' },
				{ token: 'E' },
			];
			const template = templateOf(parts);
			for (const [i, digits] of DIGITS.entries()) {
				for (const start of ['2024-11', '2023-02']) {
					const text = `${start} ${digits}:${i % 2 === 0 ? '00' : '01'} ${(i % 7) + 1}`;
					const expected = isRight(parts, text, { weekStartDay: WEEK_START });
					counts[expected ? 'valid' : 'invalid']++;
					if (kk_date.isValid(text, template, true) !== expected) {
						wrong.push(`${text} (${template}) is not ${expected}`);
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(Math.min(counts.valid, counts.invalid)).toBeGreaterThan(5000);
});
