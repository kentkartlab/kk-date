const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');

require('moment/locale/el');
moment.locale('en');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en' });
});
afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const pad = (n) => String(n).padStart(2, '0');
const read = (...args) => {
	try {
		return new kk_date(...args).format('YYYY-MM-DD');
	} catch (error) {
		return error.message;
	}
};
const withoutAccents = (text) =>
	text
		.normalize('NFD')
		.replace(/\u0301/g, '')
		.normalize('NFC');

// A month alone and in front of a year is in the nominative ("Ιανουάριος 2024"), behind a day in the genitive
// ("15 Ιανουαρίου 2024"). The names are those of moment, and Intl prints the same with a year.
const NOMINATIVE = moment
	.localeData('el')
	.months()
	.map((_, i) => moment.utc([2024, i, 15]).locale('el').format('MMMM'));
const GENITIVE = NOMINATIVE.map((_, i) => moment.utc([2024, i, 15]).locale('el').format('D MMMM').slice(3));
const withYear = new Intl.DateTimeFormat('el', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortWithYear = new Intl.DateTimeFormat('el', { month: 'short', year: 'numeric', timeZone: 'UTC' });

test('the references agree', () => {
	expect(NOMINATIVE[0]).toBe('Ιανουάριος');
	expect(GENITIVE[0]).toBe('Ιανουαρίου');
	NOMINATIVE.forEach((name, i) => {
		expect(withYear.format(Date.UTC(2024, i, 15))).toBe(`${name} 2024`);
	});
});

describe.each(['en', 'el', 'tr'])('Greek months, the global language being %s', (locale) => {
	beforeEach(() => {
		kk_date.config({ locale });
	});

	const spellings = (name) => {
		const capitals = withoutAccents(name).toUpperCase();
		return [name, name.toLowerCase(), name.toUpperCase(), capitals, withoutAccents(name), name.normalize('NFD'), capitals.normalize('NFD')];
	};

	test.each([
		['alone', NOMINATIVE],
		['in a date', GENITIVE],
	])('the full name as it is %s', (_, names) => {
		names.forEach((name, i) => {
			for (const month of spellings(name)) {
				for (const [text, format, day] of [
					[`${month} 2024`, 'MMMM YYYY', 1],
					[`15 ${month} 2024`, 'DD MMMM YYYY', 15],
					[`2024 ${month} 15`, 'YYYY MMMM DD', 15],
				]) {
					const expected = `${text} 2024-${pad(i + 1)}-${pad(day)}`;
					expect(`${text} ${read(text)}`).toBe(expected);
					expect(`${text} ${read(text, format)}`).toBe(expected);
					expect(`${text} ${read(text, format, { strict: true })}`).toBe(expected);
					expect(`${text} ${kk_date.isValid(text, format)}`).toBe(`${text} true`);
					expect(`${text} ${kk_date.isValid(text, format, true)}`).toBe(`${text} true`);
				}
				expect(`${month} ${read(month, 'MMMM').slice(5, 7)}`).toBe(`${month} ${pad(i + 1)}`);
				// strict: a full name is no short one
				expect(`${month} ${kk_date.isValid(`15 ${month} 2024`, 'DD MMM YYYY', true)}`).toBe(`${month} false`);
			}
		});
	});

	test('the short names', () => {
		for (let i = 0; i < 12; i++) {
			const text = shortWithYear.format(Date.UTC(2024, i, 15));
			const month = text.replace(' 2024', '');
			for (const name of spellings(month)) {
				expect(`${name} ${read(`${name} 2024`)}`).toBe(`${name} 2024-${pad(i + 1)}-01`);
				expect(`${name} ${read(`15 ${name} 2024`)}`).toBe(`${name} 2024-${pad(i + 1)}-15`);
				expect(`${name} ${read(`${name} 2024`, 'MMM YYYY', { strict: true })}`).toBe(`${name} 2024-${pad(i + 1)}-01`);
				expect(`${name} ${kk_date.isValid(`15 ${name} 2024`, 'DD MMM YYYY', true)}`).toBe(`${name} true`);
				expect(`${name} ${kk_date.isValid(`15 ${name} 2024`, 'DD MMMM YYYY', true)}`).toBe(`${name} false`);
			}
		}
	});

	test('what format() and toLocaleDateString() print is read back', () => {
		for (let i = 0; i < 12; i++) {
			const date = new kk_date(Date.UTC(2024, i, 1)).config({ locale: 'el' });
			for (const text of [
				date.toLocaleDateString({ month: 'long', year: 'numeric' }),
				date.toLocaleDateString({ month: 'short', year: 'numeric' }),
				date.format('MMMM YYYY'),
				date.format('MMM YYYY'),
				date.format('DD MMMM YYYY'),
				date.format('dddd, DD MMMM YYYY'),
			]) {
				expect(`${text} ${read(text)}`).toBe(`${text} 2024-${pad(i + 1)}-01`);
			}
		}
	});
});

test('Bulgarian and Lithuanian abbreviations', () => {
	// Intl has a number for { month: 'short' }, but the abbreviation in a date with a weekday
	for (const locale of ['bg', 'lt']) {
		const formatter = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
		for (let i = 0; i < 12; i++) {
			const name = formatter.formatToParts(Date.UTC(2024, i, 15)).find(({ type }) => type === 'month').value;
			expect(name).toMatch(/^\p{L}{3,5}\.?$/u);
			for (const global_locale of [locale, 'en']) {
				kk_date.config({ locale: global_locale });
				const text = `15 ${name} 2024`;
				expect(`${global_locale} ${text} ${read(text)}`).toBe(`${global_locale} ${text} 2024-${pad(i + 1)}-15`);
				expect(`${global_locale} ${text} ${read(text, 'DD MMM YYYY', { strict: true })}`).toBe(`${global_locale} ${text} 2024-${pad(i + 1)}-15`);
				expect(`${text} ${kk_date.isValid(text, 'DD MMM YYYY', true)}`).toBe(`${text} true`);
			}
		}
	}
});

// Capitals have no accents in Greek, but "Μάιος" gets a dialytika: "ΜΑΪΟΣ"
test('what format() prints is read in capitals, in every month', () => {
	const wrong = [];
	let count = 0;
	for (const locale of ['el', 'en']) {
		for (let month = 0; month < 12; month++) {
			const ms = Date.UTC(2024, month, 15);
			for (const template of ['MMMM YYYY', 'D MMMM YYYY', 'D MMM YYYY', 'dddd, D MMMM YYYY']) {
				kk_date.config({ locale: 'el', timezone: 'UTC' });
				const text = new kk_date(new Date(ms)).format(template);
				kk_date.config({ locale });
				for (const capitals of [text.toLocaleUpperCase('el'), text.toUpperCase()]) {
					count++;
					const expected = template.startsWith('MMMM') ? Date.UTC(2024, month, 1) : ms;
					let read;
					try {
						read = new kk_date(capitals).getTime();
					} catch (error) {
						read = error.message;
					}
					if (read !== expected || !kk_date.isValid(capitals, template, true)) {
						wrong.push(`${locale} ${capitals}: ${read}`);
					}
				}
			}
		}
	}
	kk_date.config({ locale: 'en' });
	expect(wrong).toEqual([]);
	expect(count).toBe(2 * 12 * 4 * 2);
});
