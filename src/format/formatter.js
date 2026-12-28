// format(): renders compiled templates, with the result cache.

const { DAY_MS } = require('../core/numbers');
const { isInvalid } = require('../core/instance');
const { getOrdinal, getDayOfYear, getIsoWeekInfo, getLocaleWeekInfo, civilFromDays, weekdayOf } = require('../calendar/fields');
const { displayedName } = require('../locale/formatters');
const { resolveLocale } = require('../locale/resolve');
const { getTimezoneAbbreviation, getTimezoneLongName } = require('../timezone/info');
const { PAD2, pad3, displayedWallClock } = require('./converter');
const { compileFormat, getCompiledTemplate } = require('./compile');
const { slotOf, getText, storeText, clearTexts } = require('./result-cache');
const { global_config, format_part_types, format_derived_flags } = require('../../constants');

// format() without a template. Its year is not the token YYYY, which writes 12024 like moment: see isoYear().
const ISO_TEMPLATE = compileFormat('YYYY-MM-DDTHH:mm:ssZ');
ISO_TEMPLATE.parts[0].t = format_part_types.ISO_YEAR;

// A config signature interns the resolved (timezone, locale, detected_format,
// weekStartDay) tuple to a small int, cached per instance and recomputed when
// the instance's temp_config or the global config changes (format_config_version).
// With the template it is the setting of a cached text (see result-cache.js).
const MAX_SIGNATURES = 1024;
let format_config_version = 0;
const format_sig_intern = new Map();

// The last signature of each timezone: the common case (many dates with the same settings) needs no
// key text. Emptied with format_sig_intern, whose limit also bounds it.
const last_sig_of_timezone = new Map();

