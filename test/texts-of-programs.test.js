const { describe, test, expect, beforeEach, afterEach } = require('@jest/globals');
const kk_date = require('../index');

// Texts that other programs write or read, with the meaning they have there: the tests of other libraries, the grammar of
// a standard. In a text without a timezone, that of the test is UTC.
const read = (text, options) => {
	try {
		return new kk_date(text, { timezone: 'UTC', ...options }).toISOString();
	} catch (error) {
		return error.message;
	}
};
const readAll = (rows, options) => rows.map(([text]) => [text, read(text, options)]);
const readStrict = (rows, options) => rows.map(([text]) => [text, read(text, { strict: true, ...options })]);
const YEAR = 2026;
beforeEach(() => jest.useFakeTimers({ now: Date.UTC(YEAR, 5, 15, 12) }));
afterEach(() => {
	jest.useRealTimers();
	kk_date.config({ locale: 'en' });
});

describe('a comma behind the seconds', () => {
	// dateparser (Python) reads the first one as 2021. The year is that of today when a text has none.
	const YEARS = [
		'Tue Jan 5 10:00:00,2021',
		'23 Aug 10:30:00,2024',
		'23 Ağustos 10:30:00,2024',
		'August 23, 10:30:00,2024',
		'Aug 23 10:30:00,1999 GMT',
	];

	test('is no decimal point when the year follows, which the text does not have elsewhere', () => {
		expect(YEARS.map((text) => read(text))).toEqual(YEARS.map(() => 'Invalid Date'));
		expect(YEARS.map((text) => read(text, { strict: true }))).toEqual(YEARS.map(() => 'Invalid Date'));
	});

	test('is one in every other text', () => {
		const rows = [
			['23 Aug 2024 10:30:00,123', '2024-08-23T10:30:00.123Z'],
			['23 Aug 10:30:00,123', `${YEAR}-08-23T10:30:00.123Z`],
			['23 Aug 10:30:00,123456', `${YEAR}-08-23T10:30:00.123Z`],
			// four digits, as a program that writes ten thousandths of a second does: one in fifty looks like a year
			['23 Aug 2024 10:30:00,2024', '2024-08-23T10:30:00.202Z'],
			['23.08.2024 10:30:00,1987', '2024-08-23T10:30:00.198Z'],
			['23 Aug 10:30:00,1234', `${YEAR}-08-23T10:30:00.123Z`],
			['23 Aug 10:30:00,20245', `${YEAR}-08-23T10:30:00.202Z`],
			['2024-08-23 10:30:00,2024', '2024-08-23T10:30:00.202Z'],
			// the name of a timezone or a part of the day behind it, as next to a T or a slash
			['2024-08-23 10:30:00,123 UTC', '2024-08-23T10:30:00.123Z'],
			['2024-08-23 10:30:00,123 GMT', '2024-08-23T10:30:00.123Z'],
			['2024-08-23 10:30:00,123 (UTC)', '2024-08-23T10:30:00.123Z'],
			['2024-08-23 10:30:00,123 EST', '2024-08-23T15:30:00.123Z'],
			['2024-08-23 2:30:00,123 pm', '2024-08-23T14:30:00.123Z'],
			['2024-08-23T10:30:00,123 UTC', '2024-08-23T10:30:00.123Z'],
			['2024/08/23 10:30:00,123 UTC', '2024-08-23T10:30:00.123Z'],
		];
		expect(readAll(rows)).toEqual(rows);
		expect(readStrict(rows)).toEqual(rows);
	});

	// (like in every notation of ISO 8601)
	test('but does not make a day that does not exist another one', () => {
		const texts = ['2024-02-30 10:30:00,123', '2024-02-30 10:30:00,123 UTC', '2024-02-30 2:30:00,123 pm', '2024-13-01 10:30:00,123 UTC'];
		expect(texts.map((text) => read(text))).toEqual(texts.map(() => 'Invalid Date'));
	});
});

