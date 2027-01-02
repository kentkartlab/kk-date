const { describe, test, expect, beforeEach } = require('@jest/globals');
const kk_date = require('../index');
const { timezone_cache } = require('../constants');
const test_date = '2024-08-19';
const test_time = '23:50:59';

const originalTimezone = 'UTC';
const HOUR = 60 * 60 * 1000;

kk_date.config({ timezone: originalTimezone });

describe('KkDate Enhanced Timezone Tests', () => {
	beforeEach(() => {
		// Reset timezone to UTC after each test for consistent results
		kk_date.config({ timezone: originalTimezone });
	});

	describe('Basic Timezone Operations', () => {
		test('should correctly set global timezone', () => {
			const date = new kk_date(`${test_date} ${test_time}`);
			expect(date.format('HH:mm')).toBe('23:50');
		});

		test('should handle invalid timezone gracefully', () => {
			expect(() => {
				kk_date.config({ timezone: 'Invalid/Timezone' });
			}).toThrow('Invalid timezone: Invalid/Timezone');

			expect(() => {
				new kk_date(`${test_date} ${test_time}`).tz('Invalid/Timezone');
			}).toThrow('Invalid timezone: Invalid/Timezone');
		});

		test('should affect all new KkDate instances', () => {
			kk_date.config({ timezone: 'Europe/London' }); // BST in August: 23:50:59 is 22:50:59Z
			expect(new kk_date(`${test_date} ${test_time}`).toISOString()).toBe('2024-08-19T22:50:59.000Z');
			kk_date.config({ timezone: 'Asia/Tokyo' });
			expect(new kk_date(`${test_date} ${test_time}`).toISOString()).toBe('2024-08-19T14:50:59.000Z');
		});

		test('should maintain timezone across operations', () => {
			kk_date.config({ timezone: 'Europe/London' });
			const date = new kk_date(`${test_date} ${test_time}`);
			const newDate = date.add(1, 'hours');

			expect(newDate.format('HH:mm')).toBe('00:50');
		});
	});

	describe('DST (Daylight Saving Time) Detection', () => {
		test('should detect DST in summer for America/New_York', () => {
			const summerDate = new kk_date('2024-07-15 12:00:00');
			const isDST = summerDate.tz('America/New_York').isDST();
			expect(isDST).toBe(true);
		});

		test('should detect non-DST in winter for America/New_York', () => {
			const winterDate = new kk_date('2024-01-15 12:00:00');
			const isDST = winterDate.tz('America/New_York').isDST();
			expect(isDST).toBe(false);
		});

		test('should detect DST transition dates correctly', () => {
			// Test DST detection for known dates
			const winterDate = new kk_date('2024-01-15 12:00:00').tz('America/New_York').isDST();
			const summerDate = new kk_date('2024-07-15 12:00:00').tz('America/New_York').isDST();

			expect(winterDate).toBe(false);
			expect(summerDate).toBe(true);
		});

		test('should handle DST end correctly', () => {
			// Test DST detection for different seasons
			const springDate = new kk_date('2024-04-15 12:00:00').tz('America/New_York').isDST();
			const fallDate = new kk_date('2024-10-15 12:00:00').tz('America/New_York').isDST();

			expect(springDate).toBe(true);
			expect(fallDate).toBe(true);
		});

		test('should handle timezones without DST', () => {
			const date = new kk_date('2024-07-15 12:00:00');
			const isDST = date.tz('Asia/Tokyo').isDST();
			expect(isDST).toBe(false);
		});
	});

	describe('Timezone Information', () => {
		test('should get complete timezone information', () => {
			expect(new kk_date('2024-07-15 12:00:00').tz('America/New_York').getTimezoneInfo()).toEqual({
				timezone: 'America/New_York',
				offset: -4 * HOUR,
				isDST: true,
				abbreviation: 'EDT',
				standardOffset: -5 * HOUR,
				daylightOffset: -4 * HOUR,
			});
		});

		test('should get timezone abbreviation', () => {
			const date = new kk_date('2024-07-15 12:00:00');
			const abbreviation = date.tz('America/New_York').getTimezoneAbbreviation();

			expect(abbreviation).toBe('EDT'); // Eastern Daylight Time
		});

		test('should get standard time abbreviation', () => {
			const date = new kk_date('2024-01-15 12:00:00');
			const abbreviation = date.tz('America/New_York').getTimezoneAbbreviation();

			expect(abbreviation).toBe('EST'); // Eastern Standard Time
		});
	});

	describe('Cross-Platform Compatibility', () => {
		// 2024-07-15 12:00 UTC; offsets in hours
		test.each([
			['UTC', 0, '2024-07-15 12:00'],
			['Europe/London', 1, '2024-07-15 13:00'],
			['Europe/Paris', 2, '2024-07-15 14:00'],
			['Europe/Istanbul', 3, '2024-07-15 15:00'],
			['America/New_York', -4, '2024-07-15 08:00'],
			['America/Los_Angeles', -7, '2024-07-15 05:00'],
			['Asia/Tokyo', 9, '2024-07-15 21:00'],
			['Australia/Sydney', 10, '2024-07-15 22:00'],
			['Pacific/Kiritimati', 14, '2024-07-16 02:00'],
			['Pacific/Niue', -11, '2024-07-15 01:00'],
			['Asia/Kolkata', 5.5, '2024-07-15 17:30'],
			['Asia/Kathmandu', 5.75, '2024-07-15 17:45'],
		])('%s', (timezone, hours, expected) => {
			const converted = new kk_date('2024-07-15 12:00:00').tz(timezone);
			expect(converted.format('YYYY-MM-DD HH:mm')).toBe(expected);
			expect(converted.getTimezoneInfo()).toMatchObject({ timezone, offset: hours * HOUR });
		});
	});

	describe('Timezone Conversion Accuracy', () => {
		test('should convert between timezones accurately', () => {
			// .tz() works in place: read each display before converting again
			const date = new kk_date('2024-07-15 12:00:00');
			expect(date.tz('America/Los_Angeles').format('YYYY-MM-DD HH:mm:ss')).toBe('2024-07-15 05:00:00');
			expect(date.tz('Europe/Istanbul').format('YYYY-MM-DD HH:mm:ss')).toBe('2024-07-15 15:00:00');
			expect(date.tz('UTC').format('YYYY-MM-DD HH:mm:ss')).toBe('2024-07-15 12:00:00');
			expect(date.getTime()).toBe(Date.UTC(2024, 6, 15, 12));
		});
	});

	describe('Global Timezone Functions', () => {
		test('should check timezone validity', () => {
			expect(kk_date.checkTimezone('Europe/London')).toBe(true);
			expect(() => kk_date.checkTimezone('Invalid/Timezone')).toThrow('Invalid timezone: Invalid/Timezone');
		});

		test('should convert dates between timezones globally', () => {
			const date = new Date('2024-07-15T12:00:00Z');
			const converted = kk_date.convertToTimezone(date, 'America/New_York', 'UTC');

			// the returned Date is moved by the difference of the offsets (EDT is UTC-4)
			expect(converted.toISOString()).toBe('2024-07-15T08:00:00.000Z');
			expect(date.toISOString()).toBe('2024-07-15T12:00:00.000Z');
		});

		test('should get timezone info globally', () => {
			expect(kk_date.getTimezoneInfo('Australia/Sydney', new Date('2024-01-15T12:00:00Z'))).toEqual({
				timezone: 'Australia/Sydney',
				offset: 11 * HOUR,
				isDST: true,
				abbreviation: 'GMT+11',
				standardOffset: 10 * HOUR,
				daylightOffset: 11 * HOUR,
			});
		});

		test('should check DST globally', () => {
			const summerDate = new Date('2024-07-15T12:00:00Z');
			const winterDate = new Date('2024-01-15T12:00:00Z');

			const summerDST = kk_date.isDST('America/New_York', summerDate);
			const winterDST = kk_date.isDST('America/New_York', winterDate);

			expect(summerDST).toBe(true);
			expect(winterDST).toBe(false);
		});
	});

	describe('Complex Timezone Operations', () => {
		test('should handle timezone with complex operations', () => {
			const testCases = [
				{
					input: '2024-01-01 23:59:59',
					timezone: 'America/New_York',
					operations: [
						{ type: 'add', value: 1, unit: 'seconds' },
						{ type: 'add', value: 1, unit: 'minutes' },
					],
					expected: '2024-01-02 00:01:00',
				},
				{
					input: '2024-12-31 23:59:59',
					timezone: 'Asia/Tokyo',
					operations: [
						{ type: 'add', value: 1, unit: 'seconds' },
						{ type: 'add', value: 1, unit: 'minutes' },
					],
					expected: '2025-01-01 00:01:00',
				},
			];

			for (const { input, timezone, operations, expected } of testCases) {
				kk_date.config({ timezone: timezone });
				const date = new kk_date(input);
				for (const { value, unit } of operations) {
					date.add(value, unit);
				}
				expect(date.format('YYYY-MM-DD HH:mm:ss')).toBe(expected);
			}
			kk_date.config({ timezone: originalTimezone });
		});

		test('should handle year transitions with timezone', () => {
			const newYear = new kk_date('2024-12-31 23:59:59').add(1, 'seconds'); // 2025-01-01T00:00:00Z
			expect(newYear.format('YYYY-MM-DD HH:mm:ss')).toBe('2025-01-01 00:00:00');
			expect(newYear.tz('America/New_York').format('YYYY-MM-DD HH:mm:ss')).toBe('2024-12-31 19:00:00');
		});

		test('should handle month transitions with timezone', () => {
			const nextMonth = new kk_date('2024-01-31 23:59:59').add(1, 'seconds'); // 2024-02-01T00:00:00Z
			expect(nextMonth.tz('Europe/Paris').format('YYYY-MM-DD HH:mm:ss')).toBe('2024-02-01 01:00:00');
			expect(nextMonth.tz('America/Los_Angeles').format('YYYY-MM-DD HH:mm:ss')).toBe('2024-01-31 16:00:00');
		});
	});

	describe('Error Handling and Edge Cases', () => {
		test('a null timezone means the timezone of the instance', () => {
			const date = new kk_date('2024-07-15 12:00:00').tz('America/New_York');

			expect(date.getTimezoneInfo(null)).toMatchObject({ timezone: 'America/New_York', offset: -4 * HOUR });
			expect(date.isDST(null)).toBe(true);
			expect(date.getTimezoneAbbreviation(null)).toBe('EDT');
		});

		test('should handle empty string timezone', () => {
			expect(() => kk_date.checkTimezone('')).toThrow('Invalid timezone: ');
		});

		// (ECMA-402 calls it an "offset time zone identifier"; every engine that is supported here knows it)
		test('an offset is a timezone, too', () => {
			kk_date.setTimezone('+05:45');
			expect(kk_date.getTimezone()).toBe('+05:45');
			const date = new kk_date('2024-07-15 12:00:00');
			expect(date.toISOString()).toBe('2024-07-15T06:15:00.000Z');
			expect(date.format('YYYY-MM-DD HH:mm Z')).toBe('2024-07-15 12:00 +05:45');
			expect(new kk_date('2024-07-15 12:00:00', { timezone: '-03:30' }).toISOString()).toBe('2024-07-15T15:30:00.000Z');
			expect(date.tz('-03:30').startOf('days').add(1, 'months').format()).toBe('2024-08-15T00:00:00-03:30');
			expect(date.getTimezoneInfo()).toEqual({
				timezone: '-03:30',
				offset: -3.5 * HOUR,
				isDST: false,
				abbreviation: 'GMT-3:30',
				standardOffset: -3.5 * HOUR,
				daylightOffset: -3.5 * HOUR,
			});
			for (const unknown of ['+3', '+24:00', 'UTC+3', '03:00']) {
				expect(() => kk_date.setTimezone(unknown)).toThrow(`Invalid timezone: ${unknown}`);
			}
			expect(kk_date.getTimezone()).toBe('+05:45');
		});

		test('dates before standard time use the local mean time of the zone', () => {
			// Istanbul was on +01:56:56 until 1910
			expect(new kk_date('1900-01-01 12:00:00').tz('Europe/Istanbul').getTimezoneInfo().offset).toBe((1 * 3600 + 56 * 60 + 56) * 1000);
			expect(new kk_date('1900-01-01 12:00:00').tz('Europe/London').getTimezoneInfo()).toMatchObject({ offset: 0, isDST: false });
		});

		test('far future dates keep the current DST rule', () => {
			expect(new kk_date('2100-12-31 12:00:00').tz('America/New_York').getTimezoneInfo()).toMatchObject({ offset: -5 * HOUR, isDST: false });
			expect(new kk_date('2100-07-01 12:00:00').tz('America/New_York').getTimezoneInfo()).toMatchObject({ offset: -4 * HOUR, isDST: true });
		});
	});

	describe('Performance and Caching', () => {
		test('repeated calls build no new Intl formatter', () => {
			const date = new kk_date('2024-07-15 12:00:00').tz('Pacific/Chatham');
			timezone_cache.clear();
			const first = date.getTimezoneInfo();
			const DateTimeFormat = jest.spyOn(Intl, 'DateTimeFormat');
			try {
				for (let i = 0; i < 50; i++) {
					expect(date.getTimezoneInfo()).toEqual(first);
				}
				expect(DateTimeFormat).not.toHaveBeenCalled();
				// a zone that was not used before does need one, so the spy is really in the path
				expect(new kk_date('2024-07-15 12:00:00').tz('Antarctica/Troll').getTimezoneInfo().offset).toBe(2 * HOUR);
				expect(DateTimeFormat).toHaveBeenCalled();
			} finally {
				DateTimeFormat.mockRestore();
			}
			expect(first.offset).toBe(12.75 * HOUR);
		});
	});
});
