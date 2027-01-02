const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const { runInZone } = require('./helpers/run-in-zone');
const kk_date = require('../index');
const { common_languages, other_languages } = require('../constants');
const { hasNameNotRead, isArmenianYearFirst, hasLatvianYearInWords } = require('./helpers/names-not-read');

// Dates with the name of a month, in the order and with the words of each language. The expected instants are those the texts were
// made from; the texts are the output of Intl and of the locale files of moment, or were written by hand.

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
	kk_date.caching({ status: false });
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const read = (text, options) => {
	try {
		return new kk_date(text, options).format('YYYY-MM-DD HH:mm:ss');
	} catch (error) {
		return error.message;
	}
};
const isSupported = (language) => Intl.DateTimeFormat.supportedLocalesOf([language]).length > 0;
const COMMON = common_languages.filter(isSupported);
const LANGUAGES = [...COMMON, ...other_languages.filter(isSupported)];

describe('the order and the words of a language', () => {
	const midnight = (rows) => rows.map(([locale, text, date]) => [locale, text, `${date} 00:00:00`]);
	test.each([
		...midnight([
			// the month in front of the day, as in English
			['tr', 'Ağustos 23, 2024', '2024-08-23'],
			['fr', 'août 23, 2024', '2024-08-23'],
			['fr', 'mardi, mai 14, 2024', '2024-05-14'],
			['es', 'martes, enero 2, 2024', '2024-01-02'],
			['de', 'März 1 2026', '2026-03-01'],
			// a comma, a dash or a slash behind the month
			['tr', '23 Ağustos, 2024', '2024-08-23'],
			['tr', '23-Ağustos-2024', '2024-08-23'],
			['fr', '23/août/2024', '2024-08-23'],
			// ordinals
			['en', 'August 23rd, 2024', '2024-08-23'],
			['en', 'Friday, August 23rd, 2024', '2024-08-23'],
			['en', '23rd of August 2024', '2024-08-23'],
			['en', '1st of May, 2024', '2024-05-01'],
			['en', 'Aug 2nd', '2026-08-02'],
			['en', '3rd of August', '2026-08-03'],
			['tr', 'Ağustos 23rd, 2024', '2024-08-23'], // (what format('MMMM Do, YYYY') prints)
			['fr', 'jeudi 1er janvier 2026', '2026-01-01'],
			['pt', '1º de janeiro de 2026', '2026-01-01'],
			// the words of a language
			['es', '23 de agosto de 2024', '2024-08-23'],
			['es', 'viernes, 23 de agosto de 2024', '2024-08-23'],
			['es', 'viernes 23 de agosto de 2024', '2024-08-23'],
			['es', '23 DE AGOSTO DE 2024', '2024-08-23'],
			['es', '9 de julio', '2026-07-09'],
			['es', 'agosto de 2024', '2024-08-01'],
			['pt', '25 de março de 2026', '2026-03-25'],
			['pt', 'quinta-feira, 1 de janeiro de 2026', '2026-01-01'],
			['pt', '1 de jan. de 2026', '2026-01-01'],
			['ca', 'dimecres, 1 d’abril del 2026', '2026-04-01'],
			['ca', "1 d'abril de 2026", '2026-04-01'],
			['gl', '4 de decembro de 2026', '2026-12-04'],
			['ru', '1 января 2026 г.', '2026-01-01'],
			['ru', 'четверг, 1 января 2026 г.', '2026-01-01'],
			['ru', '1 января 2026г.', '2026-01-01'],
			['ru', 'январь 2026 г.', '2026-01-01'],
			['uk', '1 січня 2026 р.', '2026-01-01'],
			['uk', 'четвер, 1 січня 2026 р.', '2026-01-01'],
			['bg', '1 януари 2026 г.', '2026-01-01'],
			['bg', 'четвъртък, 1 януари 2026 г.', '2026-01-01'],
			['bg', '1.02.2026 г.', '2026-02-01'],
			['uk', '01.02.2026 р.', '2026-02-01'],
			['cs', 'čtvrtek 1. ledna 2026', '2026-01-01'],
			['sk', 'štvrtok 1. januára 2026', '2026-01-01'],
			['de', 'Sonntag, 1. März 2026', '2026-03-01'],
			['de', '1. März', '2026-03-01'],
			['de', '1. Mai', '2026-05-01'],
			['fi', 'torstai 1. tammikuuta 2026', '2026-01-01'],
			['fi', '1. tammikuuta', '2026-01-01'],
			['da', 'fredag den 1. maj 2026', '2026-05-01'],
			['da', '1. maj', '2026-05-01'],
			['nb', 'fredag 1. mai 2026', '2026-05-01'],
			['nb', '1. oktober', '2026-10-01'],
			['hr', '1. siječnja 2026.', '2026-01-01'],
			['hr', 'četvrtak, 1. siječnja 2026.', '2026-01-01'],
			['sr', 'четвртак, 1. јануар 2026.', '2026-01-01'],
			['hu', '2026. január 1., csütörtök', '2026-01-01'],
			['hu', '2026. január 1.', '2026-01-01'],
			['lt', '2026 m. sausio 1 d., ketvirtadienis', '2026-01-01'],
			['lv', 'ceturtdiena, 2026. gada 1. janvāris', '2026-01-01'],
			['ja', '2026年1月1日木曜日', '2026-01-01'],
			['ja', '2026年1月1日', '2026-01-01'],
			['ja', '2026年01月01日', '2026-01-01'],
			['ja', '2026年11月11日 水曜日', '2026-11-11'],
			['ja', '12月31日', '2026-12-31'],
			['ja', '2026年10月', '2026-10-01'],
			['zh', '2026年1月1日星期四', '2026-01-01'],
			['ko', '2026년 1월 1일 목요일', '2026-01-01'],
			['ko', '2026년 12월 31일', '2026-12-31'],
			['vi', 'Thứ Năm, 1 tháng 1, 2026', '2026-01-01'],
			['vi', '11 tháng 12 năm 2026', '2026-12-11'],
			['vi', 'Tháng 1 2, 2026', '2026-01-02'],
			['th', 'วันพฤหัสบดีที่ 1 มกราคม ค.ศ. 2026', '2026-01-01'],
			['he', 'יום חמישי, 1 בינואר 2026', '2026-01-01'],
			['ar', 'الخميس، 1 يناير 2026', '2026-01-01'],
			['el', 'Πέμπτη 1 Ιανουαρίου 2026', '2026-01-01'],
			['da', 'fredag d. 1. maj 2026', '2026-05-01'],
			// the digits of the language
			['ar', '٢٣ أغسطس ٢٠٢٤', '2024-08-23'],
			['hi', '२३ अगस्त २०२४', '2024-08-23'],
			['fa', '۲۳ اوت ۲۰۲۴', '2024-08-23'],
		]),
		// with a time
		['en', 'August 23, 2024 at 10:30 PM', '2024-08-23 22:30:00'],
		['en', 'August 23, 2024 at 12:05:09 AM', '2024-08-23 00:05:09'],
		['en', 'Friday, August 23, 2024 at 10:30', '2024-08-23 10:30:00'],
		['en', '23 August 2024 at 10:30pm', '2024-08-23 22:30:00'],
		['en', 'August 23rd, 2024 14:30', '2024-08-23 14:30:00'],
		['tr', 'Ağustos 23, 2024 14:30', '2024-08-23 14:30:00'],
		['es', '23 de agosto de 2024, 2:30 p. m.', '2024-08-23 14:30:00'],
		['es', '23 de agosto de 2024, 2:30 p.m.', '2024-08-23 14:30:00'],
		['es', '23 de agosto de 2024 14:30:15', '2024-08-23 14:30:15'],
		['pt', '23 de agosto de 2024 às 14:30', '2024-08-23 14:30:00'],
		['fr', 'vendredi 23 août 2024 à 14:30', '2024-08-23 14:30:00'],
		['de', 'Freitag, 23. August 2024 um 14:30', '2024-08-23 14:30:00'],
		['ru', '1 января 2026 г. в 14:30', '2026-01-01 14:30:00'],
		['ru', '1 января 2026 в 14:30', '2026-01-01 14:30:00'],
		['bg', '1.02.2026 г., 14:30:15', '2026-02-01 14:30:15'],
		['da', 'torsdag den 1. januar 2026 kl. 14.30', '2026-01-01 14:30:00'],
		['fi', '1. tammikuuta 2026 klo 14.30', '2026-01-01 14:30:00'],
		['vi', 'lúc 14:30 Thứ Năm, 1 tháng 1, 2026', '2026-01-01 14:30:00'],
		// a month with a number in a rare language (Bafia)
		['en', 'sam, 9 ŋ6 2001, 9:48 PM UTC', '2001-06-09 21:48:00'],
		['ko', '2026년 1월 1일 목요일 14:30', '2026-01-01 14:30:00'], // (the names of AM and PM are not the same in all engines)
		['ja', '2026年1月1日 14:30', '2026-01-01 14:30:00'],
		['zh', '2026年1月1日 下午2:30', '2026-01-01 14:30:00'],
		['zh', '2026年1月1日星期四 上午12:30', '2026-01-01 00:30:00'],
		['ar', '1 يناير 2026 في 2:30 م', '2026-01-01 14:30:00'],
	])('%s: %s', (locale, text, expected) => {
		for (const global of ['en', locale, 'tr', 'ja']) {
			kk_date.config({ locale: global });
			for (const strict of [false, true]) {
				expect(`${global} ${strict} ${read(text, { strict })}`).toBe(`${global} ${strict} ${expected}`);
			}
		}
	});

	test('a zone behind the date makes it an instant', () => {
		kk_date.config({ timezone: 'Asia/Tokyo' });
		for (const [text, expected] of [
			['23 de agosto de 2024 14:30 +03:00', '2024-08-23T11:30:00.000Z'],
			['Ağustos 23, 2024 14:30 GMT', '2024-08-23T14:30:00.000Z'],
			['August 23rd, 2024 2:30 PM EST', '2024-08-23T19:30:00.000Z'],
			['23 de agosto de 2024 14:30', '2024-08-23T05:30:00.000Z'],
			['23 de agosto de 2024 às 14:30', '2024-08-23T05:30:00.000Z'],
		]) {
			expect(`${text} ${new kk_date(text).toISOString()}`).toBe(`${text} ${expected}`);
		}
	});

	// A time with seconds, a day and a year, and in Vietnamese a weekday and a month with a number
	test('a text with as many numbers as there can be', () => {
		kk_date.config({ locale: 'vi' });
		for (const strict of [false, true]) {
			expect(read('10:30:15 T6, 23 tháng 8, 2024', { strict })).toBe('2024-08-23 10:30:15');
			expect(read('1, 10:30:15 T6, 23 tháng 8, 2024', { strict })).toBe('Invalid Date');
		}
	});

	test('the options of the constructor', () => {
		const text = '10 de março de 2024 às 2:30'; // (skipped in New York)
		const utc = (options) => new kk_date(text, { timezone: 'America/New_York', ...options }).toISOString();
		expect(utc({})).toBe('2024-03-10T07:30:00.000Z');
		expect(utc({ disambiguation: 'earlier' })).toBe('2024-03-10T06:30:00.000Z');
		expect(() => utc({ disambiguation: 'reject' })).toThrow('Invalid Date: 2024-03-10 02:30:00 does not exist in America/New_York');
	});

	// (the formats a text without words of a language always had)
	test('detected_format', () => {
		for (const [locale, text, expected] of [
			['en', '23 de agosto de 2024', null],
			['en', '23 Ağustos, 2024', null],
			['en', '15 févr. 2024', 'DD MMMM YYYY'],
			['en', '15 févr. dim.', 'DD MMMM dddd'],
			['en', '15 févr. 2024 jeu.', 'DD MMMM YYYY dddd'],
			['en', 'jeu., 15 févr. 2024', 'dddd, DD MMMM YYYY'],
			['en', '2024 févr. 15', 'YYYY MMM DD'],
			['en', '23 tháng 8', 'DD MMMM'],
			['en', '4. 1月 2026', 'Do MMM YYYY'],
			['br', '15. févr. 2024', 'Do MMM YYYY'],
			['es', '9 de julio', null],
			['es', '23 de nov.', 'DD MMMM'], // ("de nov." is a name in Catalan)
			['en', '23 tháng 8 Chủ Nhật', 'DD MMMM dddd'],
			['en', '1.02.2024 г.', null],
			['en', '01.02.2024 г.', 'DD.MM.YYYY'],
			['fr', '15 févr. dim.', 'DD MMMM dddd'],
			['fr', '15 févr. 2024 jeu.', 'DD MMMM YYYY dddd'],
			['rn', 'Kan. 2026', 'MMMM YYYY'], // (August, and Tuesday: "Kan., 2026" would be a date in words)
		]) {
			kk_date.config({ locale });
			expect(`${text} ${new kk_date(text).detected_format}`).toBe(`${text} ${expected}`);
		}
	});

	test('the day has to exist, and with strict the weekday to be right', () => {
		for (const text of ['31 de abril de 2024', 'Nisan 31, 2024', '31 de abril de 2024 14:30']) {
			expect([text, read(text), read(text, { strict: true })]).toEqual([text, 'Invalid Date', 'Invalid Date']);
		}
		for (const [text, expected] of [
			['lunes, 23 de agosto de 2024', '2024-08-23 00:00:00'],
			['2026年1月1日金曜日', '2026-01-01 00:00:00'],
			['Monday, August 23rd, 2024', '2024-08-23 00:00:00'],
			['lunes, 23 de agosto de 2024 14:30 GMT', '2024-08-23 14:30:00'],
		]) {
			expect(`${text}: ${read(text)}, ${read(text, { strict: true })}`).toBe(`${text}: ${expected}, Invalid Date`);
		}
		expect(read('31.04.2024 г.')).toBe('Invalid Date'); // (like '31.4.2024')
		// ("so" is Sunday in German and Saturday in Czech: 7 December 2024 was a Saturday)
		kk_date.config({ locale: 'de' });
		expect(read('So, 7. Dezember 2024', { strict: true })).toBe('2024-12-07 00:00:00');
		expect(read('Mo, 7. Dezember 2024', { strict: true })).toBe('Invalid Date');
	});
});

