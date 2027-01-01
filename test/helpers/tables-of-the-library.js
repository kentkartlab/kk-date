const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const ROOT = path.join(__dirname, '..', '..', path.sep);
// file -> name of a variable -> a function that gives its value
const files = new Map();

/**
 * From now on, every file of the library that is loaded leaves a way to look at its variables. For a process of its own.
 *
 * @param {Array<[string, string, string]>} changes - what is replaced before: file, text, by what
 * @returns {number[]} how often each of them was found; filled in while the files are loaded
 */
function open(changes) {
	const found = changes.map(() => 0);
	const own = Module._extensions['.js'];
	Module._extensions['.js'] = (module, file) => {
		const name = file.startsWith(ROOT) ? file.slice(ROOT.length).split(path.sep).join('/') : '';
		if (!/^(?:src\/|[\w-]+\.js$)/.test(name)) {
			own(module, file);
			return;
		}
		let code = fs.readFileSync(file, 'utf8');
		for (const [i, [changed, before, after]] of changes.entries()) {
			if (changed === name) {
				found[i] += code.split(before).length - 1;
				code = code.replace(before, after);
			}
		}
		const names = new Set([...code.matchAll(/^(?:const|let) (\w+)\b/gm)].map((match) => match[1]));
		module._compile(`${code}\n;module.look = { ${[...names].map((variable) => `${variable}: () => ${variable}`).join(', ')} };`, file);
		files.set(name, module.look);
	};
	return found;
}

const childrenOf = (value) => {
	if (value instanceof Map) {
		return [...value.keys(), ...value.values()];
	}
	if (value instanceof Set || Array.isArray(value)) {
		return [...value];
	}
	return [Object.prototype, null].includes(Object.getPrototypeOf(value)) ? Object.values(value) : [];
};
const isObject = (value) => value !== null && typeof value === 'object';

/**
 * How large the tables of the library are at the moment: every Map, Set, list and plain object a file has in a variable.
 *
 * @returns {Object<string, {size: number, all: number}>} by file and name; all: with everything that is in its entries
 */
function sizes() {
	const seen = new Set();
	const result = {};
	// (intl.js has a list of maps that belong to the other files)
	const entries = [...files].sort(([a], [b]) => (a === 'src/core/intl.js') - (b === 'src/core/intl.js'));
	for (const [file, variables] of entries) {
		for (const [name, look] of Object.entries(variables)) {
			const value = look();
			if (!isObject(value)) {
				continue;
			}
			let all = 0;
			const waiting = [value];
			while (waiting.length > 0) {
				const next = waiting.pop();
				if (!seen.has(next)) {
					seen.add(next);
					const children = childrenOf(next);
					all += next instanceof Map ? next.size : children.length;
					waiting.push(...children.filter(isObject));
				}
			}
			result[`${file} ${name}`] = { size: value instanceof Map || value instanceof Set ? value.size : childrenOf(value).length, all };
		}
	}
	return result;
}

module.exports = { open, sizes };
