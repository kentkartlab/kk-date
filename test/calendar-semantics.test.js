const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const { DateTime } = require('luxon');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { runInZone } = require('./helpers/run-in-zone');
const [[, Temporal]] = require('./helpers/temporal').implementations;

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, weekStartDay: 0 });
});

// A sum of decimal hours is a little less than it should be: a hundred times 0.1 is 9.99999999999998
test('add() takes a sum of decimal amounts for what it stands for', () => {
	const wrong = [];
	for (const [part, unit, unitMs] of [
		[0.1, 'hours', 3600000],
		[0.25, 'hours', 3600000],
		[1.15, 'minutes', 60000],
		[0.7, 'seconds', 1000],
	]) {
		let sum = 0;
		for (let i = 1; i <= 200; i++) {
			sum += part;
			const expected = Math.round((i * Math.round(part * 100) * unitMs) / 100);
			for (const start of [0, 1724407200000]) {
				const result = new kk_date(start).add(sum, unit).getTime() - start;
				if (result !== expected) {
					wrong.push([sum, unit, start, result, expected]);
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	// parts of a millisecond that are meant are still cut off, as in moment
	expect([2.5, 0.999].map((ms) => new kk_date(0).add(ms, 'milliseconds').getTime())).toEqual([2, 0]);
	expect(new kk_date(0).add(2 / 3, 'seconds').getTime()).toBe(666);
});

describe('diff()', () => {
	beforeEach(() => {
		kk_date.config({ timezone: 'America/New_York' });
	});

	test('days are calendar days: a 23- or 25-hour DST day still counts as one', () => {
		expect(new kk_date('2024-03-10 00:00:00').diff(new kk_date('2024-03-11 00:00:00'), 'days')).toBe(1);
		expect(new kk_date('2024-11-03 00:00:00').diff(new kk_date('2024-11-04 00:00:00'), 'days')).toBe(1);
		expect(new kk_date('2024-01-01 00:00:00').diff(new kk_date('2024-07-01 00:00:00'), 'days')).toBe(182);
		expect(new kk_date('2024-03-10 00:00:00').diff(new kk_date('2024-03-11 12:00:00'), 'days', true)).toBe(1.5);
	});

	test('hours/minutes/seconds stay elapsed time', () => {
		expect(new kk_date('2024-03-10 00:00:00').diff(new kk_date('2024-03-11 00:00:00'), 'hours')).toBe(23);
		expect(new kk_date('2024-11-03 00:00:00').diff(new kk_date('2024-11-04 00:00:00'), 'minutes')).toBe(25 * 60);
	});

	test('weeks are supported (calendar days / 7)', () => {
		expect(new kk_date('2024-03-03 00:00:00').diff(new kk_date('2024-03-17 00:00:00'), 'weeks')).toBe(2);
		expect(new kk_date('2024-03-03 00:00:00').diff(new kk_date('2024-03-20 12:00:00'), 'weeks', true)).toBeCloseTo(2.5, 10);
	});

	// From 25 January to 25 October 2026 it was 8 months in the Azores: at midnight, the clocks go back to 23:00 there, so that the 25th has two
	// midnights, the first of which is the date without a time
	test('months and years count to a day with two midnights like to every other one', () => {
		const wrong = [];
		let count = 0;
		for (const [zone, end] of [
			['Atlantic/Azores', '2025-10-26'],
			['Atlantic/Azores', '2026-10-25'],
			['America/Havana', '2024-11-03'],
			['Asia/Gaza', '2017-10-28'],
			['Asia/Amman', '2020-10-30'],
			['America/Scoresbysund', '2022-10-30'],
		]) {
			kk_date.config({ timezone: zone });
			const [first, second] = ['earlier', 'later'].map((disambiguation) => new kk_date(end, { disambiguation }));
			expect([zone, second.getTime() - first.getTime()]).toEqual([zone, 3600000]);
			for (let months = 1; months <= 36; months++) {
				const start = Temporal.PlainDate.from(end).subtract({ months });
				if (start.day !== Temporal.PlainDate.from(end).day) {
					continue; // (30 October minus eight months is 28 February)
				}
				const from = new kk_date(start.toString());
				if (from.format('HH:mm') !== '00:00') {
					continue; // (26 March 2023 has no midnight, and begins at 01:00)
				}
				count++;
				const results = [
					from.diff(first, 'months'),
					first.diff(from, 'months'),
					from.diff(second, 'months'),
					from.diff(first, 'months', true),
					from.diff(first, 'years'),
				];
				const expected = [months, -months, months, months, start.until(end, { largestUnit: 'years' }).years];
				if (results.join() !== expected.join()) {
					wrong.push([zone, start.toString(), results, expected]);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(190);
		// with a time of day that occurs twice
		kk_date.config({ timezone: 'America/New_York' });
		expect(new kk_date('2026-01-01 01:30').diff('2026-11-01 01:30', 'months')).toBe(10);
		expect(new kk_date('2026-01-01 01:30').diff('2026-11-01T06:30:00Z', 'months', true)).toBe(10);
		expect(new kk_date('2026-01-01 01:31').diff('2026-11-01 01:30', 'months')).toBe(9);
	});

	// 8.4 hours are 0.05 weeks, and were 0.049999999999999996: every division is rounded, and there were three
	test('a decimal result is the nearest number there is, as in moment', () => {
		const start = new kk_date('2024-01-01T00:00:00Z').tz('UTC');
		expect([
			start.diff('2024-01-01T08:24:00Z', 'weeks', true),
			start.diff('2024-01-02T09:36:00Z', 'weeks', true),
			start.diff('2024-01-01T02:24:00Z', 'days', true),
			start.diff('2024-01-01T00:06:00Z', 'hours', true),
			start.diff('2024-01-01T00:00:00.900Z', 'minutes', true),
		]).toEqual([0.05, 0.2, 0.1, 0.1, 0.015]);
		const wrong = [];
		let fractions = 0;
		for (let i = 0; i < 2000; i++) {
			const [a, b] = [1711000000000 + i * 7919 * 1000, 1711000000000 + ((i * 104729) % 90000000) * 1000 + (i % 3) * 77];
			for (const [zone, unit] of [
				['UTC', 'minutes'],
				['Asia/Kolkata', 'hours'],
				['America/New_York', 'days'],
				['Europe/Istanbul', 'weeks'],
			]) {
				const result = new kk_date(a).tz(zone).diff(b, unit, true);
				const expected = moment.tz(b, zone).diff(moment.tz(a, zone), unit, true);
				fractions += Number.isInteger(result) ? 0 : 1;
				if (result !== expected) {
					wrong.push([a, b, zone, unit, result, expected]);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(fractions).toBeGreaterThan(7400);
	});

	test('months are symmetric at month ends (moment swaps the anchor)', () => {
		expect(new kk_date('2024-02-29 09:00:00').diff('2023-01-30 00:00:00', 'months')).toBe(-13);
		expect(new kk_date('2023-01-30 00:00:00').diff('2024-02-29 09:00:00', 'months')).toBe(13);
		expect(new kk_date('2024-01-31 00:00:00').diff('2024-02-29 00:00:00', 'months')).toBe(1);
	});

	// Four months after 30 April, 12:00, it is 30 August, 12:00. Moment counts from the date with the later day of the month, back from 31 August, 11:00,
	// and was one short there
	test.each([
		// [start, end, unit, whole number, that of moment]
		['2024-04-30 12:00', '2024-08-31 11:00', 'months', 4, 3],
		['2024-02-29 12:00', '2024-03-31 11:00', 'months', 1, 0],
		['2023-02-28 23:59', '2023-03-29 00:00', 'months', 1, 0],
		['2023-02-28 12:00', '2024-02-29 11:00', 'years', 1, 0],
		['2023-02-28 12:00', '2024-02-29 11:00', 'quarters', 4, 3],
		['2024-06-30 18:30', '2024-12-31 09:00', 'quarters', 2, 1],
		['1999-11-30 12:00', '2024-12-31 11:59', 'months', 301, 300],
		// one minute before the month is over, and the same day in a shorter month
		['2024-04-30 12:00', '2024-08-30 11:59', 'months', 3, 3],
		['2024-04-30 12:00', '2024-08-30 12:00', 'months', 4, 4],
		['2024-01-30 12:00', '2024-02-29 11:00', 'months', 0, 0],
		['2024-01-30 12:00', '2024-02-29 12:00', 'months', 1, 1],
		['2024-08-31 12:00', '2024-09-30 11:00', 'months', 0, 0],
		['2024-08-31 12:00', '2024-09-30 12:00', 'months', 1, 1],
		// (the 29th is not the last day of this month: a month before 30 April is 30 March)
		['2024-03-29 12:00', '2024-04-30 11:00', 'months', 1, 1],
	])('from %s to %s in %s: %d, and the same back', (start, end, unit, whole, ofMoment) => {
		for (const zone of ['UTC', 'Europe/Istanbul', 'Asia/Kathmandu']) {
			kk_date.config({ timezone: zone });
			const [from, to] = [start, end].map((text) => DateTime.fromSQL(text, { zone }));
			expect(Math.trunc(to.diff(from, unit).get(unit))).toBe(whole);
			expect(moment.tz(end, zone).diff(moment.tz(start, zone), unit)).toBe(ofMoment);
			const [a, b] = [new kk_date(start), new kk_date(end)];
			expect([a.diff(b, unit), b.diff(a, unit)]).toEqual([whole, -whole || 0]);
			// by add(): so many do not pass the end, and one more does
			expect([
				a.clone().add(whole, unit).isSameOrBefore(b),
				a
					.clone()
					.add(whole + 1, unit)
					.isAfter(b),
			]).toEqual([true, true]);
			// the decimal number is that of moment, but never less than the whole one
			for (const [one, other, first, second, sign] of [
				[a, b, start, end, 1],
				[b, a, end, start, -1],
			]) {
				const exact = -moment.tz(first, zone).diff(moment.tz(second, zone), unit, true);
				expect(Math.trunc(exact) || 0).toBe(sign * ofMoment || 0);
				expect(one.diff(other, unit, true)).toBeCloseTo(whole > ofMoment ? sign * whole : exact, 10);
			}
		}
	});

	// (every one of them where the whole number of the unit is not reached: 3.9989 months are 4, but 1.3330 quarters are no whole number)
	test('only decimal numbers below the whole one are others than in moment', () => {
		kk_date.config({ timezone: 'UTC' });
		const [start, end] = ['2024-04-30 12:00', '2024-08-31 11:00'];
		for (const [unit, expected] of [
			['months', 4],
			['quarters', moment.utc(end).diff(moment.utc(start), 'quarters', true)],
			['years', moment.utc(end).diff(moment.utc(start), 'years', true)],
		]) {
			expect(new kk_date(start).diff(end, unit, true)).toBe(expected);
			expect(new kk_date(end).diff(start, unit, true)).toBe(-expected);
		}
	});

	// Temporal does not count a month to a day its month does not have; kk-date does, like moment and Luxon, because add() leads there
	test('to the end of a shorter month it is a month, and not in Temporal', () => {
		kk_date.config({ timezone: 'UTC' });
		for (const [start, end, months] of [
			['2024-01-30', '2024-02-29', 1],
			['2024-01-31', '2024-04-30', 3],
			['2024-02-29', '2025-02-28', 12],
		]) {
			expect(new kk_date(start).add(months, 'months').format('YYYY-MM-DD')).toBe(end);
			const luxon = DateTime.fromISO(end).diff(DateTime.fromISO(start), 'months').months;
			expect([new kk_date(start).diff(end, 'months'), luxon, moment(end).diff(start, 'months')]).toEqual([months, months, months]);
			expect(Temporal.PlainDate.from(start).until(end, { largestUnit: 'months' }).months).toBe(months - 1);
		}
		// where there is that day, all count the same
		const [from, to] = ['2024-04-30T12:00', '2024-08-31T11:00'].map((text) => Temporal.PlainDateTime.from(text));
		expect(from.until(to, { largestUnit: 'months' }).months).toBe(4);
	});

	test('fractional months/years equal -moment(a).diff(b) (same receiver, kk sign convention)', () => {
		kk_date.config({ timezone: 'UTC' });
		// [a, b, -moment(a).diff(b, 'months', true), -moment(a).diff(b, 'years', true)]
		const ROWS = [
			['2023-04-18T18:31:52.224Z', '2021-07-18T19:08:39.055Z', -20.999176063694744, -1.7499313386412287],
			['2022-12-20T00:40:55.379Z', '2022-02-21T02:45:35.860Z', -9.963780678626543, -0.8303150565522119],
			['2021-11-13T12:11:16.904Z', '2022-08-19T06:18:31.413Z', 9.185646098043609, 0.7654705081703007],
			['2015-12-17T22:32:01.216Z', '2017-01-17T19:55:46.563Z', 12.996499905540622, 1.0830416587950518],
			['2024-03-01T22:30:29.853Z', '2022-01-24T05:02:15.727Z', -25.231997974936142, -2.102666497911345],
			['2021-01-30T01:49:01.730Z', '2020-09-02T03:48:23.786Z', -4.900551801075268, -0.40837931675627237],
			['2023-01-25T12:57:26.104Z', '2025-03-29T05:10:59.271Z', 26.118583171669652, 2.1765485976391377],
			['2019-06-15T07:17:13.324Z', '2018-04-09T02:56:46.879Z', -14.199382633288531, -1.1832818861073775],
			['2016-10-01T03:57:02.594Z', '2018-01-25T12:06:26.023Z', 15.811328483410493, 1.3176107069508745],
			['2023-05-26T08:33:15.623Z', '2026-02-17T12:28:39.571Z', 32.714950697431306, 2.7262458914526086],
			['2017-12-06T14:10:17.715Z', '2018-10-25T17:14:11.586Z', 10.637590228009259, 0.8864658523341049],
			['2022-06-05T19:37:25.450Z', '2021-04-18T13:57:33.150Z', -13.588258773894863, -1.1323548978245719],
		];
		for (const [a, b, months, years] of ROWS) {
			expect(new kk_date(a).diff(b, 'months', true)).toBeCloseTo(months, 10);
			expect(new kk_date(a).diff(b, 'years', true)).toBeCloseTo(years, 10);
		}
	});

	// Days are whole days between the two wall clocks, not a count of dates: a day whose midnight is
	// skipped by DST starts at 01:00, and from there to the next midnight is 23 hours (0 days).
	// moment-timezone, Luxon and Temporal all agree on these rows; diff_range() lists the dates.
	test.each([
		['America/Santiago', '2024-09-08', '2024-09-09', '2024-09-10', '2024-09-15'],
		['America/Sao_Paulo', '2018-11-04', '2018-11-05', '2018-11-06', '2018-11-11'],
		['Asia/Beirut', '2024-03-31', '2024-04-01', '2024-04-02', '2024-04-07'],
	])('%s: days from the day without a midnight (%s) match moment and Luxon', (zone, day, next, after, week) => {
		kk_date.config({ timezone: zone });
		for (const [a, b, unit] of [
			[day, next, 'days'],
			[day, after, 'days'],
			[after, day, 'days'],
			[day, week, 'weeks'],
		]) {
			const fromMoment = moment.tz(b, zone).diff(moment.tz(a, zone), unit);
			const fromLuxon = Math.trunc(DateTime.fromISO(b, { zone }).diff(DateTime.fromISO(a, { zone }), unit).get(unit));
			expect([a, b, unit, fromLuxon]).toEqual([a, b, unit, fromMoment]);
			expect([a, b, unit, new kk_date(a).diff(b, unit)]).toEqual([a, b, unit, fromMoment]);
		}
		expect(new kk_date(day).diff(next, 'days')).toBe(0);
		expect(new kk_date(day).diff(after, 'days')).toBe(1);
	});

	// kk follows moment (the wall-clock difference) also where Luxon and Temporal count one day less:
	// when the end's time of day does not exist on the start's next day (02:30 -> 03:00 over a gap).
	test('days follow moment when a DST gap falls between the two times of day', () => {
		const zone = 'America/New_York';
		kk_date.config({ timezone: zone });
		const [a, b] = ['2024-03-09 02:30:00', '2024-03-10 03:00:00'];
		expect(new kk_date(a).diff(b, 'days')).toBe(moment.tz(b, zone).diff(moment.tz(a, zone), 'days'));
		expect(new kk_date(a).diff(b, 'days')).toBe(1);
	});

	// For date-only inputs the rounded fractional difference is the calendar-day difference, also
	// from a day that starts at 01:00 and across Apia's skipped day (checked against Temporal for
	// every IANA zone); the expected value here is plain calendar arithmetic.
	test.each([
		'America/Santiago',
		'Asia/Beirut',
		'Pacific/Apia',
		'America/Nuuk',
		'Australia/Lord_Howe',
		'America/New_York',
	])('%s: Math.round(diff(…, "days", true)) of date-only inputs counts calendar days', (zone) => {
		kk_date.config({ timezone: zone });
		const anchors = [Date.UTC(2024, 8, 8), Date.UTC(2024, 2, 31), Date.UTC(2011, 11, 30), Date.UTC(2024, 2, 30), Date.UTC(2024, 9, 6)];
		const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
		let seed = 7;
		const random = () => {
			seed = (seed * 1664525 + 1013904223) >>> 0;
			return seed / 4294967296;
		};
		let checked = 0;
		for (let index = 0; index < 300; index++) {
			const a = anchors[Math.floor(random() * anchors.length)] + (Math.floor(random() * 7) - 3) * 86400000;
			const b = a + (Math.floor(random() * 120) - 60) * 86400000;
			const [start, end] = [new kk_date(iso(a)), new kk_date(iso(b))];
			// a date the zone skipped (Apia 2011-12-30) reads as the next one: not a date-only pair
			if (start.format('YYYY-MM-DD') !== iso(a) || end.format('YYYY-MM-DD') !== iso(b)) continue;
			checked++;
			expect([iso(a), iso(b), Math.round(start.diff(end, 'days', true))]).toEqual([iso(a), iso(b), (b - a) / 86400000]);
		}
		expect(checked).toBeGreaterThan(250);
	});
});

describe('diff_range()', () => {
	beforeEach(() => {
		kk_date.config({ timezone: 'UTC' });
	});

	test('months step on the calendar, anchored on the start (month ends clamp)', () => {
		expect(new kk_date('2024-01-01').diff_range('2024-06-01', 'months')).toEqual([
			'2024-01-01',
			'2024-02-01',
			'2024-03-01',
			'2024-04-01',
			'2024-05-01',
			'2024-06-01',
		]);
		expect(new kk_date('2024-01-31').diff_range('2024-05-31', 'months')).toEqual([
			'2024-01-31',
			'2024-02-29',
			'2024-03-31',
			'2024-04-30',
			'2024-05-31',
		]);
	});

	test('years step on the calendar', () => {
		expect(new kk_date('2020-01-01').diff_range('2025-01-01', 'years')).toEqual([
			'2020-01-01',
			'2021-01-01',
			'2022-01-01',
			'2023-01-01',
			'2024-01-01',
			'2025-01-01',
		]);
		expect(new kk_date('2024-02-29').diff_range('2026-03-01', 'years')).toEqual(['2024-02-29', '2025-02-28', '2026-02-28']);
	});

	test('days keep every date at midnight across DST and include the last day', () => {
		kk_date.config({ timezone: 'America/New_York' });
		const range = new kk_date('2024-03-01').diff_range('2024-03-31', 'days', 'MM-DD HH:mm');
		expect(range).toHaveLength(31);
		expect(range[30]).toBe('03-31 00:00');
		expect(range.every((entry) => entry.endsWith('00:00'))).toBe(true);
	});

	test('weeks are supported, and an end before the start yields only the start', () => {
		expect(new kk_date('2024-01-01').diff_range('2024-01-22', 'weeks')).toEqual(['2024-01-01', '2024-01-08', '2024-01-15', '2024-01-22']);
		expect(new kk_date('2024-01-10').diff_range('2024-01-01', 'days')).toEqual(['2024-01-10']);
	});

	// The expected lists below were computed with Temporal (ZonedDateTime.add: wall clock kept, month
	// ends constrained, a gap moves forward) and, for days, also with date-fns eachDayOfInterval.
	test("calendar units ignore the time of day: an end time earlier than the start's keeps the last date", () => {
		expect(new kk_date('2024-01-01 10:00:00').diff_range('2024-01-03 09:00:00', 'days')).toEqual(['2024-01-01', '2024-01-02', '2024-01-03']);
		expect(new kk_date('2024-01-01 10:00:00').diff_range('2024-01-15 09:00:00', 'weeks')).toEqual(['2024-01-01', '2024-01-08', '2024-01-15']);
		expect(new kk_date('2024-01-15 10:00:00').diff_range('2024-03-15 09:00:00', 'months')).toEqual(['2024-01-15', '2024-02-15', '2024-03-15']);
		expect(new kk_date('2024-06-01 10:00:00').diff_range('2026-06-01 09:00:00', 'years')).toEqual(['2024-06-01', '2025-06-01', '2026-06-01']);
		// every entry keeps the start's time of day
		expect(new kk_date('2024-01-01 10:00:00').diff_range('2024-01-03 09:00:00', 'days', 'MM-DD HH:mm')).toEqual([
			'01-01 10:00',
			'01-02 10:00',
			'01-03 10:00',
		]);
	});

	test("a month-end step that lands after the end's date is not listed", () => {
		expect(new kk_date('2024-01-31').diff_range('2024-03-15', 'months')).toEqual(['2024-01-31', '2024-02-29']);
		expect(new kk_date('2024-02-29').diff_range('2025-02-27', 'years')).toEqual(['2024-02-29']);
	});

	test('time units still step by elapsed time up to the end instant', () => {
		expect(new kk_date('2024-01-01 10:30:00').diff_range('2024-01-01 12:15:00', 'hours', 'HH:mm')).toEqual(['10:30', '11:30']);
		expect(new kk_date('2024-01-01 10:30:00').diff_range('2024-01-01 12:30:00', 'hours', 'HH:mm')).toEqual(['10:30', '11:30', '12:30']);
	});

	// DST starts at midnight here, so the day begins at 01:00 and '<day>' reads as 01:00
	test.each([
		['America/Santiago', '2024-09-08', ['2024-09-08', '2024-09-09', '2024-09-10']],
		['America/Sao_Paulo', '2018-11-04', ['2018-11-04', '2018-11-05', '2018-11-06']],
		['Asia/Beirut', '2024-03-31', ['2024-03-31', '2024-04-01', '2024-04-02']],
	])('%s: a range starting on the day without a midnight (%s) lists every date', (zone, day, expected) => {
		kk_date.config({ timezone: zone });
		expect(new kk_date(day).format('HH:mm')).toBe('01:00');
		expect(new kk_date(day).diff_range(expected[2], 'days')).toEqual(expected);
	});

	test('Pacific/Apia: the skipped 2011-12-30 is not listed and 2011-12-31 appears once', () => {
		kk_date.config({ timezone: 'Pacific/Apia' });
		expect(new kk_date('2011-12-29').diff_range('2012-01-01', 'days')).toEqual(['2011-12-29', '2011-12-31', '2012-01-01']);
		expect(new kk_date('2011-12-28').diff_range('2011-12-31', 'days')).toEqual(['2011-12-28', '2011-12-29', '2011-12-31']);
		expect(new kk_date('2011-12-29 12:00:00').diff_range('2012-01-01 08:00:00', 'days', 'MM-DD HH:mm')).toEqual([
			'12-29 12:00',
			'12-31 12:00',
			'01-01 12:00',
		]);
		// a week or month step on the skipped date keeps add()'s next date, so that period is still listed
		expect(new kk_date('2011-12-23').diff_range('2012-01-06', 'weeks')).toEqual(['2011-12-23', '2011-12-31', '2012-01-06']);
		expect(new kk_date('2011-11-30').diff_range('2012-01-30', 'months')).toEqual(['2011-11-30', '2011-12-31', '2012-01-30']);
	});

	test.each([
		['Pacific/Kiritimati', '1994-12-30', '1995-01-01', ['1994-12-30', '1995-01-01']],
		['Pacific/Kwajalein', '1993-08-20', '1993-08-22', ['1993-08-20', '1993-08-22']],
	])('%s: a skipped date is not listed', (zone, start, end, expected) => {
		kk_date.config({ timezone: zone });
		expect(new kk_date(start).diff_range(end, 'days')).toEqual(expected);
	});

	// America/Nuuk skips 23:00-24:00 on 2024-03-30: add() moves 23:30 forward into the next date, so
	// the entry for that date is read with the offset after the gap instead (22:30, Temporal's
	// 'earlier' disambiguation) and every date is listed once (date-fns eachDayOfInterval agrees).
	test('America/Nuuk: a time of day the gap pushes into the next date stays on its own date', () => {
		kk_date.config({ timezone: 'America/Nuuk' });
		const F = 'YYYY-MM-DD HH:mm';
		expect(new kk_date('2024-03-29 23:30:00').add(1, 'days').format(F)).toBe('2024-03-31 00:30');
		expect(new kk_date('2024-03-29 23:30:00').diff_range('2024-04-01', 'days')).toEqual(['2024-03-29', '2024-03-30', '2024-03-31', '2024-04-01']);
		expect(new kk_date('2024-03-29 23:30:00').diff_range('2024-04-01', 'days', F)).toEqual([
			'2024-03-29 23:30',
			'2024-03-30 22:30',
			'2024-03-31 23:30',
			'2024-04-01 23:30',
		]);
		expect(new kk_date('2024-03-23 23:30:00').diff_range('2024-04-06', 'weeks', F)).toEqual([
			'2024-03-23 23:30',
			'2024-03-30 22:30',
			'2024-04-06 23:30',
		]);
		expect(new kk_date('2024-01-30 23:30:00').diff_range('2024-04-30', 'months', F)).toEqual([
			'2024-01-30 23:30',
			'2024-02-29 23:30',
			'2024-03-30 22:30',
			'2024-04-30 23:30',
		]);
	});

	test('the system-timezone fast path gives the same lists', () => {
		expect(runInZone('America/Santiago', "return new kk_date('2024-09-08').diff_range('2024-09-10', 'days');")).toEqual([
			'2024-09-08',
			'2024-09-09',
			'2024-09-10',
		]);
		expect(runInZone('Pacific/Apia', "return new kk_date('2011-12-29').diff_range('2012-01-01', 'days');")).toEqual([
			'2011-12-29',
			'2011-12-31',
			'2012-01-01',
		]);
		expect(runInZone('Europe/Istanbul', "return new kk_date('2024-01-15 10:00:00').diff_range('2024-03-15 09:00:00', 'months');")).toEqual([
			'2024-01-15',
			'2024-02-15',
			'2024-03-15',
		]);
		expect(runInZone('America/Nuuk', "return new kk_date('2024-03-29 23:30:00').diff_range('2024-04-01', 'days', 'YYYY-MM-DD HH:mm');")).toEqual([
			'2024-03-29 23:30',
			'2024-03-30 22:30',
			'2024-03-31 23:30',
			'2024-04-01 23:30',
		]);
	});

	// The system-zone path counts days with its own civil-date arithmetic: month ends on both sides of
	// 1 March (where the civil year starts), in leap and century years, before and after 1970 and 2000.
	test.each([
		'1899-11-30',
		'1900-01-31',
		'1903-12-31',
		'1969-10-31',
		'1995-01-31',
		'1999-12-31',
		'2000-01-31',
		'2023-10-31',
		'2099-12-31',
	])('system-timezone months, quarters and years from %s (moment as the reference)', (start) => {
		kk_date.config({ timezone: SYSTEM_TIMEZONE });
		for (const [unit, steps] of [
			['months', 27],
			['quarters', 19],
			['years', 9],
		]) {
			const expected = [];
			for (let n = 0; n <= steps; n++) {
				expected.push(moment(start).add(n, unit).format('YYYY-MM-DD'));
			}
			expect(new kk_date(start).diff_range(expected[steps], unit)).toEqual(expected);
		}
	});

	// Luxon as the reference (DateTime.plus keeps the wall clock and the offset side, clamps month ends
	// and moves a gap forward; an entry the gap pushes into the next date is read with the offset after
	// the gap), over random ranges around DST gaps and overlaps, midnight transitions, the gap at 23:00
	// in Nuuk and the skipped Apia day. In CI the suite also runs with TZ set to several of these zones
	// (system-zone fast path). An offline fuzz against Temporal covered every IANA zone.
	test.each([
		'America/Santiago',
		'Asia/Beirut',
		'Pacific/Apia',
		'America/Nuuk',
		'America/New_York',
		'Australia/Lord_Howe',
		'Europe/Istanbul',
	])('%s: random ranges match the Luxon reference', (zone) => {
		kk_date.config({ timezone: zone });
		const anchors = [
			'2024-09-08',
			'2018-11-04',
			'2024-03-31',
			'2011-12-30',
			'2024-03-10',
			'2024-11-03',
			'2024-04-06',
			'2024-02-29',
			'2024-01-31',
			'2024-03-30',
		];
		const spans = { days: 45, weeks: 200, months: 900, quarters: 1800, years: 3000 };
		let seed = 20261019;
		const random = () => {
			seed = (seed * 1664525 + 1013904223) >>> 0;
			return seed / 4294967296;
		};
		const pick = (list) => list[Math.floor(random() * list.length)];
		const text = (base, days) => {
			const date = DateTime.fromISO(base, { zone: 'UTC' }).plus({ days }).toFormat('yyyy-MM-dd');
			// (one in three in the last hour of the day, for the gap in Nuuk)
			const second = random() < 0.33 ? 82800 + Math.floor(random() * 3600) : Math.floor(random() * 86400);
			return random() < 0.5 ? date : `${date} ${DateTime.fromMillis(second * 1000, { zone: 'UTC' }).toFormat('HH:mm:ss')}`;
		};
		const LUXON_FORMAT = 'yyyy-MM-dd HH:mm:ss ZZ';
		const luxonRange = (start, end, unit) => {
			const parse = (value) => DateTime.fromFormat(value, value.length > 10 ? 'yyyy-MM-dd HH:mm:ss' : 'yyyy-MM-dd', { zone });
			const first = parse(start);
			const lastDate = parse(end).toISODate();
			const firstDate = DateTime.fromObject({ year: first.year, month: first.month, day: first.day }, { zone: 'UTC' });
			const out = [first.toFormat(LUXON_FORMAT)];
			for (let n = 1; ; n++) {
				const date = firstDate.plus({ [unit]: n }).toISODate();
				if (date > lastDate) return out;
				let step = first.plus({ [unit]: n });
				if (step.toISODate() !== date) {
					const earlier = DateTime.fromMillis(Date.parse(`${date}T${first.toFormat('HH:mm:ss.SSS')}Z`) - step.offset * 60000, { zone });
					if (earlier.toISODate() === date) {
						step = earlier;
					} else if (unit === 'days') {
						continue;
					}
				}
				out.push(step.toFormat(LUXON_FORMAT));
			}
		};
		for (let index = 0; index < 300; index++) {
			const unit = pick(['days', 'weeks', 'months', 'quarters', 'years']);
			const base = pick(anchors);
			const start = text(base, Math.floor(random() * 9) - 4);
			const end = text(base, Math.floor(random() * spans[unit]) - 3);
			expect([start, end, unit, new kk_date(start).diff_range(end, unit, 'YYYY-MM-DD HH:mm:ss Z')]).toEqual([
				start,
				end,
				unit,
				luxonRange(start, end, unit),
			]);
		}
	});
});

describe('isBetween() with a unit compares calendar periods', () => {
	beforeEach(() => {
		kk_date.config({ timezone: 'Europe/Istanbul', weekStartDay: 0 });
	});

	test.each([
		['2024-02-29', '2024-03-01', '2024-03-31', 'months', false],
		['2024-03-31', '2024-04-01', '2024-04-30', 'months', false],
		['2024-03-15', '2024-03-31', '2024-04-30', 'months', true],
		['2023-12-31', '2024-01-01', '2024-12-31', 'years', false],
		['2024-12-25', '2024-01-01', '2024-06-01', 'years', true],
		['2024-01-14 23:00:00', '2024-01-15 00:00:00', '2024-01-15 23:59:59', 'days', false],
		['2024-01-15 02:00:00', '2024-01-15 04:00:00', '2024-01-15 23:00:00', 'days', true],
		['2024-01-13 10:00:00', '2024-01-14 00:00:00', '2024-01-20 00:00:00', 'weeks', false],
		['2024-01-20 23:00:00', '2024-01-14 00:00:00', '2024-01-14 00:00:00', 'weeks', true],
	])('%s in [%s, %s] by %s -> %s', (date, start, end, unit, expected) => {
		expect(new kk_date(date).isBetween(start, end, unit)).toBe(expected);
	});

	test('hours follow the local clock in half-hour zones', () => {
		kk_date.config({ timezone: 'Asia/Kolkata' });
		// 10:15 and 10:45 local are the same hour, although they fall in different UTC hours
		expect(new kk_date('2024-01-15 10:15:00').isBetween('2024-01-15 10:45:00', '2024-01-15 10:50:00', 'hours')).toBe(true);
		expect(new kk_date('2024-01-15 09:59:00').isBetween('2024-01-15 10:45:00', '2024-01-15 10:50:00', 'hours')).toBe(false);
	});

	test('an invalid instance throws like the other comparisons', () => {
		const invalid = new kk_date('2024-01-01');
		invalid.getDate().setTime(Number.NaN); // set() rejects NaN since 5.2.0
		expect(() => invalid.isBetween('2024-01-01', '2024-12-31')).toThrow('Invalid Date');
		expect(() => invalid.isBetween('2024-01-01', '2024-12-31', 'days')).toThrow('Invalid Date');
		for (const method of ['isBefore', 'isSameOrBefore', 'isSame', 'isSameOrAfter', 'isAfter']) {
			expect(() => invalid[method]('2024-01-01', 'days')).toThrow('Invalid Date');
		}
	});
});

describe('add() amounts', () => {
	beforeEach(() => {
		kk_date.config({ timezone: 'UTC' });
	});

	test('elapsed units take fractions exactly', () => {
		expect(new kk_date('2024-01-15 10:00:00').add(1.5, 'hours').format('HH:mm')).toBe('11:30');
		expect(new kk_date('2024-01-15 10:00:00').add(2.5, 'minutes').format('HH:mm:ss')).toBe('10:02:30');
		expect(new kk_date('2024-01-15 10:00:00').add(0.25, 'seconds').format('ss.SSS')).toBe('00.250');
		expect(new kk_date('2024-01-15 10:00:00').add(-1.5, 'hours').format('HH:mm')).toBe('08:30');
	});

	// 1.15 * 3600000 is 4139999.9999999995 for the processor. The sum of a date of today has no place for such a small part, but that of
	// 1 January 1970 has, and lost a millisecond: 01:08. The expected values are calculated with whole numbers.
	test('also next to 1 January 1970, where they are exact to the last digit', () => {
		const units = { hours: 3600000, minutes: 60000, seconds: 1000 };
		const wrong = [];
		for (const [unit, length] of Object.entries(units)) {
			for (let hundredths = 1; hundredths <= 6000; hundredths++) {
				const expected = (hundredths * length) / 100; // (a whole number)
				for (const sign of [1, -1]) {
					for (const base of [0, 3600000, Date.UTC(2024, 0, 15, 10)]) {
						const result = new kk_date(new Date(base)).add((sign * hundredths) / 100, unit).getTime();
						if (result !== base + sign * expected) {
							wrong.push(`${base} ${(sign * hundredths) / 100} ${unit}: ${result - base}`);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect([1.15, 0.29, 2.05, 4.6, 8.2].map((hours) => new kk_date(0).add(hours, 'hours').format('HH:mm'))).toEqual([
			'01:09',
			'00:17',
			'02:03',
			'04:36',
			'08:12',
		]);
	});

	test('calendar units round half away from zero like moment (weeks/years via days/months)', () => {
		expect(new kk_date('2024-01-15').add(1.5, 'days').format('YYYY-MM-DD')).toBe('2024-01-17');
		expect(new kk_date('2024-01-15').add(0.4, 'days').format('YYYY-MM-DD')).toBe('2024-01-15');
		expect(new kk_date('2024-01-15').add(-1.5, 'days').format('YYYY-MM-DD')).toBe('2024-01-13');
		expect(new kk_date('2024-01-15').add(1.5, 'months').format('YYYY-MM-DD')).toBe('2024-03-15');
		expect(new kk_date('2024-01-15').add(1.5, 'weeks').format('YYYY-MM-DD')).toBe('2024-01-26');
		expect(new kk_date('2024-01-15').add(1.5, 'years').format('YYYY-MM-DD')).toBe('2025-07-15');
	});

	test('hours across DST are absolute (moment): +24h on the spring-forward day ends an hour later on the clock', () => {
		kk_date.config({ timezone: 'America/New_York' });
		expect(new kk_date('2024-03-09 12:00:00').add(24, 'hours').format('YYYY-MM-DD HH:mm')).toBe('2024-03-10 13:00');
		expect(new kk_date('2024-03-09 12:00:00').add(1, 'days').format('YYYY-MM-DD HH:mm')).toBe('2024-03-10 12:00');
	});

	test('a duration object adds its exact length', () => {
		expect(new kk_date('2024-01-15 10:00:00').add(kk_date.duration(90, 'minutes')).format('HH:mm')).toBe('11:30');
	});

	test('invalid amounts throw', () => {
		expect(() => new kk_date('2024-01-15').add(Number.NaN, 'days')).toThrow('Invalid amount for add: NaN');
		expect(() => new kk_date('2024-01-15').add('1', 'days')).toThrow('Invalid amount for add: 1 (string)');
		expect(() => new kk_date('2024-01-15').add(1, 'decades')).toThrow('Invalid unit for add: decades');
	});
});

describe('set() clamps the day like moment', () => {
	beforeEach(() => {
		kk_date.config({ timezone: 'UTC' });
	});
	test.each([
		['2024-01-31', 'months', 1, '2024-02-29'],
		['2023-01-31', 'months', 1, '2023-02-28'],
		['2024-03-31', 'months', 3, '2024-04-30'],
		['2024-02-29', 'years', 2025, '2025-02-28'],
		['2024-01-31', 'months', 12, '2025-01-31'],
		['2024-04-15', 'days', 31, '2024-05-01'],
	])('%s set(%s, %s) -> %s', (date, unit, value, expected) => {
		expect(new kk_date(date).set(unit, value).format('YYYY-MM-DD')).toBe(expected);
	});
});

describe('fromNow() rounds like moment', () => {
	const NOW = Date.UTC(2026, 9, 19, 12, 0, 0);
	beforeEach(() => {
		jest.useFakeTimers({ now: NOW });
		kk_date.config({ timezone: 'UTC' });
	});
	afterEach(() => {
		jest.useRealTimers();
	});
	test.each([
		[-90 * 1000, '2 minutes ago'],
		[-89 * 1000, '1 minute ago'],
		[90 * 1000, 'in 2 minutes'],
		[-36 * 3600000, '2 days ago'],
		[36 * 3600000, 'in 2 days'],
		[-45.48 * 86400000, '2 months ago'],
		[46 * 86400000, 'in 1 month'], // moment's "in a month"; it is 4 December, and next month is November
		[319.5 * 86400000, 'next year'],
		[547.5 * 86400000, 'in 2 years'],
		[-10 * 1000, '10 seconds ago'],
		[0, 'now'],
	])('%s ms -> %s', (offset, expected) => {
		expect(new kk_date(NOW + offset).fromNow()).toBe(expected);
	});
});

describe('valueOfLocal() does not depend on when it is called', () => {
	afterEach(() => {
		jest.useRealTimers();
		kk_date.config({ timezone: SYSTEM_TIMEZONE });
	});
	test('same instance in January and in July', () => {
		kk_date.config({ timezone: 'America/New_York' });
		const a = new kk_date('2024-01-15T12:00:00Z');
		jest.useFakeTimers({ now: Date.UTC(2025, 0, 15) });
		const january = a.valueOfLocal();
		jest.setSystemTime(Date.UTC(2025, 6, 15));
		expect(a.valueOfLocal()).toBe(january);
	});
	test('equals valueOf() while the global timezone is the system timezone', () => {
		kk_date.config({ timezone: SYSTEM_TIMEZONE });
		const a = new kk_date('2024-07-15T12:00:00Z');
		expect(a.valueOfLocal()).toBe(a.valueOf());
	});
	test('and also inside a repeated hour, where the wall clock alone is ambiguous', () => {
		// 2024-11-03 01:30 happens twice in New York: 05:30Z (EDT) and 06:30Z (EST)
		expect(
			runInZone('America/New_York', "return ['2024-11-03T05:30:00Z', '2024-11-03T06:30:00Z'].map((s) => new kk_date(s).valueOfLocal());"),
		).toEqual([Date.UTC(2024, 10, 3, 5, 30), Date.UTC(2024, 10, 3, 6, 30)]);
	});
	test('moves the instant by the difference of the two offsets otherwise', () => {
		// 12:00Z is 15:00 in Istanbul (UTC+3); New York reads 15:00 (UTC-4 in July, UTC-5 in January) at 19:00Z / 20:00Z
		const body = "kk_date.setTimezone('America/New_York'); return new kk_date(new Date(MS)).valueOfLocal();";
		expect(runInZone('Europe/Istanbul', body.replace('MS', String(Date.UTC(2024, 6, 15, 12))))).toBe(Date.UTC(2024, 6, 15, 19));
		expect(runInZone('Europe/Istanbul', body.replace('MS', String(Date.UTC(2024, 0, 15, 12))))).toBe(Date.UTC(2024, 0, 15, 20));
	});
});

describe('hour periods never straddle an offset change', () => {
	const F = 'YYYY-MM-DD HH:mm:ss.SSS Z';
	test.each([
		// 1-hour fall-back: each repeated 01:xx block is its own hour (moment)
		['America/New_York', '2024-11-03T05:30:00Z', '2024-11-03 01:00:00.000 -04:00', '2024-11-03 01:59:59.999 -04:00'],
		['America/New_York', '2024-11-03T06:30:00Z', '2024-11-03 01:00:00.000 -05:00', '2024-11-03 01:59:59.999 -05:00'],
		// 30-minute fall-back (Lord Howe): the repeated half hour is its own period
		['Australia/Lord_Howe', '1990-03-03T15:00:00Z', '1990-03-04 01:30:00.000 +10:30', '1990-03-04 01:59:59.999 +10:30'],
		['Australia/Lord_Howe', '1990-03-03T14:40:00Z', '1990-03-04 01:00:00.000 +11:00', '1990-03-04 01:59:59.999 +11:00'],
		// 45-minute offsets (Chatham): the hour ends at the transition
		['Pacific/Chatham', '1990-03-17T13:30:00Z', '1990-03-18 03:00:00.000 +13:45', '1990-03-18 03:44:59.999 +13:45'],
		// a transition at 00:01 (St. John's 1987): the hour starts at the jump
		['America/St_Johns', '1987-04-05T03:35:13Z', '1987-04-05 01:01:00.000 -02:30', '1987-04-05 01:59:59.999 -02:30'],
		['Asia/Kolkata', '2024-01-15T05:10:00Z', '2024-01-15 10:00:00.000 +05:30', '2024-01-15 10:59:59.999 +05:30'],
	])('%s %s', (zone, instant, start, end) => {
		const x = new kk_date(instant).tz(zone);
		const s = new kk_date(instant).tz(zone).startOf('hours');
		const e = new kk_date(instant).tz(zone).endOf('hours');
		expect(s.format(F)).toBe(start);
		expect(e.format(F)).toBe(end);
		expect(s.getTime()).toBeLessThanOrEqual(x.getTime());
		expect(e.getTime()).toBeGreaterThanOrEqual(x.getTime());
	});
});

describe('historical local mean time (offsets with seconds)', () => {
	afterEach(() => {
		kk_date.config({ timezone: SYSTEM_TIMEZONE });
	});
	test('arithmetic and display agree (Istanbul 1869: +01:55:52)', () => {
		const viaTz = new kk_date('2000-05-21T02:19:18.977Z').tz('Europe/Istanbul').add(-131, 'years');
		expect(viaTz.format('YYYY-MM-DD HH:mm:ss.SSS Z')).toBe('1869-05-21 05:19:18.977 +01:55');
		kk_date.config({ timezone: 'Europe/Istanbul' });
		const viaGlobal = new kk_date('2000-05-21T02:19:18.977Z').add(-131, 'years');
		expect(viaGlobal.format('YYYY-MM-DD HH:mm:ss.SSS Z')).toBe('1869-05-21 05:19:18.977 +01:55');
		expect(kk_date.getTimezoneOffset('Europe/Istanbul', new Date(Date.UTC(1869, 4, 21, 3, 23)))).toBe((1 * 3600 + 55 * 60 + 52) * 1000);
	});
});

describe("the unit 'milliseconds' (moment)", () => {
	const START = Date.UTC(2024, 2, 10, 6, 59, 59, 999); // the last millisecond before summer time in New York

	test('add() and diff()', () => {
		for (const amount of [1, -1, 0, 1500, -86400000, 90000000, 2.5, -2.5]) {
			for (const zone of ['America/New_York', 'UTC']) {
				const expected = moment.tz(START, zone).add(amount, 'milliseconds');
				const date = new kk_date(START).tz(zone).add(amount, 'milliseconds');
				expect(`${amount} ${date.getTime()}`).toBe(`${amount} ${expected.valueOf()}`);
				expect(new kk_date(START).tz(zone).diff(date, 'milliseconds')).toBe(expected.diff(moment(START), 'milliseconds'));
			}
		}
		expect(new kk_date(START).add(1, 'milliseconds').tz('America/New_York').format('HH:mm:ss.SSS')).toBe('03:00:00.000');
		expect(new kk_date(START).diff(START + 1, 'milliseconds', true)).toBe(1);
	});

	test('diff_range()', () => {
		expect(new kk_date(START).tz('UTC').diff_range(START + 2, 'milliseconds', 'ss.SSS')).toEqual(['59.999', '00.000', '00.001']);
	});

	test('a result beyond the range of Date throws', () => {
		const date = new kk_date(new Date(8.64e15));
		expect(() => date.add(1, 'milliseconds')).toThrow('Invalid Date');
		expect(date.getTime()).toBe(8.64e15);
	});
});

// 10 March 2024 has no 02:30 in New York: a month after 10 February 02:30 is 03:30, as for Luxon
test('a month that ends at a time the clocks skip is over when they show the time behind the gap', () => {
	for (const [timezone, start, before, behind] of [
		['America/New_York', '2024-02-10 02:30', '2024-03-10 03:29:59.999', '2024-03-10 03:30'],
		['America/New_York', '2023-03-10 02:00', '2024-03-10 01:59:59.999', '2024-03-10 03:00'],
		['Europe/Berlin', '2023-12-31 02:15', '2024-03-31 03:14', '2024-03-31 03:15'],
	]) {
		const months = (end) => new kk_date(start, { timezone }).tz(timezone).diff(new kk_date(end, { timezone }), 'months');
		const luxon = (end) => {
			const [from, to] = [start, end].map((text) => DateTime.fromSQL(text, { zone: timezone }));
			return Math.floor(to.diff(from, 'months').months);
		};
		expect([start, months(before), months(behind)]).toEqual([start, luxon(before), luxon(behind)]);
		expect([start, months(behind) - months(before)]).toEqual([start, 1]);
	}
});

// 02:20 on 10 March 2024 does not exist in New York, and is 03:20 there: at 03:00, the month since 10 February is not over. moment says it is
test('a difference in months to the hours behind a skipped one is that of Temporal, and not of moment', () => {
	const wrong = [];
	let count = 0;
	let others = 0;
	for (const [zone, day] of [
		['America/New_York', '2024-03-10'],
		['Europe/Berlin', '2024-03-31'],
		['Africa/Cairo', '2024-04-26'],
		['Australia/Lord_Howe', '2024-10-06'],
	]) {
		const midnight = Temporal.PlainDate.from(day).toZonedDateTime(zone);
		for (const months of [1, 2, 7, 12]) {
			const date = Temporal.PlainDate.from(day).subtract({ months });
			if (date.day !== Temporal.PlainDate.from(day).day) {
				continue; // (31 March minus a month is 29 February)
			}
			for (const time of ['00:20', '01:20', '02:20', '02:40', '03:20']) {
				const from = date.toZonedDateTime({ timeZone: zone, plainTime: time });
				for (let minutes = 0; minutes <= 300; minutes += 10) {
					const to = midnight.add({ minutes });
					const [a, b] = [from, to].map(({ epochMilliseconds }) => epochMilliseconds);
					const results = [new kk_date(a).tz(zone).diff(new kk_date(b), 'months'), new kk_date(b).tz(zone).diff(new kk_date(a), 'months')];
					const expected = [from.until(to, { largestUnit: 'months' }).months, to.until(from, { largestUnit: 'months' }).months];
					count++;
					others += -moment.tz(a, zone).diff(moment.tz(b, zone), 'months') === expected[0] ? 0 : 1;
					if (results.join() !== expected.join()) {
						wrong.push([from.toString(), to.toString(), results, expected]);
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(count).toBeGreaterThan(2200);
	expect(others).toBeGreaterThan(0);
});

// From 1 February 2023, 05:00, to 29 February 2024, 05:00, in Tokyo it is 31 January and 28 February in UTC. The system can be in one of these
// timezones, or in none
test('diff() in months and years reads the days of the month in the timezone of the instance', () => {
	const HOUR = 3600000;
	const wrong = [];
	let otherDays = 0;
	for (const zone of ['Asia/Tokyo', 'America/Los_Angeles', 'Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
		for (let start = Date.UTC(2023, 0, 30); start < Date.UTC(2023, 1, 2); start += 5 * HOUR) {
			for (let end = Date.UTC(2024, 1, 28); end < Date.UTC(2024, 2, 2); end += 5 * HOUR) {
				for (const unit of ['months', 'years']) {
					const [from, to] = [moment.tz(start, zone), moment.tz(end, zone)];
					const expected = -from.diff(to, unit, true); // (the sign of moment is the opposite one)
					const result = new kk_date(start).tz(zone).diff(end, unit, true);
					otherDays += from.date() === new Date(start).getUTCDate() ? 0 : 1;
					if (Math.abs(result - expected) > 1e-10) {
						wrong.push([zone, from.format(), to.format(), unit, result, expected]);
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(otherDays).toBeGreaterThan(810);
});

// From 1 October 01:31 to 1 November 01:30 in New York it was a month when 01:30 was the second one of that night: more time had passed than to
// the first 01:31, which counted as the end of the month. (The other way around it was a month short)
test('months and years to a time that occurs twice are those of the calendar, before its end and behind it', () => {
	const wrong = [];
	const counts = { all: 0, isWhole: 0, isShorter: 0 };
	for (const [zone, change] of [
		['America/New_York', '2026-11-01T06:00:00Z'],
		['Europe/Berlin', '2024-10-27T01:00:00Z'],
		['America/Havana', '2024-11-03T05:00:00Z'],
		['Atlantic/Azores', '2026-10-25T01:00:00Z'],
		['Australia/Lord_Howe', '2024-04-06T15:00:00Z'],
	]) {
		kk_date.config({ timezone: zone });
		const [before, behind] = [-1, 0].map((ms) => moment.tz(Date.parse(change) + ms, zone).utcOffset());
		expect([zone, before > behind]).toEqual([zone, true]); // (the clocks go back)
		// 5, 10 and 15 minutes before they do, and behind it
		for (const minutes of [-15, -10, -5, 5, 10, 15]) {
			const end = moment.tz(Date.parse(change) + minutes * 60000, zone);
			const wallOfEnd = Temporal.PlainDateTime.from(end.format('YYYY-MM-DDTHH:mm:ss'));
			for (const months of [1, 2, 5, 11, 12, 13, 24, 36]) {
				for (const difference of [-1, 0, 1]) {
					const wallOfStart = wallOfEnd.subtract({ months }).add({ minutes: difference });
					const start = moment.tz(wallOfStart.toString(), zone);
					if (start.format('YYYY-MM-DDTHH:mm:ss') !== wallOfStart.toString({ smallestUnit: 'second' })) {
						continue; // (skipped by the clocks on that day)
					}
					const from = new kk_date(start.valueOf());
					const to = new kk_date(end.valueOf());
					const results = [from.diff(to, 'months'), to.diff(from, 'months'), from.diff(to, 'years')];
					const whole = wallOfStart.until(wallOfEnd, { largestUnit: 'months' }).months;
					const { years } = wallOfStart.until(wallOfEnd, { largestUnit: 'years' });
					counts.all++;
					counts[whole === months ? 'isWhole' : 'isShorter']++;
					if (results.join() !== [whole, whole === 0 ? 0 : -whole, years].join()) {
						wrong.push([zone, start.format(), end.format(), results, [whole, years]]);
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(counts.isShorter).toBeGreaterThan(200);
	expect(counts.isWhole).toBeGreaterThan(400);
	kk_date.config({ timezone: 'America/New_York' });
	expect(new kk_date('2026-10-01 01:31').diff('2026-11-01T06:30:00Z', 'months')).toBe(0);
	expect(new kk_date('2026-10-01 01:30').diff('2026-11-01T06:30:00Z', 'months')).toBe(1);
});

// (the same for months and years: see above)
test('quarters count to a day with two midnights, and to an hour that occurs twice, like to every other one', () => {
	const HOUR = 3600000;
	const wrong = [];
	for (const [zone, end] of [
		['Atlantic/Azores', '2026-10-25'],
		['America/Havana', '2024-11-03'],
		['Asia/Gaza', '2017-10-28'],
	]) {
		kk_date.config({ timezone: zone });
		const to = new kk_date(end);
		const midnights = [to.getTime(), to.getTime() + HOUR].map((ms) => moment.tz(ms, zone).format('YYYY-MM-DD HH:mm'));
		expect(midnights).toEqual([`${end} 00:00`, `${end} 00:00`]);
		for (let quarters = 1; quarters <= 8; quarters++) {
			const start = Temporal.PlainDate.from(end).subtract({ months: 3 * quarters });
			const from = new kk_date(start.toString());
			const results = [from.diff(to, 'quarters'), from.diff(to, 'quarters', true), to.diff(from, 'quarters')];
			if (results.join() !== [quarters, quarters, -quarters].join()) {
				wrong.push([zone, start.toString(), results]);
			}
		}
	}
	expect(wrong).toEqual([]);
	kk_date.config({ timezone: 'America/New_York' });
	expect(new kk_date('2026-08-01 01:30').diff('2026-11-01 01:30', 'quarters')).toBe(1);
	expect(new kk_date('2026-08-01 01:31').diff('2026-11-01 01:30', 'quarters')).toBe(0);
});

// The five timezones that have skipped a date since 1990, on their way to the other side of the date line
describe('diff_range() lists the dates a timezone has had, and each once', () => {
	afterEach(() => {
		kk_date.config({ timezone: SYSTEM_TIMEZONE });
	});

	test.each([
		['Pacific/Apia', '2011-12-30'],
		['Pacific/Fakaofo', '2011-12-30'],
		['Pacific/Kiritimati', '1994-12-31'],
		['Pacific/Enderbury', '1994-12-31'],
		['Pacific/Kwajalein', '1993-08-21'],
	])('%s has had no %s', (zone, skipped) => {
		const days = Array.from({ length: 9 }, (_, i) =>
			DateTime.fromISO(skipped, { zone: 'UTC' })
				.plus({ days: i - 4 })
				.toISODate(),
		);
		const [first, last] = [days[0], days[8]];
		// (noon of a date that does not exist is one of another date for Luxon)
		const expected = days.filter((day) => DateTime.fromISO(`${day}T12:00`, { zone }).toISODate() === day);
		expect(expected).toEqual(days.filter((day) => day !== skipped));
		kk_date.config({ timezone: zone });
		expect(new kk_date(first).diff_range(last, 'days')).toEqual(expected);
		expect(new kk_date(`${first} 18:00`).diff_range(`${last} 09:00`, 'days')).toEqual(expected);
		// in the timezone of the instance, too
		kk_date.config({ timezone: SYSTEM_TIMEZONE });
		const start = new kk_date(DateTime.fromISO(first, { zone }).toMillis()).tz(zone);
		expect(start.diff_range(DateTime.fromISO(`${last}T09:00`, { zone }).toMillis(), 'days')).toEqual(expected);
	});
});

// The last date is the one the end has in the timezone of the instance, whatever date it is then in UTC and in the timezone of the system
test('diff_range() ends on the date the end has in the timezone of the instance', () => {
	const HOUR = 3600000;
	const wrong = [];
	let others = 0;
	for (const zone of ['Pacific/Kiritimati', 'Asia/Tokyo', 'America/New_York', 'Pacific/Pago_Pago']) {
		for (let start = Date.UTC(2024, 0, 15); start < Date.UTC(2024, 0, 16); start += 5 * HOUR) {
			for (let end = start; end < start + 72 * HOUR; end += 5 * HOUR) {
				const [from, to] = [DateTime.fromMillis(start, { zone }), DateTime.fromMillis(end, { zone })];
				const expected = [];
				for (let day = from.startOf('day'); day <= to; day = day.plus({ days: 1 })) {
					expected.push(day.toISODate());
				}
				const result = new kk_date(start).tz(zone).diff_range(end, 'days');
				others += to.toISODate() === new Date(end).toISOString().slice(0, 10) ? 0 : 1;
				if (result.join() !== expected.join()) {
					wrong.push([zone, from.toISO(), to.toISO(), result]);
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(others).toBeGreaterThan(100);
});
