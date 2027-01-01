const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { common_languages } = require('../constants');

// "listopada" is October in Croatian and November in Polish. With a weekday, a text says which one it is: by its language, or else by the day it
// is on. It must never be read as the month the weekday contradicts.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';
const DAY_MS = 86400000;

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en' });
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const read = (...args) => {
	try {
		return new kk_date(...args).format('YYYY-MM-DD');
	} catch (error) {
		return error.message;
	}
};
const intl = (language, options) => new Intl.DateTimeFormat(language, { ...options, calendar: 'gregory', timeZone: 'UTC' });
const COMMON = Intl.DateTimeFormat.supportedLocalesOf(common_languages);

/** The names of the months that two common languages have for different ones: name -> language -> month (1-12) */
const DISPUTED = new Map();
for (const language of COMMON) {
	for (const month of ['long', 'short']) {
		const alone = intl(language, { month });
		const inDate = intl(language, { day: 'numeric', month, year: 'numeric' });
		for (let i = 0; i < 12; i++) {
			const ms = Date.UTC(2024, i, 15);
			for (const printed of [alone.format(ms), inDate.formatToParts(ms).find(({ type }) => type === 'month').value]) {
				if (/\p{L}/u.test(printed)) {
					const name = printed.toLowerCase().replace(/\.$/, '');
					DISPUTED.set(name, (DISPUTED.get(name) ?? new Map()).set(language, i + 1));
				}
			}
		}
	}
}
for (const [name, months] of DISPUTED) {
	if (new Set(months.values()).size === 1) {
		DISPUTED.delete(name);
	}
}

/** What the weekdays of a language are called, Sunday first */
const weekdaysOf = (language) =>
	['long', 'short'].flatMap((weekday) => {
		const names = intl(language, { weekday });
		return Array.from({ length: 7 }, (_, i) => ({ day: i, name: names.format(Date.UTC(2024, 7, 18 + i)) }));
	});

// The names kk-date looks closer at are written in its source (DISPUTED_REGEX in src/locale/names.js), as to ask all languages for it takes time
test('there are five of them, in Croatian, Polish and Czech', () => {
	expect([...DISPUTED.keys()].sort()).toEqual(['lip', 'lis', 'listopad', 'listopada', 'srp']);
	expect([...new Set([...DISPUTED.values()].flatMap((months) => [...months.keys()]))].sort()).toEqual(['cs', 'hr', 'pl']);
});

