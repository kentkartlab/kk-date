const { describe, test, expect } = require('@jest/globals');
const kk_date = require('../index');
const { pinToOrdinaryDay } = require('./helpers/ordinary-day');

kk_date.config({ timezone: 'UTC' });

/**
 * Behavior lock for the constructor's auto-detection.
 *
 * Every row below was generated from the implementation prior to the parser fast-path work
 * and pins (input → detected_format → formatted instant). These are the exact behaviors the fast
 * paths must not change; anything not claimed by a fast path must keep falling through to the same
 * code.
 *
 * Deliberate changes (bug fixes, each also covered by its own test file):
 * - zero-padded days satisfy the DD text templates: '09 January 2024' is 'DD MMMM YYYY' (was 'D MMMM YYYY');
 * - text templates are anchored, so they no longer claim the date prefix of a longer input and drop
 *   the rest: 'Monday, 15 January 2024 extra' / '1st Jan 2024 foo' now throw (fail-fast), and
 *   '15th May 2024 08:00:00' keeps its time instead of silently becoming midnight;
 * - strings carrying their own offset/zone (ISO '+03:00', RFC 2822 / HTTP dates, Date#toString) are
 *   absolute instants ('ISO8601' / 'RFC2822') and are never reinterpreted in the global timezone;
 * - 5.2.0: rows that pinned a wrong date the engine made up now pin the right one, or that it throws:
 *   times that do not exist ('12:30:60' was in 1960), 2-digit years ('05-12-31' was 12 May 2031,
 *   '24 Jan 15' was 15 January 2024), a word that is no month and a year ('Blah 2024' was 1 January).
 *   See no-silent-misreads.test.js.
 */

