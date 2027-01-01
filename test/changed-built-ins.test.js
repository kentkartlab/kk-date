const { describe, test, expect, afterEach, afterAll } = require('@jest/globals');
const vm = require('node:vm');
const kk_date = require('../index');
const { runInZone } = require('./helpers/run-in-zone');

// Pages and programs in which something else has changed the objects of the language: other libraries, sandboxes, a failing Intl. What is
// expected is what a process without the change gives.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

// A bit of everything: numbers, names, texts of other languages, remarks, timezones, the cache
const EVERYTHING = `
	const attempt = (run) => { try { return run(); } catch (error) { return error.message; } };
	const date = new kk_date('2024-08-23 09:05:07');
	kk_date.caching({ status: true });
	const all = [
		...['DD.MM.YYYY HH:mm:ss.SSS', 'dddd D MMMM', 'ddd dd MMM Do', 'Z z zzz', 'GGGG-[W]WW-E DDDD', 'hh:mm A'].map((template) => date.format(template)),
		...['tr', 'de', 'ja', 'cs', 'el', 'ca'].flatMap((locale) => [
			new kk_date('2024-08-23').config({ locale }).format('dddd D MMMM dd MMM'),
			new kk_date('2024-08-23').config({ locale }).toLocaleDateString({ dateStyle: 'full' }),
		]),
		...['2024年8月23日', '23 de agosto de 2024', 'Ağustos 23, 2024', '23. srpna 2024', '2024-06-15 10:00 (my remark)', '2024-06-15 10:00 (Central European Time)',
			'2024-06-15 10:00 (London time)', '10:30, 23 August 2024 (UTC)', '٢٣ أغسطس ٢٠٢٤', 'Fri Aug 23 2024 10:30:00 GMT+0300 (GMT+03:00)', 'foo'].map((text) =>
			attempt(() => new kk_date(text).toISOString())),
		date.clone().add(1, 'months').tz('America/New_York').format('YYYY-MM-DD HH:mm Z'),
		date.diff_range('2024-08-25', 'days'),
		date.getTimezoneInfo('America/New_York'),
		kk_date.getAvailableTimezones().length,
		kk_date.isValid('23 Ağustos 2024', 'DD MMMM YYYY', true),
		kk_date.duration(100000, 'seconds'),
	];`;
const everything = (setup, preload = '') => runInZone('Europe/Istanbul', `${setup} ${EVERYTHING} return all;`, Date.UTC(2024, 7, 25, 12), preload);

describe('other libraries', () => {
	// prototype.js 1.7.3: Array.from is $A(), which takes no function, and Array.prototype.entries returns the array
	const PROTOTYPE_JS = `
		Array.from = function $A(iterable) {
			if (!iterable) { return []; }
			if ('toArray' in Object(iterable)) { return iterable.toArray(); }
			let length = iterable.length || 0;
			const results = new Array(length);
			while (length--) { results[length] = iterable[length]; }
			return results;
		};
		for (const name of ['toArray', 'entries']) {
			Object.defineProperty(Array.prototype, name, { value() { return this.slice(); }, configurable: true, writable: true });
		}
		Object.assign(Array.prototype, { first() { return this[0]; }, last() { return this[this.length - 1]; }, clear() { this.length = 0; return this; }, size() { return this.length; } });`;
	// MooTools 1.5: a list stays as it is, and everything else becomes one with a single item
	const MOOTOOLS = `
		Array.from = function (item) {
			if (item == null) { return []; }
			const isEnumerable = typeof item.length === 'number' && Object.prototype.toString.call(item) !== '[object Function]';
			return isEnumerable && typeof item !== 'string' ? (Array.isArray(item) ? item : Array.prototype.slice.call(item)) : [item];
		};
		Object.assign(Array.prototype, { each(run) { this.forEach(run); return this; }, clean() { return this.filter((item) => item != null); }, getLast() { return this[this.length - 1]; } });`;

	test.each([
		['prototype.js', PROTOTYPE_JS],
		['MooTools', MOOTOOLS],
	])('%s, loaded before kk-date and after it', (_name, library) => {
		const expected = everything('');
		expect(expected.slice(0, 2)).toEqual(['23.08.2024 09:05:07.000', 'Friday 23 August']);
		expect(everything('', library)).toEqual(expected);
		expect(everything(library)).toEqual(expected);
	});

	// "id" and "is" are Indonesian and Icelandic
	test('properties of Object.prototype', () => {
		const POLLUTION = "for (const name of ['id', 'is', 'en', 'first', 'each', 'format']) { Object.prototype[name] = function () { return name; }; }";
		const LOCALES = `${POLLUTION} const names = ['id', 'is', 'en'].map((locale) => new kk_date('2024-08-23').config({ locale }).format('dd ddd MMMM'));
			kk_date.config({ locale: 'id' }); return [names, new kk_date('23 Agustus 2024 10:30').format('YYYY-MM-DD HH:mm')];`;
		const [names, read] = runInZone('Europe/Istanbul', LOCALES);
		expect(names[0]).toMatch(/Jum Agustus$/);
		expect(names[2]).toBe('Fr Fri August');
		expect(read).toBe('2024-08-23 10:30');
	});
});

