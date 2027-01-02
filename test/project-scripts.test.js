const { describe, test, expect, beforeEach, afterEach } = require('@jest/globals');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const moment = require('moment-timezone');
const { runInZone } = require('./helpers/run-in-zone');

// The scripts of the project in a copy of their own: they write into the documentation, and one starts all tests.
const ROOT = path.join(__dirname, '..');
const readOf = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

let project;
beforeEach(() => {
	project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kk-date-scripts-')));
	for (const directory of ['scripts', 'docs', 'temp', 'node_modules/jest/bin']) {
		fs.mkdirSync(path.join(project, directory), { recursive: true });
	}
});
afterEach(() => {
	fs.rmSync(project, { recursive: true, force: true });
});

const write = (file, content) => fs.writeFileSync(path.join(project, file), content);
const read = (file) => fs.readFileSync(path.join(project, file), 'utf8');

function runScript(name, args = [], temporary = path.join(project, 'temp')) {
	fs.copyFileSync(path.join(ROOT, 'scripts', name), path.join(project, 'scripts', name));
	const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(project, 'scripts', name), ...args], {
		cwd: project,
		encoding: 'utf8',
		// (the second and the third are for Windows; npm would leave its compiled code there)
		env: { ...process.env, TMPDIR: temporary, TEMP: temporary, TMP: temporary, NODE_DISABLE_COMPILE_CACHE: '1' },
	});
	return { status, stdout, stderr };
}

