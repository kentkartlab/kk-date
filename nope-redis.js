/* eslint-disable no-inner-declarations */
/**
 * nope-redis v1.3.5 editted
 * https://www.npmjs.com/package/nope-redis
 */
let defaultTtl = 1300;
let criticalError = 0;
const intervalSecond = 5;
// The timer of the cleaner, or null: the cache does not run, or without a cleaner (see startCleaner)
let runnerInterval = null;
const MAX_CACHE_SIZE = 10000; // Maximum number of items in cache

const memory = {
	config: {
		status: false,
		killerIsFinished: true,
		lastKiller: 0,
		nextKiller: 0,
		totalHits: 0,
		totalMisses: 0,
		nextMemoryStatsTime: 0,
		memoryStats: {},
	},
	// key -> { value, hit, expires_at (ms), used (see uses) }
	store: new Map(),
};

// Counts every use of an entry: what was not used for the longest time has the smallest number, also when the
// clock stands still or is put back.
let uses = 0;

// The time of the last look at the clock
let latest = 0;

/**
 * The time in milliseconds. When the clock was put back, the entries get no more time than they had left: they
 * expire that much earlier.
 *
 * @returns {number}
 */
function currentTime() {
	const now = Date.now();
	if (now < latest) {
		for (const item of memory.store.values()) {
			item.expires_at -= latest - now;
		}
	}
	latest = now;
	return now;
}

/**
 * A copy of a text. One that was cut out of a larger text (a line of a file) would keep all of it in memory.
 *
 * @param {string} text
 * @returns {string}
 */
function copyText(text) {
	return [text.slice(0, 1), text.slice(1)].join('');
}

/**
 * no-redis config. A time to live that is no number above 0 is ignored (caching() of kk-date checks it before).
 *
 * @param {object} options
 * @returns {boolean}
 */
module.exports.config = (options = { defaultTtl }) => {
	// The TTL is applied even while the service is stopped, so caching({ defaultTtl }) before
	// caching({ status: true }) is not silently lost.
	if (typeof options !== 'object' || options === null) {
		return false;
	}
	if (typeof options.defaultTtl === 'number' && options.defaultTtl > 0) {
		// whole seconds, at least one (Infinity: entries never expire)
		defaultTtl = Math.max(1, Math.trunc(options.defaultTtl));
	}
	return true;
};

/**
 * Makes room in a full cache: what has expired goes, then what was not used for the longest time, until a fifth
 * is free. (Not one at a time: looking for them takes a while.)
 */
function evictLRU() {
	killer();
	const { store } = memory;
	const surplus = store.size - MAX_CACHE_SIZE * 0.8;
	if (surplus <= 0) {
		return;
	}
	const used = new Float64Array(store.size);
	let i = 0;
	for (const item of store.values()) {
		used[i++] = item.used;
	}
	const last = used.sort()[surplus - 1];
	store.forEach((item, key) => {
		if (item.used <= last) {
			store.delete(key);
		}
	});
}

/**
 * set item to no-redis (sync version for performance)
 *
 * @param {string} key
 * @param {*} value
 * @param {number} ttl - seconds, counted to the millisecond
 * @returns {Boolean}
 */
module.exports.setItemSync = (key, value, ttl = defaultTtl) => {
	try {
		const keyStr = `${key}`;
		if (!memory.config.status || typeof ttl !== 'number' || Number.isNaN(ttl)) {
			return false;
		}
		const now = currentTime();
		if (memory.store.size >= MAX_CACHE_SIZE && !memory.store.has(keyStr)) {
			evictLRU();
		}
		memory.store.set(copyText(keyStr), { value, hit: 0, expires_at: now + ttl * 1000, used: ++uses });
		return true;
	} catch (error) {
		console.error('nope-redis -> Cant Set Error! ', error.message);
		return false;
	}
};

