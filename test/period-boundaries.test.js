const { describe, test, expect, afterAll } = require('@jest/globals');
const { DateTime } = require('luxon');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { runInZone } = require('./helpers/run-in-zone');

// Where the clocks change across a midnight, that is not exactly at it: the start and the end of a day, and
// of the week, month and year that begins with it.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const HOUR = 3600000;
const UNITS = ['days', 'weeks', 'months', 'years'];
const FORMAT = 'YYYY-MM-DD HH:mm:ss.SSS Z';

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
});

/**
 * The same calls through both paths: .tz(), where Intl gives the offsets, and the system timezone, where Date does.
 *
 * @param {string} zone
 * @param {string} body - body of a function (kk_date, make, Z) that returns a JSON value; make(value) gives an instance in the zone
 * @returns {Array<[string, *]>}
 */
function inBothPaths(zone, body) {
	const run = new Function('kk_date', 'make', body);
	const other = zone === 'Asia/Kolkata' ? 'UTC' : 'Asia/Kolkata';
	const make = `(value) => new kk_date(value).tz(${JSON.stringify(zone)})`;
	return [
		['tz()', run(kk_date, (value) => new kk_date(value).tz(zone))],
		['tz() in another system timezone', runInZone(other, `return ((make) => { ${body} })(${make});`)],
		['system timezone', runInZone(zone, `return ((make) => { ${body} })((value) => new kk_date(value));`)],
	];
}

const BOUNDS = `const [unit, instants] = ARGS; return instants.map((iso) => {
	const at = () => make(new Date(iso)).config({ weekStartDay: 0 });
	return [at().startOf(unit).format('${FORMAT}'), at().endOf(unit).format('${FORMAT}')];
});`;

const bounds = (zone, unit, instants) => inBothPaths(zone, BOUNDS.replace('ARGS', JSON.stringify([unit, instants])));

