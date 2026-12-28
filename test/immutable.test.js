const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const Immutable = kk_date.immutable;
const TEXT = 'YYYY-MM-DD HH:mm:ss.SSS dddd z e';

function reset() {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', weekStartDay: 0 });
}
beforeEach(reset);
afterAll(reset);

const CHANGES = {
	add: (date) => date.add(3, 'days'),
	'add a duration': (date) => date.add(kk_date.duration(90, 'minutes')),
	'add nothing': (date) => date.add(0, 'days'),
	set: (date) => date.set('hours', 5),
	startOf: (date) => date.startOf('months'),
	endOf: (date) => date.endOf('weeks'),
	tz: (date) => date.tz('Asia/Tokyo'),
	config: (date) => date.config({ timezone: 'America/New_York', locale: 'tr', weekStartDay: 1 }),
};

describe('clone()', () => {
	// What an instance shows, and the settings it calculates with. (format() alone keeps the settings it
	// has resolved once, which would hide that they have been changed from outside.)
	const state = (date) => ({
		text: date.format(TEXT),
		timezone: date.getTimezoneInfo().timezone,
		week: new kk_date(date.clone().startOf('weeks')).toISOString(),
		relative: date.clone().fromNow(),
	});

	test('is the same date with the same settings, and independent of the original', () => {
		const original = new kk_date('2024-03-10 14:30:15').tz('Asia/Tokyo').config({ locale: 'tr', weekStartDay: 1 });
		const before = state(original);
		const clone = original.clone();
		expect(clone).not.toBe(original);
		expect(clone).toBeInstanceOf(kk_date);
		expect(state(clone)).toEqual(before);
		expect(clone.detected_format).toBe(original.detected_format);
		clone.add(1, 'years').tz('UTC').config({ locale: 'de', weekStartDay: 3 });
		expect(state(original)).toEqual(before);
		const changed = state(clone);
		expect(changed.timezone).toBe('UTC');
		original.set('days', 1).tz('America/New_York').config({ locale: 'fr', weekStartDay: 5 });
		expect(state(clone)).toEqual(changed);
	});

	test('a clone of an instance without settings does not share those it gets later', () => {
		const original = new kk_date('2024-03-10 14:30:15');
		const clone = original.clone().tz('Asia/Tokyo');
		expect(new kk_date('2024-03-10 14:30:15').format(TEXT)).toBe(original.format(TEXT));
		expect(clone.format('Z')).toBe('+09:00');
	});
});

describe('kk_date.immutable', () => {
	test.each(Object.keys(CHANGES))('%s returns a new instance with the result of the mutable one', (name) => {
		for (const text of ['2024-03-10 14:30:15', '2024-01-31 23:59:59', '2026-10-25T00:30:00Z']) {
			const mutable = new kk_date(text);
			const original = new Immutable(text);
			const before = original.format(TEXT);
			const result = CHANGES[name](original);
			expect(result).not.toBe(original);
			expect(result).toBeInstanceOf(Immutable);
			expect(original.format(TEXT)).toBe(before);
			expect(result.format(TEXT)).toBe(CHANGES[name](mutable).format(TEXT));
		}
	});

	test('chains keep every setting', () => {
		const build = (Class) =>
			new Class('2024-03-09 12:00:00Z')
				.tz('America/New_York')
				.config({ locale: 'de' })
				.add(1, 'days')
				.startOf('days')
				.add(3, 'hours')
				.format('dddd HH:mm Z');
		expect(build(Immutable)).toBe(build(kk_date));
		// 10 March in New York has no 02:00: three hours after midnight are 04:00 in summer time
		expect(build(Immutable)).toBe('Sonntag 04:00 -04:00');
	});

	test('two conversions of one date do not affect each other', () => {
		const date = new Immutable('2024-08-23T10:00:00Z');
		const newYork = date.tz('America/New_York');
		const tokyo = date.tz('Asia/Tokyo');
		expect([newYork.format('HH:mm'), tokyo.format('HH:mm')]).toEqual(['06:00', '19:00']);
	});

	test('getDate() gives a Date of its own', () => {
		const date = new Immutable('2024-08-23T10:00:00Z');
		date.getDate().setTime(0);
		expect(date.getTime()).toBe(Date.UTC(2024, 7, 23, 10));
		expect(date.getDate()).toBeInstanceOf(Date);
	});

	test('a change that fails throws like the mutable one and leaves the date alone', () => {
		const date = new Immutable('2024-08-23T10:00:00Z');
		expect(() => date.set('hours', Number.NaN)).toThrow('Invalid Date');
		expect(() => date.add(1, 'foo')).toThrow('Invalid unit for add: foo');
		expect(() => date.tz('Not/AZone')).toThrow('Invalid timezone');
		expect(date.getTime()).toBe(Date.UTC(2024, 7, 23, 10));
	});

	test('it is a kk_date in every other way', () => {
		const date = new Immutable('23.08.2024');
		expect(date).toBeInstanceOf(kk_date);
		expect(date.detected_format).toBe('DD.MM.YYYY');
		expect(date.isSame(new kk_date('23.08.2024'))).toBe(true);
		expect(new kk_date(date).add(1, 'days').format('YYYY-MM-DD')).toBe('2024-08-24');
		expect(date.format('YYYY-MM-DD')).toBe('2024-08-23');
		expect(date.clone()).toBeInstanceOf(Immutable);
		expect(date.diff_range('2024-08-25', 'days')).toEqual(['2024-08-23', '2024-08-24', '2024-08-25']);
		expect(() => new Immutable('foo')).toThrow('Invalid Date');
		// the static functions and the global settings are the same
		expect(Immutable.isValid('2024-08-23', 'YYYY-MM-DD')).toBe(true);
		Immutable.setTimezone('Asia/Tokyo');
		expect(kk_date.getTimezone()).toBe('Asia/Tokyo');
	});

	test('kk_date itself still changes in place', () => {
		const date = new kk_date('2024-08-23');
		expect(date.add(1, 'days')).toBe(date);
		expect(date.format('YYYY-MM-DD')).toBe('2024-08-24');
	});
});
