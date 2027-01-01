const { describe, test, expect, afterEach } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { timezone_cache } = require('../constants');
const { countIntlCalls } = require('./helpers/count-intl-calls');
const { runInZone } = require('./helpers/run-in-zone');

// Shortcuts that change no result: when one of them is lost, everything is only slower and no other test notices. The work is
// counted here (which functions are reached, what is created), not the time.

const YEAR = 366 * 86400000;
const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

afterEach(() => {
	jest.useRealTimers();
	jest.restoreAllMocks();
	jest.dontMock('../src/parse/date-text');
	jest.dontMock('../src/parse/iso');
	jest.dontMock('../src/timezone/wall-clock');
	jest.dontMock('../src/parse/word-order');
	jest.dontMock('../src/locale/names');
});

/**
 * A copy of the library whose module `name` counts how often its functions are called.
 *
 * @param {string} name
 * @returns {{kk_date: Function, called: (functions: string[], run: () => void) => number}}
 */
function loadCounting(name) {
	const calls = {};
	// (the module is loaded with the copy: it has to record what a parse finds where the rest of this copy looks for it)
	jest.doMock(name, () =>
		Object.fromEntries(
			Object.entries(jest.requireActual(name)).map(([key, value]) => {
				if (typeof value !== 'function') {
					return [key, value];
				}
				calls[key] = 0;
				return [
					key,
					(...args) => {
						calls[key]++;
						return value(...args);
					},
				];
			}),
		),
	);
	let kk_date;
	jest.isolateModules(() => {
		kk_date = require('../index');
	});
	const sum = (functions) => functions.reduce((total, key) => total + calls[key], 0);
	return {
		kk_date,
		called: (functions, run) => {
			const before = sum(functions);
			run();
			return sum(functions) - before;
		},
	};
}

describe('ISO texts of the usual lengths', () => {
	const USUAL = [
		'2024-08-23T10:30:00Z',
		'2024-08-23T10:30:00.123Z',
		'2024-08-23T10:30:00',
		'1999-12-31T23:59:59.999Z',
		'2024-08-23T00:00:00.000Z',
		'2000-01-01T00:00:00.001Z',
	];

	test('are read without the parser for all other ISO texts', () => {
		const { kk_date, called } = loadCounting('../src/parse/iso');
		const read = (texts) => called(['parseIso'], () => texts.map((text) => new kk_date(text)));
		expect(read(USUAL)).toBe(0);
		// (the counter works)
		expect(read(['2024-W34-5', '20240823T1030'])).toBe(2);
	});

	test('are read without the parser for all other texts', () => {
		const { kk_date, called } = loadCounting('../src/parse/date-text');
		const read = (texts) => called(['readDateText'], () => texts.map((text) => new kk_date(text)));
		expect(read(USUAL)).toBe(0);
		// (the counter works)
		expect(read(['Fri, 23 Aug 2024 10:30:00 GMT', 'Aug 23, 2024 10:30', '2024/8/23 10:30 +03:00'])).toBeGreaterThanOrEqual(3);
	});
});

test('which day is today is found out once a day, for each change of the timezone', () => {
	const { kk_date, called } = loadCounting('../src/timezone/wall-clock');
	const read = (times) =>
		called(['toWallClock'], () => {
			for (let i = 0; i < times; i++) {
				new kk_date('14:30');
				new kk_date('15 March');
			}
		});
	jest.useFakeTimers({ now: Date.UTC(2026, 5, 15, 12) });
	kk_date.config({ timezone: 'Asia/Tokyo' });
	expect(read(1)).toBe(1);
	expect(read(20)).toBe(0);
	jest.setSystemTime(Date.UTC(2026, 5, 15, 14, 59)); // 23:59 in Tokyo
	expect(read(20)).toBe(0);
	jest.setSystemTime(Date.UTC(2026, 5, 15, 15));
	expect(read(20)).toBe(1);
	expect(new kk_date('14:30').format('YYYY-MM-DD HH:mm')).toBe('2026-06-16 14:30');
	kk_date.config({ timezone: 'America/New_York' });
	expect(read(20)).toBe(1);
	expect(new kk_date('14:30').format('YYYY-MM-DD HH:mm')).toBe('2026-06-15 14:30');
});

