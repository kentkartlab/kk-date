// The KkDate class, the global configuration and the static API.

const { DAY_MS, HOUR_MS, MAX_DATE_MS, absFloor, absRound, numberInText } = require('./core/numbers');
const { invalidUnit, invalidAmount } = require('./core/errors');
const {
	EMPTY_TEMP_CONFIG,
	settingsOf,
	isInvalid,
	timeOfDate,
	moveTo,
	effectiveTimezone,
	effectiveWeekStartDay,
	hasWeekStartDay,
} = require('./core/instance');
const { daysInMonth, daysFromCivil, civilFromDays } = require('./calendar/fields');
const { configuredLanguage, takeLocaleNamesUsed } = require('./locale/names');
const { relativeFormatter, relativeText, localeText } = require('./locale/formatters');
const { resolveLocale } = require('./locale/resolve');
const { prepare, prepareInBackground } = require('./prepare');
const { getTimezoneOffset, checkTimezone, offsetAt, isUtcZone, isSystemZone } = require('./timezone/offset');
const { toWallClock, wallClockToInstant, resolveWallClock, wallClockOf, keepOriginalSide } = require('./timezone/wall-clock');
const { system, followSystemTimezone, onSystemTimezoneChange } = require('./timezone/system');
const { getTimezoneInfo, convertToTimezone, getAvailableTimezones, isDST, getTimezoneAbbreviation } = require('./timezone/info');
const { ELAPSED_UNIT_MS, startOfPeriod, endOfPeriod } = require('./math/periods');
const { addMonthsLocal, addMonthsToWall, setYearMonthClamped, monthInQuarter, monthDiff, durationMonths } = require('./math/months');
const { duration } = require('./math/duration');
const { isValid } = require('./validate');
const { invalidateFormatSignatures, formatter } = require('./format/formatter');
const {
	setWallCapture,
	captureWallForParse,
	usedDisambiguation,
	takeParsedWall,
	takeParsedToday,
	hasMismatch,
	resetParseCapture,
} = require('./parse/capture');
const { timestampToMs, parseTimestampNumber } = require('./parse/numeric');
const { parseStringInput } = require('./parse/detect');
const { parseForcedTemplate } = require('./parse/forced-template');
const { UNCACHED_FORMATS, isCachedParseCurrent, isCacheableInput, readCachingOptions } = require('./parse/cache');
const { ABSOLUTE_FORMATS, parseWithTimezone } = require('./parse/global-timezone');
const { parseTemporalFields } = require('./parse/temporal');
const { readObject } = require('./parse/object');
const { isGlobalSetting, isInstanceSetting, isGiven, checkSettings, checkParseOptions, readParseOptions } = require('./parse/options');
const { createImmutable } = require('./immutable');
const nopeRedis = require('../nope-redis');
const { global_config, format_types, timeInMilliseconds } = require('../constants');

nopeRedis.config({ defaultTtl: 1300 });

// Mirrors nope-redis service status. When caching is disabled (the default), we skip all
// cache reads/writes so no cache-key string, Date clone, or Promise is allocated on the hot path.
let cachingEnabled = false;

// True only while the global timezone differs from the system timezone — the single case where
// the constructor's parseWithTimezone() call can change the date. Kept in sync by config(),
// setTimezone() and a change of the system timezone, so the constructor can skip that call entirely in the
// default configuration.
let timezone_shift_enabled = false;

/**
 * Parsers record the requested wall clock (see localFromFields) only while it can be needed: when
 * the global timezone differs from the system one, and for parses the constructor caches (a cached
 * parse must still reinterpret exactly if the global timezone changes later; see the constructor).
 */
function updateTimezoneShift() {
	timezone_shift_enabled = global_config.timezone !== system.dateTimezone;
	setWallCapture(timezone_shift_enabled);
}
updateTimezoneShift();
onSystemTimezoneChange(updateTimezoneShift);

