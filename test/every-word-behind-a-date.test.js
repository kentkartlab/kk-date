const { describe, test, expect, beforeEach, afterEach } = require('@jest/globals');
const kk_date = require('../index');
const { comparisons } = require('./helpers/compare-with-model');

// What can stand behind a date or its day: the name of a timezone, a weekday, the word for "year", "st", "nd", "rd" and "th". Every one of them,
// in texts that are read only because of it, and in the languages whose dates take another way through the code than English ones.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
beforeEach(() => {
	jest.useFakeTimers({ now: Date.UTC(2026, 5, 15, 12) });
	kk_date.config({ timezone: 'Asia/Kathmandu', locale: 'en' });
});
afterEach(() => {
	jest.useRealTimers();
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const INVALID = 'Invalid Date';
/** The instant, or the message of the error */
function read(text, options) {
	try {
		return new kk_date(text, options).toISOString();
	} catch ({ message }) {
		return message;
	}
}
/** 23 August 2024, or another day, at a time in UTC */
const at = (hour, minute = 0, day = 23, month = 8, year = 2024) => new Date(Date.UTC(year, month - 1, day, hour, minute)).toISOString();
/** Rows of [text, expected], with strict as well */
function expectRows(rows, options) {
	const checks = comparisons();
	for (const [text, expected] of rows) {
		checks.same(text, read(text, options), expected);
		checks.same(`${text} (strict)`, read(text, { ...options, strict: true }), expected);
	}
	expect(checks.wrong).toEqual([]);
	expect(checks.count).toBe(rows.length * 2);
	expect(rows.length).toBeGreaterThan(0);
}
const none = (...texts) => texts.map((text) => [text, INVALID]);

describe('timezones', () => {
	// RFC 822, section 5
	const ZONES = { UTC: 0, UT: 0, GMT: 0, Z: 0, EST: 5, EDT: 4, CST: 6, CDT: 5, MST: 7, MDT: 6, PST: 8, PDT: 7 };
	const DATES = [
		'23 August 2024',
		'August 23, 2024',
		'Fri, 23 Aug 2024',
		'23 Ağustos 2024',
		'23 août 2024',
		'23. August 2024',
		'23 de agosto de 2024',
		'2024年8月23日',
		'23 августа 2024 г.',
		'Ağustos 23, 2024',
	];

	test('each of them behind the time of a date, in every language', () => {
		const rows = Object.entries(ZONES).flatMap(([zone, hours]) =>
			DATES.flatMap((date) => [
				[`${date} 10:30 ${zone}`, at(10 + hours, 30)],
				[`${date} 2:30 PM ${zone}`, at(14 + hours, 30)],
			]),
		);
		expectRows(rows);
		expectRows(rows.map(([text, expected]) => [text.replace(/\w+$/, (zone) => zone.toLowerCase()), expected]));
	});

	test('each of them behind a date without a year, where a weekday could be', () => {
		const rows = Object.entries(ZONES).flatMap(([zone, hours]) => [
			[`15 January ${zone}`, at(hours, 0, 15, 1, 2026)],
			[`15 Ocak 10:30 ${zone}`, at(10 + hours, 30, 15, 1, 2026)],
			[`15 janvier 10:30 ${zone.toLowerCase()}`, at(10 + hours, 30, 15, 1, 2026)],
		]);
		expectRows(rows);
		expectRows(none('15 January XST', '15 January ESTX', '15 January CTT', '15 January CET', '15 Ocak 10:30 CXT'));
	});

	test('an offset behind UTC and GMT, as Intl writes it in different languages', () => {
		// { timeStyle: 'long' } in English, Croatian, French (a minus sign) and Finnish (a period)
		const OFFSETS = [
			['UTC+3', 180],
			['UTC-3', -180],
			['UTC\u22123', -180],
			['GMT+3', 180],
			['GMT +3', 180],
			['GMT -3', -180],
			['GMT \u22123', -180],
			['UTC+5:30', 330],
			['UTC+5.30', 330],
			['UTC+0530', 330],
			['UTC\u22123.30', -210],
			['GMT+05:45', 345],
			['UT+3', 180],
		];
		expectRows(OFFSETS.flatMap(([offset, minutes]) => DATES.slice(3).map((date) => [`${date} 10:30 ${offset}`, at(10, 30 - minutes)])));
		const written = (language, timeZone) =>
			new Intl.DateTimeFormat(language, { dateStyle: 'long', timeStyle: 'long', timeZone }).format(Date.UTC(2024, 7, 23, 10, 30));
		const TEXTS = ['en', 'hr', 'fr', 'fi', 'de', 'es', 'tr'].flatMap((language) =>
			['America/Caracas', 'Asia/Kolkata', 'Asia/Kathmandu'].map((zone) => written(language, zone)),
		);
		expect(TEXTS.join()).toMatch(/UTC\u22124.*UTC\+5\.30/);
		expect(TEXTS.filter((text) => read(text) !== at(10, 30))).toEqual([]);
		expectRows(
			none(...['UTC+3.5.1', 'UTC*3', 'UTC+3;30', 'UTB+3', 'GMT+3 x'].flatMap((offset) => DATES.slice(3, 6).map((date) => `${date} 10:30 ${offset}`))),
		);
	});
});

describe('the word for "year" in the languages with Cyrillic letters', () => {
	test('behind a date in numbers, with its period and without it', () => {
		kk_date.config({ timezone: 'UTC' });
		for (const word of [' г.', ' г', 'г.', 'г', ' р.', ' р', 'р.', 'р', ' Г.', ' Р.']) {
			expectRows(
				Array.from({ length: 12 }, (_, i) => i + 1).flatMap((month) => [
					[`23.${String(month).padStart(2, '0')}.2024${word}`, at(0, 0, 23, month)],
					[`7.${month}.2024${word} 10:30`, at(10, 30, 7, month)],
					[`7.${month}.2024${word}, 10:30:00`, at(10, 30, 7, month)],
				]),
			);
		}
		expectRows(none('23.08.2024 б.', '23.08.2024 гг.', '23.13.2024 г.', '23.00.2024 г.', '23.08.24 г.', '23-08-2024 г.', '23.08.2024 г. 10'));
	});
});

describe('the ordinals of English', () => {
	const SUFFIXES = [
		['st', 21],
		['nd', 22],
		['rd', 23],
		['th', 24],
	];

	test('each of them behind the day, wherever the day is', () => {
		kk_date.config({ timezone: 'UTC' });
		const weekday = { 21: 'Wednesday', 22: 'Thursday', 23: 'Friday', 24: 'Saturday' };
		const rows = SUFFIXES.flatMap(([suffix, day]) =>
			[suffix, suffix.toUpperCase()].flatMap((ending) => [
				[`${day}${ending} August 2024`, at(0, 0, day)],
				[`August ${day}${ending}, 2024`, at(0, 0, day)],
				[`August ${day}${ending} 2024 10:30`, at(10, 30, day)],
				[`${day}${ending} of August 2024`, at(0, 0, day)],
				[`${day}${ending} of August`, at(0, 0, day, 8, 2026)],
				[`${day}${ending} Aug 2024 08:00`, at(8, 0, day)],
				[`${weekday[day]} ${day}${ending} August 2024 08:00`, at(8, 0, day)],
				[`${weekday[day]}, ${day}${ending} August 2024 08:00`, at(8, 0, day)],
				[`${weekday[day]}, August ${day}${ending}, 2024 at 10:30 PM`, at(22, 30, day)],
			]),
		);
		expectRows(rows);
	});

	test('no other letters, and none behind a word that is no weekday', () => {
		kk_date.config({ timezone: 'UTC' });
		const others = ['sd', 'nt', 'sth', 'ndx', 'x', 'ste', 'thx'];
		expectRows(none(...others.flatMap((ending) => [`23${ending} August 2024 08:00`, `August 23${ending}, 2024`, `23${ending} of August 2024`])));
		expectRows(none('foo 21st August 2024 08:00', 'Room 21st August 2024 08:00', '21st off August 2024', 'August 21st 22nd 2024'));
	});
});

describe('the orders of a date with the name of its month', () => {
	test('every one that is read in all of the more common languages, and those moment prints in some', () => {
		kk_date.config({ timezone: 'UTC' });
		const thisYear = at(0, 0, 23, 8, 2026);
		expectRows([
			['23 Ağustos 2024', at(0)],
			['Cuma, 23 Ağustos 2024', at(0)],
			['Cuma 23 Ağustos 2024', at(0)],
			['23 Ağustos 2024 Cuma', at(0)],
			['23 Ağustos 2024, Cuma', at(0)],
			['23 de agosto de 2024', at(0)],
			['viernes, 23 de agosto de 2024', at(0)],
			['Ağustos 23, 2024', at(0)],
			['Cuma, Ağustos 23, 2024', at(0)],
			['2024 Ağustos 23', at(0)],
			['2024 Ağustos 23 Cuma', at(0)],
			['23-Ağustos-2024', at(0)],
			['23/Ağustos/2024', at(0)],
			['Ağustos 2024', at(0, 0, 1)],
			['2024 Ağustos', at(0, 0, 1)],
			['23 Ağustos', thisYear],
			['23rd of August', thisYear],
			['23 of August 2024', at(0)],
			['Friday, 23rd of August 2024', at(0)],
			// Catalan, Vietnamese and Danish
			['23 agost de 2024', at(0)],
			['divendres, 23 agost de 2024', at(0)],
			['23 tháng 8 năm 2024', at(0)],
			['Thứ Sáu, 23 tháng 8 năm 2024', at(0)],
			['onsdag d. 23. oktober 2024', at(0, 0, 23, 10)],
		]);
		// without a year, the month comes first only in the global language
		expectRows(none('Ağustos 23', 'Pazar, Ağustos 23', 'Ağustos'));
		kk_date.config({ locale: 'tr' });
		expectRows([
			['Ağustos 23', thisYear],
			// (23 August 2026 is a Sunday)
			['Pazar, Ağustos 23', thisYear],
			['Pazar, 23 Ağustos', thisYear],
			['23 Ağustos Pazar', thisYear],
		]);
	});

	test('no other order, and no other word', () => {
		kk_date.config({ timezone: 'UTC' });
		expectRows(
			none(
				...['Ağustos 2024 23', '2024 23 Ağustos', '23 2024 Ağustos', '23 of Ağustos 2024', '23 tháng 8 anno 2024', 'onsdag e. 23. oktober 2024'],
				...['23 de agosto da 2024', '23 da agosto de 2024', '23 agost del any 2024', 'August of 23 2024'],
			),
		);
	});
});

describe('ordinals and commas of other languages', () => {
	test('each ordinal behind the day, also when the month is in front of it', () => {
		kk_date.config({ timezone: 'UTC' });
		const rows = [
			['er', 'août'],
			['ème', 'août'],
			['te', 'August'],
			['º', 'agosto'],
			['ª', 'agosto'],
			['-й', 'августа'],
		].flatMap(([ending, month]) => [
			[`23${ending} ${month} 2024`, at(0)],
			[`23${ending} ${month}, 2024`, at(0)],
			[`${month} 23${ending}, 2024`, at(0)],
			[`${month} 23${ending} 2024`, at(0)],
			[`${month} 23${ending}. 2024`, at(0)],
		]);
		// (English takes its own way, which has no German ordinal in front of the year)
		expectRows(rows.filter(([text]) => !text.startsWith('August 23te')));
		expectRows(none('23em août, 2024', 'août 23emes, 2024', '23o agosto, 2024', '23-я августа, 2024', 'août 23er3, 2024'));
	});

	test('the commas of Latin, Arabic, Chinese, Ethiopic and Adlam', () => {
		kk_date.config({ timezone: 'UTC' });
		const COMMAS = [',', '\u060c', '\u3001', '\u1363', '\u2e41'];
		expectRows(
			COMMAS.flatMap((comma) => [
				[`Cuma${comma} 23 Ağustos${comma} 2024`, at(0)],
				[`Ağustos 23${comma} 2024`, at(0)],
				[`23 Ağustos 2024${comma} Cuma`, at(0)],
			]),
		);
		expectRows(none('Ağustos 23; 2024', 'Ağustos 23\u00b7 2024', 'Ağustos 23\u3002 2024', 'Ağustos 23,, 2024'));
	});
});

describe('a weekday behind a date in numbers', () => {
	const DATES = [
		'23.08.2024',
		'23-08-2024',
		'2024-08-23',
		'2024.08.23',
		'23.8.2024',
		'2024/08/23',
		'08/23/2024',
		'8/23/2024',
		'2024 08 23',
		'23 08 2024',
		'23.08.2024.',
	];

	test('each way to write the date, with a time in front of the name or behind it', () => {
		kk_date.config({ timezone: 'UTC' });
		for (const date of DATES) {
			for (const name of ['Friday', 'Fri', 'Fri.']) {
				expectRows([
					[`${date} ${name}`, at(0)],
					[`${date}, ${name}`, at(0)],
					[`${date} ${name} 10:30`, at(10, 30)],
					[`${date} ${name}, 10:30`, at(10, 30)],
					[`${date} 10:30 ${name}`, at(10, 30)],
					[`${date} 2:30 PM ${name}`, at(14, 30)],
					[`${date} 2:30 p.m. ${name}`, at(14, 30)],
					[`${date} 2:30am ${name}`, at(2, 30)],
					[`${date} ${name} (x)`, at(0)],
				]);
			}
		}
		expectRows(none('23.08.2024;Fri', '23.08.2024 F', '23.08.2024 Gate', '23.08.2024 Fri Sat', '23.08.2024 Fri Gate'));
	});

	test('the wrong one is skipped behind a date that has one meaning only, and strict never does', () => {
		kk_date.config({ timezone: 'UTC' });
		// 5 August 2024 was a Monday, 8 May a Wednesday
		const both = (text) => [read(text), read(text, { strict: true })];
		for (const text of [
			'05.08.2024 Tuesday',
			'05-08-2024 Tuesday',
			'2024-08-05 Tuesday',
			'2024.08.05 Tuesday',
			'5.8.2024 Tuesday',
			'05.08.2024. Tuesday',
		]) {
			expect([text, ...both(text)]).toEqual([text, at(0, 0, 5), INVALID]);
		}
		// (with slashes, the month comes first: it is August only for somebody who did not mean that)
		for (const text of ['05/08/2024 Monday', '5/8/2024 Monday', '05/08/24 Monday', '05 08 24 Tuesday']) {
			expect([text, ...both(text)]).toEqual([text, INVALID, INVALID]);
		}
		expectRows([
			['05/08/2024 Wednesday', at(0, 0, 8, 5)],
			['05.08.2024 Monday', at(0, 0, 5)],
		]);
	});
});

describe('AM and PM in front of the time', () => {
	test('behind it as well, they have to say the same', () => {
		kk_date.config({ timezone: 'UTC' });
		for (const pm of ['PM', 'pm', 'p.m.', 'p. m.', 'P.M.']) {
			expectRows([
				[`PM 2:30 ${pm} 23 August 2024`, at(14, 30)],
				[`PM 2:30:00 ${pm} 23 August 2024`, at(14, 30)],
				[`PM 2:30:00.5 ${pm} 23 August 2024`, at(14, 30).replace('00.000', '00.500')],
				[`AM 2:30 ${pm} 23 August 2024`, INVALID],
			]);
		}
		expectRows([
			['PM 2:30 23 August 2024', at(14, 30)],
			['AM 2:30 23 August 2024', at(2, 30)],
			['PM 14:30 23 August 2024', at(14, 30)],
			['AM 12:30 23 August 2024', at(0, 30)],
			...none('AM 14:30 23 August 2024', 'PM 0:30 23 August 2024'),
		]);
	});
});
