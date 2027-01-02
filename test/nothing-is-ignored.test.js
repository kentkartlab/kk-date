const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');

// A text that is read is read completely. Another digit anywhere in it is another instant or no date, and a word that means nothing makes it invalid,
// unless it stands where a label can be. That a part of a text is dropped without a word was behind many wrong dates: "2024-08-23 10:30 (+15:00)",
// "'Mart '24'", "10 Ağustos 10:30 (1955)".

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

beforeEach(() => {
	jest.useFakeTimers({ now: Date.UTC(2024, 5, 15, 12) });
	// (not UTC, where a timezone in the text would change nothing)
	kk_date.config({ timezone: 'Asia/Kathmandu', locale: 'tr' });
});

afterEach(() => {
	jest.useRealTimers();
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const read = (text) => {
	try {
		return new kk_date(text).getTime();
	} catch (error) {
		return error.message;
	}
};

const DATES = [
	...['2024-08-23', '2024-8-23', '2024/08/23', '2024.08.23', '20240823', '23.08.2024', '23-08-2024', '23.8.24', '8/23/2024', '23 08 2024'],
	...['23 August 2024', '23. Aug 2024', 'August 23, 2024', '23rd August 2024', 'Aug 23 2024', '23-Aug-2024', '2024-Aug-23', '23Aug2024', '23 Aug 24'],
	...['23 Ağustos 2024', 'Ağustos 23, 2024', '2024-Ağu-23', '23-Ağu-24', '23Ağu2024', '23 Ağustos', 'Ağustos 23', "23 Ağu '24"],
	...['Cuma, 23 Ağustos 2024', '23 Ağustos 2024 Cuma', '23.08.2024 Cuma', '2024-08-23 Fri', 'Fri, 23 Aug 2024', '23 Ağustos 2024 (Cuma)'],
	...['23 de agosto de 2024', '23 août 2024', '23 августа 2024 г.', '2024. augusztus 23.', '2024年8月23日', '23 tháng 8, 2024'],
];
const TIMES = ['', '10:30', '9:05', '10:30:45', '10:30:45.123', '2:30 PM', '11:45 am'];
const ZONES = ['', ' UTC', 'Z', ' +05:30', '+0200', ' GMT+2', ' EST'];
const JOINTS = [
	(date, time) => `${date} ${time}`,
	(date, time) => `${date}, ${time}`,
	(date, time) => `${date} saat ${time}`,
	(date, time) => `${time} ${date}`,
	(date, time) => `${time}, ${date}`,
];

// Each date with all times and all timezones, one of the joints for each
const TEXTS = DATES.flatMap((date, i) =>
	TIMES.flatMap((time, j) =>
		(time === '' ? [''] : ZONES).map((zone, k) => (time === '' ? date : JOINTS[(i + j + 2 * k) % JOINTS.length](date, `${time}${zone}`))),
	),
);

test('every digit counts', () => {
	const ignored = [];
	let readable = 0;
	let count = 0;
	TEXTS.forEach((text, index) => {
		const instant = read(text);
		if (instant === 'Invalid Date') {
			return;
		}
		readable++;
		for (let i = 0; i < text.length; i++) {
			if (text[i] >= '0' && text[i] <= '9') {
				// (three of the nine other digits, others in every text)
				for (const step of [1 + ((index + i) % 3), 4 + ((index + i) % 3), 7 + ((index + i) % 3)]) {
					const other = text.slice(0, i) + ((+text[i] + step) % 10) + text.slice(i + 1);
					count++;
					if (read(other) === instant) {
						ignored.push(`${text} = ${other}`);
					}
				}
			}
		}
	});
	expect(ignored).toEqual([]);
	expect(readable).toBeGreaterThan(1200);
	expect(count).toBeGreaterThan(40000);
});

describe('every word counts', () => {
	const WORD_REGEX = /[\p{L}\p{M}]+/gu;
	const isInParentheses = (text, at) => text.lastIndexOf('(', at) > text.lastIndexOf(')', at);

	test('a nonsense word instead of one of the text is no date', () => {
		const ignored = [];
		const labels = new Set();
		let count = 0;
		TEXTS.filter((text, index) => index % 2 === 0 && read(text) !== 'Invalid Date').forEach((text) => {
			const instant = read(text);
			for (const { 0: word, index } of text.matchAll(WORD_REGEX)) {
				if (isInParentheses(text, index)) {
					continue;
				}
				const other = `${text.slice(0, index)}Xyzzy${text.slice(index + word.length)}`;
				const result = read(other);
				count++;
				if (result === 'Invalid Date') {
					continue;
				}
				// a label in front of a date, instead of a weekday
				if (index === 0 && /^(?:Cuma|Fri), /.test(text) && result === instant) {
					labels.add(other.slice(0, 6));
				} else {
					ignored.push(`${text}, ${other}: ${result}`);
				}
			}
		});
		expect(ignored).toEqual([]);
		expect([...labels]).toEqual(['Xyzzy,']);
		expect(count).toBeGreaterThan(1500);
	});

	test('one more anywhere is no date, except in front', () => {
		const ignored = [];
		let count = 0;
		for (const date of DATES) {
			for (const text of [date, `${date} 10:30`, `10:30, ${date}`]) {
				if (read(text) === 'Invalid Date') {
					continue;
				}
				for (const { index } of text.matchAll(/ |$/g)) {
					if (isInParentheses(text, index)) {
						continue;
					}
					const other = `${text.slice(0, index)} Xyzzy${text.slice(index)}`;
					count++;
					if (read(other) !== 'Invalid Date') {
						ignored.push(other);
					}
				}
			}
		}
		// (a label can have several words: "Fri, Xyzzy 23 Aug 2024")
		expect(ignored.filter((text) => !/^(?:Cuma|Fri), Xyzzy|^Cuma, Xyzzy/.test(text))).toEqual([]);
		expect(count).toBeGreaterThan(200);
	});
});
