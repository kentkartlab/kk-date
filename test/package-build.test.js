const { describe, test, expect, beforeAll, afterAll } = require('@jest/globals');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { gzipSync } = require('node:zlib');
const typescript = require('typescript');
const { buildPackage } = require('../scripts/build-package');

// What scripts/build-package.js makes of the source for npm. (test/package-contents.test.js has the list of its files, and
// scripts/test-package.js runs all tests with its code.)

/**
 * The sizes the package may have, in KB (1,024 bytes):
 * - packed: what npm downloads, as `npm pack` says.
 * - loaded: what an application for browsers gets bigger by: the code that require('kk-date') loads, gzipped in one piece. (A minifier
 *   also shortens the names in it, which saves another fifth.)
 */
const LIMITS = { packed: 136, loaded: 113 };
const TOO_BIG = `The package is bigger than it may be. Look for what nobody needs (npm run build, then \`npm pack --dry-run ./build/package\` lists the
size of every file): a table that can be shorter, code that is there twice. When all of it is worth its size to everybody who loads kk-date, set
LIMITS in test/package-build.test.js a little above the new size, and say in CHANGELOG.md what it is for.`;

const ROOT = path.join(__dirname, '..');
const readSource = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

let directory;
let built;
let files;
let code;
const readBuilt = (file) => fs.readFileSync(path.join(built, file), 'utf8');

beforeAll(() => {
	directory = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kk-date-build-')));
	built = path.join(directory, 'package');
	files = buildPackage(built);
	code = files.filter((file) => file.endsWith('.js'));
}, 60000);

afterAll(() => {
	fs.rmSync(directory, { recursive: true, force: true });
});

/** Runs npm with no way to a registry, in a shell: on Windows, it is a script. */
function npm(folder, command) {
	const { status, stdout, stderr } = spawnSync(`npm ${command} --registry=http://127.0.0.1:9 --fetch-retries=0`, {
		cwd: folder,
		encoding: 'utf8',
		env: { ...process.env, npm_config_cache: path.join(directory, 'cache'), npm_config_update_notifier: 'false' },
		shell: true,
	});
	return { status, stdout, stderr };
}

/** The syntax tree as a list, without the parentheses, which are no nodes of their own, and with the line of each node. */
function treeOf(text) {
	const { ScriptTarget, ScriptKind, SyntaxKind, NodeFlags, createSourceFile, forEachChild } = typescript;
	const file = createSourceFile('code.js', text, ScriptTarget.Latest, false, ScriptKind.JS);
	expect(file.parseDiagnostics).toEqual([]);
	const nodes = [];
	const visit = (node, depth) => {
		if (node.kind === SyntaxKind.ParenthesizedExpression) {
			forEachChild(node, (child) => visit(child, depth));
			return;
		}
		// (the sign of `-a` and `a++`, and `let` and `const`, are no nodes)
		const own = [node.text, node.rawText, node.operator, node.flags & NodeFlags.BlockScoped].map((value) => value ?? '').join(' ');
		const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
		// (the signs of `a ? b : c` are in the line of what stands in front of them)
		const isSign = node.kind === SyntaxKind.QuestionToken || node.kind === SyntaxKind.ColonToken;
		nodes.push(`${depth} ${SyntaxKind[node.kind]} ${own} ${isSign ? '' : line + 1}`);
		forEachChild(node, (child) => visit(child, depth + 1));
	};
	forEachChild(file, (child) => visit(child, 0));
	return nodes;
}

