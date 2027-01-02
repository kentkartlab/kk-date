const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const fs = require('node:fs');
const path = require('node:path');
const moment = require('moment-timezone');
const dayjs = require('dayjs');
const { DateTime, Duration, Interval, Settings } = require('luxon');
const kk_date = require('../index');
const { rowsOf, run, plain, isSame } = require('./helpers/guide-tables');

// The tables of the guides in docs/MIGRATING-FROM-*.md: both sides of every row are run with the same dates, and have to give the
// same. (The ```javascript blocks are run by docs.test.js.)
const PLUGINS = ['utc', 'timezone', 'customParseFormat', 'isBetween', 'isSameOrBefore', 'isSameOrAfter', 'isoWeek', 'dayOfYear'];
PLUGINS.push('quarterOfYear', 'minMax', 'duration', 'isLeapYear', 'localizedFormat', 'isToday', 'relativeTime');
for (const plugin of PLUGINS) {
	dayjs.extend(require(`dayjs/plugin/${plugin}`));
}
for (const language of ['tr', 'de']) {
	require(`moment/locale/${language}`);
	require(`dayjs/locale/${language}`);
}

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const NEW_YORK = 'America/New_York';
const NOW = Date.UTC(2026, 4, 20, 10, 30, 15, 250);

function reset() {
	moment.tz.setDefault();
	moment.locale('en');
	dayjs.locale('en');
	Settings.defaultZone = 'system';
	Settings.defaultLocale = 'en-US';
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', weekStartDay: 0, strict: false, disambiguation: 'compatible' });
	kk_date.setUserTimezone(SYSTEM_TIMEZONE);
}

beforeEach(reset);
afterEach(() => {
	jest.useRealTimers();
});
afterAll(reset);

// The dates the rows are run with, as [date, other]: ends of months and years, a leap day, long ago, equal ones, before and after
const PAIRS = [
	['2024-08-23T10:30:45.123Z', '2024-08-20T22:15:00.000Z'],
	['2024-01-31T20:59:59.999Z', '2024-01-31T09:00:00.000Z'],
	['2024-02-29T12:00:00.000Z', '2024-02-01T12:00:00.500Z'],
	['2025-12-31T18:00:00.000Z', '2026-01-01T06:30:00.000Z'],
	['2026-01-01T12:00:00.000Z', '2026-01-01T12:00:00.000Z'],
	['2025-05-18T12:45:30.001Z', '2025-05-19T12:45:30.000Z'],
	['2024-07-10T08:00:00.000Z', '2024-08-10T08:00:00.000Z'],
	['1969-05-20T16:20:00.000Z', '1971-06-02T04:00:00.000Z'],
	['2099-06-15T12:00:00.000Z', '2098-06-20T12:00:00.000Z'],
	['2026-05-19T10:00:00.000Z', '2026-05-20T12:00:00.000Z'], // (the day before NOW)
];
// The timezone of the application and those of date and other (null: that of the application)
const SETTINGS = [
	[SYSTEM_TIMEZONE, null, null],
	['UTC', null, null],
	['Asia/Tokyo', null, null],
	[NEW_YORK, null, null],
	['Europe/Istanbul', 'Asia/Kathmandu', NEW_YORK],
	['UTC', 'Pacific/Auckland', 'UTC'],
];

/**
 * Runs both sides of all rows. `library` makes the scope of the old side; one that cannot set a timezone for all dates is only run in
 * that of the system. `canCalculate`: one that has not all offsets is not asked about dates with another one.
 */
