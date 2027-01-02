const { test, expect, beforeAll, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const model = require('./helpers/strict-model');

// Strict isValid() against a second validator (test/helpers/strict-model.js) for templates nobody has thought of: two to ten tokens of the whole
// vocabulary, with or without a text between them, in twelve languages. The texts are written from the calendar, and then one thing is changed.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
beforeAll(() => kk_date.config({ timezone: 'UTC' }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', weekStartDay: 0 }));

const { NAME_TOKENS, ORDINAL_TOKENS, SUFFIXES } = model;
const DAY = 86400000;
// Vietnamese and Azeri have names of several words, one of which begins with another ("tháng 1", "bazar"), Japanese ones without spaces
const LANGUAGES = ['en', 'tr', 'de', 'fr', 'az', 'vi', 'ja', 'id', 'es', 'ru', 'it', 'hu'];
const TWO_LETTERS = ['en', 'de', 'fr', 'es', 'ru', 'it']; // (dd is a name of its own in the others)
const GAPS = ['', '', '', ' ', '-', '.', '/', ':', ', ', 'x', 'th', 'T', 'Z', '5', '日', '年', ' de ', 'dır'];
const DATES = [[], [], [], ['YYYY', 'M', 'D'], ['D', 'M', 'YYYY'], ['YYYY', 'MM', 'D', 'H', 'mm'], ['YY', 'M', 'D']];
// what needs something between it and a name (docs/API-REFERENCE.md): the pairs are in token-pairs.test.js
const LETTERS = [...NAME_TOKENS, 'z', 'zz', 'zzz', 'A', 'a', 'Z', 'ZZ'];
const needsText = (first, second) =>
	(NAME_TOKENS.includes(first) && LETTERS.includes(second)) || (NAME_TOKENS.includes(second) && LETTERS.includes(first));

const random = model.randomNumbers(2024);
const one = (list) => list[random(list.length)];
// (each year of four digits is one. Every second date is of the centuries around ours, in which the divisions are looked for first)
const someYear = () => (random(2) ? 1702 + random(490) : 102 + random(9890));
const instant = () =>
	Date.UTC(someYear(), random(12), 1 + random(31), random(4) ? random(24) : 0, random(3) ? random(60) : 0, random(3) ? random(60) : 0) +
	(random(2) ? random(1000) : 0);

function randomParts(locale) {
	const parts = one(DATES).map((token) => ({ token }));
	for (let i = 2 + random(4); i > 0; i--) {
		// (the names and the ordinals are the difficult ones)
		const tokens = [model.TOKENS, model.TOKENS, NAME_TOKENS, ORDINAL_TOKENS][random(4)];
		const token = one(tokens.filter((name) => name !== 'dd' || TWO_LETTERS.includes(locale)));
		if (parts.length > 0) {
			const gap = one(GAPS);
			parts.push({ text: gap === '' && needsText(parts.at(-1).token, token) ? one([' ', '-', 'x']) : gap });
		}
		parts.push({ token });
	}
	return parts;
}

const CHANGES = {
	nothing: (parts, { fields, locale }) => model.textOf(parts, fields, locale),
	// one token with the value of another date: some day, or one of the next six
	'a value': (parts, { fields, weekStartDay, locale }) => {
		const other = model.fieldsAt(random(2) ? instant() : fields.ms + DAY * (1 + random(6)), weekStartDay);
		const wrong = one(parts.filter(({ token }) => token !== undefined));
		return parts.map((part) => part.text ?? model.write(part.token, part === wrong ? other : fields, locale)).join('');
	},
	// one digit: another one, one more, or one less
	'a digit': (parts, { fields, locale }) => {
		const text = model.textOf(parts, fields, locale);
		const digits = [...text.matchAll(/\d/g)].map(({ index }) => index);
		if (digits.length === 0) {
			return text;
		}
		const at = one(digits);
		return text.slice(0, at) + one(['', random(10), `${random(10)}${text[at]}`]) + text.slice(at + 1);
	},
	// what can be written in several ways: AM and PM, the suffix of an ordinal, an offset
	'a spelling': (parts, { fields, locale }) =>
		parts
			.map(({ token, text }) => {
				if (token === 'A' || token === 'a') {
					return one(['AM', 'pm', 'a.m.', 'P', 'p.', 'Am', 'pm.']);
				}
				if (token === 'Z' || token === 'ZZ') {
					return one(['Z', '+03', '-0330', '+14:00', '-14:00', '+14:30', '+0960']);
				}
				const written = text ?? model.write(token, fields, locale);
				return ORDINAL_TOKENS.includes(token) ? `${random(4) ? '' : '0'}${Number.parseInt(written, 10)}${one(['', '', ...SUFFIXES])}` : written;
			})
			.join(''),
};

test.each(LANGUAGES)('%s: valid when one of all ways to divide the text is a date that exists', (locale) => {
	const wrong = [];
	const counts = { valid: 0, invalid: 0 };
	for (let i = 0; i < 160; i++) {
		const weekStartDay = random(7);
		kk_date.config({ locale, weekStartDay });
		const parts = randomParts(locale);
		const template = model.templateOf(parts);
		for (const change of ['nothing', 'a value', 'a value', 'a value', 'a digit', 'a digit', 'a digit', 'a spelling', 'a spelling']) {
			const settings = { fields: model.fieldsAt(instant(), weekStartDay, one([undefined, model.UTC])), locale, weekStartDay };
			const text = CHANGES[change](parts, settings);
			const expected = model.isRight(parts, text, settings);
			counts[expected ? 'valid' : 'invalid']++;
			if (kk_date.isValid(text, template, true) !== expected) {
				wrong.push(`${text} (${template}, weeks from ${weekStartDay}) is not ${expected}`);
			}
			// (the default mode asks for less)
			if ((expected || change === 'nothing') && !kk_date.isValid(text, template)) {
				wrong.push(`${text} (${template}) is not valid by default`);
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(counts.valid + counts.invalid).toBe(160 * 9);
	expect(Math.min(counts.valid, counts.invalid)).toBeGreaterThan(360); // (a quarter of them)
});