describe('scripts/update-benchmark-docs.js', () => {
	const SCENARIOS = ['Date Creation & Formatting', 'Time Operations', 'Timezone Conversions', 'Complex Operations'];
	const same = (value) => Object.fromEntries(SCENARIOS.map((name) => [name, value]));

	/** The contents of a region between the markers. */
	const region = (file, id) => read(file).split(`<!-- BENCH:${id} -->\n`)[1].split(`\n<!-- /BENCH:${id} -->`)[0].split('\n');
	/** Everything but the regions and the two badges. */
	const surroundings = (text) =>
		text.replace(/(<!-- BENCH:([\w-]+) -->)[\s\S]*?(<!-- \/BENCH:\2 -->)/g, '$1$3').replace(/tests-\d+%20|coverage-\d+%25/g, '');

	const sequential = {
		type: 'sequential',
		scenarios: same({ 'kk-date': 100, Moment: 1000.4, 'Day.js': 640, Luxon: 750 }),
		overall: { 'kk-date': { ms: 400 }, Moment: { ms: 4001.6 }, 'Day.js': { ms: 2560 }, Luxon: { ms: 3000 } },
	};
	const comprehensive = {
		type: 'comprehensive',
		tests: [
			{ group: 'Parsing', name: 'DD.MM.YYYY', us: { 'kk-date': 0.2, Moment: 4, 'Day.js': 1.8, Luxon: 7 } },
			{ group: 'Parsing', name: 'dddd, DD MMMM YYYY', us: { 'kk-date': 1, Moment: 41.1, 'Day.js': null, Luxon: 15.4 } },
		],
		newDays: [
			{ name: '1 day apart', us: { 'kk-date': 1.5, Moment: 3, 'Day.js': 70, Luxon: 11, 'Date / Intl': 1.6, Temporal: 2.2 } },
			{ name: '9 days apart', us: { 'kk-date': 6, Moment: 3, 'Day.js': null, Luxon: 11, 'Date / Intl': 1.6, Temporal: null } },
		],
		timesKkDate: { Moment: 12.34, 'Day.js': 6.4, Luxon: 15.5 },
		slowerThan: [{ test: 'Timezone conversion: new days, 9 days apart', libraries: ['Moment'] }],
		platform: [
			{ name: 'add 15 minutes', us: { 'kk-date': 0.19, 'Date / Intl': 0.07, Temporal: 0.89 } },
			{ name: 'add 1 month in a timezone', us: { 'kk-date': 0.71, 'Date / Intl': null, Temporal: 2.23 } },
		],
		cache: { repeated: { withoutUs: 1, withUs: 0.2 }, distinct: { withoutUs: 1, withUs: 2.5 } },
		format: { distinctUs: 0.35, repeatedUs: 0.13 },
		memory: { 'kk-date': 160, Moment: 456, 'Day.js': 304, Luxon: 680 },
		size: { 'kk-date': 96256, Moment: 79872, 'Day.js': 7168, Luxon: 59392 },
	};
	const coverage = { type: 'coverage', tests: 2345, statements: 100, branches: 99.9, functions: 100, lines: 100 };

	/** Runs the script on the documentation of the project with these results. */
	function refresh(...results) {
		for (const file of ['README.md', 'docs/PERFORMANCE.md']) {
			fs.copyFileSync(path.join(ROOT, file), path.join(project, file));
		}
		const files = results.map((result, i) => {
			write(`result${i}.json`, JSON.stringify(result));
			return `result${i}.json`;
		});
		return runScript('update-benchmark-docs.js', files);
	}

	test('writes every table between its markers and changes nothing else', () => {
		const ids = (file) => [...fs.readFileSync(path.join(ROOT, file), 'utf8').matchAll(/<!-- BENCH:([\w-]+) -->/g)].map((match) => match[1]);
		expect(ids('README.md')).toEqual(['readme-why', 'readme-seq', 'readme-memory']);
		expect(ids('docs/PERFORMANCE.md')).toEqual(['perf-metrics', 'perf-seq', 'perf-tests', 'perf-new-days', 'perf-platform', 'perf-cache']);

		expect(refresh(comprehensive, sequential, coverage)).toEqual({
			status: 0,
			stdout: 'Benchmark docs refreshed: README.md, docs/PERFORMANCE.md\n',
			stderr: '',
		});
		for (const file of ['README.md', 'docs/PERFORMANCE.md']) {
			expect(surroundings(read(file))).toBe(surroundings(fs.readFileSync(path.join(ROOT, file), 'utf8')));
		}
		expect(read('README.md')).toContain('badge/tests-2345%20passed-');
		expect(read('README.md')).toContain('badge/coverage-99%25-');
		expect(region('README.md', 'readme-why')).toEqual([
			'- **⚡ Fast** - The fastest library, or within 5% of it, in 3 of 4 single operations and 4 of 4 sequential scenarios of our benchmarks',
		]);
		expect(region('README.md', 'readme-memory').slice(2)).toEqual([
			'| kk-date | ~160 bytes | 94 KB |',
			'| Moment.js | ~456 bytes | 78 KB |',
			'| Day.js | ~304 bytes | 7 KB |',
			'| Luxon | ~680 bytes | 58 KB |',
		]);
		const rows = SCENARIOS.map((name) => `| **${name}** | **100ms** | 1000ms | 640ms | 750ms | **6.4x faster** than Day.js |`);
		expect(region('README.md', 'readme-seq').slice(2)).toEqual(rows);
		expect(region('docs/PERFORMANCE.md', 'perf-seq').slice(2)).toEqual([
			...rows,
			'| **Overall** | 0.40s | 4.00s | 2.56s | 3.00s | **6.4x faster** than Day.js |',
		]);
		expect(region('docs/PERFORMANCE.md', 'perf-metrics')).toEqual([
			'- **Single operations**: Moment.js takes 12.3x, Day.js 6.4x, and Luxon 15.5x as long (geometric mean of 2 tests)',
			'- **Slower** in "Timezone conversion: new days, 9 days apart" (Moment.js)',
		]);
		expect(region('docs/PERFORMANCE.md', 'perf-tests').slice(2)).toEqual([
			'| Parsing | `DD.MM.YYYY` | 0.20 | 4.00 | 1.80 | 7.00 | **9.0x faster** than Day.js |',
			'| Parsing | `dddd, DD MMMM YYYY` | 1.00 | 41.1 | – | 15.4 | **15.4x faster** than Luxon |',
		]);
		expect(region('docs/PERFORMANCE.md', 'perf-new-days')).toEqual([
			'| Days | kk-date | Moment.js | Day.js | Luxon | Date / Intl | Temporal |',
			'|------|---------|-----------|--------|-------|-------------|----------|',
			'| 1 day apart | **1.50** | 3.00 | 70.0 | 11.0 | 1.60 | 2.20 |',
			'| 9 days apart | 6.00 | 3.00 | – | 11.0 | **1.60** | – |',
		]);
		expect(region('docs/PERFORMANCE.md', 'perf-platform').slice(2)).toEqual([
			'| add 15 minutes | 0.19 | **0.07** | 0.89 |',
			'| add 1 month in a timezone | **0.71** | – | 2.23 |',
		]);
		expect(region('docs/PERFORMANCE.md', 'perf-cache')).toEqual([
			'- Parsing the same texts again and again: **5.0x faster** with `caching()` (1.00 µs → 0.20 µs)',
			'- Parsing texts that hardly ever repeat: **2.5x slower** with `caching()` (1.00 µs → 2.50 µs) — leave it off for them',
			'- Converting and formatting the same dates again (always cached, no setting): 0.35 µs → 0.13 µs',
		]);
	});

	test('a library that is left out of a scenario neither wins nor loses it, and has no total', () => {
		const left = { ...sequential.scenarios['Timezone Conversions'], 'Day.js': null };
		const partial = {
			...sequential,
			scenarios: { ...sequential.scenarios, 'Timezone Conversions': left },
			overall: { ...sequential.overall, 'Day.js': { ms: null } },
		};
		expect(refresh(comprehensive, partial)).toMatchObject({ status: 0, stderr: '' });
		expect(region('docs/PERFORMANCE.md', 'perf-seq').slice(4)).toEqual([
			'| **Timezone Conversions** | **100ms** | 1000ms | – | 750ms | **7.5x faster** than Luxon |',
			'| **Complex Operations** | **100ms** | 1000ms | 640ms | 750ms | **6.4x faster** than Day.js |',
			'| **Overall** | 0.40s | 4.00s | – | 3.00s | **7.5x faster** than Luxon |',
		]);
		expect(region('README.md', 'readme-why')[0]).toContain('and 4 of 4 sequential scenarios');
	});

	test('a scenario that another library wins is named', () => {
		const lost = {
			...sequential,
			scenarios: { ...sequential.scenarios, 'Time Operations': { 'kk-date': 100, Moment: 900, 'Day.js': 50, Luxon: 800 } },
		};
		expect(refresh(comprehensive, lost)).toMatchObject({ status: 0, stderr: '' });
		expect(region('docs/PERFORMANCE.md', 'perf-seq')[3]).toBe(
			'| **Time Operations** | 100ms | 900ms | **50ms** | 800ms | **2.0x slower** than Day.js |',
		);
		expect(region('README.md', 'readme-why')[0]).toContain('and 3 of 4 sequential scenarios');
		expect(region('docs/PERFORMANCE.md', 'perf-metrics')[1]).toBe(
			'- **Slower** in "Timezone conversion: new days, 9 days apart" (Moment.js) and "Time Operations"',
		);
	});

	test('less than 5% is no difference, in the sentences as in the tables', () => {
		const withDayjs = (ms) => ({
			...sequential,
			scenarios: { ...sequential.scenarios, 'Time Operations': { 'kk-date': 100, Moment: 900, 'Day.js': ms, Luxon: 800 } },
		});
		refresh(comprehensive, withDayjs(97), coverage);
		expect(region('docs/PERFORMANCE.md', 'perf-seq').join('\n')).toContain('as fast as Day.js');
		expect(region('README.md', 'readme-why')[0]).toContain('and 4 of 4 sequential scenarios');
		expect(read('docs/PERFORMANCE.md')).not.toContain('"Time Operations"');
		refresh(comprehensive, withDayjs(94), coverage);
		expect(region('README.md', 'readme-why')[0]).toContain('and 3 of 4 sequential scenarios');
	});
});

