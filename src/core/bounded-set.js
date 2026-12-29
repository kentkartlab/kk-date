// Size bound for the caches keyed by strings the caller supplies.

// Upper bound for caches keyed by caller-supplied timezone/locale strings. Timezone ids are
// accepted case-insensitively and BCP 47 tags are open-ended, so such keys are unbounded. (A list of all timezones with
// their other names has about 600: it must not empty the map every time.)
const INTL_CACHE_LIMIT = 700;

/**
 * Map.set with a size bound: the map is cleared once it reaches INTL_CACHE_LIMIT entries
 * (the same wholesale-clear policy as the other bounded caches).
 *
 * @param {Map} map
 * @param {*} key
 * @param {*} value
 */
function boundedSet(map, key, value) {
	if (map.size >= INTL_CACHE_LIMIT) {
		map.clear();
	}
	map.set(key, value);
}

module.exports = { boundedSet };
