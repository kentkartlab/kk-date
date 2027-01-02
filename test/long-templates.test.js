const { describe, test, expect } = require('@jest/globals');
const kk_date = require('../index');
const { compileFormat } = require('../src/format/compile');
const { format_part_types } = require('../constants');
const { matchParts } = require('../src/validate/ambiguous');
const { runInZone } = require('./helpers/run-in-zone');

// A template can come from a setting an application lets its users write. Its length must not decide whether the process
// still answers: what is measured here took minutes before, or never ended. (In a process of its own, which can be stopped. The time of its
// processor is 0.6 seconds at most, so it does not matter how slow or busy the computer is.)
describe('the time does not explode', () => {
	const resultOf = (body) => {
		const { result, seconds } = runInZone(
			'UTC',
			`const start = process.cpuUsage();
			const result = (() => { ${body} })();
			const { user, system } = process.cpuUsage(start);
			return { result, seconds: (user + system) / 1e6 };`,
		);
		expect(seconds).toBeLessThan(15);
		return result;
	};

	test('format(): brackets that are never closed', () => {
		const lengths = resultOf(
			`const date = new kk_date('2024-08-23');
			return ['[', '[a][', ']['].map((text) => date.format(text.repeat(500000) + 'YYYY').length);`,
		);
		expect(lengths).toEqual([500004, 1000004, 1000004 - 499999 * 2]);
	});

	test('isValid(): tokens that can share a text in many ways', () => {
		const valid = resultOf(
			`const check = (template, text) => [text, text + '!'].flatMap((input) => [kk_date.isValid(input, template), kk_date.isValid(input, template, true)]);
			return {
				names: check('MMMMdddd'.repeat(20), 'a'.repeat(250)),
				dots: check('MMMM.'.repeat(20), '.'.repeat(250)),
				pairs: check('MMMMdddd-'.repeat(20), 'aaaaaaaaaa-'.repeat(20)),
				brackets: check('MMMM[a]'.repeat(10) + 'D', 'a'.repeat(249) + '1'),
				zones: check('zzz z zz '.repeat(10), 'a b c '.repeat(20)),
				numbers: check('Hm'.repeat(40), '1'.repeat(150)),
				timestamps: check('x'.repeat(14), '1'.repeat(200)),
				many: check('MMMM-'.repeat(100), 'a-'.repeat(100)),
			};`,
		);
		// the shape is right, "aaa" is no month, and with a "!" it is not even the shape
		const noNames = [true, false, false, false];
		expect(valid).toEqual({
			names: noNames,
			dots: noNames,
			pairs: noNames,
			brackets: noNames, // (what is in brackets is a letter the names around it can contain)
			zones: [true, true, false, false],
			numbers: [true, true, false, false],
			timestamps: [true, true, false, false],
			many: noNames,
		});
	});

	test('isValid(): a template longer than any text it takes', () => {
		const valid = resultOf(
			`return ['['.repeat(500000) + 'YYYY', 'YYYY-'.repeat(40000), 'MMMM'.repeat(40000), '[' + 'a'.repeat(252) + ']YYYY', '[' + 'a'.repeat(253) + ']YYYY'].map((template) =>
				['x', '2024', 'a'.repeat(252) + '2024', 'a'.repeat(253) + '2024'].map((text) => kk_date.isValid(text, template)));`,
		);
		const never = [false, false, false, false];
		// (texts have at most 256 characters)
		expect(valid).toEqual([never, never, never, [false, false, true, false], never]);
	});
});

// A generator of numbers that are the same on every run
function randomNumbers(seed) {
	let state = seed;
	return (limit) => {
		state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
		return (state >>> 8) % limit;
	};
}

const TOKENS = (
	'YYYY YY MMMM MMM MM Mo M Qo Q DDDD DDDo DDD Do DD D dddd ddd dd do d E e wo ww w Wo WW W gggg gg GGGG GG ' +
	'HH H hh h kk k mm m ss s SSSSSSSSS SSSSSSSS SSSSSSS SSSSSS SSSSS SSSS SSS SS S A a X x zzz zz z ZZ Z'
).split(' ');

// The rules, one character at a time: from a "[" to the next "]" is literal; else the longest token; else the character
function readTemplate(template) {
	const parts = [];
	const literal = (text) => {
		if (typeof parts.at(-1) === 'string') {
			parts.push(parts.pop() + text);
		} else if (text !== '') {
			parts.push(text);
		}
	};
	for (let i = 0; i < template.length; ) {
		const close = template[i] === '[' ? template.indexOf(']', i) : -1;
		if (close !== -1) {
			literal(template.slice(i + 1, close));
			i = close + 1;
			continue;
		}
		const token = TOKENS.filter((name) => template.startsWith(name, i)).sort((a, b) => b.length - a.length)[0];
		if (token === undefined) {
			literal(template[i]);
			i++;
		} else {
			parts.push({ token });
			i += token.length;
		}
	}
	return parts;
}

