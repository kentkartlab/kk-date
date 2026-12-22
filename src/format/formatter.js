// format(): renders compiled templates, with the result cache.

const { padZero } = require('../core/numbers');
const { isInvalid } = require('../core/instance');
const { getOrdinal, getDayOfWeek, getDayOfYear, getIsoWeekInfo, getLocaleWeekInfo } = require('../calendar/fields');
const { dateTimeFormat } = require('../locale/formatters');
const { getTimezoneOffset } = require('../timezone/offset');
const { getTimezoneAbbreviation, getTimezoneLongName } = require('../timezone/info');
const { converter } = require('./converter');
const { getCompiledTemplate } = require('./compile');
const { global_config, formatter_cache, format_part_types, format_derived_flags, systemTimezone } = require('../../constants');
const nopeRedis = require('../../nope-redis');

// Formatter result cache, two levels: outer key is the template (an interned
// literal, cheap to hash), inner key packs timestamp and config signature into
// one number — no per-call key string is built on the hot path.
// A config signature interns the resolved (timezone, locale, detected_format,
// weekStartDay) tuple to a small int, cached per instance and recomputed when
// the instance's temp_config or the global config changes (format_config_version).
let formatter_cache_count = 0;
let format_config_version = 0;
const format_sig_intern = new Map();

function formatSig(orj_this) {
	const timezone = orj_this.temp_config.timezone || global_config.timezone || 'none';
	const locale = orj_this.temp_config.locale || global_config.locale || 'none';
	// weekStartDay feeds the w/ww/wo/gg/gggg/e tokens — cached results must not
	// survive a week-start change. ?? so an instance override of 0 wins.
	const weekStartDay = orj_this.temp_config.weekStartDay ?? global_config.weekStartDay ?? 0;
	const key = `${timezone}_${locale}_${orj_this.detected_format || 'none'}_${weekStartDay}`;
	let sig = format_sig_intern.get(key);
	if (sig === undefined) {
		if (format_sig_intern.size >= 1024) {
			// Sig ids are baked into cached sub-keys and per-instance caches:
			// reset everything together so stale ids can never collide.
			format_sig_intern.clear();
			formatter_cache.clear();
			formatter_cache_count = 0;
			format_config_version++;
		}
		sig = format_sig_intern.size;
		format_sig_intern.set(key, sig);
	}
	orj_this._fmt_sig = sig;
	orj_this._fmt_sig_v = format_config_version;
	return sig;
}

/**
 * Makes every instance resolve its config signature again (see formatSig): after a change of the
 * global timezone, locale or week start, a cached one would still stand for the old settings.
 */
function invalidateFormatSignatures() {
	format_config_version++;
}

/**
 *
 * @param {Date} this.date
 * @param {string} template
 * @returns {string}
 */
function formatter(orj_this, template = null) {
	isInvalid(orj_this.date);

	const timestamp = orj_this.date.getTime();

	// Unix timestamp templates need only the timestamp — return before touching the cache.
	if (template === 'x') {
		// Unix timestamp in milliseconds - always UTC, no timezone conversion
		return timestamp;
	}
	if (template === 'X') {
		// Unix timestamp in seconds - always UTC, no timezone conversion
		return Math.floor(timestamp / 1000);
	}

	let sig = orj_this._fmt_sig;
	if (sig < 0 || orj_this._fmt_sig_v !== format_config_version) {
		sig = formatSig(orj_this);
	}
	// |timestamp| < 2^43 (±year ~2248) packs losslessly into ts*1024+sig; anything
	// beyond falls back to a string sub-key.
	const subKey = timestamp < 8796093022208 && timestamp > -8796093022208 ? timestamp * 1024 + sig : `${timestamp}_${sig}`;

	let byTemplate = formatter_cache.get(template);
	if (byTemplate !== undefined) {
		const cachedResult = byTemplate.get(subKey);
		if (cachedResult !== undefined) {
			return cachedResult;
		}
	}

	// Determine if this is a UTC date (ISO8601 format) or if timezone is explicitly UTC
	const timezone = orj_this.temp_config.timezone || global_config.timezone;
	const isUTC = orj_this.detected_format === 'ISO8601' || timezone === 'UTC';

	// Throws for templates without any token — before anything is cached, so failing templates
	// never leave (unbounded) empty entries behind.
	const result = _formatterCore(orj_this, template, isUTC);

	// Limit total cached results to prevent memory leaks
	if (formatter_cache_count > 10000) {
		formatter_cache.clear();
		formatter_cache_count = 0;
		byTemplate = undefined;
	}
	if (byTemplate === undefined) {
		byTemplate = new Map();
		formatter_cache.set(template, byTemplate);
	}
	// Store result in cache
	byTemplate.set(subKey, result);
	formatter_cache_count++;
	return result;
}

