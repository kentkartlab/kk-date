const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { monthInDate } = require('./helpers/month-in-date');
const { iso6391_languages } = require('../constants');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const LANGUAGES = Object.keys(iso6391_languages).filter((language) => Intl.DateTimeFormat.supportedLocalesOf([language]).length > 0);

beforeEach(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

// The names come from the runtime, so the reference is the runtime too: the text is put together
// here from Intl's names (Gregorian calendar) and must be what format() prints, and reading it must
// give the date it was made from.
const name = (language, date, options) => new Intl.DateTimeFormat(language, { ...options, calendar: 'gregory' }).format(date);
const pad = (n) => String(n).padStart(2, '0');

const TEMPLATES = {
	'DD MMMM YYYY': (d, n) => `${pad(d.getDate())} ${n.month} ${d.getFullYear()}`,
	'DD MMM YYYY': (d, n) => `${pad(d.getDate())} ${n.shortMonth} ${d.getFullYear()}`,
	'dddd, DD MMMM YYYY': (d, n) => `${n.weekday}, ${pad(d.getDate())} ${n.month} ${d.getFullYear()}`,
	'DD MMMM YYYY dddd': (d, n) => `${pad(d.getDate())} ${n.month} ${d.getFullYear()} ${n.weekday}`,
	'DD MMMM dddd YYYY': (d, n) => `${pad(d.getDate())} ${n.month} ${n.weekday} ${d.getFullYear()}`,
	'DD MMMM dddd, YYYY': (d, n) => `${pad(d.getDate())} ${n.month} ${n.weekday}, ${d.getFullYear()}`,
	'YYYY MMM DD': (d, n) => `${d.getFullYear()} ${n.shortMonth} ${pad(d.getDate())}`,
	'DD MMM YYYY HH:mm': (d, n) => `${pad(d.getDate())} ${n.shortMonth} ${d.getFullYear()} 00:00`,
};
// every month, both halves of it, every weekday
const DATES = Array.from({ length: 12 }, (_, month) => [new Date(2024, month, 4 + (month % 7)), new Date(2024, month, 16 + (month % 7))]).flat();

describe.each(Object.keys(TEMPLATES))('%s in every supported language', (template) => {
	test('format() prints it, the constructor reads it, isValid() accepts it', () => {
		const problems = [];
		const numbers = new Set();
		for (const language of LANGUAGES) {
			kk_date.config({ locale: language });
			for (const date of DATES) {
				const text = TEMPLATES[template](date, {
					// (behind a day, a month has another form in some languages)
					month: template.startsWith('YYYY') ? name(language, date, { month: 'long' }) : monthInDate(language, date, 'long'),
					shortMonth: template.startsWith('YYYY') ? name(language, date, { month: 'short' }) : monthInDate(language, date, 'short'),
					weekday: name(language, date, { weekday: 'long' }),
				});
				const report = (what) => problems.push(`${language} ${what}: ${text}`);
				if (new kk_date(date).format(template) !== text) {
					report('format');
				}
				// Two languages print the short month as a number: "04 01 2024" is a date, and read as one, but
				// a number is no name, so it does not match MMM (see the test of numbers below)
				const isNumber = !/\p{L}/u.test(text);
				if (isNumber) {
					numbers.add(language);
				}
				if (kk_date.isValid(text, template) === isNumber) {
					report('isValid');
				}
				if (kk_date.isValid(text, template, true) === isNumber) {
					report('strict isValid');
				}
				for (const args of isNumber ? [[text]] : [[text], [text, template]]) {
					let read;
					try {
						read = new kk_date(...args).getTime();
					} catch (error) {
						read = error.message;
					}
					if (read !== date.getTime()) {
						report(`${args.length === 1 ? 'read' : 'read with the template'} -> ${new Date(read).toString().slice(0, 15)}`);
					}
				}
			}
		}
		expect(problems.slice(0, 10)).toEqual([]);
		expect(LANGUAGES.length).toBeGreaterThan(60);
		expect([...numbers].sort()).toEqual(template.includes('MMMM') ? [] : ['bg', 'lt']);
	});
});

test('single name templates and two-letter weekdays in every language', () => {
	const problems = [];
	for (const language of LANGUAGES) {
		kk_date.config({ locale: language });
		for (const date of DATES) {
			const kk = new kk_date(date);
			for (const template of ['MMMM', 'MMM', 'dddd', 'ddd', 'dd DD.MM.YYYY', 'ddd DD/MM/YYYY', 'MMMM D, YYYY', 'D/MMM/YYYY']) {
				const text = kk.format(template);
				// valid, unless the language prints a number for the name
				const isName = /\p{L}/u.test(text);
				if (kk_date.isValid(text, template) !== isName || kk_date.isValid(text, template, true) !== isName) {
					problems.push(`${language} ${template} ${text}`);
				}
			}
		}
	}
	expect(problems.slice(0, 10)).toEqual([]);
});

test('names that are not known are still told apart', () => {
	kk_date.config({ locale: 'fr' });
	for (const [text, template] of [
		['15 fevx. 2024', 'DD MMM YYYY'],
		['15 foo-bar 2024', 'DD MMMM YYYY'],
		['15 13月 2024', 'DD MMMM YYYY'],
		['32 févr. 2024', 'DD MMM YYYY'],
		['15  févr. 2024', 'DD MMM YYYY'],
		['15 févr. 1600', 'DD MMM YYYY'],
	]) {
		expect(`${text} ${kk_date.isValid(text, template)}`).toBe(`${text} false`);
		expect(() => new kk_date(text, template)).toThrow('Invalid format');
	}
	expect(() => new kk_date('15 fevx. 2024')).toThrow('Invalid Date');
	// a full month name is not the short one, 15 February 2024 was a Thursday
	expect(kk_date.isValid('15 févr. 2024', 'DD MMMM YYYY', true)).toBe(false);
	expect(kk_date.isValid('jeudi, 15 février 2024', 'dddd, DD MMMM YYYY', true)).toBe(true);
	expect(kk_date.isValid('segunda-feira, 15 fevereiro 2024', 'dddd, DD MMMM YYYY', true)).toBe(false);
	expect(kk_date.isValid('quinta-feira, 15 fevereiro 2024', 'dddd, DD MMMM YYYY', true)).toBe(true);
});

describe('a weekday in front of a date, with and without a comma', () => {
	// The engine reads "Fri 23 August 2024", so every other language has to be read as well
	const DATE = new Date(2024, 7, 23);
	test.each(['en', 'tr', 'de', 'fr', 'es', 'it', 'nl', 'pl', 'ru', 'sv'])('%s', (locale) => {
		for (const weekday of ['long', 'short']) {
			for (const month of ['long', 'short']) {
				const text = `${name(locale, DATE, { weekday })} 23 ${name(locale, DATE, { month })} 2024`;
				for (const written of [text, text.replace(' ', ', ')]) {
					expect(`${written} ${new kk_date(written).format('YYYY-MM-DD HH:mm')}`).toBe(`${written} 2024-08-23 00:00`);
					expect(`${written} ${new kk_date(`${written} 14:30`).format('YYYY-MM-DD HH:mm')}`).toBe(`${written} 2024-08-23 14:30`);
				}
			}
		}
	});

	test('a word that is no weekday is still an error', () => {
		for (const text of [
			'Foo 23 Ağustos 2024',
			'Ağustos 23 Ağustos 2024',
			'Cuma 32 Ağustos 2024',
			'Cuma 23 Foo 2024',
			'Cuma 23',
			'Cuma Cuma 23 Ağustos 2024',
		]) {
			expect(() => new kk_date(text)).toThrow('Invalid Date');
		}
	});
});

test('Greek capitals, which are written without accents', () => {
	for (let month = 0; month < 12; month++) {
		const date = new Date(2024, month, 15);
		const capitals = name('el', date, { month: 'long' })
			.normalize('NFD')
			.replace(/\u0301/g, '')
			.normalize('NFC')
			.toUpperCase();
		expect(capitals).toMatch(/^[Α-ΩΪ]+$/); // (the two dots of ΜΑΪΟΥ stay)
		// (also with the dots as a character of their own)
		for (const text of [capitals, capitals.normalize('NFD')]) {
			expect(`${text} ${new kk_date(`15 ${text} 2024`).format('MM')}`).toBe(`${text} ${pad(month + 1)}`);
		}
		expect(new kk_date(`15 ${name('el', date, { month: 'long' })} 2024`).format('MM')).toBe(pad(month + 1));
	}
});

test('a number is no name, though some languages print months as numbers', () => {
	// Bulgarian and Lithuanian have "05" for the short name of May
	expect(name('lt', new Date(2024, 4, 15), { month: 'short' })).toMatch(/^\d+$/);
	for (const [text, format] of [
		['05', 'MMM'],
		['05', 'MMMM'],
		['15 05', 'DD MMM'],
		['05 2024', 'MMM YYYY'],
		['15 05 2024', 'DD MMM YYYY'],
	]) {
		for (const strict of [false, true]) {
			expect(`${text} ${format} ${kk_date.isValid(text, format, strict)}`).toBe(`${text} ${format} ${moment(text, format, true).isValid()}`);
		}
		expect(() => new kk_date(text, format)).toThrow('Invalid');
	}
});

test('names are recognized in any case, other text of a template is not', () => {
	expect(kk_date.isValid('15 JANUARY T', 'DD MMMM [T]')).toBe(true);
	expect(kk_date.isValid('15 January t', 'DD MMMM [T]')).toBe(false);
	for (const text of ['15 FÉVR. 2024 T', '15 févr. 2024 T', '15 Févr. 2024 T']) {
		expect(kk_date.isValid(text, 'DD MMM YYYY [T]')).toBe(true);
		expect(kk_date.isValid(text.replace('T', 't'), 'DD MMM YYYY [T]')).toBe(false);
	}
});

describe('locales whose own calendar is not the Gregorian one', () => {
	// format() prints the Gregorian day and year: the month has to be the Gregorian one as well.
	// 15 January 2024 is 25 Dey 1402 in Iran; "15 دی 2024" is neither
	test.each(['fa', 'fa-IR', 'fa-u-ca-persian', 'ps', 'ckb-IR', 'uz-AF', 'th', 'ar-SA'])('%s', (locale) => {
		const date = new Date(2024, 0, 15);
		const month = name(locale, date, { month: 'long' });
		const short = name(locale, date, { month: 'short' });
		expect(new kk_date(date).config({ locale }).format('DD MMMM YYYY')).toBe(`15 ${month} 2024`);
		expect(new kk_date(date).config({ locale }).tz('UTC').format('MMM')).toBe(short);
		kk_date.config({ locale });
		expect(new kk_date(date).format('DD MMMM YYYY, MMM')).toBe(`15 ${month} 2024, ${short}`);
	});

	test('the Persian month of January is not December', () => {
		kk_date.config({ locale: 'fa' });
		expect(new kk_date('2024-01-15').format('DD MMMM YYYY')).toBe('15 ژانویه 2024');
		expect(new kk_date('15 ژانویه 2024').format('YYYY-MM-DD')).toBe('2024-01-15');
		expect(() => new kk_date('15 دی 2024')).toThrow('Invalid Date');
	});
});
