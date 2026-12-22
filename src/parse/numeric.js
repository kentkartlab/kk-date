// Numeric inputs: times, ISO strings, dates with separators, timestamps.

const { num2, num4, cc2, cc4 } = require('../core/digits');
const { isValid } = require('../validate');
const { localFromFields, parseToday } = require('./capture');
const { nativeLocalDate, fastLocalDate, fastLocalDateTime } = require('./local-date');
const { format_types } = require('../../constants');

/**
 * @class KkDate
 * @description A utility class for date parsing, validation, and formatting.
 * Accepts various input types (string, Date, KkDate) and supports multiple date formats
 * like "YYYY-MM-DD" or "YYYY-DD-MM".
 */

// ---------------------------------------------------------------------------
// Constructor auto-detection
//
// String inputs are routed by (length, separator charCode) so each input runs at most a
// couple of template validators instead of walking a long rung ladder. The validators are
// the same `format_validators` the ladder used — acceptance is unchanged — and every shape
// the fast paths decline falls through to `parseTextLegacy`, which keeps the original
// regex rung chain and the native `new Date(string)` fallback verbatim.
// ---------------------------------------------------------------------------

/**
 * Parses bare time-of-day strings onto today's date in a single charCode pass (no split()).
 * Acceptance is bit-identical to the legacy validator/regex set:
 *   24-hour "HH:mm[:ss[.SSS]]" with hours 00-29 (24+ rolls into the next day),
 *   12-hour "hh:mm[:ss[.SSS]] AM|PM" with hours 01-12 (uppercase meridiem only).
 * Everything else returns false and must keep falling through — e.g. "12:30:60" reaches the
 * native parser, which reads ":60" as a 2-digit year (locked legacy behavior).
 *
 * detected_format quirks are load-bearing (tests and timezone reinterpretation key off them):
 * zero seconds report 'HH:mm' ("14:30:00", "02:30 PM" and "02:30:00 PM" all detect as
 * 'HH:mm'), and ".000" milliseconds do not count as a .SSS match.
 *
 * @param {KkDate} kk
 * @param {string} s - string with ":" at index 2 and length <= 15
 * @param {number} len
 * @returns {boolean}
 */
function parseTimeOnly(kk, s, len) {
	let hours = num2(s, 0);
	const minutes = num2(s, 3);
	if (hours < 0 || minutes < 0 || minutes > 59) {
		return false;
	}
	let seconds = 0;
	let hasSeconds = false;
	let milliseconds = 0;
	let end = 5; // index just past "HH:mm"
	if (len >= 8 && s.charCodeAt(5) === 58) {
		seconds = num2(s, 6);
		if (seconds < 0 || seconds > 59) {
			return false;
		}
		hasSeconds = true;
		end = 8;
		if (len >= 12 && s.charCodeAt(8) === 46) {
			const msHi = num2(s, 9);
			const msLo = s.charCodeAt(11) - 48;
			if (msHi < 0 || msLo < 0 || msLo > 9) {
				return false;
			}
			milliseconds = msHi * 10 + msLo;
			end = 12;
		}
	}
	let isTwelveHour = false;
	if (end !== len) {
		// Only a literal " AM"/" PM" tail may remain (12-hour forms).
		if (len !== end + 3 || s.charCodeAt(end) !== 32 || s.charCodeAt(end + 2) !== 77 || hours < 1 || hours > 12) {
			return false;
		}
		const meridiem = s.charCodeAt(end + 1);
		if (meridiem === 65) {
			if (hours === 12) {
				hours = 0;
			}
		} else if (meridiem === 80) {
			if (hours !== 12) {
				hours += 12;
			}
		} else {
			return false;
		}
		isTwelveHour = true;
	} else if (hours > 29) {
		return false;
	}
	const today = parseToday();
	// Hours 24-29 spill into the following day through the day argument — the same
	// normalization the legacy setDate() + setHours() pair produced.
	const extraDay = hours >= 24 ? 1 : 0;
	kk.date = localFromFields(today.year, today.month, today.day + extraDay, hours - extraDay * 24, minutes, seconds, milliseconds);
	if (milliseconds !== 0) {
		kk.detected_format = isTwelveHour ? format_types['hh:mm:ss.SSS'] : format_types['HH:mm:ss.SSS'];
	} else if (hasSeconds && seconds !== 0) {
		kk.detected_format = isTwelveHour ? format_types['hh:mm:ss'] : format_types['HH:mm:ss'];
	} else {
		kk.detected_format = format_types['HH:mm'];
	}
	return true;
}

