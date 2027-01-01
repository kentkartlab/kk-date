const { describe, test, expect, afterEach } = require('@jest/globals');
const moment = require('moment-timezone');
const { runInZone } = require('./helpers/run-in-zone');

// Engines like Hermes and older browsers do not have all of Intl. Every test loads kk-date anew without one part of
// it: the results have to be the same, or a clear error.
const originals = { ...Object.getOwnPropertyDescriptors(Intl) };
const prototypes = Object.getOwnPropertyDescriptors(Intl.DateTimeFormat.prototype);
const SUPPORTED_LOCALES_OF = Object.getOwnPropertyDescriptor(Intl.DateTimeFormat, 'supportedLocalesOf');

afterEach(() => {
	Object.defineProperties(Intl, originals);
	Object.defineProperties(Intl.DateTimeFormat.prototype, prototypes);
	delete globalThis.HermesInternal;
	jest.restoreAllMocks();
});

function load() {
	let kk_date;
	jest.isolateModules(() => {
		kk_date = require('../index');
	});
	kk_date.config({ timezone: 'UTC' });
	return kk_date;
}

// The modules below the class, which ask no question about the timezone of the system or a name first
function loadTimezones() {
	let modules;
	jest.isolateModules(() => {
		modules = { ...require('../src/timezone/offset'), ...require('../src/timezone/info') };
	});
	return modules;
}

const ZONES = ['America/New_York', 'Asia/Kolkata', 'Europe/Istanbul', 'Australia/Lord_Howe', 'America/St_Johns', 'UTC'];
const INSTANTS = [Date.UTC(1999, 0, 15, 12), Date.UTC(2010, 6, 15, 23, 59, 59), Date.UTC(2024, 2, 10, 7), Date.UTC(2024, 10, 3, 5, 30)];

// what every engine has to give, from moment-timezone
function expectRightOffsets(kk_date) {
	for (const zone of ZONES) {
		for (const ms of INSTANTS) {
			const shown = `${zone} ${new kk_date(ms).tz(zone).format('YYYY-MM-DD HH:mm:ss Z')}`;
			expect(shown).toBe(`${zone} ${moment.tz(ms, zone).format('YYYY-MM-DD HH:mm:ss Z')}`);
			expect(kk_date.getTimezoneOffset(zone, ms)).toBe(moment.tz(ms, zone).utcOffset() * 60000);
		}
	}
}