describe('subclasses with a constructor of their own', () => {
	class Deadline extends kk_date.immutable {
		constructor() {
			super('2025-01-31T00:00:00Z');
		}
	}
	class Fixed extends kk_date {
		constructor() {
			super('2025-01-31T00:00:00Z');
			this.tz('Asia/Tokyo');
		}
	}
	class Later extends kk_date {
		constructor(date) {
			super(date);
			this.add(1, 'hours');
		}
	}

	// API reference: clone() is "an independent instance with the same date, timezone, language and week start"
	test('a clone has the date of the original, whatever the constructor makes of it', () => {
		const deadline = new Deadline().tz('UTC').add(1, 'months').add(1, 'days');
		expect([deadline.toISOString(), deadline instanceof Deadline]).toEqual(['2025-03-01T00:00:00.000Z', true]);
		expect(new Deadline().add(1, 'days').set('hours', 5).toISOString()).not.toBe(new Deadline().set('hours', 5).toISOString());
		const fixed = new Fixed().add(5, 'days');
		expect(fixed.clone().toISOString()).toBe('2025-02-05T00:00:00.000Z');
		fixed.tz('America/New_York').config({ locale: 'de', weekStartDay: 1 });
		expect(fixed.clone().format('dddd HH:mm Z')).toBe(fixed.format('dddd HH:mm Z'));
		const later = new Later('2025-01-31T00:00:00Z');
		expect([later.toISOString(), later.clone().toISOString()]).toEqual(['2025-01-31T01:00:00.000Z', '2025-01-31T01:00:00.000Z']);
		expect(later.clone().add(1, 'days').toISOString()).toBe('2025-02-01T01:00:00.000Z');
		expect(later.toISOString()).toBe('2025-01-31T01:00:00.000Z');
	});
});

describe('a sandbox', () => {
	// A Compartment of SES that got neither a clock nor random numbers. (Firefox and Safari are known by these properties)
	test.each([
		['Node.js', ''],
		['Firefox', 'globalThis.InternalError = class InternalError extends Error {};'],
		[
			'Safari',
			`globalThis.Error = new Proxy(Error, {
				construct: (target, args, self) => Object.defineProperty(Reflect.construct(target, args, self), 'line', { value: 1 }),
			});`,
		],
	])('without a clock and random numbers, everything works that does not need the present time (%s)', (_, engine) => {
		const NO_CLOCK = `
			const RealDate = Date;
			const none = () => { throw new TypeError('secure mode Calling %SharedDate%.now() throws'); };
			Date.now = none;
			Math.random = () => { throw new TypeError('secure mode %SharedMath%.random() throws'); };
			delete globalThis.Float64Array;
			globalThis.Date = new Proxy(RealDate, { construct: (target, args, self) => (args.length === 0 ? none() : Reflect.construct(target, args, self)) });`;
		const result = runInZone(
			'Europe/Istanbul',
			`const attempt = (run) => { try { return run(); } catch (error) { return error.message; } };
			return [
				new kk_date('2024-08-23 10:23').format('DD.MM.YYYY HH:mm'),
				new kk_date('2024-08-23T07:00:00Z').add(1, 'months').toISOString(),
				new kk_date('2024-08-23').format('dddd, D MMMM'),
				new kk_date('2024-08-23T07:00:00Z').tz('Asia/Tokyo').format('HH:mm'),
				attempt(() => new kk_date()),
			];`,
			undefined,
			engine + NO_CLOCK,
		);
		expect(result).toEqual([
			'23.08.2024 10:23',
			'2024-09-23T07:00:00.000Z',
			'Friday, 23 August',
			'16:00',
			'secure mode Calling %SharedDate%.now() throws',
		]);
	});

	test('an Intl.Locale of another realm is a language', () => {
		const instant = Date.UTC(2024, 7, 23, 10);
		const german = vm.runInNewContext("new Intl.Locale('de')");
		expect(german instanceof Intl.Locale).toBe(false);
		kk_date.config({ timezone: 'UTC' });
		for (const method of ['toLocaleDateString', 'toLocaleTimeString', 'toLocaleString']) {
			expect(new kk_date(instant)[method](german)).toBe(new Date(instant)[method]('de', { timeZone: 'UTC' }));
		}
	});
});

