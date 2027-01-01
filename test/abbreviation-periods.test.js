const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { iso6391_languages } = require('../constants');

// "janv." and "janv": Intl prints one of the two, and people write both. Every month and weekday of a language has to be treated like the others,
// whichever question is asked: the constructor with and without a format, isValid(), and both in strict mode.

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
const COMMON = Intl.DateTimeFormat.supportedLocalesOf(Object.keys(iso6391_languages));
const HAS_LETTER = /\p{L}/u;
const ONLY_LETTERS = /^[\p{L}\p{M}]+\.?$/u;

const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const read = (...args) => {
	try {
		return new kk_date(...args).format('YYYY-MM-DD');
	} catch {
		return INVALID;
	}
};
const intl = (language, options) => new Intl.DateTimeFormat(language, { ...options, calendar: 'gregory', timeZone: 'UTC' });

/**
 * The spellings of an abbreviation: as Intl prints it, and without its period or with one. "Tháng 1", "10월" and "de març" are no abbreviations a
 * period could be behind.
 */
function spellingsOf(name) {
	if (name.endsWith('.')) {
		return [name, name.slice(0, -1)];
	}
	return ONLY_LETTERS.test(name) ? [name, `${name}.`] : [name];
}

/** The short names of the months of a language, alone and as in a date */
function shortMonths(language) {
	const alone = intl(language, { month: 'short' });
	const inDate = intl(language, { day: 'numeric', month: 'short', year: 'numeric' });
	return Array.from({ length: 12 }, (_, i) => Date.UTC(2024, i, 15)).flatMap((ms) => {
		const names = [alone.format(ms), inDate.formatToParts(ms).find(({ type }) => type === 'month').value];
		return [...new Set(names)].filter((name) => HAS_LETTER.test(name)).map((name) => ({ name, ms }));
	});
}

