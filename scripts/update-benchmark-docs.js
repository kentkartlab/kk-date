#!/usr/bin/env node
/**
 * Refreshes the auto-generated performance tables in README.md and docs/PERFORMANCE.md
 * from real benchmark results. Only the regions between HTML markers
 *   <!-- BENCH:id --> ... <!-- /BENCH:id -->
 * are rewritten; all surrounding prose/qualifiers are left untouched.
 *
 * Usage:
 *   node scripts/update-benchmark-docs.js <comprehensive.json> <sequential.json> [<coverage.json>]
 *     - JSON files produced by `node benchmark.js --json` / `node benchmark2.js --json` and
 *       `node scripts/coverage.js --json <file>` (order-independent; detected by each file's `type` field).
 *       The last one gives the badges in README.md.
 *   node scripts/update-benchmark-docs.js
 *     - with no args, runs both benchmarks itself (slow).
 *
 * Run by the "Update Benchmark Docs" workflow (.github/workflows/update-benchmarks.yml) on pushes
 * to `dev` that change JavaScript, and on manual dispatch.
 */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const README = path.join(ROOT, 'README.md');
const PERF = path.join(ROOT, 'docs', 'PERFORMANCE.md');

// Each library loaded the way benchmark.js loads it (Day.js with the plugins it extends Day.js with).
const LOADERS = {
	'kk-date': () => require(path.join(ROOT, 'index.js')),
	'Moment.js': () => require('moment-timezone'),
	'Day.js': () => {
		require('dayjs');
		require('dayjs/plugin/utc');
		require('dayjs/plugin/timezone');
		require('dayjs/plugin/customParseFormat');
	},
	Luxon: () => require('luxon'),
};

/**
 * Size of a library measured the same way for all of them when the docs are generated: the sum of
 * the gzipped (zlib) sizes of every file Node.js loads for it through require() — code and bundled
 * data, minified or not, exactly as published.
 *
 * @param {string} lib - key of LOADERS
 * @returns {string} e.g. '58 KB', or 'n/a' when the library is not installed
 */
function loadedSize(lib) {
	const before = new Set(Object.keys(require.cache));
	try {
		LOADERS[lib]();
	} catch {
		return 'n/a';
	}
	const bytes = Object.keys(require.cache)
		.filter((file) => !before.has(file))
		.reduce((sum, file) => sum + zlib.gzipSync(fs.readFileSync(file)).length, 0);
	return `${Math.round(bytes / 1024)} KB`;
}

const SEQ_ORDER = ['Date Creation & Formatting', 'Time Operations', 'Timezone Conversions', 'Complex Operations'];
const LIBS = ['kk-date', 'Moment', 'Day.js', 'Luxon'];
const COMPETS = ['Moment', 'Day.js', 'Luxon'];

const round = (v) => Math.round(v);
const secs = (ms) => `${(ms / 1000).toFixed(2)}s`;

function loadInputs() {
	const args = process.argv.slice(2);
	let seq = null;
	let comp = null;
	let coverage = null;
	if (args.length) {
		for (const a of args) {
			const j = JSON.parse(fs.readFileSync(a, 'utf8'));
			if (j.type === 'sequential') seq = j;
			else if (j.type === 'comprehensive') comp = j;
			else if (j.type === 'coverage') coverage = j;
		}
	} else {
		const run = (s) =>
			JSON.parse(execFileSync('node', [path.join(ROOT, s), '--json'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }));
		console.log('Running benchmark2.js --json ...');
		seq = run('benchmark2.js');
		console.log('Running benchmark.js --json ...');
		comp = run('benchmark.js');
	}
	return { seq, comp, coverage };
}

// ---- table generators ----
const display = (lib) => (lib === 'Moment' ? 'Moment.js' : lib);
const times = (ratio) => `${ratio.toFixed(1)}x`;

/** "3.0x faster than Day.js": kk-date against the fastest of the others (below 5% is noise). */
function vsFastestOther(ms) {
	const other = COMPETS.reduce((best, lib) => (ms[lib] < ms[best] ? lib : best));
	const ratio = ms[other] / ms['kk-date'];
	if (ratio > 0.95 && ratio < 1.05) {
		return `as fast as ${display(other)}`;
	}
	return ratio >= 1 ? `**${times(ratio)} faster** than ${display(other)}` : `**${times(1 / ratio)} slower** than ${display(other)}`;
}

