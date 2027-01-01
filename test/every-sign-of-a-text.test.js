const { describe, test, expect, beforeAll, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { comparisons } = require('./helpers/compare-with-model');

// Signs a text can have instead of those of ASCII, and signs that make it something else than a date: each of them in a text that is read, or
// refused, only because of it. What they are is said by Unicode (white space, marks of direction, the forms as wide as a character).

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const restore = (timezone) => kk_date.config({ timezone, locale: 'en', strict: false });
beforeAll(() => restore('UTC'));
afterAll(() => restore(SYSTEM_TIMEZONE));

const INVALID = 'Invalid Date';
/** '2024-08-23 10:30', or the message of the error */
function read(text, options) {
	try {
		return new kk_date(text, options).format('YYYY-MM-DD HH:mm');
	} catch ({ message }) {
		return message;
	}
}
const DAY = '2024-08-23 00:00';
const TIME = '2024-08-23 10:30';
const codeOf = (sign) => `U+${sign.codePointAt(0).toString(16).padStart(4, '0')}`;

/** Rows of [text, expected], with strict as well; the text of a message has the codes of what cannot be seen */
function expectRows(rows) {
	const checks = comparisons();
	for (const [text, expected] of rows) {
		const shown = text.replace(/[^ -~]/gu, (sign) => `<${codeOf(sign)}>`);
		checks.same(shown, read(text), expected);
		checks.same(`${shown} (strict)`, read(text, { strict: true }), expected);
	}
	expect(checks.wrong).toEqual([]);
	expect(checks.count).toBe(rows.length * 2);
	expect(rows.length).toBeGreaterThan(0);
}
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i));

describe('signs nobody sees', () => {
	// the marks of direction, their ends and the isolates of the Unicode Bidirectional Algorithm, the soft hyphen, the space of no width and the
	// word joiner
	const MARKS = ['\u00ad', '\u061c', '\u200b', '\u200e', '\u200f', ...range(0x202a, 0x202e), '\u2060', ...range(0x2066, 0x2069)];
	const PLACES = [
		(mark) => [`${mark}2024-08-23`, DAY],
		(mark) => [`2024-08-23T10:30${mark}`, TIME],
		(mark) => [`23.${mark}08.${mark}2024 ${mark}${mark}10:30`, TIME],
		(mark) => [`20${mark}24-08-23 10:30`, TIME],
		(mark) => [`23 Au${mark}gust 2024 10:30`, TIME],
		(mark) => [`${mark}23${mark} ${mark}August${mark} ${mark}2024${mark}`, DAY],
	];

	test('are skipped wherever they are', () => {
		expect(MARKS.length).toBe(15);
		expectRows(MARKS.flatMap((mark) => PLACES.map((write) => write(mark))));
	});

	test('but not between numbers and slashes, where the day can be in front in a language written from right to left', () => {
		expectRows(MARKS.map((mark) => [`03${mark}/01${mark}/2026`, INVALID]));
		expectRows(MARKS.map((mark) => [`${mark}08/23/2024${mark}`, DAY]));
	});

	test('their neighbours in Unicode are not', () => {
		const OTHERS = ['\u061b', '\u061d', '\u2010', '\u202f', '\u205f', '\u2061', '\u2064', '\u206a'];
		expectRows(OTHERS.map((mark) => [`20${mark}24-08-23`, INVALID]));
	});
});

describe('white space', () => {
	// WhiteSpace and LineTerminator of ECMAScript
	const SPACES = [
		' ',
		'\t',
		'\n',
		'\v',
		'\f',
		'\r',
		'\u00a0',
		'\u1680',
		...range(0x2000, 0x200a),
		'\u2028',
		'\u2029',
		'\u202f',
		'\u205f',
		'\u3000',
		'\ufeff',
	];

	test('every kind of it separates the parts of a text, and can be around it', () => {
		expect(SPACES.length).toBe(25);
		// (what the engine calls white space is the same)
		expect(SPACES.filter((space) => space.trim() !== '')).toEqual([]);
		expectRows(
			SPACES.flatMap((space) => [
				[`23${space}August${space}2024`, DAY],
				[`2024-08-23${space}10:30`, TIME],
				[`23.08.2024${space}${space}10:30${space}UTC`, TIME],
				[`${space}2024-08-23${space}`, DAY],
				[`${space}${space}23 August 2024 10:30${space}`, TIME],
				[`2024-08-23T10:30${space}Z`, TIME],
			]),
		);
	});

	test('a number with one inside of it is two numbers', () => {
		expectRows(SPACES.flatMap((space) => [`20${space}24-08-23`, `2024-08-2${space}3`].map((text) => [text, INVALID])));
	});
});

