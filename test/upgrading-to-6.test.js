const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const fs = require('node:fs');
const path = require('node:path');
const kk_date = require('../index');
const { runInZone } = require('./helpers/run-in-zone');
const { isWindows } = require('./helpers/system');
const { NOW, TABLES, NUMBERS, shown, resultOf, isResult } = require('./helpers/changes-since-5.2');

// docs/UPGRADING-TO-6.md: every row of its tables, with what 5.2.0 gave (copied from a run of it) and what this version gives, and
// numbers of all lengths. (Its sentences are in prose.test.js, and what TypeScript says in types-of-the-documents.test.js)

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const ROOT = path.join(__dirname, '..');
const GUIDE = fs.readFileSync(path.join(ROOT, 'docs', 'UPGRADING-TO-6.md'), 'utf8');

function reset(timezone = 'UTC') {
	kk_date.config({ timezone, locale: 'en', weekStartDay: 0, strict: false, disambiguation: 'compatible' });
	kk_date.setUserTimezone(timezone);
	kk_date.caching({ status: false });
}

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
	reset();
});
afterEach(() => {
	jest.useRealTimers();
});
afterAll(() => reset(SYSTEM_TIMEZONE));

/** The rows of the first table under a heading, as lists of cells. */
function rowsUnder(heading) {
	const [, section] = GUIDE.split(`# ${heading}\n`);
	const [table] = /^\|.*\n\|[-|]+\n(?:\|.*\n)+/m.exec(section);
	return table
		.split('\n')
		.slice(2, -1)
		.map((line) => line.slice(2, -2).split(' | '));
}
const codesIn = (cell) => [...cell.matchAll(/`([^`]+)`/g)].map(([, code]) => code);

describe('the tables say what both versions give', () => {
	const HEADINGS = {
		OTHER_RESULTS: 'Another Result without an Error',
		ERRORS: 'An Error',
		PRINTED: 'Printed Differently',
		INTERNALS: 'Inside',
	};
	// What needs a process of its own, see below, and the package, which is not made here
	const ELSEWHERE = [
		'`process.env.TZ`',
		'A server with an abbreviation as its timezone',
		'A language the engine does not have',
		'The sources in `node_modules`',
	];
	const tables = Object.entries(HEADINGS).map(([name, heading]) => [
		heading,
		TABLES[name],
		rowsUnder(heading).filter(([use]) => !ELSEWHERE.some((start) => use.startsWith(start))),
	]);

	test.each(tables)('%s: each row of the guide is one here', (_, rows, cells) => {
		const wrong = [];
		expect(cells.length).toBe(rows.length);
		for (const [i, [use, before, now, todo]] of cells.entries()) {
			const examples = rows[i];
			// (besides the examples, the names of methods and modules stand between ticks)
			const codes = codesIn(use).filter((code) => !/^[\w./<=-]+(?:\(\))?$/.test(code));
			// (what two examples next to one another have in common is written once)
			const values = (index) => examples.map((example) => example[index]).filter((value, j, list) => value !== list[j - 1]);
			const said = [codes, codesIn(before), codesIn(now)];
			const expected = [examples.map(([code]) => code), values(1), values(2)];
			if (JSON.stringify(said) !== JSON.stringify(expected)) {
				wrong.push([said, expected]);
			}
			expect(todo.length).toBeGreaterThan(3);
			// (a row that is put in or moved would change what it means)
			expect(todo).not.toMatch(/^The same\b|\babove\b/);
		}
		expect(wrong).toEqual([]);
	});

	test.each(tables)('%s: this is what the examples give', (_, rows) => {
		const wrong = [];
		for (const [code, before, now, settings] of rows.flat()) {
			reset();
			kk_date.config(settings ?? {});
			const result = resultOf(kk_date, code);
			if (!isResult(result, now) || isResult(result, before)) {
				wrong.push(`${code}: ${result}, not ${now} (before: ${before})`);
			}
		}
		expect(wrong).toEqual([]);
		expect(rows.flat().length).toBeGreaterThanOrEqual(rows.length);
	});

	test('process.env.TZ, set after kk-date was loaded', () => {
		const code = "process.env.TZ = 'Asia/Tokyo'; return new kk_date('2026-07-01T12:00:00Z').format('HH:mm');";
		// 5.2.0: '12:00'
		expect(runInZone('UTC', code)).toBe('21:00');
	});

	test('a server with an abbreviation as its timezone', () => {
		const code =
			"return [new Date(2026, 0, 1).getTimezoneOffset(), kk_date.getTimezone(), new kk_date('2026-07-01T12:00:00Z').tz('Asia/Tokyo').format('HH:mm')];";
		const [offset, timezone, time] = runInZone('JST', code);
		// 5.2.0: 'Asia/Tokyo' and '12:00', where Date is in UTC (on other systems it can be in Tokyo)
		expect([offset, timezone]).toEqual(offset === 0 ? [0, 'UTC'] : [-540, 'Asia/Tokyo']);
		expect(time).toBe('21:00');
	});

	test('a language the engine does not have', () => {
		const GERMAN = { LC_ALL: 'de_DE.UTF-8', LANG: 'de_DE.UTF-8' };
		const code = `kk_date.config({ locale: 'jp' });
			const date = new kk_date('2024-05-23');
			return [new Intl.DateTimeFormat(undefined, { month: 'long' }).format(new Date(2024, 4, 23)), date.format('DD MMMM')];`;
		const [system, name] = runInZone('UTC', code, undefined, '', GERMAN);
		const [, before, now] = rowsUnder('Printed Differently').find(([use]) => use.startsWith('A language the engine does not have'));
		expect([before, now]).toEqual(['`23 Mai`', '`23 May`']); // (5.2.0: '23 Mai')
		expect(name).toBe('23 May');
		// (on Windows, the language is a setting of the user)
		expect(isWindows || system).toBe(isWindows || 'Mai');
	});

	// (all functions of that file which were public as well in 5.2.0)
	test('what takes the place of kk-date/functions is there', () => {
		const names = codesIn(rowsUnder('An Error').at(-1)[3]).filter((code) => code.endsWith('()'));
		const statics = ['checkTimezone', 'convertToTimezone', 'duration', 'getAvailableTimezones', 'getTimezoneAbbreviation'];
		expect(names.sort()).toEqual([...statics, 'getTimezoneInfo', 'getTimezoneOffset', 'isDST'].map((name) => `kk_date.${name}()`));
		expect(names.filter((name) => typeof kk_date[name.slice(8, -2)] !== 'function')).toEqual([]);
	});
});

describe('numbers', () => {
	const MAX = 8.64e15;
	const digitsOf = (number) => String(Math.abs(Math.trunc(number))).length;
	const isSeconds = (number) => digitsOf(number) <= 10;
	// 5.2.0 counted the minus
	const wasSeconds = (number) => String(Math.trunc(number)).length <= 10;
	const msOf = (number, inSeconds) => (inSeconds ? number * 1000 : number);

	// The least and the largest number of every length from 1 to 16 digits, with both neighbours of each, and both signs
	const limits = new Set();
	for (let digits = 1n; digits <= 16n; digits++) {
		for (const limit of [10n ** (digits - 1n), 10n ** digits - 1n]) {
			for (const number of [limit - 1n, limit, limit + 1n].filter((value) => value < 10n ** 16n)) {
				limits.add(String(number)).add(String(-number));
			}
		}
	}
	const texts = [...limits];
	const numbers = texts.map(Number);

	test('the table of the guide', () => {
		const rows = rowsUnder('Negative Numbers').map((cells) => cells.map((cell) => cell.replace(/[*`]/g, '')));
		expect(rows).toEqual(
			NUMBERS.map(([number, before, now]) => [String(digitsOf(number)), String(number), before, before === now ? 'the same' : now]),
		);
		for (const [number, before, now] of NUMBERS) {
			expect([number, shown(kk_date, new kk_date(number))]).toEqual([number, now]);
			expect([number, shown(kk_date, new Date(msOf(number, wasSeconds(number))))]).toEqual([number, before]);
		}
	});

	// (without an option, with each of them, and as the argument of a method)
	const READERS = {
		'the constructor': (number) => new kk_date(number).getTime(),
		'a timezone': (number) => new kk_date(number, { timezone: 'Asia/Tokyo' }).getTime(),
		strict: (number) => new kk_date(number, { strict: true }).getTime(),
		disambiguation: (number) => new kk_date(number, null, { disambiguation: 'reject' }).getTime(),
		immutable: (number) => new kk_date.immutable(number).getTime(),
		'diff()': (number) => new kk_date(0).diff(number, 'milliseconds'),
		'isBefore()': (number) => {
			// (between the milliseconds next to it)
			const [low, high] = [-1, 1].map((step) => new Date(msOf(number, isSeconds(number)) + step));
			const isBetween = new kk_date(low).isBefore(number) && !new kk_date(high).isBefore(number);
			return isBetween ? msOf(number, isSeconds(number)) : 'another date';
		},
		convertToTimezone: (number) => kk_date.convertToTimezone(number, 'UTC', 'UTC').getTime(),
	};
	test.each(Object.entries(READERS))('%s: up to ten digits are seconds, more are milliseconds, with and without a minus', (_, read) => {
		for (const caching of [false, true, true]) {
			kk_date.caching({ status: caching });
			const wrong = numbers
				.filter((number) => Math.abs(msOf(number, isSeconds(number))) < MAX)
				.map((number) => [number, read(number), msOf(number, isSeconds(number))])
				.filter(([, found, expected]) => found !== expected && !(found === 0 && expected === 0));
			expect(wrong).toEqual([]);
		}
		expect(numbers.length).toBe(1 + 2 * (2 + 15 * 4 + 2));
	});

	test('beyond the range of Date they are none', () => {
		const tooLarge = numbers.filter((number) => Math.abs(number) > MAX);
		for (const number of [...tooLarge, MAX + 1, -MAX - 1]) {
			for (const read of [(value) => new kk_date(value), (value) => new kk_date(0).isBefore(value)]) {
				expect(() => read(number)).toThrow('Invalid Date');
			}
		}
		expect([MAX, -MAX].map((number) => new kk_date(number).getTime())).toEqual([MAX, -MAX]);
	});

	test('those that are another date since 5.2.0 are the ones the guide says', () => {
		const changed = [...numbers, -1262304000, -9999999999.9, -1000000000.5, -999999999.9, -10000000000.5].filter(
			(number) => isSeconds(number) !== wasSeconds(number),
		);
		const isConcerned = (number) => number > -10000000000 && number <= -1000000000;
		expect(changed.length).toBeGreaterThan(5);
		expect(changed.filter((number) => !isConcerned(number))).toEqual([]);
		expect(numbers.filter((number) => isConcerned(number) && !changed.includes(number))).toEqual([]);
		for (const number of changed) {
			expect(Math.abs(new kk_date(number).getTime() - number * 1000)).toBeLessThan(1);
		}
		// the same limits in the queries for a database
		expect(GUIDE).toContain('WHERE born_at > -10000000000 AND born_at <= -1000000000;');
		expect(GUIDE).toContain('{ $gt: -10000000000, $lte: -1000000000 }');
		// "the numbers from -9999999999 to -1000000000": what they are as milliseconds, and as seconds
		const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
		expect([-9999999999, -1000000000].map(dayOf)).toEqual(['1969-09-07', '1969-12-20']);
		expect([-9999999999, -1000000000].map((number) => dayOf(number * 1000))).toEqual(['1653-02-10', '1938-04-24']);
		expect(GUIDE.replace(/\s+/g, ' ')).toContain('the time from 7 September to 20 December 1969, as seconds from 10 February 1653 to 24 April 1938.');
		// "those from 20 December 1969 to 26 April 1970 have ten digits or less"
		expect([-999999999, 9999999999].map(dayOf)).toEqual(['1969-12-20', '1970-04-26']);
	});

	test('the tokens X and x give back what was read, and a number in seconds', () => {
		for (const number of numbers.filter((value) => Math.abs(msOf(value, isSeconds(value))) <= MAX)) {
			const ms = msOf(number, isSeconds(number));
			const date = new kk_date(number);
			expect([number, date.format('X') + 0, date.format('x') + 0]).toEqual([number, Math.floor(ms / 1000) + 0, ms + 0]);
			expect(date.format('[at] X x')).toBe(`at ${Math.floor(ms / 1000) + 0} ${ms + 0}`);
			if (isSeconds(number)) {
				expect(new kk_date(date.format('X')).getTime()).toBe(date.getTime());
			}
		}
	});

	// As a text, a number has the unit of its token, whatever its length is
	test('isValid() takes up to 13 digits for X and 16 for x, and with is_strict those in the range of Date', () => {
		for (const text of texts) {
			const ms = Math.abs(Number(text));
			const found = ['X', 'x'].flatMap((token) => [kk_date.isValid(text, token), kk_date.isValid(text, token, true)]);
			expect([text, ...found]).toEqual([text, digitsOf(text) <= 13, ms * 1000 <= MAX, true, ms <= MAX]);
		}
	});

	test('a number as a text is no timestamp', () => {
		// (with up to 8, with 12 and with 14 digits, it can be a date: '20240823', '202408231030', '20240823103000')
		const others = texts.filter((text) => ![8, 12, 14].includes(digitsOf(text)) && digitsOf(text) > 6);
		expect(others.length).toBeGreaterThan(50);
		for (const text of others) {
			expect(() => new kk_date(text)).toThrow('Invalid Date');
		}
	});
});

test('the comparison with your own data finds what has changed', () => {
	// What the guide shows, with a stand-in for 5.2.0: it takes ten digits with a minus for milliseconds
	class Before extends kk_date {
		constructor(date, ...rest) {
			super(date <= -1000000000 && date > -10000000000 ? new Date(date) : date, ...rest);
		}
	}
	const [, code] = /^```js\n(const versions = [\s\S]*?)^```$/m.exec(GUIDE);
	const printed = [];
	const load = (name) => ({ 'kk-date-5': Before, 'kk-date': kk_date })[name];
	new Function('require', 'console', code)(load, { table: (rows) => printed.push(rows) });
	expect(printed).toEqual([[[-1262304000, '1969-12-17T09:21:36.000Z', '1930-01-01T00:00:00.000Z']]]);
});

test('whoever upgrades finds the guide', () => {
	for (const [file, link] of [
		['README.md', '](docs/UPGRADING-TO-6.md)'],
		['CHANGELOG.md', '](docs/UPGRADING-TO-6.md)'],
		['docs/VERSIONING.md', '](UPGRADING-TO-6.md)'],
	]) {
		const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
		expect(file === 'CHANGELOG.md' ? text.split('\n## v')[1] : text).toContain(link);
	}
});
