const { describe, test, expect } = require('@jest/globals');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const typescript = require('typescript');

// What bundlers, minifiers and pages do to the code. The package has the same files as the source, without the comments, and
// scripts/test-package.js runs these tests with its code as well.
const ROOT = path.join(__dirname, '..');
const sources = [
	...['index.js', 'constants.js', 'nope-redis.js'],
	...fs
		.readdirSync(path.join(ROOT, 'src'), { recursive: true })
		.filter((name) => name.endsWith('.js'))
		.map((name) => path.join('src', name)),
];

/** The library with another text of each file, as a tool would write it. */
function loadChanged(change) {
	const loaded = new Map();
	const load = (file) => {
		if (!loaded.has(file)) {
			const module = { exports: {} };
			loaded.set(file, module);
			const code = change(fs.readFileSync(file), path.relative(ROOT, file));
			const run = vm.runInThisContext(`(function (exports, require, module) {${code}\n})`, { filename: file });
			run.call(
				module.exports,
				module.exports,
				(id) => (id.startsWith('.') ? load(require.resolve(path.resolve(path.dirname(file), id))) : require(id)),
				module,
			);
		}
		return loaded.get(file).exports;
	};
	return load(path.join(ROOT, 'index.js'));
}

const read = (kk_date, text, options) => {
	try {
		return new kk_date(text, { timezone: 'UTC', ...options }).toISOString();
	} catch (error) {
		return error.message;
	}
};
const PROBE = (kk_date) => [
	read(kk_date, '2024-08-23 10:30'),
	read(kk_date, 'Friday, 23 August 2024 10:30'),
	read(kk_date, '2024-08-23 10:30 (UTC)'),
	read(kk_date, '2024-08-23 10:30 (CEST)', { timezone: 'Europe/Berlin' }),
	read(kk_date, 'foo'),
	new kk_date(Date.UTC(2024, 7, 23)).tz('UTC').format('dddd, D MMMM YYYY'),
];
const PROBED = [
	'2024-08-23T10:30:00.000Z',
	'2024-08-23T10:30:00.000Z',
	'2024-08-23T10:30:00.000Z',
	'2024-08-23T08:30:00.000Z',
	'Invalid Date',
	'Friday, 23 August 2024',
];

test('there are sources to look at, and the way they are loaded here works', () => {
	expect(sources.length).toBeGreaterThan(50);
	expect(PROBE(loadChanged((bytes) => bytes.toString('utf8')))).toEqual(PROBED);
});

