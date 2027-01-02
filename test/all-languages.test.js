const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const kk_date = require('../index');
const { monthInDate, weekdayInDate } = require('./helpers/month-in-date');
const { hasFinnishWeekdayInDate, hasNameNotRead } = require('./helpers/names-not-read');
const { languageOf } = require('./helpers/system');
const { common_languages, other_languages } = require('../constants');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

beforeEach(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

// Every language the engine has names in: it is asked for all codes of two and three letters.
const LETTERS = [...'abcdefghijklmnopqrstuvwxyz'];
const CODES = LETTERS.flatMap((a) => LETTERS.flatMap((b) => [a + b, ...LETTERS.map((c) => a + b + c)]));
const LANGUAGES = [...new Set(Intl.DateTimeFormat.supportedLocalesOf(CODES))];

const pad = (n) => String(n).padStart(2, '0');
const HAS_LETTER = /\p{L}/u;
const DATES = Array.from({ length: 12 }, (_, month) => new Date(2024, month, 4 + 2 * month));

// The names of a language as Intl prints them: alone ("январь") and inside a date ("4 января")
function monthNames(language) {
	const names = [];
	for (const style of ['long', 'short']) {
		const alone = new Intl.DateTimeFormat(language, { month: style, calendar: 'gregory' });
		const inside = new Intl.DateTimeFormat(language, { day: 'numeric', month: style, year: 'numeric', calendar: 'gregory' });
		DATES.forEach((date, i) => {
			names.push({ style, month: i + 1, inDate: false, name: alone.format(date) });
			names.push({ style, month: i + 1, inDate: true, name: inside.formatToParts(date).find((part) => part.type === 'month').value });
		});
	}
	return names.filter(({ name }) => HAS_LETTER.test(name));
}
const NAMES = new Map(LANGUAGES.map((language) => [language, monthNames(language)]));
const WEEKDAY_NAMES = new Set(
	LANGUAGES.flatMap((language) =>
		['long', 'short'].flatMap((weekday) => {
			const formatter = new Intl.DateTimeFormat(language, { weekday });
			return [1, 2, 3, 4, 5, 6, 7].map((day) => formatter.format(new Date(2024, 0, day)).toLowerCase());
		}),
	),
);

const read = (...args) => {
	try {
		return new kk_date(...args).format('YYYY-MM-DD');
	} catch (error) {
		return error.message;
	}
};

test('the engine has names in far more languages than the common ones', () => {
	expect(LANGUAGES.length).toBeGreaterThan(200);
	expect(LANGUAGES).toEqual(expect.arrayContaining(['he', 'kk', 'ga', 'mn', 'tr', 'en']));
});

test('what format() prints in the global language is read back and valid, in every language', () => {
	const problems = [];
	let compared = 0;
	for (const language of LANGUAGES) {
		kk_date.config({ locale: language });
		for (const date of DATES) {
			const [day, year] = [pad(date.getDate()), date.getFullYear()];
			for (const [template, text] of [
				['DD MMMM YYYY', `${day} ${monthInDate(language, date, 'long')} ${year}`],
				['DD MMM YYYY', `${day} ${monthInDate(language, date, 'short')} ${year}`],
				['dddd, DD MMMM YYYY', `${weekdayInDate(language, date)}, ${day} ${monthInDate(language, date, 'long')} ${year}`],
			]) {
				compared++;
				const expected = `${year}-${pad(date.getMonth() + 1)}-${day}`;
				const results = [
					new kk_date(date).format(template) === text,
					read(text) === expected,
					read(text, template) === expected,
					kk_date.isValid(text, template),
					kk_date.isValid(text, template, true),
				];
				if (results.includes(false) && !hasNameNotRead(language, text)) {
					problems.push(`${language} ${template} "${text}" ${results}`);
				}
			}
		}
	}
	expect(problems.slice(0, 10)).toEqual([]);
	expect(compared).toBeGreaterThan(8000);
});

// (Bun has no names for "tl", the former code of Filipino: Node.js makes "fil" of it)
test('every language has the code it has today', () => {
	const codes = [...common_languages, ...other_languages];
	expect(codes.length).toBeGreaterThan(250);
	expect(codes.filter((code) => Intl.getCanonicalLocales(code)[0] !== code)).toEqual([]);
	expect(new Set(codes).size).toBe(codes.length);
});

test('names are read whatever the global language is, unless they have different meanings', () => {
	const meanings = new Map();
	for (const names of NAMES.values()) {
		for (const { name, month } of names) {
			const key = name.toLowerCase();
			meanings.set(key, (meanings.get(key) ?? new Set()).add(month));
		}
	}
	const common = new Set(Intl.DateTimeFormat.supportedLocalesOf(common_languages));
	const commonNames = new Set([...common].flatMap((language) => NAMES.get(language).map(({ name }) => name.toLowerCase())));
	const problems = [];
	let unambiguous = 0;
	let ambiguous = 0;
	let neither = 0;
	let short = 0;
	for (const [language, names] of NAMES) {
		for (const { name, month } of names) {
			// short names of rare languages are only read when it is the global one (see everyday words)
			if (!commonNames.has(name.toLowerCase()) && /^[a-z]{1,3}\d{0,2}\.?$/i.test(name)) {
				short++;
				if (read(`15 ${name} 2024`) !== 'Invalid Date') {
					problems.push(`${language} ${name} is read`);
				}
				continue;
			}
			const months = meanings.get(name.toLowerCase());
			const result = read(`15 ${name} 2024`);
			// ("Sab" is July in Bena, and Saturday in many languages)
			if (months.size === 1 && !WEEKDAY_NAMES.has(name.toLowerCase())) {
				unambiguous++;
				if (result !== `2024-${pad(month)}-15`) {
					problems.push(`${language} ${name} ${month}: ${result}`);
				}
			} else {
				ambiguous++;
				// one of the months it stands for, or none: never another one, and none when only rare languages have it
				const possible = [...months].map((number) => `2024-${pad(number)}-15`);
				const guessed = !commonNames.has(name.toLowerCase()) && result !== 'Invalid Date';
				neither += result === 'Invalid Date' ? 1 : 0;
				if (guessed && months.size > 1) {
					problems.push(`${language} ${name} is ${possible}, guessed: ${result}`);
				}
				if (![...possible, 'Invalid Date'].includes(result)) {
					problems.push(`${language} ${name} ${possible}: ${result}`);
				}
			}
		}
	}
	expect(problems.slice(0, 10)).toEqual([]);
	expect(unambiguous).toBeGreaterThan(7000);
	expect(short).toBeGreaterThan(500);
	expect(ambiguous).toBeGreaterThan(20);
	expect(neither).toBeGreaterThan(5);
});

test('capitals, in every language', () => {
	const problems = [];
	let compared = 0;
	for (const [language, names] of NAMES) {
		kk_date.config({ locale: language });
		for (const { name, month, style } of names) {
			if (style === 'long') {
				for (const capitals of new Set([name.toUpperCase(), name.toLocaleUpperCase(language)])) {
					compared++;
					const result = read(`15 ${capitals} 2024`);
					if (result !== `2024-${pad(month)}-15`) {
						problems.push(`${language} ${name} ${capitals}: ${result}`);
					}
				}
			}
		}
	}
	expect(problems).toEqual([]);
	expect(compared).toBeGreaterThan(5000);
});

test('the form a name has in a date', () => {
	for (const [text, expected] of [
		['15 января 2024', '2024-01-15'],
		['15 мая 2024', '2024-05-15'],
		['15 stycznia 2024', '2024-01-15'],
		['15 lutego 2024', '2024-02-15'],
		['15 ledna 2024', '2024-01-15'],
		['15 mája 2024', '2024-05-15'],
		['15 січня 2024', '2024-01-15'],
		['15 siječnja 2024', '2024-01-15'],
		['15 tammikuuta 2024', '2024-01-15'],
		['15 marraskuuta 2024', '2024-11-15'],
		['15 sausio 2024', '2024-01-15'],
		['15 ЯНВАРЯ 2024', '2024-01-15'],
		['понедельник, 15 января 2024', '2024-01-15'],
		['понедельник, 15 января 2024 14:30', '2024-01-15'],
	]) {
		expect(`${text} ${read(text)}`).toBe(`${text} ${expected}`);
	}
	expect(kk_date.isValid('15 января 2024', 'DD MMMM YYYY', true)).toBe(true);
	expect(kk_date.isValid('15 января 2024', 'DD MMM YYYY', true)).toBe(false);
	expect(kk_date.isValid('31 апреля 2024', 'DD MMMM YYYY', true)).toBe(false);
});

// "sunnuntaina 18. elokuuta 2024": Finnish has another form of the weekday in a date, too
test('a weekday as in the dates of its language', () => {
	const problems = [];
	const languages = new Set();
	let compared = 0;
	// (in N'Ko, the short name of Tuesday is the long one there)
	for (const language of LANGUAGES.filter((code) => code !== 'nqo')) {
		kk_date.config({ locale: language });
		for (const [weekday, month, template] of [
			['long', 'long', 'YYYY-MM-DD dddd'],
			['short', 'short', 'YYYY-MM-DD ddd'],
		]) {
			const alone = new Intl.DateTimeFormat(language, { weekday, timeZone: 'UTC' });
			const inside = new Intl.DateTimeFormat(language, { weekday, day: 'numeric', month, year: 'numeric', calendar: 'gregory', timeZone: 'UTC' });
			for (let i = 0; i < 7; i++) {
				const ms = Date.UTC(2024, 7, 18 + i);
				const name = inside.formatToParts(ms).find(({ type }) => type === 'weekday').value;
				const [day, next] = [ms, ms + 86400000].map((time) => new Date(time).toISOString().slice(0, 10));
				compared++;
				if (name.toLowerCase() !== alone.format(ms).toLowerCase()) {
					languages.add(language);
				}
				const isRight = kk_date.isValid(`${day} ${name}`, template, true) && !kk_date.isValid(`${next} ${name}`, template, true);
				if (!isRight && !hasNameNotRead(language, name)) {
					problems.push(`${language} ${name}`);
				}
			}
		}
	}
	expect(problems).toEqual([]);
	expect(compared).toBeGreaterThan(3000);
	expect([...languages]).toEqual(expect.arrayContaining([...(hasFinnishWeekdayInDate() ? ['fi'] : []), 'km', 'yo']));
	kk_date.config({ locale: 'fi' });
	expect(kk_date.isValid('sunnuntai 18. elokuuta 2024', 'dddd D. MMMM YYYY', true)).toBe(true);
	expect(kk_date.isValid('sunnuntaina 18. elokuuta 2024', 'dddd D. MMMM YYYY', true)).toBe(hasFinnishWeekdayInDate());
	expect(kk_date.isValid('maanantaina 18. elokuuta 2024', 'dddd D. MMMM YYYY', true)).toBe(false);
});

test('a month with a preposition or an ending in the same word, as in the dates of its language', () => {
	// "15 בינואר 2024" is "15 in-January 2024": for Intl, the month is only a part of the word
	const wordAround = (parts, i) => {
		const before = /\s([\p{L}\p{M}]+)$/u.exec(parts[i - 1]?.value ?? '');
		const behind = /^([\p{L}\p{M}]+)(?=\s|$)/u.exec(parts[i + 1]?.value ?? '');
		return `${before?.[1] ?? ''}${parts[i].value}${behind?.[1] ?? ''}`;
	};
	const problems = [];
	const languages = new Set();
	for (const language of LANGUAGES) {
		for (const [style, format] of [
			['long', 'DD MMMM YYYY'],
			['short', 'DD MMM YYYY'],
		]) {
			const formatter = new Intl.DateTimeFormat(language, { day: 'numeric', month: style, year: 'numeric', calendar: 'gregory' });
			DATES.forEach((date, month) => {
				const parts = formatter.formatToParts(date);
				const i = parts.findIndex(({ type }) => type === 'month');
				const word = wordAround(parts, i);
				if (word === parts[i].value || !HAS_LETTER.test(parts[i].value)) {
					return;
				}
				languages.add(language);
				for (const locale of [language, 'en']) {
					kk_date.config({ locale });
					const text = `15 ${word} 2024`;
					const results = [read(text), read(text, format), read(text, format, { strict: true }), kk_date.isValid(text, format, true)];
					if (String(results) !== String([...Array(3).fill(`2024-${pad(month + 1)}-15`), true])) {
						problems.push(`${locale} ${language} "${text}": ${results}`);
					}
				}
			});
		}
	}
	expect(problems.slice(0, 10)).toEqual([]);
	expect([...languages]).toEqual(expect.arrayContaining(['eu', 'he', 'ku', 'mn']));
	expect(read('יום שני, 15 בינואר 2024')).toBe('2024-01-15'); // (what Intl prints with dateStyle: 'full')
	expect(read('2024 urtarrilaren 15')).toBe('2024-01-15');
});

test('a name that is a different month in two languages follows the global one', () => {
	// Croatian "listopad" is October, in Polish and Czech it is November; "mac" is March, and May in Basaa
	expect(read('15 listopada 2024')).toBe('2024-11-15');
	kk_date.config({ locale: 'hr' });
	expect(read('15 listopada 2024')).toBe('2024-10-15');
	expect(read('15 listopad 2024')).toBe('2024-10-15');
	kk_date.config({ locale: 'pl' });
	expect(read('15 listopada 2024')).toBe('2024-11-15');
});

// Among the short names of 170 more languages are many everyday words: "PM" is July in Nheengatu, "out" August in
// another language (and October in Portuguese, as "out."), "no" November
describe('everyday words are no months', () => {
	test.each([
		'3 PM',
		'12 PM',
		'3 AM',
		'3 PM 2024',
		'3 EST',
		'3 GMT',
		'3 no',
		'3 ok',
		'3 tom',
		'5 masa',
		'3 dame',
		'3 lush',
		'3 hire 14:30',
	])('%s', (text) => {
		for (const locale of ['en', 'tr', 'pt']) {
			kk_date.config({ locale });
			expect(`${text} ${read(text)}`).toBe(`${text} Invalid Date`);
			expect(`${text} ${read(text, { strict: true })}`).toBe(`${text} Invalid Date`);
		}
	});

	test('nor "out", except in Portuguese, where it is the abbreviation of October', () => {
		for (const [locale, expected] of [
			['en', 'Invalid Date'],
			['tr', 'Invalid Date'],
			['pt', '2024-10-03'],
		]) {
			kk_date.config({ locale });
			expect([locale, read('3 out 2024'), read('3 out 2024', { strict: true })]).toEqual([locale, expected, expected]);
			expect([locale, read('3 out').slice(4)]).toEqual([locale, expected.slice(4)]);
		}
	});

	test('nor weekdays', () => {
		// ("Ben" is Tuesday in Akan, "masa" June in Ewe)
		expect(read('Ben 23 Ağustos 2024')).toBe('Invalid Date');
		expect(read('05 masa Friday')).toBe('Invalid Date');
		expect(read('05 August Friday')).toMatch(/-08-05$/);
		expect(read('Cuma 23 Ağustos 2024')).toBe('2024-08-23');
	});

	test('unless the global language has them', () => {
		const july = new Intl.DateTimeFormat('yrl', { month: 'short', calendar: 'gregory' }).format(new Date(2024, 6, 15));
		expect(july).toMatch(/^PM$/i);
		kk_date.config({ locale: 'yrl' });
		expect(read(`15 ${july} 2024`)).toBe('2024-07-15');
		// June in Ewe is "masa"
		kk_date.config({ locale: 'ee' });
		expect(read('5 masa 2024')).toBe('2024-06-05');
		expect(read('5 masa')).toMatch(/^\d{4}-06-05$/);
	});

	test('a full name of a rare language is read with a year', () => {
		expect(read('5 masa 2024')).toBe('2024-06-05');
		expect(read('5 қаңтар 2024')).toBe('2024-01-05');
		// the names of the common languages do not need one
		expect(read('5 Ağustos')).toMatch(/^\d{4}-08-05$/);
		expect(read('5 января')).toMatch(/^\d{4}-01-05$/);
	});
});

test('the form in a date does not change what a name alone means', () => {
	// "srp" is August in Czech ("srpen"), and July in a Croatian date ("srpnja")
	expect(read('15 srp 2024')).toBe('2024-08-15');
	kk_date.config({ locale: 'hr' });
	expect(read('15 srp 2024')).toBe('2024-07-15');
});

test('months of two words that only a regional variant has', () => {
	// January in Lebanon and Iraq
	const text = '15 كانون الثاني 2024';
	expect(new Intl.DateTimeFormat('ar-LB', { month: 'long' }).format(new Date(2024, 0, 15))).toBe('كانون الثاني');
	for (const [locale, expected] of [
		['en', 'Invalid Date'],
		['ar-LB', '2024-01-15'],
		['ar', '2024-01-15'], // (see names-of-regions.test.js)
		['ar-IQ', '2024-01-15'],
	]) {
		kk_date.config({ locale });
		expect(`${locale} ${read(text)}`).toBe(`${locale} ${expected}`);
		expect(`${locale} ${kk_date.isValid(text, 'DD MMMM YYYY', true)}`).toBe(`${locale} ${expected !== 'Invalid Date'}`);
	}
});

test('names of two words of rare languages, in templates of your own', () => {
	// Friday in Hebrew is "יום שישי", January in Mongolian "нэгдүгээр сар"
	const friday = new Date(2024, 7, 23);
	const inLanguage = (language, options) => new Intl.DateTimeFormat(language, { ...options, calendar: 'gregory' }).format(friday);
	const [weekday, month] = [inLanguage('he', { weekday: 'long' }), inLanguage('mn', { month: 'long' })];
	expect([weekday, month].every((name) => name.includes(' '))).toBe(true);
	for (const strict of [false, true]) {
		expect(kk_date.isValid(`${weekday} 23.08.2024`, 'dddd DD.MM.YYYY', strict)).toBe(true);
		expect(kk_date.isValid(`2024/${month}/23`, 'YYYY/MMMM/DD', strict)).toBe(true);
		expect(kk_date.isValid(`${weekday}x 23.08.2024`, 'dddd DD.MM.YYYY', strict)).toBe(false);
		// a common name of two words, and a rare one, in the same text
		expect(kk_date.isValid(`${weekday} 15 tháng 8 2024`, 'dddd DD MMMM YYYY', strict)).toBe(!strict);
	}
	expect(kk_date.isValid(`${weekday} 22.08.2024`, 'dddd DD.MM.YYYY', true)).toBe(false); // (a Thursday)
	expect(kk_date.isValid(`${weekday} 23 tháng 8 2024`, 'dddd DD MMMM YYYY', true)).toBe(true);
});

test('the weekday names of rare languages do not weaken the strict check of the common ones', () => {
	const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
	read('15 no-such-name 2024'); // (every language has been looked at)
	for (let day = 18; day < 25; day++) {
		for (let weekday = 0; weekday < 7; weekday++) {
			const right = weekday === day - 18; // 18 August 2024 was a Sunday
			for (const word of [WEEKDAYS[weekday], WEEKDAYS[weekday].slice(0, 3)]) {
				const text = `${word}, ${day} August 2024`;
				expect(`${text} ${read(text, { strict: true })}`).toBe(`${text} ${right ? `2024-08-${day}` : 'Invalid Date'}`);
			}
		}
	}
});

describe('regional variants, when they are the global language', () => {
	test.each([
		'de-AT',
		'en-GB',
		'uz-Cyrl',
		'az-Cyrl',
		'bs-Cyrl',
		'sr-Latn',
		'pt-PT',
		'zh-Hant',
		'fr-CA',
		'es-MX',
		'ff-Adlm',
		'ks-Deva',
	])('%s', (locale) => {
		kk_date.config({ locale });
		for (const date of DATES) {
			for (const [style, template] of [
				['long', 'DD MMMM YYYY'],
				['short', 'DD MMM YYYY'],
			]) {
				const text = `${pad(date.getDate())} ${new Intl.DateTimeFormat(locale, { month: style, calendar: 'gregory' }).format(date)} 2024`;
				const expected = `2024-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
				expect(`${text} ${read(text)}`).toBe(`${text} ${expected}`);
				expect(`${text} ${kk_date.isValid(text, template, true)}`).toBe(`${text} true`);
			}
		}
	});

	test('the names of the language itself are read as well', () => {
		kk_date.config({ locale: 'de-AT' });
		expect(read('15 Jänner 2024')).toBe('2024-01-15');
		expect(read('15 Januar 2024')).toBe('2024-01-15');
	});

	test('a cached text is read again when the variant changes', () => {
		kk_date.caching({ status: true });
		try {
			kk_date.config({ locale: 'de-AT' });
			expect(read('15 Jänner 2024')).toBe('2024-01-15');
			kk_date.config({ locale: 'fr' });
			expect(read('15 Jänner 2024')).toBe('Invalid Date');
			kk_date.config({ locale: 'de' });
			expect(read('15 Jänner 2024')).toBe('2024-01-15');
		} finally {
			kk_date.caching({ status: false });
		}
	});
});

test('the language of the machine does not matter', () => {
	// "Jänner" is only known in Austria. Languages the engine does not have used to be taken for that of the system
	const script = `
		const kk_date = require(${JSON.stringify(path.join(__dirname, '..', 'index.js'))});
		const read = (text) => { try { return new kk_date(text).format('YYYY-MM-DD'); } catch (error) { return error.message; } };
		console.log(JSON.stringify([Intl.DateTimeFormat().resolvedOptions().locale, read('15 Jänner 2024'), read('15 Januar 2024')]));`;
	const run = (language) => JSON.parse(execFileSync(process.execPath, ['-e', script], { env: { ...process.env, LC_ALL: language, LANG: language } }));
	for (const name of ['de_AT', 'en_US']) {
		expect(run(`${name}.UTF-8`)).toEqual([languageOf(name), 'Invalid Date', '2024-01-15']);
	}
});