// In the timezone of the system, Date itself calculates, and no offset is looked up. (Not in UTC, where nothing has to be
// calculated, nor where the local time of Date has errors: see short-dst-periods.test.js.)
test('calculations in the timezone of the system do not go through its wall clock', () => {
	const counts = runInZone(
		'Europe/Berlin',
		`const at = (days) => new kk_date(Date.UTC(2024, 0, 15, 12) + days * 86400000);
		const work = {
			startOf: () => { for (const unit of ['days', 'weeks', 'months', 'years']) { at(1).startOf(unit); } },
			endOf: () => { for (const unit of ['days', 'weeks', 'months', 'years']) { at(1).endOf(unit); } },
			add: () => { at(1).add(1, 'days'); at(1).add(2, 'weeks'); at(1).add(1, 'months'); at(1).add(-1, 'years'); },
			set: () => { at(1).set('hours', 5); at(1).set('days', 3); at(1).set('months', 5); },
			'startOf elsewhere': () => at(1).tz('Asia/Tokyo').startOf('days'),
			'endOf elsewhere': () => at(1).tz('Asia/Tokyo').endOf('days'),
			'add elsewhere': () => at(1).tz('Asia/Tokyo').add(1, 'days'),
			'set elsewhere': () => at(1).tz('Asia/Tokyo').set('hours', 5),
		};
		return Object.fromEntries(Object.entries(work).map(([name, run]) => { calls = 0; run(); return [name, calls]; }));`,
		undefined,
		`let calls = 0;
		const wallClock = require(${JSON.stringify(require.resolve('../src/timezone/wall-clock'))});
		for (const name of Object.keys(wallClock).filter((name) => /^toWallClock$|Instant$/.test(name))) { // (the conversions)
			const original = wallClock[name];
			wallClock[name] = (...args) => { calls++; return original(...args); };
		}`,
	);
	for (const name of ['startOf', 'endOf', 'add', 'set']) {
		expect([name, counts[name]]).toEqual([name, 0]);
		expect(counts[`${name} elsewhere`]).toBeGreaterThan(0); // (the counter works)
	}
});

test('a template of isValid() is compiled once', () => {
	const kk_date = require('../index');
	const Original = globalThis.RegExp;
	let created = 0;
	const createdBy = (run) => {
		created = 0;
		globalThis.RegExp = new Proxy(Original, {
			construct: (target, args) => {
				created++;
				return new target(...args);
			},
		});
		try {
			run();
		} finally {
			globalThis.RegExp = Original;
		}
		return created;
	};
	const check = (day) => kk_date.isValid(`${day} / 08 / 2024`, 'DD [/] MM [/] YYYY');
	expect(createdBy(() => check('01'))).toBeGreaterThan(0);
	const answers = [];
	expect(
		createdBy(() => {
			for (const day of ['02', '31', '32', 'x', '03']) {
				answers.push(check(day));
			}
		}),
	).toBe(0);
	expect(answers).toEqual([true, true, false, false, true]);
});

// (names that are not a single word of letters. A text with one is compared with twelve templates, and each of them asks for its pattern)
test('the pattern of a name is made once', () => {
	const upperCase = jest.spyOn(String.prototype, 'toUpperCase'); // (asked for every letter)
	const lettersOf = (run) => {
		upperCase.mockClear();
		const answer = run();
		return [answer, upperCase.mock.calls.length];
	};
	const read = (text) => lettersOf(() => new kk_date(text).format('YYYY-MM-DD'));
	const check = (text) => lettersOf(() => kk_date.isValid(text, 'D MMMM YYYY', true));
	const [first, letters] = read('15 tháng 9 1950');
	expect(first).toBe('1950-09-15');
	expect(letters).toBeGreaterThan(0);
	expect(read('16 tháng 9 1951')).toEqual(['1951-09-16', 0]);
	expect(check('17 tháng 9 1952')).toEqual([true, 0]);
	expect(check('31 tháng 9 1952')).toEqual([false, 0]);
});

