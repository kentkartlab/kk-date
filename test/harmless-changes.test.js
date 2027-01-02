const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');

// What people and programs do to a date on its way changes nothing about it: other spaces, capitals, accents as characters of their own, a comma of a
// list, quotation marks of a file, marks of direction. A changed text is the same instant, and where that is not promised, the same or invalid. The
// instants are written next to the texts, and each change is made alone and together with every other one.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'tr' });
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const read = (text, options) => {
	try {
		return new kk_date(text, options).toISOString();
	} catch (error) {
		return error.message;
	}
};

const DAY = '2024-08-23T00:00:00.000Z';
const TIME = '2024-08-23T10:30:00.000Z';
const TEXTS = [
	['2024-08-23', DAY],
	['23.08.2024', DAY],
	['23-08-2024', DAY],
	['23.8.24', DAY],
	['8/23/2024', DAY],
	['2024/08/23', DAY],
	['20240823', DAY],
	['23 August 2024', DAY],
	['August 23, 2024', DAY],
	['Fri, 23 Aug 2024', DAY],
	['23-Aug-2024', DAY],
	['23 Ağustos 2024', DAY],
	['23 Ağustos 2024 Cuma', DAY],
	['23 Ağustos 2024 (Cuma)', DAY],
	['23.08.2024 Cuma', DAY],
	['2024-Ağu-23', DAY],
	['23 août 2024', DAY],
	['23 de agosto de 2024', DAY],
	['23 августа 2024 г.', DAY],
	['2024년 8월 23일', DAY],
	['2024-08-23 10:30', TIME],
	['2024-08-23 10:30:00', TIME],
	['2024-08-23T10:30:00', TIME],
	['2024-08-23T10:30:00Z', TIME],
	['2024-08-23T10:30:00.000Z', TIME],
	['2024-08-23T10:30:00 UTC', TIME],
	['2024-08-23T13:30:00+03:00', TIME],
	['2024-08-23 13:30 +03:00', TIME],
	['2024-08-23 10:30 (UTC)', TIME],
	['20240823T103000Z', TIME],
	['20240823 10:30 UTC', TIME],
	['23.08.2024 10:30', TIME],
	['23.08.24 10:30', TIME],
	['8/23/2024 10:30 AM', TIME],
	['23 August 2024 10:30', TIME],
	['August 23, 2024 10:30 AM', TIME],
	['23 Ağustos 2024 10:30', TIME],
	['Cuma, 23 Ağustos 2024 10:30', TIME],
	['10:30, 23 Ağustos 2024', TIME],
	['10:30 2024-08-23', TIME],
	['2024-08-23 Fri 10:30', TIME],
	['Fri, 23 Aug 2024 10:30:00 GMT', TIME],
	['Fri Aug 23 2024 13:30:00 GMT+0300 (GMT+03:00)', TIME],
	['23/Aug/2024:13:30:00 +0300', TIME],
	['2024-08-23 10:30:00 +0000 UTC', TIME],
];

const inFullWidth = (text) => text.replace(/[!-~]/g, (sign) => String.fromCharCode(sign.charCodeAt(0) + 0xfee0));