function differences(rows, library, Class) {
	jest.useFakeTimers({ now: NOW });
	const wrong = [];
	for (const [global, zone, otherZone] of SETTINGS) {
		if (library.setTimezone === undefined && (global !== SYSTEM_TIMEZONE || zone !== null)) {
			continue;
		}
		library.setTimezone?.(global);
		kk_date.config({ timezone: global });
		for (const [index, [first, second]] of PAIRS.entries()) {
			const [ms, otherMs] = [Date.parse(first), Date.parse(second)];
			if (library.canCalculate !== undefined && ![ms, otherMs].every(library.canCalculate)) {
				continue;
			}
			const [low, high] = [Math.min(ms, otherMs), Math.max(ms, otherMs)];
			// (every second time, date lies on one of the ends)
			const [start, end] = index % 2 === 0 ? [low, high] : [low - 90000000, high + 90000000];
			const values = {
				...{ ms, seconds: Math.floor(ms / 1000), text: '2024-08-23 10:30', iso: '2024-08-23T10:30', zone: NEW_YORK },
				...{ year: 2024, month: 8, day: 3 },
			};
			const scopeOf = (make) => ({
				...values,
				date: make(ms, zone),
				other: make(otherMs, otherZone),
				start: make(start, zone),
				end: make(end, zone),
			});
			const make = (time, timezone) => (timezone === null ? new Class(new Date(time)) : new Class(new Date(time)).tz(timezone));
			for (const [before, after] of rows) {
				let results;
				try {
					results = [run(before, { ...library.names, ...scopeOf(library.make) }), run(after, { kk_date: Class, ...scopeOf(make) })].map(plain);
				} catch (error) {
					results = [error.message, undefined];
				}
				if (!isSame(...results) || results[0] === undefined) {
					wrong.push(`${before} | ${after} (${global}, ${zone}, ${first}): ${results.join(' and ')}`);
				}
			}
		}
	}
	return wrong.slice(0, 40);
}

describe('both sides of the tables give the same', () => {
	test('Moment.js', () => {
		const rows = rowsOf('MIGRATING-FROM-MOMENT.md', '| Moment.js | kk-date |');
		expect(rows.length).toBeGreaterThan(60);
		const make = (ms, zone) => (zone === null ? moment(ms) : moment.tz(ms, zone));
		// (without a default, Moment.js asks Date: moment-timezone can have older data than the engine, for Morocco since 2026)
		const setTimezone = (zone) => moment.tz.setDefault(zone === SYSTEM_TIMEZONE ? undefined : zone);
		expect(differences(rows, { names: { moment }, make, setTimezone }, kk_date)).toEqual([]);
	});

	test('Day.js', () => {
		const rows = rowsOf('MIGRATING-FROM-DAYJS.md', '| Day.js | kk-date |');
		expect(rows.length).toBeGreaterThan(60);
		// (it has no timezone for all dates, and rounds offsets to quarters of an hour: Kiritimati was 10:40 behind UTC until 1979)
		const canCalculate = (ms) => new Date(ms).getTimezoneOffset() % 15 === 0;
		expect(differences(rows, { names: { dayjs }, make: (ms) => dayjs(ms), canCalculate }, kk_date.immutable)).toEqual([]);
		// the comparisons also with dates in two timezones (it calculates wrong with those, see "Timezones" in the guide)
		const comparisons = rows.filter(([before]) => /^date\.is(?!o|Today)/.test(before));
		expect(comparisons.length).toBeGreaterThan(8);
		let global = SYSTEM_TIMEZONE;
		const make = (ms, zone) => dayjs.utc(ms).tz(zone ?? global);
		const setTimezone = (zone) => {
			global = zone;
		};
		expect(differences(comparisons, { names: { dayjs }, make, setTimezone }, kk_date.immutable)).toEqual([]);
	});

	test('Luxon', () => {
		kk_date.config({ weekStartDay: 1 });
		const rows = rowsOf('MIGRATING-FROM-LUXON.md', '| Luxon | kk-date |');
		expect(rows.length).toBeGreaterThan(55);
		const names = { DateTime, Duration, Interval };
		const make = (ms, zone) => DateTime.fromMillis(ms, zone === null ? {} : { zone });
		for (const [luxon, language] of [
			['en-US', 'en'],
			['tr', 'tr'],
			['de', 'de'],
		]) {
			Settings.defaultLocale = luxon;
			kk_date.config({ locale: language });
			const setTimezone = (zone) => {
				Settings.defaultZone = zone;
			};
			expect(differences(rows, { names, make, setTimezone }, kk_date.immutable)).toEqual([]);
		}
	});

	test('the tokens that print something else in Luxon', () => {
		const rows = rowsOf('MIGRATING-FROM-LUXON.md', '| Token | Luxon | kk-date |');
		expect(rows.length).toBeGreaterThan(9);
		const old = DateTime.fromISO('2024-08-23T10:30:45.123', { zone: NEW_YORK, locale: 'en-US' });
		const now = new kk_date('2024-08-23T10:30:45.123', { timezone: NEW_YORK });
		expect(rows.map(([token]) => [token, old.toFormat(token), String(now.format(token))])).toEqual(rows);
		expect(rows.filter(([, before, after]) => before === after)).toEqual([]);
	});

	test('the tokens of Luxon, and their examples', () => {
		const rows = rowsOf('MIGRATING-FROM-LUXON.md', '| Luxon | kk-date | Example |');
		expect(rows.length).toBeGreaterThan(20);
		const wrong = [];
		for (const zone of [NEW_YORK, 'Asia/Kathmandu', 'UTC']) {
			for (const [text] of PAIRS) {
				const ms = Date.parse(text);
				const [old, now] = [DateTime.fromMillis(ms, { zone, locale: 'en-US' }), new kk_date(new Date(ms)).tz(zone)];
				wrong.push(...rows.filter(([before, after]) => old.toFormat(before) !== String(now.format(after))).map((row) => row.join(' ')));
			}
		}
		expect(wrong).toEqual([]);
		const example = new kk_date('2024-08-23T10:30:45.123', { timezone: NEW_YORK });
		expect(rows.map(([, token, printed]) => `${token} ${printed}`)).toEqual(rows.map(([, token]) => `${token} ${example.format(token)}`));
	});
});

