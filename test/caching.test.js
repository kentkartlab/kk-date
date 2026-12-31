const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const kk_date = require('../index');
const nopeRedis = require('../nope-redis');

// kk_date.caching(): its settings, how long an entry lives, the statistics, and what it can take of the memory.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

const START = Date.UTC(2026, 5, 15, 12, 0, 0);
const TEXT = '23.08.2024 10:30';

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en' });
	jest.useFakeTimers({ now: START });
});

afterEach(() => {
	kk_date.caching({ status: false, defaultTtl: 1300 });
	jest.useRealTimers();
	jest.restoreAllMocks();
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

/**
 * What a parse was for the cache.
 *
 * @returns {'hit'|'miss'|'no lookup'}
 */
function lookup(...input) {
	const before = nopeRedis.stats({}); // (caching_status() without the size, which takes time)
	try {
		new kk_date(...input);
	} catch {
		// (a text that is no date is looked up, too)
	}
	const { totalHits, totalMisses } = nopeRedis.stats({});
	const change = [totalHits - before.totalHits, totalMisses - before.totalMisses].join();
	return { '1,0': 'hit', '0,1': 'miss', '0,0': 'no lookup' }[change] ?? change;
}

describe('the settings of caching()', () => {
	const NOT_AN_OBJECT = 'caching() takes an object of settings, e.g. { status: true, defaultTtl: 3600 }';
	const NO_BOOLEAN = 'status must be a boolean';
	const NO_TIME = 'defaultTtl must be a number of seconds above 0';
	const WRONG = [
		[null, NOT_AN_OBJECT],
		[true, NOT_AN_OBJECT],
		[3600, NOT_AN_OBJECT],
		['on', NOT_AN_OBJECT],
		[[], NOT_AN_OBJECT],
		[() => ({ status: true }), NOT_AN_OBJECT],
		[{ status: 'true' }, NO_BOOLEAN],
		[{ status: 1 }, NO_BOOLEAN],
		[{ status: 0 }, NO_BOOLEAN],
		[{ status: '' }, NO_BOOLEAN],
		[{ status: {} }, NO_BOOLEAN],
		[{ defaultTtl: 0 }, NO_TIME],
		[{ defaultTtl: -0 }, NO_TIME],
		[{ defaultTtl: -5 }, NO_TIME],
		[{ defaultTtl: Number.NEGATIVE_INFINITY }, NO_TIME],
		[{ defaultTtl: Number.NaN }, NO_TIME],
		[{ defaultTtl: '60' }, NO_TIME],
		[{ defaultTtl: 60n }, NO_TIME],
		[{ defaultTtl: true }, NO_TIME],
		[{ defaultTtl: [60] }, NO_TIME],
		[{ defaultTTL: 60 }, "Unknown option 'defaultTTL': did you mean 'defaultTtl'?"],
		[{ default_ttl: 60 }, "Unknown option 'default_ttl': did you mean 'defaultTtl'?"],
		[{ 'default-ttl': 60 }, "Unknown option 'default-ttl': did you mean 'defaultTtl'?"],
		[{ Status: true }, "Unknown option 'Status': did you mean 'status'?"],
		// one right and one wrong setting
		[{ status: 'false', defaultTtl: 60 }, NO_BOOLEAN],
		[{ status: false, defaultTtl: 0 }, NO_TIME],
		[{ status: true, defaultTtl: 0 }, NO_TIME],
		[{ status: false, defaultTTL: 60 }, "Unknown option 'defaultTTL': did you mean 'defaultTtl'?"],
	];

	test.each([true, false])('a wrong one throws and changes nothing (the cache is on: %s)', (status) => {
		kk_date.caching({ status, defaultTtl: 100 });
		new kk_date(TEXT);
		const before = kk_date.caching_status();
		expect(before).toMatchObject({ status, defaultTtl: 100, cacheSize: status ? 1 : 0 });
		for (const [settings, message] of WRONG) {
			expect(() => kk_date.caching(settings)).toThrow(new Error(message));
			expect(kk_date.caching_status()).toEqual(before);
		}
		expect(lookup(TEXT)).toBe(status ? 'hit' : 'no lookup');
	});

	test('undefined and null are no value, and names of somebody else are not looked at', () => {
		kk_date.caching({ status: true, defaultTtl: 100 });
		for (const settings of [
			{},
			{ status: undefined, defaultTtl: undefined },
			{ status: null, defaultTtl: null },
			{ ttl: 5, timezone: 'UTC' },
			{ Status: null },
			{ status: true, Status: 'cached', defaultTtl: 100, default_ttl: 5 }, // (next to the right name: for somebody else)
		]) {
			expect(kk_date.caching(settings)).toBe(true);
			expect(kk_date.caching_status()).toMatchObject({ status: true, defaultTtl: 100 });
		}
		expect(kk_date.caching({ status: null, defaultTtl: 7 })).toBe(true);
		expect(kk_date.caching_status()).toMatchObject({ status: true, defaultTtl: 7 });
		expect(kk_date.caching({ status: false, defaultTtl: null })).toBe(true);
		expect(kk_date.caching_status()).toMatchObject({ status: false, defaultTtl: 7 });
	});

	test('without any argument it turns the cache off', () => {
		for (const call of [() => kk_date.caching(), () => kk_date.caching(undefined)]) {
			kk_date.caching({ status: true, defaultTtl: 100 });
			expect(call()).toBe(true);
			expect(kk_date.caching_status()).toMatchObject({ status: false, defaultTtl: 100 });
		}
	});

	test('the time to live is 1300 seconds by default, else in whole seconds, at least one, or endless', () => {
		expect(kk_date.caching_status().defaultTtl).toBe(1300);
		for (const [given, taken] of [
			[0.5, 1],
			[1, 1],
			[90.7, 90],
			[2 ** 40, 2 ** 40],
			[Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY],
		]) {
			kk_date.caching({ status: true, defaultTtl: given });
			expect(kk_date.caching_status().defaultTtl).toBe(taken);
		}
		new kk_date(TEXT);
		jest.setSystemTime(START + 200 * 365 * 86400000);
		expect(lookup(TEXT)).toBe('hit');
	});

	test('turned on twice it keeps what it has, with one cleaner', () => {
		const timers = jest.getTimerCount();
		kk_date.caching({ status: true });
		new kk_date(TEXT);
		kk_date.caching({ status: true });
		expect(jest.getTimerCount() - timers).toBe(1);
		expect(lookup(TEXT)).toBe('hit');
		kk_date.caching({ status: false });
		expect(jest.getTimerCount()).toBe(timers);
	});

	test('turned off, a parse does not even ask the cache', () => {
		const asked = jest.spyOn(nopeRedis, 'getItem');
		new kk_date(TEXT);
		expect(asked).not.toHaveBeenCalled();
		kk_date.caching({ status: true });
		new kk_date(TEXT);
		expect(asked).toHaveBeenCalledTimes(1);
		kk_date.caching({ status: false });
		new kk_date(TEXT);
		expect(asked).toHaveBeenCalledTimes(1);
	});
});

describe('an entry lives as long as its time to live', () => {
	test.each([0, 1, 500, 900, 999])('to the millisecond, stored %i ms after the full second', (ms) => {
		for (const ttl of [1, 10]) {
			for (const [after, expected] of [
				[0, 'hit'],
				[ttl * 1000 - 1, 'hit'],
				[ttl * 1000, 'miss'],
				[ttl * 1000 + 999, 'miss'],
			]) {
				kk_date.caching({ status: false });
				kk_date.caching({ status: true, defaultTtl: ttl });
				jest.setSystemTime(START + ms);
				expect(lookup(TEXT)).toBe('miss');
				jest.setSystemTime(START + ms + after);
				expect(lookup(TEXT)).toBe(expected);
			}
		}
	});

	const HOUR = 3600000;
	// Stored at 0 with 10 seconds to live; [the time of the clock, what a parse of the text is then ('-': of another text)]
	test.each([
		[
			'put back an hour: 10 seconds from then on',
			[
				[-HOUR, 'hit'],
				[-HOUR + 9999, 'hit'],
				[-HOUR + 10000, 'miss'],
			],
		],
		[
			'put back after 4 seconds: the 6 that are left',
			[
				[4000, 'hit'],
				[-HOUR, 'hit'],
				[-HOUR + 5999, 'hit'],
				[-HOUR + 6000, 'miss'],
			],
		],
		[
			'put back an hour and right again an hour later',
			[
				[-HOUR, '-'],
				[5000, 'miss'],
			],
		],
		[
			'put back twice',
			[
				[-HOUR, 'hit'],
				[-HOUR + 3000, 'hit'],
				[-2 * HOUR, 'hit'],
				[-2 * HOUR + 6999, 'hit'],
				[-2 * HOUR + 7000, 'miss'],
			],
		],
		['put forward', [[HOUR, 'miss']]],
		[
			'put forward for a moment, while the text was not used',
			[
				[HOUR, '-'],
				[1000, 'miss'],
			],
		],
	])('when the clock is %s', (_, steps) => {
		kk_date.caching({ status: true, defaultTtl: 10 });
		new kk_date(TEXT);
		for (const [time, expected] of steps) {
			jest.setSystemTime(START + time);
			expect(lookup(expected === '-' ? '24.08.2024 10:30' : TEXT)).toBe(expected === '-' ? 'miss' : expected);
		}
	});

	test('the cleaner notices a clock that was put back', () => {
		kk_date.caching({ status: true, defaultTtl: 10 });
		new kk_date(TEXT);
		jest.setSystemTime(START - HOUR);
		jest.advanceTimersByTime(5000);
		expect(kk_date.caching_status().cacheSize).toBe(1);
		jest.setSystemTime(START - HOUR + 15000);
		jest.advanceTimersByTime(5000);
		expect(kk_date.caching_status().cacheSize).toBe(0);
	});

	test('an endless one stays when the clock is put back', () => {
		kk_date.caching({ status: true, defaultTtl: Number.POSITIVE_INFINITY });
		new kk_date(TEXT);
		jest.setSystemTime(START - HOUR);
		expect(lookup('24.08.2024 10:30')).toBe('miss');
		expect(lookup(TEXT)).toBe('hit');
	});
});

describe('totalHits counts the results that were used', () => {
	const NEW_YEAR = Date.UTC(2027, 0, 1);

	test('strict and not strict in turn: every parse is a miss', () => {
		kk_date.caching({ status: true });
		for (let i = 0; i < 5; i++) {
			expect([lookup(TEXT), lookup(TEXT, { strict: true })]).toEqual(['miss', 'miss']);
		}
		expect(kk_date.caching_status()).toMatchObject({ totalHits: 0, totalMisses: 10, cacheSize: 1 });
		expect(lookup(TEXT, { strict: true })).toBe('hit');
	});

	test('a month name after a change of the locale', () => {
		kk_date.caching({ status: true });
		kk_date.config({ locale: 'hr' });
		expect([lookup('15 listopad 2024'), lookup('15 listopad 2024')]).toEqual(['miss', 'hit']);
		kk_date.config({ locale: 'pl' });
		expect([lookup('15 listopad 2024'), lookup('15 listopad 2024')]).toEqual(['miss', 'hit']);
		expect(new kk_date('15 listopad 2024').format('YYYY-MM-DD')).toBe('2024-11-15');
	});

	test('a text without a year on the next day', () => {
		kk_date.caching({ status: true, defaultTtl: 10 * 86400 });
		jest.setSystemTime(NEW_YEAR - 1000);
		expect([lookup('15 March'), lookup('15 March')]).toEqual(['miss', 'hit']);
		jest.setSystemTime(NEW_YEAR);
		expect([lookup('15 March'), lookup('15 March')]).toEqual(['miss', 'hit']);
		expect(new kk_date('15 March').format('YYYY-MM-DD')).toBe('2027-03-15');
	});

	test('a cached text that is no date with other options', () => {
		kk_date.caching({ status: true });
		new kk_date('30.02.2024 10:00');
		expect(() => new kk_date('30.02.2024 10:00', { strict: true })).toThrow(new Error('Invalid Date'));
		expect(kk_date.caching_status()).toMatchObject({ totalHits: 0, totalMisses: 2 });
		expect(lookup('30.02.2024 10:00')).toBe('hit');
	});
});

describe('what the cache can take of the memory', () => {
	const text = (i) => new Date(Date.UTC(1900, 0, 1 + i)).toISOString().replace(/^(\d+)-(\d+)-(\d+)T(\d+:\d+).*/, '$3.$2.$1 $4');

	test('there are never more than maxCacheSize entries', () => {
		kk_date.caching({ status: true });
		const { maxCacheSize } = kk_date.caching_status();
		expect(maxCacheSize).toBe(10000);
		const sizes = [];
		for (let i = 0; i < 25000; i++) {
			new kk_date(text(i));
			sizes.push(nopeRedis.stats({}).cacheSize);
		}
		expect(Math.max(...sizes)).toBe(10000);
		// the 10,001st finds the cache full: the 2,000 that were not used for the longest time go
		expect([sizes[9998], sizes[9999], sizes[10000], sizes[11999], sizes[12000]]).toEqual([9999, 10000, 8001, 10000, 8001]);
	});

	test('of a full cache, the texts that are used stay, also while the clock stands still', () => {
		kk_date.caching({ status: true });
		let misses = 0;
		for (let i = 0; i < 25000; i++) {
			new kk_date(text(i));
			misses += lookup(TEXT) === 'miss' ? 1 : 0;
		}
		expect(misses).toBe(1);
	});

	test('a text of more than 128 characters is read, but not kept or looked up', () => {
		kk_date.caching({ status: true });
		const withComment = (length) => {
			const [start, end] = ['23 August 2024 10:30 (', ')'];
			return start + 'x'.repeat(length - start.length - end.length) + end;
		};
		for (const [length, second] of [
			[100, 'hit'],
			[128, 'hit'],
			[129, 'no lookup'],
			[100000, 'no lookup'],
		]) {
			const long = withComment(length);
			expect(long).toHaveLength(length);
			expect(new kk_date(long).toISOString()).toBe('2024-08-23T10:30:00.000Z');
			expect(lookup(long)).toBe(second);
		}
		expect(kk_date.caching_status()).toMatchObject({ cacheSize: 2, totalHits: 2, totalMisses: 2 });
		expect(() => new kk_date('2'.repeat(129), 'YYYY-MM-DD')).toThrow(new Error('Invalid format ! YYYY-MM-DD !'));
		expect(kk_date.caching_status()).toMatchObject({ cacheSize: 2, totalHits: 2, totalMisses: 2 });
	});

	test('the size has the texts in it', () => {
		kk_date.caching({ status: true });
		new kk_date(TEXT);
		// the text and its format: 16 characters of 2 bytes each; hits and expiry, date, wall clock, number of the timezone of the
		// system, "today": 8 each; strict, without a time: 4 each
		expect(kk_date.caching_status().size).toBe(`${2 * 32 + 6 * 8 + 2 * 4} bytes`);
	});

	test('a text that was cut out of a large one does not keep the large one in memory', () => {
		const script = `
			const kk_date = require(${JSON.stringify(path.join(__dirname, '..', 'index.js'))});
			kk_date.caching({ status: true });
			const used = () => { global.gc(); global.gc(); return process.memoryUsage().heapUsed / 1048576; };
			function readFile(year) {
				const file = '23 August ' + year + ', 10:30;' + 'x'.repeat(5000000);
				new kk_date(file.split(';')[0]);
			}
			readFile(2000);
			const before = used();
			for (let year = 2001; year < 2009; year++) readFile(year);
			console.log(JSON.stringify([kk_date.caching_status().cacheSize, Math.round(used() - before)]));
		`;
		const [entries, megabytes] = JSON.parse(spawnSync(process.execPath, ['--expose-gc', '-e', script], { encoding: 'utf8', timeout: 120000 }).stdout);
		expect(entries).toBe(9);
		expect(megabytes).toBeLessThan(15); // (else about 40)
	});
});

describe('any order of calls', () => {
	// A simple cache to compare with: an entry has some time left, which passes whenever the cache looks at the clock
	function reference() {
		const LIMIT = 10000;
		let entries = [];
		let looked = 0;
		const state = { on: false, ttl: 1300, hits: 0, misses: 0 };
		const look = (now) => {
			const passed = Math.max(0, now - looked);
			looked = now;
			for (const entry of entries) {
				entry.left -= passed;
			}
		};
		const dropExpired = () => {
			entries = entries.filter(({ left }) => left > 0);
		};
		return {
			state,
			size: () => entries.length,
			empty() {
				entries = [];
			},
			clean(now) {
				look(now);
				dropExpired();
			},
			parse(key, strict, now) {
				const index = entries.findIndex((entry) => entry.key === key);
				if (index !== -1) {
					look(now);
					const [entry] = entries.splice(index, 1);
					if (entry.left > 0) {
						entries.push(entry); // (the last one is the one used last)
						if (entry.strict === strict) {
							state.hits++;
							return;
						}
					}
				}
				state.misses++;
				look(now);
				entries = entries.filter((entry) => entry.key !== key);
				if (entries.length === LIMIT) {
					dropExpired();
					entries = entries.slice(Math.max(0, entries.length - LIMIT * 0.8));
				}
				entries.push({ key, strict, left: state.ttl * 1000 });
			},
		};
	}

	test.each([1, 2, 3])('gives the state and the statistics of a simple cache (seed %i)', (seed) => {
		let state = seed;
		const random = (n) => {
			state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
			return (state >>> 8) % n;
		};
		const model = reference();
		let now = START;
		const move = (ms) => {
			now += ms;
			jest.setSystemTime(now);
		};
		const counts = { parses: 0, off: 0, cleaned: 0 };
		for (let i = 0; i < 6000; i++) {
			const kind = random(1000);
			if (kind < 960) {
				const key = `${String(1 + random(28)).padStart(2, '0')}.0${1 + random(3)}.2024 10:00`;
				const strict = random(10) === 0;
				expect(new kk_date(key, { strict }).toISOString()).toBe(`2024-${key.slice(3, 5)}-${key.slice(0, 2)}T10:00:00.000Z`);
				if (model.state.on) {
					model.parse(key, strict, now);
				}
				counts.parses++;
			} else if (kind < 985) {
				move([1, 500, 999, 1000, 3000, 60000, -1, -700, -5000, -3600000][random(10)]);
			} else if (kind < 990) {
				kk_date.caching({ defaultTtl: 1 + random(60) });
				model.state.ttl = kk_date.caching_status().defaultTtl;
			} else if (kind < 993) {
				expect(kk_date.caching_flush()).toBe(model.state.on);
				model.empty();
			} else if (kind < 995) {
				expect(() => kk_date.caching({ status: !model.state.on, defaultTtl: 0 })).toThrow('defaultTtl must be');
			} else if (kind < 998 && model.state.on) {
				jest.advanceTimersByTime(5000); // the cleaner runs once, at the end of it
				now += 5000;
				model.clean(now);
				expect(kk_date.caching_status()).toMatchObject({ lastKiller: Math.floor(now / 1000), nextKiller: Math.floor(now / 1000) + 5 });
				counts.cleaned++;
			} else {
				model.state.on = random(3) !== 0;
				kk_date.caching({ status: false });
				model.empty();
				Object.assign(model.state, { hits: 0, misses: 0 });
				kk_date.caching({ status: model.state.on });
				counts.off += model.state.on ? 0 : 1;
			}
			const { on, ttl, hits, misses } = model.state;
			expect(nopeRedis.stats({})).toMatchObject({ status: on, defaultTtl: ttl, totalHits: hits, totalMisses: misses, cacheSize: model.size() });
		}
		expect(counts.parses).toBeGreaterThan(5500);
		expect(Math.min(counts.off, counts.cleaned)).toBeGreaterThan(3);
	});
});

describe('where the timer of the cleaner cannot be used', () => {
	const forbidden = () => {
		throw new Error('Disallowed operation called within global scope.');
	};

	test.each([
		['is forbidden, as in Cloudflare Workers outside of a request', () => forbidden],
		['is forbidden the first time', (real) => jest.fn(real).mockImplementationOnce(forbidden)],
		['does not exist', () => undefined],
		['returns nothing', () => () => undefined],
		['returns null', () => () => null],
		['returns 0', () => () => 0],
		['returns a number', () => () => 5],
		['returns an object without unref()', () => () => ({ unref: 'none' })],
		['returns an object whose unref() is not implemented', () => () => ({ unref: forbidden })],
	])('setInterval %s: the cache works, without a word', (_, replace) => {
		const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
		const real = globalThis.setInterval;
		globalThis.setInterval = replace(real);
		try {
			expect(kk_date.caching({ status: true, defaultTtl: 10 })).toBe(true);
		} finally {
			globalThis.setInterval = real;
		}
		expect(kk_date.caching_status()).toMatchObject({ status: true, criticalError: 0, cacheSize: 0 });
		expect([lookup(TEXT), lookup(TEXT)]).toEqual(['miss', 'hit']);
		expect(new kk_date(TEXT).toISOString()).toBe('2024-08-23T10:30:00.000Z');
		jest.setSystemTime(START + 10000);
		expect(lookup(TEXT)).toBe('miss');

		expect(kk_date.caching({ status: false })).toBe(true);
		expect(kk_date.caching_status().status).toBe(false);
		expect(new kk_date(TEXT).toISOString()).toBe('2024-08-23T10:30:00.000Z');

		// turned on again where timers can be used: with the cleaner
		const timers = jest.getTimerCount();
		expect(kk_date.caching({ status: true })).toBe(true);
		expect(jest.getTimerCount() - timers).toBe(1);
		expect(lookup(TEXT)).toBe('miss');
		jest.advanceTimersByTime(10000);
		expect(kk_date.caching_status()).toMatchObject({ status: true, criticalError: 0, cacheSize: 0, lastKiller: START / 1000 + 20 });
		expect(errors).not.toHaveBeenCalled();
	});

	test('in a page, where a timer is a number, it runs like in Node.js', () => {
		const { setInterval: start, clearInterval: stop } = globalThis;
		const timers = [];
		globalThis.setInterval = (...args) => timers.push(start(...args));
		globalThis.clearInterval = (id) => stop(timers[id - 1]);
		try {
			kk_date.caching({ status: true, defaultTtl: 10 });
			new kk_date(TEXT);
			jest.advanceTimersByTime(9999);
			expect(kk_date.caching_status()).toMatchObject({ cacheSize: 1, lastKiller: START / 1000 + 5 });
			jest.advanceTimersByTime(1);
			expect(kk_date.caching_status()).toMatchObject({ cacheSize: 0, lastKiller: START / 1000 + 10 });
			kk_date.caching({ status: false });
			expect([timers.length, jest.getTimerCount()]).toEqual([1, 0]);
		} finally {
			Object.assign(globalThis, { setInterval: start, clearInterval: stop });
		}
	});

	test('the limit holds without the cleaner, and what has expired goes first', () => {
		const real = globalThis.setInterval;
		globalThis.setInterval = forbidden;
		kk_date.caching({ status: true });
		globalThis.setInterval = real;
		for (let i = 0; i < 3000; i++) {
			nopeRedis.setItemSync(`short ${i}`, i, 1);
		}
		for (let i = 0; i < 7000; i++) {
			nopeRedis.setItemSync(`long ${i}`, i, 100);
		}
		for (let i = 0; i < 3000; i++) {
			nopeRedis.getItem(`short ${i}`); // used last
		}
		jest.setSystemTime(START + 1000);
		nopeRedis.setItemSync('new', 1, 100);
		expect(nopeRedis.stats({}).cacheSize).toBe(7001);
		expect([nopeRedis.getItem('short 2999'), nopeRedis.getItem('long 0'), nopeRedis.getItem('new')]).toEqual([null, 0, 1]);
	});
});

// The time of the last use of an entry was kept in a second map: a text that was found was stored there again, and a new one stored twice
test('the cache of parsed texts stores an entry once, and an answer stores nothing', () => {
	let nopeRedis;
	jest.isolateModules(() => {
		nopeRedis = require('../nope-redis');
	});
	nopeRedis.SERVICE_START();
	try {
		const stored = jest.spyOn(Map.prototype, 'set');
		const clock = jest.spyOn(Date, 'now');
		const usedBy = (run) => {
			const before = [stored.mock.calls.length, clock.mock.calls.length];
			const value = run();
			return { value, stored: stored.mock.calls.length - before[0], clock: clock.mock.calls.length - before[1] };
		};
		expect(usedBy(() => nopeRedis.setItemSync('2024-08-23 10:30', 5))).toEqual({ value: true, stored: 1, clock: 1 });
		for (let i = 0; i < 3; i++) {
			expect(usedBy(() => nopeRedis.getItem('2024-08-23 10:30'))).toEqual({ value: 5, stored: 0, clock: 1 });
		}
		expect(usedBy(() => nopeRedis.getItem('another text'))).toEqual({ value: null, stored: 0, clock: 0 });
	} finally {
		nopeRedis.SERVICE_KILL_SYNC();
	}
});