// V8 throws "RangeError: Internal error. Icu error." without memory
describe('Intl fails once', () => {
	const { DateTimeFormat } = Intl;
	afterEach(() => {
		Intl.DateTimeFormat = DateTimeFormat;
		kk_date.config({ timezone: SYSTEM_TIMEZONE });
	});

	function failAt(call) {
		let calls = 0;
		const check = () => {
			calls++;
			if (calls === call) {
				throw new RangeError('Internal error. Icu error.');
			}
		};
		Intl.DateTimeFormat = new Proxy(DateTimeFormat, {
			construct: (target, args, self) => {
				check();
				return Reflect.construct(target, args, self);
			},
			apply: (target, self, args) => {
				check();
				return Reflect.apply(target, self, args);
			},
		});
		return () => calls;
	}
	const load = () => {
		let library;
		jest.isolateModules(() => {
			library = require('../index');
		});
		return library;
	};

	test('while the names of the timezones are read: the next text of this kind is right', () => {
		const wrong = [];
		for (const call of [1, 2, 3, 4, 5, 6, 10, 100, 500, 1000]) {
			const library = load();
			library.setTimezone('Asia/Kathmandu');
			const read = () => {
				try {
					return new library('2024-06-15 10:00 (Central European Time)').toISOString();
				} catch (error) {
					return error.message;
				}
			};
			new library('2024-06-15 10:00').format('HH:mm Z');
			const calls = failAt(call);
			const during = read();
			const reached = calls() >= call;
			// (a text of another timezone is invalid; during the failure an error of Intl is right as well)
			if (!reached || !['Invalid Date', 'Internal error. Icu error.'].includes(during) || read() !== 'Invalid Date') {
				wrong.push([call, reached, during, read()]);
			}
			// (not before: what another Intl has said is forgotten when it is taken away)
			Intl.DateTimeFormat = DateTimeFormat;
		}
		expect(wrong).toEqual([]);
	});

	// (it was kept as "there is no such timezone", and the time of Berlin was one of Nepal until the process ended)
	test('while the id of a timezone is looked up: the text is no date of another timezone, then and later', () => {
		const wrong = [];
		let reached = 0;
		for (const text of ['2024-07-20 11:00 (Europe/Berlin)', 'Europe/Berlin 2024-07-20 11:00', '2024-07-20 11:00 (America/New York)']) {
			for (const call of [1, 2, 3, 4]) {
				const library = load();
				library.setTimezone('Asia/Kathmandu');
				const read = () => {
					try {
						return new library(text).toISOString();
					} catch (error) {
						return error.message;
					}
				};
				new library('2024-06-15 10:00').format('HH:mm Z');
				const calls = failAt(call);
				const during = read();
				reached += calls() >= call ? 1 : 0;
				if (!['Invalid Date', 'Internal error. Icu error.'].includes(during) || read() !== 'Invalid Date') {
					wrong.push([text, call, during, read()]);
				}
				Intl.DateTimeFormat = DateTimeFormat;
			}
		}
		expect(wrong).toEqual([]);
		expect(reached).toBeGreaterThan(3); // (it has failed)
	});

	test('while the timezone of the system changes: the next call notices it again', () => {
		const results = [1, 2, 3, 4].map((call) =>
			runInZone(
				'Europe/Istanbul',
				`new kk_date(1724408580000).format('HH:mm Z');
				const { DateTimeFormat } = Intl;
				let calls = 0;
				const check = () => { calls++; if (calls === ${call}) { throw new RangeError('Internal error. Icu error.'); } };
				process.env.TZ = 'America/New_York';
				Intl.DateTimeFormat = new Proxy(DateTimeFormat, {
					construct: (target, args, self) => { check(); return Reflect.construct(target, args, self); },
					apply: (target, self, args) => { check(); return Reflect.apply(target, self, args); },
				});
				try { kk_date.getTimezone(); } catch {}
				return [new kk_date(1724408580000).format('HH:mm Z'), new kk_date(1724408580000).tz('Europe/Istanbul').format('HH:mm Z')];`,
			),
		);
		expect(results).toEqual([1, 2, 3, 4].map(() => ['06:23 -04:00', '13:23 +03:00']));
	});
});

