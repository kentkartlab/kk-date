/**
 * kk-date Comprehensive Benchmark
 *
 * Single operations (parsing, creating, formatting, comparing, calculating, validating, converting
 * timezones) against moment-timezone, Day.js and Luxon.
 *
 * - Every test runs over 20,000 different dates in turn: more than the result caches of kk-date hold,
 *   so that it is measured on calculating answers, not on repeating them. What repeated dates and the
 *   optional cache are worth is measured separately, on kk-date alone.
 * - Every test returns its result, and a library whose results differ from those of Moment is not
 *   compared in that test ("-").
 *
 * - A separate table compares kk-date with Date, Intl and Temporal of the engine.
 *
 * Usage: node benchmark.js [--json]
 */

const v8 = require('node:v8');
const vm = require('node:vm');
const KkDate = require('./index');
const moment = require('moment-timezone');
const dayjs = require('dayjs');
const { DateTime } = require('luxon');

dayjs.extend(require('dayjs/plugin/utc'));
dayjs.extend(require('dayjs/plugin/timezone'));
// without it dayjs(text, format) ignores the format
dayjs.extend(require('dayjs/plugin/customParseFormat'));

// `--json` mode: emit only machine-readable JSON (suppress human-readable output).
// Used by scripts/update-benchmark-docs.js / the "Update Benchmark Docs" workflow.
const JSON_MODE = process.argv.includes('--json');
const log = JSON_MODE ? () => {} : console.log;

const LIBRARIES = ['kk-date', 'Moment', 'Day.js', 'Luxon'];
const INPUTS = 20000;
const CHECKED_INPUTS = 200;
const RUNS = 5;
const RUN_MS = 25;

// 20,000 consecutive days from 1990 on, each at another time of day
const instants = Array.from({ length: INPUTS }, (_, i) => Date.UTC(1990, 0, 1 + i, 0, 0, (i * 7919) % 86400));
const texts = (template) => instants.map((ms) => moment(ms).format(template));

const FORMAT = 'YYYY-MM-DD HH:mm:ss';
const LUXON_FORMAT = 'yyyy-MM-dd HH:mm:ss';
const ZONES = [
	'America/New_York',
	'Europe/London',
	'Asia/Tokyo',
	'Australia/Sydney',
	'America/Los_Angeles',
	'Europe/Paris',
	'Asia/Shanghai',
	'America/Chicago',
];

// kk-date detects the format of a text itself; the others are told
function parsing(template, luxonTemplate = null) {
	return {
		name: template,
		inputs: texts(template),
		'kk-date': (text) => new KkDate(text).getTime(),
		Moment: (text) => moment(text, template).valueOf(),
		'Day.js': (text) => dayjs(text, template).valueOf(),
		Luxon: luxonTemplate === null ? undefined : (text) => DateTime.fromFormat(text, luxonTemplate).toMillis(),
	};
}

function formatting(template, luxonTemplate) {
	return {
		name: template,
		inputs: instants,
		'kk-date': (ms) => new KkDate(ms).format(template),
		Moment: (ms) => moment(ms).format(template),
		'Day.js': (ms) => dayjs(ms).format(template),
		Luxon: (ms) => DateTime.fromMillis(ms).toFormat(luxonTemplate),
	};
}

// [instant, another instant up to 300 days later]
const pairs = instants.map((ms, i) => [ms, ms + ((i * 131) % 300) * 86400000 + 3600000]);

