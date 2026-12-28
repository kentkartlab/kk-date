const { describe, test, expect, beforeEach, afterEach } = require('@jest/globals');

// Black-box tests for the vendored nope-redis cache layer. Each test gets a fresh
// module instance (resetModules) and a fake clock so the 5s cleanup interval and
// the TTLs are deterministic without real waits.

describe('nope-redis cache layer', () => {
	let nopeRedis;

	beforeEach(() => {
		jest.resetModules();
		jest.useFakeTimers();
		nopeRedis = require('../nope-redis');
		nopeRedis.SERVICE_START();
	});

	afterEach(() => {
		nopeRedis.SERVICE_KILL_SYNC();
		jest.useRealTimers();
	});

	test('set/get round-trip and miss returns null', () => {
		expect(nopeRedis.setItemSync('answer', 42)).toBe(true);
		expect(nopeRedis.getItem('answer')).toBe(42);
		expect(nopeRedis.getItem('missing')).toBe(null);
	});

	test('cleanup interval removes expired keys', () => {
		nopeRedis.setItemSync('exp', 'v', 1);
		expect(nopeRedis.getItem('exp')).toBe('v');
		expect(nopeRedis.stats().cacheSize).toBe(1);
		expect(nopeRedis.stats()).not.toHaveProperty('size'); // (it takes a while, and has to be asked for)
		jest.advanceTimersByTime(6000); // killer runs every 5s; 6s passes the 1s TTL
		expect(nopeRedis.stats().cacheSize).toBe(0); // (first: getItem() would remove it, too)
		expect(nopeRedis.getItem('exp')).toBe(null);
	});

	test('deleteItem removes the key and its LRU slot', () => {
		nopeRedis.setItemSync('gone', 'v');
		expect(nopeRedis.deleteItem('gone')).toBe(true);
		expect(nopeRedis.getItem('gone')).toBe(null);
	});

	test('stats tracks misses separately from hits (feeds benchmark hit ratio)', () => {
		nopeRedis.setItemSync('present', 'v');
		nopeRedis.getItem('present'); // hit
		nopeRedis.getItem('absent-1'); // miss
		nopeRedis.getItem('absent-2'); // miss
		const stats = nopeRedis.stats();
		expect(stats.totalHits).toBe(1);
		expect(stats.totalMisses).toBe(2);
	});

	test('config updates defaultTtl after service start', () => {
		expect(nopeRedis.config({ defaultTtl: 900 })).toBe(true);
		expect(nopeRedis.stats().defaultTtl).toBe(900);
	});

	test('stats report the size of the stored values', () => {
		nopeRedis.setItemSync('sized', 'x'.repeat(64));
		const stats = nopeRedis.stats({ showSize: true, showTotal: true, showKeys: false });
		expect(stats.size).toBe('154 bytes'); // 5 and 64 characters of 2 bytes, two numbers (hits, expiry) of 8
		expect(stats.total).toBe(1);
	});

	test('expired keys must not consume LRU eviction slots', () => {
		// Pre-fix: killer() deleted expired keys from the store but not from memory.lru,
		// so a stale key (1) wasted an eviction slot and (2) double-decremented totalKeys
		// via evictLRU. Walkthrough (MAX 10000, evict batch = 2000):
		//   stale expires -> insert k0..k9999 (10000 live keys) -> the insert of k10000 evicts.
		//   fixed:  evicts k0..k1999  -> store 8000 + k10000 + trigger = 8002, k1999 gone
		//   buggy:  evicts stale,k0..k1998 (1999 real) -> store 8002 + trigger = 8003, k1999 alive
		nopeRedis.setItemSync('stale', 'v', 1);
		jest.advanceTimersByTime(6000); // killer expires 'stale'
		for (let i = 0; i <= 10000; i++) {
			nopeRedis.setItemSync(`k${i}`, i);
		}
		nopeRedis.setItemSync('trigger', 'v');
		const stats = nopeRedis.stats({ showKeys: true, showTotal: true });
		expect(stats.total).toBe(8002);
		expect(stats.keys).not.toContain('k1999');
		expect(stats.keys).toContain('k2000');
		expect(stats.keys).toContain('trigger');
	});

	test('overwriting the same key must not inflate the key counter', () => {
		// Pre-fix: setItemSync incremented totalKeys on every write, including overwrites
		// of an existing key. After 10001 overwrites the counter exceeded MAX_CACHE_SIZE,
		// so the next write triggered evictLRU, which purged the only real key.
		for (let i = 0; i <= 10000; i++) {
			nopeRedis.setItemSync('same', i);
		}
		nopeRedis.setItemSync('other', 'v');
		expect(nopeRedis.getItem('same')).toBe(10000);
		expect(nopeRedis.getItem('other')).toBe('v');
		expect(nopeRedis.stats({ showTotal: true }).total).toBe(2);
	});

	test('storing a key again needs no room in a full cache', () => {
		for (let i = 0; i < 10000; i++) {
			nopeRedis.setItemSync(`k${i}`, i);
		}
		nopeRedis.setItemSync('k5', 'new');
		expect(nopeRedis.stats().cacheSize).toBe(10000);
		expect([nopeRedis.getItem('k5'), nopeRedis.getItem('k0')]).toEqual(['new', 0]);
	});

	test('what was used last stays when the oldest entries are removed', () => {
		for (let i = 0; i < 10000; i++) {
			nopeRedis.setItemSync(`k${i}`, i);
		}
		jest.advanceTimersByTime(10);
		expect(nopeRedis.getItem('k0')).toBe(0); // the oldest one, used again
		nopeRedis.setItemSync('trigger', 'v'); // removes 2000 entries: k1 to k2000 now
		expect(nopeRedis.getItem('k0')).toBe(0);
		expect(nopeRedis.getItem('k1')).toBe(null);
		expect(nopeRedis.getItem('k2000')).toBe(null);
		expect(nopeRedis.getItem('k2001')).toBe(2001);
	});

	test('an expired entry is a miss, also before the cleaner has removed it', () => {
		nopeRedis.setItemSync('short', 'v', 2);
		nopeRedis.setItemSync('long', 'v', 60);
		jest.setSystemTime(Date.now() + 3000); // (no timer runs)
		expect(nopeRedis.stats().cacheSize).toBe(2);
		expect(nopeRedis.getItem('short')).toBe(null);
		expect(nopeRedis.getItem('long')).toBe('v');
		const { totalHits, totalMisses, cacheSize } = nopeRedis.stats();
		expect({ totalHits, totalMisses, cacheSize }).toEqual({ totalHits: 1, totalMisses: 1, cacheSize: 1 });
	});

	test('the cleaner only removes what has expired', () => {
		nopeRedis.setItemSync('short', 'v', 2);
		nopeRedis.setItemSync('long', 'v', 60);
		jest.advanceTimersByTime(5000);
		expect(nopeRedis.stats({ showKeys: true }).keys).toEqual(['long']);
	});

	test('itemStats() tells the expiry and the hits of an entry', () => {
		const now = Math.floor(Date.now() / 1000);
		nopeRedis.setItemSync('item', 'v', 100);
		nopeRedis.getItem('item');
		nopeRedis.getItem('item');
		jest.setSystemTime((now + 40) * 1000);
		expect(nopeRedis.itemStats('item')).toEqual({ expires_at: now + 100, remaining_seconds: 60, hit: 2 });
		expect(nopeRedis.itemStats('missing')).toBe(null);
		expect(nopeRedis.itemStats('constructor')).toBe(null);
	});

	test('setItemAsync() stores like setItemSync()', async () => {
		await expect(nopeRedis.setItemAsync('later', 'v', 100)).resolves.toBe(true);
		expect(nopeRedis.getItem('later')).toBe('v');
		expect(nopeRedis.itemStats('later').remaining_seconds).toBe(100);
	});

	test('a time to live is counted to the millisecond', () => {
		const start = Date.now();
		nopeRedis.setItemSync('item', 'v', 2.5);
		nopeRedis.setItemSync('none', 'v', 0);
		expect(nopeRedis.getItem('none')).toBe(null);
		jest.setSystemTime(start + 2499);
		expect(nopeRedis.getItem('item')).toBe('v');
		jest.setSystemTime(start + 2500);
		expect(nopeRedis.getItem('item')).toBe(null);
	});

	test('countAsMiss() takes back the hit of an answer that was of no use', () => {
		nopeRedis.setItemSync('item', 'v');
		nopeRedis.getItem('item');
		nopeRedis.getItem('item');
		nopeRedis.countAsMiss('item');
		expect(nopeRedis.stats()).toMatchObject({ totalHits: 1, totalMisses: 1 });
		expect(nopeRedis.itemStats('item').hit).toBe(1);
		nopeRedis.countAsMiss('missing');
		expect(nopeRedis.stats()).toMatchObject({ totalHits: 1, totalMisses: 1 });
	});

	test('a time to live that is no number, and an empty key', () => {
		expect(nopeRedis.setItemSync('item', 'v', Number.NaN)).toBe(false);
		expect(nopeRedis.setItemSync('item', 'v', '100')).toBe(false);
		expect(nopeRedis.getItem('item')).toBe(null);
		expect(nopeRedis.getItem('')).toBe(null);
	});

	test('nothing is stored or answered while the service is stopped, and it starts empty', () => {
		nopeRedis.setItemSync('item', 'v');
		nopeRedis.SERVICE_KILL_SYNC();
		expect(nopeRedis.stats().status).toBe(false);
		expect(nopeRedis.setItemSync('other', 'v')).toBe(false);
		expect(nopeRedis.getItem('item')).toBe(false);
		expect(nopeRedis.deleteItem('item')).toBe(false);
		expect(nopeRedis.flushAll()).toBe(false);
		expect(jest.getTimerCount()).toBe(0);
		nopeRedis.SERVICE_START();
		expect(nopeRedis.stats().status).toBe(true);
		expect(nopeRedis.getItem('item')).toBe(null);
		expect(jest.getTimerCount()).toBe(1);
		expect(nopeRedis.SERVICE_START()).toBe(false); // (it already runs: no second timer)
		expect(jest.getTimerCount()).toBe(1);
	});

	test('runner() starts it anew, with one cleaner', () => {
		nopeRedis.setItemSync('item', 'v');
		nopeRedis.runner();
		expect(jest.getTimerCount()).toBe(1);
		expect(nopeRedis.getItem('item')).toBe('v');
		nopeRedis.SERVICE_KILL_SYNC();
		expect(jest.getTimerCount()).toBe(0);
	});

	test('it can be started after SERVICE_KILL(), also when it did not run', async () => {
		await nopeRedis.SERVICE_KILL();
		expect(nopeRedis.stats().status).toBe(false);
		await nopeRedis.SERVICE_KILL();
		expect(nopeRedis.SERVICE_START()).toBe(true);
		jest.advanceTimersByTime(5000);
		expect(nopeRedis.stats().status).toBe(true);
	});

	test('SERVICE_KILL() stops it', async () => {
		nopeRedis.setItemSync('item', 'v');
		await expect(nopeRedis.SERVICE_KILL()).resolves.toBe(true);
		expect(nopeRedis.stats()).toMatchObject({ status: false, cacheSize: 0 });
		expect(jest.getTimerCount()).toBe(0);
	});

	test('flushAll() empties it, and all of its room can be used again', () => {
		for (let i = 0; i < 6000; i++) {
			nopeRedis.setItemSync(`a${i}`, i);
		}
		expect(nopeRedis.flushAll()).toBe(true);
		expect(nopeRedis.stats().cacheSize).toBe(0);
		for (let i = 0; i < 10000; i++) {
			nopeRedis.setItemSync(`b${i}`, i);
		}
		expect(nopeRedis.stats().cacheSize).toBe(10000);
	});

	test('the size in larger units, with nested values', () => {
		const size = () => nopeRedis.stats({ showSize: true }).size;
		expect(size()).toBe('0 bytes');
		nopeRedis.setItemSync('text', 'x'.repeat(1000)); // 8 + 2000 bytes, and 16 for hits and expiry
		expect(size()).toBe(`${(2024 / 1024).toFixed(2)} KB`);
		const nested = { yes: true, list: [1, 2, 'ab'] }; // 4 + 8 + 8 + 4 bytes
		nested.itself = nested;
		nopeRedis.setItemSync('nested', nested);
		expect(size()).toBe(`${((2024 + 12 + 24 + 16) / 1024).toFixed(2)} KB`);
		nopeRedis.setItemSync('large', 'x'.repeat(600000));
		expect(size()).toBe(`${((2076 + 10 + 1200016) / 1048576).toFixed(2)} MB`);
	});

	test('the time to live is the default one when none is given', async () => {
		const now = Math.floor(Date.now() / 1000);
		nopeRedis.config({ defaultTtl: 50 });
		expect(nopeRedis.config()).toBe(true); // (changes nothing)
		await nopeRedis.setItemAsync('item', 'v');
		expect(nopeRedis.itemStats('item').expires_at).toBe(now + 50);
		expect(nopeRedis.config('50')).toBe(false);
		expect(nopeRedis.config(null)).toBe(false);
	});

	test('deleting what is not there', () => {
		nopeRedis.setItemSync('item', 'v');
		expect(nopeRedis.deleteItem('missing')).toBe(true);
		expect(nopeRedis.stats().cacheSize).toBe(1);
	});

	test('works with timers that are numbers, as in browsers', () => {
		nopeRedis.SERVICE_KILL_SYNC();
		const timer = jest.spyOn(globalThis, 'setInterval').mockReturnValue(5);
		nopeRedis.SERVICE_START();
		timer.mockRestore();
		expect(nopeRedis.stats().status).toBe(true);
		nopeRedis.setItemSync('item', 'v');
		expect(nopeRedis.getItem('item')).toBe('v');
	});

	test('a timer that would keep the process alive is not used', () => {
		nopeRedis.SERVICE_KILL_SYNC();
		const real = globalThis.setInterval;
		const unref = () => {
			throw new Error('Not implemented');
		};
		const timer = jest.spyOn(globalThis, 'setInterval').mockImplementation((...args) => Object.assign(real(...args), { unref }));
		expect(nopeRedis.SERVICE_START()).toBe(true);
		timer.mockRestore();
		expect(jest.getTimerCount()).toBe(0);
		expect(nopeRedis.stats().status).toBe(true);
	});

	test('the size in gigabytes', () => {
		const text = 'x'.repeat(500000000); // (one text, held twice: it takes no memory of this size)
		nopeRedis.setItemSync('a', text);
		nopeRedis.setItemSync('b', text);
		expect(nopeRedis.stats({ showSize: true }).size).toBe(`${(2000000032 / 1073741824).toFixed(2)} GB`);
	});

	describe('an error is reported and answered with false, never thrown', () => {
		let errors;

		beforeEach(() => {
			errors = jest.spyOn(console, 'error').mockImplementation(() => {});
		});

		afterEach(() => {
			errors.mockRestore();
		});

		test('a key that cannot be a text', () => {
			const key = Symbol('key');
			expect(nopeRedis.setItemSync(key, 'v')).toBe(false);
			expect(nopeRedis.deleteItem(key)).toBe(false);
			expect(nopeRedis.itemStats(key)).toBe(false);
			expect(nopeRedis.getItem(key)).toBe(false);
			expect(errors).toHaveBeenCalledTimes(4);
			expect(nopeRedis.stats().cacheSize).toBe(0);
		});

		test('statistics without options, and of a value that cannot be read', () => {
			expect(nopeRedis.stats(null)).toBe(false);
			nopeRedis.setItemSync('item', {
				get broken() {
					throw new Error('broken');
				},
			});
			expect(nopeRedis.stats({ showSize: true }).size).toBe('Error !');
			expect(errors).toHaveBeenCalledTimes(2);
		});

		test('in the cleaner: everything is dropped, and it goes on', () => {
			nopeRedis.setItemSync('item', 'v');
			const clock = jest.spyOn(Date, 'now').mockImplementationOnce(() => {
				throw new Error('no clock');
			});
			jest.advanceTimersByTime(5000);
			clock.mockRestore();
			expect(errors).toHaveBeenCalledTimes(1);
			expect(nopeRedis.stats()).toMatchObject({ status: true, cacheSize: 0, criticalError: 1 });
			expect(jest.getTimerCount()).toBe(1);
			nopeRedis.setItemSync('item', 'v', 1);
			jest.advanceTimersByTime(5000);
			expect(nopeRedis.stats().cacheSize).toBe(0); // (cleaned)
		});

		test('in the cleaner, again and again: after four times it goes on without the cleaner', () => {
			const clock = jest.spyOn(Date, 'now').mockImplementation(() => {
				throw new Error('no clock');
			});
			jest.advanceTimersByTime(60000);
			clock.mockRestore();
			expect(errors).toHaveBeenCalledTimes(4);
			expect(jest.getTimerCount()).toBe(0);
			expect(nopeRedis.stats()).toMatchObject({ status: true, criticalError: 4 });
			nopeRedis.setItemSync('item', 'v', 1);
			expect(nopeRedis.getItem('item')).toBe('v');
			nopeRedis.SERVICE_KILL_SYNC(); // (starts afresh)
			nopeRedis.SERVICE_START();
			expect(nopeRedis.stats()).toMatchObject({ status: true, criticalError: 0 });
			expect(jest.getTimerCount()).toBe(1);
		});

		test('without timers nothing is reported: it works without the cleaner', () => {
			nopeRedis.SERVICE_KILL_SYNC();
			const timer = jest.spyOn(globalThis, 'setInterval').mockImplementation(() => {
				throw new Error('no timers');
			});
			expect(nopeRedis.SERVICE_START()).toBe(true);
			expect(timer).toHaveBeenCalledTimes(1);
			timer.mockRestore();
			expect(nopeRedis.stats()).toMatchObject({ status: true, criticalError: 0, lastKiller: 0, nextKiller: 0 });
			expect(nopeRedis.setItemSync('item', 'v', 1)).toBe(true);
			expect(nopeRedis.getItem('item')).toBe('v');
			jest.setSystemTime(Date.now() + 1000);
			expect(nopeRedis.getItem('item')).toBe(null);
			expect(errors).not.toHaveBeenCalled();
		});
	});
});
