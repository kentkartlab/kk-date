/**
 * Writes src/timezone/daylight-exceptions.js: the periods in which the rule of isDST() (src/timezone/info.js), which only has the offsets of
 * Intl, does not find out what the flag "isdst" of the IANA time zone database says.
 *
 *   node scripts/generate-daylight-exceptions.js [--add] [<folder of compiled files>]     (/usr/share/zoneinfo, as macOS and Linux have it)
 *
 * The files have to be in the form "rearguard" (the one of macOS) or be read as such: summer is daylight time in Ireland and Namibia,
 * not a negative one in winter.
 *
 * The rule sees the offsets of the engine, whose data can be older (process.versions.tz). With --add, the periods that are in the table stay
 * in it: run it with each version of Node.js that is in use, first without --add.
 */
const fs = require('node:fs');
const path = require('node:path');

const isAdding = process.argv.includes('--add');
const folder = process.argv.slice(2).find((argument) => argument !== '--add') ?? '/usr/share/zoneinfo';
const HOUR = 3600;
const FIRST = Date.UTC(1900, 0, 1) / 1000;
// What is to come is left to the rule: the database only has the plans of today. So a period also ends here that has no end yet.
const LAST = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 1) / 1000;

// The rule alone
const file = path.join(__dirname, '..', 'src', 'timezone', 'daylight-exceptions.js');
if (!fs.existsSync(file)) {
	fs.writeFileSync(file, ''); // (to be found by require())
}
const table = require.resolve(file);
// name -> its exceptions
const kept = new Map();
if (isAdding) {
	const toSeconds = (text) => (text === '' ? Number.NEGATIVE_INFINITY : Date.parse(`${text}Z`) / 1000);
	for (const [, names, periods] of fs.readFileSync(file, 'utf8').matchAll(/'([a-z0-9_+/ -]+)',\s*'([-+][^']+)'/g)) {
		for (const name of names.split(' ')) {
			kept.set(
				name,
				periods.split(' ').map((period) => {
					const [from, to] = period.slice(1).split('/').map(toSeconds);
					return { from, to, isDaylight: period[0] === '+' };
				}),
			);
		}
	}
	console.log(`${kept.size} names are in the table`);
}
require.cache[table] = { id: table, filename: table, loaded: true, exports: { daylightException: () => undefined } };
const { isDST } = require('../src/timezone/info');
const { zoneOffsetMs } = require('../src/timezone/offset');

/** The periods of a compiled file (TZif, RFC 9636) between two changes of the clocks or of the flag, in seconds. */
function readPeriods(file) {
	const data = fs.readFileSync(file);
	const counts = (at) => [0, 1, 2, 3, 4, 5].map((i) => data.readUInt32BE(at + 20 + 4 * i));
	// the first block has numbers of 32 bits, the second one of 64
	const [isut, isstd, leap, time, type, char] = counts(0);
	const second = 44 + time * 5 + type * 6 + char + leap * 8 + isstd + isut;
	const [, , , times] = counts(second);
	const start = second + 44;
	const type_at = (index) => start + times * 9 + index * 6;
	const about = (index) => ({ offset: data.readInt32BE(type_at(index)), isDaylight: data[type_at(index) + 4] === 1 });
	const changes = [[Number.NEGATIVE_INFINITY, about(0)]];
	for (let i = 0; i < times; i++) {
		changes.push([Number(data.readBigInt64BE(start + i * 8)), about(data[start + times * 8 + i])]);
	}
	return changes.map(([from, type], i) => ({ ...type, from, to: changes[i + 1]?.[0] ?? Number.POSITIVE_INFINITY }));
}

/**
 * The part of a period in which the engine has the offset of the database (it can know an older date of a change), when the rule has another
 * answer in one of its hours: it depends on the time of the day, too. Else null.
 */
function exceptionIn(name, { from, to, isDaylight, offset }) {
	const first = Math.max(from, FIRST);
	const last = Math.min(to, LAST) - 1;
	const isKnown = (seconds) => zoneOffsetMs(name, seconds * 1000) === offset * 1000;
	let isException = false;
	let known_from = null;
	let known_to = null;
	const look = (at) => {
		if (isKnown(at)) {
			known_from = known_from ?? at;
			known_to = at;
			isException = isException || isDST(name, new Date(at * 1000)) !== isDaylight;
		}
	};
	for (let at = first; at < last; at += HOUR) {
		look(at);
	}
	if (last >= first) {
		look(last);
	}
	if (!isException) {
		return null;
	}
	// the second at which the engine begins and ceases to agree
	const edge = (known, unknown) => {
		while (Math.abs(known - unknown) > 1) {
			const middle = Math.trunc((known + unknown) / 2);
			if (isKnown(middle)) {
				known = middle;
			} else {
				unknown = middle;
			}
		}
		return known;
	};
	return {
		isDaylight,
		from: known_from === first ? from : edge(known_from, known_from - HOUR),
		to: known_to === last ? to : edge(known_to, Math.min(known_to + HOUR, last)) + 1,
	};
}

/** The exceptions among some periods, joined with those of the same flag between them. */
function exceptionsOf(name, periods) {
	const result = [];
	let last = null; // the exception before, while no period with the other flag has followed
	for (const period of periods) {
		if (last !== null && last.isDaylight !== period.isDaylight) {
			last = null;
		}
		const exception = exceptionIn(name, period);
		if (exception !== null) {
			if (last === null) {
				last = exception;
				result.push(last);
			} else {
				last.to = exception.to;
			}
		}
	}
	return result;
}

