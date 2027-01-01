const { test, expect, beforeEach, afterEach } = require('@jest/globals');
const kk_date = require('../index');
const { iso6391_languages } = require('../constants');
const { comparisons } = require('./helpers/compare-with-model');

// The notations of programs, with every day of a year, every hour, and the first and last value of each field with the ones next to it. Whether a
// text is a date, and which one, is counted with Date.UTC(): a pattern that lacks the days from 30 on, or the hours from 20 on, is noticed in each of
// them. (notations-and-times.test.js has the notations people use, with one date.)

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';
const MONTHS = 'January February March April May June July August September October November December'.split(' ');
const TURKISH = 'Ocak Şubat Mart Nisan Mayıs Haziran Temmuz Ağustos Eylül Ekim Kasım Aralık'.split(' ');
const WEEKDAYS = 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ');

beforeEach(() => {
	jest.useFakeTimers({ now: Date.UTC(2024, 5, 15, 12) });
	kk_date.config({ timezone: 'UTC', locale: 'en' });
});
afterEach(() => {
	jest.useRealTimers();
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const pad = (number, length = 2) => String(number).padStart(length, '0');
/** The parts of a text, also of a date that does not exist */
function partsOf([year, month, day, hour, minute, second]) {
	const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
	const name = MONTHS[month - 1] ?? 'Smarch';
	return {
		...{ YYYY: pad(year, 4), YY: pad(year % 100), M: month, MM: pad(month), D: day, DD: pad(day), name, mon: name.slice(0, 3) },
		...{ turkish: TURKISH[month - 1] ?? 'Smarch', ddd: weekday.slice(0, 3) },
		...{ H: hour, time: `${pad(hour)}:${pad(minute)}`, ss: pad(second), h: `${hour % 12 || 12}:${pad(minute)}`, A: hour < 12 ? 'AM' : 'PM' },
		HHmm: `${pad(hour)}${pad(minute)}`,
	};
}

// What a notation can have besides the real dates: ROLLS - 31 April is 1 May without strict; LATE - the hours 24 to 29 are the next day without
// strict; USUAL - only the years 1700 to 2199; MINUTES - no seconds; CENTURY - a year of two digits
const [ROLLS, LATE, USUAL, MINUTES, CENTURY] = [1, 2, 4, 8, 16];
// name: [writer, rules, milliseconds, minutes from UTC]
const NOTATIONS = {
	'ISO 8601': [(p) => `${p.YYYY}-${p.MM}-${p.DD}T${p.time}:${p.ss}`, ROLLS],
	'ISO 8601, UTC': [(p) => `${p.YYYY}-${p.MM}-${p.DD}T${p.time}:${p.ss}Z`, ROLLS],
	'ISO 8601, basic': [(p) => `${p.YYYY}${p.MM}${p.DD}T${p.HHmm}${p.ss}`, 0],
	'14 digits': [(p) => `${p.YYYY}${p.MM}${p.DD}${p.HHmm}${p.ss}`, ROLLS | USUAL],
	SQL: [(p) => `${p.YYYY}-${p.MM}-${p.DD} ${p.time}:${p.ss}`, ROLLS | LATE],
	'photos (Exif)': [(p) => `${p.YYYY}:${p.MM}:${p.DD} ${p.time}:${p.ss}`, ROLLS | LATE],
	log4j: [(p) => `${p.D} ${p.mon} ${p.YYYY} ${p.time}:${p.ss},123`, ROLLS, 123],
	'Python (logging)': [(p) => `${p.YYYY}-${p.MM}-${p.DD} ${p.time}:${p.ss},123`, 0, 123],
	'8 digits and a time': [(p) => `${p.YYYY}${p.MM}${p.DD} ${p.H}:${p.time.slice(3)}`, USUAL | MINUTES],
	'8 digits, a time and UTC': [(p) => `${p.YYYY}${p.MM}${p.DD} ${p.time} UTC`, USUAL | MINUTES],
	'8 digits, a time and a remark': [(p) => `${p.YYYY}${p.MM}${p.DD} ${p.time}:${p.ss} (x)`, USUAL],
	Go: [(p) => `${p.YYYY}-${p.MM}-${p.DD} ${p.time}:${p.ss}.5 +0000 UTC`, ROLLS, 500],
	'Go, with an offset': [(p) => `${p.YYYY}-${p.MM}-${p.DD} ${p.time}:${p.ss} -0300 -03`, ROLLS, 0, -180],
	'Go, time.Now()': [(p) => `${p.YYYY}-${p.MM}-${p.DD} ${p.time}:${p.ss} +0530 +0530 m=-0.005`, ROLLS, 0, 330],
	'C (strftime)': [(p) => `${p.ddd} ${p.D} ${p.mon} ${p.time}:${p.ss} ${p.YYYY}`, ROLLS],
	'C (strftime), UTC': [(p) => `${p.ddd} ${p.D} ${p.mon} ${p.time}:${p.ss} UTC ${p.YYYY}`, ROLLS],
	'C (strftime), an offset': [(p) => `${p.ddd} ${p.D}. ${p.mon} ${p.time} GMT-3 ${p.YYYY}`, ROLLS | MINUTES, 0, -180],
	'C (strftime), in Turkish': [(p) => `${p.D} ${p.turkish} ${p.time}:${p.ss} ${p.YYYY}`, ROLLS | USUAL],
	'SQL Server': [(p) => `${p.mon} ${p.D} ${p.YYYY} ${p.h}${p.A}`, ROLLS | MINUTES],
	'SQL Server, with milliseconds': [(p) => `${p.mon} ${p.D} ${p.YYYY} ${p.h}:${p.ss}:123${p.A}`, ROLLS, 123],
	Wikipedia: [(p) => `${p.time}, ${p.D} ${p.name} ${p.YYYY} (UTC)`, ROLLS | MINUTES],
	'a time in front of numbers and a remark': [(p) => `${p.time}, ${p.YYYY}-${p.MM}-${p.DD} (UTC)`, ROLLS | MINUTES],
	'a time in front of numbers with spaces': [(p) => `${p.time}, ${p.YYYY} ${p.M} ${p.D} (UTC)`, ROLLS | MINUTES],
	'a time in front of numbers': [(p) => `${p.time}, ${p.DD}.${p.MM}.${p.YYYY}`, MINUTES],
	'a time in front of a name': [(p) => `${p.time} ${p.D} ${p.turkish} ${p.YYYY}`, ROLLS | USUAL | MINUTES],
	'Apache, nginx': [(p) => `${p.DD}/${p.mon}/${p.YYYY}:${p.time}:${p.ss} +0000`, ROLLS],
	'web servers, a short year': [(p) => `${p.DD}-${p.mon}-${p.YY}:${p.time}:${p.ss}`, ROLLS | CENTURY],
	SAS: [(p) => `${p.DD}${p.mon.toUpperCase()}${p.YYYY}:${p.time}:${p.ss}`, ROLLS],
	'SAS, a short year': [(p) => `${p.D}${p.mon.toUpperCase()}${p.YY}:${p.time}`, ROLLS | CENTURY | MINUTES],
	'certificates, LDAP': [(p) => `${p.YYYY}${p.MM}${p.DD}${p.HHmm}${p.ss}Z`, 0],
	'LDAP, with an offset': [(p) => `${p.YYYY}${p.MM}${p.DD}${p.HHmm}${p.ss}.5-0300`, 0, 500, -180],
	'DICOM, HL7': [(p) => `${p.YYYY}${p.MM}${p.DD}${p.HHmm}${p.ss}.123456`, 0, 123],
	'e-mail, HTTP': [(p) => `${p.ddd}, ${p.DD} ${p.mon} ${p.YYYY} ${p.time}:${p.ss} GMT`, ROLLS],
	'the United States': [(p) => `${p.M}/${p.D}/${p.YYYY} ${p.h}:${p.ss} ${p.A}`, ROLLS],
	English: [(p) => `${p.name} ${p.D}, ${p.YYYY} at ${p.time}`, ROLLS | MINUTES],
	'a weekday behind the time': [(p) => `${p.D} ${p.name} ${p.YYYY} ${p.time} ${p.ddd}`, ROLLS | USUAL | MINUTES],
};

/** What a text with these fields has to be */
function expectedOf([year, month, day, hour, minute, second], [, rules, ms = 0, offset = 0], strict) {
	const has = (rule) => (rules & rule) !== 0;
	const seconds = has(MINUTES) ? 0 : second;
	// (00-49 are in this century, and 50-99 in the last one)
	const fullYear = has(CENTURY) ? (year % 100) + (year % 100 < 50 ? 2000 : 1900) : year;
	const lastDay = has(ROLLS) && !strict ? 31 : new Date(Date.UTC(fullYear, month, 0)).getUTCDate();
	const isDay = month >= 1 && month <= 12 && day >= 1 && day <= lastDay;
	const isLate = hour < 30 && has(LATE) && !strict;
	const isMidnight = hour === 24 && minute === 0 && seconds === 0 && ms === 0;
	const isTime = (hour < 24 || isLate || isMidnight) && minute < 60 && seconds < 60;
	if (!isDay || !isTime || (has(USUAL) && (year < 1700 || year > 2199))) {
		return INVALID;
	}
	return new Date(Date.UTC(fullYear, month - 1, day, hour, minute - offset, seconds, ms)).toISOString();
}

function check(fields, options = [false, true], names = Object.keys(NOTATIONS)) {
	const checks = comparisons();
	for (const name of names) {
		for (const values of fields) {
			const text = NOTATIONS[name][0](partsOf(values));
			for (const strict of options) {
				let answer;
				try {
					answer = new kk_date(text, { strict }).toISOString();
				} catch ({ message }) {
					answer = message;
				}
				checks.same(`${name}: ${text}${strict ? ' (strict)' : ''}`, answer, expectedOf(values, NOTATIONS[name], strict));
			}
		}
	}
	expect(checks.wrong).toEqual([]);
	expect(checks.count).toBe(names.length * fields.length * options.length);
}
const numbers = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

test('every day of a year with 366 days, and those a month does not have', () => {
	const days = numbers(1, 12).flatMap((month) => numbers(1, 31).map((day) => [2024, month, day, 9 + (day % 12), 30, 15]));
	check(days, [true]);
	check(
		[
			[2024, 2, 30],
			[2024, 4, 31],
			[2023, 2, 29],
			[1900, 2, 29],
			[2000, 2, 29],
			[2100, 2, 29],
		].map((day) => [...day, 10, 30, 15]),
	);
});

test('every hour, and the minutes and seconds at both ends', () => {
	check(
		numbers(0, 23).flatMap((hour) => [
			[2024, 8, 23, hour, hour, 59 - hour],
			[2024, 8, 23, hour, 59, 0],
		]),
	);
	check(
		[
			[0, 0, 0],
			[0, 0, 1],
			[23, 59, 59],
			[12, 0, 0],
			[12, 59, 59],
			[11, 59, 59],
			[13, 0, 0],
		].map((time) => [2024, 12, 31, ...time]),
	);
});

test('what is one more than the last value, or one less than the first one', () => {
	// (with AM and PM there are no such hours, "1332" is a year for a text with a name, and a day in front of a short year is one, too)
	const texts = [
		[2024, 0, 23, 10, 30, 15],
		[2024, 13, 23, 10, 30, 15],
		[2024, 8, 0, 10, 30, 15],
		[2024, 8, 32, 10, 30, 15],
		[2024, 8, 23, 10, 60, 15],
		[2024, 8, 23, 10, 30, 60],
	];
	const isShort = (name) => (NOTATIONS[name][1] & CENTURY) !== 0;
	check(texts.slice(0, 2).concat(texts.slice(4)));
	check(
		texts.slice(2, 4),
		undefined,
		Object.keys(NOTATIONS).filter((name) => !isShort(name)),
	);
	const hours = [
		[24, 0, 0],
		[24, 0, 1],
		[24, 1, 0],
		[25, 30, 0],
		[29, 59, 59],
		[30, 0, 0],
	].map((time) => [2024, 8, 23, ...time]);
	const has24 = Object.keys(NOTATIONS).filter((name) => !NOTATIONS[name][0](partsOf([2024, 8, 23, 1, 2, 3])).match(/[AP]M$/));
	// (14 digits have no hour 24)
	check(
		hours,
		undefined,
		has24.filter((name) => name !== '14 digits'),
	);
	check([[2024, 8, 23, 23, 59, 59]], undefined, ['14 digits']);
	expect(() => new kk_date('20240823240000')).toThrow(INVALID);
});

test('the years at the ends of the centuries and of the formats', () => {
	check(
		[1582, 1699, 1700, 1799, 1800, 1899, 1900, 1949, 1950, 1969, 1970, 1999, 2000, 2049, 2050, 2099, 2100, 2199, 2200, 9999].map((year) => [
			year,
			8,
			23,
			10,
			30,
			15,
		]),
	);
});

test('hours and minutes all over the day, as Intl writes them behind a date in the words of each language', () => {
	const checks = comparisons();
	// (and Yoruba, which has one digit for the minutes up to nine: "9:5")
	const languages = [...Object.keys(iso6391_languages), 'yo'].filter((language) => Intl.DateTimeFormat.supportedLocalesOf(language).length > 0);
	for (const locale of languages) {
		kk_date.config({ locale });
		const format = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC', calendar: 'gregory' });
		// every 13th minute: each hour, and each minute of an hour at least once
		for (let minute = 0; minute < 24 * 60; minute += 13) {
			const ms = Date.UTC(2024, 7, 23, 0, minute);
			let answer;
			try {
				answer = new kk_date(format.format(ms)).getTime();
			} catch ({ message }) {
				answer = message;
			}
			checks.same(() => `${locale}: ${format.format(ms)}`, answer, ms);
		}
	}
	expect(checks.wrong).toEqual([]);
	expect(checks.count).toBe(languages.length * 111);
	expect(languages.length).toBeGreaterThan(75);
});
