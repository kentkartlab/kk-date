/**
 * kk-date Benchmark: 1000 Consecutive Days
 *
 * 1000 consecutive days with 100 operations a day, against moment-timezone, Day.js and Luxon. No
 * date-time is formatted a second time, so that no library is measured on texts it has cached, and every
 * scenario returns a result. A library whose result for the first date-time of a day is not that of Moment
 * is left out of the scenario ("-"): in some timezones of the system, Day.js is wrong around clock changes.
 *
 * Usage: node benchmarks/consecutive-days.js [--json]
 */

const KkDate = require(require('./package'));
const moment = require('moment-timezone');
const dayjs = require('dayjs');
const { DateTime } = require('luxon');

dayjs.extend(require('dayjs/plugin/utc'));
dayjs.extend(require('dayjs/plugin/timezone'));

// `--json` mode: emit only machine-readable JSON (suppress human-readable output).
// Used by scripts/update-benchmark-docs.js / the "Update Benchmark Docs" workflow.
const JSON_MODE = process.argv.includes('--json');
const log = JSON_MODE ? () => {} : console.log;

const DAYS = 1000;
const OPERATIONS_PER_DAY = 100;
const LIBRARIES = ['kk-date', 'Moment', 'Day.js', 'Luxon'];

const ZONES = ['America/New_York', 'Europe/London', 'Asia/Tokyo'];
const FORMAT = 'YYYY-MM-DD HH:mm:ss';
const LUXON_FORMAT = 'yyyy-MM-dd HH:mm:ss';

// Each function takes a text such as "2023-01-01T12:00:00" and returns what it calculated
const scenarios = {
	'Date Creation & Formatting': {
		'kk-date': (text) => {
			const d = new KkDate(text);
			return `${d.format('YYYY-MM-DD')} ${d.format('DD/MM/YYYY')} ${d.format('MMM DD, YYYY')}`;
		},
		Moment: (text) => {
			const d = moment(text);
			return `${d.format('YYYY-MM-DD')} ${d.format('DD/MM/YYYY')} ${d.format('MMM DD, YYYY')}`;
		},
		'Day.js': (text) => {
			const d = dayjs(text);
			return `${d.format('YYYY-MM-DD')} ${d.format('DD/MM/YYYY')} ${d.format('MMM DD, YYYY')}`;
		},
		Luxon: (text) => {
			const d = DateTime.fromISO(text);
			return `${d.toFormat('yyyy-MM-dd')} ${d.toFormat('dd/MM/yyyy')} ${d.toFormat('MMM dd, yyyy')}`;
		},
	},
	'Time Operations': {
		'kk-date': (text) => new KkDate(text).add(1, 'days').add(2, 'hours').add(-30, 'minutes').startOf('days').endOf('days').getTime(),
		Moment: (text) => moment(text).add(1, 'days').add(2, 'hours').subtract(30, 'minutes').startOf('day').endOf('day').valueOf(),
		'Day.js': (text) => dayjs(text).add(1, 'day').add(2, 'hour').subtract(30, 'minute').startOf('day').endOf('day').valueOf(),
		Luxon: (text) => DateTime.fromISO(text).plus({ days: 1 }).plus({ hours: 2 }).minus({ minutes: 30 }).startOf('day').endOf('day').toMillis(),
	},
	'Timezone Conversions': {
		'kk-date': (text) => {
			const d = new KkDate(text);
			return ZONES.map((zone) => d.tz(zone).format(FORMAT)).join();
		},
		Moment: (text) => {
			const d = moment(text);
			return ZONES.map((zone) => d.tz(zone).format(FORMAT)).join();
		},
		'Day.js': (text) => {
			const d = dayjs(text);
			return ZONES.map((zone) => d.tz(zone).format(FORMAT)).join();
		},
		Luxon: (text) => {
			const d = DateTime.fromISO(text);
			return ZONES.map((zone) => d.setZone(zone).toFormat(LUXON_FORMAT)).join();
		},
	},
	'Complex Operations': {
		'kk-date': (text) => {
			const d = new KkDate(text);
			const future = new KkDate(text).add(7, 'days');
			return `${d.isBefore(future)} ${d.isAfter(future)} ${d.diff(future, 'days')} ${d.format(FORMAT)} ${future.format(FORMAT)}`;
		},
		Moment: (text) => {
			const d = moment(text);
			const future = moment(text).add(7, 'days');
			return `${d.isBefore(future)} ${d.isAfter(future)} ${future.diff(d, 'days')} ${d.format(FORMAT)} ${future.format(FORMAT)}`;
		},
		'Day.js': (text) => {
			const d = dayjs(text);
			const future = dayjs(text).add(7, 'day');
			return `${d.isBefore(future)} ${d.isAfter(future)} ${future.diff(d, 'day')} ${d.format(FORMAT)} ${future.format(FORMAT)}`;
		},
		Luxon: (text) => {
			const d = DateTime.fromISO(text);
			const future = DateTime.fromISO(text).plus({ days: 7 });
			return `${d < future} ${d > future} ${future.diff(d, 'days').days} ${d.toFormat(LUXON_FORMAT)} ${future.toFormat(LUXON_FORMAT)}`;
		},
	},
};

