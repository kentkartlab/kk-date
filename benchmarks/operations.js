/**
 * kk-date Benchmark: Single Operations
 *
 * Single operations (parsing, creating, formatting, comparing, calculating, validating, converting
 * timezones) against moment-timezone, Day.js and Luxon.
 *
 * - Every test runs over 20,000 different dates in turn, or 60,000 where kk-date looks into its table of
 *   formatted texts: many more than the table holds, so that it is measured on calculating answers, not
 *   on repeating them. What repeated dates and the optional cache are worth is measured separately, on
 *   kk-date alone.
 * - From the second round on, kk-date knows the offsets of a timezone on these days. What a day costs
 *   that comes for the first time is measured in a table of its own, for all libraries and the engine.
 * - Every test returns its result, and a library whose results differ from those of Moment is not
 *   compared in that test ("-").
 *
 * - A separate table compares kk-date with Date, Intl and Temporal of the engine.
 *
 * Usage: node benchmarks/operations.js [--json]
 */

const fs = require('node:fs');
const v8 = require('node:v8');
const vm = require('node:vm');
const zlib = require('node:zlib');
const publishedPackage = require('./package');

/**
 * Loads a library and notes its size, for all of them the same way: the sum of the gzipped sizes of every
 * file Node.js loads for it through require() — code and bundled data, minified or not, exactly as published.
 */
