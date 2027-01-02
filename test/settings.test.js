const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { global_config } = require('../constants');
const { runInZone } = require('./helpers/run-in-zone');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const DEFAULTS = { timezone: 'Europe/Istanbul', locale: 'en', weekStartDay: 0, strict: false, disambiguation: 'compatible' };
const NAMES = Object.keys(DEFAULTS);
const VALID = { timezone: 'Asia/Tokyo', locale: 'tr', weekStartDay: 1, strict: true, disambiguation: 'later' };

const reset = (timezone = DEFAULTS.timezone) => kk_date.config({ ...DEFAULTS, timezone });
beforeEach(() => reset());
afterAll(() => reset(SYSTEM_TIMEZONE));

const settings = () => Object.fromEntries(NAMES.map((name) => [name, global_config[name]]));
const errorOf = (run) => {
	try {
		run();
	} catch (error) {
		return error.message;
	}
	return 'no error';
};

// Every place that takes settings, with the ones it knows
const PLACES = {
	'the constructor, second argument': { set: (options) => new kk_date('2024-08-23 14:00', options), knows: ['timezone', 'strict', 'disambiguation'] },
	'the constructor, third argument': {
		set: (options) => new kk_date('2024-08-23 14:00', 'YYYY-MM-DD HH:mm', options),
		knows: ['timezone', 'strict', 'disambiguation'],
	},
	'kk_date.immutable': { set: (options) => new kk_date.immutable('2024-08-23 14:00', options), knows: ['timezone', 'strict', 'disambiguation'] },
	'config() of an instance': { set: (options) => new kk_date('2024-08-23 14:00').config(options), knows: ['timezone', 'locale', 'weekStartDay'] },
	'config() of an immutable instance': {
		set: (options) => new kk_date.immutable('2024-08-23 14:00').config(options),
		knows: ['timezone', 'locale', 'weekStartDay'],
	},
	'kk_date.config()': { set: (options) => kk_date.config(options), knows: NAMES },
};

describe.each(Object.entries(PLACES))('names of settings: %s', (place, { set, knows }) => {
	const MISSPELT = {
		timezone: ['timeZone', 'Timezone', 'TimeZone', 'TIMEZONE', 'time_zone', 'time-zone', 'TIME_ZONE', '_timezone'],
		locale: ['Locale', 'LOCALE', 'locale_'],
		weekStartDay: ['weekstartday', 'WeekStartDay', 'week_start_day', 'week-start-day', 'weekStartday'],
		strict: ['Strict', 'STRICT'],
		disambiguation: ['Disambiguation', 'disAmbiguation'],
	};
	const elsewhere =
		place.startsWith('the constructor') || place === 'kk_date.immutable'
			? 'belongs to config(), not to the constructor'
			: 'belongs to the constructor or kk_date.config(), not to an instance';

	test('one that is spelt otherwise is an error that names the right one', () => {
		for (const name of NAMES) {
			for (const misspelt of MISSPELT[name]) {
				const expected = knows.includes(name) ? `Unknown option '${misspelt}': did you mean '${name}'?` : `Option '${name}' ${elsewhere}`;
				expect(`${misspelt}: ${errorOf(() => set({ [misspelt]: VALID[name] }))}`).toBe(`${misspelt}: ${expected}`);
				// next to valid ones, of which none is applied; also when it is inherited
				const [other] = knows.filter((known) => known !== name);
				expect(errorOf(() => set({ [other]: VALID[other], [misspelt]: VALID[name] }))).toBe(expected);
				expect(errorOf(() => set(Object.create({ [misspelt]: VALID[name] })))).toBe(expected);
			}
		}
		expect(settings()).toEqual(DEFAULTS);
	});

	test('one that has no effect there says where it belongs', () => {
		const others = NAMES.filter((name) => !knows.includes(name));
		expect(others.length).toBe(NAMES.length - knows.length);
		for (const name of others) {
			expect(errorOf(() => set({ [name]: VALID[name] }))).toBe(`Option '${name}' ${elsewhere}`);
		}
		for (const name of knows) {
			expect(`${name} ${errorOf(() => set({ [name]: VALID[name] }))}`).toBe(`${name} no error`);
		}
	});

	test('names that have nothing to do with kk-date are ignored, and so is one without a value', () => {
		const larger = {
			id: 5,
			name: 'Orhan',
			tz: 'Asia/Tokyo',
			zone: 'x',
			language: 'tr',
			'time zone': 'x',
			week: 3,
			options: { timeZone: 'x' },
			'': 1,
		};
		expect(errorOf(() => set(larger))).toBe('no error');
		expect(errorOf(() => set({ ...larger, timezone: 'Asia/Tokyo' }))).toBe('no error');
		expect(errorOf(() => set({ [Symbol('timeZone')]: 'x' }))).toBe('no error');
		for (const nothing of [undefined, null]) {
			expect(errorOf(() => set({ timeZone: nothing, Strict: nothing, locale: nothing, strict: nothing }))).toBe('no error');
		}
		// the right name is there as well: { timeZone } is for Intl
		expect(errorOf(() => set({ timezone: 'Asia/Tokyo', timeZone: 'Asia/Tokyo' }))).toBe('no error');
	});
});

