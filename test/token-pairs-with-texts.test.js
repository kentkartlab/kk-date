const { test, expect, beforeAll, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { WEEK_START, PAIRS, DATES, OTHERS, PLACES, ask } = require('./helpers/token-pairs');

// Every token next to every other one with a text of the template between them (token-pairs.test.js has those with nothing). The texts are such that
// some token could take them for its own, or for the end or the beginning of a name. No pair is an exception here.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
beforeAll(() => kk_date.config({ timezone: 'UTC', locale: 'en', weekStartDay: WEEK_START }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', weekStartDay: 0 }));

test.each([
	['a space', [' ', ', ', ' T', ' de ']], // (names of timezones have spaces)
	['a sign', ['.', '-', ':', '/', '+']], // (short names, ordinals, timestamps, offsets and timezones have some of them)
	['a letter', ['x', 'T', 'Z', 'm', 'A']], // (at the end of a name, or in "UTC", "am" and an offset)
	['the end of an ordinal', ['th', 'st', '日', 'z']],
	['a digit', ['5', '1', '0', '12']],
	['a letter of another script', ['年', '\u{1e900}', 'ı']], // (the second one has two units)
])('%s', (_, gaps) => {
	const wrong = [];
	const counts = { valid: 0, invalid: 0 };
	for (const [i, pair] of PAIRS.entries()) {
		// (each pair has one of the texts, one of the dates and one of the places: all of them for the neighbours of a token)
		const n = i + Math.floor(i / 55);
		for (const { text, expected, answer } of ask(pair, gaps[n % gaps.length], DATES[n % 3], PLACES[n % 2], OTHERS[Math.floor(n / 6) % 2])) {
			counts[expected ? 'valid' : 'invalid']++;
			if (expected !== answer) {
				wrong.push(`${expected ? 'refused' : 'accepted'}: ${text}`);
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(counts.valid + counts.invalid).toBe(55 * 55 * 4);
	expect(counts.invalid).toBeGreaterThan(1000);
});
