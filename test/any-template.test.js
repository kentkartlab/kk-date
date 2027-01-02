const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { format_types } = require('../constants');
const { TOKENS, UTC, fieldsAt, templateOf, textOf, randomNumbers } = require('./helpers/strict-model');
const { pinToOrdinaryDay } = require('./helpers/ordinary-day');

// The constructor reads a text with any combination of tokens. Up to 5.2.0 it took 56 templates, and threw "Unsupported Format!" for 'DD/MM/YYYY HH:mm'.
// The expected dates are written by hand, or come from Moment.js and from the second implementation in helpers/strict-model.js.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
pinToOrdinaryDay(); // (Wednesday, 17 January 2024)
beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en', weekStartDay: 0, strict: false });
	kk_date.caching({ status: false });
});
afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', weekStartDay: 0 });
	kk_date.caching({ status: false });
});

const DAY = 86400000;
/** The instant, "2024-08-23T10:30" for short, or the message of the error */
const read = (text, template, options) => {
	try {
		return new kk_date(text, template, options)
			.toISOString()
			.replace(/\.000Z$/, '')
			.replace(/:00$/, '')
			.replace(/T00:00$/, '');
	} catch ({ message }) {
		return message;
	}
};

describe('every token is read', () => {
	test.each([
		// numbers
		['DD/MM/YYYY HH:mm', '03/08/2024 10:30', '2024-08-03T10:30'],
		['MM-DD-YYYY', '03-08-2024', '2024-03-08'],
		['YYYY/MM/DD', '2025/01/31', '2025-01-31'],
		['D.M.YYYY H:m:s', '3.8.2024 9:5:7', '2024-08-03T09:05:07'],
		['YYYYMMDDHHmm', '202408231030', '2024-08-23T10:30'],
		['YY-MM-DD', '24-08-03', '2024-08-03'],
		['YY-MM-DD', '68-08-03', '2068-08-03'],
		['YY-MM-DD', '69-08-03', '1969-08-03'],
		// names, ordinals and words
		['DD MMMM YYYY HH:mm', '06 January 2024 13:25', '2024-01-06T13:25'],
		['ddd, D MMM YYYY', 'Fri, 23 Aug 2024', '2024-08-23'],
		['dddd, D MMMM YYYY HH:mm:ss', 'Friday, 23 August 2024 10:30:15', '2024-08-23T10:30:15'],
		['dd D/M/YYYY', 'Fr 23/8/2024', '2024-08-23'],
		['MMMM Do, YYYY', 'August 23rd, 2024', '2024-08-23'],
		['Do [of] Mo, YYYY', '23rd of 8th, 2024', '2024-08-23'],
		['[on] D MMM YYYY [at] HH:mm', 'on 23 Aug 2024 at 10:30', '2024-08-23T10:30'],
		// the hour of each clock
		['DD.MM.YYYY hh:mm A', '23.08.2024 02:30 PM', '2024-08-23T14:30'],
		['D.M.YYYY h:mm a', '23.8.2024 2:30 am', '2024-08-23T02:30'],
		['YYYY/MM/DD h A', '2024/08/23 12 AM', '2024-08-23'],
		['YYYY/MM/DD h A', '2024/08/23 12 PM', '2024-08-23T12:00'],
		['YYYY/MM/DD h:mm', '2024/08/23 2:30 PM', '2024-08-23T14:30'],
		['A h:mm, D/M/YYYY', 'p.m. 2:30, 23/8/2024', '2024-08-23T14:30'],
		['DD/MM/YYYY k:mm', '23/08/2024 24:15', '2024-08-23T00:15'],
		['DD/MM/YYYY kk:mm', '23/08/2024 13:15', '2024-08-23T13:15'],
		['HH:mm A, DD/MM/YYYY', '14:30 PM, 23/08/2024', '2024-08-23T14:30'],
		['DD/MM/YYYY HH:mm', '23/08/2024 24:00', '2024-08-24'],
		// half a day of leave: midnight and noon, as in moment
		['YYYY-MM-DD A', '2024-08-23 AM', '2024-08-23'],
		['YYYY-MM-DD A', '2024-08-23 PM', '2024-08-23T12:00'],
		['YYYY-DDDD a', '2024-236 pm', '2024-08-23T12:00'],
		// fractions
		['DD/MM/YYYY HH:mm:ss.S', '23/08/2024 10:30:15.1', '2024-08-23T10:30:15.100Z'],
		['DD/MM/YYYY HH:mm:ss.SS', '23/08/2024 10:30:15.12', '2024-08-23T10:30:15.120Z'],
		['DD/MM/YYYY HH:mm:ss,SSSSSS', '23/08/2024 10:30:15,123999', '2024-08-23T10:30:15.123Z'],
		// (Python and PostgreSQL have six digits, also where the rest is compared)
		['YYYY-DDDDTHH:mm:ss.SSSSSSZ', '2024-236T10:30:45.123456Z', '2024-08-23T10:30:45.123Z'],
		['GGGG-[W]WW-E HH:mm:ss.SSSSSS', '2024-W34-5 10:30:45.123456', '2024-08-23T10:30:45.123Z'],
		['X.SSSSSS', '1724407200.123456', '2024-08-23T10:00:00.123Z'],
		['DD/MM/YYYY s.SSSSSS (SSS)', '23/08/2024 7.123456 (123)', '2024-08-23T00:00:07.123Z'],
		// the day of the year, quarters and weeks
		['YYYY-DDDD', '2024-236', '2024-08-23'],
		['YYYY DDD HH:mm', '2024 1 10:30', '2024-01-01T10:30'],
		['DDDo [day of] YYYY', '366th day of 2024', '2024-12-31'],
		['YYYY-[Q]Q', '2024-Q3', '2024-07-01'],
		['Qo YYYY', '4th 2024', '2024-10-01'],
		['GGGG-[W]WW-E', '2024-W34-5', '2024-08-23'],
		['GGGG-[W]WW-E', '2020-W53-7', '2021-01-03'],
		['GGGG-[W]WW', '2026-W01', '2025-12-29'],
		['GG Wo dddd', '24 34th Friday', '2024-08-23'],
		['gggg ww e', '2024 34 5', '2024-08-23'],
		['gg wo d HH:mm', '25 1st 2 10:30', '2024-12-31T10:30'],
		// (two digits are the year next to that of the date, as for isValid(): 1 January 2100 and 1969 to 2068 are far from each other)
		['YYYY GG-[W]WW-E', '2100 99-W53-5', '2100-01-01'],
		['gg-ww-e YYYY', '85-34-5 2085', '2085-08-24'],
		// timestamps
		['X', '1724407200', '2024-08-23T10:00'],
		['X', '1724407200.045', '2024-08-23T10:00:00.045Z'],
		['X.SSS', '1724407200.045', '2024-08-23T10:00:00.045Z'],
		['[at] x', 'at 1724407200045', '2024-08-23T10:00:00.045Z'],
		['x', '-1', '1969-12-31T23:59:59.999Z'],
		// offsets
		['DD/MM/YYYY HH:mm Z', '23/08/2024 10:30 +03:00', '2024-08-23T07:30'],
		['DD/MM/YYYY HH:mm ZZ', '23/08/2024 10:30 -0530', '2024-08-23T16:00'],
		['DD/MM/YYYY HH:mmZ', '23/08/2024 10:30Z', '2024-08-23T10:30'],
		['DD/MM/YYYY HH:mm z', '23/08/2024 10:30 UTC', '2024-08-23T10:30'],
		['DD/MM/YYYY HH:mm z', '23/08/2024 10:30 GMT+5:30', '2024-08-23T05:00'],
		['DD/MM/YYYY HH:mm zzz', '23/08/2024 10:30 GMT+03:00', '2024-08-23T07:30'],
		['YYYY-MM-DD[]Z', '2024-08-23+03:00', '2024-08-22T21:00'],
	])('%s: "%s"', (template, text, expected) => {
		expect(format_types[template]).toBeUndefined();
		for (const caching of [false, true]) {
			kk_date.caching({ status: caching });
			for (const times of [1, 2]) {
				expect([times, read(text, template)]).toEqual([times, expected]);
				expect([times, read(text, template, { strict: true })]).toEqual([times, expected]);
			}
		}
		expect(new kk_date(text, template).detected_format).toBe(template);
		expect(new kk_date.immutable(text, template).toISOString()).toBe(new kk_date(text, template).toISOString());
		expect(kk_date.isValid(text, template)).toBe(true);
		expect(kk_date.isValid(text, template, true)).toBe(true);
	});

	test('by default also what strict does not take', () => {
		for (const [template, text, expected] of [
			['D/M/YYYY', '03/08/2024', '2024-08-03'],
			['DD/MM/YYYY HH:mm', '23/08/2024 25:30', '2024-08-24T01:30'],
			['YYYY/M/D HH:mm', '2024/8/23 24:30', '2024-08-24T00:30'],
			['YYYY/M/D HH:mm (HH:mm)', '2024/8/23 24:30 (24:30)', '2024-08-24T00:30'],
			['D MMMM YYYY HH:mm', '23 Aug 2024 10:30', '2024-08-23T10:30'],
			['Do MMM, YYYY', '23 August, 2024', '2024-08-23'],
			['YYYY/MM/DD', '0050/08/03', '0050-08-03'],
			['ddd[,] YYYY-MM-DD', 'Friday, 2024-08-23', '2024-08-23'],
			['dd [W]W', 'Mittwoch W34', '2024-08-21'],
		]) {
			expect([text, read(text, template), read(text, template, true)]).toEqual([text, expected, 'Invalid Date']);
			expect([text, kk_date.isValid(text, template), kk_date.isValid(text, template, true)]).toEqual([text, true, false]);
		}
	});

	// time.time() of Python, EXTRACT(EPOCH FROM …) of PostgreSQL, performance.timeOrigin / 1000
	test('a timestamp with more than three digits behind its point is cut off, never rounded up', () => {
		for (const [text, expected] of [
			['1724407200.123456', 1724407200123],
			['1724457599.999999', 1724457599999],
			['1724457599.9999998', 1724457599999],
			['1073748534.758', 1073748534758],
			['-0.0001', -1],
			['0.1234567890123456', 123],
		]) {
			expect([text, new kk_date(text, 'X').getTime()]).toEqual([text, expected]);
			// (the same as the number without a format)
			expect([text, new kk_date(Number(text), 'X').getTime(), new kk_date(Number(text)).getTime()]).toEqual([text, expected, expected]);
			expect([text, kk_date.isValid(text, 'X')]).toEqual([text, true]);
			const hasThree = /^-?\d+\.\d{1,3}$/.test(text);
			expect([text, kk_date.isValid(text, 'X', true), read(text, 'X', true) !== 'Invalid Date']).toEqual([text, hasThree, hasThree]);
		}
		expect(read(`1.${'1'.repeat(17)}`, 'X')).toBe('Invalid format ! X !');
	});

	test('a number is read as its text', () => {
		expect(read(1724407200, 'X')).toBe('2024-08-23T10:00');
		expect(read(230824, 'DDMMYY')).toBe('2024-08-23');
	});

	// (Vietnamese and Korean have a number in the name of a month. People and programs write the accents as characters of their own, too)
	test('names of several words, and with a number', () => {
		for (const [locale, template, text, expected] of [
			['vi', 'D MMMM YYYY HH:mm', '15 tháng 1 2024 10:30', '2024-01-15T10:30'],
			['en', 'D MMMM YYYY HH:mm', '15 tháng 1 2024 10:30', '2024-01-15T10:30'],
			['vi', 'dddd, D MMMM YYYY H:mm', 'Thứ Năm, 15 tháng 8 2024 9:05', '2024-08-15T09:05'],
			['ko', 'YYYY MMMM D HH:mm', '2024 1월 15 10:30', '2024-01-15T10:30'],
			['pt', 'dddd, D/M/YYYY', 'segunda-feira, 15/1/2024', '2024-01-15'],
		]) {
			kk_date.config({ locale });
			for (const form of ['NFC', 'NFD']) {
				const written = text.normalize(form);
				expect([form, text, read(written, template), read(written, template, true)]).toEqual([form, text, expected, expected]);
			}
		}
	});

	test('the week starts on the global weekStartDay, also when it changes', () => {
		kk_date.caching({ status: true });
		for (const [weekStartDay, expected] of [
			[1, ['2024-08-23', '2024-08-19', '2024-08-20']],
			[0, ['2024-08-22', '2024-08-18', '2024-08-19']],
			[6, ['2024-08-21', '2024-08-17', '2024-08-18']],
		]) {
			kk_date.config({ weekStartDay });
			expect([read('2024 34 4', 'gggg w e'), read('2024-34', 'gggg-ww'), read('2024-34 1', 'gggg-ww e')]).toEqual(expected);
		}
		// (Wednesday, 17 January 2024: this Sunday is the last one, or the next one. And Friday is day 5 of a week from Sunday on, 4 of one from Monday on)
		for (const [weekStartDay, ...expected] of [
			[0, '2024-01-14T10:30', '2024-08-23'],
			[1, '2024-01-21T10:30', 'Invalid Date'],
			[0, '2024-01-14T10:30', '2024-08-23'],
		]) {
			kk_date.config({ weekStartDay });
			expect([weekStartDay, read('Sunday 10:30', 'dddd HH:mm'), read('2024-08-23 5', 'YYYY-MM-DD e')]).toEqual([weekStartDay, ...expected]);
		}
	});
});