// The documents promise these for every text
const ALWAYS = {
	'spaces around it': (text) => `  ${text} `,
	'line feeds and tabs around it': (text) => `\n\t${text}\r\n`,
	tabs: (text) => text.replace(/ /g, '\t'),
	'no-break spaces': (text) => text.replace(/ /g, '\u00a0'),
	'narrow no-break spaces': (text) => text.replace(/ /g, '\u202f'),
	'full-width spaces': (text) => text.replace(/ /g, '\u3000'),
	'two spaces': (text) => text.replace(/ /g, '  '),
	'accents of their own': (text) => text.normalize('NFD'),
	capitals: (text) => text.toUpperCase(),
	'a NUL at the end': (text) => `${text}\0`,
	'marks of direction around it': (text) => `\u202a${text}\u202c`,
	'a byte order mark': (text) => `\ufeff${text}`,
};
// And these for most: the same, or invalid
const SOMETIMES = {
	'small letters': (text) => text.toLowerCase(),
	'a comma': (text) => `${text},`,
	'a period': (text) => `${text}.`,
	'a semicolon': (text) => `${text};`,
	'an exclamation mark': (text) => `${text}!`,
	'quotation marks': (text) => `"${text}"`,
	'curly quotation marks': (text) => `“${text}”`,
	apostrophes: (text) => `'${text}'`,
	brackets: (text) => `[${text}]`,
	parentheses: (text) => `(${text})`,
	'a remark': (text) => `${text} (note)`,
	'a remark in front': (text) => `(note) ${text}`,
	'a label': (text) => `Due: ${text}`,
	'a bullet': (text) => `- ${text}`,
	'full-width signs': inFullWidth,
	'marks of direction in it': (text) => text.replace(/([./ -])/g, '\u200f$1'),
	'typographic hyphens': (text) => text.replace(/-/g, '\u2011'),
	'en dashes': (text) => text.replace(/-/g, '\u2013'),
	'minus signs': (text) => text.replace(/-/g, '\u2212'),
	'no commas': (text) => text.replace(/,/g, ''),
	'another i': (text) => text.replace(/i/g, 'ı').replace(/I/g, 'İ'),
};

/**
 * @returns {string[]} the texts that are read as another instant; those that are not read at all, too, for a change that has to be read
 */
function changed(texts, name, change, isPromised) {
	return texts.flatMap(([text, expected]) =>
		[false, true].flatMap((strict) => {
			const result = read(change(text), { strict });
			const isRight = result === expected || (!isPromised && result === 'Invalid Date');
			return isRight ? [] : [`${name}, ${JSON.stringify(change(text))}, strict ${strict}: ${result}`];
		}),
	);
}

test('the texts themselves', () => {
	expect(changed(TEXTS, 'nothing', (text) => text, true)).toEqual([]);
});

describe('a change that means nothing', () => {
	test.each(Object.entries(ALWAYS))('%s', (name, change) => {
		expect(changed(TEXTS, name, change, true)).toEqual([]);
	});

	test.each(Object.entries(SOMETIMES))('%s: the same, or no date', (name, change) => {
		expect(changed(TEXTS, name, change, false)).toEqual([]);
	});

	test('which texts do not take some of them', () => {
		const names = ['a comma', 'a remark', 'quotation marks', 'brackets', 'small letters'];
		const refusedWith = (name) => TEXTS.filter(([text]) => read(SOMETIMES[name](text)) === 'Invalid Date').map(([text]) => text);
		expect(Object.fromEntries(names.map((name) => [name, refusedWith(name)]))).toEqual({
			'a comma': [],
			// ISO 8601 and eight digits have nothing behind them
			'a remark': [
				...['20240823', '2024-08-23T10:30:00', '2024-08-23T10:30:00Z', '2024-08-23T10:30:00.000Z', '2024-08-23T10:30:00 UTC'],
				...['2024-08-23T13:30:00+03:00', '20240823T103000Z'],
			],
			// (only left out around a date with four digits of the year)
			'quotation marks': ['23.08.24 10:30'],
			brackets: ['23.8.24', '23.08.24 10:30'],
			'small letters': ['2024-08-23T10:30:00 UTC'],
		});
	});

	test('two of them at once', () => {
		const all = { ...ALWAYS, ...SOMETIMES };
		const names = Object.keys(all);
		const wrong = [];
		let count = 0;
		names.forEach((first, i) => {
			names.forEach((second, j) => {
				// (a third of the texts for each pair, so that every text has many of them)
				const texts = TEXTS.filter((_, k) => (i + 2 * j + k) % 3 === 0);
				wrong.push(...changed(texts, `${first} and ${second}`, (text) => all[second](all[first](text)), i < 11 && j < 11));
				count += texts.length;
			});
		});
		expect(wrong).toEqual([]);
		expect(count).toBe((names.length * names.length * TEXTS.length) / 3);
	});
});
