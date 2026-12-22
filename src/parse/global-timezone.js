// Reads a naive parse in the global timezone.

const { toWallClock, wallClockToInstant } = require('../timezone/wall-clock');
const { global_config, systemTimezone } = require('../../constants');

// detected_format values that denote absolute instants: never reinterpreted in the global zone.
const ABSOLUTE_FORMATS = new Set(['ISO8601', 'RFC2822', 'now', 'Xx', 'kkDate']);

/**
 * Enhanced timezone parsing with automatic DST detection
 *
 * @param {KkDate} kkDate - KkDate instance
 * @param {number} [wallHint=NaN] - the wall clock the input denoted (UTC-encoded ms) when the
 * parser knows it; otherwise it is read back from the system-local date.
 * @returns {Date} - Parsed date with timezone conversion
 */
function parseWithTimezone(kkDate, wallHint = Number.NaN) {
	// If this is a .tz() call, convert to target timezone
	if (kkDate.temp_config.timezone) {
		const targetTimezone = kkDate.temp_config.timezone;

		// Special handling for UTC - return original UTC time
		if (targetTimezone === 'UTC') {
			return kkDate.date;
		}

		// For .tz() calls, we don't change the date object
		// The timezone information is stored in temp_config.timezone
		// and the format function will handle the display conversion
		return kkDate.date;
	}

	// Constructor call - reinterpret input in global timezone if:
	// 1. Global timezone is set and different from system timezone
	// 2. Input is not ISO8601 UTC timestamp
	// 3. Global timezone will be used for formatting (not just UTC display)
	// 4. Input is not 'now' (current time should not be reinterpreted)
	const globalTimezone = global_config.timezone;

	if (globalTimezone && globalTimezone !== systemTimezone && !ABSOLUTE_FORMATS.has(kkDate.detected_format)) {
		// Reinterpret the input's wall clock in the global timezone. The offset is resolved at the
		// target instant itself (wallClockToInstant), not at the system-parsed instant, so readings
		// near a DST transition of either zone land on the right side of it.
		const wall = Number.isNaN(wallHint) ? toWallClock(systemTimezone, kkDate.date.getTime()) : wallHint;
		return new Date(wallClockToInstant(globalTimezone, wall));
	}

	return kkDate.date;
}

module.exports = { ABSOLUTE_FORMATS, parseWithTimezone };
