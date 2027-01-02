const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const { DateTime } = require('luxon');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { timeInMilliseconds } = require('../constants');
const { runInZone } = require('./helpers/run-in-zone');
const { implementations } = require('./helpers/temporal');

// Quarters and milliseconds, and which units each method takes. (Days to years: dst-arithmetic and
// calendar-semantics.)

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const F = 'YYYY-MM-DD HH:mm:ss.SSS';

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, weekStartDay: 0 });
});

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', weekStartDay: 0 });
});

function randomSequence(seed) {
	let state = seed;
	return () => {
		state = (state * 1664525 + 1013904223) >>> 0;
		return state / 4294967296;
	};
}

const COMPARISONS = ['isBefore', 'isSameOrBefore', 'isSame', 'isSameOrAfter', 'isAfter'];

describe('every method knows the same units', () => {
	const ALL = ['milliseconds', 'seconds', 'minutes', 'hours', 'days', 'weeks', 'months', 'quarters', 'years'];
	const others = [
		'day',
		'week',
		'month',
		'quarter',
		'isoWeeks',
		'weekdays',
		'decades',
		'centuries',
		'fortnights',
		'microseconds',
		'dates',
		'Days',
		'',
	];
	const taken = (call) =>
		[...ALL, ...others].filter((unit) => {
			try {
				call(new kk_date('2024-08-23 10:30'), unit);
				return true;
			} catch ({ message }) {
				expect(message).toMatch(/^Invalid unit for \w+: .*\. Must be one of: milliseconds, /);
				return false;
			}
		});

	test('the table of units has them all', () => {
		expect(Object.keys(timeInMilliseconds).sort()).toEqual([...ALL].sort());
	});

	test.each([
		['add', (date, unit) => date.add(1, unit)],
		['add nothing', (date, unit) => date.add(0, unit)],
		['diff', (date, unit) => date.diff('2024-08-24', unit)],
		['diff_range', (date, unit) => date.diff_range('2024-08-23 10:29', unit)],
		['isBetween', (date, unit) => date.isBetween('2024-08-20', '2024-08-24', unit)],
		...COMPARISONS.map((method) => [method, (date, unit) => date[method]('2024-08-24', unit)]),
		['startOf', (date, unit) => date.startOf(unit)],
		['endOf', (date, unit) => date.endOf(unit)],
		['duration', (_, unit) => kk_date.duration(1, unit)],
	])('%s', (_, call) => {
		expect(taken(call)).toEqual(ALL);
	});

	// A date has no single number of the week: w follows weekStartDay, W is that of ISO 8601, and around New Year
	// both can belong to another year. format() has a token for each.
	test.each([
		['set', (date, unit) => date.set(unit, 1)],
		['get', (date, unit) => date.get(unit)],
	])('%s has no weeks', (method, call) => {
		const units = ALL.filter((unit) => unit !== 'weeks');
		expect(taken(call)).toEqual(units);
		expect(() => call(new kk_date('2024-08-23'), 'weeks')).toThrow(
			new Error(`Invalid unit for ${method}: weeks. Must be one of: ${units.join(', ')}`),
		);
	});

	// ('day' instead of 'days' is what Moment.js and Day.js take)
	test.each([
		['add', (date, unit) => date.add(1, unit)],
		['diff', (date, unit) => date.diff('2024-08-24', unit)],
		['diff_range', (date, unit) => date.diff_range('2024-08-24', unit)],
		['isBetween', (date, unit) => date.isBetween('2024-08-20', '2024-08-24', unit)],
		...COMPARISONS.map((method) => [method, (date, unit) => date[method]('2024-08-24', unit)]),
		['startOf', (date, unit) => date.startOf(unit)],
		['endOf', (date, unit) => date.endOf(unit)],
		['duration', (_, unit) => kk_date.duration(1, unit)],
	])('the message of %s() names the method, the unit and those it takes', (method, call) => {
		for (const timezone of [SYSTEM_TIMEZONE, 'Asia/Tokyo']) {
			expect(() => call(new kk_date('2024-08-23').tz(timezone), 'day')).toThrow(
				new Error(`Invalid unit for ${method}: day. Must be one of: ${ALL.join(', ')}`),
			);
		}
	});
});

