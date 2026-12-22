// Date fields (year ... milliseconds) of an instance in its display timezone.

const { boundedSet } = require('../core/bounded-set');
const { toWallClock } = require('../timezone/wall-clock');
const { timezone_formatter_cache, global_config, systemTimezone, cached_converter_int, converter_results_cache } = require('../../constants');

// 0001-01-02T00:00:00Z: from here on the local date is in year 1 or later in every timezone.
const YEAR_1_MS = -62135510400000;

/**
 * Year of an Intl-formatted instant. Intl prints the years before year 1 without their era (91 BC,
 * astronomical year -90, is "91"): those are taken from the wall clock instead.
 *
 * @param {string} printed - the year part of the Intl output
 * @param {number} timestamp
 * @param {string} timezone
 * @returns {string|number}
 */
function yearFromIntl(printed, timestamp, timezone) {
	return timestamp >= YEAR_1_MS ? printed : new Date(toWallClock(timezone, timestamp)).getUTCFullYear();
}

/**
 * date converter - OPTIMIZED VERSION
 *
 * @param {Date} date
 * @param {Array} to
 * @param {object} [options={pad: true, isUTC: false, detectedFormat: null}]
 * @returns {Object}
 */
function converter(date, to, options = { pad: true }) {
	const shouldPad = options.pad !== false;
	const isUTC = options.isUTC || false;
	const detectedFormat = options.detectedFormat || null;
	const orj_this = options.orj_this;

	// Determine timezone for formatting
	let targetTimezone = null;
	if (orj_this) {
		targetTimezone = orj_this.temp_config.timezone || global_config.timezone;
	}

	const timestamp = date.getTime();

	// Timezone-aware (Intl) path — taken only when a real zone conversion is needed: a non-UTC
	// target that differs from the machine zone, a UTC instant (isUTC/ISO8601) that must be
	// display-converted, or an 'Xx' timestamp (needs the '24'->'00' handling below). When the
	// target equals the system zone for a local wall-clock date, the native getHours()/getMonth()
	// accessors already yield identical output far more cheaply, so we fall through to the native
	// path — which skips the cache entirely (distinct-timestamp workloads never reuse it, and
	// repeated calls are already memoized upstream by formatter_cache).
	if (targetTimezone && targetTimezone !== 'UTC' && (targetTimezone !== systemTimezone || isUTC || detectedFormat === 'Xx')) {
		// Cache only this (expensive) Intl path.
		const cacheKey = `${timestamp}_${to.join(',')}_${shouldPad}_${isUTC}_${targetTimezone}_${detectedFormat || 'none'}`;
		const cachedResult = converter_results_cache.get(cacheKey);
		if (cachedResult !== undefined) {
			return cachedResult;
		}
		if (converter_results_cache.size > 10000) {
			converter_results_cache.clear();
		}

		// Use Intl.DateTimeFormat for timezone-aware formatting
		const result = {};
		const partsMap = {};

		let formatter = cached_converter_int.get(targetTimezone);
		if (formatter === undefined) {
			formatter = new Intl.DateTimeFormat('en-CA', {
				timeZone: targetTimezone,
				year: 'numeric',
				month: '2-digit',
				day: '2-digit',
				hour: '2-digit',
				minute: '2-digit',
				second: '2-digit',
				hour12: false,
			});
			boundedSet(cached_converter_int, targetTimezone, formatter);
		}

		const parts = formatter.formatToParts(date);
		for (const part of parts) {
			partsMap[part.type] = part.value;
		}

		const len = to.length;
		for (let i = 0; i < len; i++) {
			const field = to[i];
			switch (field) {
				case 'year':
					result.year = yearFromIntl(partsMap.year, timestamp, targetTimezone);
					break;
				case 'month':
					result.month = shouldPad ? partsMap.month : parseInt(partsMap.month, 10);
					break;
				case 'day':
					result.day = shouldPad ? partsMap.day : parseInt(partsMap.day, 10);
					break;
				case 'hours':
					// Fix: Convert hour 24 to 00 (midnight)
					result.hours = partsMap.hour === '24' ? (shouldPad ? '00' : 0) : shouldPad ? partsMap.hour : parseInt(partsMap.hour, 10);
					break;
				case 'minutes':
					result.minutes = shouldPad ? partsMap.minute : parseInt(partsMap.minute, 10);
					break;
				case 'seconds':
					result.seconds = shouldPad ? partsMap.second : parseInt(partsMap.second, 10);
					break;
				case 'milliseconds':
					result.milliseconds = shouldPad
						? date.getMilliseconds() < 100
							? `0${date.getMilliseconds() < 10 ? `0${date.getMilliseconds()}` : date.getMilliseconds()}`
							: String(date.getMilliseconds())
						: date.getMilliseconds();
					break;
			}
		}
		converter_results_cache.set(cacheKey, result);
		return result;
	}

	// Native fast path — no cache: recompute is a handful of getters, cheaper than keying the cache.
	if (detectedFormat !== 'Xx' || !global_config.timezone || global_config.timezone === 'UTC') {
		const result = {};
		// Standard formatting - much faster
		const len = to.length;
		for (let i = 0; i < len; i++) {
			const field = to[i];
			switch (field) {
				case 'year':
					result.year = isUTC ? date.getUTCFullYear() : date.getFullYear();
					break;
				case 'month': {
					const month = (isUTC ? date.getUTCMonth() : date.getMonth()) + 1;
					result.month = shouldPad ? (month < 10 ? `0${month}` : String(month)) : month;
					break;
				}
				case 'day': {
					const day = isUTC ? date.getUTCDate() : date.getDate();
					result.day = shouldPad ? (day < 10 ? `0${day}` : String(day)) : day;
					break;
				}
				case 'hours': {
					const hours = isUTC ? date.getUTCHours() : date.getHours();
					result.hours = shouldPad ? (hours < 10 ? `0${hours}` : String(hours)) : hours;
					break;
				}
				case 'minutes': {
					const minutes = isUTC ? date.getUTCMinutes() : date.getMinutes();
					result.minutes = shouldPad ? (minutes < 10 ? `0${minutes}` : String(minutes)) : minutes;
					break;
				}
				case 'seconds': {
					const seconds = isUTC ? date.getUTCSeconds() : date.getSeconds();
					result.seconds = shouldPad ? (seconds < 10 ? `0${seconds}` : String(seconds)) : seconds;
					break;
				}
				case 'milliseconds': {
					const ms = isUTC ? date.getUTCMilliseconds() : date.getMilliseconds();
					result.milliseconds = shouldPad ? (ms < 100 ? (ms < 10 ? `00${ms}` : `0${ms}`) : String(ms)) : ms;
					break;
				}
			}
		}
		return result;
	}

	// Timezone-aware fallback ('Xx' with a non-UTC global tz and an explicit UTC target).
	// Cached — formatToParts is expensive.
	const result = {};
	const cacheKey = `${timestamp}_${to.join(',')}_${shouldPad}_${isUTC}_${targetTimezone || 'none'}_${detectedFormat || 'none'}`;
	const cachedFallback = converter_results_cache.get(cacheKey);
	if (cachedFallback !== undefined) {
		return cachedFallback;
	}
	if (converter_results_cache.size > 10000) {
		converter_results_cache.clear();
	}
	const useTimezone = targetTimezone || global_config.timezone;

	// Cache the DateTimeFormat instance for performance
	let formatter_value = timezone_formatter_cache.get(useTimezone);
	if (formatter_value === undefined) {
		formatter_value = new Intl.DateTimeFormat('en-CA', {
			timeZone: useTimezone,
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit',
			hour12: false,
		});
		boundedSet(timezone_formatter_cache, useTimezone, formatter_value);
	}

	// Format the specific date
	const parts = formatter_value.formatToParts(date);
	const in_result = {};
	const partsLen = parts.length;

	// Optimized parts mapping
	for (let i = 0; i < partsLen; i++) {
		const part = parts[i];
		in_result[part.type] = part.value;
	}

	// Process requested fields
	const len = to.length;
	for (let i = 0; i < len; i++) {
		const field = to[i];
		switch (field) {
			case 'year':
				result.year = yearFromIntl(in_result.year, timestamp, useTimezone);
				break;
			case 'month':
				result.month = shouldPad ? in_result.month : parseInt(in_result.month, 10);
				break;
			case 'day':
				result.day = shouldPad ? in_result.day : parseInt(in_result.day, 10);
				break;
			case 'hours':
				// h24-cycle engines render midnight as "24" (same calendar day): hour 0, as above.
				result.hours = in_result.hour === '24' ? (shouldPad ? '00' : 0) : shouldPad ? in_result.hour : parseInt(in_result.hour, 10);
				break;
			case 'minutes':
				result.minutes = shouldPad ? in_result.minute : parseInt(in_result.minute, 10);
				break;
			case 'seconds':
				result.seconds = shouldPad ? in_result.second : parseInt(in_result.second, 10);
				break;
			case 'milliseconds': {
				const ms = date.getMilliseconds();
				result.milliseconds = shouldPad ? (ms < 100 ? (ms < 10 ? `00${ms}` : `0${ms}`) : String(ms)) : ms;
				break;
			}
		}
	}

	converter_results_cache.set(cacheKey, result);
	return result;
}

module.exports = { converter };
