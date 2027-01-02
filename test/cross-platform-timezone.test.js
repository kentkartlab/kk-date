const { describe, test, expect, beforeEach, beforeAll, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const constants = require('../constants');
const { countIntlCalls } = require('./helpers/count-intl-calls');

const HOUR = 60 * 60 * 1000;

describe('Cross-Platform Timezone Compatibility Tests', () => {
	beforeAll(() => {
		// Set global timezone to UTC for consistent test results across all systems
		kk_date.config({ timezone: 'UTC' });
	});

	afterAll(() => {
		// Reset to default timezone
		kk_date.config({ timezone: 'Europe/Istanbul' });
	});

	beforeEach(() => {
		// Ensure UTC timezone for each test
		kk_date.config({ timezone: 'UTC' });
	});

	describe('Timezone Abbreviations', () => {
		test.each([
			['America/New_York', '2024-01-15T12:00:00Z', 'EST'],
			['America/New_York', '2024-07-15T12:00:00Z', 'EDT'],
			['Europe/London', '2024-07-15T12:00:00Z', 'GMT+1'],
			['UTC', '2024-07-15T12:00:00Z', 'UTC'],
		])('%s at %s is %s', (timezone, instant, expected) => {
			expect(kk_date.getTimezoneAbbreviation(timezone, new Date(instant))).toBe(expected);
		});

		// The names are data of the engine. The files that came with version 2026f of the IANA database have given London a name of its own, and V8 has no
		// text for it in winter: Node.js 28 prints "GMT+0" (a nightly build of 30 December 2026), as every version with these files will
		test('Europe/London in winter: GMT, and GMT+0 since version 2026f', () => {
			const winter = new Date('2024-01-15T12:00:00Z');
			const known = { '2026f': 'GMT+0' };
			const version = process.versions.tz;
			const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/London', timeZoneName: 'short' }).formatToParts(winter);
			const inEngine = parts.find(({ type }) => type === 'timeZoneName').value;
			// (what later versions will have, nobody knows yet: there, only the name of the engine counts)
			const expected = version <= '2026e' ? 'GMT' : (known[version] ?? inEngine);
			expect([version, kk_date.getTimezoneAbbreviation('Europe/London', winter)]).toEqual([version, expected]);
			expect([version, new kk_date(winter.getTime()).tz('Europe/London').format('z')]).toEqual([version, expected]);
			expect([version, inEngine]).toEqual([version, expected]);
		});
	});

	describe('Timezone Offset Calculation', () => {
		test.each([
			['UTC', 0, 0],
			['Europe/London', 0, 1],
			['Europe/Paris', 1, 2],
			['America/New_York', -5, -4],
			['America/Los_Angeles', -8, -7],
			['Asia/Tokyo', 9, 9],
			['Australia/Sydney', 11, 10],
			['Australia/Lord_Howe', 11, 10.5],
		])('%s: %d h in January, %d h in July', (timezone, january, july) => {
			expect(kk_date.getTimezoneOffset(timezone, new Date('2024-01-15T12:00:00Z'))).toBe(january * HOUR);
			expect(kk_date.getTimezoneOffset(timezone, new Date('2024-07-15T12:00:00Z'))).toBe(july * HOUR);
		});

		test('the offset changes exactly at the transition', () => {
			// New York 2024: spring forward at 07:00Z on March 10, fall back at 06:00Z on November 3
			const offset = (ms) => kk_date.getTimezoneOffset('America/New_York', new Date(ms)) / HOUR;
			const spring = Date.UTC(2024, 2, 10, 7);
			const autumn = Date.UTC(2024, 10, 3, 6);
			expect([offset(spring - 1), offset(spring)]).toEqual([-5, -4]);
			expect([offset(autumn - 1), offset(autumn)]).toEqual([-4, -5]);
		});
	});

	describe('Cross-Platform Timezone Conversion', () => {
		test('should convert between timezones accurately', () => {
			const testCases = [
				{
					input: '2024-07-15T12:00:00Z',
					from: 'UTC',
					to: 'America/New_York',
					expectedOffset: -4 * 60 * 60 * 1000, // EDT
				},
				{
					input: '2024-01-15T12:00:00Z',
					from: 'UTC',
					to: 'America/New_York',
					expectedOffset: -5 * 60 * 60 * 1000, // EST
				},
				{
					input: '2024-07-15T12:00:00Z',
					from: 'UTC',
					to: 'Europe/London',
					expectedOffset: 1 * 60 * 60 * 1000, // BST
				},
			];

			testCases.forEach(({ input, from, to, expectedOffset }) => {
				const date = new Date(input);
				const converted = kk_date.convertToTimezone(date, to, from);

				// Calculate the actual offset
				const actualOffset = converted.getTime() - date.getTime();

				expect(actualOffset).toBe(expectedOffset);
			});
		});

		test('should handle round-trip conversions', () => {
			const originalDate = new Date('2024-07-15T12:00:00Z');
			const timezones = ['America/New_York', 'Europe/London', 'Asia/Tokyo', 'Australia/Sydney'];

			timezones.forEach((timezone) => {
				// Convert to timezone
				const converted = kk_date.convertToTimezone(originalDate, timezone, 'UTC');

				// Convert back to UTC
				const backToUTC = kk_date.convertToTimezone(converted, 'UTC', timezone);

				// Should be the same time
				expect(backToUTC.getTime()).toBe(originalDate.getTime());
			});
		});
	});

	describe('DST Detection Accuracy', () => {
		test('should detect DST correctly for major timezones', () => {
			const summerDate = new Date('2024-07-15T12:00:00Z');
			const winterDate = new Date('2024-01-15T12:00:00Z');

			const timezonesWithDST = [
				'America/New_York',
				'America/Chicago',
				'America/Denver',
				'America/Los_Angeles',
				'Europe/London',
				'Europe/Paris',
				'Europe/Berlin',
			];

			const timezonesWithoutDST = ['UTC', 'Asia/Tokyo', 'Asia/Shanghai', 'Asia/Kolkata'];

			// Test timezones with DST
			timezonesWithDST.forEach((timezone) => {
				const summerDST = kk_date.isDST(timezone, summerDate);
				const winterDST = kk_date.isDST(timezone, winterDate);

				expect(summerDST).toBe(true);
				expect(winterDST).toBe(false);
			});

			// Test timezones without DST
			timezonesWithoutDST.forEach((timezone) => {
				const summerDST = kk_date.isDST(timezone, summerDate);
				const winterDST = kk_date.isDST(timezone, winterDate);

				expect(summerDST).toBe(false);
				expect(winterDST).toBe(false);
			});
		});

		test('should handle DST transition dates', () => {
			// 2024 DST transitions for America/New_York
			const dstStart2024 = new Date('2024-03-10T07:00:00Z'); // 2 AM EST -> 3 AM EDT
			const dstEnd2024 = new Date('2024-11-03T06:00:00Z'); // 2 AM EDT -> 1 AM EST

			// Test DST start
			const beforeDSTStart = kk_date.isDST('America/New_York', new Date(dstStart2024.getTime() - 60000));
			const afterDSTStart = kk_date.isDST('America/New_York', new Date(dstStart2024.getTime() + 60000));

			expect(beforeDSTStart).toBe(false);
			expect(afterDSTStart).toBe(true);

			// Test DST end
			const beforeDSTEnd = kk_date.isDST('America/New_York', new Date(dstEnd2024.getTime() - 60000));
			const afterDSTEnd = kk_date.isDST('America/New_York', new Date(dstEnd2024.getTime() + 60000));

			expect(beforeDSTEnd).toBe(true);
			expect(afterDSTEnd).toBe(false);
		});
	});

	describe('Timezone Information Consistency', () => {
		test('reports both offsets of the year and the one in force', () => {
			const common = { timezone: 'America/New_York', standardOffset: -5 * HOUR, daylightOffset: -4 * HOUR };
			expect(kk_date.getTimezoneInfo('America/New_York', new Date('2024-07-15T12:00:00Z'))).toEqual({
				...common,
				offset: -4 * HOUR,
				isDST: true,
				abbreviation: 'EDT',
			});
			expect(kk_date.getTimezoneInfo('America/New_York', new Date('2024-01-15T12:00:00Z'))).toEqual({
				...common,
				offset: -5 * HOUR,
				isDST: false,
				abbreviation: 'EST',
			});
		});

		test.each([
			['Pacific/Kiritimati', 14],
			['Pacific/Niue', -11],
			['Asia/Kolkata', 5.5],
			['Asia/Kathmandu', 5.75],
		])('%s is UTC%d all year', (timezone, hours) => {
			for (const instant of ['2024-01-15T12:00:00Z', '2024-07-15T12:00:00Z']) {
				expect(kk_date.getTimezoneInfo(timezone, new Date(instant))).toMatchObject({
					timezone,
					offset: hours * HOUR,
					isDST: false,
					standardOffset: hours * HOUR,
					daylightOffset: hours * HOUR,
				});
			}
		});
	});

	describe('Performance and Memory', () => {
		test('a repeated offset lookup is answered from the cache', () => {
			constants.timezone_cache.clear();
			const testDate = new Date('2024-07-15T12:00:00Z');
			const intl = countIntlCalls();
			try {
				expect(kk_date.getTimezoneOffset('America/New_York', testDate)).toBe(-4 * HOUR);
				expect(intl.count()).toBeGreaterThan(0); // the Intl path is really counted
				intl.reset();
				for (let i = 0; i < 100; i++) {
					expect(kk_date.getTimezoneOffset('America/New_York', new Date(testDate.getTime()))).toBe(-4 * HOUR);
				}
				expect(intl.count()).toBe(0);
			} finally {
				intl.restore();
			}
		});

		test('repeating the same lookups does not grow the offset cache', () => {
			const timezones = ['UTC', 'Europe/London', 'America/New_York', 'Asia/Tokyo', 'Europe/Paris', 'America/Los_Angeles', 'Australia/Sydney'];
			const testDate = new Date('2024-07-15T12:00:00Z');
			const round = () => {
				for (const timezone of timezones) {
					kk_date.getTimezoneInfo(timezone, testDate);
					kk_date.isDST(timezone, testDate);
					kk_date.getTimezoneAbbreviation(timezone, testDate);
				}
			};
			const entries = () => {
				let count = 0;
				for (const record of constants.timezone_cache.values()) {
					count += record.blocks.size + record.edges.size;
				}
				return count;
			};
			constants.timezone_cache.clear();
			round();
			round(); // the second lookup of a day may store the verified day
			const settled = entries();
			expect(settled).toBeGreaterThan(0);
			for (let i = 0; i < 200; i++) {
				round();
			}
			expect(entries()).toBe(settled);
		});
	});

	describe('Error Handling', () => {
		test('should handle invalid timezones gracefully', () => {
			const invalidTimezones = ['', 'Invalid/Timezone', 'Not/A/Timezone'];

			invalidTimezones.forEach((timezone) => {
				expect(() => kk_date.checkTimezone(timezone)).toThrow(`Invalid timezone: ${timezone}`);
				expect(() => kk_date.getTimezoneInfo(timezone)).toThrow(`Failed to get timezone info for ${timezone}: Invalid timezone: ${timezone}`);
			});
		});

		test('should handle null and undefined inputs', () => {
			expect(() => kk_date.getTimezoneInfo(null)).toThrow('Invalid timezone: null');
			expect(() => kk_date.getTimezoneInfo(undefined)).toThrow('Invalid timezone: undefined');
		});

		test('should handle invalid dates', () => {
			const invalidDates = [new Date('invalid'), new Date(NaN)];

			invalidDates.forEach((date) => {
				expect(() => kk_date.getTimezoneInfo('UTC', date)).toThrow('Invalid Date');
			});
		});
	});

	describe('Real-World Scenarios', () => {
		test('should handle international flight scenarios', () => {
			// Flight from New York to Tokyo
			const departureTime = new Date('2024-07-15T10:00:00Z'); // 10 AM UTC
			const flightDuration = 14 * 60 * 60 * 1000; // 14 hours

			// Departure time in New York (UTC-4 in July due to DST)
			const nyDeparture = kk_date.convertToTimezone(departureTime, 'America/New_York', 'UTC');

			// Arrival time in Tokyo (UTC+9)
			const arrivalTime = new Date(departureTime.getTime() + flightDuration);
			const tokyoArrival = kk_date.convertToTimezone(arrivalTime, 'Asia/Tokyo', 'UTC');

			// With UTC global timezone, results should be consistent across systems
			// New York departure: 10:00 UTC = 06:00 EDT (UTC-4)
			expect(nyDeparture.getUTCHours()).toBe(6); // 6 AM in New York

			// Tokyo arrival: 24:00 UTC = 09:00 JST (UTC+9) next day
			expect(tokyoArrival.getUTCHours()).toBe(9); // 9 AM in Tokyo
		});

		test('should handle business meeting across timezones', () => {
			// Meeting at 2 PM London time (UTC+1 in July due to BST)
			const londonTime = new Date('2024-07-15T14:00:00Z');
			const londonMeeting = kk_date.convertToTimezone(londonTime, 'Europe/London', 'UTC');

			// Convert to other timezones
			const nyTime = kk_date.convertToTimezone(londonTime, 'America/New_York', 'UTC');
			const tokyoTime = kk_date.convertToTimezone(londonTime, 'Asia/Tokyo', 'UTC');

			// With UTC global timezone, results should be consistent across systems
			// London: 14:00 UTC = 15:00 BST (UTC+1)
			expect(londonMeeting.getUTCHours()).toBe(15); // 3 PM in London

			// New York: 14:00 UTC = 10:00 EDT (UTC-4)
			expect(nyTime.getUTCHours()).toBe(10); // 10 AM in New York

			// Tokyo: 14:00 UTC = 23:00 JST (UTC+9)
			expect(tokyoTime.getUTCHours()).toBe(23); // 11 PM in Tokyo
		});
	});
});
