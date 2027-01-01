const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { iso6391_languages, other_languages } = require('../constants');

// "MÖ 23.08.1200" is a day before Christ, and "Hicri 01.09.1447" one of the Islamic calendar, in February 2026. A label in front of a date is
// skipped, but these are none: the date would be thousands of years away from the one the text names. kk-date does not calculate them, so they are
// invalid. The names are those Intl prints, in the global language and in English: in another one, such a word can mean anything.
const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const COMMON = Intl.DateTimeFormat.supportedLocalesOf(Object.keys(iso6391_languages));
const LANGUAGES = [...COMMON, ...Intl.DateTimeFormat.supportedLocalesOf(other_languages)];
const STYLES = ['short', 'long', 'narrow'];

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en', strict: false });
});
afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', strict: false });
});

const read = (text) => {
	try {
		return new kk_date(text).format('YYYY-MM-DD');
	} catch (error) {
		return error.message;
	}
};
const eraOf = (language, calendar, era, date) =>
	new Intl.DateTimeFormat(language, { calendar, era, year: 'numeric', timeZone: 'UTC' }).formatToParts(date).find(({ type }) => type === 'era').value;
const plain = (name) =>
	name
		.toLowerCase()
		.normalize('NFC')
		.replace(/[^\p{L}\p{M}]/gu, '');
const TODAY = Date.UTC(2024, 7, 23);
const BEFORE_CHRIST = Date.UTC(-500, 7, 23);
const AFTER_CHRIST = new Set(LANGUAGES.flatMap((language) => STYLES.map((style) => plain(eraOf(language, 'gregory', style, TODAY)))));