const groups = {
	Parsing: [
		{
			name: 'YYYY-MM-DD (ISO)',
			inputs: texts('YYYY-MM-DD'),
			'kk-date': (text) => new KkDate(text).getTime(),
			Moment: (text) => moment(text).valueOf(),
			'Day.js': (text) => dayjs(text).valueOf(),
			Luxon: (text) => DateTime.fromISO(text).toMillis(),
		},
		{
			name: 'YYYY-MM-DDTHH:mm:ss.SSSZ (ISO, UTC)',
			inputs: instants.map((ms) => new Date(ms).toISOString()),
			'kk-date': (text) => new KkDate(text).getTime(),
			Moment: (text) => moment(text).valueOf(),
			'Day.js': (text) => dayjs(text).valueOf(),
			Luxon: (text) => DateTime.fromISO(text).toMillis(),
		},
		parsing('YYYY-MM-DD HH:mm:ss', 'yyyy-MM-dd HH:mm:ss'),
		parsing('DD.MM.YYYY', 'dd.MM.yyyy'),
		parsing('DD.MM.YYYY HH:mm:ss', 'dd.MM.yyyy HH:mm:ss'),
		parsing('DD-MM-YYYY', 'dd-MM-yyyy'),
		parsing('YYYY.MM.DD HH:mm', 'yyyy.MM.dd HH:mm'),
		parsing('YYYYMMDD', 'yyyyMMdd'),
		parsing('YYYY-MM', 'yyyy-MM'),
		parsing('HH:mm:ss', 'HH:mm:ss'),
		parsing('D MMMM YYYY', 'd MMMM yyyy'),
		parsing('DD MMM YYYY', 'dd MMM yyyy'),
		parsing('dddd, DD MMMM YYYY', 'EEEE, dd MMMM yyyy'),
		parsing('MMMM YYYY', 'MMMM yyyy'),
	],
	Creating: [
		{
			name: 'from a Date',
			inputs: instants.map((ms) => new Date(ms)),
			'kk-date': (date) => new KkDate(date).getTime(),
			Moment: (date) => moment(date).valueOf(),
			'Day.js': (date) => dayjs(date).valueOf(),
			Luxon: (date) => DateTime.fromJSDate(date).toMillis(),
		},
		{
			name: 'from milliseconds',
			inputs: instants,
			'kk-date': (ms) => new KkDate(ms).getTime(),
			Moment: (ms) => moment(ms).valueOf(),
			'Day.js': (ms) => dayjs(ms).valueOf(),
			Luxon: (ms) => DateTime.fromMillis(ms).toMillis(),
		},
	],
	Formatting: [
		formatting('YYYY-MM-DD', 'yyyy-MM-dd'),
		formatting('DD.MM.YYYY HH:mm:ss', 'dd.MM.yyyy HH:mm:ss'),
		formatting('dddd, DD MMMM YYYY', 'EEEE, dd MMMM yyyy'),
	],
	Comparing: [
		{
			name: 'isBefore',
			inputs: pairs,
			'kk-date': ([a, b]) => new KkDate(a).isBefore(new KkDate(b)),
			Moment: ([a, b]) => moment(a).isBefore(moment(b)),
			'Day.js': ([a, b]) => dayjs(a).isBefore(dayjs(b)),
			Luxon: ([a, b]) => DateTime.fromMillis(a) < DateTime.fromMillis(b),
		},
		{
			name: 'difference in days',
			inputs: pairs,
			'kk-date': ([a, b]) => new KkDate(a).diff(new KkDate(b), 'days'),
			Moment: ([a, b]) => moment(b).diff(moment(a), 'days'),
			'Day.js': ([a, b]) => dayjs(b).diff(dayjs(a), 'day'),
			Luxon: ([a, b]) => Math.floor(DateTime.fromMillis(b).diff(DateTime.fromMillis(a), 'days').days),
		},
		{
			name: 'difference in months',
			inputs: pairs,
			'kk-date': ([a, b]) => new KkDate(a).diff(new KkDate(b), 'months'),
			Moment: ([a, b]) => moment(b).diff(moment(a), 'months'),
			'Day.js': ([a, b]) => dayjs(b).diff(dayjs(a), 'month'),
			Luxon: ([a, b]) => Math.floor(DateTime.fromMillis(b).diff(DateTime.fromMillis(a), 'months').months),
		},
	],
	Calculating: [
		{
			name: 'add 5 days',
			inputs: instants,
			'kk-date': (ms) => new KkDate(ms).add(5, 'days').getTime(),
			Moment: (ms) => moment(ms).add(5, 'days').valueOf(),
			'Day.js': (ms) => dayjs(ms).add(5, 'day').valueOf(),
			Luxon: (ms) => DateTime.fromMillis(ms).plus({ days: 5 }).toMillis(),
		},
		{
			name: 'add 2 months',
			inputs: instants,
			'kk-date': (ms) => new KkDate(ms).add(2, 'months').getTime(),
			Moment: (ms) => moment(ms).add(2, 'months').valueOf(),
			'Day.js': (ms) => dayjs(ms).add(2, 'month').valueOf(),
			Luxon: (ms) => DateTime.fromMillis(ms).plus({ months: 2 }).toMillis(),
		},
		{
			name: 'start of the day',
			inputs: instants,
			'kk-date': (ms) => new KkDate(ms).startOf('days').getTime(),
			Moment: (ms) => moment(ms).startOf('day').valueOf(),
			'Day.js': (ms) => dayjs(ms).startOf('day').valueOf(),
			Luxon: (ms) => DateTime.fromMillis(ms).startOf('day').toMillis(),
		},
		{
			name: 'end of the month',
			inputs: instants,
			'kk-date': (ms) => new KkDate(ms).endOf('months').getTime(),
			Moment: (ms) => moment(ms).endOf('month').valueOf(),
			'Day.js': (ms) => dayjs(ms).endOf('month').valueOf(),
			Luxon: (ms) => DateTime.fromMillis(ms).endOf('month').toMillis(),
		},
	],
	Validating: [
		{
			// every fourth text names a day that does not exist
			name: 'YYYY-MM-DD (strict)',
			inputs: texts('YYYY-MM-DD').map((text, i) => (i % 4 === 0 ? `${text.slice(0, 5)}02-30` : text)),
			'kk-date': (text) => KkDate.isValid(text, 'YYYY-MM-DD', true),
			Moment: (text) => moment(text, 'YYYY-MM-DD', true).isValid(),
			'Day.js': (text) => dayjs(text, 'YYYY-MM-DD', true).isValid(),
			Luxon: (text) => DateTime.fromFormat(text, 'yyyy-MM-dd').isValid,
		},
	],
	'Timezone conversion': [
		{
			name: 'to one timezone, formatted',
			inputs: instants,
			'kk-date': (ms) => new KkDate(ms).tz('America/New_York').format(FORMAT),
			Moment: (ms) => moment(ms).tz('America/New_York').format(FORMAT),
			'Day.js': (ms) => dayjs(ms).tz('America/New_York').format(FORMAT),
			Luxon: (ms) => DateTime.fromMillis(ms).setZone('America/New_York').toFormat(LUXON_FORMAT),
		},
		{
			name: 'to 8 timezones, formatted',
			inputs: instants,
			'kk-date': (ms) => {
				const date = new KkDate(ms);
				return ZONES.map((zone) => date.tz(zone).format(FORMAT)).join();
			},
			Moment: (ms) => {
				const date = moment(ms);
				return ZONES.map((zone) => date.tz(zone).format(FORMAT)).join();
			},
			'Day.js': (ms) => {
				const date = dayjs(ms);
				return ZONES.map((zone) => date.tz(zone).format(FORMAT)).join();
			},
			Luxon: (ms) => {
				const date = DateTime.fromMillis(ms);
				return ZONES.map((zone) => date.setZone(zone).toFormat(LUXON_FORMAT)).join();
			},
		},
	],
};