/**
 * UTC offset in minutes of the instance's target timezone at its instant
 * (temp_config over global_config; system offset when neither is set).
 *
 * @param {KkDate} orj_this
 * @returns {number}
 */
function getTargetOffsetMinutes(orj_this) {
	const targetTimezone = orj_this.temp_config.timezone || global_config.timezone;
	if (targetTimezone) {
		if (targetTimezone === 'UTC') {
			return 0;
		}
		return getTimezoneOffset(targetTimezone, orj_this.date) / 60000;
	}
	return -orj_this.date.getTimezoneOffset();
}

/**
 * A year below 1000 with four digits and the sign in front, like moment ('0050', '-0090').
 *
 * @param {number|string} year
 * @returns {string}
 */
function padYear(year) {
	const text = String(year);
	return text[0] === '-' ? `-${text.slice(1).padStart(4, '0')}` : text.padStart(4, '0');
}

/**
 * The last two digits of a year, with the sign of a negative year in front, like moment
 * (2024 -> '24', 5 -> '05', -90 -> '-90').
 *
 * @param {number|string} year
 * @returns {string}
 */
function twoDigitYear(year) {
	const short = year % 100;
	return short < 0 ? `-${padZero(-short)}` : padZero(short);
}

/**
 * Renders offset minutes as ±HH<separator>mm (Z → '+03:00', ZZ → '+0300').
 *
 * @param {number} offsetMinutes
 * @param {string} separator
 * @returns {string}
 */
function formatUtcOffset(offsetMinutes, separator) {
	const sign = offsetMinutes >= 0 ? '+' : '-';
	// Historical local-mean-time offsets have seconds (+01:55:52); like moment, Z/ZZ show the
	// whole minutes (+01:55).
	const absOffset = Math.floor(Math.abs(offsetMinutes));
	return `${sign}${padZero(Math.floor(absOffset / 60))}${separator}${padZero(absOffset % 60)}`;
}

