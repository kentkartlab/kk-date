// format(): renders compiled templates, with the result cache.

const { DAY_MS, HOUR_MS, MINUTE_MS, DecimalList } = require('../core/numbers');
const { MAX_SETTINGS, effectiveTimezone } = require('../core/instance');
const { getOrdinal, getDayOfYear, getIsoWeekInfo, getLocaleWeekInfo, civilFromDays, weekdayOf } = require('../calendar/fields');
const { displayedName } = require('../locale/formatters');
const { resolveLocale, isMissing } = require('../locale/resolve');
const { getTimezoneAbbreviation, getTimezoneLongName } = require('../timezone/info');
const { PAD2, pad3, displayedWallClock } = require('./converter');
const { MAX_KEPT_LENGTH, compileFormat, getCompiledTemplate } = require('./compile');
const { slotOf, getText, storeText, clearTexts } = require('./result-cache');
const { onSystemTimezoneChange } = require('../timezone/system');
const { global_config, format_part_types, format_derived_flags } = require('../../constants');

// format() without a template. Its year is not the token YYYY, which writes 12024 like moment: see isoYear().
const ISO_TEMPLATE = compileFormat('YYYY-MM-DDTHH:mm:ssZ');
ISO_TEMPLATE.parts[0].t = format_part_types.ISO_YEAR;

// A config signature stands for the timezone, the locale and the week start a text is made with: a small
// integer, with the template the setting of a cached text (see result-cache.js).
const MAX_SIGNATURES = 1024;
const formatSigIntern = new Map();

// The signature of the settings of an instance, by their number (see settingsOf); -1 is the number of none.
// Settings whose numbers are 1,024 apart share a place, which only costs time.
const signedNumbers = new DecimalList(MAX_SETTINGS).fill(-1);
const signatures = new Int32Array(MAX_SETTINGS);
// whether there is one since they were thrown away the last time
let hasSignatures = false;

// ?? so that 0 of an instance wins
const weekStartOf = (temp_config) => temp_config.weekStartDay ?? global_config.weekStartDay;

/**
 * @param {object} temp_config - the settings of an instance
 * @returns {number}
 */
function signatureOf(temp_config) {
	const { number } = temp_config;
	const place = number & (MAX_SETTINGS - 1);
	if (signedNumbers[place] === number) {
		return signatures[place];
	}
	// weekStartDay feeds the w/ww/wo/gg/gggg/e tokens
	const weekStartDay = weekStartOf(temp_config);
	const key = `${temp_config.timezone || global_config.timezone}_${resolveLocale(temp_config.locale)}_${weekStartDay}`;
	let signature = formatSigIntern.get(key);
	if (signature === undefined) {
		if (formatSigIntern.size >= MAX_SIGNATURES) {
			// Signatures are part of the keys of the cached texts: reset everything together, so that an
			// old one can never stand for other settings.
			formatSigIntern.clear();
			clearTexts();
			invalidateFormatSignatures();
		}
		signature = formatSigIntern.size;
		formatSigIntern.set(key, signature);
	}
	// Settings somebody has put together himself have no number, and may change at any time: undefined is stored as
	// NaN, which no number equals. A language the engine does not have is asked for again.
	signedNumbers[place] = isMissing(temp_config.locale) ? undefined : number;
	signatures[place] = signature;
	hasSignatures = true;
	return signature;
}

/**
 * Forgets which signature belongs to the settings of an instance: after a change of the global timezone
 * (also when it follows the system), locale or week start, it would still stand for the old ones.
 */
function invalidateFormatSignatures() {
	if (hasSignatures) {
		signedNumbers.fill(-1);
		hasSignatures = false;
	}
}
onSystemTimezoneChange(() => {
	// Where a change is noticed late (see hasIntlNameChanged), texts of the last seconds show the new timezone under the name of the old one
	clearTexts();
	invalidateFormatSignatures();
});

// The template of the last call, what it is compiled to, and its part of a setting (see signatureOf()): mostly it is the same again
let lastTemplate;
let lastCompiled;
let lastSetting = 0;

