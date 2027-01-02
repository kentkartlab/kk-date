const { describe, test, expect, beforeEach, afterEach } = require('@jest/globals');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const moment = require('moment-timezone');
const { isWindows } = require('./helpers/system');
const { engines } = require('../package.json');

// GitHub runs the workflows, nothing here can. But a mistake in publish.yml shows only when a release fails, so the
// parts that can run elsewhere do: the shell steps with stand-ins for npm, gh and git, and the script of the reminder.
const WORKFLOWS = path.join(__dirname, '..', '.github', 'workflows');
const files = fs.readdirSync(WORKFLOWS);
const read = (file) => fs.readFileSync(path.join(WORKFLOWS, file), 'utf8');

/** The jobs of a workflow by their name, without comments. */
function jobsOf(file) {
	const [, jobs] = read(file)
		.replace(/^\s*#.*\n/gm, '')
		.split('\njobs:\n');
	return Object.fromEntries(
		jobs
			.split(/^ {2}(?=[\w-]+:\n)/m)
			.slice(1)
			.map((job) => [job.slice(0, job.indexOf(':')), job]),
	);
}

/** The text below `key: |` in the step with this name. */
function blockOf(file, stepName, key) {
	const lines = read(file).split('\n');
	const step = lines.findIndex((line) => line.trim() === `- name: ${stepName}`);
	const start = lines.findIndex((line, i) => i > step && line.trim() === `${key}: |`);
	if (step === -1 || start === -1) {
		throw new Error(`${file} has no step "${stepName}" with ${key}`);
	}
	const indent = lines[start].search(/\S/);
	const end = lines.findIndex((line, i) => i > start && line.trim() !== '' && line.search(/\S/) <= indent);
	return lines
		.slice(start + 1, end === -1 ? undefined : end)
		.map((line) => line.slice(indent + 2))
		.join('\n');
}

let directory;
beforeEach(() => {
	directory = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kk-date-workflow-')));
	fs.mkdirSync(path.join(directory, 'bin'));
	fs.mkdirSync(path.join(directory, 'temp'));
});
afterEach(() => {
	fs.rmSync(directory, { recursive: true, force: true });
});

describe('what runs on GitHub', () => {
	test('every action is the commit of a release: a tag can be moved to other code', () => {
		const uses = files.flatMap((file) => read(file).match(/uses:.*/g) ?? []);
		expect(uses.length).toBeGreaterThan(15);
		expect(uses.filter((line) => !/^uses: actions\/[\w-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/.test(line))).toEqual([]);
	});

	// What a job without the right to write has made could otherwise replace a script this one runs
	test('a job that may write unpacks the results of others outside of the repository', () => {
		const writers = files.flatMap((file) => Object.values(jobsOf(file))).filter((job) => job.includes('contents: write'));
		const downloads = writers.flatMap((job) => job.split(/^ {6}- /m)).filter((step) => step.includes('actions/download-artifact@'));
		expect(downloads.length).toBe(2);
		expect(downloads.filter((step) => !/^ +path: \$\{\{ runner\.temp \}\}\/\w+$/m.test(step))).toEqual([]);
	});

	test('a job that may write runs nothing of the dependencies', () => {
		const writing = files.flatMap((file) =>
			Object.entries(jobsOf(file))
				.filter(([, job]) => / write\b/.test(job))
				.map(([name, job]) => ({ job: `${file}: ${name}`, dependencies: job.match(/\bnpm (ci|i|install|test|run|exec)\b.*|\bnpx\b.*/g) })),
		);
		expect(writing).toEqual([
			{ job: 'publish.yml: publish', dependencies: null },
			{ job: 'update-benchmarks.yml: commit', dependencies: null },
			{ job: 'version-reminder.yml: reminder', dependencies: null },
		]);
	});

	// (npm takes a release only from a job that can say who it is, and the tag of the release needs a right of its own)
	test('each job that may write has the rights it needs, and no other', () => {
		const rights = files.flatMap((file) =>
			Object.entries(jobsOf(file))
				.map(([name, job]) => [`${file}: ${name}`, /^ {4}permissions:\n((?: {6}.*\n)+)/m.exec(job)?.[1].match(/[\w-]+: \w+/g) ?? []])
				.filter(([, own]) => own.some((right) => right.endsWith(': write'))),
		);
		expect(Object.fromEntries(rights)).toEqual({
			'publish.yml: publish': ['contents: write', 'id-token: write'],
			'update-benchmarks.yml: commit': ['contents: write'],
			'version-reminder.yml: reminder': ['contents: read', 'pull-requests: write', 'issues: write'],
		});
	});

	test('the packages are those of package-lock.json: "npm install" can take newer ones', () => {
		const jobs = files.flatMap((file) => Object.values(jobsOf(file)));
		const installing = jobs.flatMap((job) => job.match(/\bnpm (?:ci|i|install|add|update)\b.*/g) ?? []);
		expect(installing.length).toBeGreaterThan(6);
		expect(installing.filter((command) => command !== 'npm ci' && command !== 'npm ci --ignore-scripts')).toEqual([]);
	});

	test('no workflow gives rights to all of its jobs', () => {
		const rights = files.map((file) => [file, /^permissions:.*(\n {2}.*)*/m.exec(read(file).split('\njobs:\n')[0])?.[0]]);
		expect(rights.filter(([, text]) => text === undefined || text.includes('write'))).toEqual([]);
	});

	test('a waiting release or benchmark is not cancelled by the next one, as GitHub does it by default', () => {
		const concurrency = (file) => /^concurrency:\n(?: {2}.*\n)+/m.exec(read(file))[0];
		for (const file of ['publish.yml', 'update-benchmarks.yml']) {
			expect(concurrency(file)).toMatch(/^ {2}queue: max\n {2}cancel-in-progress: false$/m);
		}
	});

	test('publishing waits for the tests of the same commit', () => {
		const { test: testJob, publish } = jobsOf('publish.yml');
		expect(testJob).toMatch(/^ {8}run: npm ci$[\s\S]*^ {8}run: npm test$/m);
		expect(publish).toMatch(/^ {4}needs: test$/m);
		expect([testJob, publish].map((job) => /\bref:/.test(job))).toEqual([false, false]);
	});

	// The job that makes the package has not run the code of the other packages before, and nobody makes another one later
	test('what is published was made once, by Babel alone, and has passed the tests', () => {
		const { build, test: testJob, publish } = jobsOf('publish.yml');
		expect(build.match(/^ {8}run: .*$/gm).map((line) => line.trim())).toEqual(['run: npm ci --ignore-scripts', 'run: npm run build']);
		expect(build).toMatch(
			/uses: actions\/upload-artifact@.*\n {8}with:\n {10}name: package\n {10}path: build\/package\n {10}if-no-files-found: error\n/,
		);
		expect(testJob).toMatch(/^ {4}needs: build$/m);
		for (const job of [testJob, publish]) {
			expect(job).toMatch(/uses: actions\/download-artifact@.*\n {8}with:\n {10}name: package\n {10}path: \$\{\{ runner\.temp \}\}\/package\n/);
			expect(job).toMatch(/^ {10}PACKAGE: \$\{\{ runner\.temp \}\}\/package$/m);
			expect(job).not.toMatch(/npm run build|build-package/);
		}
		expect(testJob).toMatch(/^ {8}run: npm run test:package -- --package "\$PACKAGE"$/m);
		const { scripts } = JSON.parse(fs.readFileSync(path.join(WORKFLOWS, '..', '..', 'package.json'), 'utf8'));
		expect([scripts.build, scripts['test:package']]).toEqual(['node scripts/build-package.js', 'node scripts/test-package.js']);
	});

	test('a pull request can only be merged when every job has passed', () => {
		const { 'all-checks': last, ...others } = jobsOf('pr-checks.yml');
		const [, needs] = /^ {4}needs: \[(.*)\]$/m.exec(last);
		expect(Object.keys(others).length).toBeGreaterThan(4);
		expect(needs.split(', ').sort()).toEqual(Object.keys(others).sort());
		expect(last).toMatch(/^ {4}if: always\(\)$/m); // (a job that is skipped counts as passed for GitHub)
	});

	test('the tests also run on the oldest Node.js that package.json allows', () => {
		const [, oldest] = /^>=(\d+(?:\.\d+)*)$/.exec(engines.node);
		const [major, minor = '0', patch = '0'] = oldest.split('.');
		const jobs = jobsOf('pr-checks.yml');
		const [versions, ofPackage] = ['unit-tests', 'package-tests'].map((name) => /node-version: \[(.*)\]/.exec(jobs[name])[1].split(', '));
		expect(versions[0]).toBe(`'${major}.${minor}.${patch}'`);
		// (and with the code of the package on this one and the newest)
		expect(ofPackage).toEqual([versions[0], versions.at(-1)]);
		expect(jobs['package-tests']).toMatch(/^ {8}run: npm ci$[\s\S]*^ {8}run: npm run test:package$/m);
	});
});

// (on Windows that of Git: the one of the system runs Linux)
const BASH = isWindows ? path.join(process.env.ProgramFiles, 'Git', 'bin', 'bash.exe') : 'bash';

describe('publishing', () => {
	const NOTES = 'Some text\n\n## Release Notes\n\n- one\n- two\n\n## Checklist\n\n- [x] done\n';

	/** Runs the step for a version and returns how it called npm and gh. */
	function release(version, { published = false, released = false, body = '', publishFails = false } = {}) {
		const stub = (name, code) =>
			fs.writeFileSync(path.join(directory, 'bin', name), `#!/bin/bash\necho "${name} $*" >> "$CALLS"\n${code}\n`, { mode: 0o755 });
		stub('npm', `case "$1" in view) exit ${published ? 0 : 1};; publish) exit ${publishFails ? 1 : 0};; *) exit 9;; esac`);
		stub(
			'gh',
			`case "$1 $2" in "release view") exit ${released ? 0 : 1};; "api "*) printf '%s' "$BODY";;
			"release create") while [ $# -gt 0 ]; do if [ "$1" = --notes-file ]; then cp "$2" "$CALLS.notes"; fi; shift; done;; *) exit 9;; esac`,
		);
		fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify({ name: 'kk-date', version }));
		const calls = path.join(directory, 'calls');
		fs.rmSync(calls, { force: true });
		const { status, stderr, error } = spawnSync(BASH, ['-e', '-c', blockOf('publish.yml', 'Publish and release if the version is new', 'run')], {
			cwd: directory,
			encoding: 'utf8',
			env: {
				PATH: [path.join(directory, 'bin'), path.dirname(process.execPath), ...(isWindows ? [process.env.PATH] : ['/usr/bin', '/bin'])].join(
					path.delimiter,
				),
				RUNNER_TEMP: path.join(directory, 'temp'),
				PACKAGE: path.join(directory, 'temp', 'package'),
				GITHUB_REPOSITORY: 'owner/repo',
				GITHUB_SHA: 'c0ffee',
				CALLS: calls,
				BODY: body,
			},
		});
		if (error) {
			throw error; // "spawnSync bash ENOENT": the images with Alpine Linux have none
		}
		const lines = fs.readFileSync(calls, 'utf8').trimEnd().replaceAll(directory, '').replaceAll('\\', '/').split('\n');
		return { status, stderr, writes: lines.filter((line) => /^npm publish|^gh release create/.test(line)), calls: lines };
	}

	test('a release', () => {
		expect(release('6.1.0')).toEqual({
			status: 0,
			stderr: '',
			// (without --tag, npm itself refuses to make a version "latest" that is older than the published one)
			writes: ['npm publish /temp/package --provenance --access public', 'gh release create v6.1.0 --title v6.1.0 --target c0ffee --generate-notes'],
			calls: [
				'npm view kk-date@6.1.0 version',
				'npm publish /temp/package --provenance --access public',
				'gh release view v6.1.0',
				'gh api repos/owner/repo/commits/c0ffee/pulls --jq .[0].body // ""',
				'gh release create v6.1.0 --title v6.1.0 --target c0ffee --generate-notes',
			],
		});
		// what follows a "+" only describes the build
		expect(release('6.1.0+build-7').writes[0]).toBe('npm publish /temp/package --provenance --access public');
	});

	test.each(['6.1.0-beta.0', '7.0.0-rc.1', '6.1.0-0', '6.1.0-beta.0+build.7'])('a prerelease never becomes "latest": %s', (version) => {
		expect(release(version)).toMatchObject({
			status: 0,
			stderr: '',
			writes: [
				'npm publish /temp/package --provenance --access public --tag next',
				`gh release create v${version} --title v${version} --target c0ffee --prerelease --generate-notes`,
			],
		});
	});

	test.each(['6.1.0', '6.1.0-beta.0'])('what is already there is not made again: %s', (version) => {
		const kind = version.includes('-') ? '--prerelease ' : '';
		const create = `gh release create v${version} --title v${version} --target c0ffee ${kind}--generate-notes`;
		expect(release(version, { published: true })).toMatchObject({ status: 0, stderr: '', writes: [create] });
		expect(release(version, { published: true, released: true })).toMatchObject({ status: 0, stderr: '', writes: [] });
	});

	test('no release of a version that npm did not take', () => {
		expect(release('6.1.0', { publishFails: true })).toMatchObject({ status: 1, writes: ['npm publish /temp/package --provenance --access public'] });
	});

	test.each(['6.1.0', '6.1.0-beta.0'])('the section "Release Notes" of the pull request: %s', (version) => {
		const { status, writes } = release(version, { body: NOTES });
		expect(status).toBe(0);
		expect(writes[1]).toMatch(/ --notes-file \/temp\/notes\.md$/);
		expect(fs.readFileSync(path.join(directory, 'calls.notes'), 'utf8').trim()).toBe('- one\n- two');
		expect(release(version, { body: 'Text without that section' }).writes[1]).toMatch(/ --generate-notes$/);
	});
});

/**
 * Runs a step with stand-ins for programs, and returns how it called them and what it gives to other steps.
 *
 * @param {string} file - of the workflow
 * @param {string} name - of the step
 * @param {Object<string, string>} programs - what each does instead
 * @param {Object<string, string>} variables - of the environment
 * @returns {{status: number, calls: string[], output: string[]}}
 */
function runStepWith(file, name, programs, variables) {
	// (functions: the bash of Git for Windows looks for programs in its own folders first, where git is)
	const standIns = Object.entries(programs).map(([program, code]) => `${program}() (\n\techo "${program} $*" >> "$CALLS"\n\t${code}\n)\n`);
	const [calls, output] = ['calls', 'output'].map((kind) => path.join(directory, kind));
	for (const empty of [calls, output]) {
		fs.writeFileSync(empty, '');
	}
	const { status, error } = spawnSync(BASH, ['-e', '-c', standIns.join('') + blockOf(file, name, 'run')], {
		cwd: directory,
		encoding: 'utf8',
		env: { PATH: isWindows ? process.env.PATH : '/usr/bin:/bin', CALLS: calls, GITHUB_OUTPUT: output, ...variables },
	});
	if (error) {
		throw error;
	}
	const linesOf = (kind) => fs.readFileSync(kind, 'utf8').split('\n').slice(0, -1);
	return { status, calls: linesOf(calls), output: linesOf(output) };
}

describe('the benchmarks after a push', () => {
	const FILE = 'update-benchmarks.yml';

	const runStep = (name, code) => runStepWith(FILE, name, { git: code }, { BEFORE: 'c0ffee', AFTER: 'decade', BRANCH: 'dev' });

	test('to dev, not to main, where a release is made', () => {
		const branchesOf = (file) => /^ {2}push:\n {4}branches: \[(.*)\]$/m.exec(read(file))[1];
		expect([FILE, 'publish.yml'].map(branchesOf)).toEqual(['dev', 'main']);
	});

	test.each([
		['src/kk-date.js', 'true'],
		['src/parse/detect.js', 'true'],
		['test/a.test.js\\nconstants.js', 'true'],
		['README.md\\nbenchmarks/operations.js\\ndocs/PERFORMANCE.md', 'true'],
		['README.md\\ndocs/PERFORMANCE.md', 'false'],
		['test/docs.test.js\\nscripts/coverage.js', 'false'],
		['package.json\\nindex.d.ts\\ndocs/some.js.md', 'false'],
	])('are run when it changes the library or the benchmarks (%s: %s)', (changed, expected) => {
		expect(runStep('Detect changes of the code', `printf '${changed}\\n'`)).toEqual({
			status: 0,
			calls: ['git diff --name-only c0ffee decade'],
			output: [`js=${expected}`],
		});
	});

	test('are run when nobody knows what it changes: after a forced push, the commit before it can be gone', () => {
		expect(runStep('Detect changes of the code', 'exit 128')).toMatchObject({ status: 0, output: ['js=true'] });
	});

	test('their numbers go to the branch they are of, without a word that would keep a release from being made', () => {
		const { status, calls } = runStep('Commit refreshed docs', 'if [ "$1" = diff ]; then exit 1; fi');
		expect(status).toBe(0);
		expect(calls[0]).toBe('git add README.md docs/PERFORMANCE.md');
		expect(calls.slice(-2)).toEqual([expect.stringMatching(/^git commit -m /), 'git push origin HEAD:dev']);
		// (GitHub starts no workflow for a push with one of these in a message, and a merge can take the message to main)
		expect(calls.at(-2)).not.toMatch(/\[(?:skip ci|ci skip|no ci|skip actions|actions skip)\]/);
	});

	test('without other numbers there is no commit', () => {
		const { status, calls } = runStep('Commit refreshed docs', 'exit 0');
		expect(status).toBe(0);
		expect(calls.filter((call) => /^git (?:commit|push)/.test(call))).toEqual([]);
		expect(calls).toHaveLength(2);
	});
});

describe('the reminder in a pull request', () => {
	/** The comment it writes when the version changes from `base` to `head`. */
	async function comment(base, head) {
		const bodies = [];
		const content = { main: base, sha: head };
		const github = {
			paginate: async () => [],
			rest: {
				repos: {
					getContent: async ({ ref }) => ({ data: { content: Buffer.from(JSON.stringify({ version: content[ref] })).toString('base64') } }),
				},
				issues: { createComment: async ({ body }) => bodies.push(body) },
			},
		};
		const context = {
			repo: { owner: 'owner', repo: 'repo' },
			payload: { pull_request: { number: 1, base: { ref: 'main' }, head: { sha: 'sha' } }, repository: { default_branch: 'main', html_url: 'url' } },
		};
		const warnings = [];
		const AsyncFunction = (async () => {}).constructor;
		const script = blockOf('version-reminder.yml', 'Comment version status', 'script');
		await new AsyncFunction('github', 'context', 'core', script)(github, context, { warning: (text) => warnings.push(text) });
		expect(warnings).toEqual([]);
		expect(bodies.length).toBe(1);
		return bodies[0];
	}

	// (the results are those of `npm version patch|minor|major` for these versions)
	test.each([
		['6.0.0', '6.0.1', '6.1.0', '7.0.0'],
		['6.1.0-beta.0', '6.1.0', '6.1.0', '7.0.0'],
		['6.1.1-beta.0', '6.1.1', '6.2.0', '7.0.0'],
		['7.0.0-rc.1', '7.0.0', '7.0.0', '7.0.0'],
	])('the versions that can follow %s', async (version, patch, minor, major) => {
		const rows = (await comment(version, version)).match(/^\| (patch|minor|major) .*$/gm);
		expect(rows).toEqual([
			`| patch | \`npm version patch --no-git-tag-version\` | \`${patch}\` |`,
			`| minor | \`npm version minor --no-git-tag-version\` | \`${minor}\` |`,
			`| major | \`npm version major --no-git-tag-version\` | \`${major}\` |`,
		]);
	});

	test('says where a version goes', async () => {
		expect(await comment('6.0.0', '6.1.0')).toContain('On merge to `main` it will be published to npm, tagged `v6.1.0`');
		expect(await comment('6.0.0', '6.1.0-beta.0')).toContain(
			'On merge to `main` it will be published to npm as a prerelease (npm tag `next`, not `latest`), tagged `v6.1.0-beta.0`',
		);
	});
});

describe('the workflow for pull requests', () => {
	const workflow = read('pr-checks.yml');
	const jobOf = (text, name) => text.split(/^ {2}(?=[\w-]+:\n)/m).find((job) => job.startsWith(`${name}:\n`));

	test('runs for a new pull request, for new commits, and when it is opened again', () => {
		const [, types] = /^ {2}pull_request:\n(?: {4}.*\n)*? {4}types:\n((?: {6}- \w+\n)+)/m.exec(workflow);
		expect(types.match(/\w+/g)).toEqual(expect.arrayContaining(['opened', 'synchronize', 'reopened']));
	});

	test('a newer commit ends the run of the one before it', () => {
		const [concurrency] = /^concurrency:\n(?: {2}.*\n)+/m.exec(workflow);
		expect(concurrency).toMatch(/^ {2}group: .*github\.event\.pull_request\.number/m);
		expect(concurrency).toMatch(/^ {2}cancel-in-progress: true$/m);
	});

	describe('a change of the documents alone', () => {
		const FILE = 'pr-checks.yml';
		// head, and the three commits before it, the newest first
		const COMMITS = 'printf "three\\ntwo\\none\\n"';
		const lookFor = (passed, changed, head = 'head') =>
			runStepWith(
				FILE,
				'Look for the last commit that has passed',
				{
					git: `if [ "$1" = rev-list ]; then ${COMMITS}; else ${changed === null ? 'exit 128' : `printf '${changed}'`}; fi`,
					gh: `case "$*" in ${passed.map((commit) => `*/commits/${commit}/*`).join(' | ') || 'none'}) echo 1;; *) ${passed.length === 0 ? 'exit 1' : 'echo 0'};; esac`,
				},
				{ HEAD: head, GITHUB_REPOSITORY: 'kentkartlab/kk-date' },
			);

		test.each([
			['one document', 'README.md\\n', 'false'],
			['several', 'README.md\\ndocs/API-REFERENCE.md\\nCHANGELOG.md\\n', 'false'],
			['nothing, as in an empty commit', '', 'false'],
			['the code', 'src/kk-date.js\\n', 'true'],
			['a document and the code', 'README.md\\nsrc/parse/detect.js\\n', 'true'],
			['a test', 'docs/API-REFERENCE.md\\ntest/prose/readme.js\\n', 'true'],
			['the types', 'index.d.ts\\n', 'true'],
			['a workflow', '.github/workflows/pr-checks.yml\\n', 'true'],
			['the packages', 'package-lock.json\\n', 'true'],
			['a file that only looks like a document', 'src/some.md.js\\n', 'true'],
		])('needs the tests of the code only when it is none: %s', (_, changed, code) => {
			expect(lookFor(['three', 'one'], changed)).toMatchObject({ status: 0, output: [`code=${code}`] });
		});

		test('is measured from the last commit that has passed, not from the last one', () => {
			const { calls } = lookFor(['one'], 'README.md\\n');
			expect(calls.at(-1)).toBe('git diff --name-only one head');
			expect(calls.filter((call) => call.startsWith('gh ')).map((call) => /commits\/(\w+)\//.exec(call)[1])).toEqual(['three', 'two', 'one']);
			expect(blockOf(FILE, 'Look for the last commit that has passed', 'run')).toMatch(/app\.slug == "github-actions" and \.conclusion == "success"/);
		});

		test('everything is tested when nobody knows: no commit has passed, GitHub or git does not answer, or it was started by hand', () => {
			expect(lookFor([], 'README.md\\n').output).toEqual(['code=true']);
			expect(lookFor(['three'], null).output).toEqual(['code=true']);
			expect(lookFor(['three'], 'README.md\\n', '')).toMatchObject({ calls: [], output: ['code=true'] });
		});

		test('each other job asks for it', () => {
			const { scope, 'document-tests': documents, 'all-checks': last, ...others } = jobsOf(FILE);
			expect(scope).not.toMatch(/^ {4}(?:if|needs):/m);
			expect(documents).toMatch(/^ {4}needs: scope\n {4}if: needs\.scope\.outputs\.code == 'false'$/m);
			for (const job of Object.values(others)) {
				expect(job).toMatch(/^ {4}needs: scope\n {4}if: needs\.scope\.outputs\.code == 'true'$/m);
			}
			expect(last).toContain('exit 1');
		});

		test('the pull request is only free when all that had to run has passed', () => {
			const { 'all-checks': last, ...others } = jobsOf(FILE);
			// (an expression of GitHub that is one of JavaScript, too)
			const [, condition] = /^ {8}if: >-\n((?: {10}.*\n)+)/m.exec(last);
			const isBlocked = (results, code) => {
				const needs = Object.fromEntries(Object.entries(results).map(([name, result]) => [name, { result, outputs: {} }]));
				needs.scope.outputs.code = code;
				return new Function('needs', `return ${condition};`)(needs);
			};
			const names = Object.keys(others);
			const all = (result) => Object.fromEntries(names.map((name) => [name, result]));
			const ofCode = { ...all('success'), 'document-tests': 'skipped' };
			const ofDocuments = { ...all('skipped'), scope: 'success', 'document-tests': 'success' };
			expect([isBlocked(ofCode, 'true'), isBlocked(ofDocuments, 'false')]).toEqual([false, false]);
			for (const result of ['failure', 'cancelled', 'skipped']) {
				for (const name of names.filter((other) => other !== 'document-tests')) {
					expect([name, result, isBlocked({ ...ofCode, [name]: result }, 'true')]).toEqual([name, result, true]);
				}
				for (const name of ['scope', 'document-tests']) {
					expect([name, result, isBlocked({ ...ofDocuments, [name]: result }, 'false')]).toEqual([name, result, true]);
				}
			}
			// the answer is missing, or is another one than the jobs had
			expect([isBlocked(ofDocuments, 'true'), isBlocked(ofDocuments, ''), isBlocked(ofDocuments, undefined)]).toEqual([true, true, true]);
			expect(isBlocked(ofCode, 'false')).toBe(true);
		});

		test('the tests of the documents are all that read one', () => {
			const [, pattern] = /grep -lE '(.*)' test\/\*\.test\.js/.exec(jobsOf(FILE)['document-tests']);
			const tests = fs.readdirSync(__dirname).filter((file) => file.endsWith('.test.js'));
			const chosen = tests.filter((file) => new RegExp(pattern).test(fs.readFileSync(path.join(__dirname, file), 'utf8')));
			const reads = tests.filter((file) =>
				/README\.md|CHANGELOG\.md|'docs'|'docs\/|guide-tables/.test(fs.readFileSync(path.join(__dirname, file), 'utf8')),
			);
			expect(reads.filter((file) => !chosen.includes(file))).toEqual([]);
			expect(chosen).toEqual(expect.arrayContaining(['docs.test.js', 'prose.test.js', 'upgrading-to-6.test.js', 'migration-tables.test.js']));
			expect(chosen.length).toBeLessThan(tests.length / 4);
		});
	});

	// The first change of the clocks in 2024: midnight is skipped or comes twice, or the clocks move by half an hour
	test.each([
		['Europe/Berlin', '02:00', 60],
		['America/Santiago', '00:00', -60],
		['Asia/Beirut', '00:00', 60],
		['Australia/Lord_Howe', '02:00', -30],
	])('the tests also run in %s, where the clocks change at %s by %d minutes', (zone, clock, minutes) => {
		const zones = /^ {8}timezone:\n((?: {10}(?:- |# ).*\n)+)/m.exec(jobOf(workflow, 'timezone-tests'))[1].match(/(?<=- )\S+/g);
		expect(zones).toContain(zone);
		const { untils, offsets } = moment.tz.zone(zone);
		const change = untils.findIndex((until) => until > Date.UTC(2024, 0, 1));
		expect([moment.utc(untils[change] - offsets[change] * 60000).format('HH:mm'), offsets[change] - offsets[change + 1]]).toEqual([clock, minutes]);
	});

	test('the tests with the newest Node.js also measure the coverage, which has to be high', () => {
		const job = jobOf(workflow, 'unit-tests');
		const newest = /node-version: \[.*?(\d+)\]/.exec(job)[1];
		expect(job).toContain(`if: matrix.node-version == ${newest}\n        run: npm run test:coverage\n`);
		expect(JSON.parse(fs.readFileSync(path.join(WORKFLOWS, '..', '..', 'package.json'), 'utf8')).scripts['test:coverage']).toBe(
			'node scripts/coverage.js',
		);
		const thresholds = /^const THRESHOLDS = \{(.*)\};$/m
			.exec(fs.readFileSync(path.join(WORKFLOWS, '..', '..', 'scripts', 'coverage.js'), 'utf8'))[1]
			.match(/[\d.]+/g)
			.map(Number);
		expect(thresholds).toEqual([100, 100, 100, 100]);
	});

	// (trusted publishing needs npm 11.5.1. Node.js 22 comes with npm 10, and Node.js 24 came with 11.3 at first)
	test('a release is made with a Node.js whose npm can publish without a token', () => {
		const publish = jobOf(read('publish.yml'), 'publish');
		expect(Number(/node-version: (\d+)/.exec(publish)[1])).toBeGreaterThan(24);
	});
});
