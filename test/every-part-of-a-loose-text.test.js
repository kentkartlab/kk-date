const { describe, test, expect, beforeEach, afterEach } = require('@jest/globals');
const kk_date = require('../index');
const { comparisons } = require('./helpers/compare-with-model');

// What can stand next to the numbers of a date and what makes them something else: a sign, a second number, a word between the month and the year.
// Every sign and word of such a list is in a text here that is read, or refused, only because of it, next to one that differs in nothing else. The
// dates are those a person reads in the texts, and those Intl has written them from.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
beforeEach(() => {
	jest.useFakeTimers({ now: Date.UTC(2026, 5, 15, 12) });
	kk_date.config({ timezone: 'UTC', locale: 'en' });
});
afterEach(() => {
	jest.useRealTimers();
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const INVALID = 'Invalid Date';
/** '2024-08-23', '2024-08-23 10:30' when it is not midnight, or the message of the error */
function read(text, options) {
	try {
		return new kk_date(text, options)
			.toISOString()
			.replace('T', ' ')
			.replace(/(?: 00:00)?:00\.000Z$|\.000Z$/, '');
	} catch ({ message }) {
		return message;
	}
}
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
const DAY = '2024-08-23';

describe('numbers of a date', () => {
	test('behind a time and a word', () => {
		expectRows([
			['10:30 23.08.2024', `${DAY} 10:30`],
			['9:05:07 23-08-2024', `${DAY} 09:05:07`],
			['at 10:30 4.1.2024', '2024-01-04 10:30'],
			['14:30:15 mar 2026-08-18', '2026-08-18 14:30:15'],
			['14:30 mar. 8/18/2026', '2026-08-18 14:30'],
			// the fraction of a second is no day
			['14:30:15.5 23.08.2024', '2024-08-23 14:30:15.500Z'],
			...none('14:30:15.5 8 2024', '14:30.5 8 2024', '14:30:15.5.8.2024'),
		]);
	});

	test('in front of a colon or another digit, the last one is no year', () => {
		expectRows([
			['04.01.24', '2024-01-04'],
			['04.01.24 10:30', '2024-01-04 10:30'],
			...none('04.01.24:30', '04.01.2024:30', '04.01.243', '04.01.20245', '10.10.10.10:53', '10.10.10:53'),
		]);
	});

	test('a sign that stands for a number of something else', () => {
		expectRows(none('§ 1.2.10', '# 1.2.10', '№ 1.2.10', '#1.2.10', 'Nr. 1.2.10', 'v1.2.10', 'v. 1.2.10'));
		expectRows([
			['1.2.10', '2010-02-01'],
			['Fri 1.2.13', '2013-02-01'],
		]);
		expectRows(none('½ August 2024', '㉓ August 2024', 'Ⅷ August 2024', '² August 2024'));
	});

	test('a weekday in front, also one of a single sign or of several words', () => {
		expect([...'日一二三四五六'].map((name) => read(`${name} 23.08.24`))).toEqual(Array(7).fill(DAY));
		expect([...'七八九十大'].map((name) => read(`${name} 23.08.24`))).toEqual(Array(5).fill(INVALID));
		expectRows([
			['Thứ Sáu 23.08.24', DAY],
			['Thứ Sáu, 23.08.24', DAY],
			['Thứ Sáu. 23.08.24', DAY],
			['sexta-feira, 23.08.24', DAY],
			...none('Thứ Sáu nữa, 23.08.24'),
		]);
	});
});

describe('signs next to the name of a month', () => {
	test('those that can be between a day and a month', () => {
		const SIGNS = ['.', ',', '/', '-', "'", ' '];
		expectRows(SIGNS.map((sign) => [`Aug${sign}23${sign}2024`, DAY]));
		expectRows([['Aug. 23, 2024', DAY], ['Aug.23.2024', DAY], ...none('Aug*23 2024', 'Aug_23_2024', 'Aug;23;2024', 'Aug|23|2024', 'Aug:23:2024')]);
	});

	test('the words that can be between a month and a year', () => {
		// (Spanish and Portuguese, Kabuverdianu, Catalan, Friulian, Sardinian)
		const rows = [
			['marzo de 2024', '2024-03-01'],
			['Marsu di 2024', '2024-03-01'],
			['març del 2024', '2024-03-01'],
			['març dal 2024', '2024-03-01'],
			['martzu de su 2024', '2024-03-01'],
			['Dec. de 2024', '2024-12-01'],
			['MARZO DE 2024', '2024-03-01'],
		];
		expectRows(rows);
		expectRows(rows.map(([text]) => [text.replace('2024', '20241'), INVALID]));
		expectRows(none('marzo du 2024', 'marzo dol 2024', 'marzo de la 2024', 'marzo de 24', 'marzo a 2024'));
		// Intl writes them in these languages
		const written = (language) => new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(2024, 2, 5));
		expect(['es', 'kea', 'fur', 'sc'].map(written)).toEqual(['marzo de 2024', 'Marsu di 2024', 'Març dal 2024', 'martzu de su 2024']);
	});

	test('without a year, any sign that is none of a date makes it something else', () => {
		const ASCII = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).filter((sign) => /[^\w\\^`{|}~[\]()"'+-]/.test(sign));
		const isOfDate = (sign) => './,:'.includes(sign);
		expect(ASCII.filter((sign) => !isOfDate(sign)).join('')).toBe('!#$%&*;<=>?@');
		expectRows(ASCII.filter((sign) => !isOfDate(sign)).flatMap((sign) => none(`5 May${sign}`, `${sign}5 May`, `May 5${sign}`, `May ${sign}5`)));
		expectRows([
			['5 May.', '2026-05-05'],
			['5 May,', '2026-05-05'],
			['5/May', '2026-05-05'],
			['5. May', '2026-05-05'],
		]);
	});

	test('two days are no day and a year', () => {
		expectRows([
			...none('May 5-10', 'May 5/10', 'May 5.10', 'May. 5-10', 'May, 5-10', 'May 5 - 10', 'August (Friday), 17.30', '5-10 May', 'May 5...10'),
			// with the same sign in front of the day, they are
			['May-5-10', '2010-05-05'],
			['May/5/10', '2010-05-05'],
			['May 5, 10', '2010-05-05'],
			['May 5 10', '2010-05-05'],
		]);
		expectRows(none('Mar 14-Oct 27', 'Mar 14 - Oct 27', 'Mar. 14-Oct. 27', 'Mar 14 -Oct 27', 'Mär 14-Okt 27', 'Mar 14- Oct 27'));
	});

	test('a year with a second sign in front of it is one before Christ', () => {
		expectRows([
			...none('Jan--1999', 'Jan/-1999', '23/08/-2024', '5 May - -2024', '23.08.-2024', '08/23/ -2024', '.-2024-08-23'),
			['Aug.-2024', '2024-08-01'],
			['Jan-1999', '1999-01-01'],
			['Jan - 1999', '1999-01-01'],
			['10:30 23.08.2024. -0500', `${DAY} 15:30`],
		]);
	});

	test('nor does a minus in front of a date disappear, whatever is in front of it', () => {
		const FRONT = ['', ' ', '"', "'", '“', '”', '„', '‘', '’', '«', '(', '[', '\u200e', '\u200f', '\ufeff', '\t', '„ '];
		expectRows(FRONT.flatMap((front) => none(`${front}-2020-01-01`, `${front}-2020-01-01 10:30`)));
		// (behind a word it is a dash)
		expectRows([
			['Due - 2020-01-01', '2020-01-01'],
			['2020-01-01', '2020-01-01'],
		]);
	});

	test('the time behind the month is not the year', () => {
		expectRows([
			['23/Aug/21:10:30:00', '2021-08-23 10:30'],
			['23-Aug-21:10:30:00', '2021-08-23 10:30'],
			...none('23.Aug.21:10:30:00', '23/Aug/21:10', '23-Aug-21:10', '23 Aug21:10', '23 Aug/21:10'),
			['23 Aug 21:10', '2026-08-23 21:10'],
		]);
	});

	test('Tuesday is not March', () => {
		expectRows([
			// (that is 2 January, a Tuesday: nobody can say whether it was meant)
			...none('ene 2 mar 2024', 'ene. 2 mar 2024'),
			['Mar, Jul 2 2024', '2024-07-02'],
			['mar, 2 jul 2024', '2024-07-02'],
			['mar. 2 jul 2024 10:30', '2024-07-02 10:30'],
			['2 mar 2024', '2024-03-02'],
			...none('Mar, Jul 2024', "Mar, Jul '24", 'Jan 2 mar abc 2024'),
		]);
	});
});

describe('years with more than four digits', () => {
	test('only as Date writes them', () => {
		for (const ms of [8.64e15, 8.64e15 - 40 * 86400000, Date.UTC(12345, 7, 23, 10, 30), Date.UTC(99999, 11, 31)]) {
			const date = new Date(ms);
			const [text, weekday] = [date.toUTCString(), date.toUTCString().slice(0, 3)];
			const [, day, month, year, time] = text.split(' ');
			const written = `${weekday} ${month} ${day} ${year}`;
			for (const strict of [false, true]) {
				expect(new kk_date(text, { strict }).getTime()).toBe(ms);
				expect(new kk_date(`${written} ${time} GMT+0000 (Coordinated Universal Time)`, { strict }).getTime()).toBe(ms);
				expect(new kk_date(`${written} ${time} GMT+0000`, { strict }).getTime()).toBe(ms);
				expect(new kk_date(written, { strict }).getTime()).toBe(Math.floor(ms / 86400000) * 86400000);
			}
			expectRows(
				none(`${day} ${month} ${year}`, `${month} ${day} ${year}`, `${weekday}. ${month} ${day} ${year}`, `${weekday}, ${month} ${day} ${year}`),
			);
		}
	});
});

describe('two times', () => {
	test('one with a hyphen behind it is a range, and an offset only as programs write it', () => {
		expectRows([
			...none('23.08.2024 09:00-12:30', '23.08.2024 09:00-12', '09:00-12:30 23.08.2024', '23.08.2024 9:00-5:00', '23 Aug 2024 09:00-17:30'),
			['2024-08-23 09:00-05:00', `${DAY} 14:00`],
			['2024-08-23 09:00-05', `${DAY} 14:00`],
			['2024-08-23T09:00-05:00', `${DAY} 14:00`],
			['23.08.2024 09:00:00-05:00', `${DAY} 14:00`],
			['23.08.2024 09:00-0500', `${DAY} 14:00`],
			['23.08.2024 09:00+05:00', `${DAY} 04:00`],
		]);
	});

	test('no timezone is more than twelve hours behind UTC', () => {
		expectRows([
			...none('10:30-1300 23 Aug 2024', '23 Aug 2024 10:30-1300', '2024-08-23 09:00-13:00', '2024-08-23 09:00-17:30', '2024-08-23 09:00+15:00'),
			...none(
				'23 Aug 2024 9:30 pm-1300',
				'23 Aug 2024 9:30 am-1300',
				'23 Aug 2024 9:30pm-1300',
				'23 Aug 2024 9:30 p.m.-1300',
				'23 Aug 2024 9:30 a.m-1300',
			),
			// (a program can write one that no place has, up to fourteen)
			['23 Aug 2024 10:30:00 -1300', `${DAY} 23:30`],
			['23 Aug 2024 05:10:30-1300', `${DAY} 18:10:30`],
			['2024-08-23 09:00-12:00', `${DAY} 21:00`],
			['2024-08-23 09:00+14:00', '2024-08-22 19:00'],
			['2024-08-23T09:00-13:00', `${DAY} 22:00`],
		]);
	});
});

describe('what a remark has that the text lacks', () => {
	test('a year', () => {
		expectRows(none('10 August (1955)', "10 August ('55)", '10 August (‘55)', '10 August (’55)', '10 August (born 1955)', '10 August (1955'));
		expectRows([
			['10 August (55)', '2026-08-10'],
			['10 August (19555)', '2026-08-10'],
			["10 August ('555)", '2026-08-10'],
			['10 August 2024 (1955)', '2024-08-10'],
		]);
	});

	test('a day or a month', () => {
		const PARTS = ['15th', '1st', '2nd', '3rd', '15', '5', 'August', 'Aug 5', 'May 5th', '5 mai', '15TH'];
		expectRows(PARTS.flatMap((part) => none(`2024 (${part})`)));
		expectRows(['15th', '1st', '2nd', '3rd', '15', '5'].flatMap((part) => none(`August 2024 (${part})`)));
		expectRows(['15nth', '155', 'x', '15 x', 'in'].map((part) => [`August 2024 (${part})`, '2024-08-01']));
	});

	test('a time', () => {
		expectRows(none('23 August 2024 (10:30)', '23 August 2024 (at 9:05)', '23.08.2024 (10:30-12:00)', '23 August 2024 (from 10:30'));
		expectRows(['GMT+03:00', '+03:00', '-03:00', '10:3', '10:60', '10:305', '110:30'].map((part) => [`23 August 2024 (${part})`, DAY]));
	});

	test('AM and PM behind an offset', () => {
		for (const period of ['PM', 'am', 'p.m.', 'P. M.', '上午', '下午', '午前', '午後', '오전', '오후', ' PM ']) {
			expectRows(none(`2024-08-23 2:30 +03:00 (${period})`, `23 August 2024 2:30 GMT+3 (${period}`));
		}
		expectRows([['2024-08-23 2:30 +03:00 (x)', '2024-08-22 23:30']]);
	});

	test('one with parentheses of its own ends where they do', () => {
		expectRows([
			['23 August (x (y) z) 2024', DAY],
			['23 August ((x) (y)) 2024', DAY],
			['23 August (x) (y) 2024', DAY],
			...none('23 August (x (y) 2024', '23 August x) 2024', '23 August (x)) 2024'),
		]);
	});

	test('AM and PM behind a time', () => {
		const PERIODS = ['PM', 'pm', 'p.m.', 'P. M.', 'p.m', 'AM', 'a.m.', '上午', '下午', '午前', '午後', '오전', '오후', ' PM '];
		expectRows(PERIODS.flatMap((period) => none(`23 August 2024 2:30 (${period})`, `2024-08-23 2:30 (${period}`)));
		expectRows(['P', 'pmx', 'xpm', 'p-m', '中午x', 'spam'].map((word) => [`23 August 2024 2:30 (${word})`, `${DAY} 02:30`]));
	});
});

describe('the last value that is one, and the next', () => {
	// [text, its date, the same with strict]: those a month does not have roll over when it is not strict
	const expectBoth = (rows) => {
		const answers = rows.map(([text]) => [text, read(text), read(text, { strict: true })].join(' | '));
		expect(answers).toEqual(rows.map(([text, date, strict = date]) => [text, date, strict].join(' | ')));
	};

	test('days without a year', () => {
		expectBoth([
			['January 1', '2026-01-01'],
			['January 31', '2026-01-31'],
			['January 0', INVALID],
			['January 32', INVALID],
			['1 January', '2026-01-01'],
			['31 January', '2026-01-31'],
			['0 January', INVALID],
			['32 January', INVALID],
			['31 Ocak', '2026-01-31'],
			['32 Ocak', INVALID],
			['April 30', '2026-04-30'],
			['April 31', '2026-05-01', INVALID],
			['30 April', '2026-04-30'],
			['31 April', '2026-05-01', INVALID],
		]);
	});

	test('days next to a year of two digits: a number no month has is the year', () => {
		expectBoth([
			['31.12.32', '2032-12-31'],
			['32.12.31', '2032-12-31'],
			['30.04.24', '2024-04-30'],
			['31.04.24', INVALID],
			['32.13.24', INVALID],
			['12.30.45', INVALID],
			['12-25-24', '2024-12-25'],
			['12-32-24', INVALID],
			['0.1.24', INVALID],
			['0/1/24', INVALID],
			['1/0/24', INVALID],
			['12/31/24', '2024-12-31'],
			['12/32/24', INVALID],
			['13/12/24', INVALID],
			['1.1.24', '2024-01-01'],
			['1.1.4', INVALID],
		]);
	});

	test('years', () => {
		expectBoth([
			['1700.05', '1700-05-01'],
			['1699.05', INVALID],
			['2199.12', '2199-12-01'],
			['2200.12', INVALID],
			['2024.1', '2024-01-01'],
			['2024.13', INVALID],
			['2024.123', INVALID],
			['2024/12', '2024-12-01'],
			['2024/13', INVALID],
			['0100/05', '0100-05-01'],
			['0099/05', INVALID],
			['01.05.0100', '0100-05-01'],
			['01.05.0099', INVALID],
			['January 15, 0100', '0100-01-15'],
			['January 15, 0099', INVALID],
			['January 15, 9999', '9999-01-15'],
			['January 15, 10000', INVALID],
		]);
	});

	test('offsets: 14 hours since 1900, when the timezones began, and less than a day before', () => {
		expectBoth([
			['23 August 2024 10:30 +1400', '2024-08-22 20:30'],
			['23 August 2024 10:30 +1401', INVALID],
			['23 August 2024 10:30 -1400', '2024-08-24 00:30'],
			['23 August 2024 10:30 -1401', INVALID],
			['23 August 2024 10:30 +0059', `${DAY} 09:31`],
			['23 August 2024 10:30 +0060', `${DAY} 09:30`, INVALID],
			['23 August 10:30 +1401', INVALID],
			['1 January 1900 10:30:00 -1400', '1900-01-02 00:30'],
			['1 January 1900 10:30:00 -1401', INVALID],
			['31 December 1899 10:30:00 -1401', '1900-01-01 00:31', INVALID],
			['31 December 1899 10:30:00 +2359', '1899-12-30 10:31', INVALID],
			['31 December 1899 10:30:00 +2400', INVALID],
		]);
	});
});
