const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const { DateTime } = require('luxon');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { implementations } = require('./helpers/temporal');
const { runInZone } = require('./helpers/run-in-zone');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const [, Temporal] = implementations.at(-1);

function reset() {
	kk_date.config({ timezone: 'UTC', locale: 'en', disambiguation: 'compatible' });
}
beforeEach(reset);
afterAll(() => {
	reset();
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
});

describe('add(duration) adds elapsed time, whatever the clocks do', () => {
	// noon in New York on the day before the clocks go forward (10 March 2024) and back (3 November 2024)
	test.each([
		['2024-03-09T12:00', 1, 'days', '2024-03-10 13:00'],
		['2024-03-09T12:00', 1, 'weeks', '2024-03-16 13:00'],
		['2024-11-02T12:00', 1, 'days', '2024-11-03 11:00'],
		['2024-03-09T12:00', 24 * 60, 'minutes', '2024-03-10 13:00'],
		['2024-01-31T12:00', 1, 'months', '2024-03-02 12:00'], // (31 days)
		['2024-07-01T12:00', 1, 'years', '2025-07-01 12:00'], // (365 days)
	])('%s and %d %s', (start, amount, unit, expected) => {
		const from = Temporal.PlainDateTime.from(start).toZonedDateTime('America/New_York');
		const milliseconds = amount * { minutes: 60000, days: 86400000, weeks: 7 * 86400000, months: 31 * 86400000, years: 365 * 86400000 }[unit];
		const end = from.add({ milliseconds });
		expect(end.toPlainDateTime().toString({ smallestUnit: 'minute' }).replace('T', ' ')).toBe(expected);

		const length = kk_date.duration(amount, unit);
		const date = new kk_date(start, { timezone: 'America/New_York' }).add(length);
		expect(date.format('YYYY-MM-DD HH:mm')).toBe(expected);
		expect(date.getTime()).toBe(end.epochMilliseconds);
		// the same amount and unit without a duration keeps the time of day
		if (unit === 'days' || unit === 'weeks') {
			expect(new kk_date(start, { timezone: 'America/New_York' }).add(amount, unit).format('HH:mm')).toBe('12:00');
		}
	});
});

test('duration() splits a length into all of its parts', () => {
	// years of 365 days, months of 31
	const parts = (time, unit) => {
		const { years, months, weeks, days, hours, minutes, seconds, milliseconds } = kk_date.duration(time, unit);
		return [years, months, weeks, days, hours, minutes, seconds, milliseconds];
	};
	expect(parts(5, 'seconds')).toEqual([0, 0, 0, 0, 0, 0, 5, 0]);
	expect(parts(90061, 'seconds')).toEqual([0, 0, 0, 1, 1, 1, 1, 0]);
	expect(parts((365 + 2 * 31 + 3 * 7 + 4) * 86400 + 5 * 3600 + 6 * 60 + 7, 'seconds')).toEqual([1, 2, 3, 4, 5, 6, 7, 0]);
	expect(parts(1530, 'minutes')).toEqual([0, 0, 0, 1, 1, 30, 0, 0]);
	expect(parts(59, 'minutes')).toEqual([0, 0, 0, 0, 0, 59, 0, 0]);
	expect(parts(23, 'hours')).toEqual([0, 0, 0, 0, 23, 0, 0, 0]);
	expect(parts(3, 'years')).toEqual([3, 0, 0, 0, 0, 0, 0, 0]);
});

