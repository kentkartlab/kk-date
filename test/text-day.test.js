const { describe, test, expect, afterEach } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { runInZone } = require('./helpers/run-in-zone');
const { zonesWithShortPeriods } = require('../src/timezone/system');

const iso = (ms) => new Date(ms).toISOString();

describe('the day of a text with a month name and a time', () => {
	// It must not go through a Date of the system: that one skips days, and V8 can be a day off
	const spelled = (day) => [
		[moment.utc(day).format('D MMMM YYYY [14:30]'), 'YYYY-MM-DD [14:30]'],
		[moment.utc(day).format('dddd, DD MMMM YYYY [14:30:15]'), 'YYYY-MM-DD [14:30]'],
		[`${moment.utc(day).locale('tr').format('D MMMM YYYY')} 02:30 PM`, 'YYYY-MM-DD [14:30]'],
		[`${moment.utc(day).locale('tr').format('D MMMM YYYY')} 14:30 GMT`, 'YYYY-MM-DD [14:30]'],
	];

	test.each([
		['Pacific/Apia', '2011-12-30'],
		['Pacific/Fakaofo', '2011-12-30'],
		['Pacific/Enderbury', '1994-12-31'],
		['Pacific/Kiritimati', '1994-12-31'],
		['Pacific/Kwajalein', '1993-08-21'],
		['Asia/Manila', '1844-12-31'],
	])('%s never had %s, other timezones did', (zone, day) => {
		const rows = spelled(day);
		const expected = rows.map(([, format]) => moment.utc(day).format(format));
		const texts = JSON.stringify(rows.map(([text]) => text));
		const read = (options) => `${texts}.map((text) => new kk_date(text, ${options}).format('YYYY-MM-DD HH:mm'))`;
		expect(
			runInZone(
				zone,
				`const own = [${read("{ timezone: 'UTC' }")}, ${read("{ timezone: 'UTC', strict: true }")}];
				kk_date.setTimezone('UTC');
				return [...own, ${read('{}')}, ${read('{ strict: true }')}];`,
			),
		).toEqual([expected, expected, expected, expected]);
	});

	test.each([...zonesWithShortPeriods])('%s: the days around its short periods, after dates before and behind them', (zone) => {
		const { untils, offsets } = moment.tz.zone(zone);
		const days = [];
		for (let i = 1; i < untils.length - 1; i++) {
			if (
				untils[i] >= Date.UTC(1900, 0) &&
				untils[i] - untils[i - 1] < 19 * 86400000 &&
				(offsets[i] !== offsets[i - 1] || offsets[i] !== offsets[i + 1])
			) {
				for (let day = Math.floor(untils[i - 1] / 86400000) - 2; day <= untils[i] / 86400000 + 2; day++) {
					days.push(day * 86400000);
				}
			}
		}
		expect(days.length).toBeGreaterThan(5);
		const texts = days.map((day) => moment.utc(day).format('D MMMM YYYY [14:30]'));
		// (14:30 exists on each of these days)
		const expected = days.map((day) => iso(moment.tz(moment.utc(day).format('YYYY-MM-DD [14:30]'), zone)));
		const [forwards, backwards] = runInZone(
			zone,
			`const texts = ${JSON.stringify(texts)};
			const around = (text) => { const day = Date.parse(text.slice(0, -6) + ' 00:00 UTC'); new Date(day - 20 * 864e5).getHours(); new Date(day + 20 * 864e5).getHours(); };
			const read = (list) => list.map((text) => { around(text); return new kk_date(text).toISOString(); });
			return [read(texts), read([...texts].reverse()).reverse()];`,
		);
		expect(forwards).toEqual(expected);
		expect(backwards).toEqual(expected);
	});
});

