const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { format_types_regex } = require('../constants');
const { implementations } = require('./helpers/temporal');

const [[, Temporal]] = implementations;

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

beforeEach(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
});

// The constructor recognizes its own numeric templates and hands every other string to the engine's
// Date parser. Its fast paths read fields from fixed positions, so a character they forget to check
// would let junk through ('2024x01y15T10:00:00Z' was accepted from 5.0.0 to 5.1.1). The engine is
// the reference: whatever is not one of the templates below is valid exactly when `new Date(text)`
// is, and denotes the same instant. Seven things are kk-date's own (see no-silent-misreads.test.js): white
// space around a text does not count, a date without slashes is day first where the engine reads the
// month first (or invalid, when it is not one of the usual spellings: '11Z10.2023'), a year the text
// does not contain with four digits ('11-1Z-2023' is in 2001) is no date, neither is a year, with or
// without a month, that has a time or a zone behind it ('2023.10:11', '2023-1Z-11'), and a time has a number behind each
// colon ('12::3' is 12:00:03 for the engine, '12:-3' is 12:00 with an offset, '12:Z3' is 12:03 UTC), and its offset one in
// front ('12:1-:14'), and only one timezone ('Z12:13:14+03:00'). And ISO 8601 allows more than the format of the engine, an hour alone and offsets of hours
// ('2023-10-11T12-13:14', '2023-10-11T12:13-14'): there it is Temporal.
describe('numeric inputs outside the templates follow the engine', () => {
	const TEMPLATES = [
		'YYYY-MM-DD',
		'YYYY.MM.DD',
		'DD.MM.YYYY',
		'DD-MM-YYYY',
		'MM/DD/YYYY',
		'DD/MM/YYYY',
		'YYYY-DD-MM',
		'YYYY-MM',
		'YYYYMMDD',
		'YYYYMMDDHHmmss',
		'YYYY-MM-DD HH:mm:ss',
		'YYYY.MM.DD HH:mm:ss',
		'YYYY-MM-DD HH:mm',
		'YYYY.MM.DD HH:mm',
		'DD.MM.YYYY HH:mm:ss',
		'DD-MM-YYYY HH:mm:ss',
		'DD.MM.YYYY HH:mm',
		'DD-MM-YYYY HH:mm',
	];
	// (without a format, a year of four digits in them is one from 1700 to 2199: '0023-10-11' is for the engine)
	const isUsual = (year) => year === undefined || (+year >= 1700 && +year <= 2199);
	const isTemplate = (text) => TEMPLATES.some((template) => format_types_regex[template].test(text)) && isUsual(text.match(/\d{4}/)?.[0]);
	const SAMPLES = [
		'2023-10-11T12:13:14Z',
		'2023-10-11T12:13:14.156Z',
		'2023-10-11T12:13:14',
		'2023-10-11T12:13:14+03:00',
		'2023-10-11T12:13Z',
		'2023-10-11 12:13:14',
		'2023.10.11 12:13:14',
		'11.10.2023 12:13:14',
		'11-10-2023 12:13:14',
		'2023-10-11 12:13',
		'2023.10.11 12:13',
		'11.10.2023 12:13',
		'11-10-2023 12:13',
		'2023-10-11',
		'2023.10.11',
		'11.10.2023',
		'11-10-2023',
		'10/11/2023',
		'23/10/2023',
	];
	const CHARACTERS = '0139-./: xTZ'.split('');

	const DAY_FIRST = /^([^\d]*)(\d{1,2})[-. ]+(\d{1,2})[-. ]+(\d{4})(?!\d)(.*)$/;
	function engineText(text) {
		const [, before, day, month, year, rest] = DAY_FIRST.exec(text) ?? [];
		const real = day !== undefined && +month >= 1 && +month <= 12 && +day >= 1 && +day <= new Date(+year, +month, 0).getDate();
		return real ? `${before}${+month}/${+day}/${year}${rest}` : text;
	}

	const ISO_WITH_TIME = /^\d{4}-\d\d-\d\dT/;
	function temporalTime(text) {
		for (const read of [() => Temporal.Instant.from(text), () => Temporal.PlainDateTime.from(text).toZonedDateTime(SYSTEM_TIMEZONE)]) {
			try {
				return read().epochMilliseconds;
			} catch {
				// (no offset, or no date at all)
			}
		}
		return Number.NaN;
	}

	test.each(SAMPLES)('every one-character change of %s', (sample) => {
		const wrong = [];
		let engineOnly = 0;
		for (let i = 0; i < sample.length; i++) {
			for (const character of CHARACTERS) {
				const text = sample.slice(0, i) + character + sample.slice(i + 1);
				const trimmed = text.trim();
				if (isTemplate(trimmed)) {
					continue;
				}
				engineOnly++;
				// (an ES5 date-only string is UTC midnight for the engine and a local date for kk-date)
				const engine = new Date(/^\d{4}-\d\d-\d\d$/.test(trimmed) ? `${trimmed}T00:00:00` : engineText(trimmed));
				const years = [engine.getFullYear(), engine.getUTCFullYear()].map((year) => String(year).padStart(4, '0'));
				const madeUp = !years.some((year) => trimmed.includes(year));
				const [, first, second] = /^\D*(\d{1,2})\D+(\d{1,2})\D/.exec(engineText(trimmed)) ?? [];
				const monthFirst = first !== undefined && +first <= 12 && +second <= 12 && !engineText(trimmed).includes('/');
				// The numbers of the date: those in front of the first time or offset ("10:", "Z-"), and all of a start like ISO 8601
				const [iso] = /^(?:\d{4}(?:-\d\d){0,2})?/.exec(trimmed);
				const [rest] = trimmed.slice(iso.length).split(/\d+:|Z[-+]/);
				const lacksDay = /[:Z]/.test(trimmed) && (`${iso} ${rest}`.match(/\d+/g) ?? []).length < 3;
				const isOtherIso = Number.isNaN(engine.getTime()) && ISO_WITH_TIME.test(trimmed);
				const lacksNumber = /:(?! ?\d)|:\d+[-+]:/.test(trimmed);
				const hasTwoZones = /Z.*[-+]\d\d:/.test(trimmed);
				// ("12:13-14" is a range of times: no timezone is 14 hours behind UTC)
				const isRangeOfTimes = / \d\d:\d\d-1[3-9]$/.test(trimmed);
				// Three numbers with other signs between them than those of a date are none, nor with two different ones, unless the last number
				// is a year of four digits
				const [, , one, , other, last] = /^(\d+)(\D+)(\d+)(\D+)(\d+)(?![\d:])/.exec(trimmed) ?? [];
				const areOther = (first, second) => /[^\s./-]/.test(first + second) || first.length > 1 || second.length > 1;
				const hasOtherSigns = last !== undefined && (areOther(one.trim(), other.trim()) || (last.length !== 4 && one.trim() !== other.trim()));
				const isNone = madeUp || monthFirst || lacksDay || lacksNumber || hasTwoZones || isRangeOfTimes || hasOtherSigns;
				const own = isNone ? Number.NaN : engine.getTime();
				// (with a space in front of the offset, "12:13:14.15 Z", moment reads it, and Temporal does not)
				const expected = isOtherIso ? temporalTime(trimmed.replace(/ (?=(?:Z|[-+]\d\d:\d\d)$)/, '')) : own;
				let actual = Number.NaN;
				try {
					actual = new kk_date(text).getTime();
				} catch (error) {
					expect(error.message).toBe('Invalid Date');
				}
				if (!Object.is(actual, expected)) {
					wrong.push(`${text}: ${actual}, engine ${expected}`);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(engineOnly).toBeGreaterThan(92);
	});

	test('UTC strings are detected as ISO8601 whatever their precision', () => {
		for (const text of [
			'2024-01-15T10:00Z',
			'2024-01-15T10:00:00Z',
			'2024-01-15T10:00:00.5Z',
			'2024-01-15T10:00:00.123Z',
			'+002024-01-15T10:00:00Z',
		]) {
			expect(`${text} ${new kk_date(text).detected_format}`).toBe(`${text} ISO8601`);
			expect(new kk_date(text).getTime()).toBe(Date.parse(text));
		}
	});
});
