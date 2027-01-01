const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { format_types } = require('../constants');

// One sign of a pattern, one entry of a list, the end of a range: small mistakes were made in the rules on purpose, one at a time, and these are the
// ones that changed an answer without any other test noticing. The expected dates are what the texts say, the weekdays those of the calendar.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';

beforeEach(() => {
	jest.useFakeTimers({ now: Date.UTC(2024, 5, 15, 12) });
	kk_date.config({ timezone: 'UTC', locale: 'en', weekStartDay: 0 });
});
afterEach(() => jest.useRealTimers());
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' }));

const read = (...args) => {
	try {
		return new kk_date(...args).format('YYYY-MM-DD HH:mm:ss').replace(/(?: 00:00)?:00$/, '');
	} catch (error) {
		return error.message;
	}
};

describe('what is read', () => {
	test.each([
		// "mai", "maj" and "mei" are whole names, and a word of other letters than the Latin ones is no everyday word in English
		['en', '2024-mai-05', '2024-05-05'],
		['en', 'mei/2024', '2024-05-01'],
		['en', '12 қаң 2024', '2024-01-12'],
		// a day of two digits and a weekday, without a year
		['fr', '23 août vendredi', '2024-08-23'],
		['ru', '21 Μαΐου Tuesday', '2024-05-21'],
		// "am" is "at" in Welsh: this is half past twelve at noon
		['cy', '23 Awst 2026 am 12:30', '2026-08-23 12:30'],
		// "AM" in front of it is half past midnight
		['cy', 'Mai 13, 1999 AM 12:26', '1999-05-13 00:26'],
		// "ma" is "mardi", and in another language a name of the time before Christ: 22 September 2026 is a Tuesday
		['fr', 'ma 9/22/26', '2026-09-22'],
		// an English abbreviation with its period, and one of four letters in front of a short weekday
		['es', '19-Apr.-31', '2031-04-19'],
		['vi', '13 Sept 2024, Fr', '2024-09-13'],
		// "mar" is "martes" in front of a day in numbers, and this was a Tuesday
		['es', 'mar, 27.08.1850', '1850-08-27'],
		// a whole weekday and "AM" are no name of an era, in front of a year of the Middle Ages either
		['cs', 'Wednesday AM 11:06 1200-12-13', '1200-12-13 11:06'],
		// the comma of Arabic
		['ar', '14:30، الجمعة، 23 أغسطس 2024', '2024-08-23 14:30'],
		// two digits of a year in a log, and none of them behind the time
		['en', '10/Oct/00:13:55:36 -0700', '2000-10-10 20:55:36'],
		['en', '10-Aug-24:10:30:00', '2024-08-10 10:30'],
		// the order of C, with an offset of two digits
		['tr', 'Cum 23 Ağu 10:30:00 GMT+10 2024', '2024-08-23 00:30'],
		// a month and a day of one digit behind a weekday that is a month as well
		['es', 'mar 2026-8-18', '2026-08-18'],
		['es', 'mar. 2026/8/18 10:30', '2026-08-18 10:30'],
		['it', '05:34 mar. 10/8/2024', '2024-10-08 05:34'],
		// a weekday behind a time with PM
		['en', '23.08.2024 2:30 PM Friday', '2024-08-23 14:30'],
		['en', '2024-08-23 2:30 p.m. Fri', '2024-08-23 14:30'],
		// the typographic apostrophe
		['tr', 'Eki ’24', '2024-10-01'],
		// "Du." is Thursday in Swiss German, also in capitals
		['en', 'DU. 10:30 22.08.2024', '2024-08-22 10:30'],
		// a part of the day of the global language ("SA", "TO": before noon) behind a weekday of English
		['vi', 'Fri SA 2:30 23.08.2024', '2024-08-23 02:30'],
		['uz', 'Fri TO 12:30 23.08.2024', '2024-08-23 00:30'],
		// a choice between the two is a label
		['en', 'a.m./p.m.: 10:30 23.08.2024', '2024-08-23 10:30'],
		// "T" is Tuesday in Estonian, but not in front of a time: this was a Wednesday
		['et', 'T 9:05 21.08.2024', '2024-08-21 09:05'],
		// "ut" is that in Slovak, but not in capitals behind a time: this was a Friday
		['sk', '7:31 UT, 1999.02.12', '1999-02-12 07:31'],
		// the minutes of an offset between parentheses
		['en', '2024-08-23 10:30 (GMT+05:45)', '2024-08-23 04:45'],
		// "Anna" is Friday in Turkmen, and this was a Tuesday
		['en', '2024-08-20 (Anna)', '2024-08-20'],
		// no abbreviation of a timezone has seven letters
		['cv', '2024-08-23 10:30 (ABCDEFG)', '2024-08-23 10:30'],
		// the first year whose date is read with a space in front of the time
		['en', '0100-08-23 10:30', '0100-08-23 10:30'],
	])('%s: "%s"', (locale, text, expected) => {
		kk_date.config({ locale });
		expect([read(text), read(text, { strict: true })]).toEqual([expected, expected]);
	});

	test.each([
		['tr', '3.8.2024 Pazartesi', '2024-08-03'], // (a Saturday)
		['en', '2024-08-23 2:30 PM Mon', '2024-08-23 14:30'],
		['en', 'Report 金曜日 2024/08/05', '2024-08-05'],
		['en', 'Tarih: Çar 05.08.2024', '2024-08-05'],
		['en', 'Meeting Mon January 5, 2024', '2024-01-05'],
		['tr', 'Mon. 23.08.2024', '2024-08-23'],
		['en', '23 août 2024 (mar)', '2024-08-23'],
		['en', '23 ağustos 2024 (Pzt)', '2024-08-23'],
		['es', '(mer.) 20.10.2024', '2024-10-20'],
		['en', '1999-12-3, Sunday', '1999-12-03'],
		['et', 'T apr 24 04:28:00 1999', '1999-04-24 04:28'],
		['sk', 'Di 13 Juni 2024', '2024-06-13'], // (a Thursday)
		['el', 'so 15 lis 1850', '1850-11-15'], // (a Friday)
	])('%s: "%s" names another weekday, which only strict refuses', (locale, text, expected) => {
		kk_date.config({ locale });
		expect([read(text), read(text, { strict: true })]).toEqual([expected, INVALID]);
	});

	// ("Thứ 3" is Tuesday, "Thứ 2" Monday; "Th 3" and "Th 2" in older data)
	test('a weekday with a number in Vietnamese is no day', () => {
		kk_date.config({ locale: 'vi' });
		const [monday, tuesday] = [19, 20].map((day) =>
			new Intl.DateTimeFormat('vi', { weekday: 'short', timeZone: 'UTC' }).format(Date.UTC(2024, 7, day)),
		);
		expect(monday).toMatch(/ 2$/);
		expect([`${tuesday}, 20.08.2024 10:30`, `${monday} 20.08.2024`].map((text) => [read(text), read(text, { strict: true })])).toEqual([
			['2024-08-20 10:30', '2024-08-20 10:30'],
			['2024-08-20', INVALID],
		]);
	});

	// (before Christ, and "listopada" October in Croatian and November in Polish)
	test.each([
		['tr', 'Milattan Önce 2031-02-07'],
		['tr', 'Milattan Önce 3/19/2024'],
		['tr', 'Milattan Önce Mar 25 2024'],
		['et', '15-listopada-2026'],
		['ro', '2031-listopada-17'],
	])('%s: "%s" is no date', (locale, text) => {
		kk_date.config({ locale });
		expect([read(text), read(text, { strict: true })]).toEqual([INVALID, INVALID]);
	});

	test('two days or a time with a point behind a month, and a year below 100, are no date', () => {
		const texts = ['Jan 5/99', 'Nov. 8-13', 'May 12-10', 'August 23/24', 'Mar 14.30', 'Aug (x) 12-24', '0099-08-23 10:30'];
		expect(texts.map((text) => [text, read(text)])).toEqual(texts.map((text) => [text, INVALID]));
	});
});