// A classic script is read in the encoding of its page when the server names none, and many old pages have another one than UTF-8.
// Letters outside of ASCII are other ones there: names in the languages of other countries are not known then, but the script has to run
describe('in a page that is not in UTF-8', () => {
	const ENCODINGS = [
		...['windows-1254', 'windows-1252', 'windows-1251', 'iso-8859-2', 'iso-8859-14', 'euc-kr'],
		...['koi8-r', 'koi8-u', 'ibm866', 'macintosh', 'x-mac-cyrillic'], // (a range of Persian digits is none in these)
	];

	test.each(ENCODINGS)('%s', (encoding) => {
		expect(PROBE(loadChanged((bytes) => new TextDecoder(encoding).decode(bytes)))).toEqual(PROBED);
	});

	// A minifier writes '\u0130' in a text as the letter itself
	test.each(ENCODINGS)('%s, when a minifier has written the letters themselves', (encoding) => {
		const texts = /(?<=[[(:=,?+ \t])'(?:[^'\\\n]|\\.)*'/g;
		let changed = 0;
		const minified = (bytes) => {
			const code = bytes
				.toString('utf8')
				.replace(/\/\*[\s\S]*?\*\//g, '')
				.replace(/^\s*\/\/.*$/gm, '')
				.replace(texts, (text) =>
					text.replace(/(?<!\\)((?:\\\\)*)\\u([\da-f]{4})/gi, (all, backslashes, hex) => {
						changed++;
						return ['27', '5c', '0a', '0d'].includes(hex.slice(2)) ? all : backslashes + String.fromCharCode(Number.parseInt(hex, 16));
					}),
				);
			return new TextDecoder(encoding).decode(Buffer.from(code, 'utf8'));
		};
		expect(PROBE(loadChanged(minified))).toEqual(PROBED);
		expect(changed).toBeGreaterThan(3);
	});
});

// Rollup takes the constructors of Intl for ones without an effect and removes a call whose result nobody uses. The check of a
// language was such a call: config() then took what made every later call throw
test('no call is only there to throw', () => {
	const alone = sources.flatMap((file) => fs.readFileSync(path.join(ROOT, file), 'utf8').match(/^\s*new [\w.]+\(.*\);$/gm) ?? []);
	expect(alone).toEqual([]);
});

// uglify-js, Babel in its loose mode and others make `'' + value` of `${value}`. That asks valueOf() first, which is a number for the
// dates of Luxon
test('the text of an object does not depend on how a tool writes a template', () => {
	const { DateTime } = require('luxon');
	const kk_date = loadChanged((bytes) => bytes.toString('utf8').replace(/`\$\{([\w.]+)\}`/g, "('' + $1)"));
	expect(new kk_date(DateTime.fromMillis(1724409045123)).getTime()).toBe(1724409045123);
	expect(() => new kk_date(Symbol('2024-08-23'))).toThrow('Invalid Date');
});

// uglify-js, "bun build --format=cjs", the Closure Compiler and Rollup with { strict: false } leave it out. Without it, a frozen object
// ignores an assignment without a word
test("a frozen date throws without 'use strict' as well", () => {
	const kk_date = loadChanged((bytes) => bytes.toString('utf8').replace(/^'use strict';$/gm, ''));
	const frozen = Object.freeze(new kk_date('2024-08-23T00:00:00Z'));
	for (const change of [() => frozen.add(1, 'days'), () => frozen.set('days', 5), () => frozen.startOf('months'), () => frozen.endOf('years')]) {
		expect(change).toThrow(/^Cannot assign to read only property 'date'/);
	}
	expect(frozen.toISOString()).toBe('2024-08-23T00:00:00.000Z');
	expect(new kk_date('2024-08-23T00:00:00Z').add(1, 'days').toISOString()).toBe('2024-08-24T00:00:00.000Z');
});

// It keeps the timer that prepares the names, and Node.js then forgets every later one of the application: a program that waited for one
// ended at once, with the code 0
test('an application started from a snapshot of Node.js keeps its timers', () => {
	const directory = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kk-date-snapshot-')));
	try {
		// (a snapshot is made from one file)
		const nameOf = (file) => `/${file.split(path.sep).join('/')}`;
		const modules = sources.map(
			(file) => `${JSON.stringify(nameOf(file))}: function (exports, require, module) {${fs.readFileSync(path.join(ROOT, file), 'utf8')}\n}`,
		);
		const program = `
			const files = {${modules.join(',\n')}};
			const loaded = {};
			const load = (file) => {
				if (!loaded[file]) {
					const module = (loaded[file] = { exports: {} });
					const { join, dirname } = require('node:path').posix;
					const find = (id) => ['', '.js', '/index.js'].map((end) => join(dirname(file), id) + end).find((name) => files[name]);
					files[file](module.exports, (id) => (id[0] === '.' ? load(find(id)) : require(id)), module);
				}
				return loaded[file].exports;
			};
			const kk_date = load(${JSON.stringify(nameOf('index.js'))});
			require('node:v8').startupSnapshot.setDeserializeMainFunction(() => {
				const date = new kk_date('2024-08-23 10:30', { timezone: 'UTC' }).toISOString();
				setTimeout(() => console.log(date, 'and the timer'), 1500);
			});`;
		fs.writeFileSync(path.join(directory, 'program.js'), program);
		const node = (...args) => spawnSync(process.execPath, ['--snapshot-blob', 'blob', ...args], { cwd: directory, encoding: 'utf8' });
		expect(node('--build-snapshot', 'program.js')).toMatchObject({ status: 0, signal: null });
		const { stdout, status } = node();
		expect([stdout, status]).toEqual(['2024-08-23T10:30:00.000Z and the timer\n', 0]);
	} finally {
		fs.rmSync(directory, { recursive: true, force: true });
	}
});

// Node.js forgets the later timers of an application that was started from a snapshot with one in it. (Whether it does depends on how long it
// took to build the snapshot: it only forgets those that end after the kept one. So the timers are counted.)
test('kk-date starts no timer while a snapshot of Node.js is built', () => {
	const directory = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kk-date-timers-')));
	try {
		// (a snapshot is made from one file)
		const files = [
			'index.js',
			'constants.js',
			'nope-redis.js',
			...fs.readdirSync(path.join(ROOT, 'src'), { recursive: true }).map((name) => `src/${name}`),
		]
			.map((name) => name.split(path.sep).join('/'))
			.filter((name) => name.endsWith('.js'));
		const modules = files.map((name) => `'/${name}': function (exports, require, module) {${fs.readFileSync(path.join(ROOT, name), 'utf8')}\n}`);
		const program = `
			const original = setTimeout;
			let timers = 0;
			// (kk-date takes one with this property for that of Node.js)
			globalThis.setTimeout = Object.assign((...args) => { timers++; return original(...args); }, {
				[Symbol.for('nodejs.util.promisify.custom')]: original[Symbol.for('nodejs.util.promisify.custom')],
			});
			const files = {${modules.join(',\n')}};
			const loaded = {};
			const { join, dirname } = require('node:path').posix;
			const load = (file) => {
				if (!loaded[file]) {
					const module = (loaded[file] = { exports: {} });
					const find = (id) => ['', '.js', '/index.js'].map((end) => join(dirname(file), id) + end).find((name) => files[name]);
					files[file](module.exports, (id) => (id[0] === '.' ? load(find(id)) : require(id)), module);
				}
				return loaded[file].exports;
			};
			const kk_date = load('/index.js');
			console.log(new kk_date('2024-08-23 10:30', { timezone: 'UTC' }).toISOString(), timers);`;
		fs.writeFileSync(path.join(directory, 'program.js'), program);
		const node = (...args) => spawnSync(process.execPath, [...args, 'program.js'], { cwd: directory, encoding: 'utf8' }).stdout;
		expect(node('--snapshot-blob', 'blob', '--build-snapshot')).toBe('2024-08-23T10:30:00.000Z 0\n');
		expect(node()).toBe('2024-08-23T10:30:00.000Z 1\n'); // (the counter works: usually it starts one)
	} finally {
		fs.rmSync(directory, { recursive: true, force: true });
	}
});

// The methods of a class are strict, those of the function a tool makes of it for older browsers only where the file says so. In others, an
// assignment to a frozen object is ignored
test('a frozen date does not ignore tz() and config() where a tool has made a function of the class', () => {
	const file = path.join(__dirname, '..', 'src', 'kk-date.js');
	const { ES5 } = typescript.ScriptTarget;
	const { CommonJS } = typescript.ModuleKind;
	const { outputText } = typescript.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ES5, module: CommonJS } });
	expect(outputText).toMatch(/^\s*function KkDate\(/m); // (the tool has done it)
	expect(outputText).not.toMatch(/^\s*class /m);
	const module = { exports: {} };
	const run = vm.runInThisContext(`(function (exports, require, module) {${outputText}\n})`, { filename: file });
	run(module.exports, (id) => require(path.resolve(path.dirname(file), id)), module);
	const KkDate = module.exports;
	expect(new KkDate(0).tz('Asia/Tokyo').config({ locale: 'de' }).format('dddd HH:mm')).toBe('Donnerstag 09:00'); // (it works)
	const frozen = Object.freeze(new KkDate(0).tz('UTC'));
	for (const change of [() => frozen.tz('Asia/Tokyo'), () => frozen.config({ locale: 'de' })]) {
		expect(change).toThrow(/^Cannot assign to read only property 'temp_config'/);
	}
	expect(frozen.format('dddd HH:mm')).toBe('Thursday 00:00');
});
