const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { common_languages } = require('../constants');

// A notation that is read with the English name of a month is read with the names of the other languages: "14:30, 23 August 2024" and "14:30, 23
// Ağustos 2024", "2024-Aug-23" and "2024-Ağu-23". Names that start like the English ones always were, so that a text was read in some months of a
// language and refused in the others: "Januar-2026", but not "März-2026". The names are those of Intl, the dates those the texts are made of.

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

const partOf = (language, options, type, date) => {
	const format = new Intl.DateTimeFormat(language, { calendar: 'gregory', numberingSystem: 'latn', timeZone: 'UTC', ...options });
	return format.formatToParts(date).find((part) => part.type === type).value;
};

// The names of the months in a date and those of the weekday of the 17th of each month
const namesOf = (language, style) =>
	Array.from({ length: 12 }, (_, month) => {
		const date = Date.UTC(YEAR, month, 17);
		return {
			month: partOf(language, { day: 'numeric', month: style, year: 'numeric' }, 'month', date),
			weekday: partOf(language, { weekday: 'long' }, 'weekday', date),
		};
	});

const COMMON = common_languages.filter((language) => Intl.DateTimeFormat.supportedLocalesOf([language]).length > 0);
// (Chinese and Japanese have numbers, and so have the short dates of some others)
const LONG = COMMON.map((language) => [language, namesOf(language, 'long')]).filter(([, names]) => names.every(({ month }) => /\p{L}/u.test(month)));
const SHORT = COMMON.map((language) => [language, namesOf(language, 'short')]).filter(([, names]) =>
	names.every(({ month }) => /\p{L}/u.test(month)),
);

// {M}: the month, {W}: the weekday, {Y}: the year, {y}: two digits of it, {T}: 09:05
const NOTATIONS = [
	// a remark
	'17 {M} {Y} ({W})',
	'({W}) 17 {M} {Y}',
	'17 {M} ({W}) {Y}',
	'17 {M} {Y} (note)',
	'17 {M} {Y}({W})',
	'{M} {Y} (note)',
	// the time in front
	'{T}, 17 {M} {Y}',
	'{T} 17 {M} {Y}',
	'{T}:00.000, 17 {M} {Y}',
	'{T}, {M} 17, {Y}',
	'{T} AM, 17 {M} {Y}',
	'{T} UTC, 17 {M} {Y}',
	'{T}, {W}, 17 {M} {Y}',
	'{T}, 17 {M} {Y} ({W})',
	'{T} {M} 17, {Y} ({W})',
	'{T} ({W}) 17 {M} {Y}',
	'({W}) 17 {M} {Y} {T}',
	// hyphens, slashes, nothing
	'17-{M}-{Y}',
	'17-{M}-{y}',
	'{Y}-{M}-17',
	'{M}-17-{Y}',
	'{M}-{Y}',
	'{Y}-{M}',
	'17/{M}/{Y}',
	'17/{M}/{y}',
	'{Y}/{M}/17',
	'{M}/17/{Y}',
	'{M}/{Y}',
	'17{M}{Y}',
	'17{M}{y}',
	'17 {M}{Y}',
	'17{M} {Y}',
	// with a time
	'{Y}-{M}-17 {T}',
	'{T}, {Y}-{M}-17',
	'17{M}{Y} {T}',
	'17/{M}/{Y}:{T}:00 +0000',
	'{W} {M} 17 {T}:00 {Y}',
];
// ("17tháng 82026" could be anything, and "금요일 8월 17 09:05:00 2026" is no way to write a name with a number)
const isPossible = (notation, { month }) => !(/\d\{M\}|\{M\}\{Y\}|\{M\}\{y\}|^\{W\} \{M\}/.test(notation) && /\d/.test(month));
const WITHOUT_YEAR = ['17-{M}', '17 {M} (note)', '17 {M} ({W})', '{T}, 17 {M}', '{T}, {M} 17'];

const textOf = (notation, { month, weekday }) =>
	notation.replace('{M}', month).replace('{W}', weekday).replace('{Y}', YEAR).replace('{y}', String(YEAR).slice(2)).replace('{T}', '09:05');
const dateOf = (notation, month) => Date.UTC(YEAR, month, notation.includes('17') ? 17 : 1, ...(notation.includes('{T}') ? [9, 5] : []));

/**
 * Reads the notations with all names.
 *
 * @returns {{wrong: string[], refused: Set<string>, count: number}} wrong: texts read as another date; refused: "language notation" when one of its
 * twelve months is
 */
