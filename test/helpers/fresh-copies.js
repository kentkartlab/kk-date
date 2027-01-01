const path = require('node:path');

/**
 * Code for a process of its own (see runInZone()): `load()` gives a new copy of kk-date, which knows nothing yet. The files are only compiled once,
 * so that this takes a millisecond instead of ten.
 *
 * It only has some of the languages, as every copy asks for the names of all it has when a text is no date: a quarter of a second for 250.
 *
 * @param {string[]} languages - of iso6391_languages
 * @param {string[]} [others] - of other_languages
 * @returns {string}
 */
const loadWith = (languages, others = ['ga']) => `
	const ROOT = ${JSON.stringify(path.join(__dirname, '..', '..', path.sep))};
	const compiled = new Map();
	require('node:module')._extensions['.js'] = (module, file) => {
		if (!compiled.has(file)) {
			const code = require('node:fs').readFileSync(file, 'utf8');
			compiled.set(file, require('node:vm').compileFunction(code, ['exports', 'require', 'module', '__filename'], { filename: file }));
		}
		compiled.get(file)(module.exports, (id) => module.require(id), module, file);
	};
	const load = () => {
		for (const file of Object.keys(require.cache)) {
			delete require.cache[file];
		}
		const { iso6391_languages, other_languages } = require(ROOT + 'constants.js');
		for (const language of Object.keys(iso6391_languages)) {
			if (!${JSON.stringify(languages)}.includes(language)) { delete iso6391_languages[language]; }
		}
		other_languages.splice(0, Infinity, ...${JSON.stringify(others)});
		return require(ROOT + 'index.js');
	};`;

module.exports = { loadWith };
