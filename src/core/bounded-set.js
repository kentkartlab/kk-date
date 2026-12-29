// Size bound for the caches keyed by strings the caller supplies.

// Upper bound for caches keyed by caller-supplied timezone/locale strings. Timezone ids are
// accepted case-insensitively and BCP 47 tags are open-ended, so such keys are unbounded.
const INTL_CACHE_LIMIT = 500;
// For those with one entry for each timezone: with their other names there are about 600, and a list of them all must not empty the map every time
const TIMEZONE_CACHE_LIMIT = 700;

/**
 * Map.set with a size bound: the map is cleared once it reaches the limit
 * (the same wholesale-clear policy as the other bounded caches).
 *
 * @param {Map} map
 * @param {*} key
 * @param {*} value
 * @param {number} [limit]
 */
function boundedSet(map, key, value, limit = INTL_CACHE_LIMIT) {
	if (map.size >= limit) {
		map.clear();
	}
	map.set(key, value);
}

module.exports = { boundedSet, TIMEZONE_CACHE_LIMIT };
