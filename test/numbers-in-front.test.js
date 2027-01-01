const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');

// A number next to a date: of a section, a version, a score, an item of a list. Date takes the first one for the day and the others for a time:
// "Version 5.2: 23 August 2024" was 5 August, 02:23. A text is the date that is written there, or none. What it says is known, as the text is
// made here from a date and something that is no part of it.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const YEAR = 2026;

beforeEach(() => {
	jest.useFakeTimers({ now: Date.UTC(YEAR, 5, 15, 12) });
	kk_date.config({ timezone: 'UTC', locale: 'en' });
});

afterEach(() => {
	jest.useRealTimers();
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const INVALID = 'Invalid Date';
const read = (text, options) => {
	try {
		return new kk_date(text, options).toISOString();
	} catch (error) {
		return error.message;
	}
};
const iso = (...fields) => new Date(Date.UTC(...fields)).toISOString();

describe('a number, a sign, a number and a colon in front of a date', () => {
	test.each([
		'Version 5.2: 23 August 2024',
		'Version 5.2: August 23, 2024',
		'1.2: 23 August 2024',
		'1.2: 23 August',
		'1.2: 23 Aug 24',
		'5.2:23 August 2024',
		'Section 3/4: 12 May 2024',
		'Release 4.10: 7 Jan 2024',
		'Final 3-2: 23 August 2024',
		'Item 1 2: 23 August 2024',
		'Item 1, 2: 23 August 2024',
		'12 10:30: 5 January 2024',
		'12. 10:30: 5 January 2024',
		'Madde 3.4: 12 Mayıs 2024',
		'Madde 3.4: 12 Ağustos 2024',
		'Kapitel 3.4: 12. Januar 2024',
		'3.4: 12 août 2024',
		'3.4: 12 de agosto de 2024',
		'3 / 4: 5/12/2024',
		'5 / 10:30 -8/23/2024',
	])('"%s" is neither the number nor a time', (text) => {
		for (const locale of ['en', 'tr', 'de', 'fr', 'es']) {
			kk_date.config({ locale });
			expect([locale, read(text), read(text, { strict: true })]).toEqual([locale, INVALID, INVALID]);
		}
	});

	// ("10:30: 23 Aug 24" was 24 August of this year, at 10:30:23)
	test.each([
		'10:30: 23 August 2024',
		'10:30: 23 Aug 24',
		'10:30: 5 January 2024',
		'9:05: 23 Aug 24',
		'5:2: 23 Aug 24',
	])('"%s": the day is no second', (text) => {
		expect([read(text), read(text, { strict: true })]).toEqual([INVALID, INVALID]);
	});

	test('all of them, up to 12.12', () => {
		const wrong = [];
		let count = 0;
		for (const [index, month] of [
			[0, 'January'],
			[4, 'May'],
			[7, 'August'],
		]) {
			for (let chapter = 1; chapter <= 12; chapter++) {
				for (let section = 0; section <= 12; section++) {
					for (const day of [1, 5, 9, 12, 13, 23, 28]) {
						const text = `${chapter}.${section}: ${day} ${month} 2024`;
						const result = read(text, { strict: true });
						count++;
						if (result !== INVALID && result !== iso(2024, index, day)) {
							wrong.push(`${text}: ${result}`);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBe(3 * 12 * 13 * 7);
	});
});

describe('a time next to a date', () => {
	const at = (hour, minute, second = 0) => iso(2024, 0, 5, hour, minute, second);
	test.each([
		// in front of it
		['10:30 5 January 2024', at(10, 30)],
		['10:30, 5 January 2024', at(10, 30)],
		['10:30:15 5 January 2024', at(10, 30, 15)],
		['10:30 January 5, 2024', at(10, 30)],
		['10:30 05.01.2024', at(10, 30)],
		['10:30 1/5/2024', at(10, 30)],
		// behind it
		['5 January 2024 10:30', at(10, 30)],
		['5 January 2024 10: 30', at(10, 30)],
		['January 5, 2024 10:30', at(10, 30)],
		// in front of its year
		['5 January 10:30 2024', at(10, 30)],
		['Jan 5 10:30:15 2024', at(10, 30, 15)],
		['Fri Jan  5 10:30:15 2024', at(10, 30, 15)],
		['1/5 10:30 2024', at(10, 30)],
	])('"%s" stays what it was', (text, expected) => {
		expect([read(text), read(text, { strict: true })]).toEqual([expected, expected]);
	});

	// (which nobody writes: it could as well be the number of something, and a time)
	test('between its day and its month there is none', () => {
		for (const text of ['5 10:30 January 2024', '5 10:30 January', '2024 5 10:30 January', '1 / 10:30 5/2024']) {
			expect([text, read(text)]).toEqual([text, INVALID]);
		}
	});
});

// What stands for a date in the tests below, and what it is
const DATES = [
	['23.08.2024', iso(2024, 7, 23)],
	['2024-08-23', iso(2024, 7, 23)],
	['8/23/2024', iso(2024, 7, 23)],
	['2024/08/23', iso(2024, 7, 23)],
	['5.12.2024', iso(2024, 11, 5)],
	['5/12/2024', iso(2024, 4, 12)],
	['23 August 2024', iso(2024, 7, 23)],
	['9 August 2024', iso(2024, 7, 9)],
	['August 23, 2024', iso(2024, 7, 23)],
	['23 Aug 2024', iso(2024, 7, 23)],
	['23-Aug-2024', iso(2024, 7, 23)],
	['2024-Aug-23', iso(2024, 7, 23)],
	['23 Ağustos 2024', iso(2024, 7, 23)],
	['2024-Ağu-23', iso(2024, 7, 23)],
	['23. August 2024', iso(2024, 7, 23)],
	['23 de agosto de 2024', iso(2024, 7, 23)],
	['23.08.2024 Friday', iso(2024, 7, 23)],
	['23 August 2024 (Friday)', iso(2024, 7, 23)],
	['20240823', iso(2024, 7, 23)],
	['23.08.2024 14:35', iso(2024, 7, 23, 14, 35)],
	['23 August 2024 14:35', iso(2024, 7, 23, 14, 35)],
	['14:35, 23 August 2024', iso(2024, 7, 23, 14, 35)],
	['14:35, 23 Ağustos 2024', iso(2024, 7, 23, 14, 35)],
	['2024-08-23T14:35:00Z', iso(2024, 7, 23, 14, 35)],
	['Fri, 23 Aug 2024 14:35:00 GMT', iso(2024, 7, 23, 14, 35)],
];
const HOUR_BEHIND_REGEX = /^\d{4}-\d\d-\d\d \d\d[,.;]?$/;

test('a number in front of a date or behind it: the date, or no date', () => {
	const WORDS = ['', 'Ver. '];
	const NUMBERS = ['5', '30', '101', '5.2', '3/4', '7-2', '1 2', '5, 2', '3 / 4', '12 9:15'];
	const CLOSERS = [': ', ':', ') ', '. ', ' - ', ', ', '/', ' : ', ' '];
	const wrong = [];
	let count = 0;
	for (const word of WORDS) {
		for (const number of NUMBERS) {
			for (const closer of CLOSERS) {
				for (const [date, expected] of DATES) {
					for (const text of [`${word}${number}${closer}${date}`, `${date} ${word}${number}${closer}`]) {
						const result = read(text, { strict: true });
						count++;
						// (the only notation in which a number alone is an hour)
						const isHour = HOUR_BEHIND_REGEX.test(text.trim());
						// ("5:14:35 …" is another time)
						const hasOtherTime = date.startsWith('14:35') && closer === ':';
						if (result !== INVALID && result !== expected && !isHour && !hasOtherTime) {
							wrong.push(`${JSON.stringify(text)}: ${result}`);
						}
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(count).toBe(2 * 10 * 9 * DATES.length * 2);
});

test('a word behind a date: the date, or no date', () => {
	const WORDS = [
		...[
			'pcs',
			'EUR',
			'TL',
			'kg',
			'm2',
			'km',
			'x',
			'v2',
			'No',
			'Nr.',
			'to',
			'bis',
			'und',
			've',
			'da',
			'at',
			'um',
			'saat',
			'Uhr',
			'h',
			'H',
			'am',
			'pm',
		],
		...[
			'St',
			'Sk',
			'Cd.',
			'Str.',
			'Meydanı',
			'Caddesi',
			'Street',
			'So',
			'SA',
			'CH',
			'mar',
			'set',
			'dis',
			'now',
			'today',
			'approx.',
			'BC',
			'AD',
			'MÖ',
		],
		...['Q3', 'W34', 'KW 34', 'T', 'E', 'R', 'CEST', 'IST', 'TRT', '+3', '-5', '%', '°', '½', '㉓'],
	];
	// (12 hours of a time, and a letter of ISO 8601: "14:35 pm", "2024-08-23 H")
	const isOfTime = (word, date) => /^(?:am|pm|h|t|\+3|-5)$/i.test(word) && /\d:/.test(date);
	const wrong = [];
	let [count, readable] = [0, 0];
	for (const locale of ['en', 'tr', 'de']) {
		kk_date.config({ locale });
		for (const word of WORDS) {
			for (const [date, expected] of DATES) {
				for (const text of [`${date} ${word}`, `${date}, ${word}`, `${date} (${word}`]) {
					const result = read(text);
					count++;
					readable += result === expected ? 1 : 0;
					if (result !== INVALID && result !== expected && !isOfTime(word, date)) {
						wrong.push(`${locale} ${JSON.stringify(text)}: ${result}`);
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(count).toBe(3 * WORDS.length * DATES.length * 3);
	expect(readable).toBeGreaterThan(count / 5); // (a remark that is not closed, a weekday, a part of the time)
});

test('a year in front of a colon is that of the date behind it', () => {
	const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
	const wrong = [];
	for (let month = 0; month < 12; month++) {
		const day = 1 + ((month * 7) % 28);
		for (const name of [MONTHS[month], MONTHS[month].slice(0, 3)]) {
			for (const [text, ...time] of [
				[`2024: ${name} ${day}`],
				[`2024: ${day} ${name}`],
				[`2024 : ${name} ${day}`],
				[`2024: ${name} ${day} 10:30`, 10, 30],
				[`2024: ${name} ${day}, 10:30`, 10, 30],
			]) {
				const expected = iso(2024, month, day, ...time);
				for (const strict of [false, true]) {
					const result = read(text, { strict });
					if (result !== expected) {
						wrong.push(`${text}: ${result}`);
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	// (two digits can be an hour)
	expect(['23: August 2024', '24: August 23', '12: 5 May 2024'].map((text) => read(text))).toEqual([INVALID, INVALID, INVALID]);
});
