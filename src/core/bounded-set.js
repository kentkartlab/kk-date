// Size bound for the caches keyed by strings the caller supplies.

// Upper bound for caches keyed by caller-supplied timezone/locale strings. Timezone ids are
// accepted case-insensitively and BCP 47 tags are open-ended, so such keys are unbounded.
const INTL_CACHE_LIMIT = 500;
// For those with one entry for each timezone: with their other names there are about 600, and a list of them all must not empty the map every time
const TIMEZONE_CACHE_LIMIT = 700;

// A full map has one place for a value that makes room for the next one, and every so many of them stays. (A prime number: a call that asks for
// several values, always in the same order, reaches each of them)
const STAYS_EVERY = 17;
let guests = 0;
const lastGuests = new WeakMap(); // map -> key

const deleteOldest = (map) => map.delete(map.keys().next().value);

/**
 * Map.set with a size bound. A full map keeps nearly all it has: a table that needs some more than the limit would find nothing in one that is
 * emptied. 418 timezones in two languages made a new formatter for every text. V8 does not see that each of them has 25 to 50 KB, and the
 * process grew to more than 2 GB until it looked for garbage.
 *
 * @param {Map} map
 * @param {*} key - one it does not have
 * @param {*} value
 * @param {number} [limit]
 */
function boundedSet(map, key, value, limit = INTL_CACHE_LIMIT) {
	if (map.size >= limit) {
		guests = (guests + 1) % STAYS_EVERY;
		if (guests === 0 || !map.delete(lastGuests.get(map))) {
			deleteOldest(map);
		}
		lastGuests.set(map, key);
	}
	map.set(key, value);
}

/**
 * A function whose answers are kept in a map.
 *
 * @template K, V
 * @param {Map<K, V>} map
 * @param {(key: K) => V} calculate - never undefined
 * @param {number} [limit]
 * @returns {(key: K) => V}
 */
function remembered(map, calculate, limit) {
	return (key) => {
		let value = map.get(key);
		if (value === undefined) {
			value = calculate(key);
			boundedSet(map, key, value, limit);
		}
		return value;
	};
}

/**
 * boundedSet() for values that are better not made when they do not stay.
 *
 * @param {Map} map
 * @param {number} limit
 * @returns {boolean} whether there is room for another value now
 */
function makeRoom(map, limit) {
	if (map.size >= limit) {
		guests = (guests + 1) % STAYS_EVERY;
		if (guests !== 0) {
			return false;
		}
		deleteOldest(map);
	}
	return true;
}

module.exports = { boundedSet, remembered, makeRoom, TIMEZONE_CACHE_LIMIT };