/**
 * set item to no-redis (async version)
 *
 * @param {string} key
 * @param {*} value
 * @param {number} ttl
 * @returns {Boolean}
 */
module.exports.setItemAsync = async (key, value, ttl = defaultTtl) => {
	return module.exports.setItemSync(key, value, ttl);
};

/**
 * get item stats
 *
 * @param {string} key
 * @returns {object}
 */
module.exports.itemStats = (key) => {
	try {
		const now = currentTime();
		const item = memory.store.get(`${key}`);
		if (item !== undefined) {
			const expires_at = Math.floor(item.expires_at / 1000);
			return { expires_at, remaining_seconds: expires_at - Math.floor(now / 1000), hit: item.hit };
		}
		return null;
	} catch (error) {
		console.error('nope-redis -> Cant get item stats Error! ', error.message);
		return false;
	}
};

/**
 * get item from no-redis
 *
 * @param {string} key
 * @returns {*}
 */
module.exports.getItem = (key) => {
	if (!key) return null;
	try {
		const keyStr = `${key}`;
		if (!memory.config.status) {
			return false;
		}
		const item = memory.store.get(keyStr);
		if (item !== undefined) {
			const now = currentTime(); // (first: it can change expires_at)
			// Expired entries are a miss even before the periodic cleaner (every 5 s, and never
			// during synchronous work) has removed them.
			if (item.expires_at <= now) {
				memory.store.delete(keyStr);
				memory.config.totalMisses++;
				return null;
			}
			item.hit++;
			item.used = ++uses;
			memory.config.totalHits++;
			return item.value;
		}
		memory.config.totalMisses++;
		return null;
	} catch (error) {
		console.error('nope-redis -> Crital error! ', error.message);
		return false;
	}
};

/**
 * Corrects the statistics when the value getItem() has just returned is of no use to the caller: a hit is only
 * what saved the work of making the value again.
 *
 * @param {string} key
 */
module.exports.countAsMiss = (key) => {
	const item = memory.store.get(`${key}`);
	if (item !== undefined && item.hit > 0) {
		item.hit--;
		memory.config.totalHits--;
		memory.config.totalMisses++;
	}
};

/**
 * delete item from no-redis
 *
 * @param {string} key
 * @returns {Boolean}
 */
module.exports.deleteItem = (key) => {
	try {
		const keyStr = `${key}`;
		if (memory.config.status === false) {
			return false;
		}
		memory.store.delete(keyStr);
		return true;
	} catch (error) {
		console.error('nope-redis -> Cant delete item', error.message);
		return false;
	}
};

/**
 * flush all data
 *
 * @returns {Boolean}
 */
module.exports.flushAll = () => {
	if (memory.config.status === false) {
		return false;
	}
	// just store clean
	defaultMemory(false);
	return true;
};

/**
 * get stats from noRedis
 *
 * @param {object} config
 * @returns {object}
 */
module.exports.stats = (config = { showKeys: true, showTotal: true, showSize: false }) => {
	try {
		const result = {
			status: memory.config.status,
			killerIsFinished: memory.config.killerIsFinished,
			lastKiller: memory.config.lastKiller,
			nextKiller: memory.config.nextKiller,
			criticalError,
			defaultTtl,
			totalHits: memory.config.totalHits,
			totalMisses: memory.config.totalMisses,
			cacheSize: memory.store.size,
			maxCacheSize: MAX_CACHE_SIZE,
		};
		if (config.showTotal) {
			result.total = memory.store.size;
		}
		if (config.showSize) {
			result.size = roughSizeOfStore();
		}
		if (config.showKeys) {
			result.keys = Array.from(memory.store.keys());
		}
		return result;
	} catch (error) {
		console.error('nope-redis -> stats error!', error.message);
		return false;
	}
};

/**
 * Empties the store.
 *
 * @param {boolean} withConfig - also stops the service and resets its statistics
 */