describe('before Christ', () => {
	test('in every language, in front of a date in numbers and in English', () => {
		const wrong = [];
		let count = 0;
		LANGUAGES.forEach((language, index) => {
			kk_date.config({ locale: language });
			for (const style of STYLES) {
				const era = eraOf(language, 'gregory', style, BEFORE_CHRIST);
				// (one letter says nothing: "B" is before Christ in English)
				if (plain(era).length < 2) {
					continue;
				}
				for (const text of [
					`${era} 23.08.1200`,
					`${era} 1200-08-23`,
					[`${era} 23 August 1200`, `${era} 1200/08/23 10:30`, `Date: ${era} 23.08.1200`, `Fri, ${era} 1200-08-23`, `${era}: 23.08.1200`][index % 5],
				]) {
					count++;
					if (read(text) !== 'Invalid Date') {
						wrong.push(`${language}: ${text}: ${read(text)}`);
					}
				}
			}
		});
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(2000);
	});

	test('AD, n. Chr. and MS are read as before, in every language', () => {
		const wrong = [];
		let count = 0;
		for (const language of COMMON) {
			for (const style of STYLES) {
				const era = eraOf(language, 'gregory', style, TODAY);
				if (era.startsWith('nove')) {
					continue; // ("nove ere" in Bosnian: "nove" is the beginning of November, like "Sept")
				}
				kk_date.config({ locale: language });
				for (const [text, expected] of [
					[`${era} 23.08.2024`, '2024-08-23'],
					[`${era} 1200-08-23`, '1200-08-23'],
				]) {
					count++;
					if (read(text) !== expected) {
						wrong.push(`${language}: ${text}: ${read(text)}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(400);
	});

	test('in the years of today, in the global language and in English', () => {
		const wrong = [];
		for (const language of COMMON) {
			kk_date.config({ locale: language });
			const era = eraOf(language, 'gregory', 'long', BEFORE_CHRIST);
			if (read(`${era} 23.08.2024`) !== 'Invalid Date' && !/^[a-z]{1,3}$/.test(plain(era))) {
				wrong.push(`${language}: ${era}`);
			}
		}
		expect(wrong).toEqual([]);
		// (nobody writes a day in 2024 before Christ: "BC" is British Columbia there)
		kk_date.config({ locale: 'en' });
		expect(['BC 2024-08-23', 'Vancouver, BC 2024-08-23', 'Vancouver, BC 1792-06-13', '2024-08-23 (BC)'].map(read)).toEqual([
			'2024-08-23',
			'2024-08-23',
			'1792-06-13',
			'2024-08-23',
		]);
	});

	test('in every spelling, also between parentheses', () => {
		const texts = {
			tr: ['MÖ 23.08.1200', 'M.Ö. 23.08.1200', 'mö 23.08.1200', 'Milattan Önce 23.08.1200', 'Tarih: MÖ 23.08.1200', 'MÖ 23.08.1200 10:30'],
			de: ['v. Chr. 23.08.1200', 'v.Chr. 23.08.1200', '23.08.1200 (v. Chr.)'],
			ru: ['до н. э. 23.08.1200'],
			en: [
				'BC 1200-08-23',
				'B.C. August 23, 1200',
				'Before Christ 1200-08-23',
				'1200-08-23 (BC)',
				'23 August 1200 (BCE)',
				'23 August 1200 BC',
				'-1200-08-23',
			],
		};
		for (const locale of Object.keys(texts)) {
			kk_date.config({ locale });
			const all = [...texts[locale], ...texts.en];
			expect(all.map((text) => [locale, text, read(text)])).toEqual(all.map((text) => [locale, text, 'Invalid Date']));
		}
	});
});

describe('the calendars that are not Gregorian', () => {
	// What Intl prints for 23 August 2024, and which of it has a year of four digits
	const CALENDARS = ['buddhist', 'coptic', 'ethioaa', 'hebrew', 'islamic-civil', 'islamic-umalqura', 'persian'];

	test('the name of one in front of a date in numbers, in every language', () => {
		const wrong = [];
		let count = 0;
		for (const language of LANGUAGES) {
			kk_date.config({ locale: language });
			for (const calendar of CALENDARS) {
				for (const era of ['short', 'long']) {
					const format = new Intl.DateTimeFormat(language, { calendar, era, year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' });
					const parts = format.formatToParts(TODAY);
					const name = parts.find(({ type }) => type === 'era').value;
					const year = new Intl.NumberFormat('en', { useGrouping: false }).format(
						Number(
							new Intl.DateTimeFormat('en', { calendar, year: 'numeric', timeZone: 'UTC' }).formatToParts(TODAY).find(({ type }) => type === 'year')
								.value,
						),
					);
					// (some languages have only a letter, and that of the years after Christ)
					if (plain(name).length < 2 || AFTER_CHRIST.has(plain(name))) {
						continue;
					}
					const text = [`${name} 05.02.${year}`, `${name} ${year}-02-05`, `Date: ${name} ${year}/02/05`][count % 3];
					count++;
					if (read(text) !== 'Invalid Date') {
						wrong.push(`${language}: ${text}: ${read(text)}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(2500); // (older data has fewer names)
	});

	test('one by one, with the day they are', () => {
		// (the year 1447 of the Islamic calendar is 2025 and 2026, 1403 of the Persian one 2024, 2567 of the Buddhist one 2024, 1946 of the Indian one 2024)
		const texts = {
			tr: ['Hicri 01.09.1447', 'hicri 01.09.1447', 'Hicri: 01.09.1447'],
			zh: ['波斯历 1403/06/02'],
			en: ['AH 1447-09-01', 'BE 23.08.2567'],
		};
		for (const locale of Object.keys(texts)) {
			kk_date.config({ locale });
			const all = [...texts[locale], ...texts.en, `${eraOf('en', 'indian', 'short', TODAY)} 1946-06-01`];
			expect(all.map((text) => [text, read(text)])).toEqual(all.map((text) => [text, 'Invalid Date']));
		}
	});
});

// (The data of Node.js 22.0 has no name for the years of the Copts: a label there, like any other word)
const COPTIC = eraOf('en', 'coptic', 'short', TODAY) === 'AM' ? 'Invalid Date' : '1749-08-28';

// (dates of birth and of death in church registers. "AM" is the sign of the Coptic calendar, "AB" that of the Buddhist one in Breton)
test('a preposition and a weekday are no eras: "am 28. August 1749"', () => {
	const texts = [
		['am 28. August 1749', '1749-08-28'],
		['Am 28.08.1749', '1749-08-28'],
		['am 22.3.1832', '1832-03-22'],
		['geb. am 28.8.1749', '1749-08-28'],
		['getauft am: 29.08.1749', '1749-08-29'],
		['am: 28.08.1749', '1749-08-28'],
		['am 1749-08-28 12:00', '1749-08-28'],
		['ab 01.01.2450', '2450-01-01'],
		['28.08.1749 (am)', '1749-08-28'],
		['ma. 24.08.1750', '1750-08-24'], // (Monday in Dutch. "m.a." is before Christ in Uzbek)
	];
	for (const locale of ['en', 'tr', 'de', 'nl']) {
		kk_date.config({ locale });
		expect(texts.map(([text]) => [locale, text, read(text)])).toEqual(texts.map(([text, date]) => [locale, text, date]));
		// (as Intl prints them)
		for (const text of ['AM 1749-08-28', 'A.M. 1749-08-28', 'a.M. 1749-08-28']) {
			expect([locale, text, read(text)]).toEqual([locale, text, COPTIC]);
		}
	}
});

test('labels in front of a date of any year are still skipped', () => {
	const texts = [
		['Fetih 29.05.1453', '1453-05-29'],
		['Fetih: 29.05.1453', '1453-05-29'],
		['Battle of Hastings 1066-10-14', '1066-10-14'],
		['known as 1453-05-29', '1453-05-29'],
		['Due 23.08.2024', '2024-08-23'],
		['Invoice 2024-08-23', '2024-08-23'],
		['KM 2024-08-23', '2024-08-23'],
		['i.e. 2024-08-23', '2024-08-23'],
		['AM 23.08.2024', '2024-08-23'],
		['Christmas 2024-12-25', '2024-12-25'],
		['1453-05-29 (note)', '1453-05-29'],
	];
	for (const locale of ['en', 'tr', 'de', 'ru']) {
		kk_date.config({ locale });
		expect(texts.map(([text]) => [text, read(text)])).toEqual(texts);
	}
});

// "AM" is the calendar of the Copts and of the Jews, "MA" before Christ in Uzbek
test('a word that belongs to the date is no era: "am 28.08.1749" in German, "ma 26.08.1749" in Dutch', () => {
	for (const locale of ['de', 'en', 'tr']) {
		kk_date.config({ locale });
		for (const year of [1250, 1492, 1749, 1789]) {
			for (const text of [
				'am 28.08.Y',
				'Am 28.08.Y',
				'am 28. August Y',
				'am 28 August Y',
				'am Y-08-28',
				'am 28.8.Y um 12:00',
				'geboren am 28.08.Y',
			]) {
				expect([locale, text, year, read(text.replace('Y', year))]).toEqual([locale, text, year, `${year}-08-28`]);
			}
		}
		expect(['AM 28.08.1749', 'A.M. 28.08.1749', 'a.M. 28.08.1749'].map(read)).toEqual(Array(3).fill(COPTIC));
	}

	// a name of a weekday in every common language, in front of a day of that name
	kk_date.config({ locale: 'en' });
	const wrong = [];
	for (const language of COMMON) {
		const format = new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC' });
		for (const year of [1492, 1789]) {
			for (let day = 10; day < 17; day++) {
				const ms = Date.UTC(year, 7, day);
				const text = `${format.format(ms)} ${day}.08.${year}`;
				// (those with a number are read in their own language)
				if (!/\d/.test(format.format(ms)) && read(text) !== `${year}-08-${day}`) {
					wrong.push(`${language}: ${text}: ${read(text)}`);
				}
			}
		}
	}
	expect(wrong).toEqual([]);
});
