const { describe, test, expect, afterAll } = require('@jest/globals');
const fs = require('node:fs');
const path = require('node:path');
const kk_date = require('../index');
const { format_types, timeInMilliseconds } = require('../constants');
const { format_token_regex } = require('../src/format/compile');
const { implementations } = require('./helpers/temporal');

// The documentation against the code. A ```javascript block is run, in the order of its lines and with the
// default settings in UTC. A line that ends with a comment that is a value has to give this value:
//
//   date.format('YYYY'); // '2024'
//   const days = a.diff(b, 'days'); // 2 (an explanation may follow)
//   new kk_date('foo'); // throws 'Invalid Date'
//
// Code that cannot run here (a server, JSX) is in blocks of another name (```js, ```jsx).

const ROOT = path.join(__dirname, '..');
const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const ENGINE_TEMPORAL = globalThis.Temporal;
const FILES = ['README.md', ...fs.readdirSync(path.join(ROOT, 'docs')).map((name) => `docs/${name}`)];
const contents = Object.fromEntries(FILES.map((file) => [file, fs.readFileSync(path.join(ROOT, file), 'utf8')]));

function reset(timezone) {
	kk_date.config({ timezone, locale: 'en', weekStartDay: 0, strict: false, disambiguation: 'compatible' });
	kk_date.setUserTimezone(timezone);
	kk_date.caching({ status: false });
}

afterAll(() => {
	reset(SYSTEM_TIMEZONE);
	if (ENGINE_TEMPORAL === undefined) {
		delete globalThis.Temporal;
	} else {
		globalThis.Temporal = ENGINE_TEMPORAL;
	}
});

function codeBlocks(text, language) {
	const blocks = [];
	const lines = text.split('\n');
	for (let i = 0; i < lines.length; i++) {
		if (lines[i].trim() === `\`\`\`${language}`) {
			const start = i + 1;
			while (lines[++i].trim() !== '```') {}
			blocks.push({ line: start + 1, lines: lines.slice(start, i) });
		}
	}
	return blocks;
}

const isExpression = (code) => {
	try {
		new Function(`return (${code}\n)`);
		return true;
	} catch {
		return false;
	}
};