test('an ordinal of one digit', () => {
	for (const [text, format] of [
		['2nd August 2024', 'Do MMMM YYYY'],
		['2nd Aug 2024', 'Do MMM YYYY'],
	]) {
		expect([read(text), read(text, format), kk_date.isValid(text, format), kk_date.isValid(text, format, true)]).toEqual([
			'2024-08-02',
			'2024-08-02',
			true,
			true,
		]);
	}
});

test('a text of a predefined format has nothing in front of it and nothing behind it', () => {
	const wrong = [];
	const formats = Object.keys(format_types);
	for (const format of formats) {
		const text = new kk_date('2024-08-23T10:30:45.123Z').format(format);
		for (const isStrict of [false, true]) {
			// (a letter could be one of a name: by default only the shape of a name is checked)
			const answers = [text, `_${text}`, `_ ${text}`, `Foo 5 ${text}`, `${text}_`, `${text} _`].map((each) =>
				kk_date.isValid(each, format, isStrict),
			);
			if (answers.join() !== 'true,false,false,false,false,false') {
				wrong.push([format, isStrict, ...answers]);
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(formats.length).toBeGreaterThan(50);
});

// "listopada" is October in Croatian and November in Polish, and "pon" Monday in both
describe('a month of two languages without a day or a year', () => {
	test('in a template', () => {
		// (nothing says which of the two it is, but it is one of them)
		expect(kk_date.isValid('pon listopada 2024', 'ddd MMMM YYYY', true)).toBe(true);
		// only October has a 31st
		expect(kk_date.isValid('Monday 31 listopada', 'dddd D MMMM', true)).toBe(true);
		expect(kk_date.isValid('Monday 32 listopada', 'dddd D MMMM', true)).toBe(false);
	});

	test('the weekday is that of this year', () => {
		// (21 October 2024 was a Monday, and 21 November a Thursday)
		expect(read('21 listopada pon', 'DD MMMM dddd')).toBe('2024-10-21');
		expect(read('21 listopada Thursday', 'DD MMMM dddd')).toBe('2024-11-21');
	});
});

test('each of the signs of Arabic that nobody has to write, at every place of a name', () => {
	kk_date.config({ locale: 'ar' });
	const name = 'يناير';
	const sameLetters = new Intl.Collator('ar', { sensitivity: 'base' });
	const signs = [0x640, 0x64b, 0x64c, 0x64d, 0x64e, 0x64f, 0x650, 0x651, 0x652, 0x200c, 0x200d].map((code) => String.fromCodePoint(code));
	const wrong = [];
	for (const sign of signs) {
		for (let i = 1; i <= name.length; i++) {
			const spelling = name.slice(0, i) + sign + name.slice(i);
			const text = `15 ${spelling} 2024`;
			const answers = [read(text), read(text, 'DD MMMM YYYY'), kk_date.isValid(text, 'DD MMMM YYYY', true), sameLetters.compare(spelling, name)];
			if (answers.join() !== '2024-01-15,2024-01-15,true,0') {
				wrong.push([sign.codePointAt(0).toString(16), i, ...answers]);
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(signs).toHaveLength(11);
});

// "پي" is Thursday in Pashto. With the yeh of Persian it is also the beginning of Monday in Urdu, a common language, whose meaning does not hide the other
test('a short name in Arabic letters that two languages have', () => {
	const thursday = new kk_date('2024-08-22').config({ locale: 'ps' }).format('dd');
	const isDay = (day, name) => kk_date.isValid(`2024-08-${day} ${name}`, 'YYYY-MM-DD dd', true);
	expect(new Intl.DateTimeFormat('ps', { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2024, 7, 22)).startsWith(thursday)).toBe(true);
	expect([thursday, thursday.replace('\u064a', '\u06cc')].map((name) => [22, 23].map((day) => isDay(day, name)))).toEqual(
		Array(2).fill([true, false]),
	);
	expect(new Intl.DateTimeFormat('ur', { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2024, 7, 19)).startsWith('\u067e\u06cc')).toBe(true);
	expect(isDay(19, '\u067e\u06cc')).toBe(true);
});

// (src/locale/eras.js has a table of them)
test('the name of a calendar in front of the first and the last year the dates from 1800 to 2199 have in it', () => {
	// The languages whose name of the era is a word of its own
	const CALENDARS = { 'islamic-civil': 'tr', persian: 'fa', buddhist: 'th', hebrew: 'he', ethioaa: 'en', coptic: 'en', indian: 'en' };
	const answers = Object.entries(CALENDARS).flatMap(([calendar, language]) => {
		const partOf = (wanted, locale, date) =>
			new Intl.DateTimeFormat(locale, { calendar, era: 'long', year: 'numeric', timeZone: 'UTC' })
				.formatToParts(date)
				.find(({ type }) => type === wanted).value;
		// (from 1800 on, a year can be one of today: only the Indian calendar has it now. The Coptic one is there in 2084)
		const dates = [Date.UTC(1800, 0, 1), ...(calendar === 'coptic' ? [] : [Date.UTC(2199, 11, 31)])];
		return dates.map((date) => {
			kk_date.config({ locale: language }); // (the names count in their own language)
			const text = `${partOf('era', language, date)} ${partOf('year', 'en', date)}-02-05`;
			return [text, read(text)];
		});
	});
	expect(answers).toEqual(answers.map(([text]) => [text, INVALID]));
	// (the year 1214 of the Islamic calendar is 1799 and 1800)
	expect(answers.map(([text]) => text)).toEqual(expect.arrayContaining(['Hicri 1214-02-05', 'Hicri 1626-02-05']));
});

test('half a second is "now", also over the end of a year', () => {
	const midnight = Date.UTC(2027, 0, 1);
	jest.setSystemTime(midnight - 200);
	expect(new kk_date(new Date(midnight + 100)).fromNow()).toBe('now');
	expect(new kk_date(new Date(midnight - 500)).fromNow()).toBe('now');
	kk_date.config({ locale: 'de' });
	expect(new kk_date(new Date(midnight + 100)).fromNow()).toBe('jetzt');
});

test('the last instant there is has a timezone with a name', () => {
	const nameAt = (ms) => new Intl.DateTimeFormat('en', { timeZone: 'Asia/Tokyo', timeZoneName: 'long' }).formatToParts(ms).at(-1).value;
	for (const ms of [-8.64e15, 8.64e15]) {
		expect(new kk_date(new Date(ms)).tz('Asia/Tokyo').format('zzz')).toBe(nameAt(ms));
	}
});

// (it was looked for among the weekdays of all 250 languages: 0.3 s, once in every process)
test('the name of the timezone in the text of a Date is no weekday', () => {
	const { DateTimeFormat } = Intl;
	const languages = new Set();
	Intl.DateTimeFormat = new Proxy(DateTimeFormat, {
		construct: (target, args) => {
			languages.add(String(args[0]));
			return new target(...args);
		},
	});
	try {
		jest.isolateModules(() => {
			const own = require('../index');
			own.config({ timezone: 'Europe/Berlin', locale: 'en' });
			for (const text of [
				'Fri Aug 23 2024 12:30:00 GMT+0200 (Central European Summer Time)',
				'2024-08-23 12:30 (GMT+02:00)',
				'2024-08-23 12:30 (5)',
			]) {
				expect([text, new own(text, { strict: true }).toISOString()]).toEqual([text, '2024-08-23T10:30:00.000Z']);
			}
		});
	} finally {
		Intl.DateTimeFormat = DateTimeFormat;
	}
	expect(languages.size).toBeGreaterThan(0);
	expect(languages.size).toBeLessThan(100); // (the common ones)
});
