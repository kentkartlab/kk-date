const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const fs = require('node:fs');
const path = require('node:path');
const moment = require('moment-timezone');
const dayjs = require('dayjs');
const { DateTime, Duration } = require('luxon');
const kk_date = require('../index');
const { runInZone } = require('./helpers/run-in-zone');

// The tables of the guides in docs/MIGRATING-FROM-*.md: both sides of every row are run with the same dates, and have to give the
// same. (The ```javascript blocks are run by docs.test.js.)
for (const plugin of ['utc', 'timezone', 'customParseFormat', 'isBetween', 'isoWeek', 'dayOfYear', 'quarterOfYear', 'minMax', 'duration']) {
	dayjs.extend(require(`dayjs/plugin/${plugin}`));
}

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const ZONE = 'America/New_York';

function reset(settings) {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', weekStartDay: 0, strict: false, disambiguation: 'compatible', ...settings });
	kk_date.setUserTimezone(SYSTEM_TIMEZONE);
}

beforeEach(() => {
	reset();
});
afterAll(() => {
	reset();
});

// The dates the rows are run with: [date, other], on whose days no clock changes in the timezones of the tests
const PAIRS = [
	['2024-08-23T10:30:45.123', '2024-08-20T22:15:00.000'],
	['2024-01-31T23:59:59.999', '2024-01-31T00:00:00.000'],
	['2024-02-29T00:00:00.000', '2024-02-01T12:00:00.500'],
	['2025-12-31T18:00:00.000', '2026-01-01T06:30:00.000'],
	['2026-01-01T00:00:00.000', '2026-01-01T00:00:00.000'],
	['2025-05-18T12:45:30.001', '2025-05-19T12:45:30.000'],
	['2024-07-10T08:00:00.000', '2024-08-10T08:00:00.000'],
];

/** The rows of the tables with this header, without the ticks around the code. */
function rowsOf(file, header) {
	const lines = fs.readFileSync(path.join(__dirname, '..', 'docs', file), 'utf8').split('\n');
	const rows = [];
	for (let i = 0; i < lines.length; i++) {
		if (lines[i] !== header) {
			continue;
		}
		for (i += 2; lines[i]?.startsWith('|'); i++) {
			const cells = lines[i].slice(2, -2).split(' | ');
			rows.push(cells.map((cell) => /^`(.*)`$/.exec(cell)?.[1] ?? cell));
		}
	}
	return rows;
}

const run = (code, scope) => new Function(...Object.keys(scope), `return (${code});`)(...Object.values(scope));

/** What is left of a result to compare it: of a date of any library the instant, and what it shows in which timezone. */
function plain(value) {
	if (typeof value !== 'object' || value === null) {
		return value;
	}
	const shown = DateTime.isDateTime(value) ? value.toFormat('yyyy-MM-dd HH:mm:ss.SSS ZZ') : value.format?.('YYYY-MM-DD HH:mm:ss.SSS Z');
	return `${value.valueOf()} ${shown}`;
}

/** Whole numbers, texts and instants have to be equal; of parts of a day or an hour the last digit can differ, and 0 is -0. */
const isSame = (a, b) => a === b || (typeof a === 'number' && !Number.isInteger(a) && Math.abs(a - b) < 1e-12 * Math.abs(a));

function differences(rows, scopes) {
	const wrong = [];
	for (const [before, after] of rows) {
		for (const { old, now, name } of scopes) {
			let results;
			try {
				results = [plain(run(before, old())), plain(run(after, now()))];
			} catch (error) {
				wrong.push(`${before} | ${after}: ${error.message}`);
				break;
			}
			if (!isSame(...results) || results[0] === undefined) {
				wrong.push(`${before} | ${after}, ${name}: ${results.join(' and ')}`);
				break;
			}
		}
	}
	return wrong;
}

