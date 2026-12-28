const { describe, test, expect, afterAll, afterEach, jest: jestObject } = require('@jest/globals');
const kk_date = require('../index');
const { runInZone } = require('./helpers/run-in-zone');
const { implementations } = require('./helpers/temporal');

// The first and the last instants a Date can hold, 20 April -271821 and 13 September 275760 (00:00 UTC). In the
// timezones west and east of UTC, the clock shows a time beyond them there: what is calculated with it has to be right
// as long as the result is an instant a Date can hold, and 'Invalid Date' otherwise.
//
// The expected values are those of Temporal 273,600 years nearer, in 1779 and 2160: the calendar repeats every 400 years, so
// do the rules of the timezones for the future, and before the 1800s every timezone was on its local mean time. (Next to
// the ends themselves, the polyfill of Temporal has errors of its own.)
const [[, Temporal]] = implementations;

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const MAX_MS = 8.64e15;
const HOUR = 3600000;
const DAY = 24 * HOUR;
const NEARER_YEARS = 273600;
const NEARER_MS = (NEARER_YEARS / 400) * 146097 * DAY;
const ZONES = ['UTC', 'Asia/Tokyo', 'America/New_York', 'America/Santiago', 'Pacific/Kiritimati'];

afterEach(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
	kk_date.caching({ status: false });
	jestObject.restoreAllMocks();
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
});

// instants up to two and a half days and up to 40 days from the ends
const INSTANTS = [-1, 1].flatMap((sign) =>
	[0, 1, 4, 8, 9, 13, 14, 15, 23, 24, 25, 33, 47, 60, 7 * 24, 11 * 24 + 1, 12 * 24 + 1, 30 * 24, 40 * 24 + 5].map(
		(hours) => sign * (MAX_MS - hours * HOUR),
	),
);

const nearer = (ms, zone) => Temporal.Instant.fromEpochMilliseconds(ms - Math.sign(ms) * NEARER_MS).toZonedDateTimeISO(zone);

/**
 * @param {number} sign - of the end the date is next to
 * @param {{epochMilliseconds: number}} date - nearer
 * @param {number} [plus=0]
 * @returns {number|string}
 */
function instantOf(sign, date, plus = 0) {
	const ms = date.epochMilliseconds + sign * NEARER_MS + plus;
	return Math.abs(ms) <= MAX_MS ? ms : 'Invalid Date';
}

/**
 * Compares what `body` returns for every instant and argument in both paths: with tz(), where Intl gives the offsets, and
 * in the system timezone, where Date does.
 *
 * @param {string} zone
 * @param {string} body - body of a function (make, ms, argument), make(ms) gives an instance in the zone
 * @param {Array<*>} args
 * @param {function(number, *): *} expected
 */
function compareInBothPaths(zone, body, args, expected) {
	const script = `
		const call = (make, ms, argument) => { ${body} };
		const all = (make) => ${JSON.stringify(INSTANTS)}.map((ms) => ${JSON.stringify(args)}.map((argument) => {
			try {
				const value = call(make, ms, argument);
				return Number.isNaN(value) ? 'NaN' : value;
			} catch (error) {
				return error.message;
			}
		}));`;
	const wanted = INSTANTS.map((ms) => args.map((argument) => expected(ms, argument)));
	const withTz = `${script} return all((ms) => new kk_date(new Date(ms)).tz(${JSON.stringify(zone)}));`;
	expect(['tz()', new Function('kk_date', withTz)(kk_date)]).toEqual(['tz()', wanted]);
	expect(['system timezone', runInZone(zone, `${script} return all((ms) => new kk_date(new Date(ms)));`)]).toEqual(['system timezone', wanted]);
}