// 29 December 2026, 10:30:45.250 in Istanbul
const IN_ISTANBUL = Date.UTC(2026, 11, 29, 7, 30, 45, 250);
const DAY = 86400000;

const literal = (cell) => new Function(`return (${cell});`)();

describe('the same call with another result', () => {
	const make = {
		'Moment.js': (ms) => moment(ms),
		'Day.js': (ms) => dayjs(ms),
	};

	test.each([
		['MIGRATING-FROM-MOMENT.md', 'Moment.js', 14],
		['MIGRATING-FROM-DAYJS.md', 'Day.js', 12],
	])('%s', (file, library, count) => {
		// (Day.js reads texts in the timezone of the system)
		const isMoment = library === 'Moment.js';
		moment.tz.setDefault('Europe/Istanbul');
		kk_date.config({ timezone: isMoment ? 'Europe/Istanbul' : SYSTEM_TIMEZONE });
		const time = isMoment ? IN_ISTANBUL : new Date(2026, 11, 29, 10, 30, 45, 250).getTime();
		const earlier = isMoment ? IN_ISTANBUL - 5 * DAY : new Date(2026, 11, 24, 10, 30, 45, 250).getTime();
		const rows = rowsOf(file, `| Call | ${library} | kk-date | Write instead |`);
		expect(rows.length).toBeGreaterThanOrEqual(count);
		const Class = isMoment ? kk_date : kk_date.immutable;
		const wrong = [];
		for (const [call, before, after, instead] of rows) {
			const scope = (create) => ({ kk_date: Class, dayjs, date: create(time), other: create(earlier) });
			const old = () => scope(make[library]);
			const now = () => scope((ms) => new Class(new Date(ms)));
			const results = [run(call, old()), run(call, now()), run(instead, now())];
			const expected = [literal(before), literal(after), literal(before)];
			if (JSON.stringify(results) !== JSON.stringify(expected).replaceAll('-0', '0')) {
				wrong.push(`${call}: ${JSON.stringify(results)}, not ${JSON.stringify(expected)}`);
			}
			expect(expected[0]).not.toEqual(expected[1]);
		}
		expect(wrong).toEqual([]);
	});

	test.each([
		['MIGRATING-FROM-MOMENT.md', 'Moment.js', moment],
		['MIGRATING-FROM-DAYJS.md', 'Day.js', dayjs],
	])('what an input is: %s', (file, library, old) => {
		// (a number is an instant, whose day depends on the timezone: that in UTC)
		const day = (input, date) => (typeof input === 'number' ? date.toISOString().slice(0, 10) : date.format('YYYY-MM-DD'));
		const read = (input) => {
			try {
				return day(input, new kk_date(input));
			} catch (error) {
				return error.message;
			}
		};
		const both = (input) => [day(input, old(input)), read(input)];
		const deprecated = moment.suppressDeprecationWarnings;
		moment.suppressDeprecationWarnings = true;
		const rows = rowsOf(file, `| Input | ${library} | kk-date |`);
		expect(rows.length).toBeGreaterThan(4);
		const results = rows.map(([input]) => `${input}: ${both(literal(input)).join(', ')}`);
		moment.suppressDeprecationWarnings = deprecated;
		expect(results).toEqual(rows.map(([input, before, after]) => `${input}: ${before}, ${after}`));
	});

	test.each([
		['MIGRATING-FROM-MOMENT.md', 'Moment.js'],
		['MIGRATING-FROM-DAYJS.md', 'Day.js'],
	])('what a template prints: %s', (file, library) => {
		for (const plugin of ['advancedFormat', 'weekOfYear', 'weekYear']) {
			dayjs.extend(require(`dayjs/plugin/${plugin}`));
		}
		const time = new Date(2026, 11, 29, 10, 30, 45, 250).getTime();
		const rows = rowsOf(file, `| Language | Template | ${library} | kk-date | Write instead |`);
		expect(rows.length).toBeGreaterThan(5);
		const print = (language, template) => {
			try {
				return String(new kk_date(new Date(time)).config({ locale: language }).format(template));
			} catch (error) {
				return error.message;
			}
		};
		const old = (language, template) => make[library](time).locale(language).format(template);
		expect(rows.map(([language, template]) => [language, template, old(language, template), print(language, template)])).toEqual(
			rows.map((row) => row.slice(0, 4)),
		);
		// (in German and English, what is written instead gives what was printed before)
		const instead = rows.filter(([language, template]) => language !== 'tr' && template !== 'YYYYYY');
		expect(instead.map(([language, , , , template]) => print(language, template))).toEqual(instead.map((row) => row[2]));
	});
});

