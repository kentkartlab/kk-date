const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { pinToOrdinaryDay } = require('./helpers/ordinary-day');

// A text can say the same thing twice, and differently: "09:05 +03:00 -07:00", "09:05 AM PM", "09:05 +03:00 18:45". Date takes the
// last one. For kk-date such a text is no date, in no spelling and with no setting: whatever it took would be a guess. The texts are
// put together here from parts whose meaning is known, so the expected result does not come from kk-date.
const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en', strict: false });
});
afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', strict: false });
});

// each of them is 5 January 2024
const DATES = [
	'2024-01-05',
	'2024.01.05',
	'05.01.2024',
	'05-01-2024',
	'05.01.24',
	'1/5/2024',
	'2024/01/05',
	'5 January 2024',
	'January 5, 2024',
	'Jan 5 2024',
	'Fri, 05 Jan 2024',
	'5th January 2024',
	'January 5th, 2024',
	'5 Ocak 2024',
	'5 janvier 2024',
	'5. Januar 2024',
	'Freitag, 5. Januar 2024',
	'5 de enero de 2024',
	'5 de janeiro de 2024',
	'5 января 2024 г.',
	'2024年1月5日',
	'Due: 05.01.2024',
];
const DAY = Date.UTC(2024, 0, 5);
const at = (hour, minute, second = 0, ms = 0) => (((hour * 60 + minute) * 60 + second) * 1000 + ms) / 60000;

// what a part says: the time or the offset in minutes, or the half of the day
const TIMES = [
	['09:05', at(9, 5)],
	['9:05:07', at(9, 5, 7)],
	['09:05:07.123', at(9, 5, 7, 123)],
	['09:05:07:123', at(9, 5, 7, 123)],
	['18:45', at(18, 45)],
];
const HALVES = [
	['AM', 0],
	['PM', 12 * 60],
];
const ZONES = [
	['+03:00', 180],
	['+0300', 180],
	['+03', 180],
	['-07:00', -420],
	['+00:00', 0],
	['Z', 0],
	['GMT', 0],
	['UTC', 0],
	['GMT+3', 180],
	['UTC-07:00', -420],
	['EST', -300],
	['-0500', -300],
	['PDT', -420],
];

const LANGUAGES =
	'ar az bg bn ca cs da de el en es et eu fa fi fr he hi hr hu hy id is it ja ka kk ko lt lv mk mn ms nb nl pl pt ro ru sk sl sq sr sv sw ta te th tr uk ur uz vi zh'.split(
		' ',
	);

function read(text, options) {
	try {
		return new kk_date(text, options).getTime();
	} catch (error) {
		return error.message;
	}
}

/** Texts that are read as something else than expected, in every spelling of the date, strict or not. */
function misread(cases, dates = DATES) {
	const wrong = [];
	for (const date of dates) {
		for (const [rest, minutes] of cases) {
			const expected = minutes === null ? 'Invalid Date' : DAY + Math.round(minutes * 60000);
			for (const strict of [false, true]) {
				const actual = read(`${date} ${rest}`, { strict });
				if (actual !== expected) {
					wrong.push(`${date} ${rest}: ${typeof actual === 'number' ? new Date(actual).toISOString() : actual}`);
				}
			}
		}
	}
	return { count: wrong.length, examples: wrong.slice(0, 8) };
}
const NONE = { count: 0, examples: [] };

const pairsOf = (list) => list.flatMap((first) => list.map((second) => [first, second]));