const size = {};
function load(library, files) {
	const before = new Set(Object.keys(require.cache));
	const loaded = files.map((file) => require(file));
	size[library] = Object.keys(require.cache)
		.filter((file) => !before.has(file))
		.reduce((sum, file) => sum + zlib.gzipSync(fs.readFileSync(file)).length, 0);
	return loaded;
}
const [KkDate] = load('kk-date', [publishedPackage]);
const [moment] = load('Moment', ['moment-timezone']);
// (without customParseFormat, dayjs(text, format) ignores the format)
const [dayjs, ...plugins] = load('Day.js', ['dayjs', 'dayjs/plugin/utc', 'dayjs/plugin/timezone', 'dayjs/plugin/customParseFormat']);
const [{ DateTime }] = load('Luxon', ['luxon']);
for (const plugin of plugins) {
	dayjs.extend(plugin);
}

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
// The same days at three times of day, for everything that is formatted: kk-date has 8,192 places for formatted texts,
// and with 20,000 dates one of twelve would still be in its place when its turn comes again
const formattedInstants = [0, 8, 16].flatMap((hours) => instants.map((ms) => ms + hours * 3600000));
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
		inputs: formattedInstants,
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
			inputs: formattedInstants,
			'kk-date': (ms) => new KkDate(ms).tz('America/New_York').format(FORMAT),
			Moment: (ms) => moment(ms).tz('America/New_York').format(FORMAT),
			'Day.js': (ms) => dayjs(ms).tz('America/New_York').format(FORMAT),
			Luxon: (ms) => DateTime.fromMillis(ms).setZone('America/New_York').toFormat(LUXON_FORMAT),
		},
		{
			name: 'to 8 timezones, formatted',
			inputs: formattedInstants,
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
 * Microseconds per call: the median of five runs of about 25 ms. Before them comes a round over all inputs, or 100 ms
 * where that takes longer.
 */
function measure(calculate, inputs) {
	for (let done = 0, warmUp = 0; done < inputs.length && warmUp < 100; done += 100) {
		warmUp += run(calculate, inputs, 100);
	}
	let count = 50;
	let ms = run(calculate, inputs, count);
	while (ms < RUN_MS) {
		count = Math.ceil(count * Math.min(10, (RUN_MS / Math.max(ms, 0.01)) * 1.1));
		ms = run(calculate, inputs, count);
	}
	const times = Array.from({ length: RUNS }, () => run(calculate, inputs, count) / count).sort((a, b) => a - b);
	return times[(RUNS - 1) / 2] * 1000;
}

// Some of the inputs, spread over all of them, to compare the results of the libraries
const sample = (inputs) => inputs.filter((_, i) => i % Math.ceil(inputs.length / CHECKED_INPUTS) === 0);

const microseconds = (us) => (us === null ? '-' : us < 10 ? us.toFixed(2) : us.toFixed(1));

log('🚀 kk-date Benchmark: Single Operations');
log('Microseconds per operation (less is better), every operation on another date\n');
log(`${''.padEnd(40)}${LIBRARIES.map((library) => library.padStart(10)).join('')}   kk-date vs the fastest other`);

const tests = [];
for (const [group, entries] of Object.entries(groups)) {
	log(`\n${group}`);
	for (const test of entries) {
		const checked = sample(test.inputs);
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

// ---- days that come for the first time ----

// What the engine has itself: Date with Intl, and Temporal where it exists
const Temporal = globalThis.Temporal;

// For each library a function that makes, for a timezone, the function that formats milliseconds in it
const formatIn = {
	'kk-date': (zone) => (ms) => new KkDate(ms).tz(zone).format(FORMAT),
	Moment: (zone) => (ms) => moment(ms).tz(zone).format(FORMAT),
	'Day.js': (zone) => (ms) => dayjs(ms).tz(zone).format(FORMAT),
	Luxon: (zone) => (ms) => DateTime.fromMillis(ms).setZone(zone).toFormat(LUXON_FORMAT),
	// (en-CA prints year-month-day; the formatter is made once, as it should be)
	'Date / Intl': (zone) => {
		const formatter = new Intl.DateTimeFormat('en-CA', {
			timeZone: zone,
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit',
			hourCycle: 'h23',
		});
		return (ms) => formatter.format(ms).replace(', ', ' ');
	},
	Temporal: (zone) => (ms) =>
		Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone).toPlainDateTime().toString({ smallestUnit: 'second' }).replace('T', ' '),
};

// The rounds above meet the same days again, and what a library keeps about a timezone is known by then. Here no day
// was there before, because every run has a timezone of its own. (All of them change their clocks at the same instants
// from 1996 on. kk-date asks Intl for the ends of blocks of four days: nine days apart, for two of them per date.)
const NEW_ZONES = {
	1: ['Europe/Vienna', 'Europe/Berlin', 'Europe/Madrid', 'Europe/Rome', 'Europe/Athens', 'Europe/Malta'],
	4: ['Europe/Prague', 'Europe/Brussels', 'Europe/Helsinki', 'Europe/Luxembourg', 'Europe/Zurich', 'Europe/Budapest'],
	9: ['Europe/Oslo', 'Europe/Warsaw', 'Europe/Belgrade', 'Europe/Stockholm', 'Europe/Copenhagen', 'Europe/Amsterdam'],
};
const NEW_DAYS = 1500;

log('\nFormatted in a timezone, on days that come for the first time');
const row = (name, cells) => `${name.padEnd(40)}${cells.map((cell) => cell.padStart(13)).join('')}`;
log(row('', Object.keys(formatIn)));
const newDays = Object.entries(NEW_ZONES).map(([step, zones]) => {
	const days = Array.from({ length: NEW_DAYS }, (_, i) => Date.UTC(1996, 0, 1 + i * step, 0, 0, (i * 7919) % 86400));
	const us = {};
	for (const [library, make] of Object.entries(formatIn)) {
		if (library === 'Temporal' && Temporal === undefined) {
			us[library] = null;
			continue;
		}
		const runs = zones.map((zone) => {
			const calculate = make(zone);
			calculate(Date.UTC(2050, 0, 1)); // what a timezone costs once is not the question
			position = 0;
			return { zone, calculate, us: (run(calculate, days, days.length) / days.length) * 1000 };
		});
		const wrong = runs.flatMap(({ zone, calculate }) => sample(days).filter((ms) => calculate(ms) !== formatIn.Moment(zone)(ms)));
		if (library === 'kk-date' && wrong.length > 0) {
			throw new Error(`Formatted in a new timezone, ${wrong[0]}: kk-date does not give what Moment gives`);
		}
		const times = runs.slice(1).map((entry) => entry.us); // the first run only warms up
		us[library] = wrong.length > 0 ? null : times.sort((a, b) => a - b)[2];
	}
	const name = step === '1' ? '1 day apart' : `${step} days apart`;
	log(row(`  ${name}`, Object.values(us).map(microseconds)));
	return { name, us };
});

// How many times the time of kk-date a library takes: the geometric mean over the tests, in which
// every test counts the same, however long it takes
const timesKkDate = {};
for (const library of LIBRARIES.slice(1)) {
	const measured = tests.filter((test) => test.us[library] !== null);
	const logarithms = measured.reduce((sum, test) => sum + Math.log(test.us[library] / test.us['kk-date']), 0);
	timesKkDate[library] = Math.exp(logarithms / measured.length);
}
// differences below 5% are within the noise of the measurement
const compared = [
	...tests.map(({ group, name, us }) => ({ test: `${group}: ${name}`, us })),
	...newDays.map(({ name, us }) => ({ test: `Timezone conversion: new days, ${name}`, us })),
];
const slowerThan = compared
	.map(({ test, us }) => ({
		test,
		libraries: LIBRARIES.slice(1).filter((library) => us[library] !== null && us[library] * 1.05 < us['kk-date']),
	}))
	.filter((entry) => entry.libraries.length > 0);

log(`\n${'='.repeat(100)}`);
for (const [library, times] of Object.entries(timesKkDate)) {
	log(`${library} takes ${times.toFixed(1)}x the time of kk-date (geometric mean of the tests)`);
}
log(`kk-date is the fastest, or within 5% of it, in ${compared.length - slowerThan.length} of ${compared.length} tests`);
for (const { test, libraries } of slowerThan) {
	log(`  not in "${test}": ${libraries.join(', ')}`);
}

// ---- against what the engine has itself ----

const LONDON = 'Europe/London';
const PLATFORM = ['kk-date', 'Date / Intl', 'Temporal'];
const toLondon = Object.fromEntries(PLATFORM.map((name) => [name, formatIn[name](LONDON)]));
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
	{ name: 'format in a timezone, every 15 minutes', inputs: formattedInstants.map((_, i) => Date.UTC(2026, 0, 1) + i * 900000), ...toLondon },
	{ name: 'format in a timezone, 60,000 dates in 55 years', inputs: formattedInstants, ...toLondon },
	{ name: 'format in a timezone, 100 dates again and again', inputs: instants.slice(0, 100), ...toLondon },
];
log(`\n🧩 kk-date and the engine itself${Temporal === undefined ? ' (this one has no Temporal)' : ''}`);
log(`${''.padEnd(52)}${PLATFORM.map((name) => name.padStart(13)).join('')}`);
const platform = platformTests.map((test) => {
	const us = {};
	const checked = sample(test.inputs);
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
const format = { repeatedUs: measure(formatInstance, instants.slice(0, 100)), distinctUs: measure(formatInstance, formattedInstants) };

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
	console.log(JSON.stringify({ type: 'comprehensive', tests, newDays, timesKkDate, slowerThan, platform, cache, format, memory, size }, null, 2));
}