/**
 * @param {KkDate} orjThis
 * @param {string|null} [template] - null: ISO 8601 with the offset
 * @returns {string|number} a number for 'x' and 'X' alone
 * @throws {Error} for an invalid date, and for a template without a token
 */
function formatter(orjThis, template = null) {
	const date = orjThis.date;
	const timestamp = date ? date.getTime() : Number.NaN;
	if (Number.isNaN(timestamp)) {
		throw new Error('Invalid Date');
	}
	if (template !== lastTemplate) {
		// Unix timestamp templates need only the timestamp — return before touching the cache.
		if (template === 'x') {
			// Unix timestamp in milliseconds - always UTC, no timezone conversion
			return timestamp;
		}
		if (template === 'X') {
			// Unix timestamp in seconds - always UTC, no timezone conversion
			return Math.floor(timestamp / 1000);
		}
		// throws for a template without any token, before anything is stored
		lastCompiled = template === null ? ISO_TEMPLATE : getCompiledTemplate(template);
		lastTemplate = template;
		lastSetting = lastCompiled.id * MAX_SIGNATURES;
	}

	effectiveTimezone(orjThis); // (notices that the timezone of the system has changed, before the signature is asked for)
	const setting = lastSetting + signatureOf(orjThis.temp_config);
	const slot = slotOf(timestamp, setting);
	const cached = getText(slot, timestamp, setting);
	if (cached !== undefined) {
		return cached;
	}
	const result = _formatterCore(orjThis, lastCompiled);
	if (result.length <= MAX_KEPT_LENGTH) {
		storeText(slot, timestamp, setting, result);
	}
	return result;
}

/**
 * A year below 1000 with four digits and the sign in front, like moment ('0050', '-0090').
 *
 * @param {number} year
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
 * @param {number} year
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
	const minutes = (Math.abs(offset) / MINUTE_MS) | 0;
	return `${offset >= 0 ? '+' : '-'}${PAD2[(minutes / 60) | 0]}${separator}${PAD2[minutes % 60]}`;
}

/**
 * Renders a template. All fields are integers calculated from the displayed wall clock; Intl is only
 * asked for the offset of the timezone, once for four days, and for names, once for a language.
 *
 * One long switch on purpose, a line for each token: with the rarer tokens in functions of their own, every format() takes 5 %
 * longer, and those tokens 16 %.
 *
 * @param {KkDate} orjThis
 * @param {object} compiled - see getCompiledTemplate
 * @returns {string}
 */
function _formatterCore(orjThis, compiled) {
	const wall = displayedWallClock(orjThis);
	const days = Math.floor(wall / DAY_MS);
	const time = wall - days * DAY_MS;
	const hours = (time / HOUR_MS) | 0;
	const minutes = ((time / MINUTE_MS) | 0) % 60;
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
			localeWeek = getLocaleWeekInfo(year, month, day, weekStartOf(orjThis.temp_config));
		}
	}
	const parts = compiled.parts;
	const partsLength = parts.length;
	let out = '';
	for (let i = 0; i < partsLength; i++) {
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
				out += displayedName(resolveLocale(orjThis.temp_config.locale), part.v, part.v[0] === 'M' ? month - 1 : dayOfWeek);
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
				out += (dayOfWeek - weekStartOf(orjThis.temp_config) + 7) % 7;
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
				out += formatUtcOffset(wall - orjThis.date.getTime(), ':');
				break;
			case format_part_types.OFFSET_BASIC:
				out += formatUtcOffset(wall - orjThis.date.getTime(), '');
				break;
			case format_part_types.TZ_ABBR:
				out += getTimezoneAbbreviation(orjThis.temp_config.timezone || global_config.timezone, orjThis.date);
				break;
			case format_part_types.TZ_LONG:
				out += getTimezoneLongName(orjThis.temp_config.timezone || global_config.timezone, orjThis.date, resolveLocale(orjThis.temp_config.locale));
				break;
			case format_part_types.UNIX_SECONDS:
				out += Math.floor(orjThis.date.getTime() / 1000);
				break;
			case format_part_types.UNIX_MS:
				out += orjThis.date.getTime();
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