test('brackets that are open, closed twice, empty or in each other', () => {
	const random = randomNumbers(7);
	const pieces = ['[', '[', ']', ']', '[]', 'a', 'YYYY', 'MMM', 'D', 'o', 'S', 'g', ' ', '-', 'ş', 'T', '[x]'];
	let count = 0;
	for (let i = 0; i < 5000; i++) {
		const template = `${Array.from({ length: 1 + random(12) }, () => pieces[random(pieces.length)]).join('')}`;
		const expected = readTemplate(template);
		if (!expected.some((part) => typeof part !== 'string')) {
			expect(() => compileFormat(template)).toThrow('template is not right');
			continue;
		}
		count++;
		const single = ({ token }) => compileFormat(token).parts[0];
		const actual = compileFormat(template).parts.map((part) => ({ ...part, v: part.v.replace(/ (in date|before day)$/, '') }));
		expect([template, actual]).toEqual([
			template,
			expected.map((part) => (typeof part === 'string' ? { t: format_part_types.LITERAL, v: part } : single(part))),
		]);
	}
	expect(count).toBeGreaterThan(3500);
});

describe('matchParts()', () => {
	// patterns of tokens of variable length, with and without groups of their own, and texts between them; with examples
	const PARTS = {
		'([a-c.]+)': ['a', 'ab', '.', 'c.b'],
		'([a-c ]+)': ['a', ' ', 'b c'],
		'(0?[1-9]|1[0-2])': ['1', '12', '02'],
		'(0?[1-9]|1[0-2])(?:st|\\.)?': ['1', '1st', '12.', '10'],
		'(0?[1-9]|[12]\\d|3[01])(st|\\.)?': ['1', '1st', '12.', '31'],
		'(\\d{1,2})': ['1', '11', '0'],
		'([+-]?\\d{1,4})': ['1', '-12', '+123', '2111'],
		'(1a|a \\.|[a-c.]+)': ['1a', 'a .', 'a', '..'],
		'b(\\d{2})': ['b11'],
		'\\.([a-c.]+)': ['.a', '...'],
		' ': [' '],
		'(?: [AP]M)?': ['', ' PM'],
		'(\u{1e900}|[a-c]+)': ['\u{1e900}', 'ab'],
	};
	const PATTERNS = Object.keys(PARTS);

	test('gives what the pattern of all parts gives', () => {
		const random = randomNumbers(3);
		const matched = [0, 0];
		for (let i = 0; i < 5000; i++) {
			const parts = Array.from({ length: 1 + random(6) }, () => PATTERNS[random(PATTERNS.length)]);
			// (one example in eight is that of another part)
			const text = parts
				.map((part) => PARTS[random(8) === 0 ? PATTERNS[random(PATTERNS.length)] : part])
				.map((examples) => examples[random(examples.length)])
				.join('');
			const expected = new RegExp(`^${parts.join('')}$`, 'u').exec(text);
			const actual = matchParts(parts, text);
			expect([parts, text, actual]).toEqual([parts, text, expected === null ? null : [...expected]]);
			matched[expected === null ? 0 : 1]++;
		}
		expect(Math.min(...matched)).toBeGreaterThan(1300);
	});
});

// Short texts, for which the regular expression of the whole template is fast as well: nothing else may change
test.each([
	['four letters for four names', 'MMMMddddMMMMddddD', 'JanM1', [true, false]],
	['three letters', 'MMMMddddMMMMddddD', 'Jan1', [false, false]],
	['the last numbers are the time', 'DD MMMM YYYY HmHmHmHmHm', '23 August 2024 1122334455', [true, true]],
	['a day that does not exist', 'DD MMMM YYYY HmHmHmHmHm', '31 February 2024 1122334455', [true, false]],
	// (twenty digits can only be divided in one way: the last hour is 30, or 25, which is 1 o'clock of the next day)
	['an hour that does not exist', 'DD MMMM YYYY HmHmHmHmHm', '23 August 2024 10101010101010103010', [false, false]],
	['an hour after midnight', 'DD MMMM YYYY HmHmHmHmHm', '23 August 2024 10101010101010102510', [true, false]],
	['a minute that does not exist', 'DD MMMM YYYY HmHmHmHmHm', '23 August 2024 10101010101010101060', [false, false]],
	['a literal both names can contain', 'MMMM[a]MMMM[a]MMMM DD', 'baaaab 01', [true, false]],
	['a name with a hyphen', 'dddd, zzz zzz zzz zzz', 'segunda-feira, a b c d', [true, true]],
	['AM at the end of hh', '[Mmm] zzz zzz zzz hh', 'Mmm a b c 10 AM', [true, true]],
])('isValid(): %s', (_name, template, text, [valid, strictly]) => {
	expect([kk_date.isValid(text, template), kk_date.isValid(text, template, true)]).toEqual([valid, strictly]);
});

test('isValid(): a very long template is no error of the regular expression', () => {
	for (const template of ['YYYY-'.repeat(40000), `${'[a]'.repeat(256)}YYYY`]) {
		expect([kk_date.isValid('2024', template), kk_date.isValid('2024', template, true)]).toEqual([false, false]);
	}
	expect(kk_date.isValid(`${'a'.repeat(252)}2024`, `${'[a]'.repeat(252)}YYYY`)).toBe(true);
});
