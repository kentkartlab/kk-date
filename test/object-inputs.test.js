const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const vm = require('node:vm');
const dayjs = require('dayjs');
const { DateTime, Duration, Interval } = require('luxon');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { countIntlCalls } = require('./helpers/count-intl-calls');
const { runInZone } = require('./helpers/run-in-zone');
const { implementations } = require('./helpers/temporal');

dayjs.extend(require('dayjs/plugin/duration'));
const dayjsWithZones = (() => {
	// a copy of its own: this plugin gives toDate() a parameter
	let copy;
	jest.isolateModules(() => {
		copy = require('dayjs');
		copy.extend(require('dayjs/plugin/utc'));
		copy.extend(require('dayjs/plugin/timezone'));
	});
	return copy;
})();

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
beforeEach(() => kk_date.config({ timezone: 'UTC', strict: false }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE }));

const MS = Date.UTC(2024, 7, 23, 10, 30, 45, 678);

const LIBRARIES = {
	moment: (ms) => moment(ms),
	'moment.utc': (ms) => moment.utc(ms),
	'moment.tz': (ms) => moment.tz(ms, 'Asia/Tokyo'),
	'Day.js': (ms) => dayjs(ms),
	'Day.js in a timezone': (ms) => dayjsWithZones(ms).tz('America/New_York'),
	Luxon: (ms) => DateTime.fromMillis(ms, { zone: 'Asia/Kolkata' }),
};

describe('dates of other libraries are instants, to the millisecond', () => {
	test.each(Object.entries(LIBRARIES))('%s', (library, create) => {
		// the last one has a year with five digits, for which their texts are no dates
		for (const given of [MS, 0, 5, -1, 1724409045, Date.UTC(1969, 11, 31, 23, 59, 59, 999), Date.UTC(12024, 0, 1, 0, 0, 0, 1)]) {
			const date = create(given);
			const ms = date.valueOf();
			// (Day.js itself is minutes off in 1970 when the timezone of the system was at -10:40, as in Kiritimati)
			if (library !== 'Day.js in a timezone' || given === MS) {
				expect(ms).toBe(given);
			}
			for (const timezone of ['UTC', 'Asia/Tokyo', 'America/New_York']) {
				kk_date.config({ timezone });
				expect(new kk_date(date).getTime()).toBe(ms);
				expect(new kk_date(date, { timezone: 'Europe/Paris', disambiguation: 'reject', strict: true }).getTime()).toBe(ms);
			}
			const same = new kk_date(new Date(ms));
			expect([same.isSame(date), same.isBefore(date), same.isAfter(date)]).toEqual([true, false, false]);
			expect([same.isSameOrBefore(date), same.isSameOrAfter(date), same.isBetween(date, date)]).toEqual([true, true, true]);
			expect(new kk_date(new Date(ms - 7)).diff(date, 'milliseconds')).toBe(7);
			expect(new kk_date(new Date(ms - 7)).isBefore(date)).toBe(true);
			expect(kk_date.convertToTimezone(date, 'UTC', 'UTC').getTime()).toBe(ms);
		}
	});

	test('an offset with seconds, which the text of Luxon does not have', () => {
		// local mean time: Istanbul was 1:55:52 ahead of UTC until 1880
		const ms = Date.UTC(1850, 0, 1, 12, 0, 0, 123);
		const date = DateTime.fromMillis(ms, { zone: 'Europe/Istanbul' });
		expect(date.toString()).toBe('1850-01-01T13:55:52.123+01:55');
		expect(new kk_date(date).getTime()).toBe(ms);
	});

	test('they are displayed in the timezone of kk_date, like every instant', () => {
		kk_date.config({ timezone: 'America/New_York' });
		expect(new kk_date(moment.tz(MS, 'Asia/Tokyo')).format()).toBe(moment.tz(MS, 'America/New_York').format());
		expect(new kk_date(moment.tz(MS, 'Asia/Tokyo')).detected_format).toBe('now');
	});

	test('invalid ones throw', () => {
		for (const invalid of [moment.invalid(), moment('foo', 'YYYY', true), dayjs('foo'), dayjsWithZones('foo'), DateTime.invalid('for the test')]) {
			expect(() => new kk_date(invalid)).toThrow(/^Invalid Date$/);
			expect(() => new kk_date(0).isBefore(invalid)).toThrow(/^Invalid Date$/);
			expect(() => new kk_date(0).diff(invalid, 'days')).toThrow(/^Invalid Date$/);
		}
	});
});

