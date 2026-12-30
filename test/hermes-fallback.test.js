const moment = require('moment-timezone');
const { getTimezoneOffset } = require('../functions');
const { runInZone } = require('./helpers/run-in-zone');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

describe('Hermes/React Native Fallback - getTimezoneOffset', () => {
	describe('Normal operation (longOffset supported)', () => {
		it('should return correct offset for UTC', () => {
			const date = new Date('2025-01-15T12:00:00Z');
			const offset = getTimezoneOffset('UTC', date);
			expect(offset).toBe(0);
		});

		it('should return correct offset for positive timezone (Europe/Istanbul UTC+3)', () => {
			const date = new Date('2025-01-15T12:00:00Z');
			const offset = getTimezoneOffset('Europe/Istanbul', date);
			expect(offset).toBe(3 * 60 * 60 * 1000);
		});

		it('should return correct offset for negative timezone (America/New_York UTC-5)', () => {
			const date = new Date('2025-01-15T12:00:00Z');
			const offset = getTimezoneOffset('America/New_York', date);
			expect(offset).toBe(-5 * 60 * 60 * 1000);
		});

		it('should return correct offset for half-hour timezone (Asia/Kolkata UTC+5:30)', () => {
			const date = new Date('2025-01-15T12:00:00Z');
			const offset = getTimezoneOffset('Asia/Kolkata', date);
			expect(offset).toBe(5.5 * 60 * 60 * 1000);
		});

		it('should return correct offset for 45-minute timezone (Asia/Kathmandu UTC+5:45)', () => {
			const date = new Date('2025-01-15T12:00:00Z');
			const offset = getTimezoneOffset('Asia/Kathmandu', date);
			expect(offset).toBe((5 * 60 + 45) * 60 * 1000);
		});
	});

	describe('Fallback simulation (longOffset not supported)', () => {
		const { timezone_cache, long_timezone_cache } = require('../constants');
		const originalDateTimeFormat = Intl.DateTimeFormat;
		const HOUR = 60 * 60 * 1000;
		const winter = new Date('2025-01-15T12:00:00Z');

		// Replaces the longOffset formatter only; every other formatter stays the engine's own.
		// Returns the mock, so that a test can prove it was the one that was asked: a formatter cached
		// before the replacement would answer with the real offset and hide the fallback.
		function mockLongOffset(formatToParts) {
			const longOffset = jest.fn(formatToParts);
			// a function, not an arrow: the library calls it with `new`
			Intl.DateTimeFormat = function DateTimeFormat(locale, options) {
				if (options && options.timeZoneName === 'longOffset') {
					return { formatToParts: longOffset };
				}
				return new originalDateTimeFormat(locale, options);
			};
			return longOffset;
		}

		beforeEach(() => {
			timezone_cache.clear();
			long_timezone_cache.clear();
		});

		afterEach(() => {
			Intl.DateTimeFormat = originalDateTimeFormat;
			timezone_cache.clear();
			long_timezone_cache.clear();
		});

		it('should fallback when longOffset returns no timeZoneName part', () => {
			const longOffset = mockLongOffset(() => [
				{ type: 'month', value: '1' },
				{ type: 'literal', value: '/' },
				{ type: 'day', value: '15' },
				{ type: 'literal', value: '/' },
				{ type: 'year', value: '2025' },
			]);
			expect(getTimezoneOffset('Europe/Istanbul', winter)).toBe(3 * HOUR);
			expect(longOffset).toHaveBeenCalled();
		});

		it.each([
			['+', '03', '00', 3],
			['-', '05', '00', -5],
			['+', '05', '45', 5.75],
			['-', '03', '30', -3.5],
		])('should reconstruct offset when longOffset returns split GMT parts: GMT%s%s:%s', (sign, hours, minutes, expected) => {
			// What Hermes returns: "GMT" alone, then the offset in separate parts. The parts do not match
			// the zone on purpose: the result must come from them and not from the date comparison.
			const longOffset = mockLongOffset(() => [
				{ type: 'month', value: '12' },
				{ type: 'literal', value: '/' },
				{ type: 'day', value: '23' },
				{ type: 'literal', value: '/' },
				{ type: 'year', value: '2025' },
				{ type: 'literal', value: ',' },
				{ type: 'literal', value: ' ' },
				{ type: 'timeZoneName', value: 'GMT' },
				{ type: 'literal', value: sign },
				{ type: 'literal', value: hours },
				{ type: 'literal', value: ':' },
				{ type: 'timeZoneName', value: minutes },
			]);
			expect(getTimezoneOffset('Asia/Tokyo', winter)).toBe(expected * HOUR);
			expect(longOffset).toHaveBeenCalled();
		});

		it('should fallback when longOffset throws error', () => {
			const longOffset = mockLongOffset(() => {
				throw new Error('longOffset not supported');
			});
			expect(getTimezoneOffset('America/New_York', winter)).toBe(-5 * HOUR);
			expect(longOffset).toHaveBeenCalled();
		});

		it('should fallback when building the longOffset formatter throws', () => {
			const asked = jest.fn();
			Intl.DateTimeFormat = function DateTimeFormat(locale, options) {
				if (options && options.timeZoneName === 'longOffset') {
					asked();
					throw new RangeError('Value longOffset out of range for Intl.DateTimeFormat options property timeZoneName');
				}
				return new originalDateTimeFormat(locale, options);
			};
			expect(getTimezoneOffset('America/New_York', winter)).toBe(-5 * HOUR);
			expect(asked).toHaveBeenCalled();
		});

		it.each([
			['Asia/Kolkata', '2025-01-15T12:00:00Z', 5.5],
			['Asia/Kathmandu', '2025-01-15T12:00:00Z', 5.75],
			['America/New_York', '2025-07-15T12:00:00Z', -4],
			['Pacific/Kiritimati', '2025-01-15T12:00:00Z', 14],
			['Pacific/Niue', '2025-01-01T05:00:00Z', -11], // still the previous year there
			['Europe/Istanbul', '2025-01-15T21:00:00Z', 3], // local midnight ("24" on h24 engines)
			['America/New_York', '2025-03-09T06:59:59.999Z', -5], // the last millisecond before the transition
			['America/New_York', '2025-03-09T07:00:00.000Z', -4],
		])('date comparison for %s at %s gives %d h', (timezone, instant, expected) => {
			const longOffset = mockLongOffset(() => []);
			expect(getTimezoneOffset(timezone, new Date(instant))).toBe(expected * HOUR);
			expect(longOffset).toHaveBeenCalled();
		});

		it('gives the local mean time for years below 100 and before year 1', () => {
			// tzdata LMT offsets in seconds, in force everywhere before the 1800s
			const seconds = {
				'Europe/Istanbul': 1 * 3600 + 55 * 60 + 52,
				'Asia/Tokyo': 9 * 3600 + 18 * 60 + 59,
				'America/New_York': -(4 * 3600 + 56 * 60 + 2),
			};
			mockLongOffset(() => []);
			for (const zone in seconds) {
				for (const year of [-90, 0, 1, 50, 99, 100, 1500]) {
					const date = new Date(Date.UTC(2000, 5, 15, 12, 30, 45, 250));
					date.setUTCFullYear(year);
					expect(`${zone} ${year}: ${getTimezoneOffset(zone, date) / 1000}`).toBe(`${zone} ${year}: ${seconds[zone]}`);
				}
			}
		});

		// ECMA-402 wants the Gregorian calendar for all dates. Hermes on Android leaves it to ICU, which shows those before
		// 15 October 1582 in the Julian one: 10 days behind it at the end, and 5 or 6 around the year 1000.
		it('is right when Intl shows early dates in the Julian calendar, as on Android', () => {
			const DAY = 24 * HOUR;
			const CHANGE = Date.UTC(1582, 9, 15);
			const daysAhead = (ms) => {
				const date = new Date(ms);
				const year = date.getUTCFullYear() - (date.getUTCMonth() < 2 ? 1 : 0);
				return Math.floor(year / 100) - Math.floor(year / 400) - 2;
			};
			const shown = [];
			Intl.DateTimeFormat = function DateTimeFormat(locale, options) {
				if (options?.timeZoneName === 'longOffset') {
					throw new RangeError('Invalid timeZoneName option');
				}
				const real = new originalDateTimeFormat(locale, options);
				const formatToParts = (date) => {
					shown.push(+date);
					return real.formatToParts(+date < CHANGE ? +date - daysAhead(+date) * DAY : date);
				};
				return { formatToParts, format: (date) => real.format(date), resolvedOptions: () => real.resolvedOptions() };
			};
			for (const [zone, offset] of [
				['Europe/Istanbul', 6952],
				['Pacific/Guam', -51660], // (Guam had the date of Mexico until 1844)
				['America/Juneau', 54139], // (and Alaska that of Russia until 1867)
			]) {
				for (const instant of [
					-8.64e15,
					Date.UTC(-90, 0, 1),
					Date.UTC(1000, 0, 1),
					Date.UTC(1500, 5, 1),
					CHANGE - DAY,
					CHANGE + DAY,
					Date.UTC(1800, 0, 1),
				]) {
					expect(`${zone} ${instant}: ${getTimezoneOffset(zone, new Date(instant)) / 1000}`).toBe(`${zone} ${instant}: ${offset}`);
				}
			}
			expect(shown.length).toBeGreaterThan(0);
		});
	});

	// The same with calculations. Without longOffset, as in older versions of Hermes, and with HermesInternal, which keeps
	// kk-date from using the local time of Date: every offset comes from the fallback, also that of the system timezone.
	describe('calculations with the fallback', () => {
		const originalDateTimeFormat = Intl.DateTimeFormat;
		const F = 'YYYY-MM-DD HH:mm:ss.SSS Z';
		let hermes;
		let refused;

		beforeEach(() => {
			refused = 0;
			globalThis.HermesInternal = {};
			Intl.DateTimeFormat = function DateTimeFormat(locale, options) {
				if (options && options.timeZoneName === 'longOffset') {
					refused++;
					throw new RangeError('Value longOffset out of range for Intl.DateTimeFormat options property timeZoneName');
				}
				return new originalDateTimeFormat(locale, options);
			};
			Intl.DateTimeFormat.prototype = originalDateTimeFormat.prototype;
			jest.isolateModules(() => {
				hermes = require('../index');
			});
		});

		afterEach(() => {
			Intl.DateTimeFormat = originalDateTimeFormat;
			delete globalThis.HermesInternal;
			expect(refused).toBeGreaterThan(0); // the fallback was really needed
		});

		it.each([
			['2025-12-23', 'months', '2025-12-01 00:00:00.000 -05:00', '2025-12-31 23:59:59.999 -05:00'],
			['2024-02-15', 'months', '2024-02-01 00:00:00.000 -05:00', '2024-02-29 23:59:59.999 -05:00'], // leap year
			['2025-02-15', 'months', '2025-02-01 00:00:00.000 -05:00', '2025-02-28 23:59:59.999 -05:00'],
			['2025-06-15', 'years', '2025-01-01 00:00:00.000 -05:00', '2025-12-31 23:59:59.999 -05:00'],
			['2025-12-31', 'days', '2025-12-31 00:00:00.000 -05:00', '2025-12-31 23:59:59.999 -05:00'], // the last day of a year
			['2025-03-09', 'days', '2025-03-09 00:00:00.000 -05:00', '2025-03-09 23:59:59.999 -04:00'], // the clocks go forward
			['2025-11-02', 'days', '2025-11-02 00:00:00.000 -04:00', '2025-11-02 23:59:59.999 -05:00'], // the clocks go back
		])('%s in New York: start and end in %s', (day, unit, start, end) => {
			hermes.config({ timezone: 'America/New_York' });
			expect(new hermes(day).startOf(unit).format(F)).toBe(start);
			expect(new hermes(day).endOf(unit).format(F)).toBe(end);
		});

		it('several operations in a row, across changes of the clocks', () => {
			const date = new hermes('2025-06-15T12:00:00Z').tz('America/New_York');
			expect(date.startOf('months').endOf('months').format(F)).toBe('2025-06-30 23:59:59.999 -04:00');
			expect(date.add(5, 'months').format(F)).toBe('2025-11-30 23:59:59.999 -05:00');
			expect(date.set('months', 2).add(-24, 'hours').format(F)).toBe('2025-03-29 23:59:59.999 -04:00');
		});

		// Where the offsets do not tell it, lists do, by the name of the timezone. The engine is asked for its own name when a list does not have the
		// given one, and without longOffset it has none
		it('daylight saving time and standard time are those of the IANA database', () => {
			let engineName;
			jest.isolateModules(() => {
				({ engineName } = require('../src/timezone/offset'));
			});
			expect(['Europe/ISTANBUL', 'America/New_York'].map(engineName)).toEqual(['europe/istanbul', 'america/new_york']);

			const { zones } = require('./fixtures/iana-periods.json');
			const [expected, actual] = [[], []];
			for (const timezone of ['America/New_York', 'America/Buenos_Aires', 'Europe/Dublin', 'Europe/ISTANBUL', 'Europe/Moscow', 'Asia/Tokyo']) {
				const { types, times } = zones.find(({ names }) => names.toLowerCase().split(' ').includes(timezone.toLowerCase()));
				let from = Date.UTC(1900, 0, 1);
				for (const entry of times.split(' ')) {
					const [seconds, type] = entry.split(':');
					from += Number.parseInt(seconds, 36) * 1000;
					if (from >= Date.UTC(1970, 0, 1)) {
						const start = new Date(from);
						const [offset, standard, isDaylight] = types[type];
						expected.push([timezone, start, isDaylight === 1, offset * 1000, standard * 1000, isDaylight === 1]);
						const info = hermes.getTimezoneInfo(timezone, start);
						actual.push([timezone, start, info.isDST, info.offset, info.standardOffset, hermes.isDST(timezone, start)]);
					}
				}
			}
			expect(actual).toEqual(expected);
			expect(expected.length).toBeGreaterThan(300);
		});
	});

	// (in a process of its own: a machine in UTC has no offset to ask for)
	it('calculations in the timezone of the system, with the fallback', () => {
		const { shown, refused } = runInZone(
			'America/New_York',
			`const F = 'YYYY-MM-DD HH:mm:ss Z';
			const date = () => new kk_date('2024-03-09 10:30:00'); // the day before the clocks go forward
			const shown = [date(), date().add(1, 'days'), date().add(24, 'hours'), date().add(1, 'days').startOf('days'), date().endOf('months')].map((d) => d.format(F));
			return { shown, refused };`,
			undefined,
			`let refused = 0;
			globalThis.HermesInternal = {};
			const Original = Intl.DateTimeFormat;
			Intl.DateTimeFormat = function DateTimeFormat(locale, options) {
				if (options?.timeZoneName === 'longOffset') { refused++; throw new RangeError('Value longOffset out of range'); }
				return new Original(locale, options);
			};
			Intl.DateTimeFormat.prototype = Original.prototype;`,
		);
		expect(shown).toEqual([
			'2024-03-09 10:30:00 -05:00',
			'2024-03-10 10:30:00 -04:00',
			'2024-03-10 11:30:00 -04:00',
			'2024-03-10 00:00:00 -05:00',
			'2024-03-31 23:59:59 -04:00',
		]);
		expect(refused).toBeGreaterThan(0);
	});

	describe('Timezone offset consistency', () => {
		const timezones = [
			{ name: 'UTC', expectedWinter: 0, expectedSummer: 0 },
			{ name: 'Europe/Istanbul', expectedWinter: 3, expectedSummer: 3 },
			{ name: 'Europe/London', expectedWinter: 0, expectedSummer: 1 },
			{ name: 'America/New_York', expectedWinter: -5, expectedSummer: -4 },
			{ name: 'America/Los_Angeles', expectedWinter: -8, expectedSummer: -7 },
			{ name: 'Asia/Tokyo', expectedWinter: 9, expectedSummer: 9 },
			{ name: 'Australia/Sydney', expectedWinter: 11, expectedSummer: 10 },
		];

		const winterDate = new Date('2025-01-15T12:00:00Z');
		const summerDate = new Date('2025-07-15T12:00:00Z');

		for (const tz of timezones) {
			it(`should return correct offset for ${tz.name} in winter`, () => {
				const offset = getTimezoneOffset(tz.name, winterDate);
				const hours = offset / (60 * 60 * 1000);
				expect(hours).toBe(tz.expectedWinter);
			});

			it(`should return correct offset for ${tz.name} in summer`, () => {
				const offset = getTimezoneOffset(tz.name, summerDate);
				const hours = offset / (60 * 60 * 1000);
				expect(hours).toBe(tz.expectedSummer);
			});
		}
	});
});