test('the options Intl calls resolved have the timezone in its spelling', () => {
	const resolved = new Intl.DateTimeFormat('tr', { timeZone: 'Asia/Tokyo' }).resolvedOptions();
	expect(() => kk_date.config(resolved)).toThrow(new Error("Unknown option 'timeZone': did you mean 'timezone'?"));
	expect(settings()).toEqual(DEFAULTS);
});

describe('what is no value of a setting', () => {
	const INVALID = {
		timezone: ['', 0, false, Number.NaN, {}, [], 5, true, 'Mars/Olympus', ' '],
		locale: ['', 0, false, Number.NaN, {}, [], 5, true, 'no such tag', 'de_DE'],
		weekStartDay: ['', false, Number.NaN, {}, [], true, '1', 7, -1, 1.5],
		strict: ['', 0, Number.NaN, {}, [], 1, 'true'],
		disambiguation: ['', 0, false, Number.NaN, {}, [], 'first'],
	};
	const MESSAGES = {
		timezone: { any: (value) => `Invalid timezone: ${value}` },
		locale: {
			any: () => 'locale not valid for BCP 47, config error !',
			// (the error of Intl)
			'kk_date.config()': (value) =>
				value === '' || !['string', 'object'].includes(typeof value)
					? 'Incorrect locale information provided'
					: errorOf(() => new Intl.Locale(value)),
		},
		weekStartDay: { any: (value) => (Number.isInteger(value) ? 'weekStartDay must be between 0 and 6' : 'weekStartDay must be an integer') },
		strict: { any: () => 'strict must be a boolean' },
		disambiguation: { any: () => "disambiguation must be 'compatible', 'earlier', 'later' or 'reject'" },
	};

	test.each(Object.entries(PLACES))('is an error and changes nothing: %s', (place, { set, knows }) => {
		for (const name of knows) {
			for (const value of INVALID[name]) {
				const what = `${name} ${typeof value} ${String(value)}: `;
				const expected = (MESSAGES[name][place] ?? MESSAGES[name].any)(value);
				expect(what + errorOf(() => set({ [name]: value }))).toBe(what + expected);
				for (const other of knows.filter((known) => known !== name)) {
					expect(what + errorOf(() => set({ [other]: VALID[other], [name]: value }))).toBe(what + expected);
				}
			}
		}
		expect(settings()).toEqual(DEFAULTS);
	});

	// Hermes has no Intl.Locale, and Intl.DateTimeFormat takes a number for no locale at all
	test('a locale is also checked without Intl.Locale', () => {
		const result = runInZone(
			'UTC',
			`const errorOf = (run) => { try { run(); } catch (error) { return error.message; } return 'no error'; };
			const values = ['', 0, false, NaN, 5, 'de_DE', 'tr'];
			return [kk_date.config, (options) => new kk_date(0).config(options)].map((config) => values.map((locale) => errorOf(() => config({ locale }))));`,
			undefined,
			'delete Intl.Locale; delete Intl.RelativeTimeFormat;',
		);
		const [ofIntl, ofInstance] = ['Incorrect locale information provided', 'locale not valid for BCP 47, config error !'];
		const tag = errorOf(() => new Intl.DateTimeFormat('de_DE'));
		expect(result).toEqual([
			[ofIntl, ofIntl, ofIntl, ofIntl, ofIntl, tag, 'no error'],
			[...Array(6).fill(ofInstance), 'no error'],
		]);
	});

	test('nothing of a rejected call is applied to an instance', () => {
		const date = new kk_date('2024-08-23 14:00');
		for (const name of ['timezone', 'locale', 'weekStartDay']) {
			for (const value of INVALID[name]) {
				const message = errorOf(() => date.config({ timezone: 'Asia/Tokyo', locale: 'tr', weekStartDay: 1, [name]: value }));
				expect(message).toBe(MESSAGES[name].any(value));
			}
		}
		expect(date.format('dddd HH:mm w')).toBe('Friday 14:00 34');
		expect(date.temp_config).toEqual({ timezone: undefined, locale: undefined, weekStartDay: undefined });
	});

	test.each(Object.entries(PLACES))('undefined and null are not given: %s', (_place, { set, knows }) => {
		kk_date.config({ timezone: 'Asia/Tokyo', locale: 'tr', weekStartDay: 1 });
		const before = settings();
		for (const nothing of [undefined, null]) {
			for (const name of knows) {
				const result = set({ [name]: nothing });
				if (result !== true) {
					expect(result.format('YYYY-MM-DD HH:mm Z dddd w')).toBe(
						`${moment.tz('2024-08-23 14:00', 'Asia/Tokyo').locale('en').format('YYYY-MM-DD HH:mm Z')} Cuma 34`,
					);
				}
				expect(settings()).toEqual(before);
			}
		}
	});

	test('null leaves a setting an instance has', () => {
		const date = new kk_date('2024-08-23T11:00:00Z').config({ timezone: 'Asia/Tokyo', locale: 'tr', weekStartDay: 1 });
		date.config({ timezone: null, locale: null, weekStartDay: null });
		expect(date.temp_config).toEqual({ timezone: 'Asia/Tokyo', locale: 'tr', weekStartDay: 1 });
		expect(date.format('dddd HH:mm')).toBe('Cuma 20:00');
	});

	test('null in the constructor is the global setting', () => {
		kk_date.config({ strict: true, disambiguation: 'later', timezone: 'Europe/London' });
		expect(new kk_date('2026-10-25 01:30', { disambiguation: null }).toISOString()).toBe('2026-10-25T01:30:00.000Z');
		expect(new kk_date('2026-10-25 01:30', { timezone: null }).toISOString()).toBe('2026-10-25T01:30:00.000Z');
		expect(new kk_date('2026-10-25 01:30', { timezone: null }).temp_config).toEqual(new kk_date('2026-10-25 01:30').temp_config);
		expect(() => new kk_date('2026-02-28 25:30', { strict: null })).toThrow(new Error('Invalid Date'));
		expect(new kk_date('2026-02-28 25:30', { strict: false }).format('YYYY-MM-DD')).toBe('2026-03-01');
	});

	test('a setting is asked for once: what was checked is what counts', () => {
		const once = (values) => {
			const options = {};
			for (const [name, value] of Object.entries(values)) {
				let asked = 0;
				Object.defineProperty(options, name, { enumerable: true, get: () => (asked++ === 0 ? value : 'something else') });
			}
			return options;
		};
		expect(kk_date.config(once(VALID))).toBe(true);
		expect(settings()).toEqual(VALID);
		reset();
		const { timezone, locale, weekStartDay, ...parsing } = VALID;
		const date = new kk_date('2024-08-23 14:00').config(once({ timezone, locale, weekStartDay }));
		expect(date.temp_config).toEqual({ timezone, locale, weekStartDay });
		expect(new kk_date('2024-08-23 14:00', once({ timezone, ...parsing })).toISOString()).toBe('2024-08-23T05:00:00.000Z');
	});
});