// [input, detected_format ('THROW' when construction must throw), format('YYYY-MM-DD HH:mm:ss.SSS')]
const DATE_CASES = [
	['2024-01-15', 'YYYY-MM-DD', '2024-01-15 00:00:00.000'],
	['2024-01-15 14:30:45', 'YYYY-MM-DD HH:mm:ss', '2024-01-15 14:30:45.000'],
	['2024-01-15 14:30', 'YYYY-MM-DD HH:mm', '2024-01-15 14:30:00.000'],
	['15.01.2024', 'DD.MM.YYYY', '2024-01-15 00:00:00.000'],
	['15.01.2024 14:30:45', 'DD.MM.YYYY HH:mm:ss', '2024-01-15 14:30:45.000'],
	['15.01.2024 14:30', 'DD.MM.YYYY HH:mm', '2024-01-15 14:30:00.000'],
	['15-01-2024', 'DD-MM-YYYY', '2024-01-15 00:00:00.000'],
	['15-01-2024 14:30:45', 'DD-MM-YYYY HH:mm:ss', '2024-01-15 14:30:45.000'],
	['15-01-2024 14:30', 'DD-MM-YYYY HH:mm', '2024-01-15 14:30:00.000'],
	['2024.01.15 14:30:45', 'YYYY.MM.DD HH:mm:ss', '2024-01-15 14:30:45.000'],
	['2024.01.15 14:30', 'YYYY.MM.DD HH:mm', '2024-01-15 14:30:00.000'],
	['20240115', 'YYYYMMDD', '2024-01-15 00:00:00.000'],
	['20240115143045', 'YYYYMMDDHHmmss', '2024-01-15 14:30:45.000'],
	['2024-01', 'YYYY-MM', '2024-01-01 00:00:00.000'],
	['2024-15-01', 'YYYY-DD-MM', '2024-01-15 00:00:00.000'],
	['15 January 2024', 'DD MMMM YYYY', '2024-01-15 00:00:00.000'],
	['1 January 2024', 'DD MMMM YYYY', '2024-01-01 00:00:00.000'],
	['09 January 2024', 'DD MMMM YYYY', '2024-01-09 00:00:00.000'],
	['31 January 2024', 'DD MMMM YYYY', '2024-01-31 00:00:00.000'],
	['15 Jan 2024', 'DD MMMM YYYY', '2024-01-15 00:00:00.000'],
	['January 2024', 'MMMM YYYY', '2024-01-01 00:00:00.000'],
	['Ocak 2024', 'MMMM YYYY', '2024-01-01 00:00:00.000'],
	['15 January Monday, 2024', 'DD MMMM dddd, YYYY', '2024-01-15 00:00:00.000'],
	['15 January Monday 2024', 'DD MMMM dddd YYYY', '2024-01-15 00:00:00.000'],
	['15 January 2024 Monday', 'DD MMMM YYYY dddd', '2024-01-15 00:00:00.000'],
	['2024-01-15 14', 'YYYY-MM-DD HH', '2024-01-15 14:00:00.000'],
	['15-01-2024 14', 'DD-MM-YYYY HH', '2024-01-15 14:00:00.000'],
	// (no template has an hour alone behind dots with the day first)
	['15.01.2024 14', 'THROW', null],
	['2024-01-15 24', 'THROW', null],
	['2024.01.15', 'YYYY.MM.DD', '2024-01-15 00:00:00.000'],
	['2021.02.30', 'YYYY.MM.DD', '2021-03-02 00:00:00.000'],
	['2024 Jan 15', 'YYYY MMM DD', '2024-01-15 00:00:00.000'],
	['Monday, 15 January 2024', 'dddd, DD MMMM YYYY', '2024-01-15 00:00:00.000'],
	['Monday, 15 January 2024 14:30', null, '2024-01-15 14:30:00.000'],
	['2024-01-15T14:30:45.123Z', 'ISO8601', '2024-01-15 14:30:45.123'],
	['2024-01-15T14:30:45Z', 'ISO8601', '2024-01-15 14:30:45.000'],
	['2024-01-15T14:30:45', null, '2024-01-15 14:30:45.000'],
	['2024-01-15T24:00:00Z', 'ISO8601', '2024-01-16 00:00:00.000'],
	['2024-01-15T14:30:45+03:00', 'ISO8601', '2024-01-15 11:30:45.000'],
	['2024-01-15 10:30:45Z', 'ISO8601', '2024-01-15 10:30:45.000'],
	['Mon, 15 Jan 2024 07:30:45 GMT', 'RFC2822', '2024-01-15 07:30:45.000'],
	['Mon, 15 Jan 2024 10:30:45 +0300', 'RFC2822', '2024-01-15 07:30:45.000'],
	['1st Jan 2024', 'Do MMM YYYY', '2024-01-01 00:00:00.000'],
	['15th January 2024', 'Do MMM YYYY', '2024-01-15 00:00:00.000'],
	['3. Oktober 2024', 'Do MMM YYYY', '2024-10-03 00:00:00.000'],

	['21st Dec 1999', 'Do MMM YYYY', '1999-12-21 00:00:00.000'],
	['15th May 2024 08:00:00', null, '2024-05-15 08:00:00.000'],
	// native-fallback oddities (V8 legacy string parser) that must keep falling through
	['12:30:60', 'THROW', null],
	['12:30:90', 'THROW', null],
	['2021-02-30', 'YYYY-MM-DD', '2021-03-02 00:00:00.000'],
	['31 February 2024', 'DD MMMM YYYY', '2024-03-02 00:00:00.000'],
	['24 Jan 15', 'D MMMM YYYY', '2015-01-24 00:00:00.000'],
	['05-12-31', 'DD-MM-YYYY', '2031-12-05 00:00:00.000'],
	['15 janv. 2024', null, '2024-01-15 00:00:00.000'],
	// both separators have to be the template's: these are day first, too, but no template's
	['17-10.2039 15:34:10', null, '2039-10-17 15:34:10.000'],
	['17.10-2039 15:34:10', null, '2039-10-17 15:34:10.000'],
	['17-10.2039 15:34', null, '2039-10-17 15:34:00.000'],
	['17-10.2039', null, '2039-10-17 00:00:00.000'],
	['15 Jan 2024 GMT 10:20', 'RFC2822', '2024-01-15 10:20:00.000'],
	['2300.01.15', null, '2300-01-15 00:00:00.000'],
	['Blah 2024', 'THROW', null],
	['2024-02-31T14:30:45Z', 'ISO8601', '2024-03-02 14:30:45.000'],
	['2024-02-31T14:30Z', 'ISO8601', '2024-03-02 14:30:00.000'],
	['2024-02-31T14:30', null, '2024-03-02 14:30:00.000'],
	// 2-digit years are day first, too, and hours 24-29 roll into the next day
	['01-02-03 25:30', 'DD-MM-YYYY HH:mm', '2003-02-02 01:30:00.000'],
	['01-02-03 25:30:15', 'DD-MM-YYYY HH:mm:ss', '2003-02-02 01:30:15.000'],
	['01.02.03 25:30', 'DD.MM.YYYY HH:mm', '2003-02-02 01:30:00.000'],
	['01.02.03 25:30:15', 'DD.MM.YYYY HH:mm:ss', '2003-02-02 01:30:15.000'],
	['01-02-03 24:00', 'DD-MM-YYYY HH:mm', '2003-02-02 00:00:00.000'],
	['15-01-24 14:30', 'DD-MM-YYYY HH:mm', '2024-01-15 14:30:00.000'],
	['15-01-24 25:30', 'DD-MM-YYYY HH:mm', '2024-01-16 01:30:00.000'],
	['24.01.15', 'DD.MM.YYYY', '2015-01-24 00:00:00.000'],
	// ISO 8601 without separators, with other precisions, weeks and days of the year, RFC 9557 (see iso-formats.test.js)
	['20240115T143045Z', 'ISO8601', '2024-01-15 14:30:45.000'],
	['20240115T1430', null, '2024-01-15 14:30:00.000'],
	['20240115 14:30:45', null, '2024-01-15 14:30:45.000'],
	['2024-01-15T14:30:45+03', 'ISO8601', '2024-01-15 11:30:45.000'],
	['2024-01-15T14:30:45,123Z', 'ISO8601', '2024-01-15 14:30:45.123'],
	['2024-01-15 14:30:45,123', null, '2024-01-15 14:30:45.123'],
	['2024-W03-1', null, '2024-01-15 00:00:00.000'],
	['2024W031', null, '2024-01-15 00:00:00.000'],
	['2024-W03', null, '2024-01-15 00:00:00.000'],
	['2024-015T14:30', null, '2024-01-15 14:30:00.000'],
	['2024-015T14:30Z', 'ISO8601', '2024-01-15 14:30:00.000'],
	['2024-01-15T14:30:45+03:00[Europe/Istanbul]', 'ISO8601', '2024-01-15 11:30:45.000'],
	['2024-01-15T14:30[Europe/Istanbul]', 'ISO8601', '2024-01-15 11:30:00.000'],
	['2024-01-15[u-ca=gregory]', null, '2024-01-15 00:00:00.000'],
	['2016-12-31T23:59:60Z', 'ISO8601', '2016-12-31 23:59:59.000'],
	['15/Jan/2024:14:30:45 +0300', 'RFC2822', '2024-01-15 11:30:45.000'],
	['2024:01:15 14:30:45', 'YYYY-MM-DD HH:mm:ss', '2024-01-15 14:30:45.000'],
	['20240115143045Z', 'ISO8601', '2024-01-15 14:30:45.000'],
	['2024-01-15 2:30PM', null, '2024-01-15 14:30:00.000'],
	['2024-015', 'THROW', null],
	['2024015', 'THROW', null],
	['20240230T103000Z', 'THROW', null],
	['2024-01-15T14:30:45+02:00[Europe/Istanbul]', 'THROW', null],
	// invalid inputs must throw at construction
	['2024x01y15T10:00:00Z', 'THROW', null],
	['2024/01/15T10:00:00.000Z', 'THROW', null],
	['2024.13.01', 'THROW', null],
	['32.13.2024', 'THROW', null],
	['99 January Monday, 2024', 'THROW', null],
	['foo 1st Jan 2024', 'THROW', null],
	['19 Invalid 2024', 'THROW', null],
	['32 Aug 2024', 'THROW', null],
	['asfasf', 'THROW', null],
	['2024-01-15 asdasd', 'THROW', null],
	['Monday, 15 January 2024 extra', 'THROW', null],
	['1st Jan 2024 foo', 'THROW', null],
];

