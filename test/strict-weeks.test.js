const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en', weekStartDay: 0 });
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', weekStartDay: 0 });
	moment.locale('en');
});

// A year has 52 or 53 weeks, and which one depends on the kind of week. moment knows all of them: its own rule is
// that week 1 is the one with 1 January (doy = 7 + first day of the week - 1).
describe('strict isValid(): a week number has to exist in its year, like moment', () => {
	const YEARS = Array.from({ length: 60 }, (_, i) => 1990 + i);
	const WEEKS = ['1', '9', '51', '52', '53', '54'];

	test.each([0, 1, 6])('weeks that start on day %i', (weekStartDay) => {
		kk_date.config({ weekStartDay });
		moment.defineLocale(`week-${weekStartDay}`, { parentLocale: 'en', week: { dow: weekStartDay, doy: 7 + weekStartDay - 1 } });
		moment.locale('en'); // (defineLocale() also selects it)
		const wrong = [];
		let valid53 = 0;
		for (const year of YEARS) {
			for (const week of WEEKS) {
				for (const template of ['w gggg', 'ww gggg', 'gggg-ww']) {
					const text = template === 'gggg-ww' ? `${year}-${week}` : `${week} ${year}`;
					const expected = moment(text, template, `week-${weekStartDay}`, true).isValid();
					valid53 += week === '53' && expected ? 1 : 0;
					if (kk_date.isValid(text, template, true) !== expected) {
						wrong.push(`${text} (${template}) is ${expected}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(valid53).toBeGreaterThan(10);
		expect(valid53).toBeLessThan(3 * YEARS.length);
	});

	test('ISO weeks', () => {
		const wrong = [];
		let valid53 = 0;
		for (const year of YEARS) {
			for (const week of WEEKS) {
				const text = `${year}-W${week.padStart(2, '0')}`;
				const expected = moment(text, 'GGGG-[W]WW', true).isValid();
				valid53 += week === '53' && expected ? 1 : 0;
				if (kk_date.isValid(text, 'GGGG-[W]WW', true) !== expected) {
					wrong.push(`${text} is ${expected}`);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(valid53).toBeGreaterThan(5);
	});

	test('without the year of the week, the year counts', () => {
		const wrong = [];
		let valid53 = 0;
		for (const year of YEARS) {
			for (const week of WEEKS) {
				const text = `${year} ${week}`;
				const expected = moment(text, 'YYYY ww', true).isValid();
				valid53 += week === '53' && expected ? 1 : 0;
				if (kk_date.isValid(text, 'YYYY ww', true) !== expected) {
					wrong.push(`${text} is ${expected}`);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(valid53).toBeGreaterThan(5);
	});
});

// (moment takes the current year then, and says something else next year)
test.each([
	['W', '53'],
	['[W]WW', 'W53'],
	['WW-E', '53-4'],
	['w', '53'],
	['ww', '53'],
])('without any year, a week is one that some year has: %s', (template, text) => {
	const answers = ['52', '53', '54'].map((week) => kk_date.isValid(text.replace('53', week), template, true));
	expect(answers).toEqual([true, true, false]);
	// (years with 53: 2020 for ISO 8601, 2022 for weeks that start on Sunday)
	expect(new kk_date(template.includes('W') ? '2020-12-31' : '2022-12-31').format(template)).toBe(text);
});

test('every week format() prints is valid', () => {
	for (let day = Date.UTC(2015, 0, 1); day < Date.UTC(2030, 0, 1); day += 86400000) {
		const text = new kk_date(day).format('ww gggg WW GGGG');
		const expected = moment.utc(day).format('ww gggg WW GGGG');
		expect(text).toBe(expected);
		if (!kk_date.isValid(text, 'ww gggg WW GGGG', true)) {
			throw new Error(`${text} is not valid`);
		}
	}
});