test('an instance somebody has broken is no date', () => {
	const broken = new kk_date('2024-01-05');
	broken.getDate().setTime(Number.NaN);
	expect(() => new kk_date(broken)).toThrow(/^Invalid Date$/);
	expect(() => new kk_date('2024-01-01').isBefore(broken)).toThrow(/^Invalid Date$/);
	expect(() => new kk_date('2024-01-01').diff(broken, 'days')).toThrow(/^Invalid Date$/);
	// (this list used to grow until the memory was full)
	for (const unit of ['hours', 'days', 'weeks', 'months', 'years']) {
		expect(() => new kk_date('2024-01-01').diff_range(broken, unit)).toThrow(/^Invalid Date$/);
	}
});

describe('objects are recognized by what they can do', () => {
	// like that of Firestore: neither its text nor its valueOf() is a date
	class Timestamp {
		constructor(ms) {
			this.ms = ms;
		}
		toDate() {
			return new Date(this.ms);
		}
		toString() {
			return `Timestamp(seconds=${Math.floor(this.ms / 1000)})`;
		}
		valueOf() {
			return `0${this.ms}`;
		}
	}
	class Message extends Timestamp {
		// like the one of Protocol Buffers: the values of its fields
		toString() {
			return String(this.ms / 1000);
		}
	}

	test('one with toDate() is that instant', () => {
		expect(new kk_date(new Timestamp(MS)).getTime()).toBe(MS);
		expect(new kk_date({ toDate: () => new Date(MS) }).getTime()).toBe(MS);
		expect(new kk_date({ toDate: () => vm.runInNewContext(`new Date(${MS})`) }).getTime()).toBe(MS);
		expect(() => new kk_date(new Timestamp(Number.NaN))).toThrow(/^Invalid Date$/);
	});

	// Firestore writes "Timestamp(seconds=1724409045, nanoseconds=678000000)": to look for such words in all languages took a fifth of
	// a second the first time, and most of the time of every other call
	test('a text that can be no date is not looked at', () => {
		jest.isolateModules(() => {
			const fresh = require('../index');
			const intl = countIntlCalls();
			expect(new fresh(new Timestamp(MS)).getTime()).toBe(MS);
			expect(intl.count()).toBe(0);
			intl.restore();
		});
	});

	test('its text is no year and no date when it is another time', () => {
		// '2024' and '20240823' are dates as texts; here they are seconds since 1970
		expect(new kk_date('2024').getTime()).toBe(Date.UTC(2024, 0, 1));
		expect(new kk_date(new Message(2024000)).getTime()).toBe(2024000);
		expect(new kk_date(new Message(20240823000)).getTime()).toBe(20240823000);
	});

	test('one that stands for a Date is that Date', () => {
		const holder = { valueOf: () => new Date(MS), toString: () => new Date(MS).toString() };
		expect(new kk_date(holder).getTime()).toBe(MS);
	});

	test('one with the text of a date and its milliseconds has both', () => {
		class Stamp {
			valueOf() {
				return MS;
			}
			toString() {
				return new Date(MS).toString();
			}
		}
		expect(new kk_date(new Stamp()).getTime()).toBe(MS);
		class Primitive {
			[Symbol.toPrimitive](hint) {
				return hint === 'number' ? MS : new Date(MS).toUTCString();
			}
		}
		expect(new kk_date(new Primitive()).getTime()).toBe(MS);
		// the number is something else than the time
		expect(new kk_date({ valueOf: () => 5, toString: () => '2024-08-23T10:30:45Z' }).getTime()).toBe(MS - 678);
	});

	test('a date without a timezone stays the day it names', () => {
		// The system is in UTC, the texts are read in Tokyo: the instant of toDate() is another one than
		// midnight in Tokyo.
		const texts = runInZone(
			'UTC',
			`kk_date.config({ timezone: 'Asia/Tokyo' });
			class LocalDate { toString() { return '2024-08-23'; } }
			class DateOnly extends LocalDate { toDate() { return new Date(2024, 7, 23); } valueOf() { return this.toDate().getTime(); } }
			class CalendarDate extends LocalDate { toDate(timezone) { if (timezone === undefined) { throw new Error('which timezone?'); } } }
			class Incomparable extends LocalDate { valueOf() { throw new TypeError('do not compare'); } }
			return [LocalDate, DateOnly, CalendarDate, Incomparable].map((Class) => new kk_date(new Class()).format());`,
		);
		expect(texts).toEqual(Array(4).fill('2024-08-23T00:00:00+09:00'));
	});

	test('a number that is no time is no date', () => {
		// durations, and what is only a number, would otherwise be dates of 1970
		class Length {
			valueOf() {
				return 1500;
			}
		}
		const numbers = [
			moment.duration(5, 'days'),
			dayjs.duration(5, 'days'),
			Duration.fromObject({ days: 5 }),
			Interval.after(DateTime.fromMillis(MS), 5),
			kk_date.duration(5, 'days'),
			new Length(),
			{ valueOf: () => MS },
			new Number(MS),
			new Boolean(true),
		];
		for (const number of numbers) {
			expect(() => new kk_date(number)).toThrow(/^Invalid Date$/);
			expect(() => new kk_date(0).isSame(number)).toThrow(/^Invalid Date$/);
		}
	});

	test('objects are read by their text otherwise', () => {
		const text = (value) => new kk_date(value).format('YYYY-MM-DD HH:mm');
		expect(text(new String('23.08.2024 10:30'))).toBe('2024-08-23 10:30');
		expect(text(Buffer.from('2024-08-23 10:30'))).toBe('2024-08-23 10:30');
		expect(text({ toString: () => '23 August 2024' })).toBe('2024-08-23 00:00');
		expect(text(new Number(20240823))).toBe('2024-08-23 00:00');
		expect(text({ valueOf: () => 20240823, toString: () => '20240823' })).toBe('2024-08-23 00:00');
		expect(text(20240823n)).toBe('2024-08-23 00:00');
	});
});

