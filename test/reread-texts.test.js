const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { ORDINARY_DAY, pinToOrdinaryDay } = require('./helpers/ordinary-day');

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
	pinToOrdinaryDay(); // (a time alone is one of today)

	test('that are a date are no fraction of a second', () => {
		expectAll([
			['10:30:15,20240823', INVALID], // (was today, with 202 milliseconds)
			['10:30:15,19991231', INVALID],
			['1. 10:30:15,08/23/2024', INVALID], // (was 23 January)
			['5 Jan 10:30:15,08-23', INVALID],
			['23 Aug 2024 10:30:15,123', '2024-08-23T08:30:15.123Z'],
			['2024-08-23 10:30:15,12345678', '2024-08-23T08:30:15.123Z'],
		]);
		kk_date.config({ timezone: SYSTEM_TIMEZONE });
		for (const [text, ms] of [
			['10:30:15,99999999', 999],
			['10:30:15.20240823', 202], // (a period in front of a date has a space behind it)
			['10:30:15,20241399', 202],
			['10:30:15,2024', 202],
		]) {
			expect([text, new kk_date(text).getTime()]).toEqual([text, new Date(ORDINARY_DAY).setHours(10, 30, 15, ms)]);
		}
	});
});

// 5.2.0 read both
test('a period behind the month or the day hides neither the year nor the offset', () => {
	expectAll([
		['dec. de 2024', '2024-11-30T23:00:00.000Z'], // (Galician)
		['feb. de 2024', '2024-01-31T23:00:00.000Z'],
		['jan. de 2024', '2023-12-31T23:00:00.000Z'],
		['met. de 2024', INVALID],
		['dec. des 2024', INVALID],
		['Aug.-2024', '2024-07-31T22:00:00.000Z'],
		['sept.-2024', '2024-08-31T22:00:00.000Z'],
		['Jan.--1999', INVALID],
		['Jan..-1999', INVALID],
		['10:30 23.08.2024. -0500', '2024-08-23T15:30:00.000Z'],
		['10:30 23.08.2024 -0500', '2024-08-23T15:30:00.000Z'],
		['10:30 2024. augusztus 23. -0500', '2024-08-23T15:30:00.000Z'],
		['10:30 23.08.2024. +0500', '2024-08-23T05:30:00.000Z'],
		// (a minus in front of the year itself is one before Christ)
		['23.05.-2020', INVALID],
		['23.05. -2020', INVALID],
		['10:30 23.05.-2020', INVALID],
		['23.08.--2024', INVALID],
		['Jan--1999', INVALID],
		['23.05.-2020 10:30 +0300', INVALID],
	]);
});

// (for a day of this version, the part of the day was lost when a remark was behind the date)
test('a time with AM or PM in front of a date that has a remark behind it', () => {
	const instants = (hour) => `2024-08-23T${hour}:37:00.000Z`;
	const rows = [];
	for (const date of ['23-08-2024', '23.08.2024', '08/23/2024', '2024-08-23', '23 August 2024', '23. august 2024', 'August 23, 2024']) {
		for (const sign of ['', ',', ';']) {
			for (const time of ['5:37pm', '5:37 PM', '5:37 p.m.', '17:37']) {
				rows.push(
					[`${time}${sign} ${date} (approx.)`, instants(15)],
					[`${time}${sign} ${date} (CEST)`, instants(15)],
					[`${time}${sign} ${date} (UTC)`, instants(17)],
				);
			}
			rows.push([`5:37 am${sign} ${date} (CEST)`, instants('03')]);
		}
	}
	const results = rows.map(([text, expected]) => [text, expected, read(text)]);
	// (some are no notation of a program, and refused)
	expect(results.filter(([, expected, actual]) => actual !== expected && actual !== INVALID)).toEqual([]);
	expect(results.filter(([, , actual]) => actual === INVALID).length).toBeLessThan(rows.length / 3);
	expectAll([
		['5:37 PM, 23 August 2024 (CEST)', instants(15)],
		['5:37pm; 23-08-2024 (CEST)', instants(15)],
		['5:37 p.m., 23. Aug. 2024 (CEST)', instants(15)],
		// (what else is behind "PM" must not make it a part of the date, either: it would be in the morning)
		['5:37 PM.. 23 August 2024 (UTC)', INVALID],
		['5:37 PM.. 23-08-2024 (UTC)', INVALID],
	]);
});

test('"a.m." in front of a date is a part of the time, like "AM"', () => {
	const dates = ['23.08.24', '23-08-24', '8/23/24', '23.8 2024', '23.08.2024', '2024-08-23'];
	for (const [spelling, hour] of [
		['AM', '08'],
		['am', '08'],
		['a.m.', '08'],
		['a. m.', '08'],
		['P.M.', '20'],
	]) {
		expectAll(dates.map((date) => [`10:30 ${spelling} ${date}`, `2024-08-23T${hour}:30:00.000Z`]));
	}
	// (without a time they are letters, and a number)
	expectAll(['a.m. 1.2.10', 'm. 1.2.10', '5 a.m. 1.2.10', '10:30 a.x. 23.08.24'].map((text) => [text, INVALID]));
});

// (LC_ALL=zh_CN.UTF-8 date +%c. The weekday of ja_JP and ko_KR was known, the one of zh_CN and zh_TW is a number, too)
test('what the program "date" of macOS prints in Chinese, Japanese and Korean', () => {
	const DAYS = [...'日一二三四五六'].map((chinese, i) => [chinese, '日月火水木金土'[i], '일월화수목금토'[i], 14 + i]);
	const rows = DAYS.flatMap(([chinese, japanese, korean, day]) =>
		[chinese, japanese, korean].flatMap((weekday) => [
			[`${weekday}  4/${day} 02:26:40 2024`, `2024-04-${day}T00:26:40.000Z`],
			[`${weekday}, ${day}  4 2024 02:26:40 +0200`, `2024-04-${day}T00:26:40.000Z`],
		]),
	);
	expect(rows).toHaveLength(7 * 3 * 2);
	expectAll(rows);
	// (18 April was a Thursday. The Chinese ones are also numbers, so that strict does not count them)
	expect(read('水  4/18 02:26:40 2024', { strict: true })).toBe(INVALID);
	expect(read('三  4/18 02:26:40 2024', { strict: true })).toBe('2024-04-18T00:26:40.000Z');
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
