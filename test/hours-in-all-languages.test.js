const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { iso6391_languages, other_languages } = require('../constants');

// What Intl writes for each hour of a day, in every language. A page in Taiwan could read its own toLocaleString() in the morning, and refused it at
// night: Intl has two sets of names for the parts of the day there. So a spelling of a language is read at all 24 hours or at none, and
// never as another hour. The instants are those the texts are made from.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const DAY = Date.UTC(2026, 7, 23);
const HOUR = 3600000;

beforeEach(() => {
	jest.useFakeTimers({ now: DAY + 9 * HOUR });
	kk_date.config({ timezone: 'UTC', locale: 'en' });
});

afterEach(() => {
	jest.useRealTimers();
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const read = (text, options) => {
	try {
		return new kk_date(text, options).getTime();
	} catch (error) {
		return error.message;
	}
};
const isSupported = (language) => Intl.DateTimeFormat.supportedLocalesOf([language]).length > 0;

const TIME = { hour: 'numeric', minute: '2-digit', hour12: true };
const DATE = { day: 'numeric', month: 'long', year: 'numeric' };
// The options of Intl, and what is around its text
const SPELLINGS = {
	'a time': [{ ...TIME, second: '2-digit' }, (text) => text],
	'a short time': [{ timeStyle: 'short', hour12: true }, (text) => text],
	'behind an ISO date': [TIME, (text) => `2026-08-23 ${text}`],
	'behind another date in numbers': [{ timeStyle: 'short', hour12: true }, (text) => `23.08.2026 ${text}`],
	'in front of a date': [TIME, (text) => `${text} 2026-08-23`],
	'in front of a date, with a comma': [TIME, (text) => `${text}, 2026-08-23`],
	'a date in words': [{ dateStyle: 'long', timeStyle: 'short', hour12: true }, (text) => text],
	'a date in words, with parts': [{ ...DATE, ...TIME }, (text) => text],
	'a date in words, as usual there': [{ dateStyle: 'full', timeStyle: 'short' }, (text) => text],
};

// How many spellings of a language are not read at all, in a test
let refusedSpellings = 0;
beforeEach(() => {
	refusedSpellings = 0;
});

/**
 * @param {string} language - of the texts
 * @param {string[]} spellings - keys of SPELLINGS
 * @returns {string[]} what is wrong: "language, spelling, text: result" for another instant, the hours for a spelling that is only read at some
 */
function check(language, spellings) {
	const wrong = [];
	for (const spelling of spellings) {
		const [options, around] = SPELLINGS[spelling];
		const format = new Intl.DateTimeFormat(language, { calendar: 'gregory', numberingSystem: 'latn', timeZone: 'UTC', ...options });
		const refused = [];
		for (let hour = 0; hour < 24; hour++) {
			const instant = DAY + (hour + 0.5) * HOUR;
			const text = around(format.format(instant));
			const result = read(text);
			if (result === 'Invalid Date') {
				refused.push(hour);
			} else if (result !== instant) {
				wrong.push(`${language}, ${spelling}, ${text}: ${result}`);
			}
		}
		if (refused.length === 24) {
			refusedSpellings++;
		} else if (refused.length > 0) {
			wrong.push(`${language}, ${spelling}: not at ${refused}`);
		}
	}
	return wrong;
}

// Closed: one of the two halves of the day has the word of English in Breton ("A.M.", "G.M.") and Manipuri, and the afternoon is "UT" in Embu, which is
// universal time everywhere else
const HALVES = ['br', 'mni', 'ebu'];
const COMMON = Object.keys(iso6391_languages).filter((language) => isSupported(language) && !HALVES.includes(language));
// (Toki Pona writes no day and no time: "#2026 la tenpo mun #8")
const OTHERS = other_languages.filter((language) => isSupported(language) && ![...HALVES, 'tok'].includes(language));

test('the common languages, each of them the global one', () => {
	const wrong = COMMON.flatMap((language) => {
		kk_date.config({ locale: language });
		return check(language, Object.keys(SPELLINGS));
	});
	expect(wrong).toEqual([]);
	expect(COMMON.length).toBeGreaterThan(70);
	// (a time in front of a date is not read in every language, nor a part of the day in some of the longer texts)
	expect(refusedSpellings).toBeLessThan(0.32 * COMMON.length * Object.keys(SPELLINGS).length);
});

test('the common languages, with English as the global one', () => {
	const wrong = COMMON.flatMap((language) =>
		check(language, ['a short time', 'behind an ISO date', 'a date in words', 'a date in words, as usual there']),
	);
	expect(wrong).toEqual([]);
	expect(refusedSpellings).toBeLessThan(0.25 * COMMON.length * 4);
});

test('all others, each of them the global one', () => {
	const wrong = OTHERS.flatMap((language) => {
		kk_date.config({ locale: language });
		return check(language, ['a time', 'behind another date in numbers', 'a date in words, with parts']);
	});
	expect(wrong).toEqual([]);
	expect(OTHERS.length).toBeGreaterThan(100);
	expect(refusedSpellings).toBeLessThan(0.52 * OTHERS.length * 3);
});

test('regions', () => {
	const REGIONS = [
		'es-MX',
		'es-US',
		'es-CO',
		'en-GB',
		'en-AU',
		'en-IN',
		'fr-CA',
		'pt-PT',
		'ar-EG',
		'ar-SA',
		'de-AT',
		'ta-MY',
		'ms-SG',
		'sw-KE',
		'ur-IN',
	];
	for (const locale of ['own', 'en']) {
		const wrong = REGIONS.flatMap((region) => {
			kk_date.config({ locale: locale === 'own' ? region : locale });
			return check(region, Object.keys(SPELLINGS));
		});
		expect([locale, wrong]).toEqual([locale, []]);
	}
	expect(refusedSpellings).toBeLessThan(0.32 * 2 * REGIONS.length * Object.keys(SPELLINGS).length);
});

describe('Chinese', () => {
	const WRITTEN = ['zh', 'zh-TW', 'zh-HK', 'zh-Hant', 'zh-MO', 'zh-SG'];

	test('of every region, whatever the global language is, is read at all hours', () => {
		for (const locale of [...WRITTEN, 'en', 'ja', 'tr']) {
			kk_date.config({ locale });
			for (const language of WRITTEN) {
				const refused = [];
				for (let hour = 0; hour < 24; hour++) {
					const instant = DAY + (hour + 0.5) * HOUR;
					const date = new Date(instant);
					const options = { timeZone: 'UTC', hour12: true };
					for (const text of [
						date.toLocaleString(language, options),
						date.toLocaleTimeString(language, options),
						date.toLocaleTimeString(language, { ...options, timeStyle: 'short' }),
						`2026-08-23 ${date.toLocaleTimeString(language, { ...options, timeStyle: 'short' })}`,
						date.toLocaleString(language, { ...options, dateStyle: 'full', timeStyle: 'short' }),
					]) {
						// (Hong Kong and Macao write 23/8/2026: with slashes, the month is first)
						if (!/^23\/8/.test(text) && read(text, { strict: true }) !== instant) {
							refused.push(`${text}: ${read(text)}`);
						}
					}
				}
				expect([locale, language, refused]).toEqual([locale, language, []]);
			}
		}
	});

	test.each([
		['上午12:30', 0.5],
		['上午0:30', 0.5],
		['凌晨1:30', 1.5],
		['清晨5:30', 5.5],
		['上午9:30', 9.5],
		['中午12:30', 12.5],
		['下午1:30', 13.5],
		['晚上7:30', 19.5],
		['晚上11:30', 23.5],
		// hours that do not go with their part of the day, as Intl writes them there
		['下午0:30', null],
		['中午9:30', null],
		['凌晨9:30', null],
		['晚上12:30', null],
		['上午13:30', null],
	])('%s', (time, hour) => {
		const expected = hour === null ? 'Invalid Date' : DAY + hour * HOUR;
		for (const locale of ['zh-TW', 'zh', 'en']) {
			kk_date.config({ locale });
			expect([locale, read(time), read(`2026/8/23 ${time}`), read(`2026年8月23日 ${time}`)]).toEqual([locale, expected, expected, expected]);
		}
	});
});