class KkDate {
	/**
	 * Constructs a KkDate instance with the given input and format.
	 *
	 * @param {string|Date|KkDate|number} date - The input value. Can be:
	 *  - a date string (e.g. "2024-01-15", "15.01.2024"),
	 *  - a native Date object,
	 *  - another KkDate instance,
	 *  - an object of Temporal, a date of another library (see readObject in parse/object.js),
	 *  - a numeric Unix timestamp (≤10 digits treated as seconds, >10 digits as milliseconds).
	 *
	 * @param {string} [date_format] - Optional format hint for parsing the date string; an instant (a Date, a KkDate, …)
	 * has none and ignores it.
	 * Supported formats include: `"YYYY-MM-DD"`, `"DD.MM.YYYY"`, `"YYYY-MM-DD HH:mm:ss"`, etc.
	 * @param {boolean|{timezone?: string, strict?: boolean, disambiguation?: 'compatible'|'earlier'|'later'|'reject'}} [options] -
	 * How a text is read (also as the second argument); the defaults are those of config().
	 * timezone: the text is read in it instead of the global one, and the instance is displayed in it.
	 * strict: a date or time that does not exist throws (true is short for it). disambiguation: which
	 * instant a wall clock stands for that a clock change repeats or skips.
	 */
	constructor(...params) {
		let is_can_cache = true;
		let cached = null;
		let cache_key = null;
		let wall = Number.NaN;
		this.detected_format = null;
		this.temp_config = EMPTY_TEMP_CONFIG;
		const { strict, disambiguation, ownTimezone } = params.length > 1 ? readParseOptions(params) : global_config;
		const choosesInstant = disambiguation !== 'compatible';
		// What there is to parse; null for an instant, which has no text a format could match either. This comes
		// before the parse starts, because the methods of an object may use kk-date themselves.
		const date = params.length === 0 ? null : readInput(this, params[0]);
		// Start the parse capture afresh (also discards what a construction that threw left behind).
		resetParseCapture(strict, ownTimezone, disambiguation);
		if (params.length === 0) {
			this.date = new Date();
			this.detected_format = 'now';
		} else if (date !== null) {
			const template = typeof params[1] === 'string' ? params[1] : null;
			if (cachingEnabled && typeof date === 'string' && isCacheableInput(date, template)) {
				// The forced template is part of the key: the same text is a different instant under a
				// different template ('2024-05-03' is May 3 auto-detected but March 5 as YYYY-DD-MM).
				cache_key = template === null ? date : `${template}\u0001${date}`;
				cached = nopeRedis.getItem(cache_key);
				if (cached) {
					// (a parse notices it itself, see localFromFields)
					followSystemTimezone();
					if (cached.z !== system.changes || !isCachedParseCurrent(cached, template, strict, disambiguation)) {
						nopeRedis.countAsMiss(cache_key);
						cached = null;
					}
				}
			}
			if (cached) {
				// Restore detected_format and the wall clock alongside the instant: they drive timezone
				// reinterpretation and UTC formatting, so a hit must behave like the parse it cached.
				this.date = new Date(cached.t);
				this.detected_format = cached.f;
				wall = cached.w;
			} else {
				if (cache_key !== null || choosesInstant || ownTimezone !== undefined) {
					captureWallForParse();
				}
				if (typeof date === 'object') {
					parseTemporalFields(this, date);
				} else if (template !== null) {
					parseForcedTemplate(this, date, template);
				} else if (typeof date === 'string') {
					is_can_cache = parseStringInput(this, date);
				} else {
					parseTimestampNumber(this, date);
				}
				if (strict && (hasMismatch() || (template !== null && typeof date !== 'object' && !isValid(date, template, true)))) {
					throw new Error('Invalid Date');
				}
				wall = takeParsedWall();
				// Inline isInvalid(): this.date is always a Date here, so the helper's
				// try/catch adds nothing. The thrown error must stay byte-identical.
				// (On the first and the last day of the range of Date, a wall clock that lies beyond it in the
				// system timezone can lie in it in the one it is read in, below.)
				if (!this.date || (Number.isNaN(this.date.getTime()) && !(Math.abs(wall) > MAX_DATE_MS - DAY_MS))) {
					throw new Error('Invalid Date');
				}
				if (cache_key !== null && is_can_cache && !UNCACHED_FORMATS.has(this.detected_format)) {
					// z: the timezone of the system the instant was read in, by the number of its changes.
					// p: the forced template (null: auto-detected), s: whether it was parsed strictly, a: the option disambiguation, when
					// it chose the instant (null if not: a text with a timezone in it), d: the date a parse took as "today"
					// ('15 March', forced 'MM', ...; NaN if none), l: the language its month/weekday names
					// were resolved in (null if none).
					nopeRedis.setItemSync(cache_key, {
						t: this.date.getTime(),
						f: this.detected_format,
						w: wall,
						z: system.changes,
						p: template,
						s: strict,
						a: usedDisambiguation(),
						d: takeParsedToday(),
						l: takeLocaleNamesUsed() ? configuredLanguage() : null,
					});
				}
			}
		}
		// parseWithTimezone() can only change the date while the global timezone differs from
		// the system timezone (a fresh instance never has temp_config.timezone) — skip it otherwise.
		if (choosesInstant || ownTimezone !== undefined) {
			if (!ABSOLUTE_FORMATS.has(this.detected_format)) {
				const timezone = ownTimezone ?? global_config.timezone;
				this.date = new Date(choosesInstant ? resolveWallClock(timezone, wall, disambiguation) : wallClockToInstant(timezone, wall));
			}
			if (ownTimezone !== undefined) {
				this.temp_config = settingsOf(ownTimezone, undefined, undefined);
			}
		} else if (timezone_shift_enabled) {
			this.date = parseWithTimezone(this, wall);
		}
		if (Number.isNaN(this.date.getTime())) {
			// a wall clock that lies beyond the range of Date in the timezone it is read in
			throw new Error('Invalid Date');
		}
	}

	/**
	 * returns native Date getTime value
	 *
	 * @returns {number|Error}
	 */
	getTime() {
		isInvalid(this.date);
		return this.date.getTime();
	}

	/**
	 * Optimized helper to get timestamp from various input types
	 * @param {string|Date|KkDate} date - date/datetime/time
	 * @returns {number}
	 */
	_getTimestamp(date) {
		if (isKkDate(date)) {
			return date.getTime();
		}
		try {
			if (date instanceof Date) {
				const time = date.getTime();
				if (typeof time === 'number' && !Number.isNaN(time)) {
					return time;
				}
			}
		} catch {
			// a Proxy, or no Date but for its prototype: the constructor says so
		}
		if (Number.isInteger(date)) {
			const time = timestampToMs(date);
			if (Math.abs(time) > MAX_DATE_MS) {
				throw new Error('Invalid Date');
			}
			return time;
		}
		return new KkDate(date).getTime();
	}

	/**
	 * isBefore
	 *
	 * @param {string|Date|KkDate} date - date/datetime/time
	 * @returns {boolean|Error}
	 */
	isBefore(date) {
		return this.getTime() < this._getTimestamp(date);
	}

	/**
	 * isSameOrBefore
	 *
	 * @param {string|Date|KkDate} date - date/datetime/time
	 * @returns {boolean|Error}
	 */
	isSameOrBefore(date) {
		return this.getTime() <= this._getTimestamp(date);
	}

	/**
	 * isAfter
	 *
	 * @param {string|Date|KkDate} date - date/datetime/time
	 * @returns {boolean|Error}
	 */
	isAfter(date) {
		return this.getTime() > this._getTimestamp(date);
	}

	/**
	 * isSameOrAfter
	 *
	 * @param {string|Date|KkDate} date - date/datetime/time
	 * @returns {boolean|Error}
	 */
	isSameOrAfter(date) {
		return this.getTime() >= this._getTimestamp(date);
	}

	/**
	 * isSame
	 *
	 * @param {string|Date|KkDate} date - date/datetime/time
	 * @returns {boolean|Error}
	 */
	isSame(date) {
		return this.getTime() === this._getTimestamp(date);
	}