describe('what is no date', () => {
	// The messages of Protocol Buffers (google-protobuf) have the text of the list of their fields: "3600" for a Duration of an hour
	test('a message whose text is a list, also when it looks like a year', () => {
		class Message {
			constructor(fields) {
				this.fields = fields;
			}
			toArray() {
				return this.fields;
			}
			toString() {
				return this.toArray().toString();
			}
		}
		for (const fields of [[3600], [2024], [20240823], [1724407200], [3600, 500000000], [2024, 8, 23], []]) {
			expect(() => new kk_date(new Message(fields))).toThrow(/^Invalid Date$/);
			expect(() => new kk_date(0).isBefore(new Message(fields))).toThrow(/^Invalid Date$/);
		}
		// (a StringValue is a text in a message)
		expect(new kk_date(new Message(['2024-08-23T10:30:00Z'])).toISOString()).toBe('2024-08-23T10:30:00.000Z');
		class Timestamp extends Message {
			toDate() {
				return new Date(this.fields[0] * 1000);
			}
		}
		expect(new kk_date(new Timestamp([1724407200])).getTime()).toBe(1724407200000);
		expect(new kk_date(moment(MS)).getTime()).toBe(MS); // (it has a toArray(), too)
	});

	const revoked = () => {
		const { proxy, revoke } = Proxy.revocable({}, {});
		revoke();
		return proxy;
	};
	const own = new RangeError('an error of the caller');
	const fail = () => {
		throw own;
	};
	class Foo {
		constructor() {
			this.year = 2024;
		}
	}
	const NO_DATES = {
		undefined: () => undefined,
		null: () => null,
		NaN: () => Number.NaN,
		Infinity: () => Number.POSITIVE_INFINITY,
		true: () => true,
		'a BigInt': () => 1724409045678n,
		'a Symbol': () => Symbol('2024-08-23'),
		'an object': () => ({ year: 2024, month: 8, day: 23 }),
		'an object without a prototype': () => Object.create(null),
		'an instance of a class': () => new Foo(),
		'a class': () => Foo,
		'a function': () => () => 2024,
		'a method': () => Date.now,
		'a Map': () => new Map([[2024, 8]]),
		'a Promise': () => Promise.resolve('2024-08-23'),
		'a list': () => [2024, 7, 23],
		'a list with a date': () => ['2024-08-23'],
		'an empty list': () => [],
		'a list of another realm': () => vm.runInNewContext('[2024, 7, 23]'),
		'a typed list': () => Uint16Array.of(2024, 7, 23),
		'the tag of a Date': () => ({ [Symbol.toStringTag]: 'Date' }),
		'a getTime() that gives no number': () => ({ [Symbol.toStringTag]: 'Date', getTime: () => '2024-08-23' }),
		'the prototype of a Date': () => Object.create(Date.prototype),
		'the prototype of a kk_date': () => Object.create(kk_date.prototype),
		'the fields of a kk_date': () => ({ detected_format: null, date: { [Symbol.toStringTag]: 'Date' } }),
		'an invalid Date': () => new Date(Number.NaN),
		'a Proxy': () => new Proxy({}, {}),
		'a Proxy of a Date': () => new Proxy(new Date(0), {}),
		'a revoked Proxy': revoked,
		'the tag of an Instant': () => ({ [Symbol.toStringTag]: 'Temporal.Instant' }),
		'an Instant that gives no number': () => ({ [Symbol.toStringTag]: 'Temporal.Instant', epochMilliseconds: '2024-08-23' }),
		'the tag of a PlainDate': () => ({ [Symbol.toStringTag]: 'Temporal.PlainDate' }),
		'the tag of a PlainDateTime': () => ({ [Symbol.toStringTag]: 'Temporal.PlainDateTime' }),
		'the tag of a PlainYearMonth': () => ({ [Symbol.toStringTag]: 'Temporal.PlainYearMonth' }),
		'the tag of a PlainTime': () => ({ [Symbol.toStringTag]: 'Temporal.PlainTime' }),
		'toString() that gives an object': () => ({ toString: () => ({}), valueOf: () => ({}) }),
		'toString() that throws': () => ({ toString: fail }),
		'toDate() that gives no Date': () => ({ toDate: () => '2024-08-23' }),
		'a getter that throws': () => ({
			get detected_format() {
				return fail();
			},
		}),
	};
	const USES = {
		constructor: (value) => new kk_date(value),
		'kk_date.immutable': (value) => new kk_date.immutable(value),
		'with options': (value) => new kk_date(value, { timezone: 'Asia/Tokyo', strict: true, disambiguation: 'later' }),
		isBefore: (value) => new kk_date(0).isBefore(value),
		isSameOrBefore: (value) => new kk_date(0).isSameOrBefore(value),
		isAfter: (value) => new kk_date(0).isAfter(value),
		isSameOrAfter: (value) => new kk_date(0).isSameOrAfter(value),
		isSame: (value) => new kk_date(0).isSame(value),
		'start of isBetween': (value) => new kk_date(0).isBetween(value, 0),
		'end of isBetween': (value) => new kk_date(0).isBetween(0, value),
		diff: (value) => new kk_date(0).diff(value, 'days'),
		'diff_range, hours': (value) => new kk_date(0).diff_range(value, 'hours'),
		'diff_range, days': (value) => new kk_date(0).diff_range(value, 'days'),
	};

	test.each(Object.entries(NO_DATES))('%s throws Invalid Date, wherever a date is taken', (_, create) => {
		for (const [name, use] of Object.entries(USES)) {
			let message = 'no error';
			try {
				use(create());
			} catch (error) {
				message = `${error.name}: ${error.message}`;
			}
			expect(`${name}: ${message}`).toBe(`${name}: Error: Invalid Date`);
			// nothing of it is left: 25:30 rolls over, which a strict parse does not allow, and is read in UTC
			expect(new kk_date('2024-02-29 25:30').toISOString()).toBe('2024-03-01T01:30:00.000Z');
		}
	});

	test('the static functions, for what is given', () => {
		for (const name of ['getTimezoneOffset', 'isDST', 'getTimezoneAbbreviation', 'getTimezoneInfo']) {
			for (const value of [Symbol('x'), Object.create(null), [2024, 7, 23], new Proxy(new Date(0), {})]) {
				expect(() => kk_date[name]('Asia/Tokyo', value)).toThrow(/^Invalid Date$/);
			}
		}
	});

	test('the error of a method of the caller is the cause', () => {
		const cause = (value) => {
			try {
				new kk_date(value);
			} catch (error) {
				return error.cause;
			}
			return 'no error';
		};
		expect(cause({ toString: fail })).toBe(own);
		expect(cause(NO_DATES['a getter that throws']())).toBe(own);
		expect(cause(revoked()).message).toContain('revoked');
		expect(cause({})).toBeUndefined();
		expect(cause('foo')).toBeUndefined();
	});

	test('with a format, a text that does not match it says so, and what has no text is no date', () => {
		expect(() => new kk_date({}, 'YYYY-MM-DD')).toThrow('Invalid format ! YYYY-MM-DD !');
		expect(() => new kk_date(null, 'YYYY-MM-DD')).toThrow('Invalid format ! YYYY-MM-DD !');
		for (const value of [Symbol('x'), Object.create(null), ['2024-08-23'], () => 2024, new Date(Number.NaN)]) {
			expect(() => new kk_date(value, 'YYYY-MM-DD')).toThrow(/^Invalid Date$/);
		}
	});

	test('methods of an object that use kk-date themselves do not change how its text is read', () => {
		const object = (text) => ({
			toString() {
				new kk_date('2024-01-15 10:00', { timezone: 'Asia/Tokyo' }).format();
				return text;
			},
		});
		// (the first one is the next day without strict, and the second one was a Friday)
		expect(() => new kk_date(object('2024-02-28 25:30'), { strict: true })).toThrow(/^Invalid Date$/);
		expect(() => new kk_date(object('Monday, 23 August 2024'), { strict: true })).toThrow(/^Invalid Date$/);
		for (const disambiguation of ['earlier', 'later']) {
			// 01:30 occurs twice on that day
			const options = { timezone: 'America/New_York', disambiguation };
			const expected = disambiguation === 'earlier' ? '2024-11-03T05:30:00.000Z' : '2024-11-03T06:30:00.000Z';
			expect(new kk_date(object('2024-11-03 01:30'), options).toISOString()).toBe(expected);
		}
	});
});

