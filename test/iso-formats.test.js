const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const { DateTime } = require('luxon');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { otherSpelling } = require('../src/parse/spellings');
const { countIntlCalls } = require('./helpers/count-intl-calls');
const { runInZone } = require('./helpers/run-in-zone');
const { implementations } = require('./helpers/temporal');

// The notations of ISO 8601 that Date does not read, leap seconds (RFC 3339), the timezone behind a date (RFC 9557), and
// the notations of common systems. The expected values are those of Temporal, where it reads the text, else of Luxon and moment.

const [[, Temporal]] = implementations;
const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const DEFAULTS = { timezone: SYSTEM_TIMEZONE, locale: 'en', strict: false, disambiguation: 'compatible' };

beforeEach(() => {
	kk_date.config({ ...DEFAULTS, timezone: 'UTC' });
});

afterAll(() => {
	kk_date.config(DEFAULTS);
	kk_date.caching({ status: false });
});

/** The instant kk-date reads as an ISO text, or the message of its error */
function read(...input) {
	try {
		return new Date(new kk_date(...input).getTime()).toISOString();
	} catch (error) {
		return error.message;
	}
}

const iso = (ms) => new Date(ms).toISOString();
const instantOf = (text) => iso(Temporal.Instant.from(text).epochMilliseconds);
const wallClockOf = (text) => iso(Temporal.PlainDateTime.from(text).toZonedDateTime('UTC').epochMilliseconds);
const zonedInstantOf = (text, options) => iso(Temporal.ZonedDateTime.from(text, options).epochMilliseconds);

/** The texts for which kk-date reads something else than expected, with both */
function differences(texts, expected, ...options) {
	return texts.map((text) => [text, read(text, ...options), expected(text)]).filter(([, actual, wanted]) => actual !== wanted);
}

// A generator with a seed, for the same dates in every run
function randomNumbers(seed) {
	let state = seed;
	return (count) => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return Math.floor((state / 4294967296) * count);
	};
}

