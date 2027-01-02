const { describe, test, expect } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { format_types } = require('../constants');

const pad = (n) => String(n).padStart(2, '0');
const HOURS = Array.from({ length: 31 }, (_, hour) => pad(hour));

describe('hours in the default mode', () => {
	// the API reference: up to 29, for trips after midnight, and up to 23 in five formats
	const UP_TO_23 = {
		'YYYY-MM-DD HH': (hour) => `2024-08-23 ${hour}`,
		'YYYY.MM.DD HH': (hour) => `2024.08.23 ${hour}`,
		'DD-MM-YYYY HH': (hour) => `23-08-2024 ${hour}`,
		YYYYMMDDHHmmss: (hour) => `20240823${hour}3015`,
		'YYYY-MM-DDTHH:mm:ss': (hour) => `2024-08-23T${hour}:30:15`,
	};
	const UP_TO_29 = {
		'YYYY-MM-DD HH:mm': (hour) => `2024-08-23 ${hour}:30`,
		'YYYY.MM.DD HH:mm': (hour) => `2024.08.23 ${hour}:30`,
		'DD.MM.YYYY HH:mm:ss': (hour) => `23.08.2024 ${hour}:30:15`,
		'DD-MM-YYYY HH:mm': (hour) => `23-08-2024 ${hour}:30`,
		'HH:mm': (hour) => `${hour}:30`,
		'HH:mm:ss.SSS': (hour) => `${hour}:30:15.123`,
		HH: (hour) => hour,
		'DD/MM/YYYY HH:mm': (hour) => `23/08/2024 ${hour}:30`,
	};

	test.each([
		...Object.keys(UP_TO_23).map((template) => [template, 23]),
		...Object.keys(UP_TO_29).map((template) => [template, 29]),
	])('%s: up to %d', (template, last) => {
		const spell = UP_TO_23[template] ?? UP_TO_29[template];
		expect(HOURS.filter((hour) => kk_date.isValid(spell(hour), template))).toEqual(HOURS.slice(0, last + 1));
		// and like moment in strict mode
		expect(HOURS.filter((hour) => kk_date.isValid(spell(hour), template, true))).toEqual(
			HOURS.filter((hour) => moment(spell(hour), template, true).isValid() && Number(hour) <= last),
		);
	});
});

describe('years', () => {
	const YEARS = ['0000', '0001', '0999', '1000', '1699', '1700', '2024', '2199', '2200', '9999'];
	const NO_YEARS = ['', '9', '24', '202', '12024', '+2024', '-2024'];
	const strictMoment = (text, template) => moment(text, template, true).isValid();
	const isStrict = (text, template) => kk_date.isValid(text, template, true);

	test.each([
		['YYYY/MM/DD', (year) => `${year}/12/31`],
		['DD/MM/YYYY HH:mm', (year) => `31/12/${year} 10:30`],
		['[Year] YYYY', (year) => `Year ${year}`],
		['MMMM D, YYYY', (year) => `December 31, ${year}`],
	])('a template of its own (%s) takes any four digits, as moment in strict mode', (template, spell) => {
		expect(format_types[template]).toBeUndefined();
		for (const isValid of [strictMoment, kk_date.isValid, isStrict]) {
			expect(YEARS.filter((year) => isValid(spell(year), template))).toEqual(YEARS);
			expect(NO_YEARS.filter((year) => isValid(spell(year), template))).toEqual([]);
		}
	});

	test.each([
		['DD MMMM YYYY', (year) => `23 August ${year}`],
		['D MMMM YYYY', (year) => `5 August ${year}`],
		['Do MMMM YYYY', (year) => `23rd August ${year}`],
		['Do MMM YYYY', (year) => `23rd Aug ${year}`],
		['DD MMM YYYY', (year) => `23 Aug ${year}`],
		['DD MMM YYYY HH:mm', (year) => `23 Aug ${year} 10:30`],
		['MMMM YYYY', (year) => `August ${year}`],
		['MMM YYYY', (year) => `Aug ${year}`],
		['YYYY MMM DD', (year) => `${year} Aug 23`],
		['YYYY MMMM DD', (year) => `${year} August 23`],
		['YYYY-MM-DD', (year) => `${year}-08-23`],
		['DD.MM.YYYY', (year) => `23.08.${year}`],
		['YYYYMMDD', (year) => `${year}0823`],
	])('a predefined one (%s) takes any four digits, and in strict mode nothing else', (template, spell) => {
		expect(format_types[template]).toBe(template);
		for (const isValid of [strictMoment, kk_date.isValid, isStrict]) {
			expect(YEARS.filter((year) => isValid(spell(year), template))).toEqual(YEARS);
		}
		for (const isValid of [strictMoment, isStrict]) {
			expect(NO_YEARS.filter((year) => isValid(spell(year), template))).toEqual([]);
		}
	});
});