describe('scripts/coverage.js', () => {
	// In the place of Jest: notes the timezone, and either fails or leaves the two files the script reads
	const JEST = `
		const fs = require('node:fs');
		const option = (name) => process.argv.find((argument) => argument.startsWith(name + '=')).slice(name.length + 1);
		fs.appendFileSync('runs', process.env.TZ + '\\n');
		if (process.env.TZ === fs.readFileSync('fails-in', 'utf8')) process.exit(1);
		fs.writeFileSync(option('--outputFile'), JSON.stringify({ numPassedTests: 7 }));
		const line = (number) => ({ start: { line: number, column: 0 }, end: { line: number, column: 1 } });
		// (a line for each timezone, and one that only runs where the file says so)
		const zones = ['America/St_Johns', 'UTC', 'America/Recife', fs.existsSync('runs-in') ? fs.readFileSync('runs-in', 'utf8') : 'UTC'];
		const s = Object.fromEntries(zones.map((zone, i) => [i, zone === process.env.TZ ? 1 : 0]));
		const statementMap = { 0: line(1), 1: line(2), 2: line(3), 3: line(4) };
		const file = { path: process.cwd() + '/index.js', statementMap, fnMap: {}, branchMap: {}, s, f: {}, b: {} };
		fs.writeFileSync(option('--coverageDirectory') + '/coverage-final.json', JSON.stringify({ [file.path]: file }));
	`;
	beforeEach(() => {
		write('node_modules/jest/bin/jest.js', JEST);
		fs.symlinkSync(
			path.dirname(require.resolve('istanbul-lib-coverage/package.json')),
			path.join(project, 'node_modules', 'istanbul-lib-coverage'),
			'junction',
		);
	});

	test('adds up three timezones and leaves only what it was asked for', () => {
		write('fails-in', '');
		expect(runScript('coverage.js', ['--json', 'coverage.json'])).toMatchObject({ status: 0, stderr: '' });
		expect(read('runs')).toBe('America/St_Johns\nUTC\nAmerica/Recife\n');
		expect(JSON.parse(read('coverage.json'))).toEqual({ type: 'coverage', tests: 7, statements: 100, branches: 100, functions: 100, lines: 100 });
		expect(fs.readdirSync(path.join(project, 'temp'))).toEqual([]);
	});

	test('fails when a line runs in none of them, and names it', () => {
		write('fails-in', '');
		write('runs-in', 'Asia/Tokyo');
		const { status, stdout } = runScript('coverage.js', ['--json', 'coverage.json']);
		expect(status).toBe(1);
		expect(stdout.split('\n').slice(0, 2)).toEqual(['index.js: no test runs line 4', 'statements     75% (3 of 4, at least 100%)']);
	});

	test('stops at a failing test, writes no result and removes its files', () => {
		write('fails-in', 'UTC');
		expect(runScript('coverage.js', ['--json', 'coverage.json'])).toEqual({
			status: 1,
			stdout: '',
			stderr: 'Tests failed with the system timezone UTC.\n',
		});
		expect(read('runs')).toBe('America/St_Johns\nUTC\n');
		expect(fs.existsSync(path.join(project, 'coverage.json'))).toBe(false);
		expect(fs.readdirSync(path.join(project, 'temp'))).toEqual([]);
	});
});

