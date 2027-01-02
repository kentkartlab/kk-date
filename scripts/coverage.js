#!/usr/bin/env node
/**
 * Runs all tests with coverage and fails when it is below the thresholds.
 *
 * Usage: node scripts/coverage.js [--json <file>]
 *
 * kk-date takes other ways through its code in other timezones of the system: one with clock changes uses the local
 * time of Date (in St. John's, they went across midnight until 2010), in UTC nothing has to be converted, and in Recife Date cannot be
 * trusted. What a test of a way
 * covers in one of them, it may not in the others. The tests run in each of these timezones, and what they cover is added up.
 *
 * --json writes { tests, lines, branches, functions, statements } (percentages), for the badges in README.md.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createCoverageMap } = require('istanbul-lib-coverage');

const ROOT = path.resolve(__dirname, '..');
const TIMEZONES = ['America/St_Johns', 'UTC', 'America/Recife'];
// All of it is covered: below a lower limit, what a change leaves without a test would not be noticed
const THRESHOLDS = { statements: 100, branches: 100, functions: 100, lines: 100 };

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kk-date-coverage-'));
// (not in a `finally`, which process.exit() does not run)
process.on('exit', () => fs.rmSync(directory, { recursive: true, force: true }));
const coverage = createCoverageMap({});
let tests = 0;
for (const timezone of TIMEZONES) {
	const results = path.join(directory, 'results.json');
	const { status } = spawnSync(
		process.execPath,
		[
			path.join(ROOT, 'node_modules', 'jest', 'bin', 'jest.js'),
			'--coverage',
			'--coverageReporters=json',
			`--coverageDirectory=${directory}`,
			'--json',
			`--outputFile=${results}`,
		],
		{ cwd: ROOT, env: { ...process.env, TZ: timezone }, stdio: ['ignore', 'ignore', 'inherit'] },
	);
	if (status !== 0) {
		console.error(`Tests failed with the system timezone ${timezone}.`);
		process.exit(1);
	}
	tests = JSON.parse(fs.readFileSync(results, 'utf8')).numPassedTests;
	coverage.merge(JSON.parse(fs.readFileSync(path.join(directory, 'coverage-final.json'), 'utf8')));
}

for (const file of coverage.files()) {
	const lines = coverage.fileCoverageFor(file).getUncoveredLines();
	if (lines.length > 0) {
		console.log(`${path.relative(ROOT, file)}: no test runs line ${lines.join(', ')}`);
	}
}
const summary = coverage.getCoverageSummary().toJSON();
const result = { tests };
let isEnough = true;
for (const [kind, threshold] of Object.entries(THRESHOLDS)) {
	const { pct, covered, total } = summary[kind];
	result[kind] = pct;
	isEnough &&= pct >= threshold;
	console.log(`${kind.padEnd(10)} ${String(pct).padStart(6)}% (${covered} of ${total}, at least ${threshold}%)`);
}
console.log(`${tests} tests in each of ${TIMEZONES.join(', ')}`);

const target = process.argv.indexOf('--json');
if (target !== -1) {
	fs.writeFileSync(process.argv[target + 1], `${JSON.stringify({ type: 'coverage', ...result })}\n`);
}
process.exit(isEnough ? 0 : 1);