describe('set() with a value out of range rolls over', () => {
	const ROWS = [
		['hours', 24],
		['hours', 25],
		['hours', 100],
		['hours', -1],
		['hours', -30],
		['minutes', 60],
		['minutes', 70],
		['minutes', 1500],
		['minutes', -1],
		['minutes', -61],
		['seconds', 60],
		['seconds', 70],
		['seconds', 90000],
		['seconds', -1],
		['seconds', -3601],
		['days', 0],
		['days', -1],
		['days', 32],
		['days', 400],
	];
	// months and years without a change of the clocks near the results: moment sets the same fields of a Date
	const STARTS = ['2024-07-23T10:20:30.400Z', '2024-01-31T23:59:59.999Z', '2023-12-31T00:00:00.000Z'];
	const expectedRows = (zone) =>
		STARTS.flatMap((start) =>
			ROWS.map(([unit, value]) => [
				start,
				unit,
				value,
				moment
					.tz(start, zone)
					.set({ [{ hours: 'hour', minutes: 'minute', seconds: 'second', days: 'date' }[unit]]: value })
					.toISOString(),
			]),
		);

	test.each(['Asia/Tokyo', 'America/New_York', 'UTC'])('in the timezone of the instance (%s)', (zone) => {
		const rows = expectedRows(zone);
		expect(rows.map(([start, unit, value]) => [start, unit, value, new kk_date(start).tz(zone).set(unit, value).toISOString()])).toEqual(rows);
	});

	test.each(['Asia/Tokyo', 'America/New_York'])('in the timezone of the system (%s)', (zone) => {
		const rows = expectedRows(zone);
		const actual = runInZone(
			zone,
			`return ${JSON.stringify(rows)}.map(([start, unit, value]) => [start, unit, value, new kk_date(start).set(unit, value).toISOString()]);`,
		);
		expect(actual).toEqual(rows);
	});

	test('by hand', () => {
		const date = () => new kk_date('2024-08-23 10:20:30').tz('Asia/Tokyo'); // 19:20:30 there
		const F = 'YYYY-MM-DD HH:mm:ss';
		expect(date().set('hours', 25).format(F)).toBe('2024-08-24 01:20:30');
		expect(date().set('hours', -1).format(F)).toBe('2024-08-22 23:20:30');
		expect(date().set('minutes', 70).format(F)).toBe('2024-08-23 20:10:30');
		expect(date().set('seconds', 70).format(F)).toBe('2024-08-23 19:21:10');
	});
});

describe('set() onto a repeated hour stays on the side of the change it came from', () => {
	// 01:30 occurs twice in New York on 3 November 2024: at 05:30 UTC in summer time and at 06:30 UTC in winter time
	const FIRST = '2024-11-03T05:30:00.000Z';
	const SECOND = '2024-11-03T06:30:00.000Z';
	const ROWS = [
		['2024-10-03T05:30:00Z', 'months', 10, FIRST],
		['2024-12-03T06:30:00Z', 'months', 10, SECOND],
		['2023-11-03T05:30:00Z', 'years', 2024, FIRST],
		['2025-11-03T06:30:00Z', 'years', 2024, SECOND],
		['2024-11-02T05:30:00Z', 'days', 3, FIRST],
		['2024-11-04T06:30:00Z', 'days', 3, SECOND],
		['2024-11-03T04:30:00Z', 'hours', 1, FIRST],
		['2024-11-03T15:30:00Z', 'hours', 1, SECOND],
		['2024-11-03T05:10:00Z', 'minutes', 30, FIRST],
		['2024-11-03T06:10:00Z', 'minutes', 30, SECOND],
		['2024-11-03T05:30:15Z', 'seconds', 0, FIRST],
		['2024-11-03T06:30:15Z', 'seconds', 0, SECOND],
	];
	const FIELDS = { years: 'year', months: 'month', days: 'day', hours: 'hour', minutes: 'minute', seconds: 'second' };

	test('in the timezone of the instance, like Luxon', () => {
		for (const [start, unit, value, expected] of ROWS) {
			const field = { [FIELDS[unit]]: unit === 'months' ? value + 1 : value };
			expect(DateTime.fromISO(start, { zone: 'America/New_York' }).set(field).toUTC().toISO()).toBe(expected);
			expect(`${start} ${unit} ${new kk_date(start).tz('America/New_York').set(unit, value).toISOString()}`).toBe(`${start} ${unit} ${expected}`);
		}
	});

	test('in the timezone of the system', () => {
		const actual = runInZone(
			'America/New_York',
			`return ${JSON.stringify(ROWS)}.map(([start, unit, value]) => [start, unit, value, new kk_date(start).set(unit, value).toISOString()]);`,
		);
		expect(actual).toEqual(ROWS);
	});

	// -0.5 is 0, not -1: the first hour of the day, the first minute of the hour, the day before the 1st. All of them occur twice here, and this is the
	// second one
	test('also when only the integer part of a negative number counts', () => {
		const NEGATIVE = [
			['America/Havana', '2024-11-03T10:20:00Z', 'hours', '2024-11-03T05:20:00.000Z'],
			['America/New_York', '2024-11-03T06:30:00Z', 'minutes', '2024-11-03T06:00:00.000Z'],
			['America/New_York', '2024-11-03T06:00:30Z', 'seconds', '2024-11-03T06:00:00.000Z'],
			['America/New_York', '2024-11-03T06:00:00.500Z', 'milliseconds', '2024-11-03T06:00:00.000Z'],
			['America/New_York', '2004-11-15T06:30:00Z', 'days', '2004-10-31T06:30:00.000Z'],
		];
		for (const [zone, start, unit, expected] of NEGATIVE) {
			const row = `${zone} ${unit} ${expected}`;
			expect(`${zone} ${unit} ${new kk_date(start).tz(zone).set(unit, -0.5).toISOString()}`).toBe(row);
			const inSystem = runInZone(zone, `return new kk_date(${JSON.stringify(start)}).set(${JSON.stringify(unit)}, -0.5).toISOString();`);
			expect(`${zone} ${unit} ${inSystem}`).toBe(row);
		}
	});
});

