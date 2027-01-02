const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const vm = require('node:vm');
const moment = require('moment-timezone');
const kk_date = require('../index');
const nopeRedis = require('../nope-redis');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const MAX_MS = 8.64e15; // the last instant a Date can hold

beforeEach(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
	kk_date.caching({ status: false });
});

describe('strict isValid() (moment strict)', () => {
	const strict = (input, template) => kk_date.isValid(input, template, true);

	test('a 2-digit year decides about 29 February, the weekday and day 366', () => {
		const wrong = [];
		for (let year = 0; year < 100; year++) {
			const yy = String(year).padStart(2, '0');
			for (const [input, template] of [
				[`29/02/${yy}`, 'DD/MM/YY'],
				[`29 Feb ${yy}`, 'D MMM YY'],
				[`366 ${yy}`, 'DDD YY'],
				[`Mon 15/01/${yy}`, 'ddd DD/MM/YY'],
				[`Tuesday 15/01/${yy}`, 'dddd DD/MM/YY'],
			]) {
				if (strict(input, template) !== moment(input, template, true).isValid()) {
					wrong.push(`${input} ${template}`);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(strict('29/02/24', 'DD/MM/YY')).toBe(true);
		expect(strict('29/02/23', 'DD/MM/YY')).toBe(false);
		expect(kk_date.isValid('29/02/23', 'DD/MM/YY')).toBe(true); // default mode: shape only
	});

	test('without a year, 29 February and day 366 may exist', () => {
		// moment takes the current year for them: its answer depends on the day the test runs
		for (const [input, template] of [
			['29/02', 'DD/MM'],
			['29 February', 'DD MMMM'],
			['366', 'DDD'],
		]) {
			expect(strict(input, template)).toBe(true);
		}
		expect(strict('30/02', 'DD/MM')).toBe(false);
	});

	test('the number of the weekday has to be that of the date', () => {
		for (let day = 0; day <= 6; day++) {
			const input = `2024-01-17 ${day}`; // a Wednesday
			expect(moment(input, 'YYYY-MM-DD d', true).isValid()).toBe(day === 3);
			expect(strict(input, 'YYYY-MM-DD d')).toBe(day === 3);
			expect(kk_date.isValid(input, 'YYYY-MM-DD d')).toBe(true);
		}
		expect(strict('3', 'd')).toBe(true);
	});

	test.each(['Z', 'ZZ'])('%s takes every notation of an offset', (token) => {
		for (const offset of ['Z', '+03', '+0300', '+03:00', '-05:30', '-0530', '+14:00', '+3', '+030', '03:00', '+0360', '']) {
			const input = `2024-01-15 10:00 ${offset}`;
			const template = `YYYY-MM-DD HH:mm ${token}`;
			// moment does not check the minutes of an offset; kk-date documents 00-59 and at most 14:00
			const expected = offset !== '+0360' && moment(input, template, true).isValid();
			expect(`${offset} ${strict(input, template)}`).toBe(`${offset} ${expected}`);
		}
	});

	test('what format() prints is valid, also with the AM or PM it adds', () => {
		for (const template of ['h:mm', 'hh:mm:ss', 'h', 'DD.MM.YYYY h:mm', 'h:mm, DD.MM.YYYY', 'hh:mm', 'h:mm A', 'h:mm a']) {
			for (const time of ['2024-08-23 09:05:07', '2024-08-23 00:30', '2024-08-23 12:00', '2024-08-23 22:30']) {
				const text = new kk_date(time).format(template);
				for (const mode of [false, true]) {
					expect(`${template} "${text}" ${kk_date.isValid(text, template, mode)}`).toBe(`${template} "${text}" true`);
				}
			}
		}
		// moment's way of writing it, and what is neither
		expect(kk_date.isValid('10:30', 'h:mm', true)).toBe(moment('10:30', 'h:mm', true).isValid());
		for (const text of ['10:30 XM', '10:30PM', '10:30  PM', '10:30 PM PM', '13:30 PM', '10:30 ']) {
			expect(`"${text}" ${kk_date.isValid(text, 'h:mm', true)}`).toBe(`"${text}" false`);
		}
		expect(kk_date.isValid('10:30 PM PM', 'h:mm A')).toBe(false);
		// format() adds nothing to the hours of a 24-hour clock
		for (const template of ['H:mm', 'k:mm', 'HH.mm']) {
			const text = `${new kk_date('2024-08-23 10:30').format(template)} PM`;
			expect(`${text} ${kk_date.isValid(text, template)}`).toBe(`${text} ${moment(text, template, true).isValid()}`);
		}
	});

	test('X and x take signs, X also milliseconds', () => {
		for (const [input, template] of [
			['1705276800', 'X'],
			['-86400', 'X'],
			['1705276800.123', 'X'],
			['1705276800.', 'X'],
			['1.2345', 'X'],
			['1705276800123', 'x'],
			['-1', 'x'],
			['1.5', 'x'],
			['', 'x'],
		]) {
			expect(`${input} ${strict(input, template)}`).toBe(`${input} ${moment(input, template, true).isValid()}`);
		}
		const before1970 = new kk_date(new Date(Date.UTC(1960, 0, 1)));
		expect(strict(`${before1970.format('[]X')}`, 'X')).toBe(true);
	});
});

describe('the timezone functions take every kind of date', () => {
	const instant = Date.UTC(2024, 6, 15, 12);
	const inputs = {
		Date: new Date(instant),
		KkDate: new kk_date(new Date(instant)),
		milliseconds: instant,
		'Unix seconds': instant / 1000,
		'ISO string': '2024-07-15T12:00:00Z',
	};

	test.each(Object.keys(inputs))('%s', (kind) => {
		const date = inputs[kind];
		expect(kk_date.isDST('America/New_York', date)).toBe(true);
		expect(kk_date.getTimezoneOffset('America/New_York', date)).toBe(-4 * 3600000);
		expect(kk_date.getTimezoneAbbreviation('America/New_York', date)).toBe('EDT');
		expect(kk_date.getTimezoneInfo('America/New_York', date)).toMatchObject({ offset: -4 * 3600000, isDST: true, abbreviation: 'EDT' });
		expect(kk_date.convertToTimezone(date, 'America/New_York', 'UTC').getTime()).toBe(instant - 4 * 3600000);
	});

	test('a text without a zone is read in the global timezone, like the constructor reads it', () => {
		// 2024-03-10 02:30 in Istanbul is 23:30Z the day before: New York is still on standard time
		kk_date.setTimezone('Europe/Istanbul');
		expect(kk_date.isDST('America/New_York', '2024-03-10 09:59')).toBe(false);
		expect(kk_date.isDST('America/New_York', '2024-03-10 10:00')).toBe(true);
	});

	test('without a date it is now', () => {
		expect(kk_date.getTimezoneOffset('Asia/Tokyo')).toBe(9 * 3600000);
		expect(kk_date.getTimezoneOffset('Asia/Tokyo', undefined)).toBe(9 * 3600000);
	});

	test.each([new Date(Number.NaN), 'not a date', null, Number.NaN])('%p is an invalid date, not an invalid timezone', (date) => {
		for (const call of [
			() => kk_date.isDST('UTC', date),
			() => kk_date.getTimezoneOffset('UTC', date),
			() => kk_date.getTimezoneAbbreviation('UTC', date),
			() => kk_date.getTimezoneInfo('UTC', date),
			() => kk_date.convertToTimezone(date, 'UTC', 'Asia/Tokyo'),
		]) {
			expect(call).toThrow('Invalid Date');
			expect(call).not.toThrow('Invalid timezone');
		}
	});

	test('an unknown timezone is still answered as before', () => {
		expect(kk_date.isDST('Not/AZone', new Date(instant))).toBe(false);
		expect(kk_date.getTimezoneAbbreviation('Not/AZone', new Date(instant))).toBe('Not/AZone');
		expect(() => kk_date.getTimezoneOffset('Not/AZone', new Date(instant))).toThrow('Invalid timezone: Not/AZone');
	});
});

describe('dates from another realm or another copy of the library', () => {
	test('a Date of another realm keeps its milliseconds', () => {
		const instant = 1705276800123;
		const foreign = vm.runInNewContext(`new Date(${instant})`);
		expect(foreign instanceof Date).toBe(false);
		expect(new kk_date(foreign).getTime()).toBe(instant);
		expect(new kk_date(foreign).detected_format).toBe('now');
		expect(new kk_date(instant).isSame(foreign)).toBe(true);
		expect(new kk_date(instant - 1).isBefore(foreign)).toBe(true);
		expect(new kk_date(instant).diff(foreign, 'seconds', true)).toBe(0);
		expect(() => new kk_date(vm.runInNewContext('new Date(NaN)'))).toThrow('Invalid Date');
	});

	test('an instance of another copy is cloned exactly', () => {
		let other;
		jest.isolateModules(() => {
			other = require('../index');
		});
		expect(other).not.toBe(kk_date);
		const original = new other(new Date(1705276800123));
		expect(new kk_date(original).getTime()).toBe(1705276800123);
		expect(new kk_date(original).detected_format).toBe('kkDate');
	});

	test('other objects are read by their text, as before', () => {
		expect(new kk_date({ toString: () => '2024-01-15' }).format('YYYY-MM-DD')).toBe('2024-01-15');
		expect(() => new kk_date({})).toThrow('Invalid Date');
		expect(() => new kk_date({ getTime: () => 5 })).toThrow('Invalid Date');
	});
});

describe('numbers outside the range of Date', () => {
	test.each([9e15, -9e15, 1e21, Number.MAX_SAFE_INTEGER])('comparing with %p throws like the constructor', (value) => {
		expect(() => new kk_date(value)).toThrow('Invalid Date');
		for (const method of ['isBefore', 'isAfter', 'isSame', 'isSameOrBefore', 'isSameOrAfter']) {
			expect(() => new kk_date(0)[method](value)).toThrow('Invalid Date');
		}
	});

	test('up to 10 digits are Unix seconds, more are milliseconds; a minus is no digit', () => {
		for (const [value, ms] of [
			[9999999999, 9999999999000],
			[10000000000, 10000000000],
			[-999999999, -999999999000],
			[-1000000000, -1000000000000],
			[-1262304000, Date.UTC(1930, 0, 1)],
			[-9999999999, -9999999999000],
			[-9999999999.5, -9999999999500],
			[-10000000000, -10000000000],
			[1700000000.5, 1700000000500],
			[-0.25, -250],
			[0, 0],
		]) {
			expect(new kk_date(value).getTime()).toBe(ms);
			expect(new kk_date(new Date(ms)).isSame(value)).toBe(true);
		}
	});

	test('what format("X") returns is the same instant again, on every day of the years 1653 to 2286', () => {
		const DAY = 86400;
		const wrong = [];
		let count = 0;
		// (the days whose first second has ten digits: 11 February 1653 to 20 November 2286)
		for (let seconds = -Math.floor(9999999999 / DAY) * DAY; seconds <= 9999999999; seconds += DAY) {
			count++;
			const number = new kk_date(new Date(seconds * 1000)).format('X');
			if (number !== seconds || new kk_date(number).getTime() !== seconds * 1000) {
				wrong.push(seconds);
			}
		}
		expect(count).toBe(231481);
		expect(wrong).toEqual([]);
	});

	test('the ends of the range compare', () => {
		expect(new kk_date(0).isBefore(MAX_MS)).toBe(true);
		expect(new kk_date(0).isAfter(-MAX_MS)).toBe(true);
	});

	test('months and years up to the ends of the range', () => {
		// by hand, since moment itself gives -0 for some of them: 12 * years + months, one less when the
		// day of the month is not reached. The range is 20 April -271821 to 13 September 275760.
		kk_date.config({ timezone: 'UTC' });
		for (const [a, b, months] of [
			[0, MAX_MS, 12 * (275760 - 1970) + 8], // from 1 January 1970
			[Date.UTC(2024, 0, 31), MAX_MS, 12 * (275760 - 2024) + 8 - 1],
			[Date.UTC(2024, 8, 13), MAX_MS, 12 * (275760 - 2024)],
			[-MAX_MS, 0, 12 * (1970 + 271821) - 3 - 1],
			[-MAX_MS, MAX_MS, 12 * (275760 + 271821) + 5 - 1],
		]) {
			expect([new kk_date(a).diff(b, 'months'), new kk_date(b).diff(a, 'months')]).toEqual([months, -months]);
			expect([new kk_date(a).diff(b, 'years'), new kk_date(b).diff(a, 'years')]).toEqual([Math.floor(months / 12), -Math.floor(months / 12)]);
		}
	});
});

test('a month difference where the wall clock is beyond the range of Date', () => {
	// in Tokyo the last instant is 9:00 on 13 September 275760, which no Date can hold as a wall clock. Temporal
	// (ZonedDateTime#until) gives the same months; the years are twelfths of them
	kk_date.config({ timezone: 'Asia/Tokyo' });
	const months = 12 * (275760 - 1970) + 8;
	for (const [unit, expected] of [
		['months', months],
		['years', Math.floor(months / 12)],
	]) {
		expect(new kk_date(0).diff(MAX_MS, unit)).toBe(expected);
		expect(new kk_date(MAX_MS).diff(0, unit)).toBe(-expected);
	}
	const tenHours = 10 * 3600000;
	expect(new kk_date(0).diff(MAX_MS - tenHours, 'months')).toBe(months);
});

test('fractions of a month next to the end of the range', () => {
	// the anchor (30 September 275760) is beyond it. The calendar repeats every 400 years
	kk_date.config({ timezone: 'UTC' });
	const cycles = (275760 - 2160) * 12;
	for (const [from, missingDays] of [
		[Date.UTC(2024, 7, 31), 17], // of the 30 days from 31 August to 30 September
		[Date.UTC(1960, 7, 31, 18), 17.75],
	]) {
		const expected = moment.utc('2160-09-13').diff(moment.utc(from), 'months', true) + cycles;
		expect(expected % 1).toBeCloseTo(1 - missingDays / 30, 6);
		expect(new kk_date(new Date(from)).diff(MAX_MS, 'months', true)).toBeCloseTo(expected, 6);
	}
});

test('getTimezoneInfo() looks at the year on the clock of the timezone', () => {
	// The last daylight saving time of Brazil ended in February 2019: 2020 has none
	const info = (iso) => kk_date.getTimezoneInfo('America/Sao_Paulo', new Date(iso));
	expect(info('2020-01-01T02:59:59Z')).toMatchObject({ standardOffset: -3 * 3600000, daylightOffset: -2 * 3600000 });
	expect(info('2020-01-01T03:00:00Z')).toMatchObject({ standardOffset: -3 * 3600000, daylightOffset: -3 * 3600000 });
});

test('getTimezoneInfo() of the years 0-99 does not look at 1900-1999', () => {
	const date = new Date(0);
	date.setUTCFullYear(50, 5, 1);
	const localMeanTime = (9 * 3600 + 18 * 60 + 59) * 1000; // Tokyo before 1888
	expect(kk_date.getTimezoneInfo('Asia/Tokyo', date)).toMatchObject({
		offset: localMeanTime,
		standardOffset: localMeanTime,
		daylightOffset: localMeanTime,
		isDST: false,
	});
});

describe('nope-redis', () => {
	test('the time to live is taken as it is given', () => {
		try {
			for (const [ttl, expected] of [
				[3600, 3600],
				[90.7, 90],
				[1e21, 1e21],
				[Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY],
				[0.5, 1],
			]) {
				nopeRedis.config({ defaultTtl: ttl });
				expect(nopeRedis.stats().defaultTtl).toBe(expected);
			}
			nopeRedis.config({ defaultTtl: 3600 });
			for (const ignored of [0, -5, Number.NaN, '60', null]) {
				nopeRedis.config({ defaultTtl: ignored });
				expect(nopeRedis.stats().defaultTtl).toBe(3600);
			}
		} finally {
			nopeRedis.config({ defaultTtl: 1300 });
		}
	});

	test('an entry with an endless time to live stays', () => {
		kk_date.caching({ status: true });
		nopeRedis.setItemSync('endless', 'value', Number.POSITIVE_INFINITY);
		nopeRedis.setItemSync('a century', 'value', 100 * 366 * 86400);
		jest.useFakeTimers({ now: 8.64e15 }); // (the last instant of Date)
		try {
			expect([nopeRedis.getItem('endless'), nopeRedis.getItem('a century')]).toEqual(['value', null]);
		} finally {
			jest.useRealTimers();
		}
	});

	test('the reported size counts every value once', () => {
		kk_date.caching({ status: false });
		kk_date.caching({ status: true });
		const shared = { a: 'xy', b: true };
		nopeRedis.setItemSync('one', shared);
		nopeRedis.setItemSync('two', shared);
		// 2 entries with a key of 3 characters, hit and expires_at (8 bytes each), the shared object once: 2 * 2 + 4
		expect(nopeRedis.stats({ showSize: true }).size).toBe(`${2 * (6 + 16) + 8} bytes`);
	});
});

// 1073748534.758 * 1000 is 1073748534757.9999 in floating point, and Date takes the integer part
test('a timestamp in seconds with a fraction keeps its milliseconds', () => {
	const wrong = [];
	for (let i = 0; i < 20000; i++) {
		const ms = 1073748534758 + i * 86413;
		const seconds = Number(`${Math.floor(ms / 1000)}.${String(ms % 1000).padStart(3, '0')}`);
		if (new kk_date(seconds).getTime() !== ms) {
			wrong.push(seconds);
		}
	}
	expect(wrong).toEqual([]);
	expect(Math.trunc(1073748534.758 * 1000)).toBe(1073748534757);
});

// The last microsecond of a day, as Python (time.max) and PostgreSQL (extract(epoch from …)) give it, was the next day
test('digits behind the milliseconds of a timestamp in seconds are cut off, as in a text', () => {
	for (const [seconds, text] of [
		[1724457599.999999, '2024-08-23T23:59:59.999999Z'],
		[1724457599.9995, '2024-08-23T23:59:59.9995Z'],
		[1724457600.000001, '2024-08-24T00:00:00.000001Z'],
		[0.999999, '1970-01-01T00:00:00.999999Z'],
		[-0.000001, '1969-12-31T23:59:59.999999Z'],
		[-86400.0005, '1969-12-30T23:59:59.9995Z'],
		[-999999999.000001, '1938-04-24T22:13:20.999999Z'],
	]) {
		const expected = `${text.slice(0, 23)}Z`;
		expect([seconds, new kk_date(seconds).toISOString(), new kk_date(text).toISOString()]).toEqual([seconds, expected, expected]);
		expect(new kk_date(seconds).isSame(text)).toBe(true);
		expect(new kk_date(text).diff(seconds, 'milliseconds')).toBe(0);
	}
	// any time with microseconds, from whole numbers
	const wrong = [];
	for (let i = 0; i < 20000; i++) {
		const second = -999999000 + i * 200003;
		const micros = (i * 7919 + 1) % 1000000;
		const digits = String(second < 0 ? 1000000 - micros : micros).padStart(6, '0');
		const value = Number(second < 0 ? `-${-second - 1}.${digits}` : `${second}.${digits}`);
		if (new kk_date(value).getTime() !== second * 1000 + Math.floor(micros / 1000)) {
			wrong.push(value);
		}
	}
	expect(wrong).toEqual([]);
});