describe('a test that has replaced Date.now() alone', () => {
	// like moment and Luxon, which ask it for the present time
	const NOW = Date.UTC(2020, 0, 2, 12);
	afterEach(() => {
		jest.restoreAllMocks();
	});

	test('has one present time everywhere', () => {
		jest.spyOn(Date, 'now').mockReturnValue(NOW);
		const options = { timezone: 'UTC' };
		expect(new kk_date().getTime()).toBe(NOW);
		expect(new kk_date.immutable().getTime()).toBe(NOW);
		expect(new kk_date('14:30', options).toISOString()).toBe('2020-01-02T14:30:00.000Z');
		expect(new kk_date('5 March', options).toISOString()).toBe('2020-03-05T00:00:00.000Z');
		expect(new kk_date('2020-01-02T11:00:00Z').fromNow()).toBe('1 hour ago');
		expect(new kk_date().fromNow()).toBe(new kk_date(new Date(NOW)).fromNow());
		Date.now.mockReturnValue(NOW + 86400000);
		expect(new kk_date().toISOString()).toBe('2020-01-03T12:00:00.000Z');
	});

	test('also for what applies today in a timezone', () => {
		jest.spyOn(Date, 'now').mockReturnValue(Date.UTC(2020, 6, 2, 12));
		const summer = [
			kk_date.isDST('Europe/Berlin'),
			kk_date.getTimezoneOffset('America/New_York') / 3600000,
			kk_date.getTimezoneAbbreviation('America/New_York'),
		];
		expect(summer).toEqual([true, -4, 'EDT']);
		Date.now.mockReturnValue(NOW);
		const winter = [
			kk_date.isDST('Europe/Berlin'),
			kk_date.getTimezoneInfo('America/New_York').offset / 3600000,
			kk_date.getTimezoneAbbreviation('America/New_York'),
		];
		expect(winter).toEqual([false, -5, 'EST']);
	});
});

// In St. John's, the clocks went from 00:01 back to 23:01 until 2010: who had asked in the minute after midnight kept the new date for the
// hour that was still the old one
test('today is the day of the clock also when a midnight comes twice', () => {
	const timezone = 'America/St_Johns';
	const today = (text) => {
		jest.spyOn(Date, 'now').mockReturnValue(Date.parse(text));
		return new kk_date('12:00', { timezone }).format('YYYY-MM-DD');
	};
	const times = [
		'2010-11-07T02:29:30Z',
		'2010-11-07T02:30:30Z',
		'2010-11-07T02:31:00Z',
		'2010-11-07T02:45:00Z',
		'2010-11-07T03:30:00Z',
		'2010-11-07T02:30:30Z',
	];
	const expected = times.map((text) => moment.tz(text, timezone).format('YYYY-MM-DD'));
	expect(expected).toEqual(['2010-11-06', '2010-11-07', '2010-11-06', '2010-11-06', '2010-11-07', '2010-11-07']);
	expect(times.map(today)).toEqual(expected);
	jest.restoreAllMocks();
});

