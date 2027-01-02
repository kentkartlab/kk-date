const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const { DateTime, Duration } = require('luxon');
const kk_date = require('../index');
const { implementations } = require('./helpers/temporal');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const DAY = 86400000n;
// what the documentation says: 31 days for a month, three months for a quarter, 365 days for a year
const LENGTHS = {
	years: 365n * DAY,
	quarters: 3n * 31n * DAY,
	months: 31n * DAY,
	weeks: 7n * DAY,
	days: DAY,
	hours: 3600000n,
	minutes: 60000n,
	seconds: 1000n,
	milliseconds: 1n,
};
const PARTS = ['years', 'months', 'weeks', 'days', 'hours', 'minutes', 'seconds', 'milliseconds'];
const METHODS = ['Years', 'Quarters', 'Months', 'Weeks', 'Days', 'Hours', 'Minutes', 'Seconds', 'Milliseconds'];

const parts = (duration) => PARTS.map((part) => duration[part]);

/** The parts of a whole number of units in exact arithmetic, largest first, with the sign of the whole. */
function exactParts(amount, unit) {
	const whole = BigInt(amount) * LENGTHS[unit];
	const sign = whole < 0n ? -1n : 1n;
	let rest = whole * sign;
	return PARTS.map((part) => {
		const count = rest / LENGTHS[part];
		rest %= LENGTHS[part];
		return Number(sign * count);
	});
}

beforeEach(() => {
	kk_date.config({ timezone: 'UTC' });
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
});

describe('zero and negative amounts', () => {
	test.each([
		// amount, unit, [years, months, weeks, days, hours, minutes, seconds, milliseconds]
		[0, 'seconds', [0, 0, 0, 0, 0, 0, 0, 0]],
		[-0, 'years', [0, 0, 0, 0, 0, 0, 0, 0]],
		[-5, 'minutes', [0, 0, 0, 0, 0, -5, 0, 0]],
		[-90061, 'seconds', [0, 0, 0, -1, -1, -1, -1, 0]],
		[-1, 'days', [0, 0, 0, -1, 0, 0, 0, 0]],
		[-65, 'days', [0, -2, 0, -3, 0, 0, 0, 0]],
		[-2, 'years', [-2, 0, 0, 0, 0, 0, 0, 0]],
		[1500, 'milliseconds', [0, 0, 0, 0, 0, 0, 1, 500]],
		[-1500, 'milliseconds', [0, 0, 0, 0, 0, 0, -1, -500]],
		[1, 'milliseconds', [0, 0, 0, 0, 0, 0, 0, 1]],
	])('%s %s', (amount, unit, expected) => {
		// (toEqual() tells -0 from 0)
		expect(parts(kk_date.duration(amount, unit))).toEqual(expected);
	});

	test.each(implementations)('below a week the parts are those of Temporal.Duration (%s)', (_, Temporal) => {
		const units = { days: 6, hours: 167, minutes: 10079, seconds: 604799, milliseconds: 604799999 };
		let seed = 11;
		for (const [unit, limit] of Object.entries(units)) {
			for (let i = 0; i < 60; i++) {
				seed = (seed * 1664525 + 1013904223) >>> 0;
				const amount = (seed % (2 * limit + 1)) - limit;
				const expected = Temporal.Duration.from({ [unit]: amount }).round({ largestUnit: 'days' });
				const got = kk_date.duration(amount, unit);
				expect([amount, unit, got.days, got.hours, got.minutes, got.seconds, got.milliseconds]).toEqual([
					amount,
					unit,
					// (Temporal has no -0 either)
					expected.days,
					expected.hours,
					expected.minutes,
					expected.seconds,
					expected.milliseconds,
				]);
			}
		}
	});

	test('as…() have the sign of the whole, like in moment', () => {
		for (const [amount, unit] of [
			[-90, 'minutes'],
			[-36, 'hours'],
			[-1500, 'milliseconds'],
			[-10, 'days'],
			[-3, 'weeks'],
		]) {
			const got = kk_date.duration(amount, unit);
			const reference = moment.duration(amount, unit);
			for (const method of ['asWeeks', 'asDays', 'asHours', 'asMinutes', 'asSeconds', 'asMilliseconds']) {
				expect([amount, unit, method, got[method]()]).toEqual([amount, unit, method, reference[method]()]);
			}
		}
	});

	test('there is no -0 anywhere', () => {
		for (const unit of Object.keys(LENGTHS)) {
			for (const amount of [0, -0, -1, -1000]) {
				const got = kk_date.duration(amount, unit);
				const values = [...parts(got), got.$kk_date.milliseconds, got.$kk_date.amount, ...METHODS.map((name) => got[`as${name}`]())];
				expect([unit, amount, values.filter((value) => Object.is(value, -0)).length]).toEqual([unit, amount, 0]);
			}
		}
	});

	test('the difference of two dates is one, whichever is earlier', () => {
		const length = (a, b) => parts(kk_date.duration(new kk_date(a).diff(b, 'seconds'), 'seconds'));
		expect(length('2024-01-01 10:00', '2024-01-01 11:30')).toEqual([0, 0, 0, 0, 1, 30, 0, 0]);
		expect(length('2024-01-01 11:30', '2024-01-01 10:00')).toEqual([0, 0, 0, 0, -1, -30, 0, 0]);
		expect(length('2024-01-01 10:00', '2024-01-01 10:00')).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
	});

	test('the method of an instance takes them, too', () => {
		const date = new kk_date('2024-08-23');
		expect(parts(date.duration(0))).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
		expect(parts(date.duration(-3661))).toEqual([0, 0, 0, 0, -1, -1, -1, 0]);
		expect(date.duration(-3661).asSeconds()).toBe(-3661);
	});
});