// Older versions of Hermes. With room for 500 formatters, a list of the time in all 600 names of timezones needed all of them again each day
test('without longOffset, the formatters of all timezones are kept at the same time, too', () => {
	const { DateTimeFormat } = Intl;
	const names = moment.tz.names().filter((name) => {
		try {
			return new DateTimeFormat('en', { timeZone: name }) !== null;
		} catch {
			return false;
		}
	});
	expect(names.length).toBeGreaterThan(560);
	let created = 0;
	Intl.DateTimeFormat = new Proxy(DateTimeFormat, {
		construct: (target, [locale, options]) => {
			if (options?.timeZoneName === 'longOffset') {
				throw new RangeError('Value longOffset out of range for Intl.DateTimeFormat options property timeZoneName');
			}
			created++;
			return new target(locale, options);
		},
	});
	try {
		let own;
		jest.isolateModules(() => {
			own = require('../index');
		});
		const counts = [Date.UTC(2023, 1, 10, 10), Date.UTC(2023, 7, 23, 10)].map((ms) => {
			created = 0;
			const shown = names.map((timezone) => `${timezone} ${new own(ms).tz(timezone).format('HH:mm')}`);
			expect(shown).toEqual(names.map((timezone) => `${timezone} ${moment.tz(ms, timezone).format('HH:mm')}`));
			return created;
		});
		expect(counts[0]).toBeGreaterThanOrEqual(names.length); // (the counter works)
		expect(counts[1]).toBe(0);
	} finally {
		Intl.DateTimeFormat = DateTimeFormat;
	}
});