describe('the clocks go back from after midnight to the evening before', () => {
	// The hour before midnight occurs twice. The day ends with the second one, like in moment and Luxon, so it goes
	// on until then: the time after midnight before the change is a part of it, although the clock shows the next date.
	// [zone, unit, start, end, start of the next, end of the next, instants of the first, instants of the second]
	const CHANGES = [
		// 2010-11-07 00:01 -02:30 -> 2010-11-06 23:01 -03:30, a Sunday
		[
			'America/St_Johns',
			'days',
			['2010-11-06 00:00:00.000 -02:30', '2010-11-06 23:59:59.999 -03:30'],
			['2010-11-07 00:00:00.000 -03:30', '2010-11-07 23:59:59.999 -03:30'],
			// noon; 23:30; 00:00 and 00:00:59.999 of the 7th; 23:01, 23:30 and 23:59:59.999 again
			[
				'2010-11-06T14:30:00Z',
				'2010-11-07T02:00:00Z',
				'2010-11-07T02:30:00Z',
				'2010-11-07T02:30:59.999Z',
				'2010-11-07T02:31:00Z',
				'2010-11-07T03:00:00Z',
				'2010-11-07T03:29:59.999Z',
			],
			['2010-11-07T03:30:00Z', '2010-11-07T03:30:30Z', '2010-11-07T15:30:00Z', '2010-11-08T03:29:59.999Z'],
		],
		[
			'America/St_Johns',
			'weeks',
			['2010-10-31 00:00:00.000 -02:30', '2010-11-06 23:59:59.999 -03:30'],
			['2010-11-07 00:00:00.000 -03:30', '2010-11-13 23:59:59.999 -03:30'],
			['2010-11-01T12:00:00Z', '2010-11-07T02:00:00Z', '2010-11-07T02:30:30Z', '2010-11-07T03:00:00Z'],
			['2010-11-07T03:30:00Z', '2010-11-09T12:00:00Z'],
		],
		// 2009-11-01 00:01 -> 2009-10-31 23:01
		[
			'America/St_Johns',
			'months',
			['2009-10-01 00:00:00.000 -02:30', '2009-10-31 23:59:59.999 -03:30'],
			['2009-11-01 00:00:00.000 -03:30', '2009-11-30 23:59:59.999 -03:30'],
			['2009-10-01T02:30:00Z', '2009-10-15T12:00:00Z', '2009-11-01T02:30:30Z', '2009-11-01T03:29:59.999Z'],
			['2009-11-01T03:30:00Z', '2009-11-20T12:00:00Z'],
		],
		// 1944-01-01 00:01 -06:00 -> 1943-12-31 23:01 -07:00
		[
			'America/Phoenix',
			'years',
			['1943-01-01 00:00:00.000 -06:00', '1943-12-31 23:59:59.999 -07:00'],
			['1944-01-01 00:00:00.000 -07:00', '1944-12-31 23:59:59.999 -07:00'],
			['1943-01-01T06:00:00Z', '1943-06-15T12:00:00Z', '1944-01-01T06:00:30Z', '1944-01-01T06:59:59.999Z'],
			['1944-01-01T07:00:00Z', '1944-05-01T12:00:00Z'],
		],
		// 2010-03-05 02:00 +11:00 -> 2010-03-04 23:00 +08:00
		[
			'Antarctica/Casey',
			'days',
			['2010-03-04 00:00:00.000 +11:00', '2010-03-04 23:59:59.999 +08:00'],
			['2010-03-05 00:00:00.000 +08:00', '2010-03-05 23:59:59.999 +08:00'],
			['2010-03-04T02:00:00Z', '2010-03-04T13:30:00Z', '2010-03-04T14:59:59.999Z', '2010-03-04T15:00:00Z', '2010-03-04T15:59:59.999Z'],
			['2010-03-04T16:00:00Z', '2010-03-05T04:00:00Z'],
		],
		// Friday 18 October 1867 twice in Alaska: 1867-10-19 15:33:32 +15:02:19 -> 1867-10-18 15:33:32 -08:57:41
		[
			'America/Juneau',
			'days',
			['1867-10-18 00:00:00.000 +15:02', '1867-10-18 23:59:59.999 -08:57'],
			['1867-10-19 00:00:00.000 -08:57', '1867-10-19 23:59:59.999 -08:57'],
			['1867-10-18T00:00:00Z', '1867-10-18T12:00:00Z', '1867-10-19T00:31:12Z', '1867-10-19T00:31:13Z', '1867-10-19T08:57:40.999Z'],
			['1867-10-19T08:57:41Z', '1867-10-19T20:00:00Z'],
		],
	];

	test.each(CHANGES)('%s, %s', (zone, unit, first, second, instants, later) => {
		for (const [path, found] of bounds(zone, unit, [...instants, ...later])) {
			expect([path, ...found]).toEqual([path, ...instants.map(() => first), ...later.map(() => second)]);
		}
	});

	test('moment and Luxon end the day of an instant in the second hour there, too', () => {
		const instant = Date.UTC(2010, 10, 7, 3); // 23:30 again
		const end = new kk_date(instant).tz('America/St_Johns').endOf('days').getTime();
		expect(end).toBe(Date.UTC(2010, 10, 7, 3, 29, 59, 999));
		expect(moment.tz(instant, 'America/St_Johns').endOf('day').valueOf()).toBe(end);
		expect(DateTime.fromMillis(instant, { zone: 'America/St_Johns' }).endOf('day').toMillis()).toBe(end);
	});

	test('isBetween() with a unit takes the same days', () => {
		const body = `
			const between = (at, start, end) => make(at).isBetween(make(start), make(end), 'days');
			return [
				between('2010-11-07T03:00:00Z', '2010-11-06T15:00:00Z', '2010-11-06T16:00:00Z'), // 23:30 again: still the 6th
				between('2010-11-07T02:30:30Z', '2010-11-06T15:00:00Z', '2010-11-06T16:00:00Z'), // the minute before the change
				between('2010-11-07T02:30:30Z', '2010-11-07T15:00:00Z', '2010-11-07T16:00:00Z'),
				between('2010-11-07T03:30:00Z', '2010-11-06T15:00:00Z', '2010-11-06T16:00:00Z'), // the 7th
				between('2010-11-07T03:30:00Z', '2010-11-07T15:00:00Z', '2010-11-07T16:00:00Z'),
			];`;
		for (const [path, found] of inBothPaths('America/St_Johns', body)) {
			expect([path, ...found]).toEqual([path, true, true, false, false, true]);
		}
	});
});

test('a skipped time with midnight inside: the day starts with its first instant', () => {
	// 1919-03-30 23:30 -05:00 -> 1919-03-31 00:30 -04:00, a Monday (Temporal's startOfDay(); moment and Luxon say 01:00)
	const instants = ['1919-03-31T04:29:59.999Z', '1919-03-31T04:30:00Z', '1919-03-31T04:45:00Z', '1919-03-31T16:00:00Z'];
	const before = ['1919-03-30 00:00:00.000 -05:00', '1919-03-30 23:29:59.999 -05:00'];
	const after = ['1919-03-31 00:30:00.000 -04:00', '1919-03-31 23:59:59.999 -04:00'];
	for (const [path, found] of bounds('America/Toronto', 'days', instants)) {
		expect([path, ...found]).toEqual([path, before, after, after, after]);
	}
	const week = "return make('1919-04-02T12:00:00Z').config({ weekStartDay: 1 }).startOf('weeks').toISOString();";
	for (const [path, found] of inBothPaths('America/Toronto', week)) {
		expect([path, found]).toEqual([path, '1919-03-31T04:30:00.000Z']);
	}
});