describe('an instant and a format', () => {
	const FORMATS = ['YYYY-MM-DD', 'DD.MM.YYYY HH:mm', 'YYYYMMDD', 'YYYY', 'HH:mm', 'dddd', 'MMMM YYYY', 'Do MMM YYYY'];

	test('the format is ignored, like by moment: there is no text that could match it', () => {
		const instants = [new Date(MS), new kk_date(new Date(MS)), new kk_date.immutable(new Date(MS)), vm.runInNewContext(`new Date(${MS})`)];
		for (const create of Object.values(LIBRARIES)) {
			instants.push(create(MS));
		}
		expect(instants.length).toBe(10);
		for (const format of FORMATS) {
			const expected = moment(new Date(MS), format, true).valueOf();
			expect(expected).toBe(MS);
			for (const instant of instants) {
				for (const options of [undefined, true, { strict: true }, { timezone: 'Asia/Tokyo', disambiguation: 'later' }]) {
					expect(new kk_date(instant, format, options).getTime()).toBe(expected);
				}
			}
		}
		expect(new kk_date(new Date(MS), 'YYYY-MM-DD').detected_format).toBe('now');
		expect(new kk_date(new kk_date(new Date(MS)), 'YYYY-MM-DD').detected_format).toBe('kkDate');
		expect(new kk_date(new Date(MS), 'DD.MM.YYYY', { timezone: 'Asia/Tokyo' }).format('YYYY-MM-DD HH:mm')).toBe('2024-08-23 19:30');
	});

	test('also one the constructor does not take for texts', () => {
		expect(new kk_date(new Date(MS), 'YYYY-[W]WW').getTime()).toBe(MS);
		expect(() => new kk_date('2024-W34', 'YYYY-[W]WW')).toThrow('Unsupported Format! YYYY-[W]WW !');
	});

	test('the global strict setting does not matter either', () => {
		kk_date.config({ strict: true });
		expect(new kk_date(new Date(MS), 'YYYY-MM-DD').getTime()).toBe(MS);
	});

	test.each(implementations)('objects of Temporal (%s)', (_, Temporal) => {
		const instant = Temporal.Instant.fromEpochMilliseconds(MS);
		const plain = Temporal.PlainDateTime.from('2024-08-05T10:30:45.678');
		kk_date.config({ timezone: 'Asia/Tokyo' });
		// ('YYYY-DD-MM' would read the text of the PlainDate as 8 May)
		for (const format of [...FORMATS, 'YYYY-DD-MM']) {
			for (const options of [undefined, true]) {
				expect(new kk_date(instant, format, options).getTime()).toBe(MS);
				expect(new kk_date(instant.toZonedDateTimeISO('UTC'), format, options).getTime()).toBe(MS);
				expect(new kk_date(plain, format, options).getTime()).toBe(plain.toZonedDateTime('Asia/Tokyo').epochMilliseconds);
				expect(new kk_date(plain.toPlainDate(), format, options).getTime()).toBe(plain.toPlainDate().toZonedDateTime('Asia/Tokyo').epochMilliseconds);
			}
		}
	});

	test('a number and the text of an object still have to match it', () => {
		expect(new kk_date(20240823, 'YYYYMMDD').getTime()).toBe(Date.UTC(2024, 7, 23));
		expect(new kk_date(2024, 'YYYY', true).getTime()).toBe(Date.UTC(2024, 0, 1));
		expect(new kk_date(20240823n, 'YYYYMMDD').getTime()).toBe(Date.UTC(2024, 7, 23));
		expect(() => new kk_date(MS, 'YYYY-MM-DD')).toThrow('Invalid format ! YYYY-MM-DD !');
		expect(new kk_date(new String('08/23/2024'), 'MM/DD/YYYY').getTime()).toBe(Date.UTC(2024, 7, 23));
		expect(() => new kk_date(new String('30/02/2024'), 'DD/MM/YYYY')).toThrow(/^Invalid Date$/);
		expect(new kk_date(new String('23.02.2024 25:30'), 'DD.MM.YYYY HH:mm').getTime()).toBe(Date.UTC(2024, 1, 24, 1, 30));
		expect(() => new kk_date(new String('23.02.2024 25:30'), 'DD.MM.YYYY HH:mm', true)).toThrow(/^Invalid Date$/);
		class LocalDate {
			toString() {
				return '2024-05-03';
			}
		}
		expect(new kk_date(new LocalDate(), 'YYYY-DD-MM').getTime()).toBe(Date.UTC(2024, 2, 5));
	});
});

