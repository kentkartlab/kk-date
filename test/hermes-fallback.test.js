const KkDate = require('../index');
const { getTimezoneOffset } = require('../functions');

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
	});

	describe('endOf/startOf with fallback', () => {
		it('endOf months should return correct date for December', () => {
			const result = new KkDate('2025-12-23').endOf('months').format('YYYY-MM-DD');
			expect(result).toBe('2025-12-31');
		});

		it('endOf months should return correct date for February (leap year)', () => {
			const result = new KkDate('2024-02-15').endOf('months').format('YYYY-MM-DD');
			expect(result).toBe('2024-02-29');
		});

		it('endOf months should return correct date for February (non-leap year)', () => {
			const result = new KkDate('2025-02-15').endOf('months').format('YYYY-MM-DD');
			expect(result).toBe('2025-02-28');
		});

		it('startOf months should return correct date', () => {
			const result = new KkDate('2025-12-23').startOf('months').format('YYYY-MM-DD');
			expect(result).toBe('2025-12-01');
		});

		it('endOf years should return correct date', () => {
			const result = new KkDate('2025-06-15').endOf('years').format('YYYY-MM-DD');
			expect(result).toBe('2025-12-31');
		});
	});

	describe('Edge cases', () => {
		it('should handle year boundary correctly', () => {
			const result = new KkDate('2025-12-31').endOf('days').format('YYYY-MM-DD HH:mm:ss');
			expect(result).toBe('2025-12-31 23:59:59');
		});

		it('should handle DST transition dates', () => {
			// March DST transition in US
			const marchDate = new Date('2025-03-09T12:00:00Z');
			const offsetMarch = getTimezoneOffset('America/New_York', marchDate);

			// November DST transition in US
			const novDate = new Date('2025-11-02T12:00:00Z');
			const offsetNov = getTimezoneOffset('America/New_York', novDate);

			// EDT (summer) is UTC-4, EST (winter) is UTC-5
			expect(offsetMarch).toBe(-4 * 60 * 60 * 1000); // EDT
			expect(offsetNov).toBe(-5 * 60 * 60 * 1000); // EST
		});

		it('should handle timezone with global config', () => {
			KkDate.config({ timezone: 'UTC' });
			const result = new KkDate('2025-12-23').endOf('months').format('YYYY-MM-DD');
			expect(result).toBe('2025-12-31');

			// Reset
			KkDate.config({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
		});

		it('should handle multiple sequential operations', () => {
			const date = new KkDate('2025-06-15');
			const result = date.startOf('months').endOf('months').format('YYYY-MM-DD');
			expect(result).toBe('2025-06-30');
		});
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
