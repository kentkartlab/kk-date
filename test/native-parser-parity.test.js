const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { format_types_regex } = require('../constants');
const { runInZone } = require('./helpers/run-in-zone');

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
// is, and denotes the same instant.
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
	const isTemplate = (text) => TEMPLATES.some((template) => format_types_regex[template].test(text));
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

	test.each(SAMPLES)('every one-character change of %s', (sample) => {
		const wrong = [];
		let engineOnly = 0;
		for (let i = 0; i < sample.length; i++) {
			for (const character of CHARACTERS) {
				const text = sample.slice(0, i) + character + sample.slice(i + 1);
				if (isTemplate(text)) {
					continue;
				}
				engineOnly++;
				// (an ES5 date-only string is UTC midnight for the engine and a local date for kk-date)
				const expected = new Date(/^\d{4}-\d\d-\d\d$/.test(text) ? `${text}T00:00:00` : text).getTime();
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
		expect(engineOnly).toBeGreaterThan(20);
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

// hasExplicitZone() decides whether a string is an absolute instant or is read in the global
// timezone, by following the engine's own token rules. Reference: the engine itself. A string that
// carries its zone parses to the same instant under two system timezones; one that does not moves by
// the difference of the two. (ES5 date-only forms are UTC for the engine, but a date for kk-date.)
describe('zone detection equals what the engine does', () => {
	const COUNT = 20000;
	const body = `
		const { hasExplicitZone } = require(${JSON.stringify(require.resolve('../functions'))});
		let seed = 20261222;
		const random = () => {
			seed = (seed + 0x6d2b79f5) | 0;
			let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
		const pick = (list) => list[Math.floor(random() * list.length)];
		const NUMBERS = ['0', '1', '01', '7', '12', '13', '15', '31', '32', '46', '58', '59', '60', '99', '123', '0530', '2024', '1999', '002024', '000000', '20240115'];
		const WORDS = ['Jan', 'January', 'sept', 'Mon', 'Monday', 'GMT', 'gmt', 'UTC', 'UT', 'Z', 'z', 'EST', 'pdt', 'CET', 'AM', 'pm', 'T', 'foo'];
		const SYMBOLS = ['-', '-', '+', ':', ':', '.', '/', ',', ' ', ' ', ' ', '\\t', '\\u00a0', '(', ')', '(x)'];
		const SHAPES = ['2024-01-15', '2024-01-15T10:30', '2024-01-15 10:30:15', '15 Jan 2024', 'Jan 15 2024 10:30', '1/15/2024', '2024', '+002024-01-15', '-000000-01-01', '10:30'];
		const out = [];
		for (let i = 0; i < ${COUNT}; i++) {
			let text = random() < 0.6 ? pick(SHAPES) : '';
			for (let k = Math.floor(random() * 6) + (text === '' ? 2 : 0); k > 0; k--) {
				text += pick(pick([NUMBERS, WORDS, SYMBOLS, SYMBOLS]));
			}
			out.push([text, Date.parse(text), hasExplicitZone(text)]);
		}
		return out;`;

	test(`${COUNT} generated strings`, () => {
		const utc = runInZone('UTC', body);
		const tokyo = runInZone('Asia/Tokyo', body);
		const wrong = [];
		let absolute = 0;
		let local = 0;
		utc.forEach(([text, instant, explicit], i) => {
			expect(tokyo[i][0]).toBe(text);
			// JSON turns NaN into null: strings the engine rejects have no zone to compare
			if (instant === null || tokyo[i][1] === null || /^([+-]\d{6}|\d{4})(-\d\d(-\d\d)?)?$/.test(text)) {
				return;
			}
			const isAbsolute = instant === tokyo[i][1];
			isAbsolute ? absolute++ : local++;
			if (explicit !== isAbsolute) {
				wrong.push(text);
			}
		});
		expect(wrong).toEqual([]);
		// both answers have to occur often, otherwise the comparison proves nothing
		expect(absolute).toBeGreaterThan(500);
		expect(local).toBeGreaterThan(500);
	});
});