describe('isValid() with what is neither a text nor a number', () => {
	const inputs = [
		['a symbol', Symbol('2024-08-23'), 'Invalid Date'],
		['an object without a prototype', Object.create(null), 'Invalid Date'],
		['a list with one text', ['2024-08-23'], 'Invalid Date'],
		['an object whose toString() throws', { toString: () => JSON.parse('') }, 'Invalid Date'],
		['undefined', undefined, 'Invalid format ! DD MMMM YYYY !'],
		['null', null, 'Invalid format ! DD MMMM YYYY !'],
	];

	// a predefined format, one with names, one of its own, and a weekday alone take different ways
	test.each(inputs)('%s is not valid, as for the constructor', (_, input, message) => {
		for (const format of ['YYYY-MM-DD', 'DD MMMM YYYY', 'YYYY-MM-DD HH:mm Z', 'dddd']) {
			expect(kk_date.isValid(input, format)).toBe(false);
			expect(kk_date.isValid(input, format, true)).toBe(false);
		}
		expect(() => new kk_date(input, 'DD MMMM YYYY')).toThrow(message);
	});

	test('a Date is not valid either: it has no text (the constructor ignores the format of one)', () => {
		expect(kk_date.isValid(new Date(0), 'YYYY-MM-DD')).toBe(false);
		expect(kk_date.isValid(new Date(0), 'DD MMMM YYYY', true)).toBe(false);
	});

	test('a number and a boxed text still are what they say', () => {
		expect(kk_date.isValid(20240823, 'YYYYMMDD')).toBe(true);
		expect(kk_date.isValid(2024, 'YYYY')).toBe(true);
		expect(kk_date.isValid(new String('2024-08-23'), 'YYYY-MM-DD')).toBe(true);
	});
});

