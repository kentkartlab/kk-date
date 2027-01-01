const { describe, test, expect } = require('@jest/globals');
const fs = require('node:fs');
const path = require('node:path');
const dayjs = require('dayjs');
const moment = require('moment');
const kk_date = require('../index');
const { wrongAnswers } = require('../benchmarks/clock-changes');
const { runInZone } = require('./helpers/run-in-zone');

// README.md compares kk-date with Luxon, Moment.js and Day.js next to changes of the clocks. Its tables have to say what the libraries do: each cell is
// made again here, from their answers and that of Temporal. When another library is corrected, this fails, and the README has to follow.

const README = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
const LIBRARIES = ['kk-date', 'Luxon', 'Moment.js', 'Day.js'];
/** [first cell, timezone, clock at the start, calculation, whether the right answer is said with its day] */
const EXAMPLES = [
	['Berlin: a meeting on 15 January at 09:00, six months later', 'Europe/Berlin', '2026-01-15T09:00', [6, 'month'], true],
	['Cairo: 23 April at 00:00, a day later (this midnight is skipped)', 'Africa/Cairo', '2026-04-23T00:00', [1, 'day'], true],
	['Cairo: 23 April at 23:30, an hour later', 'Africa/Cairo', '2026-04-23T23:30', [1, 'hour'], true],
	['Santiago: the start of 6 September', 'America/Santiago', '2026-09-06T12:00', [0, 'day'], false],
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

/** "2026-07-15 09:00 +01:00" as an instant, and what the clocks of a timezone show then, asked of Intl. */
const instantOf = (printed) => Date.parse(printed.replace(' ', 'T').replace(' ', ''));
const DAY_AND_TIME = { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
function clockAt(ms, timeZone) {
	const parts = Object.fromEntries(
		new Intl.DateTimeFormat('en', { ...DAY_AND_TIME, timeZone }).formatToParts(ms).map(({ type, value }) => [type, value]),
	);
	return { day: `${parts.day} ${parts.month}`, time: `${parts.hour}:${parts.minute}` };
}

/** What a library is said to do: right, another time, or the right instant with a time that is not on the clocks. */
function cellOf(printed, expected, zone) {
	if (printed === expected) {
		return '✅';
	}
	const [is, should] = [printed, expected].map((text) => clockAt(instantOf(text), zone));
	if (instantOf(printed) === instantOf(expected)) {
		return `❌ prints ${printed.slice(11, 16)}`;
	}
	return `❌ ${is.day === should.day ? '' : `${is.day}, `}${is.time}`;
}

describe('the comparison in README.md', () => {
	test('each example is what the libraries do', () => {
		const answers = runInZone('UTC', ANSWERS);
		const rows = EXAMPLES.map(([name, zone, , , isWithDay], i) => {
			const { right, libraries } = answers[i];
			const { day, time } = clockAt(instantOf(right), zone);
			return `| ${[name, isWithDay ? `${day}, ${time}` : time, ...LIBRARIES.map((library) => cellOf(libraries[library], right, zone))].join(' | ')} |`;
		});
		const table = README.slice(README.indexOf('| On the clocks there |')).split('\n\n')[0].split('\n').slice(2);
		expect(table).toEqual(rows);
		expect(rows.every((row) => row.split(' | ')[2] === '✅')).toBe(true);
	});

	test('kk-date has no wrong answer, and the others have some', () => {
		const zones = ['Africa/Cairo', 'America/Havana', 'America/Nuuk', 'America/Santiago', 'America/St_Johns', 'Asia/Beirut', 'Asia/Gaza'];
		const { counts, changes } = wrongAnswers(kk_date, [...zones, 'Atlantic/Azores', 'Australia/Lord_Howe', 'Europe/Berlin', 'Europe/London']);
		const sumOf = (library) => Object.values(counts).reduce((sum, row) => sum + row[library], 0);
		expect(changes).toBeGreaterThan(50);
		expect(sumOf('kk-date')).toBe(0);
		expect(LIBRARIES.slice(1).filter((library) => sumOf(library) === 0)).toEqual([]);
	});

	// (the numbers of the others depend on the versions: `node benchmarks/clock-changes.js` counts them, in a quarter of a minute)
	test('the second table has a row for each calculation of the script, and no wrong answer of kk-date', () => {
		const table = README.slice(README.indexOf('| | kk-date | Luxon |')).split('\n\n')[0].split('\n').slice(2);
		const numbers = table.map((row) =>
			row
				.split('|')
				.slice(2, 6)
				.map((cell) => Number(cell.replace(/[*, ]/g, ''))),
		);
		expect(table.map((row) => row.split('|')[1].trim())).toEqual(['An hour later', 'A day later', 'The start of the day']);
		expect(numbers.map(([own]) => own)).toEqual([0, 0, 0]);
		expect(numbers.flat().every(Number.isInteger)).toBe(true);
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