test('config() without an object of settings', () => {
	const date = new kk_date('2024-08-23 14:00');
	for (const options of [null, 'tr', '', 5, 0, true, false, Number.NaN, 1n, Symbol('x'), () => {}, [], ['tr']]) {
		for (const config of [kk_date.config, (value) => date.config(value), (value) => new kk_date.immutable('2024-08-23').config(value)]) {
			expect(() => config(options)).toThrow(new Error("config() takes an object of settings, e.g. { timezone: 'Europe/Istanbul' }"));
		}
	}
	expect(settings()).toEqual(DEFAULTS);
	// no argument, and no settings in it, change nothing
	expect([kk_date.config(), kk_date.config(undefined), kk_date.config({})]).toEqual([true, true, true]);
	expect([date.config(), date.config(undefined), date.config({})]).toEqual([date, date, date]);
	expect(settings()).toEqual(DEFAULTS);
});

describe('the arguments of the constructor', () => {
	const MESSAGE =
		'Invalid arguments: the order is new kk_date(date, format, options), with one format, no language, and options like { strict: true } or true';
	// (on the next day, unless it is strict)
	const [text, format] = ['2021-02-28 25:30', 'YYYY-MM-DD HH:mm'];

	// (Date takes its fields one by one: this was the 2,024th second of 1970, without a word)
	test('a number, or anything else that is neither a format nor options, is an error in the second place', () => {
		expect(new Date(2024, 7).getMonth()).toBe(7);
		for (const second of [7, 0, Number.NaN, 7n, Symbol('x'), () => 'DD.MM.YYYY']) {
			for (const args of [
				[2024, second],
				['2024-08-23', second],
				['2024-08-23', second, undefined],
				['2024-08-23', second, true],
				['2024-08-23', second, { strict: true }],
			]) {
				for (const make of [kk_date, kk_date.immutable]) {
					expect(`${String(second)} ${args.length} ${errorOf(() => new make(...args))}`).toBe(`${String(second)} ${args.length} ${MESSAGE}`);
				}
			}
		}
		// none of these says anything
		for (const second of [null, undefined, false, {}]) {
			expect(new kk_date('2024-08-23', second).format('YYYY-MM-DD')).toBe('2024-08-23');
		}
		expect(new kk_date(2024, 'YYYY').format('YYYY-MM-DD')).toBe('2024-01-01');
	});

	test('those of moment, with a language, are an error: strict would be lost', () => {
		expect(moment(text, format, 'tr', true).isValid()).toBe(false);
		for (const args of [
			[text, format, 'tr', true],
			[text, format, 'tr', false],
			[text, format, 'tr'],
			[text, format, ''],
			[text, format, ['tr'], true],
			[text, format, true, 'tr'],
			[text, format, undefined, true],
			[text, format, null, false],
			[text, undefined, 'tr', true],
			[text, [format, 'DD.MM.YYYY'], true],
			[text, [format, 'DD.MM.YYYY']],
			[text, format, { strict: true }, true],
		]) {
			expect(`${JSON.stringify(args)} ${errorOf(() => new kk_date(...args))}`).toBe(`${JSON.stringify(args)} ${MESSAGE}`);
			expect(errorOf(() => new kk_date.immutable(...args))).toBe(MESSAGE);
		}
	});

	test('what is no option in their place is an error', () => {
		for (const options of [1, 0, Number.NaN, 1n, Symbol('strict'), () => true, [], [true]]) {
			expect(errorOf(() => new kk_date(text, format, options))).toBe(MESSAGE);
		}
		// year, month and day, as for Date
		expect(errorOf(() => new kk_date(2024, 7, 23))).toBe(MESSAGE);
		expect(errorOf(() => new kk_date(2024, 7, 23, 10, 30))).toBe(MESSAGE);
	});

	test('options twice are an error: only one of them would count', () => {
		for (const [second, third] of [
			[{ strict: true }, { timezone: 'UTC' }],
			[true, { timezone: 'UTC' }],
			[true, false],
			[{ strict: true }, false],
		]) {
			expect(errorOf(() => new kk_date(text, second, third))).toBe(MESSAGE);
		}
	});

	test('arguments that are not given do not hide the options', () => {
		for (const nothing of [undefined, null]) {
			for (const args of [
				[text, { strict: true }, nothing],
				[text, true, nothing],
				[text, nothing, { strict: true }],
				[text, nothing, true],
				[text, format, true, nothing],
				[text, format, { strict: true }, nothing, nothing],
			]) {
				expect(`${JSON.stringify(args)} ${errorOf(() => new kk_date(...args))}`).toBe(`${JSON.stringify(args)} Invalid Date`);
			}
			for (const args of [
				[text],
				[text, nothing],
				[text, nothing, nothing],
				[text, format, nothing],
				[text, format, nothing, nothing],
				[text, false, nothing],
				[text, format, {}],
			]) {
				expect(new kk_date(...args).format('YYYY-MM-DD')).toBe('2021-03-01');
			}
		}
	});
});

// Only another way to write the same letters is noticed ("timeZone"). A name with a letter missing can be anything: it is ignored, as the
// changelog says
test('a setting with a letter missing is ignored like every other name', () => {
	kk_date.config({ timezone: 'UTC', weekStartDay: 0 });
	expect(new kk_date('2024-08-23 14:00', { timezon: 'Asia/Tokyo' }).getTime()).toBe(Date.UTC(2024, 7, 23, 14));
	expect(errorOf(() => kk_date.config({ timezon: 'Asia/Tokyo', weekstart: 1, local: 'tr' }))).toBe('no error');
	expect(kk_date.getTimezone()).toBe('UTC');
	// 25 August 2024 was a Sunday, the first day of its week
	expect(new kk_date('2024-08-25').startOf('weeks').format('dddd, YYYY-MM-DD')).toBe('Sunday, 2024-08-25');
	const before = kk_date.caching_status();
	expect(errorOf(() => kk_date.caching({ statu: true, defaultTt: 60 }))).toBe('no error');
	expect(kk_date.caching_status()).toEqual(before);
});