describe('an abbreviation with and without its period, in its own language', () => {
	test('every month of every language, in all questions', () => {
		const wrong = [];
		let count = 0;
		let withoutPeriod = 0;
		for (const language of LANGUAGES) {
			kk_date.config({ locale: language });
			for (const { name, ms } of shortMonths(language)) {
				for (const spelling of spellingsOf(name)) {
					const text = `15 ${spelling} 2024`;
					const day = isoDay(ms);
					const answers = [
						read(text) === day,
						read(text, 'DD MMM YYYY') === day,
						kk_date.isValid(text, 'DD MMM YYYY'),
						kk_date.isValid(text, 'DD MMM YYYY', true),
						kk_date.isValid(`2024/${spelling}/15`, 'YYYY/MMM/DD', true),
					];
					count++;
					withoutPeriod += name.length > spelling.length ? 1 : 0;
					if (answers.includes(false)) {
						wrong.push(`${language} "${text}": ${answers} ${read(text)}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(5500);
		expect(withoutPeriod).toBeGreaterThan(400);
	});

	test('every weekday of every language: valid for its own day, and for no other', () => {
		const wrong = [];
		let count = 0;
		for (const language of LANGUAGES) {
			kk_date.config({ locale: language });
			const names = intl(language, { weekday: 'short' });
			for (let i = 0; i < 7; i++) {
				const ms = Date.UTC(2024, 7, 18 + i); // 18 August 2024 was a Sunday
				for (const spelling of spellingsOf(names.format(ms))) {
					count++;
					const [day, next] = [isoDay(ms), isoDay(ms + 86400000)];
					const answers = [
						kk_date.isValid(`${day} ${spelling}`, 'YYYY-MM-DD ddd', true),
						!kk_date.isValid(`${next} ${spelling}`, 'YYYY-MM-DD ddd', true),
						kk_date.isValid(spelling, 'ddd', true),
						new Date(`${read(spelling, 'ddd')}T00:00Z`).getUTCDay() === i,
					];
					if (answers.includes(false)) {
						wrong.push(`${language} "${spelling}" ${i}: ${answers}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(3000);
	});

	test('with a weekday, a time, without a year, and in other orders', () => {
		kk_date.config({ locale: 'fr' });
		const rows = [
			['lun 15 avr 2024', '2024-04-15'],
			['lun. 15 avr. 2024', '2024-04-15'],
			['15 avr 2024 10:30', '2024-04-15'],
			['avr 15, 2024', '2024-04-15'],
			['avr 2024', '2024-04-01'],
			['15-avr-2024', '2024-04-15'],
			['15 AVR 2024', '2024-04-15'],
		];
		expect(rows.map(([text]) => [text, read(text), read(text, { strict: true })])).toEqual(rows.map(([text, day]) => [text, day, day]));
		expect(read('mar 15 avr 2024')).toBe('2024-04-15');
		expect(read('mar 15 avr 2024', { strict: true })).toBe(INVALID); // (a Monday)
		expect(read('15 avr').slice(4)).toBe('-04-15');
		kk_date.config({ locale: 'pt' });
		// ("out" is an ordinary word in English, but October in the language that is set)
		expect(['16 out 2026', 'out 16, 2026', '16 de out de 2026'].map((text) => read(text))).toEqual(Array(3).fill('2026-10-16'));
	});
});

describe('an abbreviation of another language than the global one', () => {
	test('with a format, all months of the common languages are read', () => {
		// (names that are another month in a second common language are in disputed-months.test.js, and EST is a timezone, though August in Cornish)
		const DISPUTED = /^(?:lip|lis|srp|est)\.?$/i;
		// and so can some longer ones without their period: a sheet, herbs and a sickle in Russian, a first name, "there" and "mothers"
		const WORDS = ['Gwen', 'груд', 'лип', 'лист', 'мам', 'нар', 'серп', 'там', 'трав'];
		const wrong = [];
		let count = 0;
		for (const language of COMMON) {
			for (const { name, ms } of shortMonths(language).filter(({ name: month }) => !DISPUTED.test(month))) {
				for (const spelling of spellingsOf(name)) {
					const text = `15 ${spelling} 2024`;
					count++;
					if (read(text, 'DD MMM YYYY') !== isoDay(ms) || !kk_date.isValid(text, 'DD MMM YYYY', true)) {
						wrong.push(`${language} "${text}": ${read(text, 'DD MMM YYYY')}`);
					}
					// Without a format, up to three Latin letters can be any word: they are only read as the language prints them
					const isShort = /^[a-z]{1,3}\.?$/i.test(spelling) || WORDS.includes(spelling);
					const free = read(text);
					if (free !== isoDay(ms) && !(isShort && spelling !== name && free === INVALID)) {
						wrong.push(`${language} "${text}" without a format: ${free}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(1800);
	});

	test('everyday words and abbreviations are no months', () => {
		const TEXTS = [
			'16 out 2024',
			'16 avr 2024',
			'mag. 2024',
			'5 mag. 2024',
			'dis. 2024',
			'5 no. 2024',
			'5 est. 2024',
			'5 am. 2024',
			'3 out',
			'vol. 2024',
		];
		expect(TEXTS.map((text) => read(text))).toEqual(TEXTS.map(() => INVALID));
	});
});

test('a period belongs to an abbreviation, not to a whole name, and only behind it', () => {
	kk_date.config({ locale: 'fr' });
	// (a text may have one all the same, but the form of MMMM and dddd is without)
	expect(read('15 janvier. 2024')).toBe('2024-01-15');
	expect(read('15 janvier. 2024', 'DD MMMM YYYY')).toBe('2024-01-15');
	expect(kk_date.isValid('15 janvier. 2024', 'DD MMMM YYYY')).toBe(true);
	expect(kk_date.isValid('15 janvier. 2024', 'DD MMMM YYYY', true)).toBe(false);
	expect(kk_date.isValid('lundi.', 'dddd', true)).toBe(false);
	expect(kk_date.isValid('15 janv 2024', 'DD MMMM YYYY', true)).toBe(false);
	for (const text of ['15 jan.v 2024', '15 .janv 2024', '15 janv.. 2024', '15 jan 2024 janv']) {
		expect([text, kk_date.isValid(text, 'DD MMM YYYY', true)]).toEqual([text, false]);
	}
});

// Devanagari has a sign of its own for the period of an abbreviation (U+0970), and Hebrew the geresh
test('the signs other scripts have instead of a period', () => {
	kk_date.config({ locale: 'hi' });
	for (const text of ['15 जन॰ 2024', '15 जन. 2024', '15 जन 2024']) {
		expect([text, read(text), read(text, 'DD MMM YYYY'), kk_date.isValid(text, 'DD MMM YYYY', true)]).toEqual([
			text,
			'2024-01-15',
			'2024-01-15',
			true,
		]);
	}
	expect(read('जन॰ 15, 2024')).toBe('2024-01-15');
	kk_date.config({ locale: 'he' });
	for (const text of ['15 ינו׳ 2024', "15 ינו' 2024", '15 ינו 2024']) {
		expect([text, read(text), read(text, 'DD MMM YYYY'), kk_date.isValid(text, 'DD MMM YYYY', true)]).toEqual([
			text,
			'2024-01-15',
			'2024-01-15',
			true,
		]);
	}
});
