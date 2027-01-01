// Numeric inputs: times, ISO strings, dates with separators, timestamps.

const { num2, num4, cc2, cc4 } = require('../core/digits');
const { SPACE, DASH, DOT, ZERO, COLON, UPPER_A, UPPER_M, UPPER_P } = require('../core/characters');
const { isRealDate } = require('../calendar/fields');
const { isValid } = require('../validate');
const { localFromFields, localFromDay, parseToday, isStrictParse, noteMismatch } = require('./capture');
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
	if (len >= 8 && s.charCodeAt(5) === COLON) {
		seconds = num2(s, 6);
		if (seconds < 0 || seconds > 59) {
			return false;
		}
		end = 8;
		if (len >= 12 && s.charCodeAt(8) === DOT) {
			const msHi = num2(s, 9);
			const msLo = s.charCodeAt(11) - ZERO;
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
		if (len !== end + 3 || s.charCodeAt(end) !== SPACE || s.charCodeAt(end + 2) !== UPPER_M || hours < 1 || hours > 12) {
			return false;
		}
		const meridiem = s.charCodeAt(end + 1);
		if (meridiem === UPPER_A) {
			if (hours === 12) {
				hours = 0;
			}
		} else if (meridiem === UPPER_P) {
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
 * @param {string} digits - what is behind the seconds of a time and a comma: "10:30:15,20240823"
 * @returns {boolean} whether it is a date in the next column, and no fraction
 */
const isCompactDate = (digits) =>
	digits.length === 8 && cc4(digits, 0) >= 1900 && cc4(digits, 0) <= 2099 && isRealDate(cc4(digits, 0), cc2(digits, 4), cc2(digits, 6));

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
	const fraction = match[4];
	if (fraction !== undefined && text.includes(',') && isCompactDate(fraction)) {
		return false;
	}
	const milliseconds = fraction === undefined ? 0 : +fraction.slice(0, 3).padEnd(3, '0');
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
	if (s.charCodeAt(4) !== DASH || s.charCodeAt(7) !== DASH || s.charCodeAt(13) !== COLON || s.charCodeAt(16) !== COLON) {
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
		if (s.charCodeAt(19) !== DOT) {
			return false;
		}
		const msHi = num2(s, 20);
		const msLo = s.charCodeAt(22) - ZERO;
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

// The templates of a date with separators, and of one with a time behind it, by what comes first and the separator
const templatesWith = (time) => ({
	dayDots: format_types[`DD.MM.YYYY${time}`],
	dayDashes: format_types[`DD-MM-YYYY${time}`],
	yearDots: format_types[`YYYY.MM.DD${time}`],
	yearDashes: format_types[`YYYY-MM-DD${time}`],
});
const DATES = templatesWith('');
const DATES_WITH_HOURS = templatesWith(' HH');
const DATES_WITH_MINUTES = templatesWith(' HH:mm');
const DATES_WITH_SECONDS = templatesWith(' HH:mm:ss');

/**
 * Claims a date with separators and a 4-digit year, with or without a time behind it. With minutes, hours 24-29 are the next day.
 *
 * @param {KkDate} kk
 * @param {string} s
 * @param {number} probe2 - charCodeAt(2)
 * @param {number} probe4 - charCodeAt(4)
 * @param {Object<string, string|undefined>} templates - for its length, see templatesWith()
 * @returns {boolean} false when it does not match its template
 */
function claimDate(kk, s, probe2, probe4, templates) {
	const isDayFirst = probe2 === DOT || probe2 === DASH;
	let template;
	if (isDayFirst) {
		template = probe2 === DOT ? templates.dayDots : templates.dayDashes;
	} else if (probe4 === DOT || probe4 === DASH) {
		template = probe4 === DOT ? templates.yearDots : templates.yearDashes;
	}
	if (template === undefined || !isValid(s, template)) {
		return false;
	}
	const year = cc4(s, isDayFirst ? 6 : 0);
	const month = cc2(s, isDayFirst ? 3 : 5);
	const day = cc2(s, isDayFirst ? 0 : 8);
	const len = s.length;
	kk.date =
		len > 10
			? localFromFields(year, month - 1, day, cc2(s, 11), len > 13 ? cc2(s, 14) : 0, len > 16 ? cc2(s, 17) : 0, 0)
			: localFromDay(year, month - 1, day);
	kk.detected_format = template;
	return true;
}

/**
 * Claims a date with a 2-digit year, "DD(sep)MM(sep)YY[ HH:mm[:ss]]": day first like the 4-digit
 * templates. A date that does not exist (April 31) may be written in another order: not claimed.
 *
 * @param {KkDate} kk
 * @param {string} s
 * @param {number} probe2 - charCodeAt(2)
 * @param {Object<string, string|undefined>} templates - for its length, see templatesWith()
 * @returns {boolean} false when it does not match its template
 */
function claimShortYear(kk, s, probe2, templates) {
	const template = probe2 === DOT ? templates.dayDots : templates.dayDashes;
	if ((probe2 !== DOT && probe2 !== DASH) || !isValid(s, template)) {
		return false;
	}
	const day = cc2(s, 0);
	const month = cc2(s, 3);
	const year = fullYear(cc2(s, 6));
	if (!isRealDate(year, month, day)) {
		return false;
	}
	const len = s.length;
	kk.date = len > 8 ? localFromFields(year, month - 1, day, cc2(s, 9), cc2(s, 12), len > 14 ? cc2(s, 15) : 0, 0) : localFromDay(year, month - 1, day);
	kk.detected_format = template;
	return true;
}

/**
 * Claims "YYYYMMDD" and "YYYYMMDDHHmmss". Digits alone need a 4-digit year ("240115" can be YYMMDD, DDMMYY or a plain
 * number).
 *
 * @param {KkDate} kk
 * @param {string} s
 * @param {string} template
 * @returns {boolean} false when it does not match the template
 */
function claimDigits(kk, s, template) {
	if (!isValid(s, template)) {
		return false;
	}
	const year = cc4(s, 0);
	const month = cc2(s, 4);
	const day = cc2(s, 6);
	kk.date = s.length === 14 ? localFromFields(year, month - 1, day, cc2(s, 8), cc2(s, 10), cc2(s, 12), 0) : localFromDay(year, month - 1, day);
	kk.detected_format = template;
	return true;
}

/**
 * Claims "YYYY-DD-MM", for a text that is no YYYY-MM-DD. A day the month does not have may be a month: like "04-31-2024",
 * such a text is no date.
 *
 * @param {KkDate} kk
 * @param {string} s
 * @returns {boolean}
 */
function claimYearDayMonth(kk, s) {
	const template = format_types['YYYY-DD-MM'];
	if (!isValid(s, template) || !isRealDate(cc4(s, 0), cc2(s, 8), cc2(s, 5))) {
		return false;
	}
	kk.date = localFromDay(cc4(s, 0), cc2(s, 8) - 1, cc2(s, 5));
	kk.detected_format = template;
	return true;
}

/**
 * Numeric date shapes ("-" / "." separated and compact digits), dispatched by length and
 * separator position. With a 2-digit year only the day-first shapes are claimed.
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
		case 19:
			return claimDate(kk, s, probe2, probe4, DATES_WITH_SECONDS);
		case 16:
			return claimDate(kk, s, probe2, probe4, DATES_WITH_MINUTES);
		case 13:
			return claimDate(kk, s, probe2, probe4, DATES_WITH_HOURS);
		case 10:
			// (years "YYYY.MM.DD" does not have, "2300.01.15", are read by parseLooseText())
			return probe4 === DASH ? claimYearDayMonth(kk, s) : claimDate(kk, s, probe2, probe4, DATES);
		case 17:
			return claimShortYear(kk, s, probe2, DATES_WITH_SECONDS);
		case 14:
			return claimShortYear(kk, s, probe2, DATES_WITH_MINUTES) || claimDigits(kk, s, format_types.YYYYMMDDHHmmss);
		case 8:
			return claimShortYear(kk, s, probe2, DATES) || claimDigits(kk, s, format_types.YYYYMMDD);
		case 7:
			if (probe4 !== DASH || !isValid(s, format_types['YYYY-MM'])) {
				return false;
			}
			kk.date = localFromDay(cc4(s, 0), cc2(s, 5) - 1, 1);
			kk.detected_format = format_types['YYYY-MM'];
			return true;
		default:
			return false;
	}
}

/**
 * Milliseconds of a numeric input. A number whose integer part has up to 10 digits (-9999999999 to 9999999999: the years 1653 to
 * 2286, on both sides of 1970 the same) is Unix seconds (1700000000.5 is 1700000000500 ms), any other
 * milliseconds. What is behind the milliseconds is cut off, as in a text: 23:59:59.9999995 is not the next day.
 *
 * @param {number} value - a finite number
 * @returns {number}
 */
function timestampToMs(value) {
	const whole = Math.trunc(value);
	if (whole >= 1e10 || whole <= -1e10) {
		return value;
	}
	// The product can be on the wrong side of a whole number (1073748534.758 * 1000 is a little less than 1073748534758). So the seconds of
	// the nearest millisecond are compared with the value: they are the same number when it was written with three digits
	const nearest = Math.round(value * 1000);
	return nearest / 1000 > value ? nearest - 1 : nearest;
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

module.exports = {
	MERIDIEM_SRC,
	isCompactDate,
	parseTimeOnly,
	isTimeText,
	parseTimeText,
	parseIsoExact,
	parseNumericDate,
	timestampToMs,
	parseTimestampNumber,
};