	/**
	 * isBetween
	 *
	 * @param {string|Date|KkDate} start - start date/datetime/time
	 * @param {string|Date|KkDate} end - end date/datetime/time
	 * @param {'milliseconds'|'seconds'|'minutes'|'hours'|'days'|'weeks'|'months'|'quarters'|'years'} [unit='milliseconds']
	 * @returns {boolean|Error}
	 */
	isBetween(start, end, unit = 'milliseconds') {
		isInvalid(this.date);
		const starts = isKkDate(start) ? start.getTime() : new KkDate(start).getTime();
		const ends = isKkDate(end) ? end.getTime() : new KkDate(end).getTime();
		const date_time = this.date.getTime();

		if (unit === 'milliseconds') {
			return date_time >= starts && date_time <= ends;
		}

		if (typeof unit !== 'string' || typeof timeInMilliseconds[unit] !== 'number') {
			throw invalidUnit('isBetween', unit);
		}

		// Calendar periods in this instance's timezone (moment's isBetween with a unit and '[]'): the
		// period containing this date must lie between the periods containing start and end.
		const timezone = effectiveTimezone(this);
		const weekStartDay = effectiveWeekStartDay(this);
		const period = startOfPeriod(date_time, unit, timezone, weekStartDay);
		return period >= startOfPeriod(starts, unit, timezone, weekStartDay) && period <= startOfPeriod(ends, unit, timezone, weekStartDay);
	}

	/**
	 * returns string of date
	 *
	 * @returns {string|Error}
	 */
	toString() {
		isInvalid(this.date);
		return this.date.toString();
	}

	/**
	 * The toDateString() method of Date instances returns a string representing the date portion of this date interpreted in the local timezone.
	 * https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/toDateString
	 * @returns {string|Error}
	 */
	toDateString() {
		isInvalid(this.date);
		return this.date.toDateString();
	}

	/**
	 * The toISOString() method of Date instances returns a string representing this date in the date time string format, a simplified format based on ISO 8601, which is always 24 or 27 characters long (YYYY-MM-DDTHH:mm:ss.sssZ or ±YYYYYY-MM-DDTHH:mm:ss.sssZ, respectively). The timezone is always UTC, as denoted by the suffix Z.
	 * https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/toISOString
	 *
	 * @returns {string|Error}
	 */
	toISOString() {
		isInvalid(this.date);
		return this.date.toISOString();
	}

	/**
	 * The toJSON() method of Date instances returns a string representing this date in the same ISO format as toISOString().
	 * https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/toJSON
	 *
	 * @returns {Object|Error}
	 */
	toJSON() {
		isInvalid(this.date);
		return this.date.toJSON();
	}

	/**
	 * The toUTCString() method of Date instances returns a string representing this date in the RFC 7231 format, with negative years allowed. The timezone is always UTC. toGMTString() is an alias of this method.
	 * https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/toUTCString
	 *
	 * @returns {string|Error}
	 */
	toUTCString() {
		isInvalid(this.date);
		return this.date.toUTCString();
	}

	/**
	 * The locale and options parameters customize the behavior of the function and let applications specify the language whose formatting conventions should be used.
	 * https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/toLocaleDateString
	 *
	 * @param {string|string[]|Intl.Locale} [locales] - without it, the language of the instance or else the global one
	 * @param {Intl.DateTimeFormatOptions} [options] - can also be the only argument
	 * @returns {string|Error}
	 */
	toLocaleDateString(locales, options) {
		isInvalid(this.date);
		return localeText(this, 'toLocaleDateString', locales, options);
	}

	/**
	 * The toLocaleString() method of Date instances returns a string with a language-sensitive representation of this date in the local timezone. In implementations with Intl.DateTimeFormat API support, this method simply calls Intl.DateTimeFormat.
	 * https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/toLocaleString
	 *
	 * @param {string|string[]|Intl.Locale} [locales] - without it, the language of the instance or else the global one
	 * @param {Intl.DateTimeFormatOptions} [options] - can also be the only argument
	 * @returns {string|Error}
	 */
	toLocaleString(locales, options) {
		isInvalid(this.date);
		return localeText(this, 'toLocaleString', locales, options);
	}

	/**
	 * The toLocaleTimeString() method of Date instances returns a string with a language-sensitive representation of the time portion of this date in the local timezone. In implementations with Intl.DateTimeFormat API support, this method simply calls Intl.DateTimeFormat.
	 * https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/toLocaleTimeString
	 *
	 * @param {string|string[]|Intl.Locale} [locales] - without it, the language of the instance or else the global one
	 * @param {Intl.DateTimeFormatOptions} [options] - can also be the only argument
	 * @returns {string|Error}
	 */
	toLocaleTimeString(locales, options) {
		isInvalid(this.date);
		return localeText(this, 'toLocaleTimeString', locales, options);
	}

	/**
	 * The toTimeString() method of Date instances returns a string representing the time portion of this date interpreted in the local timezone.
	 * https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/toTimeString
	 *
	 * @returns {string|Error}
	 */
	toTimeString() {
		isInvalid(this.date);
		return this.date.toTimeString();
	}

	/**
	 * The valueOf() method of Date instances returns the number of milliseconds for this date since the epoch, which is defined as the midnight at the beginning of January 1, 1970, UTC.
	 * https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/valueOf
	 *
	 * @returns {number|Error}
	 */
	valueOf() {
		isInvalid(this.date);
		return this.date.valueOf();
	}

	/**
	 * valueOfLocal() locale value of giving
	 *
	 * @param {boolean} [check_error=true]
	 * @returns {number}
	 */
	valueOfLocal(check_error = true) {
		if (check_error) {
			isInvalid(this.date);
		}
		// Legacy semantics, valueOf() + (system offset - global offset): the instant whose
		// global-timezone wall clock reads what the system clock reads at this instant. Both offsets
		// are resolved at this date (never at call time), so the result does not depend on when it
		// is called, and the global one at the target instant itself (DST-safe).
		const utc = this.date.getTime();
		followSystemTimezone();
		const global_timezone = global_config.timezone;
		if (!global_timezone || global_timezone === system.timezone || Number.isNaN(utc)) {
			return utc;
		}
		return wallClockToInstant(global_timezone, toWallClock(system.timezone, utc));
	}

