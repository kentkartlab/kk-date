const { describe, test, expect, afterAll, beforeEach } = require('@jest/globals');
const kk_date = require('../index');
const { format_types } = require('../constants');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
// the system timezone takes the local-Date fast paths, any other zone the generic wall-clock path
const ZONES = [SYSTEM_TIMEZONE, 'Pacific/Chatham'];
// the units of set(); 'weeks' is one of the others only
const UNITS = ['milliseconds', 'seconds', 'minutes', 'hours', 'days', 'months', 'quarters', 'years'];
const DAY = 86400000;
const MAX_MS = 8.64e15; // the last instant a Date can hold

beforeEach(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
});

// Contract: invalid input throws immediately; an instance is never left holding an invalid date.
function expectRejected(operation, message, start = '2024-01-31 10:20:30') {
	const date = new kk_date(start);
	const before = date.getTime();
	expect(() => operation(date)).toThrow(message);
	expect(date.getTime()).toBe(before);
}

describe.each(ZONES)('results outside the range of Date throw and leave the instance unchanged (%s)', (zone) => {
	beforeEach(() => {
		kk_date.config({ timezone: zone });
	});

	test.each(UNITS)("set('%s') with a value that is not a finite number", (unit) => {
		for (const value of [Number.NaN, undefined, 'abc', {}, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1e20]) {
			expectRejected((date) => date.set(unit, value), 'Invalid Date');
		}
	});

	// The setters of Date make a number of everything: null, '' and [] are 0 there, true and [1] are 1. set('years', null)
	// was the year 0, set('days', '') the last day of the month before.
	test.each(UNITS)("set('%s') with a value that only Date takes for a number", (unit) => {
		const values = [null, '', ' ', '\t', true, false, [], [5], ['5'], new Date(5), new Number(5), Symbol('5'), 5n, () => 5, { valueOf: () => 5 }];
		for (const value of values) {
			expectRejected((date) => date.set(unit, value), 'Invalid Date');
		}
	});

	test.each(UNITS)("set('%s') with a text that is no number", (unit) => {
		for (const value of ['5 hours', 'Infinity', 'NaN', '1,5', '--5', '5n', '\u0665', '\u00a0', '9'.repeat(400)]) {
			expectRejected((date) => date.set(unit, value), 'Invalid Date');
		}
	});

	test.each([...UNITS, 'weeks'])("add('%s') past the last representable instant", (unit) => {
		for (const amount of [1e20, -1e20, Number.MAX_VALUE]) {
			expectRejected((date) => date.add(amount, unit), 'Invalid Date');
		}
	});

	test('add() with a duration that leaves the range', () => {
		expectRejected((date) => date.add(kk_date.duration(300000, 'years')), 'Invalid Date');
	});

	// the last instant is 00:00:00.000 UTC, so every period containing it ends after it (a millisecond is its own period)
	test.each([...UNITS.filter((unit) => unit !== 'milliseconds'), 'weeks'])('endOf %s past the last instant', (unit) => {
		expectRejected((date) => date.endOf(unit), 'Invalid Date', MAX_MS);
	});

	// not 'days': the range starts exactly at the start of a UTC day
	test.each(['weeks', 'months', 'quarters', 'years'])('startOf %s before the first instant', (unit) => {
		expectRejected((date) => date.startOf(unit), 'Invalid Date', -MAX_MS);
	});

	test('the ends of the range themselves are reachable', () => {
		const last = new kk_date(MAX_MS - 5000);
		expect(last.add(5, 'seconds').getTime()).toBe(MAX_MS);
		expect(() => last.add(1, 'seconds')).toThrow('Invalid Date');
		// in units of the calendar, too, whatever the wall clock shows there
		expect(new kk_date(MAX_MS - 3 * DAY).add(2, 'days').getTime()).toBe(MAX_MS - DAY);
		expect(new kk_date(-MAX_MS + 3 * DAY).add(-2, 'days').getTime()).toBe(-MAX_MS + DAY);
		expect(new kk_date(MAX_MS - 3 * DAY).add(3, 'days').getTime()).toBe(MAX_MS);
		expect(new kk_date(-MAX_MS + 3 * DAY).add(-3, 'days').getTime()).toBe(-MAX_MS);
	});

	test('an instance made invalid through its Date is rejected by every operation', () => {
		const invalid = () => {
			const date = new kk_date('2024-01-31 10:20:30');
			date.getDate().setTime(Number.NaN);
			return date;
		};
		expect(() => invalid().set('days', 1)).toThrow('Invalid Date');
		expect(() => invalid().add(1, 'days')).toThrow('Invalid Date');
		for (const unit of [...UNITS, 'weeks']) {
			expect(() => invalid().startOf(unit)).toThrow('Invalid Date');
			expect(() => invalid().endOf(unit)).toThrow('Invalid Date');
		}
	});

	test('set() reads the number in a text, and takes the integer part of a fraction', () => {
		const date = (type, value) => new kk_date('2024-01-31 10:20:30').set(type, value).format('YYYY-MM-DD HH:mm:ss');
		expect(date('hours', '5')).toBe('2024-01-31 05:20:30');
		expect(date('hours', '05')).toBe('2024-01-31 05:20:30');
		// all that Number() reads, as up to 5.2.0
		expect(date('hours', ' 5 ')).toBe('2024-01-31 05:20:30');
		expect(date('hours', '1e1')).toBe('2024-01-31 10:20:30');
		expect(date('hours', '0x10')).toBe('2024-01-31 16:20:30');
		expect(date('hours', '.5')).toBe('2024-01-31 00:20:30');
		expect(date('hours', '+5')).toBe('2024-01-31 05:20:30');
		expect(date('hours', '-1')).toBe('2024-01-30 23:20:30');
		expect(date('hours', '5.9')).toBe('2024-01-31 05:20:30');
		expect(date('hours', 5.9)).toBe('2024-01-31 05:20:30');
		expect(date('hours', -0.5)).toBe('2024-01-31 00:20:30');
		expect(date('days', 0)).toBe('2023-12-31 10:20:30');
		expect(date('months', '1')).toBe('2024-02-29 10:20:30');
		expect(date('quarters', '2')).toBe('2024-04-30 10:20:30');
		expect(date('quarters', 2.9)).toBe('2024-04-30 10:20:30');
		expect(date('years', '2025')).toBe('2025-01-31 10:20:30');
		expect(new kk_date('2024-01-31 10:20:30').set('milliseconds', '45').format('ss.SSS')).toBe('30.045');
	});
});

