#!/usr/bin/env node
/**
 * Makes the package that is published on npm, in build/package: `npm publish` and the tests of the package take that folder.
 *
 * Usage: node scripts/build-package.js
 *
 * It has the files of the source under the same names. The code is without comments and without the space nobody needs, which are nearly
 * half of its size. Everything else stays as it is written: the names, the texts, and the line each piece of code is in, so that an error in
 * an application names the line of the source, and Node.js prints that line and not a whole file. index.d.ts keeps its comments, which
 * editors show.
 */
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');
const { transformSync } = require('@babel/core');

const ROOT = path.resolve(__dirname, '..');
const PACKAGE = path.join(ROOT, 'build', 'package');
// What package.json has for those who work on kk-date. (`private` keeps npm from publishing the source instead of the package.)
const DEVELOPMENT_FIELDS = ['private', 'files', 'scripts', 'devDependencies', 'overrides', 'jest'];

/** @returns {string[]} the files npm takes from the repository: those of `files` in package.json, and the ones it always takes */
function listedFiles() {
	// (in a shell: on Windows, npm is a script)
	const output = execSync('npm pack --dry-run --json --ignore-scripts --loglevel=error', {
		cwd: ROOT,
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'inherit'],
	});
	return Object.values(JSON.parse(output))[0].files.map((file) => file.path);
}

/** @returns {string} the code without comments, but for the notice of a copyright */
function withoutComments(code, filename) {
	const options = { filename, configFile: false, babelrc: false, sourceType: 'script', compact: true, retainLines: true };
	return `${transformSync(code, { ...options, shouldPrintComment: (comment) => comment.includes('©') }).code}\n`;
}

function forUsers(packageJson) {
	const fields = Object.entries(JSON.parse(packageJson)).filter(([name]) => !DEVELOPMENT_FIELDS.includes(name));
	return `${JSON.stringify(Object.fromEntries(fields), null, '\t')}\n`;
}

/** @returns {string} what the package has in this file */
function contentOf(file) {
	const content = fs.readFileSync(path.join(ROOT, file), 'utf8');
	if (file === 'package.json') {
		return forUsers(content);
	}
	return file.endsWith('.js') ? withoutComments(content, file) : content;
}

/**
 * @param {string} folder - is made; it must not have anything in it
 * @returns {string[]} its files
 */
function buildPackage(folder) {
	const files = listedFiles();
	const contents = files.map(contentOf); // (first: a file with a mistake leaves no half of a package behind)
	for (const [i, file] of files.entries()) {
		const target = path.join(folder, file);
		fs.mkdirSync(path.dirname(target), { recursive: true });
		fs.writeFileSync(target, contents[i]);
	}
	return files;
}

if (require.main === module) {
	fs.rmSync(PACKAGE, { recursive: true, force: true });
	const files = buildPackage(PACKAGE);
	const bytes = files.reduce((sum, file) => sum + fs.statSync(path.join(PACKAGE, file)).size, 0);
	console.log(`${path.relative(ROOT, PACKAGE)}: ${files.length} files, ${Math.round(bytes / 1024)} KB`);
}

module.exports = { ROOT, listedFiles, buildPackage };
