const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const test_date = '2024-08-19';
const test_time = '23:50:59';

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', weekStartDay: 0 });
});
afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, weekStartDay: 0 });
});

describe('kk_date before / after', () => {
	test('is after', () => {
		expect(new kk_date(`${test_date} ${test_time}`).isAfter('2024-08-18')).toBe(true);
		expect(new kk_date(`${test_date} ${test_time}`).isAfter('2024-08-20')).toBe(false);
		expect(new kk_date(`${test_date} ${test_time}`).isAfter(`${test_date} ${test_time}`)).toBe(false);
	});

	test('is before', () => {
		expect(new kk_date(`${test_date} ${test_time}`).isBefore('2024-08-20')).toBe(true);
		expect(new kk_date(`${test_date} ${test_time}`).isBefore('2024-08-18')).toBe(false);
		expect(new kk_date(`${test_date} ${test_time}`).isBefore(`${test_date} ${test_time}`)).toBe(false);
	});

	test('is same or after', () => {
		expect(new kk_date(`${test_date} ${test_time}`).isSameOrAfter('2024-08-18')).toBe(true);
		expect(new kk_date(`${test_date} ${test_time}`).isSameOrAfter(`${test_date} ${test_time}`)).toBe(true);
		expect(new kk_date(`${test_date} ${test_time}`).isSameOrAfter('2024-08-20')).toBe(false);
	});
});

describe('every comparison is exact to the millisecond', () => {
	const INSTANT = Date.UTC(2024, 7, 23, 10, 0, 0, 500);
	const METHODS = ['isBefore', 'isAfter', 'isSame', 'isSameOrBefore', 'isSameOrAfter'];
	// everything the constructor takes, for the same instant
	const KINDS = {
		kk_date: (ms) => new kk_date(ms),
		Date: (ms) => new Date(ms),
		number: (ms) => ms,
		text: (ms) => new Date(ms).toISOString(),
	};

	test.each(METHODS)('%s()', (method) => {
		const answers = new Set();
		for (const difference of [0, 1, -1, 400, -400, 499, -500, 1000, -1000, 86400000]) {
			const expected = moment(INSTANT)[method](moment(INSTANT + difference));
			answers.add(expected);
			for (const kind in KINDS) {
				const actual = new kk_date(INSTANT)[method](KINDS[kind](INSTANT + difference));
				expect(`${kind} ${difference} ms later: ${actual}`).toBe(`${kind} ${difference} ms later: ${expected}`);
			}
		}
		expect(answers.size).toBe(2);
	});

	test('isBetween(): both ends count', () => {
		const date = new kk_date(INSTANT);
		for (const [from, to, expected] of [
			[0, 0, true],
			[-1, 1, true],
			[0, 1, true],
			[-1, 0, true],
			[1, 2, false],
			[-2, -1, false],
			[1, -1, false],
		]) {
			expect(moment(INSTANT).isBetween(INSTANT + from, INSTANT + to, undefined, '[]')).toBe(expected);
			expect(`${from} ${to} ${date.isBetween(new Date(INSTANT + from), new Date(INSTANT + to))}`).toBe(`${from} ${to} ${expected}`);
		}
	});
});

describe('isBetween() with weeks follows weekStartDay', () => {
	// two weeks around Sunday 25 August 2024, compared with the calendar week of 21 August
	const DAYS = Array.from({ length: 21 }, (_, i) => `2024-08-${String(11 + i).padStart(2, '0')}`);
	const inWeekOf = (day, start) => {
		const week = moment.utc('2024-08-21');
		week.subtract((week.day() - start + 7) % 7, 'days');
		return moment.utc(day).isBetween(week, moment(week).add(6, 'days'), 'day', '[]');
	};

	test.each([0, 1, 2, 3, 4, 5, 6])('%d', (weekStartDay) => {
		const expected = DAYS.filter((day) => inWeekOf(day, weekStartDay));
		expect(expected).toHaveLength(7);
		// of the instance
		expect(DAYS.filter((day) => new kk_date(day).config({ weekStartDay }).isBetween('2024-08-21', '2024-08-21', 'weeks'))).toEqual(expected);
		// and the global one
		kk_date.config({ weekStartDay });
		expect(DAYS.filter((day) => new kk_date(day).isBetween('2024-08-21', '2024-08-21 23:59', 'weeks'))).toEqual(expected);
	});

	test('by hand: a Sunday belongs to the week before it when weeks start on Monday', () => {
		const sunday = new kk_date('2024-08-25');
		expect(sunday.isBetween('2024-08-19', '2024-08-20', 'weeks')).toBe(false);
		expect(sunday.config({ weekStartDay: 1 }).isBetween('2024-08-19', '2024-08-20', 'weeks')).toBe(true);
	});
});

describe('the other date is read in the global timezone, also when the instance has another one', () => {
	const date = () => new kk_date('2024-08-23 14:00', { timezone: 'America/New_York' }); // 18:00 UTC

	test('in the comparisons', () => {
		expect([date().isSame('2024-08-23 18:00'), date().isSame('2024-08-23 14:00')]).toEqual([true, false]);
		expect([date().isBefore('2024-08-23 18:01'), date().isBefore('2024-08-23 14:01')]).toEqual([true, false]);
		expect([date().isAfter('2024-08-23 17:59'), date().isAfter('2024-08-23 18:01')]).toEqual([true, false]);
		expect([date().isSameOrBefore('2024-08-23 18:00'), date().isSameOrBefore('2024-08-23 17:59')]).toEqual([true, false]);
		expect([date().isSameOrAfter('2024-08-23 18:00'), date().isSameOrAfter('2024-08-23 18:01')]).toEqual([true, false]);
	});

	test('in isBetween(), at both ends', () => {
		expect(date().isBetween('2024-08-23 18:00', '2024-08-23 19:00')).toBe(true);
		expect(date().isBetween('2024-08-23 17:00', '2024-08-23 18:00')).toBe(true);
		expect(date().isBetween('2024-08-23 13:00', '2024-08-23 15:00')).toBe(false);
		expect(date().isBetween('2024-08-23 18:01', '2024-08-23 23:00')).toBe(false);
		expect(date().isBetween('2024-08-23 10:00', '2024-08-23 17:59')).toBe(false);
	});

	test('in diff()', () => {
		expect(date().diff('2024-08-23 14:00', 'hours')).toBe(-4);
		expect(date().diff('2024-08-23 18:00', 'minutes')).toBe(0);
		// whole days are those on the clock of the instance: 02:00 UTC is 22:00 on the same day
		expect(date().diff('2024-08-24 02:00', 'days', true)).toBeCloseTo(8 / 24, 10);
	});

	test('in diff_range()', () => {
		expect(date().diff_range('2024-08-24 02:00', 'days')).toEqual(['2024-08-23']);
		expect(date().diff_range('2024-08-24 04:00', 'days')).toEqual(['2024-08-23', '2024-08-24']);
		expect(date().diff_range('2024-08-23 20:00', 'hours', 'HH:mm')).toEqual(['14:00', '15:00', '16:00']);
	});

	test('but an instance keeps its instant', () => {
		const other = new kk_date('2024-08-23 14:00', { timezone: 'America/New_York' });
		expect(date().isSame(other)).toBe(true);
		expect(date().isBetween(other, other)).toBe(true);
		expect(date().diff(other, 'milliseconds')).toBe(0);
	});
});
