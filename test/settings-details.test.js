const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { implementations } = require('./helpers/temporal');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const USER_TIMEZONE = kk_date.getUserTimezone();
const [, Temporal] = implementations.at(-1);

function reset() {
	kk_date.config({ timezone: 'UTC', locale: 'en', weekStartDay: 0 });
	kk_date.setUserTimezone(USER_TIMEZONE);
}
beforeEach(reset);
afterAll(() => {
	reset();
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
});

describe('null and undefined count as not given', () => {
	const TEMPLATE = 'dddd HH:mm Z e';
	const show = (date) => date.format(TEMPLATE);

	test.each([null, undefined])('in kk_date.config(): %p', (nothing) => {
		kk_date.config({ timezone: 'Asia/Tokyo', locale: 'tr', weekStartDay: 1 });
		const existing = new kk_date('2024-08-23 10:00');
		expect(show(existing)).toBe('Cuma 10:00 +09:00 4');
		for (const options of [
			{ timezone: nothing },
			{ locale: nothing },
			{ weekStartDay: nothing },
			{ timezone: nothing, locale: nothing, weekStartDay: nothing },
		]) {
			expect(kk_date.config(options)).toBe(true);
			expect(kk_date.getTimezone()).toBe('Asia/Tokyo');
			expect(show(existing)).toBe('Cuma 10:00 +09:00 4');
			expect(show(new kk_date('2024-08-23 10:00'))).toBe('Cuma 10:00 +09:00 4');
			expect(new kk_date('2024-08-23 10:00').toLocaleDateString({ weekday: 'long' })).toBe('Cuma');
		}
		// what is given next to it is applied
		kk_date.config({ timezone: 'America/New_York', locale: nothing });
		expect(show(new kk_date('2024-08-23 10:00'))).toBe('Cuma 10:00 -04:00 4');
		kk_date.config({ timezone: nothing, locale: 'de' });
		expect(show(new kk_date('2024-08-23 10:00'))).toBe('Freitag 10:00 -04:00 4');
	});

	test.each([null, undefined])('in config() of an instance: %p', (nothing) => {
		const date = new kk_date('2024-08-23 10:00').config({ timezone: 'Asia/Tokyo', locale: 'tr', weekStartDay: 1 });
		for (const options of [{ timezone: nothing }, { locale: nothing }, { weekStartDay: nothing }]) {
			expect(date.config(options)).toBe(date);
			expect(show(date)).toBe('Cuma 19:00 +09:00 4');
		}
	});
});

test('new kk_date(date) takes the date only, clone() also the settings', () => {
	const original = new kk_date('2024-08-23T22:00:00Z').tz('Asia/Tokyo').config({ locale: 'tr', weekStartDay: 1 });
	const TEMPLATE = 'YYYY-MM-DD HH:mm Z dddd e';
	expect(original.format(TEMPLATE)).toBe('2024-08-24 07:00 +09:00 Cumartesi 5');
	const copy = new kk_date(original);
	expect(copy.format(TEMPLATE)).toBe('2024-08-23 22:00 +00:00 Friday 5');
	expect(copy.getTime()).toBe(original.getTime());
	expect(copy.add(1, 'days').startOf('days').toISOString()).toBe('2024-08-24T00:00:00.000Z'); // (it calculates in UTC, too)
	expect(original.clone().format(TEMPLATE)).toBe('2024-08-24 07:00 +09:00 Cumartesi 5');
	// it is a date of its own
	expect(original.toISOString()).toBe('2024-08-23T22:00:00.000Z');
	copy.getDate().setTime(0);
	expect(original.toISOString()).toBe('2024-08-23T22:00:00.000Z');
});

