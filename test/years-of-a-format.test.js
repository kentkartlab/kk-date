const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const { Temporal } = require('@js-temporal/polyfill');
const kk_date = require('../index');
const { format_types } = require('../constants');
const { runInZone } = require('./helpers/run-in-zone');

// With a format, each year of four digits is one, 0000 to 9999: '9999-12-31' is what databases and contracts write for "no end", and 1066-10-14 is a
// date as well. Up to 5.2.0, most predefined formats, and every format in strict mode, only took 1700 to 2199. What is expected comes from moment
// (which also writes the texts), from Temporal and from the calendar of Date.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
beforeEach(() => kk_date.config({ timezone: 'UTC', locale: 'en', weekStartDay: 0 }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', weekStartDay: 0 }));

const YEARS = [0, 1, 50, 68, 69, 99, 100, 101, 999, 1000, 1066, 1582, 1600, 1699, 1700, 1899, 1970, 2024, 2199, 2200, 2400, 2999, 9998, 9999];
const INVALID = 'invalid';
/** The instant a text is read as, in ISO 8601. */
const read = (text, format, options) => {
	try {
		return new kk_date(text, format, options).toISOString();
	} catch (error) {
		expect(error.message).toMatch(/^Invalid (?:Date|format)/);
		return INVALID;
	}
};
const pad = (number, length = 2) => String(number).padStart(length, '0');

const PREDEFINED = Object.keys(format_types).filter((format) => format.includes('YYYY'));
const OTHERS = [
	'YYYY/MM/DD',
	'D.M.YYYY',
	'M/D/YYYY h:mm A',
	'DD/MM/YYYY HH:mm:ss.SSS',
	'dddd, MMMM Do YYYY, H:mm',
	'ddd D MMM YYYY',
	'YYYY-DDDD',
	'DDD YYYY',
	'[Year] YYYY',
	'YYYY [Q]Q',
	'YYYYMM',
	'YYYYDDDD',
	'HHmm DDMMYYYY',
	'GGGG-[W]WW-E',
	'GGGG-[W]WW',
	'GGGG[W]WWE HH:mm',
	'gggg-ww-e',
	'YYYY-MM-DD GGGG-[W]WW-E gggg',
	'YYYY YYYY-MM',
];

describe('every format', () => {
	// The first and the last day of a year, the leap day and one in the middle
	const DAYS = [
		[0, 1, 0, 0, 0, 0],
		[1, 28, 4, 5, 6, 7],
		[1, 29, 12, 0, 0, 0],
		[7, 23, 14, 30, 15, 123],
		[11, 31, 23, 59, 59, 999],
	];

	test.each([...PREDEFINED, ...OTHERS])('%s: what moment writes for a year is valid, and read as the same date', (format) => {
		const wrong = [];
		let count = 0;
		for (const year of YEARS) {
			for (const fields of DAYS) {
				const date = moment.utc([year, ...fields]);
				const text = date.format(format);
				const weekYears = [/G/.test(format) ? date.isoWeekYear() : 0, /g/.test(format) ? date.weekYear() : 0];
				if (!date.isValid() || weekYears.some((weekYear) => weekYear < 0 || weekYear > 9999)) {
					continue; // (29 February; the week of 1 January 0000 is one of the year before, and that of 31 December 9999 one of 10000)
				}
				// (what the format does not have is not in its text)
				const expected = moment.utc(text, format, true);
				expect([text, expected.isValid()]).toEqual([text, true]);
				count++;
				const iso = expected.toISOString();
				const found = [
					new kk_date(date.toDate()).format(format),
					kk_date.isValid(text, format),
					kk_date.isValid(text, format, true),
					read(text, format),
					read(text, format, { strict: true }),
				];
				if (JSON.stringify(found) !== JSON.stringify([text, true, true, iso, iso])) {
					wrong.push([text, iso, ...found]);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(YEARS.length * 4);
	});

	test('there are 37 predefined ones with a year', () => {
		expect(PREDEFINED).toHaveLength(37);
	});
});

describe('each year from 0000 to 9999', () => {
	const ALL = Array.from({ length: 10000 }, (_, year) => year);
	const dayOf = (year, month, day) => new Date(new Date(0).setUTCFullYear(year, month - 1, day)).toISOString();
	const isLeap = (year) => new Date(dayOf(year, 2, 29)).getUTCMonth() === 1;

	test.each([
		['YYYY-MM-DD', (year, month, day) => `${year}-${month}-${day}`],
		['DD.MM.YYYY', (year, month, day) => `${day}.${month}.${year}`],
		['YYYYMMDD', (year, month, day) => `${year}${month}${day}`],
		['DD MMM YYYY', (year, month, day) => `${day} ${month === '02' ? 'Feb' : 'Aug'} ${year}`],
		['DD/MM/YYYY HH:mm', (year, month, day) => `${day}/${month}/${year} 00:00`],
	])('%s: the date, and in strict mode a 29 February only where there is one', (format, write) => {
		const wrong = ALL.filter((year) => {
			const [text, leapDay] = [write(pad(year, 4), '08', '23'), write(pad(year, 4), '02', '29')];
			const date = dayOf(year, 8, 23);
			return !(
				kk_date.isValid(text, format) &&
				kk_date.isValid(text, format, true) &&
				read(text, format) === date &&
				read(text, format, true) === date &&
				kk_date.isValid(leapDay, format, true) === isLeap(year) &&
				read(leapDay, format, true) === (isLeap(year) ? dayOf(year, 2, 29) : INVALID)
			);
		});
		expect(wrong).toEqual([]);
	});

	test('a year alone, and every week-year', () => {
		const wrong = ALL.filter((year) => {
			const text = pad(year, 4);
			// (4 January is always in the first week, which starts on Monday)
			const fourth = new Date(dayOf(year, 1, 4));
			const monday = new Date(fourth - ((fourth.getUTCDay() + 6) % 7) * 86400000).toISOString();
			return !(
				kk_date.isValid(text, 'YYYY', true) &&
				read(text, 'YYYY', true) === dayOf(year, 1, 1) &&
				['GGGG', 'gggg'].every((format) => kk_date.isValid(text, format, true)) &&
				read(`${text}-W01-1`, 'GGGG-[W]WW-E', true) === monday
			);
		});
		expect(wrong).toEqual([]);
	});

	test('what is no number of four digits is no year', () => {
		const wrong = [];
		for (const format of PREDEFINED) {
			const text = moment.utc([2024, 7, 23, 14, 30, 15]).format(format);
			// (with two digits, by default, 31 of them read the year of this century)
			for (const other of ['202', '02024', '+024', '-024', ' 024', '2O24', '20 4', '２０２４', '٢٠٢٤', 'YYYY', '']) {
				const changed = text.replace('2024', other);
				for (const strict of [false, true]) {
					if (kk_date.isValid(changed, format, strict) || read(changed, format, { strict }) !== INVALID) {
						wrong.push([changed, format, strict]);
					}
				}
			}
			if (kk_date.isValid(text.replace('2024', '24'), format, true)) {
				wrong.push([text.replace('2024', '24'), format, true]);
			}
		}
		expect(wrong).toEqual([]);
	});
});

describe('in a timezone', () => {
	// (until they had a standard time, the offsets had seconds: +01:56:56 in Istanbul, -04:56:02 in New York. Manila was a day behind until 1844)
	const ZONES = ['Europe/Istanbul', 'America/New_York', 'Asia/Kolkata', 'Asia/Manila', 'Pacific/Kiritimati', 'America/St_Johns'];
	const TIMES = ['01-01 00:00', '03-31 02:30', '08-23 10:30', '12-31 23:59'];
	const TEXTS = YEARS.flatMap((year) => TIMES.map((time) => `${pad(year, 4)}-${time}`));
	const instantOf = (text, zone) => Temporal.PlainDateTime.from(text).toZonedDateTime(zone).epochMilliseconds;

	test.each(ZONES)('%s: the instant is that of Temporal, and format() gives the text back', (zone) => {
		const expected = TEXTS.map((text) => [text, instantOf(text, zone), instantOf(text, zone), text]);
		const other = (text) => text.replace(/^(\d{4})-(\d\d)-(\d\d)/, '$3/$2/$1');
		const results = (options) =>
			TEXTS.map((text) => {
				const date = new kk_date(text, 'YYYY-MM-DD HH:mm', options);
				return [text, date.getTime(), new kk_date(other(text), 'DD/MM/YYYY HH:mm', options).getTime(), date.tz(zone).format('YYYY-MM-DD HH:mm')];
			});
		// (02:30 on 31 March 2024 does not exist in the zones that change their clocks then: none of these)
		expect(results({ timezone: zone })).toEqual(expected);
		kk_date.config({ timezone: zone });
		expect(results({})).toEqual(expected);
		expect(results({ strict: true })).toEqual(expected);
		// as the timezone of the system
		const inSystem = runInZone(
			zone,
			`return ${JSON.stringify(TEXTS)}.map((text) => {
				const date = new kk_date(text, 'YYYY-MM-DD HH:mm');
				return [text, date.getTime(), new kk_date(text, 'YYYY-MM-DD HH:mm[]').getTime(), date.format('YYYY-MM-DD HH:mm')];
			});`,
		);
		expect(inSystem).toEqual(expected);
	});
});

describe('a wider range gives no text another date', () => {
	// By the calendar, '1120211' with DYYYYM is 11 January 2021 and 1 November 1202. It was the first one, and still is
	test.each([
		['1120211', 'DYYYYM', '2021-01-11'],
		['1119991', 'DYYYYM', '1999-01-11'],
		['1121991', 'DYYYYM', '2199-01-11'],
		['1120211', 'MYYYYD', '2021-11-01'],
		['11202112', 'DYYYYM HH', null],
		['1120211 Monday', 'DYYYYM dddd', '2021-01-11'],
		// two readings far away from today: nothing is guessed
		['1110011', 'DYYYYM', null],
		['3110012', 'DYYYYM', '1100-12-03'], // (31 February 1001 does not exist)
	])('%s with %s', (text, format, expected) => {
		const iso = expected === null ? INVALID : `${expected}T00:00:00.000Z`;
		expect([read(text, format), read(text, format, { strict: true })]).toEqual([iso, iso]);
	});

	// (05 is no M when it is strict, and the year 240 all that is left. By default, nobody knows whether it is 1 May 2024)
	test('a year far away, when a loose reading has one of our centuries', () => {
		for (const [text, format, expected, loose] of [
			['1202405', 'DYYYYM', '0240-05-12', INVALID],
			// (only in 1202 this is a Friday, and by default the weekday is not compared)
			['1120211 Friday', 'DYYYYM dddd', '1202-11-01', INVALID],
			['11199903', 'DYYYYM', INVALID, '1999-03-11'],
			['0120241', 'DYYYYM', INVALID, '2024-01-01'],
			// (both are far away: the strict one, as for 2024101)
			['1066101', 'YYYYMD', '1066-10-01', '1066-10-01'],
			['2024101', 'YYYYMD', '2024-10-01', '2024-10-01'],
		]) {
			const found = [read(text, format, { strict: true }), read(text, format)].map((iso) => iso.slice(0, 10));
			expect([text, ...found]).toEqual([text, expected, loose]);
			// (moment only looks at the first way to divide a text: this is no Friday in 2021)
			const inMoment = expected === INVALID || format.includes('dddd') ? 'Invalid date' : expected;
			expect([text, moment.utc(text, format, true).format('YYYY-MM-DD')]).toEqual([text, inMoment]);
		}
	});

	test('digits that lack their last part, and years of two digits', () => {
		for (const [text, format, expected] of [
			['201011', 'YYYYMMDD', INVALID],
			['201012011030', 'YYYYMMDDHHmmss', INVALID],
			// (in all years before 1900, these are more likely a date with a year of two digits, as they were)
			['120112', 'YYYYMMDD', '2012-01-12T00:00:00.000Z'],
			['240823', 'YYYYMMDD', '2024-08-23T00:00:00.000Z'],
			['00240823', 'YYYYMMDD', '0024-08-23T00:00:00.000Z'],
			['24-08-23', 'YYYY-MM-DD', '2024-08-23T00:00:00.000Z'],
			['69-08-23', 'YYYY-MM-DD', '1969-08-23T00:00:00.000Z'],
			['0069-08-23', 'YYYY-MM-DD', '0069-08-23T00:00:00.000Z'],
			['23 Aug 24', 'DD MMM YYYY', '2024-08-23T00:00:00.000Z'],
			['23 Aug 0024', 'DD MMM YYYY', '0024-08-23T00:00:00.000Z'],
		]) {
			expect([text, read(text, format)]).toEqual([text, expected]);
			expect([text, kk_date.isValid(text, format)]).toEqual([text, expected !== INVALID]);
		}
	});
});

// "1250W12", "23 Ağustos 2500" and "99991231" are rather numbers of something else, when nobody says what they are
describe('without a format, the years 1700 to 2199 stay', () => {
	const INSIDE = ['1700', '1701', '2024', '2198', '2199'];
	const OUTSIDE = ['0000', '0099', '1000', '1699', '2200', '9999'];

	test.each([
		...['YEAR0823', 'YEAR0823143015', 'YEAR-23-08', 'YEAR.08', 'YEAR-08-23 25:30', '23.08.YEAR 25:30', 'YEAR-W10'],
		...['23 Ağustos YEAR', 'YEAR Ağu 23', 'Ağustos YEAR', '23 Ağustos YEAR 10:30', '23 févr. YEAR', '15 tháng 1 YEAR'],
		...['23 Ağustos YEAR Cuma', 'Cuma, 23 Ağustos YEAR', '23 Ağustos Cuma YEAR', '23 Ağustos Cuma, YEAR'],
	])('%s: only these are read', (text) => {
		const isRead = (year) => read(text.replace('YEAR', year)) !== INVALID;
		expect([...INSIDE, ...OUTSIDE].filter(isRead)).toEqual(INSIDE);
	});

	test.each([
		['YEAR-03-08', 'YYYY-MM-DD', '03-08'],
		['YEAR-03', 'YYYY-MM', '03-01'],
		['08.03.YEAR', 'DD.MM.YYYY', '03-08'],
		['YEAR.03.08', 'YYYY.MM.DD', '03-08'],
		['8 March YEAR', 'DD MMMM YYYY', '03-08'],
		['March YEAR', 'MMMM YYYY', '03-01'],
		['1st Jan YEAR', 'Do MMM YYYY', '01-01'],
		['1er févr. YEAR', 'Do MMM YYYY', '02-01'],
	])('%s: every year is read as before, and in these it has the format %s', (text, format, day) => {
		const found = (years) => years.map((year) => new kk_date(text.replace('YEAR', year))).map((date) => [date.detected_format, date.toISOString()]);
		const expected = (years, detected) => years.map((year) => [detected, `${year}-${day}T00:00:00.000Z`]);
		expect(found(INSIDE)).toEqual(expected(INSIDE, format));
		// (those below 100 are dates in ISO 8601 only. And "1st Jan 0050" always was one)
		const others = OUTSIDE.filter((year) => year >= '1000');
		expect(found(others)).toEqual(expected(others, format === 'Do MMM YYYY' ? format : null));
	});

	test('with caching, a text with a format and the same one without', () => {
		kk_date.caching({ status: true });
		try {
			for (let i = 0; i < 2; i++) {
				expect(read('99991231', 'YYYYMMDD')).toBe('9999-12-31T00:00:00.000Z');
				expect(read('99991231')).toBe(INVALID);
				expect(read('23 Ağustos 9999', 'DD MMMM YYYY')).toBe('9999-08-23T00:00:00.000Z');
				expect(read('23 Ağustos 9999')).toBe(INVALID);
				expect(read('9999-12-31', 'YYYY-MM-DD', { strict: true })).toBe('9999-12-31T00:00:00.000Z');
			}
		} finally {
			kk_date.caching({ status: false });
			kk_date.caching_flush();
		}
	});
});
