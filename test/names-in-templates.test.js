const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { common_languages, other_languages } = require('../constants');
const { minWeekdays } = require('../src/locale/min-weekdays');
const { pinToOrdinaryDay } = require('./helpers/ordinary-day');

// The same word can be a weekday in two languages: "Pt" is Monday for format('dd') in Turkish, and Friday for 'ddd' in Polish. In a template, a name the
// global language has in any form is that one. Up to 5.2.0, and with the forms of dd until then, new kk_date('Sa', 'ddd') was a Saturday in Turkish, where
// it is Tuesday: format('dd') says so. Here the names are those of Intl, and for dd those of CLDR, never what kk-date prints.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
pinToOrdinaryDay(); // (Wednesday, 17 January 2024, in the week from Sunday, the 14th)
beforeEach(() => kk_date.config({ timezone: 'UTC', locale: 'en', weekStartDay: 0 }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' }));

const LANGUAGES = [...common_languages, ...other_languages].filter((name) => Intl.DateTimeFormat.supportedLocalesOf(name).length > 0);
const DAYS = [0, 1, 2, 3, 4, 5, 6];
const SUNDAY = Date.UTC(2024, 0, 14);
const DAY = 86400000;

const read = (text, template, options) => {
	try {
		return new kk_date(text, template, options).getTime();
	} catch ({ message }) {
		return message;
	}
};
/** What is wrong with the names of a list, when each has to be one of its own days or months, or refused. */
const wrongNames = (locale, form, names, tokens, numberOf) => {
	const wrong = [];
	const meanings = new Map();
	for (const [i, name] of names.entries()) {
		meanings.set(name.toLowerCase(), [...(meanings.get(name.toLowerCase()) ?? []), i]);
	}
	for (const name of names) {
		for (const token of tokens) {
			const number = numberOf(read(name, token));
			if (number !== undefined && !meanings.get(name.toLowerCase()).includes(number)) {
				wrong.push(`${locale}: "${name}" (${form}) with ${token} is ${number}`);
			}
		}
	}
	return wrong;
};

describe('what the global language has is that day and that month, whatever it is in another one', () => {
	const dayOf = (result) => (typeof result === 'number' ? (result - SUNDAY) / DAY : undefined);
	const monthOf = (result) => (typeof result === 'number' ? new Date(result).getUTCMonth() : undefined);

	test('weekdays, in every language', () => {
		const wrong = [];
		let count = 0;
		for (const locale of LANGUAGES) {
			kk_date.config({ locale });
			const printed = (weekday) => {
				const formatter = new Intl.DateTimeFormat(locale, { weekday, timeZone: 'UTC', calendar: 'gregory' });
				return DAYS.map((day) => formatter.format(SUNDAY + day * DAY));
			};
			const [long, short] = [printed('long'), printed('short')];
			const shortest = minWeekdays[locale]?.split(' ') ?? short.map((name) => name.slice(0, 2));
			for (const [form, names] of [
				['dddd', long],
				['ddd', short],
			]) {
				wrong.push(...wrongNames(locale, form, names, ['dddd', 'ddd', '[]dddd', '[]ddd', 'dd'], dayOf));
				const inForm = names.map((name) => read(name, form));
				count += inForm.filter((result) => typeof result === 'number').length;
			}
			if (shortest.length === 7 && new Set(shortest.map((name) => name.toLowerCase())).size === 7) {
				// (a name of two words with the first letters of another day is that day: "Ch" in Chakma)
				const isOther = (name) => [...long, ...short].some((other) => other.toLowerCase() === name.toLowerCase());
				wrong.push(...wrongNames(locale, 'dd', shortest.filter((name) => !isOther(name)).length === 7 ? shortest : [], ['dddd', 'ddd', 'dd'], dayOf));
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(LANGUAGES.length * 12);
	});

	test('months, in every language', () => {
		const wrong = [];
		let count = 0;
		for (const locale of LANGUAGES) {
			kk_date.config({ locale });
			for (const [form, month] of [
				['MMMM', 'long'],
				['MMM', 'short'],
			]) {
				const formatter = new Intl.DateTimeFormat(locale, { month, timeZone: 'UTC', calendar: 'gregory' });
				const names = Array.from({ length: 12 }, (_, i) => formatter.format(Date.UTC(2024, i, 15))).map((name) => (/\p{L}/u.test(name) ? name : '-'));
				wrong.push(...wrongNames(locale, form, names, ['MMMM', 'MMM', '[]MMMM', '[]MMM'], monthOf));
				count += names.filter((name) => typeof read(name, form) === 'number').length;
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(LANGUAGES.length * 20);
	});

	test.each([
		// [locale, name, its day, and the one of the other language]
		['tr', 'Pt', 1, 'pl', 5],
		['tr', 'Sa', 2, 'de', 6],
		['it', 'do', 0, 'de', 4],
		['hr', 'su', 6, 'fi', 0],
		['sl', 'to', 2, 'fi', 4],
	])('%s: "%s" is day %i, and in %s %i', (locale, name, day, other, otherDay) => {
		const isDay = (expected) => SUNDAY + expected * DAY;
		kk_date.config({ locale });
		for (const template of ['ddd', 'dddd', '[]ddd', 'dd']) {
			expect([template, read(name, template)]).toEqual([template, isDay(day)]);
		}
		// with strict, in its own form only, and for no day of the other language
		expect([read(name, 'dd', true), read(name, 'ddd', true), read(name, '[]ddd', true)]).toEqual([isDay(day), 'Invalid Date', 'Invalid Date']);
		expect([kk_date.isValid(name, 'dd', true), kk_date.isValid(name, 'ddd', true)]).toEqual([true, false]);
		for (const [weekday, isRight] of [
			[day, true],
			[otherDay, false],
		]) {
			const text = `${name} ${new Date(isDay(weekday)).toISOString().slice(0, 10)}`;
			expect([text, kk_date.isValid(text, 'dd YYYY-MM-DD', true)]).toEqual([text, isRight]);
			expect([text, typeof read(text, 'dd YYYY-MM-DD', true) === 'number']).toEqual([text, isRight]);
			expect([text, kk_date.isValid(text, 'ddd YYYY-MM-DD', true)]).toEqual([text, false]);
		}
		kk_date.config({ locale: other });
		expect(read(name, 'ddd')).toBe(isDay(otherDay));
	});

	// "Alh" is Thursday in Hausa and nine more of the rare languages, and Sunday in four: 'ddd' refuses it, and so has every template with ddd
	test('a name that is not the same day in all rare languages is none, in each template', () => {
		for (const name of ['Alh', 'Ars', 'et', 'Ij', 'ze']) {
			expect([name, ...['ddd', 'ddd[]'].map((template) => typeof read(name, template))]).toEqual([name, 'string', 'string']);
			expect([name, read(`${name} 10:30`, 'ddd HH:mm'), read(`2024-W03 ${name}`, 'GGGG-[W]WW ddd')]).toEqual([name, 'Invalid Date', 'Invalid Date']);
		}
		kk_date.config({ locale: 'ha' });
		expect([read('Alh', 'ddd'), read('Alh 00:00', 'ddd HH:mm')]).toEqual([SUNDAY + 4 * DAY, SUNDAY + 4 * DAY]);
	});

	test('whatever the global language does not have: no template with a time reads another day than the one without', () => {
		const wrong = [];
		let count = 0;
		for (const locale of LANGUAGES) {
			for (const [token, weekday] of [
				['dddd', 'long'],
				['ddd', 'short'],
			]) {
				const formatter = new Intl.DateTimeFormat(locale, { weekday, timeZone: 'UTC', calendar: 'gregory' });
				for (const name of DAYS.map((day) => formatter.format(SUNDAY + day * DAY))) {
					const [alone, withTime] = [read(name, token), read(`${name} 00:00`, `${token} HH:mm`)];
					count += typeof withTime === 'number' ? 1 : 0;
					if (typeof withTime === 'number' && alone !== withTime) {
						wrong.push(`${locale}: ${name}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(2500);
	});

	// Tibetan and Dzongkha have the same seven names, each for the day next to that of the other one
	test('the predefined formats do not choose between two rare languages, either', () => {
		const names = (locale) => {
			const formatter = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC', calendar: 'gregory' });
			return DAYS.map((day) => formatter.format(SUNDAY + day * DAY));
		};
		const both = names('bo').filter((name) => names('dz').includes(name));
		expect(both.length).toBeGreaterThan(5);
		expect(both.map((name) => read(name, 'dddd'))).toEqual(both.map(() => 'Invalid Date'));
		kk_date.config({ locale: 'bo' });
		expect(names('bo').map((name) => read(name, 'dddd'))).toEqual(DAYS.map((day) => SUNDAY + day * DAY));
	});

	// ("so" is Sunday in German and Saturday in Czech. It was this one in 5.2.0)
	test('between two common languages, the predefined formats choose as before, and the others do not', () => {
		expect(['ddd', 'dddd', '[]ddd'].map((template) => read('so', template))).toEqual([SUNDAY + 6 * DAY, SUNDAY + 6 * DAY, 'Invalid Date']);
	});

	test('a name only another language has is read as before', () => {
		kk_date.config({ locale: 'tr' });
		expect(read('Fr', 'ddd')).toBe(SUNDAY + 5 * DAY);
		expect(read('Friday', 'dddd', true)).toBe(SUNDAY + 5 * DAY);
		expect(read('Mittwoch', 'dddd', true)).toBe(SUNDAY + 3 * DAY);
		expect(read('5 août 2024', 'D MMMM YYYY', true)).toBe(Date.UTC(2024, 7, 5));
	});

	test('one that means the same in both has the form of both', () => {
		kk_date.config({ locale: 'tr' });
		// ("May" is the short name in Turkish, and the whole one in English)
		for (const text of ['15 May 2024', '15 Mayıs 2024']) {
			expect([text, kk_date.isValid(text, 'DD MMMM YYYY', true), read(text, 'DD MMMM YYYY', true)]).toEqual([text, true, Date.UTC(2024, 4, 15)]);
		}
		expect(kk_date.isValid('15 Haz 2024', 'DD MMMM YYYY', true)).toBe(false);
		// ("Alh" is the short name of Thursday in Swahili, and Sunday for format('dd') in Anii)
		kk_date.config({ locale: 'sw' });
		expect(['ddd', 'dd'].map((token) => kk_date.isValid('Alh 2024-08-22', `${token} YYYY-MM-DD`, true))).toEqual([true, false]);
	});
});

// Names of dd that are two days, each for another reason
describe('a name of two days is right for both next to a date, and none alone', () => {
	test.each([
		// Monday up to 5.2.0, by mistake; Sunday for Moment.js, Day.js and everybody
		['tr', 'Pz', [0, 1]],
		['pt', 'qu', [3, 4]],
	])('%s: "%s"', (locale, name, days) => {
		kk_date.config({ locale });
		for (const day of DAYS) {
			const date = new Date(SUNDAY + day * DAY).toISOString().slice(0, 10);
			const expected = days.includes(day) ? SUNDAY + day * DAY : 'Invalid Date';
			for (const text of [`${name} ${date}`, `${name}, ${date}`, `${date} (${name})`]) {
				expect([text, read(text, { strict: true })]).toEqual([text, expected]);
			}
			expect([date, kk_date.isValid(`${name} ${date}`, 'dd YYYY-MM-DD', true)]).toEqual([date, days.includes(day)]);
			expect([date, read(`${name} ${date}`, 'dd YYYY-MM-DD', true)]).toEqual([date, expected]);
		}
		for (const template of ['dd', 'ddd', 'dddd', '[]dd']) {
			expect([template, read(name, template)]).toEqual([template, 'Invalid Date']);
		}
		expect(read(`2024-34 ${name}`, 'gggg-ww dd')).toBe('Invalid Date');
	});

	// "ကြာ" is Friday in CLDR, and the short name of Thursday for Moment.js
	test('what format() prints is that day alone, whoever else has it for another one', () => {
		kk_date.config({ locale: 'my' });
		expect(['dd', 'ddd', 'dddd'].map((template) => read('ကြာ', template))).toEqual(Array(3).fill(SUNDAY + 5 * DAY));
		expect([18, 19, 20].map((day) => typeof read(`ကြာ 2024-01-${day}`, { strict: true }))).toEqual(['number', 'number', 'string']);
	});
});