test('dates and times of digits are checked and read without a regular expression', () => {
	const kk_date = require('../index');
	const timezone = kk_date.getTimezone();
	kk_date.config({ timezone: 'UTC' }); // (the offset of another one can be a text of Intl)
	const texts = {
		'YYYY-MM-DD': '2024-08-23',
		'YYYY-MM-DD HH:mm': '2024-08-23 10:30',
		'YYYY-MM-DD HH:mm:ss': '2024-08-23 10:30:15',
		'YYYY.MM.DD': '2024.08.23',
		'YYYY.MM.DD HH:mm': '2024.08.23 10:30',
		'YYYY.MM.DD HH:mm:ss': '2024.08.23 10:30:15',
		'DD.MM.YYYY': '23.08.2024',
		'DD.MM.YYYY HH:mm': '23.08.2024 10:30',
		'DD.MM.YYYY HH:mm:ss': '23.08.2024 10:30:15',
		'DD-MM-YYYY': '23-08-2024',
		'DD-MM-YYYY HH:mm': '23-08-2024 10:30',
		'DD-MM-YYYY HH:mm:ss': '23-08-2024 10:30:15',
		'HH:mm': '10:30',
		'HH:mm:ss': '10:30:15',
		'HH:mm:ss.SSS': '10:30:15.123',
		YYYYMMDD: '20240823',
		'YYYY-MM': '2024-08',
	};
	const uses = ['exec', 'test'].map((method) => jest.spyOn(RegExp.prototype, method));
	const usesBy = (run) => {
		const count = () => uses[0].mock.calls.length + uses[1].mock.calls.length;
		const before = count();
		run();
		return count() - before;
	};
	const counts = Object.entries(texts).map(([format, text]) => [
		format,
		usesBy(() => kk_date.isValid(text, format)),
		usesBy(() => kk_date.isValid(text, format, true)),
		usesBy(() => new kk_date(text)),
	]);
	const byName = usesBy(() => kk_date.isValid('23 August 2024', 'DD MMMM YYYY'));
	jest.restoreAllMocks(); // (expect() has regular expressions of its own)
	kk_date.config({ timezone });
	expect(counts).toEqual(Object.keys(texts).map((format) => [format, 0, 0, 0]));
	expect(byName).toBeGreaterThan(0); // (the counter works)
});

test('the settings of an instance are looked up by its first format(), and again when they change', () => {
	let kk_date;
	let global_config;
	// (instances with the same settings share what was looked up: here, no test before has formatted one)
	jest.isolateModules(() => {
		kk_date = require('../index');
		({ global_config } = require('../constants'));
	});
	const NAMES = ['locale', 'weekStartDay'];
	const values = Object.fromEntries(NAMES.map((name) => [name, global_config[name]]));
	let reads = 0;
	const readsOf = (run) => {
		reads = 0;
		run();
		return reads;
	};
	for (const name of NAMES) {
		Object.defineProperty(global_config, name, {
			configurable: true,
			enumerable: true,
			get: () => {
				reads++;
				return values[name];
			},
			set: (value) => {
				values[name] = value;
			},
		});
	}
	try {
		const date = new kk_date('2024-08-23 10:30');
		expect(readsOf(() => date.format('YYYY-MM-DD'))).toBeGreaterThan(0);
		// (none of these tokens has anything to do with a language or a week)
		expect(readsOf(() => date.format('YYYY-MM-DD'))).toBe(0);
		expect(readsOf(() => date.format('DD.MM.YYYY HH:mm'))).toBe(0);
		date.config({ weekStartDay: 1 });
		expect(date.format('e')).toBe('4');
		kk_date.config({ locale: 'de' });
		expect(readsOf(() => expect(date.format('dddd')).toBe('Freitag'))).toBeGreaterThan(0);
		expect(readsOf(() => expect(date.format('dddd')).toBe('Freitag'))).toBe(0);
	} finally {
		kk_date.config({ locale: 'en' });
		for (const name of NAMES) {
			Object.defineProperty(global_config, name, { configurable: true, enumerable: true, writable: true, value: values[name] });
		}
	}
});