// The value a comment begins with, or null when it is a remark
function valueOfComment(comment) {
	const thrown = /^throws(?: '([^']*)')?/.exec(comment);
	if (thrown !== null) {
		return { throws: thrown[1] ?? '' };
	}
	if (!/^(['"`[{\d-]|true\b|false\b|null\b|undefined\b)/.test(comment)) {
		return null;
	}
	for (let end = 1; end <= comment.length; end++) {
		const literal = comment.slice(0, end);
		if (/^(\s*$|\s+\()/.test(comment.slice(end)) && isExpression(literal)) {
			return { value: new Function(`return (${literal})`)() };
		}
	}
	return null;
}

function runBlock(file, block) {
	const failures = [];
	let checks = 0;
	const check = (line, get, comment) => {
		const expected = valueOfComment(comment);
		let actual;
		let message = null;
		try {
			actual = get();
		} catch (error) {
			message = error.message;
		}
		checks++;
		if (expected.throws !== undefined) {
			if (message === null || !message.includes(expected.throws)) {
				failures.push(`${file}:${line} should throw "${expected.throws}": ${message === null ? 'it does not throw' : message}`);
			}
			return;
		}
		if (message !== null || JSON.stringify(actual) !== JSON.stringify(expected.value)) {
			failures.push(`${file}:${line} says ${JSON.stringify(expected.value)}: ${message ?? JSON.stringify(actual)}`);
		}
	};
	const code = block.lines.map((text, i) => {
		const match = /^(\s*)(\S.*?);?\s+\/\/ (.*)$/.exec(text);
		if (match === null || match[2].startsWith('//') || valueOfComment(match[3]) === null) {
			return text;
		}
		const [, indent, statement, comment] = match;
		const line = block.line + i;
		const declaration = /^(?:const|let) (\w+) = /.exec(statement);
		if (declaration !== null) {
			return `${indent}${statement}; __check(${line}, () => ${declaration[1]}, ${JSON.stringify(comment)});`;
		}
		const printed = /^console\.log\((.*)\)$/.exec(statement);
		const expression = printed === null ? statement : printed[1];
		if (!isExpression(expression)) {
			throw new Error(`${file}:${line}: the value of this line cannot be checked`);
		}
		return `${indent}__check(${line}, () => (${expression}), ${JSON.stringify(comment)});`;
	});
	reset('UTC');
	globalThis.Temporal = implementations.at(-1)[1];
	const load = (name) => (name === 'kk-date' ? kk_date : require(name));
	try {
		new Function('require', 'kk_date', 'console', '__check', `{${code.join('\n')}\n}`)(load, kk_date, { log() {}, warn() {}, error() {} }, check);
	} catch (error) {
		failures.push(`${file}:${block.line} block does not run: ${error.message}`);
	}
	return { failures, checks };
}

describe('the code in the documentation runs and gives what it says', () => {
	test.each(FILES)('%s', (file) => {
		const results = codeBlocks(contents[file], 'javascript').map((block) => runBlock(file, block));
		expect(results.flatMap((result) => result.failures)).toEqual([]);
	});

	test('there are enough values to check', () => {
		const checks = FILES.flatMap((file) => codeBlocks(contents[file], 'javascript').map((block) => runBlock(file, block).checks));
		expect(checks.reduce((sum, count) => sum + count, 0)).toBeGreaterThan(180);
	});
});

describe('links', () => {
	// the anchor GitHub makes of a heading
	const anchorsOf = (text) => {
		const anchors = new Set();
		for (const line of text.replace(/^```[\s\S]*?^```/gm, '').split('\n')) {
			if (/^#{1,6} /.test(line)) {
				const anchor = line
					.replace(/^#+ /, '')
					.toLowerCase()
					.replace(/[^\p{L}\p{N}\p{M} _-]/gu, '')
					.trim()
					.replace(/ /g, '-');
				let unique = anchor;
				for (let i = 1; anchors.has(unique); i++) {
					unique = `${anchor}-${i}`;
				}
				anchors.add(unique);
			}
		}
		return anchors;
	};

	test.each([...FILES, 'CHANGELOG.md'])('%s', (file) => {
		const text = contents[file] ?? fs.readFileSync(path.join(ROOT, file), 'utf8');
		const broken = [];
		for (const [, target] of text.replace(/^```[\s\S]*?^```/gm, '').matchAll(/\]\(([^)\s]+)\)/g)) {
			if (/^[a-z]+:/.test(target)) {
				continue;
			}
			const [name, anchor] = target.split('#');
			const linked = name === '' ? file : path.join(path.dirname(file), name);
			if (!fs.existsSync(path.join(ROOT, linked))) {
				broken.push(target);
			} else if (anchor !== undefined && !anchorsOf(fs.readFileSync(path.join(ROOT, linked), 'utf8')).has(anchor)) {
				broken.push(target);
			}
		}
		expect(broken).toEqual([]);
	});
});

describe('the reference is complete', () => {
	const reference = contents['docs/API-REFERENCE.md'];
	const documented = (section) => {
		const [, text] = reference.split(`\n## ${section}\n`);
		return new Set([...text.split('\n## ')[0].matchAll(/^#### `(\w+)/gm)].map((match) => match[1]));
	};

	test('every method of an instance, and no other', () => {
		const methods = Object.getOwnPropertyNames(kk_date.prototype).filter((name) => name !== 'constructor' && !name.startsWith('_'));
		expect([...documented('Instance Methods')].sort()).toEqual(methods.sort());
	});

	test('every static function, and no other', () => {
		const functions = Object.keys(kk_date).filter((name) => name !== 'immutable');
		expect([...documented('Static Functions')].sort()).toEqual(functions.sort());
	});

	test('every unit, shortest first, and the fields of set() and get()', () => {
		const [, table] = reference.split('\n### Units\n');
		const rows = [...table.split('\n### ')[0].matchAll(/^\| `'(\w+)'` \| ([^|]+) \| ([^|]+) \|$/gm)];
		expect(rows.map(([, unit]) => unit)).toEqual(Object.keys(timeInMilliseconds).reverse());
		// what the table says about 23 August 2024, 10:30:20.045, or that there is no such field
		reset('UTC');
		const date = new kk_date('2024-08-23T10:30:20.045Z');
		const example = (unit) => {
			try {
				return `\`${date.get(unit)}\``;
			} catch {
				return 'none';
			}
		};
		expect(rows.map(([, unit, , field]) => `${unit}: ${field.split(' ').pop()}`)).toEqual(rows.map(([, unit]) => `${unit}: ${example(unit)}`));
	});

	test('every token, and no other', () => {
		const [, table] = contents['docs/FORMATTING-GUIDE.md'].split('\n## Tokens\n');
		const tokens = [...table.split('\n## ')[0].matchAll(/^\| `([^|]+)` \|/gm)].flatMap((match) => match[1].split('` `'));
		const known = format_token_regex.source
			.replace(/^\(.*?\)\|/, '')
			.replace('S{1,9}', 'S|SS|SSS|SSSS')
			.split('|');
		expect(tokens.sort()).toEqual(known.sort());
	});

	test('the examples of the tokens', () => {
		// Friday, 23 August 2024, 09:05:07.045 in New York
		reset('America/New_York');
		const date = new kk_date('2024-08-23T13:05:07.045Z');
		const [, table] = contents['docs/FORMATTING-GUIDE.md'].split('\n## Tokens\n');
		const rows = [...table.split('\n## ')[0].matchAll(/^\| `([^|]+)` \| [^|]+ \| `([^|]+)` \|$/gm)];
		expect(rows.length).toBeGreaterThan(45);
		// (a second token keeps hh and h from adding AM, and X and x from being numbers)
		expect(rows.map(([, token]) => `${token} ${date.format(`${token}|A`).split('|')[0]}`)).toEqual(
			rows.map(([, token, example]) => `${token} ${example}`),
		);
	});

	test('every predefined format, and no other', () => {
		const [, list] = contents['docs/FORMATTING-GUIDE.md'].split('\n## Predefined Formats\n');
		const formats = [...list.split('\n## ')[0].matchAll(/^\| [^|]* \| (`.*`) \|/gm)].flatMap((match) => match[1].slice(1, -1).split('` · `'));
		expect(formats.sort()).toEqual(Object.keys(format_types).sort());
	});
});

describe('the badges', () => {
	const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');

	test('no dependencies means none', () => {
		expect(readme).toContain('badge/dependencies-0-');
		const { dependencies, peerDependencies, optionalDependencies } = require('../package.json');
		expect({ dependencies, peerDependencies, optionalDependencies }).toEqual({
			dependencies: undefined,
			peerDependencies: undefined,
			optionalDependencies: undefined,
		});
	});

	test('the number of tests and the coverage are written by the script', () => {
		// (scripts/update-benchmark-docs.js looks for exactly these)
		const [, tests, coverage] = /badge\/tests-(\d+)%20passed-[\s\S]*badge\/coverage-(\d+)%25-/.exec(readme);
		expect(Number(tests)).toBeGreaterThan(2200);
		expect(Number(coverage)).toBeGreaterThanOrEqual(99);
		expect(Number(coverage)).toBeLessThanOrEqual(100);
	});
});
