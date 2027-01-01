const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { offsetInIntl } = require('./helpers/offset-in-intl');
const { runInZone } = require('./helpers/run-in-zone');
const { implementations } = require('./helpers/temporal');

// A leap second has the number 60, and is inserted at the end of a month in UTC (RFC 3339, section 5.7): everywhere at the same instant, which is
// 23:59:60 in UTC and 02:59:60 on the next day in Istanbul. The timezone of a text can be given in several ways, and with each of them the
// answer has to be the same. The expected instants are written by hand, or calculated from the end of the month in UTC and the offset Intl has for
// it. An accepted one is the second before it.

const INVALID = 'Invalid Date';
const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const DEFAULTS = { timezone: SYSTEM_TIMEZONE, locale: 'en', strict: false, disambiguation: 'compatible' };

function reset() {
	kk_date.caching({ status: false });
	kk_date.config({ ...DEFAULTS, timezone: 'UTC' });
}
beforeEach(reset);
afterAll(() => {
	kk_date.caching({ status: false });
	kk_date.config(DEFAULTS);
});

/** The instant of an input, or the message of its error */
function read(...input) {
	try {
		return new kk_date(...input).toISOString();
	} catch (error) {
		return error.message;
	}
}

/** The same in a global timezone */
function readIn(timezone, ...input) {
	kk_date.config({ timezone });
	return read(...input);
}

// Every way to say in which timezone a local time is. (The global timezone is another one where it must not matter)
const WAYS = {
	option: (text, timezone) => readIn('Asia/Tokyo', text, { timezone }),
	'option, strict': (text, timezone) => readIn('UTC', text, { timezone, strict: true }),
	'config()': (text, timezone) => readIn(timezone, text),
	'config(), strict': (text, timezone) => readIn(timezone, text, { strict: true }),
	'setTimezone()': (text, timezone) => {
		kk_date.setTimezone(timezone);
		return read(text);
	},
	brackets: (text, timezone) => readIn('Asia/Tokyo', `${text}[${timezone}]`),
	immutable: (text, timezone) => {
		try {
			return new kk_date.immutable(text, { timezone }).toISOString();
		} catch (error) {
			return error.message;
		}
	},
};

/** What each of the ways answers, without the repetitions: one value when all agree */
const answers = (text, timezone) => [...new Set(Object.values(WAYS).map((way) => way(text, timezone)))];

// The local time of a leap second: [timezone, its offset there, text]
const AT_NEW_YEAR = [
	['UTC', '+00:00', '2016-12-31T23:59:60'],
	['Europe/Istanbul', '+03:00', '2017-01-01T02:59:60'],
	['America/New_York', '-05:00', '2016-12-31T18:59:60'],
	['America/St_Johns', '-03:30', '2016-12-31T20:29:60'],
	['America/Recife', '-03:00', '2016-12-31T20:59:60'], // (Date is not asked for its clock, see zonesWithShortPeriods)
	['Asia/Kolkata', '+05:30', '2017-01-01T05:29:60'],
	['Asia/Kathmandu', '+05:45', '2017-01-01T05:44:60'],
	['Australia/Lord_Howe', '+11:00', '2017-01-01T10:59:60'],
	['Pacific/Chatham', '+13:45', '2017-01-01T13:44:60'],
	['Pacific/Kiritimati', '+14:00', '2017-01-01T13:59:60'],
	['Pacific/Pago_Pago', '-11:00', '2016-12-31T12:59:60'],
];
const IN_SUMMER = [
	['UTC', '+00:00', '2015-06-30T23:59:60'],
	['Europe/London', '+01:00', '2015-07-01T00:59:60'],
	['America/New_York', '-04:00', '2015-06-30T19:59:60'],
	['America/St_Johns', '-02:30', '2015-06-30T21:29:60'],
	['Australia/Lord_Howe', '+10:30', '2015-07-01T10:29:60'],
	['Pacific/Chatham', '+12:45', '2015-07-01T12:44:60'],
];

