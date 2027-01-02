const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const assert = require('node:assert');
const util = require('node:util');
const kk_date = require('../index');
const { runInZone } = require('./helpers/run-in-zone');

// Whoever compares, freezes or watches the dates of a program (assertions, stores such as Vuex and Redux,
// reactive objects of Vue) must not notice that a date has been read.
const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const reset = () => kk_date.config({ timezone: 'UTC', locale: 'en', weekStartDay: 0 });
beforeEach(reset);
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE }));

const CHANGING = ['add', 'set', 'startOf', 'endOf', 'tz', 'config'];
const TEMPLATE = 'dddd, DD MMMM YYYY HH:mm:ss.SSS Z z w gggg e';
// every other method of the class, with its arguments
const READING = {
	getTime: [],
	_getTimestamp: ['2024-08-24'],
	isBefore: ['2024-08-24', 'weeks'],
	isSameOrBefore: ['2024-08-24', 'weeks'],
	isAfter: ['2024-08-24', 'weeks'],
	isSameOrAfter: ['2024-08-24', 'weeks'],
	isSame: ['2024-08-24', 'weeks'],
	isBetween: ['2024-08-01', '2024-08-24', 'weeks'],
	toString: [],
	toDateString: [],
	toISOString: [],
	toJSON: [],
	toUTCString: [],
	toLocaleDateString: [{ dateStyle: 'full' }],
	toLocaleString: [],
	toLocaleTimeString: [],
	toTimeString: [],
	valueOf: [],
	valueOfLocal: [],
	diff: ['2024-08-24', 'days', true],
	diff_range: ['2024-08-26', 'days', TEMPLATE],
	get: ['hours'],
	format: [TEMPLATE],
	isValid: [],
	getDate: [],
	clone: [],
	toTemporalInstant: [],
	duration: [90],
	getTimezoneInfo: [],
	isDST: [],
	getTimezoneAbbreviation: [],
	fromNow: [],
};

function read(date, name) {
	if (name === 'toTemporalInstant' && globalThis.Temporal === undefined) {
		expect(() => date.toTemporalInstant()).toThrow('toTemporalInstant() requires Temporal');
		return;
	}
	date[name](...READING[name]);
}

const INSTANCES = {
	'without settings': () => new kk_date('2024-08-23 10:30:15'),
	'with settings': () => new kk_date('2024-08-23 10:30:15').tz('Asia/Tokyo').config({ locale: 'tr', weekStartDay: 1 }),
};

test('the list of methods is complete', () => {
	const methods = Object.getOwnPropertyNames(kk_date.prototype).filter((name) => name !== 'constructor');
	expect([...Object.keys(READING), ...CHANGING].sort()).toEqual(methods.sort());
});

describe.each(Object.entries(INSTANCES))('reading an instance %s changes nothing', (_, create) => {
	// reports every write to the instance and to the objects in it, like the observers of Vue do
	function observed(target, writes) {
		return new Proxy(target, {
			get(object, key) {
				const value = object[key];
				const own = Object.getOwnPropertyDescriptor(object, key);
				const wrap = own?.configurable && value?.constructor === Object;
				return wrap ? observed(value, writes) : value;
			},
			set(object, key, value) {
				writes.push(key);
				object[key] = value;
				return true;
			},
			defineProperty(object, key, descriptor) {
				writes.push(key);
				return Reflect.defineProperty(object, key, descriptor);
			},
			deleteProperty(object, key) {
				writes.push(key);
				return Reflect.deleteProperty(object, key);
			},
		});
	}

	test.each(Object.keys(READING))('%s()', (name) => {
		const date = create();
		const own = Object.getOwnPropertyDescriptors(date);
		const writes = [];
		// twice, with other global settings: they are looked up again
		read(observed(date, writes), name);
		kk_date.config({ locale: 'de', timezone: 'America/New_York', weekStartDay: 6 });
		read(observed(date, writes), name);
		expect(writes).toEqual([]);
		expect(Object.getOwnPropertyDescriptors(date)).toEqual(own);
	});

	test('the observer sees the writes of a method that changes the date', () => {
		const writes = [];
		observed(create(), writes).add(1, 'days');
		expect(writes).toContain('date');
	});

	test('two equal dates stay equal, however one of them has been read', () => {
		const date = create();
		const other = create();
		assert.deepStrictEqual(date, other);
		for (const name of Object.keys(READING)) {
			read(date, name);
			assert.deepStrictEqual(date, other, name);
			assert.deepEqual(date, other, name);
			expect(util.isDeepStrictEqual(date, other)).toBe(true);
			expect(date).toEqual(other);
			expect(date).toStrictEqual(other);
			expect(util.inspect(date)).toBe(util.inspect(other));
			expect({ ...date }).toStrictEqual({ ...other });
		}
		expect(util.isDeepStrictEqual(date, create().add(1, 'milliseconds'))).toBe(false);
	});
});