describe('offsets', () => {
	test('without the function `format`, from the parts', () => {
		Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', { configurable: true, get: () => undefined });
		const { offsetAt } = loadTimezones();
		for (const zone of ZONES) {
			for (const ms of INSTANTS) {
				expect(`${zone} ${offsetAt(zone, ms) / 60000}`).toBe(`${zone} ${moment.tz(ms, zone).utcOffset()}`);
			}
		}
	});

	// How versions of Hermes have split "GMT+05:30", and names that do not help
	test.each([
		[
			'sign and numbers of their own',
			(sign, h, m) => [
				['timeZoneName', 'GMT'],
				['literal', sign],
				['literal', h],
				['literal', ':'],
				['timeZoneName', m],
			],
		],
		[
			'a weekday behind them',
			(sign, h, m) => [
				['timeZoneName', 'GMT'],
				['literal', sign],
				['literal', h],
				['literal', ':'],
				['timeZoneName', m],
				['weekday', '5'],
			],
		],
		[
			'a name behind them',
			(sign, h, m) => [
				['timeZoneName', 'GMT'],
				['literal', `${sign}${h}:${m}`],
				['timeZoneName', 'Standard'],
			],
		],
		['no minutes when there are none', (sign, h, m) => [['timeZoneName', `GMT${sign}${Number(h)}${m === '00' ? '' : `:${m}`}`]]],
		['no offset at all', () => [['timeZoneName', 'GMT']]],
		[
			'a word instead',
			() => [
				['timeZoneName', 'GMT'],
				['literal', 'somewhere'],
			],
		],
		['no name of a timezone', () => [['weekday', 'M']]],
	])('split into parts: %s', (_name, split) => {
		const { formatToParts } = Intl.DateTimeFormat.prototype;
		Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', { configurable: true, get: () => undefined });
		Intl.DateTimeFormat.prototype.formatToParts = function (date) {
			const parts = formatToParts.call(this, date);
			const name = parts.find(({ type }) => type === 'timeZoneName')?.value;
			const offset = /^GMT([+-])(\d\d):(\d\d)$/.exec(name ?? '');
			return offset === null ? parts : split(...offset.slice(1)).map(([type, value]) => ({ type, value }));
		};
		const { offsetAt } = loadTimezones();
		for (const zone of ZONES) {
			for (const ms of INSTANTS) {
				expect(`${zone} ${offsetAt(zone, ms) / 60000}`).toBe(`${zone} ${moment.tz(ms, zone).utcOffset()}`);
			}
		}
	});

	// The offsets of the database: Istanbul was 1:55:52 in front of UTC until 1880, Liberia 0:44:30 behind it until 1972
	test.each([
		['in one part', (sign, h, m, s) => [['timeZoneName', `GMT${sign}${h}:${m}:${s}`]]],
		[
			'in parts',
			(sign, h, m, s) => [
				['timeZoneName', 'GMT'],
				['literal', sign],
				['timeZoneName', h],
				['literal', ':'],
				['timeZoneName', m],
				['literal', ':'],
				['timeZoneName', s],
			],
		],
	])('the seconds of an offset, %s', (_name, split) => {
		const TIMES = { 'Europe/Istanbul': ['+', '01', '55', '52'], 'Africa/Monrovia': ['-', '00', '44', '30'] };
		Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', { configurable: true, get: () => undefined });
		Intl.DateTimeFormat.prototype.formatToParts = function () {
			return split(...TIMES[this.resolvedOptions().timeZone]).map(([type, value]) => ({ type, value }));
		};
		const { offsetAt } = loadTimezones();
		expect(offsetAt('Europe/Istanbul', Date.UTC(1870, 0, 15))).toBe((3600 + 55 * 60 + 52) * 1000);
		expect(offsetAt('Africa/Monrovia', Date.UTC(1971, 0, 15))).toBe(-(44 * 60 + 30) * 1000);
	});

	// There, the clock shows a time in the east that no Date can hold
	test('without longOffset, up to the last instant of Date', () => {
		const LAST = 8.64e15;
		const answers = () => {
			const kk_date = load();
			return ['Asia/Tokyo', 'Pacific/Kiritimati', 'Europe/Berlin', 'America/New_York', 'UTC'].flatMap((zone) =>
				[LAST, LAST - 3600000, LAST - 20 * 3600000, LAST - 40 * 86400000, -LAST, 3600000 - LAST].map((ms) => {
					const start = () => {
						try {
							return new kk_date(ms).tz(zone).startOf('days').getTime();
						} catch ({ message }) {
							return message;
						}
					};
					return `${zone} ${ms} ${new kk_date(ms).tz(zone).format('YYYY-MM-DD HH:mm Z')} ${start()}`;
				}),
			);
		};
		const expected = answers();
		expect(expected[0]).toBe(`Asia/Tokyo ${LAST} 275760-09-13 09:00 +09:00 ${LAST - 9 * 3600000}`);
		const { DateTimeFormat } = Intl;
		jest.spyOn(Intl, 'DateTimeFormat').mockImplementation((locale, options) => {
			if (options?.timeZoneName === 'longOffset') {
				throw new RangeError('Value longOffset out of range');
			}
			return new DateTimeFormat(locale, options);
		});
		Object.setPrototypeOf(Intl.DateTimeFormat, DateTimeFormat);
		Intl.DateTimeFormat.prototype = DateTimeFormat.prototype;
		expect(answers()).toEqual(expected);
	});

	// (as older versions of ICU do)
	test('when the offset of London in winter is only "GMT"', () => {
		const { get } = Object.getOwnPropertyDescriptor(Intl.DateTimeFormat.prototype, 'format');
		const { formatToParts } = Intl.DateTimeFormat.prototype;
		Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', {
			configurable: true,
			get() {
				const format = get.call(this);
				return (date) => format(date).replace('GMT+00:00', 'GMT');
			},
		});
		Intl.DateTimeFormat.prototype.formatToParts = function (date) {
			return formatToParts.call(this, date).map((part) => (part.value === 'GMT+00:00' ? { ...part, value: 'GMT' } : part));
		};
		const kk_date = load();
		for (const [ms, expected] of [
			[Date.UTC(2024, 0, 15), '+00:00'],
			[Date.UTC(2024, 6, 15), '+01:00'],
		]) {
			expect(moment.tz(ms, 'Europe/London').format('Z')).toBe(expected);
			expect(new kk_date(ms).tz('Europe/London').format('Z')).toBe(expected);
		}
	});

	test('a timezone nobody knows is an error, a date that is none has no offset', () => {
		const { offsetAt, getTimezoneOffset } = loadTimezones();
		expect(() => offsetAt('Mars/Olympus', 0)).toThrow('Invalid timezone: Mars/Olympus');
		expect(offsetAt('Asia/Tokyo', Number.NaN)).toBeNaN();
		expect(() => getTimezoneOffset('Asia/Tokyo', new Date(Number.NaN))).toThrow('Invalid Date');
	});
});