	/**
	 * This is a pretty robust function for adding and subtracting time to an existing moment. To add time, specify the key of the time unit you want to add and the amount you want to add. Similarly, to subtract time, use the same key to subtract the amount of time.
	 *
	 * @param {number} amount
	 * @param {'milliseconds'|'seconds'|'minutes'|'hours'|'days'|'weeks'|'months'|'quarters'|'years'} type - The unit of time type
	 * @returns {KkDate}
	 */
	add(amount, type) {
		isInvalid(this.date);

		// Duration objects (kk_date.duration()) carry an exact length in milliseconds.
		if (typeof amount === 'object' && amount !== null && amount.$kk_date !== undefined) {
			const milliseconds = amount.$kk_date?.milliseconds;
			if (typeof milliseconds !== 'number' || !Number.isFinite(milliseconds)) {
				throw invalidAmount('add', amount);
			}
			return moveTo(this, new Date(this.date.getTime() + milliseconds));
		}
		if (typeof amount !== 'number' || !Number.isFinite(amount)) {
			throw invalidAmount('add', amount);
		}
		if (typeof type !== 'string' || typeof timeInMilliseconds[type] !== 'number') {
			throw invalidUnit('add', type);
		}
		if (amount === 0) {
			return this;
		}

		const elapsed = ELAPSED_UNIT_MS[type];
		if (elapsed !== undefined) {
			// Elapsed-time units are absolute durations, like moment: one hour is 3,600,000 ms even
			// across a DST transition, and fractional amounts are exact (1.5 hours = 90 minutes).
			return moveTo(this, new Date(this.date.getTime() + amount * elapsed));
		}

		// Calendar units move the wall clock in this instance's timezone; like moment, fractional
		// amounts are rounded (weeks first become days, quarters and years months).
		const timezone = effectiveTimezone(this);
		const days = type === 'days' || type === 'weeks' ? absRound(type === 'weeks' ? amount * 7 : amount) : 0;
		const months = days === 0 ? absRound(type === 'years' ? amount * 12 : type === 'quarters' ? amount * 3 : amount) : 0;
		if (days === 0 && months === 0) {
			// a fraction that rounds to nothing (add(0.4, 'days')) leaves the date alone, like add(0)
			return this;
		}
		if (isSystemZone(timezone) && this.date.getFullYear() >= 100) {
			// System zone: one local-time setter resolves the new wall clock like wallClockToInstant
			// (gap -> forward) without offset lookups; keepOriginalSide() handles a DST overlap.
			const original = this.date;
			const time = original.getTime();
			const local = new Date(time);
			if (days !== 0) {
				local.setDate(original.getDate() + days);
				return moveTo(this, keepOriginalSide(local, original, days * DAY_MS));
			}
			return moveTo(this, addMonthsLocal(original, months));
		}
		// (by arithmetic: next to the ends of the range of Date, the wall clock can lie beyond it)
		const time = this.date.getTime();
		const offset = offsetAt(timezone, time);
		// months, quarters and years share the end-of-month clamp (Feb 29 + 1 year = Feb 28, Jan 31 + 1 month = Feb 29)
		const wall = days !== 0 ? time + offset + days * DAY_MS : addMonthsToWall(time + offset, months);
		// a wall clock that occurs twice (DST overlap) keeps the side of the original instant
		return moveTo(this, new Date(wallClockToInstant(timezone, wall, offset)));
	}

	/**
	 * Calculates the difference between this date (start) and the given end date.
	 * @param {string|Date|KkDate|number} end
	 * @param {'milliseconds'|'seconds'|'minutes'|'hours'|'days'|'weeks'|'months'|'quarters'|'years'} type
	 * @param {boolean} [is_decimal=false]
	 * @returns {number}
	 */
	diff(end, type, is_decimal = false) {
		const value = diffValue(this, end, type);
		return is_decimal ? value : absFloor(value);
	}

	/**
	 * Returns an array of formatted date strings between this date (start) and the given end date,
	 * stepping by the given unit.
	 * @param {string|Date|KkDate|number} end
	 * @param {'milliseconds'|'seconds'|'minutes'|'hours'|'days'|'weeks'|'months'|'quarters'|'years'} type
	 * @param {string} [template='YYYY-MM-DD']
	 * @returns {string[]}
	 */
	diff_range(end, type, template = format_types['YYYY-MM-DD']) {
		const endKk = isKkDate(end) ? end : new KkDate(end);
		// (the list up to an instance somebody has broken would never end)
		isInvalid(endKk.date);
		if (type !== 'days' && type !== 'weeks' && type !== 'months' && type !== 'quarters' && type !== 'years') {
			// time units: this date + n units, up to the end instant
			const steps = absFloor(diffValue(this, endKk, type, 'diff_range'));
			const rangeDates = [formatter(this, template)];
			for (let index = 1; index <= steps; index++) {
				const step = new KkDate(this);
				step.temp_config = this.temp_config;
				step.add(index, type);
				rangeDates.push(formatter(step, template));
			}
			return rangeDates;
		}
		// Calendar units: the n-th entry is on this date + n units (month ends clamp like add(): Jan 31 ->
		// Feb 29 -> Mar 31) at this date's time of day, for every such date up to end's date in this
		// instance's timezone, so the time of day does not drop the last date (10:00 -> 09:00 two days
		// later lists three dates).
		const timezone = effectiveTimezone(this);
		const startWall = wallClockOf(timezone, this.date);
		const startDay = Math.floor(startWall / DAY_MS);
		const timeOfDay = startWall - startDay * DAY_MS;
		const lastDay = Math.floor(wallClockOf(timezone, endKk.date) / DAY_MS);
		const startDate = civilFromDays(startDay);
		const year = startDate >> 9;
		const month = ((startDate >> 5) & 15) - 1;
		const dayOfMonth = startDate & 31;
		const monthsPerStep = type === 'years' ? 12 : type === 'quarters' ? 3 : 1;
		// a fixed UTC offset never moves a wall clock to another date: no check needed
		const fixedOffset = isUtcZone(timezone);
		const system = isSystemZone(timezone);
		const rangeDates = [formatter(this, template)];
		for (let index = 1; ; index++) {
			let day;
			if (type === 'days') {
				day = startDay + index;
			} else if (type === 'weeks') {
				day = startDay + 7 * index;
			} else {
				const months = month + monthsPerStep * index;
				const targetYear = year + Math.floor(months / 12);
				const targetMonth = months % 12;
				day = daysFromCivil(targetYear, targetMonth, Math.min(dayOfMonth, daysInMonth(targetYear, targetMonth)));
			}
			if (day > lastDay) {
				break;
			}
			const step = new KkDate(this);
			step.temp_config = this.temp_config;
			step.add(index, type);
			if (!fixedOffset) {
				const date = step.date;
				let moved;
				if (system) {
					// the local getters compute the fields the formatter reads next
					moved = daysFromCivil(date.getFullYear(), date.getMonth(), date.getDate()) !== day;
				} else {
					// add() resolved this wall clock with the offsets a day either side of it (cached): when
					// they agree no offset change is near, so the wall clock and its date were kept
					const wallMs = day * DAY_MS + timeOfDay;
					const probe = wallMs - (((wallMs % HOUR_MS) + HOUR_MS) % HOUR_MS);
					moved =
						offsetAt(timezone, probe - DAY_MS) !== offsetAt(timezone, probe + DAY_MS) &&
						Math.floor(toWallClock(timezone, date.getTime()) / DAY_MS) !== day;
				}
				if (moved) {
					// The time of day does not exist on that date and add() moved it forward by the DST gap
					// into the next date (America/Nuuk skips 23:00-24:00 on 2024-03-30): read it with the
					// offset after the gap instead, which moves it back by the gap and keeps the date.
					const time = date.getTime();
					const earlier = new Date(day * DAY_MS + timeOfDay - (wallClockOf(timezone, date) - time));
					if (Math.floor(wallClockOf(timezone, earlier) / DAY_MS) === day) {
						step.date = earlier;
					} else if (type === 'days') {
						// the date itself does not exist in this timezone (Pacific/Apia skipped 2011-12-30)
						continue;
					}
					// otherwise a week/month/quarter/year keeps add()'s next existing date
				}
			}
			rangeDates.push(formatter(step, template));
		}
		return rangeDates;
	}