// moment: the year and the month are those of today, the month is January without a day, and everything else begins with the first
describe('what a template does not have', () => {
	test.each([
		['M/YYYY', '8/2024', '2024-08-01'],
		['MMMM, YY', 'August, 23', '2023-08-01'],
		['D/M', '23/8', '2024-08-23'],
		['D. MMMM', '23. August', '2024-08-23'],
		['D.', '5.', '2024-01-05'],
		['M', '8', '2024-08-01'],
		['YY', '23', '2023-01-01'],
		['Q', '3', '2024-07-01'],
		['DDD', '236', '2024-08-23'],
		['HH[h]mm', '10h30', '2024-01-17T10:30'],
		['h A', '2 PM', '2024-01-17T14:00'],
		['s.S', '7.5', '2024-01-17T00:00:07.500Z'],
		// (the week of 17 January began on Sunday, the 14th)
		['E', '5', '2024-01-19'],
		['E', '7', '2024-01-14'],
		['dd', 'Fr', '2024-01-19'],
		['dddd HH:mm', 'Saturday 10:30', '2024-01-20T10:30'],
		['[W]W', 'W34', '2024-08-19'],
		['[W]W-E', 'W34-5', '2024-08-23'],
		['w', '34', '2024-08-18'],
		['GGGG', '2024', '2024-01-01'],
		['gggg', '2024', '2023-12-31'],
	])('%s: "%s"', (template, text, expected) => {
		expect([read(text, template), read(text, template, true)]).toEqual([expected, expected]);
	});

	test('today is the day at the offset of the text', () => {
		jest.setSystemTime(Date.UTC(2023, 11, 31, 20));
		kk_date.caching({ status: true });
		expect(read('01:00 +05:00', 'HH:mm Z')).toBe('2023-12-31T20:00'); // 1 January 2024 there
		expect(read('01:00 -05:00', 'HH:mm Z')).toBe('2023-12-31T06:00');
		expect(read('2/1 01:00 +05:00', 'D/M HH:mm Z')).toBe('2024-01-01T20:00');
		expect(read('01:00', 'HH[:]mm')).toBe('2023-12-31T01:00');
		jest.setSystemTime(Date.UTC(2024, 5, 1, 12));
		expect(read('01:00 +05:00', 'HH:mm Z')).toBe('2024-05-31T20:00');
		expect(read('01:00', 'HH[:]mm')).toBe('2024-06-01T01:00');
		expect(read('5', 'E')).toBe('2024-05-31');
		jest.setSystemTime(Date.UTC(2024, 5, 20, 12));
		expect(read('5', 'E')).toBe('2024-06-21');
	});

	// (the predefined templates have always made 1 March of it. Nobody can rely on that with the others, and a typing error became another date)
	test('a day the month does not have is none, as in moment', () => {
		for (const [now, year] of [
			[Date.UTC(2023, 1, 10), 2023],
			[Date.UTC(2024, 1, 10), 2024],
		]) {
			jest.setSystemTime(now);
			for (const [text, template] of [
				['29/2', 'D/M'],
				['30', 'D'],
				[`30.2.${year}`, 'D.M.YYYY'],
				[`29.2.${year}`, 'D.M.YYYY'],
				[`31/04/${year} 10:30`, 'DD/MM/YYYY HH:mm'],
				[`June 31st, ${year}`, 'MMMM Do, YYYY'],
				[`June 30th, ${year}`, 'MMMM Do, YYYY'],
				[`${year}-366`, 'YYYY-DDDD'],
			]) {
				const judge = moment.utc(text, template, true);
				const expected = judge.isValid() ? judge.format('YYYY-MM-DDTHH:mm').replace('T00:00', '') : 'Invalid Date';
				expect([text, read(text, template), read(text, template, true)]).toEqual([text, expected, expected]);
			}
		}
		// the hours of a timetable are another matter
		expect([read('28/2/2023 25:30', 'D/M/YYYY HH:mm'), read('28/2/2023 25:30', 'D/M/YYYY HH:mm', true)]).toEqual([
			'2023-03-01T01:30',
			'Invalid Date',
		]);
	});
});