describe('next to a weekday of its language', () => {
	const WAYS = [
		[(weekday, day, month) => `${weekday}, ${day} ${month} 2024`, 'dddd, DD MMMM YYYY'],
		[(weekday, day, month) => `${weekday} ${day} ${month} 2024`, null],
		[(weekday, day, month) => `${day} ${month} 2024 ${weekday}`, 'DD MMMM YYYY dddd'],
		[(weekday, day, month) => `${day} ${month} ${weekday} 2024`, 'DD MMMM dddd YYYY'],
		[(weekday, day, month) => `${weekday}, ${day} ${month} 2024 10:30`, null],
		// a remark
		[(weekday, day, month) => `${day} ${month} 2024 (${weekday})`, null],
		[(weekday, day, month) => `${day} ${month} 2024 10:30 (${weekday})`, null],
		[(weekday, day, month) => `10:30, ${day} ${month} 2024 (${weekday})`, null],
		// (in another order than that of the language, a text with a short name is refused, except in the global language)
		[(weekday, day, month) => `${weekday}, ${month} ${day}, 2024`, null, true],
	];

	/** Every day of the months a name stands for, with the names of its weekday: [language, day, names] */
	function* daysOf(months) {
		for (const [language, month] of months) {
			for (let ms = Date.UTC(2024, month - 1, 1); new Date(ms).getUTCMonth() === month - 1; ms += DAY_MS) {
				const weekdays = weekdaysOf(language).filter(({ day }) => day === new Date(ms).getUTCDay());
				yield [language, isoDay(ms), weekdays.map(({ name }) => name.replace(/\.$/, ''))];
			}
		}
	}

	test.each(['en', 'tr', 'de', 'hr', 'pl', 'cs'])('every day of these months, with %s as the global language', (locale) => {
		kk_date.config({ locale });
		// (with the two letters format('dd') prints in these languages: "po" is Monday in Croatian as well)
		const spellings = (name) => [name.replace(/\.$/, ''), name.slice(0, 2)];
		const namesOf = new Map(
			['cs', 'hr', 'pl', locale].map((language) => [language, new Set(weekdaysOf(language).flatMap(({ name }) => spellings(name)))]),
		);
		const wrong = [];
		let count = 0;
		let refused = 0;
		for (const [name, months] of DISPUTED) {
			for (const [language, day, weekdays] of daysOf(months)) {
				for (const weekday of weekdays) {
					// ("pon" is Monday in Croatian and in Polish: the global language decides when it is one of them, else the day, which can be right in both)
					const isShared = [...months].some(([other, month]) => month !== months.get(language) && namesOf.get(other).has(weekday));
					const isGlobal = (answer) => months.get(locale) === Number(answer.slice(5, 7)) && namesOf.get(locale).has(weekday);
					for (const [write, format, isOtherOrder = false] of WAYS) {
						const text = write(weekday, day.slice(8), name);
						for (const answer of [read(text), ...(format === null ? [] : [read(text, format)])]) {
							count++;
							refused += answer === INVALID ? 1 : 0;
							const canBeRefused = isShared || isOtherOrder;
							if (answer !== day && !(canBeRefused && answer === INVALID) && !(isShared && isGlobal(answer))) {
								wrong.push(`${language} "${text}" ${format}: ${answer}`);
							}
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(7900);
		expect(refused).toBeLessThan(0.1 * count);
	});

	test('in strict mode, and for isValid()', () => {
		for (const [text, day] of [
			['ponedjeljak, 21 listopada 2024', '2024-10-21'],
			['czwartek, 21 listopada 2024', '2024-11-21'],
			['čtvrtek, 21 listopad 2024', '2024-11-21'],
		]) {
			const answers = [
				read(text),
				read(text, { strict: true }),
				read(text, 'dddd, DD MMMM YYYY'),
				read(text, 'dddd, DD MMMM YYYY', { strict: true }),
			];
			expect([text, ...answers]).toEqual([text, day, day, day, day]);
			expect(kk_date.isValid(text, 'dddd, DD MMMM YYYY', true)).toBe(true);
			expect(kk_date.isValid(text, 'dddd, D MMMM YYYY', true)).toBe(true); // (a template of one's own)
		}
		// the wrong weekday in either language
		for (const text of ['utorak, 21 listopada 2024', 'piątek, 21 listopada 2024']) {
			expect([text, read(text, { strict: true }), kk_date.isValid(text, 'dddd, DD MMMM YYYY', true)]).toEqual([text, INVALID, false]);
		}
		expect(kk_date.isValid('sub, 01 lip 2024', 'ddd, DD MMM YYYY', true)).toBe(true); // (1 June 2024 was a Saturday)
		expect(kk_date.isValid('sub, 02 lip 2024', 'ddd, DD MMM YYYY', true)).toBe(false);
	});
});

// The month was that of the more common language, or of the global one, wherever the weekday was not in one of the places above
describe('a weekday between parentheses, and next to another notation of the date', () => {
	const HAVE_THEM = ['hr', 'pl', 'cs'];
	const TEXTS = [
		// [language, date, numbers of the date, name of the month, weekday]
		['hr', '2024-06-03', 3, 'lip', 'ponedjeljak'],
		['hr', '2024-10-21', 21, 'listopada', 'ponedjeljak'],
		['hr', '2024-07-05', 5, 'srp', 'petak'],
		['pl', '2024-07-03', 3, 'lip', 'środa'],
		['pl', '2024-11-21', 21, 'listopada', 'czwartek'],
		['cs', '2024-11-21', 21, 'listopad', 'čtvrtek'],
	];
	const WAYS = [
		(day, month, weekday) => `${day} ${month} 2024 (${weekday})`,
		(day, month, weekday) => `${day}. ${month} 2024 (${weekday})`,
		(day, month, weekday) => `${day} ${month} 24 (${weekday})`,
		(day, month, weekday) => `${day} ${month} '24 (${weekday})`,
		(day, month, weekday) => `${day} ${month} 2024 (${weekday}) 10:30`,
		(day, month, weekday) => `10:30, ${day} ${month} 2024 (${weekday})`,
		(day, month, weekday) => `${day} ${month} 2024 10:30 UTC (${weekday})`,
		(day, month, weekday) => `${weekday}, ${day} ${month} 2024 (x)`,
	];
	const NOTATIONS = [
		(day, month, weekday) => `(${weekday}) ${day} ${month} 2024`,
		(day, month, weekday) => `${weekday}, ${day}-${month}-2024`,
		(day, month, weekday) => `${weekday} 2024-${month}-${String(day).padStart(2, '0')}`,
		(day, month, weekday) => `${day}/${month}/2024 (${weekday})`,
		(day, month, weekday) => `${weekday}, ${day}-${month}-24 10:30`,
		(day, month, weekday) => `10:30, ${weekday}, ${day}${month}2024`,
	];

	test.each(['en', 'tr', 'hr', 'pl', 'cs'])('with %s as the global language', (locale) => {
		kk_date.config({ locale });
		const rows = TEXTS.flatMap(([, date, ...parts]) => WAYS.map((write) => [write(...parts), date]));
		expect(rows.map(([text]) => [text, read(text), read(text, { strict: true })])).toEqual(rows.map(([text, date]) => [text, date, date]));
		// (here a name that is another month in a second language is only read when the global language has it)
		const others = TEXTS.flatMap(([, date, ...parts]) => NOTATIONS.map((write) => [write(...parts), date]));
		expect(others.filter(([text, date]) => ![date, INVALID].includes(read(text)))).toEqual([]);
		expect(others.some(([text]) => read(text) !== INVALID)).toBe(HAVE_THEM.includes(locale));
	});

	test('a wrong one in both languages', () => {
		const texts = ['3 lip 2024 (Tuesday)', '20 listopada 2024 (Monday)', '20 listopada 2024 (utorak) (x)'];
		expect(texts.map((text) => read(text, { strict: true }))).toEqual(texts.map(() => INVALID));
		expect(texts.slice(0, 2).map((text) => read(text))).toEqual([INVALID, INVALID]);
		// (any other remark says nothing about the month)
		expect(['3 lip 2024 (x)', '3 lip 2024 (min)'].map((text) => read(text))).toEqual(['2024-07-03', '2024-07-03']);
		// (nor does the suffix of an ordinal, though "st" is Wednesday in Czech)
		kk_date.config({ locale: 'hr' });
		expect(read('31st lis 2006 (ut)')).toBe('2006-10-31');
	});
});

test('next to a weekday of both languages or of neither, it is the month in which the day is right', () => {
	const rows = [
		['pon, 01 lip 2024', '2024-07-01'], // (1 June 2024 was a Saturday, 1 July a Monday)
		['pon, 03 lip 2024', '2024-06-03'],
		['pon., 03 lip 2024', '2024-06-03'],
		['pon, 04 lip 2024', INVALID],
		['Monday, 21 listopada 2024', '2024-10-21'],
		['Thursday, 21 listopada 2024', '2024-11-21'],
		['Monday, 20 listopada 2024', INVALID],
		['Pazartesi, 21 listopada 2024', '2024-10-21'],
		['21 listopada 2024 (Monday)', '2024-10-21'],
		['21 listopada 2024 (Thursday)', '2024-11-21'],
		['20 listopada 2024 (Monday)', INVALID],
		['20 listopada 2024 (x)', '2024-11-20'], // (any other word is a remark)
	];
	expect(rows.map(([text]) => [text, read(text)])).toEqual(rows);
});

test('the global language decides about its own names, but not about the weekday of the other', () => {
	const TEXTS = [
		'21 listopada 2024',
		'Meeting, 21 listopada 2024',
		'pon, 21 listopada 2024',
		'ponedjeljak, 21 listopada 2024',
		'czwartek, 21 listopada 2024',
	];
	const readAll = (locale) => {
		kk_date.config({ locale });
		return TEXTS.map((text) => read(text).slice(0, 7));
	};
	expect(readAll('hr')).toEqual(['2024-10', '2024-10', '2024-10', '2024-10', '2024-11']);
	expect(readAll('pl')).toEqual(['2024-11', '2024-11', '2024-11', '2024-10', '2024-11']);
	expect(readAll('en')).toEqual(['2024-11', '2024-11', '2024-10', '2024-10', '2024-11']); // (a name alone is taken for Polish)
});

test('without a weekday, only a month that has the day', () => {
	const rows = [
		['31 listopada 2024', '2024-10-31'], // (November has 30 days)
		['31 lip 2024', '2024-07-31'],
		['30 listopada 2024', '2024-11-30'],
		['czwartek, 31 listopada 2024', '2024-12-01'], // (the weekday is Polish: 31 November, like "31 April 2024")
	];
	expect(rows.map(([text]) => [text, read(text)])).toEqual(rows);
	expect(kk_date.isValid('31 listopada 2024', 'DD MMMM YYYY', true)).toBe(true);
	kk_date.config({ locale: 'pl' });
	expect(kk_date.isValid('31 listopada 2024', 'DD MMMM YYYY', true)).toBe(false);
});

test('with a period none of the languages prints, the name is refused, as nothing says which month it is', () => {
	expect(['27 lip. 2024', '20 lis. 2024', '20 listopada. 2024'].map((text) => read(text))).toEqual([INVALID, INVALID, INVALID]);
	kk_date.config({ locale: 'hr' });
	expect(['27 lip. 2024', '20 lis. 2024'].map((text) => read(text))).toEqual(['2024-06-27', '2024-10-20']); // (moment writes them so)
});

// Abbreviations of timezones that are a weekday or a month somewhere: "UT" is Tuesday in Croatian, "MST" Wednesday in Lingala, "EST" August in Cornish. In
// capitals, or where the global language does not have the weekday, they say nothing about the month when there is a time. (The offsets are those of the
// United States; with "UTC", it is the same text)
test('a timezone never decides which month it is', () => {
	const OFFSETS = { UT: 0, GMT: 0, Z: 0, EST: -5, EDT: -4, CST: -6, CDT: -5, MST: -7, MDT: -6, PST: -8, PDT: -7 };
	const TWO_MEANINGS = [
		['bas', 'may'],
		['dua', 'may'],
		['teo', 'mar'],
	];
	const instant = (text, strict) => {
		try {
			return new kk_date(text, { strict }).getTime();
		} catch {
			return INVALID;
		}
	};
	const names = [...DISPUTED].flatMap(([name, languages]) =>
		['en', 'tr', 'cs', 'pl', 'hr', 'sk', 'ln', 'kw'].map((locale) => [locale, name, languages]),
	);
	const wrong = [];
	let count = 0;
	for (const [locale, name, languages] of [...names, ...TWO_MEANINGS]) {
		kk_date.config({ locale });
		for (const day of [1, 5, 6, 10, 14]) {
			for (const textOf of [
				(zone) => `${day} ${name} 2024 07:14 ${zone}`,
				(zone) => `${day}. ${name} 2024, 7:14 AM ${zone}`,
				(zone) => `${day} ${name} 2024 ${zone} 07:14`,
				(zone) => `07:14 ${zone}, ${day} ${name} 2024`,
				(zone) => `${name} ${day}, 2024 07:14:00 ${zone}`,
				(zone) => `${day} ${name} 2024 07:14 (${zone})`,
				(zone) => `${day} ${name} 2024 07:14 ${locale === 'hr' || locale === 'sk' || locale === 'ln' ? zone : zone.toLowerCase()}`,
			]) {
				const expected = [false, true].map((strict) => instant(textOf('UTC'), strict));
				const month = languages?.get(locale);
				if (month !== undefined && expected[0] !== INVALID && expected[0] !== Date.UTC(2024, month - 1, day, 7, 14)) {
					wrong.push(`${locale} ${textOf('UTC')}: ${isoDay(expected[0])}`);
				}
				for (const [zone, hours] of Object.entries(OFFSETS)) {
					const results = [false, true].map((strict) => instant(textOf(zone), strict));
					count += results[0] === INVALID ? 0 : 1;
					results.forEach((result, strict) => {
						const right = expected[strict] === INVALID ? INVALID : expected[strict] - hours * 3600000;
						if (result !== right) {
							wrong.push(`${locale} ${textOf(zone)}${strict ? ' (strict)' : ''}: ${result === INVALID ? result : isoDay(result)}`);
						}
					});
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(count).toBeGreaterThan(8000);
	// (without a time, it is the weekday: 8 October 2024 was a Tuesday)
	kk_date.config({ locale: 'en' });
	expect([read('8 lis 2024 (ut)'), read('8 lis 2024 (wt)')]).toEqual(['2024-10-08', '2024-11-08']);
});

test('the weekday can be between parentheses, too', () => {
	const wrong = [];
	let count = 0;
	for (const [name, languages] of DISPUTED) {
		for (const [language, month] of languages) {
			const weekdays = weekdaysOf(language);
			for (let day = 1; day <= 28; day += 3) {
				const ms = Date.UTC(2024, month - 1, day);
				for (const { name: weekday } of weekdays.filter((each) => each.day === new Date(ms).getUTCDay())) {
					for (const locale of ['en', language]) {
						kk_date.config({ locale });
						const inFront = `(${weekday}) ${day} ${name} 2024`;
						for (const text of [
							`${day} ${name} 2024 (${weekday})`,
							`${day} ${name} 2024 10:30 (${weekday})`,
							inFront,
							`${day} ${name} 2024 (${weekday}) 10:30`,
						]) {
							count++;
							for (const strict of [false, true]) {
								const result = read(text, { strict });
								// (in front of the date, it only counts in the language itself)
								if (result !== isoDay(ms) && !(text === inFront && locale === 'en' && result === INVALID)) {
									wrong.push(`${text} (${locale}): ${result}, not ${isoDay(ms)}`);
								}
							}
						}
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(count).toBeGreaterThan(1700);

	// any other remark says nothing about the month, and a weekday that is wrong in both makes the text invalid
	kk_date.config({ locale: 'en' });
	const texts = ['16 listopada 2024 (note)', '16 listopada 2024 (note) 10:30', '16 listopada 2024 (Saturday)', '16 listopada 2024 (Monday)'];
	expect(texts.map((text) => read(text))).toEqual(['2024-11-16', '2024-11-16', '2024-11-16', INVALID]);
});
