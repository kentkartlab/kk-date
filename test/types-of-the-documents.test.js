const { describe, test, expect } = require('@jest/globals');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { rowsOf } = require('./helpers/guide-tables');

// The code of the documentation against the types: what it shows as right has to compile, and what the guides say about the compiler
// has to be so. (docs.test.js and migration-guides.test.js run this code; types.test.js compiles code written for the types.)

const ROOT = path.join(__dirname, '..');
const FILES = ['README.md', ...fs.readdirSync(path.join(ROOT, 'docs')).map((name) => `docs/${name}`)];
const OPTIONS = {
	strict: true,
	noEmit: true,
	target: ts.ScriptTarget.ES2022,
	module: ts.ModuleKind.CommonJS,
	moduleResolution: ts.ModuleResolutionKind.Node10,
	types: [],
};
// "Parameter … implicitly has an 'any' type": the documents have JavaScript, without types for the arguments of a function
const WITHOUT_TYPES = new Set([7006, 7031]);

// (those of TypeScript itself are most of what there is to read, and the same for every program)
const realFiles = new Map();

/** Files that only exist here: { name: code } next to index.d.ts, with the errors of each as [line, message]. */
function errorsOf(files) {
	const paths = Object.fromEntries(Object.keys(files).map((name) => [path.join(ROOT, 'test', 'types', name).split(path.sep).join('/'), name]));
	const host = ts.createCompilerHost(OPTIONS);
	const { getSourceFile, fileExists } = host;
	host.getSourceFile = (name, ...rest) => {
		if (paths[name] !== undefined) {
			return ts.createSourceFile(name, files[paths[name]], OPTIONS.target, true);
		}
		if (!realFiles.has(name)) {
			realFiles.set(name, getSourceFile.call(host, name, ...rest));
		}
		return realFiles.get(name);
	};
	host.fileExists = (name) => paths[name] !== undefined || fileExists.call(host, name);
	const program = ts.createProgram(Object.keys(paths), OPTIONS, host);
	const errors = Object.fromEntries(Object.keys(files).map((name) => [name, []]));
	for (const { file, start, code, messageText } of ts.getPreEmitDiagnostics(program)) {
		const name = file === undefined ? undefined : paths[file.fileName];
		if (name === undefined) {
			throw new Error(ts.flattenDiagnosticMessageText(messageText, ' '));
		}
		if (!WITHOUT_TYPES.has(code)) {
			errors[name].push([file.getLineAndCharacterOfPosition(start).line, ts.flattenDiagnosticMessageText(messageText, ' ')]);
		}
	}
	return errors;
}

// Temporal as an application with a polyfill has it, and the other libraries without types: this is about those of kk-date
const GLOBALS = `import { Temporal as Polyfill } from '@js-temporal/polyfill';
declare global {
	var Temporal: typeof Polyfill;
	function require(name: 'kk-date'): typeof import('../../index');
	function require(name: string): any;
}`;
const IMPORT = "import kk = require('../../index');";

/** The blocks of a document, as [number of the first line, lines]. */
function blocksOf(file) {
	const lines = fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n');
	const blocks = [];
	for (let i = 0; i < lines.length; i++) {
		if (lines[i].trim() === '```javascript') {
			const start = i + 1;
			while (lines[++i].trim() !== '```') {}
			blocks.push([start + 1, lines.slice(start, i)]);
		}
	}
	return blocks;
}

describe('the code of the documentation', () => {
	// { file: { number: [document, its first line, lines] } }
	const blocks = Object.fromEntries(
		FILES.flatMap((file) => blocksOf(file).map(([line, lines]) => [`${file.replace(/\W/g, '-')}-${line}.ts`, { file, line, lines }])),
	);
	const files = Object.fromEntries(
		Object.entries(blocks).map(([name, { lines }]) => {
			const isGiven = lines.some((line) => /\bkk_date\b.*= require/.test(line));
			return [name, [`${IMPORT}${isGiven ? '' : ' const kk_date = kk;'} export {};`, ...lines].join('\n')];
		}),
	);
	const refused = Object.entries(errorsOf({ 'globals.d.ts': GLOBALS, ...files })).flatMap(([name, errors]) =>
		errors.map(([number, message]) => {
			const { file, line, lines } = blocks[name];
			return { place: `${file}:${line + number - 1}`, code: lines[number - 1].trim(), message };
		}),
	);

	// What the documents show although TypeScript refuses it, and say so
	const KNOWN = [
		"new kk_date('2024-08-24') - new kk_date('2024-08-23');", // "To subtract them, TypeScript wants getTime()"
		"new kk_date('2026-12-29T10:30', { zone: 'America/New_York' }).toISOString();", // "has no effect (TypeScript refuses it)"
	];
	const isError = ({ code }) => /\/\/ throws/.test(code);
	const isKnown = ({ code }) => KNOWN.some((known) => code.startsWith(known));

	test('compiles', () => {
		expect(Object.keys(blocks).length).toBeGreaterThan(100);
		expect(refused.filter((error) => !isError(error) && !isKnown(error))).toEqual([]);
		// (they are still refused)
		expect(KNOWN.filter((known) => !refused.some(({ code }) => code.startsWith(known)))).toEqual([]);
	});

	test('is refused where a value of the wrong type throws', () => {
		const codes = refused.filter(isError).map(({ code }) => code.replace(/;\s+\/\/ .*$/, ''));
		expect(codes.sort()).toEqual(
			[
				"new kk_date('2024-08-23 14:00', { timeZone: 'Asia/Tokyo' })",
				"new kk_date('2024-08-23').set('hours', null)",
				"kk_date.caching({ status: 'on' })",
				'kk_date.config({ weekStartDay: 7 })',
				"kk_date.config({ weekStartDay: '1' })",
				"kk_date.config({ timeZone: 'Asia/Tokyo' })",
			].sort(),
		);
	});
});

