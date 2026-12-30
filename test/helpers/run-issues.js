// Runs the code of the rows in test/fixtures/issues-of-other-libraries.json, and prints the results as JSON. A process of its own, as the timezone
// of the system belongs to a process: it is another one for some of the rows.
const path = require('node:path');
const rows = require('../fixtures/issues-of-other-libraries.json');

const ROOT = path.join(__dirname, '..', '..');
const RealDate = Date;
const intl = (date, locale, options) => new Intl.DateTimeFormat(locale, options).format(new RealDate(date));

/** Runs a function while the clock stands still. */
function at(iso, run) {
	const now = RealDate.parse(iso);
	globalThis.Date = class FixedDate extends RealDate {
		constructor(...args) {
			super(...(args.length === 0 ? [now] : args));
		}
		static now() {
			return now;
		}
	};
	try {
		return run();
	} finally {
		globalThis.Date = RealDate;
	}
}

/** The library as it is after it was loaded in a timezone. */
function loadIn(timezone) {
	process.env.TZ = timezone;
	for (const file of Object.keys(require.cache)) {
		if (file.startsWith(ROOT) && !file.includes('node_modules') && !file.startsWith(__dirname) && !file.endsWith('.json')) {
			delete require.cache[file];
		}
	}
	const kk_date = require('../../index');
	kk_date.config({ timezone, locale: 'en' });
	return kk_date;
}

/** Dates as texts, and what is none as "INVALID". */
function shown(value, kk_date) {
	if (Array.isArray(value)) {
		return value.map((item) => shown(item, kk_date));
	}
	if (value instanceof RealDate || value instanceof kk_date) {
		return new RealDate(value.getTime()).toISOString();
	}
	if (value !== null && typeof value === 'object') {
		return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, shown(item, kk_date)]));
	}
	return value === undefined ? 'undefined' : value === 'Invalid Date' || Number.isNaN(value) ? 'INVALID' : value;
}

const results = {};
for (const timezone of new Set(rows.map((row) => row.timezone ?? 'UTC'))) {
	const kk_date = loadIn(timezone);
	for (const { id, code } of rows.filter((row) => (row.timezone ?? 'UTC') === timezone)) {
		kk_date.config({ timezone, locale: 'en', weekStartDay: 0, strict: false, disambiguation: 'compatible' });
		kk_date.caching({ status: false });
		try {
			const run = new Function('kk_date', 'at', 'intl', code.startsWith('{') && code.includes('return') ? code : `return (${code});`);
			// (the other libraries do not change their objects, but Moment.js does)
			results[id] = shown(run(id.startsWith('moment') || id.startsWith('mtz') ? kk_date : kk_date.immutable, at, intl), kk_date);
		} catch ({ message }) {
			results[id] = `throws ${message}`;
		}
	}
}
process.stdout.write(JSON.stringify(results));
