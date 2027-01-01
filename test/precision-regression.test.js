const { describe, test, expect, beforeAll, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { implementations } = require('./helpers/temporal');

const [, Temporal] = implementations.at(-1);

// Unix seconds with more digits than milliseconds: 1724457599.9999995 was a millisecond later, and so on the next day. Expected is what an ISO text with the
// same digits says, cut off behind three of them; nothing is calculated from the number.
const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
beforeAll(() => kk_date.config({ timezone: 'UTC', locale: 'en' }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' }));

/** The last second of a year: as a number, and as a text. */
function endOfYear(year, fraction) {
	const second = Date.UTC(year + 1, 0, 1) / 1000 - 1;
	return [Number(`${second}.${fraction}`), `${year}-12-31T23:59:59.${fraction}Z`];
}

/** What a number and a text are, and what each says about the other one. */
function compared(number, text) {
	const [fromNumber, fromText] = [new kk_date(number), new kk_date(text)];
	const next = new Date(Date.parse(`${text.slice(0, 23)}Z`) + 1);
	return {
		number: fromNumber.getTime(),
		text: fromText.getTime(),
		shown: fromNumber.toISOString(),
		isSame: fromNumber.isSame(text),
		there: fromNumber.diff(text, 'milliseconds'),
		back: fromText.diff(number, 'milliseconds'),
		isBeforeNext: fromNumber.isBefore(next),
	};
}

function expected(text) {
	const shown = `${text.slice(0, 23)}Z`;
	return { number: Date.parse(shown), text: Date.parse(shown), shown, isSame: true, there: 0, back: 0, isBeforeNext: true };
}

describe('a number and a text with the same digits are the same instant', () => {
	test.each([
		[1724457599.9999995, '2024-08-23T23:59:59.9999995Z'],
		[0.9999999, '1970-01-01T00:00:00.9999999Z'],
		[-0.0000001, '1969-12-31T23:59:59.9999999Z'],
		[-86400.0000001, '1969-12-30T23:59:59.9999999Z'],
		[321004815.2709996, '1980-03-04T08:00:15.2709996Z'],
		[785211778.1089995, '1994-11-19T02:22:58.1089995Z'],
		[928413926.6759999, '1999-06-03T12:45:26.6759999Z'],
		[2321034815.1899996, '2043-07-20T19:53:35.1899996Z'],
	])('%s and %s', (number, text) => {
		expect(compared(number, text)).toEqual(expected(text));
	});

	test.each([
		['9999999', 1970, 2003],
		['9999995', 1970, 2099],
		['999999', 1970, 2241],
		['999', 1970, 2285],
	])('.%s at the end of every year from %i to %i', (fraction, first, last) => {
		for (let year = first; year <= last; year++) {
			const [number, text] = endOfYear(year, fraction);
			expect([year, compared(number, text)]).toEqual([year, expected(text)]);
		}
	});
});

test('the last record of a day is in the filter of the day, and has its date', () => {
	expect(new kk_date(1724457599.9999995).isBetween('2024-08-23T00:00:00Z', '2024-08-23T23:59:59.999Z')).toBe(true);
	expect(new kk_date('2024-08-23T12:00:00Z').isSameOrBefore(1724457599.9999995)).toBe(true);
	expect(new kk_date(1724446799.9999995).tz('Europe/Istanbul').format('YYYY-MM-DD HH:mm:ss.SSS')).toBe('2024-08-23 23:59:59.999');
});

test.each([
	[1073748534.758, 1073748534758], // (its product with 1,000 is a little less)
	[1724457599.999999, 1724457599999],
	[1724457600, 1724457600000],
	[1724457600.0000005, 1724457600000],
	[-0.000001, -1],
	[-0.001, -1],
	[0.0009999999999999998, 0],
	[1724407200.1 + 0.2, 1724407200300],
	[9999999999.999998, 9999999999999],
	[-999999999.9999999, -1000000000000],
	[-9999999998.999998, -9999999999000],
])('%s seconds are %s milliseconds', (seconds, milliseconds) => {
	expect(new kk_date(seconds).getTime()).toBe(milliseconds);
});

describe('next to a millisecond', () => {
	// The number in front of another one or behind it: there is none in between
	function neighbor(number, direction) {
		const data = new DataView(new ArrayBuffer(8));
		data.setFloat64(0, number);
		data.setBigInt64(0, data.getBigInt64(0) + BigInt(direction * Math.sign(number)));
		return data.getFloat64(0);
	}

	test.each([
		['the last number in front of it is the one before', -1],
		['the number itself', 0],
		['the first number behind it', 1],
	])('%s', (_, direction) => {
		const wrong = [];
		let count = 0;
		for (const base of [-9999999999, -920000000, 1, 1700000000, 4400000000, 9700000000]) {
			for (let i = 0; i < 5000; i++) {
				const milliseconds = base * 1000 + i * 4494797;
				const seconds = neighbor(milliseconds / 1000, direction);
				count++;
				if (new kk_date(seconds).getTime() !== (direction < 0 ? milliseconds - 1 : milliseconds)) {
					wrong.push(seconds);
				}
			}
		}
		expect([count, wrong]).toEqual([30000, []]);
	});
});

describe('half a microsecond before the clocks change', () => {
	test.each([
		['America/New_York', 1710053999.9999995, '2024-03-10 01:59:59.999 -05:00'],
		['America/New_York', 1730613599.9999995, '2024-11-03 01:59:59.999 -04:00'],
		['Australia/Lord_Howe', 1728142199.9999995, '2024-10-06 01:59:59.999 +10:30'],
		['Africa/Cairo', 1714082399.9999995, '2024-04-25 23:59:59.999 +02:00'],
	])('%s: %s has the offset before the change', (timezone, seconds, text) => {
		expect(new kk_date(seconds).tz(timezone).format('YYYY-MM-DD HH:mm:ss.SSS Z')).toBe(text);
	});

	test('in all timezones, from 2015 to 2030', () => {
		const wrong = [];
		let count = 0;
		for (const timezone of Intl.supportedValuesOf('timeZone')) {
			let change = Temporal.Instant.from('2014-12-31T23:59:59.999Z').toZonedDateTimeISO(timezone).getTimeZoneTransition('next');
			while (change !== null && change.epochMilliseconds < Date.UTC(2031, 0, 1)) {
				const second = change.epochMilliseconds / 1000 - 1;
				const text = `${new Date(second * 1000).toISOString().slice(0, 19)}.9999995Z`;
				const before = Temporal.Instant.from(text).toZonedDateTimeISO(timezone);
				const date = new kk_date(Number(`${second}.9999995`)).tz(timezone);
				const found = [date.getTime(), new kk_date(text).getTime(), date.format('YYYY-MM-DD Z')];
				const wanted = [before.epochMilliseconds, before.epochMilliseconds, `${before.toPlainDate()} ${before.offset}`];
				if (found.join() !== wanted.join()) {
					wrong.push(`${timezone} ${text}: ${found}, not ${wanted}`);
				}
				count++;
				change = change.getTimeZoneTransition('next');
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(4000);
	});
});

// What is added has another rule: next to dates of today, Date has steps of a quarter of a microsecond, and so have moment and Luxon
test('a decimal amount moves a date of today like Date does', () => {
	const NOW = Date.UTC(2024, 7, 23, 23, 59, 59);
	const FACTORS = { milliseconds: 1, seconds: 1000, minutes: 60000, hours: 3600000 };
	const wrong = [];
	let count = 0;
	for (const [unit, factor] of Object.entries(FACTORS)) {
		for (let i = 0; i < 5000; i++) {
			const digits = 1 + (i % 7);
			const fraction = i % 3 === 0 ? '9'.repeat(digits) : String((i * 7919) % 10 ** digits).padStart(digits, '0');
			const amount = Number(`${i % 2 ? '-' : ''}${(i * 31) % 1000}.${fraction}`);
			count++;
			if (new kk_date(NOW).add(amount, unit).getTime() !== new Date(NOW + amount * factor).getTime()) {
				wrong.push([amount, unit]);
			}
		}
	}
	expect([count, wrong]).toEqual([20000, []]);
	expect(new kk_date(NOW).add(0.9999995, 'seconds').getTime()).toBe(NOW + 999);
});