test('zzz creates one formatter for a timezone and a language', () => {
	const kk_date = require('../index');
	const show = (i, locale) => new kk_date(Date.UTC(2024, 0, 1) + i * 86400000).tz('Antarctica/Casey').config({ locale }).format('zzz');
	kk_date.prepare({ timezones: ['Antarctica/Casey'], locales: ['fr', 'it'] });
	const DateTimeFormat = jest.spyOn(Intl, 'DateTimeFormat');
	const names = new Set();
	names.add(show(0, 'fr'));
	expect(DateTimeFormat).toHaveBeenCalledTimes(1);
	names.add(show(0, 'it'));
	expect(DateTimeFormat).toHaveBeenCalledTimes(2);
	for (let i = 1; i < 60; i++) {
		names.add(show(i, 'fr')).add(show(i, 'it'));
	}
	expect(DateTimeFormat).toHaveBeenCalledTimes(2);
	expect(names.size).toBeGreaterThanOrEqual(2);
});

describe('prepare() knows the offsets from a year ago to a year ahead', () => {
	// The offsets are known in blocks of four days, so on some days those of a day more are, too: four days in a row show it.
	// There is a 29 February between each of them and the same day a year later, or a year earlier.
	test.each([
		['a year ahead', [2027, 5, 10], 1],
		['a year ago', [2028, 5, 10], -1],
	])('%s', (_name, [year, month, day], sign) => {
		const kk_date = require('../index');
		const { timezone_cache } = require('../constants');
		const asked = [];
		const format = jest.spyOn(Intl.DateTimeFormat.prototype, 'format', 'get');
		for (let i = 0; i < 4; i++) {
			const now = Date.UTC(year, month, day + i, 12);
			const other = Date.UTC(year + sign, month, day + i, 12);
			expect(Math.abs(other - now)).toBe(YEAR);
			jest.useFakeTimers({ now });
			timezone_cache.clear();
			kk_date.prepare({ timezones: ['America/New_York'] });
			format.mockClear();
			for (const ms of [other, now]) {
				expect(kk_date.getTimezoneOffset('America/New_York', new Date(ms))).toBe(-4 * 3600000);
			}
			asked.push(format.mock.calls.length);
			jest.useRealTimers();
		}
		expect(asked).toEqual([0, 0, 0, 0]);
		// (without it, Intl is asked)
		timezone_cache.clear();
		format.mockClear();
		kk_date.getTimezoneOffset('America/New_York', new Date(0));
		expect(format.mock.calls.length).toBeGreaterThan(0);
	});
});

test('a text in the cache is parsed and stored once', () => {
	const kk_date = require('../index');
	const nopeRedis = require('../nope-redis');
	try {
		kk_date.caching({ status: true });
		const store = jest.spyOn(nopeRedis, 'setItemSync');
		for (const text of ['23.08.2024 10:30', '2024-08-23 10:30:15', '23 August 2024', '8/23/2024', 'Fri, 23 Aug 2024 10:30:00 GMT']) {
			store.mockClear();
			const expected = new kk_date(text).getTime();
			expect([text, store.mock.calls.length]).toEqual([text, 1]);
			for (let i = 0; i < 5; i++) {
				expect(new kk_date(text).getTime()).toBe(expected);
			}
			expect([text, store.mock.calls.length]).toEqual([text, 1]);
		}
	} finally {
		kk_date.caching({ status: false });
	}
});