describe('the tables of the guides', () => {
	const NAMES = `declare const text: string, iso: string, zone: string, ms: number, seconds: number, year: number, month: number, day: number;
declare const date: kk, other: kk, start: kk, end: kk;`;

	test.each([
		['MIGRATING-FROM-MOMENT.md', '| Moment.js | kk-date |', 'const kk_date = kk;'],
		['MIGRATING-FROM-DAYJS.md', '| Day.js | kk-date |', 'const { immutable: kk_date } = kk;'],
		['MIGRATING-FROM-LUXON.md', '| Luxon | kk-date |', 'const { immutable: kk_date } = kk;'],
	])('%s: what to write instead compiles', (file, header, given) => {
		const rows = rowsOf(file, header).map(([, after]) => after);
		expect(rows.length).toBeGreaterThan(60);
		const code = [`${IMPORT} ${given} ${NAMES.replaceAll('\n', ' ')}`, ...rows.map((row) => `(${row});`)].join('\n');
		const { 'rows.ts': errors } = errorsOf({ 'globals.d.ts': GLOBALS, 'rows.ts': code });
		expect(errors.map(([number, message]) => [rows[number - 1], message])).toEqual([]);
	});

	// What compiled with the types of 5.2.0, by the start of its row in docs/UPGRADING-TO-6.md, and what to write instead
	const SINCE_5_2 = {
		'`new kk_date(maybe)`': ['new kk_date(maybe);', 'maybe === undefined ? new kk_date() : new kk_date(maybe);'],
		'`const labels: Record<kk_date.TimeUnit, string>`': [
			"{ const labels: Record<kk_date.TimeUnit, string> = { seconds: 's', minutes: 'm', hours: 'h', days: 'd', months: 'M', years: 'y' }; }",
			"{ const labels: Record<kk_date.TimeUnit, string> = { seconds: 's', minutes: 'm', hours: 'h', days: 'd', months: 'M', years: 'y', quarters: 'Q', milliseconds: 'ms' }; }",
		],
		'`const text: string = date.format(template)`': [
			'{ const text: string = date.format(template); }',
			'{ const text: string = String(date.format(template)); }',
		],
		'`const list: string[]': [
			"{ const list: string[] = date.diff_range(end, 'days', 'X'); }",
			"{ const list: number[] = date.diff_range(end, 'days', 'X'); }",
		],
		'`date.temp_config.timezone': ["date.temp_config.timezone = 'Asia/Tokyo';", "date.tz('Asia/Tokyo');"],
		'A `kk_date.DurationResult` written by hand': [
			'{ const own: kk_date.DurationResult = { ...PARTS }; }',
			'{ const own: kk_date.DurationResult = { ...PARTS, asQuarters: () => 0, valueOf: () => 0 }; }',
		],
		'A subclass with a `toLocaleDateString(options)`': [
			"{ class Own extends kk_date { toLocaleDateString(options?: Intl.DateTimeFormatOptions) { return ''; } } }",
			"{ class Own extends kk_date { toLocaleDateString(locales?: kk_date.Locales | Intl.DateTimeFormatOptions | null, options?: Intl.DateTimeFormatOptions | null) { return ''; } } }",
		],
		'A subclass with a constructor of its own': [
			'{ class Own extends kk_date { constructor(date: kk_date.DateInput) { super(date); } } const own: typeof kk_date = Own; }',
			'{ class Own extends kk_date { constructor(date: kk_date.DateInput) { super(date); } } const own: new (date: string) => kk_date = Own; }',
		],
	};

	test('UPGRADING-TO-6.md: what no longer compiles, and what to write instead', () => {
		const rows = rowsOf('UPGRADING-TO-6.md', '| Code | What to do |');
		expect(rows.length).toBe(Object.keys(SINCE_5_2).length);
		const text = fs.readFileSync(path.join(ROOT, 'docs', 'UPGRADING-TO-6.md'), 'utf8');
		const given = `import kk_date = require('../../index'); declare const maybe: string | undefined, template: string, date: kk_date, end: kk_date, PARTS: Omit<kk_date.DurationResult, 'asQuarters' | 'valueOf'>; export {};`;
		const [refused, right] = [0, 1].map((side) => {
			const lines = Object.values(SINCE_5_2).map((pair) => pair[side]);
			const errors = errorsOf({ 'globals.d.ts': GLOBALS, 'since.ts': [given, ...lines].join('\n') })['since.ts'];
			return new Set(errors.map(([number]) => Object.keys(SINCE_5_2)[number - 1]));
		});
		for (const start of Object.keys(SINCE_5_2)) {
			expect([start, text.includes(`\n| ${start}`), refused.has(start), right.has(start)]).toEqual([start, true, true, false]);
		}
	});
});