describe('what throws', () => {
	const messageOf = (call) => {
		try {
			call();
			return null;
		} catch (error) {
			return error.message;
		}
	};
	const TEXT = '2024-08-23';
	const date = () => new kk_date(TEXT);
	// [message, calls], by the sections "What Throws" of the three guides
	const CALLS = [
		['Invalid Date', () => new kk_date('no date'), () => new kk_date(null), () => new kk_date(undefined), () => new kk_date([2024, 7, 23])],
		[
			'Invalid Date',
			() => new kk_date({ year: 2024, month: 7 }),
			() => date().isBefore(null),
			() => date().isSame(undefined),
			() => date().diff(null, 'days'),
		],
		['Invalid Date', () => new kk_date('2026-363'), () => new kk_date('2026363'), () => new kk_date('202612'), () => new kk_date('2024-236')],
		['Invalid format ! DD.MM.YYYY !', () => new kk_date(TEXT, 'DD.MM.YYYY'), () => new kk_date('23.08.2024 and more', 'DD.MM.YYYY')],
		['Invalid format ! YYYY-MM-DD !', () => new kk_date('9999-12-31', 'YYYY-MM-DD'), () => new kk_date('1699-12-31', 'YYYY-MM-DD')],
		['Unsupported Format! ', () => new kk_date('2024-W34', 'YYYY-[W]WW')],
		['Invalid Date', () => new kk_date('2024-08-23 1', 'YYYY-MM-DD E'), () => new kk_date('14:30 AM', 'HH:mm A'), () => new kk_date('2:30', 'h:mm')],
		['Invalid unit for ', () => date().add(1, 'day'), () => date().add(1, 'd'), () => date().startOf('month'), () => date().diff(TEXT)],
		[
			'Invalid unit for ',
			() => date().isBetween(TEXT, TEXT, null),
			() => date().isSame(TEXT, null),
			() => date().isSame(TEXT, 'day'),
			() => date().set({ hour: 9 }),
		],
		[
			'Invalid amount for ',
			() => date().add('1', 'days'),
			() => date().add({ days: 1 }),
			() => kk_date.duration('5', 'days'),
			() => kk_date.duration('PT1H'),
		],
		['template is not right', () => date().format('[Closed]'), () => date().format('')],
		['Invalid timezone: ', () => date().tz('local'), () => date().tz('system'), () => date().tz('UTC+3')],
	];

	test('with the message the guides give', () => {
		const found = CALLS.map(([message, ...calls]) => [message, ...calls.map(messageOf)]);
		expect(found.filter(([message, ...messages]) => messages.some((one) => !one?.startsWith(message)))).toEqual([]);
		// (and what they say is read all the same)
		const read = [['2026-363T00:00'], ['9999-12-31'], ['24-08-23', 'YYYY-MM-DD'], ['10:30:45', 'HH:mm']].map((args) =>
			new kk_date(...args).format('MM-DD HH:mm:ss'),
		);
		expect([read[0], read[1], read[2], read[3].slice(6)]).toEqual(['12-29 00:00:00', '12-31 00:00:00', '08-23 00:00:00', '10:30:45']);
	});
});