// Like a LocalDate of a library that has toDate(): its Date is midnight in a timezone that can be 26 hours from the one texts are read in
test('a calendar date stays its day, in whatever timezone its toDate() has made a Date of it', () => {
	const at = (hours) => ({ toString: () => '2024-08-23', toDate: () => new Date(Date.UTC(2024, 7, 23) - hours * 3600000) });
	for (const timezone of ['UTC', 'Pacific/Kiritimati', 'Etc/GMT+12']) {
		kk_date.config({ timezone });
		for (const hours of [-12, -5, 0, 3, 9, 13, 14]) {
			expect(`${timezone} ${hours} ${new kk_date(at(hours)).format('YYYY-MM-DD HH:mm')}`).toBe(`${timezone} ${hours} 2024-08-23 00:00`);
		}
	}
});

// The settings a text is read with are those of the call, not what an object makes of them while it gives its text
describe('an object that changes the settings while it is read', () => {
	const changing = (settings, text) => ({
		toString() {
			kk_date.config(settings);
			return text;
		},
	});

	beforeEach(() => {
		kk_date.config({ timezone: 'America/New_York' });
	});

	afterEach(() => {
		kk_date.caching({ status: false });
		kk_date.config({ timezone: SYSTEM_TIMEZONE, strict: false, disambiguation: 'compatible' });
	});

	test('strict', () => {
		expect(new kk_date(changing({ strict: true }, '29.02.2024 25:30')).format('YYYY-MM-DD')).toBe('2024-03-01');
		// (from now on it is)
		expect(() => new kk_date(changing({ strict: false }, '29.02.2024 25:30'))).toThrow(new Error('Invalid Date'));
	});

	test('disambiguation', () => {
		// 01:30 occurs twice, in summer time first
		expect(new kk_date(changing({ disambiguation: 'later' }, '2024-11-03 01:30')).toISOString()).toBe('2024-11-03T05:30:00.000Z');
		expect(new kk_date(changing({ disambiguation: 'compatible' }, '2024-11-03 01:30')).toISOString()).toBe('2024-11-03T06:30:00.000Z');
	});

	test('what is kept of it is kept as it was read', () => {
		kk_date.caching({ status: true });
		new kk_date(changing({ strict: true }, '29.02.2024 25:30'));
		kk_date.config({ strict: false });
		expect(new kk_date('29.02.2024 25:30').format('YYYY-MM-DD')).toBe('2024-03-01');
		expect(kk_date.caching_status()).toMatchObject({ totalHits: 1, totalMisses: 1 });
	});
});