// (a > b was false for all of them and a <= b true, as both were "[object Object]": `if (elapsed <= limit)` was always taken)
describe('two durations are compared like those of moment', () => {
	const AMOUNTS = [
		[2, 'hours'],
		[1, 'hours'],
		[60, 'minutes'],
		[-90, 'minutes'],
		[0, 'days'],
		[1, 'milliseconds'],
		[25, 'hours'],
		[1, 'days'],
		[3, 'weeks'],
	];
	test('with each other and with a number', () => {
		const all = AMOUNTS.map(([amount, unit]) => [kk_date.duration(amount, unit), moment.duration(amount, unit)]);
		const signs = (a, b) => [a > b, a >= b, a < b, a <= b, a - b, Math.max(a, b), +a];
		for (const [own, other] of all) {
			for (const [own2, other2] of all) {
				expect(signs(own, own2)).toEqual(signs(other, other2));
			}
			expect(signs(own, 3600000)).toEqual(signs(other, 3600000));
		}
		const sorted = (list) => [...list].sort((a, b) => a - b).map((duration) => duration.asMilliseconds());
		expect(sorted(all.map(([own]) => own))).toEqual(sorted(all.map(([, other]) => other)));
	});

	test('nothing else has changed: a duration is no date, and its JSON has the parts', () => {
		for (const input of [kk_date.duration(1, 'days'), kk_date.duration(1724409045, 'seconds'), kk_date.duration(0, 'days')]) {
			expect(() => new kk_date(input)).toThrow('Invalid Date');
			expect(() => new kk_date('2024-08-23').isBefore(input)).toThrow('Invalid Date');
		}
		const jsonOf = (duration) => JSON.parse(JSON.stringify(duration));
		const partsOf = (given) => Object.fromEntries(PARTS.map((part) => [part, given[part] ?? 0]));
		expect(jsonOf(kk_date.duration(90, 'minutes'))).toEqual({ ...partsOf({ hours: 1, minutes: 30 }), $kk_date: { milliseconds: 5400000 } });
		// (the amount and the unit of one that add() counts on the calendar)
		expect(jsonOf(kk_date.duration(-5, 'weeks'))).toEqual({
			...partsOf({ months: -1, days: -4 }),
			$kk_date: { milliseconds: -35 * 86400000, amount: -5, unit: 'weeks' },
		});
	});
});

