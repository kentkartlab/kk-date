const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const fs = require('node:fs');
const path = require('node:path');
const kk_date = require('../index');
const { format_types } = require('../constants');

// Every number the documentation gives as a limit: the last value is taken and the next one refused, in each notation the sentence is
// about. What is expected comes from the sentence and from the calendar.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const DAY = 86400000;
const HOUR = 3600000;
const AUGUST = Date.UTC(2024, 7, 23);
const NOW = Date.UTC(2026, 7, 19, 10);

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
	kk_date.config({ timezone: 'UTC', locale: 'en', strict: false });
});
afterEach(() => {
	jest.useRealTimers();
});
afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
});

const documents = {};
/** Whether a sentence is in a document. */
function isSaid(file, sentence) {
	documents[file] = documents[file] ?? fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\s+/g, ' ');
	return documents[file].includes(sentence);
}
const REFERENCE = 'docs/API-REFERENCE.md';

const INVALID = 'Invalid Date';
const read = (...args) => {
	try {
		return new kk_date(...args).toISOString();
	} catch (error) {
		return error.message;
	}
};
const iso = (ms) => new Date(ms).toISOString();
const pad = (number, length = 2) => String(number).padStart(length, '0');
/** The rows [text, expected, options] that are read as something else. */
const wrongOf = (rows) =>
	rows.filter(([text, expected, options]) => read(text, options) !== expected).map(([text, expected]) => [text, expected, read(text)]);

describe('offsets', () => {
	const offset = (minutes, colon = ':') =>
		`${minutes < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(minutes) / 60))}${colon}${pad(Math.abs(minutes) % 60)}`;
	const HALF_PAST_TEN = AUGUST + 10.5 * HOUR;
	const at = (notation, minutes, options, isValid = true) => [
		notation.replace('+00:00', offset(minutes)).replace('+0000', offset(minutes, '')),
		isValid ? iso(HALF_PAST_TEN - minutes * 60000) : INVALID,
		options,
	];
	const BEHIND_A_SPACE = [
		'2024-08-23 10:30 +00:00',
		'2024-08-23 10:30:00 +0000',
		'2024-08-23T10:30:00 +00:00',
		'23.08.2024 10:30 +00:00',
		'8/23/2024 10:30 +00:00',
		'23 August 2024 10:30 +00:00',
		'Aug 23, 2024 10:30 AM +0000',
		'23 Ağustos 2024 10:30 +00:00',
		'23 Aug 2024 10:30 GMT+0000',
		'Fri, 23 Aug 2024 10:30:00 +0000',
		'2024-08-23 10:30 (+00:00)',
		'2024-08-23 10:30 (GMT+00:00)',
	];
	const DIRECTLY_BEHIND_ISO = [
		'2024-08-23T10:30+00:00',
		'2024-08-23T10:30:00.000+0000',
		'20240823T1030+0000',
		'2024-W34-5T10:30+00:00',
		'2024-236T10:30+00:00',
	];

	test('up to 14 hours behind a space', () => {
		expect(isSaid(REFERENCE, "No timezone is further from UTC than 14 hours: `'2024-08-23 10:30 +25'` is invalid.")).toBe(true);
		const rows = BEHIND_A_SPACE.flatMap((notation) =>
			[undefined, { strict: true }].flatMap((options) => [
				...[-840, -839, 0, 839, 840].map((minutes) => at(notation, minutes, options)),
				...[-841, 841].map((minutes) => at(notation, minutes, options, false)),
			]),
		);
		expect(wrongOf(rows)).toEqual([]);
		expect(rows.length).toBe(168);
	});

	test('up to 23:59 behind a time with a T, and 14 hours when it is strict', () => {
		expect(isSaid(REFERENCE, '(Directly behind a time with a `T` in front of it, up to 23:59, as in RFC 3339.)')).toBe(true);
		expect(isSaid(REFERENCE, 'An offset is at most 14 hours.')).toBe(true);
		const rows = DIRECTLY_BEHIND_ISO.flatMap((notation) => [
			...[-1439, -841, 841, 1439].map((minutes) => at(notation, minutes)),
			...[-1440, 1440].map((minutes) => at(notation, minutes, undefined, false)),
			...[-840, 840].map((minutes) => at(notation, minutes, { strict: true })),
			...[-841, 841].map((minutes) => at(notation, minutes, { strict: true }, false)),
		]);
		expect(wrongOf(rows)).toEqual([]);
	});

	test('of a timezone there is, directly behind a time without a T', () => {
		// (the lowest one is -12:00; everything else can be the end of the opening hours)
		expect(isSaid(REFERENCE, 'what can be the offset of a timezone still is one')).toBe(true);
		const rows = [-720, 0, 840].map((minutes) => at('2024-08-23 10:30+00:00', minutes));
		rows.push(...[-721, -780, -841, 841].map((minutes) => at('2024-08-23 10:30+00:00', minutes, undefined, false)));
		expect(wrongOf(rows)).toEqual([]);
	});
});