describe('diff_range() in units of time', () => {
	const HOUR = 3600000;

	test('keeps the timezone and the language of the instance for every entry', () => {
		// 23:00 on a Friday in Tokyo is still 14:00 UTC
		const start = Date.UTC(2024, 7, 23, 13);
		const TEMPLATE = 'dddd HH:mm Z';
		for (const [unit, step] of [
			['hours', HOUR],
			['minutes', 60000],
			['seconds', 1000],
			['milliseconds', 1],
		]) {
			const date = new kk_date(new Date(start)).tz('Asia/Tokyo').config({ locale: 'de' });
			const expected = [0, 1, 2, 3].map((n) =>
				moment
					.tz(start + n * step, 'Asia/Tokyo')
					.locale('de')
					.format(TEMPLATE),
			);
			expect(date.diff_range(new Date(start + 3 * step), unit, TEMPLATE)).toEqual(expected);
		}
		expect(
			new kk_date('2024-08-23T13:00:00Z').tz('Asia/Tokyo').config({ locale: 'tr' }).diff_range('2024-08-23T16:00:00Z', 'hours', 'dddd HH:mm'),
		).toEqual(['Cuma 22:00', 'Cuma 23:00', 'Cumartesi 00:00', 'Cumartesi 01:00']);
	});

	test('the week start of the instance, too', () => {
		const sunday = new kk_date('2024-08-25 00:00').config({ weekStartDay: 1 });
		expect(sunday.diff_range('2024-08-25 02:00', 'hours', 'e')).toEqual(['6', '6', '6']);
	});

	test('an end before the date gives this date only', () => {
		const date = new kk_date('2024-08-23 12:00:00');
		for (const unit of ['hours', 'minutes', 'seconds', 'milliseconds', 'days', 'weeks', 'months', 'years']) {
			expect(date.diff_range('2024-08-23 11:59:59', unit, 'YYYY-MM-DD HH:mm')).toEqual(['2024-08-23 12:00']);
		}
		for (const unit of ['hours', 'minutes']) {
			expect(date.diff_range('2024-08-23 09:00:00', unit, 'HH:mm')).toEqual(['12:00']);
			expect(date.diff_range('2024-08-23 12:00:00', unit, 'HH:mm')).toEqual(['12:00']);
		}
	});
});