describe('a sign in front of a year', () => {
	// java.time.LocalDate, SQLite and js-joda write years before the year 0 like that, and so does format('YYYY-MM-DD')
	test('is that of the year: a date before Christ is not one of our time', () => {
		const texts = [
			'-2020-01-01',
			'-2020-01-01 10:00',
			'-0044-03-15',
			'-2020/01/01',
			'-1999.05.02',
			'-2007-06-28',
			'-4713-11-24 12:00:00',
			'-44-03-15',
			// what format('DD.MM.YYYY') and java.time print
			'01.01.-2020',
			'23-05--2020',
			'JAN--1999',
			'jan.31.-1999',
		];
		expect(texts.map((text) => read(text))).toEqual(texts.map(() => 'Invalid Date'));
		const printed = new kk_date(new Date('-002020-01-01T00:00:00Z')).tz('UTC').format('YYYY-MM-DD');
		expect([printed, read(printed)]).toEqual(['-2020-01-01', 'Invalid Date']);
		expect(read('-002020-01-01')).toBe('-002020-01-01T00:00:00.000Z');
	});

	test('elsewhere it stands for nothing', () => {
		const rows = [
			['- 2020-01-01', '2020-01-01T00:00:00.000Z'],
			['-01-02-2020', '2020-02-01T00:00:00.000Z'],
			['-23.08.2024', '2024-08-23T00:00:00.000Z'],
			['-23 Aug 2024', '2024-08-23T00:00:00.000Z'],
			['+2020-01-01', '2020-01-01T00:00:00.000Z'],
			['23-08-2024', '2024-08-23T00:00:00.000Z'],
			['23 - 08 - 2024', '2024-08-23T00:00:00.000Z'],
			['23.8-2024', '2024-08-23T00:00:00.000Z'],
			['Aug-23-2024', '2024-08-23T00:00:00.000Z'],
		];
		expect(readAll(rows)).toEqual(rows);
	});

	// The amount in a table, not the year 150,000
	test('six digits with a sign alone are no year, like six digits without one', () => {
		for (const text of ['-150000', '+150000', '150000', '+002024', '-000044', ' -150000 ']) {
			expect(`${text}: ${read(text)}`).toBe(`${text}: Invalid Date`);
		}
		expect(read('-150000-01')).toBe('-150000-01-01T00:00:00.000Z');
		expect(read('+150000-01-01')).toBe('+150000-01-01T00:00:00.000Z');
	});
});

describe('ISO 8601 with a space', () => {
	// moment ("2011-10-08T18:04:20 Z"), date-fns-tz ("2014-10-25T13:46:20 UTC"), dateutil, HTTP::Date of Perl;
	// "yyyy-MM-dd'T'HH:mm:ss z" in Java
	test('in front of the timezone, behind a time with a T', () => {
		const rows = [
			['2024-08-23T10:30:00 Z', '2024-08-23T10:30:00.000Z'],
			['2024-08-23T10:30:00 UTC', '2024-08-23T10:30:00.000Z'],
			['2024-08-23T10:30 GMT', '2024-08-23T10:30:00.000Z'],
			['2024-08-23T10:30:00 +03:00', '2024-08-23T07:30:00.000Z'],
			['2024-08-23T10:30:00 -0330', '2024-08-23T14:00:00.000Z'],
			['2024-08-23T10:30:00.123 UTC', '2024-08-23T10:30:00.123Z'],
			['2024-08-23T10:30:00,123 +0200', '2024-08-23T08:30:00.123Z'],
			['2024-08-23T10:30:00 EST', '2024-08-23T15:30:00.000Z'],
			['2024-08-23T10:30:00 (UTC)', '2024-08-23T10:30:00.000Z'],
			['2024-08-23T10:30:00 GMT+3', '2024-08-23T07:30:00.000Z'],
		];
		expect(readAll(rows)).toEqual(rows);
		expect(readStrict(rows)).toEqual(rows);
	});

	test('nothing else may follow', () => {
		const texts = [
			'2024-08-23T10:30:00 CEST', // (nor behind a space instead of the T)
			'2024-08-23T10:30:00 foo',
			'2024-08-23T10:30:00 11:30',
			'2024-08-23T10:30:00 2024-08-24T10:30:00',
			'2024-08-23T10:30:00 +15:00 UTC',
			'2024-02-30T10:30:00 foo',
			'2024-13-23T10:30:00 UTC',
		];
		expect(texts.map((text) => read(text))).toEqual(texts.map(() => 'Invalid Date'));
	});

	test('a date without separators takes an hour of one digit, like every other date', () => {
		const rows = [
			['20240823 9:30', '2024-08-23T09:30:00.000Z'],
			['20240823 9:30:15', '2024-08-23T09:30:15.000Z'],
			['20240823 09:30', '2024-08-23T09:30:00.000Z'],
		];
		expect(readAll(rows)).toEqual(rows);
		for (const text of ['12345678 9:30', '20241323 9:30', '20240823 930', '2024082 9:30']) {
			expect(`${text}: ${read(text)}`).toBe(`${text}: Invalid Date`);
		}
	});
});