// What the engine prints for a day, in every language it has. Left out are five languages in which the English name of a month is another
// one ("may" in Basaa, "Jan" in Southern Sotho): these are read in English.
describe('what Intl prints is read back', () => {
	const LOOKS_ENGLISH = ['bas', 'dua', 'lu', 'st', 'teo'];
	const DAYS = Array.from({ length: 12 }, (_, month) => Date.UTC(YEAR, month, 3 + 2 * month, 15, 4 + month));
	const SHORT_DATE = { day: 'numeric', month: 'short', year: 'numeric' };
	const STYLES = {
		full: { dateStyle: 'full' },
		long: { dateStyle: 'long' },
		medium: { dateStyle: 'medium' },
		'long parts': { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
		'short parts': { weekday: 'short', ...SHORT_DATE },
		'without a year': { weekday: 'long', day: 'numeric', month: 'long' },
		'month and day': { day: 'numeric', month: 'long' },
		'month and year': { month: 'long', year: 'numeric' },
		'full with a time': { dateStyle: 'full', timeStyle: 'short' },
		'long with a time': { dateStyle: 'long', timeStyle: 'short' },
		'short with a time': { ...SHORT_DATE, hour: 'numeric', minute: 'numeric' },
	};
	// The texts of a style that name their month, with the instant they stand for
	const textsOf = (language, options, numberingSystem, isNamed) => {
		const format = new Intl.DateTimeFormat(language, { ...options, calendar: 'gregory', timeZone: 'UTC', numberingSystem });
		const hasTime = 'timeStyle' in options || 'hour' in options;
		const unit = hasTime ? 'second' : options.month && !options.day ? 'month' : 'day';
		return DAYS.filter((day) => format.formatToParts(day).some(({ type, value }) => type === 'month' && isNamed(value))).map((day) => [
			format.format(day),
			moment.utc(day).startOf(unit).format('YYYY-MM-DD HH:mm:ss'),
		]);
	};
	// Occitan writes "15h15"
	const isOther = (language, style) => style === 'short with a time' && language === 'oc';
	const readAll = (languages, options, { isOwn, numberingSystem = 'latn', isNamed = (name) => /\p{L}/u.test(name) }) => {
		const result = { read: new Set(), notRead: new Map(), wrong: [] };
		for (const language of languages) {
			kk_date.config({ locale: isOwn ? language : 'en' });
			for (const [text, expected] of textsOf(language, options, numberingSystem, isNamed)) {
				const actual = read(text);
				if (actual === 'Invalid Date') {
					result.notRead.set(language, text);
				} else if (actual !== expected) {
					result.wrong.push(`${language} "${text}": ${actual}`);
				}
			}
			if (!result.notRead.has(language)) {
				result.read.add(language);
			}
		}
		return result;
	};

	test.each(Object.keys(STYLES))('%s, in the global language', (style) => {
		const languages = LANGUAGES.filter((language) => !LOOKS_ENGLISH.includes(language) && !isOther(language, style));
		const { read, notRead, wrong } = readAll(languages, STYLES[style], { isOwn: true });
		expect(wrong).toEqual([]);
		// Dzongkha has words between hours and minutes, Buryat and Dzongkha another form of the month in some dates, and Bodo another part of
		// the day than alone
		const others = [...notRead].filter(([language, text]) => !['dz', 'bua', 'brx'].includes(language) && !hasNameNotRead(language, text));
		expect(others).toEqual([]);
		expect(read.size).toBeGreaterThan(220);
	});

	test.each(Object.keys(STYLES))('%s, when English is the global language', (style) => {
		const languages = COMMON.filter((language) => !isOther(language, style));
		const common = readAll(languages, STYLES[style], { isOwn: false });
		expect(common.wrong).toEqual([]);
		// ("21 Here" is 21 October in Breton, and can be English: see words-with-two-meanings.test.js)
		expect([...common.notRead]).toEqual(style === 'month and day' ? [['br', '21 Here']] : []);
		expect(common.read.size).toBeGreaterThan(65);
		// The others can be invalid, but not another date. (Their abbreviations of up to three letters are those of common languages.)
		const others = readAll(
			LANGUAGES.filter((language) => !COMMON.includes(language) && !LOOKS_ENGLISH.includes(language)),
			STYLES[style],
			{ isOwn: false, isNamed: (name) => /\p{L}/u.test(name) && !/^[a-z]{1,3}\d{0,2}\.?$/i.test(name) },
		);
		expect(others.wrong).toEqual([]);
		// (without a year, a month only counts under a name that a common language has as well)
		const hasYear = 'year' in STYLES[style] || 'dateStyle' in STYLES[style];
		expect(others.read.size).toBeGreaterThan(hasYear ? 100 : 3);
	});

	// "jan. de 2024" is a month and a year, unlike "2024 MET", which is no month. (A month and a year with only a space
	// between them can be anything: 'eka. 2024' is not read, but with Basque as the global language)
	test('a month and a year with more than a space between them or a period behind them', () => {
		const wrong = [];
		let count = 0;
		for (const language of COMMON) {
			for (const month of ['short', 'long']) {
				const format = new Intl.DateTimeFormat(language, { month, year: 'numeric', timeZone: 'UTC' });
				for (let m = 0; m < 12; m++) {
					const text = format.format(Date.UTC(2024, m, 1));
					const [first, sign, last, end] = format.formatToParts(Date.UTC(2024, m, 1)).map(({ value }) => value);
					// (nor is the Armenian "2024 թ. հնվ" read, and the Bulgarian "01.2024 г." has no name)
					if ((sign === ' ' && end === undefined) || (language === 'hy' && month === 'short') || !/\p{L}/u.test(first + last)) {
						continue;
					}
					count++;
					const result = read(text);
					const isRead = !(language === 'lv' && month === 'short' && hasLatvianYearInWords());
					if (result !== (isRead ? `2024-${String(m + 1).padStart(2, '0')}-01 00:00:00` : 'Invalid Date')) {
						wrong.push(`${language} "${text}": ${result}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(200);
	});

	test('with the digits of the language', () => {
		const languages = LANGUAGES.filter((language) => !/^latn$/.test(new Intl.DateTimeFormat(language).resolvedOptions().numberingSystem));
		languages.push('ar-EG', 'ta-u-nu-tamldec', 'th-u-nu-thai');
		expect(languages.length).toBeGreaterThan(15);
		for (const style of ['full', 'long', 'long with a time']) {
			const { notRead, wrong } = readAll(languages, STYLES[style], { isOwn: true, numberingSystem: undefined });
			expect(wrong).toEqual([]);
			expect([...notRead].filter(([language]) => language !== 'dz')).toEqual([]);
		}
	});

	// (Persian and Thai print the year of another calendar when they are not asked for the Gregorian one)
	test('a date of another calendar is not read as a Gregorian one', () => {
		const wrong = [];
		let texts = 0;
		for (const language of ['en', 'fa', 'th', 'ar-SA', 'ar', 'he', 'am', 'hi', 'ja', 'zh', 'zh-TW', 'de', 'es', 'ru', 'id']) {
			for (const calendar of [undefined, 'persian', 'buddhist', 'islamic-umalqura', 'hebrew', 'ethiopic', 'coptic', 'indian', 'japanese', 'roc']) {
				for (const dateStyle of ['full', 'long', 'medium']) {
					const format = new Intl.DateTimeFormat(language, { dateStyle, calendar, timeZone: 'UTC' });
					for (const locale of ['en', language]) {
						kk_date.config({ locale });
						for (const day of DAYS) {
							const text = format.format(day);
							const result = read(text);
							texts++;
							if (result !== 'Invalid Date' && result !== `${new Date(day).toISOString().slice(0, 10)} 00:00:00`) {
								wrong.push(`${locale} ${language} ${calendar} "${text}": ${result}`);
							}
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(texts).toBeGreaterThan(9000);
	});
});

describe('what the locale files of moment print is read back', () => {
	afterEach(() => {
		moment.locale('en');
	});

	// (those whose names are the ones of Intl)
	test.each([
		['LL', 'es pt pt-br fr de it nl ro ca tr et da nb sv fi cs sk pl sl hr ru uk bg mk hu lt lv el vi ja ko zh-cn zh-tw id sq gl is ka hy-am kk az'],
		['LLLL', 'es pt pt-br fr de it nl ro ca tr et da nb sv fi cs sk pl sl hr ru uk bg mk hu vi ja id sq gl is hy-am'],
	])('%s', (format, locales) => {
		const wrong = [];
		let texts = 0;
		for (const locale of locales.split(' ')) {
			moment.locale(locale);
			expect(moment.locale()).toBe(locale);
			kk_date.config({ locale });
			for (let month = 0; month < 12; month++) {
				const date = moment.utc(Date.UTC(YEAR, month, 3 + 2 * month, 14, 30));
				const [text, expected] = [date.format(format), date.format(format === 'LL' ? 'YYYY-MM-DD 00:00:00' : 'YYYY-MM-DD HH:mm:ss')];
				texts++;
				if (read(text) !== (locale === 'hy-am' && isArmenianYearFirst() ? 'Invalid Date' : expected)) {
					wrong.push(`${locale} "${text}": ${read(text)}`);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(texts).toBeGreaterThan(340);
	});
});

test('what format() prints with a name is read back in the global language', () => {
	// Languages without a name for some months ("M11"), or with a numbered one that is written like a number of the date
	const NUMBERED = ['kkj', 'tok', 'kgp', 'blo', 'ksf'];
	const TEMPLATES = [
		'MMMM D, YYYY',
		'dddd, MMMM D, YYYY',
		'MMMM Do, YYYY',
		'MMMM D YYYY',
		'YYYY MMMM D',
		'YYYY, MMMM D',
		'D MMMM YYYY, dddd',
		'dddd D MMMM YYYY',
		'dddd, D. MMMM YYYY',
		'D. MMMM YYYY',
		'D MMMM, YYYY',
		'MMMM D',
		'D. MMMM',
		'dddd D MMMM',
		'D MMMM dddd',
		'MMMM, YYYY',
		'DD-MMM-YYYY',
		'DD/MMM/YYYY',
		'DD.MMM.YYYY',
		'D [de] MMMM [de] YYYY',
	];
	const wrong = [];
	let texts = 0;
	for (const language of LANGUAGES.filter((code) => !['bas', 'dua', 'lu', 'st', 'teo', ...NUMBERED].includes(code))) {
		kk_date.config({ locale: language });
		for (const template of TEMPLATES) {
			for (let month = 0; month < 12; month++) {
				const day = Date.UTC(YEAR, month, 3 + 2 * month);
				const text = new kk_date(day).format(template);
				const expected = template.includes('D') ? day : Date.UTC(YEAR, month, 1);
				texts++;
				if (read(text) !== `${new Date(expected).toISOString().slice(0, 10)} 00:00:00` && !hasNameNotRead(language, text)) {
					wrong.push(`${language} ${template} "${text}": ${read(text)}`);
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(texts).toBeGreaterThan(50000);
});

// (Vietnamese has "tháng 8" for August: 'Tháng 8 23, 2024 10:30 AM' has three numbers, and the day is one of them)
test('what format() prints with a name and a time is read back in the global language', () => {
	const DATES_IN_WORDS = ['MMMM D, YYYY', 'D MMMM YYYY', 'dddd, D MMMM YYYY', 'YYYY MMMM D', 'DD MMM YYYY'];
	const TIMES = ['HH:mm', 'HH:mm:ss', 'hh:mm A', 'h:mm a', 'HH:mm Z', 'hh:mm A Z', 'HH:mm:ss ZZ'];
	const wrong = [];
	let count = 0;
	for (const language of COMMON) {
		kk_date.config({ locale: language, timezone: 'Asia/Kolkata' });
		for (const date of DATES_IN_WORDS) {
			for (const time of TIMES) {
				for (const month of language === 'vi' ? Array.from({ length: 12 }, (_, index) => index) : [0, 4, 7, 9]) {
					const instant = Date.UTC(YEAR, month, 14 + month, 9, 30);
					const text = new kk_date(instant).format(`${date} ${time}`);
					count++;
					if (read(text) !== moment(instant).utcOffset(330).format('YYYY-MM-DD HH:mm:ss')) {
						wrong.push(`${language} ${date} ${time} "${text}": ${read(text)}`);
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(count).toBeGreaterThan(9000);
});

describe('nothing is skipped', () => {
	const expectInvalid = (texts, locales = ['en']) => {
		const valid = [];
		for (const locale of locales) {
			kk_date.config({ locale });
			valid.push(...texts.filter((text) => read(text) !== 'Invalid Date').map((text) => `${locale} "${text}": ${read(text)}`));
		}
		expect(valid).toEqual([]);
		expect(texts.length).toBeGreaterThan(2);
	};

	// Streets, squares, schools and companies are named after days
	test.each([
		[
			'es',
			[
				'Calle 2 de Mayo',
				'Avenida 9 de Julio 1200',
				'9 de Julio 1200',
				'9 de Julio 1850',
				'Av. 9 de Julio, 1850',
				'Plaza 25 de Mayo de 1810 y Belgrano',
				'Hotel 5 de Mayo de 2024',
				'del 2 de mayo de 2024',
				'desde el 2 de mayo',
				'2 al 5 de mayo de 2024',
				'2 de mayo de 2024 a 5 de junio de 2024',
				'Mayo de Julio',
			],
		],
		[
			'pt',
			[
				'Rua 25 de Março, 100',
				'Rua 25 de Março, 2024',
				'25 de Março, 1850',
				'25 de Março, 100',
				'Rua XV de Novembro',
				'XV de Novembro de 2024',
				'até 25 de março de 2026',
			],
		],
		[
			'it',
			[
				'Via XX Settembre 20',
				'Piazza 4 novembre',
				'Piazza 2 giugno, 1850',
				'Via 2 giugno 1945',
				'XX Settembre 1850',
				'2 giugno, 20',
				'dal 2 giugno 2024',
			],
		],
		['fr', ['Rue du 4 septembre', 'Place du 8 mai 1945', 'du 4 au 8 mai 2024', '4 et 8 mai 2024', 'Stade du 8 mai, 2024']],
		['de', ['Straße des 17. Juni', 'Platz des 18. März', '17. Juni Straße', '1.-5. März 2026', '1. bis 5. März 2026', 'ab 1. März', '1. März 12']],
		['hr', ['Trg 30. svibnja', 'Ulica 1. svibnja 12', '1. svibnja 12', 'od 1. svibnja 2024.']],
		['bg', ['ул. 3 март 12', 'бул. 6 септември', '3 март 120', '3-ти март 12', 'до 3 март 2024 г.', '3 март 2024 г. София', '1250.10 г.']],
		['ru', ['ул. 8 Марта, 12', '8 Марта, 12', 'с 1 января 2026 г.', '1 января 2026 года', '1 января г. Москва', '1 января в 5']],
		['el', ['Οδός 28 Οκτωβρίου 12', 'Πλατεία 25 Μαρτίου', '28ης Οκτωβρίου 12', '25 Μαρτίου 120']],
		[
			'tr',
			[
				'19 Mayıs Mahallesi',
				'15 Temmuz Meydanı',
				'Migros Mart 12',
				'30 Ağustos Caddesi, 2024',
				'Nisan 23 İlkokulu',
				'1-5 Nisan 2024',
				'Ocak 12 No 5',
				'Ağustos 23, 2024 Cuma günü',
			],
		],
		['ja', ['第2026年1月1日', '1月1日通り', '令和8年1月1日', '2026年1月1日まで', '2026年1月1日〜1月5日', '2026年13月1日', '2026年1月32日']],
		['ko', ['1월 1일까지', '서기 2026년 1월 1일', '2026년 1월 1일 출시']],
		[
			'en',
			[
				'Marketing 2024',
				'TL 1250.10',
				'May contain 5%',
				'Bruno Mars 2024',
				'Version 1.2.10',
				'2nd of March Street',
				'August 23rd Street',
				'August 23rd-25th, 2024',
				'the 5th Avenue',
				'May the 5th',
				'5 of 2024',
				'August of 2024',
				'August 23, 2024 at 5',
				'August 23, 2024 at noon',
				'August 23, 2024 at Room 10:30',
				'August 1nd, 2024',
				'August 22th, 2024',
				'August 23, 2024 at 15:04 PM',
				'August 23, 2024 at 10:30 PM 14:30',
				'August 23, 2024 at 25:04',
				'23 of the August 2024',
				'August 32nd, 2024',
				'August 0th, 2024',
			],
		],
	])('%s', (locale, texts) => {
		expectInvalid(texts, ['en', locale]);
	});

	// "here" is October in Breton, "set" September in Filipino and Italian, "out." October in Portuguese, "St" Wednesday in Czech, "M8" August in Rombo
	test('everyday words that are names in another language', () => {
		expectInvalid([
			'here 12',
			'Set 12',
			'Set 5 2024',
			'12. set',
			'5th ara',
			'5th Mac',
			'out 5, 2024',
			'16 out 2026',
			'now 5, 2024',
			'10 August St.',
			'10. August St',
			'10 August, 2024 St',
			'to, elokuu 10, 2024',
			'23.m8.2024',
			'Gwen 12',
			'Gwen 5, 2024',
			'sett 2024',
			'masa 5, 2024',
			'tháng 2 31 2024',
		]);
		// ("out." is October in Portuguese: only there, see abbreviation-periods.test.js)
		expectInvalid(['16 out 2026', 'out 16, 2026', '16 de out de 2026'], ['en', 'es']);
		// (an amount behind a date: Danish writes the time of day like that)
		expectInvalid(['23 August 2024 10.30', '23. august 2024 10.30', '23 August 2024, 10.30']);
	});

	test('a time belongs to a day', () => {
		expect(read('agosto de 2024')).toBe('2024-08-01 00:00:00');
		expectInvalid(['agosto de 2024 a las 14:30', 'agosto de 2024 14:30', 'Ağustos, 2024 14:30'], ['en', 'es', 'tr']);
	});

	test('nor is a date read from a text that is longer than any date', () => {
		const text = '23 de agosto de 2024';
		expect(read(text)).toBe('2024-08-23 00:00:00');
		expectInvalid([`${text}${'.'.repeat(120)}`, `${'x '.repeat(100)}${text}`, `${'agosto '.repeat(20000)}2024`]);
	});
});

describe('a name that is another month in a second language', () => {
	test('is read in the global language, else as the spaces and signs say, else not at all', () => {
		// listopad: October in Croatian, November in Polish and Czech
		const TEXTS = ['15. listopada 2026.', 'czwartek, 15 listopada, 2026', '15 listopada, 2026', 'listopad 15, 2026'];
		const readAll = (locale) => {
			kk_date.config({ locale });
			return TEXTS.map((text) => read(text).slice(0, 10));
		};
		expect(readAll('hr')).toEqual(['2026-10-15', '2026-11-15', '2026-10-15', '2026-10-15']);
		expect(readAll('pl')).toEqual(['2026-11-15', '2026-11-15', '2026-11-15', '2026-11-15']);
		expect(readAll('en')).toEqual(['2026-10-15', '2026-11-15', 'Invalid Da', 'Invalid Da']);
	});

	// "lis" is October in Croatian and November in Czech, "srp" July and August, and "ne" and "po" are Sunday and Monday in both
	test('is that of the global language also behind its shortest weekdays, which format() prints', () => {
		kk_date.config({ locale: 'hr' });
		const rows = [
			['ne, 5. lis 2025', '2025-10-05 00:00:00'],
			['ne 5. lis 2025', '2025-10-05 00:00:00'],
			['po, 6. lis 2025', '2025-10-06 00:00:00'],
			['ne, 6. srp 2025', '2025-07-06 00:00:00'],
			['Ne  5. Lis 2025', '2025-10-05 00:00:00'], // strftime('%a %e. %b %Y') on macOS
			['5. lis 2025 u 14:30', '2025-10-05 14:30:00'],
		];
		expect(rows.map(([text]) => [text, read(text)])).toEqual(rows);
		kk_date.config({ locale: 'cs' });
		expect([read('st 5. lis 2025'), read('5. lis 2025 v 14:30')]).toEqual(['2025-11-05 00:00:00', '2025-11-05 14:30:00']);
	});

	// (what is kept of a language that was not the global one yet does not have them: 21 August 2024 was a Wednesday, which "չք" is in Armenian)
	test('and they count from the moment on in which it is the global language', () => {
		let copy;
		jest.isolateModules(() => {
			copy = require('../index');
		});
		const inBoth = (text) =>
			['en', 'hy'].map((locale) => {
				copy.config({ timezone: 'UTC', locale });
				try {
					return new copy(text).format('YYYY-MM-DD');
				} catch ({ message }) {
					return message;
				}
			});
		expect(inBoth('օգոստոս 21, 2024')).toEqual(['2024-08-21', '2024-08-21']);
		expect(inBoth('չք, օգոստոս 21, 2024')).toEqual(['Invalid Date', '2024-08-21']);
	});

	test('what format() prints is read back in the same language, with every weekday', () => {
		const wrong = [];
		const refused = new Set();
		for (const language of LANGUAGES) {
			kk_date.config({ locale: language });
			for (const template of ['dd, D. MMM YYYY', 'dd D MMMM YYYY', 'ddd, D. MMM YYYY', 'dddd, D MMMM YYYY']) {
				for (let i = 0; i < 365; i += 13) {
					const day = Date.UTC(YEAR, 0, 1 + i);
					const text = new kk_date(day).format(template);
					const result = read(text);
					if (result === 'Invalid Date' && hasNameNotRead(language, text)) {
						continue;
					}
					if (result === 'Invalid Date') {
						refused.add(language);
					} else if (result !== `${new Date(day).toISOString().slice(0, 10)} 00:00:00`) {
						wrong.push(`${language} "${text}": ${result}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		// Persian and Central Kurdish write "5th" as a digit in the short weekdays, and Meta' "A7"
		expect([...refused].filter((language) => !['fa', 'fa-AF', 'ckb', 'mgo'].includes(language))).toEqual([]);
	});

	test('two rare languages', () => {
		// Nyakanga: July in Kinyarwanda, September in Rundi
		expect(read('2026 Nyakanga 21')).toBe('Invalid Date');
		kk_date.config({ locale: 'rw' });
		expect(read('2026 Nyakanga 21')).toBe('2026-07-21 00:00:00');
		kk_date.config({ locale: 'rn' });
		expect(read('2026 Nyakanga 21')).toBe('2026-09-21 00:00:00');
	});
});

test('the cache changes no result', () => {
	const TEXTS = [
		'23 de agosto de 2024',
		'Ağustos 23, 2024',
		'23 Ağustos, 2024 14:30',
		'lunes, 23 de agosto de 2024',
		'31 de abril de 2024',
		'9 de julio',
		'1. Mai',
		'Nisan 12',
		'here 12',
		'August 23rd, 2024',
		'August 23, 2024 at 10:30 PM',
		'23 de agosto de 2024 14:30 +03:00',
		'15. listopada 2026.',
		'listopad 15, 2026',
		'2026年1月1日木曜日',
		'So, 7. Dezember 2024',
		'1.02.2026 г.',
		'Calle 2 de Mayo',
	];
	const copies = [true, false].map((status) => {
		let copy;
		jest.isolateModules(() => {
			copy = require('../index');
		});
		copy.caching({ status });
		return copy;
	});
	let seed = 5;
	const random = (n) => {
		seed = (seed * 48271) % 2147483647;
		return seed % n;
	};
	const different = [];
	let valid = 0;
	for (let i = 0; i < 6000; i++) {
		if (random(15) === 0) {
			const settings = {
				locale: ['en', 'tr', 'hr', 'pl', 'br', 'de', 'es'][random(7)],
				timezone: ['UTC', 'Asia/Tokyo'][random(2)],
				strict: random(3) === 0,
			};
			for (const copy of copies) {
				copy.config(settings);
			}
			jest.setSystemTime(Date.UTC(YEAR + random(2), 5, 15, 12));
		}
		const text = TEXTS[random(TEXTS.length)];
		const options = [{}, { strict: true }, { timezone: 'America/New_York' }][random(3)];
		const [cached, uncached] = copies.map((copy) => {
			try {
				const date = new copy(text, options);
				return `${date.toISOString()} ${date.detected_format}`;
			} catch (error) {
				return error.message;
			}
		});
		valid += uncached === 'Invalid Date' ? 0 : 1;
		if (cached !== uncached) {
			different.push(`${text}: ${cached}, not ${uncached}`);
		}
	}
	expect(different).toEqual([]);
	expect(valid).toBeGreaterThan(4300);
	expect(copies[0].caching_status().totalHits).toBeGreaterThan(1400);
});

describe('what Intl is asked for', () => {
	const COUNTING = `
		const { DateTimeFormat } = Intl;
		const languages = [];
		Intl.DateTimeFormat = new Proxy(DateTimeFormat, { construct: (_, args) => { languages.push(args[0]); return new DateTimeFormat(...args); } });`;
	const languagesFor = (texts, before = '') =>
		runInZone(
			'UTC',
			`${before}
			languages.length = 0;
			return ${JSON.stringify(texts)}.map((text) => {
				let read = true;
				try { new kk_date(text); } catch { read = false; }
				return [read, [...new Set(languages.splice(0))].filter((language) => language !== undefined)];
			});`,
			Date.UTC(YEAR, 5, 15),
			COUNTING,
		);

	test('English and numeric texts do not ask for other languages', () => {
		const texts = [
			'August 23rd, 2024',
			'23rd of August 2024',
			'August 23, 2024 at 10:30 PM',
			'August 23, 2024 at 10:30',
			'Friday, August 23rd, 2024 14:30',
			'23.08.2024 г.',
		];
		const results = languagesFor(texts);
		expect(results.map(([isRead]) => isRead)).toEqual(texts.map(() => true));
		expect([...new Set(results.flatMap(([, asked]) => asked))]).toEqual(['en']);
	});

	test('a language is asked once', () => {
		const [first, second, third, other] = languagesFor([
			'23 de agosto de 2024',
			'24 de agosto de 2024',
			'23 de agosto de 2024',
			'1. März 2026 um 14:30',
		]);
		// all of the common ones for their names, and none of the 170 others
		expect(first[1]).toEqual(expect.arrayContaining(['es', 'pt']));
		expect(first[1].filter((language) => other_languages.includes(language))).toEqual([]);
		expect([second, third]).toEqual([
			[true, []],
			[true, []],
		]);
		expect(other[0]).toBe(true);
	});

	// ("mardi", "martes" and "janv" start like English months: each of these took a fifth of a second in every process)
	test('nor for ordinary dates of the common languages, whatever the global one is', () => {
		const texts = [
			['fr', 'mardi 6 février 2024'],
			['fr', '5 janv. 2024'],
			['fr', 'janv 5, 2024 10:30'],
			['it', 'martedì 6 febbraio 2024'],
			['es', 'martes, 6 de febrero de 2024'],
			['de', '5. Okt. 2024'],
			['da', '5. okt. 2024'],
			['cs', '5. ledna 2024 v 10:30'],
			['ar', 'الثلاثاء، 6 فبراير 2024'],
			['fa', 'سه‌شنبه 6 فوریه 2024'],
			['tr', '5 Ocak 2024 Cuma'],
			// (a remark behind a time can be a part of the day: that of a common language, else it is skipped)
			['ru', '23.08.2024 10:30 (обед)'],
			['ja', '2024-08-23 10:30 (昼食)'],
		];
		for (const locale of [undefined, 'own']) {
			for (const [language, text] of texts) {
				const [[isRead, asked]] = languagesFor([text], `kk_date.config({ locale: '${locale === undefined ? 'en' : language}' });`);
				expect([text, isRead, asked.filter((name) => other_languages.includes(name))]).toEqual([text, true, []]);
			}
		}
	});

	// (the first sentence of a visitor took a fifth of a second: all languages were asked whether one of its words is a month)
	test('no language for a text without a number, which is no date in any of them', () => {
		const texts = [
			'hello world',
			'This is a sentence, and no date at all.',
			'name.surname@example.com',
			'Ağustos',
			'Pazartesi, Ağustos',
			'mardi, mai',
			'木曜日',
			'Bealtaine',
			'Ⅷ. ½ ㉓',
		];
		for (const locale of ['tr', 'vi', 'ja']) {
			expect(languagesFor(texts, `kk_date.config({ locale: '${locale}' });`)).toEqual(texts.map(() => [false, []]));
		}
		// (the numbers of any script are some)
		const dates = ['5 Ağustos', 'mardi, mai 14, 2024', '2026年1月1日木曜日', '5 Bealtaine 2024', '٢٣ أغسطس ٢٠٢٤', '２３ August 2024'];
		const results = languagesFor(dates);
		expect(results.map(([isRead]) => isRead)).toEqual(dates.map(() => true));
		expect(results[0][1].length).toBeGreaterThan(0); // (the counter works)
	});

	test('no rare language for an id, which has more numbers than any date', () => {
		const texts = ['3f2504e0-4f89-41d3-9a0c-0305e82c3301', 'a1b2c3d4e5f6a7b8c9d0', '10:20:3a:4b:5c:6d:7e:8f'];
		const results = languagesFor(texts);
		expect(results.map(([isRead, asked]) => [isRead, asked.filter((name) => other_languages.includes(name))])).toEqual(texts.map(() => [false, []]));
		expect(languagesFor(['5 Bealtaine 2024'])[0][1]).toEqual(expect.arrayContaining(['ga'])); // (the counter works)
	});

	test('the rare languages are only asked when no common one has the name', () => {
		const texts = [
			'1 января 2026 г.',
			'четверг, 1 января 2026 г. в 14:30',
			'23 août 2024 à 14:30',
			'jeudi, mai 16, 2024',
			'2026年1月1日木曜日',
			'1. März',
			'23 Ağustos, 2024',
			'2 ta’ Jannar 2026',
		];
		const results = languagesFor(texts);
		expect(results.map(([isRead]) => isRead)).toEqual(texts.map(() => true));
		const rare = results.map(([, asked]) => asked.filter((language) => other_languages.includes(language)).length);
		expect(rare.slice(0, -1)).toEqual(Array(texts.length - 1).fill(0));
		expect(rare[texts.length - 1]).toBeGreaterThan(100);
	});

	test('nothing after prepare() with the language', () => {
		const texts = ['23 de agosto de 2024', 'viernes, 23 de agosto de 2024 14:30', 'August 23, 2024 at 10:30 PM', '23 de agosto de 2024, 2:30 p. m.'];
		expect(languagesFor(texts, "kk_date.prepare({ locales: ['es'] }); kk_date.config({ locale: 'es' });")).toEqual(texts.map(() => [true, []]));
	});
});

// (engines without parts of Intl, and one with fewer languages)
describe('in another engine', () => {
	const TEXTS = [
		'23 de agosto de 2024',
		'1 января 2026 г.',
		'2026年1月1日木曜日',
		'Ağustos 23, 2024',
		'mardi, mai 14, 2024',
		'August 23rd, 2024',
		'August 23, 2024 at 10:30 PM',
		'Calle 2 de Mayo',
	];
	const readIn = (before) =>
		runInZone(
			'UTC',
			`return ${JSON.stringify(TEXTS)}.map((text) => { try { return new kk_date(text).format('YYYY-MM-DD HH:mm'); } catch (error) { return error.message; } });`,
			undefined,
			before,
		);
	const ALL = [
		'2024-08-23 00:00',
		'2026-01-01 00:00',
		'2026-01-01 00:00',
		'2024-08-23 00:00',
		'2024-05-14 00:00',
		'2024-08-23 00:00',
		'2024-08-23 22:30',
		'Invalid Date',
	];

	test('with everything', () => {
		expect(readIn('')).toEqual(ALL);
	});

	test('without formatToParts() only the orders without words of a language are read', () => {
		const expected = ALL.map((date, i) => (i < 3 ? 'Invalid Date' : date));
		expected[0] = '2024-08-23 00:00'; // ("de" is known without asking)
		expect(readIn('Intl.DateTimeFormat.prototype.formatToParts = undefined;')).toEqual(expected);
	});

	// (Chrome before 76, Safari before 14.1)
	test('without dateStyle and timeStyle', () => {
		const before = `
			const { DateTimeFormat } = Intl;
			Intl.DateTimeFormat = new Proxy(DateTimeFormat, { construct: (_, [locale, { dateStyle, timeStyle, ...options } = {}]) => new DateTimeFormat(locale, options) });`;
		expect(readIn(before)).toEqual(ALL);
	});

	test('with only English', () => {
		const before = "Intl.DateTimeFormat.supportedLocalesOf = (locales) => [].concat(locales).filter((locale) => locale.startsWith('en'));";
		expect(readIn(before)).toEqual(ALL.map((date, i) => (i < 5 ? 'Invalid Date' : date)));
	});
});

describe('the timezone behind the time of Intl', () => {
	// The texts are those of Intl, which prints them for a known instant. The offsets are UTC-5, UTC-4, UTC+3 and UTC+5:30
	const ZONES = ['UTC', 'America/Bogota', 'America/New_York', 'Europe/Istanbul', 'Asia/Kolkata'];
	// Danish, Finnish and Indonesian have dots in the time ("07.30.45 UTC+5.30"), French, Swedish and Estonian the minus sign of
	// mathematics, Croatian and Slovenian a space ("GMT +3"), Czech, Romanian and Spanish words that are weekdays elsewhere ("v", "la")
	const LANGUAGES = [
		'en',
		'en-CA',
		'tr',
		'de',
		'fr',
		'es',
		'es-MX',
		'it',
		'pt',
		'nl',
		'cs',
		'ro',
		'hr',
		'sl',
		'sv',
		'da',
		'nb',
		'fi',
		'et',
		'id',
		'ms',
		'ru',
		'uk',
		'pl',
		'ja',
	];
	const instants = Array.from({ length: 24 }, (_, i) => Date.UTC(2025, i % 12, 1 + ((i * 5) % 28), i % 2 === 0 ? 2 : 21, 5, 9));
	const read = (text, options) => {
		try {
			return new kk_date(text, options).getTime();
		} catch (error) {
			return error.message;
		}
	};

	test.each(LANGUAGES)('%s: with and without strict', (language) => {
		const wrong = [];
		for (const timeZone of ZONES) {
			for (const dateStyle of ['full', 'long']) {
				const { format } = new Intl.DateTimeFormat(language, { dateStyle, timeStyle: 'long', timeZone, calendar: 'gregory' });
				for (const instant of instants) {
					const text = format(instant);
					// (some versions have "IST" in Canada, which is the timezone of three countries, and so of none)
					const expected = text.endsWith(' IST') ? 'Invalid Date' : instant;
					for (const strict of [false, true]) {
						const result = read(text, { strict, timezone: 'Asia/Tokyo' });
						if (result !== expected) {
							wrong.push(`${text}, strict ${strict}: ${result}`);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
	});

	test.each(['en-CA', 'cs', 'es-MX', 'ro', 'fr', 'da', 'he', 'el'])('%s: strict wants the right weekday', (language) => {
		const text = (instant) => new Intl.DateTimeFormat(language, { dateStyle: 'full', timeStyle: 'long', timeZone: 'UTC' }).format(instant);
		const weekday = (instant) => new Intl.DateTimeFormat(language, { weekday: 'long', timeZone: 'UTC' }).format(instant);
		for (const instant of instants) {
			const other = text(instant).replace(weekday(instant), weekday(instant + 86400000));
			expect(other).not.toBe(text(instant));
			expect([other, read(other), read(other, { strict: true })]).toEqual([other, instant, 'Invalid Date']);
		}
	});
});

// The guide said that these texts are read, but in 27 of 62 languages they were not: other signs and spaces in the offset ("UTC−5", "GMT +3",
// "UTC+5.30"), words in front of the time, names that are only asked for at last. (The most common languages are above)
test('what Intl prints with the offset of a timezone is read in more languages than those', () => {
	const instantOf = (text, options) => {
		try {
			return new kk_date(text, options).toISOString();
		} catch (error) {
			return error.message;
		}
	};
	// (not Macedonian: Node.js 22.0 has "1.1.2025, во 02:05:09 UTC" there, without the name of a month)
	const LANGUAGES = 'af be bs ca cy el fil fo he hu hy is ka lt lv ms sk sl sr sw ur zh zu'.split(' ');
	const wrong = [];
	for (const language of LANGUAGES) {
		for (const timeZone of ['UTC', 'America/Bogota', 'Europe/Istanbul', 'Asia/Kolkata']) {
			for (const dateStyle of ['full', 'long', 'medium']) {
				const { format } = new Intl.DateTimeFormat(language, { dateStyle, timeStyle: 'long', timeZone, calendar: 'gregory' });
				for (let month = 0; month < 12; month++) {
					const instant = Date.UTC(2025, month, 1 + ((month * 5) % 28), month % 2 === 0 ? 2 : 21, 5, 9);
					const text = format(instant);
					for (const strict of [false, true]) {
						const result = instantOf(text, { strict, timezone: 'Asia/Tokyo' });
						if (result !== new Date(instant).toISOString()) {
							wrong.push(`${language}, strict ${strict}: ${text}: ${result}`);
						}
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
});

// "Enero 3, 2024 sa 2:25 PM": "sa" is "at" in Cebuano, and a short Saturday elsewhere: strict refused the text on six days of the week
test('the word in front of a time with AM or PM is no weekday, either', () => {
	const wrong = [];
	for (const language of ['ceb', 'en', 'es-US', 'fil', 'ro']) {
		kk_date.config({ locale: language });
		for (const dateStyle of ['full', 'long']) {
			const { format } = new Intl.DateTimeFormat(language, { dateStyle, timeStyle: 'short', timeZone: 'UTC', hour12: true });
			for (let day = 1; day <= 7; day++) {
				const instant = Date.UTC(2024, 0, day, 14, 25);
				for (const strict of [false, true]) {
					let read;
					try {
						read = new kk_date(format(instant), { strict }).getTime();
					} catch (error) {
						read = error.message;
					}
					if (read !== instant) {
						wrong.push(`${language}, strict ${strict}: ${format(instant)}: ${read}`);
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
});

// The comma is taken in every language, so that it does not decide which month "listopada" is. To take it in none would do that as well, but
// make these texts invalid
test('a comma at the end does not make a date in the words of a language invalid', () => {
	for (const locale of ['en', 'tr', 'pl', 'hr']) {
		kk_date.config({ timezone: 'UTC', locale });
		for (const text of [
			'23 août 2024',
			'23 Ağustos 2024',
			'Ağustos 23, 2024',
			'23 de agosto de 2024',
			'23. kolovoza 2024.',
			'23 sierpnia 2024',
			'23 серпня 2024',
			'2024年8月23日',
			'23 August 2024',
		]) {
			for (const end of ['', ',']) {
				expect([locale, text + end, read(text + end)]).toEqual([locale, text + end, '2024-08-23 00:00:00']);
			}
		}
	}
	for (const [locale, expected] of [
		['pl', '2026-11-08 00:00:00'],
		['hr', '2026-10-08 00:00:00'],
	]) {
		kk_date.config({ timezone: 'UTC', locale });
		expect([locale, read('8 listopada 2026,')]).toEqual([locale, expected]);
	}
});

// Behind the name of a month these words come from Intl (word-order.test.js); behind a date of numbers they are a list of kk-date.
describe('the words of a time behind a date of numbers', () => {
	const readBoth = (text) => [read(text), read(text, { strict: true })];
	const LANGUAGES = 'be bg bs ca cs da de el en es et fi fo fr hr id is it nl no pt ro ru sk sl sq sv uk vi'.split(' ');
	const DAY = Date.UTC(2026, 0, 5, 14, 30);

	test('"at" as Intl writes it, in the languages of Europe, Indonesian and Vietnamese', () => {
		const words = new Set();
		// (Intl of Node.js 22.0 writes a comma in some of them)
		const rows = LANGUAGES.flatMap((language) => {
			const options = { dateStyle: 'long', timeStyle: 'short', calendar: 'gregory', numberingSystem: 'latn', hourCycle: 'h23', timeZone: 'UTC' };
			const parts = new Intl.DateTimeFormat(language, options).formatToParts(DAY);
			const between = parts[parts.findIndex(({ type }) => type === 'hour') - 1].value;
			// ("г." and "р." belong to the year)
			const word = between.replace(/^[\s.,]*(?:[гр]\.)?[\s,]*/u, '').trim();
			words.add(word);
			return word === '' ? [] : [[`${language}: 23.08.2024 ${word} 14:30`, word]];
		});
		expect(rows.length).toBeGreaterThan(20);
		const EXPECTED = '2024-08-23 14:30:00';
		expect(rows.map(([text, word]) => [text, ...readBoth(`23.08.2024 ${word} 14:30`)])).toEqual(rows.map(([text]) => [text, EXPECTED, EXPECTED]));
		expect([...words]).toEqual(expect.arrayContaining(['um', 'à', 'às', 'om', 'kl.', 'klo', 'στις', 'в', 'pukul', 'lúc']));
	});

	test.each([
		['Greek, at one', '23.08.2024 στη 1:30', '01:30:00'],
		['Spanish', '23.08.2024 a las 14:30'],
		['Spanish, at one', '23.08.2024 a la 1:30', '01:30:00'],
		['Czech, in front of a two', '23.08.2024 ve 2:30', '02:30:00'],
		['Slovak, in front of a four', '23.08.2024 vo 4:30', '04:30:00'],
		['Bulgarian, in front of a two', '23.08.2024 във 2:30', '02:30:00'],
		['Ukrainian, in front of an eleven', '23.08.2024 об 11:30', '11:30:00'],
		['Norwegian, in full', '23.08.2024 klokken 14:30'],
		['Icelandic, in full', '23.08.2024 klukkan 14:30'],
		['Polish', '23.08.2024 godz. 14:30'],
		['Latvian', '23.08.2024 plkst. 14:30'],
		['Indonesian', '23.08.2024 jam 14:30'],
		// the word for the hour behind it
		['German', '23.08.2024 14:30 Uhr'],
		['Dutch', '23-08-2024 14:30 uur'],
		['Spanish and Portuguese', '23.08.2024 14:30 h'],
		['Spanish, with seconds and a period', '23.08.2024 14:30:15 h.', '14:30:15'],
		['Argentina', '23-08-2024 14:30 hs'],
		['English', '2024-08-23 14:30 hrs'],
		['English, one hour', '2024-08-23 1:30 hr', '01:30:00'],
	])('%s: %s', (_name, text, time = '14:30:00') => {
		expect(readBoth(text)).toEqual([`2024-08-23 ${time}`, `2024-08-23 ${time}`]);
	});
});

// What Intl prints in Asturian, Maltese and others, with the words and endings they have in a date. (word-order.test.js asks for all common
// languages, but only for more than three of these, and most of them are read without these words)
test('most dates of the languages that are not common are read when English is the global one, and none is another date', () => {
	const languages = other_languages.filter((language) => Intl.DateTimeFormat.supportedLocalesOf([language]).length > 0);
	expect(languages.length).toBeGreaterThan(150);
	const wrong = [];
	const isRead = languages.filter((language) => {
		const format = new Intl.DateTimeFormat(language, { dateStyle: 'full', calendar: 'gregory', numberingSystem: 'latn', timeZone: 'UTC' });
		const results = ['2026-01-13', '2026-08-20'].map((day) => {
			const text = format.format(Date.parse(day));
			const result = read(text);
			if (result !== 'Invalid Date' && result !== `${day} 00:00:00`) {
				wrong.push(`${language} "${text}": ${result}`);
			}
			return result;
		});
		return !results.includes('Invalid Date');
	});
	expect(wrong).toEqual([]);
	// (145 of 170, and 73 without the words of these languages)
	expect(isRead.length / languages.length).toBeGreaterThan(0.7);
	expect(isRead).toEqual(expect.arrayContaining(['ast', 'mt']));
});