function _formatterCore(orj_this, template, isUTC) {
	if (template === null) {
		// When template is null, always return YYYY-MM-DDTHH:mm:ss format with timezone offset
		const timezoneOffset = getTargetOffsetMinutes(orj_this);
		const result = converter(orj_this.date, ['day', 'month', 'year', 'hours', 'minutes', 'seconds'], {
			isUTC,
			detectedFormat: orj_this.detected_format,
			orj_this: orj_this,
		});
		return `${result.year >= 1000 ? result.year : padYear(result.year)}-${result.month}-${result.day}T${result.hours}:${result.minutes}:${result.seconds}${formatUtcOffset(timezoneOffset, ':')}`;
	}

	const compiled = getCompiledTemplate(template);
	const values = compiled.fields.length
		? converter(orj_this.date, compiled.fields, { isUTC, detectedFormat: orj_this.detected_format, orj_this: orj_this })
		: null;
	// Meridiem comes from the original 24h value, before the %12 conversion below.
	let meridiem = null;
	if (compiled.has12h) {
		meridiem = parseInt(values.hours, 10) >= 12 ? 'PM' : 'AM';
	}
	// Derived values (weekday, day of year, weeks, offset) are computed at most
	// once per call and only when the compiled template marked them as needed.
	// Every token behind YMD/DOW/DOY/*_WEEK registers year/month/day fields,
	// so values is never null when those bits are set.
	const needs = compiled.derived;
	let yearNum = 0;
	let monthNum = 0;
	let dayNum = 0;
	let dayOfWeek = 0;
	let dayOfYear = 0;
	let isoWeek = null;
	let localeWeek = null;
	let offsetMinutes = 0;
	if (needs !== 0) {
		if (needs & format_derived_flags.YMD) {
			yearNum = +values.year;
			monthNum = +values.month;
			dayNum = +values.day;
		}
		if (needs & format_derived_flags.DOW) {
			dayOfWeek = getDayOfWeek(yearNum, monthNum, dayNum);
		}
		if (needs & format_derived_flags.DOY) {
			dayOfYear = getDayOfYear(yearNum, monthNum, dayNum);
		}
		if (needs & format_derived_flags.ISO_WEEK) {
			isoWeek = getIsoWeekInfo(yearNum, monthNum, dayNum);
		}
		if (needs & format_derived_flags.LOCALE_WEEK) {
			localeWeek = getLocaleWeekInfo(yearNum, monthNum, dayNum, orj_this.temp_config.weekStartDay ?? global_config.weekStartDay);
		}
		if (needs & format_derived_flags.OFFSET) {
			offsetMinutes = getTargetOffsetMinutes(orj_this);
		}
	}
	const parts = compiled.parts;
	const parts_length = parts.length;
	let out = '';
	for (let i = 0; i < parts_length; i++) {
		const part = parts[i];
		switch (part.t) {
			case format_part_types.LITERAL:
				out += part.v;
				break;
			case format_part_types.YEAR:
				// a number on the native converter path, a string on the Intl paths
				out += values.year >= 1000 ? values.year : padYear(values.year);
				break;
			case format_part_types.MONTH:
				out += values.month;
				break;
			case format_part_types.DAY:
				out += values.day;
				break;
			case format_part_types.HOURS:
				out += values.hours;
				break;
			case format_part_types.MINUTES:
				out += values.minutes;
				break;
			case format_part_types.SECONDS:
				out += values.seconds;
				break;
			case format_part_types.MILLISECONDS:
				out += values.milliseconds;
				break;
			case format_part_types.NAME:
				out += formatNameToken(orj_this, part.v);
				break;
			case format_part_types.HOUR12: {
				let hours = parseInt(values.hours, 10) % 12;
				if (hours === 0) {
					hours = 12;
				}
				out += hours < 10 ? `0${hours}` : hours;
				break;
			}
			case format_part_types.DAY_UNPADDED: {
				const day = values.day;
				out += day[0] === '0' ? day.slice(1) : day;
				break;
			}
			case format_part_types.DAY_ORDINAL:
				out += getOrdinal(parseInt(values.day, 10));
				break;
			case format_part_types.MERIDIEM_UPPER:
				out += meridiem;
				break;
			case format_part_types.MERIDIEM_LOWER:
				out += meridiem === 'PM' ? 'pm' : 'am';
				break;
			case format_part_types.YEAR2:
				out += twoDigitYear(values.year);
				break;
			case format_part_types.MONTH_UNPADDED: {
				const month = values.month;
				out += month[0] === '0' ? month.slice(1) : month;
				break;
			}
			case format_part_types.MONTH_ORDINAL:
				out += getOrdinal(parseInt(values.month, 10));
				break;
			case format_part_types.QUARTER:
				out += Math.ceil(parseInt(values.month, 10) / 3);
				break;
			case format_part_types.QUARTER_ORDINAL:
				out += getOrdinal(Math.ceil(parseInt(values.month, 10) / 3));
				break;
			case format_part_types.DAY_OF_YEAR:
				out += dayOfYear;
				break;
			case format_part_types.DAY_OF_YEAR_ORDINAL:
				out += getOrdinal(dayOfYear);
				break;
			case format_part_types.DAY_OF_YEAR_PADDED:
				out += dayOfYear < 100 ? (dayOfYear < 10 ? `00${dayOfYear}` : `0${dayOfYear}`) : dayOfYear;
				break;
			case format_part_types.WEEKDAY:
				out += dayOfWeek;
				break;
			case format_part_types.WEEKDAY_ORDINAL:
				out += getOrdinal(dayOfWeek);
				break;
			case format_part_types.WEEKDAY_LOCALE:
				out += (dayOfWeek - (orj_this.temp_config.weekStartDay ?? global_config.weekStartDay) + 7) % 7;
				break;
			case format_part_types.WEEKDAY_ISO:
				out += dayOfWeek === 0 ? 7 : dayOfWeek;
				break;
			case format_part_types.WEEK:
				out += localeWeek.week;
				break;
			case format_part_types.WEEK_ORDINAL:
				out += getOrdinal(localeWeek.week);
				break;
			case format_part_types.WEEK_PADDED:
				out += localeWeek.week < 10 ? `0${localeWeek.week}` : localeWeek.week;
				break;
			case format_part_types.WEEK_YEAR2:
				out += twoDigitYear(localeWeek.year);
				break;
			case format_part_types.WEEK_YEAR:
				out += localeWeek.year >= 1000 ? localeWeek.year : padYear(localeWeek.year);
				break;
			case format_part_types.ISO_WEEK:
				out += isoWeek.week;
				break;
			case format_part_types.ISO_WEEK_ORDINAL:
				out += getOrdinal(isoWeek.week);
				break;
			case format_part_types.ISO_WEEK_PADDED:
				out += isoWeek.week < 10 ? `0${isoWeek.week}` : isoWeek.week;
				break;
			case format_part_types.ISO_WEEK_YEAR2:
				out += twoDigitYear(isoWeek.year);
				break;
			case format_part_types.ISO_WEEK_YEAR:
				out += isoWeek.year >= 1000 ? isoWeek.year : padYear(isoWeek.year);
				break;
			case format_part_types.HOURS_UNPADDED: {
				const hours = values.hours;
				out += hours[0] === '0' ? hours.slice(1) : hours;
				break;
			}
			case format_part_types.HOUR12_UNPADDED: {
				let hours = parseInt(values.hours, 10) % 12;
				if (hours === 0) {
					hours = 12;
				}
				out += hours;
				break;
			}
			case format_part_types.HOUR24: {
				// 1-24 clock: midnight renders as 24.
				const hours = parseInt(values.hours, 10);
				out += hours === 0 ? 24 : hours;
				break;
			}
			case format_part_types.HOUR24_PADDED: {
				const hours = parseInt(values.hours, 10);
				out += hours === 0 ? '24' : hours < 10 ? `0${hours}` : hours;
				break;
			}
			case format_part_types.MINUTES_UNPADDED: {
				const minutes = values.minutes;
				out += minutes[0] === '0' ? minutes.slice(1) : minutes;
				break;
			}
			case format_part_types.SECONDS_UNPADDED: {
				const seconds = values.seconds;
				out += seconds[0] === '0' ? seconds.slice(1) : seconds;
				break;
			}
			case format_part_types.MS_FRACTION: {
				// milliseconds is always a 3-char padded string: S/SS truncate,
				// SSSS..SSSSSSSSS right-pad with zeros (moment semantics).
				const digits = part.v.length;
				out += digits < 3 ? values.milliseconds.slice(0, digits) : values.milliseconds.padEnd(digits, '0');
				break;
			}
			case format_part_types.OFFSET_COLON:
				out += formatUtcOffset(offsetMinutes, ':');
				break;
			case format_part_types.OFFSET_BASIC:
				out += formatUtcOffset(offsetMinutes, '');
				break;
			case format_part_types.TZ_ABBR:
				out += getTimezoneAbbreviation(orj_this.temp_config.timezone || global_config.timezone || systemTimezone, orj_this.date);
				break;
			case format_part_types.TZ_LONG:
				out += getTimezoneLongName(
					orj_this.temp_config.timezone || global_config.timezone || systemTimezone,
					orj_this.date,
					orj_this.temp_config.locale || global_config.locale,
				);
				break;
			case format_part_types.UNIX_SECONDS:
				out += Math.floor(orj_this.date.getTime() / 1000);
				break;
			case format_part_types.UNIX_MS:
				out += orj_this.date.getTime();
				break;
		}
	}
	if (compiled.appendMeridiem) {
		out += ` ${meridiem}`;
	}
	return out;
}

/**
 * Formats a locale-aware name token (dddd/ddd/dd/MMMM/MMM) for the date,
 * memoized in nope-redis per token, locale/timezone formatter and timestamp.
 * dd is the short weekday name sliced to its first two characters (the
 * closest Intl equivalent of moment's "min" weekday names).
 *
 * @param {KkDate} orj_this
 * @param {string} token
 * @returns {string}
 */
function formatNameToken(orj_this, token) {
	const formatter = dateTimeFormat(orj_this, token);
	const cache_key = `${token}_${formatter.id}_${orj_this.date.getTime()}`;
	const cache = nopeRedis.getItem(cache_key);
	// the store is shared with the constructor's parse cache, whose keys are arbitrary input text
	if (typeof cache === 'string') {
		return cache;
	}
	let value = formatter.value.format(orj_this.date);
	if (token === 'dd') {
		value = value.slice(0, 2);
	}
	nopeRedis.setItemSync(cache_key, value);
	return value;
}

module.exports = { invalidateFormatSignatures, formatter };
