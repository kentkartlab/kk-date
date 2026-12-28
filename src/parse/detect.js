// Auto-detection: picks the parser for a string input by its shape, not by trying the templates in turn.
//
// parseStringInput() looks at the length and at a few separator positions, in this order: YYYY-MM-DD,
// a bare time, ISO 8601 (iso.js), the numeric templates (numeric.js), a date with a month name in any supported
// language (text-date.js). What is left is read like V8's own parser does (date-text.js), and only taken when
// the text really names that date (text-rules.js). The engine is never asked: the standard leaves such texts to each of them.

const { cc2, cc4, isDigitCode } = require('../core/digits');
const { EMPTY_TEMP_CONFIG } = require('../core/instance');
const { civilFromDays, daysFromCivil } = require('../calendar/fields');
const { composed, irregularNamesIn, isCommonMonth, isValidDayName } = require('../locale/names');
const { isValid } = require('../validate');
const { matchesWithKnownNames, parseTemplateFields } = require('../validate/template-fields');
const { isWhiteSpaceCode, readDateText, wallClockOfText } = require('./date-text');
const { fullYear, dayFirstText, monthOfWord, withoutWeekday, missingDatePart, namesRealDate } = require('./text-rules');
const { localFromFields, lastParsedDay, parseToday, isStrictParse, noteMismatch } = require('./capture');
const { parseTimeOnly, parseTimeText, parseIsoExact, parseNumericDate } = require('./numeric');
const { parseIso } = require('./iso');
const { otherSpelling } = require('./spellings');
const { isDayNameBehind, tryParseTextDate } = require('./text-date');
const { parseForcedTemplate } = require('./forced-template');
const { format_types, format_types_regex_cache, month_numbers } = require('../../constants');

// The text templates auto-detection knows. tryParseTextDate has claimed every text of these shapes whose
// month name kk-date knows, in any language.
const TEXT_TEMPLATES = [
	'DD MMMM YYYY',
	'DD MMMM dddd',
	'D MMMM YYYY',
	'YYYY MMM DD',
	'Do MMM YYYY',
	'DD MMMM dddd, YYYY',
	'dddd, DD MMMM YYYY',
	'DD MMMM',
];
// Those that also fit a date without a year whose month has several words: "05 tháng 10" looks like "05 January 24", "05
// Meán Fómhair" like "05 January Monday"
const CAN_HIDE_MONTH = new Set(['D MMMM YYYY', 'DD MMMM dddd']);
// "Saturday, 06 …": a weekday name, a comma and a zero-padded day
const ZERO_PADDED_DAY_AFTER_WEEKDAY = /^[\p{L}\p{M}]+, 0\d /u;
// "15 January GMT" has no weekday
const ZONE_AT_END_REGEX = / (?:GMT|UTC?|Z|[ECMP][SD]T)$/i;
// The only one of them that can start with a letter
const TEXT_TEMPLATES_WITH_WEEKDAY = ['dddd, DD MMMM YYYY'];

/**
 * Texts tryParseTextDate declined. One with the shape of a text template names a month kk-date does
 * not know: it is invalid, except after a weekday name and before a zero-padded day, which 5.0
 * handed to the engine ("Monday, 05 Febr 2024": readDateText() knows the abbreviations of English names).
 * Or it is a date without a year (see CAN_HIDE_MONTH), or what looks like a weekday is a timezone.
 *
 * @param {KkDate} kk
 * @param {string} date
 * @param {boolean} has_space
 * @returns {boolean} always true (kk.date is always assigned, possibly an Invalid Date)
 */
function parseOtherText(kk, date, has_space) {
	const text = composed(date);
	if (text !== date) {
		return parseStringInput(kk, text);
	}
	const templates = isDigitCode(date.charCodeAt(0)) ? TEXT_TEMPLATES : TEXT_TEMPLATES_WITH_WEEKDAY;
	const template = has_space ? templates.find((candidate) => format_types_regex_cache.get(candidate).test(date)) : undefined;
	const isLoose =
		template === undefined ||
		(template === 'dddd, DD MMMM YYYY' && ZERO_PADDED_DAY_AFTER_WEEKDAY.test(date)) ||
		(template === 'DD MMMM dddd' && ZONE_AT_END_REGEX.test(date));
	if (isLoose) {
		parseLooseText(kk, date);
	} else {
		kk.date = new Date(Number.NaN);
		if (CAN_HIDE_MONTH.has(template) && irregularNamesIn(date, false).some(isCommonMonth)) {
			parseIrregularNames(kk, date);
		}
	}
	return true;
}

