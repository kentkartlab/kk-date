const fs = require('node:fs');
const path = require('node:path');
const { DateTime } = require('luxon');

/** The rows of the tables with this header in a guide, without the ticks around the code. */
function rowsOf(file, header) {
	const lines = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', file), 'utf8').split('\n');
	const rows = [];
	for (let i = 0; i < lines.length; i++) {
		if (lines[i] !== header) {
			continue;
		}
		for (i += 2; lines[i]?.startsWith('|'); i++) {
			const cells = lines[i].slice(2, -2).split(' | ');
			rows.push(cells.map((cell) => /^(`+) ?(.*?) ?\1$/.exec(cell)?.[2] ?? cell));
		}
	}
	return rows;
}

const compiled = new Map();

/** The value of an expression of a table, with these names. (Compiled once for the same names) */
function run(code, scope) {
	const names = Object.keys(scope);
	const key = `${names} ${code}`;
	if (!compiled.has(key)) {
		compiled.set(key, new Function(...names, `return (${code});`));
	}
	return compiled.get(key)(...Object.values(scope));
}

/** What is left of a result to compare it: of a date of any library the instant, and what it shows in which timezone. */
function plain(value) {
	if (typeof value !== 'object' || value === null) {
		return value;
	}
	const shown = DateTime.isDateTime(value) ? value.toFormat('yyyy-MM-dd HH:mm:ss.SSS ZZ') : value.format?.('YYYY-MM-DD HH:mm:ss.SSS Z');
	return `${value.valueOf()} ${shown}`;
}

/** Whole numbers, texts and instants have to be equal; of parts of a day or an hour the last digits can differ, and 0 is -0. */
const isSame = (a, b) => a === b || (typeof a === 'number' && !Number.isInteger(a) && Math.abs(a - b) < 1e-11 * Math.abs(a));

module.exports = { rowsOf, run, plain, isSame };