// Milliseconds `count` calls of `calculate` take, over the inputs in turn from where the last run stopped
let position = 0;
function run(calculate, inputs, count) {
	position %= inputs.length;
	const start = process.hrtime.bigint();
	for (let i = 0; i < count; i++) {
		calculate(inputs[position]);
		position = position + 1 === inputs.length ? 0 : position + 1;
	}
	return Number(process.hrtime.bigint() - start) / 1e6;
}

/**
 * Microseconds per call: the median of five runs of about 25 ms, after a warm-up of the same length.
 */
function measure(calculate, inputs) {
	let count = 50;
	let ms = run(calculate, inputs, count);
	while (ms < RUN_MS) {
		count = Math.ceil(count * Math.min(10, (RUN_MS / Math.max(ms, 0.01)) * 1.1));
		ms = run(calculate, inputs, count);
	}
	const times = Array.from({ length: RUNS }, () => run(calculate, inputs, count) / count).sort((a, b) => a - b);
	return times[(RUNS - 1) / 2] * 1000;
}

const microseconds = (us) => (us === null ? '-' : us < 10 ? us.toFixed(2) : us.toFixed(1));

log('🚀 kk-date Comprehensive Benchmark');
log('Microseconds per operation (less is better), every operation on another date\n');
log(`${''.padEnd(40)}${LIBRARIES.map((library) => library.padStart(10)).join('')}   kk-date vs the fastest other`);

