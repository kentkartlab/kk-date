const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const fs = require('node:fs');
const path = require('node:path');
const kk_date = require('../index');
const { format_types, timeInMilliseconds } = require('../constants');
const { formatTokenRegex } = require('../src/format/compile');
const { engineWithLanguages } = require('./helpers/engine-with-languages');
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

	// (a block of another name is not run: with one number for all documents together, nobody would notice a whole guide of them)
	test('there are enough values to check in each document', () => {
		const AT_LEAST = {
			'README.md': 16,
			'docs/ADVANCED-USAGE.md': 18,
			'docs/API-REFERENCE.md': 180,
			'docs/CONFIGURATION-GUIDE.md': 18,
			'docs/FORMATTING-GUIDE.md': 28,
			'docs/KK-DATE-VS-TEMPORAL.md': 24,
			'docs/MIGRATING-FROM-DAYJS.md': 20,
			'docs/MIGRATING-FROM-LUXON.md': 25,
			'docs/MIGRATING-FROM-MOMENT.md': 20,
			'docs/PERFORMANCE.md': 2,
			'docs/TIMEZONE-GUIDE.md': 30,
			'docs/UPGRADING-TO-6.md': 2,
		};
		const counts = FILES.map((file) => [
			file,
			codeBlocks(contents[file], 'javascript').reduce((sum, block) => sum + runBlock(file, block).checks, 0),
		]);
		expect(counts.filter(([file, count]) => count < (AT_LEAST[file] ?? 0))).toEqual([]);
		// (a new document with examples needs a number, too)
		const withValues = counts.filter(([, count]) => count > 0).map(([file]) => file);
		expect(withValues.sort()).toEqual(Object.keys(AT_LEAST).sort());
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
		const known = formatTokenRegex.source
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

// The examples of the guides are run, their sentences are not. These replaced one that was wrong, while all examples
// around it were right: the sentence has to be there, and what it says has to be so. (Written otherwise, it is changed here as well)
describe('sentences of the guides that were wrong once', () => {
	beforeEach(() => reset('UTC'));

	const JANUARY = Date.UTC(2024, 0, 15);
	const show = (locale, template) => new kk_date(JANUARY).config({ locale }).format(template);
	const inIntl = (locale, options) => new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(JANUARY);
	const dateOf = (text) => {
		try {
			return new kk_date(text).format('YYYY-MM-DD');
		} catch (error) {
			return error.message;
		}
	};

	let restore = () => {};
	afterEach(() => {
		restore();
		restore = () => {};
	});

	/** What an engine that only has English prints of Finnish, and reads, in a system with another language. */
	function onlyEnglish(system) {
		restore = engineWithLanguages((tag) => (tag.split('-')[0] === 'en' ? tag : undefined), system);
		let own;
		jest.isolateModules(() => {
			own = require('../index');
		});
		const friday = new own('2024-08-23').config({ locale: 'fi' }).format('dddd, D MMMM');
		own.config({ locale: 'fi' });
		// ("marraskuu" is November, and starts like March)
		const texts = ['marraskuu 2024', '15 marraskuu 2024', '15 Ocak 2024', '15 March 2024'].map((text) => own.isValid(text, 'D MMMM YYYY', true));
		const found = [friday, new own('2024-08-23').format('dddd, D MMMM'), ...texts];
		for (const text of ['marraskuu 2024', '15 marraskuu 2024', '15 Ocak 2024']) {
			expect(() => new own(text)).toThrow('Invalid Date');
		}
		restore();
		return found;
	}
	const ENGLISH = ['Friday, 23 August', 'Friday, 23 August', false, false, false, true];

	const SENTENCES = {
		// "directly behind a day they have the form they have in a date", and otherwise the other one: not in Greek
		'the name of a month alone': {
			file: 'docs/FORMATTING-GUIDE.md',
			says: ['`MMMM` has it directly behind a day', 'Everywhere else it is the name as it stands alone: `Ιανουάριος 2024`.'],
			check: () => {
				expect(show('el', 'MMMM YYYY')).toBe('Ιανουάριος 2024');
				expect(inIntl('el', { month: 'long', year: 'numeric' })).toBe('Ιανουάριος 2024');
				expect(show('el', 'D MMMM')).toBe(inIntl('el', { month: 'long', day: 'numeric' }));
				expect(show('el', 'D MMMM')).toBe('15 Ιανουαρίου');
			},
		},
		// ... and the same for abbreviations
		'an abbreviation in a date': {
			file: 'docs/FORMATTING-GUIDE.md',
			says: [
				'**The short name of a month has another form in a date** as well',
				'`MMM` has it in the same places as `MMMM`, and it is what `Intl` writes there',
			],
			check: () => {
				expect(show('de', 'D. MMM YYYY')).toBe('15. Jan. 2024');
				expect(inIntl('de', { day: 'numeric', month: 'short', year: 'numeric' })).toBe('15. Jan. 2024');
				expect(show('de', 'MMM')).toBe(inIntl('de', { month: 'short' }));
				expect(show('de', 'MMM')).toBe('Jan');
			},
		},
		// ... and not with a preposition
		'a preposition in a date': {
			file: 'docs/FORMATTING-GUIDE.md',
			says: ['**A preposition is part of the template**: `D [de] MMMM` for `15 de gener` in Catalan.'],
			check: () => {
				expect(inIntl('ca', { day: 'numeric', month: 'long' })).toBe('15 de gener');
				expect(show('ca', 'D [de] MMMM')).toBe('15 de gener');
				expect(show('ca', 'D MMMM')).toBe('15 gener');
			},
		},
		// "Without a template, the result is ISO 8601": it had neither a sign nor six digits
		'format() without a template': {
			file: 'docs/API-REFERENCE.md',
			says: [
				'Without a template, the result is ISO 8601 with the offset; as in `toISOString()`, a year before 0 or after 9999 then has a sign and six digits.',
			],
			check: () => {
				for (const year of [-271820, -10000, -1, 0, 1, 999, 2024, 9999, 10000, 275760]) {
					const date = new Date(Date.UTC(2000, 0, 15, 10, 30, 45));
					date.setUTCFullYear(year);
					expect(new kk_date(date).format()).toBe(date.toISOString().replace('.000Z', '+00:00'));
				}
			},
		},
		// (it was the language of the system)
		'the same result on every machine': {
			file: 'docs/CONTRIBUTING.md',
			says: [
				'The same input with the same settings gives the same result on every machine, whatever the language of its system is.',
				'where it has no names of a language, a text in it is invalid, never another date, and what is displayed is in the global language or in English',
			],
			check: () => {
				for (const system of ['de', 'tr', 'en']) {
					expect([system, ...onlyEnglish(system)]).toEqual([system, ...ENGLISH]);
				}
			},
		},
		'the Node.js of Alpine Linux': {
			file: 'docs/CONFIGURATION-GUIDE.md',
			says: [
				'The package `nodejs` of Alpine Linux only has English until `icu-data-full` is installed: without it, names in other languages are neither printed nor read there.',
			],
			check: () => {
				expect(onlyEnglish('de')).toEqual(ENGLISH);
			},
		},
		// "when one is invalid, the call throws": it did not for '', nor for a name that is spelt otherwise
		'a setting that is invalid': {
			file: 'docs/CONFIGURATION-GUIDE.md',
			says: [
				'All of them are checked first: when one is invalid, the call throws and changes nothing.',
				"every other value has to be a valid one (`''`, `0` and `false` are no timezone).",
				'A setting that would be ignored throws, too: one in other letters (`timeZone` or `time_zone` without `timezone`)',
				'All other names have no effect, so an object can have more in it. That is so for one with a letter missing, too (`timezon`).',
			],
			check: () => {
				for (const timezone of ['', 0, false]) {
					for (const config of [kk_date.config, (settings) => new kk_date(0).config(settings)]) {
						expect(() => config({ locale: 'de', timezone })).toThrow(`Invalid timezone: ${timezone}`);
						expect(() => config({ locale: 'de', timeZone: 'Asia/Tokyo' })).toThrow("Unknown option 'timeZone'");
						expect(() => config({ locale: 'de', time_zone: 'Asia/Tokyo' })).toThrow("Unknown option 'time_zone'");
						expect(() => config({ timezon: 'Mars/Olympus' })).not.toThrow();
						expect([config({ timezone: null }), config({ timezone: undefined })]).not.toContain(false);
					}
				}
				expect(new kk_date(JANUARY).format('D MMMM HH:mm')).toBe('15 January 00:00');
			},
		},
		// "with dots and dashes also the other way round, when the date only exists that way"
		'numbers in another order': {
			file: 'docs/API-REFERENCE.md',
			says: [
				'// ... with dots, dashes and spaces also month first, when the date only exists that way',
				"new kk_date('12.25.24'); // throws 'Invalid Date' (with two digits of the year, dots are day first, in Korean year first)",
				'// The year first: then the month, and the day only with dashes, when the date only exists that way',
			],
			check: () => {
				expect(['12.25.2024', '12-25-2024', '12 25 2024'].map(dateOf)).toEqual(Array(3).fill('2024-12-25'));
				expect(['12.25.24', '12-25-24', '25.12.24'].map(dateOf)).toEqual(['Invalid Date', '2024-12-25', '2024-12-25']);
				expect(['2024.23.08', '2024-23-08'].map(dateOf)).toEqual(['Invalid Date', '2024-08-23']);
				expect(['2024.08.23', '2024-08-23'].map(dateOf)).toEqual(Array(2).fill('2024-08-23'));
			},
		},
	};

	test.each(Object.entries(SENTENCES))('%s', (_, { file, says, check }) => {
		const text = contents[file].replace(/\s+/g, ' ');
		expect(says.filter((sentence) => !text.includes(sentence))).toEqual([]);
		check();
	});
});
