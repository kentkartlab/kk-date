const { describe, test, expect, beforeAll, afterAll } = require('@jest/globals');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// What npm publishes: `files` in package.json is a whitelist, so a new source file that it does not
// cover breaks the published package while every other test still passes, and a pattern that is too
// wide ships development files. These tests look at the real tarball.
const ROOT = path.join(__dirname, '..');
const METADATA = ['LICENSE', 'README.md', 'index.d.ts', 'package.json'];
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
	const output = execFileSync('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', directory], {
		cwd: ROOT,
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore'],
	});
	const report = Object.values(JSON.parse(output))[0];
	packed = report.files.map((file) => file.path).sort();
	execFileSync('tar', [
		'-xzf',
		path.join(
			directory,
			fs.readdirSync(directory).find((name) => name.endsWith('.tgz')),
		),
		'-C',
		directory,
	]);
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
