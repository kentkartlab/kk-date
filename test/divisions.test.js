const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { common_languages, other_languages } = require('../constants');
const { hasDivision } = require('../src/validate/ambiguous');
const { runInZone } = require('./helpers/run-in-zone');

// "2024111" with YYYYMD is 11 January or 1 November: without separators, a text can be divided among the tokens of its template in several ways. With
// is_strict it is valid when one of them gives a date that exists. The expected values come from the calendar of Date (in UTC), the names from Intl.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const DAY = 86400000;
const MINUTE = 60000;

beforeEach(() => kk_date.config({ timezone: 'UTC', locale: 'en', weekStartDay: 0 }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', weekStartDay: 0 }));

const isStrict = (text, template) => kk_date.isValid(text, template, true);
const pad = (number) => String(number).padStart(2, '0');
const ENGLISH_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function fieldsAt(ms) {
	const date = new Date(ms);
	return {
		year: date.getUTCFullYear(),
		month: date.getUTCMonth() + 1,
		day: date.getUTCDate(),
		hour: date.getUTCHours(),
		minute: date.getUTCMinutes(),
		weekday: date.getUTCDay(),
	};
}

const namesIn = (locale, options, dates) => {
	const formatter = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', calendar: 'gregory', ...options });
	return dates.map((date) => formatter.format(date));
};
const zoneIn = (locale, timeZone, timeZoneName) =>
	new Intl.DateTimeFormat(locale, { timeZone, timeZoneName }).formatToParts(Date.UTC(2024, 0, 5)).find(({ type }) => type === 'timeZoneName').value;
// 7 January 2024 was a Sunday
const WEEK = Array.from({ length: 7 }, (_, day) => Date.UTC(2024, 0, 7 + day));

describe('what is written without separators is valid', () => {
	test('YYYYMMDHmm: every minute of November 2024', () => {
		const refused = [];
		for (let ms = Date.UTC(2024, 10, 1); ms < Date.UTC(2024, 11, 1); ms += MINUTE) {
			const { year, month, day, hour, minute } = fieldsAt(ms);
			const text = `${year}${pad(month)}${day}${hour}${pad(minute)}`;
			if (!isStrict(text, 'YYYYMMDHmm')) {
				refused.push(text);
			}
		}
		expect(refused).toEqual([]);
	});

	test.each([
		['YYYYMD E', ({ year, month, day, weekday }) => `${year}${month}${day} ${weekday || 7}`],
		['YYYYMD dddd', ({ year, month, day, weekday }) => `${year}${month}${day} ${ENGLISH_DAYS[weekday]}`],
		['dddd, DMYYYY', ({ year, month, day, weekday }) => `${ENGLISH_DAYS[weekday]}, ${day}${month}${year}`],
		['dDMYY', ({ year, month, day, weekday }) => `${weekday}${day}${month}${year % 100}`],
	])('%s: every day of four years', (template, write) => {
		const refused = [];
		for (let ms = Date.UTC(2022, 0, 1); ms < Date.UTC(2026, 0, 1); ms += DAY) {
			const text = write(fieldsAt(ms));
			if (!isStrict(text, template)) {
				refused.push(text);
			}
		}
		expect(refused).toEqual([]);
	});

	test('mH: every minute of a day, and only those', () => {
		const written = new Set();
		for (let ms = 0; ms < DAY; ms += MINUTE) {
			const { hour, minute } = fieldsAt(ms);
			written.add(`${minute}${hour}`);
		}
		written.add('024'); // (24:00)
		const texts = Array.from({ length: 10000 }, (_, number) => String(number)).concat(Array.from({ length: 100 }, (_, number) => pad(number)));
		texts.push('024');
		expect(texts.filter((text) => isStrict(text, 'mH') !== written.has(text))).toEqual([]);
	});

	// "Tháng 1" is January in Vietnamese, "Tháng 11" November, "T2" Monday. "T" is Tuesday in Estonian, "1月" January in Japanese
	const VIETNAMESE = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
	const ESTONIAN = ['P', 'E', 'T', 'K', 'N', 'R', 'L'];
	const HAWAIIAN = ['LP', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6'];
	const LUGANDA = ['Sab', 'Bal', 'Lw2', 'Lw3', 'Lw4', 'Lw5', 'Lw6'];
	test.each([
		['vi', 'MMMMD YYYY E', ({ year, month, day, weekday }) => `Tháng ${month}${day} ${year} ${weekday || 7}`],
		['vi', 'YYYY E MMMMDDH', ({ year, month, day, weekday }) => `${year} ${weekday || 7} Tháng ${month}${pad(day)}${day % 24}`],
		['vi', 'MMMMYYD E', ({ year, month, day, weekday }) => `Tháng ${month}${pad(year % 100)}${day} ${weekday || 7}`],
		['vi', 'YYYY MMMM[1]D E', ({ year, month, day, weekday }) => `${year} Tháng ${month}1${day} ${weekday || 7}`],
		['vi', 'ddDMYYYY', ({ year, month, day, weekday }) => `${VIETNAMESE[weekday]}${day}${month}${year}`],
		['ja', 'YYYY E DMMMM z', ({ year, month, day, weekday }) => `${year} ${weekday || 7} ${day}${month}月 UTC`],
		['en', 'YYYY E DMMMM z', ({ year, month, day, weekday }) => `${year} ${weekday || 7} ${day}${month}月 UTC`],
		['lg', 'YYYY-MM ddD', ({ year, month, day, weekday }) => `${year}-${pad(month)} ${LUGANDA[weekday]}${day}`],
		['et', 'YYYY-MM ddD', ({ year, month, day, weekday }) => `${year}-${pad(month)} ${ESTONIAN[weekday]}${day}`],
		['haw', 'YYYY-MM dddDDH', ({ year, month, day, weekday }) => `${year}-${pad(month)} ${HAWAIIAN[weekday]}${pad(day)}${day % 24}`],
		['et', 'YYYY-MM ddDDH', ({ year, month, day, weekday }) => `${year}-${pad(month)} ${ESTONIAN[weekday]}${pad(day)}${day % 24}`],
	])('%s, %s: names with a number', (locale, template, write) => {
		kk_date.config({ locale });
		const refused = [];
		for (let ms = Date.UTC(2022, 0, 1); ms < Date.UTC(2026, 0, 1); ms += DAY) {
			const text = write(fieldsAt(ms));
			if (!isStrict(text, template)) {
				refused.push(text);
			}
		}
		expect(refused).toEqual([]);
	});

	test('a timestamp has up to three digits behind the point', () => {
		expect(new Date(Date.UTC(2024, 7, 23)).getUTCDay()).toBe(5);
		expect(isStrict('1724407200.12230820245', 'XDMMYYYYE')).toBe(true); // .12 and 23.08.2024
		expect(isStrict('1724407200.12230820246', 'XDMMYYYYE')).toBe(true); // .122 and 3.08.2024, a Saturday
		expect(isStrict('1724407200.12230820247', 'XDMMYYYYE')).toBe(false);
	});

	// (what format() writes with these templates: test/names-side-by-side.test.js. Here the text has something else)
	test.each([
		['MondayUTC', 'ddd[]z'], // (the long name)
		['MondayyUTC', 'ddd[]z'],
		['SANGMT+3', 'ddd[]z'], // (Thursday in Nkore, a short name of a rare language: such a name is none, as in "SAN GMT+3")
		['SAN GMT+3', 'ddd z'],
		['2024-01-13 Lw2GMT+3', 'YYYY-MM-DD ddd[]z'], // (a Saturday: "L" in Estonian. "Lw2" is Tuesday in Luganda)
		['20240112401 SaturdayUTC', 'YYYYMMDHmm dddd[]z'],
		['20240112401 UTCSaturday', 'YYYYMMDHmm z[]dddd'],
		// (a mark belongs to the letter in front of it, and a letter of Adlam is two units of a JavaScript string)
		['Mon\u0301-3', 'ddd[]z'],
		['GMT+3\u0301Fri', 'zzz[]ddd'],
		['A\u{1e900}Fri', 'zzz[]ddd'],
	])('%s (%s) is not what format() writes', (text, template) => {
		expect(isStrict(text, template)).toBe(false);
	});
});

// A generator of numbers that are the same on every run
function randomNumbers(seed) {
	let state = seed;
	return (limit) => {
		state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
		return (state >>> 8) % limit;
	};
}

const numbers = (from, to, digits = 0) =>
	new Map(Array.from({ length: to - from + 1 }, (_, i) => [String(from + i).padStart(digits, '0'), from + i]));

// The texts a token can have, and what they mean
const TOKENS = {
	YYYY: ['year', numbers(0, 9999, 4)],
	M: ['month', numbers(1, 12)],
	MM: ['month', numbers(1, 12, 2)],
	D: ['day', numbers(1, 31)],
	DD: ['day', numbers(1, 31, 2)],
	DDD: ['dayOfYear', numbers(1, 366)],
	H: ['hour', numbers(0, 24)],
	HH: ['hour', numbers(0, 24, 2)],
	m: ['minute', numbers(0, 59)],
	mm: ['minute', numbers(0, 59, 2)],
	s: ['second', numbers(0, 59)],
	E: ['weekday', numbers(1, 7)],
};

function exists({ year, month, day, dayOfYear, weekday, hour, minute = 0, second = 0 }) {
	const sameYear = 2000 + ((year ?? 2000) % 400); // (Date takes the years 0 to 99 for others, and 400 years have the same days again)
	const date = new Date(Date.UTC(sameYear, (month ?? 1) - 1, day ?? 1));
	const isDay = date.getUTCMonth() === (month ?? 1) - 1;
	const isWeekday = [year, month, day, weekday].includes(undefined) || (date.getUTCDay() || 7) === weekday;
	const isDayOfYear = dayOfYear !== 366 || new Date(Date.UTC(sameYear, 0, 366)).getUTCMonth() === 11;
	return isDay && isWeekday && isDayOfYear && (hour !== 24 || minute + second === 0);
}

/** Whether one of all divisions gives a date that exists. */
function isDateInSome(tokens, text, fields = {}) {
	if (tokens.length === 0) {
		return text === '' && exists(fields);
	}
	const [field, values] = TOKENS[tokens[0]];
	return [1, 2, 3, 4].some(
		(length) =>
			length <= text.length &&
			values.has(text.slice(0, length)) &&
			isDateInSome(tokens.slice(1), text.slice(length), { ...fields, [field]: values.get(text.slice(0, length)) }),
	);
}

test('numbers in any order: valid when one of all divisions is a date', () => {
	const random = randomNumbers(5);
	const FIELDS = [['YYYY'], ['M', 'MM'], ['D', 'DD'], ['DDD'], ['H', 'HH'], ['m', 'mm'], ['s'], ['E']];
	const wrong = [];
	const counts = { valid: 0, invalid: 0 };
	for (let i = 0; i < 6000; i++) {
		const chosen = FIELDS.filter(() => random(2) === 0).map((field) => field[random(field.length)]);
		if (chosen.length === 0) {
			continue;
		}
		const tokens = chosen.map((token) => [random(1000), token]).sort(([a], [b]) => a - b); // (in any order)
		const names = tokens.map(([, token]) => token);
		const texts = names.map((token) => [...TOKENS[token][1].keys()]);
		const written = texts.map((values) => values[random(values.length)]).join('');
		// (in every second one, only the first four digits stay)
		const text = random(2) === 0 ? written : written.replace(/\d/g, (digit, at) => (at > 3 ? random(10) : digit));
		const expected = isDateInSome(names, text);
		counts[expected ? 'valid' : 'invalid']++;
		const template = names.join('[]');
		if (isStrict(text, template) !== expected) {
			wrong.push(`${text} (${names.join(' ')}) is not ${expected}`);
		}
	}
	expect(wrong).toEqual([]);
	expect(Math.min(counts.valid, counts.invalid)).toBeGreaterThan(1600);
});

// Azeri: "bazar" is Sunday, "bazar ertəsi" Monday, "çərşənbə" Wednesday, "çərşənbə axşamı" Tuesday
// "[dır]" is written as it is, so the name in front of it ends there, although a letter is behind it. In each of these texts the first division is
// wrong: 11 January 2024 was a Thursday, and there is no 24:01. (The dates are from the calendar of Date, the names from Intl)
describe('a text of the template next to a name', () => {
	const DAYS_OF_2024 = Array.from({ length: 366 }, (_, day) => Date.UTC(2024, 0, 1 + day));
	const numbersOf = (ms) => `${fieldsAt(ms).year}${fieldsAt(ms).month}${fieldsAt(ms).day}`;

	test.each([
		['tr', '2024111 Cumadır', 'YYYYMD dddd[dır]'],
		['tr', '2024111 Perşembedir', 'YYYYMD dddd[dir]'], // (the first division)
		['tr', '2024111 Cuma günü', 'YYYYMD dddd[ günü]'],
		['en', '2024111 Fridays', 'YYYYMD dddd[s]'],
		['en', '2024111 Fris', 'YYYYMD ddd[s]'],
		['en', '2024111 Frs', 'YYYYMD dd[s]'],
		['en', '2024111 xFriday', 'YYYYMD [x]dddd'],
		['en', '2024111 xFridays', 'YYYYMD [x]dddd[s]'],
		['en', 'xFridays2024111', '[x]dddd[s]YYYYMD'],
		['ja', '2024年111日金曜日', 'YYYY[年]MD[日]dddd'],
		['ja', '2024年111日 金曜日', 'YYYY[年]MD[日 ]dddd'],
		['en', '20240112401 xJanuary', 'YYYYMMDHmm [x]MMMM'],
		['en', '20240112401 Januaryx', 'YYYYMMDHmm MMMM[x]'],
		// (the T between them, not the one of UTC)
		['en', '2024-11-01 FridayTUTC', 'YYYY-MM-DD dddd[T]z'],
		['en', '2024-11-01 FridayTUTC', 'YYYY-MM-DD dddd[T]zz'],
		['en', '2024-11-01 UTCTFriday', 'YYYY-MM-DD z[T]dddd'],
		// (two names, with a text between them)
		['en', '2024111 FridayxNovember', 'YYYYMD dddd[x]MMMM'],
		// without brackets, and with other characters behind the letter
		['ja', '2024年111日金曜日', 'YYYY年MD日dddd'],
		['ja', '2024111 金曜日に', 'YYYYMD ddddに'],
		['en', '2024111 Fridays, 10:30', 'YYYYMD dddd[s, ]HH:mm'],
		['tr', '2024111 Cumadır, 10:30', 'YYYYMD dddd[dır, ]HH:mm'],
		['en', '20240112401 Janx', 'YYYYMMDHmm MMM[x]'],
		['en', '20240112401 xJan', 'YYYYMMDHmm [x]MMM'],
		['en', '10:20:30.456 PM +00:00 4 2024111 Fridays', 'hh:mm:ss.SSS A Z Q YYYYMD dddd[s]'],
		['en', '2024111 Friday\u0301', 'YYYYMD dddd[\u0301]'],
		['en', '\u{1e900}Friday 2024111', '[\u{1e900}]dddd YYYYMD'],
		// (so many names with the letters of others in them: only where the text of the template is can one of them end)
		['en', `${'Friday.'.repeat(30)}2024111`, `${'dddd.'.repeat(30)}YYYYMD`],
		['en', `${'Fridays'.repeat(30)}2024111`, `${'dddd[s]'.repeat(30)}YYYYMD`],
		['en', `${'a.m.Friday '.repeat(8)}2024111`, `${'Adddd '.repeat(8)}YYYYMD`],
		// the day of Do ends by itself, too
		['en', '2024111stFriday', 'YYYYMDodddd'],
		['ja', '2024111日金曜日', 'YYYYMDodddd'],
		['tr', '2024111 1stCumadır', 'YYYYMD Dodddd[dır]'],
		['en', '2024111 p.m.Friday', 'YYYYMD adddd'],
		// two names, one of them with a text of the template on its other side, and a name next to PM (1 December 2018 was a Saturday)
		['en', '2024111 xFridayNovember', 'YYYYMD [x]ddddMMMM'],
		['en', '2024111 FridayNovembers', 'YYYYMD ddddMMMM[s]'],
		['en', '2018121 Satpm+03:00', 'YYYYMD dddAzzz'],
		['ff-Adlm', '2024111\u{1e903}\u{1e922}\u{1e931}\u{1e932}\u{1e923}\u{1e92b}', 'YYYYMDdddd'],
	])('%s: %s (%s) is valid', (locale, text, template) => {
		kk_date.config({ locale });
		expect(isStrict(text, template)).toBe(true);
	});

	test.each([
		// another day
		['tr', '2024111 Cumartesidir', 'YYYYMD dddd[dir]'],
		['en', '2024111 xSaturday', 'YYYYMD [x]dddd'],
		['ja', '2024年111日土曜日', 'YYYY[年]MD[日]dddd'],
		['en', '20240130401 xFebruary', 'YYYYMMDHmm [x]MMMM'], // (of two months, the last one counts: 30 February)
		['en', '20240112401 xFoo', 'YYYYMMDHmm [x]MMMM'],
		['en', '2024-11-01 ThursdayTUTC', 'YYYY-MM-DD dddd[T]z'],
		['en', '2024-11-01 UTCTThursday', 'YYYY-MM-DD z[T]dddd'],
		// another text, none, or more than there is in the template
		['tr', '2024111 Cumadır', 'YYYYMD dddd[dir]'],
		['tr', '2024111 Cuma', 'YYYYMD dddd[dır]'],
		['tr', '2024111 Cumadır', 'YYYYMD dddd'],
		['tr', '2024111 Cumaadır', 'YYYYMD dddd[dır]'],
		['en', '2024111 xxFriday', 'YYYYMD [x]dddd'],
		['en', '2024111 Fridayss', 'YYYYMD dddd[s]'],
		['ja', '2024年111日土曜日', 'YYYY年MD日dddd'],
		['tr', '2024111 Cumartesidir, 10:30', 'YYYYMD dddd[dir, ]HH:mm'],
		['en', '2024111stSaturday', 'YYYYMDodddd'],
		// A name does not end where AM, PM or Z can begin: these are Thursday in Indonesian, Saturday in Swahili and Sunday in Turkish, not "K",
		// "Jum" and "P"
		['id', '2024-11-05 KamAMUTC', 'YYYY-MM-DD dddAz'],
		['id', '2024-11 5thKamAMUTC', 'YYYY-MM DodddAz'],
		['id', '2024115 Kam', 'YYYYMD dddA'],
		['sw', '2024-11-01 JumamosiAMUTC', 'YYYY-MM-DD dddAz'],
		['tr', '2024-11-01 PZZUTC', 'YYYY-MM-DD ddZz'],
		['hu', '2024-11-04 UTCZSZE', 'YYYY-MM-DD zZddd'],
		['en', '2018122 Satpm+03:00', 'YYYYMD dddAzzz'], // (2 December was a Sunday, 22 January a Monday)
		['en', '2024111 xSaturdayNovember', 'YYYYMD [x]ddddMMMM'],
		['en', '2024111 SaturdayNovembers', 'YYYYMD ddddMMMM[s]'],
		['tr', 'MondayyUTC', 'ddd[]z'],
	])('%s: %s (%s) is not', (locale, text, template) => {
		kk_date.config({ locale });
		expect(isStrict(text, template)).toBe(false);
	});

	// "vr" is Friday in Dutch, "v" Sunday in Hungarian. A timezone takes no letter of the name, also when it is that of the template
	test.each([
		['nl', '2024-01-07 vrrUTC', 'YYYY-MM-DD ddd[r]z', '2024-01-05 vrrUTC'],
		['nl', '2024-01-07 vrrUTC', 'YYYY-MM-DD ddd[r]zzz', '2024-01-05 vrrUTC'],
		['tr', '2024-01-12 PerrUTC', 'YYYY-MM-DD ddd[r]z', '2024-01-11 PerrUTC'],
		['id', '2024-01-10 MinnUTC', 'YYYY-MM-DD ddd[n]z', '2024-01-14 MinnUTC'],
		['it', '2024-01-11 dommUTC', 'YYYY-MM-DD ddd[m]z', '2024-01-14 dommUTC'],
		['af', '2024-01-13 SondaggUTC', 'YYYY-MM-DD dddd[g]z', '2024-01-14 SondaggUTC'],
		['nl', '2024-01-07 vrrZ', 'YYYY-MM-DD ddd[r]z', '2024-01-05 vrrZ'],
		['nl', '2024-01-07 vrrrUTC', 'YYYY-MM-DD ddd[rr]z', '2024-01-05 vrrrUTC'],
		['nl', '2024-01-07 VRRUTC', 'YYYY-MM-DD ddd[R]z', '2024-01-05 VRRUTC'],
		// the timezone in front of the name ("n" is Thursday in Estonian)
		['id', '2024-01-11 UTCMiMin', 'YYYY-MM-DD z[Mi]ddd', '2024-01-07 UTCMiMin'],
		['it', '2024-01-08 UTCmme', 'YYYY-MM-DD z[m]dd', '2024-01-10 UTCmme'],
		// (Friday and Wednesday in Polish, with the accents as characters of their own)
		['pl', '2024-01-12 UTCs\u0301s\u0301r', 'YYYY-MM-DD z[s\u0301]dd', '2024-01-10 UTCs\u0301s\u0301r'],
		// (Monday in Azeri, and no timezone)
		['az', '2024-01-07 bazar ertəsi', 'YYYY-MM-DD dddd zzz', '2024-01-08 bazar ertəsi Qərbi Avropa vaxtı'],
	])('%s: %s (%s) is another day', (locale, text, template, right) => {
		kk_date.config({ locale });
		expect([isStrict(text, template), isStrict(right, template)]).toEqual([false, true]);
	});

	// Not when the text of the template is there only once: this very text, next to the name, and with something left for the timezone
	test.each([
		['en', '2024-01-08 HuUTC', 'YYYY-MM-DD ddd[u]z'], // ("H" is Monday in Hungarian)
		['en', '2024-01-11 domMST', 'YYYY-MM-DD ddd[m]z'], // ("do" is Thursday in Dutch)
		['kw', '30 MeuUTC', 'D MMM[u]z'], // ("Me" is May in Cornish, "Meu" March)
		['sn', '2024-01-08 MugGMT+0', 'YYYY-MM-DD dd[g]z'],
		['id', '2024-01-11 UTCMin', 'YYYY-MM-DD z[Mi]ddd'],
		['nl', '2024-01-07 vrr', 'YYYY-MM-DD ddd[r]z'],
		['nl', '2024-01-07 vrCentral European Time', 'YYYY-MM-DD ddd[r]zzz'],
		['en', '2024-01-08 Central European Timeme', 'YYYY-MM-DD zzz[m]dd'],
		['az', '2024-01-07 bazar Qərbi bazar ertəsi vaxtı', 'YYYY-MM-DD dddd zzz'],
	])('%s: %s (%s) is this day', (locale, text, template) => {
		kk_date.config({ locale });
		expect(isStrict(text, template)).toBe(true);
	});

	test.each([
		'tr',
		'en',
		'de',
		'fr',
		'ja',
		'az',
		'vi',
		'ar',
	])('%s: every day of 2024 with its own name, and none with that of the next day', (locale) => {
		kk_date.config({ locale });
		const names = namesIn(locale, { weekday: 'long' }, WEEK);
		const wrong = [];
		for (const ms of DAYS_OF_2024) {
			const { weekday } = fieldsAt(ms);
			for (const [template, write] of [
				['YYYYMD dddd[dir]', (name) => `${numbersOf(ms)} ${name}dir`],
				['YYYYMD [x]dddd', (name) => `${numbersOf(ms)} x${name}`],
				['YYYYMD dddd[T]z', (name) => `${numbersOf(ms)} ${name}TUTC`],
			]) {
				if (!isStrict(write(names[weekday]), template)) {
					wrong.push(`refused: ${write(names[weekday])}`);
				}
				// (the other division of the numbers can be such a day)
				const next = names[(weekday + 1) % 7];
				const isOther = DAYS_OF_2024.some((other) => numbersOf(other) === numbersOf(ms) && fieldsAt(other).weekday === (weekday + 1) % 7);
				if (isStrict(write(next), template) !== isOther) {
					wrong.push(`${isOther ? 'refused' : 'accepted'}: ${write(next)}`);
				}
			}
		}
		expect(wrong).toEqual([]);
	});
});

describe('zzz takes no part of a name next to it', () => {
	const dateOf = (ms) => new Date(ms).toISOString().slice(0, 10);

	// Ewondo is one of the rare languages, whose names are in a table of their own
	test.each([
		['az', 0, 1, ['bazar', 'bazar ertəsi']],
		['ewo', 0, 2, ['sɔ́ndɔ', 'sɔ́ndɔ məlú mə́bɛ̌']],
	])('%s: two days, one of which begins with the other', (language, short, long, names) => {
		const week = namesIn(language, { weekday: 'long' }, WEEK);
		const own = [week[short], week[long]];
		expect(own.map((name) => name.toLocaleLowerCase(language))).toEqual(names); // (with a capital letter in Azeri since CLDR 49)
		const zone = zoneIn(language, 'Europe/Istanbul', 'long');
		for (const locale of [language, 'en']) {
			kk_date.config({ locale });
			for (const day of [short, long]) {
				const valid = own.filter((name) => isStrict(`${dateOf(WEEK[day])} ${name} ${zone}`, 'YYYY-MM-DD dddd zzz'));
				expect([locale, day, valid]).toEqual([locale, day, [week[day]]]);
			}
		}
	});

	// (the letters of Adlam are two units of a JavaScript string each)
	test.each([
		'az',
		'tr',
		'en',
		'fa',
		'ff-Adlm',
	])('%s: each day is that of its name, with every notation of the timezone and between them', (locale) => {
		kk_date.config({ locale });
		const names = { dddd: namesIn(locale, { weekday: 'long' }, WEEK), ddd: namesIn(locale, { weekday: 'short' }, WEEK) };
		const zones = [zoneIn(locale, 'Europe/Istanbul', 'long'), zoneIn(locale, 'Asia/Kolkata', 'short')];
		const wrong = [];
		let count = 0;
		for (const [form, days] of Object.entries(names)) {
			for (const zone of zones) {
				for (const token of /^[\p{L}\p{M}+\-:\d]+$/u.test(zone) ? ['zzz', 'zz', 'z'] : ['zzz']) {
					for (const gap of [' ', ', ', '-', ' / ']) {
						for (const [name, weekday] of days.map((name, i) => [name, i])) {
							for (const ms of WEEK) {
								count++;
								const isRight = new Date(ms).getUTCDay() === weekday;
								const texts = [
									[`${dateOf(ms)} ${name}${gap}${zone}`, `YYYY-MM-DD ${form}[${gap}]${token}`],
									[`${dateOf(ms)} ${zone}${gap}${name}`, `YYYY-MM-DD ${token}[${gap}]${form}`],
								];
								for (const [text, template] of texts) {
									if (isStrict(text, template) !== isRight) {
										wrong.push(`${text} (${template}) is not ${isRight}`);
									}
								}
							}
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(700);
	});

	// (12 January was a Friday, in Turkish "Cuma"; at 24:01 on the 1st there is none)
	test('next to a timezone, the numbers are divided in every way, too', () => {
		for (const [text, template, expected] of [
			['20240112401 Cuma Türkiye Saati', 'YYYYMMDHmm dddd zzz', true],
			['20240112401 Pazar Türkiye Saati', 'YYYYMMDHmm dddd zzz', false],
			['20240112401 Türkiye Saati Cuma', 'YYYYMMDHmm zzz dddd', true],
			['20240112401 Türkiye Saati Pazar', 'YYYYMMDHmm zzz dddd', false],
			['20240112401 Cuma+03:00', 'YYYYMMDHmm ddddz', true],
			['20240112401 Pazar+03:00', 'YYYYMMDHmm ddddz', false],
			['20240112401UTC', 'YYYYMMDHmm[]z', true],
			['20240230401UTC', 'YYYYMMDHmm[]z', false], // (30 February)
			['12GMT+3TOctober', 'D[]z[T]MMMM', true], // (the second T is that of the template)
		]) {
			expect([text, isStrict(text, template)]).toEqual([text, expected]);
		}
	});

	// "Di." is Tuesday in German, but the dot can be that of the template. "Tháng 1" is January in Vietnamese, "Tháng 11" November
	test.each([
		['en', '09.01.2024 Di. MEZ', 'DD.MM.YYYY ddd. z', true],
		['de', '09.01.2024 Di. MEZ', 'DD.MM.YYYY ddd. z', true],
		['en', '10.01.2024 Di. MEZ', 'DD.MM.YYYY ddd. z', false],
		['en', '08-01-2024 ma. CET', 'DD-MM-YYYY ddd. z', true],
		['nl', '08-01-2024 ma. Midden-Europese standaardtijd', 'DD-MM-YYYY ddd. zzz', true],
		['en', 'So. MEZ', 'ddd. z', true],
		['en', 'So. Mitteleuropäische Normalzeit', 'ddd. zzz', true],
		['vi', '2024-01-15 Tháng 11UTC', 'YYYY-MM-DD MMMM[1]zz', true],
		['vi', '2024-01-15 Tháng 11UTC', 'YYYY-MM-DD MMMM[1]zzz', true],
		['vi', '2024-01-15 Tháng 11 UTC', 'YYYY-MM-DD MMMM[1 ]zz', true],
		['en', 'FridayTEST5EDT', 'dddd[T]z', true],
	])('%s, %s (%s): what is between a name and a timezone is no part of a longer name', (locale, text, template, expected) => {
		kk_date.config({ locale });
		expect(isStrict(text, template)).toBe(expected);
	});

	test.each([
		// Welsh and Hebrew: a longer name of the same day changes nothing
		['cy', '2024-01-07 GMT Dydd Sul', 'YYYY-MM-DD zzz ddd', true],
		['he', '2024-01-07 GMT+2 יום א׳', 'YYYY-MM-DD zzz dd', true],
		// Persian: "ش" is Saturday, "۱ش" Sunday (13 January 2024 was a Saturday)
		['fa', '2024-01-13 GMT+3۱ش', 'YYYY-MM-DD zzz[]dd', false],
		['fa', '2024-01-14 GMT+3۱ش', 'YYYY-MM-DD zzz[]dd', true],
		// "Mat." is April in Kinyarwanda, which has no 31st, "Mat" March in Xhosa
		['rw', '2024 31 7 Mat.GMT+3', 'YYYY D E MMM[]zzz', false],
	])('%s, %s (%s): the longer name', (locale, text, template, expected) => {
		kk_date.config({ locale });
		expect(isStrict(text, template)).toBe(expected);
	});

	// (the names of all common languages take 480 formatters and 50 ms, those of the others twice as much again)
	test('a name of the global language is compared with no names of others', () => {
		const [answers, formatters] = runInZone(
			'UTC',
			`kk_date.config({ locale: 'en' });
			let count = 0;
			const counting = (_, args) => { count++; return new Original(...args); };
			const Original = Intl.DateTimeFormat;
			Intl.DateTimeFormat = new Proxy(Original, { construct: counting });
			const isStrict = (text, template) => kk_date.isValid(text, template, true);
			const texts = ['2024-08-23 Friday Central European Time', '2024-08-24 Friday Central European Time'];
			return [texts.map((text) => isStrict(text, 'YYYY-MM-DD dddd zzz')), count];`,
		);
		expect(answers).toEqual([true, false]);
		expect(formatters).toBeGreaterThan(0);
		expect(formatters).toBeLessThan(30);
	});

	// In Lingala, "sánzá ya zómi" is October and "sánzá ya zómi na mɔ̌kɔ́" November. In Mongolian it is the end of the name: "нэгдүгээр сар" is
	// January, "арван нэгдүгээр сар" November. (These are all languages of Intl with such names, in Node.js 24)
	test('every language with a name that begins or ends with another one', () => {
		const MONTHS = Array.from({ length: 12 }, (_, month) => Date.UTC(2024, month, 15));
		const languages = Intl.DateTimeFormat.supportedLocalesOf(
			'az bez bua cgg csw dav mn ebu ewo jgo kam kde ki kkj ksf ln luo mgh nmg nnh nus nyn rof saq sbp'.split(' '),
		);
		const wrong = [];
		const found = new Set();
		for (const locale of languages) {
			for (const [form, options, dates] of [
				['dddd', { weekday: 'long' }, WEEK],
				['ddd', { weekday: 'short' }, WEEK],
				['MMMM', { month: 'long' }, MONTHS],
				['MMM', { month: 'short' }, MONTHS],
			]) {
				const names = namesIn(locale, options, dates).map((name) => name.toLowerCase());
				const isPart = (name, other) => other !== name && (other.startsWith(`${name} `) || other.endsWith(` ${name}`));
				if (!names.some((name) => names.some((other) => isPart(name, other)))) {
					continue;
				}
				found.add(locale);
				kk_date.config({ locale });
				const zone = zoneIn(locale, 'Asia/Tokyo', 'long');
				for (const [i, name] of names.entries()) {
					for (const [j, ms] of dates.entries()) {
						if (i !== j && !isPart(name, names[j]) && !isPart(names[j], name)) {
							continue;
						}
						// (the weekday says which month a day is in: the 31st is none of a shorter month)
						const { year, day, weekday } = fieldsAt(form[0] === 'M' ? Date.UTC(2024, j + 1, 0) : ms);
						const date = form[0] === 'M' ? `${year} ${day} ${weekday || 7}` : dateOf(ms);
						const start = form[0] === 'M' ? 'YYYY D E' : 'YYYY-MM-DD';
						const same = fieldsAt(Date.UTC(2024, i, day));
						const isRight = names[j] === name || (form[0] === 'M' && same.month === i + 1 && same.weekday === weekday);
						for (const [text, template] of [
							[`${date} ${name} ${zone}`, `${start} ${form} zzz`],
							[`${date} ${zone} ${name}`, `${start} zzz ${form}`],
						]) {
							if (isStrict(text, template) !== isRight) {
								wrong.push(`${locale}: ${text} (${template}) is not ${isRight}`);
							}
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(found.size).toBeGreaterThan(15);
	});

	// "1月" is January in Japanese, "11月" November, which has no 31st
	test.each([
		['日本標準時11月 31', 'zzzMMM D', false],
		['日本標準時11月 30', 'zzzMMM D', true],
		['日本標準時1月 31', 'zzzMMM D', true],
		['GMT+11月 31', 'zzzMMM D', false],
		['11月31', 'z[]MMMD', false],
	])('%s: a month of two digits is not the second one behind a timezone', (text, template, expected) => {
		kk_date.config({ locale: 'ja' });
		expect(namesIn('ja', { month: 'short' }, [Date.UTC(2024, 0, 15), Date.UTC(2024, 10, 15)])).toEqual(['1月', '11月']);
		expect(isStrict(text, template)).toBe(expected);
	});
});

describe('no name of a timezone begins with a digit', () => {
	test('of all of them in Intl', () => {
		const timezones = [
			'UTC',
			'Asia/Tokyo',
			'Asia/Kolkata',
			'Europe/Istanbul',
			'America/New_York',
			'America/Sao_Paulo',
			'Etc/GMT+5',
			'Asia/Kathmandu',
		];
		const names = [...common_languages, ...other_languages].flatMap((locale) =>
			timezones.flatMap((timeZone) => ['short', 'long'].map((timeZoneName) => zoneIn(locale, timeZone, timeZoneName))),
		);
		expect(names.length).toBeGreaterThan(3900);
		expect(names.filter((name) => /^\p{Nd}/u.test(name))).toEqual([]);
	});

	test.each(['z', 'zz', 'zzz'])('%s: what is left of a number that is too large is none', (token) => {
		for (const [text, template, expected] of [
			['2024-2-30', 'YYYY-M-D', false],
			['2024-2-29', 'YYYY-M-D', true],
			['2024-01-011', 'YYYY-MM-DD', false],
			['10:305', 'HH:mm', false],
			['10:30', 'HH:mm', true],
			['10:75', 'H:m', false],
			['10:57', 'H:m', true],
			['2024011212305', 'YYYYMMDDHHmm', false],
			['202401121230', 'YYYYMMDDHHmm', true],
			// (12 January 2024 was a Friday, 23 November a Saturday)
			['Friday 20241123', 'dddd YYYYMD', false],
			['Saturday 20241123', 'dddd YYYYMD', true],
			['Friday2', 'dddd', false],
		]) {
			for (const zone of ['UTC', token === 'zzz' ? 'Coordinated Universal Time' : '+03:00']) {
				expect([text, zone, isStrict(`${text}${zone}`, `${template}[]${token}`)]).toEqual([text, zone, expected]);
				expect([text, zone, kk_date.isValid(`${text}${zone}`, `${template}[]${token}`)]).toEqual([text, zone, true]);
			}
		}
	});
});

describe('the number of divisions', () => {
	// one or two digits, one to three, one to sixteen
	const PATTERNS = { '([1-9]|1\\d)': 2, '([1-9]\\d?|1\\d{2})': 3, '(\\d{1,16})': 16 };

	/** How often a text of ones can be divided: the sums of the lengths that are its own. */
	const divisionsOf = (patterns, length) => {
		let sums = [1];
		for (const pattern of patterns) {
			const next = [];
			sums.forEach((count, sum) => {
				for (let taken = 1; taken <= PATTERNS[pattern]; taken++) {
					next[sum + taken] = (next[sum + taken] ?? 0) + count;
				}
			});
			sums = Array.from(next, (count) => count ?? 0);
		}
		return sums[length] ?? 0;
	};
	const countCalls = (patterns, length) => {
		const seen = new Set();
		let calls = 0;
		const isRight = (match) => {
			calls++;
			if (calls > 1000000) {
				throw new Error('there is no end');
			}
			seen.add(match.slice(1).join());
			return false;
		};
		const parts = [...patterns, ''].map((pattern) => new RegExp(`^(?:${pattern})$`, 'u'));
		const result = hasDivision(parts, '1'.repeat(length), patterns.length, () => true, isRight);
		return { result, calls, different: seen.size };
	};

	test('each of them is looked at once', () => {
		const [two, three, sixteen] = Object.keys(PATTERNS);
		let largest = 0;
		for (const patterns of [
			[two],
			[two, two],
			[two, three, two],
			[three, two, two, sixteen, two],
			[two, two, two, two, two, two, two, three, sixteen],
		]) {
			for (let length = 1; length <= 36; length += 1 + (patterns.length >> 2)) {
				const count = divisionsOf(patterns, length);
				largest = Math.max(largest, count);
				expect([patterns, length, countCalls(patterns, length)]).toEqual([patterns, length, { result: false, calls: count, different: count }]);
			}
		}
		// (month, day, day of the year, two weeks, hour, minute, second and a timestamp, without anything between them)
		expect(largest).toBeGreaterThan(300);
	});

	test('a text with more of them than a computer can count is not looked at for long', () => {
		const patterns = Array.from({ length: 40 }, () => '([1-9]|1\\d)');
		expect(divisionsOf(patterns, 60)).toBeGreaterThan(1e11);
		const { result, calls } = countCalls(patterns, 60);
		expect(result).toBe(false);
		expect(calls).toBeGreaterThan(1000);
		expect(calls).toBeLessThan(100000); // (each has 40 fields)
	});

	test('nor are the pieces of a long text', () => {
		let count = 0;
		const isPossible = () => {
			count++;
			return true;
		};
		const parts = Array.from({ length: 100 }, () => /^(a+)$/);
		let calls = 0;
		const isRight = () => {
			calls++;
			if (calls > 10000000) {
				throw new Error('there is no end');
			}
			return false;
		};
		expect(hasDivision([...parts, /^$/], 'a'.repeat(250), 1, isPossible, isRight)).toBe(false);
		expect(count).toBeGreaterThan(1000);
		expect(count).toBeLessThan(500000); // (of 100 * 250 * 250 / 2)
	});

	// (in a process of its own, which is stopped after two minutes: without a limit, the first one would never end)
	test('nor are those whose names are none', () => {
		const valid = runInZone(
			'UTC',
			`return [
				['Hm'.repeat(40) + 'MMMM', '1'.repeat(150) + 'foo'],
				['MMMM' + 'Hm'.repeat(40), 'foo' + '1'.repeat(150)],
				// names, and what timezones have that format() does not write (see leastStrange())
				['MMMM[]zzz[]'.repeat(10) + 'D', 'maymaymay'.repeat(25) + '32'],
				['ddd[]A[]z[]'.repeat(30) + 'E', 'FriAMxyz'.repeat(30) + '8'],
			].map(([template, text]) => [false, true].map((strict) => kk_date.isValid(text, template, strict)));`,
		);
		expect(valid).toEqual([
			[true, false],
			[true, false],
			[true, false], // (by default, the text of zzz may end with a digit)
			[false, false],
		]);
	});

	// The months of Bena have four words and more: the pattern for a text with ten of them has more than 1,000 characters, and is not kept
	test('a text with many long names', () => {
		const months = Array.from({ length: 10 }, (_, month) => Date.UTC(2024, month, 15));
		const names = namesIn('bez', { month: 'long' }, months);
		expect(names.join().length).toBeGreaterThan(190); // (and at most 256 with the date)
		const template = `${'MMMM,'.repeat(10)}YYYYMMDHmm`;
		for (const [digits, expected] of [
			['20240112401', true], // (12 January, 4:01)
			['20240230401', false], // (30 February)
			['20240229401', true],
		]) {
			expect([digits, isStrict(`${names.join()},${digits}`, template)]).toEqual([digits, expected]);
		}
	});

	// (all of them are written by format(), for a day and a time that exist)
	test('every field once, with nothing between the numbers, is valid as it is written', () => {
		const TEMPLATES = [
			'ZZ Qo x DDD H m s M D w W E YYYY zzz A',
			'YYYY z x Mo D H DDDo m s W wo, dddd, a',
			'zzz, ddd, MMMM, D H m s DDD w W X Z',
			'A Z M D DDD w W k m s x zz GGGG do',
		].map((template) => template.replaceAll(' ', '[]'));
		const refused = [];
		for (let i = 0; i < 50; i++) {
			const date = new kk_date(Date.UTC(2010 + i, i % 12, 1 + ((i * 7) % 28), i % 24, (i * 13) % 60, (i * 17) % 60));
			for (const timezone of ['Asia/Kolkata', 'America/New_York']) {
				for (const template of TEMPLATES) {
					const text = date.tz(timezone).format(template);
					if (!isStrict(text, template)) {
						refused.push(`${text} (${template})`);
					}
				}
			}
		}
		expect(refused).toEqual([]);
	});
});