describe('what the guides say about the compiler', () => {
	const textOf = (file) => fs.readFileSync(path.join(ROOT, 'docs', file), 'utf8').replace(/\s+/g, ' ');
	/** Which of these lines do not compile. */
	const refusedOf = (lines) => {
		const code = [`${IMPORT} const kk_date = kk; declare const date: kk, other: kk;`, ...lines].join('\n');
		const numbers = new Set(errorsOf({ 'globals.d.ts': GLOBALS, 'lines.ts': code })['lines.ts'].map(([number]) => number));
		return lines.filter((_, i) => numbers.has(i + 1));
	};

	test('from Moment.js and Day.js', () => {
		const sentence =
			'With TypeScript, the compiler finds many of them: units in the singular, methods that do not exist, a unit for `isBefore()`, and a `diff()` without one. ' +
			"It does not find a `diff()` with the wrong sign, `get('days')`, numbers of seconds or a format that names no date.";
		for (const file of ['MIGRATING-FROM-MOMENT.md', 'MIGRATING-FROM-DAYJS.md']) {
			expect([file, textOf(file).includes(sentence)]).toEqual([file, true]);
		}
		const comparisons = ['isBefore', 'isAfter', 'isSameOrBefore', 'isSameOrAfter'].map((method) => `date.${method}(other, 'days');`);
		const found = [
			...[
				"date.isSame(other, 'day');",
				"date.isBetween(other, other, 'day');",
				"date.add(1, 'day');",
				"date.startOf('month');",
				"date.diff(other, 'day');",
				"date.get('hour');",
				"kk_date.duration(1, 'week');",
			],
			...["date.subtract(1, 'days');", 'date.year();', 'date.toDate();', 'date.unix();', "date.locale('tr');", 'kk_date.unix(5);', 'kk_date.utc();'],
			...[
				'date.diff(other);',
				'date.add({ days: 1 });',
				"date.add('1', 'days');",
				'date.set({ hour: 9 });',
				"date.isBetween(other, other, 'days', '[)');",
			],
			...comparisons,
		];
		expect(refusedOf(found)).toEqual(found);
		const missed = [
			"date.diff(other, 'days');",
			"date.get('days');",
			"date.isSame(other, 'days');",
			'new kk_date(1724407200);',
			"new kk_date('03/08/2024 10:30', 'DD/MM/YYYY HH:mm');",
		];
		expect(refusedOf(missed)).toEqual([]);
	});

	test('from Luxon', () => {
		const sentence =
			'With TypeScript, the compiler finds nearly all of them, the forgotten getters included. It does not find months that count from 1, ' +
			'a `diff()` with the wrong sign, tokens, or a format that names no date.';
		expect(textOf('MIGRATING-FROM-LUXON.md')).toContain(sentence);
		const found = [
			...[
				'date.day;',
				'date.month;',
				'date.weekday;',
				'date.offset;',
				'date.isInDST;',
				'date.toISO();',
				"date.toFormat('yyyy');",
				"date.setZone('UTC');",
			],
			...['date.plus({ days: 1 });', 'date.minus({ days: 1 });', "date.hasSame(other, 'day');", "kk_date.fromISO('2024-08-23');", 'kk_date.now();'],
			...["new kk_date('2024-08-23', { zone: 'UTC' });", 'date.set({ month: 1 });', "date.startOf('day');"],
		];
		expect(refusedOf(found)).toEqual(found);
		const missed = [
			"date.set('months', 1);",
			"date.diff(other, 'days');",
			"date.format('yyyy-MM-dd');",
			"new kk_date('23/08/2024 10:30', 'dd/MM/yyyy HH:mm');",
		];
		// (`date.isValid` is a method: "it is always truthy". Asked for in an if(), the compiler says so)
		expect(refusedOf([...missed, 'date.isValid;', 'if (date.isValid) { date.format(); }'])).toEqual(['if (date.isValid) { date.format(); }']);
	});
});
