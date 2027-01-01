/**
 * The path of kk-date as npm publishes it, which is what an application loads. It is made anew, in a process of its own: the memory and
 * the code of what makes it have nothing to do with what is measured.
 */
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build-package.js')], { stdio: ['ignore', 'ignore', 'inherit'] });

module.exports = path.join(ROOT, 'build', 'package');