test('Luxon: texts for people and for programs', () => {
	// (a row that is added needs a line here)
	expect(rowsOf('MIGRATING-FROM-LUXON.md', '| | Luxon | kk-date |')).toHaveLength(5);
	const ms = Date.UTC(2024, 7, 23, 10, 30, 45, 123);
	const old = DateTime.fromMillis(ms, { zone: NEW_YORK, locale: 'en-US' });
	const now = new kk_date(new Date(ms)).tz(NEW_YORK).config({ locale: 'en' });
	expect([`${old}`, `${now}`]).toEqual(['2024-08-23T06:30:45.123-04:00', new Date(ms).toString()]);
	expect([JSON.stringify(old), JSON.stringify(now)]).toEqual(['"2024-08-23T06:30:45.123-04:00"', '"2024-08-23T10:30:45.123Z"']);
	expect([old.toLocaleString(), now.toLocaleDateString()]).toEqual(['8/23/2024', '8/23/2024']);
	expect(now.toLocaleString()).toBe(new Date(ms).toLocaleString('en', { timeZone: NEW_YORK }));
	const options = { dateStyle: 'long' };
	expect([old.toLocaleString(options, { locale: 'de' }), now.toLocaleString(options, { locale: 'de' }), now.toLocaleString('de', options)]).toEqual([
		'23. August 2024',
		now.toLocaleString(),
		'23. August 2024',
	]);
	expect([old.toBSON(), now.toBSON]).toEqual([new Date(ms), undefined]);
});