	/**
	 * set method of Date instances changes
	 *
	 * @param {'milliseconds'|'seconds'|'minutes'|'hours'|'days'|'months'|'quarters'|'years'} type - The unit of time type
	 * @param {number|string} value - its integer part counts; a text has to be a number ('5')
	 * @returns {KkDate}
	 */
	set(type, value) {
		isInvalid(this.date);
		if (typeof value !== 'number') {
			// the setters of Date would take null, '', true and [] for numbers; NaN ends as 'Invalid Date' in moveTo()
			value = numberInText(value);
		}
		// The wall clock in this instance's timezone is edited, then resolved back to an instant at
		// the new date's own offset (a DST change between the two dates keeps the wall-clock time).
		const timezone = effectiveTimezone(this);
		if (isSystemZone(timezone) && this.date.getFullYear() >= 100) {
			// System zone: a single local-time setter (one resolution, like wallClockToInstant);
			// keepOriginalSide() handles a DST overlap. The setters take the integer part of the value.
			// the original's local fields are already computed (getFullYear above): read them from it
			const original = this.date;
			const time = original.getTime();
			const local = new Date(time);
			let wallDelta;
			switch (type) {
				case 'milliseconds':
					wallDelta = Math.trunc(value) - original.getMilliseconds();
					local.setMilliseconds(value);
					break;
				case 'seconds':
					wallDelta = (Math.trunc(value) - original.getSeconds()) * 1000;
					local.setSeconds(value);
					break;
				case 'minutes':
					wallDelta = (Math.trunc(value) - original.getMinutes()) * 60000;
					local.setMinutes(value);
					break;
				case 'hours':
					wallDelta = (Math.trunc(value) - original.getHours()) * HOUR_MS;
					local.setHours(value);
					break;
				case 'days':
					wallDelta = (Math.trunc(value) - original.getDate()) * DAY_MS;
					local.setDate(value);
					break;
				case 'months':
				case 'quarters':
				case 'years': {
					// integer parts like the native setters (and the generic path): -0.5 is month 0
					const year = original.getFullYear();
					const month = original.getMonth();
					const day = original.getDate();
					let target = month;
					if (type === 'months') {
						target = Math.trunc(value);
					} else if (type === 'quarters') {
						target = monthInQuarter(value, month);
					} else {
						target += (Math.trunc(value) - year) * 12;
					}
					// normalized target month (12 -> January of the next year), day clamped like moment
					const targetYear = year + Math.floor(target / 12);
					const targetMonth = ((target % 12) + 12) % 12;
					const targetDay = Math.min(day, daysInMonth(targetYear, targetMonth));
					local.setFullYear(targetYear, targetMonth, targetDay);
					wallDelta = (daysFromCivil(targetYear, targetMonth, targetDay) - daysFromCivil(year, month, day)) * DAY_MS;
					break;
				}
				default:
					throw invalidUnit('set', type);
			}
			return moveTo(this, keepOriginalSide(local, original, wallDelta));
		}
		const time = this.date.getTime();
		const offset = offsetAt(timezone, time);
		// Next to the ends of the range of Date the wall clock can lie beyond it: there it is edited 400 years nearer,
		// which is a cycle of the calendar.
		const cycle = Math.abs(time) > MAX_DATE_MS - 146097 * DAY_MS ? Math.sign(time) : 0;
		const wall = new Date(time + offset - cycle * 146097 * DAY_MS);
		switch (type) {
			case 'milliseconds':
				wall.setUTCMilliseconds(value);
				break;
			case 'seconds':
				wall.setUTCSeconds(value);
				break;
			case 'minutes':
				wall.setUTCMinutes(value);
				break;
			case 'hours':
				wall.setUTCHours(value);
				break;
			case 'days':
				wall.setUTCDate(value);
				break;
			case 'months':
				setYearMonthClamped(wall, wall.getUTCFullYear(), value);
				break;
			case 'quarters':
				setYearMonthClamped(wall, wall.getUTCFullYear(), monthInQuarter(value, wall.getUTCMonth()));
				break;
			case 'years':
				setYearMonthClamped(wall, Math.trunc(value) - cycle * 400, wall.getUTCMonth());
				break;
			default:
				throw invalidUnit('set', type);
		}
		// a wall clock that occurs twice (DST overlap) keeps the side of the original instant
		return moveTo(this, new Date(wallClockToInstant(timezone, wall.getTime() + cycle * 146097 * DAY_MS, offset)));
	}