function seqTable(seq) {
	const rows = SEQ_ORDER.map((name) => {
		const ms = seq.scenarios[name];
		const min = Math.min(...LIBS.map((lib) => ms[lib]));
		const cells = LIBS.map((lib) => (ms[lib] === min ? `**${round(ms[lib])}ms**` : `${round(ms[lib])}ms`));
		return `| **${name}** | ${cells.join(' | ')} | ${vsFastestOther(ms)} |`;
	});
	return [
		'| Operation | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |',
		'|-----------|---------|-----------|--------|-------|-----------------------|',
		...rows,
	].join('\n');
}

function perfSeqTable(seq) {
	const ms = Object.fromEntries(LIBS.map((lib) => [lib, seq.overall[lib].ms]));
	return `${seqTable(seq)}\n| **Overall** | ${LIBS.map((lib) => secs(ms[lib])).join(' | ')} | ${vsFastestOther(ms)} |`;
}

const microseconds = (us) => (us === null ? '–' : us < 10 ? us.toFixed(2) : us.toFixed(1));

function testsTable(comp) {
	const rows = comp.tests.map(({ group, name, us }) => {
		const measured = Object.fromEntries(LIBS.map((lib) => [lib, us[lib] ?? Number.POSITIVE_INFINITY]));
		return `| ${group} | \`${name}\` | ${LIBS.map((lib) => microseconds(us[lib])).join(' | ')} | ${vsFastestOther(measured)} |`;
	});
	return [
		'| Group | Test | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |',
		'|-------|------|---------|-----------|--------|-------|-----------------------|',
		...rows,
	].join('\n');
}

function platformTable(comp) {
	const rows = comp.platform.map(({ name, us }) => {
		const values = ['kk-date', 'Date / Intl', 'Temporal'].map((lib) => us[lib]);
		const fastest = Math.min(...values.filter((value) => value !== null));
		return `| ${name} | ${values.map((value) => (value === fastest ? `**${microseconds(value)}**` : microseconds(value))).join(' | ')} |`;
	});
	return ['| Operation | kk-date | Date / Intl | Temporal |', '|-----------|---------|-------------|----------|', ...rows].join('\n');
}

function memoryTable(comp) {
	const rows = LIBS.map((lib) => `| ${display(lib)} | ~${comp.memory[lib]} bytes | ${loadedSize(display(lib))} |`);
	return ['| Library | Heap per instance | Size (gzipped, as loaded) |', '|---------|-------------------|---------------------------|', ...rows].join(
		'\n',
	);
}

/** "4.3x faster" / "2.4x slower" for the second time against the first. */
function change(before, after) {
	return before >= after ? `${times(before / after)} faster` : `${times(after / before)} slower`;
}

function cacheBullets(comp) {
	const { repeated, distinct } = comp.cache;
	const { distinctUs, repeatedUs } = comp.format;
	const us = (value) => `${value.toFixed(2)} µs`;
	return [
		`- Parsing the same texts again and again: **${change(repeated.withoutUs, repeated.withUs)}** with \`caching()\` (${us(repeated.withoutUs)} → ${us(repeated.withUs)})`,
		`- Parsing texts that hardly ever repeat: **${change(distinct.withoutUs, distinct.withUs)}** with \`caching()\` (${us(distinct.withoutUs)} → ${us(distinct.withUs)}) — leave it off for them`,
		`- Converting and formatting the same dates again (always cached, no setting): ${us(distinctUs)} → ${us(repeatedUs)}`,
	].join('\n');
}

const listFormat = new Intl.ListFormat('en', { type: 'conjunction' });
const formatList = (items) => listFormat.format(items);