// What the guides say in words, because it depends on the day, the language or the machine
describe('the search commands of the guides', () => {
	const textOf = (file) => fs.readFileSync(path.join(__dirname, '..', 'docs', file), 'utf8');
	// (the patterns of grep -E are ones of JavaScript, too)
	const patternsOf = (file) => [...textOf(file).matchAll(/^grep -rnE "(.*)" src/gm)].map(([, source]) => new RegExp(source.replaceAll('\\"', '"')));
	/** The methods and getters of these classes that no command finds. */
	function missed(file, prototypes) {
		const patterns = patternsOf(file);
		const names = new Set();
		for (const prototype of prototypes) {
			for (const [name, { get }] of Object.entries(Object.getOwnPropertyDescriptors(prototype))) {
				if (
					/^[a-z]/i.test(name) &&
					name !== 'constructor' &&
					!patterns.some((pattern) => pattern.test(`date.${name}${get === undefined ? '(' : ''}`))
				) {
					names.add(name);
				}
			}
		}
		return [...names].sort();
	}
	// What is not in them, because it is the same in kk-date
	const SAME = ['clone', 'toJSON', 'valueOf'];
	// or found everywhere (Array.from(), Math.max()), and an error at the first run
	const TOO_MANY = ['from', 'to'];

	test('Moment.js: every method that has another result or no counterpart', () => {
		const old = ['abs', 'dates', 'lang', 'max', 'min', 'zone']; // (deprecated, or of durations)
		const ofErrors = ['creationData', 'eraAbbr', 'eraName', 'eraNarrow', 'eraYear', 'inspect', 'invalidAt', 'parsingFlags'];
		const others = ['as', 'hasAlignedHourOffset', 'isDST', 'isDSTShifted', 'isUtcOffset', 'isoWeeksInISOWeekYear', 'toIsoString', 'weeksInWeekYear'];
		const sameLengths = ['asDays', 'asHours', 'asMilliseconds', 'asMinutes', 'asSeconds', 'asWeeks'];
		const known = [...SAME, ...TOO_MANY, ...old, ...ofErrors, ...others, ...sameLengths].sort();
		expect(missed('MIGRATING-FROM-MOMENT.md', [moment.fn, Object.getPrototypeOf(moment.duration(1))])).toEqual(known);
	});

	test('Day.js: every method that has another result or no counterpart', () => {
		const internal = ['calMilliseconds', 'fromToBase', 'init', 'parse', 'parseFromMilliseconds'];
		const sameLengths = ['as', 'asDays', 'asHours', 'asMilliseconds', 'asMinutes', 'asSeconds', 'asWeeks'];
		const known = [...SAME, 'toISOString', ...internal, ...sameLengths].sort();
		const prototypes = [Object.getPrototypeOf(dayjs()), Object.getPrototypeOf(dayjs.duration(1))];
		expect(missed('MIGRATING-FROM-DAYJS.md', prototypes).filter((name) => !TOO_MANY.includes(name))).toEqual(known);
	});

	test('Luxon: every method and getter that has another result or no counterpart', () => {
		const rare = ['getPossibleOffsets', 'invalidExplanation', 'isOffsetFixed', 'numberingSystem', 'outputCalendar', 'resolvedLocaleOptions'];
		expect(missed('MIGRATING-FROM-LUXON.md', [DateTime.prototype])).toEqual(['valueOf', ...rare].sort());
	});

	test.each([
		['MIGRATING-FROM-MOMENT.md', '| Moment.js | kk-date |'],
		['MIGRATING-FROM-DAYJS.md', '| Day.js | kk-date |'],
		['MIGRATING-FROM-LUXON.md', '| Luxon | kk-date |'],
	])('%s: every call of its table that has to be written in another way', (file, header) => {
		const patterns = patternsOf(file);
		const calls = rowsOf(file, header).filter(([before, after]) => before !== after);
		expect(calls.length).toBeGreaterThan(30);
		expect(calls.map(([before]) => before).filter((before) => !patterns.some((pattern) => pattern.test(before)))).toEqual([]);
	});
});

describe('the codes of languages', () => {
	test.each([
		['sr', 'sr-Latn', 'Latin'],
		['uz', 'uz-Cyrl', 'Cyrillic'],
		['me', 'sr-Latn-ME', 'Latin'],
		['ku', 'ckb', 'Arabic'],
	])('%s of Moment.js and Day.js is %s', (theirs, ours, script) => {
		require(`moment/locale/${theirs}`);
		require(`dayjs/locale/${theirs}`);
		moment.locale('en');
		dayjs.locale('en');
		const inScript = new RegExp(`^[\\p{Script=${script}}\\p{Mark}\u200c -]+$`, 'u');
		for (const date of ['2026-08-24', '2026-01-31']) {
			expect(moment(date).locale(theirs).format('dddd MMMM')).toMatch(inScript);
			expect(dayjs(date).locale(theirs).format('dddd MMMM')).toMatch(inScript);
			expect(new kk_date(date).config({ locale: ours }).format('dddd MMMM')).toMatch(inScript);
			// (their code has another meaning here: one of another script, or none)
			expect(new kk_date(date).config({ locale: theirs }).format('dddd MMMM')).not.toBe(
				new kk_date(date).config({ locale: ours }).format('dddd MMMM'),
			);
		}
	});

	test('one with an underscore, and a list of them', () => {
		require('moment/locale/pt-br');
		moment.locale('en');
		for (const locale of ['pt_BR', ['xx', 'pt-br']]) {
			expect(moment('2026-08-24').locale(locale).format('dddd')).toBe('segunda-feira');
			expect(() => new kk_date('2026-08-24').config({ locale })).toThrow('locale not valid');
		}
	});
});