function readAll(languages, notations, locale) {
	const wrong = [];
	const refused = new Set();
	let count = 0;
	for (const [language, names] of languages) {
		kk_date.config({ locale: locale ?? language });
		for (const notation of notations.filter((each) => isPossible(each, names[0]))) {
			names.forEach((name, month) => {
				const text = textOf(notation, name);
				const result = read(text);
				count++;
				if (result === INVALID) {
					refused.add(`${language} ${notation}`);
				} else if (result !== new Date(dateOf(notation, month)).toISOString()) {
					wrong.push(`${language} ${text}: ${result}`);
				}
			});
		}
	}
	return { wrong, refused, count };
}

describe('each notation, all months of a language', () => {
	test('in the global language, long names', () => {
		const notations = [...NOTATIONS, ...WITHOUT_YEAR];
		// (each language has one half of the notations, each notation one half of the languages)
		const halves = [0, 1].map((half) =>
			readAll(
				LONG.filter((_, index) => index % 2 === half),
				notations.filter((_, index) => index % 2 === half),
			),
		);
		expect(halves.flatMap(({ wrong }) => wrong)).toEqual([]);
		expect(halves.flatMap(({ refused }) => [...refused])).toEqual([]);
		expect(LONG.length).toBeGreaterThan(70);
		expect(halves[0].count + halves[1].count).toBeGreaterThan(15000);
	});

	test('in the global language, short names', () => {
		const notations = NOTATIONS.filter((_, index) => index % 3 === 1);
		const { wrong, refused, count } = readAll(SHORT, notations);
		expect(wrong).toEqual([]);
		expect([...refused]).toEqual([]);
		expect(count).toBeGreaterThan(8000);
	});

	// Not read are names that are an everyday word of up to three letters elsewhere ("Du", "Uti", "Mac"), or another month in a second language (the
	// listopad of Croatian is that of Polish)
	test('in another language: all but five of them', () => {
		const EXCEPTIONS = ['bm', 'br', 'hr', 'ms', 'pl'];
		const { wrong, refused, count } = readAll(
			LONG.filter(([language]) => !EXCEPTIONS.includes(language)),
			NOTATIONS.filter((notation, index) => index % 2 === 0 && notation !== '{T}, {W}, 17 {M} {Y}'),
			'en',
		);
		expect(wrong).toEqual([]);
		expect([...refused]).toEqual([]);
		expect(count).toBeGreaterThan(12000);
	});
});

describe('one by one', () => {
	test.each([
		['tr', '23 Ağustos 2024 (Cuma)', iso(2024, 7, 23)],
		['tr', '1 Ocak 2024 (resmi tatil)', iso(2024, 0, 1)],
		['tr', '14:30, 23 Ağustos 2024', iso(2024, 7, 23, 14, 30)],
		['tr', '14:30 23 Ağustos 2024', iso(2024, 7, 23, 14, 30)],
		['tr', '14:30 Cuma, 23 Ağustos 2024', iso(2024, 7, 23, 14, 30)],
		['tr', '2:30 PM, 23 Ağustos 2024', iso(2024, 7, 23, 14, 30)],
		['tr', '10:30 +03:00, 23 Ağustos 2024', iso(2024, 7, 23, 7, 30)],
		['tr', '10:30 (UTC+3) 23 Ağustos 2024', iso(2024, 7, 23, 7, 30)],
		['tr', '10:30, 23 Ağustos', iso(YEAR, 7, 23, 10, 30)],
		['tr', 'Ağu-2024', iso(2024, 7, 1)],
		['tr', '2024-Ağu-23', iso(2024, 7, 23)],
		['tr', '23Ağu2024', iso(2024, 7, 23)],
		['tr', '17-Oca', iso(YEAR, 0, 17)],
		['tr', '23/Ağu/2024:10:30:00 +0300', iso(2024, 7, 23, 7, 30)],
		['de', '2024-Dez-17', iso(2024, 11, 17)],
		['de', '17-Dez-26', iso(YEAR, 11, 17)],
		['de', 'März-2026', iso(YEAR, 2, 1)],
		['de', '10:30, 17. März 2026', iso(YEAR, 2, 17, 10, 30)],
		['fr', '1er août 2024 (jeudi)', iso(2024, 7, 1)],
		['fr', '10:30, 1er août 2024', iso(2024, 7, 1, 10, 30)],
		['fr', '2024-févr.-05', iso(2024, 1, 5)],
		['es', '23 de agosto de 2024 (viernes)', iso(2024, 7, 23)],
		['es', '10:30, 23 de agosto de 2024 (viernes)', iso(2024, 7, 23, 10, 30)],
		['es', '10:30:15.5, viernes, 23 de agosto de 2024', iso(2024, 7, 23, 10, 30, 15, 500)],
		['ru', '23 августа 2024 г. (пятница)', iso(2024, 7, 23)],
		['hu', '2024. augusztus 23. (péntek)', iso(2024, 7, 23)],
		['cs', '23. srpna 2024 (pátek)', iso(2024, 7, 23)],
		['ar', '٢٣ أغسطس ٢٠٢٤ (الجمعة)', iso(2024, 7, 23)],
		['ja', '2024年8月23日 (メモ)', iso(2024, 7, 23)],
		['vi', '2024-tháng 10-05', iso(2024, 9, 5)],
		['vi', '23 tháng 8, 2024 (Thứ Sáu)', iso(2024, 7, 23)],
		['th', '2024-ส.ค.-23', iso(2024, 7, 23)],
	])('%s: "%s"', (locale, text, expected) => {
		kk_date.config({ locale });
		expect([read(text), read(text, { strict: true })]).toEqual([expected, expected]);
	});

	test('a day that a month does not have, and the names of two languages at once', () => {
		kk_date.config({ locale: 'tr' });
		expect([read('2024-Şub-30'), read('2024-Şub-30', { strict: true })]).toEqual([INVALID, INVALID]);
		expect(read('2024-Şub-29')).toBe(iso(2024, 1, 29));
		expect(read('2024-August-23 (Cuma)')).toBe(iso(2024, 7, 23));
	});

	test('the weekday is compared, wherever it is not between parentheses', () => {
		kk_date.config({ locale: 'tr' });
		for (const text of ['Pazartesi, 23-Ağu-2024', '14:30 Pazartesi, 23 Ağustos 2024', 'Pzt Ağu 23 14:30:00 2024']) {
			expect([text, read(text) === INVALID, read(text, { strict: true })]).toEqual([text, false, INVALID]);
		}
	});
});

