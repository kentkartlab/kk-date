const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { format_types } = require('../constants');
const { fieldsAt, isRight, textOf } = require('./helpers/strict-model');
const { pinToOrdinaryDay } = require('./helpers/ordinary-day');

// A predefined format is checked in three places: isValid() has validators of its own for it, with '[]' behind it the same format is compiled like any
// other template, and the constructor reads its fields. A correction in one of them has been forgotten in another one before. Here all three get the
// same texts, and in strict mode a second validator (test/helpers/strict-model.js) says what is right. Where they differ on purpose is a list. (And
// isValid() only asks for a day that exists when it is strict.)

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
pinToOrdinaryDay(); // (17 January 2024: a text without a year or a day has those of today)
beforeEach(() => kk_date.config({ timezone: 'UTC', locale: 'en', weekStartDay: 0 }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' }));

const FORMATS = Object.keys(format_types);
const partsOf = (format) => format.split(/(YYYY|MMMM|MMM|MM|Do|DD|D|dddd|ddd|HH|hh|mm|ss|SSS)/).flatMap(partOf);
const partOf = (part, i) => (part === '' ? [] : [i % 2 === 1 ? { token: part } : { text: part }]);
const hasName = (format) => /MMM|ddd/.test(format);

// Every month, the ends of years and of a leap February, midnight and noon
const DATES = [
	[2024, 0, 1, 0, 0, 0, 0],
	[2024, 1, 29, 12, 0, 0, 0],
	[2023, 2, 31, 23, 59, 59, 999],
	[2100, 3, 30, 4, 5, 6, 78],
	[1999, 4, 5, 10, 10, 10, 100],
	[2024, 5, 20, 13, 1, 2, 3],
	[1700, 6, 4, 9, 30, 0, 500],
	[2024, 7, 23, 0, 30, 45, 9],
	[2199, 8, 9, 20, 20, 20, 20],
	[2024, 9, 10, 11, 12, 13, 14],
	[2024, 10, 1, 4, 1, 9, 123],
	[2023, 11, 31, 22, 0, 1, 0],
].map((date) => Date.UTC(...date));

/**
 * A text with one character missing, twice, or another one, at every place, and with what a format takes or refuses on purpose. (Letters stay, and so
 * does the period of an abbreviation: what is a name is another question)
 */
function* changesOf(text, digits) {
	for (let i = 0; i < text.length; i++) {
		const [before, character, behind] = [text.slice(0, i), text[i], text.slice(i + 1)];
		if (/\d/.test(character)) {
			yield before + behind;
			for (const other of digits) {
				yield before + other + behind;
				yield before + other + character + behind;
			}
		} else if (character === '.' ? !/\p{L}$/u.test(before) : !/[\p{L}\p{M}]/u.test(character)) {
			for (const other of ['', ' ', '-', '.', ':', '/', character + character]) {
				yield before + other + behind;
			}
		}
	}
	yield ` ${text}`;
	yield `${text} `;
	yield `${text}0`;
	yield text.replace(/(?:17|19|2[01])(\d\d)/, '$1'); // (the year without its century)
	yield text.replace(/ [AP]M$/, '');
	yield text.replace(/(\d)(?:st|nd|rd|th)/, '$1');
	for (const end of ['24:00', '24:00:00', '24:00:00.000', '24:00:01', '25:30', '29:59:59']) {
		yield text.replace(/\d\d:\d\d.*$/, end);
	}
	yield text.replace(/^(\d{8})\d{6}$/, '$1240000');
	yield text.replace(/ \d\d$/, ' 24');
}

const read = (text, format, strict) => {
	try {
		return new kk_date(text, format, { strict }).getTime();
	} catch (error) {
		expect(error.message).toMatch(/^Invalid (?:Date|format)/);
		return null;
	}
};

const NOT_24 = ['YYYY-MM-DD HH', 'YYYY.MM.DD HH', 'DD-MM-YYYY HH', 'YYYYMMDDHHmmss', 'YYYY-MM-DDTHH:mm:ss'];

describe('strict', () => {
	test.each([
		['en', FORMATS],
		...['tr', 'de', 'fr', 'vi', 'ja', 'az'].map((locale) => [locale, FORMATS.filter(hasName)]),
	])('%s: isValid(), the compiled format, the constructor and the calendar say the same', (locale, formats) => {
		const digits = locale === 'en' ? '0139 ' : '9';
		kk_date.config({ locale });
		const wrong = [];
		const counts = { valid: 0, invalid: 0 };
		const differences = new Set();
		for (const format of formats) {
			const parts = partsOf(format);
			// Without a year, the constructor takes this one, in which the day has to exist and to be this weekday
			const inThisYear = format.includes('YYYY') ? parts : [{ token: 'YYYY' }, { text: ' ' }, ...parts];
			for (const ms of hasName(format) ? DATES : DATES.slice(0, 6)) {
				const text = textOf(parts, fieldsAt(ms), locale);
				for (const candidate of new Set([text, ...changesOf(text, digits)])) {
					const valid = kk_date.isValid(candidate, format, true);
					const compiled = kk_date.isValid(candidate, `${format}[]`, true);
					const isDate = isRight(parts, candidate, { locale });
					const isReadable = isRight(inThisYear, format.includes('YYYY') ? candidate : `2024 ${candidate}`, { locale });
					counts[valid ? 'valid' : 'invalid']++;
					if (compiled !== isDate) {
						wrong.push(`${format}[]: "${candidate}" is not ${isDate}`);
					}
					if (valid !== compiled) {
						differences.add(`${format} ${compiled && / 24$|24:?00:?00$/.test(candidate) ? 'at 24:00' : 'without AM or PM'}`);
					}
					if ((read(candidate, format, true) !== null) !== (valid && isReadable)) {
						wrong.push(`${format}: isValid("${candidate}") is ${valid}, the constructor is not`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		// (docs/API-REFERENCE.md: these end at 23, and those need AM or PM. '20241101240000' and '2024-08-23 24' are the end of a day elsewhere)
		const expected = [
			...NOT_24.map((format) => `${format} at 24:00`),
			...['hh:mm', 'hh:mm:ss', 'hh:mm:ss.SSS'].map((format) => `${format} without AM or PM`),
		];
		expect([...differences].sort()).toEqual(formats === FORMATS ? expected.sort() : []);
		expect(Math.min(counts.valid, counts.invalid)).toBeGreaterThan(500);
	});
});

// (the parts a format does not have are those of today, Wednesday, 17 January 2024: see docs/API-REFERENCE.md)
test('what the constructor reads is what the text was written from', () => {
	const WEEK = Date.UTC(2024, 0, 14); // (that Sunday)
	const wrong = [];
	let count = 0;
	for (const format of FORMATS) {
		const parts = partsOf(format);
		const tokens = new Set(parts.map(({ token }) => token));
		const hasMonth = ['MMMM', 'MMM', 'MM'].some((token) => tokens.has(token));
		const hasDay = ['DD', 'D', 'Do'].some((token) => tokens.has(token));
		const isWeekday = (tokens.has('dddd') || tokens.has('ddd')) && !hasDay;
		const isTime = !tokens.has('YYYY') && !hasMonth && !hasDay;
		for (const ms of DATES) {
			const { year, month, day, weekday, hour, minute, second } = fieldsAt(ms);
			const time = [
				tokens.has('HH') || tokens.has('hh') ? hour : 0,
				tokens.has('mm') ? minute : 0,
				tokens.has('ss') ? second : 0,
				tokens.has('SSS') ? new Date(ms).getUTCMilliseconds() : 0,
			];
			const date = [tokens.has('YYYY') ? year : 2024, hasMonth ? month - 1 : 0, hasDay ? day : isTime ? 17 : 1];
			const expected = isWeekday ? WEEK + weekday * 86400000 : Date.UTC(...date, ...time);
			const text = textOf(parts, fieldsAt(ms));
			for (const strict of [true, false]) {
				count++;
				// (the weekday of a text without a year is that of another year)
				if (read(text, format, strict) !== expected && !(strict && format === 'DD MMMM dddd' && year !== 2024)) {
					wrong.push(`${text} (${format}, strict: ${strict}) is not ${new Date(expected).toISOString()}`);
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(count).toBe(FORMATS.length * DATES.length * 2);
});

describe('by default', () => {
	// docs/API-REFERENCE.md: what only one of the two takes. A predefined format on the left, the same one compiled on the right
	const ONLY_PREDEFINED = {
		'a year of two digits': (text, format) => format.includes('YYYY') && (!/\d{4}/.test(text) || /^\d{6}$|^\d{12}$/.test(text)),
		'a day of one digit': (text, format) => /^DD MMMM|^dddd, DD/.test(format) && /(?:^|, )\d /.test(text),
		'seconds behind HH:mm': (text, format) => format === 'HH:mm' && /^\d\d:\d\d:\d\d$/.test(text),
		'more than one space next to the month': (text, format) => format.startsWith('Do ') && / {2}/.test(text),
	};
	const ONLY_COMPILED = {
		'a year outside of 1700 to 2199': (text) => /(?:^|\D)(?:0\d|1[0-6]|2[2-9]|[3-9]\d)\d\d(?:\D|$)|^(?:0\d|1[0-6]|2[2-9]|[3-9]\d)\d{6}/.test(text),
		'an hour of 24 to 29': (text, format) => NOT_24.includes(format) && /[ T]2[4-9]|^\d{8}2[4-9]/.test(text),
		'a day without its suffix': (text, format) => format === 'Do MMM YYYY' && /^\d+ /.test(text),
		'no AM or PM': (text, format) => format.startsWith('hh') && !/M$/.test(text),
	};

	const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
	const DATE_TOKENS = { YYYY: '(?<year>\\d{4}|\\d\\d)', MM: '(?<month>\\d\\d)', MMM: '(?<name>\\p{L}+)', DD: '(?<day>\\d\\d?)' };
	Object.assign(DATE_TOKENS, { MMMM: DATE_TOKENS.MMM, D: DATE_TOKENS.DD, Do: `${DATE_TOKENS.DD}\\p{L}*` });
	/** Whether the day in a text of this form is one of its month. (Without a year it is 2024, and without a month January) */
	function hasRealDay(parts, text) {
		const source = parts.map((part) => part.text?.replace(/\./g, '\\.').replace(/ /g, '\\s+') ?? DATE_TOKENS[part.token] ?? '.+').join('');
		const { year = '2024', month = '01', name, day = '1' } = new RegExp(`^${source}`, 'u').exec(text).groups ?? {};
		const fullYear = year.length === 4 ? +year : +year + (+year > 68 ? 1900 : 2000);
		const number = name === undefined ? +month : MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
		return +day <= new Date(Date.UTC(fullYear, number, 0)).getUTCDate();
	}

	test('isValid() and the compiled format differ in eight things, the constructor and isValid() only in days that do not exist', () => {
		const wrong = [];
		const reasons = new Set();
		let count = 0;
		let refused = 0;
		for (const format of FORMATS) {
			const parts = partsOf(format);
			for (const ms of DATES) {
				const text = textOf(parts, fieldsAt(ms));
				for (const candidate of new Set([text, ...changesOf(text, '0129 ')])) {
					count++;
					const valid = kk_date.isValid(candidate, format);
					if (valid !== kk_date.isValid(candidate, `${format}[]`)) {
						const reason = Object.entries(valid ? ONLY_PREDEFINED : ONLY_COMPILED).find(([, isReason]) => isReason(candidate, format));
						reasons.add(reason?.[0]);
						if (reason === undefined) {
							wrong.push(`${format}: isValid("${candidate}") is ${valid}, but not with [] behind it`);
						}
					}
					const isDate = valid && hasRealDay(parts, candidate);
					refused += valid && !isDate ? 1 : 0;
					if ((read(candidate, format, false) !== null) !== isDate) {
						// (a time alone can be written shorter: "9:30" and "2:30 pm")
						const isShorterTime = !valid && /^\d:|^\d\d:.*(?<! )[ap]m$/i.test(candidate) && /^(?:HH|hh|mm):/.test(format);
						if (!isShorterTime) {
							wrong.push(`${format}: "${candidate}" is ${isDate ? 'a' : 'no'} date, and the constructor says something else`);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(refused).toBeGreaterThan(250);
		expect([...reasons].sort()).toEqual([...Object.keys(ONLY_PREDEFINED), ...Object.keys(ONLY_COMPILED)].sort());
		expect(count).toBeGreaterThan(20000);
	});
});