describe('the local time of a leap second', () => {
	test.each([
		['2016-12-31T23:59:59.000Z', AT_NEW_YEAR],
		['2015-06-30T23:59:59.000Z', IN_SUMMER],
	])('%s: read in its timezone, and in no other one', (instant, rows) => {
		for (const [timezone, offset, text] of rows) {
			expect(`${text}${offset} ${read(text + offset)}`).toBe(`${text}${offset} ${instant}`);
			for (const [other, offsetThere] of rows) {
				const expected = other === timezone ? instant : INVALID;
				expect([text, other, ...answers(text, other)]).toEqual([text, other, expected]);
				expect(`${text}${offsetThere} ${read(text + offsetThere)}`).toBe(`${text}${offsetThere} ${expected}`);
			}
		}
	});

	test('a minute, an hour or a day next to it, there is none', () => {
		const ISTANBUL = 'Europe/Istanbul';
		for (const [text, twin] of [
			['2017-01-01T02:58:60', '2016-12-31T23:58:59.000Z'],
			['2017-01-01T03:00:60', '2017-01-01T00:00:59.000Z'],
			['2017-01-01T01:59:60', '2016-12-31T22:59:59.000Z'],
			['2017-01-01T03:59:60', '2017-01-01T00:59:59.000Z'],
			['2016-12-31T02:59:60', '2016-12-30T23:59:59.000Z'],
			['2017-01-02T02:59:60', '2017-01-01T23:59:59.000Z'],
			['2016-12-31T23:59:60', '2016-12-31T20:59:59.000Z'], // the end of the month there
			['2024-02-29T02:59:60', '2024-02-28T23:59:59.000Z'], // a leap year
		]) {
			expect([text, ...answers(text, ISTANBUL)]).toEqual([text, INVALID]);
			const before = text.replace(/60$/, '59');
			expect([before, ...answers(before, ISTANBUL)]).toEqual([before, twin]);
		}
		expect(answers('2024-03-01T02:59:60', ISTANBUL)).toEqual(['2024-02-29T23:59:59.000Z']);
		expect(answers('2023-03-01T02:59:60', ISTANBUL)).toEqual(['2023-02-28T23:59:59.000Z']);
	});

	test('the same in every notation of ISO 8601, and in those that are made like them', () => {
		// (the last ones are those of photos, lists, and a text with its weekday)
		const DAYS = [
			['Europe/Istanbul', '02', ['2017-01-01', '20170101', '2016-W52-7', '2016W527', '2017-001', '2017001', '+002017-01-01', '2017:01:01']],
			['UTC', '23', ['2016-12-31', '20161231', '2016-W52-6', '2016W526', '2016-366', '2016366', '+002016-12-31', '2016:12:31']],
		];
		const TIMES = [
			['T', ':59:60', '000'],
			['t', ':59:60', '000'],
			['T', '5960', '000'],
			['T', ':59:60.5', '500'],
			['T', ':59:60.123', '123'],
			['T', ':59:60,123', '123'],
			['T', '5960,999999999', '999'],
			[' ', ':59:60', '000'],
			[' ', ':59:60.25', '250'],
		];
		const wrong = [];
		let count = 0;
		for (const [timezone, hour, dates] of DAYS) {
			const other = DAYS.find(([name]) => name !== timezone)[0];
			for (const date of dates) {
				for (const [separator, rest, ms] of TIMES) {
					// (a week and a day of the year need the T; the dates of photos have a space instead)
					if (/W|^\d{4}-?\d{3}$/.test(date) ? separator === ' ' : date.includes(':') && separator !== ' ') {
						continue;
					}
					const text = `${date}${separator}${hour}${rest}`;
					for (const spelling of [text, `"${text}"`, `[${text}]`, `  ${text} `]) {
						for (const strict of [false, true]) {
							const found = [
								readIn('Asia/Tokyo', spelling, { timezone, strict }),
								readIn(timezone, spelling, { strict }),
								readIn(other, spelling, { strict }),
							];
							count++;
							if (`${found}` !== `${[`2016-12-31T23:59:59.${ms}Z`, `2016-12-31T23:59:59.${ms}Z`, INVALID]}`) {
								wrong.push([timezone, spelling, strict, ...found]);
							}
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBe(2 * 4 * 2 * (3 * 9 + 4 * 7 + 2));
		expect(readIn('Europe/Istanbul', '2017-01-01 02:59:60 Sunday')).toBe('2016-12-31T23:59:59.000Z');
		expect(readIn('UTC', '2017-01-01 02:59:60 Sunday')).toBe(INVALID);
	});

	test('with an offset or a timezone in the text, no setting changes the answer', () => {
		for (const [text, expected] of [
			['2016-12-31T23:59:60Z', '2016-12-31T23:59:59.000Z'],
			['2017-01-01T02:59:60+03:00', '2016-12-31T23:59:59.000Z'],
			['2017-01-01T02:59:60[Europe/Istanbul]', '2016-12-31T23:59:59.000Z'],
			['2017-01-01T02:59:60+03:00[Europe/Istanbul]', '2016-12-31T23:59:59.000Z'],
			['2017-01-01T02:59:60Z', INVALID],
			['2016-12-31T23:59:60+03:00', INVALID],
			['2016-12-31T23:59:60[Europe/Istanbul]', INVALID],
			['2016-12-31T23:59:60+03:00[Europe/Istanbul]', INVALID],
		]) {
			for (const timezone of ['UTC', 'Europe/Istanbul', 'Asia/Kathmandu']) {
				expect([text, timezone, readIn(timezone, text), readIn('Asia/Tokyo', text, { timezone })]).toEqual([text, timezone, expected, expected]);
			}
		}
	});

	// (documentation of the limit: which years had one is not looked up)
	test('every end of a month can have one', () => {
		expect(answers('2024-04-01T02:59:60', 'Europe/Istanbul')).toEqual(['2024-03-31T23:59:59.000Z']);
		expect(answers('2024-03-31T23:59:60', 'Europe/Istanbul')).toEqual([INVALID]);
	});

	test('in the methods that take a text', () => {
		kk_date.config({ timezone: 'Europe/Istanbul' });
		const date = new kk_date('2016-12-31T23:59:59Z');
		expect(date.isSame('2017-01-01T02:59:60')).toBe(true);
		expect(date.isBetween('2017-01-01T02:59:60', '2017-01-01T02:59:60')).toBe(true);
		expect(date.diff('2017-01-01T02:59:60', 'seconds')).toBe(0);
		for (const call of ['isSame', 'isBefore', 'isAfter', 'diff']) {
			expect(() => date[call]('2016-12-31T23:59:60', 'seconds')).toThrow(INVALID);
		}
	});
});

describe('in all timezones', () => {
	const TIMEZONES = Intl.supportedValuesOf('timeZone');
	// Ends of a month in UTC: the first leap second, two others, the last days of February, and one when half of the offsets still had seconds
	const ENDS = ['1972-06-30', '2015-06-30', '2016-12-31', '2023-02-28', '2024-02-29', '1910-06-30'];
	const WAYS_HERE = Object.entries(WAYS).filter(([way]) => ['option', 'option, strict', 'config()', 'brackets'].includes(way));

	test.each(ENDS)('the end of %s in UTC', (day) => {
		const instant = Date.parse(`${day}T23:59:59Z`);
		const expected = `${day}T23:59:59.000Z`;
		const wrong = [];
		const counts = { read: 0, atTheEndOfAnotherDay: 0, withSeconds: 0 };
		for (const timezone of TIMEZONES) {
			const offset = offsetInIntl(timezone, instant);
			const local = new Date(instant + offset).toISOString().slice(0, 17);
			// (where the offset has seconds, the clock shows another second than 60: there is no text for it)
			const hasSeconds = offset % 60000 !== 0;
			const rows = [[`${local}60`, hasSeconds ? INVALID : expected]];
			if (offset !== 0) {
				rows.push([`${day}T23:59:60`, INVALID]);
				counts.atTheEndOfAnotherDay++;
			}
			counts.withSeconds += hasSeconds ? 1 : 0;
			counts.read += hasSeconds ? 0 : 1;
			for (const [text, answer] of rows) {
				for (const [name, way] of WAYS_HERE) {
					const found = way(text, timezone);
					if (found !== answer) {
						wrong.push(`${timezone} ${text} ${name}: ${found}, not ${answer}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(counts.read + counts.withSeconds).toBe(TIMEZONES.length);
		expect(counts.atTheEndOfAnotherDay).toBeGreaterThan(350);
		expect(counts.read).toBeGreaterThan(day === '1910-06-30' ? 200 : 390);
		expect(counts.withSeconds).toBeGreaterThanOrEqual(day === '1910-06-30' ? 180 : 0);
	});
});

describe('where the clocks change at the end of a month in UTC', () => {
	const TWICE = 'occurs twice';
	const NEVER = 'does not exist';
	test.each([
		// Italy went back from 01:00 to 00:00 on 1 October 1972 (23:00 UTC), and forward from 00:00 to 01:00 on 1 June 1969 (23:00 UTC)
		['Europe/Rome', '1972-10-01T00:59:60', { compatible: INVALID, earlier: INVALID, later: '1972-09-30T23:59:59.000Z' }, TWICE],
		['Europe/Rome', '1969-06-01T00:59:60', { compatible: '1969-05-31T23:59:59.000Z', earlier: INVALID, later: '1969-05-31T23:59:59.000Z' }, NEVER],
		// Poland went back from 02:00 to 01:00 on 1 October 1978 (00:00 UTC)
		['Europe/Warsaw', '1978-10-01T01:59:60', { compatible: '1978-09-30T23:59:59.000Z', earlier: '1978-09-30T23:59:59.000Z', later: INVALID }, TWICE],
		// Andorra left its local mean time, 6 minutes and 4 seconds ahead of UTC, on 1 January 1901 at midnight there
		['Europe/Andorra', '1900-12-31T23:59:60', { compatible: INVALID, earlier: INVALID, later: '1900-12-31T23:59:59.000Z' }, TWICE],
	])('%s %s: the option disambiguation chooses the instant', (timezone, text, expected, problem) => {
		const [[, Temporal]] = implementations;
		for (const [disambiguation, answer] of Object.entries(expected)) {
			const ways = [
				readIn('UTC', text, { timezone, disambiguation }),
				readIn(timezone, text, { disambiguation }),
				readIn('UTC', `${text}[${timezone}]`, { disambiguation }),
			];
			expect([disambiguation, ...ways]).toEqual([disambiguation, answer, answer, answer]);
			// (Temporal reads 60 as 59 everywhere)
			const instant = Temporal.PlainDateTime.from(text).toZonedDateTime(timezone, { disambiguation }).epochMilliseconds;
			expect(new Date(instant).toISOString().endsWith('T23:59:59.000Z') ? new Date(instant).toISOString() : INVALID).toBe(answer);
		}
		const message = `Invalid Date: ${text.replace('T', ' ').replace(/60$/, '59')} ${problem} in ${timezone}`;
		expect(readIn('UTC', text, { timezone, disambiguation: 'reject' })).toBe(message);
		expect(readIn('UTC', `${text}[${timezone}]`, { disambiguation: 'reject' })).toBe(message);
		expect(readIn('UTC', '2017-01-01T00:59:60', { timezone, disambiguation: 'reject' })).toBe('2016-12-31T23:59:59.000Z');
	});
});

describe('one text in timezones that change', () => {
	const TEXTS = AT_NEW_YEAR.map(([, , text]) => text);
	const expectedIn = (timezone) =>
		TEXTS.map((text) => (AT_NEW_YEAR.some(([name, , own]) => name === timezone && own === text) ? '2016-12-31T23:59:59.000Z' : INVALID));

	test.each([false, true])('of config() and of the option, with caching: %s', (status) => {
		kk_date.caching({ status });
		for (const timezone of ['UTC', 'Europe/Istanbul', 'UTC', 'Asia/Kathmandu', 'Europe/Istanbul', 'America/New_York', 'UTC']) {
			for (let time = 0; time < 2; time++) {
				expect([timezone, ...TEXTS.map((text) => readIn(timezone, text))]).toEqual([timezone, ...expectedIn(timezone)]);
				expect([timezone, ...TEXTS.map((text) => readIn('Asia/Tokyo', text, { timezone }))]).toEqual([timezone, ...expectedIn(timezone)]);
				expect([timezone, ...TEXTS.map((text) => readIn(timezone, text, { strict: true }))]).toEqual([timezone, ...expectedIn(timezone)]);
			}
		}
	});

	// (without any setting, a text is read by Date: another way than that of a configured timezone)
	test.each([
		'UTC',
		'Europe/Istanbul',
		'America/New_York',
		'America/Recife',
		'Asia/Kathmandu',
		'Pacific/Chatham',
	])('of the system: %s', (timezone) => {
		const answer = runInZone(
			timezone,
			`const read = (...input) => { try { return new kk_date(...input).toISOString(); } catch (error) { return error.message; } };
			const texts = ${JSON.stringify(TEXTS)};
			const all = [];
			for (const status of [false, true]) {
				kk_date.caching({ status });
				all.push(texts.map((text) => read(text)), texts.map((text) => read(text)), texts.map((text) => read(text, { strict: true })));
			}
			all.push(texts.map((text) => read(text, { disambiguation: 'later' })));
			return all;`,
		);
		expect(answer).toEqual(Array(7).fill(expectedIn(timezone)));
	});

	test('of the system, while the program runs', () => {
		const order = ['UTC', 'Europe/Istanbul', 'UTC', 'Asia/Kathmandu', 'Europe/Istanbul'];
		for (const before of [
			'',
			'kk_date.caching({ status: true });',
			'kk_date.config({ strict: true });',
			"kk_date.config({ disambiguation: 'earlier' });",
		]) {
			const answer = runInZone(
				'UTC',
				`const read = (...input) => { try { return new kk_date(...input).toISOString(); } catch (error) { return error.message; } };
				${before}
				return ${JSON.stringify(order)}.map((timezone) => { process.env.TZ = timezone; return ${JSON.stringify(TEXTS)}.map((text) => read(text)); });`,
			);
			expect([before, ...answer]).toEqual([before, ...order.map(expectedIn)]);
		}
	});

	// Liberia was 44 minutes and 30 seconds behind UTC until 7 January 1972: its clocks showed 23:15:30 at the end of the year
	test('of a system whose offset has seconds: no local time is a leap second', () => {
		const texts = ['1971-12-31T23:15:60', '1971-12-31T23:14:60', '1971-12-31T23:59:60', '1972-06-30T23:59:60', '1971-12-31T23:59:60Z'];
		const answer = runInZone(
			'Africa/Monrovia',
			`return ${JSON.stringify(texts)}.map((text) => { try { return new kk_date(text).toISOString(); } catch (error) { return error.message; } });`,
		);
		expect(answer).toEqual([INVALID, INVALID, INVALID, '1972-06-30T23:59:59.000Z', '1971-12-31T23:59:59.000Z']);
	});
});

test('a leap second that is refused says nothing about the next input', () => {
	for (const status of [false, true]) {
		kk_date.caching({ status });
		for (const [input, expected] of [
			['2016-12-31T12:30:59', '2016-12-31T12:30:59.000Z'],
			['2016-12-31T12:30:59', '2016-12-31T12:30:59.000Z'], // from the cache
			['2016-12-31', '2016-12-31T00:00:00.000Z'],
			['31 December 2016 12:30', '2016-12-31T12:30:00.000Z'],
			['2016-12-31T12:30:59+03:00', '2016-12-31T09:30:59.000Z'],
			[1483187459, '2016-12-31T12:30:59.000Z'],
			[new Date(1483187459000), '2016-12-31T12:30:59.000Z'],
		]) {
			expect(read('2017-01-01T02:59:60')).toBe(INVALID);
			expect(read(input)).toBe(expected);
			expect(read('2016-12-31T23:59:60')).toBe('2016-12-31T23:59:59.000Z');
			expect(read(input)).toBe(expected);
		}
		expect(new kk_date().isValid()).toBe(true);
	}
});

describe('objects', () => {
	// (what the class of a local time in another library can look like: toDate() is in the timezone of the system)
	class LocalTime {
		constructor(text, ...fields) {
			this.text = text;
			this.fields = fields;
		}
		toString() {
			return this.text;
		}
		toDate() {
			return new Date(...this.fields);
		}
	}

	test('one whose text is a local time is read like the text', () => {
		const inIstanbul = new LocalTime('2017-01-01T02:59:60', 2017, 0, 1, 2, 59, 59);
		const inUtc = new LocalTime('2016-12-31T23:59:60', 2016, 11, 31, 23, 59, 59);
		for (const [timezone, object, other] of [
			['Europe/Istanbul', inIstanbul, inUtc],
			['UTC', inUtc, inIstanbul],
		]) {
			for (const input of [object, `${object}`, { toString: () => `${object}` }, Object(`${object}`)]) {
				expect(readIn('Asia/Tokyo', input, { timezone })).toBe('2016-12-31T23:59:59.000Z');
				expect(readIn(timezone, input)).toBe('2016-12-31T23:59:59.000Z');
			}
			for (const input of [other, `${other}`, { toString: () => `${other}` }, Object(`${other}`)]) {
				expect(readIn('Asia/Tokyo', input, { timezone })).toBe(INVALID);
				expect(readIn(timezone, input)).toBe(INVALID);
			}
		}
	});

	test('one of Temporal has no second with this number', () => {
		for (const [, Temporal] of implementations) {
			const plain = Temporal.PlainDateTime.from('2016-12-31T12:30:60');
			expect(readIn('Europe/Istanbul', plain)).toBe('2016-12-31T09:30:59.000Z');
		}
	});
});

describe('only the notations of ISO 8601 have leap seconds', () => {
	test.each([
		'31.12.2016 23:59:60',
		'12/31/2016 23:59:60',
		'2016/12/31 23:59:60',
		'2016.12.31 23:59:60',
		'31 December 2016 23:59:60',
		'December 31, 2016 23:59:60',
		'December 31, 2016 11:59:60 PM',
		'31 Aralık 2016 23:59:60',
		'Sat, 31 Dec 2016 23:59:60 GMT',
		'Sat, 31 Dec 2016 23:59:60 +0000',
		'Sat Dec 31 2016 23:59:60 GMT+0000',
		'31/Dec/2016:23:59:60 +0000',
		'2016-12-31 23:59:60 UTC',
		'2016-12-31T23:59:60 UTC',
		'2016-12-31T23:59:60 (UTC)',
		'2016-12-31 11:59:60 PM',
		'20161231235960',
	])('%s', (text) => {
		for (const options of [{}, { strict: true }, { timezone: 'Europe/Istanbul' }, { timezone: 'UTC', disambiguation: 'later' }]) {
			expect(read(text, options)).toBe(INVALID);
		}
		const twin = text.replace(/60(?= |$)/, '59');
		expect(twin).not.toBe(text);
		expect(read(twin)).toBe('2016-12-31T23:59:59.000Z');
	});

	test.each([
		['YYYY-MM-DD HH:mm:ss', '2016-12-31 23:59:60'],
		['YYYY-MM-DDTHH:mm:ss', '2016-12-31T23:59:60'],
		['DD.MM.YYYY HH:mm:ss', '31.12.2016 23:59:60'],
		['YYYYMMDDHHmmss', '20161231235960'],
		['DD MMMM YYYY HH:mm:ss', '31 December 2016 23:59:60'],
	])('nor has a format: %s', (format, text) => {
		const twin = text.replace(/60$/, '59');
		for (const strict of [false, true]) {
			expect(kk_date.isValid(text, format, strict)).toBe(false);
			expect(kk_date.isValid(twin, format, strict)).toBe(true);
			expect(read(text, format, { strict })).toMatch(/^Invalid format ! |^Unsupported Format!/);
		}
	});

	test('nor has a time alone', () => {
		for (const text of ['23:59:60', '02:59:60', 'T23:59:60', '11:59:60 PM', '23:59:60.5', '59:60']) {
			expect([text, readIn('UTC', text), readIn('Europe/Istanbul', text)]).toEqual([text, INVALID, INVALID]);
		}
	});
});