const tests = [];
for (const [group, entries] of Object.entries(groups)) {
	log(`\n${group}`);
	for (const test of entries) {
		const checked = test.inputs.filter((_, i) => i % (INPUTS / CHECKED_INPUTS) === 0);
		const expected = checked.map((input) => test.Moment(input));
		const us = {};
		for (const library of LIBRARIES) {
			const comparable = test[library] !== undefined && checked.every((input, i) => test[library](input) === expected[i]);
			us[library] = comparable ? measure(test[library], test.inputs) : null;
		}
		if (us['kk-date'] === null) {
			const i = checked.findIndex((input, index) => test['kk-date'](input) !== expected[index]);
			throw new Error(`${group}, ${test.name}, ${checked[i]}: kk-date gives ${test['kk-date'](checked[i])}, Moment ${expected[i]}`);
		}
		const fastestOther = Math.min(...LIBRARIES.slice(1).map((library) => us[library] ?? Number.POSITIVE_INFINITY));
		const ratio = fastestOther / us['kk-date'];
		const verdict = ratio >= 1 ? `${ratio.toFixed(1)}x faster` : `${(1 / ratio).toFixed(1)}x slower`;
		log(`  ${test.name.padEnd(38)}${LIBRARIES.map((library) => microseconds(us[library]).padStart(10)).join('')}   ${verdict}`);
		tests.push({ group, name: test.name, us });
	}
}

// How many times the time of kk-date a library takes: the geometric mean over the tests, in which
// every test counts the same, however long it takes
const timesKkDate = {};
for (const library of LIBRARIES.slice(1)) {
	const compared = tests.filter((test) => test.us[library] !== null);
	const logarithms = compared.reduce((sum, test) => sum + Math.log(test.us[library] / test.us['kk-date']), 0);
	timesKkDate[library] = Math.exp(logarithms / compared.length);
}
// differences below 5% are within the noise of the measurement
const slowerThan = tests
	.map((test) => ({
		test: `${test.group}: ${test.name}`,
		libraries: LIBRARIES.slice(1).filter((library) => test.us[library] !== null && test.us[library] * 1.05 < test.us['kk-date']),
	}))
	.filter((entry) => entry.libraries.length > 0);

log(`\n${'='.repeat(100)}`);
for (const [library, times] of Object.entries(timesKkDate)) {
	log(`${library} takes ${times.toFixed(1)}x the time of kk-date (geometric mean of the tests)`);
}
log(`kk-date is the fastest, or within 5% of it, in ${tests.length - slowerThan.length} of ${tests.length} tests`);
for (const { test, libraries } of slowerThan) {
	log(`  not in "${test}": ${libraries.join(', ')}`);
}

// ---- against what the engine has itself: Date with Intl, and Temporal where it exists ----

const Temporal = globalThis.Temporal;
const LONDON = 'Europe/London';
// (en-CA prints year-month-day; the formatter is made once, as it should be)
const londonFormat = new Intl.DateTimeFormat('en-CA', {
	timeZone: LONDON,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	second: '2-digit',
	hourCycle: 'h23',
});
const toLondon = {
	'kk-date': (ms) => new KkDate(ms).tz(LONDON).format(FORMAT),
	'Date / Intl': (ms) => londonFormat.format(ms).replace(', ', ' '),
	Temporal: (ms) =>
		Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(LONDON).toPlainDateTime().toString({ smallestUnit: 'second' }).replace('T', ' '),
};
const platformTests = [
	{
		name: 'ISO text to milliseconds',
		inputs: instants.map((ms) => new Date(ms).toISOString()),
		'kk-date': (text) => new KkDate(text).getTime(),
		'Date / Intl': (text) => new Date(text).getTime(),
		Temporal: (text) => Temporal.Instant.from(text).epochMilliseconds,
	},
	{
		name: 'milliseconds to ISO text',
		inputs: instants,
		'kk-date': (ms) => new KkDate(ms).toISOString(),
		'Date / Intl': (ms) => new Date(ms).toISOString(),
		Temporal: (ms) => Temporal.Instant.fromEpochMilliseconds(ms).toString({ smallestUnit: 'millisecond' }),
	},
	{
		name: 'add 15 minutes',
		inputs: instants,
		'kk-date': (ms) => new KkDate(ms).add(15, 'minutes').getTime(),
		'Date / Intl': (ms) => new Date(ms + 900000).getTime(),
		Temporal: (ms) => Temporal.Instant.fromEpochMilliseconds(ms).add({ minutes: 15 }).epochMilliseconds,
	},
	{
		name: 'add 1 month in a timezone',
		inputs: instants,
		'kk-date': (ms) => new KkDate(ms).tz(LONDON).add(1, 'months').getTime(),
		Temporal: (ms) => Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(LONDON).add({ months: 1 }).epochMilliseconds,
	},
	{ name: 'format in a timezone, every 15 minutes', inputs: instants.map((_, i) => Date.UTC(2026, 0, 1) + i * 900000), ...toLondon },
	{ name: 'format in a timezone, every date on another day', inputs: instants, ...toLondon },
	{ name: 'format in a timezone, 100 dates again and again', inputs: instants.slice(0, 100), ...toLondon },
];
const PLATFORM = ['kk-date', 'Date / Intl', 'Temporal'];
log(`\n🧩 kk-date and the engine itself${Temporal === undefined ? ' (this one has no Temporal)' : ''}`);
log(`${''.padEnd(52)}${PLATFORM.map((name) => name.padStart(13)).join('')}`);
const platform = platformTests.map((test) => {
	const us = {};
	const checked = test.inputs.filter((_, i) => i % Math.ceil(test.inputs.length / CHECKED_INPUTS) === 0);
	for (const name of PLATFORM) {
		if (test[name] === undefined || (name === 'Temporal' && Temporal === undefined)) {
			us[name] = null;
			continue;
		}
		for (const input of checked) {
			if (test[name](input) !== test['kk-date'](input)) {
				throw new Error(`${test.name}, ${input}: ${name} gives ${test[name](input)}, kk-date ${test['kk-date'](input)}`);
			}
		}
		us[name] = measure(test[name], test.inputs);
	}
	log(`  ${test.name.padEnd(50)}${PLATFORM.map((name) => microseconds(us[name]).padStart(13)).join('')}`);
	return { name: test.name, us };
});