test('Hermes: the timezone of the system is calculated with Intl', () => {
	globalThis.HermesInternal = {};
	const kk_date = load();
	expectRightOffsets(kk_date);
	const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const spy = jest.spyOn(Date.prototype, 'getTimezoneOffset');
	kk_date.config({ timezone: zone });
	expect(new kk_date('2024-08-23 10:30').add(1, 'months').getTime()).toBe(moment.tz('2024-09-23 10:30', zone).valueOf());
	expect(spy).not.toHaveBeenCalled();
});

describe('names', () => {
	test('without formatToParts(), a month behind a day is the name alone', () => {
		Intl.DateTimeFormat.prototype.formatToParts = undefined;
		const kk_date = load();
		expect(new kk_date('2024-01-15').config({ locale: 'ru' }).format('DD MMMM YYYY')).toBe('15 январь 2024');
		expect(new kk_date('15 Ağustos 2024').format('YYYY-MM-DD')).toBe('2024-08-15');
		expect(() => new kk_date('15 января 2024')).toThrow('Invalid Date');
	});

	test('without formatToParts(), Greek and Lithuanian have the names Intl prints alone', () => {
		const january = (locale) => new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(0);
		Intl.DateTimeFormat.prototype.formatToParts = undefined;
		const kk_date = load();
		for (const locale of ['el', 'lt']) {
			expect(new kk_date('2024-01-15').config({ locale }).format('MMMM YYYY')).toBe(`${january(locale)} 2024`);
			expect(new kk_date('2024-01-15').config({ locale }).format('YYYY MMMM DD')).toBe(`2024 ${january(locale)} 15`);
		}
	});

	test('when the parts have no month, the name alone is read', () => {
		const { formatToParts } = Intl.DateTimeFormat.prototype;
		Intl.DateTimeFormat.prototype.formatToParts = function (date) {
			return formatToParts.call(this, date).filter(({ type }) => type !== 'month');
		};
		const kk_date = load();
		expect(new kk_date('15 Ağustos 2024').format('YYYY-MM-DD')).toBe('2024-08-15');
		expect(new kk_date('2024-01-15').config({ locale: 'ru' }).format('DD MMMM')).toBe('15 январь');
	});

	test('without supportedLocalesOf(), every language is asked for', () => {
		Intl.DateTimeFormat.supportedLocalesOf = undefined;
		try {
			const kk_date = load();
			expect(new kk_date('15 Ağustos 2024').format('YYYY-MM-DD')).toBe('2024-08-15');
			expect(new kk_date('15 января 2024').format('YYYY-MM-DD')).toBe('2024-01-15');
		} finally {
			delete Intl.DateTimeFormat.supportedLocalesOf;
			Object.defineProperty(Intl.DateTimeFormat, 'supportedLocalesOf', SUPPORTED_LOCALES_OF);
		}
	});

	test('without Intl.Locale, a language is still checked', () => {
		// (the error is that of the engine, and not the same in all versions)
		let expected;
		try {
			new Intl.DateTimeFormat('no such language');
		} catch (error) {
			expected = error.message;
		}
		expect(expected).toMatch(/locale|language/);
		delete Intl.Locale;
		const kk_date = load();
		expect(new kk_date('2024-08-23').config({ locale: 'de' }).format('dddd')).toBe('Freitag');
		expect(() => kk_date.config({ locale: 'no such language' })).toThrow(expected);
	});

	test('without Intl.RelativeTimeFormat, only fromNow() is missing', () => {
		delete Intl.RelativeTimeFormat;
		const kk_date = load();
		const date = new kk_date('2024-08-23').config({ locale: 'de' });
		expect(date.format('dddd')).toBe('Freitag');
		expect(() => date.fromNow()).toThrow('fromNow() requires Intl.RelativeTimeFormat which is not available in this environment.');
	});
});

