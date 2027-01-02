const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { common_languages, other_languages } = require('../constants');

// Texts of ordinary data that look a little like a date: versions, units, fractions, titles; and dates as programs export them.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';
const YEAR = 2026; // (of the clock of these tests: on New Year's Eve, that of the computer can be in another one than the file was loaded in)

beforeEach(() => {
	jest.useFakeTimers({ now: Date.UTC(YEAR, 5, 15, 12) });
	kk_date.config({ timezone: 'UTC', locale: 'en' });
});

afterEach(() => jest.useRealTimers());

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const read = (text, options, library = kk_date) => {
	try {
		return new library(text, options).format('YYYY-MM-DD HH:mm:ss');
	} catch (error) {
		return error.message;
	}
};
const readAll = (rows, options) => rows.map(([text]) => [text, read(text, options)]);
const expectNone = (texts) => {
	const readTexts = texts
		.map((text) => [text, read(text), read(text, { strict: true })])
		.filter(([, ...results]) => results.some((result) => result !== INVALID));
	expect(readTexts).toEqual([]);
};

describe('the datetime of SAS', () => {
	// The documentation of DATETIMEw.d: "ddmmmyy:hh:mm:ss.ss", 10NOV05:03:49:19. It was today's year at 05:03:49.019
	test.each([
		['DATETIME16.', 'DDMMMYY:HH:mm:ss'],
		['DATETIME18.', 'DDMMMYYYY:HH:mm:ss'],
		['DATETIME13.', 'DDMMMYY:HH:mm'],
		['DATETIME21.2', 'DDMMMYYYY:HH:mm:ss.SS'],
	])('%s', (_name, template) => {
		const wrong = [];
		for (let i = 0; i < 1200; i++) {
			// (the two digits of a year stand for 1950 to 2049)
			const date = moment.utc(Date.UTC(1950, 0, 1) + i * 86400000 * 30.4 + i * 3723450);
			const text = date.format(template).toUpperCase();
			const expected = date
				.clone()
				.startOf(template.includes('ss') ? 'second' : 'minute')
				.format('YYYY-MM-DD HH:mm:ss');
			if (read(text) !== expected || read(text, { strict: true }) !== expected) {
				wrong.push([text, read(text), expected]);
			}
		}
		expect(wrong).toEqual([]);
	});

	test('the same with signs, as in the logs of web servers', () => {
		const rows = [
			['23/Aug/21:10:30:00', '2021-08-23 10:30:00'],
			['23-Aug-2021:10:30:00', '2021-08-23 10:30:00'],
			['23/Aug/2021:10:30:00 +0300', '2021-08-23 07:30:00'],
			// a time of its own needs a space in front of it
			['23 Aug 21:10:30', `${YEAR}-08-23 21:10:30`],
			['23/Aug/21:10:30', INVALID],
		];
		expect(readAll(rows)).toEqual(rows);
	});
});

describe('numbers with a unit or a code', () => {
	// "M2" is February in Rombo, and "ng3" March in Kwasio
	test('an area is no day in February', () => {
		const days = Array.from({ length: 31 }, (_, index) => index + 1);
		expectNone(days.flatMap((day) => ['m2', 'M2', 'm3', 'M3', 'ng3'].map((unit) => `${day} ${unit}`)));
		expect(kk_date.isValid('M2', 'MMM', true)).toBe(false);
		kk_date.config({ locale: 'rof' });
		expect(read('20 M2')).toBe(`${YEAR}-02-20 00:00:00`);
	});

	// Asteroids, codes, and what Intl writes for 1984 months in Polish: the order of Cornish, and short names of rare languages
	test('a year and a short word are no month, unless it is one in the global language or in English', () => {
		expectNone(['1898 DU', '1969 ME', '1978 NG6', '1999 NG11', '2024 GEN', '2024 MET', '1984 mies.']);
		expect([read('2024 Aug'), read('2024 mei')]).toEqual(['2024-08-01 00:00:00', '2024-05-01 00:00:00']); // (Dutch, in full)
		kk_date.config({ locale: 'kw' });
		expect(read('1898 Du')).toBe('1898-11-01 00:00:00');
	});
});