describe('a test that has replaced the class Date', () => {
	const NOW = Date.UTC(2020, 0, 2, 12);
	const RealDate = Date;
	afterEach(() => {
		globalThis.Date = RealDate;
		jest.restoreAllMocks();
	});
	const present = () => {
		const options = { timezone: 'UTC' };
		return [new kk_date().getTime(), new kk_date('14:30', options).toISOString(), new kk_date(NOW - 3600000).fromNow()];
	};

	// The ways of the time before Jest had fake timers for it; one of them leaves nothing of Date but a function
	test.each([
		[
			'by a class whose constructor has a fixed time',
			() => {
				globalThis.Date = class extends RealDate {
					constructor(...args) {
						if (args.length === 0) {
							super(NOW);
						} else {
							super(...args);
						}
					}
				};
			},
		],
		[
			'by a class with a now() of its own as well',
			() => {
				globalThis.Date = class extends RealDate {
					constructor(...args) {
						if (args.length === 0) {
							super(NOW);
						} else {
							super(...args);
						}
					}
					static now() {
						return NOW;
					}
				};
			},
		],
	])('%s', (_name, replace) => {
		replace();
		expect(present()).toEqual([NOW, '2020-01-02T14:30:00.000Z', '1 hour ago']);
	});

	// setupFiles of Jest run before the modules of a test are loaded: kk-date took the clock of the computer then
	test.each([
		[
			'a class whose constructor has a fixed time',
			() =>
				class extends RealDate {
					constructor(...args) {
						super(...(args.length === 0 ? [NOW] : args));
					}
				},
		],
		[
			'a Proxy',
			() =>
				new Proxy(RealDate, {
					construct: (Target, args) => new Target(...(args.length === 0 ? [NOW] : args)),
				}),
		],
		[
			'a function without now()',
			() => {
				function FixedDate(...args) {
					return new RealDate(...(args.length === 0 ? [NOW] : args));
				}
				FixedDate.UTC = RealDate.UTC;
				FixedDate.prototype = RealDate.prototype;
				return FixedDate;
			},
		],
	])('before kk-date is loaded, by %s', (_name, make) => {
		globalThis.Date = make();
		let library;
		jest.isolateModules(() => {
			library = require('../index');
		});
		const options = { timezone: 'UTC' };
		expect([new library().getTime(), new library('14:30', options).toISOString()]).toEqual([NOW, '2020-01-02T14:30:00.000Z']);
		expect([library.isDST('Europe/Berlin'), library.getTimezoneOffset('America/New_York') / 3600000]).toEqual([false, -5]);
		globalThis.Date = RealDate;
	});

	// (these asked Date.now(), which was a TypeError for a text with a remark, and an error on the console for every text in the cache)
	test('by a function without now(): the names of timezones, prepare() and the cache', () => {
		const log = jest.spyOn(console, 'error').mockImplementation(() => {});
		function FixedDate(...args) {
			return new RealDate(...(args.length === 0 ? [NOW] : args));
		}
		FixedDate.UTC = RealDate.UTC;
		FixedDate.prototype = RealDate.prototype;
		let library;
		jest.isolateModules(() => {
			library = require('../index');
		});
		globalThis.Date = FixedDate;
		library.setTimezone('Europe/London');
		expect(new library('2024-08-23 10:30 (lunch time)').toISOString()).toBe('2024-08-23T09:30:00.000Z');
		expect(() => new library('2024-08-23 10:30 (India Standard Time)')).toThrow('Invalid Date');
		library.caching({ status: true, defaultTtl: 60 });
		for (let i = 0; i < 2; i++) {
			expect(new library('23 August 2024 10:30').toISOString()).toBe('2024-08-23T09:30:00.000Z');
		}
		expect(library.caching_status()).toMatchObject({ status: true, total: 1, totalHits: 1 });
		library.caching({ status: false });
		expect(library.prepare({ timezones: ['Asia/Tokyo'] })).toBe(true);
		expect(log.mock.calls).toEqual([]);
	});

	test("with jest.spyOn(globalThis, 'Date')", () => {
		const fixed = new RealDate(NOW);
		jest.spyOn(globalThis, 'Date').mockImplementation(() => fixed);
		expect(new kk_date().getTime()).toBe(NOW);
	});
});

// Samoa had no 30 December 2011, Kwajalein no 21 August 1993. With such a timezone of the system, the day of a text must not be read back
// from a Date of it: other timezones did have these days. (text-day.test.js has the texts that end with their year)
describe('a day the timezone of the system has skipped, in a text whose date ends with a word', () => {
	test.each([
		['Pacific/Apia', '2011-12-30'],
		['Pacific/Kwajalein', '1993-08-21'],
	])('%s, %s', (zone, day) => {
		const inLanguage = (language, format) => moment.utc(day).locale(language).format(format);
		const texts = [
			inLanguage('en', 'D MMMM YYYY dddd [14:30]'),
			inLanguage('en', 'D MMMM dddd [14:30]'), // (without a year it is the present one)
			inLanguage('en', 'D MMMM [14:30]'),
			inLanguage('tr', 'D MMMM YYYY dddd [14:30]'),
			inLanguage('tr', 'D MMMM [14:30]'),
		];
		const read = (options) => `${JSON.stringify(texts)}.map((text) => new kk_date(text, ${options}).format('YYYY-MM-DD HH:mm'))`;
		const results = runInZone(
			zone,
			`const own = [${read("{ timezone: 'UTC' }")}, ${read("{ timezone: 'UTC', strict: true }")}];
			kk_date.setTimezone('UTC');
			return [...own, ${read('{}')}, ${read('{ strict: true }')}];`,
			Date.parse(`${day}T12:00:00Z`) - 100 * 86400000,
		);
		const expected = texts.map(() => `${day} 14:30`);
		expect(results).toEqual([expected, expected, expected, expected]);
	});
});