/** What both benchmarks say about kk-date against the others. */
function headline(seq, comp) {
	const compared = (ms) => formatList(COMPETS.map((lib, i) => `${display(lib)}${i === 0 ? ' takes' : ''} ${times(ms[lib] / ms['kk-date'])}`));
	const slowerIn = comp.slowerThan.map(({ test, libraries }) => `"${test}" (${libraries.map(display).join(', ')})`);
	const lost = SEQ_ORDER.filter((name) => COMPETS.some((lib) => seq.scenarios[name][lib] < seq.scenarios[name]['kk-date']));
	return {
		overall: compared({ 'kk-date': 1, ...comp.timesKkDate }),
		won: `${comp.tests.length - comp.slowerThan.length} of ${comp.tests.length} single operations and ${SEQ_ORDER.length - lost.length} of ${SEQ_ORDER.length} sequential scenarios`,
		slower: [...slowerIn, ...lost.map((name) => `"${name}"`)],
	};
}

/**
 * Puts the number of tests and the coverage into their badges. (Not between markers: a comment on a line of its own
 * would break the row of badges.) The coverage is the lowest one of statements, branches, functions and lines, rounded
 * down: 99.9% is not all of them.
 */
function refreshBadges(content, { tests, statements, branches, functions, lines }) {
	const values = [
		[/(badge\/tests-)\d+(%20passed-)/, tests],
		[/(badge\/coverage-)\d+(%25-)/, Math.floor(Math.min(statements, branches, functions, lines))],
	];
	return values.reduce((text, [pattern, value]) => {
		if (!pattern.test(text)) {
			throw new Error(`No badge ${pattern} in README.md`);
		}
		return text.replace(pattern, `$1${value}$2`);
	}, content);
}

function whyBullets(seq, comp) {
	const h = headline(seq, comp);
	return `- **⚡ Fast** - The fastest library, or within 5% of it, in ${h.won} of our benchmarks`;
}

function advantagesBullets(seq, comp) {
	const h = headline(seq, comp);
	return [
		`- **Single operations**: ${h.overall} as long (geometric mean of ${comp.tests.length} tests)`,
		...(h.slower.length ? [`- **Slower** in ${formatList(h.slower)}`] : []),
	].join('\n');
}

// ---- marker replacement ----
function replaceRegion(content, id, body) {
	const start = `<!-- BENCH:${id} -->`;
	const end = `<!-- /BENCH:${id} -->`;
	const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const re = new RegExp(`${esc(start)}[\\s\\S]*?${esc(end)}`);
	if (!re.test(content)) {
		console.warn(`  ! marker not found: ${id} (skipped)`);
		return content;
	}
	return content.replace(re, `${start}\n${body}\n${end}`);
}

function main() {
	const { seq, comp, coverage } = loadInputs();

	let readme = fs.readFileSync(README, 'utf8');
	let perf = fs.readFileSync(PERF, 'utf8');

	if (seq?.scenarios && seq?.overall) {
		readme = replaceRegion(readme, 'readme-seq', seqTable(seq));
		perf = replaceRegion(perf, 'perf-seq', perfSeqTable(seq));
	} else {
		console.warn('  ! no sequential benchmark data — skipped seq/overall/perf tables');
	}
	if (comp) {
		readme = replaceRegion(readme, 'readme-memory', memoryTable(comp));
		perf = replaceRegion(perf, 'perf-tests', testsTable(comp));
		perf = replaceRegion(perf, 'perf-cache', cacheBullets(comp));
		perf = replaceRegion(perf, 'perf-platform', platformTable(comp));
	}
	if (!comp) console.warn('  ! no comprehensive benchmark data — skipped tests/memory/cache');

	// The headline bullets need both benchmarks.
	if (seq?.scenarios && comp) {
		readme = replaceRegion(readme, 'readme-why', whyBullets(seq, comp));
		perf = replaceRegion(perf, 'perf-metrics', advantagesBullets(seq, comp));
	} else {
		console.warn('  ! need both benchmarks for headline bullets — skipped why/advantages/metrics');
	}

	if (coverage) {
		readme = refreshBadges(readme, coverage);
	}

	fs.writeFileSync(README, readme);
	fs.writeFileSync(PERF, perf);
	console.log('Benchmark docs refreshed: README.md, docs/PERFORMANCE.md');
}

main();