function defaultMemory(withConfig) {
	memory.store.clear();
	if (withConfig) {
		memory.config = {
			killerIsFinished: true,
			lastKiller: 0,
			nextKiller: 0,
			totalHits: 0,
			totalMisses: 0,
			nextMemoryStatsTime: 0,
			status: false,
			memoryStats: {},
		};
	}
}

/**
 * The size of the texts and numbers in the store: keys, values, and two numbers for each entry (hits and expiry).
 * The engine needs about 200 bytes more for each entry.
 *
 * @returns {string}
 */
function roughSizeOfStore() {
	try {
		function formatSizeUnits(unit_bytes) {
			if (unit_bytes >= 1073741824) {
				return `${(unit_bytes / 1073741824).toFixed(2)} GB`;
			}
			if (unit_bytes >= 1048576) {
				return `${(unit_bytes / 1048576).toFixed(2)} MB`;
			}
			if (unit_bytes >= 1024) {
				return `${(unit_bytes / 1024).toFixed(2)} KB`;
			}
			return `${unit_bytes} bytes`;
		}
		const seen = new Set();
		const stack = [];
		let bytes = 0;
		for (const [key, item] of memory.store) {
			bytes += key.length * 2 + 16;
			stack.push(item.value);
		}

		while (stack.length) {
			const value = stack.pop();

			if (typeof value === 'boolean') {
				bytes += 4;
			} else if (typeof value === 'string') {
				bytes += value.length * 2;
			} else if (typeof value === 'number') {
				bytes += 8;
			} else if (typeof value === 'object' && !seen.has(value)) {
				seen.add(value);
				for (const i in value) {
					stack.push(value[i]);
				}
			}
		}
		return formatSizeUnits(bytes);
	} catch (error) {
		console.error('nope-redis -> roughSizeOfStore error!', error.message);
		return 'Error !';
	}
}

/**
 * deleter for expired key
 */
function killer() {
	memory.config.killerIsFinished = false;
	const now = currentTime();
	memory.store.forEach((item, key) => {
		if (item.expires_at <= now) {
			memory.store.delete(key);
		}
	});
	memory.config.killerIsFinished = true;
	memory.config.lastKiller = Math.floor(now / 1000);
}

module.exports.SERVICE_KILL = async () => {
	return module.exports.SERVICE_KILL_SYNC();
};

module.exports.SERVICE_KILL_SYNC = () => {
	stopCleaner();
	defaultMemory(true);
	criticalError = 0;
	return true;
};

/**
 * @returns {boolean} false when it already runs
 */
module.exports.SERVICE_START = () => {
	if (memory.config.status) {
		return false;
	}
	return runner();
};

/**
 * init runner
 *
 * @returns {boolean}
 */
function runner() {
	stopCleaner();
	memory.config.status = true;
	startCleaner();
	return true;
}

/**
 * Starts the timer that removes expired entries. It only gives their memory back while the cache is not used: they
 * are never returned, and their number is limited. So the cache also works where there are no timers, as in
 * Cloudflare Workers outside of a request.
 */
function startCleaner() {
	try {
		runnerInterval = setInterval(clean, intervalSecond * 1000);
		// The cleaner must not keep the process alive: scripts, CLIs, serverless handlers and test
		// runners that enable caching still exit when their work is done.
		if (typeof runnerInterval?.unref === 'function') {
			runnerInterval.unref();
		}
	} catch {
		stopCleaner();
	}
}

function stopCleaner() {
	if (runnerInterval !== null) {
		clearInterval(runnerInterval);
		runnerInterval = null;
	}
}

function clean() {
	try {
		killer();
		memory.config.nextKiller = memory.config.lastKiller + intervalSecond;
	} catch (error) {
		console.error('nope-redis -> Critical Error flushed all data! > ', error.message);
		defaultMemory(false);
		criticalError++;
		if (criticalError > 3) {
			stopCleaner();
		}
	}
}

module.exports.runner = runner;