// A server that takes the timezone of its visitors as it was written, in an engine whose Intl has no "longOffset"
test('without longOffset, a timezone in another spelling needs no formatter of its own', () => {
	const { DateTimeFormat } = Intl;
	let made = 0;
	let refused = 0;
	Intl.DateTimeFormat = new Proxy(DateTimeFormat, {
		construct: (target, args) => {
			if (args[1]?.timeZoneName === 'longOffset') {
				refused++;
				throw new RangeError('Value longOffset out of range for Intl.DateTimeFormat options property timeZoneName');
			}
			made++;
			return new target(...args);
		},
	});
	try {
		let library;
		jest.isolateModules(() => {
			library = require('../index');
		});
		const DAY = 86400000;
		const show = (timezone, ms) => new library(ms).tz(timezone).format('YYYY-MM-DD HH:mm Z');
		// (the clock of the system's own is that of Date)
		const zones = ['Europe/Berlin', 'America/New_York', 'Asia/Kathmandu', 'Asia/Tokyo'].filter((zone) => zone !== SYSTEM_TIMEZONE);
		const rows = zones.flatMap((zone) =>
			[zone, zone.toLowerCase(), zone.toUpperCase()].map((spelling, i) => [zone, spelling, 1724407200000 + i * 100 * DAY]),
		);
		for (const zone of zones) {
			show(zone, 1700000000000);
		}
		expect([refused > 0, made > 0]).toEqual([true, true]); // (the counters work)
		made = 0;
		const shown = rows.map(([, spelling, ms]) => show(spelling, ms));
		expect(made).toBe(0);
		expect(shown).toEqual(rows.map(([zone, , ms]) => moment.tz(ms, zone).format('YYYY-MM-DD HH:mm Z')));
	} finally {
		Intl.DateTimeFormat = DateTimeFormat;
	}
});