describe('times', () => {
	const ROLLING = ['2024-08-23 @', '2024.08.23 @', '23.08.2024 @', '23-08-2024 @', '24.08.23 @', '23.08.24 @', '2024:08:23 @:00'];
	const OTHERS = ['2024-08-23T@', '2024-08-23T@:00Z', '8/23/2024 @', '2024/08/23 @', '23 August 2024 @', 'Aug 23, 2024 @', '23 Ağustos 2024 @'];
	OTHERS.push('23 de agosto de 2024 @', '20240823 @:00', '20240823T@', '2024-W34-5T@', '2024-236T@', '23/Aug/2024:@:00');
	const dayOf = (notation) => (notation.startsWith('24.') ? Date.UTC(2023, 7, 24) : AUGUST); // (the day is first)
	const row = (notation, time, options) => {
		const [hours, minutes] = time.split(':').map(Number);
		return [notation.replace('@', time), iso(dayOf(notation) + hours * HOUR + minutes * 60000), options];
	};
	const refused = (notation, time, options) => [notation.replace('@', time), INVALID, options];

	test('up to 29:59 in the formats of timetables, up to 24:00 everywhere else and with strict', () => {
		expect(isSaid(REFERENCE, 'The hours 24-29, with which timetables write trips after midnight, roll over into the next day')).toBe(true);
		expect(isSaid(REFERENCE, 'With the option `strict` both are invalid, except `24:00`, the end of a day.')).toBe(true);
		const rows = [
			...ROLLING.flatMap((notation) => [...['23:59', '24:00', '24:01', '29:59'].map((time) => row(notation, time)), refused(notation, '30:00')]),
			...OTHERS.flatMap((notation) => [
				...['23:59', '24:00'].map((time) => row(notation, time)),
				refused(notation, '24:01'),
				refused(notation, '29:59'),
			]),
			...[...ROLLING, ...OTHERS].flatMap((notation) => [
				...['23:59', '24:00'].map((time) => row(notation, time, { strict: true })),
				refused(notation, '24:01', { strict: true }),
			]),
		];
		expect(wrongOf(rows)).toEqual([]);
		const alone = ['23:59', '24:00', '24:01', '29:59', '30:00', '29:59:59', '30:00:00'].map((time) => read(time));
		const today = Date.UTC(2026, 7, 19);
		const minutes = [1439, 1440, 1441, 1799, null, 1799 + 59 / 60, null];
		expect(alone).toEqual(minutes.map((count) => (count === null ? INVALID : iso(Math.round(today + count * 60000)))));
		expect(['24:00', '24:01'].map((time) => read(time, { strict: true }))).toEqual([iso(today + DAY), INVALID]);
	});

	test('minutes and seconds up to 59 in every notation', () => {
		const notations = [...ROLLING, ...OTHERS];
		const rows = notations.flatMap((notation) => [row(notation, '10:59'), refused(notation, '10:60')]);
		const withSeconds = notations.filter((notation) => notation.endsWith('@'));
		rows.push(...withSeconds.map((notation) => [notation.replace('@', '10:59:59'), iso(dayOf(notation) + 11 * HOUR - 1000)]));
		rows.push(...withSeconds.map((notation) => refused(notation, '10:59:60')));
		expect(wrongOf(rows)).toEqual([]);
		expect(withSeconds.length).toBeGreaterThan(12);
	});

	test('any number of digits behind a point, up to three behind a colon', () => {
		expect(isSaid(REFERENCE, 'Only milliseconds have up to three behind a colon')).toBe(true);
		const digits = '123456789'.repeat(12);
		const rows = [];
		for (const start of ['2024-08-23T10:30:00', '2024-08-23 10:30:00', '23 Aug 2024 10:30:00', '20240823T103000']) {
			for (let count = 1; count <= digits.length; count++) {
				rows.push([`${start}.${digits.slice(0, count)}`, iso(AUGUST + 10.5 * HOUR + Number(`${digits.slice(0, count)}00`.slice(0, 3)))]);
			}
		}
		rows.push(['23 Aug 2024 10:30:15:123', iso(AUGUST + 10.5 * HOUR + 15123)], ['23 Aug 2024 10:30:15:1234', INVALID]);
		rows.push(['2024-08-23 10:300', INVALID], ['2024-08-23 100:30', INVALID], ['2024-08-23 10:30:001', INVALID]);
		expect(wrongOf(rows)).toEqual([]);
	});

	test('nine S in a template', () => {
		expect(isSaid('docs/FORMATTING-GUIDE.md', '| `SSSS` | Up to nine `S`: milliseconds, filled up with zeros | `0450` |')).toBe(true);
		const date = new kk_date('2024-08-23T09:05:07.045Z');
		for (let count = 1; count <= 9; count++) {
			expect(date.format('S'.repeat(count))).toBe('045000000'.slice(0, count));
		}
		expect(date.format('S'.repeat(10))).toBe('0450000000'); // (nine, and one more token: the first digit again)
		expect(new kk_date('2024-08-23T09:05:07.945Z').format('S'.repeat(10))).toBe('9450000009');
	});
});

