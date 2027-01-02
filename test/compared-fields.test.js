const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { TOKENS, fieldsAt, write } = require('./helpers/strict-model');

// A text can say two things that contradict each other: "2024-08-23 Monday". Which fields strict isValid() compares is a list in
// docs/API-REFERENCE.md, and all others are taken as they are, as in moment. The list is complete: here every two tokens are asked about with values
// no day of the calendar has together.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
beforeEach(() => {
	// (moment completes a text with today, whose year has a 53rd week in 2026 and none in 2027, and whose month has no 31st in June)
	jest.useFakeTimers({ now: Date.UTC(2026, 11, 17, 12) });
	kk_date.config({ timezone: 'UTC', locale: 'en', weekStartDay: 0 });
});
afterEach(() => jest.useRealTimers());
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', weekStartDay: 0 }));

const isStrict = (text, template) => kk_date.isValid(text, template, true);

const DATE_FIELDS = {
	year: ['YYYY', 'YY'],
	'week-year': ['gggg', 'gg'],
	'ISO week-year': ['GGGG', 'GG'],
	quarter: ['Q', 'Qo'],
	month: ['M', 'MM', 'Mo', 'MMM', 'MMMM'],
	day: ['D', 'DD', 'Do'],
	'day of the year': ['DDD', 'DDDD', 'DDDo'],
	week: ['w', 'ww', 'wo'],
	'ISO week': ['W', 'WW', 'Wo'],
	'number of the weekday': ['d', 'do'],
	'ISO weekday': ['E'],
	'weekday from the start of the week': ['e'],
	'name of the weekday': ['dd', 'ddd', 'dddd'],
};
const WEEKDAYS = ['number of the weekday', 'ISO weekday', 'weekday from the start of the week', 'name of the weekday'];
// All others are taken. (Two tokens of the same field, too: the last one counts)
const COMPARED = [
	['month', 'day'], // 30 February
	['year', 'day of the year'], // the 366th
	['year', 'week'], // the 53rd
	['year', 'ISO week'],
	['week-year', 'week'],
	['ISO week-year', 'ISO week'],
	...WEEKDAYS.flatMap((first, i) => WEEKDAYS.slice(i + 1).map((second) => [first, second])),
].map((fields) => fields.sort().join(' and '));

const fieldOf = (token) => Object.keys(DATE_FIELDS).find((field) => DATE_FIELDS[field].includes(token));
// After 28 years the days have the same weekdays, leap days and weeks again. (The days around them have the first and the last week-year)
const YEARS = [2001, 2028];
const DAYS = [];
for (let ms = Date.UTC(YEARS[0] - 1, 11, 1); ms < Date.UTC(YEARS[1] + 1, 1, 1); ms += 86400000) {
	DAYS.push(fieldsAt(ms));
}
const isOfThem = (token, text) => !/^(?:YY|gg|GG)/.test(token) || (+text.slice(-2) >= YEARS[0] % 100 && +text.slice(-2) <= YEARS[1] % 100);

/** What a token writes for all these days: the texts, and the number of the one of each day. */
function writtenBy(token) {
	const texts = [];
	const numbers = new Map();
	const byDay = DAYS.map((fields) => {
		const text = write(token, fields);
		if (!numbers.has(text)) {
			numbers.set(text, texts.push(text) - 1);
		}
		return numbers.get(text);
	});
	return { token, texts, byDay };
}

/** Values of two tokens that no day has together: up to about this many, from all over the calendar. */
function contradictionsOf(first, second, limit) {
	const together = new Set(first.byDay.map((number, day) => number * 1000 + second.byDay[day]));
	const pairs = [];
	for (const [i, one] of first.texts.entries()) {
		for (const [j, other] of second.texts.entries()) {
			if (!together.has(i * 1000 + j) && isOfThem(first.token, one) && isOfThem(second.token, other)) {
				pairs.push([one, other]);
			}
		}
	}
	const step = Math.max(1, Math.floor(pairs.length / limit));
	return pairs.filter((_, i) => i % step === 0);
}