describe('GeneralizedTime', () => {
	// RFC 4517, section 3.3.13, whose example is "199412161032Z"
	test('without seconds', () => {
		const rows = [
			['199412161032Z', '1994-12-16T10:32:00.000Z'],
			['19941216103215Z', '1994-12-16T10:32:15.000Z'],
			['19941216103215.5Z', '1994-12-16T10:32:15.500Z'],
			['19941216053215-0500', '1994-12-16T10:32:15.000Z'],
		];
		expect(readAll(rows)).toEqual(rows);
		expect(readStrict(rows)).toEqual(rows);
	});

	// UTCTime, the other time of certificates, has as many digits: YYMMDDHHMMSSZ (RFC 5280). "240812101530Z" is 12 August 2024, not the year 2408
	test('a UTCTime is no time in another century', () => {
		const wrong = [];
		for (let i = 0; i < 4000; i++) {
			const date = new Date(Date.UTC(1950, 0, 1) + i * 789123457);
			const text = `${date
				.toISOString()
				.replace(/[-:T]|\.\d+/g, '')
				.slice(2)}`;
			const result = read(text);
			if (result !== 'Invalid Date' || read(text, { strict: true }) !== 'Invalid Date') {
				wrong.push([text, result]);
			}
		}
		expect(wrong).toEqual([]);
		// those of a certificate of this program: openssl req -x509 -not_before 20240812101530Z -not_after 20250903121500Z
		expect([read('240812101530Z'), read('250903121500Z'), read('200812101530Z')]).toEqual(['Invalid Date', 'Invalid Date', 'Invalid Date']);
		expect([read('20240812101530Z'), read('202408231030Z')]).toEqual(['2024-08-12T10:15:30.000Z', '2024-08-23T10:30:00.000Z']);
	});

	// The type DT of DICOM ("YYYYMMDDHHMMSS.FFFFFF&ZZXX"), TS of HL7, and SELECT NOW(6) + 0 of MySQL
	test('with a fraction, but without a timezone', () => {
		const rows = [
			['20240823103000.123456', '2024-08-23T07:30:00.123Z'],
			['20240823103000.5', '2024-08-23T07:30:00.500Z'],
			['20240823103000.1234+0200', '2024-08-23T08:30:00.123Z'],
			['20240823103000', '2024-08-23T07:30:00.000Z'],
		];
		expect(readAll(rows, { timezone: 'Europe/Istanbul' })).toEqual(rows);
		expect(readStrict(rows, { timezone: 'Europe/Istanbul' })).toEqual(rows);
		for (const text of ['20240231103000.5', '20240823256000.5', '20240823103000.', '2024082310300.5', '202408231030.5', '20240823.5']) {
			expect(`${text}: ${read(text)}`).toBe(`${text}: Invalid Date`);
		}
	});

	test('fewer digits with a hyphen are rather two numbers: an order of that day', () => {
		for (const text of [
			'202408231030-0012',
			'2024082310-0300',
			'199413161032Z',
			'199412162532Z',
			'1994121Z',
			'19941216Z',
			'199412161Z',
			'19941216103Z',
		]) {
			expect(`${text}: ${read(text)}`).toBe(`${text}: Invalid Date`);
		}
	});
});