// A leading English ordinal day ("15th May…", "Monday, 15th May…"): readDateText() rejects the suffix but
// reads the rest. Only a leading position (optionally after a weekday name) is
// rewritten, so junk such as "foo 1st Jan 2024" keeps failing instead of being half-parsed.
const LEADING_ORDINAL_DAY_REGEX = /^(?:([\p{L}]+),?\s+)?(\d{1,2})(?:st|nd|rd|th)\b/iu;
// A first word in front of a day, which can be a weekday
const WEEKDAY_WITHOUT_COMMA_REGEX = /^([\p{L}\p{M}]+)\.? (?=\d)/u;
// ISO-8601 date prefix: an explicit-zone string starting with it is an ISO 8601 instant.
const ISO_DATE_PREFIX_REGEX = /^\d{4}-\d{2}-\d{2}/;

// A text date followed by a 24-hour time ("Pazartesi, 15 Ocak 2024 14:30"): readDateText()
// knows only English month names (and gives a year-less date the year 2001); kk-date's text
// templates know those of every language but no time. The suffix pattern is matched in linear time, on
// inputs of bounded length.
const TEXT_TIME_SUFFIX_REGEX = /,?\s([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;
// Everything readDateText() can read behind a date: a time and what follows it ("2:30 PM", "14:30 +03:00"), or
// the name of a zone
const TIME_AND_ZONE_REGEX = /^(.+?),?\s(\d{1,2}:\d.*|(?:GMT|UTC?|Z|[ECMP][SD]T)(?![\p{L}\p{M}]).*)$/iu;
const MAX_TEXT_DATE_TIME_LENGTH = 128;
const TEXT_HAS_LETTER_REGEX = /\p{L}/u;
// The typographic apostrophe of "Aug ’24"
const APOSTROPHE_REGEX = /’(?=\d\d(?!\d))/;
// detected_format values of a date-only text parse that may take a trailing time
const TEXT_DATE_FORMATS = new Set([
	'DD MMMM YYYY',
	'D MMMM YYYY',
	'Do MMM YYYY',
	'Do MMMM YYYY',
	'DD MMMM YYYY dddd',
	'dddd, DD MMMM YYYY',
	'DD MMMM dddd YYYY',
	'DD MMMM dddd, YYYY',
	'DD MMM YYYY',
	'YYYY MMM DD',
	'YYYY MMMM DD',
	'DD MMMM',
	'DD MMM',
	'DD MMMM dddd',
]);

/**
 * Every text no template claims. One that starts with a text date kk-date reads and ends with a time is read
 * by parseTextDateTime(), the others by readDateText(), which follows the parser of V8.
 *
 * What a text leaves open is not made up: numeric dates without slashes are day first (dayFirstText), a
 * month name and a day without a year are in the current year, and a text that names no date is invalid
 * (missingDatePart).
 *
 * @param {KkDate} kk
 * @param {string} text
 */
function parseLooseText(kk, text) {
	if (parseTextDateTime(kk, text)) {
		return;
	}
	const source = dayFirstText(text);
	if (source === null) {
		kk.date = new Date(Number.NaN);
		return;
	}
	const read = readLooseText(text, source.indexOf('’') === -1 ? source : source.replace(APOSTROPHE_REGEX, "'"));
	if (read !== null) {
		assignDate(kk, text, read);
		return;
	}
	const other = otherSpelling(text);
	if (other !== null) {
		parseStringInput(kk, other);
		return;
	}
	const weekday = WEEKDAY_WITHOUT_COMMA_REGEX.exec(text);
	if (weekday !== null && (isValidDayName(weekday[1]) || isValidDayName(`${weekday[1]}.`))) {
		// "Cuma 23 Ağustos 2024", "ven. 23 août 2024": like "Fri 23 August 2024"
		parseStringInput(kk, text.replace(' ', ', '));
		if (!Number.isNaN(kk.date.getTime())) {
			return;
		}
		// (or the word is the name of a month as well: "Kam. 2024" is June in Kinyarwanda)
	}
	kk.date = new Date(Number.NaN);
	parseIrregularNames(kk, text);
}

/**
 * @param {string} text - as it was written
 * @param {string} source - after dayFirstText()
 * @returns {DateText|null} null for a text that names no date
 */
function readLooseText(text, source) {
	let named = source;
	let read = readDateText(named, monthOfWord);
	if (read === null) {
		// "15th May 2024 08:00", then "18 Temmuz 1971 02:38 GMT"
		named = withoutOrdinalSuffix(text) ?? text;
		read = named === text ? null : readDateText(named, monthOfWord);
	}
	if (read === null) {
		named = withEnglishDate(text) ?? text;
		read = named === text ? null : readDateText(named, monthOfWord);
	}
	if (read !== null && read.months === 2 && (read.numbers.length === 2 || (read.lengths[0] <= 2 && !named.includes("'")))) {
		// "mar, 2 jul 2024 10:30 GMT", "mar, 2 jul" (but neither "Mar, Jul 2024" nor "Mar, Jul '24")
		named = withoutWeekday(named);
		read = readDateText(named, monthOfWord);
	}
	const missing = read === null ? 'date' : missingDatePart(named, read);
	if (missing === 'date') {
		return null;
	}
	if (missing === 'year') {
		read.day = read.numbers[0];
		read.year = parseToday().year;
	} else if (missing === 'day') {
		read.day = 1;
		read.year = fullYear(read.numbers[0]);
	}
	return read;
}

/**
 * @param {string} text
 * @returns {string|null} null when the text does not start with an English ordinal day
 */
function withoutOrdinalSuffix(text) {
	const ordinal = LEADING_ORDINAL_DAY_REGEX.exec(text);
	if (ordinal === null || (ordinal[1] !== undefined && !isValidDayName(ordinal[1]))) {
		return null;
	}
	const end = ordinal[0].length;
	return `${text.slice(0, end - 2)}${text.slice(end)}`;
}

/**
 * Sets the date a text says. With an offset or the name of a timezone (RFC 2822, HTTP dates, Date#toString,
 * ISO 8601 with an offset) it is an instant the global timezone never changes, else a wall clock.
 *
 * @param {KkDate} kk
 * @param {string} text - as it was written
 * @param {DateText} read
 */
function assignDate(kk, text, read) {
	if (isStrictParse() && !namesRealDate(text, read)) {
		noteMismatch();
	}
	if (read.offset === null) {
		kk.date = localFromFields(read.year, read.month - 1, read.day, read.hour, read.minute, read.second, read.ms);
	} else {
		kk.date = new Date(wallClockOfText(read) - read.offset * 1000);
		kk.detected_format = ISO_DATE_PREFIX_REGEX.test(text) ? 'ISO8601' : 'RFC2822';
	}
}

// The text templates in the order a text is matched against them, once readDateText() has rejected it
const IRREGULAR_NAME_TEMPLATES = [
	'DD MMMM YYYY',
	'D MMMM YYYY',
	'DD MMM YYYY',
	'Do MMM YYYY',
	'DD MMMM YYYY dddd',
	'dddd, DD MMMM YYYY',
	'DD MMMM dddd YYYY',
	'DD MMMM dddd, YYYY',
	'YYYY MMM DD',
	'DD MMMM dddd',
	'DD MMMM',
	'MMMM YYYY',
];

/**
 * Text dates with names that are not a single word of letters, as format() prints them in some
 * languages ("15 févr. 2024", "15 tháng 1 2024").
 *
 * @param {KkDate} kk
 * @param {string} date - with single spaces
 */
function parseIrregularNames(kk, date) {
	if (date.length > MAX_TEXT_DATE_TIME_LENGTH || !/\d/.test(date) || !TEXT_HAS_LETTER_REGEX.test(date)) {
		return;
	}
	const template = IRREGULAR_NAME_TEMPLATES.find((candidate) => matchesWithKnownNames(candidate, date) && hasDayNameBehind(candidate, date));
	if (template !== undefined) {
		parseForcedTemplate(kk, date, template);
	}
}

// Whether the weekday behind the month, in a template that has one there, is one (see isDayNameBehind)
function hasDayNameBehind(template, date) {
	if (template.startsWith('dddd') || !template.includes('dddd')) {
		return true;
	}
	const { monthName, weekday } = parseTemplateFields(template, date);
	return isDayNameBehind(weekday, monthName);
}

/**
 * "<text date> HH:mm[:ss]" where the date is one of kk-date's text templates (any supported
 * language): the date fields of that parse plus the time.
 *
 * @param {KkDate} kk
 * @param {string} date
 * @returns {boolean} false when the input is not of that shape
 */
function parseTextDateTime(kk, date) {
	// a text date names its month (letters)
	if (date.length > MAX_TEXT_DATE_TIME_LENGTH || !TEXT_HAS_LETTER_REGEX.test(date)) {
		return false;
	}
	const match = TEXT_TIME_SUFFIX_REGEX.exec(date);
	if (match === null) {
		return false;
	}
	const read = readTextDate(date.slice(0, match.index).trimEnd());
	if (read === null) {
		return false;
	}
	kk.date = localFromFields(read.year, read.month, read.day, +match[1], +match[2], match[3] === undefined ? 0 : +match[3], 0);
	kk.detected_format = null;
	return true;
}

/**
 * A text readDateText() rejects, with its date in English, for it to read the time and the zone behind
 * it: "18 Temmuz 1971 02:38 GMT" -> "18 July 1971 02:38 GMT". What it accepts there is the same for every
 * language that way.
 *
 * @param {string} text
 * @returns {string|null} null when the text does not start with a text date kk-date reads
 */
function withEnglishDate(text) {
	const match = text.length > MAX_TEXT_DATE_TIME_LENGTH || !TEXT_HAS_LETTER_REGEX.test(text) ? null : TIME_AND_ZONE_REGEX.exec(text);
	const read = match === null ? null : readTextDate(match[1]);
	if (read === null) {
		return null;
	}
	// (31 February is 2 March, like without a time)
	const civil = civilFromDays(daysFromCivil(read.year, read.month, read.day));
	return `${civil & 31} ${month_numbers[(civil >> 5) & 15]} ${String(civil >> 9).padStart(4, '0')} ${match[2]}`;
}

/**
 * A date with a month name, in one of kk-date's text templates and nothing else.
 *
 * The day is the one the text names, not that of the local Date the parse builds: the system timezone can have skipped it
 * (30 December 2011 in Samoa), and V8 can be wrong about it (see zonesWithShortPeriods).
 *
 * @param {string} text
 * @returns {{year: number, month: number, day: number}|null} month is 0-based; null for any other text
 */
function readTextDate(text) {
	// one time only: a date part ending with a time of its own is no text date
	if (TEXT_TIME_SUFFIX_REGEX.test(text)) {
		return null;
	}
	const day = { date: null, detected_format: null, temp_config: EMPTY_TEMP_CONFIG };
	parseStringInput(day, text);
	return TEXT_DATE_FORMATS.has(day.detected_format) && !Number.isNaN(day.date.getTime()) ? lastParsedDay() : null;
}

const IRREGULAR_SPACE_REGEX = /[^\S ]|\s\s/;

/**
 * Auto-detects and parses a string input, assigning kk.date and kk.detected_format.
 *
 * @param {KkDate} kk
 * @param {string} date
 * @returns {boolean} the constructor's is_can_cache flag (auto-detected YYYY-MM-DD is not
 * cached; every other claim — including parseLooseText() — is; legacy behavior)
 */
function parseStringInput(kk, date) {
	const len = date.length;
	const probe2 = date.charCodeAt(2);
	const probe4 = date.charCodeAt(4);
	// Hottest shape first.
	if (probe4 === 45 && len === 10 && isValid(date, format_types['YYYY-MM-DD'])) {
		kk.date = localFromFields(cc4(date, 0), cc2(date, 5) - 1, cc2(date, 8), 0, 0, 0, 0);
		kk.detected_format = 'YYYY-MM-DD';
		return false;
	}
	if (isWhiteSpaceCode(date.charCodeAt(0)) || isWhiteSpaceCode(date.charCodeAt(len - 1))) {
		return parseStringInput(kk, date.trim());
	}
	if (probe2 === 58 && len <= 15 && parseTimeOnly(kk, date, len)) {
		return true;
	}
	if (date.charCodeAt(len - 1) === 90 && date.indexOf('T') !== -1) {
		// UTC ISO strings, nearly always of these two lengths. Other texts with a T and a Z ("Tue 1.4.2024
		// 10:00Z") go on below.
		if ((len === 20 || len === 24) && parseIsoExact(kk, date, len, true)) {
			kk.detected_format = 'ISO8601';
			return true;
		}
		if (parseIso(kk, date)) {
			return true;
		}
		const read = readDateText(date);
		if (read?.iso) {
			assignDate(kk, date, read);
			kk.detected_format = 'ISO8601';
			return true;
		}
	}
	if (probe4 === 45 && date.charCodeAt(7) === 45 && date.charCodeAt(10) === 84) {
		// "____-__-__T…" (dashes at index 4 & 7, 'T' at 10), so that "Tuesday, …" is not caught. Without an
		// offset, detected_format stays null.
		if (!(len === 19 && parseIsoExact(kk, date, len, false)) && !parseIso(kk, date)) {
			const read = readDateText(date);
			if (read?.iso) {
				assignDate(kk, date, read);
			} else {
				kk.date = new Date(Number.NaN);
			}
		}
		return true;
	}
	if (parseNumericDate(kk, date, len, probe2, probe4)) {
		return true;
	}
	// "20240823T1030", "2024-W34-5", "2024W345"
	if ((probe4 === 45 || probe4 === 87 || isDigitCode(probe4)) && parseIso(kk, date)) {
		return true;
	}
	// "14:30:15.123456", "9:30", "T14:30"
	if ((probe2 === 58 || date.charCodeAt(1) === 58 || date.charCodeAt(3) === 58) && parseTimeText(kk, date)) {
		return true;
	}
	if (IRREGULAR_SPACE_REGEX.test(date)) {
		// tabs, no-break spaces, more than one space: none of the templates has them
		return parseStringInput(kk, date.replace(/\s+/g, ' '));
	}
	const has_space = date.indexOf(' ') !== -1;
	if (has_space && tryParseTextDate(kk, date)) {
		return true;
	}
	return parseOtherText(kk, date, has_space);
}

module.exports = { parseStringInput };