describe('with Moment.js as the judge', () => {
	const TEMPLATES = [
		...['DD/MM/YYYY HH:mm', 'D/M/YY H:m', 'MMMM D, YYYY h:mm:ss A', 'ddd MMM DD YYYY HH:mm:ss', 'YYYY.DDDD HH:mm', 'DDD/YYYY', 'YYYYMMDDTHHmmss'],
		...[
			'dddd, MMMM Do YYYY, h:mm:ss a',
			'DD-MMM-YYYY',
			'M/D/YYYY',
			'YYYY/M/D kk:mm',
			'GGGG-[W]WW-E HH:mm',
			'GG/W/E',
			'gggg-ww-e',
			'gg/w/e',
			'YYYY-Q',
		],
		...['HH:mm DD/MM/YYYY ZZ', 'YYYY-MM-DD[T]HH:mm:ss.SSSZ', 'x', 'X', 'YYYY, MM', 'H:mm:ss.SSSSSS D.M.YYYY', 'D MMMM', 'MMMM', 'DDDD', 'mm:ss.SSS'],
	];
	test.each(TEMPLATES)('%s', (template) => {
		const wrong = [];
		for (let i = 0; i < 200; i++) {
			const ms = Date.UTC(1970 + (i % 98), (i * 5) % 12, 1 + ((i * 7) % 28), (i * 11) % 24, (i * 13) % 60, (i * 17) % 60, (i * 97) % 1000);
			const text = moment.utc(ms).format(template);
			for (const strict of [false, true]) {
				const [actual, expected] = [read(text, template, { strict }), moment.utc(text, template, strict)];
				// (strict, moment does not read a weekday in another year than this one, nor anything else it has no date for)
				if (!expected.isValid() || actual !== read(expected.valueOf() / 1000, 'X')) {
					wrong.push(`${text}, strict ${strict}: ${actual}, not ${expected.toISOString()}`);
				}
			}
		}
		expect(wrong).toEqual([]);
	});
});