test('what format() has noted about settings is only thrown away when there is something', () => {
	const kk_date = require('../index');
	const date = new kk_date('2024-08-23T10:00:00Z');
	const read = (timezone) => {
		kk_date.setTimezone(timezone);
		return new kk_date('2024-08-23 10:00').toISOString();
	};
	read('Asia/Tokyo');
	const fill = jest.spyOn(Float64Array.prototype, 'fill');
	try {
		expect([read('America/New_York'), read('Asia/Tokyo'), read('UTC')]).toEqual([
			'2024-08-23T14:00:00.000Z',
			'2024-08-23T01:00:00.000Z',
			'2024-08-23T10:00:00.000Z',
		]);
		expect(fill).toHaveBeenCalledTimes(0);
		// and then each time: the text belongs to the timezone
		const texts = ['America/New_York', 'Asia/Tokyo', 'America/New_York'].map((timezone) => {
			kk_date.setTimezone(timezone);
			return date.format('HH:mm');
		});
		expect(texts).toEqual(['06:00', '19:00', '06:00']);
		expect(fill).toHaveBeenCalledTimes(2);
	} finally {
		fill.mockRestore();
		kk_date.setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone);
	}
});

test('diff_range() makes no date at all for a range that has only its start', () => {
	const NativeDate = Date;
	let made = 0;
	class CountedDate extends NativeDate {
		constructor(...args) {
			super(...args);
			made++;
		}
	}
	const start = new kk_date('2024-08-23 10:30');
	const counted = (text, unit) => {
		const end = new kk_date(text);
		made = 0;
		globalThis.Date = CountedDate;
		try {
			return [start.diff_range(end, unit).length, made];
		} finally {
			globalThis.Date = NativeDate;
		}
	};
	for (const unit of ['days', 'months', 'hours']) {
		expect([unit, counted('2024-08-20 10:30', unit), counted('2024-08-23 10:45', unit)]).toEqual([unit, [1, 0], [1, 0]]);
	}
	const [length, dates] = counted('2024-08-27 10:30', 'days');
	expect(length).toBe(5);
	expect(dates).toBeGreaterThanOrEqual(4); // (the counter works)
});

// They took nearly twice as long with the parser for all other texts, which splits a text into words, numbers and signs first
test('ISO texts with an offset are read without the parser for all other texts', () => {
	const actual = jest.requireActual('../src/parse/date-text');
	let calls = 0;
	jest.doMock('../src/parse/date-text', () => ({
		...actual,
		readDateText: (...args) => {
			calls++;
			return actual.readDateText(...args);
		},
	}));
	let own;
	jest.isolateModules(() => {
		own = require('../index');
	});
	const texts = [
		'2024-08-23T10:30:00+03:00',
		'2024-08-23T10:30:00-05:00',
		'2024-08-23T10:30:15.123+05:30',
		'2024-08-23T10:30+03:00',
		'1999-12-31T23:59:59.999-03:30',
	];
	const read = texts.map((text) => new own(text).getTime());
	expect(calls).toBe(0);
	expect(read).toEqual(texts.map((text) => Date.parse(text)));
	new own('Fri, 23 Aug 2024 10:30:00 GMT');
	expect(calls).toBeGreaterThan(0); // (the counter works)
});

// Up to 5.2.0 each of these days was compared with the same day of January and June
test('isDST() looks up the offsets of January and June once for all days of a summer', () => {
	const timezone = 'America/New_York';
	const days = Array.from({ length: 62 }, (_, i) => new Date(Date.UTC(2024, 6, 1 + i, 12)));
	const expected = days.map((day) => moment.tz(day, timezone).isDST());
	timezone_cache.clear();
	const calls = countIntlCalls();
	const asked = (run) => {
		calls.reset();
		run();
		return calls.count();
	};
	try {
		// their own offsets, and what the first of them needs
		expect(asked(() => days.map((day) => kk_date.getTimezoneOffset(timezone, day)))).toBeGreaterThan(0);
		expect(asked(() => kk_date.isDST(timezone, days[0]))).toBeGreaterThan(0);
		let actual;
		const others = asked(() => {
			actual = days.map((day) => kk_date.isDST(timezone, day));
		});
		expect(actual).toEqual(expected);
		expect(others).toBe(0);
	} finally {
		calls.restore();
	}
});