	/**
	 * get method of Date instances
	 *
	 * @param {'milliseconds'|'seconds'|'minutes'|'hours'|'days'|'months'|'quarters'|'years'} type - The unit of time type
	 * @returns {number}
	 */
	get(type) {
		isInvalid(this.date);
		// (by arithmetic, like in add())
		const wall = toWallClock(effectiveTimezone(this), this.date.getTime());
		const day = Math.floor(wall / DAY_MS);
		const timeOfDay = wall - day * DAY_MS;
		switch (type) {
			case 'milliseconds':
				return timeOfDay % 1000;
			case 'seconds':
				return Math.floor(timeOfDay / 1000) % 60;
			case 'minutes':
				return Math.floor(timeOfDay / 60000) % 60;
			case 'hours':
				return Math.floor(timeOfDay / HOUR_MS);
			case 'days':
				return civilFromDays(day) & 31;
			case 'months':
				return ((civilFromDays(day) >> 5) & 15) - 1;
			case 'quarters':
				return Math.floor((((civilFromDays(day) >> 5) & 15) - 1) / 3) + 1;
			case 'years':
				return civilFromDays(day) >> 9;
			default:
				throw invalidUnit('get', type);
		}
	}

	/**
	 * Formats the date according to the given template.
	 * Templates are compiled dynamically, so any combination of the supported tokens works,
	 * with [bracketed] literal text. Full moment/dayjs display-token vocabulary:
	 * year YYYY YY, month MMMM MMM MM Mo M, quarter Q Qo, day DD Do D,
	 * day of year DDDD DDDo DDD, weekday dddd ddd dd do d e E,
	 * week of year ww wo w + week-year gggg gg (weekStartDay-based, week 1 contains Jan 1),
	 * ISO week WW Wo W + ISO week-year GGGG GG, hour HH H hh h kk k,
	 * minute mm m, second ss s, fractional seconds S..SSSSSSSSS, meridiem A a,
	 * timezone Z ZZ z zz zzz and unix X x.
	 * A template with no recognizable token throws `Error('template is not right')`.
	 * Returns a `number` for the whole templates `'X'` (Unix seconds) and `'x'` (Unix
	 * milliseconds); inside larger templates X/x render as digit strings.
	 * Passing `null` or calling with no argument returns ISO 8601 with timezone offset (e.g. "2024-01-15T10:30:00+03:00"), which the constructor reads.
	 *
	 * @param {string|null} [template] - Format template, e.g. 'YYYY-MM-DD', '[Week] w [of] gggg', 'DD.MM.YYYY HH:mm Z'
	 * @returns {string|number}
	 */
	format(template) {
		return formatter(this, template);
	}

	/**
	 * @description kk-date config for in call
	 * @param {object} options
	 * @param {string} options.locale BCP 47 language tag
	 * @param {string} options.timezone timezone
	 * @param {0|1|2|3|4|5|6} options.weekStartDay - The day of the week to start from (0 = Sunday, 1 = Monday ...)
	 * @returns {Error|KkDate}
	 */
	config(options = {}) {
		// Validate every option before touching the instance, so a failing call changes nothing.
		checkSettings(options, isInstanceSetting);
		const { timezone, locale, weekStartDay } = options;
		if (isGiven(timezone)) {
			checkTimezone(timezone);
		}
		const has_week_start = hasWeekStartDay(weekStartDay);
		if (isGiven(locale)) {
			try {
				checkLocale(locale);
			} catch {
				throw new Error('locale not valid for BCP 47, config error !');
			}
		}
		const own = this.temp_config;
		this.temp_config = settingsOf(timezone || own.timezone, locale || own.locale, has_week_start ? weekStartDay : own.weekStartDay);
		return this;
	}

	/**
	 * returns boolean about invalid date or not
	 * if invalid will be turn false
	 *
	 * @returns {boolean}
	 */
	isValid() {
		// Direct boolean equivalent of isInvalid(this.date) without the throw/catch round-trip,
		// so the invalid path allocates no Error object.
		return !!this.date && !Number.isNaN(this.date.valueOf());
	}

	/**
	 * returns native Date Object
	 *
	 * @returns {Date|Error}
	 */
	getDate() {
		isInvalid(this.date);
		return this.date;
	}

	/**
	 * An independent instance with the same date and settings (timezone, locale, week start).
	 *
	 * @returns {KkDate}
	 */
	clone() {
		const copy = new this.constructor(this);
		copy.detected_format = this.detected_format;
		if (this.temp_config !== EMPTY_TEMP_CONFIG) {
			const { timezone, locale, weekStartDay } = this.temp_config;
			copy.temp_config = settingsOf(timezone, locale, weekStartDay);
		}
		return copy;
	}

	/**
	 * The date as a Temporal.Instant, in engines that have Temporal (Node.js 26, Chrome 144, Firefox 139).
	 *
	 * @returns {Temporal.Instant}
	 */
	toTemporalInstant() {
		const Temporal = globalThis.Temporal;
		if (Temporal === undefined) {
			throw new Error('toTemporalInstant() requires Temporal, which is not available in this environment.');
		}
		return Temporal.Instant.fromEpochMilliseconds(this.getTime());
	}

	/**
	 * @description It divides the date string into parts and returns an object.
	 * @param {number} time - Duration in seconds, a whole number (also zero or negative)
	 * @returns {{years: number, months: number, weeks: number, days: number, hours: number, minutes: number, seconds: number}}
	 */
	duration(time) {
		return duration(time, 'seconds');
	}

	/**
	 * Convert to timezone
	 * @param {string} timezone
	 * @returns
	 */
	tz(timezone) {
		checkTimezone(timezone);
		this.temp_config = settingsOf(timezone, this.temp_config.locale, this.temp_config.weekStartDay);
		return this;
	}

	/**
	 * @description Get timezone information including DST status
	 * @param {string} timezone - IANA timezone identifier (optional, uses current timezone if not provided)
	 * @returns {object} - Timezone information
	 */
	getTimezoneInfo(timezone = null) {
		followSystemTimezone();
		return getTimezoneInfo(timezone || effectiveTimezone(this), this.date);
	}

	/**
	 * @description Check if current date is in DST
	 * @param {string} timezone - IANA timezone identifier (optional, uses current timezone if not provided)
	 * @returns {boolean} - True if DST is active
	 */
	isDST(timezone = null) {
		followSystemTimezone();
		return isDST(timezone || effectiveTimezone(this), this.date);
	}

	/**
	 * @description Get timezone abbreviation
	 * @param {string} timezone - IANA timezone identifier (optional, uses current timezone if not provided)
	 * @returns {string} - Timezone abbreviation
	 */
	getTimezoneAbbreviation(timezone = null) {
		return getTimezoneAbbreviation(timezone || effectiveTimezone(this), this.date);
	}