// The texts are not from format(), and what they have to be neither
describe('random templates with a complete date', () => {
	const next = randomNumbers(7);
	const pick = (list) => list[next(list.length)];
	const DATES = [
		[
			['YYYY', 'YY'],
			['MMMM', 'MMM', 'MM', 'M', 'Mo'],
			['DD', 'D', 'Do'],
		],
		[
			['YYYY', 'YY'],
			['DDD', 'DDDD', 'DDDo'],
		],
		[
			['GGGG', 'GG'],
			['W', 'WW', 'Wo'],
			['E', 'e', 'd', 'do', 'dddd', 'ddd', 'dd'],
		],
		[
			['gggg', 'gg'],
			['w', 'ww', 'wo'],
			['E', 'e', 'd', 'do', 'dddd', 'ddd', 'dd'],
		],
	];
	const TIMES = [
		[],
		['HH', 'mm'],
		['H', 'm', 'ss', 'SSS'],
		['hh', 'mm', 'A'],
		['h', 'mm'],
		['k', 'mm', 's', 'SSSSS'],
		['kk', 'm', 'a'],
		['ss', 'mm', 'HH', 'S'],
		['HH', 'mm', 'ss', 'SS'],
	];
	const OTHERS = ['dddd', 'ddd', 'dd', 'd', 'E', 'e', 'Q', 'Qo', 'DDD', 'WW', 'w', 'GGGG', 'gg', 'MM', 'D', 'YYYY', 'X', 'x', 'Z', 'z'];
	const SIGNS = [' ', '-', '/', ', ', ' de ', '.', ' | '];
	const shuffled = (list) => {
		const rest = [...list];
		return list.map(() => rest.splice(next(rest.length), 1)[0]);
	};
	const PRECISION = [
		[/^(?:x|SSS+)$/, 1],
		[/^SS$/, 10],
		[/^S$/, 100],
		[/^(?:X|ss?)$/, 1000],
		[/^mm?$/, 60000],
		[/^(?:HH?|hh?|kk?)$/, 3600000],
	];

	test.each([0, 1, 6])('with the week from day %i', (weekStartDay) => {
		kk_date.config({ weekStartDay });
		const wrong = [];
		const used = new Set();
		for (let i = 0; i < 1500; i++) {
			const extra = next(3) === 0 ? [pick(OTHERS)] : [];
			const tokens = shuffled([...pick(DATES).map(pick), ...pick(TIMES), ...extra]);
			const parts = tokens.flatMap((token, j) => (j === 0 ? [{ token }] : [{ text: pick(SIGNS) }, { token }]));
			const ms = Date.UTC(1969 + next(100), next(12), 1 + next(31), next(24), next(60), next(60), next(1000));
			const step = PRECISION.find(([pattern]) => tokens.some((token) => pattern.test(token)))?.[1] ?? DAY;
			const text = textOf(parts, fieldsAt(ms, weekStartDay, UTC));
			const expected = new Date(Math.floor(ms / step) * step).getTime();
			for (const strict of [false, true]) {
				kk_date.caching({ status: i % 2 === 0 });
				let actual;
				try {
					actual = new kk_date(text, templateOf(parts), { strict }).getTime();
				} catch ({ message }) {
					actual = message;
				}
				if (actual !== expected) {
					wrong.push(`${templateOf(parts)}: ${text}, strict ${strict}: ${actual}, not ${expected}`);
				}
			}
			for (const token of tokens) {
				used.add(token);
			}
		}
		expect(wrong).toEqual([]);
		expect(TOKENS.filter((token) => !used.has(token))).toEqual(['ZZ', 'zz', 'zzz', 'SSSS', 'SSSSSS', 'SSSSSSS', 'SSSSSSSS', 'SSSSSSSSS']);
	});
});