describe('time.Time of Go', () => {
	// What String() prints for 2024-08-23T07:30:45Z in some timezones (Go 1.26)
	const TEXTS = [
		'2024-08-23 09:30:45 +0200 CEST',
		'2024-08-23 13:00:45 +0530 IST', // India
		'2024-08-23 08:30:45 +0100 IST', // Ireland
		'2024-08-23 15:30:45 +0800 CST', // China, not Chicago
		'2024-08-23 17:30:45 +1000 AEST',
		'2024-08-23 17:30:45 +1000 ChST',
		'2024-08-23 19:30:45 +1200 NZST',
		'2024-08-23 05:00:45 -0230 NDT',
		'2024-08-23 08:30:45 +0100 BST',
		'2024-08-23 08:30:45 +0100 WAT',
		'2024-08-23 08:30:45 +0100 WEST',
		'2024-08-23 10:30:45 +0300 EAT',
		'2024-08-23 14:30:45 +0700 WIB',
		'2024-08-23 03:30:45 -0400 EDT',
		'2024-08-23 10:30:45 +0300 +03',
		'2024-08-23 04:30:45 -0300 -03',
		'2024-08-23 07:30:45 +0000 UTC',
	];
	const INSTANT = '2024-08-23T07:30:45.000Z';

	test('the abbreviation behind the offset is that of a timezone with this offset', () => {
		expect(TEXTS.map((text) => [text, read(text)])).toEqual(TEXTS.map((text) => [text, INSTANT]));
		expect(TEXTS.map((text) => [text, read(text, { strict: true })])).toEqual(TEXTS.map((text) => [text, INSTANT]));
	});

	test('time.Now() also prints its monotonic clock', () => {
		const rows = [
			['2026-12-29 22:31:45.691081 +0300 +03 m=+0.005636293', '2026-12-29T19:31:45.691Z'],
			['2026-12-29 20:31:45.691081123 +0100 CET m=+12.000000001', '2026-12-29T19:31:45.691Z'],
			['2026-12-29 19:31:45 +0000 UTC m=-0.000012345', '2026-12-29T19:31:45.000Z'],
		];
		expect(readAll(rows)).toEqual(rows);
	});

	test('another abbreviation contradicts the offset, or is none', () => {
		for (const text of [
			'2024-08-23 09:30:45 +0200 CET',
			'2024-08-23 09:30:45 +0300 CEST',
			'2024-08-23 15:30:45 +0900 CST',
			'2024-08-23 13:00:45 +0400 IST',
			'2024-08-23 10:30:45 +0300 UTC',
			'2024-08-23 10:30:45 +0300 ABC',
			'2024-08-23 09:30:45 CEST',
			'2024-08-23 10:30:45 +0300 +04',
			'2024-08-23 10:30:45 +0300 +03 m=x',
			'2024-08-23 10:30:45 m=+0.005636293 foo',
		]) {
			expect(`${text}: ${read(text)}`).toBe(`${text}: Invalid Date`);
		}
	});
});

