const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { implementations } = require('./helpers/temporal');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const ENGINE_TEMPORAL = globalThis.Temporal;

function reset() {
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
	globalThis.Temporal = ENGINE_TEMPORAL;
	if (ENGINE_TEMPORAL === undefined) {
		delete globalThis.Temporal;
	}
}
beforeEach(reset);
afterAll(reset);

describe.each(implementations)('objects of Temporal (%s)', (_, Temporal) => {
	const instant = Temporal.Instant.from('2026-12-22T10:20:30.123456789Z');

	test('Instant and ZonedDateTime are instants, to the millisecond', () => {
		const zoned = instant.toZonedDateTimeISO('America/New_York');
		for (const timezone of [SYSTEM_TIMEZONE, 'Asia/Tokyo']) {
			kk_date.config({ timezone });
			for (const value of [instant, zoned, zoned.withCalendar('buddhist')]) {
				expect(new kk_date(value).getTime()).toBe(instant.epochMilliseconds);
			}
		}
		kk_date.config({ timezone: 'Asia/Tokyo' });
		// like every other input, it is displayed in the global timezone
		expect(new kk_date(zoned).format()).toBe('2026-12-22T19:20:30+09:00');
		expect(new kk_date(zoned).tz(zoned.timeZoneId).format()).toBe('2026-12-22T05:20:30-05:00');
	});

	test('the times before 1970 are rounded like Temporal does', () => {
		const before = Temporal.Instant.from('1960-01-01T00:00:00.0009Z');
		expect(new kk_date(before).getTime()).toBe(before.epochMilliseconds);
	});

	test('the plain types are wall clocks in the global timezone', () => {
		for (const timezone of [SYSTEM_TIMEZONE, 'Asia/Tokyo', 'America/New_York', 'UTC']) {
			kk_date.config({ timezone });
			for (const text of ['2026-12-22T10:20:30.123456', '0050-03-01T23:59:59.999', '2024-02-29T00:00', '-000004-02-29T12:00']) {
				const plain = Temporal.PlainDateTime.from(text);
				expect(`${text} ${new kk_date(plain).getTime()}`).toBe(`${text} ${plain.toZonedDateTime(timezone).epochMilliseconds}`);
				const date = plain.toPlainDate();
				expect(new kk_date(date).getTime()).toBe(date.toZonedDateTime(timezone).epochMilliseconds);
				const month = plain.toPlainDate().toPlainYearMonth();
				expect(new kk_date(month).getTime()).toBe(month.toPlainDate({ day: 1 }).toZonedDateTime(timezone).epochMilliseconds);
			}
		}
	});

	test('a plain date in another calendar is the same day', () => {
		const date = Temporal.PlainDate.from('2026-12-22');
		for (const calendar of ['buddhist', 'hebrew', 'japanese', 'islamic-civil']) {
			expect(new kk_date(date.withCalendar(calendar)).format('YYYY-MM-DD')).toBe('2026-12-22');
			expect(new kk_date(date.withCalendar(calendar).toPlainDateTime('10:00')).format('YYYY-MM-DD HH:mm')).toBe('2026-12-22 10:00');
		}
	});

	test('PlainTime is today', () => {
		kk_date.config({ timezone: 'Asia/Tokyo' });
		const time = Temporal.PlainTime.from('10:20:30.123456');
		try {
			// a minute before and after midnight in Tokyo
			for (const [now, today] of [
				[Date.UTC(2026, 11, 22, 14, 59), '2026-12-22'],
				[Date.UTC(2026, 11, 22, 15, 1), '2026-12-23'],
			]) {
				jest.useFakeTimers({ now });
				const expected = Temporal.PlainDate.from(today).toZonedDateTime({ timeZone: 'Asia/Tokyo', plainTime: time });
				expect(new kk_date(time).getTime()).toBe(expected.epochMilliseconds);
				expect(new kk_date(time).format('YYYY-MM-DD HH:mm:ss.SSS')).toBe(`${today} 10:20:30.123`);
			}
		} finally {
			jest.useRealTimers();
		}
	});

	test('a PlainDateTime that occurs twice follows the disambiguation', () => {
		kk_date.config({ timezone: 'Europe/London' });
		const plain = Temporal.PlainDateTime.from('2026-10-25T01:30');
		for (const disambiguation of ['compatible', 'earlier', 'later']) {
			const expected = plain.toZonedDateTime('Europe/London', { disambiguation }).epochMilliseconds;
			expect(new kk_date(plain, undefined, { disambiguation }).getTime()).toBe(expected);
		}
		expect(() => new kk_date(plain, undefined, { disambiguation: 'reject' })).toThrow('occurs twice');
	});

	// (the text of a day without a year has one in every other calendar: "1972-01-05[u-ca=gregory]")
	test('a day without a year and a duration are invalid, in every calendar and wherever a date is taken', () => {
		const values = [
			...['iso8601', 'gregory', 'buddhist'].map((calendar) => Temporal.PlainDate.from('2026-01-05').withCalendar(calendar).toPlainMonthDay()),
			Temporal.Duration.from('P1D'),
			Temporal.Duration.from({ years: 2024 }),
		];
		expect(String(values[1])).toContain('1972');
		for (const value of values) {
			for (const Class of [kk_date, kk_date.immutable]) {
				expect(() => new Class(value)).toThrow('Invalid Date');
				expect(() => new Class('2026-12-22').isBefore(value)).toThrow('Invalid Date');
				expect(() => new Class('2026-12-22').diff(value, 'days')).toThrow('Invalid Date');
			}
		}
	});

	test('types that name no date are invalid', () => {
		expect(() => new kk_date(Temporal.PlainMonthDay.from('12-22'))).toThrow('Invalid Date');
		expect(() => new kk_date(Temporal.Duration.from({ days: 3 }))).toThrow('Invalid Date');
	});

	test('a date beyond the range of Date is invalid', () => {
		// the first day of Temporal is one day earlier than that of Date
		kk_date.config({ timezone: 'UTC' });
		expect(() => new kk_date(Temporal.PlainDate.from('-271821-04-19'))).toThrow('Invalid Date');
		expect(new kk_date(Temporal.PlainDate.from('-271821-04-21')).getTime()).toBe(-8.64e15 + 86400000);
	});

	test('everywhere a date is taken', () => {
		kk_date.config({ timezone: 'UTC' });
		const date = new kk_date('2026-12-20');
		const day = Temporal.PlainDate.from('2026-12-22');
		expect(date.isBefore(day)).toBe(true);
		expect(date.isSame(Temporal.PlainDate.from('2026-12-20'))).toBe(true);
		expect(date.isBetween(Temporal.PlainDate.from('2026-12-19'), day)).toBe(true);
		expect(date.diff(day, 'days')).toBe(2);
		expect(date.diff_range(day, 'days')).toEqual(['2026-12-20', '2026-12-21', '2026-12-22']);
		expect(kk_date.getTimezoneOffset('Asia/Tokyo', instant)).toBe(9 * 3600000);
	});

	test('toTemporalInstant()', () => {
		globalThis.Temporal = Temporal;
		for (const ms of [0, instant.epochMilliseconds, -8.64e15, 8.64e15, -1]) {
			const converted = new kk_date(new Date(ms)).tz('Asia/Tokyo').toTemporalInstant();
			expect(converted).toBeInstanceOf(Temporal.Instant);
			expect(converted.epochMilliseconds).toBe(ms);
			expect(new kk_date(converted).getTime()).toBe(ms);
		}
	});
});

test('toTemporalInstant() says what is missing without Temporal', () => {
	globalThis.Temporal = undefined;
	expect(() => new kk_date(0).toTemporalInstant()).toThrow('toTemporalInstant() requires Temporal');
});

describe.each(implementations)('a month of Temporal (%s)', (_, Temporal) => {
	// ("2026-12-11[u-ca=hebrew]" is its text)
	test('a month in another calendar is its first day', () => {
		const day = Temporal.PlainDate.from('2026-12-22');
		for (const [calendar, expected] of [
			['gregory', '2026-12-01'],
			['buddhist', '2026-12-01'],
			['japanese', '2026-12-01'],
			['hebrew', '2026-12-11'],
			['islamic-civil', '2026-12-11'],
		]) {
			const month = day.withCalendar(calendar).toPlainYearMonth();
			expect(month.toPlainDate({ day: 1 }).withCalendar('iso8601').toString()).toBe(expected);
			expect(`${calendar} ${new kk_date(month).format('YYYY-MM-DD HH:mm')}`).toBe(`${calendar} ${expected} 00:00`);
		}
	});
});