describe('a part that is said twice', () => {
	test('two timezones: only when they are the same, as in what Go prints ("-0500 EST")', () => {
		const cases = pairsOf(ZONES).map(([[a, first], [b, second]]) => {
			// ("GMT +03:00" is one timezone in two words)
			const isOne = (a === 'GMT' || a === 'UTC') && /^[+-]/.test(b);
			return [`09:05 ${a} ${b}`, isOne || first === second ? at(9, 5) - second : null];
		});
		expect(cases.filter(([, minutes]) => minutes === null).length).toBeGreaterThan(100);
		expect(cases.filter(([, minutes]) => minutes !== null).length).toBeGreaterThan(53);
		// ("+03 GMT" is GMT+3 in a Portuguese date, as Intl writes it there since CLDR 49, and nowhere else)
		const isPortuguese = ([text]) => /^09:05 [+-]\d\d(?::\d\d)? GMT$/.test(text) && !text.endsWith('+00:00 GMT');
		const PORTUGUESE = '5 de janeiro de 2024';
		expect(DATES).toContain(PORTUGUESE);
		expect(cases.filter(isPortuguese).map(([text]) => text)).toEqual(['09:05 +03:00 GMT', '09:05 +03 GMT', '09:05 -07:00 GMT']);
		expect(misread(cases.filter((row) => !isPortuguese(row)))).toEqual(NONE);
		const others = DATES.filter((date) => date !== PORTUGUESE);
		expect(misread(cases.filter(isPortuguese), others)).toEqual(NONE);
		const inPortuguese = [
			['09:05 +03:00 GMT', at(6, 5)],
			['09:05 +03 GMT', at(6, 5)],
			['09:05 -07:00 GMT', at(16, 5)],
		];
		expect(misread(inPortuguese, [PORTUGUESE])).toEqual(NONE);
	});

	test('one that does not exist is not hidden by a second one', () => {
		expect(misread(['+25:00 +03:00', '-15:00 +03:00', '+03:00 +25:00', '+99:00 Z'].map((zones) => [`09:05 ${zones}`, null]))).toEqual(NONE);
	});

	// Date takes 99 minutes, a strict parse does not: the last timezone must not hide the first one
	test('two times the same offset, one of them with too many minutes', () => {
		const strictly = (zones) => read(`2024-01-05 09:05 ${zones}`, { strict: true });
		for (const zones of ['+0060', '+0060 +01:00', '+01:00 +0060', '-0460 EST', 'EST -0460', '+0099 +01:39', '+1360 +14:00', 'GMT +0060']) {
			expect(`${zones}: ${strictly(zones)}`).toBe(`${zones}: Invalid Date`);
		}
		expect(['-0500 EST', '+0100 +01:00', 'GMT +0159'].map(strictly)).toEqual([
			DAY + at(14, 5) * 60000,
			DAY + at(8, 5) * 60000,
			DAY + at(7, 6) * 60000,
		]);
	});

	test('AM and PM', () => {
		const cases = pairsOf(HALVES).map(([[a, first], [b, second]]) => [`09:05 ${a} ${b}`, first === second ? at(9, 5) + first : null]);
		expect(misread([...cases, ['9:05AM PM', null], ['9:05 pm am', null], ['09:05:07 PM GMT AM', null]])).toEqual(NONE);
	});

	test('two times, also with a timezone or half of the day between them', () => {
		const between = ['', ' +03:00', ' GMT', ' Z', ' AM', ' PM', ' PM EST', ' GMT+3', ',', ' (x)'];
		const cases = TIMES.flatMap(([first]) => TIMES.flatMap(([second]) => between.map((part) => [`${first}${part} ${second}`, null])));
		expect(cases.length).toBe(250);
		expect(misread(cases)).toEqual(NONE);
	});

	test('a time in front of the date and one behind it', () => {
		for (const date of DATES) {
			for (const [first] of TIMES) {
				for (const text of [`${first} ${date} 18:45`, `${first} +03:00 ${date} 18:45`]) {
					expect(`${text}: ${read(text)}`).toBe(`${text}: Invalid Date`);
				}
			}
		}
	});
});

describe('every part once', () => {
	test('a time with a timezone', () => {
		const cases = TIMES.flatMap(([time, minutes]) => [[time, minutes], ...ZONES.map(([zone, offset]) => [`${time} ${zone}`, minutes - offset])]);
		expect(misread(cases)).toEqual(NONE);
	});

	test('a time with AM or PM, and a timezone', () => {
		const zones = [['', 0], ...ZONES.map(([zone, offset]) => [` ${zone}`, offset])];
		const cases = HALVES.flatMap(([half, shift]) =>
			['9:05', '09:05', '9:05:07'].flatMap((time) =>
				zones.map(([zone, offset]) => [`${time} ${half}${zone}`, at(9, 5, time === '9:05:07' ? 7 : 0) + shift - offset]),
			),
		);
		expect(misread(cases)).toEqual(NONE);
	});

	// The same timezone in two notations, as programs print it
	test.each([
		['2024-01-05 09:05:07.123456789 -0500 EST', '2024-01-05T14:05:07.123Z'], // time.Time.String() of Go
		['2024-01-05 09:05:07 +0000 UTC', '2024-01-05T09:05:07.000Z'],
		['2024-01-05 09:05:07 +0300 +03', '2024-01-05T06:05:07.000Z'],
		['Fri Jan 05 2024 09:05:07 GMT+0300 (GMT+03:00)', '2024-01-05T06:05:07.000Z'], // Date#toString()
		['Fri Jan 05 09:05:07 GMT+03:00 2024', '2024-01-05T06:05:07.000Z'], // java.util.Date
		['Fri Jan 5 09:05:07 PST 2024', '2024-01-05T17:05:07.000Z'], // date
		['Fri, 05 Jan 2024 09:05:07 +0300 (+03)', '2024-01-05T06:05:07.000Z'], // mail
		['1/5/2024 9:05:07 AM +03:00', '2024-01-05T06:05:07.000Z'], // DateTimeOffset of .NET
		['2024-01-05 09:05:07 PM PST', '2024-01-06T05:05:07.000Z'],
	])('%s', (text, expected) => {
		for (const strict of [false, true]) {
			expect(new kk_date(text, { strict }).toISOString()).toBe(expected);
		}
	});
});