describe('signs that look like those of ASCII', () => {
	test('the forms of Chinese and Japanese keyboards, as wide as a character', () => {
		const wide = (text) => [...text].map((sign) => (sign > ' ' && sign <= '~' ? String.fromCharCode(sign.charCodeAt(0) + 0xfee0) : sign)).join('');
		const TEXTS = [
			['2024-08-23T10:30:00Z', TIME],
			['2024-08-23 10:30:00.123', TIME],
			['08/23/2024 10:30 AM', TIME],
			['23.08.2024, 10:30', TIME],
			['Friday, 23 August 2024 (x)', DAY],
			['[2024-08-23 10:30:00]', TIME],
			['"2024-08-23 10:30"', TIME],
			["'2024-08-23 10:30'", TIME],
			['2024-08-23 13:30 +0300', TIME],
			['23 AUG 2024 10:30:00,5', TIME],
			['20240823T103000Z', TIME],
			['2024-W34-5', DAY],
		];
		expectRows(
			TEXTS.flatMap(([text, expected]) => [
				[text, expected],
				[wide(text), expected],
			]),
		);
		expect(wide('!~')).toBe('！～'); // the first and the last one
	});

	test('quotation marks, all of the same kind or an opening and a closing one', () => {
		const PAIRS = ['""', "''", '“”', '„“', '„”', '””', '‟”', '«»', '»«'];
		expectRows(
			PAIRS.flatMap(([open, close]) => [
				[`${open}2024-08-23 10:30:00${close}`, TIME],
				[`${open}23.08.2024 10:30${close}`, TIME],
			]),
		);
	});

	test('an apostrophe in front of the two digits of a year, also between quotation marks', () => {
		const MARKS = ["'", '\u2018', '\u2019'];
		const [MONTH, FIRST] = ['2024-08-01 00:00', '2024-08-23 00:00'];
		expectRows(
			MARKS.flatMap((mark) => [
				[`Aug ${mark}24`, MONTH],
				[`Ağu ${mark}24`, MONTH],
				[`Ağu${mark}24`, MONTH],
				[`Ağustos ${mark}24`, MONTH],
				[`23 Ağustos ${mark}24`, FIRST],
				[`23. Aug. ${mark}24`, FIRST],
				[`"Ağu ${mark}24"`, MONTH],
				[`"23 Ağustos ${mark}24"`, FIRST],
				[`'Ağu ${mark}24'`, MONTH],
				[`Ağu ${mark}24"`, INVALID],
				[`Ağu ${mark}245`, INVALID],
				[`Ağu ${mark}2`, INVALID],
			]),
		);
	});

	test('quotation marks and brackets are around the whole text, once', () => {
		expectRows([
			['[23.08.2024 10:30]', TIME],
			['[23/Aug/2024:10:30:00 +0000]', TIME],
			["'23 Ağustos 2024 10:30'", TIME],
			['[2024-08-23 10:30', INVALID],
			['2024-08-23 10:30]', INVALID],
			['[[2024-08-23 10:30]]', INVALID],
			['["2024-08-23 10:30"]', TIME], // (a list of JSON)
			['[2024-08-23 10:30] [x]', INVALID],
			['"10:30"', INVALID],
		]);
	});

	test('hyphens and the minus sign between numbers and in front of a name', () => {
		const HYPHENS = ['-', '\u2010', '\u2011'];
		expectRows([
			...[...HYPHENS, '\u2212'].flatMap((sign) => [
				[`2024${sign}08${sign}23`, DAY],
				[`23${sign}08${sign}2024 10:30`, TIME],
				[`2024-08-23T10:30:00${sign}00:00`, TIME],
			]),
			...HYPHENS.map((sign) => [`23${sign}Aug${sign}2024`, DAY]),
			// dashes are those of a range
			...['\u2012', '\u2013', '\u2014'].map((sign) => [`2024${sign}08${sign}23`, INVALID]),
		]);
	});

	test('the units of Chinese, Japanese and Korean with a space in front of them', () => {
		expectRows([
			['2024 年 8 月 23 日', DAY],
			['2024年 8月 23 日', DAY],
			['2024年8 月23日', DAY],
			['2024 年8月23日', DAY],
			['2024 년 8 월 23 일', DAY],
			['2024년 8월 23 일', DAY],
			['2024년 8 월 23일', DAY],
			['2024 년 8월 23일', DAY],
			['2024 号 8 月 23 日', INVALID],
		]);
	});
});

test('every sign of ASCII between two tokens of a template is that sign, and no pattern', () => {
	const SIGNS = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).filter((sign) => /[^\w[\]]/.test(sign));
	expect(SIGNS.join('')).toBe(' !"#$%&\'()*+,-./:;<=>?@\\^`{|}~');
	const wrong = [];
	for (const [i, sign] of SIGNS.entries()) {
		const other = SIGNS[(i + 1) % SIGNS.length];
		for (const template of [`YYYY${sign}MM`, `YYYY[${sign}]MM`, `HH[x${sign}]mm`, `[${sign}${sign}]YYYY`]) {
			const text = new kk_date('2024-08-23 10:30').format(template);
			const written = template.replace(/[[\]]/g, '').replace('YYYY', '2024').replace('MM', '08').replace('HH', '10').replace('mm', '30');
			for (const strict of [false, true]) {
				const answers = [text === written, kk_date.isValid(written, template, strict)];
				// another sign, none, and twice
				const others = [written.replace(sign, () => other), written.replace(sign, ''), written.replace(sign, () => sign + sign)];
				answers.push(...others.map((mistake) => !kk_date.isValid(mistake, template, strict)));
				if (answers.includes(false)) {
					wrong.push(`${template} ${strict}: ${answers}`);
				}
			}
		}
	}
	expect(wrong).toEqual([]);
});

test('an object with a Date is a calendar date when its text is one, and an instant when the text has a sign of a program', () => {
	// midnight of 23 August in Istanbul, as the timezone of a computer makes it of a date
	const instant = Date.UTC(2024, 7, 22, 21);
	const readObject = (text) => new kk_date({ toString: () => text, toDate: () => new Date(instant) }).toISOString();
	const DATES = ['2024-08-23', '23 August 2024', '2024-08-23 00:00', 'date 2024-08-23'];
	expect(DATES.map(readObject)).toEqual(DATES.map(() => '2024-08-23T00:00:00.000Z'));
	const SIGNS = [
		'[2024-08-23]',
		'date=2024-08-23',
		'Date(2024-08-23)',
		'{date: 2024-08-23}',
		'2024-08-23 [x]',
		'2024-08-23 = x',
		'2024-08-23 (x)',
		'2024-08-23 {x}',
	];
	expect(SIGNS.map(readObject)).toEqual(SIGNS.map(() => new Date(instant).toISOString()));
});