describe('the scripts of the package', () => {
	const link = (name) => {
		fs.mkdirSync(path.dirname(path.join(project, 'node_modules', name)), { recursive: true });
		fs.symlinkSync(path.dirname(require.resolve(`${name}/package.json`)), path.join(project, 'node_modules', name), 'junction');
	};
	/** All files below a folder of the project. */
	const filesIn = (folder) => {
		const entries = fs.readdirSync(path.join(project, folder), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
		return entries.map((entry) => path.relative(path.join(project, folder), path.join(entry.parentPath, entry.name)).replaceAll('\\', '/')).sort();
	};

	let temporary; // (not in the project, which is copied there)
	afterEach(() => {
		fs.rmSync(temporary, { recursive: true, force: true });
	});
	beforeEach(() => {
		temporary = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kk-date-temporary-')));
		link('@babel/core');
		for (const folder of ['src/a', 'test', 'build/other', 'build/package/src']) {
			fs.mkdirSync(path.join(project, folder), { recursive: true });
		}
		write(
			'package.json',
			JSON.stringify({ name: 'a', version: '1.2.3', private: true, files: ['index.js', 'src/**/*.js'], scripts: { test: 'jest' } }),
		);
		write('README.md', '# A\n');
		write('index.js', "// The entry\nmodule.exports = require('./src/a/b');\n");
		write('src/a/b.js', 'module.exports = {\n\t// one\n\tone: 1, // (that is it)\n};\n');
		write('src/a/notes.txt', 'not for others');
		write('test/a.test.js', '// A test\n');
		write('build/other/file.txt', 'of somebody else');
		write('build/package/src/old.js', '// of the last version\n');
	});

	test('scripts/build-package.js makes its folder anew, and touches no other one', () => {
		const before = filesIn('.').filter((file) => !/^(?:build\/package|node_modules|scripts)\//.test(file));
		const contents = before.map(read);
		expect(runScript('build-package.js')).toEqual({ status: 0, stdout: `${path.join('build', 'package')}: 4 files, 0 KB\n`, stderr: '' });
		expect(filesIn('build/package')).toEqual(['README.md', 'index.js', 'package.json', 'src/a/b.js']);
		expect(read('build/package/index.js')).toBe("\nmodule.exports=require('./src/a/b');\n");
		expect(read('build/package/src/a/b.js')).toBe('module.exports={\n\none:1\n};\n');
		expect(read('build/package/README.md')).toBe('# A\n');
		expect(JSON.parse(read('build/package/package.json'))).toEqual({ name: 'a', version: '1.2.3' });
		expect(filesIn('.').filter((file) => !/^(?:build\/package|node_modules|scripts)\//.test(file))).toEqual(before);
		expect(before.map(read)).toEqual(contents);
	});

	test('scripts/build-package.js leaves no half of a package behind', () => {
		write('src/a/b.js', 'module.exports = {;\n');
		const { status, stderr } = runScript('build-package.js');
		expect(status).toBe(1);
		expect(stderr).toMatch(/SyntaxError: .*src[\\/]a[\\/]b\.js: Unexpected token \(1:18\)/);
		expect(fs.readdirSync(path.join(project, 'build'))).toEqual(['other']);
	});

	// In the place of Jest: notes where it was started, with what, and the files there, and fails when it is told to
	const JEST = `
		const fs = require('node:fs');
		const path = require('node:path');
		const files = ['index.js', 'src/a/b.js', 'src/a/notes.txt', 'test/a.test.js', 'package.json', 'build', 'node_modules/@babel/core/package.json'];
		const contentOf = (file) => (fs.existsSync(file) ? (fs.statSync(file).isFile() ? fs.readFileSync(file, 'utf8') : 'a folder') : null);
		const [, program, ...args] = process.argv;
		fs.writeFileSync(path.join(path.dirname(program), '..', '..', '..', 'run.json'), JSON.stringify({
			folder: process.cwd(), args, files: Object.fromEntries(files.map((file) => [file, contentOf(file)])),
		}));
		process.exit(args.includes('--fails') ? 3 : 0);
	`;

	test('scripts/test-package.js runs the tests with the code of the package', () => {
		fs.copyFileSync(path.join(ROOT, 'scripts', 'build-package.js'), path.join(project, 'scripts', 'build-package.js'));
		write('node_modules/jest/bin/jest.js', JEST);
		const original = filesIn('.').map((file) => [file, read(file)]);

		expect(runScript('test-package.js', ['test/a.test.js', '--silent'], temporary)).toEqual({ status: 0, stdout: '', stderr: '' });
		const run = JSON.parse(read('run.json'));
		expect(run.files).toEqual({
			'index.js': "\nmodule.exports=require('./src/a/b');\n",
			'src/a/b.js': 'module.exports={\n\none:1\n};\n',
			'src/a/notes.txt': 'not for others',
			'test/a.test.js': '// A test\n',
			'package.json': read('package.json'), // (with the settings of Jest)
			build: null,
			'node_modules/@babel/core/package.json': fs.readFileSync(require.resolve('@babel/core/package.json'), 'utf8'),
		});
		// its folder is gone, and the project is as it was
		expect(run.folder.startsWith(temporary)).toBe(true);
		expect(fs.readdirSync(temporary)).toEqual([]);
		expect(original.filter(([file, content]) => read(file) !== content)).toEqual([]);

		// Jest gets the arguments, and the tests that are left out, which exist
		expect(run.args.slice(1, 3)).toEqual(['test/a.test.js', '--silent']);
		const [option, modules, ...leftOut] = run.args.slice(3);
		expect([option, modules]).toEqual(['--testPathIgnorePatterns', '/node_modules/']);
		const tests = fs.readdirSync(__dirname).map((name) => `/test/${name}`);
		expect(leftOut.map((pattern) => tests.filter((name) => new RegExp(pattern).test(name)).length)).toEqual(leftOut.map(() => 1));
		expect(leftOut.length).toBeLessThan(5);

		expect(runScript('test-package.js', ['--fails'], temporary)).toEqual({ status: 3, stdout: '', stderr: '' });
	});

	// The code of the package has no comments and no space, so a text of the source is not found in it
	test('scripts/test-package.js leaves out every test that changes the text of the source', () => {
		const CHANGING = ['limits-of-the-tables', 'tables-of-the-library']; // (in test/helpers; others can use them in turn)
		const helpers = fs.readdirSync(path.join(__dirname, 'helpers')).map((name) => path.basename(name, '.js'));
		const textOf = (...names) => fs.readFileSync(path.join(__dirname, ...names), 'utf8');
		const changes = (text) =>
			helpers.some((name) => new RegExp(`\\b${name}(?:\\.js)?'`).test(text) && (CHANGING.includes(name) || changes(textOf('helpers', `${name}.js`))));
		const found = fs
			.readdirSync(__dirname)
			.filter((name) => name.endsWith('.test.js') && name !== 'project-scripts.test.js' && changes(textOf(name)));
		expect(found).toEqual(expect.arrayContaining(['limits-of-all-tables.test.js', 'small-caches.test.js']));
		const [, list] = /^const LEFT_OUT = \[\n([\s\S]*?)^\];$/m.exec(readOf('scripts/test-package.js'));
		const leftOut = [...list.matchAll(/^\t'([^']+)',/gm)].map(([, name]) => name);
		expect(found.filter((name) => !leftOut.includes(name))).toEqual([]);
	});

	// publish.yml: the tests of one job say nothing of another package, which the job before it has made
	test.each([
		['is the same', () => {}, []],
		['has another file', () => write('temp/given/src/a/b.js', 'module.exports={\n\none:2\n};\n'), ['src/a/b.js']],
		['has one more', () => write('temp/given/install.js', 'more()'), ['install.js']],
		['lacks one', () => fs.rmSync(path.join(project, 'temp', 'given', 'README.md')), ['README.md']],
		['is of another version', () => write('temp/given/package.json', '{"name":"a","version":"1.2.2"}'), ['package.json']],
	])('scripts/test-package.js --package takes a package only when it is what the source gives: one that %s', (_, change, expected) => {
		expect(runScript('build-package.js')).toMatchObject({ status: 0 });
		fs.renameSync(path.join(project, 'build', 'package'), path.join(project, 'temp', 'given'));
		change();
		write('node_modules/jest/bin/jest.js', JEST);
		const { status, stderr } = runScript('test-package.js', ['--package', 'temp/given', '--silent'], temporary);
		expect(fs.existsSync(path.join(project, 'run.json'))).toBe(expected.length === 0);
		expect(status).toBe(expected.length === 0 ? 0 : 1);
		const message = `This package is not what \`npm run build\` makes of this source. Other files: ${expected.map((file) => file.replaceAll('/', path.sep)).join(', ')}\n`;
		expect(stderr).toBe(expected.length === 0 ? '' : message);
		expect(fs.readdirSync(temporary)).toEqual([]);
	});
});

describe('scripts/generate-daylight-exceptions.js', () => {
	const TABLE = 'src/timezone/daylight-exceptions.js';
	const ROW_REGEX = /'([a-z0-9_+/ -]+)',\s*'([-+][^']+)'/g;
	const rowsOf = (text) => [...text.matchAll(ROW_REGEX)].map(([, names, periods]) => [names, periods]);
	const { zones } = JSON.parse(readOf('test/fixtures/iana-periods.json'));

	/** The periods of a timezone in the fixture, which has them up to 2027: [from in seconds, offset in seconds, whether it is daylight saving time]. */
	function inDatabase(name) {
		const { types, times } = zones.find(({ names }) => names.split(' ').includes(name));
		let from = Date.UTC(1900, 0, 1) / 1000;
		return times.split(' ').map((entry) => {
			const [after, type] = entry.split(':');
			from += Number.parseInt(after, 36);
			return [from, types[type][0], types[type][2] === 1];
		});
	}

	/** Those of New York up to 2037, as moment has them. */
	function ofNewYork() {
		const { untils, offsets, abbrs } = moment.tz.zone('America/New_York');
		return offsets.map((minutes, i) => [i === 0 ? -3e9 : untils[i - 1] / 1000, -Math.round(minutes * 60), /^E[DWP]T$/.test(abbrs[i])]);
	}

	/** A compiled file (TZif, RFC 9636): an empty block with numbers of 32 bits, and one with 64. */
	function writeCompiled(name, periods) {
		const numbers = (size, list, put) => {
			const bytes = Buffer.alloc(size * list.length);
			for (const [i, value] of list.entries()) {
				put(bytes, value, size * i);
			}
			return bytes;
		};
		const header = (times, types) =>
			Buffer.concat([
				Buffer.from('TZif2'.padEnd(20, '\0')),
				numbers(4, [0, 0, 0, times, types, 0], (bytes, count, at) => bytes.writeUInt32BE(count, at)),
			]);
		const types = [...new Set(periods.map(([, ...type]) => JSON.stringify(type)))];
		const content = [
			header(0, 0),
			header(periods.length, types.length),
			numbers(8, periods, (bytes, [from], at) => bytes.writeBigInt64BE(BigInt(from), at)),
			Buffer.from(periods.map(([, ...type]) => types.indexOf(JSON.stringify(type)))),
			numbers(6, types.map(JSON.parse), (bytes, [offset, isDaylight], at) => {
				bytes.writeInt32BE(offset, at);
				bytes[at + 4] = isDaylight ? 1 : 0;
			}),
		];
		fs.mkdirSync(path.join(project, 'zoneinfo', path.dirname(name)), { recursive: true });
		write(`zoneinfo/${name}`, Buffer.concat(content));
	}

	beforeEach(() => {
		for (const name of ['src', 'constants.js']) {
			fs.cpSync(path.join(ROOT, name), path.join(project, name), { recursive: true });
		}
		writeCompiled('America/New_York', ofNewYork());
		writeCompiled('Europe/Dublin', inDatabase('Europe/Dublin'));
	});

	test('writes the periods the offsets do not tell, and with --add keeps those of a timezone this engine does not know', () => {
		const names = ['America/Argentina/Mendoza', 'Africa/Casablanca'];
		for (const name of names) {
			writeCompiled(name, inDatabase(name));
		}
		write(TABLE, "const ROWS = [\n\t['mars/olympus', '-1950-01-01T00:00/1951-01-01T00:00@1.5'],\n];\n");
		const { status, stderr } = runScript('generate-daylight-exceptions.js', ['--add', path.join(project, 'zoneinfo')]);
		expect([status, stderr]).toEqual([0, '']);

		const expected = rowsOf(readOf(TABLE)).filter(([row]) => ['europe/dublin', ...names].some((name) => row.split(' ').includes(name.toLowerCase())));
		const found = rowsOf(read(TABLE));
		expect(found.map(([row]) => row)).toEqual(['africa/casablanca', 'america/argentina/mendoza', 'europe/dublin', 'mars/olympus']);
		expect(found.pop()).toEqual(['mars/olympus', '-1950-01-01T00:00/1951-01-01T00:00@1.5']);
		expect(found.map(([, periods]) => periods)).toEqual(expected.map(([, periods]) => periods));
		// (Morocco: without an end)
		expect(found[0][1]).toMatch(/ -2018-10-28T02:00\/@1$/);
	}, 60000);

	test.each([
		[
			'without the changes a rule tells ("slim")',
			'fat',
			() =>
				writeCompiled(
					'America/New_York',
					ofNewYork().filter(([from]) => from < Date.UTC(2030, 11, 1) / 1000),
				),
		],
		[
			'with a negative daylight time in winter',
			'rearguard',
			() =>
				writeCompiled(
					'Europe/Dublin',
					inDatabase('Europe/Dublin').map(([from, offset, isDaylight]) => [from, offset, from > 0 ? !isDaylight : isDaylight]),
				),
		],
	])('stops at files %s, before it writes anything', (_, form, change) => {
		const before = read(TABLE);
		change();
		const { status, stderr } = runScript('generate-daylight-exceptions.js', [path.join(project, 'zoneinfo')]);
		expect([status, read(TABLE) === before]).toEqual([1, true]);
		expect(stderr).toMatch(new RegExp(`Error: The files in .* are not .*"${form}"`));
	});
});

describe('the scripts that are started by name', () => {
	const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
	const started = (text) => [...text.matchAll(/\bnode ([\w./-]+\.js)/g)].map((match) => match[1]);
	const workflows = fs.readdirSync(path.join(ROOT, '.github', 'workflows')).map((name) => `.github/workflows/${name}`);

	test.each([
		['package.json', 5],
		['docs/PERFORMANCE.md', 0],
		['benchmarks/operations.js', 1],
		['benchmarks/consecutive-days.js', 1],
		['scripts/update-benchmark-docs.js', 5],
		['.github/workflows/update-benchmarks.yml', 3],
	])('%s names files that exist', (file, count) => {
		const files = started(read(file));
		expect(files).toHaveLength(count);
		expect(files.filter((name) => !fs.existsSync(path.join(ROOT, name)))).toEqual([]);
	});

	test('no other workflow starts a script of the repository', () => {
		expect(workflows.filter((file) => started(read(file)).length > 0)).toEqual(['.github/workflows/update-benchmarks.yml']);
	});

	test('the commands in the documentation are scripts of package.json', () => {
		const { scripts } = JSON.parse(read('package.json'));
		const commands = ['docs/PERFORMANCE.md', 'docs/CONTRIBUTING.md', 'docs/TESTING-GUIDE.md'].flatMap((file) =>
			[...read(file).matchAll(/npm run ([\w:-]+)/g)].map((match) => match[1]),
		);
		expect(commands).toEqual(expect.arrayContaining(['benchmark', 'benchmark:days', 'build', 'lint', 'test:coverage', 'test:package']));
		expect(commands.filter((name) => scripts[name] === undefined)).toEqual([]);
	});
});

// The source has comments, which count for the size that the README shows, and which nobody gets
test('the benchmarks measure the package, and not the source', () => {
	const loading = ['operations.js', 'consecutive-days.js'].map((file) => readOf(`benchmarks/${file}`).match(/^const \[?KkDate\]? = .*$/gm));
	expect(loading).toEqual([["const [KkDate] = load('kk-date', [publishedPackage]);"], ["const KkDate = require(require('./package'));"]]);
	expect(readOf('benchmarks/operations.js')).toContain("\nconst publishedPackage = require('./package');\n");

	// (the script that makes it is another one here, which does not take a second)
	for (const [file, code] of Object.entries({
		'benchmarks/package.js': readOf('benchmarks/package.js'),
		'scripts/build-package.js': "console.log('not for the JSON of a benchmark'); require('node:fs').writeFileSync('made', __filename);",
	})) {
		fs.mkdirSync(path.join(project, path.dirname(file)), { recursive: true });
		write(file, code);
	}
	const { stdout } = spawnSync(process.execPath, ['-p', "require('./benchmarks/package')"], { cwd: project, encoding: 'utf8' });
	expect(stdout.trim()).toBe(path.join(project, 'build', 'package'));
	expect(read('made')).toBe(path.join(project, 'scripts', 'build-package.js'));
});

// The benchmark called days new that every round formatted again, when the offsets had long been known. Now each run has
// a timezone of its own, and nothing else in the benchmark uses it
test('benchmarks/operations.js formats days that come for the first time in timezones nobody has used before', () => {
	const code = fs.readFileSync(path.join(ROOT, 'benchmarks', 'operations.js'), 'utf8');
	const [, zones] = /\nconst NEW_ZONES = (\{[\s\S]*?\n\});/.exec(code);
	const days = Number(/\nconst NEW_DAYS = (\d+);/.exec(code)[1]);
	const runs = Object.entries(new Function(`return ${zones}`)());
	expect(runs.map(([step]) => step)).toEqual(['1', '4', '9']); // days apart
	const names = runs.flatMap(([, list]) => list);
	expect(names.length).toBeGreaterThanOrEqual(3 * 6);
	expect(names.filter((name) => code.split(`'${name}'`).length !== 2)).toEqual([]); // (once in the file)

	// the same work in each of them: the clocks change at the same instants
	const from = Date.UTC(1996, 0, 1);
	const to = from + 9 * days * 86400000;
	const changes = (name) => moment.tz.zone(name).untils.filter((until) => until > from && until < to);
	expect(changes(names[0]).length).toBeGreaterThan(60);
	expect(names.filter((name) => String(changes(name)) !== String(changes(names[0])))).toEqual([]);
});

// The table said "every date on another day" of days that came again in every round
test('the names of the benchmark and the guide say how many dates and days there are', () => {
	const code = readOf('benchmarks/operations.js');
	const lines = code.match(/^const (?:INPUTS|instants|formattedInstants) = .*;$/gm);
	expect(lines.length).toBe(3);
	const { instants, formattedInstants } = new Function(`${lines.join('\n')} return { instants, formattedInstants };`)();
	const daysOf = (list) => new Set(list.map((ms) => Math.floor(ms / 86400000))).size;
	const [first, last] = [Math.min, Math.max].map((find) => new Date(formattedInstants.reduce((a, b) => find(a, b))).getUTCFullYear());
	const number = new Intl.NumberFormat('en');

	expect(daysOf(instants)).toBe(instants.length);
	expect(formattedInstants.length).toBeGreaterThan(2 * daysOf(formattedInstants)); // (so not every date is on another day)
	const name = `format in a timezone, ${number.format(formattedInstants.length)} dates in ${last - first + 1} years`;
	expect(code).toContain(`{ name: '${name}', inputs: formattedInstants,`);
	const guide = readOf('docs/PERFORMANCE.md').replace(/\s+/g, ' ');
	expect(guide).toContain(`| ${name} |`);
	expect(guide).toContain(`Microseconds per operation, over ${number.format(daysOf(instants))} days;`);
	expect(guide).toContain('except for the 1000 consecutive days and the [new days](#new-days), the tests go over the same days several times.');
});

describe('the tests of this project', () => {
	// One that had run all files held 2.2 GB, and took so long to end on a busy machine that Jest reported "failed to exit"
	test('the workers of Jest are started again when they hold too much memory', () => {
		const jest = path.join(ROOT, 'node_modules', 'jest', 'bin', 'jest.js');
		const shown = JSON.parse(execFileSync(process.execPath, [jest, '--showConfig'], { cwd: ROOT, encoding: 'utf8' }));
		const { workerIdleMemoryLimit } = shown.globalConfig; // (in bytes)
		expect(workerIdleMemoryLimit).toBeGreaterThan(100e6);
		expect(workerIdleMemoryLimit).toBeLessThanOrEqual(1e9);
	});

	// Git on Windows writes CRLF without it, and 45 tests that read the documentation and the workflows failed there
	test('every file has the same line endings on every system', () => {
		const attributes = fs.readFileSync(path.join(ROOT, '.gitattributes'), 'utf8').split(/\r?\n/);
		const rules = attributes.filter((line) => line.trim() !== '' && !line.startsWith('#')).map((line) => line.trim().split(/\s+/));
		expect(rules).toEqual([['*', 'text=auto', 'eol=lf']]);
		const filesOf = (directory) => fs.readdirSync(path.join(ROOT, directory), { recursive: true }).map((file) => path.join(directory, file));
		const files = ['README.md', 'CHANGELOG.md', 'package.json', ...['docs', 'src', '.github', 'scripts'].flatMap(filesOf)];
		const texts = files.filter((file) => /\.(?:md|js|json|yml)$/.test(file));
		expect(texts.length).toBeGreaterThan(60);
		expect(texts.filter((file) => fs.readFileSync(path.join(ROOT, file), 'utf8').includes('\r'))).toEqual([]);
	});

	// Windows has names of its own for the timezones, and takes the language from the user: 26 tests expected what only Unix does
	test('all of them also run on Windows, in two languages and timezones', () => {
		const [, jobs] = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'pr-checks.yml'), 'utf8').split('\njobs:\n');
		const windows = jobs.split(/^ {2}(?=[\w-]+:\n)/m).filter((job) => /^ {4}runs-on: windows-/m.test(job));
		expect(windows.length).toBe(1);
		const [job] = windows;
		const valuesOf = (name) => Array.from(job.matchAll(new RegExp(`^ +(?:- )?${name}: (.+)$`, 'gm')), ([, value]) => value);
		expect(valuesOf('timezone')).toEqual(['Eastern Standard Time', 'Turkey Standard Time']);
		expect(valuesOf('language')).toEqual(['en-US', 'tr-TR']);
		// (what the matrix has is set, and all tests run behind it)
		expect(job).toMatch(
			/^ {8}run: npm ci$[\s\S]*^ +tzutil \/s "\$\{\{ matrix\.timezone \}\}"\n +Set-Culture \$\{\{ matrix\.language \}\}$[\s\S]*^ {8}run: npm test$/m,
		);
		expect(job).not.toMatch(/continue-on-error/);
	});

	// Windows allows 32,767 characters for all arguments of a program, Linux 131,072 for one, macOS about a million
	test('the code for a process of its own can be longer than an argument', () => {
		const comment = 'x'.repeat(2 ** 21);
		expect(runInZone('Asia/Tokyo', `/* ${comment} */ return new kk_date('2024-08-23 10:30').toISOString();`)).toBe('2024-08-23T01:30:00.000Z');
	});
});

