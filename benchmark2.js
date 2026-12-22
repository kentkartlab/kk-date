/**
 * kk-date Sequential Date Benchmark
 *
 * 1000 consecutive days with 100 operations a day, against moment-timezone, Day.js and Luxon. Every
 * operation has a date-time of its own, so that no library is measured on answers it has cached, and
 * every scenario returns a result that has to be the same in all libraries.
 *
 * Usage: node benchmark2.js [--json]
 */

const KkDate = require('./index');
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

// The date-times of a day, 14 minutes 24 seconds apart, starting at noon
function textsOfDay(day) {
	const texts = [];
	for (let i = 0; i < OPERATIONS_PER_DAY; i++) {
		const seconds = (43200 + i * 864) % 86400;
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

log('🚀 kk-date Sequential Date Benchmark');
log(`${DAYS} consecutive days, ${OPERATIONS_PER_DAY} operations a day, every operation with another date-time\n`);

const results = {};
for (const [name, calculate] of Object.entries(scenarios)) {
	results[name] = Object.fromEntries(LIBRARIES.map((library) => [library, 0]));
	for (let day = 0; day < DAYS; day++) {
		const texts = textsOfDay(day);
		for (let i = 0; i < LIBRARIES.length; i++) {
			// another library goes first every day
			const library = LIBRARIES[(day + i) % LIBRARIES.length];
			results[name][library] += measure(calculate[library], texts);
		}
		const expected = calculate.Moment(texts[0]);
		for (const library of LIBRARIES) {
			if (calculate[library](texts[0]) !== expected) {
				throw new Error(`${name}, ${texts[0]}: ${library} gives ${calculate[library](texts[0])}, Moment ${expected}`);
			}
		}
	}
}

function printTable(title, times, operations) {
	log(`\n${title}`);
	const sorted = Object.entries(times).sort((a, b) => a[1] - b[1]);
	const fastest = sorted[0][1];
	for (const [library, ms] of sorted) {
		const perSecond = Math.round(operations / (ms / 1000)).toLocaleString('en-US');
		const compared = ms === fastest ? 'fastest' : `${(ms / fastest).toFixed(1)}x the time`;
		log(`  ${library.padEnd(8)} ${ms.toFixed(0).padStart(7)} ms  ${perSecond.padStart(11)} ops/sec  ${compared}`);
	}
}

const operations = DAYS * OPERATIONS_PER_DAY;
const totals = Object.fromEntries(LIBRARIES.map((library) => [library, 0]));
for (const [name, times] of Object.entries(results)) {
	printTable(name, times, operations);
	for (const library of LIBRARIES) {
		totals[library] += times[library];
	}
}
const totalOperations = operations * Object.keys(results).length;
printTable('All scenarios', totals, totalOperations);

if (JSON_MODE) {
	const overall = {};
	for (const library of LIBRARIES) {
		overall[library] = { ms: totals[library], ops: Math.round(totalOperations / (totals[library] / 1000)) };
	}
	console.log(JSON.stringify({ type: 'sequential', scenarios: results, overall }, null, 2));
}