describe('quarters', () => {
	test('get() counts from 1, like the token Q', () => {
		const quarters = Array.from({ length: 12 }, (_, month) => new kk_date(Date.UTC(2024, month, 15)).get('quarters'));
		expect(quarters).toEqual([1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4]);
	});

	test('it is that of the timezone', () => {
		const date = new kk_date('2024-06-30T22:00:00Z');
		expect(date.get('quarters')).toBe(2);
		expect(date.tz('Europe/Istanbul').get('quarters')).toBe(3);
	});

	// moment's quarter(n): the month moves by the difference of the quarters, a day it does not have becomes its last
	test.each([
		['2024-08-31', 1, '2024-02-29'],
		['2024-08-31', 2, '2024-05-31'],
		['2024-08-31', 3, '2024-08-31'],
		['2024-08-31', 4, '2024-11-30'],
		['2023-08-31', 1, '2023-02-28'],
		['2024-08-31', 5, '2025-02-28'],
		['2024-08-31', 0, '2023-11-30'],
		['2024-08-31', -3, '2023-02-28'],
		['2024-01-15', 4, '2024-10-15'],
		['2024-12-31', 2, '2024-06-30'],
	])('%s set to quarter %s is %s', (start, quarter, expected) => {
		expect(moment.utc(start).quarter(quarter).format('YYYY-MM-DD')).toBe(expected);
		for (const zone of ['UTC', SYSTEM_TIMEZONE, 'Pacific/Chatham']) {
			kk_date.config({ timezone: zone });
			expect(new kk_date(start).set('quarters', quarter).format('YYYY-MM-DD HH:mm')).toBe(`${expected} 00:00`);
		}
	});

	test.each([
		['2024-01-31', 1, '2024-04-30'],
		['2024-01-31', -1, '2023-10-31'],
		['2023-11-30', 1, '2024-02-29'],
		['2024-02-29', 4, '2025-02-28'],
		['2024-08-31', -2, '2024-02-29'],
		['2024-08-31', 100, '2049-08-31'],
		// fractions are rounded to months: 1.5 quarters are 4.5 months, half a month away from zero
		['2024-01-15', 1.5, '2024-06-15'],
		['2024-01-15', -1.5, '2023-08-15'],
		['2024-01-15', 0.5, '2024-03-15'],
		['2024-01-15', 0.1, '2024-01-15'],
	])('%s and %s quarters is %s', (start, amount, expected) => {
		expect(moment.utc(start).add(amount, 'quarters').format('YYYY-MM-DD')).toBe(expected);
		for (const zone of ['UTC', SYSTEM_TIMEZONE, 'Pacific/Chatham']) {
			kk_date.config({ timezone: zone });
			expect(new kk_date(start).add(amount, 'quarters').format('YYYY-MM-DD HH:mm')).toBe(`${expected} 00:00`);
		}
	});

	test('startOf() and endOf(), for every month', () => {
		for (const zone of ['UTC', SYSTEM_TIMEZONE, 'Pacific/Chatham']) {
			kk_date.config({ timezone: zone });
			for (let month = 1; month <= 12; month++) {
				const day = `2024-${String(month).padStart(2, '0')}-17 13:14:15`;
				const [first, last] = [
					['2024-01-01', '2024-03-31'],
					['2024-04-01', '2024-06-30'],
					['2024-07-01', '2024-09-30'],
					['2024-10-01', '2024-12-31'],
				][Math.ceil(month / 3) - 1];
				expect([zone, day, new kk_date(day).startOf('quarters').format(F)]).toEqual([zone, day, `${first} 00:00:00.000`]);
				expect([zone, day, new kk_date(day).endOf('quarters').format(F)]).toEqual([zone, day, `${last} 23:59:59.999`]);
			}
		}
	});

	test.each([
		// moment: isBetween(…, 'quarter', '[]')
		['2024-06-30', '2024-07-15', '2024-12-31', false],
		['2024-07-01', '2024-09-30', '2024-12-31', true],
		['2024-12-31 23:59', '2024-07-15', '2024-10-01', true],
		['2025-01-01', '2024-07-15', '2024-12-01', false],
		['2024-08-23', '2023-08-23', '2023-09-23', false],
	])('%s between the quarters of %s and %s: %s', (date, start, end, expected) => {
		expect(moment.utc(date).isBetween(moment.utc(start), moment.utc(end), 'quarter', '[]')).toBe(expected);
		expect(new kk_date(date).isBetween(start, end, 'quarters')).toBe(expected);
	});

	// (but from the end of a month to a later day, see calendar-semantics.test.js)
	test('diff() is that of moment, with the sign of kk-date', () => {
		const random = randomSequence(5);
		let compared = 0;
		for (const zone of ['UTC', 'America/New_York', 'Asia/Kolkata', 'Australia/Lord_Howe', 'America/Santiago']) {
			for (let i = 0; i < 80; i++) {
				// between 08:00 and 20:00, which no clock change skips
				const at = () => {
					const days = Math.floor(random() * 14000);
					const time = Math.floor((8 + random() * 12) * 3600) * 1000;
					return DateTime.fromMillis(days * 86400000 + time, { zone: 'utc' })
						.setZone(zone, { keepLocalTime: true })
						.toMillis();
				};
				const [a, b] = [at(), at()];
				const whole = moment.tz(a, zone).diff(moment.tz(b, zone), 'quarters');
				const exact = moment.tz(a, zone).diff(moment.tz(b, zone), 'quarters', true);
				const date = new kk_date(new Date(a)).tz(zone);
				expect([zone, a, b, date.diff(new Date(b), 'quarters')]).toEqual([zone, a, b, -whole || 0]);
				expect(date.diff(new Date(b), 'quarters', true)).toBeCloseTo(-exact, 10);
				compared++;
			}
		}
		expect(compared).toBe(400);
		expect(new kk_date('2024-01-31').diff('2024-04-30', 'quarters')).toBe(1);
		expect(new kk_date('2024-04-30').diff('2024-01-31', 'quarters')).toBe(-1);
		expect(new kk_date('2024-01-31').diff('2024-04-29', 'quarters')).toBe(0);
		expect(Object.is(new kk_date('2024-04-29').diff('2024-01-31', 'quarters'), 0)).toBe(true);
	});

	// expected: Temporal.PlainDate.add({ months: 3 * n })
	test('diff_range() lists every third month from the start', () => {
		expect(new kk_date('2024-01-31').diff_range('2025-01-31', 'quarters')).toEqual([
			'2024-01-31',
			'2024-04-30',
			'2024-07-31',
			'2024-10-31',
			'2025-01-31',
		]);
		expect(new kk_date('2023-11-30').diff_range('2024-08-29', 'quarters')).toEqual(['2023-11-30', '2024-02-29', '2024-05-30']);
		expect(new kk_date('2024-01-15 10:00').diff_range('2024-07-15 09:00', 'quarters', 'YYYY-MM-DD HH:mm')).toEqual([
			'2024-01-15 10:00',
			'2024-04-15 10:00',
			'2024-07-15 10:00',
		]);
		expect(new kk_date('2024-04-01').diff_range('2024-01-01', 'quarters')).toEqual(['2024-04-01']);
		expect(new kk_date('2024-01-01').diff_range('2024-12-31', 'quarters', '[Q]Q')).toEqual(['Q1', 'Q2', 'Q3', 'Q4']);
	});
});