describe('years', () => {
	const inYears = (notation, years, expected, options) => years.map((year) => [notation.replace('YEAR', pad(year, 4)), expected(year), options]);
	const date = (year, month, day) => iso(new Date(Date.UTC(2000, month, day)).setUTCFullYear(year));
	/** The Monday of week 10 by ISO 8601: week 1 has 4 January. */
	const mondayOfWeek10 = (year) => {
		const fourth = new Date(Date.UTC(year, 0, 4));
		return iso(fourth.getTime() - ((fourth.getUTCDay() + 6) % 7) * DAY + 63 * DAY);
	};
	const refused = () => INVALID;

	test('1700 to 2199 for a week without a time, for a decimal number and in the words of a language', () => {
		expect(isSaid(REFERENCE, 'A week without a time (`2024-W34`, `2024-W34-5`) is only read in the years 1700 to 2199')).toBe(true);
		expect(isSaid(REFERENCE, 'So a decimal number from 1700 to 2199 can be a month.')).toBe(true);
		expect(
			isSaid(
				'docs/FORMATTING-GUIDE.md',
				"- a year outside 1700-2199 in one of these spellings, and one with two digits, except in a date like `'17-Dez-26'`",
			),
		).toBe(true);
		const LIMITED = [
			['YEAR-W10', mondayOfWeek10],
			['YEAR-W10-1', mondayOfWeek10],
			['YEARW10', mondayOfWeek10],
			['YEAR.8', (year) => date(year, 7, 1)],
			['23 Ağustos YEAR', (year) => date(year, 7, 23)],
			['23 de agosto de YEAR', (year) => date(year, 7, 23)],
			['August 23rd, YEAR', (year) => date(year, 7, 23)],
			['YEAR年8月23日', (year) => date(year, 7, 23)],
			['YEAR0823', (year) => date(year, 7, 23)],
		];
		const rows = LIMITED.flatMap(([notation, expected]) => [
			...inYears(notation, [1700, 1701, 2024, 2198, 2199], expected),
			...inYears(notation, [1500, 1699, 2200, 2500, 9999], refused),
		]);
		expect(wrongOf(rows)).toEqual([]);
	});

	test('all years of four digits in the notations of ISO 8601, and with an English name', () => {
		const YEARS = [1000, 1582, 1699, 1700, 2199, 2200, 9999];
		const day = (year) => date(year, 7, 23);
		const rows = [
			...['YEAR-08-23', 'YEAR-08-23T00:00', '23.08.YEAR', '8/23/YEAR', '23 August YEAR', 'August 23, YEAR'].flatMap((notation) =>
				inYears(notation, YEARS, day),
			),
			...inYears('YEAR-W10-1T00:00', YEARS, mondayOfWeek10),
			...['YEAR-08', 'YEAR/08', 'August YEAR'].flatMap((notation) => inYears(notation, YEARS, (year) => date(year, 7, 1))),
		];
		expect(wrongOf(rows)).toEqual([]);
		expect(rows.length).toBe(70);
	});

	test('with a format 1700 to 2199', () => {
		expect(isSaid(REFERENCE, 'With most predefined formats, and always with `strict`, a `YYYY` has to be from 1700 to 2199')).toBe(true);
		const years = [1699, 1700, 2199, 2200, 9999];
		const results = years.map((year) => read(`${year}-08-23`, 'YYYY-MM-DD'));
		expect(results).toEqual(years.map((year) => (year < 1700 || year > 2199 ? 'Invalid format ! YYYY-MM-DD !' : date(year, 7, 23))));
		// (any other template)
		expect(years.map((year) => read(`${year}/8/23`, 'YYYY/M/D'))).toEqual(years.map((year) => date(year, 7, 23)));
		expect(years.map((year) => read(`${year}/8/23`, 'YYYY/M/D', true))).toEqual(
			years.map((year) => (year < 1700 || year > 2199 ? 'Invalid Date' : date(year, 7, 23))),
		);
		expect(isSaid(REFERENCE, '(the years of weeks, `GGGG` and `gggg`, do not)')).toBe(true);
		// (4 January is always in the first ISO week, so that 1 July of 1600, a Saturday as in 2000, is in week 26)
		expect(read('1600-W26-6', 'GGGG-[W]WW-E', true)).toBe(date(1600, 6, 1));
		expect(read('4000-W26-6', 'GGGG-[W]WW-E', true)).toBe(date(4000, 6, 1));
	});

	test('of two digits: 49 is 2049 and 50 is 1950, with a format 68 is 2068 and 69 is 1969', () => {
		expect(isSaid(REFERENCE, '// Two digits of a year: 00-49 are 2000-2049, 50-99 are 1950-1999')).toBe(true);
		expect(isSaid(REFERENCE, '(00-68 are 2000-2068)')).toBe(true);
		const century = (last) => (short) => date((short <= last ? 2000 : 1900) + short, 7, 23);
		const wrong = [];
		const all = Array.from({ length: 100 }, (_, short) => short);
		for (const short of all) {
			for (const notation of ['23.08.YY', '23-08-YY', '8/23/YY', '23 Aug YY', 'Aug 23, YY', 'Fri, 23.08.YY']) {
				const text = notation.replace('YY', pad(short));
				if (read(text) !== century(49)(short)) {
					wrong.push([text, read(text)]);
				}
			}
			for (const [notation, format] of [
				['23.08.YY', 'DD.MM.YYYY'],
				['23-08-YY', 'DD-MM-YYYY'],
				['YY-08-23', 'YYYY-MM-DD'],
				['23 Aug YY', 'DD MMM YYYY'],
				['YY0823', 'YYYYMMDD'],
			]) {
				const text = notation.replace('YY', pad(short));
				if (read(text, format) !== century(68)(short)) {
					wrong.push([text, format, read(text, format)]);
				}
			}
		}
		expect(wrong).toEqual([]);
	});

	test('the weeks and days a year has', () => {
		const isLeap = (year) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
		// (a year has 53 weeks when it begins or ends on a Thursday)
		const isLong = (year) => new Date(Date.UTC(year, 0, 1)).getUTCDay() === 4 || new Date(Date.UTC(year, 11, 31)).getUTCDay() === 4;
		const wrong = [];
		const expectRead = (text, isRead) => {
			if ((read(text) !== INVALID) !== isRead) {
				wrong.push([text, isRead]);
			}
		};
		let long = 0;
		for (let year = 1700; year < 2200; year++) {
			long += isLong(year) ? 1 : 0;
			expectRead(`${year}-W52-7`, true);
			expectRead(`${year}-W53-1`, isLong(year));
			expectRead(`${year}-365T10:30`, true);
			expectRead(`${year}-366T10:30`, isLeap(year));
		}
		for (const text of ['2020-W00-1', '2020-W54-1', '2020-W10-0', '2020-W10-8', '2020-000T10:30', '2020-367T10:30']) {
			expectRead(text, false);
		}
		expect(wrong).toEqual([]);
		expect(long).toBeGreaterThan(85); // (71 in 400 years)
	});
});