describe.each(ZONES)('%s', (zone) => {
	test('get() gives every field', () => {
		compareInBothPaths(zone, 'return make(ms).get(argument);', ['years', 'months', 'days', 'hours', 'minutes', 'seconds'], (ms, unit) => {
			const { year, month, day, hour, minute, second } = nearer(ms, zone);
			return { years: year + Math.sign(ms) * NEARER_YEARS, months: month - 1, days: day, hours: hour, minutes: minute, seconds: second }[unit];
		});
	});

	test('add() in units of the calendar', () => {
		const steps = [
			[1, 'days'],
			[-1, 'days'],
			[3, 'days'],
			[-13, 'days'],
			[1, 'weeks'],
			[-1, 'weeks'],
			[1, 'months'],
			[-1, 'months'],
			[14, 'months'],
			[1, 'years'],
			[-1, 'years'],
		];
		compareInBothPaths(zone, 'return make(ms).add(...argument).getTime();', steps, (ms, [amount, unit]) =>
			instantOf(Math.sign(ms), nearer(ms, zone).add({ [unit]: amount })),
		);
	});

	test('set()', () => {
		const steps = [
			['hours', 0],
			['hours', 20],
			['days', 1],
			['days', 12],
			['days', 21],
			['months', 5], // June
			['months', 7],
			['years', 1], // that many years from the end
			['years', 0],
		];
		const body = `const [unit, value] = argument;
			return make(ms).set(unit, unit === 'years' ? (ms < 0 ? -271821 + value : 275760 - value) : value).getTime();`;
		compareInBothPaths(zone, body, steps, (ms, [unit, value]) => {
			const sign = Math.sign(ms);
			const date = nearer(ms, zone);
			const field = {
				hours: { hour: value },
				days: { day: value },
				months: { month: value + 1 },
				years: { year: (ms < 0 ? 1779 : 2160) - sign * value },
			};
			return instantOf(sign, date.with(field[unit]));
		});
	});

	test('startOf() and endOf()', () => {
		const calls = ['days', 'weeks', 'months', 'years'].flatMap((unit) => [
			['startOf', unit],
			['endOf', unit],
		]);
		const firstDay = {
			days: (date) => date,
			weeks: (date) => date.subtract({ days: date.dayOfWeek % 7 }),
			months: (date) => date.with({ day: 1 }),
			years: (date) => date.with({ month: 1, day: 1 }),
		};
		compareInBothPaths(zone, 'return make(ms).config({ weekStartDay: 0 })[argument[0]](argument[1]).getTime();', calls, (ms, [method, unit]) => {
			const first = firstDay[unit](nearer(ms, zone).toPlainDate());
			return method === 'startOf'
				? instantOf(Math.sign(ms), first.toZonedDateTime(zone))
				: instantOf(Math.sign(ms), first.add({ [unit]: 1 }).toZonedDateTime(zone), -1);
		});
	});

	test('diff() in both directions', () => {
		const others = [Date.UTC(1970, 0, 15), Date.UTC(2024, 1, 15, 12)];
		const body = `const other = make(argument), date = make(ms);
			return ['days', 'weeks', 'months', 'years'].flatMap((unit) => [date.diff(other, unit), other.diff(date, unit)]);`;
		compareInBothPaths(zone, body, others, (ms, other) => {
			const date = nearer(ms, zone);
			const otherDate = Temporal.Instant.fromEpochMilliseconds(other).toZonedDateTimeISO(zone);
			const days = Math.trunc((other + otherDate.offsetNanoseconds / 1e6 - ms - date.offsetNanoseconds / 1e6) / DAY);
			const { years, months } = date.toPlainDateTime().until(otherDate.toPlainDateTime(), { largestUnit: 'years' });
			const allYears = years - Math.sign(ms) * NEARER_YEARS;
			return [days, Math.trunc(days / 7), allYears * 12 + months, allYears].flatMap((value) => [value, -value]);
		});
	});

	test('diff_range() lists every date', () => {
		// (`later`: on the last day, the time of day can lie beyond the end)
		const body = `const [unit, later] = argument;
			const [start, end] = ms < 0 ? [ms, ms + ${50 * DAY}] : [ms - ${50 * DAY}, ms];
			return make(start + later).diff_range(make(end), unit);`;
		const args = ['days', 'weeks', 'months'].flatMap((unit) => [0, 5 * HOUR].map((later) => [unit, later]));
		let beyond = 0;
		compareInBothPaths(zone, body, args, (ms, [unit, later]) => {
			const sign = Math.sign(ms);
			const [start, end] = (ms < 0 ? [ms, ms + 50 * DAY] : [ms - 50 * DAY, ms]).map((instant, i) => nearer(instant + (i === 0 ? later : 0), zone));
			const dates = [];
			for (let n = 0; ; n++) {
				const step = start.add({ [unit]: n });
				if (Temporal.PlainDate.compare(step.toPlainDate(), end.toPlainDate()) > 0) {
					return dates;
				}
				if (instantOf(sign, step) === 'Invalid Date') {
					beyond++;
					return 'Invalid Date'; // the last date begins in the range, but the time of day of the start is beyond it
				}
				dates.push(`${step.year + sign * NEARER_YEARS}${step.toPlainDate().toString().slice(4)}`);
			}
		});
		// (in Santiago, the clocks are put forward in these 50 days: the last time of day is an hour earlier)
		expect(beyond > 0).toBe(zone !== 'America/Santiago');
	});

	test('fromNow()', () => {
		const now = Date.UTC(2026, 11, 28);
		const script = (make) => `return ${JSON.stringify(INSTANTS)}.map((ms) => (${make}).fromNow());`;
		// 273,733.7 years to the end, 273,847.7 from the start
		const expected = INSTANTS.map((ms) => (ms < 0 ? '273,848 years ago' : 'in 273,734 years'));
		jestObject.spyOn(Date, 'now').mockReturnValue(now);
		expect(new Function('kk_date', script(`new kk_date(new Date(ms)).tz('${zone}')`))(kk_date)).toEqual(expected);
		expect(runInZone(zone, script('new kk_date(new Date(ms))'), now)).toEqual(expected);
	});
});

