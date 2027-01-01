const { describe, test, expect } = require('@jest/globals');
const fs = require('node:fs');
const path = require('node:path');
const { runInZone } = require('./helpers/run-in-zone');

// The tables "What to write instead" of the guides for hundreds of dates, and next to the changes of the clocks. (migration-guides.test.js
// runs them with ten dates and more settings.) Both sides have to give the same but for the rows below, which the guide names. There
// kk-date has to give what Temporal does: see TRUTH in helpers/compare-tables.js.

const NOW = Date.UTC(2026, 4, 20, 10, 30, 15, 250);
// (New York; Santiago, where a day has no midnight; Havana, where one has two; Lord Howe, where it is half an hour; London)
const CHANGING = ['America/New_York', 'America/Santiago', 'America/Havana', 'Australia/Lord_Howe', 'Europe/London'];
const ZONES = [...CHANGING, 'UTC', 'Asia/Tokyo', 'Europe/Istanbul', 'Asia/Kathmandu', 'Africa/Cairo', 'Pacific/Apia'];

const SKIPPED = '- **`add()` and `set()` that lead to a time which is skipped** go forward in kk-date, to a time that exists.';
const MIDNIGHT = "- **`startOf('day')` and `endOf('day')` where the clocks go back at midnight**";
const KEPT_IN_MOMENT = '- **`tz(zone, true)` to a time that occurs twice** in the other timezone';
const DAYLIGHT = '- **`isDST()` after a country has kept its summer time** (Istanbul in December 2016)';
const TWICE_IN_LUXON = '- **A time that occurs twice**, as `2024-11-03 01:30` in New York, is the first one in kk-date';
const NEAR_IN_DAYJS = 'On the day the clocks of the machine change, `tz()` and `utcOffset(n)` themselves can be an hour off';

// { library: { row: the sentence of its guide about the difference } }
const NEXT_TO_A_CHANGE = {
	'Moment.js': {
		"date.add(1, 'day')": SKIPPED,
		'date.year(2025)': SKIPPED,
		"date.startOf('day')": MIDNIGHT,
		"date.isBefore(other, 'day')": MIDNIGHT,
		"date.isAfter(other, 'day')": MIDNIGHT,
		"date.isSameOrBefore(other, 'day')": MIDNIGHT,
		"date.isSameOrAfter(other, 'day')": MIDNIGHT,
		'date.tz(zone, true)': KEPT_IN_MOMENT,
	},
	Luxon: {
		"date.startOf('day')": '- **A day with two midnights** (once a year in Cuba and on the Azores) starts at the second one in Luxon',
		'date.setZone(zone, { keepLocalTime: true })': TWICE_IN_LUXON,
		"date.diff(other, 'days').days": '- **Decimal differences** of days with a clock change, and of months and years, differ behind the point.',
	},
	'Day.js': {
		'date.utcOffset(180)': NEAR_IN_DAYJS,
		'date.tz(zone)': NEAR_IN_DAYJS,
		"date.tz(zone).format('YYYY-MM-DD HH:mm Z')": NEAR_IN_DAYJS,
		'date.tz(zone, true)': NEAR_IN_DAYJS,
	},
};
// The daylight saving time of the years there have been (see timezone-database.test.js)
const ONLY_ANY_DATE = {
	'Moment.js': { 'date.tz(zone).isDST()': DAYLIGHT },
	Luxon: {
		'date.isInDST': '- **`isDST()`** is `false` where a country has kept its summer time',
		"date.endOf('month')": '- **A day with two midnights** (once a year in Cuba and on the Azores) starts at the second one in Luxon',
	},
};

const FILES = { 'Moment.js': 'MIGRATING-FROM-MOMENT.md', Luxon: 'MIGRATING-FROM-LUXON.md', 'Day.js': 'MIGRATING-FROM-DAYJS.md' };

test('the guides say what is different', () => {
	const missing = [NEXT_TO_A_CHANGE, ONLY_ANY_DATE].flatMap((lists) =>
		Object.entries(lists).flatMap(([library, rows]) => {
			const text = fs.readFileSync(path.join(__dirname, '..', 'docs', FILES[library]), 'utf8').replace(/\s+/g, ' ');
			return Object.values(rows).filter((sentence) => !text.includes(sentence));
		}),
	);
	expect(missing).toEqual([]);
});

// Now, for all three libraries: Day.js asks new Date() for it, others Date.now()
const CLOCK = `const RealDate = Date;
	globalThis.Date = class extends RealDate {
		constructor(...args) {
			super(...(args.length === 0 ? [${NOW}] : args));
		}
		static now() {
			return ${NOW};
		}
	};`;
const HELPER = JSON.stringify(require.resolve('./helpers/compare-tables'));

/** In a process of its own: Day.js only calculates right in the timezone of the system, and Jest makes all of them much slower. */
const compared = (library, system, pairs) =>
	runInZone(system, `const tables = require(${HELPER}); return tables.compareTables('${library}', tables.${pairs});`, undefined, CLOCK);

describe.each([
	['Moment.js', 'UTC', CHANGING, ZONES],
	['Luxon', 'UTC', CHANGING, ZONES],
	['Day.js', 'America/New_York', ['America/New_York'], ['America/New_York']],
	['Day.js', 'America/Havana', ['America/Havana'], ['America/Havana']],
])('%s, in a system in %s', (library, system, changing, zones) => {
	test('next to the changes of the clocks, only the rows its guide names differ', () => {
		const { checks, differing, wrong, unchecked } = compared(library, system, `pairsNextToChanges(${JSON.stringify(changing)})`);
		expect(wrong.slice(0, 10)).toEqual([]);
		expect(Object.keys(differing).sort()).toEqual(Object.keys(NEXT_TO_A_CHANGE[library]).sort());
		expect(unchecked).toEqual([]);
		expect(checks).toBeGreaterThan(6000 * changing.length);
	});

	test('for any date, no other row does', () => {
		const { checks, differing, wrong, unchecked } = compared(
			library,
			system,
			`randomPairs(${JSON.stringify(zones)}, ${zones.length === 1 ? 200 : 25})`,
		);
		expect(wrong.slice(0, 10)).toEqual([]);
		const known = { ...NEXT_TO_A_CHANGE[library], ...ONLY_ANY_DATE[library] };
		expect(Object.entries(differing).filter(([row]) => known[row] === undefined)).toEqual([]);
		expect(unchecked.filter((row) => !/is(In)?DST/i.test(row))).toEqual([]); // (see timezone-database.test.js)
		expect(checks).toBeGreaterThan(13000);
	});
});