test.each(['YYYY-MM-DD', 'x', 'X', null])('format(%j) of an instance whose date was made invalid from outside throws', (template) => {
	const date = new kk_date('2024-01-31 10:20:30');
	date.format(template);
	date.getDate().setTime(Number.NaN);
	expect(() => date.format(template)).toThrow('Invalid Date');
	date.date = undefined;
	expect(() => date.format(template)).toThrow('Invalid Date');
});

describe('names every object inherits are not units', () => {
	// 'constructor' in {} is true: a plain table lookup finds Object.prototype members
	test.each(['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__'])('%s', (name) => {
		expectRejected((date) => date.add(1, name), `Invalid unit for add: ${name}. Must be`);
		expectRejected((date) => date.add(0, name), `Invalid unit for add: ${name}. Must be`);
		expectRejected((date) => date.set(name, 1), `Invalid unit for set: ${name}. Must be`);
		expectRejected((date) => date.get(name), `Invalid unit for get: ${name}. Must be`);
		expectRejected((date) => date.startOf(name), `Invalid unit for startOf: ${name}. Must be`);
		expectRejected((date) => date.endOf(name), `Invalid unit for endOf: ${name}. Must be`);
		expectRejected((date) => date.isBetween('2024-01-01', '2024-03-01', name), `Invalid unit for isBetween: ${name}. Must be`);
		for (const method of ['isBefore', 'isSameOrBefore', 'isSame', 'isSameOrAfter', 'isAfter']) {
			expectRejected((date) => date[method]('2024-01-31', name), `Invalid unit for ${method}: ${name}. Must be`);
		}
		expectRejected((date) => date.diff('2024-03-01', name), `Invalid unit for diff: ${name}. Must be`);
		expect(() => kk_date.duration(5, name)).toThrow(`Invalid unit for duration: ${name}. Must be`);
		// (a template like every other one: some have a token in them, as the s of 'constructor')
		const reason = ['valueOf', '__proto__'].includes(name) ? 'Unsupported Format!' : 'Invalid format !';
		expect(() => new kk_date('2024-01-31', name)).toThrow(`${reason} ${name} !`);
		expect(() => new kk_date('2024-01-31', `[${name}]`)).toThrow(`Unsupported Format! [${name}] !`);
	});

	test('a wrong unit is reported before a wrong value', () => {
		expect(() => new kk_date('2024-01-31').set('bogus', Number.NaN)).toThrow('Invalid unit for set: bogus. Must be');
		expect(() => new kk_date('2024-01-31').set('bogus', null)).toThrow('Invalid unit for set: bogus. Must be');
		expect(() => new kk_date('2024-01-31').add(1e20, 'bogus')).toThrow('Invalid unit for add: bogus. Must be');
	});
});