// `npx jest` had loaded the newest Jest from npm each time, whichever that was
test('what the scripts of package.json start is one of the development packages', () => {
	const { scripts, devDependencies } = JSON.parse(readOf('package.json'));
	const programs = Object.keys(devDependencies).flatMap((name) => {
		const { bin = {} } = JSON.parse(readOf(`node_modules/${name}/package.json`));
		return typeof bin === 'string' ? [name.split('/').pop()] : Object.keys(bin);
	});
	const started = Object.values(scripts).map((script) => script.replace(/^npx /, '').split(' ')[0]);
	expect(started).toEqual(expect.arrayContaining(['jest', 'biome', 'node']));
	expect(started.filter((program) => program !== 'node' && !programs.includes(program))).toEqual([]);
});

// Only moment-timezone was listed: that it brings moment with it is its own affair
test('the packages the tests, scripts and benchmarks load are development packages', () => {
	const { devDependencies } = JSON.parse(readOf('package.json'));
	const files = ['test', 'scripts', 'benchmarks'].flatMap((folder) =>
		fs
			.readdirSync(path.join(ROOT, folder), { recursive: true })
			.filter((file) => file.endsWith('.js'))
			.map((file) => path.join(folder, file)),
	);
	const loaded = files.flatMap((file) => Array.from(readOf(file).matchAll(/= require\('((?:@[\w-]+\/)?[\w-]+)(?:\/[^']*)?'\)/g), ([, name]) => name));
	// (@jest/globals is a part of Jest, and some texts of the tests are code of users)
	const names = [...new Set(loaded)].filter((name) => !['@jest/globals', 'kk-date'].includes(name));
	expect(names).toEqual(expect.arrayContaining(['dayjs', 'luxon', 'moment', 'moment-timezone', 'typescript']));
	expect(names.filter((name) => devDependencies[name] === undefined)).toEqual([]);
});