test('dates with other settings are not equal, those with the same are', () => {
	const date = () => new kk_date('2024-08-23 10:30');
	assert.notDeepStrictEqual(date(), date().tz('Asia/Tokyo'));
	assert.notDeepStrictEqual(date().config({ locale: 'tr' }), date().config({ locale: 'de' }));
	assert.notDeepStrictEqual(date().config({ weekStartDay: 0 }), date());
	const straight = date().config({ timezone: 'Asia/Tokyo', locale: 'tr' });
	const detour = date().tz('Europe/Paris').config({ locale: 'de' });
	detour.format(TEMPLATE);
	detour.config({ locale: 'tr' }).tz('Asia/Tokyo');
	assert.deepStrictEqual(detour, straight);
	expect(detour.format(TEMPLATE)).toBe(straight.format(TEMPLATE));
});

test('an instance shows what it is made of, and nothing internal', () => {
	const date = new kk_date('2024-08-23 10:30').tz('Asia/Tokyo');
	date.format();
	const settings = { timezone: 'Asia/Tokyo', locale: undefined, weekStartDay: undefined };
	expect(Object.keys(date).sort()).toEqual(['date', 'detected_format', 'temp_config']);
	expect({ ...date }).toStrictEqual({ detected_format: 'YYYY-MM-DD HH:mm', temp_config: settings, date: new Date(Date.UTC(2024, 7, 23, 10, 30)) });
	expect(JSON.stringify({ date })).toBe('{"date":"2024-08-23T10:30:00.000Z"}');
	expect(new kk_date(structuredClone(date)).getTime()).toBe(Date.UTC(2024, 7, 23, 10, 30));
	expect(util.inspect(date)).not.toContain('sig');
});

describe('frozen dates', () => {
	// The files of the library are no strict code in Node.js, where a write to a frozen object is ignored; in
	// every bundle that consists of ES modules they are, and it throws.
	test('can be read in strict code, also after a change of the global settings', () => {
		const asStrictCode = `const { prototype } = require('node:module');
			const compile = prototype._compile;
			prototype._compile = function (code, ...rest) { return compile.call(this, "'use strict';" + code, ...rest); }`;
		const script = `const deepFreeze = (object) => {
				for (const key of Reflect.ownKeys(object)) {
					const value = object[key];
					if ((value && typeof value === 'object') || typeof value === 'function') deepFreeze(value);
				}
				return Object.freeze(object);
			};
			const texts = [];
			for (const freeze of [Object.freeze, deepFreeze]) {
				const dates = [new kk_date('2024-08-23T10:30:00Z'), new kk_date('2024-08-23T10:30:00Z').tz('Asia/Tokyo')].map(freeze);
				for (const config of [{ locale: 'en', timezone: 'UTC' }, { locale: 'de' }, { timezone: 'America/New_York' }]) {
					kk_date.config(config);
					texts.push(dates.map((date) => date.format('dddd HH:mm')).join(', '));
				}
				texts.push(new kk_date('2024-08-23T10:30:00Z').tz('Asia/Tokyo').format('dddd HH:mm'));
			}
			let change = 'no error';
			try { Object.freeze(new kk_date(0)).add(1, 'days'); } catch (error) { change = error.name; }
			return [change, ...texts];`;
		const texts = runInZone('UTC', script, undefined, asStrictCode);
		const once = ['Friday 10:30, Friday 19:30', 'Freitag 10:30, Freitag 19:30', 'Freitag 06:30, Freitag 19:30', 'Freitag 19:30'];
		// (the error of add() shows that the library runs as strict code)
		expect(texts).toEqual(['TypeError', ...once, ...once]);
	});
});