// Everything that takes a date
const USES = [
	(value) => new kk_date(value),
	(value) => new kk_date.immutable(value),
	(value) => new kk_date(value, { timezone: 'Asia/Tokyo', strict: true }),
	(value) => new kk_date(0).isBefore(value),
	(value) => new kk_date(0).diff(value, 'days'),
];

// The source code of a function is its text: "() => '23 August 2024'" was 23 August 2024. (The function in object-inputs.test.js has only a
// year in its source, which is no date next to other signs, whatever is done with functions)
test('a function is no date, also when there is one in its source code', () => {
	for (const value of [() => '23 August 2024', () => 'August 23, 2024', () => '8/23/2024']) {
		// (Date reads the text)
		expect(new Date(String(value)).getTime()).not.toBeNaN();
		for (const use of USES) {
			expect(() => use(value)).toThrow(/^Invalid Date$/);
		}
	}
});

// "2024,7,23" is no date as a text either: a list has to have one item to tell whether it is still taken for its text
test.each([
	['a typed list with a year', () => Uint16Array.of(2024)],
	['a typed list with the digits of a date', () => Uint32Array.of(20240823)],
	['a list of another realm with a date', () => vm.runInNewContext("['2024-08-23']")],
	['a list with a text of its own', () => Object.assign([], { toString: () => '2024-08-23' })],
])('%s is no date, though its text is one', (_, create) => {
	expect(new kk_date(String(create())).get('years')).toBe(2024);
	for (const use of USES) {
		expect(() => use(create())).toThrow(/^Invalid Date$/);
	}
});
