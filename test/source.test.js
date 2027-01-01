const { describe, test, expect } = require('@jest/globals');
const fs = require('node:fs');
const path = require('node:path');

// Rules for the text of the source and of the tests, which the linter does not know.
const ROOT = path.join(__dirname, '..');

describe('the source', () => {
	const filesIn = (folder) =>
		fs
			.readdirSync(path.join(ROOT, folder), { recursive: true })
			.filter((file) => file.endsWith('.js'))
			.map((file) => `${folder}/${file.split(path.sep).join('/')}`);
	const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
	const SOURCES = [...filesIn('src'), 'functions.js', 'nope-redis.js', 'index.js'];
	const withoutComments = (code) => code.replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm, '');

	// (what nothing uses any more is still loaded by everybody, and has to be kept right)
	test('every name a file of src/ exports is used by another file', () => {
		const texts = new Map([...SOURCES, 'constants.js', ...filesIn('test'), ...filesIn('scripts')].map((file) => [file, read(file)]));
		const unused = [];
		let count = 0;
		for (const file of filesIn('src').filter((name) => name !== 'src/kk-date.js')) {
			for (const name of Object.keys(require(path.join(ROOT, file)))) {
				count++;
				const word = new RegExp(`\\b${name}\\b`);
				if (![...texts].some(([other, text]) => other !== file && word.test(text))) {
					unused.push(`${file} ${name}`);
				}
			}
		}
		expect(unused).toEqual([]);
		expect(count).toBeGreaterThan(200);
	});

	// docs/CONTRIBUTING.md: names are written likeThis; names like_this are only those of constants.js and of what other programs can reach
	test('the names of variables are written in one way', () => {
		const PUBLIC = [...Object.keys(require('../constants')), 'format_validators', 'caching_status'];
		const wrong = [];
		let count = 0;
		for (const file of SOURCES) {
			const declared = withoutComments(read(file)).matchAll(/\b(?:const|let|var|function\*?|class)\s+(?:\{([^}]*)\}|\[([^\]]*)\]|([\w$]+))/g);
			for (const [, inBraces, inBrackets, single] of declared) {
				for (const part of (inBraces ?? inBrackets ?? single).split(',')) {
					const name = part.split(':').at(-1).split('=')[0].trim();
					count++;
					if (/^[a-z][a-zA-Z\d]*_/.test(name) && !PUBLIC.includes(name)) {
						wrong.push(`${file} ${name}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(1500);
	});

	// (the same guide: what a mock of Intl has said must not outlive it, and everything that is made elsewhere is unknown to intl.js)
	test('Intl is asked in one place, or next to a call that notes which one it is', () => {
		const lines = SOURCES.flatMap((file) =>
			[...withoutComments(read(file)).matchAll(/\bnew Intl\.\w+|\bIntl\.DateTimeFormat\(/g)].map(([call]) => `${file} ${call}`),
		);
		expect(lines).toEqual([
			'src/core/intl.js new Intl.DateTimeFormat',
			'src/locale/formatters.js new Intl.Locale',
			'src/locale/formatters.js new Intl.RelativeTimeFormat',
			'src/locale/formatters.js new Intl.RelativeTimeFormat',
			'src/timezone/system.js Intl.DateTimeFormat(',
			'src/timezone/system.js Intl.DateTimeFormat(',
		]);
	});

	// (the same guide: "Character codes and lengths of time have names, too")
	test('lengths of time and codes of characters have names', () => {
		const NUMBERS = /\b(?:86400000|3600000|60000)\b|\bcharCodeAt\([^()]*\)\s*[!=]==?\s*[1-9]/;
		const lines = SOURCES.flatMap((file) =>
			withoutComments(read(file))
				.split('\n')
				.filter((line) => NUMBERS.test(line))
				.map((line) => `${file} ${line.trim()}`),
		);
		expect(lines).toEqual([
			'src/core/numbers.js const DAY_MS = 86400000;',
			'src/core/numbers.js const HOUR_MS = 3600000;',
			'src/core/numbers.js const MINUTE_MS = 60000;',
		]);
	});
});

// On New Year's Eve, a year taken while the file is loaded can be another one than that of the tests. The clock has to stand still
// (jest.useFakeTimers({ now })), or be read in the test
test('no test takes the time of the clock while its file is loaded', () => {
	const CLOCK = /\bnew (?:Date|kk_date)\(\)|\bDate\.now\(\)|\bmoment(?:\.utc)?\(\)|\bDateTime\.(?:now|local|utc)\(\)/;
	const indentOf = (line) => /^\t*/.exec(line)[0].length;
	// (the formatter indents what is in a function: the lines in front with less and less space are what a line is in)
	const isInFunction = (lines, index) => {
		let indent = indentOf(lines[index]);
		for (let i = index - 1; i >= 0 && indent > 0; i--) {
			if (lines[i].trim() === '' || indentOf(lines[i]) >= indent) {
				continue;
			}
			indent = indentOf(lines[i]);
			// "])('%s', (row) => {" belongs to the line with "describe.each([" or "test.each(["
			let first = i;
			while (/^\t*[\])]/.test(lines[first]) || indentOf(lines[first]) > indent) {
				first--;
			}
			if (/(?:=>|\)) \{$/.test(lines[i]) && !/^\t*(?:describe\b|for \(|if \(|try \{)/.test(lines[first])) {
				return true;
			}
		}
		return false;
	};
	const linesAtLoading = (source) => {
		const lines = source.split('\n');
		return lines.filter((line, i) => {
			// (a title can speak of it)
			const code = line.replace(/'(?:[^'\\]|\\.)*'/g, "''");
			const at = code.search(CLOCK);
			const isLater = at === -1 || /^\t*(?:\/\/|\*)/.test(code) || code.slice(0, at).includes('=>');
			return !isLater && !isInFunction(lines, i);
		});
	};
	expect(
		linesAtLoading(
			[
				'const YEAR = new Date().getFullYear();',
				"describe('a', () => {",
				'\tconst DAY = Date.now();',
				'\tconst today = () => new Date();',
				"\ttest.each([\n\t\t['b', new Date()],\n\t])('%s', () => {",
				'\t\texpect(new Date()).toBeDefined();',
				'\t});',
				'});',
			].join('\n'),
		).map((line) => line.trim()),
	).toEqual(['const YEAR = new Date().getFullYear();', 'const DAY = Date.now();', "['b', new Date()],"]);
	const found = fs
		.readdirSync(__dirname)
		.filter((file) => file.endsWith('.test.js'))
		.flatMap((file) => linesAtLoading(fs.readFileSync(path.join(__dirname, file), 'utf8')).map((line) => `${file} ${line.trim()}`));
	expect(found).toEqual([]);
});

// With describe.only() or test.only(), Jest leaves out the other tests of a file and says that all have passed. The linter only warns
// of it, and does not look for test.skip()
test('no test is left out', () => {
	const LEFT_OUT = /\b(?:describe|test|it)(?:\.concurrent)?\.(?:only|skip|todo|failing)\b|\b[xf](?:describe|test|it)(?:\.\w+)*[(`]/;
	const linesLeftOut = (source) =>
		source.split('\n').filter((line) => !/^\t*(?:\/\/|\*)/.test(line) && LEFT_OUT.test(line.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g, "''")));
	const examples = [
		"describe.only('a', () => {",
		"\ttest.skip.each([1])('%s', () => {",
		"\ttest.todo('b');",
		"xit('c', () => {",
		"fdescribe('d', () => {",
		"(isWindows ? test.skip : test)('e', () => {",
		"test.concurrent.only('f', async () => {",
		"\tit.concurrent.skip.each([1])('%s', async () => {",
		"\txtest.each([1])('%s', () => {",
		"fit.each([1])('%s', () => {",
		'fdescribe.each`',
	];
	const others = [
		"\ttest('describe.only(', () => {",
		'\t// test.skip(',
		"\tconst exit = split('f');",
		"\ttest.each([1])('%s', () => {",
		"test.concurrent('g', async () => {",
	];
	expect(linesLeftOut([...examples, ...others].join('\n'))).toEqual(examples);
	const files = fs.readdirSync(__dirname, { recursive: true }).filter((file) => file.endsWith('.js'));
	expect(files.length).toBeGreaterThan(100);
	expect(files.flatMap((file) => linesLeftOut(fs.readFileSync(path.join(__dirname, file), 'utf8')).map((line) => `${file} ${line.trim()}`))).toEqual(
		[],
	);
});
