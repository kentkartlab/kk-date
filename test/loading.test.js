const { describe, test, expect } = require('@jest/globals');
const fs = require('node:fs');
const path = require('node:path');
const typescript = require('typescript');
const { ROOT, listedFiles } = require('../scripts/build-package');
const { late } = require('../src/core/letters');
const { runInZone } = require('./helpers/run-in-zone');

// What kk-date does while it is loaded, which every program waits for, also one that reads no date at all. How long it takes depends on the
// computer; what is done does not.

const LETTERS = /\\p\{/i;
const FILES = listedFiles().filter((file) => file.endsWith('.js'));
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

/** @returns {string[]} the regular expressions written in the code that have letters, marks or digits of Unicode */
function literalsWithLetters(code) {
	const { ScriptTarget, ScriptKind, SyntaxKind, createSourceFile, forEachChild } = typescript;
	const found = [];
	const visit = (node) => {
		if (node.kind === SyntaxKind.RegularExpressionLiteral && LETTERS.test(node.text)) {
			found.push(node.text);
		}
		forEachChild(node, visit);
	};
	visit(createSourceFile('code.js', code, ScriptTarget.Latest, false, ScriptKind.JS));
	return found;
}

describe('regular expressions with the letters of all languages', () => {
	// V8 reads every regular expression of a file with the file, those in functions that are not called, too. For \p{L} and \p{M}, it makes the list
	// of all letters and marks each time
	test('are not written as /…/', () => {
		expect(
			literalsWithLetters("const a = /\\d/; // /\\p{L}/u\nconst b = () => 'b'.match(/[\\p{L}\\d]+/gu), c = /\\P{Nd}/u, d = '/\\\\p{L}/';"),
		).toEqual(['/[\\p{L}\\d]+/gu', '/\\P{Nd}/u']);
		const found = FILES.flatMap((file) => literalsWithLetters(read(file)).map((literal) => `${file} ${literal}`));
		expect(found).toEqual([]);
		expect(FILES.length).toBeGreaterThan(50);
	});

	const noteLetters = `
		const made = [];
		globalThis.RegExp = new Proxy(RegExp, {
			construct(target, args) {
				if (${LETTERS}.test(args[0])) { made.push(String(args[0])); }
				return new target(...args);
			},
		});`;

	test('are made when a text with a name comes, not before, and once', () => {
		const counts = runInZone(
			'Europe/Istanbul',
			`const counts = [made.length];
			const date = new kk_date('2024-08-23 10:30');
			new kk_date('23.08.2024');
			new kk_date('2024-08-23T10:30:00.000Z');
			new kk_date(1724398200000);
			date.add(1, 'months').tz('America/New_York').format('YYYY-MM-DD HH:mm:ss Z');
			date.diff('2024-09-01', 'days');
			date.startOf('months').isBefore('2024-09-01');
			kk_date.isValid('2024-08-23', 'YYYY-MM-DD');
			kk_date.isValid('23.08.2024 10:30', 'DD.MM.YYYY HH:mm', true);
			counts.push(made.length);
			for (const _ of [1, 2]) {
				new kk_date('23 Ağustos 2024');
				new kk_date('Friday, 23 August 2024, 10:30 (Istanbul time)');
				kk_date.isValid('23 August 2024', 'DD MMMM YYYY');
				counts.push(made.length);
			}
			return counts;`,
			undefined,
			noteLetters,
		);
		expect(counts.slice(0, 2)).toEqual([0, 0]);
		expect(counts[2]).toBeGreaterThan(5);
		expect(counts[3]).toBe(counts[2]);
	});

	test('do what those written as /…/ do', () => {
		const TEXTS = ['23 Ağustos 2024', '२३ अगस्त', 'Aug-Sep', '23', ''];
		const USES = {
			test: (pattern, text) => pattern.test(text),
			exec: (pattern, text) => pattern.exec(text),
			match: (pattern, text) => text.match(pattern),
			'replace with a text': (pattern, text) => text.replace(pattern, '<$1$&>'),
			'replace with a function': (pattern, text) => text.replace(pattern, (...args) => JSON.stringify(args)),
		};
		for (const text of TEXTS) {
			for (const use of Object.values(USES)) {
				expect(use(late(String.raw`([\p{L}\p{M}])\p{L}*`, 'u'), text)).toEqual(use(/([\p{L}\p{M}])\p{L}*/u, text));
			}
			// (with a g, test() and exec() go on behind the last one: a text is asked until there is none left)
			const [ours, literal] = [late(String.raw`([\p{L}\p{M}])\p{L}*`, 'gu'), /([\p{L}\p{M}])\p{L}*/gu];
			for (const use of [...Object.values(USES), ...Object.values(USES)]) {
				expect(use(ours, text)).toEqual(use(literal, text));
			}
			expect([...text.matchAll(ours)]).toEqual([...text.matchAll(literal)]);
		}
		expect(() => 'a'.matchAll(late(String.raw`\p{L}`, 'u'))).toThrow(TypeError);
	});

	// (they would look for the text "[object Object]")
	test('are not used in ways they do not have', () => {
		const names = new Set(FILES.flatMap((file) => [...read(file).matchAll(/\b(\w+)\s*=\s*late\(/g)].map((match) => match[1])));
		const uses = FILES.flatMap((file) => [...read(file).matchAll(/\.(search|split)\((\w+)|\b(\w+)\.(lastIndex|global|unicode|toString)\b/g)]);
		expect(uses.map(([use, , argument, object]) => (names.has(argument ?? object) ? use : '')).filter(Boolean)).toEqual([]);
		expect([names.has('WORD_REGEX'), names.size > 40, uses.length > 10]).toEqual([true, true, true]);
	});

	// A full stack, or no memory
	test('are made by the next call when it failed', () => {
		const pattern = late(String.raw`\p{L}`, 'u');
		const Original = globalThis.RegExp;
		globalThis.RegExp = class {
			constructor() {
				throw new RangeError('Maximum call stack size exceeded');
			}
		};
		try {
			expect(() => pattern.test('a')).toThrow(RangeError);
		} finally {
			globalThis.RegExp = Original;
		}
		expect([pattern.test('a'), pattern.test('1')]).toEqual([true, false]);
	});
});

// The first question to Intl is a quarter of the time. Two more find out whether Date has the clock of that timezone
test('Intl is only asked for the timezone of the system', () => {
	const asked = runInZone(
		'Europe/Istanbul',
		'return asked;',
		undefined,
		`const asked = [];
		for (const name of Object.getOwnPropertyNames(Intl)) {
			if (typeof Intl[name] !== 'function') { continue; }
			const note = (args) => asked.push([name, args[0] ?? null, args[1]?.timeZone ?? null]);
			Intl[name] = new Proxy(Intl[name], {
				construct(target, args) { note(args); return new target(...args); },
				apply(target, self, args) { note(args); return Reflect.apply(target, self, args); },
			});
		}`,
	);
	expect(asked).toEqual([
		['DateTimeFormat', null, null],
		['DateTimeFormat', 'en-US', 'Europe/Istanbul'],
		['DateTimeFormat', ['eo', 'en-US'], 'Europe/Istanbul'],
	]);
});
