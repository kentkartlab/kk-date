const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');

// The number and the unit fromNow() says, compared with moment, which rounds the same way. (Whether one day is
// "yesterday" or "1 day ago" is not looked at here.)
const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const NOW = Date.UTC(2026, 5, 15, 12);
const MINUTE = 60000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
	kk_date.config({ timezone: 'UTC', locale: 'en' });
});
afterEach(() => {
	jest.useRealTimers();
});
afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
});

const WORDS = {
	yesterday: '1 day',
	tomorrow: '1 day',
	'last month': '1 month',
	'next month': '1 month',
	'last year': '1 year',
	'next year': '1 year',
};
const amountOf = (text) => {
	const [, amount, unit] = /(\d+|an?) (second|minute|hour|day|month|year)s?/.exec(WORDS[text] ?? text);
	return `${amount.startsWith('a') ? 1 : amount} ${unit}`;
};
const own = (ms) => amountOf(new kk_date(new Date(ms)).fromNow());
const reference = (ms) => amountOf(moment.utc(ms).from(moment.utc(NOW)));

describe('fromNow() counts like moment', () => {
	test('minutes, hours and days, on both sides of every half', () => {
		const wrong = [];
		let checked = 0;
		for (const [unit, first, last] of [
			[MINUTE, 1, 43],
			[HOUR, 1, 20],
			[DAY, 1, 24],
		]) {
			for (let n = first; n <= last; n++) {
				for (const beside of [-1, 0, 1]) {
					for (const sign of [-1, 1]) {
						const ms = NOW + sign * (n * unit + unit / 2 + beside);
						checked++;
						if (own(ms) !== reference(ms)) {
							wrong.push(`${sign * (n + 0.5)} x ${unit} ms ${beside}: ${own(ms)}, moment ${reference(ms)}`);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(checked).toBe((43 + 20 + 24) * 6);
		// a half is rounded away from now
		expect([own(NOW - 1.5 * HOUR), own(NOW - 1.5 * HOUR + 1), own(NOW + 1.5 * HOUR), own(NOW + 1.5 * HOUR - 1)]).toEqual([
			'2 hour',
			'1 hour',
			'2 hour',
			'1 hour',
		]);
	});

	test('months and years, up to seven years in the past and in the future', () => {
		const wrong = [];
		const said = new Set();
		// (every day at first, then every fifth one)
		for (let days = 27; days < 7 * 366; days += days < 700 ? 1 : 5) {
			for (const sign of [-1, 1]) {
				const ms = NOW + sign * days * DAY;
				said.add(reference(ms));
				if (own(ms) !== reference(ms)) {
					wrong.push(`${sign * days} days: ${own(ms)}, moment ${reference(ms)}`);
				}
			}
		}
		expect(wrong.slice(0, 5)).toEqual([]);
		expect([...said]).toEqual(expect.arrayContaining(['1 month', '10 month', '1 year', '2 year', '7 year']));
		// by hand: 17 months are nearer to one year than to two, 29 to two than to three
		expect([own(Date.UTC(2025, 0, 15, 12)), own(Date.UTC(2024, 0, 15, 12)), own(Date.UTC(2023, 11, 14, 12))]).toEqual(['1 year', '2 year', '3 year']);
	});

	test('the half of a month, to the second', () => {
		// a month is 146097 / 4800 days (400 years have 146097 days): its half are 15 days, 5 hours, 14 minutes and 33 seconds
		const half = (146097 * DAY) / 4800 / 2;
		expect(half).toBe(15 * DAY + 5 * HOUR + 14 * MINUTE + 33000);
		// the whole months are counted from the earlier one of the two dates: 31 May minus as many has to be a 31st, too
		const rows = [
			...[2, 5, 7, 9].map((months) => [
				'past',
				months,
				moment
					.utc(NOW - half)
					.subtract(months, 'months')
					.valueOf(),
				-1000,
			]),
			...[2, 3, 5, 9].map((months) => ['future', months, moment.utc(NOW).add(months, 'months').valueOf() + half, 1000]),
		];
		for (const [direction, months, then, away] of rows) {
			const expected = [direction, `${months} month`, `${months + 1} month`];
			expect([direction, reference(then - away), reference(then + away)]).toEqual(expected);
			expect([direction, own(then - away), own(then + away)]).toEqual(expected);
		}
	});
});