const text = '2024-08-23 10:30';
const iso = '2024-08-23T10:30';
const values = PAIRS.map(([date, other]) => {
	const ms = new Date(date).getTime();
	return { date: new Date(date), other: new Date(other), ms, seconds: Math.floor(ms / 1000), name: `${date} and ${other}` };
});
const scopesOf = (make, names) =>
	values.map(({ date, other, ms, seconds, name }) => ({
		name,
		old: () => ({ ...names, date: make(date), other: make(other), ms, seconds, text, iso, zone: ZONE }),
		now: (Class = kk_date) => ({ kk_date: Class, date: new Class(date), other: new Class(other), ms, seconds, text, iso, zone: ZONE }),
	}));
const immutable = (scopes) => scopes.map((scope) => ({ ...scope, now: () => scope.now(kk_date.immutable) }));

describe('both sides of the tables give the same', () => {
	test('Moment.js', () => {
		const rows = rowsOf('MIGRATING-FROM-MOMENT.md', '| Moment.js | kk-date |');
		expect(rows.length).toBeGreaterThan(50);
		expect(
			differences(
				rows,
				scopesOf((date) => moment(date), { moment }),
			),
		).toEqual([]);
	});

	test('Day.js', () => {
		const rows = rowsOf('MIGRATING-FROM-DAYJS.md', '| Day.js | kk-date |');
		expect(rows.length).toBeGreaterThan(45);
		expect(differences(rows, immutable(scopesOf((date) => dayjs(date), { dayjs })))).toEqual([]);
	});

	test('Luxon', () => {
		reset({ weekStartDay: 1 });
		const rows = rowsOf('MIGRATING-FROM-LUXON.md', '| Luxon | kk-date |');
		expect(rows.length).toBeGreaterThan(45);
		const names = { DateTime, Duration };
		expect(differences(rows, immutable(scopesOf((date) => DateTime.fromJSDate(date).setLocale('en-US'), names)))).toEqual([]);
	});

	test('the tokens of Luxon, and their examples', () => {
		const rows = rowsOf('MIGRATING-FROM-LUXON.md', '| Luxon | kk-date | Example |');
		expect(rows.length).toBeGreaterThan(20);
		const wrong = [];
		for (const zone of [ZONE, 'Asia/Kathmandu', 'UTC']) {
			for (const { ms } of values) {
				const [old, now] = [DateTime.fromMillis(ms, { zone, locale: 'en-US' }), new kk_date(new Date(ms)).tz(zone)];
				wrong.push(...rows.filter(([before, after]) => old.toFormat(before) !== String(now.format(after))).map((row) => row.join(' ')));
			}
		}
		expect(wrong).toEqual([]);
		const example = new kk_date('2024-08-23T10:30:45.123', { timezone: ZONE });
		expect(rows.map(([, token, printed]) => `${token} ${printed}`)).toEqual(rows.map(([, token]) => `${token} ${example.format(token)}`));
	});
});

