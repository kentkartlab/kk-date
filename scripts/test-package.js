#!/usr/bin/env node
/**
 * Runs the tests with the code of the package instead of the source: what is published has to be what was tested.
 *
 * Usage: node scripts/test-package.js [--package <folder>] [arguments of Jest]
 *
 * The package is made first (scripts/build-package.js). The tests run in a copy of the repository, in which its files stand in the place of
 * those they are made of. --package is for one that was made elsewhere: every file of it has to be the same.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { ROOT, listedFiles, buildPackage } = require('./build-package');

// These are about the text of the source, which is another one in the package
const LEFT_OUT = [
	'source.test.js', // rules for how the source is written
	'package-build.test.js', // compares the package with the source
	'small-caches.test.js', // puts other numbers into the lines with the limits of the caches
	'limits-of-all-tables.test.js', // the same
];

const args = process.argv.slice(2);
const given = args[0] === '--package' ? path.resolve(args.splice(0, 2)[1]) : null;

const directory = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kk-date-tested-')));
// (not in a `finally`, which process.exit() does not run)
process.on('exit', () => fs.rmSync(directory, { recursive: true, force: true }));
const packageFolder = path.join(directory, 'package');
buildPackage(packageFolder);

/** @returns {string[]} the files that are not the same in both folders, or only in one */
function differences(...folders) {
	const files = folders.flatMap((folder) =>
		fs.readdirSync(folder, { recursive: true }).filter((file) => fs.statSync(path.join(folder, file)).isFile()),
	);
	return [...new Set(files)].filter((file) => {
		const [one, other] = folders.map((folder) => path.join(folder, file)).map((name) => (fs.existsSync(name) ? fs.readFileSync(name) : null));
		return one === null || other === null || !one.equals(other);
	});
}
const changed = given === null ? [] : differences(packageFolder, given);
if (changed.length > 0) {
	console.error(`This package is not what \`npm run build\` makes of this source. Other files: ${changed.join(', ')}`);
	process.exit(1);
}

// None of the source is copied: a file that the package lacks is missing here, too
const repository = path.join(directory, 'repository');
const notCopied = new Set(['.git', 'node_modules', 'build', 'coverage', ...listedFiles()]);
const isCopied = (file) => !notCopied.has(path.relative(ROOT, file).split(path.sep).join('/'));
fs.cpSync(ROOT, repository, { recursive: true, filter: isCopied });
fs.cpSync(packageFolder, repository, { recursive: true });
// (that of the repository has the settings of Jest, and the tests read it)
fs.copyFileSync(path.join(ROOT, 'package.json'), path.join(repository, 'package.json'));
fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(repository, 'node_modules'), 'junction');

const jest = path.join(ROOT, 'node_modules', 'jest', 'bin', 'jest.js');
const patterns = ['/node_modules/', ...LEFT_OUT.map((file) => `/test/${file.replaceAll('.', '\\.')}$`)];
const { status } = spawnSync(
	process.execPath,
	[jest, `--cacheDirectory=${path.join(directory, 'cache')}`, ...args, '--testPathIgnorePatterns', ...patterns],
	{ cwd: repository, stdio: 'inherit' },
);
process.exit(status ?? 1);
