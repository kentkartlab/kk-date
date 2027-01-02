const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { SUFFIXES, fieldsAt, namesOf, ordinal, write } = require('./helpers/strict-model');

// "44thFriday": an ordinal ends in letters, and the name of a month or a weekday can begin directly behind them. The rule was once made for Do alone.
// What is between them only matters where the numbers of a text can be divided in several ways, and the first one is wrong: "2024111" with YYYYMD is 11
// January, a Thursday, or 1 November, a Friday. (The names are from Intl, the dates from the calendar of Date)

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const DAY = 86400000;

beforeEach(() => kk_date.config({ timezone: 'UTC', locale: 'en', weekStartDay: 0 }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', weekStartDay: 0 }));

const isStrict = (text, template) => kk_date.isValid(text, template, true);

// 1 November 2024: the 306th day of the year, in the fourth quarter, a Friday (5) in week 44, of both kinds
const ORDINALS = { Mo: '11th', Qo: '4th', Do: '1st', DDDo: '306th', do: '5th', wo: '44th', Wo: '44th' };
const TOKENS = Object.keys(ORDINALS);

describe('1 November 2024, whose digits are also 11 January', () => {
	describe.each(TOKENS)('%s', (token) => {
		test.each([
			['YYYYMD', '2024111', '', ''],
			['YYYYMD', '2024111', ' ', ' '],
			['YYYYMD', '2024111', '[x]', 'x'],
			['YYYYMMDD', '20241101', '', ''],
		])('%s (%s), with "%s" in front of the name', (numbers, digits, gap, between) => {
			const template = `${numbers} ${token}${gap}dddd`;
			const text = `${digits} ${ORDINALS[token]}${between}Friday`;
			expect(new kk_date('2024-11-01').format(template)).toBe(text);
			expect(isStrict(text, template)).toBe(true);
		});

		test('neither of the two days is a Saturday', () => {
			expect(isStrict(`2024111 ${ORDINALS[token]}Saturday`, `YYYYMD ${token}dddd`)).toBe(false);
		});
	});

	test.each([
		['tr', '2024111 44thCuma', 'YYYYMD Wodddd', true],
		['tr', '2024111 44th Cuma', 'YYYYMD Wo dddd', true],
		['tr', '2024111 44thCumadır', 'YYYYMD Wodddd[dır]', true],
		['en', '2024111 5thNovember', 'YYYYMD doMMMM', true],
		['en', '2024111 5th November', 'YYYYMD do MMMM', true],
		// (11 January, the first way)
		['en', '2024111 4thThursday', 'YYYYMD dodddd', true],
		['en', '2024111 1stThursday', 'YYYYMD Qodddd', true],
		// of two months the last one counts: "1st" is January, "11" and "1" are the day
		['en', '2024111 1stThursday', 'YYYYMD Modddd', true],
		['en', '2024111 1stMonday', 'YYYYMD Modddd', true],
		['en', '2024111 1stFriday', 'YYYYMD Modddd', false],
		// a day of the week that is not the one of the name, or not that of the month
		['en', '2024111 4thFriday', 'YYYYMD dodddd', false],
		['en', '2024111 5thThursday', 'YYYYMD dodddd', false],
		['en', '2024111 3rdNovember', 'YYYYMD doMMMM', false],
		// one space too many, and a week no year has
		['en', '2024111 44thFriday', 'YYYYMD Wo dddd', false],
		['en', '2024111 54thFriday', 'YYYYMD Wodddd', false],
		// a word in front of the name that is no suffix, a letter behind it, or no name
		['en', '2024111 44xFriday', 'YYYYMD Wodddd', false],
		['en', '2024111 44thxFriday', 'YYYYMD Wodddd', false],
		['en', '2024111 44thFridays', 'YYYYMD Wodddd', false],
		['en', '2024111 44thFoo', 'YYYYMD Wodddd', false],
		// (nor need AM and PM or another name anything in front of them, see names-side-by-side.test.js)
		['en', '2024111 FridayPM', 'YYYYMD ddddA', true],
		['en', '2024111 SaturdayPM', 'YYYYMD ddddA', false],
		['en', '2024111 Friday PM', 'YYYYMD dddd A', true],
		['en', '2024111 FridayNovember', 'YYYYMD ddddMMMM', true],
		['en', '2024111 44thFridayNovember', 'YYYYMD WoddddMMMM', true],
		['en', '2024111 44thSaturdayNovember', 'YYYYMD WoddddMMMM', false],
	])('%s: %s (%s)', (locale, text, template, expected) => {
		kk_date.config({ locale });
		expect(isStrict(text, template)).toBe(expected);
	});
});

// (the suffixes of other languages, as they are read behind the day)
test('a name behind an ordinal of another language', () => {
	const wrong = [];
	for (const suffix of SUFFIXES) {
		for (const token of TOKENS) {
			const number = Number.parseInt(ORDINALS[token], 10);
			for (const [name, isRight] of [
				['Friday', true],
				['Sunday', false],
			]) {
				if (isStrict(`2024111 ${number}${suffix}${name}`, `YYYYMD ${token}dddd`) !== isRight) {
					wrong.push(`${number}${suffix}${name} (${token}) is not ${isRight}`);
				}
			}
		}
	}
	expect(wrong).toEqual([]);
});

const LANGUAGES = ['en', 'tr', 'ja', 'fr', 'az', 'de', 'vi', 'ru', 'ar', 'hu', 'et', 'ko'];

test.each(LANGUAGES)('%s: every day of 2024 with its own weekday, and none with that of the next day', (locale) => {
	kk_date.config({ locale });
	const days = Array.from({ length: 366 }, (_, day) => fieldsAt(Date.UTC(2024, 0, 1) + day * DAY));
	const digitsOf = ({ month, day }) => `2024${month}${day}`;
	const weekdays = new Map();
	for (const day of days) {
		weekdays.set(digitsOf(day), [...(weekdays.get(digitsOf(day)) ?? []), day.weekday]);
	}
	const wrong = [];
	let second = 0; // (texts of which only the second way is right)
	for (const day of days) {
		// (without the month and the weekday, which the ordinal itself would say)
		for (const token of ['Qo', 'DDDo', 'wo', 'Wo']) {
			for (const form of ['dddd', 'ddd']) {
				const names = namesOf(form, locale);
				const next = (day.weekday + 1) % 7;
				const start = `${digitsOf(day)} ${write(token, day)}`;
				if (!isStrict(`${start}${names[day.weekday]}`, `YYYYMD ${token}${form}`)) {
					wrong.push(`refused: ${start}${names[day.weekday]}`);
				}
				// (the other date of these digits can be such a day, and in Arabic all names begin alike)
				if (isStrict(`${start}${names[next]}`, `YYYYMD ${token}${form}`) !== weekdays.get(digitsOf(day)).includes(next)) {
					wrong.push(`the other day: ${start}${names[next]}`);
				}
			}
		}
		second += weekdays.get(digitsOf(day)).indexOf(day.weekday) > 0 ? 1 : 0;
	}
	expect(wrong).toEqual([]);
	expect(second).toBe(9); // (1 to 9 November. 1 to 9 December have the weekdays of 21 to 29 January)
});

// 31 days has only every second month: of two months the last one counts, so the digits "2024131" (31 January) need one of them. "123" is the 12th
// month and the 3rd, or the 23rd of the first one
test.each(LANGUAGES)('%s: every month behind an ordinal', (locale) => {
	kk_date.config({ locale });
	const wrong = [];
	for (const form of ['MMMM', 'MMM']) {
		for (const [i, name] of namesOf(form, locale).entries()) {
			const isLong = new Date(Date.UTC(2024, i + 1, 0)).getUTCDate() === 31;
			for (const token of ['Mo', 'Qo', 'DDDo', 'wo', 'Wo']) {
				const text = `2024131 ${ordinal(1)}${name}`;
				if (isStrict(text, `YYYYMD ${token}${form}`) !== isLong) {
					wrong.push(`${text} (${token}) is not ${isLong}`);
				}
			}
			const weekdays = [3, 23].map((day) => new Date(Date.UTC(2024, i, day)).getUTCDay());
			for (let weekday = 0; weekday < 7; weekday++) {
				const text = `2024123 ${ordinal(weekday)}${name}`;
				if (isStrict(text, `YYYYMD do${form}`) !== weekdays.includes(weekday)) {
					wrong.push(`${text} (do) is not ${weekdays.includes(weekday)}`);
				}
			}
		}
	}
	expect(wrong).toEqual([]);
});
