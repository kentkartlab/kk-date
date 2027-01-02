const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { implementations } = require('./helpers/temporal');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const [, Temporal] = implementations.at(-1);
const ZONES = ['America/New_York', 'Asia/Tokyo', 'Europe/London', 'Australia/Lord_Howe', 'America/Santiago', 'UTC', SYSTEM_TIMEZONE];

function reset() {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, disambiguation: 'compatible', strict: false });
	kk_date.caching({ status: false });
}
beforeEach(reset);
afterAll(reset);

// Reference: the wall clock in the timezone, resolved by Temporal
const instantIn = (timezone, text, disambiguation = 'compatible') =>
	Temporal.PlainDateTime.from(text).toZonedDateTime(timezone, { disambiguation }).epochMilliseconds;

describe('new kk_date(text, { timezone }) reads the text in that timezone', () => {
	test('whatever the global timezone is', () => {
		for (const global of [SYSTEM_TIMEZONE, 'Asia/Kolkata', 'UTC']) {
			kk_date.config({ timezone: global });
			for (const timezone of ZONES) {
				const expected = instantIn(timezone, '2024-08-23T14:30:15');
				for (const args of [
					['2024-08-23 14:30:15'],
					['23.08.2024 14:30:15'],
					['2024-08-23T14:30:15'],
					['23 August 2024 14:30:15'],
					['8/23/2024 2:30:15 PM'],
					['23.08.2024 14:30:15', 'DD.MM.YYYY HH:mm:ss'],
					[Temporal.PlainDateTime.from('2024-08-23T14:30:15')],
				]) {
					const [input, format] = args;
					const date = format === undefined ? new kk_date(input, { timezone }) : new kk_date(input, format, { timezone });
					expect(`${timezone} ${input} ${date.getTime()}`).toBe(`${timezone} ${input} ${expected}`);
					// it is shown and calculated with there as well
					expect(date.format('YYYY-MM-DD HH:mm:ss')).toBe('2024-08-23 14:30:15');
					expect(date.clone().startOf('days').getTime()).toBe(instantIn(timezone, '2024-08-23T00:00'));
				}
			}
			expect(kk_date.getTimezone()).toBe(global);
		}
	});

	test('around the changes of the clocks, with every disambiguation', () => {
		const wrong = [];
		for (const [timezone, day] of [
			['Europe/London', '2026-03-29'],
			['Europe/London', '2026-10-25'],
			['America/New_York', '2026-11-01'],
			['Australia/Lord_Howe', '2026-04-05'],
			['America/Santiago', '2026-09-06'],
		]) {
			for (let minute = 0; minute < 300; minute += 15) {
				const text = `${day}T0${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, '0')}:00`;
				for (const disambiguation of ['compatible', 'earlier', 'later']) {
					const actual = new kk_date(text, { timezone, disambiguation }).getTime();
					if (actual !== instantIn(timezone, text, disambiguation)) {
						wrong.push(`${timezone} ${text} ${disambiguation}: ${new Date(actual).toISOString()}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(() => new kk_date('2026-10-25 01:30', { timezone: 'Europe/London', disambiguation: 'reject' })).toThrow('occurs twice in Europe/London');
	});

	test('what a text leaves out is that of today in the timezone', () => {
		try {
			// 03:30 on 1 January 2027 in Istanbul, still 31 December 2026 in New York and later on 1 January in Tokyo
			jest.useFakeTimers({ now: Date.UTC(2027, 0, 1, 0, 30) });
			for (const [global, cached] of [
				['America/New_York', false],
				['Asia/Tokyo', false],
				['America/New_York', true],
				['Asia/Tokyo', true],
			]) {
				kk_date.config({ timezone: global });
				kk_date.caching({ status: cached });
				// (twice, so that a text is also answered from the entry of another timezone)
				for (const timezone of ['America/New_York', 'Asia/Tokyo', 'UTC', 'America/New_York', 'Asia/Tokyo']) {
					const now = moment.tz(timezone);
					expect(new kk_date('14:30', { timezone }).format('YYYY-MM-DD HH:mm')).toBe(now.format('YYYY-MM-DD [14:30]'));
					expect(new kk_date('15 March', { timezone }).format('YYYY-MM-DD')).toBe(now.format('YYYY[-03-15]'));
					expect(new kk_date('Mar 15', { timezone }).format('YYYY-MM-DD')).toBe(now.format('YYYY[-03-15]'));
					expect(new kk_date('05', 'DD', { timezone }).format('YYYY-MM-DD')).toBe(now.format('YYYY-MM[-05]'));
					// and those of the global timezone without the option
					expect(new kk_date('14:30').format('YYYY-MM-DD')).toBe(moment.tz(global).format('YYYY-MM-DD'));
				}
			}
		} finally {
			jest.useRealTimers();
		}
	});

	test('an instant stays the same and is shown in the timezone', () => {
		const instant = Date.UTC(2024, 7, 23, 10);
		for (const input of [
			'2024-08-23T10:00:00Z',
			'2024-08-23T13:00:00+03:00',
			instant,
			new Date(instant),
			new kk_date(instant),
			Temporal.Instant.fromEpochMilliseconds(instant),
		]) {
			const date = new kk_date(input, { timezone: 'Asia/Tokyo' });
			expect(date.getTime()).toBe(instant);
			expect(date.format('HH:mm')).toBe('19:00');
		}
	});

	test('with the cache of texts, in several timezones', () => {
		kk_date.caching({ status: true });
		for (let i = 0; i < 3; i++) {
			for (const timezone of ['Asia/Tokyo', 'America/New_York']) {
				expect(new kk_date('23.08.2024 14:30', { timezone }).getTime()).toBe(instantIn(timezone, '2024-08-23T14:30'));
			}
			expect(new kk_date('23.08.2024 14:30').getTime()).toBe(instantIn(SYSTEM_TIMEZONE, '2024-08-23T14:30'));
		}
	});

	test('with strict and with the immutable class', () => {
		expect(() => new kk_date('29.02.2024 25:30', { timezone: 'Asia/Tokyo', strict: true })).toThrow('Invalid Date');
		expect(new kk_date('29.02.2024 25:30', { timezone: 'Asia/Tokyo' }).toISOString()).toBe('2024-02-29T16:30:00.000Z');
		const date = new kk_date.immutable('2024-08-23 14:30', { timezone: 'Asia/Tokyo' });
		expect(date.add(1, 'days').toISOString()).toBe('2024-08-24T05:30:00.000Z');
	});

	test('an unknown timezone is an error', () => {
		for (const timezone of ['Mars/Olympus', '', 0, false, 3]) {
			expect(() => new kk_date('2024-08-23', { timezone })).toThrow('Invalid timezone');
		}
	});
});