describe('an invalid native Date as the other date', () => {
	test.each(['isBefore', 'isSameOrBefore', 'isAfter', 'isSameOrAfter', 'isSame', 'diff'])('%s throws', (method) => {
		// strings and isBetween() already threw; an invalid Date used to compare as false
		expectRejected((date) => date[method](new Date(Number.NaN), 'days'), 'Invalid Date');
		expectRejected((date) => date[method]('not a date', 'days'), 'Invalid Date');
	});

	test('a valid native Date still compares', () => {
		const date = new kk_date('2024-01-31 10:00:00');
		expect(date.isSame(new Date(date.getTime()))).toBe(true);
		expect(date.isBefore(new Date(date.getTime() + 1))).toBe(true);
		expect(date.isAfter(new Date(date.getTime() + 1))).toBe(false);
	});
});

describe('an input that does not match the format', () => {
	// names of one word, of several, with a digit, a hyphen or a joiner; what is no text; what looks like the pattern of a name
	const NAMES = [
		'Monday',
		'Foo',
		'segunda-feira',
		'thứ hai',
		'Th 2',
		'יום שני',
		'سه‌شنبه',
		'1月',
		'tháng 10',
		'févr.',
		'e hënë',
		'P1',
		'constructor',
		'__proto__',
	];
	const NUMBERS = ['', '0', '15', '2024', '15.', '99th', '2024-08-23', '10:30', '\u0660\u0661'];
	const OTHERS = [undefined, null, Number.NaN, 0, -1, 20240823, true, {}, [], ['Monday'], Symbol('Monday'), Object.create(null), () => 'Monday'];
	const THROWING = {
		toString() {
			throw new RangeError('no text');
		},
	};

	test.each(Object.keys(format_types))('%s throws an error of kk-date, or is read', (format) => {
		const texts = NAMES.flatMap((name) =>
			NUMBERS.flatMap((number) => [name, `${number} ${name}`, `${name} ${number}`, `${number} ${name} 2024`, `${name}, 15 ${name} ${number}`]),
		);
		const messages = new Set();
		for (const input of [
			...texts,
			...texts.map((text) => text.normalize('NFD')),
			...NUMBERS,
			'x'.repeat(200),
			`${'e hënë '.repeat(40)}2024`,
			...OTHERS,
			THROWING,
		]) {
			for (const options of [undefined, { strict: true }]) {
				try {
					expect(new kk_date(input, format, options).getTime()).not.toBeNaN();
				} catch (error) {
					messages.add(`${error.name}: ${error.message}`);
				}
			}
		}
		expect([...messages].filter((message) => !['Error: Invalid Date', `Error: Invalid format ! ${format} !`].includes(message))).toEqual([]);
		expect(messages.size).toBeGreaterThan(0);
		// the format reads what it prints
		expect(new kk_date(String(new kk_date('2024-08-05 10:20:30').format(format)), format).getTime()).not.toBeNaN();
	});
});

// What has no text of its own used to end in an error of the engine: "Cannot convert a Symbol value to a string"
describe.each([
	['a symbol', Symbol('x'), 'Symbol(x)'],
	['an object without a prototype', Object.create(null), '[object Object]'],
])('%s where a timezone belongs', (_name, value, shown) => {
	const date = () => new kk_date('2024-08-23 10:30');

	test('is no timezone', () => {
		const message = `Invalid timezone: ${shown}`;
		for (const call of [
			() => kk_date.checkTimezone(value),
			() => kk_date.setTimezone(value),
			() => kk_date.setUserTimezone(value),
			() => kk_date.config({ timezone: value }),
			() => kk_date.prepare({ timezones: [value] }),
			() => kk_date.getTimezoneOffset(value),
			() => date().tz(value),
			() => date().config({ timezone: value }),
			() => new kk_date('2024-08-23', { timezone: value }),
		]) {
			expect(call).toThrow(new Error(message));
		}
		expect(() => kk_date.getTimezoneInfo(value)).toThrow(new Error(`Failed to get timezone info for ${shown}: ${message}`));
		expect(() => kk_date.convertToTimezone(new Date(0), value)).toThrow(new Error(`Failed to convert timezone: ${message}`));
	});
});