describe('a text that contradicts itself is no date', () => {
	// The same template with a text that does not, for each
	test.each([
		['the number of a weekday and a date', 'YYYY-MM-DD E', '2024-08-23 1', '2024-08-23 5'],
		['the same with d', 'DD.MM.YYYY (d)', '23.08.2024 (4)', '23.08.2024 (5)'],
		['the same with e', 'DD.MM.YYYY (e)', '23.08.2024 (6)', '23.08.2024 (5)'],
		['the day of the year and a date', 'YYYY-MM-DD DDDD', '2024-08-23 235', '2024-08-23 236'],
		['the day of the year and a month', 'YYYY DDDD MM', '2024 236 09', '2024 236 08'],
		['a quarter and a month', 'YYYY Q MM', '2024 2 08', '2024 3 08'],
		['a week and a date', 'YYYY-MM-DD [W]W', '2024-08-23 W35', '2024-08-23 W34'],
		['the year of a week and a date', 'YYYY-MM-DD GGGG', '2024-12-31 2024', '2024-12-31 2025'],
		['a week of weekStartDay and a date', 'YYYY-MM-DD w', '2024-08-18 33', '2024-08-18 34'],
		['two years', 'YY (YYYY)', '23 (2024)', '24 (2024)'],
		['two months', 'MMMM YYYY (MM)', 'August 2024 (09)', 'August 2024 (08)'],
		['two names of months', 'MMMM MMM YYYY', 'August Sep 2024', 'August Aug 2024'],
		['two days', 'D/M/YYYY DD', '23/8/2024 24', '23/8/2024 23'],
		['two hours', 'HH:mm (H)', '14:30 (15)', '14:30 (14)'],
		['an hour of 24 and one of 12', 'HH:mm h:mm A', '14:30 2:30 AM', '14:30 2:30 PM'],
		['an hour and the half of a day', 'HH:mm A', '14:30 AM', '14:30 PM'],
		['midnight in the afternoon', 'HH:mm A', '00:30 PM', '00:30 AM'],
		['two minutes', 'HH:mm [m]m', '14:30 m31', '14:30 m30'],
		['two fractions', 's.SSS S', '1.234 3', '1.234 2'],
		['two fractions behind the milliseconds', 's.SSSSSS SSSSS', '1.123456 12346', '1.123456 12345'],
		['24 hours and another number of them with AM or PM', 'H k A', '3 14 PM', '14 14 PM'],
		['the same behind a date', 'YYYY-MM-DD HH:mm k A', '2024-08-23 08:15 21 PM', '2024-08-23 21:15 21 PM'],
		['24 hours and 12 of them', 'HH:mm h:mm A', '02:30 2:30 PM', '02:30 2:30 AM'],
		['a timestamp and an hour with its half', 'X H A', '1724407200 11 AM', '1724407200 10 AM'],
		['a timestamp with milliseconds and the half of a day', 'X.SSS A', '1724407200.045 PM', '1724407200.045 AM'],
		['two halves of a day', 'YYYY-MM-DD A (a)', '2024-08-23 AM (pm)', '2024-08-23 PM (pm)'],
		['two offsets', 'DD/MM/YYYY HH:mm Z (z)', '23/08/2024 10:30 +03:00 (UTC)', '23/08/2024 10:30 +03:00 (GMT+3)'],
		['a timestamp and a date', 'YYYY-MM-DD X', '2024-08-24 1724407200', '2024-08-23 1724407200'],
		['a timestamp and a time', 'x HH', '1724407200000 11', '1724407200000 10'],
		['two timestamps', 'x X', '1724407200045 1724407201', '1724407200045 1724407200'],
		['milliseconds and a timestamp that has them', 'x SSS', '1724407200000 045', '1724407200045 045'],
		['two weekdays', 'dddd E', 'Friday 1', 'Friday 5'],
		['two names of weekdays', 'dddd (dd)', 'Friday (Mo)', 'Friday (Fr)'],
	])('%s', (_, template, wrong, right) => {
		for (const strict of [false, true]) {
			expect([strict, read(wrong, template, { strict })]).toEqual([strict, 'Invalid Date']);
			expect([strict, read(right, template, { strict })]).toEqual([strict, expect.stringMatching(/^\d{4}-/)]);
		}
		// (isValid() only says that it has the form, see docs/API-REFERENCE.md)
		expect(kk_date.isValid(wrong, template)).toBe(true);
	});

	test('days and weeks that only other years have', () => {
		expect(['2023-366', '2024-366'].map((text) => read(text, 'YYYY-DDD'))).toEqual(['Invalid Date', '2024-12-31']);
		expect(['2024-W53', '2020-W53'].map((text) => read(text, 'GGGG-[W]WW'))).toEqual(['Invalid Date', '2020-12-28']);
		expect(['2024 53', '2022 53'].map((text) => read(text, 'gggg w'))).toEqual(['Invalid Date', '2022-12-25']);
		jest.setSystemTime(Date.UTC(2023, 5, 1));
		expect([read('366', 'DDD'), read('365', 'DDD')]).toEqual(['Invalid Date', '2023-12-31']);
	});

	// As with the predefined templates: '23 August 2024 Monday' is 23 August for 'DD MMMM YYYY dddd'
	test('the name of a weekday next to a day is only compared with strict, but it has to be one', () => {
		for (const [template, right, wrong, none] of [
			['DD MMMM YYYY dddd', '23 August 2024 Friday', '23 August 2024 Monday', '23 August 2024 Someday'],
			['dddd, D MMMM YYYY HH:mm', 'Friday, 23 August 2024 00:00', 'Monday, 23 August 2024 00:00', 'Someday, 23 August 2024 00:00'],
			['ddd YYYY-DDDD', 'Fri 2024-236', 'Mon 2024-236', 'Foo 2024-236'],
			['X dddd', '1724371200 Friday', '1724371200 Monday', '1724371200 Someday'],
		]) {
			expect([right, wrong].map((text) => read(text, template))).toEqual(['2024-08-23', '2024-08-23']);
			expect(read(none, template)).toMatch(/^Invalid/);
			expect([right, wrong].map((text) => read(text, template, true))).toEqual(['2024-08-23', 'Invalid Date']);
		}
		// (in a year without one, the day of this year)
		expect([read('Friday 19/1', 'dddd D/M', true), read('Thursday 19/1', 'dddd D/M', true)]).toEqual(['2024-01-19', 'Invalid Date']);
	});

	test('"2:30 PM" with H is the afternoon, as in moment, and not what format() writes', () => {
		for (const [text, expected] of [
			['2:30 PM', '2024-01-17T14:30'],
			['12:30 PM', '2024-01-17T12:30'],
			['12:30 AM', '2024-01-17T00:30'],
			['2:30 AM', '2024-01-17T02:30'],
		]) {
			expect([text, read(text, 'H:mm A')]).toEqual([text, expected]);
			expect(moment.utc(text, 'H:mm A').toISOString()).toBe(`${expected}:00.000Z`);
		}
		expect([read('2:30 PM', 'H:mm A', true), read('2:30 AM', 'H:mm A', true)]).toEqual(['Invalid Date', '2024-01-17T02:30']);
		// (also where the fields are compared, and with k)
		for (const template of ['H:mm A, E', 'k:mm A, E']) {
			expect([template, read('2:30 PM, 5', template), read('2:30 PM, 5', template, true)]).toEqual([template, '2024-01-19T14:30', 'Invalid Date']);
		}
	});

	// 'hh:mm' always needed it. moment takes half past two in the night
	test('an hour of 12 without AM or PM is none', () => {
		expect([read('2:30', 'h:mm'), read('2:30 PM', 'h:mm')]).toEqual(['Invalid Date', '2024-01-17T14:30']);
		expect([read('02:30', 'hh:mm'), read('02:30 PM', 'hh:mm')]).toEqual(['Invalid format ! hh:mm !', '2024-01-17T14:30']);
		expect(read('02 (14)', 'hh (HH)')).toBe('2024-01-17T14:00');
	});
});

