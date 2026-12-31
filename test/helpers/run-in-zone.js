const path = require('node:path');
const { spawnSync } = require('node:child_process');

/**
 * Runs `body` in a fresh Node process whose system timezone is `tz` and returns its JSON output.
 * Scenarios that depend on the system zone (a UTC container, a system DST gap, the system-zone fast
 * paths) must not depend on the zone of the machine running the tests. `kk_date` is in scope;
 * Date.now() is pinned to `nowMs` when given.
 *
 * A process that never ends is stopped after two minutes: a second of work takes half a minute on a busy computer. So this is no limit for
 * the time that something takes. A test that is about it asks the process for the time of its processor.
 *
 * @param {string} tz
 * @param {string} body - function body returning a JSON-serializable value
 * @param {number} [nowMs]
 * @param {string} [before] - code that runs before kk-date is loaded, in the same scope
 * @param {object} [env] - more environment variables, e.g. LC_ALL for the language of the system
 * @returns {*}
 */
function runInZone(tz, body, nowMs, before = '', env = {}) {
	const index = JSON.stringify(path.join(__dirname, '..', '..', 'index.js'));
	const pin = nowMs === undefined ? '' : `Date.now = () => ${nowMs};`;
	const script = `${pin} ${before}; const kk_date = require(${index}); const out = (() => { ${body} })(); process.stdout.write(JSON.stringify(out));`;
	// (not as an argument: Windows allows 32,767 characters for all of them)
	const result = spawnSync(process.execPath, ['-'], { input: script, env: { ...process.env, ...env, TZ: tz }, encoding: 'utf8', timeout: 120000 });
	if (result.status !== 0) {
		throw result.error ?? new Error(result.stderr || `child process exited with ${result.status}`);
	}
	return JSON.parse(result.stdout);
}

module.exports = { runInZone };
