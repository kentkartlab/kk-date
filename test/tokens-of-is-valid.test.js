const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { TOKENS, NAME_TOKENS, ORDINAL_TOKENS, SUFFIXES, ordinal, write } = require('./helpers/strict-model');

// Each token of isValid() by itself: every text it takes, with every number and every suffix, and what it means. For the usual tokens (D, HH) all this
// was tested, but nobody would have noticed if Mo, DDDo, wo or Wo had lost their meaning, or kk the hours from 10 on.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
beforeEach(() => kk_date.config({ timezone: 'UTC', locale: 'en', weekStartDay: 0 }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', weekStartDay: 0 }));

const isStrict = (text, template) => kk_date.isValid(text, template, true);
const pad = (number, digits) => String(number).padStart(digits, '0');
const numbers = (first, last, digits = 1) => Array.from({ length: last - first + 1 }, (_, i) => pad(first + i, digits));

describe('the numbers of a token', () => {
	// token: the first and the last number, with how many digits. The third one is what the default mode takes instead
	const NUMBERS = {
		YYYY: [1700, 2199, [0, 9999]],
		YY: [0, 99],
		gggg: [0, 9999],
		gg: [0, 99],
		GGGG: [0, 9999],
		GG: [0, 99],
		Q: [1, 4],
		M: [1, 12],
		MM: [1, 12],
		D: [1, 31],
		DD: [1, 31],
		DDD: [1, 366],
		DDDD: [1, 366],
		d: [0, 6],
		E: [1, 7],
		e: [0, 6],
		w: [1, 53],
		ww: [1, 53],
		W: [1, 53],
		WW: [1, 53],
		H: [0, 24, [0, 29]],
		HH: [0, 24, [0, 29]],
		h: [1, 12],
		hh: [1, 12],
		k: [1, 24],
		kk: [1, 24],
		m: [0, 59],
		mm: [0, 59],
		s: [0, 59],
		ss: [0, 59],
		S: [0, 9],
		SS: [0, 99],
		SSS: [0, 999],
		SSSS: [0, 9999],
	};
	const DIGITS = { DDDD: 3, YYYY: 4, gggg: 4, GGGG: 4, SSS: 3, SSSS: 4 };
	const digitsOf = (token) => DIGITS[token] ?? (/^(..)$/.test(token) ? 2 : 1);
	// docs/API-REFERENCE.md: by default, these also take a zero in front
	const TAKES_ZERO = ['M', 'D', 'H', 'h', 'm', 's'];
	const TEXTS = [1, 2, 3, 4].flatMap((digits) => numbers(0, 10 ** digits - 1, digits));

	test.each(Object.keys(NUMBERS))('%s: of all numbers up to 9999, with and without zeros in front, those and no others', (token) => {
		const [first, last, byDefault = [first, last]] = NUMBERS[token];
		const strict = new Set(numbers(first, last, digitsOf(token)));
		const loose = new Set(numbers(...byDefault, digitsOf(token)));
		if (TAKES_ZERO.includes(token)) {
			for (const number of numbers(...byDefault, 2)) {
				loose.add(number);
			}
		}
		expect(TEXTS).toHaveLength(11110);
		// (with [] behind it: some are predefined formats, which are in format-in-three-ways.test.js)
		expect(TEXTS.filter((text) => isStrict(text, `${token}[]`))).toEqual(TEXTS.filter((text) => strict.has(text)));
		expect(TEXTS.filter((text) => kk_date.isValid(text, `${token}[]`))).toEqual(TEXTS.filter((text) => loose.has(text)));
	});

	test('a fraction of a second has as many digits as its token', () => {
		for (let digits = 1; digits <= 9; digits++) {
			const valid = numbers(1, 12)
				.map((length) => '7'.repeat(length))
				.filter((text) => isStrict(`0.${text}`, `s.${'S'.repeat(digits)}`));
			expect(valid).toEqual(['7'.repeat(digits)]);
		}
	});

	// (Date ends 100,000,000 days before and after 1970)
	test('X and x: up to the ends of Date, X with up to three digits behind the point', () => {
		for (const [token, last, next] of [
			['X', '8640000000000', '8640000000001'],
			['x', '8640000000000000', '8640000000000001'],
		]) {
			for (const sign of ['', '+', '-']) {
				expect([token, sign, isStrict(sign + last, token), isStrict(sign + next, token)]).toEqual([token, sign, true, false]);
				expect([token, sign, kk_date.isValid(sign + next, token)]).toEqual([token, sign, true]);
			}
		}
		const points = ['1.5', '1.55', '1.555', '1.5555', '1.', '.5'];
		expect(points.map((text) => [isStrict(text, 'X'), isStrict(text, 'x')])).toEqual(points.map((_, i) => [i < 3, false]));
	});

	// "PM", "pm", "p.m.", "P": of all texts of up to four characters those moment takes
	test.each(['A', 'a'])('%s: AM and PM in every spelling', (token) => {
		const texts = [''];
		for (let i = 0; texts[i].length < 4; i++) {
			texts.push(...[...'aApPmM.x'].map((character) => texts[i] + character));
		}
		const expected = texts.filter((text) => moment(`10 ${text}`, `h ${token}`, true).isValid());
		expect(texts).toHaveLength(1 + 8 + 8 ** 2 + 8 ** 3 + 8 ** 4);
		expect(expected).toEqual(expect.arrayContaining(['AM', 'pm', 'p.m.', 'P']));
		expect(texts.filter((text) => isStrict(`10 ${text}`, `h ${token}`))).toEqual(expected);
		expect(texts.filter((text) => kk_date.isValid(`10 ${text}`, `h ${token}`))).toEqual(expected);
	});

	// (all offsets are in strict-fields.test.js, the names of timezones in divisions.test.js)
	test('no token is missing here', () => {
		const others = ['A', 'a', 'Z', 'ZZ', 'z', 'zz', 'zzz', 'X', 'x'];
		const fractions = TOKENS.filter((token) => /^S{5,}$/.test(token));
		expect([...Object.keys(NUMBERS), ...ORDINAL_TOKENS, ...NAME_TOKENS, ...others, ...fractions].sort()).toEqual([...TOKENS].sort());
	});
});

// docs/API-REFERENCE.md: Do needs its suffix and takes no zero in front. The other six can be without it, and Mo also takes a zero
describe('ordinals', () => {
	const NUMBERS = { Mo: [1, 12], Qo: [1, 4], Do: [1, 31], DDDo: [1, 366], do: [0, 6], wo: [1, 53], Wo: [1, 53] };
	const TAKES_ZERO = { strict: ['Mo'], default: ['Mo', 'Do'] };

	test.each(Object.keys(NUMBERS))('%s: every number with every suffix', (token) => {
		const [first, last] = NUMBERS[token];
		const wrong = [];
		let valid = 0;
		for (let number = 0; number <= 400; number++) {
			for (const digits of new Set([String(number), pad(number, 2), `0${number}`])) {
				for (const suffix of ['', ...SUFFIXES, 'x', 'thth', ' th', 't', '-', '..']) {
					const isNumber = number >= first && number <= last;
					const isSuffix = SUFFIXES.includes(suffix);
					const hasZero = digits !== String(number);
					const isTwo = digits.length === 2;
					for (const [mode, takesNone] of [
						['strict', token !== 'Do'],
						['default', true],
					]) {
						const expected = isNumber && (isSuffix || (suffix === '' && takesNone)) && (!hasZero || (isTwo && TAKES_ZERO[mode].includes(token)));
						valid += expected ? 1 : 0;
						if (kk_date.isValid(digits + suffix, token, mode === 'strict') !== expected) {
							wrong.push(`${digits}${suffix} (${mode}) is not ${expected}`);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(valid).toBeGreaterThan((last - first) * SUFFIXES.length * 2);
	});

	// 11th to 13th, 111th to 113th
	test('the ones format() writes are those of English, and valid', () => {
		const written = { Mo: new Set(), Qo: new Set(), Do: new Set(), DDDo: new Set(), do: new Set(), wo: new Set(), Wo: new Set() };
		for (let ms = Date.UTC(2020, 0, 1); ms < Date.UTC(2029, 0, 1); ms += 86400000) {
			const date = new kk_date(ms);
			for (const token of ORDINAL_TOKENS) {
				written[token].add(date.format(token));
			}
		}
		for (const token of ORDINAL_TOKENS) {
			const [first, last] = NUMBERS[token];
			const expected = numbers(first, last).map((number) => ordinal(Number(number)));
			expect([token, [...written[token]].sort()]).toEqual([token, [...expected].sort()]);
			expect([token, expected.filter((text) => !isStrict(text, token))]).toEqual([token, []]);
		}
	});
});

// A token of a field counts like every other one of it: what it says is compared with the rest of the text
describe('what a token means', () => {
	const DAY = 86400000;
	const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
	const isLeap = (year) => daysInMonth(year, 2) === 29;
	/** The start of the week 1 of a year, which is the one with this day of January. */
	const weekOne = (year, day, weekStartDay) => {
		const date = new Date(Date.UTC(year, 0, day));
		return date.getTime() - ((date.getUTCDay() - weekStartDay + 7) % 7) * DAY;
	};
	const weeksInYear = (year, day, weekStartDay) => (weekOne(year + 1, day, weekStartDay) - weekOne(year, day, weekStartDay)) / (7 * DAY);

	/** Asks about the texts of these fields: the tokens in this order, with a space between them. */
	const check = (tokens, fields, expected, wrong) => {
		const text = tokens.map((token) => write(token, fields)).join(' ');
		if (isStrict(text, tokens.join(' ')) !== expected) {
			wrong.push(`${text} (${tokens.join(' ')}) is not ${expected}`);
		}
		return expected ? 1 : 0;
	};

	test.each(['M', 'MM', 'Mo', 'MMM', 'MMMM'])('%s: a month, which has its days', (month) => {
		const wrong = [];
		let valid = 0;
		for (const day of ['D', 'DD', 'Do']) {
			for (const [years, year] of [
				[[1900, 2000, 2023, 2024, 2100], 'YYYY'],
				[[2000, 2023, 2024], 'YY'],
			]) {
				for (const fields of years.flatMap((y) => numbers(1, 12).flatMap((m) => [28, 29, 30, 31].map((d) => ({ year: y, month: +m, day: d }))))) {
					const isDay = fields.day <= daysInMonth(fields.year, fields.month);
					valid += check([day, month, year], fields, isDay, wrong);
					check([year, month, day], fields, isDay, wrong);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(valid).toBe(3 * (4 * 41 + 4 * 42)); // (a year has 41 days from the 28th of a month on, a leap year 42)
	});

	test.each(['DDD', 'DDDD', 'DDDo'])('%s: a day of the year, which has 366 of them when it is a leap year', (dayOfYear) => {
		const wrong = [];
		let valid = 0;
		for (let year = 1969; year <= 2068; year++) {
			for (const token of ['YYYY', 'YY']) {
				check([token, dayOfYear], { year, dayOfYear: 365 }, true, wrong);
				valid += check([token, dayOfYear], { year, dayOfYear: 366 }, isLeap(year), wrong);
				check([dayOfYear, token], { year, dayOfYear: 366 }, isLeap(year), wrong);
			}
		}
		expect(wrong).toEqual([]);
		expect(valid).toBe(2 * 25);
	});

	test.each(['d', 'do', 'E', 'e', 'dddd', 'ddd', 'dd'])('%s: a weekday, which is that of the date', (token) => {
		const wrong = [];
		let valid = 0;
		for (let weekStartDay = 0; weekStartDay < 7; weekStartDay++) {
			kk_date.config({ weekStartDay });
			for (let day = 18; day < 25; day++) {
				for (let weekday = 0; weekday < 7; weekday++) {
					// (18 August 2024 was a Sunday)
					const fields = { year: 2024, month: 8, day, weekday, weekStartDay };
					valid += check(['YYYY', 'MM', 'DD', token], fields, day - 18 === weekday, wrong);
					check([token, 'D', 'MMMM', 'YY'], fields, day - 18 === weekday, wrong);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(valid).toBe(7 * 7);
	});

	const WEEKS = [
		...['w', 'ww', 'wo'].map((token) => [token, ['gggg', 'gg'], 'week', 1]),
		...['W', 'WW', 'Wo'].map((token) => [token, ['GGGG', 'GG'], 'isoWeek', 4]),
	];
	test.each(WEEKS)('%s: a week, of which only some years have the 53rd', (token, weekYears, field, day) => {
		const wrong = [];
		let valid = 0;
		for (let weekStartDay = 0; weekStartDay < 7; weekStartDay++) {
			kk_date.config({ weekStartDay });
			for (let year = 1969; year <= 2068; year++) {
				const has53 = weeksInYear(year, day, day === 4 ? 1 : weekStartDay) === 53;
				for (const yearToken of [...weekYears, 'YYYY', 'YY']) {
					check([yearToken, token], { year, [field]: { year, week: 52 } }, true, wrong);
					valid += check([yearToken, token], { year, [field]: { year, week: 53 } }, has53, wrong);
					check([token, yearToken], { year, [field]: { year, week: 53 } }, has53, wrong);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(valid).toBeGreaterThan(7 * 4 * 15);
	});

	// 1 to 3 January 2021 are in week 53 of 2020: without its week-year, that week needs a text that can be one of these days
	test.each([
		['Q', { quarter: 1 }, { quarter: 2 }],
		['Qo', { quarter: 1 }, { quarter: 4 }],
		['M', { month: 1 }, { month: 2 }],
		['MM', { month: 1 }, { month: 12 }],
		['Mo', { month: 1 }, { month: 2 }],
		['MMM', { month: 1 }, { month: 2 }],
		['MMMM', { month: 1 }, { month: 12 }],
		['DDD', { dayOfYear: 3 }, { dayOfYear: 4 }],
		['DDDD', { dayOfYear: 1 }, { dayOfYear: 365 }],
		['DDDo', { dayOfYear: 3 }, { dayOfYear: 4 }],
		['D', { day: 3 }, { day: 4 }],
		['DD', { day: 1 }, { day: 31 }],
		['Do', { day: 3 }, { day: 4 }],
	])('%s: says whether week 53 can be that of the year before', (token, right, other) => {
		const wrong = [];
		for (const week of ['W', 'WW', 'Wo']) {
			for (const [year, isAfter53] of [
				[2021, true],
				[2022, false], // (2021 has 52 weeks, too)
			]) {
				const fields = { year, isoWeek: { week: 53 } };
				check(['YYYY', token, week], { ...fields, ...right }, isAfter53, wrong);
				check(['YYYY', token, week], { ...fields, ...other }, false, wrong);
				check(['YYYY', token, week], { ...fields, ...other, isoWeek: { week: 52 } }, true, wrong);
			}
		}
		expect(wrong).toEqual([]);
	});

	const FRACTIONS = TOKENS.filter((token) => /^S+$/.test(token));
	test.each(['m', 'mm', 's', 'ss', ...FRACTIONS])('%s: a part of the time that is zero at 24:00', (token) => {
		const wrong = [];
		for (const hour of ['H', 'HH']) {
			for (const [value, isZero] of [
				[0, true],
				[1, false],
				[59, false],
			]) {
				const fields = { minute: value, second: value, fraction: String(value).padEnd(9, String(value)) };
				check([hour, token], { ...fields, hour: 24 }, isZero, wrong);
				check([token, hour], { ...fields, hour: 24 }, isZero, wrong);
				check([hour, token], { ...fields, hour: 23 }, true, wrong);
			}
		}
		expect(wrong).toEqual([]);
	});
});
