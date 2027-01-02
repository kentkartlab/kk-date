const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { common_languages, other_languages } = require('../constants');

// What Intl prints with { dateStyle: 'short' } is read with the same global language, or refused: never as another date. Korean writes "24. 1. 13." for
// 13 January 2024, and it was 24 January 2013. Where the day is first ("13.01.24" in German), two digits in front stay a day. (Dates with slashes are
// month first in every language, and not looked at here.)

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';
const DAY_MS = 86400000;
const LANGUAGES = Intl.DateTimeFormat.supportedLocalesOf([
	...common_languages,
	...other_languages,
	'ko-KP',
	'de-CH',
	'sv-FI',
	'en-CA',
	'fr-CA',
	'zh-Hant',
]);

beforeEach(() => kk_date.config({ timezone: 'UTC', locale: 'en', strict: false }));
afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
	kk_date.caching({ status: false });
});

const read = (text, options) => {
	try {
		return new kk_date(text, options).format('YYYY-MM-DD HH:mm:ss');
	} catch ({ message }) {
		return message;
	}
};
const both = (rows) => rows.map(([text]) => [text, read(text), read(text, { strict: true })]);
const expected = (rows) => rows.map(([text, loose, strict = loose]) => [text, loose, strict]);

describe('Korean', () => {
	const DAY = { year: '2-digit', month: 'numeric', day: 'numeric' };
	const STYLES = [
		{ dateStyle: 'short' },
		{ dateStyle: 'short', timeStyle: 'short' },
		{ dateStyle: 'short', timeStyle: 'medium' },
		{ year: '2-digit', month: '2-digit', day: '2-digit' },
		{ ...DAY, weekday: 'short' },
		{ ...DAY, weekday: 'long' },
		{ ...DAY, hour: 'numeric', minute: 'numeric', hour12: false },
		{ dateStyle: 'medium' },
		{ dateStyle: 'medium', timeStyle: 'short' },
	];

	test.each(['ko', 'ko-KR', 'ko-KP'])('%s: every day of a leap year, and some of other years, as Intl prints them', (locale) => {
		kk_date.config({ locale });
		const dates = Array.from({ length: 366 }, (_, day) => Date.UTC(2024, 0, 1 + day, (day * 7) % 24, (day * 13) % 60, (day * 17) % 60));
		dates.push(
			...[1950, 1969, 1970, 1999, 2000, 2012, 2031, 2049].flatMap((year) => [0, 40, 100, 364].map((day) => Date.UTC(year, 0, 1 + day, 14, 5))),
		);
		let styles = 0;
		for (const options of STYLES) {
			const format = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' });
			if (format.format(0).includes('/')) {
				continue; // (the data of Node.js 28 have "24/01/13" for some of them: month first in every language)
			}
			styles++;
			const unit = options.timeStyle === 'medium' ? 1000 : options.timeStyle !== undefined || options.hour !== undefined ? 60000 : DAY_MS;
			const rows = dates.map((ms) => [format.format(ms), new Date(Math.floor(ms / unit) * unit).toISOString().slice(0, 19).replace('T', ' ')]);
			expect([options, ...both(rows)]).toEqual([options, ...expected(rows)]);
		}
		expect(styles).toBeGreaterThan(4);
	});

	test('as people write it: without spaces, with zeros, without the last period, and with a time', () => {
		kk_date.config({ locale: 'ko' });
		const rows = [
			...['24. 1. 13.', '24. 1. 13', '24.1.13', '24.1.13.', '24.01.13', '24.01.13.', '24. 01. 13'].map((text) => [text, '2024-01-13 00:00:00']),
			...['24. 1. 13. 14:05', '24.01.13 14:05', '24.1.13. 14:05', '24. 1. 13. 오후 2:05', '24.1.13 오후 2:05', '14:05 24. 1. 13.'].map((text) => [
				text,
				'2024-01-13 14:05:00',
			]),
			['24.01.13 14:05:07', '2024-01-13 14:05:07'],
			['24. 1. 13. 14:05 GMT+9', '2024-01-13 05:05:00'],
			['24. 1. 3.', '2024-01-03 00:00:00'],
			['99. 12. 31.', '1999-12-31 00:00:00'],
			['00.01.02', '2000-01-02 00:00:00'],
			// a Saturday, behind the date and in front of it
			...['24. 1. 13. (토)', '24.01.13(토)', '24. 1. 13. 토요일', '토 24. 1. 13.', '(토) 24. 1. 13.'].map((text) => [text, '2024-01-13 00:00:00']),
			['24. 1. 13. (일)', '2024-01-13 00:00:00', INVALID],
			['24. 1. 13. 일요일', INVALID],
			// (23 August 2024 was a Friday, 24 August 2023 a Thursday: the first has the day first)
			...['Fri, 23.08.24', 'Fri 23.08.24', '금 23. 8. 24.', '23.08.24 Fri', '23. 8. 24. 금요일'].map((text) => [text, INVALID]),
			...['Thu, 23.08.24', '목 23. 8. 24.', '23.08.24 Thu', '23. 8. 24. 목요일'].map((text) => [text, '2023-08-24 00:00:00']),
			['Mon, 23.08.24', '2023-08-24 00:00:00', INVALID],
		];
		expect(both(rows)).toEqual(expected(rows));
	});

	test('what is no date in this order is none, and other notations are what they were', () => {
		kk_date.config({ locale: 'ko' });
		const rows = [
			...['24. 13. 1.', '24. 2. 30.', '23. 2. 29.', '24. 1. 32.', '24. 0. 1.', '24.13.01', '10.10.10.10', '10.10.10.10:53'].map((text) => [
				text,
				INVALID,
			]),
			...['Version 12.1.13', '날짜: 24. 1. 13.', '24. 1. 13. - 24. 1. 15.', '24. 1. 13. 24. 1. 15.', '24. 1. 13. 오후'].map((text) => [
				text,
				INVALID,
			]),
			...['2024. 1. 13.', '2024.1.13', '13.01.2024', '13. 1. 2024', '1/13/24', '13 Jan 24'].map((text) => [text, '2024-01-13 00:00:00']),
		];
		expect(both(rows)).toEqual(expected(rows));
		// (next to a part of the day, every other order is refused, as it was)
		const withPeriod = ['24-1-13 오후 2:05', '3. 1. 24. 오후 2:05', '24 1 13 오후 2:05', '24/1/13 오후 2:05'].map((text) => [text, INVALID]);
		expect(both(withPeriod)).toEqual(expected(withPeriod));
		expect([new kk_date('24.01.13'), new kk_date('24. 1. 13.')].map(({ detected_format }) => detected_format)).toEqual([null, null]);
		expect(new kk_date('13-01-24').detected_format).toBe('DD-MM-YYYY'); // (as in every language: this format takes two digits of the year, too)
		// (with a format, the format says it)
		expect(new kk_date('24.01.13', 'DD.MM.YY').format('YYYY-MM-DD')).toBe('2013-01-24');
	});
});