// The date-times of a day, 14 minutes 24 seconds apart, starting at noon. Every day they are a second later: at the same
// times of day, what "Complex Operations" formats for a week later would come again a week later.
function textsOfDay(day) {
	const texts = [];
	for (let i = 0; i < OPERATIONS_PER_DAY; i++) {
		const seconds = (43200 + i * 864 + day) % 86400;
		texts.push(new Date(Date.UTC(2023, 0, 1 + day, 0, 0, seconds)).toISOString().slice(0, 19));
	}
	return texts;
}

// Runs `calculate` for every text and returns the milliseconds it took
function measure(calculate, texts) {
	const start = process.hrtime.bigint();
	for (let i = 0; i < texts.length; i++) {
		calculate(texts[i]);
	}
	return Number(process.hrtime.bigint() - start) / 1e6;
}

log('🚀 kk-date Benchmark: 1000 Consecutive Days');
log(`${DAYS} consecutive days, ${OPERATIONS_PER_DAY} operations a day, every operation with another date-time\n`);

// Milliseconds for each scenario and library, null for a library that is left out
const results = {};
for (const [name, calculate] of Object.entries(scenarios)) {
	const times = Object.fromEntries(LIBRARIES.map((library) => [library, 0]));
	results[name] = times;
	for (let day = 0; day < DAYS; day++) {
		const texts = textsOfDay(day);
		for (let i = 0; i < LIBRARIES.length; i++) {
			// another library goes first every day
			const library = LIBRARIES[(day + i) % LIBRARIES.length];
			if (times[library] !== null) {
				times[library] += measure(calculate[library], texts);
			}
		}
		const expected = calculate.Moment(texts[0]);
		for (const library of LIBRARIES.filter((candidate) => times[candidate] !== null)) {
			const result = calculate[library](texts[0]);
			if (result !== expected) {
				const difference = `${name}, ${texts[0]}: ${library} gives ${result}, Moment ${expected}`;
				if (library === 'kk-date') {
					throw new Error(difference);
				}
				log(`(left out: ${difference})`);
				times[library] = null;
			}
		}
	}
}

function printTable(title, times, operations) {
	log(`\n${title}`);
	const sorted = Object.entries(times).sort((a, b) => (a[1] ?? Number.POSITIVE_INFINITY) - (b[1] ?? Number.POSITIVE_INFINITY));
	const fastest = sorted[0][1];
	for (const [library, ms] of sorted) {
		if (ms === null) {
			log(`  ${library.padEnd(8)} ${'-'.padStart(7)}`);
			continue;
		}
		const perSecond = Math.round(operations / (ms / 1000)).toLocaleString('en-US');
		const compared = ms === fastest ? 'fastest' : `${(ms / fastest).toFixed(1)}x the time`;
		log(`  ${library.padEnd(8)} ${ms.toFixed(0).padStart(7)} ms  ${perSecond.padStart(11)} ops/sec  ${compared}`);
	}
}

const operations = DAYS * OPERATIONS_PER_DAY;
// (no total for a library that is not in all of the scenarios)
const totals = Object.fromEntries(LIBRARIES.map((library) => [library, 0]));
for (const [name, times] of Object.entries(results)) {
	printTable(name, times, operations);
	for (const library of LIBRARIES) {
		totals[library] = totals[library] === null || times[library] === null ? null : totals[library] + times[library];
	}
}
const totalOperations = operations * Object.keys(results).length;
printTable('All scenarios', totals, totalOperations);

if (JSON_MODE) {
	const overall = {};
	for (const library of LIBRARIES) {
		const ms = totals[library];
		overall[library] = { ms, ops: ms === null ? null : Math.round(totalOperations / (ms / 1000)) };
	}
	console.log(JSON.stringify({ type: 'sequential', scenarios: results, overall }, null, 2));
}
