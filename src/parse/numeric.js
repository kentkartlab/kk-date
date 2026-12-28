// Numeric inputs: times, ISO strings, dates with separators, timestamps.

const { num2, num4, cc2, cc4 } = require('../core/digits');
const { isRealDate } = require('../calendar/fields');
const { isValid } = require('../validate');
const { localFromFields, parseToday, isStrictParse, noteMismatch } = require('./capture');
const { fullYear } = require('./text-rules');
const { format_types } = require('../../constants');

/**
 * Parses bare time-of-day strings onto today's date in a single charCode pass (no split()).
 * Acceptance is bit-identical to the legacy validator/regex set:
 *   24-hour "HH:mm[:ss[.SSS]]" with hours 00-29 (24+ rolls into the next day),
 *   12-hour "hh:mm[:ss[.SSS]] AM|PM" with hours 01-12 (uppercase meridiem only).
 * Everything else returns false and must keep falling through — the other spellings of a time to parseTimeText(),
 * and "12:30:60", which is no time.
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
	let milliseconds = 0;
	let end = 5; // index just past "HH:mm"
	if (len >= 8 && s.charCodeAt(5) === 58) {
		seconds = num2(s, 6);
		if (seconds < 0 || seconds > 59) {
			return false;
		}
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
	claimTime(kk, hours, minutes, seconds, milliseconds, isTwelveHour);
	return true;
}

/**
 * Sets a time of today, in the timezone texts are read in.
 *
 * detected_format quirks are load-bearing (tests and timezone reinterpretation key off them):
 * zero seconds report 'HH:mm' ("14:30:00", "02:30 PM" and "02:30:00 PM" all detect as
 * 'HH:mm'), and ".000" milliseconds do not count as a .SSS match.
 *
 * @param {KkDate} kk
 * @param {number} hours - 24-29 are the following day
 * @param {number} minutes
 * @param {number} seconds
 * @param {number} milliseconds
 * @param {boolean} isTwelveHour - whether the text has AM or PM
 */
function claimTime(kk, hours, minutes, seconds, milliseconds, isTwelveHour) {
	const today = parseToday();
	kk.date = localFromFields(today.year, today.month, today.day, hours, minutes, seconds, milliseconds);
	if (milliseconds !== 0) {
		kk.detected_format = isTwelveHour ? format_types['hh:mm:ss.SSS'] : format_types['HH:mm:ss.SSS'];
	} else if (seconds !== 0) {
		kk.detected_format = isTwelveHour ? format_types['hh:mm:ss'] : format_types['HH:mm:ss'];
	} else {
		kk.detected_format = format_types['HH:mm'];
	}
}

// AM or PM as English and Spanish write it: "2:30 pm", "2:30PM", "2:30 p.m.", "2:30 p. m."
const MERIDIEM_SRC = '\\s?([ap])(?:m|\\.\\s?m\\.)';
// A time alone: the hour can have one digit, and the fraction of a second any number of them (Python and PostgreSQL write
// six). With the T of ISO 8601 it has two, and no AM or PM.
const TIME_REGEX = new RegExp(`^(?:t(?=(?:[01]\\d|2[0-3]):[^m]*$))?(\\d\\d?):([0-5]\\d)(?::([0-5]\\d)(?:[.,](\\d+))?)?(?:${MERIDIEM_SRC})?$`, 'i');

/**
 * Whether a text is a time alone, in any spelling.
 *
 * @param {string} text
 * @returns {boolean}
 */
function isTimeText(text) {
	return TIME_REGEX.test(text);
}

/**
 * parseTimeOnly() for the other spellings of a time. "9:5" and "2 PM" are none: a score, and a word of other languages.
 *
 * @param {KkDate} kk
 * @param {string} text
 * @returns {boolean} false for every other text
 */
function parseTimeText(kk, text) {
	const match = TIME_REGEX.exec(text);
	if (match === null) {
		return false;
	}
	let hours = +match[1];
	const isTwelveHour = match[5] !== undefined;
	if (isTwelveHour ? hours < 1 || hours > 12 : hours > 29) {
		return false;
	}
	if (isTwelveHour) {
		hours = (hours % 12) + (match[5] === 'p' || match[5] === 'P' ? 12 : 0);
	}
	const milliseconds = match[4] === undefined ? 0 : +match[4].slice(0, 3).padEnd(3, '0');
	claimTime(kk, hours, +match[2], match[3] === undefined ? 0 : +match[3], milliseconds, isTwelveHour);
	return true;
}