describe('a text that can be divided in several ways', () => {
	test.each([
		['Hm', '111', '241', '2024-01-17T02:41'],
		['YYYYMD', '2024111', '2024101', '2024-10-01'],
		['DMYYYY', '1112024', '2382024', '2024-08-23'],
		['MMMMDH', 'August123', 'August93', '2024-08-09T03:00'],
	])('%s: "%s" is refused, "%s" has one date', (template, ambiguous, clear, expected) => {
		for (const strict of [false, true]) {
			expect(read(ambiguous, template, { strict })).toBe(`Invalid format ! ${template} ! (${ambiguous} can be read in more than one way)`);
			expect(read(clear, template, { strict })).toBe(expected);
		}
		expect(kk_date.isValid(ambiguous, template, true)).toBe(true);
	});

	test('two divisions with the same date are one', () => {
		expect(read('5th 5', 'Do D')).toBe('2024-01-05');
		// (1 and 11, or 11 and 1, and the numbers of the month behind them say which)
		expect([read('2024111 01', 'YYYYMD MM'), read('2024111 11', 'YYYYMD MM')]).toEqual(['2024-01-11', '2024-11-01']);
	});

	test('the name of a weekday says which one is meant', () => {
		for (const strict of [false, true]) {
			// (11 January 2024 was a Thursday, and 1 November a Friday)
			expect(['2024111Thursday', '2024111Friday'].map((text) => read(text, 'YYYYMDdddd', strict))).toEqual(['2024-01-11', '2024-11-01']);
		}
		expect(read('2024111Monday', 'YYYYMDdddd')).toMatch(/can be read in more than one way/);
	});

	test('by default, what strict takes comes first: 01 is no D', () => {
		expect(read('20240101', 'YYYYMD')).toBe('2024-01-01');
		expect(read('2024101', 'YYYYMD')).toBe('2024-10-01');
	});

	test('more divisions than can be looked at are not looked at for long', () => {
		const template = `${'Hm'.repeat(20)} YYYY`;
		const text = `${'1'.repeat(60)} 2024`;
		expect(read(text, template)).toMatch(/can be read in more than one way\)$/);
		expect(read(`${'12'.repeat(20)} 2024`, 'Hm'.repeat(20))).toMatch(/^Invalid format/);
	});
});

// A text of 256 characters that only looks like a date took 1.5 s: all its divisions were tried, though it does not even have the form
test('the divisions of a text without the form of the template are not looked for', () => {
	const triedFor = (text, template) => {
		const exec = jest.spyOn(RegExp.prototype, 'exec');
		try {
			expect(read(text, template)).toBe(`Invalid format ! ${template} !`);
			return exec.mock.calls.length;
		} finally {
			exec.mockRestore();
		}
	};
	const template = 'zzzzMMMMzzzzMM[x]';
	read('UTCZAugustUTCZ08x', template); // (the names of all languages first)
	expect(kk_date.isValid('UTCZAugustUTCZ08x', template)).toBe(true);
	expect(triedFor(`UTC ${'May UTC '.repeat(31)}y`, template)).toBeLessThan(5000);
});

describe('templates that name no date', () => {
	test.each([
		// no token, and none of a date or a time
		...['', '---', '[hello]', 'RFC', 'A', 'Z', 'z', 'a Z', '[at] zzz', '2024'],
		// the half of a day without an hour, or without a complete date
		...['YYYY-MM-DD mm:ss A', 'mm:ss a', 'D/M A', 'dddd A'],
		// years with more than four digits: YYYYYY would be YYYY and YY, and '002020' the year 20
		...['YYYYYY-MM-DD', 'YYYYY', 'DD.MM.YYYYYYYY', 'GGGGGG-[W]WW', 'ggggg w'],
		// a week in a calendar year: 29 December 2025 is in the first one of 2026
		...['YYYY-[W]WW', 'YYYY-[W]WW-E', 'YYYY w', 'MM W', 'GGGG-ww', 'gggg-WW', 'GGGG-MM-DD', 'W w'],
		// what leaves the day open
		...['MMMM dddd', 'YYYY E', 'GGGG E', 'Q DD', 'YYYY DD', 'MM DDDD'],
	])('%s', (template) => {
		for (const [text, options] of [
			[new kk_date('2024-08-23 10:30').clone().format('YYYY'), undefined],
			['2024-W34', true],
		]) {
			expect(read(text, template, options)).toBe(`Unsupported Format! ${template} !`);
		}
		// (an instant has no text)
		expect(new kk_date(new Date(0), template).getTime()).toBe(0);
	});

	test('the same fields next to a complete date are compared with it', () => {
		for (const [template, text] of [
			['YYYY-MM-DD [W]WW', '2024-08-23 W34'],
			['GGGG-MM-DD YYYY', '2024-08-23 2024'],
			['GGGG-[W]WW-E MM', '2024-W34-5 08'],
			['gggg w dddd DDD', '2024 34 Friday 236'],
			['gggg-ww W ddd', '2024-34 34 Fri'],
			['W E D GGGG', '34 5 23 2024'],
			['YYYY DDDD dddd W w', '2024 236 Friday 34 34'],
			['Q DD/MM/YYYY', '3 23/08/2024'],
		]) {
			expect([template, read(text, template)]).toEqual([template, '2024-08-23']);
		}
	});

	test('the name of a timezone says no offset', () => {
		for (const [template, text, zone] of [
			['DD/MM/YYYY HH:mm z', '23/08/2024 10:30 EST', 'EST'],
			['DD/MM/YYYY HH:mm zz', '23/08/2024 10:30 CET', 'CET'],
			['DD/MM/YYYY HH:mm zzz', '23/08/2024 10:30 Central European Summer Time', 'Central European Summer Time'],
			['DD/MM/YYYY HH:mm Z', '23/08/2024 10:30 +15:00', '+15:00'],
		]) {
			expect(read(text, template)).toBe(`Invalid timezone: ${zone}`);
			expect(read(text, template, { timezone: 'Asia/Tokyo' })).toBe(`Invalid timezone: ${zone}`);
		}
	});

	test('a text of another form', () => {
		expect(read('2024-08-23', 'DD/MM/YYYY HH:mm')).toBe('Invalid format ! DD/MM/YYYY HH:mm !');
		expect(read('23/08/2024 10:30 x', 'DD/MM/YYYY HH:mm')).toBe('Invalid format ! DD/MM/YYYY HH:mm !');
		expect(read('3/8/2024 9:30', 'DD/MM/YYYY HH:mm')).toBe('Invalid format ! DD/MM/YYYY HH:mm !');
		expect(read('23 Foo 2024 10:30', 'DD MMM YYYY HH:mm:ss')).toBe('Invalid format ! DD MMM YYYY HH:mm:ss !');
		expect(read('23. Foo 2024', 'DD. MMM YYYY')).toBe('Invalid Date');
		expect(read('9999999999999', 'X')).toBe('Invalid Date');
		for (const nothing of [null, undefined, Symbol('x'), ['23/08/2024 10:30']]) {
			expect(() => new kk_date(nothing, 'DD/MM/YYYY HH:mm')).toThrow(/^Invalid (?:Date|format)/);
		}
	});
});