/**
 * Exact-shape ISO parser built straight from charCodes:
 *   len 19 "YYYY-MM-DDTHH:mm:ss"      → local time (utc = false)
 *   len 20 "YYYY-MM-DDTHH:mm:ssZ"     → UTC
 *   len 24 "YYYY-MM-DDTHH:mm:ss.SSSZ" → UTC
 * Day overflow rolls exactly like the native parser; the shapes where native semantics
 * differ from the numeric constructors (month 13, hour 24, year < 100 two-digit mapping)
 * return false so the caller's native `new Date(string)` keeps producing the locked result.
 *
 * @param {KkDate} kk
 * @param {string} s
 * @param {number} len - 19, 20 or 24 (already checked by the caller)
 * @param {boolean} utc
 * @returns {boolean}
 */
function parseIsoExact(kk, s, len, utc) {
	// (the caller has found a 'T', which with the characters checked here can only be at 10)
	if (s.charCodeAt(4) !== 45 || s.charCodeAt(7) !== 45 || s.charCodeAt(13) !== 58 || s.charCodeAt(16) !== 58) {
		return false;
	}
	const year = num4(s, 0);
	const month = num2(s, 5);
	const day = num2(s, 8);
	const hours = num2(s, 11);
	const minutes = num2(s, 14);
	const seconds = num2(s, 17);
	if (
		year < 100 ||
		month < 1 ||
		month > 12 ||
		day < 1 ||
		day > 31 ||
		hours < 0 ||
		hours > 23 ||
		minutes < 0 ||
		minutes > 59 ||
		seconds < 0 ||
		seconds > 59
	) {
		return false;
	}
	let milliseconds = 0;
	if (len === 24) {
		if (s.charCodeAt(19) !== 46) {
			return false;
		}
		const msHi = num2(s, 20);
		const msLo = s.charCodeAt(22) - 48;
		if (msHi < 0 || msLo < 0 || msLo > 9) {
			return false;
		}
		milliseconds = msHi * 10 + msLo;
	}
	kk.date = utc
		? new Date(Date.UTC(year, month - 1, day, hours, minutes, seconds, milliseconds))
		: localFromFields(year, month - 1, day, hours, minutes, seconds, milliseconds);
	return true;
}

/**
 * Claims a full-year "YYYY(sep)MM(sep)DD HH:mm[:ss]" input from fixed charCode offsets.
 * Only called after the template's validator accepted the string, so fields are digits and
 * hours are 00-29; hours 24-29 spill into the next day (legacy overflow result).
 */
function claimYmdDateTime(kk, s, template, withSeconds) {
	const hours = cc2(s, 11);
	const day = cc2(s, 8);
	const extraDay = hours >= 24 ? 1 : 0;
	kk.date = localFromFields(cc4(s, 0), cc2(s, 5) - 1, day + extraDay, hours - extraDay * 24, cc2(s, 14), withSeconds ? cc2(s, 17) : 0, 0);
	kk.detected_format = format_types[template];
	return true;
}

/** Mirror of claimYmdDateTime for "DD(sep)MM(sep)YYYY HH:mm[:ss]" layouts. */
function claimDmyDateTime(kk, s, template, withSeconds) {
	const hours = cc2(s, 11);
	const day = cc2(s, 0);
	const extraDay = hours >= 24 ? 1 : 0;
	kk.date = localFromFields(cc4(s, 6), cc2(s, 3) - 1, day + extraDay, hours - extraDay * 24, cc2(s, 14), withSeconds ? cc2(s, 17) : 0, 0);
	kk.detected_format = format_types[template];
	return true;
}

/**
 * Legacy construction for the rare 2-digit-year datetime shapes ("15-01-24 14:30", ...).
 * The exact split()-based pipeline is preserved — including the string round-trips — because
 * V8's string parser defines their (locked, often Invalid) results.
 */