describe('numbers and lengths', () => {
	test('a number of ten digits is seconds, one of eleven milliseconds', () => {
		const rows = [9999999999, 9999999999.9, 999999999, 1, 0, -1, -999999999].map((seconds) => [seconds, iso(Math.trunc(seconds * 1000))]);
		rows.push(...[10000000000, 99999999999, 8.64e15, -10000000000, -8.64e15].map((ms) => [ms, iso(ms)]));
		rows.push([8.64e15 + 1, INVALID], [-8.64e15 - 1, INVALID]);
		expect(wrongOf(rows)).toEqual([]);
	});

	test('a month in three letters, not in two', () => {
		expect(isSaid(REFERENCE, 'or the first three or more letters of an English one')).toBe(true);
		const MONTHS = 'January February March April May June July August September October November December'.split(' ');
		const rows = MONTHS.flatMap((name, month) => {
			const lengths = Array.from({ length: name.length }, (_, i) => i + 1);
			return lengths.map((length) => [`${name.slice(0, length)} 5, 2024`, length < 3 ? INVALID : iso(Date.UTC(2024, month, 5))]);
		});
		expect(wrongOf(rows)).toEqual([]);
		expect(rows.length).toBe(74);
	});

	test('a text of 100,000 characters, one of 128 with the name of a month in another language', () => {
		expect(
			isSaid(
				'docs/PERFORMANCE.md',
				'A text of more than 100,000 characters (without the white space around it) is no date, nor is one of more than 128',
			),
		).toBe(true);
		const remark = (date, length) => `${date} (${'x'.repeat(length - date.length - 3)})`;
		const [english, turkish] = ['23 August 2024 10:30', '23 Ağustos 2024 10:30'];
		const time = iso(AUGUST + 10.5 * HOUR);
		const rows = [
			[remark(english, 100000), time],
			[remark(english, 100001), INVALID],
			[`2024-08-23T10:30:00.${'0'.repeat(99980)}`, time],
			[`2024-08-23T10:30:00.${'0'.repeat(99981)}`, INVALID],
			[' '.repeat(100001) + english + ' '.repeat(100001), time],
			[remark(turkish, 128), time],
			[remark(turkish, 129), INVALID],
			[remark(english, 129), time],
		];
		expect(rows.map(([text, expected]) => [text.length, read(text) === expected])).toEqual(rows.map(([text]) => [text.length, true]));
	});

	test('a text of 256 characters in isValid() and with a format', () => {
		expect(isSaid('docs/PERFORMANCE.md', '`isValid()` takes texts of up to 256 characters. So does the constructor with a format.')).toBe(true);
		for (const is_strict of [false, true]) {
			const ofLength = (length) => [`2024-08-23${'x'.repeat(length - 10)}`, `YYYY-MM-DD[${'x'.repeat(length - 10)}]`, is_strict];
			const lengths = [128, 129, 255, 256, 257, 300];
			expect(lengths.map((length) => kk_date.isValid(...ofLength(length)))).toEqual([true, true, true, true, false, false]);
			expect(lengths.map((length) => read(...ofLength(length)) === iso(AUGUST))).toEqual([true, true, true, true, false, false]);
		}
	});

	test('eight different remarks behind a time', () => {
		expect(isSaid(REFERENCE, 'A text with a time and more than eight different remarks is no date.)')).toBe(true);
		const withRemarks = (count, text = (i) => ` (room ${i})`) => read(`2024-08-23 10:30${Array.from({ length: count }, (_, i) => text(i)).join('')}`);
		expect([1, 7, 8, 9, 10].map((count) => withRemarks(count) !== INVALID)).toEqual([true, true, true, false, false]);
		expect(withRemarks(30, () => ' (room)')).toBe(iso(AUGUST + 10.5 * HOUR));
	});

	test('settings with a number', () => {
		const message = (call) => {
			try {
				call();
				return null;
			} catch (error) {
				return error.message;
			}
		};
		const start = (weekStartDay) => message(() => new kk_date(NOW).config({ weekStartDay }));
		expect([-1, 0, 6, 7].map((day) => start(day) === null)).toEqual([false, true, true, false]);
		expect(isSaid(REFERENCE, 'Only whole seconds count, and at least one.')).toBe(true);
		const { status, defaultTtl } = kk_date.caching_status();
		const kept = [-1, 0, 0.5, 1, 1.9, 1300, Number.POSITIVE_INFINITY].map((seconds) => {
			const error = message(() => kk_date.caching({ defaultTtl: seconds }));
			return error === null ? kk_date.caching_status().defaultTtl : error.slice(0, 18);
		});
		expect(kept).toEqual([...Array(2).fill('defaultTtl must be'), 1, 1, 1, 1300, Number.POSITIVE_INFINITY]);
		kk_date.caching({ status, defaultTtl });
	});
});

