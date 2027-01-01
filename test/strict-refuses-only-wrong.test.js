const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { iso6391_languages, other_languages } = require('../constants');

// A strict parse refuses a text whose date does not exist or is another day of the week. What Intl and format() have written is neither: when a
// text is read as the day it was written from, a strict parse reads it, too.
const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const COMMON = Intl.DateTimeFormat.supportedLocalesOf(Object.keys(iso6391_languages));
// (every third of the others, some variants, and those that had such texts: a weekday that is a word or another day in a second language)
const OTHERS = [
	'de-AT',
	'es-MX',
	'fr-CA',
	'pt-PT',
	'zh-TW',
	'sr-Latn',
	'uz-Cyrl',
	'ar-EG',
	'kea',
	'kgp',
	'ln',
	'saq',
	'kxv',
	'tt',
	'gsw',
	'guz',
	'kab',
	'mgh',
];
const LANGUAGES = Intl.DateTimeFormat.supportedLocalesOf([
	...new Set([...Object.keys(iso6391_languages), ...OTHERS, ...other_languages.filter((_, i) => i % 3 === 0)]),
]);

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en', strict: false });
});
afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', strict: false });
});

const read = (text, options) => {
	try {
		return new kk_date(text, options).getTime();
	} catch (error) {
		return error.message;
	}
};
const instantOf = (i) => Date.UTC(2024, 0, 1 + ((i * 37) % 366), (i * 5) % 24, 30);
const startOfDay = (ms) => ms - (ms % 86_400_000);

/**
 * @param {string[]} languages
 * @param {(language: string, i: number) => Array<[string, number]>} textsOf - texts and the moment each of them was written from
 * @param {string|null} global - the global language, null for that of the text
 * @returns {{ refused: string[], count: number }} what only the default mode reads, and how many texts it reads
 */
function compare(languages, textsOf, global) {
	const refused = [];
	let count = 0;
	languages.forEach((language, i) => {
		const texts = textsOf(language, i);
		kk_date.config({ locale: global ?? language });
		for (const [text, instant] of texts) {
			const loose = read(text);
			if (loose === instant || loose === startOfDay(instant)) {
				count++;
				const strict = read(text, { strict: true });
				if (strict !== loose) {
					refused.push(`${language}: ${text}: ${strict}`);
				}
			}
		}
	});
	return { refused, count };
}

// (never a short month with a year alone: V8 ends the process for Scottish Gaelic)
const STYLES = [
	{ dateStyle: 'full' },
	{ dateStyle: 'long' },
	{ dateStyle: 'medium' },
	{ dateStyle: 'full', timeStyle: 'short' },
	{ dateStyle: 'long', timeStyle: 'short', hour12: true },
	{ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' },
	{ weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' },
	{ weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric', hour: 'numeric', minute: 'numeric', hour12: true },
];
const ofIntl = (language, offset) =>
	STYLES.flatMap((options, i) => {
		const format = new Intl.DateTimeFormat(language, { ...options, timeZone: 'UTC', calendar: 'gregory' });
		return [0, 1].map((n) => {
			const instant = instantOf(offset + 3 * i + 101 * n);
			return [format.format(instant), instant];
		});
	});
const TEMPLATES = [
	...['dd D MMM YYYY', 'dd, D MMMM YYYY', 'D MMMM YYYY dd', 'dd DD.MM.YYYY', 'dd YYYY-MM-DD HH:mm', 'D MMM YYYY (dd)'],
	...['ddd D MMM YYYY', 'D MMM YYYY ddd', 'ddd DD.MM.YYYY', 'ddd, D MMM YYYY HH:mm', 'D MMM ddd YYYY', 'YYYY-MM-DD (ddd)'],
	...['dddd D MMMM YYYY', 'DD MMMM YYYY dddd', 'dddd YYYY-MM-DD', 'DD.MM.YYYY HH:mm (dddd)', '[Date: ]dddd DD.MM.YYYY', 'dddd HH:mm YYYY-MM-DD'],
];
const ofFormat = (templates) => (language, offset) =>
	templates.map((template, i) => {
		const instant = instantOf(offset + 5 * i);
		return [new kk_date(instant).config({ locale: language, timezone: 'UTC' }).format(template), instant];
	});

describe('what the default mode reads as the day it was written from is valid in strict mode', () => {
	test('the texts of Intl and of format(), in the global language', () => {
		const intl = compare(LANGUAGES, ofIntl, null);
		expect(intl.refused).toEqual([]);
		expect(intl.count).toBeGreaterThan(1500);
		const format = compare(LANGUAGES, ofFormat(TEMPLATES), null);
		expect(format.refused).toEqual([]);
		expect(format.count).toBeGreaterThan(1800);
	});

	// ("su 14.12.2024" can be Saturday in Croatian and Sunday in English: with one or two letters and no month in letters, English counts)
	test('those of the common languages with whole and with short names, when it is English', () => {
		const intl = compare(COMMON, ofIntl, 'en');
		expect(intl.refused).toEqual([]);
		expect(intl.count).toBeGreaterThan(900);
		const format = compare(COMMON, ofFormat(TEMPLATES.filter((template) => template.includes('ddd'))), 'en');
		expect(format.refused).toEqual([]);
		expect(format.count).toBeGreaterThan(700);
	});

	// "2024-03" has no day, and "Marsu di 2024" (March, in Kabuverdianu) no weekday, though "di" is one in German
	test('a month and a year, in every language', () => {
		const ofMonths = (language, offset) => {
			const format = new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric', timeZone: 'UTC', calendar: 'gregory' });
			return [0, 3, 6, 9]
				.map((quarter) => quarter + (offset % 3))
				.map((month) => [format.format(Date.UTC(2024, month, 1)), Date.UTC(2024, month, 1)]);
		};
		for (const global of [null, 'en']) {
			const months = compare(LANGUAGES, ofMonths, global);
			expect(months.refused).toEqual([]);
			expect(months.count).toBeGreaterThan(250);
		}
	});
});