// Up to 5.2.0 every one of them made Date objects of the clock of the other timezone, to read or to change their fields
describe('calculations in another timezone than that of the system make no Date but their result', () => {
	const timezone = SYSTEM_TIMEZONE === 'America/Denver' ? 'Europe/Madrid' : 'America/Denver';
	const [START, END] = [Date.UTC(2024, 7, 23, 10, 30), Date.UTC(2026, 1, 3, 17, 45)];

	/** How many Dates a call creates, and what it returns. */
	function created(run) {
		const Original = globalThis.Date;
		let count = 0;
		globalThis.Date = new Proxy(Original, {
			construct: (target, args, self) => {
				count++;
				return Reflect.construct(target, args, self);
			},
		});
		try {
			const value = run();
			return { value, count };
		} finally {
			globalThis.Date = Original;
		}
	}

	test.each([
		['startOf()', 1, (date) => date.startOf('months'), (date) => date.startOf('month')],
		['endOf()', 1, (date) => date.endOf('years'), (date) => date.endOf('year')],
		['add() of days', 1, (date) => date.add(100, 'days'), (date) => date.add(100, 'day')],
		['add() of months', 1, (date) => date.add(7, 'months'), (date) => date.add(7, 'month')],
		['get()', 0, (date) => date.get('hours'), (date) => date.hour()],
		['diff() in months', 0, (date, end) => date.diff(end, 'months', true), (date, end) => end.diff(date, 'month', true)],
		['diff() in years', 0, (date, end) => date.diff(end, 'years', true), (date, end) => end.diff(date, 'year', true)],
	])('%s: %d', (_name, dates, run, runInMoment) => {
		const call = () => {
			const [date, end] = [START, END].map((ms) => new kk_date(ms).tz(timezone));
			return created(() => run(date, end));
		};
		call(); // (Intl is asked for the offsets once)
		const { value, count } = call();
		const expected = runInMoment(...[START, END].map((ms) => moment.tz(ms, timezone)));
		expect(value.valueOf()).toBe(expected.valueOf());
		expect(count).toBe(dates);
		expect(created(() => new Date(0)).count).toBe(1); // (the counter works)
	});
});

// Most texts that are no dates are refused behind everything else, so what is looked at twice there is the time of each
describe('a text that is no date', () => {
	const UUID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
	const refuse = (library, text) => expect(() => new library(text)).toThrow('Invalid Date');
	/** How often a method of a text or a map is called for `text`. */
	const callsOf = (method, library, text, prototype = String.prototype) => {
		const spy = jest.spyOn(prototype, method);
		try {
			new library(text);
		} catch {
			// (it is none)
		}
		const { length } = spy.mock.calls;
		spy.mockRestore();
		return length;
	};

	// (the twelve templates with names of several words were compared with every text, twice)
	test('is only compared with the templates that have as many words', () => {
		const { kk_date, called } = loadCounting('../src/validate/template-fields');
		const comparedWith = (text) => called(['matchesWithKnownNames'], () => refuse(kk_date, text));
		for (const text of [UUID, 'AB-12345', 'Lorem ipsum dolor sit amet, 12', '12 x 30 x 50 x 70 cm']) {
			expect([text, comparedWith(text)]).toEqual([text, 0]);
		}
		expect(comparedWith('abcdef 1234')).toBe(1); // (MMMM YYYY)
		expect(comparedWith('abcdef ghijk 1234')).toBe(0); // (all with three words start with a number)
		// (the counter works: "de febr." is the name of a month in Catalan, and has two words)
		const count = called(['matchesWithKnownNames'], () => expect(new kk_date('15 de febr. 2024').format('YYYY-MM-DD')).toBe('2024-02-15'));
		expect(count).toBeGreaterThan(0);
	});

	test('is brought into its plain form once, not for every group of languages', () => {
		const { kk_date, called } = loadCounting('../src/locale/date-patterns');
		refuse(kk_date, 'klmno Jan pqrst 7'); // (the names of all languages, once)
		for (const text of [UUID, 'abcdef 1234', '15 March Street 7', 'klmno Jan pqrst 12', 'Kartınız 45 gün']) {
			expect([text, called(['plainText'], () => refuse(kk_date, text))]).toEqual([text, 1]);
		}
	});

	test('the common languages with its month are looked for once', () => {
		const { kk_date, called } = loadCounting('../src/locale/names');
		const lookedFor = called(['languagesOfMonths'], () => refuse(kk_date, 'klmno Jan pqrst 12'));
		expect(lookedFor).toBe(2); // (and the rare ones)
	});

	// "Jan" is a month in more than twenty languages, and each of them was asked for a hundred names: a quarter of a millisecond
	test('takes hardly longer when its month is one in many languages', () => {
		const kk_date = require('../index');
		const { languagesOfMonths } = require('../src/locale/names');
		kk_date.config({ timezone: 'UTC', locale: 'tr' });
		const [many, one] = ['Jan', 'Ocak'].map((month) => {
			refuse(kk_date, `klmno ${month} pqrst 7`); // (the names of the languages, once)
			return { languages: languagesOfMonths(month, true).length, searches: callsOf('includes', kk_date, `klmno ${month} pqrst 12`) };
		});
		expect(one.languages).toBe(1);
		expect(many.languages).toBeGreaterThan(15);
		expect(one.searches).toBeGreaterThan(5); // (the counter works)
		expect((many.searches - one.searches) / (many.languages - one.languages)).toBeLessThan(10);
	});

	test('the names are looked for once at each of its places, without a new text for it', () => {
		const kk_date = require('../index');
		const text = `${UUID} ${UUID} ${UUID}`;
		refuse(kk_date, `${text}-7`); // (the names of the languages, once)
		expect(callsOf('slice', kk_date, text)).toBeLessThan(text.length / 4);
		expect(callsOf('slice', kk_date, '23. August 2024, 10:30 (x)')).toBeGreaterThan(0); // (the counter works)
		// (in the tables of the global language, of the common ones and of the rare ones)
		const searches = callsOf('get', kk_date, `${text}-8`, Map.prototype);
		expect(searches).toBeGreaterThan(2 * text.length);
		expect(searches).toBeLessThan(4 * text.length);
	});
});

