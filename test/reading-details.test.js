const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { pinToOrdinaryDay } = require('./helpers/ordinary-day');
const { implementations } = require('./helpers/temporal');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

function reset() {
	kk_date.config({ timezone: 'UTC', locale: 'en', strict: false });
	kk_date.caching({ status: false });
}
beforeEach(reset);
afterAll(() => {
	reset();
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
});

const outcome = (...args) => {
	try {
		return new kk_date(...args).toISOString();
	} catch (error) {
		return error.message;
	}
};
const pad = (n) => String(n).padStart(2, '0');

describe('a day the month does not have is no date', () => {
	const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

	// the spellings the API reference names, each of which has a parser of its own
	test.each([
		['YYYY-MM-DD', (y, m, d) => `${y}-${pad(m)}-${pad(d)}`],
		['YYYY.MM.DD', (y, m, d) => `${y}.${pad(m)}.${pad(d)}`],
		['DD.MM.YYYY', (y, m, d) => `${pad(d)}.${pad(m)}.${y}`],
		['DD-MM-YYYY', (y, m, d) => `${pad(d)}-${pad(m)}-${y}`],
		['M/D/YYYY', (y, m, d) => `${m}/${d}/${y}`],
		['MM/DD/YYYY', (y, m, d) => `${pad(m)}/${pad(d)}/${y}`],
		['DD MMMM YYYY', (y, m, d) => `${pad(d)} ${MONTHS[m - 1]} ${y}`],
	])('%s', (_name, spell) => {
		const wrong = [];
		let refused = 0;
		for (const year of [1900, 2000, 2023, 2024]) {
			for (let month = 1; month <= 12; month++) {
				for (let day = 28; day <= 31; day++) {
					const expected = new Date(Date.UTC(year, month - 1, day));
					const isReal = expected.getUTCDate() === day;
					refused += isReal ? 0 : 1;
					for (const [time, ms] of [
						['', 0],
						[' 14:30', 14.5 * 3600000],
					]) {
						const text = spell(year, month, day) + time;
						const actual = outcome(text);
						if (actual !== (isReal ? new Date(expected.getTime() + ms).toISOString() : 'Invalid Date')) {
							wrong.push(`${text}: ${actual}`);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(refused).toBe(4 * 4 + 3 + 2 + 3 + 2); // four months of 30 days, and February, in each year
	});
});

describe('white space around a text', () => {
	// everything String#trim() removes, from the tab to the byte order mark
	const SPACES = Array.from({ length: 0x10000 }, (_, code) => String.fromCharCode(code)).filter((character) => character.trim() === '');

	test.each([
		'2024-08-23T10:30:00Z',
		'2024-08-23T10:30',
		'2024-08-23',
		'23.08.2024 10:30',
		'8/23/2024',
		'23 August 2024',
		'Aug 23, 2024 10:30 PM',
	])('%s', (text) => {
		const expected = outcome(text);
		expect(expected).toMatch(/^2024-08-23T/);
		const code = (character) => `U+${character.charCodeAt(0).toString(16)}`;
		const wrong = SPACES.filter((space) => outcome(space + text) !== expected || outcome(text + space) !== expected).map(code);
		expect(wrong).toEqual([]);
		expect(SPACES.length).toBe(25);
	});
});

describe('years nobody writes with that many digits', () => {
	// Date reads them as 1999, 2023 and 2024
	test.each(['1/4/0099', '1/4/0001', 'Jan 15 0099', '1/4/00023', '1/15/02024', '2/3/000024'])('%s is no date', (text) => {
		expect(new Date(text).getTime()).not.toBeNaN();
		expect(outcome(text)).toBe('Invalid Date');
	});

	test('100 is the first one with four digits', () => {
		const expected = new Date(0);
		expected.setUTCFullYear(100, 0, 4);
		expect(outcome('1/4/0100')).toBe(expected.toISOString());
	});

	test('a year below 1000 behind a month name of another language, with a time and a timezone', () => {
		for (const [year, text] of [
			[100, '18th Temmuz 0100 02:38 GMT'],
			[999, '18th Temmuz 0999 02:38 GMT'],
			[1999, '18th Temmuz 1999 02:38 GMT'],
		]) {
			const expected = new Date(Date.UTC(2000, 6, 18, 2, 38));
			expected.setUTCFullYear(year);
			expect(`${text} ${outcome(text)}`).toBe(`${text} ${expected.toISOString()}`);
		}
	});
});

describe('spellings of a time that Date knows', () => {
	test.each([
		'10:30:7 1/5/2024', // a time in front, with one digit for the seconds
		'10:30:7 1/5/24',
		'9:05:59 Jan 5 2024',
		'Jan 5 2024 10:30:15:999', // milliseconds behind a colon
		'Jan 5 2024 10:30:15:7',
		'Jan 5 2024 10:30:15.999',
	])('%s', (text) => {
		kk_date.config({ timezone: SYSTEM_TIMEZONE });
		const expected = new Date(text);
		expect(expected.getFullYear()).toBe(2024);
		expect(outcome(text)).toBe(expected.toISOString());
	});
});

describe('names of months that are not one word of letters', () => {
	pinToOrdinaryDay(); // (in 2024, the year of the dates without one)

	// French abbreviations have a period, Vietnamese and Japanese months a number
	test.each([
		['févr. 2024', '2024-02-01'],
		['janv. 2024', '2024-01-01'],
		['tháng 1 2024', '2024-01-01'],
		['tháng 12 2024', '2024-12-01'],
		['1月 2024', '2024-01-01'],
		['5 tháng 1 24', '2024-01-05'],
		['5 tháng 1 2024', '2024-01-05'],
		['15 févr. 24', '2024-02-15'],
		// in every order the text formats have; 15 February 2024 was a Thursday
		['15 févr. 2024', '2024-02-15'],
		['15th févr. 2024', '2024-02-15'],
		['15 févr. 2024 jeudi', '2024-02-15'],
		['jeudi, 15 févr. 2024', '2024-02-15'],
		['15 févr. jeudi 2024', '2024-02-15'],
		['15 févr. jeudi, 2024', '2024-02-15'],
		['2024 févr. 15', '2024-02-15'],
		['15 févr. jeudi', '2024-02-15'],
		['15 févr.', '2024-02-15'],
		['15 1月 月曜日', '2024-01-15'],
		['05 tháng 1 2024 thứ sáu', '2024-01-05'],
	])('%s', (text, expected) => {
		expect(outcome(text)).toBe(`${expected}T00:00:00.000Z`);
		expect(outcome(text, { strict: true })).toBe(`${expected}T00:00:00.000Z`);
	});
});

describe('strict: words that are no weekday', () => {
	// 23 August 2024 was a Friday. "UT", "MST" and others are the names of weekdays in some languages
	test.each(['GMT', 'UTC', 'UT', 'Z', 'EST', 'EDT', 'CST', 'CDT', 'MST', 'MDT', 'PST', 'PDT'])('the timezone %s', (zone) => {
		for (const text of [`Fri, 23 Aug 2024 10:30:00 ${zone}`, `23 Aug 2024 10:30 ${zone}`, `Aug 23, 2024 10:30 PM ${zone}`]) {
			expect(`${text} ${outcome(text, { strict: true })}`).toBe(`${text} ${new Date(text).toISOString()}`);
		}
		expect(outcome(`Mon, 23 Aug 2024 10:30:00 ${zone}`, { strict: true })).toBe('Invalid Date');
	});

	test('but an abbreviated weekday with a period is one', () => {
		for (const name of ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']) {
			for (const text of [`${name}. 23 August 2024`, `${name}. 23.08.2024`, `${name}., 23 August 2024 10:30`]) {
				const expected = name === 'Fri' ? outcome(text) : 'Invalid Date';
				expect(`${text} ${outcome(text, { strict: true })}`).toBe(`${text} ${expected}`);
				expect(outcome(text)).toMatch(/^2024-08-23T/);
			}
		}
	});
});

test('null for the format is no format', () => {
	for (const text of ['2024-08-23', '4.1.2024', '23 August 2024 10:30', '2024-08-23T10:30:00Z']) {
		expect(outcome(text)).toMatch(/^2024-/);
		expect(outcome(text, null)).toBe(outcome(text));
		expect(outcome(text, undefined)).toBe(outcome(text));
		expect(outcome(text, null, { timezone: 'Asia/Tokyo' })).toBe(outcome(text, { timezone: 'Asia/Tokyo' }));
	}
	expect(outcome('2024-02-28 25:30', null, { strict: true })).toBe('Invalid Date');
	expect(outcome('2024-02-28 25:30', null)).toBe('2024-02-29T01:30:00.000Z');
});

test('detected_format is the predefined format a text of digits has', () => {
	const texts = {
		'YYYY-MM-DD': '2024-08-23',
		'YYYY-DD-MM': '2024-23-08',
		'YYYY.MM.DD': '2024.08.23',
		'DD.MM.YYYY': '23.08.2024',
		'DD-MM-YYYY': '23-08-2024',
		'YYYY-MM-DD HH': '2024-08-23 10',
		'YYYY.MM.DD HH': '2024.08.23 10',
		'DD-MM-YYYY HH': '23-08-2024 10',
		'YYYY-MM-DD HH:mm': '2024-08-23 10:30',
		'YYYY.MM.DD HH:mm': '2024.08.23 10:30',
		'DD.MM.YYYY HH:mm': '23.08.2024 10:30',
		'DD-MM-YYYY HH:mm': '23-08-2024 10:30',
		'YYYY-MM-DD HH:mm:ss': '2024-08-23 10:30:15',
		'YYYY.MM.DD HH:mm:ss': '2024.08.23 10:30:15',
		'DD.MM.YYYY HH:mm:ss': '23.08.2024 10:30:15',
		'DD-MM-YYYY HH:mm:ss': '23-08-2024 10:30:15',
		YYYYMMDD: '20240823',
		YYYYMMDDHHmmss: '20240823103015',
		'YYYY-MM': '2024-08',
		'HH:mm': '10:30',
		'HH:mm:ss': '10:30:15',
		'HH:mm:ss.SSS': '10:30:15.123',
	};
	expect(Object.fromEntries(Object.values(texts).map((text) => [new kk_date(text).detected_format, text]))).toEqual(texts);
	// and format() gives the text back
	for (const [format, text] of Object.entries(texts)) {
		expect(new kk_date(text).format(format)).toBe(text);
	}
});

describe('detected_format of the objects of Temporal', () => {
	test.each(implementations)('%s', (_name, Temporal) => {
		const detected = (value) => new kk_date(value).detected_format;
		// an instant, like a Date
		expect(detected(Temporal.Instant.from('2024-08-23T10:00:00Z'))).toBe('now');
		expect(detected(Temporal.ZonedDateTime.from('2024-08-23T10:00[Asia/Tokyo]'))).toBe('now');
		expect(detected(new Date(0))).toBe('now');
		// a wall clock, which was not read from a text
		expect(detected(Temporal.PlainDateTime.from('2024-08-23T10:00'))).toBeNull();
		expect(detected(Temporal.PlainDate.from('2024-08-23'))).toBeNull();
		expect(detected(Temporal.PlainYearMonth.from('2024-08'))).toBeNull();
		expect(detected(Temporal.PlainTime.from('10:00'))).toBeNull();
	});
});

describe('the cache of texts', () => {
	afterEach(() => {
		kk_date.caching({ status: false });
	});

	test.each([
		['an ISO text without seconds', '2024-01-15T10:00Z'],
		['an ISO text with microseconds', '2024-01-15T10:00:00.123456Z'],
		['an ISO text', '2024-01-15T10:00:00Z'],
		['an HTTP date', 'Mon, 15 Jan 2024 10:00:00 GMT'],
		['a wall clock', '15.01.2024 10:00'],
		['a text with a name', '15 January 2024 10:00'],
		['an ISO month with a time', '2024-01T10:00Z', '2024-01-01'],
	])('%s is answered from it the second time', (_name, text, day = '2024-01-15') => {
		const expected = [outcome(text), new kk_date(text).detected_format];
		expect(expected[0].slice(0, 19)).toBe(`${day}T10:00:00`);
		kk_date.caching({ status: true });
		new kk_date(text);
		expect(kk_date.caching_status()).toMatchObject({ totalHits: 0, cacheSize: 1 });
		const second = new kk_date(text);
		expect(kk_date.caching_status()).toMatchObject({ totalHits: 1, cacheSize: 1 });
		expect([second.toISOString(), second.detected_format]).toEqual(expected);
	});
});

// (the others are above)
describe('a day the month does not have is no date in the formats with a parser of their own, either', () => {
	const read = (text, options) => {
		try {
			return new kk_date(text, options).toISOString();
		} catch (error) {
			return error.message;
		}
	};

	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

	test.each([
		['YYYYMMDD', 0, (y, m, d) => `${y}${pad(m)}${pad(d)}`],
		['YYYYMMDDHHmmss', 37845000, (y, m, d) => `${y}${pad(m)}${pad(d)}103045`],
		['photos', 37845000, (y, m, d) => `${y}:${pad(m)}:${pad(d)} 10:30:45`],
		['web servers', 37845000, (y, m, d) => `${pad(d)}/${MONTHS[m - 1]}/${y}:10:30:45 +0000`],
	])('%s', (_name, time, spell) => {
		kk_date.config({ timezone: 'UTC' });
		let refused = 0;
		for (const year of [2023, 2024]) {
			for (let month = 1; month <= 12; month++) {
				for (let day = 28; day <= 31; day++) {
					const text = spell(year, month, day);
					const expected = new Date(Date.UTC(year, month - 1, day) + time);
					const isReal = expected.getUTCDate() === day;
					refused += isReal ? 0 : 1;
					expect([text, read(text)]).toEqual([text, isReal ? expected.toISOString() : 'Invalid Date']);
					expect([text, read(text, { strict: true })]).toEqual([text, isReal ? expected.toISOString() : 'Invalid Date']);
				}
			}
		}
		expect(refused).toBe(4 * 2 + 3 + 2); // four months of 30 days, and February, in each year
	});
});