// Offsets are only asked for at midnights of UTC. That is the hour 24 of such an engine in the timezones that have no offset
test('an engine that writes midnight as 24 does not make a day of it: London, Accra and Reykjavik', () => {
	const instant = Date.UTC(2024, 0, 15, 10, 20);
	const { DateTimeFormat } = Intl;
	let hours24 = 0;
	Intl.DateTimeFormat = new Proxy(DateTimeFormat, {
		construct(target, [locale, options]) {
			if (options?.timeZoneName === 'longOffset') {
				throw new RangeError('longOffset is not supported');
			}
			const real = new target(locale, options);
			const formatToParts = (date) =>
				real.formatToParts(date).map((part) => {
					const isMidnight = part.type === 'hour' && +part.value % 24 === 0;
					hours24 += isMidnight ? 1 : 0;
					return isMidnight ? { ...part, value: '24' } : part;
				});
			return options?.hour12 === false ? { formatToParts, resolvedOptions: () => real.resolvedOptions() } : real;
		},
	});
	try {
		let own;
		jest.isolateModules(() => {
			own = require('../index');
		});
		for (const zone of ['Europe/London', 'Africa/Accra', 'Atlantic/Reykjavik']) {
			const date = new own(instant).tz(zone);
			expect([zone, date.format('YYYY-MM-DD HH:mm Z')]).toEqual([zone, '2024-01-15 10:20 +00:00']);
			expect([zone, date.add(1, 'days').format('YYYY-MM-DD HH:mm')]).toEqual([zone, '2024-01-16 10:20']);
		}
	} finally {
		Intl.DateTimeFormat = DateTimeFormat;
	}
	expect(hours24).toBeGreaterThan(2);
});