describe('quarters', () => {
	// A quarter is three months in moment and in Luxon; a month has 31 days here
	test('are three months', () => {
		for (const amount of [1, 2, 3, 4, 5, 40, -1, -7]) {
			const got = kk_date.duration(amount, 'quarters');
			expect([amount, ...parts(got)]).toEqual([amount, ...parts(kk_date.duration(3 * amount, 'months'))]);
			expect([amount, got.asMonths()]).toEqual([amount, moment.duration(amount, 'quarters').asMonths()]);
			expect([amount, got.asQuarters()]).toEqual([amount, moment.duration(amount, 'quarters').asQuarters()]);
		}
		expect(parts(kk_date.duration(1, 'quarters'))).toEqual([0, 3, 0, 0, 0, 0, 0, 0]);
		expect(kk_date.duration(1, 'quarters').asDays()).toBe(93);
	});
});

describe('the parts add up to the whole', () => {
	const LARGEST = Number.MAX_SAFE_INTEGER;

	test.each(Object.keys(LENGTHS))('%s, up to the largest safe integer', (unit) => {
		const amounts = [1, 2, 3, 4, 5, 6, 7, 11, 12, 13, 30, 31, 52, 53, 59, 60, 61, 364, 365, 366, 999, 1000, 1001];
		amounts.push(LARGEST, LARGEST - 1, LARGEST - 364, 2 ** 52, 2 ** 45 + 1, 2 ** 40 - 1);
		let seed = 3;
		for (let i = 0; i < 300; i++) {
			seed = (seed * 1664525 + 1013904223) >>> 0;
			amounts.push(Math.floor((seed / 4294967296) * 2 ** (1 + (i % 53))));
		}
		for (const amount of amounts) {
			expect([amount, ...parts(kk_date.duration(amount, unit))]).toEqual([amount, ...exactParts(amount, unit)]);
			expect([-amount || 0, ...parts(kk_date.duration(-amount, unit))]).toEqual([-amount || 0, ...exactParts(-amount, unit)]);
		}
	});
});

