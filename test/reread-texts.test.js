const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');

// Texts next to those of the earlier test reports: the same rules with another sign, another language or another program. What they mean is known
// from the program that writes them, or from how they are made.
const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';

beforeEach(() => kk_date.config({ timezone: 'Europe/Berlin', locale: 'en' }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' }));

const read = (text, options) => {
	try {
		return new kk_date(text, options).toISOString();
	} catch (error) {
		return error.message;
	}
};
const expectAll = (rows) => {
	for (const strict of [false, true]) {
		expect(rows.map(([text]) => [text, read(text, { strict })])).toEqual(rows);
	}
};

describe('digits behind a comma', () => {
	test('that are a date are no fraction of a second', () => {
		expectAll([
			['10:30:15,20240823', INVALID], // (was today, with 202 milliseconds)
			['10:30:15,19991231', INVALID],
			['1. 10:30:15,08/23/2024', INVALID], // (was 23 January)
			['5 Jan 10:30:15,08-23', INVALID],
			['23 Aug 2024 10:30:15,123', '2024-08-23T08:30:15.123Z'],
			['2024-08-23 10:30:15,12345678', '2024-08-23T08:30:15.123Z'],
		]);
		const today = new Date(Date.now()).setHours(0, 0, 0, 0);
		kk_date.config({ timezone: SYSTEM_TIMEZONE });
		for (const [text, ms] of [
			['10:30:15,99999999', 999],
			['10:30:15.20240823', 202], // (a period in front of a date has a space behind it)
			['10:30:15,20241399', 202],
			['10:30:15,2024', 202],
		]) {
			const date = new kk_date(text);
			expect([text, date.format('HH:mm:ss.SSS'), date.isSame(new Date(today))]).toEqual([text, `10:30:15.${ms}`, false]);
		}
	});
});

describe('programs', () => {
	test('the datetime of SAS has a day of its month', () => {
		expectAll([
			['31OCT05:03:49:19', '2005-10-31T02:49:19.000Z'],
			['32NOV05:03:49:19', INVALID], // (was 5 November 2032)
			['00NOV05:03:49:19', INVALID],
			['45NOV2005:03:49:19', INVALID],
		]);
	});

	test('a time of a certificate without seconds is one of these centuries, and has a real month', () => {
		expectAll([
			['202408231030Z', '2024-08-23T10:30:00.000Z'],
			['101302030405Z', INVALID], // (UTCTime with month 13: was 3 February 1013)
			['992303040506Z', INVALID], // (was in the year 9923)
			['240812101530Z', INVALID], // (15:30 in the year 2408, or 10:15:30 in 2024)
		]);
	});

	// RFC 822 calls the timezone eight hours ahead H; in small letters it is the hour
	test('"H" behind a space is a timezone, "h" the hour', () => {
		expectAll([
			['06 Nov 1994 08:49:37 H', INVALID],
			['23.08.2024 10:30 H', INVALID],
			['23.08.2024 10:30 h', '2024-08-23T08:30:00.000Z'],
			['23.08.2024 10:30H', '2024-08-23T08:30:00.000Z'],
			['23.08.2024 10:30 Uhr', '2024-08-23T08:30:00.000Z'],
			['23.08.2024 10:30 UHR', '2024-08-23T08:30:00.000Z'],
			['23.08.2024 10:30 Hrs.', '2024-08-23T08:30:00.000Z'],
		]);
	});

	// date '+%a, %d %b %Y %H:%M:%S %z' on macOS, where the short names of the months are numbers
	test('a weekday of one character in front of a date with spaces, as Japanese and Korean have it', () => {
		expectAll([
			['水, 17  4 2024 02:44:51 +0300', '2024-04-16T23:44:51.000Z'],
			['수, 17  4 2024 02:44:51 +0300', '2024-04-16T23:44:51.000Z'],
			['v 17 4 2024', INVALID],
			['§ 17 4 2024', INVALID],
		]);
	});

	// What everybody signs with there: ~~~~~ in the Wikipedias
	test('the signatures of the Wikipedias', () => {
		expectAll([
			['10:30, 23 August 2024 (UTC)', '2024-08-23T10:30:00.000Z'],
			['10:30, 23. Aug. 2024 (CEST)', '2024-08-23T08:30:00.000Z'],
			['10:30, 5. Jan. 2024 (CET)', '2024-01-05T09:30:00.000Z'],
			['10:30, 23. Aug. 2024 (CET)', INVALID],
			['10:30, 23 sie 2024 (CEST)', '2024-08-23T08:30:00.000Z'],
			['10:30, 23 августа 2024 (UTC)', '2024-08-23T10:30:00.000Z'],
			['23 août 2024 à 10:30 (CEST)', '2024-08-23T08:30:00.000Z'],
			['10:30, 23 Ağustos 2024 (UTC)', '2024-08-23T10:30:00.000Z'],
			['10:30, 23 August 2024 (approx.)', '2024-08-23T08:30:00.000Z'],
			['10:30, 23 August 2024 (PM)', INVALID],
		]);
	});
});

// "-2020-01-01" is before Christ, and was in 2020 AD when something stood in front of it
test('a minus in front of a year between quotation marks or brackets', () => {
	expectAll([
		['-2020-01-01', INVALID],
		['"-2020-01-01"', INVALID],
		["'-2020-01-01'", INVALID],
		['[-2020-01-01]', INVALID],
		['\u200e-2020-01-01', INVALID],
		[' -2020-01-01', INVALID],
		['"2020-01-01"', '2019-12-31T23:00:00.000Z'],
	]);
});

// From 2027 on, Morocco has this name all year; in 2024 it had the time of Berlin. (Lisbon has it in winter)
test('the name of a timezone is that of those which have it at this time', () => {
	const text = '2024-01-23 10:30 (Western European Standard Time)';
	expect(read(text, { timezone: 'Europe/Berlin' })).toBe(INVALID);
	expect(read(text, { timezone: 'Europe/Lisbon' })).toBe('2024-01-23T10:30:00.000Z');
	expect(read('2024-01-23 10:30 (Central European Standard Time)', { timezone: 'Europe/Berlin' })).toBe('2024-01-23T09:30:00.000Z');
	expect(read('2024-01-23 10:30 (Central European Standard Time)', { timezone: 'Europe/Lisbon' })).toBe(INVALID);
});