describe('what is no date', () => {
	const expectInvalid = (locale, texts) => {
		kk_date.config({ locale });
		expect(texts.map((text) => [text, read(text)])).toEqual(texts.map((text) => [text, INVALID]));
	};

	test('a remark that is the missing part', () => {
		expectInvalid('tr', [
			'10 Ağustos (1955)',
			'10 Ağustos 10:30 (1955)', // (was in the current year, though "10 August 10:30 (1955)" was not)
			"10 Ağustos ('55)",
			'Ağustos 2024 (15)',
			'23 Ağustos 2024 (10:30)',
			'23 Ağustos 2024 2:30 (PM)',
			'2024 (Ağustos)',
		]);
		expectInvalid('es', ['10 de agosto (1955)', '10 de agosto 10:30 (1955)']);
		expectInvalid('vi', ['23 tháng 8 (2024)', '23 tháng 8 10:30 (2024)']);
	});

	test('a time in front with another word, which belongs to it', () => {
		// ("ÖS" and "SA" are PM in Turkish and AM in Vietnamese: such a text must not be half past two in the morning, or half past twelve. With other
		// letters than those of English, they are read in every language: see part-of-the-day-behind-a-time.test.js)
		expectInvalid('tr', ['14:30 ÖS, 23 Ağustos 2024', '10:30 CEST, 23 Ağustos 2024', '10:30-12:00, 23 Ağustos 2024', '10:30 11:30, 23 Ağustos 2024']);
		expectInvalid('en', ['12:30 SA, 23 Ağustos 2024', '14:30 م، 23 أغسطس 2024', '3:2 5 Ağustos 2024']);
		expect([read('2:30 ÖS, 23 Ağustos 2024'), read('2:30 م، 23 أغسطس 2024')]).toEqual(Array(2).fill(iso(2024, 7, 23, 14, 30)));
		expect(read('12:30 SA, 23 thg 8, 2024')).toBe(iso(2024, 7, 23, 0, 30));
		expectInvalid('vi', ['12:30, 23 August 2024 SA', '12:30 23 Ağustos 2024 SA', '2:30, 23 August 2024 CH']);
		expect([read('12:30 SA, 23 thg 8, 2024'), read('23 thg 8, 2024 12:30 SA')]).toEqual([iso(2024, 7, 23, 0, 30), iso(2024, 7, 23, 0, 30)]);
	});

	test('two days, two months, another word', () => {
		expectInvalid('tr', [
			'5-10 Kasım 2024',
			'5-10-Kasım-2024',
			'5 Ekim-7 Kasım 2024',
			'Ekim-Kasım 2024',
			'Ekim/Kasım-2024',
			'A-5-Kasım-2024',
			'5-Kasım-2024-B',
			'No-12-Kas-2024',
			'Kasım-2024-No5',
			'2024-Kas-5-12',
			'5-Kasım-1200',
			'2024-Kasım-32',
			'(Cuma) 23 Ağustos 2024 Meydanı',
			'Calle 2-Abril-2024',
		]);
	});

	// The number of a product or an order can have the short name of a month of any language. ("MAR-2024", "APR-2024" are English)
	test('short names of other languages', () => {
		const CODES = ['AGO', 'AVG', 'CZE', 'DIC', 'DIS', 'DEZ', 'ENE', 'GEN', 'GIU', 'HAZ', 'KAM', 'KAS', 'KWI', 'LIS', 'LUG', 'MAC', 'MAG', 'NIS'];
		CODES.push('OCA', 'OTT', 'OUT', 'SET', 'SIE', 'STY', 'TEM', 'WRZ', 'ZNI');
		const notations = ['{M}-2024', '2024-{M}', '2024-{M}-05', '{M}/2024', '5{M}2024', '{M}5', '5{M}24', '{M}-05', '5-{M}'];
		expectInvalid(
			'en',
			CODES.flatMap((code) => notations.map((notation) => notation.replace('{M}', code))),
		);
	});

	test('a name without a year that is none of the global language', () => {
		expectInvalid('en', ['17-Ocak', 'Kasım-23', '17-März', 'Août-5', '12月25', '10:30, Kasım 5']);
		expectInvalid('tr', ['17-März', 'Août-5']);
	});

	test('a name that is another month in a second language', () => {
		expectInvalid('en', ['2024-listopada-15', 'listopad-2024', '15listopada2024']);
		const readIn = (locale) => {
			kk_date.config({ locale });
			return read('2024-listopada-15');
		};
		expect([readIn('hr'), readIn('pl')]).toEqual([iso(2024, 9, 15), iso(2024, 10, 15)]);
	});

	// "112月2025" is the 11th of February, as format('DDMMMYYYY') prints it, or the 1st of December
	test('a digit of the name next to one of the date', () => {
		expectInvalid('ja', ['112月2025', '1212月2025', '1 12月2025年1', '2025-112月']);
		expectInvalid('vi', ['17tháng 82026', '2026-tháng 817', '1tháng 122026']);
		// (Friday is "Thứ 6", and not the 6th)
		expectInvalid('vi', ['Thứ 6 tháng 8-2024', 'Thứ 6 Tháng 8-2024 17:30', 'Thứ 6 2024-tháng 8', 'T6 Tháng 8/2024']);
		kk_date.config({ locale: 'ja' });
		expect([read('2025-12月-01'), read('2025/2月/11')]).toEqual([iso(2025, 11, 1), iso(2025, 1, 11)]);
	});

	// (strftime("%c") has the year behind the time. 5.2.0 read these, as it skipped "Tháng")
	test('the year behind the time, and a month with a number', () => {
		for (const locale of ['vi', 'en']) {
			kk_date.config({ locale });
			expect([
				read('Tháng 5 24 05:30:15 1998'),
				read('CN Tháng 5 24 05:30:15 1998'),
				read('tháng 12 9 10:30 UTC 2024'),
				read('Ağu 23 10:30:00 2024'),
			]).toEqual([iso(1998, 4, 24, 5, 30, 15), iso(1998, 4, 24, 5, 30, 15), iso(2024, 11, 9, 10, 30), iso(2024, 7, 23, 10, 30)]);
		}
		// two numbers behind another name can be anything
		expectInvalid('en', ['Room 5 24 05:30:15 1998', 'M5 24 10:30 2024', 'Tháng 5 32 10:30 2024']);
		expectInvalid('vi', ['Thứ 6 12 05 10:30 1998', 'T6 12 05 10:30 1998', 'Tháng 2 5 24 10:30 2024']);
	});

	// "Jan" is June in Sesotho, "May" November in Basaa: the English names say nothing there
	test('a language in which an English name is another month', () => {
		for (const [language, month] of [
			['st', 5],
			['bas', 4],
			['dua', 4],
		].filter(([code]) => Intl.DateTimeFormat.supportedLocalesOf([code]).length > 0)) {
			kk_date.config({ locale: language });
			const name = partOf(language, { month: 'long' }, 'month', Date.UTC(2024, month, 5));
			const wrong = [
				[`2024-${name}-05`, 5],
				[`5${name}2024`, 5],
				[`${name}/2024`, 1],
			].filter(([text, day]) => ![iso(2024, month, day), INVALID].includes(read(text)));
			expect([language, name, wrong]).toEqual([language, name, []]);
		}
	});

	// The date is Chuvash, and only then "IST" is the timezone of India (see timezone-remarks.test.js)
	test('the remark of a language is still understood in a text with a time', () => {
		expectInvalid('en', ['2024, утӑ, 18, 17:15:16 (IST Indian)']);
		expect(read('2024, утӑ, 18, 17:15:16 (note)')).toBe(iso(2024, 6, 18, 17, 15, 16));
	});
});