// API reference: clone() is "an independent instance with the same date, timezone, language and week start"
test('a clone has the settings of the original, and not those the constructor of a subclass gives a copy', () => {
	class InTokyo extends kk_date {
		constructor(input) {
			super(input);
			if (input instanceof kk_date) {
				this.tz('Asia/Tokyo').config({ locale: 'de' });
			}
		}
	}
	const original = new InTokyo('2025-01-31T22:00:00Z');
	expect(new InTokyo(original).format('dddd HH:mm')).toBe('Samstag 07:00'); // (the constructor does it)
	expect(original.clone().format('dddd HH:mm Z')).toBe(original.format('dddd HH:mm Z'));
	expect(original.tz('America/New_York').clone().format('dddd HH:mm')).toBe('Friday 17:00');
});

// V8 throws "RangeError: Internal error. Icu error." without memory. What was read then must not stay until the process ends
describe('Intl fails once while kk-date finds out what it has', () => {
	const load = () => {
		let library;
		jest.isolateModules(() => {
			library = require('../index');
		});
		return library;
	};
	const originals = Object.getOwnPropertyDescriptors(Intl);
	const { DateTimeFormat, supportedValuesOf } = Intl;
	afterEach(() => Object.defineProperties(Intl, originals));

	test('while it lists the timezones: the list is that of the engine, and not the short one for engines without any', () => {
		const library = load();
		let calls = 0;
		Intl.supportedValuesOf = (key) => {
			calls++;
			if (calls === 1) {
				throw new RangeError('Internal error. Icu error.');
			}
			return supportedValuesOf.call(Intl, key);
		};
		library.getAvailableTimezones();
		const zones = library.getAvailableTimezones();
		expect(calls).toBeGreaterThan(0); // (it has failed)
		expect([...zones].sort()).toEqual([...new Set(['UTC', ...supportedValuesOf.call(Intl, 'timeZone')])].sort());
	});

	// "Central European Summer Time" is only one of the names of the style "long". Without them the text was invalid in Berlin itself
	test('while it is asked which styles of names it has: they are all known afterwards', () => {
		const results = [1, 2, 3, 4, 5, 6].map((call) => {
			const library = load();
			library.setTimezone('Europe/Berlin');
			const read = (text) => {
				try {
					return new library(text).toISOString();
				} catch (error) {
					return error.message;
				}
			};
			new library('2024-06-15 10:00').format('HH:mm Z');
			let calls = 0;
			Intl.DateTimeFormat = new Proxy(DateTimeFormat, {
				construct: (target, args) => {
					calls++;
					if (calls === call) {
						throw new RangeError('Internal error. Icu error.');
					}
					return new target(...args);
				},
			});
			read('2024-06-15 10:00 (Brasilia Standard Time)');
			const isReached = calls >= call;
			const result = [
				call,
				isReached,
				read('2024-07-15 10:00 (Central European Summer Time)'),
				read('2024-01-15 10:00 (Central European Standard Time)'),
			];
			Intl.DateTimeFormat = DateTimeFormat;
			return result;
		});
		expect(results).toEqual([1, 2, 3, 4, 5, 6].map((call) => [call, true, '2024-07-15T08:00:00.000Z', '2024-01-15T09:00:00.000Z']));
	});
});

// prototype.js: Array.from() takes no function, and makes an empty list of a Map. The offsets that are kept were not counted, then
test('on a page with prototype.js, not more than 120,000 offsets are kept', () => {
	const original = Array.from;
	const zones = Intl.supportedValuesOf('timeZone').filter((zone) => zone !== 'UTC');
	let library;
	jest.isolateModules(() => {
		library = { ...require('../src/timezone/offset'), ...require('../constants') };
	});
	const { getTimezoneOffset, timezone_cache } = library;
	const entries = () => [...timezone_cache.values()].reduce((sum, { blocks, edges }) => sum + blocks.size + edges.size, 0);
	let largest = 0;
	let lookups = 0;
	Array.from = (iterable) => (Array.isArray(iterable) ? iterable.slice() : Array.prototype.slice.call(iterable ?? []));
	try {
		for (const zone of zones) {
			for (let i = 0; i < 110; i++) {
				getTimezoneOffset(zone, new Date(Date.UTC(2024, 0, 1) + i * 8 * 86400000));
				lookups++;
			}
			largest = Math.max(largest, entries());
		}
	} finally {
		Array.from = original;
	}
	expect(lookups * 3).toBeGreaterThan(125000); // (a block and its two ends each)
	expect(largest).toBeGreaterThan(60000);
	expect(largest).toBeLessThanOrEqual(120000);
});
