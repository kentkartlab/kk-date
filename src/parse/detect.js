// Auto-detection: picks the parser for a string input, with the engine as the last resort.

const { cc2, cc4 } = require('../core/digits');
const { EMPTY_TEMP_CONFIG } = require('../core/instance');
const { isValidMonth, isValidDayName } = require('../locale/names');
const { isValid } = require('../validate');
const { ZONE_EXPLICIT, ZONE_UTC_DATE, nativeZoneKind, hasExplicitZone } = require('./engine-zone');
const { localFromFields, parseToday } = require('./capture');
const { nativeLocalDate, recordNativeWall, fastLocalDate } = require('./local-date');
const { parseTimeOnly, parseIsoExact, parseNumericDate } = require('./numeric');
const { tryParseTextDate } = require('./text-date');
const { format_types } = require('../../constants');

/**
 * Legacy text-format regex chain — the cold fallback for every string the fast paths decline
 * (2-digit-year text forms, tab-separated ordinals, embedded 'Do' matches, unknown month
 * names, ...), ending in the native `new Date(string)` parser. Bodies are the original rung
 * bodies, verbatim: their string round-trip construction defines the locked results.
 *
 * @param {KkDate} kk
 * @param {string} date
 * @param {boolean} has_space
 * @returns {boolean} always true (kk.date is always assigned, possibly an Invalid Date)
 */
function parseTextLegacy(kk, date, has_space) {
	claimLegacyText(kk, date, has_space);
	if (kk.detected_format === format_types['dddd, DD MMMM YYYY'] && Number.isNaN(kk.date.getTime()) && ZERO_PADDED_DAY_AFTER_WEEKDAY.test(date)) {
		// Before this pattern accepted a zero-padded day, such text went to the engine's parser, which
		// reads an English month from the first three letters of a word ("Saturday, 06 Mayis 2022"):
		// kept as it was. Other month words kk-date does not know stay invalid.
		kk.detected_format = null;
		parseNative(kk, date);
	}
	return true;
}

// "Saturday, 06 …": a weekday name, a comma and a zero-padded day (see parseTextLegacy)
const ZERO_PADDED_DAY_AFTER_WEEKDAY = /^[\p{L}\p{M}]+, 0\d /u;

/**
 * The legacy rungs of parseTextLegacy (bodies verbatim); the last one hands the text to
 * parseNative.
 *
 * @param {KkDate} kk
 * @param {string} date
 * @param {boolean} has_space
 */
