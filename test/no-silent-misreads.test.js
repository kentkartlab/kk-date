const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { iso6391_languages } = require('../constants');
const { runInZone } = require('./helpers/run-in-zone');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

beforeEach(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

// Up to 5.1.1 a text no template claimed went to the engine's Date parser, which reads numeric dates
// month first and fills in whatever is missing: '4.1.2024' was April 1 (while '04.01.2024' was
// January 4), '15 Jan 24' was 24 January 2015 and 'Agustos 2024' was 1 January 2024.
// Here the date comes first: it is written in one of the spellings and has to be read back.
const pad = (n) => String(n).padStart(2, '0');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const TURKISH = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const short = (m) => MONTHS[m - 1].slice(0, 3);
const ordinal = (d) => `${d}${d % 10 === 1 && d !== 11 ? 'st' : d % 10 === 2 && d !== 12 ? 'nd' : d % 10 === 3 && d !== 13 ? 'rd' : 'th'}`;

// every 3rd day of 2001-2030
const DATES = [];
for (let day = Date.UTC(2001, 0, 1); day < Date.UTC(2031, 0, 1); day += 3 * 86400000) {
	const date = new Date(day);
	DATES.push([date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()]);
}

function misread(spell, hour = 0, minute = 0, second = 0, ms = 0) {
	const wrong = [];
	for (const [y, m, d] of DATES) {
		const text = spell(y, m, d);
		const expected = new Date(y, m - 1, d, hour, minute, second, ms).getTime();
		let actual;
		try {
			actual = new kk_date(text).getTime();
		} catch (error) {
			actual = error.message;
		}
		if (actual !== expected) {
			wrong.push(`${JSON.stringify(text)}: ${typeof actual === 'number' ? new Date(actual).toString().slice(0, 24) : actual}`);
		}
	}
	return { count: wrong.length, examples: wrong.slice(0, 5) };
}
const NOTHING = { count: 0, examples: [] };

describe('numeric dates that are not separated by slashes are day-month-year', () => {
	test.each([
		['D.M.YYYY', (y, m, d) => `${d}.${m}.${y}`],
		['DD.M.YYYY', (y, m, d) => `${pad(d)}.${m}.${y}`],
		['D-M-YYYY', (y, m, d) => `${d}-${m}-${y}`],
		['D. M. YYYY', (y, m, d) => `${d}. ${m}. ${y}`],
		['D - M - YYYY', (y, m, d) => `${d} - ${m} - ${y}`],
		['DD MM YYYY', (y, m, d) => `${pad(d)} ${pad(m)} ${y}`],
		['D.M-YYYY', (y, m, d) => `${d}.${m}-${y}`],
		['DD.MM.YYYY with a trailing space', (y, m, d) => `${pad(d)}.${pad(m)}.${y} `],
		['DD.MM.YYYY with a line break', (y, m, d) => `${pad(d)}.${pad(m)}.${y}\n`],
		['DD-MM-YYYY with a leading space', (y, m, d) => ` ${pad(d)}-${pad(m)}-${y}`],
		['a weekday before the date', (y, m, d) => `Per, ${pad(d)}.${pad(m)}.${y}`],
		['a weekday that looks like an English month (Romanian Tuesday)', (y, m, d) => `Marți, ${pad(d)}.${pad(m)}.${y}`],
		['a word before the date', (y, m, d) => `Tarih: ${pad(d)}.${pad(m)}.${y}`],
		['a comment before the date', (y, m, d) => `(x) ${pad(d)}.${pad(m)}.${y}`],
		['DD.MM.YY', (y, m, d) => `${pad(d)}.${pad(m)}.${pad(y % 100)}`],
		['DD-MM-YY', (y, m, d) => `${pad(d)}-${pad(m)}-${pad(y % 100)}`],
		['D.M.YY', (y, m, d) => `${d}.${m}.${pad(y % 100)}`],
	])('%s', (_, spell) => {
		expect(misread(spell)).toEqual(NOTHING);
	});

	test.each([
		['D.M.YYYY HH:mm', (date) => `${date} 14:30`, 14, 30],
		['a comma before the time (toLocaleString in German)', (date) => `${date}, 14:30:15`, 14, 30, 15],
		['two spaces before the time', (date) => `${date}  14:30`, 14, 30],
		['a trailing space after the time', (date) => `${date} 14:30 `, 14, 30],
		['a 12-hour time', (date) => `${date} 02:30 PM`, 14, 30],
		['milliseconds', (date) => `${date} 14:30:15.123`, 14, 30, 15, 123],
	])('with %s', (_, withTime, ...time) => {
		expect(misread((y, m, d) => withTime(`${d}.${m}.${y}`), ...time)).toEqual(NOTHING);
		expect(misread((y, m, d) => withTime(`${pad(d)}.${pad(m)}.${y}`), ...time)).toEqual(NOTHING);
		expect(misread((y, m, d) => withTime(`${pad(d)}-${pad(m)}-${pad(y % 100)}`), ...time)).toEqual(NOTHING);
	});

	test('with its own zone it stays an absolute instant', () => {
		for (const [text, expected] of [
			['04.01.2024 14:30 GMT', Date.UTC(2024, 0, 4, 14, 30)],
			['4.1.2024 14:30+03:00', Date.UTC(2024, 0, 4, 11, 30)],
			['4-1-2024 14:30 -0500', Date.UTC(2024, 0, 4, 19, 30)],
		]) {
			const date = new kk_date(text);
			expect(`${text} ${date.toISOString()} ${date.detected_format}`).toBe(`${text} ${new Date(expected).toISOString()} RFC2822`);
		}
	});

	test('the century of a 2-digit year: the engine rule, moment with a template', () => {
		// the engine reads the same year in its own month/day/year order
		for (const [y, detected, forced] of [
			['00', 2000, 2000],
			['24', 2024, 2024],
			['49', 2049, 2049],
			['50', 1950, 2050],
			['65', 1965, 2065],
			['68', 1968, 2068],
			['69', 1969, 1969],
			['99', 1999, 1999],
		]) {
			expect(new Date(`3/15/${y}`).getFullYear()).toBe(detected);
			expect(moment(`15.03.${y}`, 'DD.MM.YY', true).year()).toBe(forced);
			for (const text of [`15.03.${y}`, `15-03-${y}`, `15.3.${y}`, `15 Mar ${y}`, `15-Mar-${y}`, `15.03.${y} 14:30`]) {
				expect(`${text} ${new kk_date(text).format('YYYY-MM-DD')}`).toBe(`${text} ${detected}-03-15`);
			}
			expect(new kk_date(`15.03.${y}`).detected_format).toBe('DD.MM.YYYY');
			expect(new kk_date(`15.03.${y}`, 'DD.MM.YYYY').format('YYYY-MM-DD')).toBe(`${forced}-03-15`);
		}
	});

	test('hours 24-29 still roll into the next day', () => {
		expect(new kk_date('01-02-03 25:30').format('YYYY-MM-DD HH:mm')).toBe('2003-02-02 01:30');
		expect(new kk_date('31.12.23 24:00').format('YYYY-MM-DD HH:mm')).toBe('2024-01-01 00:00');
	});

	test('slashes keep the engine order (month first), a year first is never swapped', () => {
		for (const [text, expected] of [
			['01/04/2024', '2024-01-04'],
			['1/4/2024 14:30', '2024-01-04'],
			['2024-1-4', '2024-01-04'],
			['2024.1.4', '2024-01-04'],
			['2024 01 04', '2024-01-04'],
			['99-12-31', '1999-12-31'],
		]) {
			expect(`${text} ${new kk_date(text).format('YYYY-MM-DD')}`).toBe(`${text} ${expected}`);
		}
	});

	test('a date that can only be month first is still read, one that cannot exist throws', () => {
		expect(new kk_date('12-25-2024').format('YYYY-MM-DD')).toBe('2024-12-25');
		expect(new kk_date('12.25.2024').format('YYYY-MM-DD')).toBe('2024-12-25');
		for (const text of ['12.30.2024 10:30', '12-30-2024 10:30', '12.30.2024 10:30:00', '12-30-2024 10:30:00', '12.30.2024  10:30']) {
			expect(`${text} ${new kk_date(text).format('YYYY-MM-DD HH:mm')}`).toBe(`${text} 2024-12-30 10:30`);
		}
		for (const text of [
			'04-31-2024',
			'4-31-2024',
			'02-30-2024',
			'4 31 2024',
			'31.2.2024',
			'30.2.2024',
			'29.2.2023',
			'31.4.2024',
			'32.1.2024',
			'13.13.2024',
			'0.1.2024',
			'1.0.2024',
			'4.1.0050',
		]) {
			expect(() => new kk_date(text)).toThrow('Invalid Date');
		}
		// dots: rather a time than a date in month-day-year order
		expect(() => new kk_date('12.30.45')).toThrow('Invalid Date');
	});
});

test('one wrong character in a date with a 2-digit year never gives a date it does not name', () => {
	// The rule, by hand: day.month.year; if that date does not exist, month-day-year (not with dots: rather a
	// time) or, when the first number cannot be a day, year-month-day; if none of them exists, no date. Neither is one
	// with two different signs between the numbers ("8-16.24").
	const DATE = /^(\d{1,2})([ .-]+)(\d{1,2})([ .-]+)(\d{2}) +(\d{2}):(\d{2})(?::(\d{2}))?$/;
	const instant = (year, month, day, hour, minute, second) => {
		const y = year > 49 ? 1900 + year : 2000 + year;
		const exists = month >= 1 && month <= 12 && day >= 1 && day <= new Date(Date.UTC(y, month, 0)).getUTCDate();
		return exists ? new Date(y, month - 1, day, hour, minute, second).getTime() : null;
	};
	const expectedInstant = (text) => {
		const match = DATE.exec(text.trim());
		if (match === null || match[2].trim() !== match[4].trim()) {
			return null;
		}
		const separator = match[2];
		const [a, b, c, hour, minute, second] = [1, 3, 5, 6, 7, 8].map((group) => Number(match[group] ?? 0));
		if (hour > 29 || minute > 59 || second > 59) {
			return null;
		}
		const dayFirst = instant(c, b, a, hour, minute, second);
		if (dayFirst !== null || hour > 23) {
			return dayFirst;
		}
		if (a > 31) {
			return instant(a, b, c, hour, minute, second);
		}
		return separator.includes('.') ? null : instant(c, a, b, hour, minute, second);
	};
	const wrong = [];
	let read = 0;
	let rejected = 0;
	for (const text of ['04.01.24 10:30', '04-01-24 10:30', '14.11.24 23:59:58', '14-11-24 23:59:58']) {
		for (let i = 0; i < text.length; i++) {
			for (const character of '0123456789 .-:aZ+') {
				const changed = `${text.slice(0, i)}${character}${text.slice(i + 1)}`;
				const expected = expectedInstant(changed);
				let actual = null;
				try {
					actual = new kk_date(changed).getTime();
				} catch (error) {
					expect(error.message).toBe('Invalid Date');
				}
				if (actual === null) {
					rejected++;
				} else {
					read++;
				}
				if (actual !== expected && !(expected === null && isOtherNotation(changed, actual))) {
					wrong.push(
						`"${changed}": ${actual && new Date(actual).toString().slice(0, 24)}, not ${expected && new Date(expected).toString().slice(0, 24)}`,
					);
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(read).toBeGreaterThan(200);
	expect(rejected).toBeGreaterThan(200);
});

// The same day and time with something the engine reads as well: a sign in front ("-4.01.24"), a timezone
// ("04.01.24 10:3Z"), one digit less ("04.01.24 1:30")
function isOtherNotation(text, instant) {
	const [, d, m, y, rest] = /^[ .:+-]*(\d{1,2})[ .-]+(\d{1,2})[ .-]+(\d{2})(?!\d)(.*)$/.exec(text) ?? [];
	return d !== undefined && Date.parse(`${m}/${d}/${y}${rest}`) === instant;
}

test('years 100-999 are read when they are written with four digits', () => {
	for (const [text, expected] of [
		['1.2.0100', '0100-02-01'],
		['1-2-0999', '0999-02-01'],
		['01.02.0100', '0100-02-01'],
		['1.2.1000', '1000-02-01'],
	]) {
		expect(`${text} ${new kk_date(text).format('YYYY-MM-DD')}`).toBe(`${text} ${expected}`);
	}
	expect(() => new kk_date('1.2.0099')).toThrow('Invalid Date'); // 1999 for the engine
});

test('a 2-digit year in front is only taken when the number cannot be a day', () => {
	expect(new kk_date('99-12-31').format('YYYY-MM-DD')).toBe('1999-12-31');
	expect(() => new kk_date('31-04-24')).toThrow('Invalid Date'); // April has 30 days
	expect(() => new kk_date('31.04.24')).toThrow('Invalid Date');
});

describe('dates with a month name', () => {
	test.each([
		['D MMM YY', (y, m, d) => `${d} ${short(m)} ${pad(y % 100)}`],
		['DD MMMM YY', (y, m, d) => `${pad(d)} ${MONTHS[m - 1]} ${pad(y % 100)}`],
		['D MMMM YY in Turkish', (y, m, d) => `${d} ${TURKISH[m - 1]} ${pad(y % 100)}`],
		['Do MMM YYYY with two spaces', (y, m, d) => `${ordinal(d)}  ${short(m)} ${y}`],
		['Do MMM YYYY with tabs', (y, m, d) => `${ordinal(d)}\t${short(m)}\t${y}`],
		['Do MMM YYYY with a space and a tab', (y, m, d) => `${ordinal(d)} ${short(m)}\t${y}`],
		['Turkish with extra spaces', (y, m, d) => ` ${d}  ${TURKISH[m - 1]}   ${y} `],
		['Turkish with no-break spaces', (y, m, d) => `${d}\u00a0${TURKISH[m - 1]}\u00a0${y}`],
		['Turkish in capitals (İ, I)', (y, m, d) => `${d} ${TURKISH[m - 1].toLocaleUpperCase('tr')} ${y}`],
		['Turkish in lower case', (y, m, d) => `${d} ${TURKISH[m - 1].toLocaleLowerCase('tr')} ${y}`],
	])('%s', (_, spell) => {
		expect(misread(spell)).toEqual(NOTHING);
	});

	test('with a 2-digit year and a time', () => {
		expect(misread((y, m, d) => `${d} ${TURKISH[m - 1]} ${pad(y % 100)} 14:30`, 14, 30)).toEqual(NOTHING);
		expect(misread((y, m, d) => `${d} ${short(m)} ${pad(y % 100)} 14:30:15`, 14, 30, 15)).toEqual(NOTHING);
	});

	test('capitals in weekday names', () => {
		expect(new kk_date('PAZARTESİ, 15 OCAK 2024').format('YYYY-MM-DD')).toBe('2024-01-15');
		expect(kk_date.isValid('SALI, 16 OCAK 2024', 'dddd, DD MMMM YYYY', true)).toBe(true);
		expect(kk_date.isValid('SALI, 15 OCAK 2024', 'dddd, DD MMMM YYYY', true)).toBe(false); // a Monday
	});
});

describe('surrounding and repeated white space does not change the date', () => {
	test.each([
		[' 2024-01-15', 'YYYY-MM-DD', '2024-01-15 00:00:00'],
		['2024-01-15 14:30 ', 'YYYY-MM-DD HH:mm', '2024-01-15 14:30:00'],
		['\t20240115\n', 'YYYYMMDD', '2024-01-15 00:00:00'],
		['04.01.2024  14:30', 'DD.MM.YYYY HH:mm', '2024-01-04 14:30:00'],
		['  15 January 2024  ', 'DD MMMM YYYY', '2024-01-15 00:00:00'],
	])('%j', (text, detected, expected) => {
		const date = new kk_date(text);
		expect([date.detected_format, date.format('YYYY-MM-DD HH:mm:ss')]).toEqual([detected, expected]);
	});

	test('a time, a UTC string and a narrow no-break space before PM (Intl output)', () => {
		expect(new kk_date(' 14:30 ').format('HH:mm')).toBe('14:30');
		expect(new kk_date('10:30\u202fPM').format('HH:mm')).toBe('22:30');
		expect(new kk_date('2024-01-15T10:00:00Z\n').toISOString()).toBe('2024-01-15T10:00:00.000Z');
	});

	test('a forced template still has to match the text exactly', () => {
		expect(() => new kk_date('04.01.2024 ', 'DD.MM.YYYY')).toThrow('Invalid format ! DD.MM.YYYY !');
	});

	test('white space alone is no date, however long', () => {
		for (const text of ['', ' ', '\n\t ', ' '.repeat(100000)]) {
			expect(() => new kk_date(text)).toThrow('Invalid Date');
		}
	});
});

describe('a text that does not name a full date is not completed by the engine', () => {
	test.each([
		// a word that is no month name, and a year (was 1 January of that year)
		'Subat 2024',
		'Agustos 2024',
		'Ocakk 2024',
		'Blah 2024',
		'Eylul 2024 10:00',
		'Foo 2024 GMT',
		'Monday 2024',
		// a month and a day without a year (was the year 2001)
		'04.01',
		'4-1',
		'1/15',
		'12-25',
		'12.30',
		'01-24',
		// one number (was a month of 2001 or a year of the 20th century)
		'5',
		'12',
		'50',
		'99',
		'100',
		// times that do not exist (their seconds were a year)
		'12:30:60',
		'12:60',
		'12:30:90 PM',
		// digits without separators and with a 2-digit year: YYMMDD, DDMMYY or a number
		'010101',
		'240115',
		'010203040506',
		// no day either: the engine takes it for a year (January 1, 2032 and 1999)
		'32 January',
		'January 32',
		'99/05',
		'5/99',
		'Mon Jan 32',
		'Jan 99',
		'32 Ocak',
		// three digits are no year
		'202-10-11',
		'1/4/202',
		'Jan 15 202',
		// the engine takes them for 2023 and 1950
		'1/4/0023',
		'Jan 15 0050',
		// neither a usual spelling nor the order of the engine (month first)
		'11Z10.2023',
		'12Z10.2023',
		'12Z12.2023',
		// a closing parenthesis alone starts no comment
		')Foo 2024',
		// more numbers than a date has
		'Jan 15 2024 12',
		'Mart 04.01.2024',
	])('%s', (text) => {
		expect(() => new kk_date(text)).toThrow('Invalid Date');
	});

	test('a year alone, a year and a month, and full dates in other forms are kept', () => {
		for (const [text, expected] of [
			['2024', '2024-01-01 00:00'],
			['2024/05', '2024-05-01 00:00'],
			['2024.5', '2024-05-01 00:00'],
			['May 2024', '2024-05-01 00:00'],
			['May, 2024', '2024-05-01 00:00'],
			['Wed May 2024', '2024-05-01 00:00'],
			// the engine skips comments in parentheses, also nested ones
			['(yearly) 2024', '2024-01-01 00:00'],
			['2024 (a (b) c)', '2024-01-01 00:00'],
			['Aug 23, 2024 10:30 PM', '2024-08-23 22:30'],
			['Tuesday Jan 15 2024', '2024-01-15 00:00'],
			['foo 2024/01/15', '2024-01-15 00:00'],
			['15-Jan-24', '2024-01-15 00:00'],
			['Mon Jan 15 2024 10:30:00', '2024-01-15 10:30'],
		]) {
			expect(`${text} ${new kk_date(text).format('YYYY-MM-DD HH:mm')}`).toBe(`${text} ${expected}`);
		}
	});

	test('a text with a T that ends with Z is only ISO 8601 when it is written like it', () => {
		// "Tue" has the T. The engine reads these as 2001, May 1, January 4 and January 1
		for (const text of ['T 5Z', 'Tue 5Z', 'Foo Tar 2024Z', 'Tue 12.30.45Z']) {
			expect(new Date(text).getTime()).not.toBeNaN(); // the engine does accept it
			expect(() => new kk_date(text)).toThrow('Invalid Date');
		}
		for (const [text, expected] of [
			['Tue 1.4.2024 10:00Z', Date.UTC(2024, 3, 1, 10)],
			['Thu, 04-01-2024 10:00 Z', Date.UTC(2024, 0, 4, 10)],
			['Tue Jan 16 2024 10:00Z', Date.UTC(2024, 0, 16, 10)],
			['2024-01-15T10:00Z', Date.UTC(2024, 0, 15, 10)],
			['2024-01-15T10:00:00.123456Z', Date.UTC(2024, 0, 15, 10, 0, 0, 123)],
			['+002024-01-15T10:00Z', Date.UTC(2024, 0, 15, 10)],
			['2024-01T10:00Z', Date.UTC(2024, 0, 1, 10)],
		]) {
			for (const timezone of [SYSTEM_TIMEZONE, 'Asia/Tokyo']) {
				kk_date.config({ timezone });
				expect(`${text} ${new kk_date(text).getTime()}`).toBe(`${text} ${expected}`);
			}
		}
		// without a year it is in the current one: 2027 has begun in Tokyo, and not in New York
		jest.useFakeTimers({ now: Date.UTC(2026, 11, 31, 20) });
		try {
			for (const [timezone, year] of [
				['Asia/Tokyo', 2027],
				['America/New_York', 2026],
			]) {
				kk_date.config({ timezone });
				expect(new kk_date('Tue Jan 16 Z').getTime()).toBe(Date.UTC(year, 0, 16));
			}
		} finally {
			jest.useRealTimers();
		}
	});

	test('the notations of Date itself read back for every year', () => {
		for (const year of [-271820, -1, 50, 1650, 1969, 2024, 9999, 12024, 275760]) {
			const date = new Date(0);
			date.setFullYear(year, 1, 3);
			// toString() has no seconds of the offset (local mean time), and the engine cannot read its own
			// text of a year below 100
			for (const text of [year > 1972 ? date.toString() : null, year > 99 ? date.toUTCString() : null, date.toISOString()].filter(Boolean)) {
				expect(`${text} ${new kk_date(text).getTime()}`).toBe(`${text} ${date.getTime()}`);
			}
		}
	});

	test('a month name and a day without a year are in the current year, in either order', () => {
		// "now" is 2026-12-31 22:30 UTC: already 2027 in Istanbul, the global timezone
		const texts = ['15 Jan', 'Jan 15', 'January 15', 'Mon Jan 15', 'Jan 15 14:30', '15 Ocak 14:30', 'Jan 15 02:30 PM'];
		const read = runInZone(
			'UTC',
			`kk_date.setTimezone('Europe/Istanbul'); return ${JSON.stringify(texts)}.map((text) => new kk_date(text).format('YYYY-MM-DD HH:mm'));`,
			Date.UTC(2026, 11, 31, 22, 30),
		);
		expect(read).toEqual([
			'2027-01-15 00:00',
			'2027-01-15 00:00',
			'2027-01-15 00:00',
			'2027-01-15 00:00',
			'2027-01-15 14:30',
			'2027-01-15 14:30',
			'2027-01-15 14:30',
		]);
		const days = Array.from({ length: 31 }, (_, i) => `January ${i + 1}`);
		const read31 = runInZone('UTC', `return ${JSON.stringify(days)}.map((text) => new kk_date(text).format('YYYY-MM-DD'));`, Date.UTC(2026, 5, 1));
		expect(read31).toEqual(days.map((_, i) => `2026-01-${pad(i + 1)}`));
		const absolute = runInZone('Asia/Tokyo', "return new kk_date('Jan 15 14:30 GMT+0300').toISOString();", Date.UTC(2026, 5, 1));
		expect(absolute).toBe('2026-01-15T11:30:00.000Z');
	});
});

describe('a comment in parentheses is skipped, but not when it has what the date lacks', () => {
	const read = (text) => {
		try {
			return new kk_date(text).format('YYYY-MM-DD HH:mm');
		} catch (error) {
			return error.message;
		}
	};
	const YEAR = 2026;
	// (a clock that stands still: the year could change between this line and a test)
	beforeEach(() => jest.useFakeTimers({ now: Date.UTC(YEAR, 5, 15, 12) }));
	afterEach(() => jest.useRealTimers());

	test.each([
		['the year', '10 August (1955)', `${YEAR}-08-10 00:00`],
		['the year', 'August 10 (1955)', `${YEAR}-08-10 00:00`],
		['the year', '(1955) 10 August', `${YEAR}-08-10 00:00`],
		['a period of years', '5 May (2023-2024)', `${YEAR}-05-05 00:00`],
		['the year, short', "10 August ('55)", '2010-08-01 00:00'],
		['the year, in a comment that does not end', '10 August (in 1955', `${YEAR}-08-10 00:00`],
		['the time', '23 August 2024 (10:30)', '2024-08-23 00:00'],
		['the time', '23.08.2024 (10:30)', '2024-08-23 00:00'],
		['the time', '08/23/2024 (9:30 PM)', '2024-08-23 00:00'],
		['the time', '2024-08-23 (10:30)', '2024-08-23 00:00'],
		['the time', '(10:30) 23 August 2024', '2024-08-23 00:00'],
		['a period of time', '23.08.2024 (10:30-11:30)', '2024-08-23 00:00'],
		['the time', '10 August (10:30)', `${YEAR}-08-10 00:00`],
		['the month', '2024 (August)', '2024-01-01 00:00'],
		['the month and the day', '2024 (May 5)', '2024-01-01 00:00'],
		['the month, in another language', '2024 (Ağustos)', '2024-01-01 00:00'],
		['the day', 'August (15) 2024', '2024-08-01 00:00'],
		['the day', 'August 2024 (15th)', '2024-08-01 00:00'],
		['the day', '2024-08 (23)', '2024-08-01 00:00'],
		['PM', '15 August 2024 10:30 (PM)', '2024-08-15 10:30'],
		['PM', '10:30 (p.m.) 15 August 2024', '2024-08-15 10:30'],
		// the same in other digits and signs, and in the languages that write the part of the day next to the time
		['the year', '10 August (\u0661\u0669\u0665\u0665)', `${YEAR}-08-10 00:00`],
		['the year', '10 August (\uff11\uff19\uff15\uff15)', `${YEAR}-08-10 00:00`],
		['the year', 'August 23 (\u201924)', `${YEAR}-08-23 00:00`],
		['the year', 'August 23 (\u201824)', `${YEAR}-08-23 00:00`],
		['the day', 'August 2024 (\uff11\uff15)', '2024-08-01 00:00'],
		['the time', '23 August 2024 (\uff11\uff10\uff1a\uff13\uff10)', '2024-08-23 00:00'],
		['PM', '2024-08-23 2:30 (\uff30\uff2d)', '2024-08-23 02:30'],
		['PM in Chinese', '2024-08-23 2:30 (下午)', '2024-08-23 02:30'],
		['AM in Chinese', '2024-08-23 12:30 (上午)', '2024-08-23 12:30'],
		['PM in Japanese', '2024/08/23 2:30 (午後)', '2024-08-23 02:30'],
		['AM in Japanese', '2024/08/23 12:30 (午前)', '2024-08-23 12:30'],
		['PM in Korean', '2024-08-23 2:30 (오후)', '2024-08-23 02:30'],
		['AM in Korean', '2024-08-23 12:30 (오전)', '2024-08-23 12:30'],
	])('%s: "%s" is invalid, and not %s', (_, text) => {
		expect(read(text)).toBe('Invalid Date');
	});

	test.each([
		['10 August (Friday)', `${YEAR}-08-10 00:00`],
		['10 August (week 32)', `${YEAR}-08-10 00:00`],
		['23 August 2024 (Friday)', '2024-08-23 00:00'],
		['23.08.2024 (2)', '2024-08-23 00:00'],
		['23 Aug 2024 (updated 2025)', '2024-08-23 00:00'],
		["23 Aug 2024 (the class of '55)", '2024-08-23 00:00'],
		["Aug '24 (final)", '2024-08-01 00:00'],
		['23 Aug 2024 10:30 (11:30)', '2024-08-23 10:30'],
		['23 Aug 2024 (GMT+03:00)', '2024-08-23 00:00'],
		['2024-08-23 (UTC -03:30)', '2024-08-23 00:00'],
		['2024 (est.)', '2024-01-01 00:00'],
		['2024 (yearly)', '2024-01-01 00:00'],
		['August 2024 (31 days)', '2024-08-01 00:00'],
		['2024-08 (draft 2)', '2024-08-01 00:00'],
		['15 August 2024 10:30 PM (evening)', '2024-08-15 22:30'],
		['2024/08/23(金) 10:30', '2024-08-23 10:30'],
		// (as many numbers outside of the parentheses would be none of a date)
		['5 January 2024 10:30 (from 10.1.2.3 [10.1.2.4] port 1234 with id 5 6 7 8 9 10)', '2024-01-05 10:30'],
		['2024-08-23 10:30 (Raum \uff15)', '2024-08-23 10:30'],
		['23 August 2024 (\u0663 days)', '2024-08-23 00:00'],
	])('"%s" is %s', (text, expected) => {
		expect(read(text)).toBe(expected);
	});

	test('what Date writes keeps its instant', () => {
		for (const zone of ['Asia/Istanbul', 'America/New_York', 'Asia/Kolkata']) {
			const text = runInZone(zone, 'return String(new Date(1724407200000));');
			expect(text).toMatch(/\(.+\)$/);
			expect([text, new kk_date(text).getTime()]).toEqual([text, 1724407200000]);
		}
	});

	test.each(['full', 'long', 'medium'])('Basque has the time in parentheses (%s)', (dateStyle) => {
		const format = new Intl.DateTimeFormat('eu', { dateStyle, timeStyle: 'short', timeZone: 'UTC' });
		for (let month = 0; month < 12; month++) {
			const instant = Date.UTC(2026, month, 5, 15, 6);
			const text = format.format(instant);
			expect(text).toMatch(/\(15:06\)$/);
			expect([text, read(text)]).toEqual([text, new Date(instant).toISOString().slice(0, 16).replace('T', ' ')]);
		}
	});
});

describe('the parse cache and the global timezone see the same dates', () => {
	const TEXTS = ['4.1.2024 14:30', '04.01.2024 ', '15 Jan 24', '1st  Jan 2024', 'Per 04.01.2024, 14:30', '15.03.12', '2-1-24 08:05'];
	const EXPECTED = [
		'2024-01-04 14:30',
		'2024-01-04 00:00',
		'2024-01-15 00:00',
		'2024-01-01 00:00',
		'2024-01-04 14:30',
		'2012-03-15 00:00',
		'2024-01-02 08:05',
	];

	afterEach(() => {
		kk_date.caching({ status: false });
	});

	test.each([SYSTEM_TIMEZONE, 'Asia/Tokyo', 'America/Los_Angeles'])('global timezone %s', (timezone) => {
		kk_date.config({ timezone });
		const read = () => TEXTS.map((text) => new kk_date(text).format('YYYY-MM-DD HH:mm'));
		expect(read()).toEqual(EXPECTED);
		kk_date.caching({ status: true });
		expect(read()).toEqual(EXPECTED); // stores
		expect(read()).toEqual(EXPECTED); // hits
		expect(kk_date.caching_status().totalHits).toBeGreaterThanOrEqual(TEXTS.length);
	});

	test('a time the system timezone skips is read in the global timezone', () => {
		// New York has no 2024-03-10 02:30, Istanbul (UTC+3) has
		const read = runInZone('America/New_York', "kk_date.setTimezone('Europe/Istanbul'); return new kk_date('10.3.2024, 02:30').toISOString();");
		expect(read).toBe('2024-03-09T23:30:00.000Z');
	});
});

// README: "A text that is no date throws, also where Date would make one up". Date takes every word that starts
// with the first three letters of an English month for that month, and skips words, signs and numbers it cannot use.
// HL7, DICOM and names of files leave out what they do not know: "201011" was 11 October 2020 and "201012011030" 12 October 2020, 01:10:30. (In the
// texts of 2024 the month would be 23, and nobody saw it)
describe('digits without signs that lack their last part, with a format', () => {
	const readWith = (...args) => {
		try {
			return new kk_date(...args).format('YYYY-MM-DD HH:mm:ss');
		} catch (error) {
			return error.message;
		}
	};
	const all = (format, text) => [
		kk_date.isValid(text, format),
		kk_date.isValid(text, format, true),
		readWith(text, format),
		readWith(text, format, { strict: true }),
	];
	const REFUSED = (format) => [false, false, `Invalid format ! ${format} !`, `Invalid format ! ${format} !`];

	test('a year and a month are no date', () => {
		for (let year = 1900; year < 2100; year++) {
			for (let month = 1; month <= 12; month++) {
				const text = `${year}${pad(month)}`;
				expect([text, ...all('YYYYMMDD', text)]).toEqual([text, ...REFUSED('YYYYMMDD')]);
			}
		}
	});

	test('a time without its seconds is none', () => {
		for (const [year, month, day] of DATES.filter((_, i) => i % 5 === 0)) {
			for (const time of ['0000', '0110', '1030', '2359']) {
				const text = `${year}${pad(month)}${pad(day)}${time}`;
				expect([text, ...all('YYYYMMDDHHmmss', text)]).toEqual([text, ...REFUSED('YYYYMMDDHHmmss')]);
			}
		}
	});

	test('what can only have a year of two digits still has one, unless it is strict', () => {
		for (const [text, format, expected] of [
			['240823', 'YYYYMMDD', '2024-08-23 00:00:00'],
			['990823', 'YYYYMMDD', '1999-08-23 00:00:00'],
			['201231', 'YYYYMMDD', '2020-12-31 00:00:00'],
			['201013', 'YYYYMMDD', '2020-10-13 00:00:00'],
			['240823103015', 'YYYYMMDDHHmmss', '2024-08-23 10:30:15'],
			['201012103015', 'YYYYMMDDHHmmss', '2020-10-12 10:30:15'], // (there is no hour 30)
			['201231103015', 'YYYYMMDDHHmmss', '2020-12-31 10:30:15'],
		]) {
			expect([text, ...all(format, text)]).toEqual([text, true, false, expected, 'Invalid Date']);
		}
	});
});

describe('texts that are no dates', () => {
	const read = (text, options) => {
		try {
			return new kk_date(text, options).format('YYYY-MM-DD HH:mm');
		} catch (error) {
			return error.message;
		}
	};
	// with and without strict; the same list back when every text is rejected
	const rejected = (texts) => texts.filter((text) => read(text) === 'Invalid Date' && read(text, { strict: true }) === 'Invalid Date');
	const expectRejected = (texts) => {
		expect(texts.map((text) => `${text}: ${read(text)}, strict: ${read(text, { strict: true })}`)).toEqual(
			texts.map((text) => `${text}: Invalid Date, strict: Invalid Date`),
		);
	};
	const expectRead = (rows) => {
		for (const [text, expected] of rows) {
			for (const options of [undefined, { strict: true }]) {
				expect(`${text} ${read(text, options)}`).toBe(`${text} ${expected}`);
			}
		}
	};
	// (a year that ends while these tests run would be another one; not 2024, which many of the texts name)
	const YEAR = 2026;
	beforeEach(() => {
		jest.useFakeTimers({ now: Date.UTC(YEAR, 11, 23, 12) });
	});
	afterEach(() => {
		jest.useRealTimers();
	});

	// words of several languages, none of them a month
	const NO_MONTHS = [
		'Marathon Marketing Market Marktstraße Marienplatz Marion Mareşal Marriott Marlboro Maraş Mardin Marmara March4 Marche',
		'Mayor Maybe Mayonnaise Mayday Mayıslar Junior Junction Juniper Julian Julius Jules Jülich Janitor Jane Janus Janissary',
		'Augusta1 Augustin Auguste Augment Apricot Aprikose Aproksimasyon Aprime Septic Septum September2 Sepet Separat',
		'Octopus October5 Octagon Octave Novak Novelty Novato Nova Novembers Decision Decimal Deck Decatur Dec4 December1',
		'Febrile Febru4 Junuary Januray Marhc Agust Decmber Marrask',
	]
		.join(' ')
		.split(' ')
		.filter((word) => /^\p{L}+$/u.test(word))
		// ("15. marrask." is 15 November in Finnish, up to ICU 75)
		.filter((word) => !new Intl.DateTimeFormat('fi', { day: 'numeric', month: 'short' }).format(new Date(2024, 10, 15)).includes(word.toLowerCase()));

	test.each([
		['a year', (word) => `${word} 2024`],
		['a day', (word) => `${word} 12`],
		['a day behind a dash', (word) => `${word}-12`],
		['a day and a year', (word) => `${word} 5, 2024`],
		['a day and a year, no comma', (word) => `${word} 5 2024`],
		['a day in front', (word) => `15 ${word}`],
		['a day in front and a year', (word) => `15 ${word} 2024`],
		['a day in front and a short year', (word) => `15 ${word} 24`],
		['a day in front and a time', (word) => `15 ${word} 14:30`],
		['a weekday and a zero-padded day in front', (word) => `Monday, 05 ${word} 2024`],
		['a year in front', (word) => `2024 ${word} 15`],
		['another word', (word) => `the ${word} 5`],
		['a time and a timezone', (word) => `15 ${word} 2024 14:30 GMT`],
		['a year and a month', (word) => `${word} 2024-5`],
		['a number with decimals', (word) => `${word} 1250.10`],
		['a real month and a day', (word) => `15 May ${word}`],
		['a real date', (word) => `15 May ${word}, 2024`],
		['a whole date in front', (word) => `15 May 2024 ${word}`],
	])('a word that starts like a month, and %s', (_, sentence) => {
		const texts = NO_MONTHS.map(sentence);
		expect(rejected(texts)).toEqual(texts);
		expect(texts.length).toBeGreaterThan(50);
	});

	test('a word in front of a whole date is still skipped, also when it starts like a month', () => {
		expectRead([
			['Hello, 15 May 2024', '2024-05-15 00:00'],
			['Marketing, 15 May 2024', '2024-05-15 00:00'],
			['Decision: May 15, 2024 14:30', '2024-05-15 14:30'],
			['Tarih: 04.01.2024', '2024-01-04 00:00'],
			['Market: 04.01.2024', '2024-01-04 00:00'],
			['Junior 2024/01/15', '2024-01-15 00:00'],
			['Mardi, January 2, 2024', '2024-01-02 00:00'],
		]);
	});

	// "5 Octo 2024" was invalid, and "Octo 5, 2024" and "5-Octo-2024" were not
	test('the beginning of an English name is the month in every notation', () => {
		const NOTATIONS = [
			...['5 {M} 2024', '5. {M} 2024', '{M} 5, 2024', '{M} 5 2024', '{M} 5th, 2024', '5th {M} 2024', '2024 {M} 5', '5 {M}, 2024', '5 {M} 24'],
			...['5-{M}-2024', '2024-{M}-05', '5/{M}/2024', '5.{M}.2024', '5{M}2024', "5 {M} '24", '05 {M} 2024 (note)', 'Due: 5 {M} 2024'],
		];
		const wrong = [];
		let count = 0;
		MONTHS.forEach((name, index) => {
			for (let length = 3; length <= name.length; length++) {
				for (const word of [name.slice(0, length), name.slice(0, length).toLowerCase()]) {
					for (const notation of NOTATIONS) {
						const text = notation.replace('{M}', word);
						count++;
						if (read(text) !== `2024-${pad(index + 1)}-05 00:00`) {
							wrong.push(`${text}: ${read(text)}`);
						}
					}
				}
			}
		});
		expect(wrong).toEqual([]);
		expect(count).toBe(2 * NOTATIONS.length * MONTHS.reduce((sum, name) => sum + name.length - 2, 0));
		// one letter too much or another one, a word behind it, less than three letters
		expectRejected(['5 Octa 2024', '5 Janur 2024', '5 Augustt 2024', '5 Octo foo 2024', '5 Octo Street', '5 Oc 2024', '5 Ja 2024', '5 Marca Street']);
	});

	test('names of months and their abbreviations are months', () => {
		// Date itself is asked: it reads all of these texts
		let count = 0;
		for (const name of MONTHS) {
			for (let length = 3; length <= name.length; length++) {
				for (const word of [name.slice(0, length), name.slice(0, length).toUpperCase(), `${name.slice(0, length)}.`]) {
					for (const text of [`${word} 5, 2024`, `${word} 2024`, `5 ${word} 2024 14:30 GMT`]) {
						expect(`${text} ${new kk_date(text).getTime()}`).toBe(`${text} ${new Date(text).getTime()}`);
						count++;
					}
				}
			}
		}
		expect(count).toBe(9 * MONTHS.reduce((sum, name) => sum + name.length - 2, 0));
		expectRead([
			['janvier 5, 2024', '2024-01-05 00:00'],
			['janv 5, 2024', '2024-01-05 00:00'], // (French "janv." without its period)
			['Mayıs 5, 2024', '2024-05-05 00:00'],
			['Julio 5, 2024', '2024-07-05 00:00'],
			['Augustus 2024', '2024-08-01 00:00'],
			['marraskuun 5, 2024', '2024-11-05 00:00'],
			['de febrièr 5, 2024', '2024-02-05 00:00'], // (what format() prints in Occitan)
			['Sept—2024', '2024-09-01 00:00'], // (V8 takes the dash for a letter)
			['August—5', `${YEAR}-08-05 00:00`],
		]);
	});

	test('without a year, the month of a rare language is only read when it is the global one', () => {
		// (as documented in the Formatting Guide; "maris" is March in Hausa, "marsi" in Zarma)
		expectRejected(['Janairu 5', 'Maris 12', 'Marsi 23']);
		expectRead([['Janairu 5, 2024', '2024-01-05 00:00']]);
		kk_date.config({ locale: 'ha' });
		expectRead([
			['Janairu 5', `${YEAR}-01-05 00:00`],
			['Maris 12', `${YEAR}-03-12 00:00`],
		]);
		// (what Intl prints for a month and a day in Occitan)
		kk_date.config({ locale: 'oc' });
		expectRead([['de març 23', `${YEAR}-03-23 00:00`]]);
	});

	test('months of several words, one of which looks like an English month, in their own language', () => {
		// "Dwe mar Achiel" is January in Luo
		const wrong = [];
		const counts = { read: 0, invalid: 0 };
		for (const locale of ['luo', 'mua', 'sbp', 'ga', 'vi']) {
			kk_date.config({ locale });
			for (let month = 0; month < 12; month++) {
				for (const template of ['MMMM YYYY', 'DD MMMM YYYY', 'DD MMMM', 'dddd, DD MMMM YYYY', 'DD MMMM YYYY HH:mm', 'MMMM D, YYYY', 'MMMM D']) {
					const day = template.includes('D') ? 9 : 1;
					const text = new kk_date(new Date(YEAR, month, day)).format(template);
					const result = read(text);
					counts[result === 'Invalid Date' ? 'invalid' : 'read']++;
					if (result !== 'Invalid Date' && result !== `${YEAR}-${pad(month + 1)}-${pad(day)} 00:00`) {
						wrong.push(`${locale} ${text}: ${result}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		// the first five of the templates
		expect(counts.read).toBeGreaterThanOrEqual(5 * 5 * 12);
	});

	test('an abbreviation that is a month and a weekday of rare languages', () => {
		expectRejected(['Kam. 2024']);
		kk_date.config({ locale: 'rw' }); // (Kinyarwanda: June)
		expectRead([['Kam. 2024', '2024-06-01 00:00']]);
	});

	test('a cached date of the global language is not used with another one', () => {
		try {
			kk_date.caching({ status: true });
			const texts = ['Janairu 5', '15 Janairu 2024 Lit'];
			for (let round = 0; round < 2; round++) {
				kk_date.config({ locale: 'ha' });
				expect(texts.map((text) => read(text, { strict: true }))).toEqual([`${YEAR}-01-05 00:00`, '2024-01-15 00:00']);
				kk_date.config({ locale: 'en' });
				expect(texts.map((text) => read(text, { strict: true }))).toEqual(['Invalid Date', 'Invalid Date']);
			}
		} finally {
			kk_date.caching({ status: false });
		}
	});

	test('in an engine that has only English names, a name of another language is no month', () => {
		// (Finnish "marraskuu" is November, and starts like March)
		const TEXTS = [
			'marraskuu 2024',
			'marraskuu 15, 2024',
			'15 marraskuu 2024 14:30 GMT',
			'Monday, 05 marraskuu 2024',
			'Mayrnt 2024',
			'martes, enero 2, 2024',
			'tháng 1 5 2024',
			'19 Mayıs Mahallesi',
			'May 5, 2024',
			'Sept 5, 2024',
		];
		const out = runInZone(
			'UTC',
			`return [undefined, { strict: true }].map((options) => ${JSON.stringify(TEXTS)}.map((text) => {
				try { return new kk_date(text, options).format('YYYY-MM-DD'); } catch (error) { return error.message; }
			}));`,
			undefined,
			"Intl.DateTimeFormat.supportedLocalesOf = (locales) => [].concat(locales).filter((locale) => locale.startsWith('en'));",
		);
		const expected = [...Array(8).fill('Invalid Date'), '2024-05-05', '2024-09-05'];
		expect(out).toEqual([expected, expected]);
	});

	test('the number has to belong to the month', () => {
		expectRejected([
			'May contain 5%',
			'It may take 10',
			'You may pay 20',
			'We march at 10',
			'You march 10',
			'Jan Novak 1984',
			'April Smith 12',
			'August Wilhelm 5, 2024',
			'May the 5, 2024',
			'marzo de 5',
			'Mart %20',
			'%20 Mart',
			'Mart: 20',
			'Mart = 20',
			'August #5',
			'May 5%',
			'May 5!',
			'Bruno Mars 2024',
			'Migros Mart 12',
			'Stadyum 19 Mayıs',
			'5-10 May',
			// (no notation has the year between the month and the day: these are an amount, two years, a plate)
			'Mart 1250.10',
			'May 2024-25',
			'APR 5301-30',
			'15 2024 May',
			'May 5-10',
			'Aug 23/24',
		]);
		expectRead(
			[
				['Jan 15', `${YEAR}-01-15 00:00`],
				['Jan. 15', `${YEAR}-01-15 00:00`],
				['Jan-15', `${YEAR}-01-15 00:00`],
				['Jan (the first month) 15, 2024', '2024-01-15 00:00'],
				['January, 15 2024', '2024-01-15 00:00'],
				['marzo de 2024', '2024-03-01 00:00'], // (what Intl prints in Spanish, and in Catalan)
				['març del 2024', '2024-03-01 00:00'],
				['May-5-10', '2010-05-05 00:00'],
				['May 5, 10', '2010-05-05 00:00'],
				['15/Jan/2024', '2024-01-15 00:00'],
				['Fri Aug 23 14:30:00 UTC 2024', '2024-08-23 14:30'],
			].map(([text, expected]) => [text, text.includes('UTC') ? new kk_date('2024-08-23T14:30:00Z').format('YYYY-MM-DD HH:mm') : expected]),
		);
	});

	test('the word behind a day and a month has to be a weekday', () => {
		// Turkish streets, squares, schools and stops
		expectRejected([
			'19 Mayıs Mahallesi',
			'15 Temmuz Meydanı',
			'29 Ekim Bulvarı',
			'23 Nisan İlkokulu',
			'30 Ağustos Caddesi',
			'10 Kasım Parkı',
			'19 Mayıs 2024 Mahallesi',
			'15 Temmuz Meydanı 14:30',
			'15 Temmuz Meydanı, 2024',
			'14 juillet Paris',
			'12 may be',
			'15 May Street',
			'15 May meeting',
			'15 May meeting 14:30',
			'15 May meeting, 2024',
			'15 May meeting 2024',
			// weekdays in another language than that of the month ("sk" in Lithuanian, "st" in Czech, "so" in German, "to" in Finnish)
			'15 Temmuz Sk',
			'15 May St',
			'15 May St, 2024',
			'15 May St 2024',
			'12 may so',
			'12 May so.',
			'15 May 2024 to',
			'15 January PM',
		]);
		const names = [];
		for (const locale of ['en', 'tr', 'de', 'fr', 'pt', 'vi', 'he', 'ru', 'ar', 'el']) {
			for (const weekday of ['long', 'short']) {
				names.push(new Intl.DateTimeFormat(locale, { weekday }).format(new Date(YEAR, 0, 15)));
			}
		}
		for (const name of names.filter((name) => !/^[a-z]{1,3}\d{0,2}\.?$/i.test(name))) {
			expect(`${name} ${read(`15 January ${name}`)}`).toBe(`${name} ${YEAR}-01-15 00:00`);
		}
		for (const text of [
			'15 Ocak Pzt',
			'15 januari ma',
			'15 Januar Mo',
			'15 ledna po',
			'15 janvier lun.',
			'15 janeiro segunda-feira',
			'15 January Mon',
			'15 januára ut', // (Tuesday in Slovak, and Universal Time)
		]) {
			expect(`${text} ${read(text)}`).toBe(`${text} ${YEAR}-01-15 00:00`);
		}
		expect(read('15 Ocak Pazartesi, 2024', { strict: true })).toBe('2024-01-15 00:00');
		// (English names go with months of every language; Intl has no others in some of them)
		expect(read('23 نوامبر 2024 Sat', { strict: true })).toBe('2024-11-23 00:00');
		// (a short name in letters no everyday word of another language has: Kazakh)
		expect(read('15 қаңтар 2024 дс', { strict: true })).toBe('2024-01-15 00:00');
		expect(read('15 Ocak Salı, 2024', { strict: true })).toBe('Invalid Date'); // it was a Monday
	});

	test('a year has two or four digits, more only in the notations of Date', () => {
		expectRejected([
			'Marion, IN 46952',
			'Augusta, GA 30901',
			'April 90210',
			'May 5, 12024',
			'5 May 20245',
			'Aug 23 275760',
			// one digit: rather a version, a section or a dimension
			'10.15.7',
			'1/2/3',
			'3/4/5',
			'1.2.3',
			'Jan 5 3',
			'5 Jan 3',
			'5 Jan 3 14:30',
			'1/2/3 14:30',
			'0/01-24',
		]);
		for (const ms of [8.64e15, Date.UTC(12024, 1, 3)]) {
			const date = new Date(ms);
			const texts = [date.toString(), date.toUTCString(), date.toDateString()];
			expect(texts.map((text) => new Date(new kk_date(text).getTime()).getUTCFullYear())).toEqual(Array(3).fill(date.getUTCFullYear()));
			expect(texts.slice(0, 2).map((text) => new kk_date(text, { strict: true }).getTime())).toEqual([ms, ms]);
		}
	});

	test('two numbers are a year and a month only as YYYY-MM and YYYY/MM, alone', () => {
		expectRejected([
			'1250.10',
			'1250,10',
			'$1250.10',
			'TL 1250.10',
			'1250.10 TL',
			'€ 1250,10',
			'1000.5',
			'9999.9',
			'Invoice 1234-5',
			'ISO 8601-1',
			'DIN 5008-1',
			'ABC-1234-12',
			'Foo 2024 5',
			'TL 2024.10',
			'2024 5',
			'2024 05',
			'2024 - 5',
			'2024,05',
			'2024-05!',
			'2024/012',
			'2024-0005',
			'10:30 2024-05',
			'2024-05 10:30',
		]);
		for (let month = 1; month <= 12; month++) {
			const expected = `2024-${pad(month)}-01 00:00`;
			expectRead(
				[`2024-${pad(month)}`, `2024-${month}`, `2024/${pad(month)}`, `2024/${month}`, ` 2024/${month} (month)`].map((text) => [text, expected]),
			);
		}
		// every amount of 1000.00 to 9999.99: the years kk-date's own formats with dots know stay (as "2024.05")
		const dates = [];
		for (let cents = 100000; cents < 1000000; cents += 101) {
			const text = (cents / 100).toFixed(2);
			for (const amount of [text, text.replace('.', ','), `$${text}`, `${text} TL`, `TL ${text}`]) {
				if (read(amount) !== 'Invalid Date') {
					dates.push(amount);
				}
			}
		}
		expect(dates.filter((text) => !/^(1[7-9]|2[01])\d\d\.(0[1-9]|1[0-2])$/.test(text))).toEqual([]);
	});

	test('a range of times is no time with an offset', () => {
		expectRejected(['Aug 23, 2024 2:30PM-4:30PM', 'Aug 23, 2024 2:30 PM-4:30 PM', '8/23/2024 2:30pm-4:30pm', '23 Aug 2024 9:00am-10:00am']);
		expect(new kk_date('Aug 23, 2024 2:30 PM -04:30').toISOString()).toBe('2024-08-23T19:00:00.000Z');
	});

	test('an apostrophe is only the sign of a year behind the month', () => {
		expect(new kk_date("Apr '28").format('YYYY-MM-DD')).toBe('2028-04-01');
		// what a spreadsheet writes in front of a text
		jest.useFakeTimers({ now: Date.UTC(2026, 5, 15, 12) });
		try {
			expect(new kk_date("'28-Apr").format('YYYY-MM-DD')).toBe('2026-04-28');
			expect(new kk_date("'28 April").format('YYYY-MM-DD')).toBe('2026-04-28');
		} finally {
			jest.useRealTimers();
		}
	});

	test('a month and a year have no time: the day has been taken for something else', () => {
		expectRejected(['2:30pm-23 Aug 2024', '14:30-23 Aug 2024', '14:30-5 Aug 2024', '2024 Aug 23:', 'August 2024 10:30', "Aug '24 10:30"]);
	});

	test('a year is no offset', () => {
		expectRejected(['1:14pm mar 30 -2026']);
		// (this was 27 November, 06:54, with "-2024" as an offset, and is what it says, like "10:30 26-Nov-2024")
		for (const text of ['10:30 26-nov.-2024', '10:30 26-Nov-2024', '10:30, 26-Nov-2024']) {
			expect([text, new kk_date(text).format('YYYY-MM-DD HH:mm')]).toEqual([text, '2024-11-26 10:30']);
		}
	});

	// "May 5-10" and "mar 14.30" were none, but with a remark or a space in front of the comma they were 5 May 2010 and 14 March 2030
	test('two days, or a time with a point, behind a month and a remark', () => {
		expectRejected(['May (x), 5-10', 'May , 5-10', 'May (x) 5-10', 'August (Friday), 17.30', 'August , 17.30', 'Mar (x), 14.30', 'Aug. (x), 23/24']);
		expectRead([
			['Aug (x), 23, 24', '2024-08-23 00:00'],
			['Aug-23-24', '2024-08-23 00:00'],
			['Aug (x) 23-2024', '2024-08-23 00:00'],
		]);
	});

	test('two days, two months and lists are no date', () => {
		expectRejected([
			'agosto 5-27, 2024',
			'Eylül 10-15, 2026',
			'10-15, 2026',
			'Mar 14-Oct 27',
			'May 5 & 10',
			'5% May 2024',
			'May 5% 2024',
			'00, 4, 6',
		]);
		expect(new kk_date('mar 14 oct 27').format('YYYY-MM-DD')).toBe('2027-10-14'); // (Tuesday in Spanish)
		// (they were 10 March 2012, 10 December 2024, 5 March 2010 and 5 November 2010)
		expectRejected(['Mar 10-12', 'Mar 10-12 2024', '5-10 Mar', 'Mar 5-11 10', 'mar 5-11 2024 10:30']);
		// (was the 23rd of 2024)
		for (const dots of ['...', '…', '..', ' ... ', ' … ']) {
			expectRejected([`October 23${dots}24`, `Oct 23${dots}24`, `23${dots}24 October`, `23${dots}24 Oct`, `32${dots}24 October`]);
		}
	});

	// "Mar" is also a Tuesday (French, Italian, Spanish), and "Ara", which is December in Turkish, a Sunday in Bambara: the two days were a day and
	// the number of a month
	test('two days next to the name of a month, in every common language', () => {
		const names = new Set();
		for (const language of Object.keys(iso6391_languages).filter((name) => Intl.DateTimeFormat.supportedLocalesOf([name]).length > 0)) {
			for (const month of ['long', 'short']) {
				const formats = [{ month }, { month, day: 'numeric' }].map(
					(options) => new Intl.DateTimeFormat(language, { ...options, timeZone: 'UTC', calendar: 'gregory' }),
				);
				for (let m = 0; m < 12; m++) {
					for (const format of formats) {
						const name = format.formatToParts(Date.UTC(2024, m, 15)).find(({ type }) => type === 'month').value;
						names.add(name[0].toLocaleUpperCase(language) + name.slice(1));
					}
				}
			}
		}
		for (const name of ['Mar', 'Ara', 'Aralık', 'March']) {
			expect(names).toContain(name);
		}
		const words = [...names].filter((name) => /\p{L}/u.test(name));
		expect(words.length).toBeGreaterThan(1000);
		for (const locale of ['en', 'tr', 'es']) {
			kk_date.config({ locale });
			const forms = ['# 5-11 2024', '# 5 - 11 2024', '#. 5-11 2024', '5-11 # 2024', '# 5/11 2024', 'Fri # 5-11 2024 10:30'];
			expectRejected(words.flatMap((name) => forms.map((form) => form.replace('#', name))));
		}
		// a whole date behind the weekday (5 November 2024 was a Tuesday)
		expect(['mar 5-11-2024', 'mar 5.11.2024', 'mar. 5 11 2024'].map((text) => new kk_date(text).format('YYYY-MM-DD'))).toEqual(
			Array(3).fill('2024-11-05'),
		);
	});

	// (were 10 April 2024, 3 November 2024 and 11 May 2024: no language writes two different signs in one date)
	test('two different signs behind another word', () => {
		const words = ['Ubuntu', 'Version', 'Room', 'Tarih:', 'pages', 'Fatura Ekim', 'den'];
		const dates = [
			'10.04 2024',
			'3-11 2024',
			'3.11-2024',
			'3-11.2024',
			'3 11.2024',
			'3 11-2024',
			'5/11 2024',
			'5/11-2024',
			'5-11/2024',
			'2024 5-6',
			'2024-5 6',
		];
		expectRejected(words.flatMap((word) => dates.map((date) => `${word} ${date}`)));
		// (an order, and not a Monday in Czech: like 'PO 3/4/24')
		expectRejected(['PO 3/4 2024', 'PO 3/4-2024', 'v. 3/4 2024']);
		// with nothing else than a weekday or a time in front of them, or with the same sign twice
		for (const [text, expected] of [
			['3-11 2024', '2024-11-03'],
			['3.11 2024', '2024-11-03'],
			['Sunday 3.11 2024', '2024-11-03'],
			['Pazar, 3-11 2024', '2024-11-03'],
			['10:30 3.11 2024', '2024-11-03'],
			['Tarih: 3.11.2024', '2024-11-03'],
			['Tarih: 3-11-2024', '2024-11-03'],
			['Tarih: 3. 11. 2024', '2024-11-03'],
			['Tarih: 3 - 11 - 2024', '2024-11-03'],
			['dne 3. 11 2024', '2024-11-03'], // (only a dot is missing)
			['Date: 11/3/2024', '2024-11-03'],
			['Date: 11/3/2024 10:30', '2024-11-03'],
			['Sun 11/3 2024', '2024-11-03'],
		]) {
			expect(`${text} ${new kk_date(text).format('YYYY-MM-DD')}`).toBe(`${text} ${expected}`);
		}
	});

	// (were 14 March 2030, 10 August 2030 and 5 January 2014)
	test('a time behind the day of a month is no year', () => {
		expectRejected(['mar 14.30', 'March 14.30', 'August 10 : 30', '5 January : 14', 'January 5 : 14', 'August 10 :30', 'August 10: 30']);
	});

	test('a year with an apostrophe, however the program that wrote it has turned it', () => {
		for (const apostrophe of ["'", '’', '‘']) {
			for (const [text, expected] of [
				[`Aug ${apostrophe}24`, '2024-08-01'],
				[`August ${apostrophe}24`, '2024-08-01'],
				[`23 Aug ${apostrophe}24`, '2024-08-23'],
				[`Aug 23, ${apostrophe}24`, '2024-08-23'],
			]) {
				expect(`${text} ${new kk_date(text).format('YYYY-MM-DD')}`).toBe(`${text} ${expected}`);
			}
		}
	});

	// Quicken writes "3/27'21", and Go "08/23 07:30:45AM '24 +0000" (time.Layout). (Refused for a week of 5.3.0, as the two signs are not the same)
	test('such a year behind a slash needs no other sign, as in QIF files', () => {
		kk_date.config({ timezone: 'UTC' });
		for (let i = 0; i < 400; i++) {
			const date = new Date(Date.UTC(1950, 0, 1) + i * 86400000 * 91);
			const [year, month, day] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
			const short = pad(year % 100);
			for (const text of [`${month}/${day}'${short}`, `${month}/${String(day).padStart(2)}'${short}`, `${pad(month)}/${pad(day)} '${short}`]) {
				expect([text, new kk_date(text).getTime()]).toEqual([text, date.getTime()]);
			}
			const layout = `${pad(month)}/${pad(day)} 07:30:45AM '${short} +0000`;
			expect([layout, new kk_date(layout).getTime()]).toEqual([layout, date.getTime() + ((7 * 60 + 30) * 60 + 45) * 1000]);
		}
		// (which one is the month?)
		expectRejected(["3.4'21", "3-4'21", "3 4'21", "3/27'21'22", "3/27 x '21"]);
	});

	// ("Mart '24" was read, because it starts like March, and "Nisan '24" was not)
	test('such a year is that of four digits behind the names of all languages', () => {
		const read = (text) => {
			try {
				return new kk_date(text).format('YYYY-MM-DD');
			} catch (error) {
				return error.message;
			}
		};
		for (const [locale, text, expected] of [
			['tr', "Eki '24", '2024-10-01'],
			['tr', "Ekim'24", '2024-10-01'],
			['tr', '15 Ekim ’24', '2024-10-15'],
			['en', "Ağustos '99", '1999-08-01'],
			['de', "15. März '24", '2024-03-15'],
			['fr', "août '24", '2024-08-01'],
			['en', "Summer '24", 'Invalid Date'],
			['en', "Class of '24", 'Invalid Date'],
			['en', "Est '24", 'Invalid Date'],
			['tr', "Ekim '2024", 'Invalid Date'],
			['tr', "Ekim '24 '25", 'Invalid Date'],
		]) {
			kk_date.config({ locale });
			expect([text, read(text)]).toEqual([text, expected]);
		}
		let count = 0;
		for (const locale of ['tr', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'pl', 'ru', 'el', 'sv', 'ko', 'ja', 'ar']) {
			kk_date.config({ locale });
			for (const month of ['long', 'short']) {
				for (const day of ['', '15 ']) {
					for (let m = 0; m < 12; m++) {
						const name = new Intl.DateTimeFormat(locale, { month, timeZone: 'UTC' }).format(Date.UTC(2024, m, 15));
						const expected = read(`${day}${name} 2024`);
						count += expected === `2024-${pad(m + 1)}-${day === '' ? '01' : '15'}` ? 1 : 0;
						expect([locale, `${day}${name} '24`, read(`${day}${name} '24`)]).toEqual([locale, `${day}${name} '24`, expected]);
					}
				}
			}
		}
		expect(count).toBeGreaterThan(500);
	});

	test('the century of a year with two digits does not depend on the spelling of the month', () => {
		for (const [text, expected] of [
			['15 févr. 60', '1960-02-15'],
			['15 mars 60', '1960-03-15'],
			['26 dez. 63', '1963-12-26'],
			['26 dez 63', '1963-12-26'],
			['26 dez. 49', '2049-12-26'],
			['26 dez. 50', '1950-12-26'],
		]) {
			expect(`${text} ${new kk_date(text).format('YYYY-MM-DD')}`).toBe(`${text} ${expected}`);
		}
		// with a format it is that of moment
		expect(new kk_date('26 dez. 63', 'D MMMM YYYY').format('YYYY')).toBe('2063');
	});

	test('a year is only a date alone', () => {
		expectRejected([
			'Est. 2024',
			'EST 2024',
			// ("Est" is August in Cornish, where 5 August is "2024 Est 5")
			'2024 EST',
			'2024 est',
			'2024 Est.',
			'AM 2024',
			'PM 2024',
			'2024 PM',
			'$ 2024',
			'#2024',
			'2024 %',
			'2024!',
			'"2024"',
			'-2024',
			'2024-',
			'2024.',
			'No. 2024',
			'2024 GMT',
			// (these seconds do not exist, and were a year)
			'10:15:2024',
			'08:00:1999',
			'12:30:3600',
			'5 Jan 12:30:3600',
			'12:30:90 5 Jan',
			'May 10:15:2024',
			'1/2 10:15:2024',
			'5 Jan 10:2024',
			'12:30 2024',
			'2024 10:30',
		]);
		expectRead([
			['2024', '2024-01-01 00:00'],
			[' 2024\n', '2024-01-01 00:00'],
			['(yearly) 2024', '2024-01-01 00:00'],
			['2024 (a (b) c)', '2024-01-01 00:00'],
		]);
	});

	test('a text with two months names no day', () => {
		expectRejected([
			'Jan - Mar 2024',
			'Jan/Mar 2024',
			'Jan-Mar 2024',
			'January March 2024',
			'Jan–Mar 2024',
			'May - Jun 5 2024',
			'Mar - Jul 2 2024',
			'Mar Jul 2024',
			'Mar, Jul 2024',
			"Mar, Jul '24",
			'Mar - Jul 2',
			'5 May - June 2024',
			'Jan Jan 2024',
			'May 5 May 2024',
			'15 May 2024 June',
			'5 Jan Mar',
			'5 Jan. Mar',
			'5 Jan Mar.',
			'1 Jul Mar',
			'Jan 5 Mar',
			'5 January March',
			'5 Jan Mar 10:30',
		]);
		// "mar" is Tuesday in Spanish, French, Italian and Romanian. 5 March 2024 and 2 July 2024 were ones
		expectRead([
			['mar, mar 5, 2024', '2024-03-05 00:00'],
			['mar., mars 5, 2024', '2024-03-05 00:00'],
			['mar 5 mar 2024', '2024-03-05 00:00'],
			['mar 2 jul 2024', '2024-07-02 00:00'],
			['Mar, 2 Jul 2024 10:30', '2024-07-02 10:30'],
			['Mar Jul 2 2024', '2024-07-02 00:00'],
			['Sen Mar 4 2024', '2024-03-04 00:00'], // (Monday in Indonesian, and September in Azeri)
			['Sen 4 Mar 2024', '2024-03-04 00:00'],
			['mar, 7 jul', `${YEAR}-07-07 00:00`],
			['Mar, Jul 7', `${YEAR}-07-07 00:00`],
			['15 august 2023 mar. 10:30', '2023-08-15 10:30'],
			['15 august 2023, mar. 10:30', '2023-08-15 10:30'],
			['15 august 2023 mar 10:30', '2023-08-15 10:30'],
		]);
		// (2 July of this year is a Thursday)
		expect([read('mar, 2 jul'), read('mar, 2 jul', { strict: true })]).toEqual([`${YEAR}-07-02 00:00`, 'Invalid Date']);
		expect(new kk_date('Mar, 2 Jul 2024 10:30:00 GMT').toISOString()).toBe('2024-07-02T10:30:00.000Z');
	});

	// "7 apr mar" has two months in English, and is a Tuesday in Italian
	test.each([
		['it', '7 apr mar', '04-07'],
		['it', '7 apr mar.', '04-07'],
		['es', '7 jul mar', '07-07'],
		['ro', '6 oct. mar.', '10-06'],
	])('but in %s, "mar" behind a month without a year is a Tuesday: %s', (locale, text, expected) => {
		kk_date.config({ locale: 'en' });
		expect(rejected([text])).toEqual([text]);
		kk_date.config({ locale });
		expectRead([[text, `${YEAR}-${expected} 00:00`]]);
		kk_date.config({ locale: 'en' });
	});

	test('an apostrophe marks a year', () => {
		expectRead([
			["Aug '24", '2024-08-01 00:00'],
			["August '24", '2024-08-01 00:00'],
			['August ’24', '2024-08-01 00:00'],
			["Aug. '99", '1999-08-01 00:00'],
			["Aug '00", '2000-08-01 00:00'],
			["23 August '24", '2024-08-23 00:00'],
			["Aug 23 '24", '2024-08-23 00:00'],
			["Aug 23, '24 14:30", '2024-08-23 14:30'],
			["8/23/'24", '2024-08-23 00:00'],
			['Aug-24', `${YEAR}-08-24 00:00`], // (no apostrophe: a day)
			['Aug 24', `${YEAR}-08-24 00:00`],
		]);
		// in front of the day, where Date takes it for the day
		expectRejected(["'24 Aug 23", "Aug '24 23", "'10/1/24", "Aug '5"]);
	});

	// "'Mart '24'" was 24 March of this year, as only a text with a single apostrophe had a year behind it
	test('an apostrophe marks a year between quotation marks as well', () => {
		for (const [month, name] of [
			['08', 'Aug'],
			['08', 'August'],
			['03', 'Mart'],
			['10', 'Eki'],
			['10', 'Ekim'],
			['05', 'mai'],
		]) {
			expectRead([
				[`'${name} '24'`, `2024-${month}-01 00:00`],
				[`"${name} '24"`, `2024-${month}-01 00:00`],
				[`“${name} ’24”`, `2024-${month}-01 00:00`],
				[`'${name} '24`, `2024-${month}-01 00:00`], // (a sheet writes one in front of a text)
				[`'5 ${name} '24'`, `2024-${month}-05 00:00`],
				[`'${name} 2024'`, `2024-${month}-01 00:00`],
			]);
			// the year, or a day between quotation marks
			expectRejected([`${name} '24'`, `'${name} '24' 10:30`, `'${name} '5'`]);
		}
		// (no sign of a year)
		expectRead([
			["'Aug 24'", `${YEAR}-08-24 00:00`],
			["'24 Aug'", `${YEAR}-08-24 00:00`],
			["'24 Aug 23'", '2023-08-24 00:00'],
		]);
	});

	test('a weekday that starts like a month, and the month in front of the day', () => {
		const wrong = [];
		const counts = { en: 0, others: 0 };
		for (const language of ['en', 'es', 'fr', 'it', 'ro', 'fil', 'ca', 'gl', 'sq', 'pt', 'de', 'tr', 'vi']) {
			const names = (options) => new Intl.DateTimeFormat(language, { ...options, calendar: 'gregory', timeZone: 'UTC' });
			const formats = ['long', 'short'].map((style) => [names({ weekday: style }), names({ month: style })]);
			for (const locale of ['en', language]) {
				kk_date.config({ locale });
				for (let day = Date.UTC(2024, 0, 1); day < Date.UTC(2025, 0, 1); day += 3 * 86400000) {
					const date = new Date(day);
					const [d, expected] = [date.getUTCDate(), date.toISOString().slice(0, 10)];
					for (const [weekdays, months] of formats) {
						const [weekday, month] = [weekdays.format(date), months.format(date)];
						for (const text of [`${weekday}, ${month} ${d}, 2024`, `${weekday} ${month} ${d} 2024`, `${month} ${d}, 2024`, `${month} ${d} 2024`]) {
							const result = read(text).slice(0, 10);
							counts[language === 'en' ? 'en' : 'others'] += result === expected ? 1 : 0;
							if (result !== expected && result !== 'Invalid Da') {
								wrong.push(`${locale} "${text}": ${result}, not ${expected}`);
							}
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(counts.en).toBe(122 * 2 * 2 * 4);
		expect(counts.others).toBeGreaterThan(5000);
		// "mar" is Tuesday as well: these are days of January and May
		expectRejected(['enero 2 martes 2024', 'ene 2 mar 2024', 'enero 2 mar 2024', 'mai 14 mar. 2024', 'mars, mai 14, 2024']);
	});

	test('the number of a Vietnamese month is not a day', () => {
		// what format('MMMM D YYYY') prints
		expectRead([
			['tháng 1 5 2024', '2024-01-05 00:00'],
			['Tháng 8 23 2024', '2024-08-23 00:00'],
			['tháng 12 11 2024 14:30', '2024-12-11 14:30'],
		]);
		// numbers with nothing but spaces between them are only a date without other words
		expectRejected(['Flat 1 5 2024', 'Room 12 25 2024', 'Room 2024 5 6', 'tháng 13 5 2024', 'tháng 2 31 2024', 'M11 5 2024']);
		expectRead([
			['1 5 2024', '2024-05-01 00:00'],
			['1(x) 5 2024', '2024-05-01 00:00'],
			['Cuma 23 8 2024', '2024-08-23 00:00'],
			['Thứ Sáu 23 8 2024', '2024-08-23 00:00'],
			['Thứ Sáu, tháng 1 5 2024', '2024-01-05 00:00'],
		]);
	});

	test('a two-digit year is only one in a text without other words', () => {
		expectRejected(['Version 1.2.10', 'Section 3-2-15', 'Flat 5 12/24', 'No: 4/1/24', 'Hello, 15 May 24', 'Room 5 May 10']);
		expectRead([
			['Per, 04.01.24', '2024-01-04 00:00'],
			['quinta-feira, 04.01.24', '2024-01-04 00:00'],
			['Thu 1/4/24', '2024-01-04 00:00'],
			['10:30 PM 4.1.24', '2024-01-04 22:30'],
			['Thu, 4 Jan 24 14:30', '2024-01-04 14:30'],
		]);
	});

	test('a year in front of a day and a month that do not exist', () => {
		kk_date.config({ timezone: 'UTC' }); // (31 March 2024 has no midnight in Beirut)
		expectRejected(['2024-31-04', '2024-30-02', '2023-29-02', '04-31-2024']);
		const wrong = [];
		for (let month = 1; month <= 12; month++) {
			for (let day = 13; day <= 31; day++) {
				const exists = day <= new Date(Date.UTC(2024, month, 0)).getUTCDate();
				const text = `2024-${day}-${pad(month)}`;
				if (read(text) !== (exists ? `2024-${pad(month)}-${day} 00:00` : 'Invalid Date')) {
					wrong.push(text);
				}
			}
		}
		expect(wrong).toEqual([]);
	});
});

test('strict: an offset no timezone has is invalid, in every spelling', () => {
	const SPELLINGS = [
		['2024-08-23 10:30 ', ':'],
		['2024-08-23 10:30 ', ''],
		['2024-08-23T10:30', ':'],
		['2024-08-23T10:30', ''],
		['2024-08-23T10:30:00.000', ':'],
		['Fri, 23 Aug 2024 10:30:00 ', ''],
		['Fri Aug 23 2024 10:30:00 GMT', ''],
		['Cuma, 23 Ağustos 2024 10:30 ', ':'],
		['8/23/2024 10:30 ', ':'],
	];
	const wrong = [];
	const counts = { valid: 0, invalid: 0 };
	for (const [before, colon] of SPELLINGS) {
		for (const sign of ['+', '-']) {
			for (const hour of [0, 3, 13, 14, 15, 23, 24, 25, 99]) {
				for (const minute of [0, 1, 30, 59, 60, 99]) {
					const text = `${before}${sign}${pad(hour)}${colon}${pad(minute)}`;
					// at most 14 hours and 59 minutes in an hour, as for isValid() and moment (which ends at -12:00)
					const exists = hour * 60 + minute <= 14 * 60 && minute <= 59;
					const formatted = `2024-08-23 10:30 ${sign}${pad(hour)}:${pad(minute)}`;
					expect(`${formatted} ${kk_date.isValid(formatted, 'YYYY-MM-DD HH:mm Z', true)}`).toBe(`${formatted} ${exists}`);
					if (sign === '+' || hour < 12) {
						expect(`${formatted} ${moment(formatted, 'YYYY-MM-DD HH:mm Z', true).isValid()}`).toBe(`${formatted} ${exists}`);
					}
					let strict = null;
					try {
						strict = new kk_date(text, { strict: true }).getTime();
					} catch (error) {
						expect(error.message).toBe('Invalid Date');
					}
					const expected = exists ? Date.UTC(2024, 7, 23, 10, 30) - (sign === '+' ? 1 : -1) * (hour * 60 + minute) * 60000 : null;
					counts[exists ? 'valid' : 'invalid']++;
					if (strict !== expected) {
						wrong.push(`${text}: ${strict}, not ${expected}`);
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(Math.min(counts.valid, counts.invalid)).toBeGreaterThan(200);
});

// "2024-08-23 10:30 +25" was 22 August, "... -4500" 25 August. (With a T, a text is one of a program: RFC 3339 allows up to 23:59, and so do
// Temporal and Python)
test('a number no timezone has as its offset is none, also without strict', () => {
	const read = (text) => {
		try {
			return new kk_date(text).toISOString();
		} catch (error) {
			return error.message;
		}
	};
	const wrong = [];
	for (const date of ['2024-08-23 10:30', '23.08.2024 10:30', '8/23/2024 10:30', 'Fri, 23 Aug 2024 10:30:00', 'Cuma, 23 Ağustos 2024 10:30']) {
		for (const sign of ['+', '-']) {
			for (const [hour, minute] of [
				[0, 0],
				[3, 0],
				[5, 30],
				[12, 0],
				[13, 0],
				[14, 0],
				[14, 1],
				[14, 30],
				[15, 0],
				[21, 0],
				[23, 59],
				[24, 0],
				[25, 0],
				[45, 0],
				[99, 59],
			]) {
				// prettier-ignore
				for (const offset of [`${pad(hour)}:${pad(minute)}`, `${pad(hour)}${pad(minute)}`]) {
					const exists = hour * 60 + minute <= 14 * 60;
					const instant = Date.UTC(2024, 7, 23, 10, 30) - (sign === '+' ? 1 : -1) * (hour * 60 + minute) * 60000;
					const expected = exists ? new Date(instant).toISOString() : 'Invalid Date';
					const text = `${date} ${sign}${offset}`;
					if (read(text) !== expected) {
						wrong.push(`${text}: ${read(text)}, not ${expected}`);
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(['2024-08-23 10:30 +25', '2024-08-23 10:30 -45', '2024-08-23 10:30 +15', '23.08.2024 10:30 -9999'].map(read)).toEqual(
		Array(4).fill('Invalid Date'),
	);
	expect(['2024-08-23 10:30 +3', '2024-08-23 10:30 -04'].map(read)).toEqual(['2024-08-23T07:30:00.000Z', '2024-08-23T14:30:00.000Z']);
	// (Temporal and Python)
	expect(['2024-08-23T10:30+23:59', '2024-08-23T10:30:00-18:00'].map(read)).toEqual(['2024-08-22T10:31:00.000Z', '2024-08-24T04:30:00.000Z']);
	expect(['2024-08-23T10:30+24:00', '2024-08-23T10:30:00-25:00'].map(read)).toEqual(['Invalid Date', 'Invalid Date']);
	// the local time of Manila until 1844, and that of Metlakatla, were further from UTC than any other since
	expect(read('1844-12-30 10:30:00 -15:56')).toBe('1844-12-31T02:26:00.000Z');
	expect(read('1844-12-30 10:30:00 +15:13')).toBe('1844-12-29T19:17:00.000Z');
	// (no local time since 1900 was as far)
	expect(['1899-12-31 10:30 +15:00', '1900-01-01 10:30 +15:00', '1900-01-01 10:30 +14:00'].map(read)).toEqual([
		'1899-12-30T19:30:00.000Z',
		'Invalid Date',
		'1899-12-31T20:30:00.000Z',
	]);
});

describe('a time behind a date', () => {
	// each of them is 5 January 2024
	const DATES_OF_ONE_DAY = [
		'2024-01-05',
		'2024.01.05',
		'05.01.2024',
		'05-01-2024',
		'05.01.24',
		'1/5/2024',
		'2024/01/05',
		'5 January 2024',
		'January 5, 2024',
		'Fri, 05 Jan 2024',
		'5th January 2024',
		'5 Ocak 2024',
		'5 janvier 2024',
		'5 de enero de 2024',
		'2024年1月5日',
		'Due: 05.01.2024',
	];
	const outcome = (text, options) => {
		try {
			return new kk_date(text, options).format('YYYY-MM-DD HH:mm:ss.SSS');
		} catch (error) {
			return error.message;
		}
	};
	const outcomes = (time, options) => new Set(DATES_OF_ONE_DAY.map((date) => outcome(`${date} ${time}`, options)));

	// Date reads the first ones as 09:00:05, 09:00 and 09:05, and "001" as 1
	test.each([
		'09::05',
		'09::',
		'09:',
		'09:05:',
		'09: PM',
		'009:05',
		'09:005',
		'09:05:001',
		'09:05:007.5',
		'09:05:00:0001',
		'09:05 +3:',
		'09:05 +03:001',
		'09:05 GMT+003:00',
		'09:05 GMT+:30',
		'09:/05',
	])('"%s" has a part that is missing or too long', (time) => {
		expect(new Date(`5 January 2024 ${time}`).getTime()).not.toBeNaN();
		expect([...outcomes(time)]).toEqual(['Invalid Date']);
		expect([...outcomes(time, { strict: true })]).toEqual(['Invalid Date']);
	});

	test('in front of the date as well', () => {
		for (const time of ['09::05', '09:005', '09:05:001']) {
			expect(new Date(`${time} 1/5/2024`).getTime()).not.toBeNaN();
			expect(`${time} ${outcome(`${time} 1/5/2024`)}`).toBe(`${time} Invalid Date`);
		}
	});

	test('spaces and comments can be behind a colon', () => {
		for (const text of [
			'5 January 2024 09:(x)05',
			'1/5/2024 09: (x) 05',
			'5 January 2024 09: 05',
			'5 January 2024 09:  05: 07',
			'1/5/2024 09: 05',
			'5 January 2024 09:05 GMT+3: 00',
		]) {
			const expected = new Date(text).getTime();
			expect(expected).not.toBeNaN();
			expect(`${text}: ${new kk_date(text).getTime()}`).toBe(`${text}: ${expected}`);
		}
	});

	// What programs write: getHours() and getMinutes() next to each other, Intl in Yoruba, SQL Server (style 113)
	test.each([
		['9:5', '09:05:00.000'],
		['9:5:7', '09:05:07.000'],
		['9:5 PM', '21:05:00.000'],
		['09:05:07:123', '09:05:07.123'],
		['09:05:07:1', '09:05:07.001'],
		['09:05:07.1', '09:05:07.100'],
	])('"%s" is %s', (time, expected) => {
		const local = new Date(`5 January 2024 ${time}`);
		expect(new Date(local.getTime() - local.getTimezoneOffset() * 60000).toISOString()).toBe(`2024-01-05T${expected}Z`);
		expect([...outcomes(time)]).toEqual([`2024-01-05 ${expected}`]);
		expect([...outcomes(time, { strict: true })]).toEqual([`2024-01-05 ${expected}`]);
	});
});

describe('a NUL character', () => {
	const TEXTS = [
		'2024',
		'2024-08',
		'2024-08-23',
		'23.08.2024',
		'8/23/2024',
		'23 August',
		'August 2024',
		'23 August 2024',
		'23 Ağustos 2024',
		'23 de agosto de 2024',
		'Fri, 23 Aug 2024 10:30:00 GMT',
		'2024-08-23 10:30',
		'2024-08-23T10:30:00',
		'2024-08-23T10:30:00Z',
		'2024-08-23T10:30:00+03:00',
	];

	// Date stops there: "23 August\0 2024" lost its year, "2024-08-23\0 10:30" its time
	test('does not hide what is behind it', () => {
		for (const text of TEXTS) {
			for (const rest of ['x', ' 2024', ' 10:30', '\u0000x', ' (x)', '!']) {
				for (const strict of [false, true]) {
					expect(() => new kk_date(`${text}\u0000${rest}`, { strict })).toThrow('Invalid Date');
				}
			}
		}
		expect(() => new kk_date('2024-08-23 (a\u0000b) 10:30')).toThrow('Invalid Date');
	});

	test('at the end is padding', () => {
		for (const text of ['2024-08-23', '2024-08-23 10:30', '2024-08-23T10:30:00Z', '23 August 2024', 'Fri, 23 Aug 2024 10:30:00 GMT']) {
			for (const padding of ['\u0000', '\u0000\u0000\u0000', '\u0000 ']) {
				expect(new kk_date(text + padding).getTime()).toBe(new kk_date(text).getTime());
			}
		}
	});
});

test('another word in front of a date needs a month in numbers or one that starts like in English', () => {
	const date = Date.UTC(2024, 7, 23);
	for (const locale of ['en', 'tr', 'es']) {
		kk_date.config({ timezone: 'UTC', locale });
		for (const text of ['Tarih: 23.08.2024', 'Tarih: 2024-08-23', 'Date: 23 August 2024', 'Datum: 23 augusti 2024']) {
			expect([text, new kk_date(text).getTime()]).toEqual([text, date]);
		}
		// (without the word they are dates)
		for (const text of ['23 Ağustos 2024', '23 août 2024', '23 de agosto de 2024']) {
			expect([text, new kk_date(text).getTime()]).toEqual([text, date]);
			expect(() => new kk_date(`Tarih: ${text}`)).toThrow('Invalid Date');
		}
	}
});

// Thailand counts its years from 543 BC, Iran from AD 622: 2024 is 2567 and 1402 or 1403. Nothing in a date of numbers says so, and no
// other calendar is guessed: the year is the one in the text, as the guide says
describe('the year of a date of numbers is one of the Gregorian calendar', () => {
	const read = (text, options) => {
		try {
			return new kk_date(text, options).toISOString();
		} catch (error) {
			return error.message;
		}
	};

	test.each([
		['5/2/2567', 2567, 5, 2],
		['05.02.2567', 2567, 2, 5],
		['5.2.2567', 2567, 2, 5],
		['05-02-2567', 2567, 2, 5],
		['2567-02-05', 2567, 2, 5],
		['1402/11/16', 1402, 11, 16],
		['16.11.1402', 1402, 11, 16],
		['1402-11-16', 1402, 11, 16],
	])('%s', (text, year, month, day) => {
		kk_date.config({ timezone: 'UTC' });
		const expected = Date.UTC(year, month - 1, day);
		for (const locale of ['en', 'th', 'fa']) {
			kk_date.config({ locale });
			expect([locale, read(text)]).toEqual([locale, new Date(expected).toISOString()]);
			expect([locale, read(`${text} 14:30`)]).toEqual([locale, new Date(expected + 14.5 * 3600000).toISOString()]);
		}
	});

	test('also when Intl has printed it', () => {
		kk_date.config({ timezone: 'UTC' });
		const day = Date.UTC(2024, 1, 5);
		for (const [language, calendar] of [
			['th', 'buddhist'],
			['fa-u-nu-latn', 'persian'],
		]) {
			const format = new Intl.DateTimeFormat(language, { calendar, timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' });
			const year = +format.formatToParts(day).find(({ type }) => type === 'year').value;
			expect(year).not.toBe(2024);
			expect([language, new kk_date(format.format(day)).get('years')]).toEqual([language, year]);
		}
	});
});

describe('more texts that are no dates', () => {
	const YEAR = 2026;
	beforeEach(() => {
		jest.useFakeTimers({ now: Date.UTC(YEAR, 5, 15, 12) });
		kk_date.config({ timezone: 'UTC', locale: 'en' });
	});
	afterEach(() => {
		jest.useRealTimers();
		kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
	});

	const read = (text, options) => {
		try {
			return new kk_date(text, options).format('YYYY-MM-DD HH:mm');
		} catch (error) {
			return error.message;
		}
	};
	const expectAll = (rows) => {
		for (const strict of [false, true]) {
			expect(rows.map(([text]) => [text, read(text, { strict })])).toEqual(rows);
		}
	};
	const invalid = (texts) => texts.map((text) => [text, 'Invalid Date']);

	// "Mar" is also a Tuesday in Spanish, French and Italian: "May 5 Mar" was 5 March, and is not 5 May either
	test('two months with the day between them', () => {
		expectAll([...invalid(['Jan 5 Mar', 'May 5 Mar', 'Jan 24 mar', 'Aug 5 Mar']), ['May 5', `${YEAR}-05-05 00:00`]]);
	});

	// ("0/01-24" has two different signs, which are no date whatever the numbers are)
	test('a 0 where the month or the day stands is not the year 2000', () => {
		expectAll([...invalid(['00/12/24', '00/4/06', '00/12/24 10:30']), ['10/12/24', '2024-10-12 00:00']]);
	});

	test('nor the day before the first one, when there is no year', () => {
		expectAll([
			...invalid(['January 0', '0 January', 'Aug 00', '00 Aug', 'January 0 10:30']),
			['January 1', `${YEAR}-01-01 00:00`],
			['01 Aug', `${YEAR}-08-01 00:00`],
		]);
	});

	test('a day or a month with three digits', () => {
		expectAll([
			...invalid(['May 005, 2024', '005 May 2024', '012/005/2024', '1/005/2024', '2024/05/012', 'May 012 24']),
			['May 05, 2024', '2024-05-05 00:00'],
			['1/05/2024', '2024-01-05 00:00'],
		]);
	});

	test('a label with a slash in front of two numbers and a year', () => {
		expectAll(invalid(['PO/3-11 2024', 'PO/ 3-11 2024']));
	});

	// (it would be read in the global timezone without a word)
	test('a timezone in front of the date counts, also behind a remark between parentheses', () => {
		const lines = ['(x) UTC 2024-01-05 09:05', '(gate 5) UTC: 5 January 2024 09:05'];
		for (const line of lines) {
			expect([line, read(line, { timezone: 'UTC' })]).toEqual([line, '2024-01-05 09:05']);
			expect([line, read(line, { timezone: 'Asia/Tokyo' })]).toEqual([line, 'Invalid Date']);
		}
	});

	test('an offset with "h" or "hours" behind it is a timezone, too, but "+3h" alone can be a delay', () => {
		const inKathmandu = { timezone: 'Asia/Kathmandu' }; // (+05:45)
		for (const name of ['UTC+3h', 'GMT+3 h', 'UTC+3 hours', 'GMT+03:00 hrs']) {
			const text = `2024-01-05 09:05 (${name})`;
			expect([text, read(text, { timezone: 'Europe/Istanbul' })]).toEqual([text, '2024-01-05 09:05']);
			expect([text, read(text, inKathmandu)]).toEqual([text, 'Invalid Date']);
		}
		expect(read('2024-01-05 09:05 (+3h)', inKathmandu)).toBe('2024-01-05 09:05');
	});

	// "May contain 5%" is none, but every sign people write between a month and its number still is one, also in front of two digits of a year
	test.each([
		['a space', ' '],
		['a period', '.'],
		['a comma', ','],
		['a comma and a space', ', '],
		['a dash', '-'],
		['a slash', '/'],
	])('%s between the month, the day and the year', (_, sign) => {
		const months = { January: '01', May: '05', Aug: '08', Sept: '09', DEC: '12' };
		const rows = Object.entries(months).flatMap(([name, month]) =>
			[
				[[name, 23, 2024], `2024-${month}-23 00:00`],
				[[23, name, 2024], `2024-${month}-23 00:00`],
				[[name, 23, 24], `2024-${month}-23 00:00`],
				[[23, name, 24], `2024-${month}-23 00:00`],
				[[name, 2024], `2024-${month}-01 00:00`],
				[[name, 23], `${YEAR}-${month}-23 00:00`],
				[[23, name], `${YEAR}-${month}-23 00:00`],
			].map(([parts, expected]) => [parts.join(sign), expected]),
		);
		expectAll(rows);
		// (behind another word, only a whole date is one)
		expectAll([
			[`Due: ${['May', 23, 2024].join(sign)}`, '2024-05-23 00:00'],
			...invalid([`Due: ${['May', 23].join(sign)}`, `Due: ${['May', 2024].join(sign)}`]),
		]);
	});

	// Without a year, the month has to be one of a common language: "masa" is June in Tongan
	test('a day, the month of a rare language and a weekday', () => {
		expectAll([...invalid(['5 masa Friday', '5 masa']), ['5 June Friday', `${YEAR}-06-05 00:00`]]);
	});

	// Other words can only be in front of a complete date, but the "de" of Romance languages belongs to the month: Intl prints "de marso 23" in
	// Ligurian, "de març 23" and "de novembre 23" in Occitan. (These months are also in Filipino, Catalan and French)
	test('"de" in front of the month is no other word', () => {
		expectAll([
			['de marso 23', `${YEAR}-03-23 00:00`],
			['de març 23', `${YEAR}-03-23 00:00`],
			['de novembre 23', `${YEAR}-11-23 00:00`],
			...invalid(['due marso 23', 'de version marso 23', 'version de marso 23']),
		]);
	});
});

// (Date would read March 1950)
test('a year below 100 and the number of a month, in another form than YYYY-MM', () => {
	for (const text of ['0050-3', '0050/3', '0050/03', '0099/12', '0001-1']) {
		expect(new Date(text.replace('-', '/')).getFullYear()).toBeGreaterThan(1900);
		for (const strict of [false, true]) {
			expect(() => new kk_date(text, { strict })).toThrow(/^Invalid Date$/);
		}
	}
	expect(new kk_date('0050-03', { timezone: 'UTC' }).toISOString()).toBe('0050-03-01T00:00:00.000Z');
	expect(new kk_date('0100-3', { timezone: 'UTC' }).toISOString()).toBe('0100-03-01T00:00:00.000Z');
});
