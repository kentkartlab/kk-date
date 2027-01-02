const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { otherSpelling } = require('../src/parse/spellings');

// Every notation of a date with every notation of a time, behind it and in front of it, and a timezone or a remark behind both. A text is the date
// with this time, or invalid, and the ones that are invalid are written down here: a notation that is read with "10:30" is read with "10:30 AM" as
// well, and one with dots like one with dashes. All dates are 5 August 2024, a Monday.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const DAY = Date.UTC(2024, 7, 5);
const MINUTE = 60000;

beforeEach(() => {
	jest.useFakeTimers({ now: Date.UTC(2024, 5, 15, 12) });
	kk_date.config({ timezone: 'UTC', locale: 'tr' });
});

afterEach(() => {
	jest.useRealTimers();
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const read = (text, options) => {
	try {
		return new kk_date(text, options).getTime();
	} catch (error) {
		return error.message;
	}
};

const NUMBERS = ['2024-08-05', '2024.08.05', '05.08.2024', '05-08-2024', '05.08.24', '05-08-24'];
const LOOSE_NUMBERS = [
	...['2024-8-5', '2024/08/05', '2024/8/5', '2024.8.5', '2024 08 05', '5.8.2024', '5. 8. 2024', '5-8-2024', '08/05/2024', '8/5/2024', '05 08 2024'],
	'8/5/24',
];
const NAMES = [
	...[
		'5 August 2024',
		'05 Aug 2024',
		'August 5, 2024',
		'Aug 5 2024',
		'5. August 2024',
		'5th August 2024',
		'August 5th, 2024',
		'5 Aug 24',
		"5 Aug '24",
	],
	...['5-Aug-2024', '05/Aug/2024', '2024-Aug-05', '5Aug2024', '5 August', 'August 5'],
	...['5 Ağustos 2024', '05 Ağu 2024', 'Ağustos 5, 2024', '2024-Ağu-05', '05-Ağu-24', '5Ağu2024', '5 Ağustos', 'Ağustos 5'],
	...['5 août 2024', '5 de agosto de 2024', '2024年8月5日', '5 августа 2024 г.', '2024. augusztus 5.'],
];
const WITH_WEEKDAY = [
	...['Mon 05.08.2024', 'Pazartesi, 5 Ağustos 2024', 'Pzt 2024-08-05', '05.08.2024 Pazartesi', '2024-08-05 Mon', '5 Ağustos 2024 Pazartesi'],
	'5 Ağustos 2024 (Pazartesi)',
];
const ALL = [...NUMBERS, ...LOOSE_NUMBERS, ...NAMES, ...WITH_WEEKDAY];

const TIMES = [
	['09:05', 545 * MINUTE],
	['9:05', 545 * MINUTE],
	['09:05:07', 545 * MINUTE + 7000],
	['09:05:07.5', 545 * MINUTE + 7500],
	['9:05 AM', 545 * MINUTE],
	['9:05pm', 1265 * MINUTE],
	['9:05 p.m.', 1265 * MINUTE],
	['12:05 AM', 5 * MINUTE],
	['24:00', 1440 * MINUTE],
];
const JOINTS = [(date, time) => `${date} ${time}`, (date, time) => `${date}, ${time}`, (date, time) => `${date} saat ${time}`];
const JOINTS_IN_FRONT = [(date, time) => `${time} ${date}`, (date, time) => `${time}, ${date}`];

/**
 * @param {string[]} texts - pairs of a text and its instant
 * @returns {string[]} those that are read otherwise
 */
const misread = (texts, options) =>
	texts.filter(([text, expected]) => read(text, options) !== expected).map(([text]) => `${text}: ${read(text, options)}`);

describe('a date and a time', () => {
	test('every pair of notations', () => {
		// (next to a Turkish word, nobody knows the month of "08/05/2024": see slashes-in-two-orders.test.js)
		const isUnclear = (text) => /^\d{1,2}\/\d{1,2}\/\d+ saat/.test(text);
		const texts = ALL.flatMap((date) =>
			TIMES.flatMap(([time, ms]) =>
				[...JOINTS, ...JOINTS_IN_FRONT].map((joint) => joint(date, time)).map((text) => [text, isUnclear(text) ? 'Invalid Date' : DAY + ms]),
			),
		);
		expect(texts.filter(([text]) => isUnclear(text)).length).toBe(3 * TIMES.length);
		expect(misread(texts)).toEqual([]);
		expect(misread(texts, { strict: true })).toEqual([]);
		expect(texts.length).toBe(ALL.length * TIMES.length * 5);
	});

	test('the hours of the next day are only read behind the formats with numbers', () => {
		const isRead = (date) => read(`${date} 25:30`) === DAY + 1530 * MINUTE;
		expect(ALL.filter(isRead)).toEqual([...NUMBERS, '05.08.2024 Pazartesi', '2024-08-05 Mon']);
		expect(ALL.filter((date) => read(`${date} 25:30`) !== 'Invalid Date' && !isRead(date))).toEqual([]);
		// (in front of a date, 25:30 is no time)
		expect(ALL.filter((date) => read(`25:30 ${date}`) !== 'Invalid Date' || read(`25:30, ${date}`) !== 'Invalid Date')).toEqual([]);
	});

	test('eight digits, a week and the day of a year', () => {
		const notations = ['{d} 09:05', '{d} 9:05 AM', '{d}, 09:05', '09:05 {d}', '09:05, {d}', '{d}T09:05', '{d}T0905', '{d} 0905'];
		const answers = (date) => notations.map((notation) => (read(notation.replace('{d}', date)) === DAY + 545 * MINUTE ? 1 : 0)).join('');
		expect([answers('20240805'), answers('2024-W32-1'), answers('2024-218')]).toEqual(['11000110', '00000110', '00000110']);
		const texts = ['20240805', '2024-W32-1', '2024-218'].flatMap((date) => notations.map((notation) => notation.replace('{d}', date)));
		expect(texts.map((text) => read(text)).filter((result) => result !== 'Invalid Date' && result !== DAY + 545 * MINUTE)).toEqual([]);
	});

	test('a time without a colon, or with another sign, is none behind most dates', () => {
		const wrong = [];
		const readable = [];
		for (const date of ALL) {
			for (const time of ['0905', '09.05', '09h05', '9', '09-05', '9 05', '09:5:', '9:05:']) {
				for (const text of [`${date} ${time}`, `${date}, ${time}`, `${time} ${date}`]) {
					const result = read(text);
					if (result !== 'Invalid Date') {
						const ms = result - DAY;
						(ms === 545 * MINUTE || ms === 540 * MINUTE ? readable : wrong).push(text);
					}
				}
			}
		}
		// A date without a year takes the number for it, and "2024 08 05" the first two of the time for a day: these are the ways to write a date
		const isOther = (text) =>
			/^(?:5 August|August 5|5 Ağustos|Ağustos 5),? 0?9(?:05)?$|^(?:09?05|9),? (?:5 August|August 5|5 Ağustos|Ağustos 5)$/.test(text);
		expect(wrong.filter((text) => !isOther(text))).toEqual([]);
		// ("09.05" is a time in German, "9" an hour behind the formats of ISO 8601 with dashes)
		expect(readable).toEqual(['5. August 2024, 09.05']);
	});
});

// Each spelling comes back to be read, and is written in another way again: that has to end
test('a text with a name is written in another way at most three times', () => {
	const PARTS = [
		...'2:30pm|10:30|10:30:15,5|(UTC)|(x)|Fri|Cuma|23 August 2024|23 Ağu 2024|Ağu 23|2024|2024-08-23|20240823|de|,|PM|+03:00'.split('|'),
		' ',
	];
	let state = 7;
	const random = (count) => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return (state >>> 8) % count;
	};
	const endless = [];
	let changed = 0;
	for (let i = 0; i < 20000; i++) {
		let text = Array.from({ length: 2 + random(4) }, () => PARTS[random(PARTS.length)]).join(' ');
		const steps = [text];
		while (steps.length < 6 && text !== null) {
			text = otherSpelling(text);
			steps.push(text);
		}
		changed += steps.length > 2 ? 1 : 0;
		if (steps.length === 6) {
			endless.push(steps);
		}
	}
	expect(endless).toEqual([]);
	expect(changed).toBeGreaterThan(6100);
});

describe('what is behind the time', () => {
	const BEHIND = [
		[' UTC', 0],
		['Z', 0],
		[' GMT', 0],
		[' +03:00', 180],
		['+0300', 180],
		[' GMT+3', 180],
		[' (UTC)', 0],
		[' (GMT+03:00)', 180],
		[' EST', -300],
		[' (note)', 0],
		['.', 0],
		[',', 0],
	];

	test('a timezone, a remark, the end of a sentence', () => {
		const texts = [...ALL, '20240805'].flatMap((date) =>
			BEHIND.map(([behind, minutes]) => [`${date} 09:05${behind}`, DAY + (545 - minutes) * MINUTE]),
		);
		expect(misread(texts)).toEqual([]);
		expect(misread(texts, { strict: true })).toEqual([]);
	});

	test('in front of the date as well, where a timezone can be', () => {
		const texts = ALL.flatMap((date) =>
			BEHIND.slice(0, 5).flatMap(([behind, minutes]) => [
				[`09:05${behind} ${date}`, DAY + (545 - minutes) * MINUTE],
				[`09:05${behind}, ${date}`, DAY + (545 - minutes) * MINUTE],
			]),
		);
		const refused = texts.filter(([text]) => read(text) === 'Invalid Date').map(([text]) => text);
		expect(misread(texts.filter(([text]) => !refused.includes(text)))).toEqual([]);
		expect(refused.length).toBeLessThan(texts.length / 3);
	});
});
