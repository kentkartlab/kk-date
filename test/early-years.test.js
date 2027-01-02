const { describe, test, expect, afterAll, beforeEach } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { clearTexts } = require('../src/format/result-cache');
const { implementations } = require('./helpers/temporal');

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

	// how the same instant can reach the formatter: each kind of input takes its own path in the constructor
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
		expect(new kk_date(utc(-90)).format()).toBe('-000090-06-15T12:00:00+00:00');
		expect(new kk_date(utc(-90)).tz('Asia/Kolkata').format('YYYY-MM-DD')).toBe('-0090-06-15');
		expect(new kk_date(utc(0)).format()).toBe('0000-06-15T12:00:00+00:00');
	});
});

// format() without a template is ISO 8601, whose years have four digits, or a sign and six (as in Date#toISOString()).
// Reference: Temporal, which writes the offset like kk-date where it has no seconds.
describe('format() without a template', () => {
	const at = (iso) => new Date(iso).getTime();
	const LIMITS = [
		['+275760-09-13T00:00:00.000Z', '+275760-09-13T00:00:00+00:00'],
		['+012024-05-06T07:08:09.000Z', '+012024-05-06T07:08:09+00:00'],
		['+010000-01-01T00:00:00.000Z', '+010000-01-01T00:00:00+00:00'],
		['9999-12-31T23:59:59.000Z', '9999-12-31T23:59:59+00:00'],
		['2024-05-06T07:08:09.000Z', '2024-05-06T07:08:09+00:00'],
		['0999-05-06T07:08:09.000Z', '0999-05-06T07:08:09+00:00'],
		['0000-01-01T00:00:00.000Z', '0000-01-01T00:00:00+00:00'],
		['-000001-12-31T23:59:59.000Z', '-000001-12-31T23:59:59+00:00'],
		['-000089-05-06T07:08:09.000Z', '-000089-05-06T07:08:09+00:00'],
		['-271821-04-20T00:00:00.000Z', '-271821-04-20T00:00:00+00:00'],
	];

	test.each(LIMITS)('%s', (iso, expected) => {
		for (const template of [undefined, null]) {
			expect(new kk_date(at(iso)).format(template)).toBe(expected);
		}
		expect(new kk_date(expected).toISOString()).toBe(iso);
		// YYYY in a template stays as in moment, also in this one
		for (const template of ['YYYY-MM-DDTHH:mm:ssZ', 'YYYY']) {
			expect(new kk_date(at(iso)).format(template)).toBe(moment.utc(at(iso)).format(template));
		}
	});

	test('the year is the one of the timezone', () => {
		const newYear = at('+010000-01-01T00:00:00.000Z');
		expect(new kk_date(newYear).tz('America/New_York').format()).toBe('9999-12-31T19:00:00-05:00');
		expect(new kk_date(newYear - 1000).tz('Asia/Kolkata').format()).toBe('+010000-01-01T05:29:59+05:30');
		// beyond the last instant of a Date
		expect(new kk_date(at('+275760-09-13T00:00:00.000Z')).tz('Asia/Tokyo').format()).toBe('+275760-09-13T09:00:00+09:00');
	});

	test.each(implementations)('every century, as Temporal (%s) writes it, and read back', (_name, Temporal) => {
		// (offsets without seconds: the text has the whole instant)
		const zones = ['UTC', 'Etc/GMT+12', 'Etc/GMT-14'];
		let count = 0;
		for (let year = -271800; year <= 275700; year += 97) {
			const ms = utc(year, (count * 5) % 12, 1 + (count % 28), count % 24);
			for (const zone of zones) {
				const text = new kk_date(ms).tz(zone).format();
				expect(text).toBe(Temporal.Instant.fromEpochMilliseconds(ms).toString({ timeZone: zone, smallestUnit: 'second' }));
				expect(new kk_date(text).getTime()).toBe(ms);
			}
			count++;
		}
		expect(count).toBe(5645);
	});
});