	/**
	 * @description Returns startOf date of the unit of time.
	 * @param {'years'|'quarters'|'months'|'weeks'|'days'|'hours'|'minutes'|'seconds'|'milliseconds'} unit
	 * @returns {KkDate}
	 */
	startOf(unit) {
		isInvalid(this.date);
		return moveTo(this, new Date(startOfPeriod(this.date.getTime(), unit, effectiveTimezone(this), effectiveWeekStartDay(this))));
	}

	/**
	 * @description returns endOf date of the unit of time.
	 * @param {'years'|'quarters'|'months'|'weeks'|'days'|'hours'|'minutes'|'seconds'|'milliseconds'} unit
	 * @returns {KkDate}
	 */
	endOf(unit) {
		isInvalid(this.date);
		return moveTo(this, new Date(endOfPeriod(this.date.getTime(), unit, effectiveTimezone(this), effectiveWeekStartDay(this))));
	}

	/**
	 * @description Returns the relative time from now. A word such as "yesterday" or "next month" is only used
	 * when it is true in the calendar of the instance's timezone, otherwise the text counts: "1 day ago".
	 * @returns {string|Error} - "5 minutes ago"
	 */
	fromNow() {
		isInvalid(this.date);

		const formatter = relativeFormatter(resolveLocale(this.temp_config.locale));
		if (formatter === null) {
			throw new Error('fromNow() requires Intl.RelativeTimeFormat which is not available in this environment.');
		}

		// Like moment, every unit is rounded from the whole duration (no cascaded rounding, which
		// turned 90 seconds into "1 minute"), symmetrically for past and future, and months come
		// from the calendar. Thresholds are moment's: 45 s, 45 min, 22 h, 26 d, 11 months.
		const thisMs = this.date.getTime();
		const nowMs = Date.now();
		const diffMs = thisMs - nowMs;
		const sign = diffMs < 0 ? -1 : 1;
		const abs = Math.abs(diffMs);
		const seconds = Math.round(abs / 1000);
		const minutes = Math.round(abs / 60000);
		const hours = Math.round(abs / 3600000);
		const days = Math.round(abs / 86400000);

		let value;
		let unit; // ! READ: unit must be validate for .format !
		if (seconds < 45) {
			value = seconds;
			unit = 'second';
		} else if (minutes < 45) {
			value = Math.max(minutes, 1);
			unit = 'minute';
		} else if (hours < 22) {
			value = Math.max(hours, 1);
			unit = 'hour';
		} else if (days < 26) {
			value = Math.max(days, 1);
			unit = 'day';
		} else {
			const months = durationMonths(nowMs, thisMs, effectiveTimezone(this));
			if (Math.round(months) < 11) {
				value = Math.max(Math.round(months), 1);
				unit = 'month';
			} else {
				value = Math.max(Math.round(months / 12), 1);
				unit = 'year';
			}
		}

		value = value === 0 ? 0 : sign * value;

		// The amount is time that has passed, but the words Intl has for some amounts (which ones depends on the
		// language) name a day, a month or a year of the calendar: 35 hours ago can be the day before yesterday,
		// and 28 days ago the same month. The units below a day have no word, except for 0 seconds ("now").
		const isTrue = hours < 22 || calendarDistance(nowMs, thisMs, unit, effectiveTimezone(this)) === value;
		return relativeText(formatter, value, unit, isTrue);
	}
}

/**
 * How many days, months or years of the calendar the date of an instant is after the one of another, whatever the
 * time of day: from 31 December 23:59 to 1 January 00:00 it is one of each.
 *
 * @param {number} fromMs
 * @param {number} toMs
 * @param {'day'|'month'|'year'} unit
 * @param {string|undefined} timezone
 * @returns {number} negative when it is before
 */
function calendarDistance(fromMs, toMs, unit, timezone) {
	const fromDay = Math.floor(toWallClock(timezone, fromMs) / DAY_MS);
	const toDay = Math.floor(toWallClock(timezone, toMs) / DAY_MS);
	if (unit === 'day') {
		return toDay - fromDay;
	}
	const from = civilFromDays(fromDay);
	const to = civilFromDays(toDay);
	const years = (to >> 9) - (from >> 9);
	return unit === 'year' ? years : years * 12 + ((to >> 5) & 15) - ((from >> 5) & 15);
}

/**
 * isKkDate
 *
 * @param {KkDate} value
 * @returns {boolean}
 */
function isKkDate(value) {
	try {
		return value instanceof KkDate;
	} catch {
		// a Proxy that has been revoked
		return false;
	}
}

/**
 * The first argument of the constructor. An instant (another instance, a Date, a date of another library) is
 * given to the instance as it is.
 *
 * @param {KkDate} kk
 * @param {*} value
 * @returns {string|number|number[]|null} null for an instant, else what has to be parsed (see readObject)
 */
function readInput(kk, value) {
	if (typeof value === 'string' || typeof value === 'number') {
		return value;
	}
	if (isKkDate(value)) {
		kk.date = new Date(value.getTime());
		kk.detected_format = 'kkDate';
		return null;
	}
	return readObject(kk, value);
}

/**
 * Difference from `start` to `end` in `type` units (positive when end is later). Seconds, minutes
 * and hours are elapsed time; days and weeks compare wall clocks in the start's timezone (a 23- or
 * 25-hour DST day still counts as one day, like moment); months, quarters and years are calendar-aware.
 *
 * @param {KkDate} start
 * @param {string|Date|KkDate|number} end
 * @param {'milliseconds'|'seconds'|'minutes'|'hours'|'days'|'weeks'|'months'|'quarters'|'years'} type
 * @param {string} [method] - that was called, for the message of an unknown unit
 * @returns {number} fractional value
 */
function diffValue(start, end, type, method = 'diff') {
	const startMs = start.getTime();
	const endKk = isKkDate(end) ? end : new KkDate(end);
	const endMs = endKk.getTime();
	switch (type) {
		case 'milliseconds':
			return endMs - startMs;
		case 'seconds':
			return (endMs - startMs) / 1000;
		case 'minutes':
			return (endMs - startMs) / 1000 / 60;
		case 'hours':
			return (endMs - startMs) / 1000 / 3600;
		case 'days':
		case 'weeks': {
			const timezone = effectiveTimezone(start);
			const days = (wallClockOf(timezone, endKk.date) - wallClockOf(timezone, start.date)) / 1000 / 86400;
			return type === 'weeks' ? days / 7 : days;
		}
		case 'months':
			return monthDiff(start.date, endKk.date, effectiveTimezone(start));
		case 'quarters':
			return monthDiff(start.date, endKk.date, effectiveTimezone(start)) / 3;
		case 'years':
			return monthDiff(start.date, endKk.date, effectiveTimezone(start)) / 12;
		default:
			throw invalidUnit(method, type);
	}
}