test('a midnight that occurs twice within its day: the first one', () => {
	// Cuba, 2024-11-03 01:00 -04:00 -> 00:00 -05:00
	const instants = ['2024-11-03T03:59:59.999Z', '2024-11-03T04:00:00Z', '2024-11-03T04:30:00Z', '2024-11-03T05:30:00Z', '2024-11-03T17:00:00Z'];
	const before = ['2024-11-02 00:00:00.000 -04:00', '2024-11-02 23:59:59.999 -04:00'];
	const after = ['2024-11-03 00:00:00.000 -04:00', '2024-11-03 23:59:59.999 -05:00'];
	for (const [path, found] of bounds('America/Havana', 'days', instants)) {
		expect([path, ...found]).toEqual([path, before, after, after, after, after]);
	}
});

// Every instant lies in one period, and one period follows the other.
const LAW = `
	const wrong = [];
	const bound = (method, ms, unit) => make(ms).config({ weekStartDay })[method](unit).getTime();
	let weekStartDay = 0;
	let checks = 0;
	for (const [from, to, step] of RANGES) {
		for (let ms = from; ms <= to; ms += step) {
			weekStartDay = (weekStartDay + 1) % 7;
			for (const unit of ${JSON.stringify(UNITS)}) {
				const start = bound('startOf', ms, unit);
				const end = bound('endOf', ms, unit);
				checks++;
				if (
					!(start <= ms && ms <= end) ||
					bound('startOf', end + 1, unit) !== end + 1 ||
					bound('endOf', start - 1, unit) !== start - 1 ||
					bound('endOf', start, unit) !== end ||
					bound('startOf', end, unit) !== start
				) {
					wrong.push([unit, weekStartDay, new Date(ms).toISOString(), new Date(start).toISOString(), new Date(end).toISOString()].join(' '));
				}
			}
		}
	}
	return [checks, wrong];`;

describe('the start of a period is not after an instant in it, its end not before, and the next one starts right after it', () => {
	// The changes of the clocks across a midnight, from the data of moment-timezone (its offsets are minutes west of UTC)
	const crossings = new Map();
	for (const name of moment.tz.names()) {
		const { untils, offsets } = moment.tz.zone(name);
		for (let i = 0; i < untils.length - 1; i++) {
			const walls = [untils[i] - offsets[i] * 60000, untils[i] - offsets[i + 1] * 60000];
			const midnight = (Math.floor(Math.min(...walls) / 86400000) + 1) * 86400000;
			if (Number.isFinite(untils[i]) && midnight < Math.max(...walls) - 1000) {
				crossings.set(name, [...(crossings.get(name) ?? []), untils[i]]);
			}
		}
	}

	test('there are timezones where it happened', () => {
		expect([...crossings.keys()]).toEqual(
			expect.arrayContaining(['America/St_Johns', 'America/Goose_Bay', 'America/Moncton', 'America/Phoenix', 'America/Toronto', 'Antarctica/Casey']),
		);
		expect(crossings.get('America/St_Johns')).toHaveLength(24); // every autumn from 1987 to 2010
	});

	test('every change across a midnight in every timezone', () => {
		const run = new Function('make', 'RANGES', LAW);
		const wrong = [];
		for (const [name, changes] of crossings) {
			for (const change of changes) {
				const ranges = [
					[change - 26 * HOUR, change + 26 * HOUR, HOUR],
					[change - 61000, change + 61000, 30500],
				];
				const [checks, failures] = run((ms) => new kk_date(new Date(ms)).tz(name), ranges);
				expect(checks).toBe((53 + 5) * UNITS.length);
				wrong.push(...failures.map((failure) => `${name} ${failure}`));
			}
		}
		expect(wrong).toEqual([]);
	});

	test.each([
		['America/St_Johns', '2009-10-20', '2009-11-12'],
		['America/Goose_Bay', '2010-10-30', '2010-11-15'],
		['America/Phoenix', '1943-12-20', '1944-01-10'],
		['America/Phoenix', '1944-03-25', '1944-04-08'],
		['America/Toronto', '1919-03-20', '1919-04-08'],
		['Antarctica/Casey', '2010-02-25', '2010-03-12'],
		['America/Havana', '2024-10-28', '2024-11-09'],
		['America/Santiago', '2024-09-01', '2024-09-15'],
		['America/New_York', '2024-10-28', '2024-11-09'],
		['Pacific/Apia', '2011-12-25', '2012-01-05'],
	])('%s from %s to %s, as the system timezone and with tz()', (zone, from, to) => {
		const ranges = [[Date.parse(from), Date.parse(to), 1799999]];
		const steps = Math.floor((ranges[0][1] - ranges[0][0]) / ranges[0][2]) + 1;
		for (const [path, found] of inBothPaths(zone, LAW.replace('RANGES', JSON.stringify(ranges)).replaceAll('make(ms)', 'make(new Date(ms))'))) {
			expect([path, ...found]).toEqual([path, steps * UNITS.length, []]);
		}
	});
});