function claimLegacyText(kk, date, has_space) {
	if (has_space && isValid(date, format_types['DD MMMM YYYY'])) {
		const parts = date.split(' ');
		const day = parseInt(parts[0], 10).toString();
		const month = isValidMonth(parts[1]);
		const year = parts[2];
		kk.date = nativeLocalDate(`${year}-${month}-${day.padStart(2, '0')} 00:00:00`); // Ensure day is padded for Date constructor
		kk.detected_format = format_types['DD MMMM YYYY'];
	} else if (has_space && isValid(date, format_types['DD MMMM dddd'])) {
		const currentYear = parseToday().year;
		const parts = date.split(' '); // e.g., ['01', 'January', 'Monday']
		const day = parts[0];
		const month = isValidMonth(parts[1]);
		kk.date = nativeLocalDate(`${currentYear}-${month}-${day} 00:00:00`);
		kk.detected_format = format_types['DD MMMM dddd'];
	} else if (has_space && isValid(date, format_types['D MMMM YYYY'])) {
		const parts = date.split(' '); // e.g., ['1', 'January', '2024'] or ['01', 'January', '2024']
		const day = parts[0];
		const year = parts[2];
		const month = isValidMonth(parts[1]);
		kk.date = nativeLocalDate(`${year}-${month}-${day.padStart(2, '0')} 00:00:00`); // Ensure day is padded for Date constructor
		kk.detected_format = format_types['D MMMM YYYY'];
	} else if (has_space && isValid(date, format_types['YYYY MMM DD'])) {
		const parts = date.split(' ');
		const year = parts[0];
		const month = isValidMonth(parts[1]);
		const day = parts[2];
		kk.date = nativeLocalDate(`${year}-${month}-${day.padStart(2, '0')} 00:00:00`); // Ensure day is padded for Date constructor
		kk.detected_format = format_types['YYYY MMM DD'];
	} else if (isValid(date, format_types['Do MMM YYYY'])) {
		const parts = date.split(' ');
		const day = parseInt(parts[0], 10).toString();
		const month = isValidMonth(parts[1]);
		const year = parts[2];
		kk.date = nativeLocalDate(`${year}-${month}-${day.padStart(2, '0')} 00:00:00`); // Ensure day is padded for Date constructor
		kk.detected_format = format_types['Do MMM YYYY'];
	} else if (has_space && isValid(date, format_types['DD MMMM dddd, YYYY'])) {
		const parts = date.split(' ');
		const day = parseInt(parts[0], 10).toString();
		const month = isValidMonth(parts[1]);
		const year = parts[3];
		kk.date = nativeLocalDate(`${year}-${month}-${day.padStart(2, '0')} 00:00:00`); // Ensure day is padded for Date constructor
		kk.detected_format = format_types['DD MMMM dddd, YYYY'];
	} else if (has_space && isValid(date, format_types['dddd, DD MMMM YYYY'])) {
		const parts = date.split(' ');
		const day = parseInt(parts[1], 10).toString();
		const month = isValidMonth(parts[2]);
		const year = parts[3];
		kk.date = nativeLocalDate(`${year}-${month}-${day.padStart(2, '0')} 00:00:00`); // Ensure day is padded for Date constructor
		kk.detected_format = format_types['dddd, DD MMMM YYYY'];
	} else if (has_space && isValid(date, format_types['DD MMMM'])) {
		const currentYear = parseToday().year;
		const parts = date.split(' ');
		const day = parts[0];
		const month = isValidMonth(parts[1]);
		kk.date = nativeLocalDate(`${currentYear}-${month}-${day.padStart(2, '0')} 00:00:00`);
		kk.detected_format = format_types['DD MMMM'];
	} else {
		parseNative(kk, date);
	}
}

// A leading English ordinal day ("15th May…", "Monday, 15th May…"): the native parser rejects the
// suffix but parses the rest. Only a leading position (optionally after a weekday name) is
// rewritten, so junk such as "foo 1st Jan 2024" keeps failing instead of being half-parsed.
const LEADING_ORDINAL_DAY_REGEX = /^(?:([\p{L}]+),?\s+)?(\d{1,2})(?:st|nd|rd|th)\b/iu;
// ISO-8601 date prefix: an explicit-zone string starting with it is an ISO 8601 instant.
const ISO_DATE_PREFIX_REGEX = /^\d{4}-\d{2}-\d{2}/;

