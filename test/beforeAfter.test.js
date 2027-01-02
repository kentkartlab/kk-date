const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const [[, Temporal]] = require('./helpers/temporal').implementations;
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

describe('with a unit, the periods of the calendar are compared that the two dates are in', () => {
	const UNITS = ['milliseconds', 'seconds', 'minutes', 'hours', 'days', 'weeks', 'months', 'quarters', 'years'];
	const METHODS = ['isBefore', 'isSameOrBefore', 'isSame', 'isSameOrAfter', 'isAfter'];
	/** What the five say, in this order: 'TTFFF' when the period of the date comes before that of the other one */
	const answersOf = (call) => METHODS.map((method) => (call(method) ? 'T' : 'F')).join('');
	const [EARLIER, SAME, LATER] = ['TTFFF', 'FTTTF', 'FFFTT'];
	// Next to the beginning and the end of a second, a minute, an hour, a day, a week, a month, a quarter and a year, and a leap day
	const TEXTS = [
		...['2024-08-23 10:30:45.000', '2024-08-23 10:30:45.999', '2024-08-23 10:30:59.999', '2024-08-23 10:00:00.000', '2024-08-23 23:59:59.999'],
		...['2024-08-25 00:00:00.000', '2024-08-26 00:00:00.000', '2024-08-31 23:59:59.999', '2024-07-01 00:00:00.000', '2024-09-30 23:59:59.999'],
		...['2024-12-31 23:59:59.999', '2025-01-01 00:00:00.000', '2024-02-29 12:00:00.000', '2023-02-28 12:00:00.000', '1969-12-31 23:59:59.999'],
	];
	const AWAY = [0, 1, -1, 999, -999, 30000, -30000, 1800000, -1800000, 43200000, -43200000, 86400000, -86400000, 604800000, -604800000, 2592000000];

	// (in Kathmandu, an hour of the clock does not begin with one of UTC)
	test.each(['UTC', 'America/New_York', 'Asia/Kathmandu', 'Asia/Tokyo'])('like in moment, in %s', (timezone) => {
		const wrong = [];
		const answers = new Set();
		for (const unit of UNITS) {
			for (const weekStartDay of unit === 'weeks' ? [0, 1] : [0]) {
				for (const text of TEXTS) {
					for (const away of AWAY) {
						const old = moment.tz(text, timezone);
						const other = old.valueOf() + away;
						const expected = answersOf((method) => old[method](other, weekStartDay === 1 ? 'isoWeek' : unit));
						const date = new kk_date(new Date(old.valueOf())).tz(timezone).config({ weekStartDay });
						const actual = answersOf((method) => date[method](new Date(other), unit));
						answers.add(`${unit} ${expected}`);
						if (actual !== expected) {
							wrong.push(`${text}, ${away} ms later, ${unit} from ${weekStartDay}: ${actual}, not ${expected}`);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		// (nothing but these three there is for any unit)
		expect([...answers].sort()).toEqual(UNITS.flatMap((unit) => [EARLIER, SAME, LATER].map((answer) => `${unit} ${answer}`)).sort());
	});

	// A day has two midnights in Havana and on the Azores, and none once a year in Santiago and Cairo. moment.tz() begins the day at the second one
	test.each([
		'America/Havana',
		'Atlantic/Azores',
		'America/Santiago',
		'Africa/Cairo',
	])('next to changes at midnight the days are those of Temporal: %s', (timezone) => {
		const wrong = [];
		let ofMoment = 0;
		let count = 0;
		for (let day = Temporal.PlainDate.from('2024-01-01'); day.year < 2026; day = day.add({ days: 1 })) {
			const date = day.toZonedDateTime(timezone);
			if (date.hoursInDay === 24 && date.subtract({ days: 1 }).hoursInDay === 24) {
				continue;
			}
			const near = Array.from({ length: 13 }, (_, i) => date.add({ minutes: (i - 6) * 20 }));
			for (const one of near) {
				for (const other of [...near, one.add({ days: 1 }), one.subtract({ days: 1 })]) {
					const order = Temporal.PlainDate.compare(one.toPlainDate(), other.toPlainDate());
					const expected = [EARLIER, SAME, LATER][order + 1];
					const [ms, otherMs] = [one.epochMilliseconds, other.epochMilliseconds];
					const actual = answersOf((method) => new kk_date(new Date(ms)).tz(timezone)[method](new Date(otherMs), 'days'));
					count++;
					ofMoment += answersOf((method) => moment.tz(ms, timezone)[method](otherMs, 'days')) === expected ? 0 : 1;
					if (actual !== expected) {
						wrong.push(`${one} and ${other}: ${actual}, not ${expected}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(4 * 13 * 15);
		expect(ofMoment).toBeGreaterThan(0);
	});

	test('by hand, with a text in the global timezone', () => {
		const date = new kk_date('2024-08-23 10:00');
		const to = (other, unit) => answersOf((method) => date[method](other, unit));
		expect([to('2024-08-23 12:00', 'days'), to('2024-08-23 08:00', 'days')]).toEqual([SAME, SAME]);
		expect([to('2024-08-24 00:00', 'days'), to('2024-08-22 23:59', 'days')]).toEqual([EARLIER, LATER]);
		expect([to('2023-08-23 10:00', 'months'), to('2024-08-01', 'months'), to('2024-09-01', 'months')]).toEqual([LATER, SAME, EARLIER]);
		// 20:00 UTC is 23:00 on the same day in Istanbul, and 22:00 UTC the next day there
		date.tz('Europe/Istanbul');
		expect([to('2024-08-23 20:00', 'days'), to('2024-08-23 22:00', 'days')]).toEqual([SAME, EARLIER]);
	});

	test('everything the constructor takes can be the other date', () => {
		const noon = Date.UTC(2024, 7, 23, 12);
		for (const other of ['2024-08-23', '23.08.2024 12:00', noon, noon / 1000, new Date(noon), new kk_date(noon), moment(noon)]) {
			const from = (text) => answersOf((method) => new kk_date(text)[method](other, 'days'));
			expect([from('2024-08-22 20:00'), from('2024-08-23 10:00'), from('2024-08-24 10:00')]).toEqual([EARLIER, SAME, LATER]);
		}
	});

	test('weeks follow weekStartDay, of the instance or the global one', () => {
		// (25 August 2024 was a Sunday)
		const sunday = () => new kk_date('2024-08-25');
		const to = (create) => ['2024-08-19', '2024-08-31'].map((other) => answersOf((method) => create()[method](other, 'weeks')));
		expect(to(sunday)).toEqual([LATER, SAME]);
		expect(to(() => sunday().config({ weekStartDay: 1 }))).toEqual([SAME, EARLIER]);
		kk_date.config({ weekStartDay: 1 });
		expect(to(sunday)).toEqual([SAME, EARLIER]);
	});

	test('without a unit it is the instant, also with undefined', () => {
		const date = new kk_date('2024-08-23 10:00');
		for (const args of [[], [undefined], ['milliseconds']]) {
			const to = (other) => answersOf((method) => date[method](other, ...args));
			expect([to('2024-08-23 10:00:00.001'), to('2024-08-23 10:00'), to('2024-08-23 09:59:59.999')]).toEqual([EARLIER, SAME, LATER]);
		}
	});

	test.each(METHODS)('%s(): what is no unit throws the error of isBetween() with its own name, whatever the dates are', (method) => {
		const date = new kk_date('2024-08-23 10:00');
		// (an index, as some() and every() give a function, is none either)
		for (const unit of ['day', 'd', 'Days', '', 'bogus', null, 0, 1, true, false, {}, ['days']]) {
			let message = '';
			try {
				date.isBetween('2024-08-23 10:00', '2024-08-23 10:00', unit);
			} catch (error) {
				message = error.message;
			}
			expect(message).toMatch(/^Invalid unit for isBetween: /);
			for (const other of ['2024-08-23 10:00', '2024-08-20', '2024-08-30']) {
				expect(() => date[method](other, unit)).toThrow(new Error(message.replace('isBetween', method)));
			}
		}
		// (a wrong date is reported first, as in isBetween())
		expect(() => date[method]('no date', 'day')).toThrow(new Error('Invalid Date'));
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
