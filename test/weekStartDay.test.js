const { describe, test, expect } = require('@jest/globals');
const kk_date = require('../index');

describe('weekStartDay tests for startOf and endOf', () => {
	// Every day of five weeks, and its last millisecond, so that a week that starts on the right weekday but is the one before
	// or after is noticed, too. The expected week is counted by hand, in days. (No timezone changes its clocks in January.)
	const DAY = 86400000;
	test.each([
		[0, 'Sunday', 'Saturday'],
		[1, 'Monday', 'Sunday'],
		[2, 'Tuesday', 'Monday'],
		[3, 'Wednesday', 'Tuesday'],
		[4, 'Thursday', 'Wednesday'],
		[5, 'Friday', 'Thursday'],
		[6, 'Saturday', 'Friday'],
	])('with weekStartDay %d a week is from %s to %s', (weekStartDay, first, last) => {
		const F = 'dddd YYYY-MM-DD HH:mm:ss.SSS';
		for (let day = Date.UTC(2023, 11, 30); day < Date.UTC(2024, 1, 3); day += DAY) {
			const start = day - ((new Date(day).getUTCDay() - weekStartDay + 7) % 7) * DAY;
			const text = (ms) => new Date(ms).toISOString().slice(0, 10);
			for (const time of ['00:00:00', '23:59:59.999']) {
				const date = () => new kk_date(`${text(day)}T${time}`).config({ weekStartDay });
				expect(date().startOf('weeks').format(F)).toBe(`${first} ${text(start)} 00:00:00.000`);
				expect(date().endOf('weeks').format(F)).toBe(`${last} ${text(start + 6 * DAY)} 23:59:59.999`);
			}
		}
	});

	// (it used to be ignored: a week that starts on '1' started on Sunday without a word)
	test('a weekStartDay that is no number is an error and changes nothing', () => {
		for (const weekStartDay of ['1', 'test', '', true, Number.NaN, 1.5, [1], {}]) {
			const date = new kk_date('2024-08-23').config({ weekStartDay: 3 });
			expect(() => date.config({ weekStartDay, locale: 'de' })).toThrow('weekStartDay must be an integer');
			expect(() => kk_date.config({ weekStartDay, locale: 'de' })).toThrow('weekStartDay must be an integer');
			expect(date.format('dddd')).toBe('Friday');
			expect(date.startOf('weeks').format('YYYY-MM-DD')).toBe('2024-08-21');
			expect(new kk_date('2024-08-23').startOf('weeks').format('YYYY-MM-DD')).toBe('2024-08-18');
		}
	});

	test('undefined and null leave weekStartDay as it is', () => {
		for (const weekStartDay of [undefined, null]) {
			const date = new kk_date('2024-08-23').config({ weekStartDay: 3 }).config({ weekStartDay });
			expect(date.startOf('weeks').format('YYYY-MM-DD')).toBe('2024-08-21');
			kk_date.config({ weekStartDay });
			expect(new kk_date('2024-08-23').startOf('weeks').format('YYYY-MM-DD')).toBe('2024-08-18');
		}
	});

	test('should default to Sunday as startOf and Saturday as endOf when weekStartDay is not provided', () => {
		const date = new kk_date('2024-08-23 10:30').config({});
		expect(date.startOf('weeks').format('dddd YYYY-MM-DD')).toBe('Sunday 2024-08-18');
		expect(date.endOf('weeks').format('dddd YYYY-MM-DD')).toBe('Saturday 2024-08-24');
	});
	test('a weekStartDay outside of 0 to 6 is an error', () => {
		for (const weekStartDay of [-1, 7, 8]) {
			expect(() => new kk_date('2024-08-23').config({ weekStartDay })).toThrow('weekStartDay must be between 0 and 6');
			expect(() => kk_date.config({ weekStartDay })).toThrow('weekStartDay must be between 0 and 6');
		}
	});
	// Fixed instants (these tests used to read the current date and a random weekStartDay, so they
	// failed whenever "this week" contained a DST change in the CI zone). Ordinary weeks and weeks
	// with a 25- or 23-hour day, in several zones, for every weekStartDay.
	const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
	test.each([
		['UTC', '2024-01-17T12:00:00Z'],
		['Europe/Istanbul', '2026-10-21T12:00:00Z'],
		['Europe/London', '2026-10-27T12:00:00Z'],
		['Europe/London', '2026-03-31T12:00:00Z'],
		['America/New_York', '2026-11-04T12:00:00Z'],
		['America/New_York', '2026-03-10T12:00:00Z'],
		['Asia/Beirut', '2026-10-21T12:00:00Z'],
		['Australia/Sydney', '2026-04-06T00:00:00Z'],
		['Australia/Sydney', '2026-10-06T00:00:00Z'],
	])('start and end of the week are six calendar days apart (%s, %s)', (zone, instant) => {
		try {
			kk_date.config({ timezone: zone });
			for (let weekStartDay = 0; weekStartDay < 7; weekStartDay++) {
				kk_date.config({ weekStartDay });
				const date = new kk_date(instant);
				const start = new kk_date(date.startOf('weeks'));
				const end = new kk_date(date.endOf('weeks'));
				expect(start.diff(end, 'days')).toBe(6);
				// it is the week of the instant
				expect(start.getTime()).toBeLessThanOrEqual(Date.parse(instant));
				expect(end.getTime()).toBeGreaterThanOrEqual(Date.parse(instant));
				// the week starts on the configured weekday (format 'd': 0 = Sunday)
				expect(start.format('d')).toBe(String(weekStartDay));
			}
		} finally {
			kk_date.config({ timezone: SYSTEM_TIMEZONE, weekStartDay: 0 });
		}
	});
});