/**
 * Exact-shape ISO parser built straight from charCodes:
 *   len 19 "YYYY-MM-DDTHH:mm:ss"      → local time (utc = false)
 *   len 20 "YYYY-MM-DDTHH:mm:ssZ"     → UTC
 *   len 24 "YYYY-MM-DDTHH:mm:ss.SSSZ" → UTC
 * Day overflow rolls over. What needs a closer look (month 13, hour 24, years below 100) returns
 * false, for the caller to use readDateText().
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
	if (utc && isStrictParse() && !isRealDate(year, month, day)) {
		noteMismatch();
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
	kk.date = localFromFields(cc4(s, 0), cc2(s, 5) - 1, day, hours, cc2(s, 14), withSeconds ? cc2(s, 17) : 0, 0);
	kk.detected_format = format_types[template];
	return true;
}

/** Mirror of claimYmdDateTime for "DD(sep)MM(sep)YYYY HH:mm[:ss]" layouts. */
function claimDmyDateTime(kk, s, template, withSeconds) {
	const hours = cc2(s, 11);
	const day = cc2(s, 0);
	kk.date = localFromFields(cc4(s, 6), cc2(s, 3) - 1, day, hours, cc2(s, 14), withSeconds ? cc2(s, 17) : 0, 0);
	kk.detected_format = format_types[template];
	return true;
}

/**
 * Claims a date with a 2-digit year, "DD(sep)MM(sep)YY[ HH:mm[:ss]]": day first like the 4-digit
 * templates. Only called after the template's validator accepted the string. A date that does not
 * exist (April 31) may be written in another order: not claimed.
 */
function claimShortYear(kk, s, template) {
	const day = cc2(s, 0);
	const month = cc2(s, 3);
	const year = fullYear(cc2(s, 6));
	if (!isRealDate(year, month, day)) {
		return false;
	}
	const hours = s.length > 8 ? cc2(s, 9) : 0;
	kk.date = localFromFields(year, month - 1, day, hours, s.length > 8 ? cc2(s, 12) : 0, s.length > 14 ? cc2(s, 15) : 0, 0);
	kk.detected_format = format_types[template];
	return true;
}

/**
 * Numeric date shapes ("-" / "." separated and compact digits), dispatched by length and
 * separator position. With a 2-digit year only the day-first shapes are claimed; digits without
 * separators need a 4-digit year ("240115" can be YYMMDD, DDMMYY or a plain number).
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
			// (a day the month does not have may be a month: like "04-31-2024", such a text is no date)
			if (probe4 === 45 && isValid(s, format_types['YYYY-DD-MM']) && isRealDate(cc4(s, 0), cc2(s, 8), cc2(s, 5))) {
				kk.date = localFromFields(cc4(s, 0), cc2(s, 8) - 1, cc2(s, 5), 0, 0, 0, 0);
				kk.detected_format = format_types['YYYY-DD-MM'];
				return true;
			}
			// (years this template does not have, "2300.01.15", are read by parseLooseText())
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
			if (probe2 === 46 && isValid(s, format_types['DD.MM.YYYY HH:mm:ss'])) {
				return claimShortYear(kk, s, 'DD.MM.YYYY HH:mm:ss');
			}
			if (probe2 === 45 && isValid(s, format_types['DD-MM-YYYY HH:mm:ss'])) {
				return claimShortYear(kk, s, 'DD-MM-YYYY HH:mm:ss');
			}
			return false;
		}
		case 14: {
			if (probe2 === 46 && isValid(s, format_types['DD.MM.YYYY HH:mm'])) {
				return claimShortYear(kk, s, 'DD.MM.YYYY HH:mm');
			}
			if (probe2 === 45 && isValid(s, format_types['DD-MM-YYYY HH:mm'])) {
				return claimShortYear(kk, s, 'DD-MM-YYYY HH:mm');
			}
			if (isValid(s, format_types['YYYYMMDDHHmmss'])) {
				kk.date = localFromFields(cc4(s, 0), cc2(s, 4) - 1, cc2(s, 6), cc2(s, 8), cc2(s, 10), cc2(s, 12), 0);
				kk.detected_format = format_types['YYYYMMDDHHmmss'];
				return true;
			}
			return false;
		}
		case 8: {
			if (probe2 === 46 && isValid(s, format_types['DD.MM.YYYY'])) {
				return claimShortYear(kk, s, 'DD.MM.YYYY');
			}
			if (probe2 === 45 && isValid(s, format_types['DD-MM-YYYY'])) {
				return claimShortYear(kk, s, 'DD-MM-YYYY');
			}
			if (probe2 !== 46 && probe2 !== 45 && isValid(s, format_types['YYYYMMDD'])) {
				kk.date = localFromFields(cc4(s, 0), cc2(s, 4) - 1, cc2(s, 6), 0, 0, 0, 0);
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
 * Milliseconds of a numeric input. A number whose integer part has up to 10 characters, sign included
 * (-999999999 to 9999999999), is Unix seconds (1700000000.5 is 1700000000500 ms), any other
 * milliseconds.
 *
 * @param {number} value - a finite number
 * @returns {number}
 */
function timestampToMs(value) {
	const whole = Math.trunc(value);
	return whole < 1e10 && whole > -1e9 ? Math.round(value * 1000) : value;
}

/**
 * Numeric inputs: Unix timestamps, always absolute.
 *
 * @param {KkDate} kk
 * @param {number} date - a finite number
 */
function parseTimestampNumber(kk, date) {
	kk.date = new Date(timestampToMs(date));
	kk.detected_format = 'Xx';
}

module.exports = { MERIDIEM_SRC, parseTimeOnly, isTimeText, parseTimeText, parseIsoExact, parseNumericDate, timestampToMs, parseTimestampNumber };