describe('the code of the package', () => {
	test.each([
		['const a = 1;', 'let a = 1;'],
		['a = b - c;', 'a = b + c;'],
		['a = -b;', 'a = +b;'],
		['a = (b + c) * d;', 'a = b + c * d;'],
		["a = 'b';", "a = 'B';"],
		['a = /b/g;', 'a = /b/;'],
		['a = `b`;', 'a = `B`;'],
		['a = b?.c;', 'a = b.c;'],
		['function a() {}', 'function* a() {}'],
		['if (a) b(); else c();', 'if (a) b(); c();'],
		["'use strict'; a();", 'a();'],
		['a();\nb();', 'a(); b();'],
	])('a comparison of trees notices a difference: %j, %j', (one, other) => {
		expect(treeOf(one)).not.toEqual(treeOf(other));
		expect(treeOf(one)).toEqual(treeOf(`/* ${one.length} */ ${one.replaceAll(' = ', '=')} // comment`));
	});

	// (TypeScript reads both, so that a mistake of Babel in reading does not hide itself)
	test('is the source, piece by piece, and each piece is in its line', () => {
		let count = 0;
		for (const file of code) {
			const [expected, found] = [readSource(file), readBuilt(file)].map(treeOf);
			const index = expected.findIndex((node, i) => node !== found[i]);
			expect([file, found[index], found.length]).toEqual([file, expected[index], expected.length]);
			count += found.length;
		}
		expect(code.length).toBeGreaterThan(50);
		expect(count).toBeGreaterThan(50000);
	}, 60000);

	test('has no comments but a notice of copyright, and no space at the ends of its lines', () => {
		const commentsOf = (text) => {
			const scanner = typescript.createScanner(typescript.ScriptTarget.Latest, false, typescript.LanguageVariant.Standard, text);
			const comments = [];
			const { SingleLineCommentTrivia, MultiLineCommentTrivia, SlashToken, SlashEqualsToken, EndOfFileToken } = typescript.SyntaxKind;
			for (let token = scanner.scan(); token !== EndOfFileToken; token = scanner.scan()) {
				if (token === SingleLineCommentTrivia || token === MultiLineCommentTrivia) {
					comments.push(scanner.getTokenText());
				} else if (token === SlashToken || token === SlashEqualsToken) {
					scanner.reScanSlashToken(); // (a regular expression can have what looks like a comment)
				}
			}
			return comments;
		};
		expect(commentsOf("a = 'https://b'; // c\n/* d */ b = /[/*]/;")).toEqual(['// c', '/* d */']);
		expect(code.flatMap((file) => commentsOf(readSource(file))).length).toBeGreaterThan(1000);
		expect(code.flatMap((file) => commentsOf(readBuilt(file)))).toEqual(['// (© Unicode, Inc., Unicode License v3, see THIRD-PARTY-LICENSES.txt)']);
		expect(code.filter((file) => /^[ \t]|[ \t]$/m.test(readBuilt(file)))).toEqual([]);
	});

	// An error in an application: what it says, the functions it comes from and their lines, which are those of the source on GitHub
	test('fails like the source, in the same lines', () => {
		const CALLS = [
			"new kk_date('foo')",
			"new kk_date('2024-08-23', { timeZone: 'UTC' })",
			"new kk_date('2024-08-23').add(1, 'day')",
			"new kk_date('2024-08-23').set('years', 1e9)",
			"new kk_date('2024-08-23').format('...')",
			"new kk_date('2024-08-23').tz('Mars/Olympus')",
			"new kk_date('2024-08-23').diff('foo', 'days')",
			"kk_date.isValid('2024-08-23')",
			'kk_date.config({ weekStartDay: 9 })',
			"kk_date.duration('1', 'foo')",
			"new kk_date.immutable('foo')",
			"kk_date.prepare({ locales: 'de' })",
			"kk_date.getTimezoneOffset('Mars/Olympus', new Date())",
		];
		const errorsOf = (root) => {
			const script = `
				const ROOT = ${JSON.stringify(root)};
				const kk_date = require(ROOT);
				Error.stackTraceLimit = Infinity;
				const errors = [${CALLS.map((call) => `() => ${call}`).join(', ')}].map((call) => {
					try {
						return call();
					} catch (error) {
						const own = error.stack.split('\\n').filter((line) => line.includes(ROOT));
						return [String(error), ...own.map((line) => line.replace(ROOT, '').replaceAll('\\\\', '/').replace(/:\\d+(\\)?)$/, '$1').trim())];
					}
				});
				process.stdout.write(JSON.stringify(errors));`;
			return JSON.parse(spawnSync(process.execPath, ['-e', script], { encoding: 'utf8' }).stdout);
		};
		const expected = errorsOf(fs.realpathSync(ROOT));
		// (each call fails, in a line that does so)
		for (const [, first] of expected) {
			const [, file, line] = /\/?([\w./-]+\.js):(\d+)\)?$/.exec(first);
			expect(readSource(file).split('\n')[line - 1]).toMatch(/\bthrow\b|Error\(/);
		}
		expect(errorsOf(built)).toEqual(expected);
	});

	// Node.js prints the line an error comes from. One that is a whole file fills the window
	test('an error that nobody catches shows one short line of it', () => {
		const { stderr } = spawnSync(process.execPath, ['-e', `new (require(${JSON.stringify(built)}))('foo')`], { encoding: 'utf8' });
		expect(stderr.split(/\r?\n/).slice(1, 3)).toEqual(["throw new Error('Invalid Date');", '^']);
	});
});