/** The first part of the short date, with the sign behind it: "year2." in Korean, "day1." in Finnish */
const startOf = (locale) => {
	const [first, sign] = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeZone: 'UTC', calendar: 'gregory', numberingSystem: 'latn' })
		.formatToParts(Date.UTC(2024, 0, 3))
		.slice(0, 2);
	return `${first.type}${first.value.length}${sign.value[0]}`;
};

test('two digits in front of periods are the year where the short date of Intl begins so, and the day in every other language', () => {
	const TEXTS = ['24. 1. 13.', '24.01.13', '24.1.13', '24.01.13 14:05'];
	const years = [];
	for (const locale of LANGUAGES) {
		kk_date.config({ locale });
		const isYear = startOf(locale) === 'year2.';
		const rows = TEXTS.map((text) => [text, `${isYear ? '2024-01-13' : '2013-01-24'} ${text.endsWith(':05') ? '14:05:00' : '00:00:00'}`]);
		expect([locale, ...both(rows)]).toEqual([locale, ...expected(rows)]);
		if (isYear) {
			years.push(locale);
		}
	}
	expect(years).toEqual(['ko', 'ko-KP']);
	expect(LANGUAGES.length).toBeGreaterThan(150);
});

test('no short date without slashes is another day in its own language, on any day of a year', () => {
	const wrong = new Set();
	let count = 0;
	for (const locale of Intl.DateTimeFormat.supportedLocalesOf(common_languages)) {
		const format = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeZone: 'UTC' });
		if (format.format(0).includes('/') || format.formatToParts(0).some(({ type, value }) => type === 'month' && /\p{L}/u.test(value))) {
			continue;
		}
		count++;
		kk_date.config({ locale });
		for (let day = 0; day < 366; day += 3) {
			const ms = Date.UTC(2024, 0, 1 + day);
			const answer = read(format.format(ms));
			if (answer !== INVALID && answer.slice(0, 10) !== new Date(ms).toISOString().slice(0, 10)) {
				wrong.add(locale);
			}
		}
	}
	// (Esperanto has "24-01-13" in the data before CLDR 49: with dashes, the day is first in every language)
	const isOfDashes = /^\d\d-\d\d-\d\d$/.test(new Intl.DateTimeFormat('eo', { dateStyle: 'short', timeZone: 'UTC' }).format(0));
	expect([...wrong]).toEqual(isOfDashes ? ['eo'] : []);
	expect(count).toBeGreaterThan(30);
});

test('the cache does not keep the order for another language', () => {
	kk_date.caching({ status: true });
	for (let i = 0; i < 2; i++) {
		for (const text of ['24. 1. 13.', '24.01.13']) {
			for (const [locale, answer] of [
				['ko', '2024-01-13 00:00:00'],
				['de', '2013-01-24 00:00:00'],
			]) {
				kk_date.config({ locale });
				expect([locale, text, read(text)]).toEqual([locale, text, answer]);
			}
		}
	}
	kk_date.caching({ status: false });
});