describe('two tokens of a date', () => {
	const written = Object.values(DATE_FIELDS).flat().map(writtenBy);

	test('contradictions are refused for the fields that are compared, and taken for all others', () => {
		const wrong = [];
		const counts = { refused: 0, taken: 0 };
		const seen = new Set();
		for (const [i, first] of written.entries()) {
			for (const second of written.slice(i + 1)) {
				const fields = [fieldOf(first.token), fieldOf(second.token)].sort().join(' and ');
				const isCompared = COMPARED.includes(fields);
				for (const [one, other] of contradictionsOf(first, second, 25)) {
					seen.add(fields);
					counts[isCompared ? 'refused' : 'taken']++;
					for (const [text, template] of [
						[`${one} ${other}`, `${first.token} ${second.token}`],
						[`${other} ${one}`, `${second.token} ${first.token}`],
					]) {
						if (isStrict(text, template) === isCompared) {
							wrong.push(`${text} (${template}) is ${isCompared ? 'taken' : 'refused'}`);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(COMPARED.filter((fields) => !seen.has(fields))).toEqual([]);
		expect(counts.refused).toBeGreaterThan(1400);
		expect(counts.taken).toBeGreaterThan(5000);
	});

	// (it reads no ordinal but Do, and compares no weekday that is a number: see docs/API-REFERENCE.md)
	test('moment says the same', () => {
		const known = written.filter(({ token }) => !/^(?:Mo|Qo|DDDo|do|wo|Wo|d|E|e)$/.test(token));
		const others = [];
		const counts = { true: 0, false: 0 };
		for (const [i, first] of known.entries()) {
			for (const second of known.slice(i + 1)) {
				for (const pair of contradictionsOf(first, second, 2)) {
					const [text, template] = [pair.join(' '), `${first.token} ${second.token}`];
					const expected = moment(text, template, true).isValid();
					counts[expected]++;
					if (isStrict(text, template) !== expected) {
						others.push(`${text} (${template}) is not ${expected}`);
					}
				}
			}
		}
		expect(others).toEqual([]);
		expect(counts.true).toBeGreaterThan(270);
		expect(counts.false).toBeGreaterThan(77);
	});
});

const HOURS = Array.from({ length: 24 }, (_, hour) => fieldsAt(Date.UTC(2024, 7, 23, hour)));
const HOUR_TOKENS = ['H', 'HH', 'h', 'hh', 'k', 'kk', 'A', 'a'];

// "14:30 2:30 AM": an hour of 24 is not compared with one of 12, nor with AM and PM. (Nor does moment: whatever it says of such a text, it also says of
// the right one with this second hour)
test('two tokens of the hour: every contradiction is taken', () => {
	const wrong = [];
	let count = 0;
	for (const first of HOUR_TOKENS) {
		for (const second of HOUR_TOKENS.filter((token) => token !== first)) {
			const template = `${first} ${second}`;
			const isMoment = (text) => moment(text, template, true).isValid();
			for (const fields of HOURS) {
				const right = `${write(first, fields)} ${write(second, fields)}`;
				for (const other of HOURS) {
					const text = `${write(first, other)} ${write(second, fields)}`;
					count++;
					if (!isStrict(right, template) || !isStrict(text, template) || (count % 17 === 0 && isMoment(text) !== isMoment(right))) {
						wrong.push(`${text} (${template})`);
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(count).toBe(8 * 7 * 24 * 24);
});

// Every row: a template, a text that is right, and others that contradict it. 23 August 2024 is a Friday, the 236th day, in week 34 and the third quarter
describe('three fields and more', () => {
	test.each([
		// year, month and day are a complete date: the weekday has to be that of it
		['YYYY-MM-DD dddd', '2024-08-23 Friday', ['2024-08-23 Monday']],
		['D MMMM YY, E', '23 August 24, 5', ['23 August 24, 1', '23 August 23, 5']],
		['Mo Do YYYY do', '8th 23rd 2024 5th', ['8th 23rd 2024 4th', '7th 23rd 2024 5th']],
		// two weekdays, whatever else there is
		['GGGG-[W]WW-E dddd', '2024-W34-5 Friday', ['2024-W34-5 Monday']],
		['YYYY-DDDD E dddd', '2024-236 5 Friday', ['2024-236 5 Monday']],
		// 24:00 has nothing behind it
		['H:mm:ss.SSS', '24:00:00.000', ['24:01:00.000', '24:00:01.000', '24:00:00.001']],
	])('%s: what contradicts itself is refused', (template, right, wrong) => {
		expect([right, ...wrong].map((text) => [text, isStrict(text, template)])).toEqual([[right, true], ...wrong.map((text) => [text, false])]);
	});

	test.each([
		// a date that is told by the day of the year or by a week is no complete one
		['YYYY-DDDD dddd', '2024-236 Friday', ['2024-236 Monday']],
		['YYYY DDD E', '2024 236 5', ['2024 236 1']],
		['YYYY-DDDD MMMM', '2024-236 August', ['2024-236 May']],
		['GGGG-[W]WW-E MMMM', '2024-W34-5 August', ['2024-W34-5 May']],
		['YYYY-MM dddd', '2024-08 Friday', ['2024-08 Monday']],
		// next to a complete one, the quarter, the day of the year and the week are not compared
		['YYYY-MM-DD [Q]Q', '2024-08-23 Q3', ['2024-08-23 Q1']],
		['YYYY-MM-DD DDD', '2024-08-23 236', ['2024-08-23 1', '2024-08-23 366']],
		['YYYY-MM-DD [W]WW', '2024-08-23 W34', ['2024-08-23 W12']],
		['YYYY-MM-DD GGGG-[W]WW', '2024-08-23 2024-W34', ['2024-08-23 1999-W34']],
		// a timestamp (this one is 23 August 2024, 14:30 UTC) is only a number
		['YYYY-MM-DD X', '2024-08-23 1724423400', ['2024-08-23 0']],
		['dddd x', 'Friday 1724423400000', ['Monday 1724423400000']],
		// AM and PM, the hour of 12 and that of 1 to 24
		['HH:mm A', '14:30 PM', ['14:30 AM']],
		['HH:mm h:mm A', '14:30 2:30 PM', ['14:30 2:30 AM', '14:30 5:30 PM']],
		['HH:mm kk:mm', '00:30 24:30', ['14:30 13:30']],
	])('%s: what contradicts itself is taken, by moment as well', (template, right, others) => {
		const answers = [right, ...others].map((text) => [text, isStrict(text, template), moment(text, template, true).isValid()]);
		expect(answers).toEqual([right, ...others].map((text) => [text, true, true]));
	});

	// (moment does not read z)
	test('two timezones are not compared', () => {
		for (const [text, template] of [
			['2024-08-23 +03:00 GMT+3', 'YYYY-MM-DD Z z'],
			['2024-08-23 +03:00 UTC', 'YYYY-MM-DD Z z'],
			['2024-08-23 +03:00 -0700', 'YYYY-MM-DD Z ZZ'],
			['2024-08-23 UTC Central European Time', 'YYYY-MM-DD z zzz'],
		]) {
			expect([text, isStrict(text, template)]).toEqual([text, true]);
		}
	});

	test('no field is missing above', () => {
		const fractions = TOKENS.filter((token) => /^S+$/.test(token));
		const others = ['m', 'mm', 's', 'ss', ...fractions, 'Z', 'ZZ', 'z', 'zz', 'zzz', 'X', 'x'];
		expect([...Object.values(DATE_FIELDS).flat(), ...HOUR_TOKENS, ...others].sort()).toEqual([...TOKENS].sort());
	});
});
