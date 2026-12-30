const { describe, test, expect, beforeAll, afterAll } = require('@jest/globals');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// What npm publishes: `files` in package.json is a whitelist, so a new source file that it does not
// cover breaks the published package while every other test still passes, and a pattern that is too
// wide ships development files. These tests look at the real tarball.
const ROOT = path.join(__dirname, '..');
const METADATA = ['LICENSE', 'README.md', 'THIRD-PARTY-LICENSES.txt', 'index.d.ts', 'package.json'];
const ENTRY_POINTS = ['index.js', 'functions.js', 'constants.js', 'nope-redis.js'];

let directory;
let packed;
let installed;

// files under `root` that Node loads for the entry points, in a process of its own
function loadedFiles(root) {
	const script = `for (const file of ${JSON.stringify(ENTRY_POINTS)}) require(${JSON.stringify(root)} + '/' + file);
		process.stdout.write(JSON.stringify(Object.keys(require.cache)));`;
	const files = JSON.parse(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' }));
	return files.map((file) => path.relative(root, file).split(path.sep).join('/')).sort();
}

beforeAll(() => {
	directory = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kk-date-pack-')));
	// (npm is a script on Windows, which only a shell starts, and a shell would divide a path with a space)
	const output = execFileSync('npm', ['pack', '--json', '--ignore-scripts', '--loglevel=error'], {
		cwd: ROOT,
		encoding: 'utf8',
		env: { ...process.env, npm_config_pack_destination: directory },
		shell: process.platform === 'win32',
		stdio: ['ignore', 'pipe', 'inherit'], // (npm says there why it fails)
	});
	const report = Object.values(JSON.parse(output))[0];
	packed = report.files.map((file) => file.path).sort();
	// (without a path: for some versions of tar, what stands in front of a colon is the name of another computer)
	execFileSync('tar', ['-xzf', fs.readdirSync(directory).find((name) => name.endsWith('.tgz'))], { cwd: directory });
	installed = path.join(directory, 'package');
}, 60000);

afterAll(() => {
	fs.rmSync(directory, { recursive: true, force: true });
});

describe('the npm package', () => {
	test('contains the metadata and exactly the files the library loads', () => {
		const loaded = loadedFiles(ROOT);
		expect(loaded).toEqual(expect.arrayContaining(ENTRY_POINTS));
		expect(loaded.filter((file) => file.startsWith('src/')).length).toBeGreaterThan(20);
		expect(packed).toEqual([...METADATA, ...loaded].sort());
	});

	// The licence of the data of CLDR wants its notice in every copy
	test('has the licence of the data that others have made', () => {
		const read = (file) => fs.readFileSync(path.join(installed, file), 'utf8');
		const foreign = packed.filter((file) => file.endsWith('.js') && read(file).includes('©'));
		expect(foreign).toEqual(['src/locale/min-weekdays.js']);
		const licences = read('THIRD-PARTY-LICENSES.txt');
		for (const file of foreign) {
			expect(read(file)).toContain('see THIRD-PARTY-LICENSES.txt');
			expect(licences).toContain(file);
		}
		expect(licences).toMatch(/^UNICODE LICENSE V3\n\nCOPYRIGHT AND PERMISSION NOTICE\n\nCopyright © 2004-2025 Unicode, Inc\.\n/m);
		expect(licences).toContain('Permission is hereby granted, free of charge');
		expect(licences).toMatch(/authorization of the copyright holder\.\n/);
		expect(JSON.parse(read('package.json')).license).toBe('MIT'); // (that of kk-date itself)
	});

	// The README names Chrome 80, Firefox 78 and Safari 14. There is no build that would translate newer syntax: one
	// "??=" (Chrome 85) and those browsers do not load the package at all
	test('is written in JavaScript the oldest supported browsers read', () => {
		const NEWER = {
			'logical assignment': /(?:\?\?|\|\||&&)=/,
			'numeric separator': /\b\d+_\d/,
			'private member': /\bthis\.#|^\s*(?:static\s+)?#\w/m,
			'static block': /\bstatic\s*\{/,
			lookbehind: /\(\?<[=!]/,
			'regular expression flag': /\/[gimsuy]*[dv][gimsuy]*[.,;)]/,
			method: /\.(?:at|replaceAll|findLast|findLastIndex|toSorted|toReversed|toSpliced|with|groupBy|isWellFormed)\(|Object\.hasOwn\b|structuredClone/,
		};
		const found = [];
		for (const file of packed.filter((name) => name.endsWith('.js'))) {
			const code = fs
				.readFileSync(path.join(installed, file), 'utf8')
				.replace(/\/\*[\s\S]*?\*\//g, '')
				.replace(/^\s*\/\/.*$/gm, '');
			for (const [what, pattern] of Object.entries(NEWER)) {
				const match = pattern.exec(code);
				if (match !== null) {
					found.push(`${file}: ${what} ${match[0].trim()}`);
				}
			}
		}
		expect(found).toEqual([]);
		expect(packed.length).toBeGreaterThan(30);
	});

	// For browsers, a bundler puts the files together. It has nothing to put in for a module of Node.js: it stops, or needs a setting
	test('loads its own files and nothing else, no module of Node.js either', () => {
		const LOADING = /\b(?:require|import|export\b[^'"`;]*\bfrom)\b[^'"`;]*(?:(['"`])(.*?)\1)?/g;
		const namesIn = (source) => {
			const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
			return [...code.matchAll(LOADING)].map((match) => match[2]);
		};
		for (const [code, ...names] of [
			["const { a } = require('./a').b; const v8 = require('node:v8');", './a', 'node:v8'],
			["import fs, { join } from 'fs'; import 'path'; export * from \"os\";", 'fs', 'path', 'os'],
			["type A = import('url').URL; const b = await import('../b');\n\t// require('c')", 'url', '../b'],
			['const load = require; require(name);', undefined, undefined],
		]) {
			expect(namesIn(code)).toEqual(names);
		}

		const others = [];
		let count = 0;
		for (const file of packed.filter((name) => /\.(?:js|d\.ts)$/.test(name))) {
			for (const name of namesIn(fs.readFileSync(path.join(installed, file), 'utf8'))) {
				count++;
				const target = path.posix.join(path.posix.dirname(file), `${name}`);
				if (!/^\.\.?\//.test(name) || ![target, `${target}.js`, `${target}/index.js`].some((own) => packed.includes(own))) {
					others.push(`${file}: ${name}`);
				}
			}
		}
		expect(others).toEqual([]);
		expect(count).toBeGreaterThan(100);
	});

	// Node.js reads the names of a CommonJS file without running it, and stops at the first value it does not understand
	test('every name of an entry point can be imported on its own', () => {
		const script = `
			import { createRequire } from 'node:module';
			import { pathToFileURL } from 'node:url';
			const require = createRequire(import.meta.url);
			const missing = {};
			for (const file of ${JSON.stringify(ENTRY_POINTS)}) {
				const names = Object.keys(await import(pathToFileURL(${JSON.stringify(installed)} + '/' + file)));
				missing[file] = Object.keys(require(${JSON.stringify(installed)} + '/' + file)).filter((name) => !names.includes(name));
			}
			process.stdout.write(JSON.stringify(missing));`;
		const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', cwd: directory });
		expect(JSON.parse(output)).toEqual(Object.fromEntries(ENTRY_POINTS.map((file) => [file, []])));
	});

	test('can be imported by its name, from an ES module and from CommonJS', () => {
		const project = path.join(directory, 'project');
		fs.mkdirSync(path.join(project, 'node_modules'), { recursive: true });
		fs.symlinkSync(installed, path.join(project, 'node_modules', 'kk-date'), 'junction'); // (the kind that needs no rights on Windows)
		const show = `console.log(JSON.stringify([kk_date.isValid('2024-08-23', 'YYYY-MM-DD'), new kk_date(0).toISOString(), new immutable(0).add(1, 'days').toISOString()]));`;
		const files = {
			'module.mjs': `import kk_date, { immutable } from 'kk-date'; ${show}`,
			'common.cjs': `const kk_date = require('kk-date'); const { immutable } = kk_date; ${show}`,
			'parts.cjs': `const { format_types } = require('kk-date/constants'); console.log(JSON.stringify([typeof require('kk-date/functions'), typeof require('kk-date/nope-redis'), typeof format_types]));`,
		};
		const output = {};
		for (const [name, code] of Object.entries(files)) {
			fs.writeFileSync(path.join(project, name), code);
			output[name] = JSON.parse(execFileSync(process.execPath, [name], { cwd: project, encoding: 'utf8' }));
		}
		const expected = [true, '1970-01-01T00:00:00.000Z', '1970-01-02T00:00:00.000Z'];
		expect(output).toEqual({ 'module.mjs': expected, 'common.cjs': expected, 'parts.cjs': ['object', 'object', 'object'] });
	});

	test('every file in src/ is used', () => {
		const sources = fs.readdirSync(path.join(ROOT, 'src'), { recursive: true, withFileTypes: true });
		const files = sources.filter((entry) => entry.isFile() && entry.name !== '.DS_Store');
		const names = files.map((entry) => path.relative(ROOT, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'));
		expect(names.sort()).toEqual(loadedFiles(ROOT).filter((file) => file.startsWith('src/')));
	});

	test('works after unpacking, without anything else from the repository', () => {
		expect(loadedFiles(installed)).toEqual(packed.filter((file) => file.endsWith('.js')));
		const script = `const kk_date = require(${JSON.stringify(installed)});
			kk_date.setTimezone('Europe/Istanbul');
			const date = new kk_date('2024-08-19 23:50:59');
			process.stdout.write(JSON.stringify([
				date.toISOString(), date.add(1, 'months').tz('America/New_York').format('dddd, DD MMMM YYYY HH:mm'),
				kk_date.isValid('2024-02-30', 'YYYY-MM-DD', true), kk_date.duration(90, 'minutes').hours,
			]));`;
		// 23:50:59 in Istanbul (UTC+3); a month later the same wall clock, 16:50 in New York (EDT, UTC-4)
		expect(JSON.parse(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' }))).toEqual([
			'2024-08-19T20:50:59.000Z',
			'Thursday, 19 September 2024 16:50',
			false,
			1,
		]);
	});
});

// What other programs may load. A name that is gone is a change for them: it belongs in the changelog
test.each([
	[
		'functions',
		[
			'ABSOLUTE_FORMATS',
			'absFloor',
			'boundedSet',
			'captureWallForParse',
			'checkTimezone',
			'compileFormat',
			'compileValidator',
			'configuredLanguage',
			'convertToTimezone',
			'daysInMonth',
			'duration',
			'ensureToday',
			'format_validators',
			'getAvailableTimezones',
			'getCompiledTemplate',
			'getDayOfWeek',
			'getDayOfYear',
			'getIsoWeekInfo',
			'getLocaleWeekInfo',
			'getMonthNumber',
			'getOrdinal',
			'getTimezoneAbbreviation',
			'getTimezoneInfo',
			'getTimezoneLongName',
			'getTimezoneOffset',
			'getWeekdayIndex',
			'isDST',
			'isNameOfForm',
			'isRealDate',
			'isUtcZone',
			'isValidDayName',
			'keepSystemOffset',
			'localFromFields',
			'num2',
			'num4',
			'offsetAt',
			'parseTemplateFields',
			'parseToday',
			'parseWithTimezone',
			'resetParseCapture',
			'setWallCapture',
			'strictTemplateCheck',
			'systemOffsetAt',
			'takeLocaleNamesUsed',
			'takeParsedToday',
			'takeParsedWall',
			'toWallClock',
			'tryParseTextDate',
			'validateDynamicTemplate',
			'wallClockToInstant',
		],
	],
	['nope-redis', ['SERVICE_KILL_SYNC', 'SERVICE_START', 'config', 'countAsMiss', 'flushAll', 'getItem', 'setItemSync', 'stats']],
	[
		'constants',
		[
			'COMMON_TIMEZONES',
			'compiled_templates',
			'dateTimezone',
			'day_numbers',
			'displayed_names',
			'fallback_formatters',
			'format_derived_flags',
			'format_part_types',
			'format_types',
			'format_types_regex',
			'format_types_regex_cache',
			'global_config',
			'iso6391_languages',
			'long_timezone_cache',
			'month_numbers',
			'ordinal_suffix',
			'other_languages',
			'systemTimezone',
			'timeInMilliseconds',
			'timezone_abbreviation_cache',
			'timezone_cache',
			'timezone_check_cache',
			'timezone_long_name_cache',
			'zonesWithShortPeriods',
		],
	],
])('kk-date/%s has all of its names', (file, names) => {
	const exported = require(`../${file}`);
	expect(Object.keys(exported).sort()).toEqual(names);
	expect(names.filter((name) => exported[name] === undefined)).toEqual([]);
});