// What the guides say about a library in words, because a value would only be true in some timezones or on some days
describe('what the guides say', () => {
	test('the language decides about the start of the week in Moment.js and Day.js', () => {
		require('moment/locale/tr');
		require('dayjs/locale/tr');
		moment.locale('en');
		dayjs.locale('en');
		const start = (library, language) => library('2026-12-31').locale(language).startOf('week').format('YYYY-MM-DD');
		expect([start(moment, 'en'), start(moment, 'tr'), start(dayjs, 'en'), start(dayjs, 'tr')]).toEqual([
			'2026-12-27',
			'2026-12-28',
			'2026-12-27',
			'2026-12-28',
		]);
		expect(DateTime.fromISO('2026-12-31').startOf('week').toISODate()).toBe('2026-12-28');
		expect(new kk_date('2026-12-31').config({ locale: 'tr' }).startOf('weeks').format('YYYY-MM-DD')).toBe('2026-12-27');
	});

	test('days in Moment.js: get() with a plural is the weekday', () => {
		expect([moment('2026-12-29').get('days'), moment('2026-12-29').get('date'), new kk_date('2026-12-29').get('days')]).toEqual([2, 29, 29]);
	});

	test('Date reads 4.1.2026 month first, and Moment.js and Day.js ask it', () => {
		const deprecated = moment.suppressDeprecationWarnings;
		moment.suppressDeprecationWarnings = true;
		try {
			expect([moment('4.1.2026').format('YYYY-MM-DD'), dayjs('4.1.2026').format('YYYY-MM-DD')]).toEqual(['2026-04-01', '2026-04-01']);
		} finally {
			moment.suppressDeprecationWarnings = deprecated;
		}
	});

	test('Luxon: parts of days, and what its answer for a time that occurs twice depends on', () => {
		const { Settings } = require('luxon');
		expect(DateTime.fromISO('2026-05-10').plus({ days: 1.5 }).toFormat('yyyy-MM-dd HH:mm')).toBe('2026-05-11 12:00');
		expect(new kk_date('2026-05-10').add(1.5, 'days').format('YYYY-MM-DD HH:mm')).toBe('2026-05-12 00:00');
		const { now } = Settings;
		try {
			const offsets = ['2026-07-01', '2026-12-29'].map((today) => {
				Settings.now = () => Date.parse(today);
				return DateTime.fromISO('2024-11-03T01:30', { zone: ZONE }).toFormat('ZZ');
			});
			expect(offsets).toEqual(['-04:00', '-05:00']);
		} finally {
			Settings.now = now;
		}
	});

	test('a summer time that stays is one until the end of the year in Moment.js', () => {
		const december = '2016-12-15T12:00:00Z'; // (Turkey has kept +03:00 since that summer)
		expect([moment.tz(december, 'Europe/Istanbul').isDST(), new kk_date(december).isDST('Europe/Istanbul')]).toEqual([true, false]);
	});

	test('a day later in Day.js is another instant on a server in UTC than in New York', () => {
		const code = `const dayjs = require('dayjs');
			for (const plugin of ['utc', 'timezone']) dayjs.extend(require('dayjs/plugin/' + plugin));
			const date = dayjs.tz('2024-03-09 12:00', 'America/New_York').add(1, 'day');
			return [date.toISOString(), date.format('Z')];`;
		expect(runInZone('UTC', code)).toEqual(['2024-03-10T17:00:00.000Z', '-05:00']);
		expect(runInZone('America/New_York', code)).toEqual(['2024-03-10T16:00:00.000Z', '-05:00']);
	});

	test('a time that occurs twice is the second one in Day.js, a time that does not exist is an hour later in Moment.js', () => {
		const [twice, never] = ['2024-11-03 01:30', '2024-03-10 02:30'];
		expect([moment, dayjs].map((library) => library.tz(twice, ZONE).format('Z'))).toEqual(['-04:00', '-05:00']);
		expect(moment.tz(never, ZONE).format('HH:mm Z')).toBe('03:30 -04:00');
		expect(DateTime.fromSQL(never, { zone: ZONE }).toFormat('HH:mm ZZ')).toBe('03:30 -04:00');
		expect([twice, never].map((text) => new kk_date(text, { timezone: ZONE }).format('HH:mm Z'))).toEqual(['01:30 -04:00', '03:30 -04:00']);
	});

	test('the names of timezones in Moment.js', () => {
		expect([moment.tz('2024-08-23', 'Europe/Athens').format('z'), new kk_date('2024-08-23').tz('Europe/Athens').format('z')]).toEqual([
			'EEST',
			'GMT+3',
		]);
	});

	test('relative time in other words', () => {
		dayjs.extend(require('dayjs/plugin/relativeTime'));
		const ago = (amount, unit) => new Date(Date.now() - amount * unit);
		const [hour, day] = [3600000, 86400000];
		expect([moment(ago(1, hour)).fromNow(), dayjs(ago(1, hour)).fromNow(), new kk_date(ago(1, hour)).fromNow()]).toEqual([
			'an hour ago',
			'an hour ago',
			'1 hour ago',
		]);
		expect([moment(ago(1, day)).fromNow(), dayjs(ago(1, day)).fromNow(), DateTime.fromJSDate(ago(1, day)).toRelative()]).toEqual([
			'a day ago',
			'a day ago',
			'1 day ago',
		]);
		expect([DateTime.fromJSDate(ago(50, day)).toRelative(), new kk_date(ago(50, day)).fromNow()]).toEqual(['1 month ago', '2 months ago']);
	});
});