// A text date followed by a 24-hour time ("Pazartesi, 15 Ocak 2024 14:30"): the engine's parser
// knows only English month names (and gives a year-less date the year 2001); kk-date's text
// templates know ~90 languages but no time. The suffix pattern is matched in linear time, on
// inputs of bounded length.
const TEXT_TIME_SUFFIX_REGEX = /\s([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;
const MAX_TEXT_DATE_TIME_LENGTH = 128;
const TEXT_HAS_LETTER_REGEX = /\p{L}/u;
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
 * Native-parser fallback for shapes no template claims. A text date kk-date reads followed by a
 * time is parsed by kk-date (parseTextDateTime); otherwise the engine parses the string, retried
 * once with an English ordinal day suffix removed ("15th May 2024 08:00" -> "15 May 2024 08:00"). The zone is read
 * the way the engine reads it (nativeZoneKind): strings with their own offset / zone (RFC 2822,
 * HTTP dates, Date#toString, ISO with an offset) are absolute instants the global timezone never
 * reinterprets; ES5 date-only forms ("2024", "+002024-01-15"), which the engine reads as UTC
 * midnight, are dates like every other date-only input; everything else is a naive wall clock.
 *
 * @param {KkDate} kk
 * @param {string} date
 */
function parseNative(kk, date) {
	if (parseTextDateTime(kk, date)) {
		return;
	}
	let source = date;
	let parsed = new Date(date);
	if (Number.isNaN(parsed.getTime())) {
		const ordinal = LEADING_ORDINAL_DAY_REGEX.exec(date);
		if (ordinal !== null && (ordinal[1] === undefined || isValidDayName(ordinal[1]))) {
			const prefix = date.slice(0, ordinal.index + ordinal[0].length - ordinal[2].length - 2);
			source = `${prefix}${ordinal[2]}${date.slice(ordinal.index + ordinal[0].length)}`;
			parsed = new Date(source);
		}
	}
	if (Number.isNaN(parsed.getTime())) {
		kk.date = parsed;
		return;
	}
	const zone = nativeZoneKind(source);
	if (zone === ZONE_EXPLICIT) {
		kk.date = parsed;
		kk.detected_format = ISO_DATE_PREFIX_REGEX.test(date) ? 'ISO8601' : 'RFC2822';
	} else if (zone === ZONE_UTC_DATE) {
		kk.date = localFromFields(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate(), 0, 0, 0, 0);
	} else {
		kk.date = parsed;
		recordNativeWall(source);
	}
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
	const text = date.slice(0, match.index).trimEnd();
	// one time only: a date part ending with a time of its own is no text date
	if (TEXT_TIME_SUFFIX_REGEX.test(text)) {
		return false;
	}
	const day = { date: null, detected_format: null, temp_config: EMPTY_TEMP_CONFIG };
	try {
		parseStringInput(day, text);
	} catch {
		return false;
	}
	if (!TEXT_DATE_FORMATS.has(day.detected_format) || Number.isNaN(day.date.getTime())) {
		return false;
	}
	kk.date = localFromFields(
		day.date.getFullYear(),
		day.date.getMonth(),
		day.date.getDate(),
		+match[1],
		+match[2],
		match[3] === undefined ? 0 : +match[3],
		0,
	);
	kk.detected_format = null;
	return true;
}

/**
 * Auto-detects and parses a string input, assigning kk.date and kk.detected_format.
 *
 * @param {KkDate} kk
 * @param {string} date
 * @returns {boolean} the constructor's is_can_cache flag (auto-detected YYYY-MM-DD is not
 * cached; every other claim — including the native fallback — is; legacy behavior)
 */
function parseStringInput(kk, date) {
	const len = date.length;
	const probe2 = date.charCodeAt(2);
	const probe4 = date.charCodeAt(4);
	// Hottest shape first; also claims the lenient 2-digit-year "YY-MM-DD" (legacy precedence).
	if ((probe2 === 45 || probe4 === 45) && isValid(date, format_types['YYYY-MM-DD'])) {
		if (len === 10) {
			kk.date = localFromFields(cc4(date, 0), cc2(date, 5) - 1, cc2(date, 8), 0, 0, 0, 0);
		} else {
			const [year, month, day] = date.split('-');
			kk.date = fastLocalDate(year, month, day);
		}
		kk.detected_format = 'YYYY-MM-DD';
		return false;
	}
	if (probe2 === 58 && len <= 15 && parseTimeOnly(kk, date, len)) {
		return true;
	}
	if (date.charCodeAt(len - 1) === 90 && date.indexOf('T') !== -1) {
		// UTC ISO strings; the exact 20/24-char shapes skip the native string parser.
		if (!((len === 20 || len === 24) && parseIsoExact(kk, date, len, true))) {
			kk.date = new Date(date);
		}
		kk.detected_format = 'ISO8601';
		return true;
	}
	if (probe4 === 45 && date.charCodeAt(7) === 45 && date.charCodeAt(10) === 84) {
		// ISO datetime without a Z suffix, matched precisely by shape "____-__-__T…" (dashes at
		// index 4 & 7, 'T' at 10) so weekday-name inputs like "Tuesday, …" are not caught.
		if (!(len === 19 && parseIsoExact(kk, date, len, false))) {
			kk.date = new Date(date);
			if (hasExplicitZone(date)) {
				// "…+03:00" / "…-0500": an absolute instant, never reinterpreted.
				kk.detected_format = 'ISO8601';
			} else {
				// Local ISO datetime (e.g. with milliseconds): the same fields read as UTC are its
				// wall clock, for the global-timezone reinterpretation.
				recordNativeWall(date);
			}
		}
		// Otherwise detected_format stays null (legacy) and the instant is naive local time.
		return true;
	}
	if (parseNumericDate(kk, date, len, probe2, probe4)) {
		return true;
	}
	const has_space = date.indexOf(' ') !== -1;
	if (has_space && tryParseTextDate(kk, date)) {
		return true;
	}
	return parseTextLegacy(kk, date, has_space);
}

module.exports = { parseStringInput };