describe('the year behind the time', () => {
	// "date +%c" of macOS, strftime("%c") in C, Python and Perl, and "date" of Linux in German
	test('in every language, as in English', () => {
		const rows = [
			['Fri Aug 23 07:30:45 2024', '2024-08-23T07:30:45.000Z'],
			['Fr 23 Aug 07:30:45 2024', '2024-08-23T07:30:45.000Z'],
			['Di 12 Mär 07:30:45 2024', '2024-03-12T07:30:45.000Z'],
			['Cum 23 Ağu 07:30:45 2024', '2024-08-23T07:30:45.000Z'],
			['Sal 12 Mar 07:30:45 2024', '2024-03-12T07:30:45.000Z'],
			['Fr 23. Aug 07:30:45 UTC 2024', '2024-08-23T07:30:45.000Z'],
			['Di 12. Mär 07:30:45 UTC 2024', '2024-03-12T07:30:45.000Z'],
			['12 Mart 07:30 2024', '2024-03-12T07:30:00.000Z'],
			['12 février 07:30:45 GMT+3 2024', '2024-02-12T04:30:45.000Z'],
		];
		expect(readAll(rows)).toEqual(rows);
		expect(readStrict(rows)).toEqual(rows);
	});

	// (the date in front of the time is looked at first, and is in the present year: 12 March 2026 is no Tuesday)
	test('strict, in the global language as well', () => {
		for (const [locale, text, wrong] of [
			['de', 'Di 12 Mär 07:30:45 2024', 'Mo 12 Mär 07:30:45 2024'],
			['de', 'Di 12. Mär 07:30:45 UTC 2024', 'Do 12. Mär 07:30:45 UTC 2024'],
			['tr', 'Sal 12 Mar 07:30:45 2024', 'Per 12 Mar 07:30:45 2024'],
		]) {
			kk_date.config({ locale });
			expect([text, read(text, { strict: true })]).toEqual([text, '2024-03-12T07:30:45.000Z']);
			expect([wrong, read(wrong, { strict: true })]).toEqual([wrong, 'Invalid Date']);
		}
	});

	test('with a weekday that is not that of the date, only without strict', () => {
		expect(read('Mo 12 Mär 07:30:45 2024')).toBe('2024-03-12T07:30:45.000Z');
		expect(read('Mo 12 Mär 07:30:45 2024', { strict: true })).toBe('Invalid Date');
	});

	test('nothing else that looks like it', () => {
		for (const text of [
			'12 Mär 2023 07:30:45 2024',
			'12 foo 07:30:45 2024',
			'32 Mär 07:30:45 2024',
			'12 Mär 07:30:45 24',
			'12 Mär 07:30:45 20245',
			'12 Mär 07:30:45 CEST 2024',
			'12 07:30:45 2024',
			'Raum 12 Mär 07:30:45 2024',
			'12 Mär 07:30 08:30 2024',
		]) {
			expect(`${text}: ${read(text)}`).toBe(`${text}: Invalid Date`);
		}
	});
});

test('an hour of one digit in front of a fraction or an offset with seconds', () => {
	// OffsetDateTime of the crate "time" of Rust: "[hour padding:none]" and always the seconds of the offset
	const rows = [
		['2024-08-23 7:30:45.5 +00:00:00', '2024-08-23T07:30:45.500Z'],
		['2024-08-23 9:30:45.123456789 +02:00:00', '2024-08-23T07:30:45.123Z'],
		['2024-08-23 10:30:45.5 +03:00:00', '2024-08-23T07:30:45.500Z'],
		['1850-08-23 9:26:37.5 +01:55:52', '1850-08-23T07:30:45.500Z'],
		['2024-08-23 9:30', '2024-08-23T09:30:00.000Z'],
	];
	expect(readAll(rows)).toEqual(rows);
	for (const text of ['2024-08-23 7:30:45 foo', '2024-08-23 7:30:45.5 +00:00:60', '2024-13-23 7:30:45 +00:00:00', '2024-08-23 7:3:45 +00:00:00']) {
		expect(`${text}: ${read(text)}`).toBe(`${text}: Invalid Date`);
	}
});
