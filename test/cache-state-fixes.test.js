const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const kk_date = require('../index');
const moment = require('moment-timezone');
const constants = require('../constants');
const { SLOTS } = require('../src/format/result-cache');
const { countIntlCalls } = require('./helpers/count-intl-calls');
const { ORDINARY_DAY } = require('./helpers/ordinary-day');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

afterAll(() => {
	kk_date.caching({ status: false });
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

describe('constructor parse cache', () => {
	beforeEach(() => {
		kk_date.caching({ status: true, defaultTtl: 3600 });
	});
	afterEach(() => {
		jest.useRealTimers();
		kk_date.caching({ status: false });
	});

	test('a forced template and auto-detection of the same text never share a cache entry', () => {
		expect(new kk_date('2024-05-03', 'YYYY-DD-MM').format('YYYY-MM-DD')).toBe('2024-03-05');
		expect(new kk_date('2024-05-03').format('YYYY-MM-DD')).toBe('2024-05-03');
		expect(new kk_date('2024-05-03', 'YYYY-MM-DD').format('YYYY-MM-DD')).toBe('2024-05-03');
		expect(new kk_date('2024-05-03', 'YYYY-DD-MM').format('YYYY-MM-DD')).toBe('2024-03-05');
		// the other order
		expect(new kk_date('2024-01-02', 'YYYY-MM-DD').format('YYYY-MM-DD')).toBe('2024-01-02');
		expect(new kk_date('2024-01-02', 'YYYY-DD-MM').format('YYYY-MM-DD')).toBe('2024-02-01');
		// time-only text: 03h45 auto-detected, 3m45s with mm:ss (today, which has to have a midnight)
		jest.useFakeTimers({ now: ORDINARY_DAY });
		expect(new kk_date('03:45').format('HH:mm:ss')).toBe('03:45:00');
		expect(new kk_date('03:45', 'mm:ss').format('HH:mm:ss')).toBe('00:03:45');
	});

	test('a cached text still validates a forced template', () => {
		new kk_date('15.01.2024');
		new kk_date('15.01.2024');
		expect(() => new kk_date('15.01.2024', '[BOGUS]')).toThrow('Unsupported Format! [BOGUS] !');
		expect(() => new kk_date('15.01.2024', 'BOGUS')).toThrow('Invalid format ! BOGUS !'); // (S is a token)
		expect(() => new kk_date('15.01.2024', 'YYYY-MM-DD')).toThrow('Invalid format ! YYYY-MM-DD !');
	});

	test('today-relative inputs are not cached across midnight or New Year', () => {
		kk_date.config({ timezone: 'UTC' });
		jest.useFakeTimers({ now: Date.UTC(2026, 9, 19, 23, 50) });
		expect(new kk_date('09:00').format('YYYY-MM-DD HH:mm')).toBe('2026-10-19 09:00');
		jest.setSystemTime(Date.UTC(2026, 9, 20, 0, 10));
		expect(new kk_date('09:00').format('YYYY-MM-DD HH:mm')).toBe('2026-10-20 09:00');
		// (twenty minutes: an entry is kept for an hour)
		jest.setSystemTime(Date.UTC(2026, 11, 31, 23, 50));
		expect(new kk_date('15 March').format('YYYY-MM-DD')).toBe('2026-03-15');
		jest.setSystemTime(Date.UTC(2027, 0, 1, 0, 10));
		expect(new kk_date('15 March').format('YYYY-MM-DD')).toBe('2027-03-15');
		kk_date.config({ timezone: SYSTEM_TIMEZONE });
	});

	test('today-relative parses are reused on the same day only (also within the TTL)', () => {
		kk_date.caching({ status: true, defaultTtl: 7 * 86400 });
		kk_date.config({ timezone: 'UTC' });
		try {
			jest.useFakeTimers({ now: Date.UTC(2026, 11, 31, 23, 55) });
			expect(new kk_date('15 March').format('YYYY-MM-DD')).toBe('2026-03-15');
			expect(new kk_date('15', 'DD').format('YYYY-MM-DD')).toBe('2026-12-15');
			expect(new kk_date('March', 'MMMM').format('YYYY-MM-DD')).toBe('2026-03-01');
			// same day: served from the cache
			const hits = kk_date.caching_status().totalHits;
			expect(new kk_date('15 March').format('YYYY-MM-DD')).toBe('2026-03-15');
			expect(new kk_date('15', 'DD').format('YYYY-MM-DD')).toBe('2026-12-15');
			expect(new kk_date('March', 'MMMM').format('YYYY-MM-DD')).toBe('2026-03-01');
			expect(kk_date.caching_status().totalHits - hits).toBe(3);
			// ten minutes later it is a new year: the entries (still within their TTL) are not reused
			jest.setSystemTime(Date.UTC(2027, 0, 1, 0, 5));
			expect(new kk_date('15 March').format('YYYY-MM-DD')).toBe('2027-03-15');
			expect(new kk_date('15', 'DD').format('YYYY-MM-DD')).toBe('2027-01-15');
			expect(new kk_date('March', 'MMMM').format('YYYY-MM-DD')).toBe('2027-03-01');
		} finally {
			kk_date.config({ timezone: SYSTEM_TIMEZONE });
		}
	});

	test('a today-relative parse is not reused after the global timezone moves to another date', () => {
		kk_date.config({ timezone: 'UTC' });
		try {
			// 2026-12-31 12:00 UTC is already 2027-01-01 02:00 in Pacific/Kiritimati (UTC+14)
			jest.useFakeTimers({ now: Date.UTC(2026, 11, 31, 12, 0) });
			expect(new kk_date('15 January').format('YYYY-MM-DD')).toBe('2026-01-15');
			kk_date.config({ timezone: 'Pacific/Kiritimati' });
			expect(new kk_date('15 January').format('YYYY-MM-DD')).toBe('2027-01-15');
			kk_date.config({ timezone: 'UTC' });
			expect(new kk_date('15 January').format('YYYY-MM-DD')).toBe('2026-01-15');
		} finally {
			kk_date.config({ timezone: SYSTEM_TIMEZONE });
		}
	});

	test('a text equal to another input key never serves or poisons that input', () => {
		// a forced parse is stored under `${template}\u0001${text}`, which is itself a possible text
		// (the engine's parser even accepts it); the key spaces overlap, the entries must not mix
		kk_date.config({ timezone: 'UTC' });
		try {
			new kk_date('DD/MM/YYYY\u000104/01/2019');
			expect(new kk_date('04/01/2019', 'DD/MM/YYYY').format('YYYY-MM-DD')).toBe('2019-01-04');
			kk_date.caching_flush();
			new kk_date('17/05/1986', 'DD/MM/YYYY');
			// without the cache this text is invalid; a cached forced parse must not make it valid
			expect(() => new kk_date('DD/MM/YYYY\u000117/05/1986')).toThrow('Invalid Date');
			expect(new kk_date('17/05/1986', 'DD/MM/YYYY').format('YYYY-MM-DD')).toBe('1986-05-17');
		} finally {
			kk_date.config({ timezone: SYSTEM_TIMEZONE });
		}
	});

	test('month names are resolved again when the global locale changes language', () => {
		// "listopad" is October in Croatian and November in Polish
		try {
			for (const [locale, month] of [
				['hr', '10'],
				['pl', '11'],
				['hr', '10'],
			]) {
				kk_date.config({ locale });
				expect(new kk_date('15 listopad 2024').format('YYYY-MM-DD')).toBe(`2024-${month}-15`);
				expect(new kk_date('15 listopad 2024', 'DD MMMM YYYY').format('YYYY-MM-DD')).toBe(`2024-${month}-15`);
			}
			// another region can have other names ("Jänner" in de-AT): read again once, then reused
			kk_date.config({ locale: 'hr-HR' });
			const hits = kk_date.caching_status().totalHits;
			expect(new kk_date('15 listopad 2024').format('YYYY-MM-DD')).toBe('2024-10-15');
			expect(kk_date.caching_status().totalHits - hits).toBe(0);
			expect(new kk_date('15 listopad 2024').format('YYYY-MM-DD')).toBe('2024-10-15');
			expect(kk_date.caching_status().totalHits - hits).toBe(1);
		} finally {
			kk_date.config({ locale: 'en' });
		}
	});

	test('a strict parse is not reused when the weekday is checked in another language', () => {
		// "Ati" is Monday in Koyra Chiini. With English it is no name at all, so there is nothing to check; 7 August 2024
		// was a Wednesday
		const text = 'Ati, 2024-08-07';
		const read = () => {
			try {
				return new kk_date(text, { strict: true }).format('YYYY-MM-DD');
			} catch (error) {
				return error.message;
			}
		};
		expect(new Intl.DateTimeFormat('khq', { weekday: 'short' }).format(new Date(2024, 7, 5))).toBe('Ati');
		try {
			const expected = ['en', 'khq', 'en'].map((locale) => {
				kk_date.config({ locale });
				kk_date.caching({ status: false });
				const uncached = read();
				kk_date.caching({ status: true });
				return uncached;
			});
			const cached = ['en', 'khq', 'en'].map((locale) => {
				kk_date.config({ locale });
				read();
				return read();
			});
			expect(cached).toEqual(expected);
			expect(cached[1]).toBe('Invalid Date');
		} finally {
			kk_date.config({ locale: 'en' });
		}
	});

	test('a cached text means what it means without the cache, after any change of the settings', () => {
		// a small generator of random numbers, the same in every run
		let seed = 20261228;
		const random = (n) => {
			seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
			return (seed >> 8) % n;
		};
		const pick = (list) => list[random(list.length)];
		const LOCALES = ['en', 'de', 'cs', 'hr', 'pl', 'az', 'pt', 'vi', 'fa', 'khq', 'luo', 'ga', 'ar-LB', 'de-AT', 'br', 'el'];
		const names = LOCALES.flatMap((locale) => {
			const name = (options) => new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC', calendar: 'gregory' });
			return ['long', 'short'].flatMap((style) =>
				[0, 1, 2, 3, 4, 5, 6].map((i) => [
					name({ weekday: style }).format(Date.UTC(2024, 7, 5 + i)),
					name({ month: style }).format(Date.UTC(2024, i + random(6), 15)),
				]),
			);
		});
		const SPELLINGS = [
			([weekday], [, month], day) => [`${weekday}, ${day} ${month} 2024`],
			([weekday], [, month], day) => [`${weekday}, ${day} ${month} 2024`, 'dddd, DD MMMM YYYY'],
			([weekday], _, day) => [`${weekday}, 2024-08-${day}`],
			([weekday], _, day) => [`${weekday} ${day}.08.2024 10:30`],
			(_, [, month], day) => [`${day} ${month}`],
			(_, [, month], day) => [`${day} ${month}`, 'DD MMM'],
			(_, [, month]) => [`${month} 2024`],
			([weekday], [, month], day) => [`${day} ${month} ${weekday}`],
			([weekday]) => [weekday, 'dddd'],
		];
		const inputs = Array.from({ length: 80 }, () => pick(SPELLINGS)(pick(names), pick(names), 10 + random(19)));
		// a copy of the library that never uses the cache
		let uncached_kk;
		jest.isolateModules(() => {
			uncached_kk = require('../index');
		});
		const read = (Kk, args) => {
			try {
				const date = new Kk(...args);
				return `${date.getTime()} ${date.detected_format}`;
			} catch (error) {
				return error.message;
			}
		};
		const wrong = [];
		let valid = 0;
		const hits = kk_date.caching_status().totalHits;
		try {
			for (let i = 0; i < 4000; i++) {
				if (i % 3 === 0) {
					const setting = pick([
						() => ({ locale: pick(LOCALES) }),
						() => ({ locale: pick(LOCALES) }),
						() => ({ timezone: pick(['UTC', 'Europe/Istanbul', 'America/Santiago', 'Pacific/Apia']) }),
						() => ({ strict: random(2) === 0 }),
						() => ({ weekStartDay: random(7) }),
						() => ({ disambiguation: pick(['compatible', 'earlier', 'later']) }),
					])();
					kk_date.config(setting);
					uncached_kk.config(setting);
				}
				const args = pick(inputs);
				const cached = read(kk_date, args);
				const uncached = read(uncached_kk, args);
				valid += uncached.startsWith('Invalid') ? 0 : 1;
				if (cached !== uncached) {
					wrong.push(`${args}: ${cached}, without the cache ${uncached}`);
				}
			}
		} finally {
			kk_date.config({ locale: 'en', timezone: SYSTEM_TIMEZONE, strict: false, weekStartDay: 0, disambiguation: 'compatible' });
		}
		expect(wrong).toEqual([]);
		expect(valid).toBeGreaterThan(2300);
		expect(kk_date.caching_status().totalHits - hits).toBeGreaterThan(300);
	});

	test('cloning a KkDate never consults the text cache (no toString() lookup)', () => {
		const a = new kk_date('2024-01-15T10:00:00.500Z');
		new kk_date(a.toString()); // caches the second-precision text of a
		kk_date.config({ timezone: 'America/New_York' });
		const clone = new kk_date(a);
		expect(clone.getTime()).toBe(a.getTime());
		expect(clone.detected_format).toBe('kkDate');
		expect(a.diff(a, 'seconds')).toBe(0);
		kk_date.config({ timezone: SYSTEM_TIMEZONE });
	});

	test('entries expire at their TTL even before the periodic cleaner runs', () => {
		kk_date.caching({ status: true, defaultTtl: 1 });
		jest.useFakeTimers({ now: Date.UTC(2024, 0, 1) });
		new kk_date('15.01.2024 10:00');
		const hits = kk_date.caching_status().totalHits;
		new kk_date('15.01.2024 10:00');
		expect(kk_date.caching_status().totalHits).toBe(hits + 1);
		jest.setSystemTime(Date.UTC(2024, 0, 1, 0, 0, 3));
		const misses = kk_date.caching_status().totalMisses;
		new kk_date('15.01.2024 10:00');
		expect(kk_date.caching_status().totalMisses).toBe(misses + 1);
	});

	test('caching_flush() keeps the full capacity', () => {
		const text = (i) =>
			`${String(1 + (i % 28)).padStart(2, '0')}.${String(1 + (Math.floor(i / 28) % 12)).padStart(2, '0')}.${1800 + Math.floor(i / 336)} 10:00`;
		for (let i = 0; i < 10500; i++) {
			new kk_date(text(i));
		}
		kk_date.caching_flush();
		for (let i = 20000; i < 23000; i++) {
			new kk_date(text(i));
		}
		expect(kk_date.caching_status().cacheSize).toBe(3000);
	});

	test('prototype keys are neither hits nor crashes', () => {
		const hits = kk_date.caching_status().totalHits;
		for (const key of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
			expect(() => new kk_date(key)).toThrow('Invalid Date');
		}
		expect(kk_date.caching_status().totalHits).toBe(hits);
	});

	test('a text with two formats in turn is two entries, and neither replaces the other', () => {
		const read = (template) => new kk_date('2024-05-03', template).format('YYYY-MM-DD');
		const read_both = () => [read('YYYY-MM-DD'), read('YYYY-DD-MM')];
		expect(read_both()).toEqual(['2024-05-03', '2024-03-05']);
		const { totalHits, cacheSize } = kk_date.caching_status();
		expect(read_both()).toEqual(['2024-05-03', '2024-03-05']);
		expect(kk_date.caching_status()).toMatchObject({ totalHits: totalHits + 2, cacheSize });
	});

	test('what is not kept is not kept with white space around it either', () => {
		const { cacheSize } = kk_date.caching_status();
		for (const text of [' 2024-01-15 ', '  14:30', '\t14:30:45']) {
			expect(new kk_date(text).format('mm')).toBe(text.includes('30') ? '30' : '00');
		}
		expect(kk_date.caching_status().cacheSize).toBe(cacheSize);
	});

	test('what a parse that threw has noted is forgotten before the next one', () => {
		const capture = require('../src/parse/capture');
		const { getMonthNumber, takeLocaleNamesUsed } = require('../src/locale/names');
		capture.captureWallForParse();
		capture.localFromFields(2024, 0, 15, 10, 30, 0, 0);
		capture.parseToday();
		getMonthNumber('Ocak');
		capture.resetParseCapture(false, undefined, 'compatible');
		expect(capture.takeParsedWall()).toBeNaN();
		expect(capture.takeParsedToday()).toBeNaN();
		expect(takeLocaleNamesUsed()).toBe(false);
		// and the wall clock is not noted any more, unless it is for each parse
		try {
			for (const isForEach of [true, false]) {
				capture.setWallCapture(isForEach);
				capture.captureWallForParse();
				capture.resetParseCapture(false, undefined, 'compatible');
				capture.localFromFields(2024, 0, 15, 10, 30, 0, 0);
				expect(capture.takeParsedWall()).toBe(isForEach ? Date.UTC(2024, 0, 15, 10, 30) : Number.NaN);
			}
		} finally {
			kk_date.setTimezone('UTC'); // (decides it again)
		}
	});

	test('uncached shapes are not looked up, so they do not count as misses', () => {
		const misses = kk_date.caching_status().totalMisses;
		new kk_date('2024-01-15');
		new kk_date('14:30');
		new kk_date(new kk_date('2024-01-15'));
		new kk_date(1700000000);
		expect(kk_date.caching_status().totalMisses).toBe(misses);
		// (a day in the middle: this one takes longer to read)
		new kk_date('2024-12-15');
		expect(kk_date.caching_status().totalMisses).toBe(misses);
		new kk_date('2024-13-05');
		expect(kk_date.caching_status().totalMisses).toBe(misses + 1);
	});

	test('caching({ defaultTtl }) given before caching is enabled is kept', () => {
		kk_date.caching({ status: false });
		kk_date.caching({ defaultTtl: 42 });
		kk_date.caching({ status: true });
		expect(kk_date.caching_status().defaultTtl).toBe(42);
		kk_date.caching({ defaultTtl: 1300 });
	});
});

describe('enabling caching does not keep the process alive', () => {
	test('a script that only enables caching exits by itself', () => {
		const index = path.join(__dirname, '..', 'index.js');
		// (one that does not is ended after the timeout, and has no exit code. It takes a tenth of a second, but 15 were not enough on a busy computer)
		const result = spawnSync(
			process.execPath,
			['-e', `require(${JSON.stringify(index)}).caching({ status: true }); new (require(${JSON.stringify(index)}))('15.01.2024');`],
			{
				timeout: 120000,
			},
		);
		expect(result.status).toBe(0);
	});
});

describe('configuration changes are atomic', () => {
	afterEach(() => {
		kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
	});

	test('a global config() that throws applies nothing and leaves cached formats valid', () => {
		const a = new kk_date('2024-01-15 10:00:00');
		expect(a.format('dddd')).toBe('Monday');
		expect(() => kk_date.config({ locale: 'tr', timezone: 'Bad/Zone' })).toThrow('Invalid timezone: Bad/Zone');
		expect(constants.global_config.locale).toBe('en');
		a.add(1, 'days');
		expect(a.format('dddd')).toBe('Tuesday');
		expect(new kk_date('2024-01-16 10:00:00').config({ locale: 'en' }).format('dddd')).toBe('Tuesday');
		expect(() => kk_date.config({ locale: 'tr', weekStartDay: 9 })).toThrow('weekStartDay must be between 0 and 6');
		expect(constants.global_config.locale).toBe('en');
	});

	test('an instance config() that throws leaves the instance untouched', () => {
		const d = new kk_date('2024-01-15');
		expect(() => d.config({ locale: 'xx-INVALID-locale-!!' })).toThrow('locale not valid for BCP 47, config error !');
		expect(d.format('dddd')).toBe('Monday');
		expect(d.temp_config).toEqual(new kk_date('2024-01-15').temp_config);
		expect(new kk_date().add(-5, 'minutes').fromNow()).toBe('5 minutes ago');
		expect(() => d.config({ timezone: 'Europe/Istanbul', weekStartDay: 9 })).toThrow('weekStartDay must be between 0 and 6');
		expect(d.temp_config.timezone).toBeUndefined();
	});

	test('timezones must be non-empty strings', () => {
		for (const value of [undefined, null, '', 42]) {
			expect(() => kk_date.setTimezone(value)).toThrow('Invalid timezone');
			expect(() => new kk_date('2024-01-15').tz(value)).toThrow('Invalid timezone');
			expect(() => kk_date.checkTimezone(value)).toThrow('Invalid timezone');
		}
		expect(kk_date.getTimezone()).toBe(SYSTEM_TIMEZONE);
	});
});

describe('caches stay bounded', () => {
	test('timezone offsets of many distinct days are answered from the cache on repeat passes', () => {
		// each day is looked up once per pass: after the first pass no Intl call is needed (the cache
		// used to thrash here, clearing itself every pass: 15,000 Intl calls). Counted rather than
		// timed, since a time budget fails at random on a busy machine.
		const { getTimezoneOffset } = kk_date;
		const dates = Array.from({ length: 5000 }, (_, i) => new Date(Date.UTC(2000, 0, 1, 10, 30) + i * 86400000));
		for (const date of dates) {
			getTimezoneOffset('America/New_York', date);
		}
		const intl = countIntlCalls();
		try {
			for (let pass = 0; pass < 3; pass++) {
				for (const date of dates) {
					getTimezoneOffset('America/New_York', date);
				}
			}
			expect(intl.count()).toBe(0);
		} finally {
			intl.restore();
		}
	});

	const offsetEntries = () => [...constants.timezone_cache.values()].reduce((sum, zone) => sum + zone.blocks.size + zone.edges.size, 0);

	test('not more than 120,000 offsets are kept', () => {
		const { getTimezoneOffset } = kk_date;
		constants.timezone_cache.clear();
		const zones = kk_date.getAvailableTimezones().filter((zone) => zone !== 'UTC');
		let largest = 0;
		let lookups = 0;
		for (const zone of zones) {
			// (the wall clock Intl prints: the data of moment-timezone can be of another year than the engine's)
			const clock = new Intl.DateTimeFormat('sv', { timeZone: zone, dateStyle: 'short', timeStyle: 'medium' });
			for (let i = 0; i < 110; i++) {
				const ms = Date.UTC(2024, 0, 1) + i * 8 * 86400000;
				lookups++;
				const offset = getTimezoneOffset(zone, new Date(ms)); // still the right one while others are forgotten
				if (new Date(ms + offset).toISOString().slice(0, 19).replace('T', ' ') !== clock.format(ms)) {
					throw new Error(`${zone} ${new Date(ms).toISOString()}: ${offset}`);
				}
			}
			largest = Math.max(largest, offsetEntries());
		}
		expect(lookups * 3).toBeGreaterThan(120000); // a block and its two ends each
		expect(largest).toBeGreaterThan(60000);
		expect(largest).toBeLessThanOrEqual(120000);
		constants.timezone_cache.clear();
	});

	test('prepare() for every timezone leaves nothing to ask for, and a timezone in every century does not undo it', () => {
		const { getTimezoneOffset } = kk_date;
		const DAY = 86400000;
		const zones = kk_date.getAvailableTimezones().filter((zone) => zone !== 'UTC');
		expect(zones.length).toBeGreaterThan(400);
		constants.timezone_cache.clear();
		const now = Date.now();
		expect(kk_date.prepare({ timezones: zones })).toBe(true);
		const intl = countIntlCalls();
		const askedAgain = () =>
			zones.filter((zone) => {
				intl.reset();
				for (let day = -365; day <= 365; day += 5) {
					getTimezoneOffset(zone, new Date(now + day * DAY));
				}
				return intl.count() > 0;
			});
		try {
			expect(askedAgain()).toEqual([]);
			// New York from the year 1000 to 2700, twice as many offsets as there is room for
			let largest = 0;
			for (let block = 0; block < 155000; block++) {
				getTimezoneOffset('America/New_York', new Date(Date.UTC(1000, 0, 1) + block * 4 * DAY));
				if (block % 5000 === 0) {
					largest = Math.max(largest, offsetEntries());
				}
			}
			expect(largest).toBeGreaterThan(100000);
			expect(largest).toBeLessThanOrEqual(120000);
			expect(askedAgain().filter((zone) => zone !== 'America/New_York')).toEqual([]);
		} finally {
			intl.restore();
			constants.timezone_cache.clear();
		}
	});

	test('neighbouring days share what was asked for, in every order', () => {
		const { getTimezoneOffset } = kk_date;
		const BLOCK = 4 * 86400000;
		const start = Math.floor(Date.UTC(2024, 0, 1) / BLOCK) * BLOCK; // (without a change: Istanbul)
		for (const order of [
			[0, 1, 2, 3, 4],
			[4, 3, 2, 1, 0],
			[0, 2, 4, 1, 3],
			[2, 0, 1, 4, 3],
		]) {
			// (the first use of a name asks Intl whether it knows it, also when the Intl of another test is gone)
			getTimezoneOffset('Europe/Istanbul', new Date(start));
			constants.timezone_cache.clear();
			const intl = countIntlCalls();
			try {
				for (const block of order) {
					expect(getTimezoneOffset('Europe/Istanbul', new Date(start + block * BLOCK))).toBe(3 * 3600000);
				}
				expect(intl.count()).toBe(6); // the ends of five blocks in a row
				expect(offsetEntries()).toBe(7); // the blocks, and the first and the last end
			} finally {
				intl.restore();
			}
		}
		constants.timezone_cache.clear();
	});

	test('days without an offset change are answered from their two ends', () => {
		const { getTimezoneOffset } = kk_date;
		const start = Date.UTC(2024, 6, 15);
		getTimezoneOffset('America/New_York', new Date(start)); // (the first use of a name asks Intl whether it knows it)
		constants.timezone_cache.clear();
		const intl = countIntlCalls();
		try {
			for (let i = 0; i < 1000; i++) {
				expect(getTimezoneOffset('America/New_York', new Date(start + i * 86000))).toBe(-4 * 3600000);
			}
			// the ends of the four days this day is in
			expect(intl.count()).toBe(2);
			// a day with a change is never answered from one offset: EST until 07:00Z, then EDT
			const spring = Date.UTC(2024, 2, 10);
			const hours = Array.from({ length: 24 }, (_, hour) => getTimezoneOffset('America/New_York', new Date(spring + hour * 3600000)) / 3600000);
			expect(hours).toEqual(Array.from({ length: 24 }, (_, hour) => (hour < 7 ? -5 : -4)));
		} finally {
			intl.restore();
			constants.timezone_cache.clear();
		}
	});

	test('not more than 1,001 templates are kept', () => {
		const date = new kk_date('2024-01-15');
		let largest = 0;
		for (let i = 0; i < 2500; i++) {
			expect(date.format(`[${i}] YYYY`)).toBe(`${i} 2024`);
			largest = Math.max(largest, constants.compiled_templates.size);
		}
		expect(largest).toBe(1001);
	});

	test('templates that fail to format leave nothing behind', () => {
		const date = new kk_date('2024-01-15');
		const before = constants.compiled_templates.size;
		for (let i = 0; i < 2000; i++) {
			expect(() => date.format(`[literal ${i}]`)).toThrow('template is not right');
		}
		expect(constants.compiled_templates.size).toBe(before);
	});

	test('a cached text is never the answer for another date, template, timezone, language or week start', () => {
		// More combinations than the table of cached texts has slots, in two passes: every slot is
		// taken over by other keys. moment formats each of them on its own
		const zones = ['UTC', 'Asia/Tokyo', 'America/New_York'];
		const templates = ['YYYY-MM-DD HH:mm', 'DD.MM.YYYY HH:mm', 'w gggg HH:mm'];
		const wrong = [];
		let checked = 0;
		for (let pass = 0; pass < 2; pass++) {
			for (let i = 0; i < 900; i++) {
				const ms = Date.UTC(2024, 0, 1) + i * 5 * 3600000;
				for (const zone of zones) {
					for (const weekStartDay of [0, 1]) {
						moment.updateLocale('en', { week: { dow: weekStartDay, doy: 6 + weekStartDay } });
						const expected = moment.tz(ms, zone);
						const date = new kk_date(ms).tz(zone).config({ weekStartDay });
						for (const template of templates) {
							checked++;
							if (date.format(template) !== expected.format(template)) {
								wrong.push(`${ms} ${zone} ${weekStartDay} ${template}: ${date.format(template)}`);
							}
						}
					}
				}
			}
		}
		moment.updateLocale('en', { week: { dow: 0, doy: 6 } });
		expect(wrong.slice(0, 5)).toEqual([]);
		expect(checked).toBeGreaterThan(2 * SLOTS);
	});

	// The key of a cached text is one number, made of the number of the template and that of the settings
	// (timezone, language, week start), of which there can be 1,024 at a time.
	test('more settings than there are numbers for do not mix', () => {
		const instant = Date.UTC(2024, 0, 15, 12);
		const zones = kk_date.getAvailableTimezones().map((zone) => [zone, moment.tz(instant, zone).format('HH:mm')]);
		const wrong = [];
		let settings = 0;
		for (let pass = 0; pass < 3; pass++) {
			for (const [zone, time] of zones) {
				// backwards in every second pass: the first settings of a timezone are then its last ones
				for (const weekStartDay of pass % 2 === 0 ? [0, 1, 6] : [6, 1, 0]) {
					settings++;
					const date = new kk_date(instant).tz(zone).config({ weekStartDay });
					for (const literal of ['a', 'b', 'c']) {
						if (date.format(`HH:mm [${literal}]`) !== `${time} ${literal}`) {
							wrong.push(`${zone} ${weekStartDay} ${literal}: ${date.format(`HH:mm [${literal}]`)}`);
						}
					}
				}
			}
		}
		expect(wrong.slice(0, 5)).toEqual([]);
		expect(settings / 3).toBeGreaterThan(1024);
	});

	test('instances with the same settings share them, up to 1,024 different ones', () => {
		// (a copy of its own, which has not counted any yet)
		let copy;
		jest.isolateModules(() => {
			copy = require('../index');
		});
		const settings = (timezone, weekStartDay) => new copy('2024-01-15').config({ timezone, weekStartDay }).temp_config;
		const first = settings('Asia/Tokyo', 1);
		let others = 0;
		for (let minutes = 0; minutes < 60; minutes++) {
			for (let weekStartDay = 0; weekStartDay < 7; weekStartDay++) {
				for (const hours of ['+01', '-02', '+03']) {
					settings(`${hours}:${String(minutes).padStart(2, '0')}`, weekStartDay);
					others++;
				}
			}
			if (others === 210) {
				expect(settings('Asia/Tokyo', 1)).toBe(first);
			}
		}
		expect(others).toBeGreaterThan(1024);
		// those that came later find no room (a table that needs some more than that must not make all of them again on every pass) ...
		expect(settings('Asia/Tokyo', 1)).toBe(first);
		const late = settings('+03:59', 6);
		settings('Asia/Tokyo', 1);
		expect(settings('+03:59', 6)).not.toBe(late);
		expect(settings('+03:59', 6)).toMatchObject({ timezone: '+03:59', weekStartDay: 6 });
		// ... until there were many: these are the ones that are needed now
		for (let i = 0; i < 17000; i++) {
			settings(`+${String(4 + (Math.floor(i / 420) % 2)).padStart(2, '0')}:${String(Math.floor(i / 7) % 60).padStart(2, '0')}`, i % 7);
		}
		const now = settings('+04:30', 2);
		settings('Asia/Tokyo', 1);
		expect(settings('+04:30', 2)).toBe(now);
		expect(settings('Asia/Tokyo', 1)).not.toBe(first);
	});

	test('more than 1,024 templates in several settings do not mix', () => {
		const instant = Date.UTC(2024, 0, 15, 12);
		const zones = ['Asia/Tokyo', 'Asia/Dubai', 'Asia/Karachi', 'Asia/Dhaka'].map((zone) => [zone, moment.tz(instant, zone).format('HH:mm')]);
		const wrong = [];
		for (let i = 0; i < 1500; i++) {
			for (const [zone, time] of zones) {
				const text = new kk_date(instant).tz(zone).config({ weekStartDay: 4 }).format(`HH:mm [t${i}]`);
				if (text !== `${time} t${i}`) {
					wrong.push(`${zone} t${i}: ${text}`);
				}
			}
		}
		expect(wrong.slice(0, 5)).toEqual([]);
	});

	test('repeated dates are answered from the table of cached texts', () => {
		// Dates that share a slot of the table replace each other. How many do depends on the number of the template, and so on
		// everything that was formatted before: usually some 30 of 500, for one template in a thousand 150. Hence several.
		const templates = Array.from({ length: 10 }, (_, i) => `HH:mm z [${i}]`);
		const dates = Array.from({ length: 500 }, (_, i) => new kk_date(Date.UTC(2024, 0, 1) + i * 3600000).tz('America/New_York'));
		const intl = countIntlCalls(); // z asks Intl for every date
		try {
			let calls = 0;
			for (const template of templates) {
				const texts = dates.map((date) => date.format(template));
				intl.reset();
				expect(dates.map((date) => date.format(template))).toEqual(texts);
				calls += intl.count();
			}
			expect(calls).toBeLessThan(0.2 * templates.length * dates.length);
			intl.reset();
			dates.map((date) => date.format('HH:mm:ss z'));
			expect(intl.count()).toBeGreaterThanOrEqual(500); // (the counter works)
		} finally {
			intl.restore();
		}
	});

	test('timezone spellings and locale tags cannot grow the Intl caches without limit', () => {
		const variants = [];
		for (let i = 0; i < 2048 && variants.length < 800; i++) {
			const name = [...'europe/istanbul'].map((c, j) => ((i >> (j % 11)) & 1 ? c.toUpperCase() : c)).join('');
			if (!variants.includes(name)) {
				variants.push(name);
			}
		}
		expect(variants).toHaveLength(800);
		const formatters = constants.long_timezone_cache.size;
		for (const zone of variants) {
			new kk_date('2024-01-15T10:00:00Z').tz(zone).format('YYYY-MM-DD HH:mm dddd');
		}
		for (let i = 0; i < 600; i++) {
			new kk_date('2024-01-15').config({ locale: `en-x-u${i}` }).format('dddd');
		}
		expect(constants.timezone_check_cache.size).toBeLessThanOrEqual(700);
		expect(constants.long_timezone_cache.size - formatters).toBeLessThanOrEqual(1); // (the same for all spellings)
		expect(constants.displayed_names.size).toBeLessThanOrEqual(500);
	});
});

// A server hands over what its visitors send: here each name is another timezone or language, and not another spelling of one
describe('the formatters of Intl for names from outside', () => {
	let own;
	let constants;
	beforeEach(() => {
		jest.isolateModules(() => {
			own = require('../index');
			constants = require('../constants');
		});
	});

	test('1,439 timezones: not all are kept, and each is still right', () => {
		const wrong = [];
		for (let minutes = 1; minutes < 1440; minutes++) {
			const time = new Date(minutes * 60000).toISOString().slice(11, 16);
			const shown = new own(0).tz(`+${time}`).format('HH:mm|z').split('|');
			if (shown[0] !== time || !shown[1].startsWith('GMT+')) {
				wrong.push([time, shown]);
			}
		}
		expect(wrong).toEqual([]);
		const { timezone_check_cache, long_timezone_cache, timezone_abbreviation_cache } = constants;
		const sizes = [timezone_check_cache, long_timezone_cache, timezone_abbreviation_cache].map(({ size }) => size);
		expect(Math.max(...sizes)).toBeLessThanOrEqual(700);
		expect(Math.min(...sizes)).toBeGreaterThan(0);
	});

	test('1,200 languages', () => {
		const date = new own('2024-01-15');
		for (let i = 0; i < 1200; i++) {
			expect(date.config({ locale: `en-x-u${i}` }).format('dddd')).toBe('Monday');
		}
		expect(constants.displayed_names.size).toBeLessThanOrEqual(500);
		expect(constants.displayed_names.size).toBeGreaterThan(0);
	});
});

// (what all these maps are filled with)
test('a bounded map never has more than its limit, always the last value, and keeps nearly all of the first ones', () => {
	const { boundedSet, makeRoom } = require('../src/core/bounded-set');
	const wrong = [];
	for (const limit of [1, 2, 3, 7, 100]) {
		const map = new Map();
		for (let i = 0; i < 1000; i++) {
			boundedSet(map, i, `value ${i}`, limit);
			if (map.size !== Math.min(i + 1, limit) || map.get(i) !== `value ${i}`) {
				wrong.push([limit, i, map.size]);
			}
		}
		if (limit === 100) {
			// (900 have found no room. One of them always has the place of the last value, and one of 17 has replaced the oldest one)
			const stayed = [...map.keys()].filter((key) => key < limit).length;
			expect(Math.abs(stayed - (100 - 1 - 900 / 17))).toBeLessThan(1.5);
		}
	}
	expect(wrong).toEqual([]);
	// the same for a value that is not made when there is no room
	const map = new Map();
	let refused = 0;
	for (let i = 0; i < 1000; i++) {
		if (makeRoom(map, 100)) {
			map.set(i, i);
		} else {
			refused++;
		}
		expect(map.size).toBeLessThanOrEqual(100);
	}
	expect(refused).toBeGreaterThan((900 * 15) / 17);
	expect(refused).toBeLessThan(900);
	// one that was emptied begins again
	map.clear();
	boundedSet(map, 'a', 1, 2);
	boundedSet(map, 'b', 2, 2);
	expect([...map.keys()]).toEqual(['a', 'b']);
});

// The other formatters that are kept for the languages and timezones a server gets from its visitors. (Some of these maps can only be seen from
// outside by what is created again)
describe('the formatters of Intl are not kept without limit', () => {
	const { DateTimeFormat } = Intl;
	let created;
	let hasLongOffset;
	let own;
	beforeEach(() => {
		created = [];
		hasLongOffset = true;
		Intl.DateTimeFormat = new Proxy(DateTimeFormat, {
			construct(target, [locale, options]) {
				if (options?.timeZoneName === 'longOffset' && !hasLongOffset) {
					throw new RangeError('longOffset is not supported');
				}
				created.push(options?.timeZoneName);
				return new target(locale, options);
			},
		});
		jest.isolateModules(() => {
			own = require('../index');
		});
	});
	afterEach(() => {
		Intl.DateTimeFormat = DateTimeFormat;
	});
	const zoneOf = (i) => `+${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}`;
	/**
	 * How many are created for each of 1,000, and when each is asked for again. The second time with another date, as texts and offsets are kept as
	 * well.
	 *
	 * With a limit of 700, some have to be created again. But a map that is emptied when it is full would have none of them: a list of some more than
	 * the limit, shown again and again, would be as slow as without it, and fill the memory with what it throws away.
	 */
	const createdFor = (ask, timeZoneName) =>
		[Date.UTC(2024, 0, 15), Date.UTC(2023, 6, 15)].map((ms) => {
			created = [];
			for (let i = 1; i <= 1000; i++) {
				ask(i, ms);
			}
			return created.filter((name) => name === timeZoneName).length;
		});

	// How many are created for the last one of 1,000 and then for the first one, when each was asked for once
	const createdAgain = (ask, timeZoneName) => {
		for (let i = 1; i <= 1000; i++) {
			ask(i, Date.UTC(2022, 0, 15));
		}
		return [1000, 1].map((i) => {
			created = [];
			ask(i, Date.UTC(2021, 6, 15));
			return created.filter((name) => name === timeZoneName).length;
		});
	};

	test.each(['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'])('%s() in 1,000 languages', (method) => {
		const ask = (i, ms) => expect(new own(ms)[method](`en-x-u${i}`)).toBe(new Date(ms)[method]('en'));
		// (for those that find no room, Date is asked: 1 of 17 replaces another one)
		const [first, second] = createdFor(ask);
		expect(first).toBeGreaterThanOrEqual(700);
		expect(first).toBeLessThan(700 + 300 / 10);
		expect(second).toBeGreaterThan(300 / 25);
		expect(second).toBeLessThan(300 / 10);
	});

	test('toLocaleString() in 1,000 timezones', () => {
		const options = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
		const ask = (i, ms) => expect(new own(ms).toLocaleString('en', { ...options, timeZone: zoneOf(i) })).toBe(zoneOf(i).slice(1));
		ask(1, 0);
		// one prints the clocks of all of them: these are asked whether there is such a timezone
		expect(createdFor(ask)).toEqual([999, 0]);
	});

	test('toLocaleTimeString() with the names of 1,000 timezones', () => {
		const ask = (i, ms) => {
			const options = { timeStyle: 'full', timeZone: zoneOf(i) };
			expect(new own(ms).toLocaleTimeString('en', options)).toBe(new Date(ms).toLocaleTimeString('en', options));
		};
		const [first, second] = createdFor(ask);
		expect(first).toBeGreaterThanOrEqual(700);
		expect(first).toBeLessThan(700 + 300 / 10);
		expect(second).toBeLessThan(300 / 10);
	});

	test('the long names of 1,000 timezones', () => {
		const ask = (i, ms) => {
			const parts = new DateTimeFormat('en', { timeZone: zoneOf(i), timeZoneName: 'long' }).formatToParts(ms);
			expect(new own(ms).tz(zoneOf(i)).format('zzz')).toBe(parts.find(({ type }) => type === 'timeZoneName').value);
		};
		const [first, second] = createdFor(ask, 'long');
		expect(first).toBe(1000);
		expect(second).toBeGreaterThanOrEqual(300);
		expect(second).toBeLessThan(350);
		// (the last one is always there: a list can have the same in every line)
		expect(createdAgain(ask, 'long')).toEqual([0, 1]);
	});

	test('the offsets of 1,000 timezones in an engine without longOffset', () => {
		hasLongOffset = false;
		const ask = (i, ms) => expect(new own(ms).tz(zoneOf(i)).format('HH:mm Z')).toBe(`${zoneOf(i).slice(1)} ${zoneOf(i)}`);
		const [first, second] = createdFor(ask);
		// (one that asks whether there is such a timezone, and one for the offset)
		expect(first).toBe(1000 + 1000);
		expect(second).toBeGreaterThanOrEqual(300);
		expect(second).toBeLessThan(350);
		expect(createdAgain(ask)).toEqual([0, 1]);
	});
});