describe('date and time without separators, and other precisions', () => {
	const DATES = ['2024-08-23', '20240823', '1583-10-15', '09871231', '0050-03-01', '+012024-08-23', '+0120240823', '-000090-08-23', '-0000900823'];
	const TIMES = ['10', '1030', '10:30', '103015', '10:30:15'];
	const FRACTIONS = ['', '.1', '.12', '.123', '.123456', '.123456789', '.999999999', ',5', ',123', ',000999'];
	const OFFSETS = ['Z', 'z', '+03', '-03', '+0300', '+05:30', '-0930', '-00', '-00:00', '+23:59', '-23:59', '+01:55:52', '-005000', '+00'];

	function texts(offsets) {
		const list = [];
		for (const date of DATES) {
			for (const time of TIMES) {
				for (const fraction of time.length >= 6 ? FRACTIONS : ['']) {
					for (const offset of offsets) {
						list.push(`${date}T${time}${fraction}${offset}`, `${date}t${time}${fraction}${offset}`);
					}
				}
			}
		}
		return list;
	}

	test('with an offset it is an instant', () => {
		const list = texts(OFFSETS);
		expect(list.length).toBe(9 * (3 + 2 * 10) * 14 * 2);
		expect(differences(list, instantOf)).toEqual([]);
		for (const text of ['20240823T103000Z', '20240823T103000+03', '2024-08-23T10:30:00,123Z', '2024-08-23T10Z']) {
			expect(`${text} ${new kk_date(text).detected_format}`).toBe(`${text} ISO8601`);
		}
	});

	test('without one it is a wall clock, in the global timezone and in that of the option', () => {
		const list = texts(['']);
		expect(list.length).toBe(9 * (3 + 2 * 10) * 2);
		expect(differences(list, wallClockOf)).toEqual([]);
		const inTokyo = (text) => iso(Temporal.PlainDateTime.from(text).toZonedDateTime('Asia/Tokyo').epochMilliseconds);
		expect(differences(list, inTokyo, { timezone: 'Asia/Tokyo' })).toEqual([]);
		kk_date.config({ timezone: 'Asia/Tokyo' });
		expect(differences(list, inTokyo)).toEqual([]);
		expect(new kk_date('20240823T103000').detected_format).toBe(null);
	});

	test('with a space the time has colons', () => {
		const list = [
			'20240823 10:30', // SQL Server
			'20240823 10:30:15',
			'20240823 10:30:15.123',
			'2024-08-23 10:30:15,123', // logging of Python, log4j
			'2024-08-23 10:30:15,123456',
		];
		expect(differences(list, wallClockOf)).toEqual([]);
		expect(read('2024-08-23 10:30:15,123+03')).toBe('2024-08-23T07:30:15.123Z');
		expect(read('2024-08-23 10:30:15,123 +0300')).toBe('2024-08-23T07:30:15.123Z');
		expect(read('1800-01-01 10:00:00+01:55:52')).toBe('1800-01-01T08:04:08.000Z'); // PostgreSQL
		for (const text of [
			'20240823 1030',
			'20240823 103015',
			'2024-08-23 1030',
			'2024-08-23 103015',
			'2024-08-23 10+03',
			'2024-08-23 10:30 [Europe/Istanbul]',
			'20240823 10',
			'16000823 10:30',
			'53240811 10:30',
			'0023-10-11 12:13',
		]) {
			expect(`${text} ${read(text)}`).toBe(`${text} Invalid Date`);
		}
	});

	// What Go, .NET and SQL Server print for a time that was never set. (Another year below 100 is rather one of two digits, see above)
	test('the first day of the year 1 has a time behind a space as well', () => {
		for (const text of ['0001-01-01', '0001-01-01T00:00:00', '0001-01-01 00:00:00', '0001-01-01 00:00', '0001-01-01 00:00:00 +0000 UTC']) {
			expect(`${text} ${read(text)}`).toBe(`${text} 0001-01-01T00:00:00.000Z`);
		}
		expect(read('0001-01-01 10:30:15.5')).toBe('0001-01-01T10:30:15.500Z');
	});

	// "20240823 10:30" and "20240823 10:30+03:00" were read, and nothing else behind the time
	test('eight digits have everything behind their time that a date with dashes has', () => {
		for (const [time, expected] of [
			['10:30 UTC', '10:30:00.000'],
			['10:30:15 GMT', '10:30:15.000'],
			['10:30 GMT+3', '07:30:00.000'],
			['10:30 (UTC)', '10:30:00.000'],
			['10:30 (note)', '10:30:00.000'],
			['10:30 EST', '15:30:00.000'],
			['02:30 PM', '14:30:00.000'],
			['2:30:15.5 pm', '14:30:15.500'],
			['12:30 AM', '00:30:00.000'],
			['9:05 AM UTC', '09:05:00.000'],
		]) {
			for (const date of ['20240823', '2024-08-23']) {
				expect([date, time, read(`${date} ${time}`), read(`${date} ${time}`, { strict: true })]).toEqual([
					date,
					time,
					`2024-08-23T${expected}Z`,
					`2024-08-23T${expected}Z`,
				]);
			}
		}
		// a day that does not exist, a number of something else, a range, two times
		for (const text of [
			...['20240230 10:30 UTC', '20241323 2:30 PM', '12340823 10:30 UTC', '20240823 1030 UTC', '20240823 10:30-12:00', '20240823 10:30-04:00 (x)'],
			...['20240823 10:30 11:30 AM', '20240823 10:30 CEST', '20240823 10:30 foo', '20240823 14:30 PM', '120240823 10:30 UTC'],
		]) {
			expect(`${text} ${read(text)}`).toBe(`${text} Invalid Date`);
		}
	});

	test('24:00 is the end of the day, like in the other formats', () => {
		for (const text of ['20240823T24', '20240823T2400', '20240823T240000', '2024-08-23T24:00:00,000', '2024-W34-5T24:00', '2024-236T24:00']) {
			expect(`${text} ${read(text)}`).toBe(`${text} 2024-08-24T00:00:00.000Z`);
			expect(DateTime.fromISO(text, { zone: 'utc' }).toMillis()).toBe(Date.UTC(2024, 7, 24));
			expect(read(text, { strict: true })).toBe('2024-08-24T00:00:00.000Z');
		}
		for (const text of ['20240823T2401', '20240823T240001', '2024-08-23T24:00:00,001', '2024-08-23T24:00:00,0000001Z', '20240823T25']) {
			expect(`${text} ${read(text)}`).toBe(`${text} Invalid Date`);
		}
	});

	test('a fraction with more than nine digits', () => {
		// (V8 takes the first nine digits that count: 123 ms)
		expect(read('2024-08-23T10:30:00.0001234567891Z')).toBe('2024-08-23T10:30:00.000Z');
		expect(read('2024-08-23T10:30:00.9999999999999999999999Z')).toBe('2024-08-23T10:30:00.999Z');
		expect(read(`2024-08-23T10:30:00.1${'0'.repeat(5000)}Z`)).toBe('2024-08-23T10:30:00.100Z');
	});

	// Trino prints a timestamp(12) as "2001-08-22 03:04:05.321 UTC" with twelve digits
	test('the same in the other notations: the first three digits count, whatever comes behind them', () => {
		const dates = [
			'2024-08-23 10:30:15',
			'23.08.2024 10:30:15',
			'8/23/2024 10:30:15',
			'23 Aug 2024 10:30:15',
			'Fri, 23 Aug 2024 10:30:15',
			'2024/08/23 10:30:15',
		];
		const zones = ['', ' UTC', ' GMT', ' (UTC)', ' +0000', '+00:00'];
		const wrong = [];
		let count = 0;
		for (const date of dates) {
			for (const zone of zones) {
				for (const digits of [
					'012345678901',
					'0123456789',
					'000000000001',
					'099999999999',
					'0012345678901234567890',
					'100000000000',
					'012345678',
					'01',
					'1',
					'001',
					'0999',
				]) {
					const text = `${date}.${digits}${zone}`;
					const expected = `2024-08-23T10:30:15.${digits.padEnd(3, '0').slice(0, 3)}Z`;
					count++;
					if (read(text) !== expected || read(text, { strict: true }) !== expected) {
						wrong.push(`${text}: ${read(text)}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBe(396);
	});

	test('a date that does not exist is none', () => {
		// (2024-02-30T10:30:00Z rolls over, as always)
		const list = [
			'20240230T103000Z',
			'20230229T103000Z',
			'20240431T1030',
			'20241301T1030',
			'20240001T1030',
			'20240100T1030',
			'2024-02-30T10:30:00,5Z',
			'2024-02-30T10',
			'2024-04-31T10:30+03',
			'20240230 10:30',
			'2024-02-30 10:30:00,5',
			'2024-02-30[UTC]',
			'-0000000101T10',
		];
		for (const text of list) {
			expect(() => Temporal.PlainDateTime.from(text.replace(/Z$/, ''))).toThrow();
			expect(`${text} ${read(text)}`).toBe(`${text} Invalid Date`);
		}
		expect(read('20240229T103000Z')).toBe('2024-02-29T10:30:00.000Z');
	});

	test('what is almost one of them', () => {
		const list = [
			'20240823T',
			'20240823T1',
			'20240823T103',
			'20240823T10300',
			'20240823T1030000',
			'20240823T10:3',
			'20240823T10:3000',
			'20240823T1030:00',
			'20240823T1060',
			'20240823T103061',
			'20240823T103000.',
			'20240823T103000,Z',
			'20240823T1030.5', // (the fraction of a minute: allowed by ISO 8601, and read by nobody)
			'20240823T10.5Z',
			'20240823T103000+3',
			'20240823T103000+030',
			'20240823T103000+24',
			'20240823T103000+0360',
			'20240823T103000+03:00:60',
			'20240823T103000+0300:00',
			'20240823T103000Z+03',
			'20240823T103000 Z',
			'2024-08-23T103000 +03:00',
			'2024-0823T1030',
			'202408-23T1030',
			'202408T1030',
			'2024T10',
			'20240823Z',
			'20240823+0300',
			'2024-08-23+03:00',
			'20240823T103000x',
			'x20240823T103000',
			'+20240823T103000',
			'+12024-08-23T10',
			'12024-08-23T10',
			'20240823T103000Z/20240824T103000Z',
			'2024-08-23T10:30:00Z/PT1H',
			'P1DT12H',
			'٢٠٢٤0823T103000',
		];
		for (const text of list) {
			expect(`${text} ${read(text)}`).toBe(`${text} Invalid Date`);
		}
	});

	test('digits alone mean what they always did', () => {
		expect(read('20240823')).toBe('2024-08-23T00:00:00.000Z');
		expect(new kk_date('20240823').detected_format).toBe('YYYYMMDD');
		expect(read('20240823103000')).toBe('2024-08-23T10:30:00.000Z');
		for (const text of ['2024236', '202408', '240823', '10240823', '2024082310', '202408231030']) {
			expect(`${text} ${read(text)}`).toBe(`${text} Invalid Date`);
		}
	});
});

describe('weeks and days of the year', () => {
	// every day of 1999 to 2030: years with 52 and 53 weeks that start on every weekday
	const DAYS = [];
	for (let day = Date.UTC(1999, 0, 1); day < Date.UTC(2031, 0, 1); day += 86400000) {
		DAYS.push(moment.utc(day));
	}

	test('every day, as Luxon and moment read it', () => {
		expect(DAYS.length).toBe(11688);
		const wrong = [];
		for (const day of DAYS) {
			// (the day of the year needs a time, see below)
			for (const format of ['GGGG-[W]WW-E', 'GGGG[W]WWE', 'YYYY-DDDD[T00]', 'YYYYDDDD[T00]']) {
				const text = day.format(format);
				const expected = DateTime.fromISO(text, { zone: 'utc' }).toMillis();
				if (expected !== day.valueOf() || moment.utc(text, moment.ISO_8601, true).valueOf() !== expected || read(text) !== iso(expected)) {
					wrong.push(text);
				}
			}
		}
		expect(wrong).toEqual([]);
	});

	test('a week without a day is its Monday, like in moment and Luxon', () => {
		const mondays = DAYS.filter((day) => day.isoWeekday() === 1);
		expect(mondays.length).toBe(1670);
		for (const format of ['GGGG-[W]WW', 'GGGG[W]WW']) {
			const texts = mondays.map((day) => day.format(format));
			expect(differences(texts, (text) => iso(DateTime.fromISO(text, { zone: 'utc' }).toMillis()))).toEqual([]);
			expect(moment.utc(texts[0], moment.ISO_8601, true).format('YYYY-MM-DD')).toBe('1999-01-04');
		}
	});

	test('with a time', () => {
		const list = [];
		for (const date of ['2024-W34-5', '2024W345', '2024-236', '2024236', '2020-W53-7', '0987-W01-1', '1250-123', '1250123']) {
			for (const time of ['T10', 'T10:30', 'T1030', 'T10:30:15,5', 'T103015']) {
				for (const offset of ['', 'Z', '+03', '-0930', '+05:30']) {
					list.push(date + time + offset);
				}
			}
		}
		expect(differences(list, (text) => iso(DateTime.fromISO(text, { zone: 'utc' }).toMillis()))).toEqual([]);
		expect(new kk_date('2024-W34-5T10:30Z').detected_format).toBe('ISO8601');
		expect(new kk_date('2024-W34-5T10:30').detected_format).toBe(null);
	});

	test('they are read in the global timezone', () => {
		kk_date.config({ timezone: 'America/New_York' });
		for (const text of ['2024-W34-5', '2024W345', '2024-236T00']) {
			expect(`${text} ${new kk_date(text).format('YYYY-MM-DD HH:mm Z')}`).toBe(`${text} 2024-08-23 00:00 -04:00`);
			expect(new kk_date(text, { timezone: 'Asia/Tokyo' }).format('YYYY-MM-DD HH:mm Z')).toBe('2024-08-23 00:00 +09:00');
		}
	});

	test('what format() prints is read back', () => {
		const date = new kk_date('2024-12-30');
		for (const template of ['GGGG-[W]WW-E', 'GGGG[W]WWE', 'YYYY-DDDD[T]HH:mm']) {
			expect(new kk_date(date.format(template)).format('YYYY-MM-DD')).toBe('2024-12-30');
		}
	});

	// Luxon and moment read "2024-001" as 1 January. Alone, a year and three digits are much more often the number of an order or an
	// invoice, and a wrong date is worse than an error.
	test('the day of the year needs a time', () => {
		for (const text of ['2024-001', '2024-236', '2024-366', '1700-001', '2199-365', '2024236']) {
			expect(`${text} ${read(text)}`).toBe(`${text} Invalid Date`);
			expect(`${text} ${read(text, { strict: true })}`).toBe(`${text} Invalid Date`);
			expect(kk_date.isValid(text, 'YYYY-MM-DD')).toBe(false);
			expect(read(`${text}T00:00Z`)).toBe(iso(DateTime.fromISO(`${text}T00:00Z`).toMillis()));
		}
	});

	test('weeks and days that do not exist, and what is no such date', () => {
		const list = [
			'2024-W53-1', // 2024 has 52 weeks
			'2024-W53',
			'2020-W54-1',
			'2024-W00-1',
			'2024-W34-0',
			'2024-W34-8',
			'2024W348',
			'2023-366T10:30',
			'2024-367T10:30',
			'2024-000T10:30',
			'2024-W3',
			'2024-W34-',
			'2024-W34-55',
			'2024-W345',
			'2024-W3455',
			'2024W34-5',
			'2024-w34-5',
			'2024-W34T10:30', // a time needs a day
			'2024-W34-5 10:30',
			'2024-W34-5Z',
			'2024-236 10:30',
			'2024-236Z',
			'2024-W34-5[Europe/Istanbul]',
			'2024-W34-5T10:30[Europe/Istanbul]',
			'2024/236',
			'2024.236',
			'2024 236',
			'+002024-236',
			'+002024-W34-5',
			'W34',
			'2024 W34',
			// alone, a year is one of 1700 to 2199, like in the formats: these are rather numbers of something else
			'1250-W10',
			'1250W12',
			'2200-W01',
			'Order 2024-236',
			'2024-236-1',
		];
		for (const text of list) {
			expect(`${text} ${read(text)}`).toBe(`${text} Invalid Date`);
		}
		expect(read('2020-W53-5')).toBe('2021-01-01T00:00:00.000Z');
		expect(read('1700-W01')).toBe('1700-01-04T00:00:00.000Z');
		expect(read('2199-W52')).toBe('2199-12-23T00:00:00.000Z');
	});
});

describe('leap seconds', () => {
	test('one is the second before it, like in Temporal', () => {
		for (const text of [
			'2016-12-31T23:59:60Z',
			'2016-12-31T23:59:60.5Z',
			'20161231T235960Z',
			'1990-12-31T15:59:60-08:00', // the example of RFC 3339
			'2017-01-01T02:59:60+03:00',
			'2017-01-01T05:29:60+05:30',
			'2015-06-30T23:59:60+00:00',
		]) {
			expect(`${text} ${read(text)}`).toBe(`${text} ${instantOf(text)}`);
			expect(read(text, { strict: true })).toBe(instantOf(text));
		}
		for (const text of ['2016-12-31T23:59:60', '2016-12-31 23:59:60', '2012-06-30T23:59:60,25']) {
			expect(`${text} ${read(text)}`).toBe(`${text} ${wallClockOf(text)}`);
		}
		expect(read('2017-01-01T02:59:60+03:00[Europe/Istanbul]')).toBe('2016-12-31T23:59:59.000Z');
		expect(read('2017-01-01T02:59:60[Europe/Istanbul]')).toBe('2016-12-31T23:59:59.000Z');
	});

	test('there are none but at the end of a month in UTC', () => {
		// (RFC 3339, section 5.7; Temporal takes them everywhere)
		for (const text of [
			'2016-12-31T23:58:60Z',
			'2016-12-31T22:59:60Z',
			'2017-01-01T12:30:60Z',
			'2016-12-30T23:59:60Z',
			'2016-12-31T23:59:60+03:00',
			'2016-12-31T23:59:61Z',
			'2016-12-31T12:30:60',
			'2016-12-30 23:59:60',
			'2016-12-31T23:59:60[Europe/Istanbul]',
			'23:59:60',
			'12:30:60',
		]) {
			expect(`${text} ${read(text)}`).toBe(`${text} Invalid Date`);
		}
	});
});

describe('a date with its timezone (RFC 9557)', () => {
	const ZONES = [
		'Europe/Istanbul',
		'America/New_York',
		'Asia/Kolkata',
		'Australia/Lord_Howe',
		'America/St_Johns',
		'Pacific/Apia',
		'Africa/Monrovia', // -00:44:30 until 1972
		'Asia/Manila', // -15:56 until 1844
		'Etc/GMT+12',
		'UTC',
		'+05:30',
		'-11:00',
	];

	describe.each(implementations)('of Temporal (%s)', (_, Implementation) => {
		test('what a ZonedDateTime prints is the same instant', () => {
			const random = randomNumbers(20240823);
			const wrong = [];
			let count = 0;
			for (const zone of ZONES) {
				for (let i = 0; i < 150; i++) {
					const ms = Date.UTC(1800 + random(300), random(12), 1 + random(28), random(24), random(60), random(60), random(1000));
					const date = Implementation.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone);
					for (const text of [
						date.toString(),
						date.withCalendar('gregory').toString(),
						date.toString({ offset: 'never' }),
						date.toString({ timeZoneName: 'critical' }),
					]) {
						count++;
						const expected = Implementation.ZonedDateTime.from(text).epochMilliseconds;
						if (read(text) !== iso(expected)) {
							wrong.push([text, read(text), iso(expected)]);
						}
					}
				}
			}
			expect(count).toBe(7200);
			expect(wrong).toEqual([]);
		});

		test('the plain types with a calendar', () => {
			const plain = Implementation.PlainDateTime.from('2024-08-23T10:30:15.5');
			for (const calendar of ['gregory', 'hebrew', 'islamic-civil', 'japanese']) {
				expect(read(plain.withCalendar(calendar).toString())).toBe('2024-08-23T10:30:15.500Z');
				expect(read(plain.withCalendar(calendar).toPlainDate().toString())).toBe('2024-08-23T00:00:00.000Z');
			}
			expect(read(plain.toPlainDate().toString({ calendarName: 'critical' }))).toBe('2024-08-23T00:00:00.000Z');
		});
	});

	test('it is displayed like every other text with an offset', () => {
		const text = '2024-08-23T10:30:00+03:00[Europe/Istanbul]';
		kk_date.config({ timezone: 'America/New_York' });
		expect(new kk_date(text).format()).toBe('2024-08-23T03:30:00-04:00');
		expect(new kk_date(text).detected_format).toBe('ISO8601');
		expect(new kk_date(text).temp_config).toEqual({});
		// the timezone of the option is the one it is displayed in; the text knows better in which one it is read
		for (const input of [text, '2024-08-23T10:30[Europe/Istanbul]', '2024-08-23T07:30Z[Europe/Istanbul]']) {
			expect(new kk_date(input, { timezone: 'Asia/Tokyo' }).format()).toBe('2024-08-23T16:30:00+09:00');
		}
	});

	test('the notations of a date and a time it can stand behind', () => {
		const list = [
			'2024-08-23T10:30+03:00[Europe/Istanbul]', // java.time leaves out seconds that are zero
			'2024-08-23T10:30:00.123456789+03:00[Europe/Istanbul]',
			'2024-08-23 10:30:00+03:00[Europe/Istanbul]',
			'20240823T103000+0300[Europe/Istanbul]',
			'2024-08-23T10+03[Europe/Istanbul]',
			'2024-08-23T07:30:00Z[Europe/Istanbul]',
			'2024-08-23T10:30[Europe/Istanbul]',
			'2024-08-23 10:30[Europe/Istanbul]',
			'2024-08-23[Europe/Istanbul]',
			'20240823[Europe/Istanbul]',
			'+012024-08-23T10:30[Europe/Istanbul]',
			'2024-08-23T10:30[europe/istanbul]',
			'2024-08-23T10:30+03:00[Etc/GMT-3]',
			'2024-08-23T10:30[+03]',
			'2024-08-23T10:30[+0300]',
			'2024-08-23T07:30Z[+03:00]',
			'2024-08-23T10:30-04:00[EST5EDT]',
		];
		expect(differences(list, zonedInstantOf)).toEqual([]);
	});

	test('nothing of the text before is left', () => {
		read('2024-08-23T10:30:15,5+05:30');
		expect(read('2024-08-23[Europe/Istanbul]')).toBe('2024-08-22T21:00:00.000Z');
		read('2024-08-23T10:30:15,5+05:30');
		expect(read('2024-W34-5')).toBe('2024-08-23T00:00:00.000Z');
		read('2024-08-23T10:30:15Z');
		expect(read('2024-08-23T10[Europe/Istanbul]')).toBe('2024-08-23T07:00:00.000Z');
	});

	test('an offset that is not that of the timezone', () => {
		const list = [
			'2024-08-23T10:30:00+02:00[Europe/Istanbul]',
			'2024-08-23T10:30:00+02:00[!Europe/Istanbul]',
			'2022-07-08T00:14:07+01:00[Europe/Paris]', // the examples of the RFC
			'2022-07-08T00:14:07+00:00[Europe/London]',
			'2024-08-23 10:30:00+03:00[UTC]',
			'2024-08-23T10:30:00+03:00[+02:00]',
			'2024-03-31T02:30+01:00[Europe/Berlin]', // skipped
			'2024-03-31T02:30+02:00[Europe/Berlin]',
			'1960-01-01T00:00:00-00:43[Africa/Monrovia]', // -00:44:30
			'1960-01-01T00:00:00-00:46[Africa/Monrovia]',
			'1800-01-01T10:00:00+01:56:56[Europe/Istanbul]', // +01:55:52
		];
		for (const text of list) {
			expect(() => Temporal.ZonedDateTime.from(text)).toThrow();
			expect(`${text} ${read(text)}`).toBe(`${text} Invalid Date`);
		}
	});

	test('an offset of the 19th century with its seconds, or rounded to minutes', () => {
		const list = [
			'1800-01-01T10:00:00+01:55:52[Europe/Istanbul]',
			'1800-01-01T10:00:00+01:56[Europe/Istanbul]',
			'1960-01-01T00:00:00-00:44:30[Africa/Monrovia]',
			'1960-01-01T00:00:00-00:45[Africa/Monrovia]',
			'1972-01-06T23:59:50-00:45[Africa/Monrovia]', // ten seconds before the clocks went to +00:00
		];
		expect(differences(list, zonedInstantOf)).toEqual([]);
		expect(read(list[1])).toBe('1800-01-01T08:04:08.000Z');
		expect(read(list[4])).toBe('1972-01-07T00:44:20.000Z');
		// ten seconds after it this offset was over
		expect(() => Temporal.ZonedDateTime.from('1972-01-07T00:00:10-00:45[Africa/Monrovia]')).toThrow();
		expect(read('1972-01-07T00:00:10-00:45[Africa/Monrovia]')).toBe('Invalid Date');
		// one with seconds is not rounded (Temporal of Node.js 26 says the same, the polyfill rounds it)
		expect(read('1960-01-01T00:00:00-00:45:00[Africa/Monrovia]')).toBe('Invalid Date');
	});

	// The clocks went back by some seconds, and both offsets are the same rounded to minutes: [timezone, the change, how many seconds occurred twice]
	const SAME_MINUTES = [
		['Asia/Kolkata', '1854-06-27T18:06:32Z', 8], // +05:53:28 -> +05:53:20
		['Europe/Simferopol', '1879-12-31T21:43:36Z', 24], // +02:16:24 -> +02:16
		['Europe/Chisinau', '1879-12-31T22:04:40Z', 20],
		['Europe/Minsk', '1879-12-31T22:09:44Z', 16],
		['America/Denver', '1883-11-18T19:00:00Z', 4],
		['America/Santo_Domingo', '1890-01-01T04:39:36Z', 24],
		['America/Anchorage', '1900-08-20T21:59:36Z', 24],
		['America/Glace_Bay', '1902-06-15T03:59:48Z', 12],
		['America/Paramaribo', '1911-01-01T03:40:40Z', 12], // -03:40:40 -> -03:40:52
		['Africa/Ndjamena', '1911-12-31T22:59:48Z', 12],
		['Pacific/Gambier', '1912-10-01T08:59:48Z', 12],
		['Pacific/Niue', '1952-10-16T11:19:40Z', 20], // -11:19:40 -> -11:20
	];

	test.each(implementations)('of two instants with the same text it is the first one, like in Temporal (%s)', (_, Implementation) => {
		const print = (zone, ms) => Implementation.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone).toString();
		for (const [zone, change, seconds] of SAME_MINUTES) {
			for (let second = 0; second < seconds; second++) {
				const first = Date.parse(change) + (second - seconds) * 1000;
				const text = print(zone, first);
				expect(print(zone, first + seconds * 1000)).toBe(text);
				expect(Implementation.ZonedDateTime.from(text).epochMilliseconds).toBe(first);
				expect([text, read(text)]).toEqual([text, iso(first)]);
			}
		}
	});

	test('the second one of them has the seconds of its offset in the text', () => {
		// (the instants are those of test262, the tests of the standard)
		const first = -543069621000;
		expect(read('1952-10-15T23:59:59-11:19:40[Pacific/Niue]')).toBe(iso(first));
		expect(read('1952-10-15T23:59:59-11:20[Pacific/Niue]')).toBe(iso(first));
		expect(read('1952-10-15T23:59:59-11:20:00[Pacific/Niue]')).toBe(iso(first + 20000));
		expect(read('1952-10-15T23:59:59-11:19:50[Pacific/Niue]')).toBe('Invalid Date');
		// after the change there is only one
		expect(read('1952-10-16T00:00:00-11:20[Pacific/Niue]')).toBe('1952-10-16T11:20:00.000Z');
	});

	test('Z and -00:00 say nothing about the offset', () => {
		// (RFC 9557, section 3.4, says that of both; Temporal takes -00:00 for the offset)
		for (const offset of ['Z', 'z', '-00:00', '-0000', '-00']) {
			for (const zone of ['Europe/London', '!Europe/London', 'Asia/Tokyo', '+03:00']) {
				expect(read(`2022-07-08T00:14:07${offset}[${zone}]`)).toBe('2022-07-08T00:14:07.000Z');
			}
		}
	});

	test('a wall clock that occurs twice or never follows the disambiguation', () => {
		const texts = [
			'2024-10-27T02:30[Europe/Berlin]',
			'2024-03-31T02:30[Europe/Berlin]',
			'2024-04-07T01:45[Australia/Lord_Howe]',
			'2024-09-08T00:30[America/Santiago]',
			'2024-08-23T10:30[Europe/Berlin]',
		];
		for (const disambiguation of ['compatible', 'earlier', 'later']) {
			expect(differences(texts, (text) => zonedInstantOf(text, { disambiguation }), { disambiguation })).toEqual([]);
			kk_date.config({ disambiguation });
			expect(differences(texts, (text) => zonedInstantOf(text, { disambiguation }))).toEqual([]);
			kk_date.config({ disambiguation: 'compatible' });
		}
		// a date alone is its first moment, whatever the option says: '2024-09-08' is never the evening before
		for (const disambiguation of ['compatible', 'earlier', 'later', 'reject']) {
			const dates = ['2024-09-08[America/Santiago]', '2024-11-03[America/Havana]', '2024-03-31[Asia/Beirut]', '2024-08-23[Asia/Tokyo]'];
			expect(differences(dates, (text) => zonedInstantOf(text, { disambiguation }), { disambiguation })).toEqual([]);
			expect(read(dates[0], { disambiguation })).toBe('2024-09-08T04:00:00.000Z');
		}
		const disambiguation = 'reject';
		expect(read(texts[0], { disambiguation })).toBe('Invalid Date: 2024-10-27 02:30:00 occurs twice in Europe/Berlin');
		expect(read(texts[1], { disambiguation })).toBe('Invalid Date: 2024-03-31 02:30:00 does not exist in Europe/Berlin');
		expect(read(texts[4], { disambiguation })).toBe('2024-08-23T08:30:00.000Z');
		// an offset has decided it
		for (const option of ['compatible', 'earlier', 'later', 'reject']) {
			expect(read('2024-10-27T02:30+01:00[Europe/Berlin]', { disambiguation: option })).toBe('2024-10-27T01:30:00.000Z');
			expect(read('2024-10-27T02:30+02:00[Europe/Berlin]', { disambiguation: option })).toBe('2024-10-27T00:30:00.000Z');
		}
	});

	test('the option is part of what the cache knows about a text', () => {
		const text = '2024-10-27T02:30[Europe/Berlin]';
		const [first, second] = ['2024-10-27T00:30:00.000Z', '2024-10-27T01:30:00.000Z'];
		kk_date.caching({ status: true });
		try {
			kk_date.caching_flush();
			for (let round = 0; round < 3; round++) {
				expect(read(text)).toBe(first);
				expect(read(text)).toBe(first);
				expect(read(text, { disambiguation: 'later' })).toBe(second);
				expect(read(text, { disambiguation: 'reject' })).toMatch('occurs twice in Europe/Berlin');
				expect(read(text, { disambiguation: 'earlier' })).toBe(first);
			}
			// the same text with the same option is not read again
			const { totalHits } = kk_date.caching_status();
			read(text, { disambiguation: 'earlier' });
			expect(kk_date.caching_status().totalHits).toBe(totalHits + 1);
			// and one with an offset is the same with every option
			read('2024-10-27T02:30+01:00[Europe/Berlin]');
			read('2024-10-27T02:30+01:00[Europe/Berlin]', { disambiguation: 'later' });
			expect(kk_date.caching_status().totalHits).toBe(totalHits + 2);
		} finally {
			kk_date.caching({ status: false });
		}
	});

	test('other notes are ignored, unless they are critical', () => {
		const instant = '2022-07-08T00:14:07Z';
		for (const suffix of [
			'[u-ca=gregory]',
			'[u-ca=iso8601]',
			'[!u-ca=gregory]',
			'[!u-ca=iso8601]',
			'[!u-ca=GREGORY]',
			'[u-ca=hebrew]', // the date in the text is Gregorian in any case
			'[u-ca=nothing]',
			'[u-ca=chinese][u-ca=japanese]',
			'[knort=blargel]',
			'[knort=blargel-2-X][x1-y_z=1]',
			'[Europe/Paris][u-ca=japanese][knort=blargel]',
			'[!Europe/Paris][!u-ca=gregory]',
		]) {
			expect(`${suffix} ${read(`${instant}${suffix}`)}`).toBe(`${suffix} 2022-07-08T00:14:07.000Z`);
		}
		for (const suffix of [
			'[!knort=blargel]',
			'[knort=blargel][!knort=blargel]',
			'[!knort=gregory]',
			'[!u-ca=chinese][u-ca=japanese]', // both from the RFC
			'[u-ca=chinese][!u-ca=japanese]',
			'[!u-ca=hebrew]', // kk-date cannot display it in this calendar
			'[!u-ca=gregory][u-ca=hebrew]',
			'[u-ca=gregory][!u-ca=gregory]',
			'[_foo=bar]', // for experiments: to be rejected by everybody else
			'[Mars/Olympus]',
			'[!Mars/Olympus]',
			'[Europe/Paris][Europe/Berlin]',
			'[u-ca=gregory][Europe/Paris]',
			'[U-ca=gregory]',
			'[u-ca=]',
			'[u-ca=gre gory]',
			'[u-ca=gregory-]',
			'[]',
			'[!]',
			'[ Europe/Paris]',
			'[Europe/Paris',
			'Europe/Paris]',
			' [Europe/Paris]',
			'[Europe/Paris] ',
			'[Europe/Paris]x',
			'[!!Europe/Paris]',
			'[GMT+02:00]',
			'[+3]',
			'[+24:00]',
			'[+03:60]',
			'[+03:00:00]',
		]) {
			const [text, trimmed] = [`${instant}${suffix}`, suffix !== suffix.trimEnd()];
			// (white space around a text does not count)
			expect(`${suffix} ${read(text)}`).toBe(`${suffix} ${trimmed ? '2022-07-08T00:14:07.000Z' : 'Invalid Date'}`);
		}
	});

	test('an offset as a timezone asks nothing of the engine, which may not take it', () => {
		const calls = countIntlCalls();
		try {
			expect(read('2024-08-23T10:30[+05:45]')).toBe('2024-08-23T04:45:00.000Z');
			expect(read('2024-08-23T10:30+05:45[+05:45]')).toBe('2024-08-23T04:45:00.000Z');
			expect(calls.count()).toBe(0);
		} finally {
			calls.restore();
		}
	});

	test('when the timezone of the text becomes that of the system', () => {
		const body = `
			const texts = ['2024-08-23T10:30[Asia/Tokyo]', '2024-08-23T10:30+09:00[Asia/Tokyo]', '2024-08-23T10:30[Europe/Istanbul]'];
			const read = () => texts.map((text) => new kk_date(text).toISOString().slice(11, 16));
			const before = read();
			process.env.TZ = 'Asia/Tokyo';
			return [before, read()];`;
		const expected = ['01:30', '01:30', '07:30'];
		expect(runInZone('Europe/Istanbul', body)).toEqual([expected, expected]);
	});
});

describe('strict', () => {
	const strict = { strict: true };

	test('they are dates that exist', () => {
		expect(read('20240823T103000Z', strict)).toBe('2024-08-23T10:30:00.000Z');
		expect(read('2024-W34-5', strict)).toBe('2024-08-23T00:00:00.000Z');
		expect(read('2024-236T10:30', strict)).toBe('2024-08-23T10:30:00.000Z');
		expect(read('2024-08-23T10:30[Europe/Istanbul]', strict)).toBe('2024-08-23T07:30:00.000Z');
	});

	test('an offset has at most 14 hours, unless the timezone in the text confirms it', () => {
		for (const text of ['20240823T103000+15', '2024-08-23T10:30:00,5-14:30', '2024-W34-5T10:30+1401']) {
			expect(read(text)).toBe(iso(DateTime.fromISO(text).toMillis()));
			expect(`${text} ${read(text, strict)}`).toBe(`${text} Invalid Date`);
		}
		expect(read('2024-08-23T10:30[+14:30]')).toBe('2024-08-22T20:00:00.000Z');
		expect(read('2024-08-23T10:30[+14:30]', strict)).toBe('Invalid Date');
		expect(read('20240823T103000+14', strict)).toBe('2024-08-22T20:30:00.000Z');
		const manila = '1840-01-01T00:00-15:56[Asia/Manila]';
		expect(read(manila, strict)).toBe(zonedInstantOf(manila));
	});
});

describe('the notations of other systems', () => {
	test.each([
		// [text, instant, detected_format]
		['23/Aug/2024:10:30:00 +0300', '2024-08-23T07:30:00.000Z', 'RFC2822'], // Apache, nginx
		['01/Jan/2024:00:00:00 -0500', '2024-01-01T05:00:00.000Z', 'RFC2822'],
		['2024:08:23 10:30:00', '2024-08-23T10:30:00.000Z', 'YYYY-MM-DD HH:mm:ss'], // Exif
		['2024:08:23 10:30:00.25+03:00', '2024-08-23T07:30:00.250Z', 'ISO8601'],
		['20240823103000Z', '2024-08-23T10:30:00.000Z', 'ISO8601'], // certificates
		['20240823103000.0Z', '2024-08-23T10:30:00.000Z', 'ISO8601'], // Active Directory
		['20240823103000+0300', '2024-08-23T07:30:00.000Z', 'ISO8601'],
		['23 Aug 2024 10:30:00,123', '2024-08-23T10:30:00.123Z', null], // log4j
		['23 Aug 2024 2:30:15,123pm', '2024-08-23T14:30:15.123Z', null],
		['Aug 23 2024 10:30AM', '2024-08-23T10:30:00.000Z', null], // SQL Server
		['Aug 23 2024 10:30:15:123PM', '2024-08-23T22:30:15.123Z', null],
		['2024-08-23, 2:30:15 p.m.', '2024-08-23T14:30:15.000Z', null], // toLocaleString('en-CA')
		['23/08/2024 2:30 p. m.', 'Invalid Date', null], // (month first with slashes)
		['23.08.2024 2:30pm', '2024-08-23T14:30:00.000Z', null],
		['23 Ağustos 2024 2:30PM', '2024-08-23T14:30:00.000Z', null],
		['8/23/2024 12:05am', '2024-08-23T00:05:00.000Z', null],
		['2024-08-23 2:30pm GMT', '2024-08-23T14:30:00.000Z', 'ISO8601'],
	])('%s', (text, expected, detected_format) => {
		expect(read(text)).toBe(expected);
		if (expected !== 'Invalid Date') {
			expect(new kk_date(text).detected_format).toBe(detected_format);
			expect(read(text, { strict: true })).toBe(expected);
		}
	});

	test('a text is written in another way once, not again and again', () => {
		const parts = [
			'1:00:00,5',
			'1:00:00,',
			'2:30pm',
			'2:30 p. m.',
			'23/Aug/2024:10:30:00',
			'2024:08:23 10:30:00',
			'20240823103000Z',
			' ',
			'x',
			'1',
			':',
			',',
		];
		const random = randomNumbers(7);
		let changed = 0;
		for (let i = 0; i < 20000; i++) {
			const text = Array.from({ length: 1 + random(4) }, () => parts[random(parts.length)]).join('');
			const other = otherSpelling(text);
			if (other !== null) {
				changed++;
				expect(`${text} ${other} ${otherSpelling(other)}`).toBe(`${text} ${other} null`);
			}
		}
		expect(changed).toBeGreaterThan(11000);
		expect(read('1:00:00,'.repeat(20000))).toBe('Invalid Date');
	});

	test('what only looks like them', () => {
		for (const text of [
			'23/Foo/2024:10:30:00 +0300',
			'32/Aug/2024:10:30:00 +0300',
			'23/Aug/2024:10:30',
			'2024:08:23',
			'2024:13:23 10:30:00',
			'2024:08:23 10:30',
			'0000:00:00 00:00:00',
			'20241323103000Z',
			'20240823106000Z',
			'2024082310Z',
			'20240823103000 Z',
			'2024-08-23 14:30PM',
			'2024-08-23 2:30 pmx',
			'2024-08-23 2:30amazing',
			'2024-08-23 2:30 pm.x',
			'2:30 pm meeting',
			'10:15:2024',
			'2024 10:30',
			'2024 2:30pm',
			'2024-08-23 10:30:00 CEST', // CEST and other abbreviations have more than one meaning (with the offset they have one)
			'Fri Aug 23 10:30:00 EEST 2024',
			'20240823-10:30:00', // (FIX: in UTC, without saying so)
			'2024-08-23_10-30-00',
			'[23/Aug/2024:10:30:00 +0300] "GET / HTTP/1.1"',
		]) {
			expect(`${text} ${read(text)}`).toBe(`${text} Invalid Date`);
		}
	});
});

describe('everywhere', () => {
	const TEXTS = [
		'20240823T103000Z',
		'20240823T1030',
		'2024-W34-5',
		'2024W34',
		'2024-236T10:30',
		'2024-08-23 10:30:00,123',
		'2016-12-31T23:59:60Z',
		'2024-08-23T10:30:00+03:00[Europe/Istanbul]',
		'2024-10-27T02:30[Europe/Berlin]',
		'23/Aug/2024:10:30:00 +0300',
		'2024-08-23 2:30PM',
		'20240230T103000Z',
		'2024-08-23T10:30+02:00[Europe/Istanbul]',
	];

	test('the same with the cache as without, whatever changes in between', () => {
		const settings = [];
		for (const timezone of ['UTC', 'Asia/Tokyo', 'America/New_York']) {
			for (const options of [undefined, { strict: true }, { timezone: 'Pacific/Apia' }, { disambiguation: 'later' }]) {
				settings.push([timezone, options]);
			}
		}
		const readAll = () =>
			settings.map(([timezone, options]) => {
				kk_date.config({ timezone });
				return TEXTS.map((text) => read(text, options));
			});
		const expected = readAll();
		expect(new Set(expected.flat()).size).toBeGreaterThan(20);
		kk_date.caching({ status: true });
		try {
			kk_date.caching_flush();
			expect(readAll()).toEqual(expected);
			expect(readAll()).toEqual(expected);
			expect(kk_date.caching_status().totalHits).toBeGreaterThan(100);
		} finally {
			kk_date.caching({ status: false });
		}
	});

	test('in the timezone of the system, without any setting', () => {
		const body = `return ${JSON.stringify(TEXTS.slice(0, 11))}.map((text) => new kk_date(text).getTime());`;
		for (const timezone of ['America/New_York', 'Pacific/Apia', 'UTC']) {
			kk_date.config({ timezone });
			const expected = TEXTS.slice(0, 11).map((text) => new kk_date(text).getTime());
			expect(runInZone(timezone, body)).toEqual(expected);
		}
		expect(read('20240823T1030')).toBe('2024-08-23T10:30:00.000Z');
	});

	test('immutable instances, comparisons and static functions', () => {
		const text = '2024-08-23T10:30:00+03:00[Europe/Istanbul]';
		const { immutable } = kk_date;
		const date = new immutable(text);
		expect(date.add(1, 'days').toISOString()).toBe('2024-08-24T07:30:00.000Z');
		expect(date.toISOString()).toBe('2024-08-23T07:30:00.000Z');
		expect(date.isSame('20240823T073000Z')).toBe(true);
		expect(date.isBetween('2024-W34-5', '2024-237T00:00')).toBe(true);
		expect(new kk_date('2024-W34-1').diff('2024-W35-1', 'days')).toBe(7);
		expect(kk_date.getTimezoneOffset('Europe/Berlin', '20240823T073000Z')).toBe(2 * 3600000);
	});

	test('an object whose text is one of them, like those of js-joda', () => {
		const withText = (text, methods = {}) => ({ toString: () => text, ...methods });
		expect(read(withText('2024-08-23T10:30+03:00[Europe/Istanbul]'))).toBe('2024-08-23T07:30:00.000Z');
		// one that also gives a Date is this instant when its text has a timezone, and a wall clock when it has none
		const other = { toDate: () => new Date(Date.UTC(2024, 7, 23, 7, 30, 0, 5)) };
		expect(read(withText('2024-08-23T10:30[Europe/Istanbul]', other))).toBe('2024-08-23T07:30:00.005Z');
		expect(read(withText('20240823T1030', other))).toBe('2024-08-23T10:30:00.000Z');
		// (the option is that of the constructor, not of the text)
		expect(read(withText('2024-10-27T02:30[Europe/Berlin]', other), { disambiguation: 'reject' })).toBe('2024-08-23T07:30:00.005Z');
	});

	test('isValid() has formats, and none of them has changed', () => {
		expect(kk_date.isValid('20240823T103000Z', 'YYYYMMDDHHmmss')).toBe(false);
		expect(kk_date.isValid('2024-W34-5', 'GGGG-[W]WW-E')).toBe(true);
		expect(kk_date.isValid('2024-08-23 10:30:00,123', 'YYYY-MM-DD HH:mm:ss')).toBe(false);
	});
});

// toLocaleString() has a comma between the date and the time in most languages: it is no part of the date
describe('a comma behind a numeric date', () => {
	test.each(['2024-08-23', '2024-8-23', '2024/08/23', '2024.08.23', '23.08.2024', '23-08-2024', '23 - 08 - 2024', '8/23/2024'])('%s', (date) => {
		for (const comma of [', ', ' , ', ',']) {
			for (const [time, expected] of [
				['14:30', '14:30:00'],
				['14:30:15', '14:30:15'],
				['2:30:15 PM', '14:30:15'],
				['2:30:15 p.m.', '14:30:15'],
			]) {
				const text = `${date}${comma}${time}`;
				expect(`${text} = ${read(text)}`).toBe(`${text} = 2024-08-23T${expected}.000Z`);
			}
		}
	});
});

// Date stops at a NUL character: the text is 10:30 in the timezone of the system for it, and its "Z" is gone
test('a NUL character in front of the Z of a UTC text does not hide it', () => {
	const texts = [
		'2024-08-23T10:30:00\0Z',
		'2024-08-23T10:30\0Z',
		'2024-08-23T10:30:00.123\0 Z',
		'2024-08-23T10:30:00Z\0Z',
		'2024-08-23T10:30:00+03:00\0 Z',
	];
	expect(texts.filter((text) => Number.isNaN(new Date(text).getTime()))).toEqual([]);
	for (const strict of [false, true]) {
		expect(texts.map((text) => read(text, { strict }))).toEqual(texts.map(() => 'Invalid Date'));
	}
	expect(read('2024-08-23T10:30:00Z\0')).toBe('2024-08-23T10:30:00.000Z');
});

// "Tabs, no-break and repeated spaces are read like single spaces" was not true for a text with a T
test('every kind of space in front of a timezone', () => {
	for (const space of [' ', '  ', '   ', '\t', '\u00a0', '\u202f', ' \t']) {
		for (const [zone, expected] of [
			['UTC', '2024-08-23T10:30:00.000Z'],
			['Z', '2024-08-23T10:30:00.000Z'],
			['+03:00', '2024-08-23T07:30:00.000Z'],
			['+0300', '2024-08-23T07:30:00.000Z'],
			['EST', '2024-08-23T15:30:00.000Z'],
			['(UTC)', '2024-08-23T10:30:00.000Z'],
			['CEST', 'Invalid Date'],
			['foo', 'Invalid Date'],
		]) {
			const text = `2024-08-23T10:30:00${space}${zone}`;
			expect([text, read(text), read(text, { strict: true })]).toEqual([text, expected, expected]);
		}
	}
	for (const text of ['2024-08-23T  10:30', '2024-08-23  T10:30', '2024-08-23T10:30:00  5']) {
		expect([text, read(text)]).toEqual([text, 'Invalid Date']);
	}
});

test('a comma of a list behind a text with a T', () => {
	for (const text of [
		'2024-08-23T10:30:00',
		'2024-08-23T10:30:00Z',
		'2024-08-23T10:30:00.000Z',
		'2024-08-23T13:30:00+03:00',
		'2024-08-23T10:30:00 UTC',
	]) {
		expect([text, read(`${text},`)]).toEqual([text, '2024-08-23T10:30:00.000Z']);
		expect([text, read(`${text},,`)]).toEqual([text, 'Invalid Date']);
	}
});

// "2024-02-30T10:30:00 UTC" was 1 March, although the same with an offset or without a space is invalid. (Only "2024-02-30T10:30:00Z" rolls over,
// as in Date)
test('a day that does not exist is none in ISO 8601 with a space in front of the timezone', () => {
	const ZONES = { UTC: 0, GMT: 0, Z: 0, EST: -5, PDT: -7, '+03:00': 3, '(UTC)': 0 };
	const readInUtc = (text, strict) => {
		try {
			return new kk_date(text, { strict }).toISOString();
		} catch (error) {
			return error.message;
		}
	};
	const wrong = [];
	const counts = { real: 0, none: 0 };
	for (const [year, month] of [2023, 2024, 2100].flatMap((y) => Array.from({ length: 12 }, (_, m) => [y, m]))) {
		const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
		for (const day of [1, 28, 29, 30, 31]) {
			for (const [zone, hours] of Object.entries(ZONES)) {
				for (const time of ['10:30', '10:30:00']) {
					const text = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}T${time} ${zone}`;
					const expected = day > days ? 'Invalid Date' : new Date(Date.UTC(year, month, day, 10 - hours, 30)).toISOString();
					counts[day > days ? 'none' : 'real']++;
					if (readInUtc(text, false) !== expected || readInUtc(text, true) !== expected) {
						wrong.push([text, readInUtc(text, false), expected]);
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	// (five months without a 31st and one without a 30th in each year, and two years without 29 February; 14 texts for each of the 180 days)
	expect(counts).toEqual({ real: 160 * 14, none: 20 * 14 });
});

// (these two have a time, but no day: the parser for ISO 8601 leaves them to the one that reads what Date reads)
test('a month and a year with a time: the first three digits of a fraction count as well, however many there are', () => {
	const wrong = [];
	for (const [date, day] of [
		['2024-08', '2024-08-01'],
		['2024', '2024-01-01'],
	]) {
		for (const [zone, hour] of [
			['Z', '10'],
			['+03:00', '07'],
			['-0530', '16'],
		]) {
			for (const digits of ['012345678901', '0012345678901234567890', '000000000001', '099999999999', '100000000000', '012', '01', '1']) {
				const text = `${date}T10:30:15.${digits}${zone}`;
				const expected = `${day}T${hour}:${zone === '-0530' ? '00' : '30'}:15.${digits.padEnd(3, '0').slice(0, 3)}Z`;
				const actual = new kk_date(text).toISOString();
				if (actual !== expected) {
					wrong.push([text, actual, expected]);
				}
			}
		}
	}
	expect(wrong).toEqual([]);
});