// "5. Okt. 2024" was looked for in all languages that have "okt.", and then read by a template: 11 times as long as in 5.2.0
test('an English date with its month in front is read once, together with its time', () => {
	const DATES = [
		['January 15, 2024 10:30', 'MMMM D, YYYY H:mm'],
		['May 5 2024 23:59:58', 'MMMM D YYYY H:mm:ss'],
		['Sep. 30, 1999 0:05', 'MMM[.] D, YYYY H:mm'],
		['Feb 29, 2024, 10:30', 'MMM D, YYYY, H:mm'],
	];
	const { kk_date, called } = loadCounting('../src/parse/date-text');
	kk_date.config({ timezone: 'UTC' });
	for (const [text, format] of DATES) {
		const dates = [];
		expect([text, called(['readDateText'], () => dates.push(new kk_date(text)))]).toEqual([text, 1]);
		expect(dates[0].toISOString()).toBe(moment.utc(text, format, true).toISOString());
	}
});

test('a month no language has is looked for once in a date of three words', () => {
	const { kk_date, called } = loadCounting('../src/locale/names');
	const look = (text) => called(['monthOfDate'], () => expect(() => new kk_date(text)).toThrow('Invalid Date'));
	expect(['12 Xyzzy 2024', '05 Quux 1999'].map(look)).toEqual([1, 1]);
});

test('a period behind the day is no reason to try the orders of all languages', () => {
	const { kk_date: own, called } = loadCounting('../src/parse/word-order');
	own.config({ timezone: 'UTC', locale: 'en' });
	const read = (texts) =>
		called(['readWords'], () => {
			for (const text of texts) {
				expect(new own(text).format('D MM YYYY')).toBe('5 10 2024');
			}
		});
	expect(read(['5. Okt. 2024', '5. okt. 2024', '5. Oktober 2024', '5. oktober 2024', '5 Okt. 2024'])).toBe(0);
	expect(read(['5 de octubre de 2024'])).toBeGreaterThan(0); // (the counter works)
});