test('a symbol is no unit', () => {
	const value = Symbol('x');
	const date = () => new kk_date('2024-08-23 10:30');
	expect(() => date().startOf(value)).toThrow('Invalid unit for startOf: Symbol(x) (symbol). Must be');
	expect(() => date().endOf(value)).toThrow('Invalid unit for endOf: Symbol(x) (symbol). Must be');
	expect(() => date().add(1, value)).toThrow('Invalid unit for add: Symbol(x) (symbol). Must be');
	expect(() => date().set(value, 1)).toThrow('Invalid unit for set: Symbol(x) (symbol). Must be');
	expect(() => date().get(value)).toThrow('Invalid unit for get: Symbol(x) (symbol). Must be');
	expect(() => date().diff('2024-08-24', value)).toThrow('Invalid unit for diff: Symbol(x) (symbol). Must be');
	expect(() => date().isBetween('2024-08-22', '2024-08-24', value)).toThrow('Invalid unit for isBetween: Symbol(x) (symbol). Must be');
	expect(() => kk_date.duration(1, value)).toThrow('Invalid unit for duration: Symbol(x) (symbol). Must be');
});

// Without strict mode, an assignment to a frozen object is ignored without a word: add(1, 'days') gave the same day
test('a frozen instance cannot be changed, and says so', () => {
	const date = Object.freeze(new kk_date('2024-08-23 10:30'));
	const changes = {
		add: () => date.add(1, 'days'),
		set: () => date.set('days', 1),
		startOf: () => date.startOf('days'),
		endOf: () => date.endOf('days'),
		tz: () => date.tz('Asia/Tokyo'),
		config: () => date.config({ locale: 'tr' }),
	};
	for (const [method, change] of Object.entries(changes)) {
		let error = 'no error';
		try {
			change();
		} catch ({ name, message }) {
			error = `${name} ${message}`;
		}
		// (the class of the error is that of another realm in Jest)
		expect(`${method}: ${error}`).toMatch(/: TypeError .*read only property/);
	}
	expect(date.format('YYYY-MM-DD HH:mm')).toBe('2024-08-23 10:30');
	// (an amount that rounds to nothing changes nothing)
	expect([date.add(0, 'days'), date.add(0.4, 'days'), date.add(-0.04, 'years')]).toEqual([date, date, date]);
	// the immutable class gives new instances
	const immutable = Object.freeze(new kk_date.immutable('2024-08-23 10:30'));
	expect(immutable.add(1, 'days').format('YYYY-MM-DD HH:mm')).toBe('2024-08-24 10:30');
});

test('a broken duration is a wrong amount', () => {
	for (const amount of [{ $kk_date: null }, { $kk_date: {} }, { $kk_date: 5 }, {}]) {
		expect(() => new kk_date('2024-01-15').add(amount)).toThrow(/^Invalid amount for add: \[object Object\] \(object\)$/);
	}
});

test('a symbol is no text, whatever is in it', () => {
	expect(kk_date.isValid('Symbol(23)', '[Symbol](DD)')).toBe(true);
	expect(kk_date.isValid(Symbol('23'), '[Symbol](DD)')).toBe(false);
});

// A list with one name is this name as the key of an object, but equal to none: add(1, ['days']) was a month
describe('a unit is a text', () => {
	const METHODS = {
		add: (date, unit) => date.add(1, unit),
		set: (date, unit) => date.set(unit, 1),
		get: (date, unit) => date.get(unit),
		diff: (date, unit) => date.diff('2024-08-24', unit),
		diff_range: (date, unit) => date.diff_range('2024-08-24', unit),
		isBetween: (date, unit) => date.isBetween('2024-01-01', '2024-02-01', unit),
		startOf: (date, unit) => date.startOf(unit),
		endOf: (date, unit) => date.endOf(unit),
		duration: (_, unit) => kk_date.duration(1, unit),
	};

	// (the type is in the message, which would say that "days" has to be one of … "days" …)
	test.each(Object.entries(METHODS))('%s()', (method, call) => {
		// (in both ways to calculate a period, and for all kinds of units)
		for (const timezone of [SYSTEM_TIMEZONE, 'Asia/Tokyo']) {
			const date = new kk_date('2024-01-15').tz(timezone);
			for (const name of ['days', 'months', 'hours']) {
				for (const unit of [[name], new String(name), { toString: () => name }]) {
					expect(() => call(date, unit)).toThrow(`Invalid unit for ${method}: ${name} (object). Must be one of: `);
				}
			}
			if (method !== 'isBetween') {
				// (which compares milliseconds then)
				expect(() => call(date, undefined)).toThrow(`Invalid unit for ${method}: undefined. Must be one of: `);
			}
			expect(() => call(date, null)).toThrow(`Invalid unit for ${method}: null. Must be one of: `);
			expect(() => call(date, 5)).toThrow(`Invalid unit for ${method}: 5 (number). Must be one of: `);
		}
	});
});

