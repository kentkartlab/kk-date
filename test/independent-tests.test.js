const { describe, test, expect, beforeAll, afterAll } = require('@jest/globals');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { isWindows } = require('./helpers/system');

// What a test expects must not depend on the day, the language of the computer or the tests before it. Some did: they failed where today has no
// midnight, on every computer that is not set to English, or when they ran alone. No test can see that of itself, so these run again in a Jest
// of their own.
const ROOT = path.join(__dirname, '..');

describe('the tests do not depend on where, when and in which order they run', () => {
	let directory;
	beforeAll(() => {
		directory = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kk-date-tests-')));
	});
	afterAll(() => {
		fs.rmSync(directory, { recursive: true, force: true });
	});

	/** Runs test files in a new process and returns the number of tests that passed and the names of those that failed. */
	function runTests(files, args, env = {}) {
		const paths = files.map((file) => `test/${file}.test.js`);
		const { stdout, stderr, error } = spawnSync(
			process.execPath,
			[require.resolve('jest/bin/jest'), '--maxWorkers=1', '--silent', '--json', ...args, '--runTestsByPath', ...paths],
			{ cwd: ROOT, encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 2 ** 26 },
		);
		if (error || stdout === '') {
			throw error ?? new Error(stderr);
		}
		const { testResults, numPassedTests } = JSON.parse(stdout);
		return {
			passed: numPassedTests,
			failed: testResults.flatMap(({ name, status, message, assertionResults }) => {
				const failed = assertionResults.filter((result) => result.status === 'failed').map(({ fullName }) => fullName);
				return status === 'failed' && failed.length === 0 ? [`${path.basename(name)}: ${message}`] : failed;
			}),
		};
	}

	test('on a day without a midnight and on the one before it, in another language, in another order', () => {
		// The clocks of Chile go forward at midnight: 5 September 2027 begins there at 01:00
		const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Santiago', dateStyle: 'short', timeStyle: 'short' });
		const change = Date.UTC(2027, 8, 5, 4);
		expect([clock.format(change - 1), clock.format(change)]).toEqual(['04/09/2027, 23:59', '05/09/2027, 01:00']);
		const TODAY = change + 12 * 3600000;
		const THE_DAY_BEFORE = change - 12 * 3600000;

		// '24:00' is the midnight behind today, the others are on the day itself
		const days = {
			'time-parsing': THE_DAY_BEFORE,
			'cache-state-fixes': TODAY,
			'index-coverage': TODAY,
			'report-fixes': TODAY,
			'strict-parsing': TODAY,
			'validation-display-fixes': TODAY,
			'coverage-gaps': TODAY,
		};
		const setup = path.join(directory, 'another-day.js');
		// (only the clock is another one, and Intl and the timers are the real ones)
		fs.writeFileSync(
			setup,
			`const path = require('node:path');
			const KEPT = ['Intl', 'hrtime', 'nextTick', 'performance', 'queueMicrotask', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'];
			beforeEach(() => {
				const now = ${JSON.stringify(days)}[path.basename(expect.getState().testPath, '.test.js')];
				jest.useFakeTimers({ now, doNotFake: KEPT });
				const { timeZone, locale } = Intl.DateTimeFormat().resolvedOptions();
				const system = [new Date().getTime(), timeZone, ${isWindows} ? 'ar-EG' : locale].join(' ');
				if (system !== now + ' America/Santiago ar-EG') throw new Error('not where these tests are meant to run: ' + system);
			});
			afterEach(() => jest.useRealTimers());`,
		);
		const { passed, failed } = runTests(
			Object.keys(days),
			[
				'--setupFilesAfterEnv',
				path.join(__dirname, 'helpers', 'require-assertions.js'),
				setup,
				'--randomize',
				'--seed=1',
				// (without the four that take longest: nothing in them is of today)
				'--testNamePattern=^(?!caches stay bounded (?:a cached text is|not more than 120,000|prepare)|constructor parse cache a cached text means)',
			],
			{ TZ: 'America/Santiago', LC_ALL: 'ar_EG.UTF-8', LANG: 'ar_EG.UTF-8' },
		);
		expect(failed).toEqual([]);
		expect(passed).toBeGreaterThan(350);
	});

	test('alone: the first use of a timezone asks Intl once more', () => {
		const names = [
			'caches stay bounded days without an offset change are answered from their two ends',
			'caches stay bounded neighbouring days share what was asked for, in every order',
			'formatting in another timezone does not ask Intl for every instant many instants of a few days',
		];
		const files = ['cache-state-fixes', 'timezone-display'];
		expect(runTests(files, [`--testNamePattern=^(?:${names.join('|')})$`])).toEqual({ passed: names.length, failed: [] });
	});
});
