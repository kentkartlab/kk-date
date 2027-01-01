const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');

// A letter that is written with one of several characters, as a keyboard has it: the apostrophe of Ukrainian, the comma below of Romanian, the yeh
// of Persian. A name typed with another one than Intl prints is the same name, in every question: the constructor with and without a format,
// isValid(), and both in strict mode.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en' });
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const LETTERS = [...'abcdefghijklmnopqrstuvwxyz'];
const CODES = LETTERS.flatMap((a) => LETTERS.flatMap((b) => [a + b, ...LETTERS.map((c) => a + b + c)]));
const LANGUAGES = [...new Set(Intl.DateTimeFormat.supportedLocalesOf(CODES))];
const HAS_LETTER = /\p{L}/u;
const DAY_MS = 86400000;

const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const read = (...args) => {
	try {
		return new kk_date(...args).format('YYYY-MM-DD');
	} catch (error) {
		return error.message;
	}
};
const intl = (language, options) => new Intl.DateTimeFormat(language, { ...options, calendar: 'gregory', timeZone: 'UTC' });

// What people type instead of a character Intl prints
const APOSTROPHES = ["'", '\u2019', '\u2018', '\u02bc', '\u02bb'];
const REPLACEMENTS = [
	...APOSTROPHES.map((sign) => [/['\u2019\u02bc\u02bb\u05f3]/g, sign]),
	[/[șț]/g, (letter) => (letter === 'ș' ? 'ş' : 'ţ')], // Romanian with the cedilla of older keyboards and code pages
	[/[şţ]/g, (letter) => (letter === 'ş' ? 'ș' : 'ț')],
	[/\u06cc/g, '\u064a'], // Persian yeh and kaf from an Arabic keyboard, and the reverse
	[/\u06cc/g, '\u0649'],
	[/\u064a/g, '\u06cc'],
	[/\u064a$/g, '\u0649'], // the final yeh without its dots, as in Egypt
	[/\u06a9/g, '\u0643'],
	[/\u0643/g, '\u06a9'],
	[/[\u0623\u0625\u0622]/g, '\u0627'], // alef without hamza or madda
	[/\u0629/g, '\u0647'],
	[/(\p{sc=Arabic})(?=\p{sc=Arabic})/gu, '$1\u0640'], // the line that makes a word longer
	[/[\u200c\u200d]/g, ''],
];

/** Every name of a language, with a text and a template it is in, and the day of that text */
function textsOf(language) {
	const texts = [];
	for (const [style, month, weekday] of [
		['long', 'MMMM', 'dddd'],
		['short', 'MMM', 'ddd'],
	]) {
		const alone = intl(language, { month: style });
		const inDate = intl(language, { day: 'numeric', month: style, year: 'numeric' });
		for (let i = 0; i < 12; i++) {
			const ms = Date.UTC(2024, i, 15);
			for (const name of new Set([alone.format(ms), inDate.formatToParts(ms).find(({ type }) => type === 'month').value])) {
				texts.push({ name, ms, textWith: (spelling) => `15 ${spelling} 2024`, format: `DD ${month} YYYY` });
			}
		}
		const names = intl(language, { weekday: style });
		for (let i = 0; i < 7; i++) {
			const ms = Date.UTC(2024, 7, 18 + i);
			texts.push({ name: names.format(ms), ms, textWith: (spelling) => `${isoDay(ms)} ${spelling}`, format: `YYYY-MM-DD ${weekday}` });
		}
	}
	return texts.filter(({ name }) => HAS_LETTER.test(name));
}

test('every name of every language that has such a letter', () => {
	const wrong = [];
	const languages = new Set();
	let count = 0;
	for (const language of LANGUAGES) {
		kk_date.config({ locale: language });
		for (const { name, ms, textWith, format } of textsOf(language)) {
			const others = REPLACEMENTS.map(([characters, letter]) => name.replace(characters, letter)).filter((spelling) => spelling !== name);
			// (also with every mark as a character of its own, as in the names of files of macOS)
			const spellings = new Set(others.length === 0 ? [] : [...others, ...[name, ...others].map((spelling) => spelling.normalize('NFD'))]);
			spellings.delete(name);
			for (const spelling of spellings) {
				const text = textWith(spelling);
				const isMonth = format.startsWith('DD');
				languages.add(language);
				count++;
				const answers = [kk_date.isValid(text, format), kk_date.isValid(text, format, true)];
				if (isMonth) {
					answers.push(...[read(text), read(text, { strict: true }), read(text, format)].map((day) => day === isoDay(ms)));
				} else {
					const other = text.replace(isoDay(ms), isoDay(ms + DAY_MS));
					answers.push(!kk_date.isValid(other, format, true)); // (the wrong day)
					const token = format.split(' ')[1];
					answers.push(kk_date.isValid(spelling, token, true), new Date(`${read(spelling, token)}T00:00Z`).getUTCDay() === new Date(ms).getUTCDay());
				}
				if (answers.includes(false)) {
					wrong.push(`${language} "${text}" for "${name}": ${answers}`);
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(count).toBeGreaterThan(1200);
	expect([...languages]).toEqual(expect.arrayContaining(['ar', 'br', 'ckb', 'fa', 'haw', 'he', 'ml', 'ro', 'si', 'tr', 'uk', 'ur']));
});

test('names as people type them', () => {
	const rows = [
		['uk', "п'ятниця, 23 серпня 2024", 'dddd, DD MMMM YYYY', '2024-08-23'],
		['uk', 'п’ятниця, 23 серпня 2024', 'dddd, DD MMMM YYYY', '2024-08-23'],
		['ro', 'marţi, 20 august 2024', 'dddd, DD MMMM YYYY', '2024-08-20'],
		['ro', 'marți, 20 august 2024'.normalize('NFD'), 'dddd, DD MMMM YYYY', '2024-08-20'],
		['ro', 'sâmbătă, 24 august 2024', 'dddd, DD MMMM YYYY', '2024-08-24'],
		['br', "Merc'her, 21 Eost 2024", 'dddd, DD MMMM YYYY', '2024-08-21'],
		['br', "15 C'hwevrer 2024", 'DD MMMM YYYY', '2024-02-15'],
		['ar', '19 اغسطس 2024', 'DD MMMM YYYY', '2024-08-19'],
		['ar', '19 أغسطس 2024', 'DD MMMM YYYY', '2024-08-19'],
		['ar', '15 ابريل 2024', 'DD MMMM YYYY', '2024-04-15'],
		['fa', '15 ژانويه 2024', 'DD MMMM YYYY', '2024-01-15'],
		['fa', '15 فوريه 2024', 'DD MMMM YYYY', '2024-02-15'],
		['he', "23 אוג' 2024", 'DD MMM YYYY', '2024-08-23'],
		['haw', "15 'Apelila 2024", 'DD MMMM YYYY', '2024-04-15'],
	];
	for (const [locale, text, format, day] of rows) {
		kk_date.config({ locale });
		expect([text, read(text), read(text, { strict: true }), read(text, format), kk_date.isValid(text, format, true)]).toEqual([
			text,
			day,
			day,
			day,
			true,
		]);
	}
});

test('and also when another language is the global one', () => {
	const rows = [
		["п'ятниця, 23 серпня 2024", '2024-08-23'],
		['marţi, 20 august 2024', '2024-08-20'],
		['19 اغسطس 2024', '2024-08-19'],
		['15 ژانويه 2024', '2024-01-15'],
		["15 C'hwevrer 2024", '2024-02-15'],
	];
	expect(rows.map(([text]) => [text, read(text)])).toEqual(rows);
	expect(kk_date.isValid("п'ятниця, 23 серпня 2024", 'dddd, D MMMM YYYY', true)).toBe(true);
	expect(kk_date.isValid("п'ятниця, 22 серпня 2024", 'dddd, D MMMM YYYY', true)).toBe(false); // (a Thursday)
});

// Five days are a number and "شنبه" (Saturday) in Persian: as one word, with U+200C between them, or as two words
test('the weekdays of Persian, in one word or two', () => {
	kk_date.config({ locale: 'fa' });
	const NUMBERS = ['یک', 'دو', 'سه', 'چهار', 'پنج']; // one to five, from Sunday on
	const wrong = [];
	NUMBERS.forEach((number, i) => {
		const [day, next] = [18 + i, 19 + i];
		for (const between of ['', '\u200c', ' ']) {
			const name = `${number}${between}شنبه`;
			const answers = [
				kk_date.isValid(`2024-08-${day} ${name}`, 'YYYY-MM-DD dddd', true),
				!kk_date.isValid(`2024-08-${next} ${name}`, 'YYYY-MM-DD dddd', true),
				!kk_date.isValid(`2024-08-24 ${name}`, 'YYYY-MM-DD dddd', true), // (it is not the Saturday at its end)
				read(`${name}، ${day} اوت 2024`, { strict: true }) === `2024-08-${day}`,
				read(`${name}، ${next} اوت 2024`, { strict: true }) === INVALID,
			];
			if (answers.includes(false)) {
				wrong.push(`${name}: ${answers}`);
			}
		}
	});
	expect(wrong).toEqual([]);
	expect(kk_date.isValid('2024-08-24 شنبه', 'YYYY-MM-DD dddd', true)).toBe(true);
	expect(kk_date.isValid('2024-08-22 شنبه', 'YYYY-MM-DD dddd', true)).toBe(false);
});

// The vowel signs are hardly ever written. "الأوّل" has one, and is a word of a name of two
test('the vowel signs of Arabic', () => {
	kk_date.config({ locale: 'ar-LB' });
	for (const text of ['15 تمّوز 2024', '15 تموز 2024', '15 تَمّوز 2024']) {
		expect([text, read(text), read(text, 'DD MMMM YYYY'), kk_date.isValid(text, 'DD MMMM YYYY', true)]).toEqual([
			text,
			'2024-07-15',
			'2024-07-15',
			true,
		]);
	}
	for (const text of ['15 كانون الأوّل 2024', '15 كانون الاول 2024']) {
		expect([text, read(text), read(text, 'DD MMMM YYYY'), kk_date.isValid(text, 'DD MMMM YYYY', true)]).toEqual([
			text,
			'2024-12-15',
			'2024-12-15',
			true,
		]);
	}
});

// Which characters are the same letter is not for kk-date to say. CLDR orders words by the rules of a language: for these pairs its order
// makes no difference, or only one of accents. (It has none for the apostrophes and for alef with a madda: Unicode takes the latter apart into an
// alef and a sign, and CLDR reads "'" for every apostrophe, see its parseLenients)
describe('the letters are the same for CLDR', () => {
	test.each([
		['ro', 'ş', 'ș'],
		['ro', 'ţ', 'ț'],
		['fa', '\u064a', '\u06cc'],
		['fa', '\u0649', '\u06cc'],
		['ar', '\u064a', '\u06cc'],
		['ar', '\u064a', '\u0649'],
		['fa', '\u0643', '\u06a9'],
		['fa', '\u0629', '\u0647'],
		['ar', '\u0623', '\u0627'],
		['ar', '\u0625', '\u0627'],
		['ar', 'تمّوز', 'تموز'],
		['ar', 'ينـاير', 'يناير'],
		['fa', 'سه\u200cشنبه', 'سهشنبه'],
		['ml', 'ഒക്\u200cടോബർ', 'ഒക്ടോബർ'],
		['uk', '\u2019', "'"],
		['he', '\u05f3', "'"],
	])('%s: %s and %s', (language, one, other) => {
		expect(new Intl.Collator(language, { sensitivity: 'base' }).compare(one, other)).toBe(0);
	});

	test('or for Unicode', () => {
		expect('\u0622'.normalize('NFD')).toBe('\u0627\u0653');
	});
});

test('other letters are not the same', () => {
	const rows = [
		['tr', '15 Agustos 2024', 'DD MMMM YYYY'], // Ağustos
		['tr', '15 Subat 2024', 'DD MMMM YYYY'], // Şubat
		['uk', '15 сiчня 2024', 'DD MMMM YYYY'], // (with a Latin i)
		['fr', '15 fevrier 2024', 'DD MMMM YYYY'],
		['ro', 'sambata, 24 august 2024', 'dddd, DD MMMM YYYY'],
		['uk', 'пятниця, 23 серпня 2024', 'dddd, DD MMMM YYYY'],
		['br', '15 Chwevrer 2024', 'DD MMMM YYYY'],
	];
	for (const [locale, text, format] of rows) {
		kk_date.config({ locale });
		expect([text, kk_date.isValid(text, format, true)]).toEqual([text, false]);
	}
	kk_date.config({ locale: 'en' });
	// (an apostrophe makes no name of a word that is none, also not for the shape of a template)
	expect(['O’Brien 2024', "O'Brien 2024", "Sept' 2024"].map((text) => kk_date.isValid(text, 'MMMM YYYY'))).toEqual([false, false, false]);
	expect(["23 Aug '24", 'Aug ’24'].map((text) => read(text))).toEqual(['2024-08-23', '2024-08-01']); // (that of a year stays one)
});