describe('disambiguation is only for texts, not for calculations', () => {
	// London, 2026: 01:00-02:00 is skipped on 29 March and occurs twice on 25 October
	const ROWS = [
		['2026-10-24T00:30:00Z', (date) => date.add(1, 'days'), (date) => date.plus({ days: 1 })], // from summer time: the first 01:30
		['2026-10-26T01:30:00Z', (date) => date.add(-1, 'days'), (date) => date.minus({ days: 1 })], // from winter time: the second
		['2026-03-28T01:30:00Z', (date) => date.add(1, 'days'), (date) => date.plus({ days: 1 })], // skipped: 02:30
		['2026-09-25T00:30:00Z', (date) => date.add(1, 'months'), (date) => date.plus({ months: 1 })],
		['2025-10-25T00:30:00Z', (date) => date.add(1, 'years'), (date) => date.plus({ years: 1 })],
		['2026-10-20T00:30:00Z', (date) => date.set('days', 25), (date) => date.set({ day: 25 })],
		['2026-10-25T00:10:00Z', (date) => date.set('minutes', 45), (date) => date.set({ minute: 45 })],
		['2026-10-25T01:10:00Z', (date) => date.set('minutes', 45), (date) => date.set({ minute: 45 })],
		['2026-03-29T12:00:00Z', (date) => date.set('hours', 1), (date) => date.set({ hour: 1 })],
		['2026-10-25T12:00:00Z', (date) => date.startOf('days'), (date) => date.startOf('day')],
		['2026-10-25T01:10:00Z', (date) => date.startOf('hours'), (date) => date.startOf('hour')],
	];

	test.each(['compatible', 'earlier', 'later', 'reject'])('%s', (disambiguation) => {
		kk_date.config({ disambiguation });
		for (const [start, calculate, withLuxon] of ROWS) {
			const expected = withLuxon(DateTime.fromISO(start, { zone: 'Europe/London' }))
				.toUTC()
				.toISO();
			expect(`${start} ${calculate(new kk_date(start).tz('Europe/London')).toISOString()}`).toBe(`${start} ${expected}`);
		}
	});

	test('the choice is really made for a text', () => {
		kk_date.config({ disambiguation: 'later', timezone: 'Europe/London' });
		expect(new kk_date('2026-10-25 01:30').toISOString()).toBe('2026-10-25T01:30:00.000Z');
		kk_date.config({ disambiguation: 'earlier' });
		expect(new kk_date('2026-10-25 01:30').toISOString()).toBe('2026-10-25T00:30:00.000Z');
	});
});

test('fractions of a month next to the first instant of Date', () => {
	// The anchor a month before it is no Date. The calendar repeats every 400 years: 684 of them later it is 20 April 1779
	const cycles = 684 * 400 * 12;
	const first = moment.utc('1779-04-20');
	for (const [text, share] of [
		['2024-05-25', 5 / 31], // of the 31 days from 25 March to 25 April
		['2024-05-22', 2 / 31],
		['2024-02-20', 0],
	]) {
		const expected = -moment.utc(text).diff(first, 'months', true) - cycles;
		expect(Math.abs(expected) % 1).toBeCloseTo(share, 8);
		expect(new kk_date(text).diff(new Date(-8.64e15), 'months', true)).toBeCloseTo(expected, 6);
		expect(new kk_date(text).diff(new Date(-8.64e15), 'years', true)).toBeCloseTo(expected / 12, 6);
	}
});

// 1:30 on 3 November 2024 occurs twice in New York. The month in between is counted to the one with the offset of the date it is counted from
test('a difference in months to an hour that is repeated, in another timezone than that of the system', () => {
	for (const [from, to] of [
		['2024-12-03T06:30:00Z', '2024-11-03T06:30:00Z'],
		['2024-12-03T06:30:00Z', '2024-11-03T05:30:00Z'],
		['2024-10-03T05:30:00Z', '2024-11-03T05:30:00Z'],
		['2024-10-03T05:30:00Z', '2024-11-03T06:30:00Z'],
	]) {
		const expected = -moment.tz(from, 'America/New_York').diff(moment.tz(to, 'America/New_York'), 'months');
		expect(`${from} ${to} ${new kk_date(from).tz('America/New_York').diff(new kk_date(to), 'months')}`).toBe(`${from} ${to} ${expected}`);
	}
	expect(new kk_date('2024-12-03T06:30:00Z').tz('America/New_York').diff(new kk_date('2024-11-03T06:30:00Z'), 'months')).toBe(-1);
});