/**
 * Throws the error of Intl for a locale it rejects.
 *
 * @param {string|Intl.Locale} locale
 */
function checkLocale(locale) {
	// (Intl.DateTimeFormat takes 0 and false for no locale: only Intl.Locale rejects them, which Hermes does not have.
	// The error of Intl.Locale for '' says nothing about a locale.)
	if (locale === '' || (typeof locale !== 'string' && typeof locale !== 'object')) {
		throw new RangeError('Incorrect locale information provided');
	}
	relativeFormatter(locale);
}

/**
 * @description It configures the global config.
 * @param {Object} options
 * @param {string} options.locale
 * @param {string} options.timezone
 * @param {0|1|2|3|4|5|6} options.weekStartDay - The day of the week to start from (0 = Sunday, 1 = Monday ...)
 * @param {boolean} options.strict - see the constructor's options
 * @param {'compatible'|'earlier'|'later'|'reject'} options.disambiguation - see the constructor's options
 * @returns {boolean}
 */
function config(options = {}) {
	// Validate every option before applying any: a call that throws (e.g. a valid locale with an
	// invalid timezone) must leave the global configuration — and every cached format — untouched.
	checkSettings(options, isGlobalSetting);
	const { timezone, locale, weekStartDay, strict, disambiguation } = options;
	if (isGiven(locale)) {
		checkLocale(locale); // throws for a tag Intl rejects
	}
	const has_week_start = hasWeekStartDay(weekStartDay);
	checkParseOptions(strict, disambiguation);
	if (isGiven(timezone) && global_config.timezone !== timezone) {
		checkTimezone(timezone);
	}

	if (locale) {
		global_config.locale = locale;
		global_config.language = null;
		global_config.localeConfigured = true;
	}
	if (has_week_start) {
		global_config.weekStartDay = weekStartDay;
	}
	global_config.strict = strict ?? global_config.strict;
	global_config.disambiguation = disambiguation ?? global_config.disambiguation;
	if (isGiven(timezone)) {
		setGlobalTimezone(timezone);
	}
	if (locale || timezone || has_week_start) {
		// What format() has found for settings without a timezone, a locale or a week start of their own
		// stands for the old global ones.
		invalidateFormatSignatures();
	}
	return true;
}

/**
 * @param {string} timezone - valid; from now on the global one, whatever becomes of that of the system
 */
function setGlobalTimezone(timezone) {
	global_config.timezone = timezone;
	global_config.timezoneConfigured = true;
	updateTimezoneShift();
}

/**
 * Turns the cache of parsed texts on or off, and sets its time to live. A setting that is not given (or null) stays
 * as it is. Without any argument it turns the cache off.
 *
 * @param {object} [options]
 * @param {boolean|null} [options.status]
 * @param {number|null} [options.defaultTtl] - whole seconds, at least 1 (Infinity: entries never expire)
 * @returns {boolean}
 * @throws {Error} when a setting is wrong; nothing changes then
 */
function caching(options = { status: false }) {
	const { status, defaultTtl } = readCachingOptions(options);
	if (status === true) {
		nopeRedis.SERVICE_START();
		cachingEnabled = true;
	} else if (status === false) {
		nopeRedis.SERVICE_KILL_SYNC();
		cachingEnabled = false;
	}
	nopeRedis.config({ defaultTtl });
	return true;
}

/**
 * The state of the cache of parsed texts.
 *
 * @returns {object}
 */
function caching_status() {
	return nopeRedis.stats({ showKeys: false, showTotal: true, showSize: true });
}

/**
 * The date argument of the static timezone functions: everything the constructor takes. All of them ask for it first, so
 * this is where they notice that the timezone of the system has changed.
 *
 * @param {Date|KkDate|string|number|undefined} date
 * @returns {Date|undefined} undefined (now) when it is not given
 */
function toDate(date) {
	followSystemTimezone();
	// (a comparison with undefined or NaN is false: no Date, or an invalid one)
	if (date === undefined || timeOfDate(date) >= -MAX_DATE_MS) {
		return date;
	}
	return (isKkDate(date) ? date : new KkDate(date)).getDate();
}

// kk date export default
module.exports = KkDate;

// another functions export
module.exports.config = config;
module.exports.immutable = createImmutable(KkDate);
module.exports.duration = duration;
module.exports.caching = caching;
module.exports.caching_status = caching_status;
module.exports.caching_flush = nopeRedis.flushAll;
module.exports.isValid = isValid;
module.exports.getTimezoneInfo = (timezone, date) => getTimezoneInfo(timezone, toDate(date));
module.exports.convertToTimezone = (date, targetTimezone, sourceTimezone) => convertToTimezone(toDate(date), targetTimezone, sourceTimezone);
module.exports.getAvailableTimezones = getAvailableTimezones;
module.exports.isDST = (timezone, date) => isDST(timezone, toDate(date));
module.exports.getTimezoneAbbreviation = (timezone, date) => getTimezoneAbbreviation(timezone, toDate(date));
module.exports.checkTimezone = checkTimezone;
module.exports.getTimezoneOffset = (timezone, date) => getTimezoneOffset(timezone, toDate(date));

// Global timezone configuration functions
module.exports.getTimezone = () => {
	followSystemTimezone();
	return global_config.timezone;
};
module.exports.setTimezone = (timezone) => {
	checkTimezone(timezone);
	setGlobalTimezone(timezone);
	// (see config())
	invalidateFormatSignatures();
};
module.exports.getUserTimezone = () => {
	followSystemTimezone();
	return global_config.userTimezone;
};
module.exports.prepare = prepare;

module.exports.setUserTimezone = (timezone) => {
	checkTimezone(timezone);
	global_config.userTimezone = timezone;
	global_config.userTimezoneConfigured = true;
};

prepareInBackground();