// Today-anchored inputs: the calendar date is "today", so only detected_format and the
// time-of-day are locked. [input, detected_format, format('HH:mm:ss.SSS')]
const TIME_CASES = [
	['14:30:45', 'HH:mm:ss', '14:30:45.000'],
	['14:30:45.123', 'HH:mm:ss.SSS', '14:30:45.123'],
	['14:30', 'HH:mm', '14:30:00.000'],
	['14:30:00', 'HH:mm', '14:30:00.000'],
	['02:30 PM', 'HH:mm', '14:30:00.000'],
	['02:30:00 PM', 'HH:mm', '14:30:00.000'],
	['02:30:45 PM', 'hh:mm:ss', '14:30:45.000'],
	['02:30:45.123 PM', 'hh:mm:ss.SSS', '14:30:45.123'],
	['12:00 AM', 'HH:mm', '00:00:00.000'],
	['12:00 PM', 'HH:mm', '12:00:00.000'],
	['24:30:45', 'HH:mm:ss', '00:30:45.000'],
	['25:30:45', 'HH:mm:ss', '01:30:45.000'],
	['9:30', 'HH:mm', '09:30:00.000'],
	['9:30:15', 'HH:mm:ss', '09:30:15.000'],
	['2:30 pm', 'HH:mm', '14:30:00.000'],
	['2:30:45 p.m.', 'hh:mm:ss', '14:30:45.000'],
	['14:30:45.123456', 'HH:mm:ss.SSS', '14:30:45.123'],
	['T14:30', 'HH:mm', '14:30:00.000'],
	['9:5', 'THROW', null],
	['14:30Z', 'THROW', null],
	['48:00:00', 'THROW', null],
	['12:60:00', 'THROW', null],
];

