const { describe, test, expect } = require('@jest/globals');
const fs = require('node:fs');
const path = require('node:path');
const dayjs = require('dayjs');
const moment = require('moment');
const kk_date = require('../index');
const { differences } = require('../benchmarks/clock-changes');
const { runInZone } = require('./helpers/run-in-zone');

// README.md compares kk-date with Luxon, Moment.js and Day.js next to changes of the clocks. Its tables have to say what the libraries do: each cell is
// made again here, from their answers and that of Temporal. When another library is corrected, this fails, and the README has to follow.

const README = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
const LIBRARIES = ['kk-date', 'Luxon', 'Moment.js', 'Day.js'];
/** [first cell, timezone, clock at the start, calculation] */
const EXAMPLES = [
	['Berlin: a meeting on 15 January at 09:00, six months later', 'Europe/Berlin', '2026-01-15T09:00', [6, 'month']],
	['Cairo: 23 April at 00:00, a day later (this midnight is skipped)', 'Africa/Cairo', '2026-04-23T00:00', [1, 'day']],
	['Cairo: 23 April at 23:30, an hour later', 'Africa/Cairo', '2026-04-23T23:30', [1, 'hour']],
	['Santiago: the start of 6 September', 'America/Santiago', '2026-09-06T12:00', [0, 'day']],
];

// (in UTC, as Day.js has other answers in other timezones of the system)
const ANSWERS = `
	const { librariesWith, right } = require('./benchmarks/clock-changes');
	const { Temporal } = globalThis.Temporal === undefined ? require('@js-temporal/polyfill') : globalThis;
	return ${JSON.stringify(EXAMPLES)}.map(([, zone, clock, calculation]) => {
		const ms = Temporal.PlainDateTime.from(clock).toZonedDateTime(zone).epochMilliseconds;
		const libraries = Object.entries(librariesWith(kk_date)).map(([name, answer]) => [name, answer(ms, zone, calculation)]);
		return { right: right(ms, zone, calculation), libraries: Object.fromEntries(libraries) };
	});`;

/** "2026-07-15 09:00 +02:00" -> "15 July, 09:00 +02:00" */
function withNameOfMonth(printed) {
	const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(Date.parse(printed.slice(0, 10)));
	return `${day}, ${printed.slice(11)}`;
}

/** What is in a cell: nothing but the sign, or exactly what the library prints (its day only when that is another one). */
function cellOf(printed, expected) {
	if (printed === expected) {
		return '✅';
	}
	return `❌ ${printed.slice(0, 10) === expected.slice(0, 10) ? printed.slice(11) : withNameOfMonth(printed)}`;
}

describe('the comparison in README.md', () => {
	test('each example is what the libraries print', () => {
		const answers = runInZone('UTC', ANSWERS);
		const rows = EXAMPLES.map(([name], i) => {
			const { right, libraries } = answers[i];
			return `| ${[name, withNameOfMonth(right), ...LIBRARIES.map((library) => cellOf(libraries[library], right))].join(' | ')} |`;
		});
		const table = README.slice(README.indexOf('| On the clocks there |')).split('\n\n')[0].split('\n').slice(2);
		expect(table).toEqual(rows);
		expect(rows.every((row) => row.split(' | ')[2] === '✅')).toBe(true);
		// "`09:00 +01:00` is 10:00 on the clocks of Berlin in July"
		const inBerlin = new Intl.DateTimeFormat('en-GB', { timeStyle: 'short', timeZone: 'Europe/Berlin' });
		expect(inBerlin.format(Date.parse('2026-07-15T09:00+01:00'))).toBe('10:00');
	});

	test('kk-date has no difference from Temporal, and the others have some', () => {
		const zones = ['Africa/Cairo', 'America/Havana', 'America/Nuuk', 'America/Santiago', 'America/St_Johns', 'Asia/Beirut', 'Asia/Gaza'];
		const others = ['Antarctica/Troll', 'Atlantic/Azores', 'Australia/Lord_Howe', 'Europe/Berlin', 'Europe/London'];
		const { counts, changes, asked } = differences(kk_date, [...zones, ...others]);
		const sumOf = (library, number) => Object.values(counts).reduce((sum, row) => sum + row[library][number], 0);
		expect(changes).toBeGreaterThan(50);
		expect(asked).toBe(changes * 57); // (28 hours in halves, with both ends)
		expect(['changes', 'results', 'times'].map((number) => sumOf('kk-date', number))).toEqual([0, 0, 0]);
		expect(LIBRARIES.slice(1).filter((library) => sumOf(library, 'changes') === 0)).toEqual([]);
		for (const row of Object.values(counts)) {
			for (const { changes: near, results, times } of Object.values(row)) {
				expect([near <= changes, near <= results, times <= results, near === 0]).toEqual([true, true, true, results === 0]);
			}
		}
	});

	test('"A day later, Day.js nearly always shows the right time, but with the offset from before the change"', () => {
		const { results, times } = runInZone(
			'UTC',
			`const { differences } = require('./benchmarks/clock-changes');
			return differences(kk_date, ['Africa/Cairo', 'America/New_York', 'Australia/Lord_Howe', 'Europe/Berlin']).counts['a day later']['Day.js'];`,
		);
		expect(results).toBeGreaterThan(1000);
		expect(times / results).toBeLessThan(0.05);
	});

	// (the numbers of the others depend on the versions: `node benchmarks/clock-changes.js` counts them, in a quarter of a minute)
	test('the second table has a row for each calculation of the script, no difference of kk-date, and the versions it was counted with', () => {
		const table = README.slice(README.indexOf('| | kk-date | Luxon |')).split('\n\n')[0].split('\n').slice(2);
		const numbers = table.map((row) =>
			row
				.split('|')
				.slice(2, 6)
				.map((cell) => Number(cell.replace(/[*, ]/g, ''))),
		);
		expect(table.map((row) => row.split('|')[1].trim())).toEqual(['An hour later', 'A day later', 'The start of the day']);
		expect(numbers.map(([own]) => own)).toEqual([0, 0, 0]);
		// (of 1,042 changes)
		expect(numbers.flat().every((number) => Number.isInteger(number) && number <= 1042)).toBe(true);
		const [luxon, momentItself, timezone, day] = ['luxon', 'moment', 'moment-timezone', 'dayjs'].map((name) =>
			require(`${name}/package.json`).version.split('.').slice(0, 2).join('.'),
		);
		expect(README.replace(/\s+/g, ' ')).toContain(
			`with Luxon ${luxon}, Moment.js ${momentItself} with Moment Timezone ${timezone} and Day.js ${day} in Node.js `,
		);
	});

	test('the texts that are no dates are some for Date, Moment.js and Day.js', () => {
		const sentence = "`'Marketing 2024'` and `'May 5-10'` are dates for `Date`, Moment.js and Day.js.";
		expect(README.replace(/\s+/g, ' ')).toContain(sentence);
		moment.suppressDeprecationWarnings = true;
		for (const [text, year] of [
			['Marketing 2024', 2024],
			['May 5-10', 2010],
		]) {
			expect([new Date(text).getFullYear(), moment(text).year(), dayjs(text).year()]).toEqual([year, year, year]);
			expect(() => new kk_date(text)).toThrow('Invalid Date');
		}
	});
});
