const { describe, test, expect, afterAll, beforeEach } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { clearTexts } = require('../src/format/result-cache');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const DAY = 86400000;

function utc(year, month = 5, day = 15, hour = 12) {
	const date = new Date(0);
	date.setUTCFullYear(year, month, day);
	date.setUTCHours(hour);
	return date.getTime();
}

beforeEach(() => {
	kk_date.config({ timezone: 'UTC' });
	// an earlier test may have formatted the same instant for the same display timezone through
	// another path: without this its cached text would answer
	clearTexts();
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
});

// Reference: moment(-timezone). Its year is astronomical (91 BC is -90) and every year token is
// zero-padded with the sign in front: YYYY/gggg/GGGG to 4 digits, YY/gg/GG to 2.
describe('years below 1000 and before year 1', () => {
	const TEMPLATE = 'YYYY YY gggg gg GGGG GG M D DDD d E w W dddd MMMM';
	const YEARS = [-2024, -999, -100, -90, -5, -1, 0, 1, 5, 50, 99, 100, 999, 1000, 2024];
	const ZONES = ['UTC', 'Asia/Tokyo', 'America/New_York', 'Europe/Istanbul', SYSTEM_TIMEZONE];

	// how the same instant can reach the formatter: each input kind takes its own path in converter()
	const INPUTS = {
		'Date object': (ms) => new kk_date(new Date(ms)),
		'ms timestamp': (ms) => new kk_date(ms),
		'ISO string': (ms) => new kk_date(new Date(ms).toISOString()),
		'KkDate clone': (ms) => new kk_date(new kk_date(new Date(ms))),
	};

	describe.each(Object.keys(INPUTS))('%s', (kind) => {
		test.each(ZONES)('.tz(%s)', (zone) => {
			const expected = YEARS.map((year) => moment.tz(utc(year), zone).format(TEMPLATE));
			expect(YEARS.map((year) => INPUTS[kind](utc(year)).tz(zone).format(TEMPLATE))).toEqual(expected);
		});

		test.each(ZONES)('global timezone %s', (zone) => {
			kk_date.config({ timezone: zone });
			const expected = YEARS.map((year) => moment.tz(utc(year), zone).format(TEMPLATE));
			expect(YEARS.map((year) => INPUTS[kind](utc(year)).format(TEMPLATE))).toEqual(expected);
			// a non-UTC global timezone with an explicit UTC display
			const expectedUtc = YEARS.map((year) => moment.utc(utc(year)).format(TEMPLATE));
			expect(YEARS.map((year) => INPUTS[kind](utc(year)).tz('UTC').format(TEMPLATE))).toEqual(expectedUtc);
		});
	});

	test('week-years differ from the calendar year around 1 January', () => {
		const days = [];
		for (const year of [-1, 0, 1, 50, 100, 999]) {
			for (let offset = -4; offset <= 4; offset++) {
				days.push(utc(year, 0, 1) + offset * DAY);
			}
		}
		const template = 'YYYY-MM-DD gggg gg GGGG GG w W';
		expect(days.map((ms) => new kk_date(ms).format(template))).toEqual(days.map((ms) => moment.utc(ms).format(template)));
	});

	test('29 February of the years 0-99, year 0 included', () => {
		// 1900 is no leap year, year 0 is one
		const template = 'YYYY-MM-DD DDD DDDD d E e w W gggg GGGG';
		const days = Array.from({ length: 100 }, (_, year) => [utc(year, 1, 28), utc(year, 1, 28) + DAY, utc(year, 1, 28) + 2 * DAY]).flat();
		expect(days.map((ms) => new kk_date(ms).format(template))).toEqual(days.map((ms) => moment.utc(ms).format(template)));
	});

	test.each(['Asia/Tokyo', 'America/New_York'])('the hours around the start of year 1 in %s', (zone) => {
		// the zone reaches 0001-01-01 before or after UTC does
		const instants = Array.from({ length: 60 }, (_, i) => utc(1, 0, 1, 0) + (i - 30) * 3600000);
		const template = 'YYYY-MM-DD HH dddd';
		expect(instants.map((ms) => new kk_date(ms).tz(zone).format(template))).toEqual(instants.map((ms) => moment.tz(ms, zone).format(template)));
	});

	// Date and Date.UTC() read the years 0-99 as 1900-1999: every place that builds a date from fields
	// has to avoid that. The system timezone and UTC take different paths; moment works in both.
	describe.each([
		['UTC', 'UTC', (ms) => moment.utc(ms)],
		['the system timezone', SYSTEM_TIMEZONE, (ms) => moment(ms)],
	])('calendar arithmetic in %s', (_, zone, reference) => {
		const START_YEARS = [-90, -1, 0, 1, 50, 98, 99, 100, 101];
		const instants = START_YEARS.flatMap((year) => [utc(year, 0, 1, 12), utc(year, 1, 28, 12), utc(year, 11, 31, 12)]);

		test.each(['days', 'weeks', 'months', 'years'])('startOf / endOf / add %s', (unit) => {
			kk_date.config({ timezone: zone });
			const wrong = [];
			const check = (label, ms, actual, expected) => {
				if (actual !== expected) {
					wrong.push(`${new Date(ms).toISOString()} ${label}: ${new Date(actual).toISOString()}, moment ${new Date(expected).toISOString()}`);
				}
			};
			for (const ms of instants) {
				check('startOf', ms, new kk_date(ms).startOf(unit).getTime(), reference(ms).startOf(unit).valueOf());
				check('endOf', ms, new kk_date(ms).endOf(unit).getTime(), reference(ms).endOf(unit).valueOf());
				for (const amount of [-13, -1, 1, 2, 13]) {
					check(`add ${amount}`, ms, new kk_date(ms).add(amount, unit).getTime(), reference(ms).add(amount, unit).valueOf());
				}
			}
			expect(wrong).toEqual([]);
		});

		test('set years to 0-101', () => {
			kk_date.config({ timezone: zone });
			const start = utc(2024, 1, 29, 12);
			for (const year of [0, 1, 50, 99, 100, 101]) {
				expect(new kk_date(start).set('years', year).getTime()).toBe(reference(start).set('year', year).valueOf());
			}
		});
	});

	test('the default format keeps the sign too', () => {
		expect(new kk_date(utc(-90)).format()).toBe('-0090-06-15T12:00:00+00:00');
		expect(new kk_date(utc(-90)).tz('Asia/Kolkata').format('YYYY-MM-DD')).toBe('-0090-06-15');
		expect(new kk_date(utc(0)).format()).toBe('0000-06-15T12:00:00+00:00');
	});
});