// Temporal with { offset: 'prefer' } moves a wall clock like kk-date promises it: a time that a change skips goes forward,
// one that occurs twice stays on the side of the original instant. (Luxon and moment have the same rules, but miss by an
// hour after Samoa changed the date.) The dates are around clock changes at the first midnight of a quarter.
describe('quarters and milliseconds around clock changes, in every path', () => {
	const [[, Temporal]] = implementations;
	const ZONES = {
		'America/Asuncion': ['2023-10-01', '1981-04-01'], // 1 October begins at 01:00, 31 March has 23:00 twice
		'Europe/Moscow': ['1981-04-01', '1981-10-01'],
		'Africa/Cairo': ['2010-10-01', '1981-07-01'],
		'Africa/Casablanca': ['1986-01-01', '2024-04-01'],
		'America/New_York': ['2001-04-01', '2024-01-01'],
		'Australia/Lord_Howe': ['2024-04-07', '2024-10-06'],
		'Pacific/Apia': ['2012-01-01', '2012-04-01'],
		'Asia/Kolkata': ['2024-04-01', '1942-09-01'],
	};
	const HOUR = 3600000;
	const operations = (random) => [
		['add', Math.floor(random() * 9) - 4, 'quarters'],
		['add', Math.floor(random() * 4000) - 2000, 'milliseconds'],
		['set', 'quarters', Math.floor(random() * 8) - 1],
		['set', 'milliseconds', Math.floor((random() - 0.5) * 10 * HOUR)],
		['startOf', 'quarters'],
		['endOf', 'quarters'],
		['startOf', 'milliseconds'],
		['endOf', 'milliseconds'],
		['get', 'quarters'],
		['get', 'milliseconds'],
	];
	const reference = (ms, zone, [method, ...args]) => {
		const date = Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone);
		const quarter = Math.ceil(date.month / 3);
		const firstDay = Temporal.PlainDate.from({ year: date.year, month: 3 * quarter - 2, day: 1 });
		const clock = date.toPlainDateTime();
		const moveTo = ({ year, month, day, hour, minute, second, millisecond }) =>
			date.with({ year, month, day, hour, minute, second, millisecond }, { offset: 'prefer' }).epochMilliseconds;
		switch (`${method} ${args.find((arg) => typeof arg === 'string')}`) {
			case 'add quarters':
				return moveTo(clock.add({ months: 3 * args[0] }));
			case 'add milliseconds':
				return ms + args[0];
			case 'set quarters':
				return moveTo(clock.add({ months: 3 * (args[1] - quarter) }));
			case 'set milliseconds':
				return moveTo(clock.with({ millisecond: 0 }).add({ milliseconds: args[1] }));
			case 'startOf quarters':
				return firstDay.toZonedDateTime(zone).epochMilliseconds;
			case 'endOf quarters':
				return firstDay.add({ months: 3 }).toZonedDateTime(zone).epochMilliseconds - 1;
			case 'get quarters':
				return quarter;
			case 'get milliseconds':
				return date.millisecond;
			default:
				return ms; // a millisecond is its own start and end
		}
	};

	// (also runs in another process: only what it is given)
	function results(kk, cases, zone) {
		return cases.map(([ms, [method, ...args]]) => {
			const date = new kk(new Date(ms));
			const result = (zone === null ? date : date.tz(zone))[method](...args);
			return [ms, method, ...args, typeof result === 'number' ? result : result.getTime()];
		});
	}

	test.each(Object.entries(ZONES))('%s', (zone, days) => {
		const random = randomSequence(20261228);
		const cases = [];
		for (let i = 0; i < 60; i++) {
			// near the change, or near the date some quarters before or after it
			const near = Temporal.PlainDate.from(days[i % 2])
				.add({ months: 3 * (Math.floor(random() * 5) - 2) })
				.toZonedDateTime(zone).epochMilliseconds;
			const ms = near + Math.floor((random() - 0.5) * (i % 4 < 2 ? 6 * HOUR : 60 * 24 * HOUR));
			for (const operation of operations(random)) {
				cases.push([ms, operation]);
			}
		}
		const expected = cases.map(([ms, operation]) => [ms, ...operation, reference(ms, zone, operation)]);
		expect(results(kk_date, cases, zone)).toEqual(expected);
		// the same with the zone as that of the system, which is calculated with the fields of Date
		expect(runInZone(zone, `return (${results})(kk_date, ${JSON.stringify(cases)}, null);`)).toEqual(expected);
	});
});