describe('the user timezone', () => {
	const NOON = Date.UTC(2024, 0, 15, 12);

	test('is the source of convertToTimezone() when none is given', () => {
		for (const source of ['Asia/Tokyo', 'America/New_York', 'Asia/Kathmandu']) {
			kk_date.setUserTimezone(source);
			for (const target of ['UTC', 'Europe/Istanbul', 'Pacific/Kiritimati']) {
				// a clock at `source` shows the UTC fields of the date: what does one at `target` show?
				const wall = Temporal.PlainDateTime.from(new Date(NOON).toISOString().slice(0, 19));
				const shown = wall.toZonedDateTime(source).withTimeZone(target).toPlainDateTime().toString();
				const converted = kk_date.convertToTimezone(new Date(NOON), target);
				expect(converted).toBeInstanceOf(Date);
				expect(`${source} ${target} ${converted.toISOString().slice(0, 19)}`).toBe(`${source} ${target} ${shown}`);
				expect(kk_date.convertToTimezone(new Date(NOON), target, source).getTime()).toBe(converted.getTime());
			}
		}
	});

	test('and nothing else: not the timezone texts are read in, nor the one dates are shown in', () => {
		kk_date.setUserTimezone('Asia/Tokyo');
		expect(kk_date.getTimezone()).toBe('UTC');
		expect(new kk_date('2024-08-23 10:00').toISOString()).toBe('2024-08-23T10:00:00.000Z');
		// nor is it the global one that converts
		kk_date.setTimezone('America/New_York');
		expect(kk_date.getUserTimezone()).toBe('Asia/Tokyo');
		expect(kk_date.convertToTimezone(new Date(NOON), 'UTC').toISOString()).toBe('2024-01-15T03:00:00.000Z');
	});
});

describe('errors about a timezone say which function failed', () => {
	test('getTimezoneInfo()', () => {
		const error = new Error('Failed to get timezone info for Mars/Olympus: Invalid timezone: Mars/Olympus');
		expect(() => kk_date.getTimezoneInfo('Mars/Olympus')).toThrow(error);
		expect(() => kk_date.getTimezoneInfo('Mars/Olympus', '2024-08-23')).toThrow(error);
		expect(() => new kk_date('2024-08-23').getTimezoneInfo('Mars/Olympus')).toThrow(error);
	});

	test('convertToTimezone()', () => {
		const error = new Error('Failed to convert timezone: Invalid timezone: Mars/Olympus');
		expect(() => kk_date.convertToTimezone('2024-08-23', 'Mars/Olympus', 'UTC')).toThrow(error);
		expect(() => kk_date.convertToTimezone('2024-08-23', 'UTC', 'Mars/Olympus')).toThrow(error);
	});

	test('the others only name it', () => {
		const error = new Error('Invalid timezone: Mars/Olympus');
		expect(() => kk_date.checkTimezone('Mars/Olympus')).toThrow(error);
		expect(() => kk_date.setTimezone('Mars/Olympus')).toThrow(error);
		expect(() => kk_date.getTimezoneOffset('Mars/Olympus')).toThrow(error);
		expect(() => new kk_date('2024-08-23').tz('Mars/Olympus')).toThrow(error);
	});
});

test('standardOffset and daylightOffset are those of the year, also where 1 January and 1 July have the same', () => {
	// Egypt and Morocco put the clocks back for Ramadan, which began at the end of June in 2014
	const offset = (zone, date) => moment.tz(date, zone).utcOffset() * 60000;
	for (const [zone, year, july, august] of [
		['Africa/Cairo', 2014, 2, 3],
		['Africa/Casablanca', 2014, 0, 1],
		['Africa/Casablanca', 2015, 0, 1],
		['America/New_York', 2024, -4, -4],
		['Pacific/Fiji', 2019, 12, 12], // (summer time until 13 January)
	]) {
		expect([offset(zone, `${year}-07-01`), offset(zone, `${year}-08-15`)]).toEqual([july * 3600000, august * 3600000]);
		const offsets = ['01-01', '07-01', '08-15'].map((day) => offset(zone, `${year}-${day}`));
		const [standard, daylight] = [Math.min(...offsets), Math.max(...offsets)];
		expect(daylight).toBe(standard + 3600000);
		for (const day of ['01-01', '02-15', '07-01', '08-15', '12-31']) {
			const { standardOffset, daylightOffset } = kk_date.getTimezoneInfo(zone, `${year}-${day}T12:00:00Z`);
			expect([zone, day, standardOffset, daylightOffset]).toEqual([zone, day, standard, daylight]);
		}
	}
});