describe('settings that instances share', () => {
	test('a change of one instance does not reach another one', () => {
		const first = new kk_date('2024-08-23 10:30').tz('Asia/Tokyo');
		const second = new kk_date('2024-08-23 10:30').tz('Asia/Tokyo');
		const clone = first.clone();
		second.tz('Europe/Paris').config({ locale: 'fr', weekStartDay: 1 });
		expect([first, clone, second].map((date) => date.format('dddd HH:mm e'))).toEqual(['Friday 19:30 5', 'Friday 19:30 5', 'vendredi 12:30 4']);
		expect(new kk_date('2024-08-23 10:30').format('dddd HH:mm e')).toBe('Friday 10:30 5');
	});

	test('nobody can change them', () => {
		const first = new kk_date('2024-08-23 10:30').tz('Asia/Tokyo');
		const second = new kk_date('2024-08-23 10:30').tz('Asia/Tokyo');
		expect(Object.isFrozen(first.temp_config)).toBe(true);
		expect(Reflect.set(first.temp_config, 'timezone', 'Europe/Paris')).toBe(false);
		expect([first, second].map((date) => date.format('HH:mm'))).toEqual(['19:30', '19:30']);
	});

	test('dates that only differ in the start of the week, in turn', () => {
		// 23 August 2024 was a Friday
		const dates = [0, 1, 6].map((weekStartDay) => new kk_date('2024-08-23 10:30').config({ weekStartDay }));
		for (let round = 0; round < 2; round++) {
			expect(dates.map((date) => date.format('e'))).toEqual(['5', '4', '6']);
		}
	});

	test('more settings than are remembered', () => {
		// 1,300 timezones and languages, twice: each date keeps its own
		const zones = [
			'Asia/Tokyo',
			'Europe/Paris',
			'America/New_York',
			'Africa/Cairo',
			'Asia/Kolkata',
			'UTC',
			'Europe/London',
			'Asia/Dubai',
			'Asia/Seoul',
			'Asia/Manila',
		];
		const languages = Array.from({ length: 130 }, (_, index) => `en-u-ca-gregory-x-n${index}`);
		const dates = languages.flatMap((locale) => zones.map((timezone) => new kk_date(new Date(0)).config({ timezone, locale })));
		expect(dates.length).toBe(1300);
		const expected = zones.map((timeZone) =>
			new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
				.format(0)
				.replace(' at ', ' ')
				.replace(',', ''),
		);
		for (let round = 0; round < 2; round++) {
			expect(dates.filter((date, index) => date.format('dddd HH:mm') !== expected[index % zones.length])).toEqual([]);
		}
		assert.deepStrictEqual(new kk_date(new Date(0)).config({ timezone: 'Asia/Tokyo', locale: languages[0] }), dates[0]);
	});

	test('settings put in place of those of an instance are used as they are', () => {
		// a copy made by lodash's cloneDeep(), for example
		const date = new kk_date('2024-08-23 10:30').tz('Asia/Tokyo');
		date.format('HH:mm');
		date.temp_config = { timezone: 'Europe/Paris', locale: 'fr' };
		expect(date.format('dddd HH:mm')).toBe('vendredi 12:30');
		const clone = date.clone();
		date.temp_config.locale = 'de';
		expect(date.format('dddd HH:mm')).toBe('Freitag 12:30');
		expect(clone.format('dddd HH:mm')).toBe('vendredi 12:30');
		expect(date.tz('Asia/Tokyo').format('dddd HH:mm')).toBe('Freitag 19:30');
	});
});