describe('milliseconds', () => {
	test.each([
		// value, result of 2024-12-31 23:59:59.500 (Date.UTC(2024, 11, 31, 23, 59, 59, value))
		[0, '2024-12-31 23:59:59.000'],
		[999, '2024-12-31 23:59:59.999'],
		[1000, '2025-01-01 00:00:00.000'],
		[-1, '2024-12-31 23:59:58.999'],
		[86400000, '2025-01-01 23:59:59.000'],
		[12.9, '2024-12-31 23:59:59.012'],
		[-0.9, '2024-12-31 23:59:59.000'],
	])('set() to %s', (value, expected) => {
		expect(moment.utc(Date.UTC(2024, 11, 31, 23, 59, 59, value)).format(F)).toBe(expected);
		for (const zone of ['UTC', SYSTEM_TIMEZONE, 'Pacific/Chatham']) {
			kk_date.config({ timezone: zone });
			expect(new kk_date('2024-12-31 23:59:59').add(500, 'milliseconds').set('milliseconds', value).format(F)).toBe(expected);
		}
	});

	test('get(), also before 1970 and with an offset that has seconds', () => {
		for (const ms of [0, 1, 999, 1000, -1, -999, -1000, Date.UTC(1850, 0, 1) + 7, Date.UTC(2024, 7, 23, 10, 30, 20, 45)]) {
			for (const zone of ['UTC', SYSTEM_TIMEZONE, 'Africa/Monrovia', 'Asia/Kolkata']) {
				expect([ms, zone, new kk_date(new Date(ms)).tz(zone).get('milliseconds')]).toEqual([ms, zone, new Date(ms).getUTCMilliseconds()]);
			}
		}
	});

	test('a millisecond is its own start and end (moment, Luxon)', () => {
		for (const ms of [1724409020123, -5, 8.64e15, -8.64e15]) {
			expect(moment.utc(ms).startOf('millisecond').valueOf()).toBe(ms);
			expect(moment.utc(ms).endOf('millisecond').valueOf()).toBe(ms);
			expect(DateTime.fromMillis(ms, { zone: 'utc' }).startOf('millisecond').toMillis()).toBe(ms);
			expect(new kk_date(new Date(ms)).startOf('milliseconds').getTime()).toBe(ms);
			expect(new kk_date(new Date(ms)).endOf('milliseconds').getTime()).toBe(ms);
		}
	});
});

// A date has no single number of the week (see units.test.js). The setters of Date do the work in the timezone of the system, others elsewhere
test('set() and get() have no weeks, in the timezone of the system and in another one', () => {
	const UNITS = 'milliseconds, seconds, minutes, hours, days, months, quarters, years';
	for (const timezone of [SYSTEM_TIMEZONE, 'UTC', 'Asia/Tokyo']) {
		kk_date.config({ timezone });
		const date = new kk_date('2024-08-31 10:30');
		expect(() => date.set('weeks', 3)).toThrow(new Error(`Invalid unit for set: weeks. Must be one of: ${UNITS}`));
		expect(() => date.get('weeks')).toThrow(new Error(`Invalid unit for get: weeks. Must be one of: ${UNITS}`));
		expect(date.format('YYYY-MM-DD HH:mm')).toBe('2024-08-31 10:30');
	}
});