describe('what the guides say', () => {
	test('the language decides about the start of the week in Moment.js and Day.js, Luxon begins on Monday', () => {
		const start = (library, language) => library('2026-12-31').locale(language).startOf('week').format('YYYY-MM-DD');
		expect([start(moment, 'en'), start(moment, 'tr'), start(dayjs, 'en'), start(dayjs, 'tr')]).toEqual([
			'2026-12-27',
			'2026-12-28',
			'2026-12-27',
			'2026-12-28',
		]);
		const thursday = DateTime.fromISO('2026-12-31', { locale: 'en-US' });
		expect([thursday.startOf('week').toISODate(), thursday.startOf('week', { useLocaleWeeks: true }).toISODate()]).toEqual([
			'2026-12-28',
			'2026-12-27',
		]);
		expect(new kk_date('2026-12-31').config({ locale: 'tr' }).startOf('weeks').format('YYYY-MM-DD')).toBe('2026-12-27');
	});

	test('texts that are a time or a date without a format only for kk-date', () => {
		jest.useFakeTimers({ now: NOW });
		const deprecated = moment.suppressDeprecationWarnings;
		moment.suppressDeprecationWarnings = true;
		for (const [text, expected] of [
			['14:30', new kk_date().format('YYYY-MM-DD 14:30')],
			['29 Aralık 2026', '2026-12-29 00:00'],
		]) {
			expect([moment(text).isValid(), dayjs(text).isValid(), DateTime.fromISO(`${text} `).isValid]).toEqual([false, false, false]);
			expect(new kk_date(text).format('YYYY-MM-DD HH:mm')).toBe(expected);
		}
		moment.suppressDeprecationWarnings = deprecated;
	});

	test('the parts of a duration, and a month in one', () => {
		const ten = kk_date.duration(10, 'days');
		expect([moment.duration(10, 'days').days(), dayjs.duration(10, 'days').days(), ten.days, ten.weeks * 7 + ten.days]).toEqual([10, 10, 3, 10]);
		const text = '2026-02-10T12:00';
		const added = [
			...[moment, dayjs].map((library) => library(text).add(library.duration(1, 'months')).format('YYYY-MM-DD')),
			DateTime.fromISO(text)
				.plus(Duration.fromObject({ months: 1 }))
				.toISODate(),
			...[kk_date, kk_date.immutable].map((Class) => new Class(text).add(kk_date.duration(1, 'months')).format('YYYY-MM-DD')),
		];
		expect(added).toEqual(Array(5).fill('2026-03-10'));
		// its length is another one
		const lengths = [moment.duration(1, 'months'), dayjs.duration(1, 'months'), kk_date.duration(1, 'months')].map((month) => month.asDays());
		expect([...lengths, Duration.fromObject({ months: 1 }).as('days')]).toEqual([30, 365 / 12, 31, 30]);
		// one of 45 days is made of parts in Day.js, a month of 365 / 12 days and the rest
		const later = (library) => library('2026-02-10T12:00').add(library.duration(45, 'days')).format('YYYY-MM-DD');
		expect([later(moment), later(dayjs), new kk_date(text).add(kk_date.duration(45, 'days')).format('YYYY-MM-DD')]).toEqual([
			'2026-03-27',
			'2026-03-25',
			'2026-03-27',
		]);
	});

	test('fromNow(): other words, and no argument', () => {
		jest.useFakeTimers({ now: NOW }); // (24 hours are no day when the clocks change)
		const ago = (ms) => new Date(Date.now() - ms);
		const [hour, day] = [3600000, 86400000];
		const words = (ms) => [moment(ago(ms)).fromNow(), dayjs(ago(ms)).fromNow(), new kk_date(ago(ms)).fromNow()];
		expect(words(hour)).toEqual(['an hour ago', 'an hour ago', '1 hour ago']);
		expect(words(day)).toEqual(['a day ago', 'a day ago', 'yesterday']);
		expect([moment(ago(3 * hour)).fromNow(true), dayjs(ago(3 * hour)).fromNow(true), new kk_date(ago(3 * hour)).fromNow(true)]).toEqual([
			'3 hours',
			'3 hours',
			'3 hours ago',
		]);
		const luxon = (ms) => DateTime.fromJSDate(ago(ms)).toRelative();
		expect([luxon(day), luxon(100 * 60000), new kk_date(ago(100 * 60000)).fromNow()]).toEqual(['1 day ago', '1 hour ago', '2 hours ago']);
	});

	test('toDate() is a copy in Moment.js, getDate() is one of the immutable class', () => {
		const year = (date, native) => {
			native.setFullYear(1999);
			return Number(date.format('YYYY'));
		};
		const [old, now, immutable] = [moment('2026-12-29'), new kk_date('2026-12-29'), new kk_date.immutable('2026-12-29')];
		expect([year(old, old.toDate()), year(now, now.getDate()), year(immutable, immutable.getDate())]).toEqual([2026, 1999, 2026]);
	});

	test('a summer time that stays is one until the end of the year in Moment.js and Luxon', () => {
		const december = '2016-12-15T12:00:00Z'; // (Turkey has kept +03:00 since that summer)
		expect([moment.tz(december, 'Europe/Istanbul').isDST(), DateTime.fromISO(december, { zone: 'Europe/Istanbul' }).isInDST]).toEqual([true, true]);
		expect(new kk_date(december).isDST('Europe/Istanbul')).toBe(false);
	});

	test('the names of timezones, and UTC without a template', () => {
		expect([moment.tz('2024-08-23', 'Europe/Athens').format('z'), new kk_date('2024-08-23').tz('Europe/Athens').format('z')]).toEqual([
			'EEST',
			'GMT+3',
		]);
		const text = '2024-08-23T10:30:00Z';
		expect([moment.utc(text).format(), new kk_date(text).tz('UTC').format()]).toEqual([text, '2024-08-23T10:30:00+00:00']);
		expect(DateTime.fromISO(text).toUTC().toISO()).toBe('2024-08-23T10:30:00.000Z');
	});

	test('a time that occurs twice: Day.js and Luxon ask what applies today', () => {
		const [text, sql] = ['2024-11-03 01:30', '2024-11-03T01:30'];
		const zonesOn = (today) => {
			jest.useFakeTimers({ now: Date.parse(today) });
			try {
				return [
					dayjs.tz(text, NEW_YORK),
					moment.tz(text, NEW_YORK),
					new kk_date(text, { timezone: NEW_YORK }),
					new kk_date(text, { timezone: NEW_YORK, disambiguation: 'later' }),
				].map((date) => date.format('Z'));
			} finally {
				jest.useRealTimers();
			}
		};
		expect(zonesOn('2026-07-01')).toEqual(['-04:00', '-04:00', '-04:00', '-05:00']);
		expect(zonesOn('2026-12-29')).toEqual(['-05:00', '-04:00', '-04:00', '-05:00']);
		const { now } = Settings;
		try {
			const offsets = ['2026-07-01', '2026-12-29'].map((today) => {
				Settings.now = () => Date.parse(today);
				return DateTime.fromISO(sql, { zone: NEW_YORK }).toFormat('ZZ');
			});
			expect(offsets).toEqual(['-04:00', '-05:00']);
		} finally {
			Settings.now = now;
		}
	});

	test('Day.js with a timezone ignores the Z of a text', () => {
		const text = '2026-12-29T10:30:00Z';
		expect(dayjs.tz(text, NEW_YORK).format('HH:mm Z')).toBe('10:30 -05:00');
		expect(new kk_date(text, { timezone: NEW_YORK }).format('HH:mm Z')).toBe('05:30 -05:00');
	});

	test('Luxon: hasSame() asks for the day of each date in its own timezone', () => {
		const [here, there] = [
			DateTime.fromISO('2024-08-23T22:00', { zone: NEW_YORK }),
			DateTime.fromISO('2024-08-24T05:00', { zone: 'Europe/Istanbul' }),
		];
		expect(+here === +there && here.hasSame(there, 'day')).toBe(false);
		const now = new kk_date(here).tz(NEW_YORK);
		expect(now.isSame(there, 'days')).toBe(true);
	});
});