describe('the timezone of a text', () => {
	test('a wall clock is read in the global timezone or that of the options, an instant in none', () => {
		const NEW_YORK = { timezone: 'America/New_York' };
		kk_date.config({ timezone: 'Asia/Kolkata' });
		for (const caching of [false, true, true]) {
			kk_date.caching({ status: caching });
			expect(read('23/08/2024 10:30', 'DD/MM/YYYY HH:mm')).toBe('2024-08-23T05:00');
			expect(read('23/08/2024 10:30', 'DD/MM/YYYY HH:mm', NEW_YORK)).toBe('2024-08-23T14:30');
			expect(read('23/08/2024', 'DD/MM/YYYY[]')).toBe('2024-08-22T18:30');
			for (const options of [undefined, NEW_YORK, { disambiguation: 'reject' }]) {
				expect(read('23/08/2024 10:30 +03:00', 'DD/MM/YYYY HH:mm Z', options)).toBe('2024-08-23T07:30');
				expect(read('1724407200', '[]X', options)).toBe('2024-08-23T10:00');
			}
			// (half past three in India, six in New York)
			expect(read('1724407200 15', 'X HH')).toBe('2024-08-23T10:00');
			expect(read('1724407200 06', 'X HH')).toBe('Invalid Date');
			expect(read('1724407200 06', 'X HH', NEW_YORK)).toBe('2024-08-23T10:00');
			expect(read('1724407200 13 +03:00', 'X HH Z')).toBe('2024-08-23T10:00');
		}
		expect(new kk_date('23/08/2024 10:30 +03:00', 'DD/MM/YYYY HH:mm Z', NEW_YORK).format('YYYY-MM-DD HH:mm')).toBe('2024-08-23 03:30');
		kk_date.config({ timezone: 'America/New_York' });
		expect(read('1724407200 15', 'X HH')).toBe('Invalid Date');
	});

	// detected_format is the template, and these are the words it has for instants
	test('a template that looks like the name of a kind of input is only a template', () => {
		kk_date.config({ timezone: 'Asia/Kolkata' });
		for (const [template, text, expected] of [
			['Xx', '17244072001724407200000', '2024-08-23T10:00'],
			['now', 'no34', '2024-08-17T18:30'],
			['kkDate', '', /^Invalid format/],
			['ISO8601', 'I5O8601', '2024-01-16T18:30:00.500Z'],
		]) {
			expect(read(text, template)).toEqual(typeof expected === 'string' ? expected : expect.stringMatching(expected));
			if (typeof expected === 'string') {
				expect(read(text, template, { timezone: 'UTC' }) === expected).toBe(template === 'Xx');
			}
		}
		const midnights = ['Asia/Tokyo', 'America/New_York'].map((timezone) => read('no34', 'now', { timezone }));
		expect(midnights).toEqual(['2024-08-17T15:00', '2024-08-18T04:00']);
	});

	test('a time that the clocks skip or repeat', () => {
		const TEMPLATE = 'D MMMM YYYY h:mm A';
		for (const [text, expected] of [
			// 27 October 2024, 01:30 in London: first in summer time
			['27 October 2024 1:30 AM', { compatible: '2024-10-27T00:30', earlier: '2024-10-27T00:30', later: '2024-10-27T01:30' }],
			// 31 March 2024, 01:30: does not exist
			['31 March 2024 1:30 AM', { compatible: '2024-03-31T01:30', earlier: '2024-03-31T00:30', later: '2024-03-31T01:30' }],
		]) {
			for (const [disambiguation, instant] of Object.entries(expected)) {
				expect([disambiguation, read(text, TEMPLATE, { timezone: 'Europe/London', disambiguation })]).toEqual([disambiguation, instant]);
			}
			expect(read(text, TEMPLATE, { timezone: 'Europe/London', disambiguation: 'reject' })).toMatch(/^Invalid Date: /);
		}
		// (with its offset, it is one of them)
		const [first, second] = ['27/10/2024 01:30 +01:00', '27/10/2024 01:30 +00:00'].map((text) =>
			read(text, 'DD/MM/YYYY HH:mm Z', { timezone: 'Europe/London' }),
		);
		expect([first, second]).toEqual(['2024-10-27T00:30', '2024-10-27T01:30']);
		// In Santiago, 8 September 2024 began at one o'clock
		expect(read('8/9/2024', 'D/M/YYYY', { timezone: 'America/Santiago' })).toBe('2024-09-08T04:00');
		// and 31 March 1919 in Toronto at half past twelve: the clocks had gone forward at half past eleven the evening before
		expect(read('31/3/1919', 'D/M/YYYY', { timezone: 'America/Toronto' })).toBe('1919-03-31T04:30');
	});
});

