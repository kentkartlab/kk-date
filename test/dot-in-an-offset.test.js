const { test, expect, describe, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');

// Danish, Finnish, Indonesian, Slovenian, Low German and Sinhala write the minutes of an offset behind a dot: "GMT+5.30" is what Intl prints for India.
// Between parentheses it was skipped, and the time read in the global timezone; next to a date in numbers it was refused. It is the offset the text has
// with a colon. "UTC+5.5" are hours that are no whole ones: nobody knows whether the text means it so, but it is never the global timezone.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';

beforeEach(() => kk_date.config({ timezone: 'Asia/Tokyo', locale: 'en' }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' }));

const read = (text, options = {}) => {
	try {
		return new kk_date(text, options).toISOString();
	} catch (error) {
		return error.message;
	}
};
const STRICT = { strict: true };
const both = (texts) => texts.map((text) => [text, read(text), read(text, STRICT)]);
const all = (texts, result) => texts.map((text) => [text, result, result]);

// 23 August 2024, 10:30
const DATES = [
	'23 August 2024 10:30',
	'August 23, 2024 at 10:30 AM',
	'Fri, 23 Aug 2024 10:30:00',
	'23.08.2024 10:30',
	'8/23/2024 10:30 a.m.',
	'2024-08-23 10:30',
	'2024-08-23T10:30:00',
	'23 Ağustos 2024 10:30',
	'23 de agosto de 2024, 10:30',
];
const PLACES = [(date, offset) => `${date} (${offset})`, (date, offset) => `${date} ${offset}`];

describe('a dot in an offset is a colon', () => {
	test('behind every date, with and without parentheses', () => {
		for (const [offset, instant] of [
			['UTC+5.30', '2024-08-23T05:00:00.000Z'],
			['GMT+05.30', '2024-08-23T05:00:00.000Z'],
			['GMT +5.45', '2024-08-23T04:45:00.000Z'],
			['gmt+3.00', '2024-08-23T07:30:00.000Z'],
			['GMT-2.30', '2024-08-23T13:00:00.000Z'],
			['UTC\u22129.30', '2024-08-23T20:00:00.000Z'],
			['UT+10.30', '2024-08-23T00:00:00.000Z'],
		]) {
			const texts = DATES.flatMap((date) => PLACES.map((textOf) => textOf(date, offset)));
			expect(both(texts)).toEqual(all(texts, instant));
		}
	});

	test('everywhere else an offset can be', () => {
		const texts = [
			'10:30 UTC+5.30, 23 August 2024',
			'(UTC+5.30) 23 August 2024 10:30',
			'10:30, 23 August 2024 (UTC+5.30)',
			'23.08.2024 10:30 UTC+5.30.',
			'23 August 2024 10:30 UTC+5.30 (Friday)',
			'Date: 23.08.2024 10:30 (GMT+5.30)',
		];
		expect(both(texts)).toEqual(all(texts, '2024-08-23T05:00:00.000Z'));
	});

	test('with a place or a word it has to be the offset of the timezone the text is read in', () => {
		const texts = ['(UTC+5.30 Kolkata)', '(Kolkata, UTC+5.30)', '(UTC+5.30. Kolkata)', '(TZ: UTC+5.30)', '(UTC+5.30h)', '(Kolkata, UT+5.30)'].map(
			(remark) => `23 August 2024 10:30 ${remark}`,
		);
		const inTimezone = (timezone) => texts.map((text) => [text, read(text, { timezone })]);
		expect(inTimezone('Asia/Kolkata')).toEqual(texts.map((text) => [text, '2024-08-23T05:00:00.000Z']));
		expect(inTimezone('Asia/Karachi')).toEqual(texts.map((text) => [text, INVALID]));
	});

	test('next to another offset, strict compares them', () => {
		const expectBoth = (rows) => expect(both(rows.map(([text]) => text))).toEqual(rows);
		const own = '2024-08-23T07:30:00.000Z';
		expectBoth([
			['23 August 2024 10:30 +03:00 (UTC+5.30)', own, INVALID],
			['2024-08-23 10:30 +0300 (GMT+3.30)', own, INVALID],
			['2024-08-23 10:30 +0300 (GMT+3.5)', own, INVALID],
			['Fri, 23 Aug 2024 10:30:00 +0300 (GMT+3.50)', own, INVALID],
			['2024-08-23 10:30 +0300 (GMT+3.00)', own, own],
			['2024-08-23 10:30 +05:30 (UTC+5.30)', '2024-08-23T05:00:00.000Z', '2024-08-23T05:00:00.000Z'],
			// (what Date#toString() has for the time before the timezones is no dot, and no other offset)
			['Mon Dec 07 1874 18:35:52 GMT+0155 (GMT+01:55:52)', '1874-12-07T16:40:52.000Z', '1874-12-07T16:40:52.000Z'],
		]);
	});

	test('a date behind a hyphen is none', () => {
		kk_date.config({ timezone: 'UTC' });
		const texts = ['UTC - 3.12.2024 10:30', 'UTC - 03.12.2024 10:30'];
		expect(both(texts)).toEqual(all(texts, '2024-12-03T10:30:00.000Z'));
	});
});

describe('hours that are no whole ones', () => {
	// "+5.25" and "+5.50" as well: no timezone has had 25 or 50 minutes since 1924
	const DECIMALS = ['UTC+5.5', 'GMT+5.5', 'UT+5.5', 'GMT +5.5', 'UTC+5.75', 'UTC-9.5', 'UTC+5.25', 'GMT+5.50', 'UTC+5,5', 'UTC+5.500'];

	test('are invalid next to a time', () => {
		for (const decimal of DECIMALS) {
			const texts = DATES.flatMap((date) => PLACES.map((textOf) => textOf(date, decimal)));
			expect(both(texts)).toEqual(all(texts, INVALID));
		}
	});

	// (Karachi has five hours: that the first digit is right does not help)
	test('also with a place or a word, where whole ones are read', () => {
		const remarksOf = (offset) => [
			`(${offset} Asia)`,
			`(Asia, ${offset})`,
			`(${offset}h)`,
			`(${offset}hrs)`,
			`(${offset} hours)`,
			`(TZ: ${offset})`,
			`(all times ${offset})`,
		];
		const answersOf = (offset) => remarksOf(offset).map((remark) => read(`23 August 2024 10:30 ${remark}`, { timezone: 'Asia/Karachi' }));
		for (const decimal of DECIMALS) {
			expect([decimal, ...answersOf(decimal)]).toEqual([decimal, ...Array(7).fill(INVALID)]);
		}
		expect(answersOf('UTC+5')).toEqual(Array(7).fill('2024-08-23T05:30:00.000Z'));
	});

	test('say nothing about a date without a time', () => {
		for (const text of ['23 August 2024 (UTC+5.5)', '23 Ağustos 2024 (GMT+5.30)', '2024-08-23 (UTC+5.75)']) {
			expect([text, new kk_date(text).format('YYYY-MM-DD HH:mm')]).toEqual([text, '2024-08-23 00:00']);
		}
	});

	test('and an amount without UTC in front stays a remark', () => {
		const texts = ['23 August 2024 10:30 (+5.30)', '23 August 2024 10:30 (+5.5)', '23 August 2024 10:30 (-2.30 EUR)'];
		expect(both(texts)).toEqual(all(texts, '2024-08-23T01:30:00.000Z'));
	});
});

describe('what Intl prints in the languages with a dot', () => {
	// 23 August 2024, 5:00 UTC, in India
	test('in India', () => {
		const rows = [
			['da', '23. august 2024 kl. 10.30.00 GMT+5.30'],
			['da', '23. aug. 2024, 10.30.00 GMT+5.30'],
			['fi', '23. elokuuta 2024 klo 10.30.00 UTC+5.30'],
			['id', '23 Agustus 2024 pukul 10.30.00 GMT+5.30'],
			['sl', '23. avgust 2024 ob 10:30:00 GMT +5.30'],
			['sl', '23. avgust 2024 ob 10:30:00 (GMT +5.30)'],
			['sl', '23. avg. 2024, 10:30:00 (GMT +5.30)'],
			['sl', '23. 8. 2024, 10:30:00 GMT +5.30'],
			['nds', '23. August 2024 10:30:00 (UTC+5.30)'],
			['nds', '23.8.2024 10:30:00 UTC+5.30'],
		];
		for (const [locale, text] of rows) {
			kk_date.config({ locale });
			expect([text, read(text)]).toEqual([text, '2024-08-23T05:00:00.000Z']);
		}
	});

	test('is that instant or invalid, and only invalid where it is with a colon', () => {
		const wrong = [];
		const counts = {};
		const languages = Intl.DateTimeFormat.supportedLocalesOf(['da', 'fi', 'id', 'si', 'sl', 'nds']);
		const DATE_STYLES = [
			{ weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' },
			{ year: 'numeric', month: 'short', day: 'numeric' },
			{ year: 'numeric', month: 'numeric', day: 'numeric' },
		];
		for (const locale of languages) {
			kk_date.config({ locale });
			for (const timeZone of ['Asia/Kolkata', 'America/St_Johns', 'Australia/Adelaide', 'Asia/Kathmandu', 'Pacific/Marquesas']) {
				for (const ms of [Date.UTC(2024, 7, 23, 5, 0, 0), Date.UTC(2024, 0, 5, 21, 7, 9)]) {
					for (const timeZoneName of ['shortOffset', 'longOffset']) {
						for (const style of DATE_STYLES) {
							const options = { ...style, hour: 'numeric', minute: '2-digit', second: '2-digit', timeZone, timeZoneName, calendar: 'gregory' };
							const parts = new Intl.DateTimeFormat(locale, options).formatToParts(ms);
							for (const around of ['', '()']) {
								// (CLDR 49 has a word for GMT in Sinhala: between parentheses, where Intl does not write it, it is a remark like others)
								if (around !== '' && parts.some(({ type, value }) => type === 'timeZoneName' && value.startsWith('ග්‍රිමවේ'))) {
									continue;
								}
								const text = parts.map(({ type, value }) => (type === 'timeZoneName' && around !== '' ? `(${value})` : value)).join('');
								const twin = text.replace(/([-+\u2212]\d+)\.(\d\d)/, '$1:$2');
								const [answer, other] = [read(text), read(twin)];
								if (answer !== other || (answer !== INVALID && answer !== new Date(ms).toISOString())) {
									wrong.push([locale, text, answer, other]);
								}
								counts[locale] = (counts[locale] ?? 0) + (twin !== text && answer !== INVALID ? 1 : 0);
							}
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		// (Slovenian has a colon in the time, so that all of them are read)
		expect(counts.sl).toBe(120);
		expect(Math.min(counts.da, counts.fi, counts.id)).toBeGreaterThanOrEqual(20);
	});
});
