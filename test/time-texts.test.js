const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const nopeRedis = require('../nope-redis');
const { runInZone } = require('./helpers/run-in-zone');

// A time alone, as people and programs write it: an hour of one digit, am and pm in small letters, without a space or with
// periods. It is today in the timezone texts are read in, and it is the same time as behind a date.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const DEFAULTS = { timezone: SYSTEM_TIMEZONE, locale: 'en', strict: false, disambiguation: 'compatible' };
// 23 August in Tokyo, 22 August in UTC and New York
const NOW = Date.UTC(2024, 7, 22, 20, 0);

beforeEach(() => {
	kk_date.config({ ...DEFAULTS, timezone: 'Asia/Tokyo' });
	jest.useFakeTimers({ now: NOW });
});

afterAll(() => {
	jest.useRealTimers();
	kk_date.caching({ status: false });
	kk_date.config(DEFAULTS);
});

const FULL = 'YYYY-MM-DD HH:mm:ss.SSS';
function read(...input) {
	try {
		return new kk_date(...input).format(FULL);
	} catch (error) {
		return error.message;
	}
}

// [text, time, detected_format]
const TIMES = [
	['9:30', '09:30:00.000', 'HH:mm'],
	['0:05', '00:05:00.000', 'HH:mm'],
	['9:30:15', '09:30:15.000', 'HH:mm:ss'],
	['9:30:00', '09:30:00.000', 'HH:mm'],
	['9:30:15.123', '09:30:15.123', 'HH:mm:ss.SSS'],
	['14:30:15.5', '14:30:15.500', 'HH:mm:ss.SSS'],
	['14:30:15.123456', '14:30:15.123', 'HH:mm:ss.SSS'], // Python, PostgreSQL
	['14:30:15.123456789', '14:30:15.123', 'HH:mm:ss.SSS'], // Java
	['2:30 PM', '14:30:00.000', 'HH:mm'],
	['02:30 pm', '14:30:00.000', 'HH:mm'],
	['2:30 pm', '14:30:00.000', 'HH:mm'],
	['2:30 am', '02:30:00.000', 'HH:mm'],
	['12:05 am', '00:05:00.000', 'HH:mm'],
	['12:05 pm', '12:05:00.000', 'HH:mm'],
	['2:30:15 pm', '14:30:15.000', 'hh:mm:ss'],
	['2:30:15.123 Pm', '14:30:15.123', 'hh:mm:ss.SSS'],
];
// The same for kk-date, but not for Date
const OTHER_TIMES = [
	['14:30:15,123', '14:30:15.123', 'HH:mm:ss.SSS'],
	['2:30PM', '14:30:00.000', 'HH:mm'], // time.Kitchen of Go
	['02:30pm', '14:30:00.000', 'HH:mm'],
	['12:05:09am', '00:05:09.000', 'hh:mm:ss'],
	['2:30 p.m.', '14:30:00.000', 'HH:mm'],
	['2:30 A.M.', '02:30:00.000', 'HH:mm'],
	['2:30 p.m', '14:30:00.000', 'HH:mm'], // (without the last period, it was only read behind an English date)
	['2:30A.M', '02:30:00.000', 'HH:mm'],
	['2:30:15 p. m', '14:30:15.000', 'hh:mm:ss'],
	['2:30 p. m.', '14:30:00.000', 'HH:mm'],
	['T14:30', '14:30:00.000', 'HH:mm'],
	['T09:30:15', '09:30:15.000', 'HH:mm:ss'],
	['T09:30:15,5', '09:30:15.500', 'HH:mm:ss.SSS'],
];