function claimShortYearDateTime(kk, s, template, sep, dayFirst, withSeconds) {
	const [datePart, timePart] = s.split(' ');
	const dateParts = datePart.split(sep);
	const year = dayFirst ? dateParts[2] : dateParts[0];
	const month = dateParts[1];
	const day = dayFirst ? dateParts[0] : dateParts[2];
	const timeParts = timePart.split(':').map(Number);
	const hours = timeParts[0];
	if (hours >= 24) {
		const extraDays = Math.floor(hours / 24);
		const dateObj = fastLocalDate(year, month, day);
		dateObj.setDate(dateObj.getDate() + extraDays);
		const newDay = String(dateObj.getDate()).padStart(2, '0');
		const newMonth = String(dateObj.getMonth() + 1).padStart(2, '0');
		const newYear = dateObj.getFullYear();
		const hoursText = (hours % 24).toString().padStart(2, '0');
		const minutesText = timeParts[1].toString().padStart(2, '0');
		kk.date = withSeconds
			? nativeLocalDate(`${newYear}-${newMonth}-${newDay}T${hoursText}:${minutesText}:${timeParts[2].toString().padStart(2, '0')}`)
			: nativeLocalDate(`${newYear}-${newMonth}-${newDay}T${hoursText}:${minutesText}`);
	} else {
		kk.date = fastLocalDateTime(year, month, day, timePart);
	}
	kk.detected_format = format_types[template];
	return true;
}

/**
 * Numeric date shapes ("-" / "." separated and compact digits), dispatched by length and
 * separator position. Branch order inside each length class preserves the legacy ladder's
 * claim precedence for overlapping shapes (dot DD.MM.YY before dot YY.MM.DD, dash YY-MM-DD
 * before dash DD-MM-YY, ...).
 *
 * @param {KkDate} kk
 * @param {string} s
 * @param {number} len
 * @param {number} probe2 - charCodeAt(2)
 * @param {number} probe4 - charCodeAt(4)
 * @returns {boolean}
 */