describe('names of timezones', () => {
	const summer = Date.UTC(2024, 7, 23);

	test('without `format`, and without a name in the parts', () => {
		const { checkTimezone, getTimezoneAbbreviation } = loadTimezones();
		checkTimezone('America/New_York');
		Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', { configurable: true, get: () => undefined });
		expect(getTimezoneAbbreviation('America/New_York', new Date(summer))).toBe('EDT');
		Intl.DateTimeFormat.prototype.formatToParts = () => [{ type: 'weekday', value: 'F' }];
		expect(getTimezoneAbbreviation('America/New_York', new Date(summer))).toBe('America/New_York');
	});

	// (an offset says what it is, and a name has to be compared with that of the timezone)
	test('of the system, when Intl does not say which it is', () => {
		expect(loadTimezones().timezoneName('en', undefined, 'long', summer)).toBeUndefined();
		const before = `const { resolvedOptions } = Intl.DateTimeFormat.prototype;
			Intl.DateTimeFormat.prototype.resolvedOptions = function () { return { ...resolvedOptions.call(this), timeZone: undefined }; };`;
		const body = `const read = (text) => { try { return new kk_date(text).toISOString(); } catch (error) { return error.message; } };
			return [kk_date.getTimezone() === undefined, ...['(CEST)', '(UTC+2)', '(Central European Summer Time)'].map((zone) => read('2024-08-23 10:30 ' + zone))];`;
		const instant = '2024-08-23T08:30:00.000Z';
		expect(runInZone('Europe/Berlin', body, undefined, before)).toEqual([true, instant, instant, 'Invalid Date']);
	});

	test('zzz is the short name when there is no long one', () => {
		const { formatToParts } = Intl.DateTimeFormat.prototype;
		Intl.DateTimeFormat.prototype.formatToParts = function (date) {
			return formatToParts.call(this, date).filter(({ value }) => value !== 'Eastern Daylight Time');
		};
		expect(new (load())(summer).tz('America/New_York').format('zzz')).toBe('EDT');
		Intl.DateTimeFormat.prototype.formatToParts = () => {
			throw new Error('not supported');
		};
		expect(new (load())(summer).tz('America/New_York').format('zzz')).toBe('EDT');
	});
});

describe('getAvailableTimezones()', () => {
	test.each([
		['is missing', undefined],
		[
			'throws',
			() => {
				throw new RangeError('timeZone');
			},
		],
		['has none', () => []],
	])('common timezones when Intl.supportedValuesOf %s', (_name, supportedValuesOf) => {
		Object.defineProperty(Intl, 'supportedValuesOf', { value: supportedValuesOf, configurable: true, writable: true });
		const zones = load().getAvailableTimezones();
		expect(zones).toEqual(expect.arrayContaining(['UTC', 'Europe/Istanbul', 'America/New_York', 'Asia/Tokyo']));
		expect(zones.filter((zone) => moment.tz.zone(zone) === null)).toEqual([]);
		expect(new Set(zones).size).toBe(zones.length);
	});

	test('only those the engine really knows', () => {
		const DateTimeFormat = Intl.DateTimeFormat;
		const kk_date = load();
		Object.defineProperty(Intl, 'supportedValuesOf', { value: undefined, configurable: true, writable: true });
		Intl.DateTimeFormat = class extends DateTimeFormat {
			constructor(locale, options) {
				if (options?.timeZone === 'Asia/Tokyo') {
					throw new RangeError('Invalid time zone specified: Asia/Tokyo');
				}
				super(locale, options);
			}
		};
		const zones = kk_date.getAvailableTimezones();
		expect(zones).toContain('Europe/Istanbul');
		expect(zones).not.toContain('Asia/Tokyo');
	});

	test('a list that is there later, from a polyfill, is taken', () => {
		const kk_date = load();
		Object.defineProperty(Intl, 'supportedValuesOf', { value: undefined, configurable: true, writable: true });
		expect(kk_date.getAvailableTimezones()).not.toContain('Asia/Kathmandu');
		Object.defineProperty(Intl, 'supportedValuesOf', { value: () => ['Asia/Kathmandu'], configurable: true, writable: true });
		expect(kk_date.getAvailableTimezones()).toEqual(['UTC', 'Asia/Kathmandu']);
	});

	test('UTC is there once, whether the engine lists it or not', () => {
		for (const listed of [
			['Europe/Istanbul', 'UTC'],
			['Europe/Istanbul', 'Asia/Tokyo'],
		]) {
			Object.defineProperty(Intl, 'supportedValuesOf', { value: () => listed, configurable: true, writable: true });
			const zones = load().getAvailableTimezones();
			expect(zones.filter((zone) => zone === 'UTC')).toEqual(['UTC']);
			expect(zones).toContain('Europe/Istanbul');
		}
	});
});

