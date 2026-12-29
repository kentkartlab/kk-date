const { describe, test, expect } = require('@jest/globals');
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
const readAll = (rows) => rows.map(([text]) => [text, read(text)]);
const readStrict = (rows) => rows.map(([text]) => [text, read(text, { strict: true })]);
const YEAR = new Date().getUTCFullYear();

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
		];
		expect(readAll(rows)).toEqual(rows);
		expect(readStrict(rows)).toEqual(rows);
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