describe('add() with a duration', () => {
	test('zero leaves the date alone, a negative one goes back', () => {
		const date = new kk_date('2024-08-23 10:30:20');
		const before = date.getTime();
		expect(date.add(kk_date.duration(0, 'days'))).toBe(date);
		expect(date.getTime()).toBe(before);
		expect(date.add(kk_date.duration(-90, 'minutes')).format('YYYY-MM-DD HH:mm:ss')).toBe('2024-08-23 09:00:20');
		expect(date.add(kk_date.duration(1500, 'milliseconds')).format('HH:mm:ss.SSS')).toBe('09:00:21.500');
	});

	test('one of days is a day of the calendar, one of hours is elapsed time, also backwards over a clock change', () => {
		// 2024-03-10 has 23 hours in New York
		const date = () => new kk_date('2024-03-11T04:00:00Z').tz('America/New_York');
		const old = () => moment.tz('2024-03-11T04:00:00Z', 'America/New_York');
		for (const [amount, unit, expected] of [
			[-1, 'days', '2024-03-10 00:00 -05:00'],
			[-24, 'hours', '2024-03-09 23:00 -05:00'],
			[-1440, 'minutes', '2024-03-09 23:00 -05:00'],
		]) {
			expect(old().add(moment.duration(amount, unit)).format('YYYY-MM-DD HH:mm Z')).toBe(expected);
			expect(date().add(kk_date.duration(amount, unit)).format('YYYY-MM-DD HH:mm Z')).toBe(expected);
		}
		// (that of an instance has seconds, however many they are)
		expect(date().add(date().duration(-86400)).format('YYYY-MM-DD HH:mm Z')).toBe('2024-03-09 23:00 -05:00');
	});

	// (a month was 31 days: 10 February 2024 became 12 March)
	test.each([
		['2024-02-10 12:00', 1, 'months', '2024-03-10 12:00'],
		['2024-01-31 12:00', 1, 'months', '2024-02-29 12:00'],
		['2024-02-10 12:00', 14, 'months', '2025-04-10 12:00'],
		['2024-03-31 12:00', -1, 'months', '2024-02-29 12:00'],
		['2024-02-10 12:00', 1, 'quarters', '2024-05-10 12:00'],
		['2024-02-10 12:00', -3, 'quarters', '2023-05-10 12:00'],
		['2024-02-10 12:00', 1, 'years', '2025-02-10 12:00'],
		['2024-02-29 12:00', -1, 'years', '2023-02-28 12:00'],
		['2024-02-10 12:00', 45, 'days', '2024-03-26 12:00'],
		['2024-02-10 12:00', -2, 'weeks', '2024-01-27 12:00'],
	])('%s and %s %s', (text, amount, unit, expected) => {
		expect(moment.utc(text).add(moment.duration(amount, unit)).format('YYYY-MM-DD HH:mm')).toBe(expected);
		expect(
			DateTime.fromSQL(text, { zone: 'UTC' })
				.plus(Duration.fromObject({ [unit]: amount }))
				.toFormat('yyyy-MM-dd HH:mm'),
		).toBe(expected);
		for (const Class of [kk_date, kk_date.immutable]) {
			expect(new Class(text).add(kk_date.duration(amount, unit)).format('YYYY-MM-DD HH:mm')).toBe(expected);
		}
	});

	// (all of the year, next to every change of the clocks; where the time is skipped, Temporal goes forward, too)
	test.each(implementations)('every unit, both ways, next to the changes of the clocks: as Temporal.Duration (%s)', (_, Temporal) => {
		const wrong = [];
		let count = 0;
		for (const timezone of ['America/New_York', 'Europe/Berlin', 'America/Santiago', 'Australia/Lord_Howe', 'Asia/Kathmandu']) {
			for (const [year, month, day] of [
				[2024, 0, 31],
				[2024, 1, 29],
				[2024, 2, 9],
				[2024, 2, 30],
				[2024, 3, 6],
				[2024, 8, 7],
				[2024, 9, 26],
				[2024, 10, 2],
				[2023, 11, 31],
			]) {
				for (const hour of [4, 16]) {
					const ms = Date.UTC(year, month, day, hour, 30);
					const start = Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(timezone);
					for (const unit of Object.keys(LENGTHS)) {
						for (const amount of [1, -1, 2, -5, 12, 25]) {
							count++;
							const length = Temporal.Duration.from(unit === 'quarters' ? { months: 3 * amount } : { [unit]: amount });
							// (not where the clock shows that time twice: kk-date stays on its side of the change, like moment and Luxon)
							const end = start.add(length);
							const isTwice = [-1, 1].some((hours) => end.add({ hours }).toPlainDateTime().equals(end.toPlainDateTime()));
							const answer = new kk_date(new Date(ms)).tz(timezone).add(kk_date.duration(amount, unit)).getTime();
							if (answer !== end.epochMilliseconds && !(isTwice && LENGTHS[unit] >= DAY)) {
								wrong.push(`${start} and ${amount} ${unit}: ${new Date(answer).toISOString()}, not ${end}`);
							}
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBe(5 * 9 * 2 * 9 * 6);
	});

	test('one that was stored as JSON, copied or sent to a worker is the same', () => {
		for (const unit of Object.keys(LENGTHS)) {
			for (const amount of [1, -1, 13]) {
				const expected = moment.utc('2024-01-31 10:30').add(amount, unit).valueOf();
				const duration = kk_date.duration(amount, unit);
				const fromJson = JSON.parse(JSON.stringify(duration));
				for (const one of [
					duration,
					fromJson,
					structuredClone(fromJson),
					{ ...duration },
					{ $kk_date: duration.$kk_date },
					Object.freeze(duration),
				]) {
					expect([unit, amount, new kk_date('2024-01-31 10:30').add(one).getTime()]).toEqual([unit, amount, expected]);
				}
			}
		}
	});

	test('one with milliseconds alone, written by hand or stored by version 5, is elapsed time', () => {
		const add = (duration) => new kk_date('2024-02-10T12:00:00Z').tz('America/New_York').add(duration).toISOString();
		const stored = {
			years: 0,
			months: 1,
			weeks: 0,
			days: 0,
			hours: 0,
			minutes: 0,
			seconds: 0,
			milliseconds: 0,
			$kk_date: { milliseconds: 2678400000 },
		};
		expect(add(stored)).toBe('2024-03-12T12:00:00.000Z');
		expect(add({ $kk_date: { milliseconds: 1.5 } })).toBe('2024-02-10T12:00:00.001Z');
		expect(add({ $kk_date: { milliseconds: -3600000 } })).toBe('2024-02-10T11:00:00.000Z');
	});

	test('what is none throws as before, and the date stays as it was', () => {
		const date = new kk_date('2024-02-10 12:00');
		const WRONG = 'Invalid amount for add: [object Object] (object)';
		for (const [duration, message] of [
			[{ $kk_date: null }, WRONG],
			[{ $kk_date: {} }, WRONG],
			[{ $kk_date: { milliseconds: '5' } }, WRONG],
			[{ $kk_date: { milliseconds: Number.NaN } }, WRONG],
			[{ $kk_date: { milliseconds: Number.POSITIVE_INFINITY } }, WRONG],
			[{ $kk_date: { amount: 1, unit: 'days' } }, WRONG],
			[{ months: 1 }, WRONG],
			// (too long for a number: null in JSON)
			[kk_date.duration(1e300, 'years'), WRONG],
			[JSON.parse(JSON.stringify(kk_date.duration(1e300, 'years'))), WRONG],
			[kk_date.duration(1e15, 'days'), 'Invalid Date'],
			[kk_date.duration(-1e15, 'months'), 'Invalid Date'],
			[{ $kk_date: { milliseconds: 1, amount: '1', unit: 'days' } }, 'Invalid amount for add: 1 (string)'],
			[{ $kk_date: { milliseconds: 1, unit: 'days' } }, 'Invalid amount for add: undefined'],
			[{ $kk_date: { milliseconds: 1, amount: 1, unit: 'day' } }, 'Invalid unit for add: day. Must be one of: '],
			[{ $kk_date: { milliseconds: 1, amount: 1, unit: null } }, 'Invalid unit for add: null. Must be one of: '],
		]) {
			expect(() => date.add(duration)).toThrow(message);
			expect(date.getTime()).toBe(Date.UTC(2024, 1, 10, 12));
		}
	});
});

describe('what is no whole number', () => {
	// ('5' alone would look like a right amount in the message)
	test.each([
		[1.5, '1.5'],
		[-0.5, '-0.5'],
		[Number.NaN, 'NaN'],
		[Number.POSITIVE_INFINITY, 'Infinity'],
		[Number.NEGATIVE_INFINITY, '-Infinity'],
		['5', '5 (string)'],
		['', '(string)'],
		[null, 'null'],
		[undefined, 'undefined'],
		[true, 'true (boolean)'],
		[{}, '[object Object] (object)'],
		[[5], '5 (object)'],
		[5n, '5 (bigint)'],
		[Symbol('5'), 'Symbol(5) (symbol)'],
	])('%p', (time, shown) => {
		expect(() => kk_date.duration(time, 'hours')).toThrow(new Error(`Invalid amount for duration: ${shown}`));
		expect(() => new kk_date('2024-08-23').duration(time)).toThrow(new Error(`Invalid amount for duration: ${shown}`));
	});

	test.each(['day', 'fortnights', '', undefined, null, 'constructor'])('unit %p', (unit) => {
		expect(() => kk_date.duration(0, unit)).toThrow(`Invalid unit for duration: ${unit}. Must be`);
		expect(() => kk_date.duration(-5, unit)).toThrow(`Invalid unit for duration: ${unit}. Must be`);
	});
});
