const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const TEMPLATE = 'YYYY-MM-DD HH:mm';

// A wall-clock time in a zone: naive input is read in the GLOBAL timezone, .tz() only changes the display.
function at(timezone, wallClock) {
	kk_date.setTimezone(timezone);
	return new kk_date(wallClock);
}

function inZone(date, timezone) {
	return new kk_date(date.getTime()).tz(timezone).format(TEMPLATE);
}

// Every expected value below is worked out by hand from the UTC offsets named in the comments.
describe('Real-World Timezone Scenarios', () => {
	beforeEach(() => {
		kk_date.config({ timezone: 'UTC' });
	});

	afterAll(() => {
		kk_date.config({ timezone: SYSTEM_TIMEZONE });
	});

	describe('Malaysia-US Time Differences', () => {
		test('Kuala Lumpur 06:00 is the previous evening in New York (13 h in winter, 12 h in summer)', () => {
			expect(inZone(at('Asia/Kuala_Lumpur', '2024-01-15 06:00:00'), 'America/New_York')).toBe('2024-01-14 17:00');
			expect(inZone(at('Asia/Kuala_Lumpur', '2024-07-15 06:00:00'), 'America/New_York')).toBe('2024-07-14 18:00');
		});

		test('New York 09:00 is the same evening in Kuala Lumpur', () => {
			expect(inZone(at('America/New_York', '2024-01-15 09:00:00'), 'Asia/Kuala_Lumpur')).toBe('2024-01-15 22:00');
			expect(inZone(at('America/New_York', '2024-07-15 09:00:00'), 'Asia/Kuala_Lumpur')).toBe('2024-07-15 21:00');
		});

		test('.tz() keeps the instant and changes only the displayed zone', () => {
			const date = new kk_date('2024-01-15 06:00:00'); // global timezone: UTC
			expect(date.tz('Asia/Kuala_Lumpur').format(TEMPLATE)).toBe('2024-01-15 14:00');
			expect(date.tz('America/New_York').format(TEMPLATE)).toBe('2024-01-15 01:00');
			expect(date.getTime()).toBe(Date.UTC(2024, 0, 15, 6));
		});

		test('should detect DST correctly for Malaysia and US', () => {
			expect(new kk_date('2024-01-15 12:00:00').tz('Asia/Kuala_Lumpur').isDST()).toBe(false);
			expect(new kk_date('2024-07-15 12:00:00').tz('Asia/Kuala_Lumpur').isDST()).toBe(false);
			expect(new kk_date('2024-01-15 12:00:00').tz('America/New_York').isDST()).toBe(false);
			expect(new kk_date('2024-07-15 12:00:00').tz('America/New_York').isDST()).toBe(true);
		});
	});

	describe('International Business Hours', () => {
		test('a 14:00 London meeting in the other offices', () => {
			const meeting = at('Europe/London', '2024-07-15 14:00:00'); // BST, 13:00Z
			expect(meeting.toISOString()).toBe('2024-07-15T13:00:00.000Z');
			expect(inZone(meeting, 'America/New_York')).toBe('2024-07-15 09:00'); // EDT -4
			expect(inZone(meeting, 'Asia/Tokyo')).toBe('2024-07-15 22:00'); // +9
			expect(inZone(meeting, 'Australia/Sydney')).toBe('2024-07-15 23:00'); // AEST +10
			expect(inZone(meeting, 'Asia/Dubai')).toBe('2024-07-15 17:00'); // +4
		});

		test.each([
			['America/Los_Angeles', '2024-07-15 05:00'],
			['America/New_York', '2024-07-15 08:00'],
			['Europe/London', '2024-07-15 13:00'],
			['Asia/Dubai', '2024-07-15 16:00'],
			['Asia/Tokyo', '2024-07-15 21:00'],
			['Australia/Sydney', '2024-07-15 22:00'],
		])('12:00 UTC at the %s office', (timezone, expected) => {
			expect(new kk_date('2024-07-15 12:00:00').tz(timezone).format(TEMPLATE)).toBe(expected);
		});
	});

	describe('DST Transition Scenarios', () => {
		test('New York is on DST from April to October and not in January', () => {
			const isDST = (day) => new kk_date(`${day} 12:00:00`).tz('America/New_York').isDST();
			expect(['2024-01-15', '2024-04-15', '2024-07-15', '2024-10-15', '2024-12-15'].map(isDST)).toEqual([false, true, true, true, false]);
		});

		test('a flight that is in the air while New York changes its clocks', () => {
			// 2024-03-10: New York springs forward at 07:00Z, London is still on GMT
			const departure = at('Europe/London', '2024-03-10 03:00:00');
			expect(inZone(departure, 'America/New_York')).toBe('2024-03-09 22:00'); // EST -5
			const arrival = new kk_date(departure.getTime() + 7 * 60 * 60 * 1000); // 10:00Z
			expect(inZone(arrival, 'America/New_York')).toBe('2024-03-10 06:00'); // EDT -4
		});
	});

	describe('Edge Case Timezones', () => {
		test('Kiritimati (+14) and Niue (-11) are 25 hours apart', () => {
			const kiritimati = at('Pacific/Kiritimati', '2024-07-15 12:00:00');
			expect(kiritimati.toISOString()).toBe('2024-07-14T22:00:00.000Z');
			expect(inZone(kiritimati, 'Pacific/Niue')).toBe('2024-07-14 11:00');
		});

		test('half-hour and quarter-hour offsets', () => {
			expect(inZone(at('Asia/Kolkata', '2024-07-15 12:00:00'), 'UTC')).toBe('2024-07-15 06:30'); // +5:30
			expect(inZone(at('Asia/Kathmandu', '2024-07-15 12:00:00'), 'UTC')).toBe('2024-07-15 06:15'); // +5:45
			expect(inZone(new kk_date('2024-07-15T12:00:00Z'), 'Asia/Kolkata')).toBe('2024-07-15 17:30');
			expect(inZone(new kk_date('2024-07-15T12:00:00Z'), 'Asia/Kathmandu')).toBe('2024-07-15 17:45');
		});
	});

	describe('Date Line Crossing', () => {
		test('Tokyo and Los Angeles', () => {
			expect(inZone(at('Asia/Tokyo', '2024-07-15 23:00:00'), 'America/Los_Angeles')).toBe('2024-07-15 07:00'); // 14:00Z, PDT -7
			expect(inZone(at('America/Los_Angeles', '2024-07-15 17:00:00'), 'Asia/Tokyo')).toBe('2024-07-16 09:00'); // 00:00Z on the 16th
		});

		test('Sydney and Los Angeles, whose DST seasons are opposite', () => {
			expect(inZone(at('Australia/Sydney', '2024-07-15 23:00:00'), 'America/Los_Angeles')).toBe('2024-07-15 06:00'); // +10 / -7
			expect(inZone(at('Australia/Sydney', '2024-01-15 23:00:00'), 'America/Los_Angeles')).toBe('2024-01-15 04:00'); // +11 / -8
		});
	});

	describe('Seasonal Time Changes', () => {
		test.each([
			['America/New_York', '2024-01-15 17:00', '2024-07-15 16:00'],
			['Europe/London', '2024-01-15 12:00', '2024-07-15 11:00'],
			['Europe/Paris', '2024-01-15 11:00', '2024-07-15 10:00'],
			['Asia/Tokyo', '2024-01-15 03:00', '2024-07-15 03:00'],
		])('noon in %s, in UTC, in winter and in summer', (timezone, winter, summer) => {
			expect(inZone(at(timezone, '2024-01-15 12:00:00'), 'UTC')).toBe(winter);
			expect(inZone(at(timezone, '2024-07-15 12:00:00'), 'UTC')).toBe(summer);
		});
	});

	describe('Real-World Application Scenarios', () => {
		test('an order placed in Malaysia and processed in the US the same calendar day', () => {
			const order = at('Asia/Kuala_Lumpur', '2024-07-15 15:00:00'); // 07:00Z
			const processing = at('America/New_York', '2024-07-15 09:00:00'); // 13:00Z
			expect(order.toISOString()).toBe('2024-07-15T07:00:00.000Z');
			expect(processing.toISOString()).toBe('2024-07-15T13:00:00.000Z');
			expect(order.isBefore(processing)).toBe(true);
			expect(order.diff(processing, 'hours')).toBe(6);
		});

		test.each([
			['Asia/Kuala_Lumpur', '2024-07-15 22:00'],
			['America/New_York', '2024-07-15 10:00'],
			['Europe/London', '2024-07-15 15:00'],
			['Australia/Sydney', '2024-07-16 00:00'],
		])('a 14:00 UTC webinar in %s', (timezone, expected) => {
			expect(new kk_date('2024-07-15 14:00:00').tz(timezone).format(TEMPLATE)).toBe(expected);
		});

		test('Istanbul -> London -> New York itinerary', () => {
			const HOUR = 60 * 60 * 1000;
			const departure = at('Europe/Istanbul', '2024-07-15 10:00:00'); // 07:00Z
			const londonArrival = new kk_date(departure.getTime() + 4 * HOUR); // 11:00Z
			const londonDeparture = new kk_date(londonArrival.getTime() + 2 * HOUR); // 13:00Z
			const newYorkArrival = new kk_date(londonDeparture.getTime() + 7 * HOUR); // 20:00Z
			expect(inZone(londonArrival, 'Europe/London')).toBe('2024-07-15 12:00');
			expect(inZone(londonDeparture, 'Europe/London')).toBe('2024-07-15 14:00');
			expect(inZone(newYorkArrival, 'America/New_York')).toBe('2024-07-15 16:00');
		});
	});

	describe('Bulk conversions', () => {
		test('1000 orders keep the fixed July offset of their zone', () => {
			const offsets = { 'Asia/Kuala_Lumpur': 8, 'America/New_York': -4, 'Europe/London': 1, 'Australia/Sydney': 10 };
			const zones = Object.keys(offsets);
			const wrong = [];
			for (let i = 0; i < 1000; i++) {
				const timezone = zones[i % zones.length];
				const instant = Date.UTC(2024, 6, 15 + (i % 15), 10 + (i % 14), i % 60);
				const expected = new Date(instant + offsets[timezone] * 3600000).toISOString().slice(0, 16).replace('T', ' ');
				const actual = new kk_date(instant).tz(timezone).format(TEMPLATE);
				if (actual !== expected) {
					wrong.push(`${timezone} ${new Date(instant).toISOString()}: ${actual}, expected ${expected}`);
				}
			}
			expect(wrong).toEqual([]);
		});
	});
});
