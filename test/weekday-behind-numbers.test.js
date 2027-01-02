const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { ORDINARY_DAY } = require('./helpers/ordinary-day');
const { common_languages } = require('../constants');

// "23.08.2024 Cuma" is how a date is written in Turkey, and what format('DD.MM.YYYY dddd') prints. The weekday was only read in front of a date in
// numbers. It says nothing new, and strict compares it. The expected dates are those the texts are made from, the names those of Intl.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en' });
});

afterAll(() => {
	kk_date.caching({ status: false });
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
const FRIDAY = iso(2024, 7, 23);
const AT_TEN = iso(2024, 7, 23, 10, 30);

describe('the weekday behind a date in numbers', () => {
	test.each([
		// what format() prints
		['tr', '23.08.2024 Cuma', FRIDAY],
		['tr', '23.08.2024 Cum', FRIDAY],
		['tr', '23.08.2024 Cu', FRIDAY],
		['tr', '23-08-2024 Cuma', FRIDAY],
		['tr', '2024-08-23 Cuma', FRIDAY],
		['tr', '2024.08.23 Cuma', FRIDAY],
		['tr', '2024/08/23 Cuma', FRIDAY],
		['tr', '8/23/2024 Cuma', FRIDAY],
		['tr', '23.8.2024 Cuma', FRIDAY],
		['cs', '23. 8. 2024 pátek', FRIDAY],
		['tr', '23.08.24 Cuma', FRIDAY],
		// a comma, a period, capitals, more than one space
		['tr', '23.08.2024, Cuma', FRIDAY],
		['tr', '23.08.2024 Cum.', FRIDAY],
		['tr', '23.08.2024 CUMA', FRIDAY],
		['tr', '  23.08.2024   Cuma ', FRIDAY],
		// with a time
		['tr', '23.08.2024 Cuma 10:30', AT_TEN],
		['tr', '23.08.2024 10:30 Cuma', AT_TEN],
		['tr', '23.08.2024 Cuma saat 10:30', AT_TEN],
		['tr', '10:30, 23.08.2024 Cuma', AT_TEN],
		['en', '2024-08-23 Fri 10:30', AT_TEN],
		['en', '2024-08-23 Fri 10:30:00 AM', AT_TEN],
		['en', '2024-08-23 10:30 AM Friday', AT_TEN],
		['en', '2024-08-23 Fri 13:30 +03:00', AT_TEN],
		['en', '2024-08-23 Fri 10:30 UTC', AT_TEN],
		// English names in every language
		['tr', '2024-08-23 Fri', FRIDAY],
		['ja', '2024-08-23 Friday 10:30', AT_TEN],
		// names with other characters than letters, of several words, of one character
		['pt', '23-08-2024 sexta-feira', FRIDAY],
		['pt', '23.08.2024 sex', FRIDAY],
		['vi', '23.08.2024 Thứ Sáu', FRIDAY],
		['az', '20.08.2024 çərşənbə axşamı', iso(2024, 7, 20)],
		['he', '23.8.2024 יום שישי', FRIDAY],
		['ja', '2024/08/23 金', FRIDAY],
		['ja', '2024/08/23 金曜日 10:30', AT_TEN],
		['ko', '2024. 8. 23. 금', FRIDAY],
		// (a month in Spanish and Italian as well, but a date in numbers has its month)
		['es', '20.08.2024 mar', iso(2024, 7, 20)],
		['fr', '2024-08-20 mar. 10:30', iso(2024, 7, 20, 10, 30)],
		// behind the time of a date with the name of its month
		['tr', '23 Ağustos 2024 10:30 Cuma', AT_TEN],
		['en', '23 August 2024 10:30 Friday', AT_TEN],
		['en', 'Aug 23, 2024 10:30 AM, Fri', AT_TEN],
	])('%s: "%s"', (locale, text, expected) => {
		kk_date.config({ locale });
		expect([read(text), read(text, { strict: true })]).toEqual([expected, expected]);
	});

	// ("Thứ 6" is Friday in Vietnamese. "Th 6" was its short name in older data, and is no name now)
	test('a name that ends with a number', () => {
		kk_date.config({ locale: 'vi' });
		const name = new Intl.DateTimeFormat('vi', { weekday: 'short', timeZone: 'UTC' }).format(Date.UTC(2024, 7, 23));
		expect(['Th 6', 'Thứ 6']).toContain(name);
		for (const [text, expected] of [
			[`23.08.2024 ${name} 10:30`, AT_TEN],
			['23.08.2024 Th 6 10:30', name === 'Th 6' ? AT_TEN : INVALID],
		]) {
			expect([text, read(text), read(text, { strict: true })]).toEqual([text, expected, expected]);
		}
	});

	test('a wrong one is an error with the option strict', () => {
		kk_date.config({ locale: 'tr' });
		for (const text of ['23.08.2024 Pazartesi', '2024-08-23 Pzt', '2024-08-23 Mon', '23.08.2024 Pt']) {
			expect([text, read(text), read(text, { strict: true })]).toEqual([text, FRIDAY, INVALID]);
		}
		for (const text of [
			'23.08.2024 Pazartesi 10:30',
			'23.08.2024 10:30 Pazartesi',
			'2024-08-23 Mon 13:30 +03:00',
			'23 Ağustos 2024 10:30 Pazartesi',
		]) {
			expect([text, read(text), read(text, { strict: true })]).toEqual([text, AT_TEN, INVALID]);
		}
	});

	// With slashes the month is first, and a year of two digits can be a day: the weekday says that another date is meant
	test('a wrong one is always an error where the numbers can be another date', () => {
		kk_date.config({ locale: 'tr' });
		for (const text of ['05/08/2024 Pazartesi', '05/08/2024 10:30 Pazartesi', '05.08.24 Cuma', '10.11.12 Cuma']) {
			expect([text, read(text)]).toEqual([text, INVALID]);
		}
		// (8 May 2024 was a Wednesday)
		expect(read('05/08/2024 Çarşamba')).toBe(iso(2024, 4, 8));
	});

	test('the hours of the next day belong to the day of the text', () => {
		expect([read('2024-08-23 Fri 25:30'), read('2024-08-23 25:30 Fri')]).toEqual([iso(2024, 7, 24, 1, 30), iso(2024, 7, 24, 1, 30)]);
	});

	test('the day is that of the text in every timezone', () => {
		for (const timezone of ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'America/New_York', 'Asia/Kathmandu']) {
			for (const text of ['2024-08-23 Fri', '2024-08-23 Fri 00:15', '2024-08-23 23:45 Fri', '23.08.2024 Friday 00:15']) {
				const date = new kk_date(text, { timezone, strict: true });
				expect([timezone, text, date.format('YYYY-MM-DD ddd')]).toEqual([timezone, text, '2024-08-23 Fri']);
			}
		}
	});

	test('caching() changes nothing', () => {
		kk_date.config({ locale: 'tr' });
		kk_date.caching({ status: true });
		try {
			for (let i = 0; i < 3; i++) {
				expect([read('23.08.2024 Pazartesi'), read('23.08.2024 Pazartesi', { strict: true }), read('23.08.2024 Cuma', { strict: true })]).toEqual([
					FRIDAY,
					INVALID,
					FRIDAY,
				]);
			}
			// (the name is one of the global language)
			kk_date.config({ locale: 'en' });
			expect(read('23.08.2024 Cuma')).toBe(INVALID);
		} finally {
			kk_date.caching({ status: false });
		}
	});
});

// (with its timezone behind the time, it was invalid, unlike behind a date with the name of its month)
describe('the weekday behind the timezone of a time', () => {
	const DATES = ['2024-08-23', '23.08.2024', '23-08-2024', '2024/08/23', '20240823', '23.8.2024'];
	// hours ahead of UTC
	const ZONES = {
		' +03:00': 3,
		'+03:00': 3,
		' +0300': 3,
		' +03': 3,
		' -0530': -5.5,
		' UTC': 0,
		' Z': 0,
		Z: 0,
		' GMT': 0,
		' GMT+3': 3,
		' UTC-05:30': -5.5,
		' EST': -5,
		' PDT': -7,
	};
	const LANGUAGES = ['tr', 'en', 'de', 'fr', 'ru', 'ar', 'ja', 'vi', 'nl', 'sk'];

	test('is read in every notation, and compared when the parse is strict', () => {
		kk_date.config({ timezone: 'Asia/Kathmandu' });
		const wrong = [];
		for (const locale of LANGUAGES) {
			kk_date.config({ locale });
			const nameOf = (day) => new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2024, 7, day));
			for (const date of DATES) {
				for (const [zone, hours] of Object.entries(ZONES)) {
					for (const [time, minutes] of [
						['10:30', 630],
						['10:30:00', 630],
						['2:30 PM', 870],
					]) {
						if (time.endsWith('M') && zone[0] !== ' ') {
							continue; // ("2:30 PMZ" is written by nobody)
						}
						const expected = new Date(Date.UTC(2024, 7, 23) + (minutes - hours * 60) * 60000).toISOString();
						for (const sign of ['', ',']) {
							const textOf = (day) => `${date} ${time}${zone}${sign} ${nameOf(day)}`;
							const answers = [read(textOf(23)), read(textOf(23), { strict: true }), read(textOf(22), { strict: true })];
							if (answers.join() !== [expected, expected, INVALID].join()) {
								wrong.push([locale, textOf(23), ...answers]);
							}
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
	});

	test('can be in front of the time as well', () => {
		kk_date.config({ locale: 'tr' });
		for (const date of DATES) {
			for (const [zone, hours] of Object.entries(ZONES)) {
				const text = `${date} Cuma 10:30${zone}`;
				expect([text, read(text)]).toEqual([text, new Date(Date.UTC(2024, 7, 23, 10, 30) - hours * 3600000).toISOString()]);
				expect([text, read(text.replace('Cuma', 'Salı'), { strict: true })]).toEqual([text, INVALID]);
			}
			// (a wrong one is only a contradiction where the numbers can be another date)
			const wrong = [`${date} Salı 10:30`, `${date} 10:30 Salı`];
			expect([date, ...wrong.map((text) => read(text))]).toEqual([date, ...Array(2).fill(date.includes('/') ? INVALID : AT_TEN)]);
		}
	});

	test('a name that begins like a timezone is a name, and another word is none', () => {
		kk_date.config({ locale: 'nl' });
		expect([read('2024-08-24 10:30 Zaterdag'), read('2024-08-24 10:30 Z Zaterdag')]).toEqual(Array(2).fill(iso(2024, 7, 24, 10, 30)));
		kk_date.config({ locale: 'en' });
		for (const text of [
			'2024-08-23 10:30 +03:00 meeting',
			'2024-08-23 10:30 CEST Friday',
			'2024-08-23 10:30 +15:00 Friday',
			'2024-08-23 10:30 UTC Friday Monday',
		]) {
			expect([text, read(text)]).toEqual([text, INVALID]);
		}
		// with slashes, it has to be right in any case
		expect([read('08/23/2024 10:30 UTC Friday'), read('08/23/2024 10:30 UTC Monday')]).toEqual([AT_TEN, INVALID]);
	});
});

describe('what is no weekday', () => {
	test.each([
		// names of other languages: short ones are everyday words elsewhere
		['en', ['Cuma', 'Freitag', 'so', 'mar', 'to', 'ti', 'pet', 'sub', 'ven', 'dom', 'die', 'sen', 'lun', 'st']],
		['tr', ['Freitag', 'so', 'mar', 'to', 'vendredi']],
		['de', ['Cuma', 'mar', 'to', 'vendredi']],
		// everything else
		['en', ['pcs', 'EUR', 'kg', 'Street', 'today', 'Friday night', 'Fri Sat', 'Fri/Sat', 'Fri-Sun', 'Fr1', 'F', 'CEST', 'Friday 13', 'Aug']],
		['tr', ['Cuma günü', 'Cumartesi Pazar', 'Meydanı', 'Cumhuriyet', 'TL']],
	])('%s: %j', (locale, words) => {
		kk_date.config({ locale });
		const texts = words.flatMap((word) => [`2024-08-23 ${word}`, `23.08.2024 ${word}`, `23.08.2024 10:30 ${word}`, `23.08.2024 ${word} 10:30`]);
		expect(texts.map((text) => [text, read(text)])).toEqual(texts.map((text) => [text, INVALID]));
	});

	test('a range, a list, a part of a date', () => {
		const texts = [
			'23.08.2024 Fri - 25.08.2024 Sun',
			'23.08.2024 Fri 10:30-12:00',
			'23.08.2024 Fri 10:30 12:00',
			'23.08.2024 10:30 Fri 12:00',
			'23-25.08.2024 Fri',
			'2024-08 Fri',
			'2024 Fri',
			'10-12 Fri',
			'8-16.00 Fri',
			'8.30-16.30 Fri',
			'20240823 Fri',
			'1.2.3 Fri',
			'10:30 Fri',
			'2024-08-32 Fri',
			'31.04.2024 Tue',
		];
		expect(texts.map((text) => [text, read(text)])).toEqual(texts.map((text) => [text, INVALID]));
	});

	// "SA" is "AM" in Vietnamese and a Saturday in English, for dd. 12:30 would be half past twelve at noon
	test('a name of dd next to a time', () => {
		expect(read('2024-08-24 Sa')).toBe(iso(2024, 7, 24));
		for (const text of ['24.08.2024 12:30 SA', '24.08.2024 12:30 Sa', '24.08.2024 2:30 CH', '2024-08-24 Sa 12:30']) {
			expect([text, read(text)]).toEqual([text, INVALID]);
		}
	});

	// (a letter behind a time is a timezone of armies and ships: "10:30 R" is 15:30 in UTC)
	test('a single letter, though it is the name in Estonian', () => {
		kk_date.config({ locale: 'et' });
		for (const text of ['23.08.2024 R', '23.08.2024 10:30 R', '23.08.2024 R 10:30']) {
			expect([text, read(text)]).toEqual([text, INVALID]);
		}
		expect(read('23.08.2024 reede')).toBe(FRIDAY);
	});
});

test('each notation, all weekdays of a language', () => {
	const LANGUAGES = common_languages.filter((language) => Intl.DateTimeFormat.supportedLocalesOf([language]).length > 0);
	const NOTATIONS = [
		(date, name) => [`${date.slice(8)}.${date.slice(5, 7)}.${date.slice(0, 4)} ${name}`, 0],
		(date, name) => [`${date} ${name}`, 0],
		(date, name) => [`${date.slice(5, 7)}/${date.slice(8)}/${date.slice(0, 4)}, ${name}`, 0],
		(date, name) => [`${date} ${name} 10:30`, 37800000],
		(date, name) => [`${date.slice(8)}.${date.slice(5, 7)}.${date.slice(0, 4)} 10:30 ${name}`, 37800000],
	];
	const wrong = [];
	let count = 0;
	for (const language of LANGUAGES) {
		kk_date.config({ locale: language });
		for (const weekday of ['long', 'short']) {
			const format = new Intl.DateTimeFormat(language, { calendar: 'gregory', timeZone: 'UTC', weekday });
			const names = Array.from({ length: 7 }, (_, index) => format.format(Date.UTC(2024, 7, 19 + index)));
			// (those of a single letter are not read, see above)
			if (names.some((name) => name.length === 1 && name < '\u2e80')) {
				continue;
			}
			names.forEach((name, index) => {
				const day = Date.UTC(2024, 7, 19 + index);
				const date = new Date(day).toISOString().slice(0, 10);
				for (const notation of NOTATIONS) {
					const [text, time] = notation(date, name);
					count++;
					for (const strict of [false, true]) {
						const result = read(text, { strict });
						if (result !== new Date(day + time).toISOString()) {
							wrong.push(`${language} ${text} strict ${strict}: ${result}`);
						}
					}
					// the name of the next day. ("ut", Tuesday in Slovak, is a timezone as well)
					const other = names[(index + 1) % 7];
					const [wrongText] = notation(date, other);
					if (weekday === 'long' && read(wrongText, { strict: true }) !== INVALID) {
						wrong.push(`${language} ${wrongText}: accepted`);
					}
				}
			});
		}
	}
	expect(wrong).toEqual([]);
	expect(count).toBeGreaterThan(5000);
});

// Monday is 月 in Japanese and 월 in Korean, which are also the signs of a month: "12月" is December. Without its space, "2024-08-12 月" was 8 December.
// (Up to the 12th of a month: the days above are all later)
test('the sign of Monday behind the number of a day does not make a month of it', () => {
	const NOTATIONS = [
		(date, name) => `${date} ${name}`,
		(date, name) => `${date}${name}`,
		(date, name) => `${date.replace(/-/g, '/')} ${name}`,
		(date, name) => `${date.replace(/-0?/g, '-')} ${name}`,
		(date, name) => `${date} ${name} 00:00`,
		(date, name) => `${date} ${name} (x)`,
	];
	const LANGUAGES = ['ja', 'ko', 'zh'];
	const wrong = [];
	let count = 0;
	for (const locale of ['en', 'tr', ...LANGUAGES]) {
		kk_date.config({ locale });
		for (const language of LANGUAGES) {
			const format = new Intl.DateTimeFormat(language, { weekday: 'narrow', timeZone: 'UTC' });
			for (let day = Date.UTC(2024, 0, 1); day < Date.UTC(2025, 0, 1); day += 86400000) {
				const date = new Date(day).toISOString();
				NOTATIONS.forEach((notation, index) => {
					const text = notation(date.slice(0, 10), format.format(day));
					const result = read(text, { strict: count++ % 2 === 0 });
					// (in another language, such a name is not known, and in Chinese it is a number. And directly behind that of the day, it is no weekday)
					const isKnown = locale === language && language !== 'zh' && index !== 1;
					if (result !== date && (isKnown || result !== INVALID)) {
						wrong.push(`${locale} ${text}: ${result}`);
					}
				});
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(count).toBe(5 * 3 * 366 * NOTATIONS.length);
	// Without a year, as it is written in Japan: the 12th of August, or nothing, but not the 8th of December
	jest.useFakeTimers({ now: ORDINARY_DAY });
	const year = new Date(ORDINARY_DAY).getUTCFullYear();
	for (const [locale, sign] of [
		['ja', '月'],
		['ko', '월'],
		['en', '月'],
	]) {
		kk_date.config({ locale });
		for (let month = 1; month < 13; month++) {
			for (let day = 1; day < 32; day++) {
				for (const text of [`${month}/${day} ${sign}`, `${month}-${day}${sign}`, `${month}/${day} ${sign} 10:30`, `10:30 ${month}/${day} ${sign}`]) {
					const result = read(text);
					if (result !== INVALID && result.slice(0, 10) !== iso(year, month - 1, day).slice(0, 10)) {
						wrong.push(`${locale} ${text}: ${result}`);
					}
				}
			}
		}
	}
	jest.useRealTimers();
	expect(wrong).toEqual([]);
	// months stay what they are
	kk_date.config({ locale: 'en' });
	const months = ['2024-12月', '12月 2024', '5/12月/2024', '2024-8月-23', '23-8월-2024', '2024-23-8월'];
	expect(months.map((text) => read(text).slice(0, 10))).toEqual(['2024-12-01', '2024-12-01', '2024-12-05', '2024-08-23', '2024-08-23', '2024-08-23']);
});