describe('the constructor gives a valid instance or throws', () => {
	const TIMES = ['00:00', '05:30', '09:00', '09:01', '14:00', '18:30', '23:59'];
	const DATES = ['+275760-09-12', '+275760-09-13', '+275760-09-14', '-271821-04-19', '-271821-04-20', '-271821-04-21'];
	const TEXTS = DATES.flatMap((date) => TIMES.map((time) => `${date}T${time}:00`));
	const DISAMBIGUATIONS = ['compatible', 'earlier', 'later', 'reject'];
	const expected = (zone) =>
		TEXTS.map((text) => {
			const sign = text[0] === '-' ? -1 : 1;
			const year = Number(text.slice(0, 7)) - sign * NEARER_YEARS;
			return instantOf(sign, Temporal.PlainDateTime.from(`${year}${text.slice(7)}`).toZonedDateTime(zone));
		});
	const read = `const read = (texts, options) => texts.map((text) => {
		try {
			const date = new kk_date(text, options);
			return date.isValid() ? date.getTime() : 'an invalid instance';
		} catch (error) {
			return error.message;
		}
	});`;
	const readAll = new Function('kk_date', 'texts', 'options', `${read} return read(texts, options);`);

	test('the expected instants', () => {
		// Tokyo is at +09:00, and was at +09:18:59
		expect(expected('UTC').filter(Number.isFinite)).toHaveLength(7 + 1 + 0 + 0 + 7 + 7);
		expect(expected('Asia/Tokyo').filter(Number.isFinite)).toHaveLength(7 + 3 + 0 + 0 + 3 + 7);
		expect(expected('Asia/Tokyo')[TEXTS.indexOf('+275760-09-13T09:00:00')]).toBe(MAX_MS);
		// New York is at -04:00 in September, and was at -04:56:02
		expect(expected('America/New_York').filter(Number.isFinite)).toHaveLength(6 + 0 + 0 + 1 + 7 + 7);
	});

	test.each(ZONES)('with the timezone %s, whatever that of the system', (zone) => {
		for (const disambiguation of DISAMBIGUATIONS) {
			const options = { timezone: zone, disambiguation };
			expect([disambiguation, readAll(kk_date, TEXTS, options)]).toEqual([disambiguation, expected(zone)]);
		}
		const script = `${read} return ${JSON.stringify(DISAMBIGUATIONS)}.map((disambiguation) =>
			read(${JSON.stringify(TEXTS)}, { timezone: ${JSON.stringify(zone)}, disambiguation }));`;
		for (const system of ['Asia/Tokyo', 'America/New_York']) {
			expect([system, runInZone(system, script)]).toEqual([system, DISAMBIGUATIONS.map(() => expected(zone))]);
		}
	});

	test.each(ZONES)('with the global timezone %s, also from the cache', (zone) => {
		kk_date.setTimezone(zone);
		expect(readAll(kk_date, TEXTS)).toEqual(expected(zone));
		kk_date.caching({ status: true });
		expect(readAll(kk_date, TEXTS)).toEqual(expected(zone));
		expect(readAll(kk_date, TEXTS)).toEqual(expected(zone));
		// a text that is no date in one timezone can be one in another
		kk_date.setTimezone('Asia/Tokyo');
		expect(readAll(kk_date, TEXTS)).toEqual(expected('Asia/Tokyo'));
	});

	test('in the system timezone', () => {
		for (const zone of ['Asia/Tokyo', 'America/New_York']) {
			for (const status of [false, true]) {
				const script = `${read} kk_date.caching({ status: ${status} }); return [1, 2].map(() => read(${JSON.stringify(TEXTS)}));`;
				expect([zone, status, runInZone(zone, script)]).toEqual([zone, status, [expected(zone), expected(zone)]]);
			}
		}
	});
});

// Like the setters of Date, set() takes the integer part. Next to the ends the year is set 400 years nearer, where the
// sign of the number can be another one: 100.5 was -299.5 there, whose integer part is one year later.
test('set() takes the integer part of a year next to the ends, too', () => {
	kk_date.config({ timezone: 'UTC' });
	for (const ms of [MAX_MS, -MAX_MS, 0]) {
		for (const year of [100.5, 399.9, 2024.5, 0.5, -0.5, -100.5, -399.9]) {
			const expected = new Date(ms);
			expected.setUTCFullYear(year);
			expect(`${ms} ${year} ${new kk_date(new Date(ms)).set('years', year).getTime()}`).toBe(`${ms} ${year} ${expected.getTime()}`);
		}
	}
});
