const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const { DateTime } = require('luxon');
const moment = require('moment-timezone');
const kk_date = require('../index');

// What strict isValid() says about templates whose fields depend on one another: weeks and their years, weekdays and the date, a field that is there
// twice. The expected values come from the calendar (Date in UTC), and from Luxon and moment where they look at the same.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const DAY = 86400000;
const WEEK_STARTS = [0, 1, 6];

beforeEach(() => kk_date.config({ timezone: 'UTC', locale: 'en', weekStartDay: 0 }));
afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', weekStartDay: 0 });
	moment.locale('en');
});

const isStrict = (text, template) => kk_date.isValid(text, template, true);
const pad = (number) => String(number).padStart(2, '0');

/** moment with weeks that start on a day, the first one being that of 1 January. */
function localeOf(weekStartDay) {
	const name = `fields-${weekStartDay}`;
	moment.defineLocale(name, { parentLocale: 'en', week: { dow: weekStartDay, doy: 7 + weekStartDay - 1 } });
	moment.locale('en'); // (defineLocale() also selects it)
	return name;
}
const locales = new Map(WEEK_STARTS.map((weekStartDay) => [weekStartDay, localeOf(weekStartDay)]));

describe('the short year of a week', () => {
	const YEARS = Array.from({ length: 100 }, (_, i) => 1969 + i); // (those two digits stand for)

	test('GG: has the weeks of that year, as GGGG', () => {
		const wrong = [];
		let valid53 = 0;
		for (const year of YEARS) {
			const weeks = DateTime.utc(year, 7, 1).weeksInWeekYear;
			valid53 += weeks === 53 ? 1 : 0;
			for (const week of [1, 52, 53]) {
				for (const [text, template] of [
					[`${pad(year % 100)}-W${pad(week)}`, 'GG-[W]WW'],
					[`${year}-W${pad(week)}`, 'GGGG-[W]WW'],
					[`${week}/${pad(year % 100)}`, 'W/GG'],
				]) {
					if (isStrict(text, template) !== week <= weeks) {
						wrong.push(`${text} (${template}): ${year} has ${weeks} weeks`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(valid53).toBeGreaterThan(15);
	});

	test.each(WEEK_STARTS)('gg: the same with weeks that start on day %i', (weekStartDay) => {
		kk_date.config({ weekStartDay });
		const wrong = [];
		let valid53 = 0;
		for (const year of YEARS) {
			const weeks = moment.utc([year, 6, 1]).locale(locales.get(weekStartDay)).weeksInYear();
			valid53 += weeks === 53 ? 1 : 0;
			for (const week of [1, 52, 53]) {
				for (const [text, template] of [
					[`${pad(year % 100)}-${pad(week)}`, 'gg-ww'],
					[`${year}-${pad(week)}`, 'gggg-ww'],
					[`${week}/${pad(year % 100)}`, 'w/gg'],
				]) {
					if (isStrict(text, template) !== week <= weeks) {
						wrong.push(`${text} (${template}): ${year} has ${weeks} weeks`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(valid53).toBeGreaterThan(15);
	});

	test('is not that of the calendar: 1 January can be in the last week of the year before', () => {
		expect(DateTime.utc(2021, 1, 1).toFormat('kkkk-WW')).toBe('2020-53');
		for (const [text, template, expected] of [
			['2021-01-01 20-W53', 'YYYY-MM-DD GG-[W]WW', true],
			['2021-01-01 21-W53', 'YYYY-MM-DD GG-[W]WW', false],
			['21-01-01 20-W53', 'YY-MM-DD GG-[W]WW', true],
			['01.01.2021 53/20', 'DD.MM.YYYY W/GG', true],
			// (the week-year is the one next to the year: these are 1964, 1799 and 1699)
			['1965-01-01 64-W53', 'YYYY-MM-DD GG-[W]WW', true],
			['1965-01-01 65-W53', 'YYYY-MM-DD GG-[W]WW', false],
			['1700-01-01 99-W53', 'YYYY-MM-DD GG-[W]WW', DateTime.utc(1699, 7, 1).weeksInWeekYear === 53],
			// (a week that is not that of the date is taken, but not one its year does not have)
			['2021-06-15 22-53', 'YYYY-MM-DD gg-ww', true],
			['2021-06-15 21-53', 'YYYY-MM-DD gg-ww', false],
		]) {
			expect([text, isStrict(text, template)]).toEqual([text, expected]);
		}
	});

	test('is the one next to that of the calendar, up to 49 years away', () => {
		const wrong = [];
		let valid = 0;
		for (const year of [1965, 1999, 2000, 2024, 2051]) {
			for (let weekYear = year - 49; weekYear <= year + 49; weekYear++) {
				const text = `${year}-06-15 ${pad(weekYear % 100)}-W53`;
				const expected = moment.utc([weekYear, 6, 1]).isoWeeksInYear() === 53;
				valid += expected ? 1 : 0;
				if (isStrict(text, 'YYYY-MM-DD GG-[W]WW') !== expected) {
					wrong.push(text);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(valid).toBeGreaterThan(86);
	});

	// (kk-date has refused some of the texts it had written)
	test('the days around every New Year from 1701 to 2198, as they are written', () => {
		const wrong = [];
		for (const weekStartDay of WEEK_STARTS) {
			kk_date.config({ weekStartDay });
			for (let year = 1701; year <= 2198; year++) {
				for (let offset = -4; offset <= 3; offset++) {
					const date = moment.utc(Date.UTC(year, 0, 1) + offset * DAY).locale(locales.get(weekStartDay));
					for (const template of ['YYYY-MM-DD GG-[W]WW-E', 'YYYY-MM-DD gg-ww e', 'YYYY-MM-DD GGGG-[W]WW gggg-ww']) {
						const text = date.format(template);
						if (!isStrict(text, template) || new kk_date(date.toDate()).format(template) !== text) {
							wrong.push(`${text} (${template}, ${weekStartDay})`);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
	});
});

// 1 January 2027 is a Friday, in week 53 of 2026: without GGGG the text only has the year of the date
describe('the week 53 of a date in January', () => {
	const TEMPLATES = ['DD.MM.YYYY [KW] W', 'YYYY-MM-DD [W]WW', 'D MMMM YY, Wo', 'YYYY-MM [W]WW', 'YYYY-DDDD W', 'YYYY [Q]Q W', 'YYYY Qo W'];

	test.each(TEMPLATES)('%s: every day is valid as it is written', (template) => {
		const refused = [];
		let january = 0;
		for (let year = 1970; year <= 2067; year++) {
			for (let offset = -4; offset <= 3; offset++) {
				const date = DateTime.utc(year, 1, 1).plus({ days: offset });
				january += date.month === 1 && date.weekNumber === 53 ? 1 : 0;
				const text = new kk_date(date.toJSDate()).format(template);
				// (Luxon calculates the week)
				expect([text, Number(/(\d+)\D*$/.exec(text)[1])]).toEqual([text, date.weekNumber]);
				if (!isStrict(text, template)) {
					refused.push(text);
				}
			}
		}
		expect(refused).toEqual([]);
		expect(january).toBeGreaterThan(48); // (1, 2 or 3 January, of every fifth or sixth year)
	});

	test('it is none of another date of a year with 52 weeks', () => {
		expect([2020, 2021, 2022].map((year) => DateTime.utc(year, 7, 1).weeksInWeekYear)).toEqual([53, 52, 52]);
		for (const [text, template, expected] of [
			['2021-01-03 53', 'YYYY-MM-DD W', true],
			['2021-01-04 53', 'YYYY-MM-DD W', false],
			['2021-02-01 53', 'YYYY-MM-DD W', false],
			['2021-12-31 53', 'YYYY-MM-DD W', false],
			['2022-01-01 53', 'YYYY-MM-DD W', false], // (2021 has 52, too)
			['2021-003 53', 'YYYY-DDDD W', true],
			['2021-004 53', 'YYYY-DDDD W', false],
			['2021 Q2 53', 'YYYY [Q]Q W', false],
			['2021 53', 'YYYY W', false], // (nothing but the year: moment, too)
			['2020 53', 'YYYY W', true],
			['2021-01-01 2021 53', 'YYYY-MM-DD GGGG W', false],
			['2021-01-01 2020 53', 'YYYY-MM-DD GGGG W', true],
		]) {
			expect([text, isStrict(text, template)]).toEqual([text, expected]);
		}
	});
});

describe('a weekday', () => {
	const ordinal = (number) => `${number}${['th', 'st', 'nd', 'rd'][number] ?? 'th'}`;
	const FIELDS = {
		d: { values: [0, 1, 2, 3, 4, 5, 6], of: (weekday) => weekday },
		do: { values: [0, 1, 2, 3, 4, 5, 6].map(ordinal), of: (weekday) => ordinal(weekday) },
		E: { values: [1, 2, 3, 4, 5, 6, 7], of: (weekday) => weekday || 7 },
		e: { values: [0, 1, 2, 3, 4, 5, 6], of: (weekday, weekStartDay) => (weekday - weekStartDay + 7) % 7 },
	};

	// (moment takes any number for E and e)
	test.each(Object.keys(FIELDS))('%s: of seven, one is that of a date', (token) => {
		const { values, of } = FIELDS[token];
		const wrong = [];
		let count = 0;
		for (const weekStartDay of [0, 1, 2, 3, 4, 5, 6]) {
			kk_date.config({ weekStartDay });
			for (let ms = Date.UTC(2024, 1, 26); ms < Date.UTC(2024, 2, 6); ms += DAY) {
				const date = new Date(ms).toISOString().slice(0, 10);
				const right = of(new Date(ms).getUTCDay(), weekStartDay);
				for (const value of values) {
					count++;
					const text = `${date} ${value}`;
					const [year, month, day] = date.split('-');
					const isRight = value === right;
					const answers = [
						isStrict(text, `YYYY-MM-DD ${token}`),
						isStrict(`${value} ${day}.${month}.${year.slice(2)}`, `${token} DD.MM.YY`),
						isStrict(`${date}T10:30 ${value}`, `YYYY-MM-DD[T]HH:mm ${token}`),
					];
					if (answers.some((answer) => answer !== isRight) || !kk_date.isValid(text, `YYYY-MM-DD ${token}`)) {
						wrong.push(`${text}, weeks from ${weekStartDay}: ${answers}, expected ${isRight}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBe(7 * 9 * 7);
	});

	// (the names are those of Intl; two letters are a form of their own, which other languages use for other days)
	test.each(['en', 'de', 'es', 'ru'])('the names, in %s: of seven, one is that of a date', (locale) => {
		const WEEK = Array.from({ length: 7 }, (_, day) => Date.UTC(2024, 7, 18 + day));
		const namesOf = (style) => WEEK.map((ms) => new Intl.DateTimeFormat(locale, { weekday: style, timeZone: 'UTC' }).format(ms));
		const forms = { dddd: namesOf('long'), ddd: namesOf('short'), dd: namesOf('short').map((name) => name.slice(0, 2)) };
		kk_date.config({ locale });
		for (const [token, names] of Object.entries(forms)) {
			expect(new Set(names).size).toBe(7);
			const valid = WEEK.map((_, day) => names.filter((name) => isStrict(`${name} 2024-08-${18 + day}`, `${token} YYYY-MM-DD`)));
			expect([token, valid]).toEqual([token, names.map((name) => [name])]);
			expect([token, names.every((name) => isStrict(name, token))]).toEqual([token, true]);
		}
	});

	test('without a complete date, every one is right', () => {
		for (const [token, { values }] of Object.entries(FIELDS)) {
			for (const value of values) {
				expect([token, value, isStrict(`${value}`, token)]).toEqual([token, value, true]);
				expect([token, value, isStrict(`23 August ${value}`, `DD MMMM ${token}`)]).toEqual([token, value, true]);
				expect([token, value, isStrict(`2024-08 ${value}`, `YYYY-MM ${token}`)]).toEqual([token, value, true]);
				expect([token, value, isStrict(`2024 23 ${value}`, `YYYY DD ${token}`)]).toEqual([token, value, true]);
			}
		}
	});

	test('two weekdays of a text are the same one, also without a date', () => {
		for (const [text, template, expected] of [
			['2024-W34-5 Friday', 'GGGG-[W]WW-E dddd', true],
			['2024-W34-5 Monday', 'GGGG-[W]WW-E dddd', false], // (moment, too)
			['Mon 1', 'ddd E', true],
			['Mon 5', 'ddd E', false],
			['7 Sunday', 'E dddd', true],
			['7 0', 'E d', true],
			['7 1', 'E d', false],
			['5 Fr', 'e dd', true],
			['5 Th', 'e dd', false],
			['5th Friday', 'do dddd', true],
			['4th Friday', 'do dddd', false],
		]) {
			expect([text, isStrict(text, template), kk_date.isValid(text, template)]).toEqual([text, expected, true]);
		}
		kk_date.config({ weekStartDay: 1 });
		expect([isStrict('4 Fr', 'e dd'), isStrict('5 Fr', 'e dd')]).toEqual([true, false]);
	});
});

describe('a field that is there twice', () => {
	const FIELDS = [
		['YYYY', ['0000', '1699', '2024', '9999'], ['999', '10000', '24']],
		['HH', ['00', '23', '24'], ['25', '29', '30', '99']],
		['H', ['0', '23', '24'], ['25', '99', '05']],
		['DDD', ['1', '365', '366'], ['367', '999']],
		['DDDD', ['001', '366'], ['000', '367']],
		['Z', ['+03:00', '-14:00', 'Z', '+0530', '+14'], ['+25:00', '-14:01', '+03:60', '+15']],
		['ZZ', ['+0300', '-1400', 'Z', '+05:30'], ['+0060', '-1401', '+1500']],
		['MMMM', ['August', 'Mai'], ['Foo', 'Aug']],
		['ddd', ['Fri', 'Cum'], ['Foo', 'Friday']],
		['x', ['0', '8640000000000000', '-8640000000000000'], ['8640000000000001', '-8640000000000001']],
		['X', ['0', '8640000000000', '-8640000000000'], ['8640000000001', '-8640000000001']],
		['HH:mm', ['24:00', '10:30'], ['24:01', '25:00']],
		['HH:mm:ss.SSS', ['24:00:00.000', '23:59:59.999'], ['24:00:00.001', '24:00:01.000']],
	];

	test.each(FIELDS)('%s: each value has to be one, wherever it is', (token, valid, invalid) => {
		const template = `${token} ${token}`;
		const wrong = [];
		const check = (text, expected, used = template) => {
			if (isStrict(text, used) !== expected) {
				wrong.push(`${text} (${used}) is not ${expected}`);
			}
		};
		for (const value of valid) {
			check(value, true, token);
			for (const other of valid) {
				check(`${value} ${other}`, true);
			}
			for (const none of invalid) {
				check(`${value} ${none}`, false);
				check(`${none} ${value}`, false);
				check(`${value} ${none} ${value}`, false, `${template} ${token}`);
			}
		}
		for (const none of invalid) {
			check(none, false, token);
		}
		expect(wrong).toEqual([]);
	});

	test('in two notations of the same field', () => {
		for (const [text, template, expected] of [
			['+25:00 +0300', 'Z ZZ', false],
			['-14:01 -1400', 'Z ZZ', false],
			['+0060 +01:00', 'ZZ Z', false],
			['+03:00 +0300', 'Z ZZ', true],
			['367 365th', 'DDD DDDo', false],
			['000 365', 'DDDD DDD', false],
			['24:01 6:30', 'HH:mm H:mm', false],
			['Foo August', 'MMM MMMM', false],
		]) {
			expect([text, isStrict(text, template)]).toEqual([text, expected]);
		}
	});

	// (as of two names of a month, and in moment)
	test('of several values the last one counts', () => {
		for (const [text, template, expected] of [
			['2023-02-29 2024', 'YYYY-MM-DD YYYY', true], // (29 February 2024)
			['2024-02-29 2023', 'YYYY-MM-DD YYYY', false],
			['30 28.02.2024', 'DD DD.MM.YYYY', true],
			['28 30.02.2024', 'DD DD.MM.YYYY', false],
			['366 365 2023', 'DDD DDD YYYY', true],
			['365 366 2023', 'DDD DDD YYYY', false],
			['23:59 24:00', 'HH:mm HH:mm', true],
			['23:59:59.999 24:00:00.000', 'HH:mm:ss.SSS HH:mm:ss.SSS', true], // (was refused: the largest of the milliseconds counted)
			['1 5 2024-08-23', 'E E YYYY-MM-DD', true],
			['5 1 2024-08-23', 'E E YYYY-MM-DD', false],
			// in two notations
			['2024-02-29 23', 'YYYY-MM-DD YY', false],
			['2023-02-29 24', 'YYYY-MM-DD YY', true],
			['23 2024-02-29', 'YY YYYY-MM-DD', true],
			['24 2023-02-29', 'YY YYYY-MM-DD', false],
			['30 August 2024 (02)', 'DD MMMM YYYY (MM)', false],
			['30 February 2024 (08)', 'DD MMMM YYYY (MM)', true],
			['30 (02) August 2024', 'DD (MM) MMMM YYYY', true],
			['30 (08) February 2024', 'DD (MM) MMMM YYYY', false],
			['2020 21-W53', 'GGGG GG-[W]WW', false],
			['2021 20-W53', 'GGGG GG-[W]WW', true],
			['20 2021-W53', 'GG GGGG-[W]WW', false],
			['21 2020-W53', 'GG GGGG-[W]WW', true],
			['22 2021-53', 'gg gggg-ww', false],
			['21 2022-53', 'gg gggg-ww', true],
			['2021 22-53', 'gggg gg-ww', true],
			// the end of a day, with what is finer in front of it
			['120 24:00', 'SSS HH:mm', false],
			['.5 00 00 24', '.S ss mm HH', false],
			['000 24:00', 'SSS HH:mm', true],
			['30 24', 'mm HH', false],
			['10:30:45.123 24:00:00', 'HH:mm:ss.SSS HH:mm:ss', false],
			['10:30:45 24:00', 'HH:mm:ss HH:mm', false],
			['30 24 10', 'mm HH HH', true], // (half past ten)
			['31-24-18', 'm-HH-H', true],
		]) {
			expect([text, isStrict(text, template)]).toEqual([text, expected]);
			// (moment takes every number for E)
			expect([text, moment(text, template, true).isValid()]).toEqual([text, expected || template.startsWith('E')]);
		}
		// (moment does not read do; 23 August 2024 is a Friday)
		expect([isStrict('4th 5 2024-08-23', 'do d YYYY-MM-DD'), isStrict('5th 4 2024-08-23', 'do d YYYY-MM-DD')]).toEqual([true, false]);
	});

	// (YY is that of the same century, or else not every date format() writes would be valid)
	test('a year with four digits and with two, as they are written', () => {
		for (const year of [1, 50, 99, 100, 1066, 1699, 1700, 1899, 1901, 1968, 1969, 2068, 2069, 2199, 2200, 9999]) {
			const date = moment.utc([year, 1, 28]);
			for (const template of ['dddd, YYYY-MM-DD YY', 'dddd, YY-MM-DD YYYY', 'GGGG-[W]WW-E GG, YYYY-MM-DD YY']) {
				const text = date.format(template);
				expect([text, new kk_date(date.toDate()).format(template), isStrict(text, template)]).toEqual([text, text, true]);
			}
		}
	});

	test('24:00 has no milliseconds, in none of two places', () => {
		expect([isStrict('24:00:00.500 0', 'HH:mm:ss.SSS S'), isStrict('24:00:00.000 0', 'HH:mm:ss.SSS S')]).toEqual([false, true]);
		expect([isStrict('24:00:00.000 5', 'HH:mm:ss.SSS S'), isStrict('24:00:30 10:15', 'HH:mm:ss HH:mm')]).toEqual([false, false]);
	});

	test('by default, hours go up to 29 and days of the year up to 366 in each place', () => {
		const valid = (text, template) => kk_date.isValid(text, template);
		expect([valid('29 10', 'HH HH'), valid('30 10', 'HH HH'), valid('10 30', 'HH HH')]).toEqual([true, false, false]);
		expect([valid('366 1', 'DDD DDD'), valid('367 1', 'DDD DDD'), valid('1 367', 'DDD DDD')]).toEqual([true, false, false]);
		expect([valid('1699 2024', 'YYYY YYYY'), valid('+25:00 +0300', 'Z ZZ'), valid('Foo Aug', 'MMM MMM')]).toEqual([true, true, true]);
	});
});

// What can be divided in several ways: "2024101" is 1 October, as January would have "01" for its first day
describe('tokens of one or two digits without anything between them', () => {
	const days = Array.from({ length: 731 }, (_, day) => new Date(Date.UTC(2023, 0, 1 + day)));
	const DATES = {
		YYYYMD: (year, month, day) => `${year}${month}${day}`,
		DMYYYY: (year, month, day) => `${day}${month}${year}`,
		MDYY: (year, month, day) => `${month}${day}${year % 100}`,
		'[D]DM': (_, month, day) => `D${day}${month}`,
	};
	const TIMES = {
		Hm: (hour, minute) => `${hour}${minute}`,
		Hms: (hour, minute, second) => `${hour}${minute}${second}`,
		Hmm: (hour, minute) => `${hour}${pad(minute)}`,
		hmA: (hour, minute) => `${hour % 12 || 12}${minute}${hour < 12 ? 'AM' : 'PM'}`,
	};

	test.each(Object.keys(DATES))('%s: every day of two years', (template) => {
		const refused = days
			.map((date) => DATES[template](date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()))
			.filter((text) => !isStrict(text, template) || !kk_date.isValid(text, template));
		expect(refused).toEqual([]);
	});

	test.each(Object.keys(TIMES))('%s: every minute of a day', (template) => {
		const refused = [];
		for (let minute = 0; minute < 1440; minute++) {
			const text = TIMES[template](Math.floor(minute / 60), minute % 60, (minute * 7) % 60);
			if (!isStrict(text, template) || !kk_date.isValid(text, template)) {
				refused.push(text);
			}
		}
		expect(refused).toEqual([]);
	});

	test('what is a date or a time in no division', () => {
		for (const [text, template] of [
			['2024230', 'YYYYMD'], // 30 February
			['20240823', 'YYYYMD'],
			['3022024', 'DMYYYY'],
			['0112024', 'DMYYYY'],
			['960', 'Hm'],
			['2460', 'Hm'],
			['0130', 'Hm'],
		]) {
			expect([text, isStrict(text, template)]).toEqual([text, false]);
		}
	});
});

// (moment takes "01st")
test('a token of one letter has no zero in front of its number, and Do has its suffix', () => {
	for (const [token, valid, invalid] of [
		['Do', ['1st', '21st', '31st'], ['01st', '1', '0th', '32nd']],
		['D', ['1', '21', '31'], ['01', '0', '32', '1st']],
		['M', ['1', '12'], ['01', '0', '13']],
		['H', ['0', '9', '23'], ['00', '09', '25']],
		['h', ['1', '12'], ['01', '0', '13']],
		['m', ['0', '9', '59'], ['00', '09', '60']],
		['s', ['0', '9', '59'], ['00', '09', '60']],
	]) {
		expect([token, ...valid.map((text) => isStrict(`x${text}`, `[x]${token}`))]).toEqual([token, ...valid.map(() => true)]);
		expect([token, ...invalid.map((text) => isStrict(`x${text}`, `[x]${token}`))]).toEqual([token, ...invalid.map(() => false)]);
	}
});

test('Z and ZZ: every offset up to 14 hours, in each notation', () => {
	const wrong = [];
	for (let hours = 0; hours <= 20; hours++) {
		for (let minutes = -1; minutes <= 99; minutes++) {
			const isOffset = minutes < 60 && hours * 60 + Math.max(minutes, 0) <= 14 * 60;
			for (const text of minutes < 0 ? [pad(hours)] : [`${pad(hours)}:${pad(minutes)}`, `${pad(hours)}${pad(minutes)}`]) {
				for (const sign of ['+', '-']) {
					for (const token of ['Z', 'ZZ']) {
						if (isStrict(sign + text, token) !== isOffset || !kk_date.isValid(sign + text, token)) {
							wrong.push(`${sign}${text} (${token})`);
						}
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
});

// "Thứ 7" is Saturday in Vietnamese, "tháng 12" December. The pattern of zzz also takes digits ("GMT-03:00"), and so the number of the name
describe('names of more than one word next to the name of a timezone', () => {
	const DATE = Date.UTC(2024, 11, 7, 5);
	const TEMPLATES = [
		'DD.MM.YYYY ddd zzz',
		'D MMMM zzz',
		'dddd zzz',
		'MMMM, zzz',
		'ddd HH:mm zzz',
		'zzz dddd',
		'D zzz MMMM',
		'h:mm zzz dddd',
		'z-dddd',
		'zz-dddd',
		'dddd-zz',
	];

	test.each(['en', 'vi', 'cy', 'he', 'sq', 'ga', 'pt', 'sw'])('%s', (locale) => {
		kk_date.config({ locale, timezone: 'Asia/Ho_Chi_Minh' });
		for (const template of TEMPLATES) {
			// (from Saturday back to Sunday: "quinta-feira" is only Thursday)
			for (let day = 0; day < 7; day++) {
				const text = new kk_date(DATE - day * DAY).format(template);
				expect([text, isStrict(text, template), kk_date.isValid(text, template)]).toEqual([text, true, true]);
				expect([text, isStrict(`Foo ${text}`, `dddd ${template}`)]).toEqual([text, false]);
			}
		}
		const names = (options) => new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Ho_Chi_Minh', ...options }).format(DATE);
		if (locale === 'vi') {
			const weekday = names({ weekday: 'short' });
			expect([weekday, names({ month: 'long' }).toLowerCase()]).toEqual([expect.stringMatching(/^Thứ? 7$/), 'tháng 12']); // (Node.js 22.0: "Th 7")
			expect(isStrict(`08.12.2024 ${weekday} Giờ Đông Dương`, 'DD.MM.YYYY ddd zzz')).toBe(false); // (a Sunday)
		}
	});
});

// (names copied from a web page have such spaces)
test('a no-break space inside the name of a month, with every notation of the day', () => {
	for (const [day, template] of [
		['5', 'D MMMM YYYY'],
		['05', 'DD MMMM YYYY'],
		['5th', 'Do MMMM YYYY'],
	]) {
		for (const space of [' ', '\u00a0']) {
			const text = `${day} tháng${space}1 2024`;
			expect([text, isStrict(text, template), new kk_date(text, template, { strict: true }).format('YYYY-MM-DD')]).toEqual([
				text,
				true,
				'2024-01-05',
			]);
		}
	}
	// (between the parts there is one ordinary space)
	expect([isStrict('5th\u00a0tháng 1 2024', 'Do MMMM YYYY'), isStrict('5th  tháng 1 2024', 'Do MMMM YYYY')]).toEqual([false, false]);
});

// "ut" and "T" are words of a time in most texts. With the format ddd they can only be weekdays
test('the constructor reads the weekdays isValid() takes', () => {
	const short = (locale) => new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(Date.UTC(2024, 7, 20));
	expect([short('sk'), short('et')]).toEqual(['ut', 'T']); // (Tuesday)
	for (const locale of ['en', 'sk', 'et', 'tr']) {
		kk_date.config({ locale });
		for (const text of ['ut', 'T']) {
			for (const strict of [true, false]) {
				expect([locale, text, kk_date.isValid(text, 'ddd', strict)]).toEqual([locale, text, true]);
				expect([locale, text, new kk_date(text, 'ddd', { strict }).format('d')]).toEqual([locale, text, '2']);
			}
		}
	}
	expect(() => new kk_date('pm', 'ddd')).toThrow('Invalid format');
});
