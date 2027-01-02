const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { runInZone } = require('./helpers/run-in-zone');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const TIMEZONE = 'America/New_York';
const METHODS = ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'];
const INSTANT = Date.UTC(2024, 7, 23, 2, 5, 7, 45); // (still 22 August in New York)

beforeEach(() => {
	kk_date.config({ timezone: TIMEZONE, locale: 'tr' });
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const attempt = (run) => {
	try {
		return run();
	} catch (error) {
		return `${error.name}: ${error.message}`;
	}
};
// Reference: the method of Date, with the timezone of the instance unless the options have one
const ofDate = (method, locales, options) => attempt(() => new Date(INSTANT)[method](locales, { timeZone: TIMEZONE, ...options }));
const ofKkDate = (method, ...args) => attempt(() => new kk_date(INSTANT)[method](...args));

describe('(locales, options), as for the methods of Date', () => {
	const LOCALES = [
		'de-DE',
		'en-US',
		'ar-EG',
		'ja-JP-u-ca-japanese',
		'fa',
		'pt-BR',
		['de-DE'],
		['xx-invented', 'fr'],
		['th', 'en'],
		new Intl.Locale('ko'),
	];
	const OPTIONS = [
		undefined,
		{},
		{ year: 'numeric', month: 'long', day: 'numeric' },
		{ hour: '2-digit', minute: '2-digit' },
		{ dateStyle: 'full' },
		{ timeStyle: 'long' },
		{ weekday: 'short', hour: 'numeric', hour12: true },
		{ timeZone: 'Asia/Tokyo' },
		{ month: 'wrong' },
	];

	test.each(METHODS)('%s', (method) => {
		const results = new Set();
		for (const locales of LOCALES) {
			for (const options of OPTIONS) {
				const what = `${JSON.stringify(locales)} ${JSON.stringify(options)}`;
				const expected = ofDate(method, locales, options);
				// twice: created, and answered by the formatter that is kept
				expect(`${what} ${ofKkDate(method, locales, options)}`).toBe(`${what} ${expected}`);
				expect(`${what} ${ofKkDate(method, locales, options)}`).toBe(`${what} ${expected}`);
				results.add(expected);
			}
		}
		expect(results.size).toBeGreaterThan(40); // (the languages and the options do differ)
	});

	test('one argument is the language when it is one, else the options', () => {
		const date = new kk_date(INSTANT);
		expect(date.toLocaleDateString('de-DE')).toBe('22.8.2024');
		expect(date.toLocaleDateString(['de-DE', 'tr'])).toBe('22.8.2024');
		expect(date.toLocaleDateString(new Intl.Locale('de-DE'))).toBe('22.8.2024');
		expect(date.toLocaleDateString('de-DE', { month: 'long', day: 'numeric' })).toBe('22. August');
		expect(date.toLocaleDateString({ month: 'long', day: 'numeric' })).toBe('22 Ağustos');
	});

	test('no language is that of the instance', () => {
		const long = { month: 'long', day: 'numeric' };
		expect(ofDate('toLocaleDateString', 'tr')).toMatch(/^22\.0?8\.2024$/); // (without the zero since CLDR 49)
		for (const none of [undefined, null, []]) {
			expect(new kk_date(INSTANT).toLocaleDateString(none, long)).toBe('22 Ağustos');
			expect(new kk_date(INSTANT).config({ locale: 'fr' }).toLocaleDateString(none, long)).toBe('22 août');
			expect(new kk_date(INSTANT).toLocaleDateString(none)).toBe(ofDate('toLocaleDateString', 'tr'));
		}
		expect(new kk_date(INSTANT).toLocaleDateString('fr', null)).toBe('22/08/2024');
		// and the one that is given only counts for the call
		const date = new kk_date(INSTANT).config({ locale: 'fr' });
		expect(date.toLocaleDateString('de', long)).toBe('22. August');
		expect(date.toLocaleDateString(long)).toBe('22 août');
	});

	test('a language that does not exist is the error of Intl', () => {
		for (const locales of ['', 'no such tag', 'de_DE', 'de,tr', ['de,tr'], ['de', 'x y'], [5], [null]]) {
			for (const method of METHODS) {
				const expected = ofDate(method, locales);
				expect(expected).toMatch(/^(RangeError|TypeError): ./);
				expect(ofKkDate(method, locales)).toBe(expected);
				expect(ofKkDate(method, locales, { dateStyle: 'short' })).toBe(ofDate(method, locales, { dateStyle: 'short' }));
			}
		}
	});

	test('a list is not taken for a text that is written like it', () => {
		expect(ofKkDate('toLocaleDateString', ['de-DE', 'fr'])).toBe('22.8.2024');
		expect(ofKkDate('toLocaleDateString', 'de-DE,fr')).toBe(ofDate('toLocaleDateString', 'de-DE,fr'));
		expect(ofDate('toLocaleDateString', 'de-DE,fr')).toMatch(/^RangeError: ./);
	});

	test('toLocaleString() of an array hands them over', () => {
		const instants = [INSTANT, INSTANT + 86400000];
		for (const args of [['de-DE', { dateStyle: 'long', timeZone: 'UTC' }], ['ja']]) {
			kk_date.config({ timezone: SYSTEM_TIMEZONE });
			const expected = instants.map((ms) => new Date(ms)).toLocaleString(...args);
			expect(instants.map((ms) => new kk_date(ms)).toLocaleString(...args)).toBe(expected);
		}
	});
});

describe('the options are read like Date reads them', () => {
	const readBy = (call) => {
		const names = [];
		call(new Proxy({}, { get: (_, name) => void names.push(name) }));
		return names;
	};

	// Fails when an engine has an option that kk-date does not hand over
	test('all that the engine knows, each of them once', () => {
		for (const method of METHODS) {
			const expected = readBy((options) => new Date(INSTANT)[method]('en', options));
			expect(expected).toEqual(expect.arrayContaining(['timeZone', 'month', 'dateStyle', 'fractionalSecondDigits']));
			expect(readBy((options) => new kk_date(INSTANT)[method](options))).toEqual(expected);
			expect(readBy((options) => new kk_date(INSTANT)[method]('en', options))).toEqual(expected);
		}
	});

	test('also inherited ones, those of a class, and ones that are not enumerable', () => {
		class Options {
			get month() {
				return 'long';
			}
		}
		const hidden = Object.defineProperty({}, 'month', { value: 'long', enumerable: false });
		for (const options of [new Options(), Object.create({ month: 'long' }), hidden]) {
			expect(ofKkDate('toLocaleDateString', 'en', options)).toBe('August');
			expect(ofKkDate('toLocaleDateString', options)).toBe('Ağustos');
		}
	});

	test('names of no option have no effect, whatever they are and hold', () => {
		const circular = {};
		circular.self = circular;
		const expected = ofDate('toLocaleString', 'tr');
		for (const options of [
			{ foo: 1n },
			{ foo: circular },
			{ foo: Symbol('x') },
			{ [Symbol('month')]: 'long' },
			{
				toJSON() {
					throw new Error('asked for JSON');
				},
			},
			JSON.parse('{ "constructor": 1, "toString": 2, "hasOwnProperty": 3 }'),
		]) {
			expect(ofKkDate('toLocaleString', options)).toBe(expected);
			expect(ofKkDate('toLocaleString', 'tr', options)).toBe(expected);
		}
	});

	// In a process of its own: an earlier call without options would hide it
	test('"__proto__" does not change the calls after it', () => {
		const result = runInZone(
			'UTC',
			`kk_date.config({ timezone: 'UTC', locale: 'en' });
			const show = (...args) => new kk_date(${INSTANT}).toLocaleString(...args);
			const names = ['__proto__', 'constructor', 'prototype'];
			const wrong = names.map((name) => show(JSON.parse('{"' + name + '": { "dateStyle": "full", "month": "long" } }')));
			return [...wrong, show(), show({}), show('en', {})];`,
		);
		const expected = new Date(INSTANT).toLocaleString('en', { timeZone: 'UTC' });
		expect(expected).toMatch(/^8\/23\/2024, 2:05:07\sAM$/);
		expect(result).toEqual(Array(6).fill(expected));
	});

	test('values that are written alike are not taken for one another', () => {
		const zone = (name) => ({ toString: () => name, valueOf: () => 1 });
		const hour = { hour: 'numeric' };
		const groups = [
			[{ timeZone: zone('Asia/Tokyo') }, { timeZone: zone('America/Los_Angeles') }, { timeZone: zone('Mars/Olympus') }],
			[
				{ ...hour, hour12: null },
				{ ...hour, hour12: Number.POSITIVE_INFINITY },
				{ ...hour, hour12: Number.NaN },
				{ ...hour, hour12: 'null' },
			],
			[
				{ ...hour, hour12: 'false' },
				{ ...hour, hour12: false },
				{ ...hour, hour12: '' },
				{ ...hour, hour12: {} },
			],
			[
				{ fractionalSecondDigits: 2 },
				{ fractionalSecondDigits: '2' },
				{ fractionalSecondDigits: { valueOf: () => 1 } },
				{ fractionalSecondDigits: 2n },
			],
			[{ fractionalSecondDigits: { valueOf: () => 1 } }, { fractionalSecondDigits: { valueOf: () => 2 } }],
			[{ month: 'long' }, { month: ['long'] }, { month: new String('short') }, { month: null }, { month: Symbol('long') }],
			[{ weekday: 'long' }, { weekday: 'long', month: 'long' }, { month: 'long' }],
		];
		for (const group of groups) {
			const expected = group.map((options) => ofDate('toLocaleString', 'en', options));
			expect(new Set(expected).size).toBeGreaterThan(1);
			for (let round = 0; round < 2; round++) {
				expect(group.map((options) => ofKkDate('toLocaleString', 'en', options))).toEqual(expected);
			}
		}
	});
});
