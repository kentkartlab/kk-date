const { describe, test, expect, beforeEach, afterEach } = require('@jest/globals');

// What caching_status() reports, and that caching() leaves alone what it is not given. Each test has a copy of the
// library of its own, as it is when an application starts, and a clock that stands still.
const START = Date.UTC(2026, 11, 28, 12, 0, 0, 700);

function load(name = '../index') {
	let loaded;
	jest.isolateModules(() => {
		loaded = require(name);
	});
	return loaded;
}

let kk_date;

beforeEach(() => {
	jest.useFakeTimers({ now: START });
	kk_date = load();
	kk_date.config({ timezone: 'UTC' });
});
afterEach(() => {
	kk_date.caching({ status: false });
	jest.useRealTimers();
});

const text = (i) =>
	`${String(1 + (i % 28)).padStart(2, '0')}.${String(1 + (Math.floor(i / 28) % 12)).padStart(2, '0')}.${1800 + Math.floor(i / 336)} 10:00`;

test('caching_status() before anything is configured', () => {
	expect(kk_date.caching_status()).toMatchObject({
		status: false,
		defaultTtl: 1300,
		totalHits: 0,
		totalMisses: 0,
		cacheSize: 0,
		total: 0,
		size: '0 bytes',
		maxCacheSize: 10000,
		criticalError: 0,
	});
	expect(kk_date.caching_status()).not.toHaveProperty('keys'); // (the texts themselves)
});

test('times and weekdays alone are neither looked up nor stored: reading them is faster', () => {
	kk_date.caching({ status: true });
	for (const [format, value] of Object.entries({
		'HH:mm': '14:30',
		'HH:mm:ss': '14:30:45',
		'HH:mm:ss.SSS': '14:30:45.123',
		'hh:mm': '02:30 PM',
		'hh:mm:ss': '02:30:45 PM',
		'hh:mm:ss.SSS': '02:30:45.123 PM',
		'mm:ss': '10:45',
		HH: '14',
		mm: '30',
		ss: '45',
		ddd: 'Fri',
		dddd: 'Friday',
	})) {
		new kk_date(value, format);
		if (value.includes(':')) {
			new kk_date(value);
		}
		const { totalHits, totalMisses, cacheSize } = kk_date.caching_status();
		expect([format, totalHits, totalMisses, cacheSize]).toEqual([format, 0, 0, 0]);
	}
	new kk_date('15', 'DD'); // (the others are)
	expect(kk_date.caching_status()).toMatchObject({ totalMisses: 1, cacheSize: 1 });
});

describe('the time to live', () => {
	test('is 1300 seconds by default', () => {
		expect(kk_date.caching_status().defaultTtl).toBe(1300);
		kk_date.caching({ status: true });
		expect(kk_date.caching_status().defaultTtl).toBe(1300);
		// (of nope-redis alone, too)
		expect(load('../nope-redis').stats().defaultTtl).toBe(1300);
	});

	test('counts: an entry is used until then, and not much longer', () => {
		kk_date.caching({ status: true });
		const hitsAfter = (seconds) => {
			kk_date.caching_flush();
			jest.setSystemTime(START);
			new kk_date('23.08.2024 10:30');
			const { totalHits } = kk_date.caching_status();
			jest.setSystemTime(START + seconds * 1000);
			expect(new kk_date('23.08.2024 10:30').toISOString()).toBe('2024-08-23T10:30:00.000Z');
			return kk_date.caching_status().totalHits - totalHits;
		};
		expect([hitsAfter(1), hitsAfter(1290), hitsAfter(1310)]).toEqual([1, 1, 0]);
		kk_date.caching({ defaultTtl: 60 });
		expect([hitsAfter(1), hitsAfter(50), hitsAfter(70)]).toEqual([1, 1, 0]);
	});
});

describe('caching() changes only what it is given', () => {
	test('a time to live leaves the cache on, with its entries', () => {
		kk_date.caching({ status: true });
		new kk_date(text(1));
		kk_date.caching({ defaultTtl: 60 });
		expect(kk_date.caching_status()).toMatchObject({ status: true, defaultTtl: 60, cacheSize: 1 });
		new kk_date(text(1));
		expect(kk_date.caching_status().totalHits).toBe(1);
	});

	test('a time to live does not turn it on', () => {
		kk_date.caching({ defaultTtl: 60 });
		expect(kk_date.caching_status()).toMatchObject({ status: false, defaultTtl: 60 });
	});

	test('the status leaves the time to live alone', () => {
		kk_date.caching({ status: true, defaultTtl: 60 });
		kk_date.caching({ status: false });
		expect(kk_date.caching_status().defaultTtl).toBe(60);
		kk_date.caching({ status: true });
		expect(kk_date.caching_status().defaultTtl).toBe(60);
	});
});