describe('a time alone', () => {
	test('is today in the global timezone', () => {
		for (const [text, time, detected_format] of [...TIMES, ...OTHER_TIMES]) {
			expect(`${text} ${read(text)}`).toBe(`${text} 2024-08-23 ${time}`);
			expect(`${text} ${new kk_date(text).detected_format}`).toBe(`${text} ${detected_format}`);
		}
		kk_date.config({ timezone: 'America/New_York' });
		expect(read('9:30')).toBe('2024-08-22 09:30:00.000');
		expect(read('2:30 pm', { timezone: 'Asia/Tokyo' })).toBe('2024-08-23 14:30:00.000');
	});

	test('is the time Date reads behind a date', () => {
		for (const [text, time] of TIMES) {
			const date = new Date(`2024/08/23 ${text}`);
			expect(`${text} ${moment(date).format('HH:mm:ss.SSS')}`).toBe(`${text} ${time}`);
		}
	});

	test('is written like behind a date', () => {
		for (const [text, time] of [...TIMES, ...OTHER_TIMES]) {
			if (text.startsWith('T')) {
				continue;
			}
			for (const date of ['2024-08-23', '23.08.2024', '23 August 2024', '23 Ağustos 2024', 'Aug 23, 2024', '8/23/2024']) {
				expect(`${date} ${text}: ${read(`${date} ${text}`)}`).toBe(`${date} ${text}: 2024-08-23 ${time}`);
			}
		}
	});

	test('of toLocaleTimeString()', () => {
		const date = new Date(2024, 7, 23, 14, 5, 9);
		const texts = ['en-US', 'en-CA', 'en-AU', 'es-MX', 'es-CO', 'en-GB', 'de', 'tr', 'fr', 'ja', 'es'].map((locale) =>
			date.toLocaleTimeString(locale),
		);
		expect(texts).toContain('14:05:09');
		expect(new Set(texts).size).toBeGreaterThan(2);
		for (const text of texts) {
			expect(`${text} ${read(text)}`).toBe(`${text} 2024-08-23 14:05:09.000`);
		}
	});

	test('an hour of 24 to 29 with two digits is tomorrow, and not strict', () => {
		expect(read('25:30:00.5')).toBe('2024-08-24 01:30:00.500');
		expect(read('25:30:00,5', { strict: true })).toBe('Invalid Date');
		expect(read('9:30', { strict: true })).toBe('2024-08-23 09:30:00.000');
		expect(read('2:30 pm', true)).toBe('2024-08-23 14:30:00.000');
	});

	test('what is none', () => {
		for (const text of [
			'9:5', // a score
			'9:60',
			'9:30:60',
			'16:9',
			'9:30:5',
			'9:30.5',
			'9:30:15.',
			'30:00:00.5',
			'0:30 pm',
			'00:30 am',
			'13:30 pm',
			'14:30PM',
			'2:30 p',
			'2:30 p.mx',
			'2:30 pm.',
			'2:30 xm',
			'2:30  pm x',
			'2 PM',
			'2pm',
			'2.30 pm',
			'pm 14:30',
			'pm 0:30',
			'the pm 2:30',
			'9:30 Uhr',
			'9:30-10:30',
			'10:30 - 11:30',
			'-9:30',
			'+9:30',
			'T9:30',
			'T24:30',
			'T02:30 PM',
			'T1430', // rather the number of a part
			'T14',
			'T14:30Z',
			'14:30Z', // of which day?
			'14:30:00+03',
			'123:45',
			'838:59:59', // the longest TIME of MySQL
			'1:2:3',
			'aa:bb:cc:dd:ee:ff',
			'10:15:2024',
			'9:30 9:30',
		]) {
			expect(`${text} ${read(text)}`).toBe(`${text} Invalid Date`);
		}
	});

	test('is not kept by the cache, and not looked for', () => {
		kk_date.caching({ status: true });
		try {
			kk_date.caching_flush();
			const texts = [...TIMES, ...OTHER_TIMES].map(([text]) => text);
			for (const now of [NOW, NOW + 86400000]) {
				jest.setSystemTime(now);
				for (const text of texts) {
					expect(read(text).slice(0, 10)).toBe(moment.tz(now, 'Asia/Tokyo').format('YYYY-MM-DD'));
				}
				expect(read('9:30', 'HH:mm').slice(0, 10)).toBe(moment.tz(now, 'Asia/Tokyo').format('YYYY-MM-DD'));
			}
			const { totalHits, totalMisses } = nopeRedis.stats({});
			expect([totalHits, totalMisses]).toEqual([0, 0]);
			// a longer text that starts with a time is kept like before
			read('9:30 August 23 2024');
			read('9:30 August 23 2024');
			expect(nopeRedis.stats({}).totalHits).toBe(1);
		} finally {
			kk_date.caching({ status: false });
		}
	});

	test('in the timezone of the system, without any setting', () => {
		const body = "return ['9:30', '2:30 pm', 'T14:30'].map((text) => new kk_date(text).toISOString());";
		expect(runInZone('Asia/Tokyo', body, NOW)).toEqual(['2024-08-23T00:30:00.000Z', '2024-08-23T05:30:00.000Z', '2024-08-23T05:30:00.000Z']);
	});
});