describe('parser behavior lock (auto-detection)', () => {
	pinToOrdinaryDay(); // (a time alone is one of today, which must not end in the middle of a test)

	test('date-carrying inputs keep their detected_format and instant', () => {
		for (const [input, detected, formatted] of DATE_CASES) {
			if (detected === 'THROW') {
				expect(() => new kk_date(input)).toThrow('Invalid Date');
				continue;
			}
			const parsed = new kk_date(input);
			expect(`${input} → ${parsed.detected_format}`).toBe(`${input} → ${detected}`);
			expect(`${input} → ${parsed.format('YYYY-MM-DD HH:mm:ss.SSS')}`).toBe(`${input} → ${formatted}`);
		}
	});

	test('a day with a month and a weekday is one of this year, also with one digit', () => {
		for (const input of ['5 January Monday', '05 January Monday', '5 Ocak Pazartesi']) {
			const parsed = new kk_date(input);
			expect([input, parsed.detected_format, parsed.format('DD.MM.')]).toEqual([input, 'DD MMMM dddd', '05.01.']);
		}
	});

	test('time-only inputs keep their detected_format and time-of-day', () => {
		for (const [input, detected, formatted] of TIME_CASES) {
			if (detected === 'THROW') {
				expect(() => new kk_date(input)).toThrow('Invalid Date');
				continue;
			}
			const parsed = new kk_date(input);
			expect(`${input} → ${parsed.detected_format}`).toBe(`${input} → ${detected}`);
			expect(`${input} → ${parsed.format('HH:mm:ss.SSS')}`).toBe(`${input} → ${formatted}`);
		}
	});

	test('caching on/off produces identical results across format families', () => {
		const samples = [
			'2024-01-15',
			'2024-01-15 14:30:45',
			'15.01.2024 14:30:45',
			'14:30:45',
			'15 January 2024',
			'2024-01-15T14:30:45.123Z',
			'2024-01',
		];
		const withoutCache = samples.map((s) => new kk_date(s).format('YYYY-MM-DD HH:mm:ss.SSS'));
		kk_date.caching({ status: true });
		try {
			for (let round = 0; round < 2; round++) {
				for (let i = 0; i < samples.length; i++) {
					expect(new kk_date(samples[i]).format('YYYY-MM-DD HH:mm:ss.SSS')).toBe(withoutCache[i]);
				}
			}
		} finally {
			kk_date.caching({ status: false });
		}
	});
});
