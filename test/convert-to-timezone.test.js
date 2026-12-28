const { describe, test, expect, beforeEach, afterEach } = require('@jest/globals');
const kk_date = require('../index');
const { convertToTimezone } = require('../functions');
const { implementations } = require('./helpers/temporal');
const { runInZone } = require('./helpers/run-in-zone');

const HOUR = 3600000;
const USER_TIMEZONE = kk_date.getUserTimezone();
const [, Temporal] = implementations.at(-1);

beforeEach(() => {
	kk_date.setUserTimezone('Europe/Istanbul');
});
afterEach(() => {
	jest.useRealTimers();
	kk_date.setUserTimezone(USER_TIMEZONE);
});

const convert = (wall, source, target) => kk_date.convertToTimezone(`${wall}Z`, target, source).toISOString().slice(0, 16);

// Reference: Temporal, which reads a wall clock in a timezone by itself ('compatible' is its default, too)
const plain = (ms) => Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO('UTC').toPlainDateTime();
const shown = (ms, source, target) =>
	plain(ms).toZonedDateTime(source).withTimeZone(target).toPlainDateTime().toZonedDateTime('UTC').epochMilliseconds;

describe('convertToTimezone(): the UTC fields of the date show the clock of the source, those of the result the clock of the target', () => {
	// expected: Temporal.PlainDateTime.from(…).toZonedDateTime(source).withTimeZone(target).toPlainDateTime()
	test.each([
		['away from clock changes', '2024-07-15T12:00', 'Europe/Istanbul', 'America/New_York', '2024-07-15T05:00'],
		['before New York goes forward at 07:00 UTC', '2024-03-10T01:59', 'America/New_York', 'UTC', '2024-03-10T06:59'],
		['after it', '2024-03-10T03:00', 'America/New_York', 'UTC', '2024-03-10T07:00'],
		['between its change on the clock and the same clock in UTC', '2024-03-10T06:00', 'America/New_York', 'UTC', '2024-03-10T10:00'],
		['New York as the target, before its change', '2024-03-10T15:59', 'Asia/Tokyo', 'America/New_York', '2024-03-10T01:59'],
		['and after it', '2024-03-10T16:00', 'Asia/Tokyo', 'America/New_York', '2024-03-10T03:00'],
		['before Berlin goes forward at 01:00 UTC', '2026-03-29T03:59', 'Europe/Istanbul', 'Europe/Berlin', '2026-03-29T01:59'],
		['after it', '2026-03-29T04:00', 'Europe/Istanbul', 'Europe/Berlin', '2026-03-29T03:00'],
		['before Berlin goes back at 01:00 UTC', '2026-10-25T03:59', 'Europe/Istanbul', 'Europe/Berlin', '2026-10-25T02:59'],
		['after it', '2026-10-25T04:00', 'Europe/Istanbul', 'Europe/Berlin', '2026-10-25T02:00'],
		['a change of 30 minutes', '2026-10-04T08:00', 'Australia/Lord_Howe', 'UTC', '2026-10-03T21:00'],
		['from the day before the one Samoa skipped', '2011-12-29T12:00', 'Pacific/Apia', 'UTC', '2011-12-29T22:00'],
		['from the day after it', '2011-12-31T12:00', 'Pacific/Apia', 'UTC', '2011-12-30T22:00'],
		['to Samoa, over that day', '2011-12-30T10:00', 'UTC', 'Pacific/Apia', '2011-12-31T00:00'],
	])('%s: %s %s -> %s %s', (_when, wall, source, target, expected) => {
		expect(convert(wall, source, target)).toBe(expected);
	});

	test('a clock that occurs twice is the first one, and one that is skipped moves forward by the gap', () => {
		expect(convert('2024-11-03T01:30', 'America/New_York', 'UTC')).toBe('2024-11-03T05:30');
		expect(convert('2024-03-10T02:30', 'America/New_York', 'UTC')).toBe('2024-03-10T07:30');
		// also when nothing has to be converted: the clock of New York never shows 02:30 on this day
		expect(convert('2024-03-10T02:30', 'America/New_York', 'America/New_York')).toBe('2024-03-10T03:30');
		expect(convert('2024-11-03T01:30', 'America/New_York', 'America/New_York')).toBe('2024-11-03T01:30');
		expect(convert('2011-12-30T12:00', 'Pacific/Apia', 'Pacific/Apia')).toBe('2011-12-31T12:00');
	});

	test('without a source it is the user timezone', () => {
		kk_date.setUserTimezone('America/New_York');
		expect(kk_date.convertToTimezone('2024-03-10T04:00:00Z', 'UTC').toISOString()).toBe('2024-03-10T08:00:00.000Z');
		kk_date.setUserTimezone('Asia/Tokyo');
		expect(kk_date.convertToTimezone('2024-03-10T16:00:00Z', 'America/New_York').toISOString()).toBe('2024-03-10T03:00:00.000Z');
	});

	const ZONES = [
		'UTC',
		'Europe/Istanbul',
		'Europe/London',
		'America/New_York',
		'America/Santiago',
		'Africa/Casablanca',
		'Asia/Kolkata',
		'Australia/Lord_Howe',
		'Pacific/Apia',
	];
	const YEARS = [2011, 2024];
	// every change of the offset in these years, from Temporal
	const changes = (timezone) => {
		const list = [];
		for (const year of YEARS) {
			let at = Temporal.Instant.fromEpochMilliseconds(Date.UTC(year, 0, 2)).toZonedDateTimeISO(timezone);
			for (;;) {
				at = at.getTimeZoneTransition('next');
				if (!at || at.epochMilliseconds > Date.UTC(year + 1, 0, 1)) {
					break;
				}
				list.push(at.epochMilliseconds);
			}
		}
		return list;
	};

	test('is what Temporal gives, between all of these timezones, around every change', () => {
		const wrong = [];
		let compared = 0;
		for (const source of ZONES) {
			for (const target of ZONES) {
				for (const change of [...changes(source), ...changes(target)]) {
					for (let hours = -15; hours <= 15; hours += 2.5) {
						const ms = change + hours * HOUR;
						const expected = shown(ms, source, target);
						const actual = kk_date.convertToTimezone(new Date(ms), target, source).getTime();
						compared++;
						if (actual !== expected) {
							wrong.push(`${new Date(ms).toISOString()} ${source} -> ${target}: ${(actual - expected) / HOUR} h off`);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(compared).toBeGreaterThan(4000);
	});

	// The timezone of the system is read from Date, not from Intl
	test('gives the same when one of the two is the timezone of the system', () => {
		const rows = [
			['2024-03-10T04:00', 'America/New_York', 'UTC'],
			['2024-03-10T02:30', 'America/New_York', 'UTC'],
			['2024-11-03T01:30', 'America/New_York', 'UTC'],
			['2024-11-03T04:00', 'America/New_York', 'Asia/Tokyo'],
			['2024-03-10T16:00', 'Asia/Tokyo', 'America/New_York'],
		];
		const body = `return ${JSON.stringify(rows)}.map(([wall, source, target]) => kk_date.convertToTimezone(wall + 'Z', target, source).toISOString().slice(0, 16));`;
		const expected = ['2024-03-10T08:00', '2024-03-10T07:30', '2024-11-03T05:30', '2024-11-03T18:00', '2024-03-10T03:00'];
		expect(runInZone('America/New_York', body)).toEqual(expected);
		expect(runInZone('Europe/Istanbul', body)).toEqual(expected);
	});

	test('a result outside the range of Date is an error, not a Date without a value', () => {
		const last = new Date(8.64e15);
		expect(kk_date.convertToTimezone(last, 'UTC', 'UTC').getTime()).toBe(8.64e15);
		expect(kk_date.convertToTimezone(last, 'America/New_York', 'UTC').getTime()).toBe(8.64e15 - 4 * HOUR);
		expect(() => kk_date.convertToTimezone(last, 'Asia/Tokyo', 'UTC')).toThrow('Failed to convert timezone: Invalid Date');
		expect(() => kk_date.convertToTimezone(last, 'UTC', 'America/New_York')).toThrow('Failed to convert timezone: Invalid Date');
		expect(() => convertToTimezone(new Date(Number.NaN), 'UTC', 'Asia/Tokyo')).toThrow('Failed to convert timezone: Invalid Date');
	});
});

describe('the static timezone functions without a date: now', () => {
	// the last hour before New York and its clocks go forward on 10 March 2024, and the first one after it
	test.each([
		['2024-03-10T06:30:00.000Z', -5, 'EST', false, '2024-03-10T01:30:00.000Z'],
		['2024-03-10T07:30:00.000Z', -4, 'EDT', true, '2024-03-10T03:30:00.000Z'],
	])('%s', (now, hours, abbreviation, isDST, clock) => {
		jest.useFakeTimers({ now: new Date(now) });
		for (const missing of [[], [undefined]]) {
			expect(kk_date.getTimezoneOffset('America/New_York', ...missing)).toBe(hours * HOUR);
			expect(kk_date.isDST('America/New_York', ...missing)).toBe(isDST);
			expect(kk_date.getTimezoneAbbreviation('America/New_York', ...missing)).toBe(abbreviation);
			expect(kk_date.getTimezoneInfo('America/New_York', ...missing)).toEqual({
				timezone: 'America/New_York',
				offset: hours * HOUR,
				isDST,
				abbreviation,
				standardOffset: -5 * HOUR,
				daylightOffset: -4 * HOUR,
			});
		}
		// now is an instant, which every source shows on its own clock: the result does not depend on the source
		for (const source of [undefined, 'UTC', 'America/New_York', 'Asia/Tokyo', 'Pacific/Apia']) {
			expect(kk_date.convertToTimezone(undefined, 'America/New_York', source).toISOString()).toBe(clock);
			expect(convertToTimezone(undefined, 'America/New_York', source).toISOString()).toBe(clock);
		}
	});

	test('convertToTimezone() then still checks the timezones', () => {
		expect(() => kk_date.convertToTimezone(undefined, 'Mars/Olympus')).toThrow('Failed to convert timezone: Invalid timezone: Mars/Olympus');
		expect(() => kk_date.convertToTimezone(undefined, 'UTC', 'Mars/Olympus')).toThrow('Failed to convert timezone: Invalid timezone: Mars/Olympus');
		expect(() => kk_date.convertToTimezone(null, 'UTC', 'UTC')).toThrow('Invalid Date');
	});
});