test('the types are those of the source, with the comments that editors show', () => {
	expect(readBuilt('index.d.ts')).toBe(readSource('index.d.ts'));
	expect(readBuilt('index.d.ts')).toMatch(/\/\*\*/);
});

// A field that is new in package.json is either of use to applications, or belongs into DEVELOPMENT_FIELDS of scripts/build-package.js
test('package.json has what applications need', () => {
	const source = JSON.parse(readSource('package.json'));
	const found = JSON.parse(readBuilt('package.json'));
	expect(Object.keys(found).sort()).toEqual([
		...['author', 'bugs', 'description', 'engines', 'homepage', 'keywords', 'license', 'main', 'maintainers', 'name'],
		...['repository', 'types', 'version'],
	]);
	expect(source).toMatchObject(found);
	// (npm compares it with the repository of the workflow that publishes)
	expect(found.repository.url).toBe('git+https://github.com/kentkartlab/kk-date.git');
});

test('the package is not bigger than it may be', () => {
	const [report] = Object.values(JSON.parse(npm(built, 'pack --dry-run --json --loglevel=error').stdout));
	const script = `require(${JSON.stringify(built)}); process.stdout.write(JSON.stringify(Object.keys(require.cache)));`;
	const loaded = JSON.parse(spawnSync(process.execPath, ['-e', script], { encoding: 'utf8' }).stdout);
	const sizes = {
		packed: report.size,
		loaded: gzipSync(loaded.map((file) => fs.readFileSync(file, 'utf8')).join(''), { level: 9 }).length,
	};
	expect(loaded.length).toBeGreaterThan(50);
	for (const [name, limit] of Object.entries(LIMITS)) {
		const size = Math.ceil((sizes[name] / 1024) * 10) / 10;
		if (size > limit) {
			throw new Error(`${name}: ${size} KB, the limit is ${limit} KB. ${TOO_BIG}`);
		}
		if (size < limit * 0.95) {
			throw new Error(`${name}: ${size} KB. With a limit of ${limit} KB nobody notices that it grows again: set LIMITS a little above it.`);
		}
	}
});

// (`private` stops npm where it does not start scripts: `ignore-scripts` in the settings of a user)
describe('publishing by hand', () => {
	test('the source is refused, before anything is sent', () => {
		const { status, stderr } = npm(ROOT, 'publish --dry-run');
		expect(stderr).toMatch(/^This is the source, not the package\. .*docs\/VERSIONING\.md$/m);
		expect(status).not.toBe(0);
		expect(JSON.parse(readSource('package.json')).private).toBe(true);
	});

	test('the folder that is made of it is not', () => {
		const { status, stdout, stderr } = npm(directory, 'publish ./package --dry-run');
		expect([status, stdout]).toEqual([0, `+ kk-date@${JSON.parse(readSource('package.json')).version}\n`]);
		expect(stderr).toContain('src/kk-date.js');
	});
});