describe('the message of a wrong argument', () => {
	const revoked = () => {
		const { proxy, revoke } = Proxy.revocable({}, {});
		revoke();
		return proxy;
	};
	const broken = {
		toString() {
			throw new Error('of the caller');
		},
		get [Symbol.toStringTag]() {
			throw new Error('of the caller, too');
		},
	};

	test('is there for a value that has no text at all', () => {
		const date = new kk_date('2024-01-15');
		for (const value of [revoked(), broken]) {
			expect(() => date.add(1, value)).toThrow(/^Invalid unit for add: \(object\)\. Must be one of: /);
			expect(() => date.startOf(value)).toThrow(/^Invalid unit for startOf: \(object\)\. Must be one of: /);
			expect(() => kk_date.duration(value, 'days')).toThrow(/^Invalid amount for duration: \(object\)$/);
			expect(() => kk_date.duration(1, value)).toThrow(/^Invalid unit for duration: \(object\)\. Must be one of: /);
			expect(() => kk_date.checkTimezone(value)).toThrow(/^Invalid timezone: \(object\)$/);
		}
	});

	test('does not have the whole of a long text in it', () => {
		const date = new kk_date('2024-01-15');
		const text = 'x'.repeat(100000);
		expect(() => date.add(text, 'days')).toThrow(new Error(`Invalid amount for add: ${'x'.repeat(100)}… (string)`));
		expect(() => date.startOf(text)).toThrow(`Invalid unit for startOf: ${'x'.repeat(100)}…. Must be one of: `);
		expect(() => date.add('x'.repeat(100), 'days')).toThrow(new Error(`Invalid amount for add: ${'x'.repeat(100)} (string)`));
	});
});

// (only the lengths are compared: a message of millions of characters would be too much for the report of a failed test, too)
test('the message of a wrong argument is short, however long the argument is', () => {
	const date = new kk_date('2024-01-15');
	const lengthOf = (run) => {
		try {
			run();
		} catch ({ message }) {
			return message.length;
		}
		return 'no error';
	};
	const calls = {
		'an amount of add()': (text) => date.add(text, 'days'),
		'a unit of add()': (text) => date.add(1, text),
		'a unit of startOf()': (text) => date.startOf(text),
		'a unit of get()': (text) => date.get(text),
		'an amount of duration()': (text) => kk_date.duration(text, 'days'),
		'a unit of duration()': (text) => kk_date.duration(1, text),
		'the timezone of tz()': (text) => date.clone().tz(text),
		'the timezone of config()': (text) => kk_date.config({ timezone: text }),
		'the timezone of setTimezone()': (text) => kk_date.setTimezone(text),
		'the timezone of checkTimezone()': (text) => kk_date.checkTimezone(text),
		'the timezone of getTimezoneOffset()': (text) => kk_date.getTimezoneOffset(text),
		'the timezone of prepare()': (text) => kk_date.prepare({ timezones: [text] }),
		'the timezone of the constructor': (text) => new kk_date('2024-01-15', { timezone: text }),
		'the format of the constructor': (text) => new kk_date('2024-01-15', text),
	};
	for (const [name, call] of Object.entries(calls)) {
		const whole = lengthOf(() => call('x'.repeat(100)));
		expect([name, whole > 100 && whole < 300]).toEqual([name, true]);
		// one character more is an ellipsis, and so is a million
		const cut = [101, 5000, 1000000].map((length) => lengthOf(() => call('x'.repeat(length))));
		expect([name, ...cut]).toEqual([name, whole + 1, whole + 1, whole + 1]);
	}
	// (it has the message of checkTimezone() in it)
	expect(lengthOf(() => kk_date.getTimezoneInfo('x'.repeat(1000000)))).toBeLessThan(300);
});