test('strict: an offset has minutes from 00 to 59, and is at most 14:00', () => {
	const wrong = [];
	let valid = 0;
	for (let hour = 0; hour <= 15; hour++) {
		for (let minute = 0; minute <= 99; minute++) {
			for (const sign of ['+', '-']) {
				const isOffset = minute <= 59 && hour * 60 + minute <= 14 * 60;
				valid += isOffset ? 1 : 0;
				for (const offset of [`${sign}${pad(hour)}:${pad(minute)}`, `${sign}${pad(hour)}${pad(minute)}`]) {
					if (kk_date.isValid(`2024-01-15 10:00 ${offset}`, 'YYYY-MM-DD HH:mm Z', true) !== isOffset) {
						wrong.push(offset);
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(valid).toBe(2 * (14 * 60 + 1));
});

test('in the default mode, dddd takes what ddd takes: only the shape of a name counts', () => {
	const accepted = { ddd: [], dddd: [] };
	const TEXTS = [
		'Monday',
		'Mon',
		'Mon.',
		'Mondai',
		'M',
		'a.b',
		'lundi',
		'lun.',
		'Pazartesi',
		'segunda-feira',
		'thứ hai',
		'Mon day',
		'Mon,',
		'Monday 5',
		'5',
		'1st',
	];
	for (const template of ['ddd', 'dddd']) {
		accepted[template] = TEXTS.filter((text) => kk_date.isValid(text, template));
	}
	expect(accepted.dddd).toEqual(accepted.ddd);
	expect(accepted.dddd).toEqual(expect.arrayContaining(['Monday', 'Mon', 'Mondai', 'lundi', 'Pazartesi']));
	for (const text of ['Mon,', 'Monday 5', '5', '1st']) {
		expect(accepted.dddd).not.toContain(text);
	}
});

// The range of Date: 8,640,000,000,000,000 milliseconds before and after 1970
test('strict: a timestamp is one Date can hold', () => {
	const rows = [
		['8640000000000000', 'x', true],
		['-8640000000000000', 'x', true],
		['8640000000000001', 'x', false],
		['9999999999999999', 'x', false],
		['8640000000000', 'X', true],
		['8640000000000.001', 'X', false],
		['9999999999999', 'X', false],
		['1724407200', 'X', true],
		['1724407200.5', 'X', true],
	];
	for (const [text, template, expected] of rows) {
		const inRange = !Number.isNaN(new Date(Number(text) * (template === 'X' ? 1000 : 1)).getTime());
		expect([text, kk_date.isValid(text, template, true), inRange, moment(text, template, true).isValid()]).toEqual([
			text,
			expected,
			expected,
			expected,
		]);
		expect(kk_date.isValid(text, template)).toBe(true); // (the default mode looks at the shape only)
	}
});

// The last of two months or weekdays counts, but the first one has to be a name as well
test('strict: every name of a template is looked at, like in moment', () => {
	const rows = [
		['August Aug', 'MMMM MMM'],
		['Foo Aug', 'MMMM MMM'],
		['Aug Foo', 'MMM MMMM'],
		['Aug August', 'MMMM MMM'],
		['Foo 2024 (Aug)', 'MMMM YYYY (MMM)'],
		['August 2024 (Aug)', 'MMMM YYYY (MMM)'],
		['Friday Fri', 'dddd ddd'],
		['Foo Fri', 'dddd ddd'],
		['Fri Friday', 'dddd ddd'],
		['Fri Fr', 'ddd dd'],
		['Foo Fr', 'ddd dd'],
		['Friday, 23 August 2024 Fri', 'dddd, DD MMMM YYYY ddd'],
		['Foo, 23 August 2024 Fri', 'dddd, DD MMMM YYYY ddd'],
	];
	const results = (isValid) => rows.map(([text, template]) => [text, template, isValid(text, template)]);
	const actual = results((text, template) => kk_date.isValid(text, template, true));
	expect(actual).toEqual(results((text, template) => moment(text, template, true).isValid()));
	expect(actual.map(([, , isValid]) => isValid)).toEqual([true, false, false, false, false, true, true, false, false, true, false, true, false]);
});

// "heure d’été d’Europe centrale", "Midden-Europese zomertijd", "Москва, стандартное время" and "GMT-03:00" were none: only letters and spaces were
test('zzz takes every name format() prints', () => {
	const zones = Intl.supportedValuesOf('timeZone');
	const refused = [];
	let count = 0;
	let withSigns = 0;
	for (const locale of ['en', 'fr', 'it', 'nl', 'ru', 'fa', 'lo', 'mr', 'ja', 'he', 'sd', 'tr', 'de', 'vi']) {
		const names = new Set();
		for (const timezone of zones) {
			for (const month of [0, 6]) {
				const date = new kk_date(Date.UTC(2024, month, 15, 12)).config({ locale }).tz(timezone);
				names.add(date.format('zzz'));
				const text = date.format('DD.MM.YYYY HH:mm zzz');
				if (!kk_date.isValid(text, 'DD.MM.YYYY HH:mm zzz') || !kk_date.isValid(text, 'DD.MM.YYYY HH:mm zzz', true)) {
					refused.push(text);
				}
			}
		}
		count += names.size;
		withSigns += [...names].filter((name) => /[^\p{L}\p{M} ]/u.test(name)).length;
	}
	expect(refused).toEqual([]);
	expect(count).toBeGreaterThan(1000);
	expect(withSigns).toBeGreaterThan(300);
	const valid = (text, template) => [kk_date.isValid(text, template), kk_date.isValid(text, template, true)];
	expect(valid('', 'zzz')).toEqual([false, false]);
	expect(valid('12:30', 'zzz')).toEqual([false, false]);
	expect(valid('10:30 12:30', 'HH:mm zzz')).toEqual([false, false]);
	expect(valid('2024 Midden-Europese zomertijd, 10:30', 'YYYY zzz, HH:mm')).toEqual([true, true]);
	expect(valid('2024 Midden-Europese zomertijd, 10:70', 'YYYY zzz, HH:mm')).toEqual([false, false]);
});

// Four of the patterns for dates with names had no end, and two of them no beginning: "1st January 2024 foo" was a right 'Do MMMM YYYY'
describe('a format takes nothing in front of a date nor behind it', () => {
	const read = (...args) => {
		try {
			return new kk_date(...args).format('YYYY-MM-DD HH:mm');
		} catch (error) {
			return error.message;
		}
	};
	const INSTANT = '2024-05-03T14:30:45.123';
	// (the times with 12 hours have AM or PM behind them)
	const written = Object.keys(format_types).map((format) => [format, moment.utc(INSTANT).format(format.startsWith('hh') ? `${format} A` : format)]);

	test.each(written)('%s, "%s"', (format, text) => {
		expect(kk_date.isValid(text, format)).toBe(true);
		for (const longer of [`${text} foo`, `foo ${text}`, `${text}, foo`, `${text} 14:30`, `${text}/`]) {
			expect([longer, kk_date.isValid(longer, format), kk_date.isValid(longer, format, true)]).toEqual([longer, false, false]);
			expect([longer, read(longer, format)]).toEqual([longer, `Invalid format ! ${format} !`]);
		}
	});

	test.each([
		'1st January 2024',
		'1st Jan 2024',
		'Monday, 1 January 2024',
		'1 January Monday, 2024',
	])('without a format, a time behind it is read and another word is an error: %s', (text) => {
		expect(read(text)).toBe('2024-01-01 00:00');
		expect(read(`${text} 14:30`)).toBe('2024-01-01 14:30');
		expect(read(`${text} foo`)).toBe('Invalid Date');
	});
});

// "Friday" is no 'dd' for moment either. (kk-date knows the names of all languages, but these are none of two letters in any)
test("strict isValid(): 'dd' is the short form of a weekday only", () => {
	const names = ['Friday', 'Fri', 'Fr', 'Monday', 'Mon', 'Mo', 'Tuesday', 'Tue', 'Tu'];
	const answers = names.map((name) => [name, moment(name, 'dd', true).isValid()]);
	expect(answers.filter(([, isValid]) => isValid).map(([name]) => name)).toEqual(['Fr', 'Mo', 'Tu']);
	expect(names.map((name) => [name, kk_date.isValid(name, 'dd', true)])).toEqual(answers);
	expect(names.map((name) => kk_date.isValid(`${name}, 09 Feb 2024`, 'dd, DD MMM YYYY', true))).toEqual(names.map((name) => name === 'Fr'));
});