describe('signs that stand for nothing', () => {
	test('a colon without a number around it', () => {
		const cases = ['09:05:07.123:', '09:05:07.123::', '09:05:07.5 :', '09:05:07:123:', '09:05 : GMT', '09:05: GMT', '09:05 :', '09:05 GMT:'];
		expect(misread(cases.map((time) => [time, null]))).toEqual(NONE);
	});

	test('a fraction belongs to seconds', () => {
		// (Date reads 09:05.01 as 09:05:10, and drops the .9)
		expect(new Date('5 January 2024 09:05.01').getSeconds()).toBe(10);
		expect(new Date('5 January 2024 09:05:07:12.9').getMilliseconds()).toBe(12);
		expect(misread(['09:05.01', '09:05.1', '9:05.030', '09:05:07:12.9', '09:05:07:1.5 GMT'].map((time) => [time, null]))).toEqual(NONE);
	});
});

describe('what is said, but not where kk-date looks for it', () => {
	// Date skips what is between parentheses, and reads 09:05 in the timezone of the system
	test('a timezone between parentheses behind a time counts, when there is none outside of them', () => {
		const zones = [
			['UTC', 0],
			['GMT', 0],
			['Z', 0],
			['EST', -300],
			['+03:00', 180],
			['+0300', 180],
			['GMT+3', 180],
			['UTC-07:00', -420],
			[' UTC ', 0],
			['utc', 0],
			['Utc', 0],
		];
		const cases = zones.flatMap(([zone, offset]) => [
			[`09:05 (${zone})`, at(9, 5) - offset],
			[`09:05:07(${zone})`, at(9, 5, 7) - offset],
			[`9:05 PM (${zone})`, at(21, 5) - offset],
		]);
		expect(misread(cases)).toEqual(NONE);
	});

	test('it is invalid where it can be something else', () => {
		kk_date.config({ timezone: 'Asia/Kathmandu' }); // (which none of them names)
		// ("+1" is the next day in the timetable of an airline; the last ones do not end)
		expect(
			misread(['09:05 (+1)', '09:05 (-7)', '9:05 PM (+3)', '09:05 (UTC', '09:05 (+03:00', '09:05 (UTC) (x)'].map((rest) => [rest, null])),
		).toEqual(NONE);
	});

	test('behind a date whose time is in front, as in the signatures of Wikipedia', () => {
		kk_date.config({ timezone: 'Asia/Kathmandu' });
		for (const [text, minutes] of [
			['09:05 5 January 2024 (UTC)', at(9, 5)],
			['09:05, 5 January 2024 (UTC)', at(9, 5)],
			['09:05 1/5/2024 (EST)', at(14, 5)],
		]) {
			expect(`${text}: ${read(text)}`).toBe(`${text}: ${DAY + minutes * 60000}`);
		}
		expect(read('09:05 5 January 2024 (CEST)')).toBe('Invalid Date');
	});

	test('without a time it is a remark like every other one', () => {
		expect(misread(['x', 'UTC', 'EST', '+03:00', 'GMT+3', '-7'].map((remark) => [`(${remark})`, 0]))).toEqual(NONE);
	});

	// With the name of the timezone, some have it between parentheses (Uzbek), some in front of the time (Chinese)
	test('what Intl prints with a timezone is that instant, in every language in which it is read', () => {
		const instant = Date.UTC(2024, 0, 5, 9, 5, 7);
		const wrong = [];
		const known = new Set();
		for (const language of LANGUAGES) {
			kk_date.config({ locale: language });
			for (const timeZone of ['UTC', 'America/New_York', 'Asia/Kolkata', 'Europe/Istanbul']) {
				for (const [dateStyle, timeStyle] of [
					['full', 'long'],
					['long', 'long'],
					['medium', 'long'],
					['full', 'full'],
					['long', 'full'],
					['medium', 'full'],
				]) {
					const text = new Intl.DateTimeFormat(language, { dateStyle, timeStyle, timeZone, calendar: 'gregory' }).format(instant);
					const result = read(text);
					if (typeof result === 'number') {
						known.add(language);
					}
					if (typeof result === 'number' && result !== instant) {
						wrong.push(`${language} ${text}: ${new Date(result).toISOString()}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(known.size).toBeGreaterThan(45);
		expect([...known]).toEqual(expect.arrayContaining(['uz', 'zh', 'en', 'tr']));
	});

	// Spanish, Croatian and others print them so with { timeStyle: 'full' }
	test('the name of a timezone between parentheses says that there is one, but not which', () => {
		kk_date.config({ timezone: 'Asia/Kathmandu' }); // (which none of them names)
		const names = [
			'Turkey Standard Time',
			'Eastern Time',
			'Coordinated Universal Time',
			'hora estándar de Turquía',
			'Hora d’estiu britànica',
			'istočno ljetno vrijeme',
			'Британийн зуны цаг',
			'Britaniya yozgi vaqti',
		];
		expect(misread(names.map((name) => [`09:05 (${name})`, null]))).toEqual(NONE);
		const remarks = ['local time', 'hora local', 'lokalno vrijeme', '1 hora', '2 цаг', 'last time', 'Friday', 'time to be confirmed'];
		expect(misread(remarks.map((remark) => [`09:05 (${remark})`, at(9, 5) - 345]))).toEqual(NONE);
		expect(misread([...names, ...remarks].map((remark) => [`09:05 +03:00 (${remark})`, at(6, 5)]))).toEqual(NONE);
	});

	test('one outside of them counts, and other remarks are skipped', () => {
		const cases = ['(UTC)', '(+03:00)', '(GMT+03:00)', '(Turkey Standard Time)', '(EST', '(+1)'].map((remark) => [
			`09:05 +03:00 ${remark}`,
			at(6, 5),
		]);
		expect(misread([...cases, ['09:05 (local time)', at(9, 5)], ['09:05 (Istanbul)', at(9, 5)], ['09:05 (+3 days)', at(9, 5)]])).toEqual(NONE);
	});

	test('a colon behind a word is no time', () => {
		for (const text of ['Due: 05.01.2024 (09:05)', 'Due: 5 January 2024 (09:05)', 'Date: 2024-01-05 (9:05 PM)']) {
			expect(`${text}: ${read(text)}`).toBe(`${text}: Invalid Date`);
		}
	});

	test('AM or PM between parentheses, also when they do not end', () => {
		expect(misread(['9:05 (PM)', '9:05 (pm', '9:05 ( p.m.', '9:05:07 (AM) GMT'].map((time) => [time, null]))).toEqual(NONE);
	});

	// Date reads "5 January 09:05 07" in 2007: it could be seconds as well, or anything else
	test('two digits behind a time are no year', () => {
		for (const text of [
			'5 January 09:05 07',
			'Jan 5 09:05 24',
			'Jan 5 09:05 GMT 24',
			'1/5 09:05 24',
			'5 January 9:05 PM 24',
			'5 January 09: 07 05',
		]) {
			expect(new Date(text).getTime()).not.toBeNaN();
			expect(`${text}: ${read(text)}`).toBe(`${text}: Invalid Date`);
		}
	});

	test('four digits are, or two with an apostrophe, or behind the day and the month', () => {
		for (const text of [
			'5 January 09:05 2024',
			'Fri Jan 5 09:05 2024',
			'Jan 5 09:05 GMT 2024',
			"5 January 09:05 '24",
			'1/5 09:05 2024',
			'09:05 5 January 24',
			'09:05 1/5/24',
			'1/5/24 09:05',
			'5 Jan 24 09:05',
		]) {
			expect(`${text}: ${read(text)}`).toBe(`${text}: ${DAY + at(9, 5) * 60000}`);
		}
	});
});

describe('a NUL character in what languages print', () => {
	pinToOrdinaryDay(); // (a time alone is one of today, which must not end in the middle of a test)
	const DATE = new Date(Date.UTC(2024, 0, 5, 9, 5, 7));
	const texts = new Set();
	for (const language of LANGUAGES) {
		for (const dateStyle of ['long', 'full', 'medium']) {
			for (const timeStyle of [undefined, 'short', 'medium']) {
				texts.add(new Intl.DateTimeFormat(language, { dateStyle, timeStyle, timeZone: 'UTC', calendar: 'gregory' }).format(DATE));
			}
		}
	}
	for (const date of DATES) {
		texts.add(date).add(`${date} 09:05`).add(`${date} 09:05:07.123 +03:00`).add(`${date} 9:05 PM GMT`);
	}

	test('nothing behind it is dropped, or takes the place of what is in front', () => {
		const wrong = [];
		let known = 0;
		for (const text of texts) {
			if (typeof read(text) !== 'number') {
				continue;
			}
			known++;
			for (const rest of [' 18:45', '18:45', ' 2025', ' PM', ' +03:00', ' x', 'x', ' (18:45)', ' 6', '\u0000 18:45', ' \u0000.']) {
				for (const strict of [false, true]) {
					if (read(`${text}\u0000${rest}`, { strict }) !== 'Invalid Date') {
						wrong.push(`${text}\\0${rest}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(known).toBeGreaterThan(350);
	});

	test('it is in no date, wherever it stands', () => {
		const wrong = [];
		for (const text of texts) {
			// (the last character can be a sign, behind which a text may end: "5. 1. 2024.")
			for (let i = 1; i < text.length - 1; i++) {
				const cut = `${text.slice(0, i)}\u0000${text.slice(i)}`;
				if (read(cut) !== 'Invalid Date') {
					wrong.push(cut.replace('\u0000', '\\0'));
				}
			}
		}
		expect(wrong).toEqual([]);
	});

	test('at the end it is padding, and changes nothing', () => {
		const others = ['10:30', '2:30 PM', '20240105', '20240105 09:05', '20240105T090507Z', '20240105090507', '2024', '2024-W01-5'];
		others.push('2024-01-05T09:05[Europe/Istanbul]', '05/Jan/2024:09:05:07 +0300', '2024:01:05 09:05:07', '2024-01-05T09:05:07+03:00');
		for (const text of [...texts, ...others]) {
			for (const padding of ['\u0000', '\u0000\u0000\u0000', ' \u0000 ', '\u0000\n']) {
				expect(`${text}: ${read(text + padding)}`).toBe(`${text}: ${read(text)}`);
			}
		}
		expect(others.filter((text) => typeof read(text) !== 'number')).toEqual([]);
		for (const nothing of ['\u0000', ' \u0000', '\u0000 \u0000', '\u00002024-01-05']) {
			expect(read(nothing)).toBe('Invalid Date');
		}
	});
});

// "Due: 05.01.2024 (CET)" has no time that could be one of another timezone: such a remark, like every other one, changes nothing.
test('the colon of a label is not that of a time: a remark behind the date is skipped', () => {
	const dates = ['Due: 05.01.2024', 'Due: 5 January 2024', 'Date: 2024-01-05', 'Son tarih: 05.01.2024', 'Deadline: January 5, 2024'];
	const remarks = ['x', 'CET', 'UTC', 'GMT+3', 'Europe/Berlin', 'London time', 'hora de Madrid', 'PM'];
	const read = (text, options) => {
		try {
			return new kk_date(text, { timezone: 'Asia/Kathmandu', ...options }).toISOString();
		} catch (error) {
			return error.message;
		}
	};
	const wrong = [];
	for (const date of dates) {
		for (const remark of remarks) {
			for (const strict of [false, true]) {
				// (midnight in Nepal, which is 5:45 hours ahead of UTC)
				const result = read(`${date} (${remark})`, { strict });
				if (result !== '2024-01-04T18:15:00.000Z') {
					wrong.push(`${date} (${remark}), strict ${strict}: ${result}`);
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	// with a time, the same remarks are about this time
	expect(['CET', 'London time', 'PM'].map((remark) => read(`Due: 05.01.2024 9:05 (${remark})`))).toEqual(Array(3).fill('Invalid Date'));
});