function formatSig(orj_this) {
	const timezone = orj_this.temp_config.timezone || global_config.timezone;
	const locale = resolveLocale(orj_this.temp_config.locale);
	// weekStartDay feeds the w/ww/wo/gg/gggg/e tokens — cached results must not
	// survive a week-start change. ?? so an instance override of 0 wins.
	const weekStartDay = orj_this.temp_config.weekStartDay ?? global_config.weekStartDay;
	const detected_format = orj_this.detected_format;
	const last = last_sig_of_timezone.get(timezone);
	if (last !== undefined && last.locale === locale && last.detected_format === detected_format && last.weekStartDay === weekStartDay) {
		orj_this._fmt_sig = last.sig;
		orj_this._fmt_sig_v = format_config_version;
		return last.sig;
	}
	const key = `${timezone}_${locale}_${detected_format || 'none'}_${weekStartDay}`;
	let sig = format_sig_intern.get(key);
	if (sig === undefined) {
		if (format_sig_intern.size >= MAX_SIGNATURES) {
			// Sig ids are part of the cached texts' keys and kept by instances:
			// reset everything together so stale ids can never collide.
			format_sig_intern.clear();
			last_sig_of_timezone.clear();
			clearTexts();
			format_config_version++;
		}
		sig = format_sig_intern.size;
		format_sig_intern.set(key, sig);
	}
	last_sig_of_timezone.set(timezone, { locale, detected_format, weekStartDay, sig });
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
	// throws for a template without any token, before anything is stored
	const compiled = template === null ? ISO_TEMPLATE : getCompiledTemplate(template);
	const setting = compiled.id * MAX_SIGNATURES + sig;
	const slot = slotOf(timestamp, setting);
	const cached = getText(slot, timestamp, setting);
	if (cached !== undefined) {
		return cached;
	}
	const result = _formatterCore(orj_this, compiled);
	storeText(slot, timestamp, setting, result);
	return result;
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
 * A year as ISO 8601 writes it: four digits, or outside of 0-9999 a sign and six ('+012024', '-000089').
 *
 * @param {number} year
 * @returns {string}
 */
function isoYear(year) {
	return year >= 0 && year <= 9999 ? padYear(year) : `${year < 0 ? '-' : '+'}${String(Math.abs(year)).padStart(6, '0')}`;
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
	return short < 0 ? `-${PAD2[-short]}` : PAD2[short];
}

/**
 * Renders an offset as ±HH<separator>mm (Z → '+03:00', ZZ → '+0300').
 *
 * @param {number} offset - in milliseconds
 * @param {string} separator
 * @returns {string}
 */
function formatUtcOffset(offset, separator) {
	// Historical local-mean-time offsets have seconds (+01:55:52); like moment, Z/ZZ show the
	// whole minutes (+01:55).
	const minutes = (Math.abs(offset) / 60000) | 0;
	return `${offset >= 0 ? '+' : '-'}${PAD2[(minutes / 60) | 0]}${separator}${PAD2[minutes % 60]}`;
}

/**
 * Renders a template. All fields are integers calculated from the displayed wall clock; Intl is only
 * asked for the offset of the timezone, once a day, and for names, once a language.
 *
 * @param {KkDate} orj_this
 * @param {object} compiled - see getCompiledTemplate
 * @returns {string}
 */
function _formatterCore(orj_this, compiled) {
	const wall = displayedWallClock(orj_this);
	const days = Math.floor(wall / DAY_MS);
	const time = wall - days * DAY_MS;
	const hours = (time / 3600000) | 0;
	const minutes = ((time / 60000) | 0) % 60;
	const seconds = ((time / 1000) | 0) % 60;
	const civil = civilFromDays(days);
	const year = civil >> 9;
	const month = (civil >> 5) & 15;
	const day = civil & 31;
	// Values several tokens share are calculated at most once, and only for templates that need them.
	const needs = compiled.derived;
	const dayOfWeek = weekdayOf(days);
	let dayOfYear = 0;
	let isoWeek = null;
	let localeWeek = null;
	if (needs !== 0) {
		if (needs & format_derived_flags.DOY) {
			dayOfYear = getDayOfYear(year, month, day);
		}
		if (needs & format_derived_flags.ISO_WEEK) {
			isoWeek = getIsoWeekInfo(year, month, day);
		}
		if (needs & format_derived_flags.LOCALE_WEEK) {
			localeWeek = getLocaleWeekInfo(year, month, day, orj_this.temp_config.weekStartDay ?? global_config.weekStartDay);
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
				out += year >= 1000 ? year : padYear(year);
				break;
			case format_part_types.MONTH:
				out += PAD2[month];
				break;
			case format_part_types.DAY:
				out += PAD2[day];
				break;
			case format_part_types.HOURS:
				out += PAD2[hours];
				break;
			case format_part_types.MINUTES:
				out += PAD2[minutes];
				break;
			case format_part_types.SECONDS:
				out += PAD2[seconds];
				break;
			case format_part_types.MILLISECONDS:
				out += pad3(time % 1000);
				break;
			case format_part_types.NAME:
				out += displayedName(resolveLocale(orj_this.temp_config.locale), part.v, part.v[0] === 'M' ? month - 1 : dayOfWeek);
				break;
			case format_part_types.HOUR12:
				out += PAD2[hours % 12 || 12];
				break;
			case format_part_types.DAY_UNPADDED:
				out += day;
				break;
			case format_part_types.DAY_ORDINAL:
				out += getOrdinal(day);
				break;
			case format_part_types.MERIDIEM_UPPER:
				out += hours >= 12 ? 'PM' : 'AM';
				break;
			case format_part_types.MERIDIEM_LOWER:
				out += hours >= 12 ? 'pm' : 'am';
				break;
			case format_part_types.YEAR2:
				out += twoDigitYear(year);
				break;
			case format_part_types.MONTH_UNPADDED:
				out += month;
				break;
			case format_part_types.MONTH_ORDINAL:
				out += getOrdinal(month);
				break;
			case format_part_types.QUARTER:
				out += Math.ceil(month / 3);
				break;
			case format_part_types.QUARTER_ORDINAL:
				out += getOrdinal(Math.ceil(month / 3));
				break;
			case format_part_types.DAY_OF_YEAR:
				out += dayOfYear;
				break;
			case format_part_types.DAY_OF_YEAR_ORDINAL:
				out += getOrdinal(dayOfYear);
				break;
			case format_part_types.DAY_OF_YEAR_PADDED:
				out += pad3(dayOfYear);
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
				out += PAD2[localeWeek.week];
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
				out += PAD2[isoWeek.week];
				break;
			case format_part_types.ISO_WEEK_YEAR2:
				out += twoDigitYear(isoWeek.year);
				break;
			case format_part_types.ISO_WEEK_YEAR:
				out += isoWeek.year >= 1000 ? isoWeek.year : padYear(isoWeek.year);
				break;
			case format_part_types.HOURS_UNPADDED:
				out += hours;
				break;
			case format_part_types.HOUR12_UNPADDED:
				out += hours % 12 || 12;
				break;
			case format_part_types.HOUR24:
				// 1-24 clock: midnight renders as 24.
				out += hours || 24;
				break;
			case format_part_types.HOUR24_PADDED:
				out += PAD2[hours || 24];
				break;
			case format_part_types.MINUTES_UNPADDED:
				out += minutes;
				break;
			case format_part_types.SECONDS_UNPADDED:
				out += seconds;
				break;
			case format_part_types.MS_FRACTION: {
				// S/SS truncate, SSSS..SSSSSSSSS right-pad with zeros (moment semantics).
				const digits = part.v.length;
				const milliseconds = pad3(time % 1000);
				out += digits < 3 ? milliseconds.slice(0, digits) : milliseconds.padEnd(digits, '0');
				break;
			}
			case format_part_types.OFFSET_COLON:
				out += formatUtcOffset(wall - orj_this.date.getTime(), ':');
				break;
			case format_part_types.OFFSET_BASIC:
				out += formatUtcOffset(wall - orj_this.date.getTime(), '');
				break;
			case format_part_types.TZ_ABBR:
				out += getTimezoneAbbreviation(orj_this.temp_config.timezone || global_config.timezone, orj_this.date);
				break;
			case format_part_types.TZ_LONG:
				out += getTimezoneLongName(
					orj_this.temp_config.timezone || global_config.timezone,
					orj_this.date,
					resolveLocale(orj_this.temp_config.locale),
				);
				break;
			case format_part_types.UNIX_SECONDS:
				out += Math.floor(orj_this.date.getTime() / 1000);
				break;
			case format_part_types.UNIX_MS:
				out += orj_this.date.getTime();
				break;
			case format_part_types.ISO_YEAR:
				out += year >= 1000 && year <= 9999 ? year : isoYear(year);
				break;
		}
	}
	if (compiled.appendMeridiem) {
		out += hours >= 12 ? ' PM' : ' AM';
	}
	return out;
}

module.exports = { invalidateFormatSignatures, formatter };