// The sentences about the numbers isValid() takes, as a table: "By default only the shape is checked", and "With is_strict".
describe('the fields of every predefined format', () => {
	// (no year of two digits, one digit for the day, hours up to 23)
	const FOUR_DIGITS = 'MM/DD/YYYY|DD/MM/YYYY|YYYY-DD-MM|YYYY-MM-DD HH|YYYY.MM.DD HH|DD-MM-YYYY HH|YYYY-MM-DDTHH:mm:ss|YYYY-MM|YYYY|MMMM YYYY'.split(
		'|',
	);
	const FORMS = ['DD MMMM YYYY', 'DD MMMM YYYY dddd', 'dddd, DD MMMM YYYY', 'DD MMMM dddd YYYY', 'DD MMMM dddd, YYYY'];
	const ORDINALS = ['Do MMMM YYYY', 'Do MMM YYYY'];
	const ONE_DIGIT = ['DD MMMM', ...FORMS];
	const UP_TO_23 = ['YYYY-MM-DD HH', 'YYYY.MM.DD HH', 'DD-MM-YYYY HH', 'YYYYMMDDHHmmss', 'YYYY-MM-DDTHH:mm:ss'];

	const TOKENS = /YYYY|MMMM|MMM|MM|DD|Do|D|dddd|ddd|HH|hh|mm|SSS|ss/g;
	const VALUES = {
		YYYY: '2024',
		MMMM: 'August',
		MMM: 'Aug',
		MM: '08',
		DD: '23',
		Do: '23rd',
		D: '23',
		dddd: 'Friday',
		ddd: 'Fri',
		HH: '10',
		hh: '10',
	};
	Object.assign(VALUES, { mm: '35', ss: '45', SSS: '123' });
	const FORMATS = Object.keys(format_types).filter((format) => format.match(TOKENS) !== null);
	const print = (format, changes) => format.replace(TOKENS, (token) => changes[token] ?? VALUES[token]) + (format.includes('hh') ? ' AM' : '');
	const has = (format, token) => format.match(TOKENS).includes(token);

	/** The numbers from 0 on that are valid for a token, as ranges: "1-12". */
	function rangeOf(format, token, digits, is_strict) {
		const found = [];
		for (let value = 0; value < 10 ** digits; value++) {
			// (the weekday has to be that of the date)
			const weekday = token === 'YYYY' && digits === 4 && has(format, 'dddd') ? weekdayOf(value) : {};
			if (kk_date.isValid(print(format, { [token]: pad(value, digits), ...weekday }), format, is_strict)) {
				found.push(value);
			}
		}
		const isRange = found.length === found.at(-1) - found[0] + 1;
		return found.length === 0 ? 'none' : isRange ? `${found[0]}-${found.at(-1)}` : found.join();
	}
	const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
	const weekdayOf = (year) => ({ dddd: WEEKDAYS[new Date(new Date(Date.UTC(2000, 7, 23)).setUTCFullYear(year)).getUTCDay()] });

	const yearsOf = (format, is_strict) => (!is_strict && ORDINALS.includes(format) ? '0-9999' : '1700-2199');
	const isShort = (format) => ![...FOUR_DIGITS, ...FORMS, ...ORDINALS].includes(format);

	test('the sentences are there', () => {
		for (const sentence of [
			'`DD MMMM`, `DD MMMM YYYY` and its forms with a weekday also take one digit for the day',
			'Hours go up to 29; up to 23 in `YYYY-MM-DD HH`, `YYYY.MM.DD HH`, `DD-MM-YYYY HH`, `YYYYMMDDHHmmss` and `YYYY-MM-DDTHH:mm:ss`.',
			'In most predefined formats, years go from 1700 to 2199, and many of them take two digits as well',
			'`Do MMMM YYYY` and `Do MMM YYYY` take any four digits',
			'`YYYY` only takes 1700 to 2199',
		]) {
			expect(`${sentence}: ${isSaid(REFERENCE, sentence)}`).toBe(`${sentence}: true`);
		}
		expect(FORMATS.length).toBeGreaterThan(50);
	});

	test.each([false, true])('years, is_strict: %s', (is_strict) => {
		const formats = FORMATS.filter((format) => has(format, 'YYYY'));
		const table = formats.map((format) => [format, rangeOf(format, 'YYYY', 4, is_strict), rangeOf(format, 'YYYY', 2, is_strict)]);
		expect(table).toEqual(formats.map((format) => [format, yearsOf(format, is_strict), !is_strict && isShort(format) ? '0-99' : 'none']));
		expect(formats.length).toBeGreaterThan(35);
	});

	test.each([false, true])('months, days and times, is_strict: %s', (is_strict) => {
		const expected = (format, token) => {
			if (token === 'MM') {
				return ['1-12', 'none'];
			}
			if (token === 'DD') {
				// (23 August 2024 was a Friday, and so were the 2nd, 9th, 16th and 30th)
				return is_strict && has(format, 'dddd') && has(format, 'YYYY')
					? ['2,9,16,23,30', 'none']
					: ['1-31', !is_strict && ONE_DIGIT.includes(format) ? '1-9' : 'none'];
			}
			if (token === 'HH') {
				return [is_strict ? (format === 'HH' ? '0-24' : '0-23') : UP_TO_23.includes(format) ? '0-23' : '0-29', 'none'];
			}
			return [token === 'hh' ? '1-12' : '0-59', 'none'];
		};
		const cells = FORMATS.flatMap((format) =>
			['MM', 'DD', 'HH', 'hh', 'mm', 'ss'].filter((token) => has(format, token)).map((token) => [format, token]),
		);
		const found = cells.map(([format, token]) => [format, token, rangeOf(format, token, 2, is_strict), rangeOf(format, token, 1, is_strict)]);
		expect(found).toEqual(cells.map(([format, token]) => [format, token, ...expected(format, token)]));
		expect(cells.length).toBeGreaterThan(100);
	});
});