describe('the number of entries', () => {
	// how many entries there can be before the oldest are removed
	const fill = (from) => {
		let largest = 0;
		for (let i = from; i < from + 10010; i++) {
			new kk_date(text(i));
			// (looking takes time: only where it can happen)
			if (i - from > 9995) {
				const { cacheSize } = kk_date.caching_status();
				if (cacheSize < largest) {
					return largest;
				}
				largest = cacheSize;
			}
		}
		return null;
	};

	test('stays at maxCacheSize, also after caching_flush()', () => {
		kk_date.caching({ status: true });
		const { maxCacheSize } = kk_date.caching_status();
		expect(maxCacheSize).toBe(10000);
		const first = fill(0);
		expect(Math.abs(first - maxCacheSize)).toBeLessThanOrEqual(1);
		kk_date.caching_flush();
		expect(kk_date.caching_status().cacheSize).toBe(0);
		expect(fill(20000)).toBe(first);
	});
});

describe('the cleaner, which runs every five seconds', () => {
	const seconds = (ms) => Math.floor(ms / 1000);
	const cleaner = () => {
		const { killerIsFinished, lastKiller, nextKiller } = kk_date.caching_status();
		return { killerIsFinished, lastKiller, nextKiller };
	};
	const NEVER = { killerIsFinished: true, lastKiller: 0, nextKiller: 0 };

	test('reports when it ran and when it runs next, in Unix seconds', () => {
		expect(cleaner()).toEqual(NEVER);
		kk_date.caching({ status: true });
		expect(cleaner()).toEqual(NEVER);
		jest.advanceTimersByTime(4999);
		expect(cleaner()).toEqual(NEVER);
		jest.advanceTimersByTime(1);
		expect(cleaner()).toEqual({ killerIsFinished: true, lastKiller: seconds(START + 5000), nextKiller: seconds(START + 10000) });
		jest.advanceTimersByTime(15000);
		expect(cleaner()).toEqual({ killerIsFinished: true, lastKiller: seconds(START + 20000), nextKiller: seconds(START + 25000) });
	});

	test('starts anew when the cache is turned off and on', () => {
		kk_date.caching({ status: true });
		jest.advanceTimersByTime(5000);
		kk_date.caching({ status: false });
		expect(cleaner()).toEqual(NEVER);
		jest.advanceTimersByTime(20000);
		expect(cleaner()).toEqual(NEVER);
		kk_date.caching({ status: true });
		jest.advanceTimersByTime(5000);
		expect(cleaner().lastKiller).toBe(seconds(START + 30000));
	});
});

test('the size changes its unit at exactly 1024 bytes and 1024 KB', () => {
	const nopeRedis = load('../nope-redis');
	nopeRedis.SERVICE_START();
	const sizeWith = (length) => {
		nopeRedis.setItemSync('entry', 'x'.repeat(length));
		return nopeRedis.stats({ showSize: true }).size;
	};
	const empty = Number(/^(\d+) bytes$/.exec(sizeWith(0))[1]); // what an entry takes without its text
	const sizeOf = (bytes) => sizeWith((bytes - empty) / 2); // (two bytes for each character)
	expect([sizeOf(1022), sizeOf(1024), sizeOf(1536)]).toEqual(['1022 bytes', '1.00 KB', '1.50 KB']);
	expect([sizeOf(1048574), sizeOf(1048576), sizeOf(1572864)]).toEqual(['1024.00 KB', '1.00 MB', '1.50 MB']);
	nopeRedis.SERVICE_KILL_SYNC();
});

// caching_status() adds up the size of all entries, each object once. To look for every object in a list of those before it took
// 43 ms for a full cache
test('the size of the cache is calculated without a search for every entry', () => {
	const ENTRIES = 2000;
	kk_date.caching({ status: true });
	for (let i = 0; i < ENTRIES; i++) {
		new kk_date(`23.08.${1800 + Math.floor(i / 60)} 10:${String(i % 60).padStart(2, '0')}`);
	}
	const searches = ['indexOf', 'lastIndexOf', 'includes', 'find', 'findIndex', 'some', 'every', 'filter'].map((name) =>
		jest.spyOn(Array.prototype, name),
	);
	const { cacheSize, size } = kk_date.caching_status();
	const count = searches.reduce((sum, search) => sum + search.mock.calls.length, 0);
	for (const search of searches) {
		search.mockRestore();
	}
	expect(cacheSize).toBe(ENTRIES);
	expect(size).toMatch(/^\d+\.\d\d KB$/);
	expect(count).toBeLessThan(ENTRIES);
});