function parseNumericDate(kk, s, len, probe2, probe4) {
	switch (len) {
		case 19: {
			if (probe2 === 46 && isValid(s, format_types['DD.MM.YYYY HH:mm:ss'])) {
				return claimDmyDateTime(kk, s, 'DD.MM.YYYY HH:mm:ss', true);
			}
			if (probe4 === 45 && isValid(s, format_types['YYYY-MM-DD HH:mm:ss'])) {
				return claimYmdDateTime(kk, s, 'YYYY-MM-DD HH:mm:ss', true);
			}
			if (probe4 === 46 && isValid(s, format_types['YYYY.MM.DD HH:mm:ss'])) {
				return claimYmdDateTime(kk, s, 'YYYY.MM.DD HH:mm:ss', true);
			}
			if (probe2 === 45 && isValid(s, format_types['DD-MM-YYYY HH:mm:ss'])) {
				return claimDmyDateTime(kk, s, 'DD-MM-YYYY HH:mm:ss', true);
			}
			return false;
		}
		case 16: {
			if (probe2 === 46 && isValid(s, format_types['DD.MM.YYYY HH:mm'])) {
				return claimDmyDateTime(kk, s, 'DD.MM.YYYY HH:mm', false);
			}
			if (probe4 === 45 && isValid(s, format_types['YYYY-MM-DD HH:mm'])) {
				return claimYmdDateTime(kk, s, 'YYYY-MM-DD HH:mm', false);
			}
			if (probe4 === 46 && isValid(s, format_types['YYYY.MM.DD HH:mm'])) {
				return claimYmdDateTime(kk, s, 'YYYY.MM.DD HH:mm', false);
			}
			if (probe2 === 45 && isValid(s, format_types['DD-MM-YYYY HH:mm'])) {
				return claimDmyDateTime(kk, s, 'DD-MM-YYYY HH:mm', false);
			}
			return false;
		}
		case 10: {
			if (probe2 === 46 && isValid(s, format_types['DD.MM.YYYY'])) {
				kk.date = localFromFields(cc4(s, 6), cc2(s, 3) - 1, cc2(s, 0), 0, 0, 0, 0);
				kk.detected_format = format_types['DD.MM.YYYY'];
				return true;
			}
			if (probe2 === 45 && isValid(s, format_types['DD-MM-YYYY'])) {
				kk.date = localFromFields(cc4(s, 6), cc2(s, 3) - 1, cc2(s, 0), 0, 0, 0, 0);
				kk.detected_format = format_types['DD-MM-YYYY'];
				return true;
			}
			if (probe4 === 45 && isValid(s, format_types['YYYY-DD-MM'])) {
				kk.date = localFromFields(cc4(s, 0), cc2(s, 8) - 1, cc2(s, 5), 0, 0, 0, 0);
				kk.detected_format = format_types['YYYY-DD-MM'];
				return true;
			}
			// New rung: date-only "YYYY.MM.DD" previously fell through to the native parser with
			// the same resulting instant; out-of-range shapes still do (e.g. "2300.01.15").
			if (probe4 === 46 && isValid(s, format_types['YYYY.MM.DD'])) {
				kk.date = localFromFields(cc4(s, 0), cc2(s, 5) - 1, cc2(s, 8), 0, 0, 0, 0);
				kk.detected_format = format_types['YYYY.MM.DD'];
				return true;
			}
			return false;
		}
		case 13: {
			// "YYYY-MM-DD HH" / "YYYY.MM.DD HH" / "DD-MM-YYYY HH" (hours 00-23, 4-digit years); no
			// auto-detection claimed these before, so they used to throw.
			if (s.charCodeAt(10) !== 32) {
				return false;
			}
			if (probe4 === 45 && isValid(s, format_types['YYYY-MM-DD HH'])) {
				kk.date = localFromFields(cc4(s, 0), cc2(s, 5) - 1, cc2(s, 8), cc2(s, 11), 0, 0, 0);
				kk.detected_format = format_types['YYYY-MM-DD HH'];
				return true;
			}
			if (probe4 === 46 && isValid(s, format_types['YYYY.MM.DD HH'])) {
				kk.date = localFromFields(cc4(s, 0), cc2(s, 5) - 1, cc2(s, 8), cc2(s, 11), 0, 0, 0);
				kk.detected_format = format_types['YYYY.MM.DD HH'];
				return true;
			}
			if (probe2 === 45 && isValid(s, format_types['DD-MM-YYYY HH'])) {
				kk.date = localFromFields(cc4(s, 6), cc2(s, 3) - 1, cc2(s, 0), cc2(s, 11), 0, 0, 0);
				kk.detected_format = format_types['DD-MM-YYYY HH'];
				return true;
			}
			return false;
		}
		case 7: {
			if (probe4 === 45 && isValid(s, format_types['YYYY-MM'])) {
				kk.date = localFromFields(cc4(s, 0), cc2(s, 5) - 1, 1, 0, 0, 0, 0);
				kk.detected_format = format_types['YYYY-MM'];
				return true;
			}
			return false;
		}
		case 17: {
			// 2-digit-year datetime shapes share separator positions; ladder order decides.
			if (probe2 === 46) {
				if (isValid(s, format_types['DD.MM.YYYY HH:mm:ss'])) {
					return claimShortYearDateTime(kk, s, 'DD.MM.YYYY HH:mm:ss', '.', true, true);
				}
				if (isValid(s, format_types['YYYY.MM.DD HH:mm:ss'])) {
					return claimShortYearDateTime(kk, s, 'YYYY.MM.DD HH:mm:ss', '.', false, true);
				}
			} else if (probe2 === 45) {
				if (isValid(s, format_types['YYYY-MM-DD HH:mm:ss'])) {
					return claimShortYearDateTime(kk, s, 'YYYY-MM-DD HH:mm:ss', '-', false, true);
				}
				if (isValid(s, format_types['DD-MM-YYYY HH:mm:ss'])) {
					return claimShortYearDateTime(kk, s, 'DD-MM-YYYY HH:mm:ss', '-', true, true);
				}
			}
			return false;
		}
		case 14: {
			if (probe2 === 46) {
				if (isValid(s, format_types['DD.MM.YYYY HH:mm'])) {
					return claimShortYearDateTime(kk, s, 'DD.MM.YYYY HH:mm', '.', true, false);
				}
				if (isValid(s, format_types['YYYY.MM.DD HH:mm'])) {
					return claimShortYearDateTime(kk, s, 'YYYY.MM.DD HH:mm', '.', false, false);
				}
				return false;
			}
			if (probe2 === 45) {
				if (isValid(s, format_types['YYYY-MM-DD HH:mm'])) {
					return claimShortYearDateTime(kk, s, 'YYYY-MM-DD HH:mm', '-', false, false);
				}
				if (isValid(s, format_types['DD-MM-YYYY HH:mm'])) {
					return claimShortYearDateTime(kk, s, 'DD-MM-YYYY HH:mm', '-', true, false);
				}
				return false;
			}
			if (isValid(s, format_types['YYYYMMDDHHmmss'])) {
				kk.date = localFromFields(cc4(s, 0), cc2(s, 4) - 1, cc2(s, 6), cc2(s, 8), cc2(s, 10), cc2(s, 12), 0);
				kk.detected_format = format_types['YYYYMMDDHHmmss'];
				return true;
			}
			return false;
		}
		case 12: {
			if (isValid(s, format_types['YYYYMMDDHHmmss'])) {
				// Legacy body verbatim: fixed substrings produce a truncated string for
				// 12-char inputs, whose (Invalid) native-parse result is locked.
				const year = s.substring(0, 4);
				const month = s.substring(4, 6);
				const day = s.substring(6, 8);
				const hour = s.substring(8, 10);
				const minute = s.substring(10, 12);
				const second = s.substring(12, 14);
				kk.date = nativeLocalDate(`${year}-${month}-${day} ${hour}:${minute}:${second}`);
				kk.detected_format = format_types['YYYYMMDDHHmmss'];
				return true;
			}
			return false;
		}
		case 8: {
			if (probe2 === 46 && isValid(s, format_types['DD.MM.YYYY'])) {
				const [day, month, year] = s.split('.');
				kk.date = fastLocalDate(year, month, day);
				kk.detected_format = format_types['DD.MM.YYYY'];
				return true;
			}
			if (probe2 === 45 && isValid(s, format_types['DD-MM-YYYY'])) {
				const [day, month, year] = s.split('-');
				kk.date = fastLocalDate(year, month, day);
				kk.detected_format = format_types['DD-MM-YYYY'];
				return true;
			}
			if (probe2 !== 46 && probe2 !== 45 && isValid(s, format_types['YYYYMMDD'])) {
				kk.date = localFromFields(cc4(s, 0), cc2(s, 4) - 1, cc2(s, 6), 0, 0, 0, 0);
				kk.detected_format = format_types['YYYYMMDD'];
				return true;
			}
			return false;
		}
		case 6: {
			if (isValid(s, format_types['YYYYMMDD'])) {
				// Legacy body verbatim for the short compact form (locked Invalid result).
				const year = String(s.substring(0, 4), 10);
				const month = String(s.substring(4, 6), 10);
				const day = String(s.substring(6, 8), 10);
				kk.date = nativeLocalDate(`${year}-${month}-${day} 00:00:00`);
				kk.detected_format = format_types['YYYYMMDD'];
				return true;
			}
			return false;
		}
		default:
			return false;
	}
}

/**
 * Numeric inputs: Unix timestamps. Up to 10 digits (sign included, legacy rule) are seconds,
 * longer values milliseconds. Fractional values follow the same rule on their integer part
 * (1700000000.5 is 1700000000500 ms) instead of being string-parsed.
 *
 * @param {KkDate} kk
 * @param {number} date - a finite number
 */
function parseTimestampNumber(kk, date) {
	if (Number.isInteger(date)) {
		// Unix timestamp (seconds) or JavaScript timestamp (milliseconds) - always UTC
		kk.date = new Date(`${date}`.length <= 10 ? date * 1000 : date);
	} else {
		kk.date = new Date(`${Math.trunc(date)}`.length <= 10 ? Math.round(date * 1000) : date);
	}
	kk.detected_format = 'Xx';
}

module.exports = { parseTimeOnly, parseIsoExact, parseNumericDate, parseTimestampNumber };