describe('engines whose Intl prints something else', () => {
	/** Intl with other parts for some languages: `change` gets those of a formatter, and returns the ones of the engine. */
	function engine(change) {
		const Original = Intl.DateTimeFormat;
		const create = ([locale, options]) => {
			const formatter = new Original(locale, options);
			const formatToParts = (date) => change(formatter.formatToParts(date), { language: String(locale).split('-')[0], options, date, Original });
			const format = (date) =>
				formatToParts(date)
					.map(({ value }) => value)
					.join('');
			return { format, formatToParts, resolvedOptions: () => formatter.resolvedOptions() };
		};
		Intl.DateTimeFormat = new Proxy(Original, { construct: (_, args) => create(args), apply: (_, _self, args) => create(args) });
		return load();
	}
	const read = (kk_date, text) => {
		try {
			return new kk_date(text).format('YYYY-MM-DD HH:mm');
		} catch (error) {
			return error.message;
		}
	};

	// Chrome does so for Azeri, Bosnian, Punjabi and Uzbek, Safari for others: they are listed, but print the names of no language
	test('"M01" and "Thu" are no names in full, of any language', () => {
		const WITHOUT_NAMES = ['az', 'bs', 'pa', 'uz', 'kok', 'ff'];
		const asked = new Set();
		const kk_date = engine((parts, { language, options, date, Original }) => {
			if (!WITHOUT_NAMES.includes(language)) {
				return parts;
			}
			asked.add(language);
			const weekday = new Original('en', { weekday: 'short', timeZone: 'UTC' }).format(date);
			const month = `M${String(new Date(date).getUTCMonth() + 1).padStart(2, '0')}`;
			const names = { month: options.month === 'numeric' ? undefined : month, weekday };
			return parts.map(({ type, value }) => ({ type, value: names[type] ?? value }));
		});
		expect([
			kk_date.isValid('Fri', 'dddd', true),
			kk_date.isValid('M12', 'MMMM', true),
			kk_date.isValid('Mon, 01 January 2024', 'dddd, DD MMMM YYYY', true),
		]).toEqual([false, false, false]);
		expect([read(kk_date, 'M03 2024'), read(kk_date, '5 M03 2024')]).toEqual(['Invalid Date', 'Invalid Date']);
		// the names the engine has
		expect([
			kk_date.isValid('Friday', 'dddd', true),
			kk_date.isValid('Cuma', 'dddd', true),
			kk_date.isValid('Aralık', 'MMMM', true),
			kk_date.isValid('Fri', 'ddd', true),
		]).toEqual([true, true, true, true]);
		expect(read(kk_date, '5 Mart 2024')).toBe('2024-03-05 00:00');
		expect([...asked].sort()).toEqual([...WITHOUT_NAMES].sort());
	});

	// The user of an application in Azeri saw "Wed, 25 M12 2024" in Chrome, and "-3 h" for "3 hours ago"
	test('such a language is one the engine does not have: the global one is used, and English instead of a global one', () => {
		const kk_date = engine((parts, { language, date, Original }) => {
			const weekday = new Original('en', { weekday: 'short', timeZone: 'UTC' }).format(date);
			const names = { month: `M${String(new Date(date).getUTCMonth() + 1).padStart(2, '0')}`, weekday };
			return ['az', 'co'].includes(language) ? parts.map(({ type, value }) => ({ type, value: names[type] ?? value })) : parts;
		});
		const WEDNESDAY = Date.UTC(2024, 11, 25, 10);
		const show = (date) => [
			date.format('dddd, D MMMM YYYY'),
			date.format('ddd dd MMM'),
			date.toLocaleDateString({ dateStyle: 'full' }),
			date.toLocaleTimeString(),
			new kk_date(Date.now() - 3 * 3600000).config(date.temp_config).fromNow(),
		];
		const GERMAN = ['Mittwoch, 25 Dezember 2024', 'Mi Mi Dez', 'Mittwoch, 25. Dezember 2024', '10:00:00', 'vor 3 Stunden'];
		const ENGLISH = [
			'Wednesday, 25 December 2024',
			'Wed We Dec',
			'Wednesday, December 25, 2024',
			expect.stringMatching(/^10:00:00\sAM$/),
			'3 hours ago',
		];
		kk_date.config({ timezone: 'UTC' });
		for (const locale of ['az', 'co', 'az-Latn-AZ']) {
			for (const [global, expected] of [
				['de', GERMAN],
				['en', ENGLISH],
			]) {
				kk_date.config({ locale: global });
				expect([locale, global, ...show(new kk_date(WEDNESDAY).config({ locale }))]).toEqual([locale, global, ...expected]);
			}
			kk_date.config({ locale });
			expect([locale, ...show(new kk_date(WEDNESDAY))]).toEqual([locale, ...ENGLISH]);
			expect(read(kk_date, '25 December 2024')).toBe('2024-12-25 00:00');
		}
		// one with names that begin with "M"
		kk_date.config({ locale: 'tr' });
		expect(new kk_date('2024-03-05').format('dddd, D MMMM')).toBe('Salı, 5 Mart');
	});

	// Safari writes "Jan 5, 2019 at 10:30 PM", Chrome and Node.js "Jan 5, 2019, 10:30 PM" in every length but the long one
	test('a time behind a comma is read, whatever the engine writes there in English', () => {
		const TEXTS = [
			['5 January 2019 10:30.', '2019-01-05 10:30'],
			['January 5, 2019, 10:30 p.m', '2019-01-05 22:30'],
			['January 5, 2019 10:30 p.m', '2019-01-05 22:30'],
			['January 5, 2019, 10:30.', '2019-01-05 10:30'],
			['January 5, 2019 at 10:30 p.m', '2019-01-05 22:30'],
		];
		let changed = 0;
		const safari = engine((parts, { language }) => {
			const hour = parts.findIndex(({ type }) => type === 'hour');
			if (language !== 'en' || hour < 1 || parts[hour - 1].value !== ', ') {
				return parts;
			}
			changed++;
			return parts.map((part, index) => (index === hour - 1 ? { type: 'literal', value: ' at ' } : part));
		});
		expect(TEXTS.map(([text]) => [text, read(safari, text)])).toEqual(TEXTS);
		expect(changed).toBeGreaterThan(0);
	});

	test('one that only has the Gregorian calendar: AD stays the name of its era', () => {
		const { DateTimeFormat } = originals;
		// (what the option is for such an engine: a name it does not know)
		function Gregorian(locale, options) {
			return new DateTimeFormat.value(locale, { ...options, calendar: 'gregory' });
		}
		Object.assign(Gregorian, { prototype: DateTimeFormat.value.prototype, supportedLocalesOf: DateTimeFormat.value.supportedLocalesOf });
		Object.defineProperty(Intl, 'DateTimeFormat', { ...DateTimeFormat, value: Gregorian });
		const kk_date = load();
		const read = (text) => {
			try {
				return new kk_date(text).format('YYYY-MM-DD');
			} catch ({ message }) {
				return message;
			}
		};
		// (the years 1200 to 1600 could be those of the Islamic calendar, and 2350 one of the Buddhist)
		const rows = ['Anno Domini 23.08.2024', 'Anno Domini 23.08.1300', 'AD 23.08.1300', 'н. э. 23.08.1300', 'AD 23.08.2350'];
		expect(rows.map(read)).toEqual(['2024-08-23', '1300-08-23', '1300-08-23', '1300-08-23', '2350-08-23']);
		expect(['BC 23.08.1300', 'Before Christ 23.08.1300'].map(read)).toEqual(['Invalid Date', 'Invalid Date']);
		kk_date.config({ locale: 'de' });
		expect(['n. Chr. 23.08.1300', 'v. Chr. 23.08.1300'].map(read)).toEqual(['1300-08-23', 'Invalid Date']);
	});

	test('one that prints no numbers does not keep kk-date from loading', () => {
		const kk_date = engine((parts, { options }) => (options?.hourCycle === 'h23' ? parts.map(({ type }) => ({ type, value: 'x' })) : parts));
		expect(read(kk_date, '2024-08-23 10:30')).toBe('2024-08-23 10:30');
		expect(kk_date.getUserTimezone()).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
	});
});