describe('isValid() and the constructor decide together', () => {
	const next = randomNumbers(11);
	const pick = (list) => list[next(list.length)];
	const SIGNS = [' ', '-', '/', ', ', '.', ':'];
	// Each token for one of two dates: many contradict each other, and many templates name no date
	test('what the constructor reads is valid, and what is not read has one of four reasons', () => {
		const wrong = [];
		const counts = { read: 0, unsupported: 0, form: 0, date: 0 };
		for (let i = 0; i < 6000; i++) {
			const tokens = Array.from({ length: 1 + next(4) }, () => pick(TOKENS));
			const parts = tokens.flatMap((token, j) => (j === 0 ? [{ token }] : [{ text: pick(SIGNS) }, { token }]));
			const days = [0, next(3) * next(300)].map((day) => fieldsAt(Date.UTC(1970 + next(98), next(12), 1 + day, next(24), next(60)), 0, UTC));
			const text = parts.map((part) => textOf([part], pick(days)).replace(part.token?.startsWith('h') ? / [AP]M$/ : /^$/, '')).join('');
			const changed = next(4) === 0 ? text.replace(/\d/, String(next(10))) : text;
			const template = templateOf(parts);
			const byDefault = read(changed, template);
			for (const strict of [false, true]) {
				const result = strict ? read(changed, template, { strict }) : byDefault;
				const isValid = kk_date.isValid(changed, template, strict);
				const isRead = /^-?\d/.test(result);
				if (isRead && !isValid) {
					wrong.push(`${template}: "${changed}" is ${result}, but not valid (strict ${strict})`);
				}
				if (isRead && result !== byDefault) {
					wrong.push(`${template}: "${changed}" is ${result} with strict, and ${byDefault} without`);
				}
				if (!strict && result === `Invalid format ! ${template} !` && isValid) {
					wrong.push(`${template}: "${changed}" has the form, but the error says it has not`);
				}
				const reason = isRead ? 'read' : ({ U: 'unsupported', 'Invalid f': 'form' }[result.match(/^U|^Invalid f/)?.[0]] ?? 'date');
				counts[reason]++;
			}
		}
		expect(wrong).toEqual([]);
		expect(Math.min(...Object.values(counts))).toBeGreaterThan(250);
	});
});

test('the cache keeps what is the same date the next time, and neither long templates nor long texts', () => {
	kk_date.caching({ status: true });
	kk_date.caching_flush();
	const keysAfter = (text, template) => {
		const before = kk_date.caching_status().total;
		new kk_date(text, template);
		return kk_date.caching_status().total - before;
	};
	expect(keysAfter('23/08/2024 10:30', 'DD/MM/YYYY HH:mm')).toBe(1);
	expect(keysAfter('23/08/2024 10:30', 'DD/MM/YYYY HH:mm')).toBe(0);
	expect(keysAfter('23/08/2024 10:30', 'DD/MM/YYYY mm:ss')).toBe(1);
	expect(read('23/08/2024 10:30', 'DD/MM/YYYY mm:ss')).toBe('2024-08-23T00:10:30');
	expect(read('23/08/2024 10:30', 'DD/MM/YYYY HH:mm')).toBe('2024-08-23T10:30');
	expect(keysAfter('5', 'e')).toBe(0);
	expect(keysAfter('10:30 +03:00', 'HH:mm Z')).toBe(0);
	expect(keysAfter(`${'x'.repeat(100)} 2024`, `[${'x'.repeat(100)}] YY[]YY`.replace('YY[]YY', 'YYYY'))).toBe(1);
	expect(keysAfter(`${'y'.repeat(100)} 2024`, `[${'y'.repeat(50)}][${'y'.repeat(50)}]${'[]'.repeat(20)} YYYY`)).toBe(0);
});

// (read as a number, which has 16 digits, "1724457599.999999999" was 1724457600: the next day. What is expected is calculated from the digits)
test('a text with seconds is cut off behind the milliseconds, however many digits it has', () => {
	const millisecondsOf = (text) => {
		const [, sign, whole, fraction = ''] = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(text);
		const unit = 10n ** BigInt(Math.max(fraction.length - 3, 0));
		const value = BigInt(whole + fraction.padEnd(3, '0'));
		// (towards the past, as in a text of ISO 8601)
		return Number(sign === '-' ? -((value + unit - 1n) / unit) : value / unit);
	};
	expect(['1.0009', '-1.5', '-1.0001', '-0.0005', '7'].map(millisecondsOf)).toEqual([1000, -1500, -1001, -1, 7000]);
	kk_date.config({ timezone: 'UTC', locale: 'en' });
	// ends of a day, a year and a minute, and the last moments before the clocks change in New York and Istanbul
	const SECONDS = ['1724457599', '1704067199', '1710053999', '1730613599', '1459040399', '0', '1', '59', '253402300799', '8639999999999'];
	const FRACTIONS = [
		'9',
		'999',
		'9999',
		'999999',
		'9999999',
		'999999999',
		'9999999999999999',
		'0009999999999999',
		'1230000000000001',
		'000',
		'0000001',
		'5',
	];
	const wrong = [];
	for (const seconds of SECONDS) {
		for (const fraction of ['', ...FRACTIONS]) {
			for (const sign of ['', '-', '+']) {
				const text = `${sign}${seconds}${fraction === '' ? '' : `.${fraction}`}`;
				const expected = millisecondsOf(text);
				const found = new kk_date(text, 'X').getTime();
				const isInFront = new kk_date(`at ${text}`, '[at] X').getTime();
				if (found !== expected || isInFront !== expected || (fraction.length <= 3 && new kk_date(text, 'X', true).getTime() !== expected)) {
					wrong.push([text, expected, found, isInFront]);
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	// the last instant there is, and the ones next to it
	const MAX = 8640000000000;
	expect([`${MAX}`, `${MAX}.0009`, `-${MAX}`, `-${MAX}.000`].map((text) => new kk_date(text, 'X').getTime())).toEqual([
		8.64e15, 8.64e15, -8.64e15, -8.64e15,
	]);
	for (const text of [`${MAX}.001`, `${MAX + 1}`, `-${MAX}.000000001`, `-${MAX}.001`]) {
		expect(() => new kk_date(text, 'X')).toThrow('Invalid Date');
	}
	// the same instant as in ISO 8601, on the evening before
	const last = new kk_date('2024-08-23T23:59:59.999999999Z');
	expect(new kk_date('1724457599.999999999', 'X').toISOString()).toBe(last.toISOString());
	expect(new kk_date('1710053999.999999999', 'X').tz('America/New_York').format('HH:mm:ss.SSS Z')).toBe('01:59:59.999 -05:00');
});

test('behind X, SSS are milliseconds of their own, and no decimals of the seconds', () => {
	expect([new kk_date('-1.500', 'X').getTime(), new kk_date('-1.500', 'X.SSS').getTime()]).toEqual([-1500, -500]);
	expect([new kk_date('1.500', 'X').getTime(), new kk_date('1.500', 'X.SSS').getTime()]).toEqual([1500, 1500]);
	const date = new kk_date(new Date(-500));
	expect([date.format('X.SSS'), new kk_date(date.format('X.SSS'), 'X.SSS').getTime()]).toEqual(['-1.500', -500]);
});