/** Two lists of exceptions of the same database as one. */
function united(one, other) {
	const result = [];
	for (const exception of [...one, ...other].sort((a, b) => a.from - b.from || a.to - b.to)) {
		const last = result[result.length - 1];
		if (last !== undefined && exception.from <= last.to && exception.isDaylight === last.isDaylight) {
			last.to = Math.max(last.to, exception.to);
		} else {
			result.push({ ...exception });
		}
	}
	return result;
}

// Morocco has kept its summer time since then, and puts the clocks back for Ramadan. For the database that is either a daylight time
// that ends for Ramadan, or a negative one in it: here it is neither
const MOROCCO = { names: ['Africa/Casablanca', 'Africa/El_Aaiun'], from: Date.UTC(2018, 9, 28, 2) / 1000 };
const withoutDaylight = (periods) =>
	periods.flatMap((period) => {
		const { from, to } = period;
		const before = from < MOROCCO.from ? [{ ...period, to: Math.min(to, MOROCCO.from) }] : [];
		return to > MOROCCO.from ? [...before, { ...period, from: Math.max(from, MOROCCO.from), isDaylight: false }] : before;
	});
const same = (periods) => periods;

// (local mean times end at a second)
const toText = (seconds) => (Number.isFinite(seconds) ? new Date(seconds * 1000).toISOString().slice(0, seconds % 60 === 0 ? 16 : 19) : '');
const rows = new Map();
const names = fs
	.readdirSync(folder, { recursive: true })
	.map((name) => String(name).split(path.sep).join('/'))
	.filter((name) => {
		try {
			new Intl.DateTimeFormat('en', { timeZone: name });
			return fs.statSync(path.join(folder, name)).isFile();
		} catch {
			return false; // (a folder, "posixrules", "+VERSION")
		}
	})
	.sort();
for (const name of names) {
	const periods = (MOROCCO.names.includes(name) ? withoutDaylight : same)(readPeriods(path.join(folder, name)))
		.filter(({ from }) => from < LAST)
		.map((period) => ({ ...period, to: Math.min(period.to, LAST) }));
	const exceptions = united(kept.get(name.toLowerCase()) ?? [], exceptionsOf(name, periods));
	if (exceptions.length > 0) {
		const key = exceptions.map(({ from, to, isDaylight }) => `${isDaylight ? '+' : '-'}${toText(from)}/${toText(to)}`).join(' ');
		rows.set(key, [...(rows.get(key) ?? []), name.toLowerCase()]);
	}
}

const version = [path.join(folder, '+VERSION'), path.join(folder, 'version')]
	.filter(fs.existsSync)
	.map((name) => fs.readFileSync(name, 'utf8').trim())[0];
fs.writeFileSync(
	file,
	`// The periods in which the flag "isdst" of the IANA time zone database cannot be concluded from the offsets (see isDaylightOffset() in info.js).
// Generated by scripts/generate-daylight-exceptions.js from version ${version ?? 'unknown'} (public domain): do not edit.

const { boundedSet } = require('../core/bounded-set');

// The names of a place in lower case, and its periods in UTC: + daylight saving time, - none; from/to, without "from" from the beginning
const ROWS = [
${[...rows].map(([key, list]) => `\t['${list.join(' ')}', '${key}'],`).join('\n')}
];

const toMs = (text) =>
	Date.UTC(+text.slice(0, 4), +text.slice(5, 7) - 1, +text.slice(8, 10), +text.slice(11, 13), +text.slice(14, 16), +text.slice(17, 19));

// name -> its periods as they are above; made when it is asked for the first time
let texts = null;
// timezone as it is spelt -> [from, to, whether it is daylight saving time, from…] in ms, null when it has none (bounded)
const foundPeriods = new Map();

function periodsOf(timezone) {
	if (texts === null) {
		texts = new Map(ROWS.flatMap(([names, periods]) => names.split(' ').map((name) => [name, periods])));
	}
	const periods = texts.get(timezone.toLowerCase()); // (Intl takes every spelling)
	if (periods === undefined) {
		return null;
	}
	return periods.split(' ').flatMap((period) => {
		const [from, to] = period.slice(1).split('/');
		return [from === '' ? Number.NEGATIVE_INFINITY : toMs(from), toMs(to), period[0] === '+'];
	});
}

/**
 * @param {string} timezone - in any spelling
 * @param {number} ms
 * @returns {boolean|undefined} whether it is daylight saving time then; undefined where the rule finds it out
 */
function daylightException(timezone, ms) {
	let periods = foundPeriods.get(timezone);
	if (periods === undefined) {
		periods = periodsOf(timezone);
		boundedSet(foundPeriods, timezone, periods);
	}
	if (periods !== null) {
		for (let i = 0; i < periods.length; i += 3) {
			if (ms >= periods[i] && ms < periods[i + 1]) {
				return periods[i + 2];
			}
		}
	}
	return undefined;
}

module.exports = { daylightException };
`,
);
console.log(`${names.length} names, ${rows.size} rows, ${fs.statSync(file).size} bytes`);