// The clock and the class Date are looked at in mocks-put-back.test.js, in processes of their own, the errors of Intl in failing-intl.test.js
describe('what says nothing, or says no', () => {
	test('an engine without names for timezones: their ids, and a remark with a name is no timezone it knows', () => {
		const { DateTimeFormat } = Intl;
		Intl.DateTimeFormat = new Proxy(DateTimeFormat, {
			construct(target, [locale, options]) {
				if (options?.timeZoneName !== undefined) {
					throw new RangeError(`Value ${options.timeZoneName} out of range for Intl.DateTimeFormat options property timeZoneName`);
				}
				return new target(locale, options);
			},
		});
		const kk_date = load();
		expect(kk_date.getTimezoneAbbreviation('Europe/Berlin', new Date(Date.UTC(2024, 7, 23)))).toBe('Europe/Berlin');
		expect(new kk_date('2024-08-23T10:30:00Z').tz('Europe/Berlin').format('HH:mm z')).toBe('12:30 Europe/Berlin');
		// (UTC is known without Intl)
		expect(new kk_date('2024-08-23 10:30 (UTC)').toISOString()).toBe('2024-08-23T10:30:00.000Z');
		kk_date.config({ timezone: 'Europe/Berlin', locale: 'cv' });
		for (const text of ['23.08.2024 10:30 (CET Berlin)', '23 August 2024 10:30 (Central European Summer Time)']) {
			expect(() => new kk_date(text)).toThrow('Invalid Date');
		}
	});

	test('without formatToParts(), a weekday in a date is the name alone', () => {
		Intl.DateTimeFormat.prototype.formatToParts = undefined;
		const kk_date = load();
		expect(new kk_date('2024-01-01').config({ locale: 'lv' }).format('dddd, D')).toBe('Pirmdiena, 1');
	});

	test('a full stack is no answer of Intl, and is thrown', () => {
		const kk_date = load();
		const { DateTimeFormat } = Intl;
		Intl.DateTimeFormat = new Proxy(DateTimeFormat, {
			construct() {
				throw new RangeError('Maximum call stack size exceeded');
			},
		});
		expect(() => kk_date.checkTimezone('Pacific/Apia')).toThrow('Maximum call stack size exceeded');
		Intl.DateTimeFormat = DateTimeFormat;
		expect(kk_date.checkTimezone('Pacific/Apia')).toBe(true);
	});

	test.each([[undefined], [Number.NaN], ['2024'], [null]])('a clock that says %p: no today, and entries of the cache keep their time', (nothing) => {
		const kk_date = load();
		kk_date.caching({ status: true, defaultTtl: 60 });
		const now = jest.spyOn(Date, 'now');
		now.mockReturnValue(Date.UTC(2024, 7, 23, 10));
		const text = '23 Aug 2024 10:30';
		expect(new kk_date(text).toISOString()).toBe('2024-08-23T10:30:00.000Z');
		now.mockReturnValue(nothing);
		if (Number.isNaN(Number(nothing)) || typeof nothing === 'undefined') {
			expect(() => new kk_date('14:30')).toThrow('Invalid Date');
		}
		expect(new kk_date(text).toISOString()).toBe('2024-08-23T10:30:00.000Z');
		now.mockReturnValue(Date.UTC(2024, 7, 24, 10));
		expect(new kk_date('14:30').toISOString()).toBe('2024-08-24T14:30:00.000Z');
		expect(new kk_date(text).toISOString()).toBe('2024-08-23T10:30:00.000Z');
	});
});