// ---- repeated dates and the optional cache (kk-date only) ----

const cacheTexts = texts('dddd, DD MMMM YYYY');
const parseText = (text) => new KkDate(text).getTime();
function measureCache(inputs) {
	KkDate.caching({ status: false });
	const withoutUs = measure(parseText, inputs);
	KkDate.caching({ status: true, defaultTtl: 3600 });
	const before = KkDate.caching_status();
	const withUs = measure(parseText, inputs);
	const after = KkDate.caching_status();
	KkDate.caching({ status: false });
	const hits = after.totalHits - before.totalHits;
	return { withoutUs, withUs, hitRatioPct: (hits / (hits + after.totalMisses - before.totalMisses)) * 100 };
}
const cache = { repeated: measureCache(cacheTexts.slice(0, 100)), distinct: measureCache(cacheTexts) };
const formatInstance = (ms) => new KkDate(ms).tz('America/New_York').format(FORMAT);
const format = { repeatedUs: measure(formatInstance, instants.slice(0, 100)), distinctUs: measure(formatInstance, instants) };

log('\n⚡ What the caches of kk-date are worth');
for (const [kind, { withoutUs, withUs, hitRatioPct }] of Object.entries(cache)) {
	const hitRatio = `${hitRatioPct.toFixed(0)}% hits`;
	log(`  parsing "${cacheTexts[0]}", ${kind} texts: ${withoutUs.toFixed(2)} us, with caching() ${withUs.toFixed(2)} us (${hitRatio})`);
}
log(`  timezone conversion with format(): distinct dates ${format.distinctUs.toFixed(2)} us, repeated dates ${format.repeatedUs.toFixed(2)} us`);

// ---- memory: what 100,000 instances that stay alive occupy ----

v8.setFlagsFromString('--expose-gc');
const collectGarbage = vm.runInNewContext('gc');
const CREATE = {
	'kk-date': (ms) => new KkDate(ms),
	Moment: (ms) => moment(ms),
	'Day.js': (ms) => dayjs(ms),
	Luxon: (ms) => DateTime.fromMillis(ms),
};
const memory = {};
function heapPerInstance(create) {
	const kept = new Array(100000).fill(null);
	collectGarbage();
	const before = process.memoryUsage().heapUsed;
	for (let i = 0; i < kept.length; i++) {
		kept[i] = create(instants[i % INPUTS] + i);
	}
	collectGarbage();
	return Math.round((process.memoryUsage().heapUsed - before) / kept.length);
}
log('\n💾 Heap per instance (100,000 live instances)');
for (const library of LIBRARIES) {
	heapPerInstance(CREATE[library]); // the first round also sees what earlier tests left to collect
	memory[library] = heapPerInstance(CREATE[library]);
	log(`  ${library.padEnd(8)} ${String(memory[library]).padStart(5)} bytes`);
}

if (JSON_MODE) {
	console.log(JSON.stringify({ type: 'comprehensive', tests, timesKkDate, slowerThan, platform, cache, format, memory }, null, 2));
}