describe('with a format, like moment', () => {
	// moment needs an "A" in the format, which kk-date adds to hh by itself
	const momentFormat = (format) => (format.startsWith('hh') ? `${format} A` : format);

	test.each([
		['hh:mm', ['2:30 pm', '02:30 pm', '2:30 PM', '2:30PM', '02:30am', '2:30 p.m.', '2:30 p.m', '12:05 am']],
		['hh:mm:ss', ['2:30:15 pm', '02:30:15pm', '12:00:15 A.M.']],
		['hh:mm:ss.SSS', ['2:30:15.123 pm', '02:30:15.123pm']],
		['HH:mm', ['9:30', '0:05']],
		['HH:mm:ss', ['9:30:15']],
		['HH:mm:ss.SSS', ['9:30:15.123']],
		['mm:ss', ['9:30', '0:05']],
	])('%s', (format, texts) => {
		// (moment-timezone takes the day of UTC for a time in another timezone)
		kk_date.config({ timezone: SYSTEM_TIMEZONE });
		const today = moment(NOW).format('YYYY-MM-DD');
		for (const text of texts) {
			const expected = moment(text, momentFormat(format)).format(FULL);
			expect(expected.slice(0, 10)).toBe(today);
			expect(`${text} ${read(text, format)}`).toBe(`${text} ${expected}`);
			expect(new kk_date(text, format).detected_format).toBe(format);
			// strict, two digits are two digits; and so is isValid() always. (The error is that of the documentation for a text that
			// does not match its format)
			expect(`${text} ${read(text, format, true)}`).toBe(`${text} Invalid format ! ${format} !`);
			expect(`${text} ${kk_date.isValid(text, format)}`).toBe(`${text} false`);
			if (/^\d:/.test(text)) {
				expect(moment(text, momentFormat(format), true).isValid()).toBe(false);
			}
		}
	});

	test('of toLocaleTimeString(), which has a narrow space', () => {
		expect(read('2:30:15\u202fPM', 'hh:mm:ss')).toBe('2024-08-23 14:30:15.000');
	});

	// (as it is written in Spanish)
	test('"p. m." is the same with and without "A" in the format', () => {
		for (const half of ['p. m.', 'P. M.', 'p.\u00a0m.', 'p. m', 'p.m.', 'p.m']) {
			const answers = ['hh:mm', 'hh:mm A', 'hh:mm a'].map((format) => read(`02:30 ${half}`, format));
			expect([half, ...answers]).toEqual([half, ...Array(3).fill('2024-08-23 14:30:00.000')]);
			expect([half, read(`23.08.2024 02:30 ${half}`, 'DD.MM.YYYY hh:mm A')]).toEqual([half, '2024-08-23 14:30:00.000']);
			expect([half, kk_date.isValid(`02:30 ${half}`, 'hh:mm A'), kk_date.isValid(`02:30 ${half}`, 'hh:mm a')]).toEqual([half, true, true]);
			expect(moment(`02:30 ${half}`, 'hh:mm A').format('HH:mm')).toBe('14:30');
			// strict, it is none with a space
			const isStrict = moment(`02:30 ${half}`, 'hh:mm A', true).isValid();
			expect(isStrict).toBe(!/\s/.test(half));
			expect([half, kk_date.isValid(`02:30 ${half}`, 'hh:mm A', true)]).toEqual([half, isStrict]);
			expect([half, read(`02:30 ${half}`, 'hh:mm A', true)]).toEqual([half, isStrict ? '2024-08-23 14:30:00.000' : 'Invalid Date']);
		}
		for (const half of ['p m', 'p. x', 'p. ', 'p.. m.', 'p. m.m']) {
			expect([half, kk_date.isValid(`02:30 ${half}`, 'hh:mm A'), read(`02:30 ${half}`, 'hh:mm A')]).toEqual([
				half,
				false,
				'Invalid format ! hh:mm A !',
			]);
		}
	});

	test('the rest of the text still has to match', () => {
		// (moment ignores what it does not know, and reads 02:30 for all of these)
		for (const [text, format] of [
			['2:30 pm', 'HH:mm'],
			['2:30', 'hh:mm'],
			['2:30 pm', 'hh:mm:ss'],
			['2:30:15 pm', 'hh:mm'],
			['14:30 pm', 'hh:mm'],
			['0:30 am', 'hh:mm'],
			['9:30 pm', 'mm:ss'],
			['9:5', 'HH:mm'],
			['9:60', 'HH:mm'],
			['9:30', 'HH:mm:ss'],
			['9:30:15.12', 'HH:mm:ss.SSS'],
			['930', 'HH:mm'],
			['9', 'HH'],
			['9', 'mm'],
			['2024-08-23 9:30', 'YYYY-MM-DD HH:mm'],
			[' 9:30', 'HH:mm'],
		]) {
			expect(`${text} ${read(text, format)}`).toBe(`${text} Invalid format ! ${format} !`);
		}
	});
});