describe('labels in front of a short date', () => {
	test('one or two letters are a weekday only in the global language, in English, or in front of a date with dots', () => {
		expectNone([
			...['Version', 'ver.', 'v.', 'v', 'V', 'p.', 'No.', '§', '#', '№', 'K.'].map((label) => `${label} 1.2.10`),
			'v.1.2.10',
			'N° 3/11/90',
			'Az. 5/19/97',
			'K. 3/5/95',
			'PO 3/4/24',
			'PO-6/11/26',
			'Vo 3/4/24',
		]);
		const rows = [
			['Fri, 23.08.24', '2024-08-23 00:00:00'],
			['Fri 8/23/24', '2024-08-23 00:00:00'],
			['Fr 8/23/24', '2024-08-23 00:00:00'],
			// German
			...['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((day, index) => [`${day} ${19 + index}.08.24`, `2024-08-${19 + index} 00:00:00`]),
			['Fr. 23.8.24', '2024-08-23 00:00:00'],
			// a year of four digits can have every word in front
			['v. 1.2.2010', '2010-02-01 00:00:00'],
			['PO 3/4/2024', '2024-03-04 00:00:00'],
		];
		expect(readAll(rows)).toEqual(rows);
		kk_date.config({ locale: 'hu' });
		expect(read('V 25.08.24')).toBe('2024-08-25 00:00:00'); // vasárnap
	});

	test('a number and a comma in front of the month are no day, when there is another word', () => {
		expectNone(['Version 2, June 1991', 'GNU GENERAL PUBLIC LICENSE Version 2, June 1991', 'Vol. 12, May 2024', 'Issue 5, March 2024']);
		const rows = [
			['5, May, 1993', '1993-05-05 00:00:00'],
			['Friday 23, August 2024', '2024-08-23 00:00:00'],
			['Due 23 August, 2024', '2024-08-23 00:00:00'],
		];
		expect(readAll(rows)).toEqual(rows);
	});
});

describe('three numbers', () => {
	test('need the signs of a date between them', () => {
		expectNone([
			'10,20,30', // lists
			'7, 24, 25',
			'10, 20, 2030',
			'2024,08,23',
			'12*25*24',
			'7&24&25',
			'12=25=24',
			'8-16.00', // opening hours
			'10-18.30',
			'1 3/16', // fractions of an inch
			'33 1/3',
			'Awards 2015 2/2', // the second part of two
			'32 4.1.', // a page and a section
			'RFC 8422, 5.1.',
			'10.10.10.10:53', // an address with its port
			'24.3.24.19:22',
			'1 1 20%', // flex in CSS
			'2024/8-23',
		]);
		const rows = [
			['2024-8-23', '2024-08-23 00:00:00'],
			['2024 8 23', '2024-08-23 00:00:00'],
			['2024/08/23', '2024-08-23 00:00:00'],
			['23. 8. 2024', '2024-08-23 00:00:00'],
			['23 . 8 . 24', '2024-08-23 00:00:00'],
			['23 8 24', '2024-08-23 00:00:00'],
			['8 / 23 / 24', '2024-08-23 00:00:00'],
			["8/23/'24", '2024-08-23 00:00:00'],
			['23.8 2024', '2024-08-23 00:00:00'], // (with a year of four digits, the signs can be two)
			['23.8-2024', '2024-08-23 00:00:00'],
			['8/23 2024', '2024-08-23 00:00:00'],
			['23.08.2024.10:30', '2024-08-23 10:30:00'],
		];
		expect(readAll(rows)).toEqual(rows);
	});
});

describe('dates as they stand in a file', () => {
	test('in quotation marks or brackets', () => {
		const rows = [
			['"2024-08-23 10:30:15"', '2024-08-23 10:30:15'],
			['"2024-08-23T10:30:15Z"', '2024-08-23 10:30:15'], // JSON
			["'23.08.2024 10:30'", '2024-08-23 10:30:00'],
			['[2024-08-23 10:30:15]', '2024-08-23 10:30:15'],
			['[23/Aug/2024:10:30:00 +0300]', '2024-08-23 07:30:00'],
			['“2024-08-23 10:30”', '2024-08-23 10:30:00'],
			['"2024-08-23", "10:30"', INVALID],
			['[10:30]', INVALID],
		];
		expect(readAll(rows)).toEqual(rows);
		expect(readAll(rows, { strict: true })).toEqual(rows);
	});

	// Without a year, 5.2.0 read them; Intl writes "um", "alle" and "o" only behind a year
	test('with the word for "at" in front of the time, and what stands behind it', () => {
		const rows = [
			['15 Januar um 14:30', `${YEAR}-01-15 14:30:00`],
			['15 Ocak saat 14:30', `${YEAR}-01-15 14:30:00`],
			['15 gennaio alle 14:30', `${YEAR}-01-15 14:30:00`],
			['15 januari klockan 14:30', `${YEAR}-01-15 14:30:00`],
			['15 stycznia o 14:30', `${YEAR}-01-15 14:30:00`],
			['15 stycznia o godz. 14:30', `${YEAR}-01-15 14:30:00`],
			['15 gennaio ore 14:30', `${YEAR}-01-15 14:30:00`],
			['15 gennaio alle ore 14:30', `${YEAR}-01-15 14:30:00`],
			['15 tammi klo 14:30', `${YEAR}-01-15 14:30:00`],
			['15 января в 14:30', `${YEAR}-01-15 14:30:00`],
			['15 de enero a las 14:30', `${YEAR}-01-15 14:30:00`],
			['May 5 at 10:30 pm', `${YEAR}-05-05 22:30:00`],
			['23.08.2024 um 10:30 Uhr', '2024-08-23 10:30:00'],
			['23.08.2024 saat 10:30', '2024-08-23 10:30:00'],
			['23-08-2024 om 10:30 uur', '2024-08-23 10:30:00'],
			['8/23/2024 at 10:30', '2024-08-23 10:30:00'],
			['2024-08-23 at 10:30', '2024-08-23 10:30:00'],
			['23.08.2024 во 10:30', '2024-08-23 10:30:00'], // (Macedonian)
			['23.08.2024 г. во 22:30', '2024-08-23 22:30:00'],
			['23-08-2024 ás 10:30', '2024-08-23 10:30:00'], // (Galician)
			['Termin: 23.08.2024 um 10:30:15 Uhr', '2024-08-23 10:30:15'],
			// no other word can be there, and a time needs its date
			['15 Temmuz Meydanı 14:30', INVALID],
			['15 Temmuz Meydanı saat 14:30', INVALID],
			['Lunch at 12:30', INVALID],
			['5 May at at 12:30', INVALID],
			['10 at 10:30', INVALID],
			['2024 at 10:30', INVALID],
		];
		expect(readAll(rows)).toEqual(rows);
		expect(readAll(rows, { strict: true })).toEqual(rows);
	});

	// "10:30 2024-08-23" and "10:30, 23.08.2024" were read, but not "10:30, 2024-08-23"
	test('with the time in front of a date in numbers', () => {
		const dates = [
			'2024-08-23',
			'2024-8-23',
			'2024/08/23',
			'2024.08.23',
			'2024 08 23',
			'23.08.2024',
			'23-08-2024',
			'8/23/2024',
			'23.08.24',
			'8/23/24',
		];
		const rows = dates.flatMap((date) => [
			[`10:30, ${date}`, '2024-08-23 10:30:00'],
			[`10:30:15, ${date}`, '2024-08-23 10:30:15'],
			[`10:30:15.5 ${date}`, '2024-08-23 10:30:15'],
			[`2:30 PM, ${date}`, '2024-08-23 14:30:00'],
			[`10:30, ${date} (note)`, '2024-08-23 10:30:00'],
		]);
		expect(readAll(rows)).toEqual(rows);
		expect(readAll(rows, { strict: true })).toEqual(rows);
		// a time and a number that is no date, and a word behind the time that says something about it
		const texts = ['10:30, 5', '10:30, 2024', '10:30, 2024-08', '10:30, 8/23', '10:30, 1.2.3', '10:30, 20240823', '10:30:15, 123', '10:30, 11:30'];
		const others = ['10:30 BRT, 23.08.2024 (x)', '10:30 BRT, 23 August 2024 (x)', '10:30 foo, 23 August 2024 (UTC)', '10:30 foo, 23.08.2024'];
		const invalid = [...texts, ...others].map((text) => [text, INVALID]);
		expect(readAll(invalid)).toEqual(invalid);
	});

	// "23 August 2024 10:30." and "23.08.2024." were read
	test('with the period of a sentence behind the time', () => {
		const rows = [
			['23.08.2024 10:30.', '2024-08-23 10:30:00'],
			['2024-08-23 10:30.', '2024-08-23 10:30:00'],
			['8/23/2024 9:05.', '2024-08-23 09:05:00'],
			['23.08.2024 2:30 PM.', '2024-08-23 14:30:00'],
			// (behind the seconds, a fraction can have been cut off)
			['23.08.2024 10:30:15.', INVALID],
			['2024-08-23T10:30.', INVALID],
			['10:30.', INVALID],
			['23.08.2024 10:30..', INVALID],
		];
		expect(readAll(rows)).toEqual(rows);
		expect(readAll(rows, { strict: true })).toEqual(rows);
	});

	test('with the time in front: the signatures of Wikipedia', () => {
		const inTokyo = (text) => {
			try {
				return new kk_date(text, { timezone: 'Asia/Tokyo' }).toISOString();
			} catch (error) {
				return error.message;
			}
		};
		for (const [text, expected] of [
			['10:30, 23 August 2024 (UTC)', '2024-08-23T10:30:00.000Z'],
			['10:30, 23 August 2024 (UTC+2)', '2024-08-23T08:30:00.000Z'],
			['10:30 23 August 2024 (UTC)', '2024-08-23T10:30:00.000Z'],
			['2:30 PM, August 23, 2024 (EST)', '2024-08-23T19:30:00.000Z'],
			['10:30, 23 August 2024', '2024-08-23T01:30:00.000Z'],
			['10:30, 23.08.2024', '2024-08-23T01:30:00.000Z'],
			['10:30, 23 August 2024 (CEST)', INVALID],
		]) {
			expect([text, inTokyo(text)]).toEqual([text, expected]);
		}
	});
});

// API reference: with a format, the option strict follows the rules of isValid(text, format, true)
test('isValid() and the strict constructor agree about the months of all languages', () => {
	const different = [];
	const templates = ['MMM YYYY', 'MMMM YYYY'];
	const names = new Set(['Est', 'EST', 'PM', 'Foo']);
	for (const language of [...common_languages, ...other_languages]) {
		for (const month of ['long', 'short']) {
			const format = new Intl.DateTimeFormat(language, { month, timeZone: 'UTC' });
			for (let i = 0; i < 12; i++) {
				names.add(format.format(Date.UTC(2024, i, 15)));
			}
		}
	}
	for (const name of names) {
		for (const template of templates) {
			let isRead = true;
			try {
				new kk_date(`${name} 1947`, template, { strict: true });
			} catch ({ message }) {
				isRead = false;
				expect(['Invalid Date', `Invalid format ! ${template} !`]).toContain(message);
			}
			if (isRead !== kk_date.isValid(`${name} 1947`, template, true)) {
				different.push([name, template, isRead]);
			}
		}
	}
	expect(different).toEqual([]);
	expect(names.size).toBeGreaterThan(2000);
	expect(kk_date.isValid('EST 1947', 'MMM YYYY', true)).toBe(false); // (August in Cornish)
});

// Refusing "21.5 Mai" took 20 times as long as reading a date, because the orders of all languages with this month were tried. (What the texts
// are compared with is counted, as a time depends on the computer. The answer for the last texts is kept, so each of them is a new one. And a copy of the library, as the texts of the other tests fill its tables)
test('a text with a month and other numbers than those of a date is refused with as little work as a date is read', () => {
	let copy;
	jest.isolateModules(() => {
		copy = require('../index');
	});
	copy.config({ timezone: 'UTC', locale: 'en' });
	const comparisonsFor = (text, expected) => {
		const spies = [jest.spyOn(RegExp.prototype, 'exec'), jest.spyOn(String.prototype, 'startsWith'), jest.spyOn(String.prototype, 'includes')];
		const result = read(text, undefined, copy);
		const count = spies.reduce((sum, { mock }) => sum + mock.calls.length, 0);
		for (const spy of spies) {
			spy.mockRestore();
		}
		expect([text, result]).toEqual([text, expected]);
		return count;
	};
	read('24 de agosto de 2024', undefined, copy); // (the names and patterns, once)
	const reference = comparisonsFor('23 de agosto de 2024', '2024-08-23 00:00:00');
	expect(reference).toBeGreaterThan(100); // (the counter works)
	for (const [another, text] of [
		['22.5 Mai', '21.5 Mai'],
		['22.5.20 December', '21.5.20 December'],
		['Marseille 1 - 8 Mar', 'Marseille 1 - 9 Mar'],
		['FEB: 98', 'FEB: 99'],
		['9416 MAR 0986', '9417 MAR 0986'],
		['25-31;November', '26-31;November'],
		['Mart 1251.10', 'Mart 1250.10'],
	]) {
		read(another, undefined, copy);
		expect([text, comparisonsFor(text, INVALID) < 2 * reference]).toEqual([text, true]);
	}
});