// (the message says what is wrong: the text is a time, but not written like the format)
test('strict, a time that is written shorter than its format has the error of the format', () => {
	for (const [text, format] of [
		['9:30', 'HH:mm'],
		['2:30 pm', 'hh:mm'],
		['9:30:15', 'HH:mm:ss'],
	]) {
		expect(() => new kk_date(text, format, true)).toThrow(new Error(`Invalid format ! ${format} !`));
	}
});

// "The hours 24-29 … roll over into the next day" in the API reference: a bus at 26:30 on 23 August leaves on the 24th at 02:30
describe('which dates can have the hours 24 to 29 behind them', () => {
	const read = (text, options) => {
		try {
			return new kk_date(text, options).format('YYYY-MM-DD HH:mm');
		} catch ({ message }) {
			return message;
		}
	};

	test.each(['2024-08-23 26:30', '2024.08.23 26:30', '23.08.2024 26:30', '23-08-2024 26:30', '2024:08:23 26:30:00'])('%s', (text) => {
		expect(read(text)).toBe('2024-08-24 02:30');
		expect(read(text.replace('26:30', '29:59'))).toBe('2024-08-24 05:59');
		expect(read(text.replace('26:30', '30:00'))).toBe('Invalid Date');
		expect(read(text, { strict: true })).toBe('Invalid Date');
		// (the end of a day)
		expect(read(text.replace('26:30', '24:00'), { strict: true })).toBe('2024-08-24 00:00');
	});

	test('all others are none with them', () => {
		const dates = [
			'2024/08/23 26:30',
			'08/23/2024 26:30',
			'23 August 2024 26:30',
			'August 23, 2024 26:30',
			'2024-08-23T26:30',
			'20240823T263000',
			'20240823263000',
			'23/Aug/2024:26:30:00',
			'23.08.2024, 26:30',
		];
		expect(dates.map((text) => [text, read(text)])).toEqual(dates.map((text) => [text, 'Invalid Date']));
		const usual = dates.map((text) => text.replace('26', '22'));
		expect(usual.map((text) => [text, read(text)])).toEqual(usual.map((text) => [text, '2024-08-23 22:30']));
	});
});

// (the API reference names the formats with a year of four digits and that of photos. A date as in "20240823 22:30" is none of them)
test('the hours 24 to 29 are the next day behind a year of two digits as well, but not behind eight digits', () => {
	const read = (text) => {
		try {
			return new kk_date(text).format('YYYY-MM-DD HH:mm:ss');
		} catch ({ message }) {
			return message;
		}
	};
	const short = ['23.08.24 26:30', '23-08-24 26:30', '23.08.24 26:30:15', '23-08-24 26:30:15'];
	expect(short.map(read)).toEqual(['2024-08-24 02:30:00', '2024-08-24 02:30:00', '2024-08-24 02:30:15', '2024-08-24 02:30:15']);
	const digits = ['20240823 22:30', '20240823 26:30', '20240823 22:30:15', '20240823 26:30:15'];
	expect(digits.map(read)).toEqual(['2024-08-23 22:30:00', 'Invalid Date', '2024-08-23 22:30:15', 'Invalid Date']);
});
