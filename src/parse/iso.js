// The notations of ISO 8601 with a time, a week or the day of a year, as Temporal and other libraries read them, and what RFC 3339
// (leap seconds) and RFC 9557 (a timezone and other notes in brackets) add. The most frequent ones have faster ways, see
// detect.js and numeric.js.

const { isDigitCode } = require('../core/digits');
const { SPACE, PLUS, COMMA, DASH, DOT, ZERO, COLON, UPPER_T, UPPER_W, UPPER_Z, OPENING_BRACKET } = require('../core/characters');
const { WHOLE_MINUTE_OFFSETS_FROM, DAY_MS, HOUR_MS, MINUTE_MS } = require('../core/numbers');
const { civilFromDays, daysFromCivil, isRealDate, isoWeeksInYear, weekdayOf } = require('../calendar/fields');
const { checkTimezone, offsetAt } = require('../timezone/offset');
const { wallClockToInstant, resolveWallClock, dayToInstant } = require('../timezone/wall-clock');
const { followSystemTimezone } = require('../timezone/system');
const { localFromFields, localFromDay, isStrictParse, noteMismatch, disambiguationOfParse } = require('./capture');
const { isNoOffset } = require('./text-rules');

const isLetter = (code, upper) => code === upper || code === upper + 32;

// No timezone is further from UTC (see namesRealDate in text-rules.js)
const MAX_OFFSET_MS = 14 * HOUR_MS;

// What the readers below found in a text. They return where it goes on, or -1.
const read = {
	year: 0,
	month: 0,
	day: 0,
	// whether the date has a month and a day of it, instead of a week or the day of the year
	isCalendarDate: false,
	// whether a time can be left out behind the date
	isComplete: false,
	// whether there can be a space instead of the T in front of it
	takesSpace: false,
	hour: 0,
	minute: 0,
	second: 0,
	ms: 0,
	// in milliseconds, null when there is none
	offset: null,
	hasOffsetSeconds: false,
	// Z and -00:00 say that the time is in UTC, and nothing about the clocks at the place (RFC 9557, section 2)
	isOffsetUnknown: false,
};

/**
 * @param {string} text
 * @param {number} from
 * @param {number} to
 * @returns {number} -1 when these are not all digits
 */
function numberAt(text, from, to) {
	let value = 0;
	for (let i = from; i < to; i++) {
		const code = text.charCodeAt(i);
		if (!isDigitCode(code)) {
			return -1;
		}
		value = value * 10 + code - ZERO;
	}
	return value;
}

/**
 * YYYY-MM-DD, YYYYMMDD, YYYY-Www, YYYYWww, YYYY-Www-D, YYYYWwwD, YYYY-DDD, YYYYDDD; with six digits and a sign for the year of the first
 * two. The date has to exist.
 *
 * @param {string} text
 * @returns {number}
 */
function readDate(text) {
	const first = text.charCodeAt(0);
	const isExpanded = first === PLUS || first === DASH;
	const end = isExpanded ? 7 : 4;
	const digits = numberAt(text, isExpanded ? 1 : 0, end);
	if (digits === -1 || (digits === 0 && first === DASH)) {
		return -1; // (the year -000000 does not exist)
	}
	const year = first === DASH ? -digits : digits;
	const hasDashes = text.charCodeAt(end) === DASH;
	const at = hasDashes ? end + 1 : end;
	if (text.charCodeAt(at) === UPPER_W && !isExpanded) {
		return readWeekDate(text, at + 1, year, hasDashes);
	}
	let count = 0;
	while (count < 5 && isDigitCode(text.charCodeAt(at + count))) {
		count++;
	}
	if (count === 3 && !isExpanded) {
		return readOrdinalDate(text, at, year);
	}
	if (count !== (hasDashes ? 2 : 4) || (hasDashes && text.charCodeAt(at + 2) !== DASH)) {
		return -1;
	}
	const dayAt = hasDashes ? at + 3 : at + 2;
	read.year = year;
	read.month = numberAt(text, at, at + 2);
	read.day = numberAt(text, dayAt, dayAt + 2);
	read.isCalendarDate = true;
	read.isComplete = false; // (they have been read before, those with digits only from 1700 to 2199)
	// "53240811 10:30" is rather a number and a time, and "0023-10-11 12:13" is in 2023 for Date, but in the year 23 for Temporal. (The first day of
	// the year 1 is what Go, .NET and SQL Server print for a time that was never set)
	read.takesSpace = isExpanded || (hasDashes ? year >= 100 || text.startsWith('0001-01-01') : isUsualYear(year));
	return isRealDate(year, read.month, read.day) ? dayAt + 2 : -1;
}

/**
 * Sets the date from the number of its day, which is one of the calendar whatever notation it had.
 *
 * @param {number} days - from 1970-01-01
 * @param {boolean} isComplete
 */
function setDay(days, isComplete) {
	const civil = civilFromDays(days);
	read.year = civil >> 9;
	read.month = (civil >> 5) & 15;
	read.day = civil & 31;
	read.isCalendarDate = false;
	read.isComplete = isComplete;
	read.takesSpace = false;
}

// A week alone: the years of the other formats of numbers (YYYY-MM, YYYYMMDD). "1250W12" is rather a number of something else.
const isUsualYear = (year) => year >= 1700 && year <= 2199;

function readWeekDate(text, at, year, hasDashes) {
	const week = numberAt(text, at, at + 2);
	if (week < 1 || week > isoWeeksInYear(year)) {
		return -1;
	}
	let end = at + 2;
	let weekday = 1;
	const hasWeekday = text.charCodeAt(end) === DASH ? hasDashes : !hasDashes && isDigitCode(text.charCodeAt(end));
	if (hasWeekday) {
		end += hasDashes ? 2 : 1;
		weekday = numberAt(text, end - 1, end);
		if (weekday < 1 || weekday > 7) {
			return -1;
		}
	} else if (end !== text.length) {
		return -1; // a time needs a day
	}
	// 4 January is always in the first week
	const january4 = daysFromCivil(year, 0, 4);
	const monday = january4 - ((weekdayOf(january4) + 6) % 7);
	setDay(monday + (week - 1) * 7 + weekday - 1, isUsualYear(year));
	return end;
}

function readOrdinalDate(text, at, year) {
	const day = numberAt(text, at, at + 3);
	const january1 = daysFromCivil(year, 0, 1);
	if (day < 1 || day > daysFromCivil(year + 1, 0, 1) - january1) {
		return -1;
	}
	// (without a time, "2024-001" is rather the number of an order or an invoice)
	setDay(january1 + day - 1, false);
	return at + 3;
}

/**
 * HH, HH:mm, HHmm, HH:mm:ss, HHmmss, the last two with a fraction of a second.
 *
 * @param {string} text
 * @param {number} from
 * @param {boolean} needsColons - behind a space: "20240823 1030" are two numbers
 * @returns {number}
 */
function readTime(text, from, needsColons) {
	read.hour = numberAt(text, from, from + 2);
	read.minute = 0;
	read.second = 0;
	read.ms = 0;
	let at = from + 2;
	let fraction = 0;
	const separator = text.charCodeAt(at) === COLON ? 1 : 0;
	if (separator === 1 || isDigitCode(text.charCodeAt(at))) {
		read.minute = numberAt(text, at + separator, at + separator + 2);
		at += separator + 2;
		if (separator === 1 ? text.charCodeAt(at) === COLON : isDigitCode(text.charCodeAt(at))) {
			read.second = numberAt(text, at + separator, at + separator + 2);
			at += separator + 2;
			const mark = text.charCodeAt(at);
			if (mark === DOT || mark === COMMA) {
				const start = ++at;
				for (let scale = 100; isDigitCode(text.charCodeAt(at)); at++, scale /= 10) {
					const digit = text.charCodeAt(at) - ZERO;
					fraction += digit;
					read.ms += scale >= 1 ? digit * scale : 0;
				}
				if (at === start) {
					return -1;
				}
			}
		}
	}
	const { hour, minute, second } = read;
	const isInRange = hour >= 0 && minute >= 0 && minute <= 59 && second >= 0 && second <= 60;
	const isInDay = hour < 24 || (hour === 24 && minute === 0 && second === 0 && fraction === 0);
	return isInRange && isInDay && !(needsColons && separator === 0) ? at : -1;
}

/**
 * Z, ±HH, ±HH:mm, ±HHmm, ±HH:mm:ss, ±HHmmss. (The offsets of the 19th century have seconds, java.time and Python write them.)
 *
 * @param {string} text
 * @param {number} at
 * @returns {number} the same place when there is none
 */
function readOffset(text, at) {
	const sign = text.charCodeAt(at);
	read.offset = null;
	read.hasOffsetSeconds = false;
	read.isOffsetUnknown = false;
	if (isLetter(sign, UPPER_Z)) {
		read.offset = 0;
		read.isOffsetUnknown = true;
		return at + 1;
	}
	if (sign !== PLUS && sign !== DASH) {
		return at;
	}
	const hours = numberAt(text, at + 1, at + 3);
	let end = at + 3;
	let minutes = 0;
	let seconds = 0;
	const separator = text.charCodeAt(end) === COLON ? 1 : 0;
	if (separator === 1 || isDigitCode(text.charCodeAt(end))) {
		minutes = numberAt(text, end + separator, end + separator + 2);
		end += separator + 2;
		read.hasOffsetSeconds = separator === 1 ? text.charCodeAt(end) === COLON : isDigitCode(text.charCodeAt(end));
		if (read.hasOffsetSeconds) {
			seconds = numberAt(text, end + separator, end + separator + 2);
			end += separator + 2;
		}
	}
	if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59 || seconds < 0 || seconds > 59) {
		return -1;
	}
	const offset = (hours * 3600 + minutes * 60 + seconds) * 1000;
	read.offset = sign === DASH && offset !== 0 ? -offset : offset;
	read.isOffsetUnknown = sign === DASH && offset === 0;
	return end;
}

// The brackets of RFC 9557: at first a timezone or an offset, then notes, each of them with an exclamation mark when it must not
// be ignored. (Keys that start with an underscore are for experiments, and everybody else has to reject them.)
const SUFFIX_REGEX =
	/^(?:\[!?([A-Za-z._][\w.+-]*(?:\/[A-Za-z._][\w.+-]*)*|[+-](?:[01]\d|2[0-3])(?::?[0-5]\d)?)\])?((?:\[!?[a-z][a-z\d_-]*=[A-Za-z\d]+(?:-[A-Za-z\d]+)*\])*)$/;
const NOTE_REGEX = /\[(!?)([^=]+)=([^\]]+)\]/g;
const GREGORIAN_REGEX = /^(?:gregory|iso8601)$/i;

/**
 * The timezone in the brackets behind a date. What a note says about the calendar has no effect: the date in the text is always
 * one of the Gregorian calendar, and so is what kk-date displays. A calendar that must not be ignored is an error, unless
 * it is this one, and so is every other note that must not be ignored.
 *
 * @param {string} suffix
 * @returns {string|null|undefined} null when there is none, undefined for a suffix that is not right
 */
function readSuffix(suffix) {
	const match = SUFFIX_REGEX.exec(suffix);
	if (match === null) {
		return undefined;
	}
	const notes = [...match[2].matchAll(NOTE_REGEX)];
	const calendars = notes.filter(([, , key]) => key === 'u-ca');
	for (const [, mark, key, value] of notes) {
		if (mark !== '' && (key !== 'u-ca' || calendars.length > 1 || !GREGORIAN_REGEX.test(value))) {
			return undefined;
		}
	}
	const zone = match[1] ?? null;
	return zone === null || isOffset(zone) || isTimezone(zone) ? zone : undefined;
}

const isOffset = (zone) => zone.charCodeAt(0) === PLUS || zone.charCodeAt(0) === DASH;

function isTimezone(name) {
	try {
		return checkTimezone(name);
	} catch {
		return false;
	}
}

/**
 * The instant of a wall clock whose timezone is in the text, like Temporal.ZonedDateTime.from() reads it.
 *
 * @param {number} wall - UTC-encoded
 * @param {string} zone - a name or an offset
 * @param {boolean} hasTime - a date alone is its first moment, whatever the option disambiguation says
 * @returns {number} NaN when the text also has an offset, and the timezone another one then
 */
function instantInZone(wall, zone, hasTime) {
	const { offset, hasOffsetSeconds, isOffsetUnknown } = read;
	if (offset !== null && isOffsetUnknown) {
		return wall;
	}
	if (isOffset(zone)) {
		// (not left to Intl: engines before 2023 take no offsets)
		readOffset(zone, 0);
		return offset === null || offset === read.offset ? wall - read.offset : Number.NaN;
	}
	followSystemTimezone();
	if (offset === null) {
		if (!hasTime) {
			return dayToInstant(zone, wall);
		}
		const disambiguation = disambiguationOfParse();
		return disambiguation === 'compatible' ? wallClockToInstant(zone, wall) : resolveWallClock(zone, wall, disambiguation);
	}
	const instant = wall - offset;
	if (hasOffsetSeconds || instant >= WHOLE_MINUTE_OFFSETS_FROM) {
		return offsetAt(zone, instant) === offset ? instant : Number.NaN;
	}
	// Temporal rounds an offset with seconds to minutes: "+01:56" is +01:55:52, Istanbul before 1880. (The instant can lie on the
	// other side of a change by these seconds.) Of two instants with the same text, it is the first one, also when only the offset of the
	// second one is a whole number of minutes: "1952-10-15T23:59:50-11:20[Pacific/Niue]" is at -11:19:40, before the change to -11:20.
	for (const near of [instant - MINUTE_MS, instant + MINUTE_MS]) {
		const exact = offsetAt(zone, near);
		const rounded = Math.sign(exact) * Math.round(Math.abs(exact) / MINUTE_MS) * MINUTE_MS;
		if (rounded === offset && offsetAt(zone, wall - exact) === exact) {
			return wall - exact;
		}
	}
	return Number.NaN;
}

/**
 * Whether a second with the number 60 can be a leap second: they are only inserted at the end of a month in UTC (RFC 3339, section 5.7).
 *
 * @param {number} ms - an instant in the second before, or a wall clock
 * @returns {boolean}
 */
function isBeforeNewMonth(ms) {
	const next = new Date(ms + 1000);
	return next.getUTCDate() === 1 && next.getUTCHours() === 0 && next.getUTCMinutes() === 0 && next.getUTCSeconds() === 0;
}

/**
 * @param {string} text
 * @param {number} at - a T or a space, behind the date
 * @returns {number} where it goes on, -1 when this is no time
 */
function readTimeAndOffset(text, at) {
	const hasSpace = text.charCodeAt(at) === SPACE;
	const behindTime = readTime(text, at + 1, hasSpace);
	if (behindTime === -1) {
		return -1;
	}
	// "2024-08-23 10:30:00 +0300"
	const start = hasSpace && text.charCodeAt(behindTime) === SPACE ? behindTime + 1 : behindTime;
	const end = readOffset(text, start);
	return end === start && start !== behindTime ? -1 : end;
}

function readNoTime() {
	read.hour = 0;
	read.minute = 0;
	read.second = 0;
	read.ms = 0;
	read.offset = null;
}

/**
 * Reads a text in one of these notations. With an offset or a timezone it is an instant ('ISO8601'), else a wall clock.
 * A leap second is the one before it, which Date and Temporal do not tell apart.
 *
 * @param {KkDate} kk
 * @param {string} text
 * @returns {boolean} false when it is none, or when there is no such date (for the caller to try the other ways); a text whose offset
 * is not that of its timezone is claimed as an Invalid Date, and so is a range of times
 */
function parseIso(kk, text) {
	// (seen at once: "4.8.2024", "2024-8-3" and "2024-8-23" are none)
	if (!isDigitCode(text.charCodeAt(3)) || !isDigitCode(text.charCodeAt(6)) || text.length === 9) {
		return false;
	}
	let at = readDate(text);
	if (at === -1) {
		return false;
	}
	const separator = text.charCodeAt(at);
	const hasTime = (separator === SPACE && read.takesSpace) || isLetter(separator, UPPER_T);
	let zone = null;
	if (hasTime) {
		at = readTimeAndOffset(text, at);
		if (at === -1) {
			return false;
		}
	} else {
		if (!read.isComplete && separator !== OPENING_BRACKET) {
			return false;
		}
		readNoTime();
	}
	if (at !== text.length) {
		zone = text.charCodeAt(at) === OPENING_BRACKET && read.isCalendarDate ? readSuffix(text.slice(at)) : undefined;
		if (zone === undefined) {
			return false;
		}
	}
	const { year, month, day, hour, minute, ms, offset } = read;
	const isLeapSecond = read.second === 60;
	const second = isLeapSecond ? 59 : read.second;
	if (offset === null && zone === null) {
		if (isLeapSecond && !(hour === 23 && minute === 59 && !isRealDate(year, month, day + 1))) {
			return false;
		}
		kk.date = hasTime ? localFromFields(year, month - 1, day, hour, minute, second, ms) : localFromDay(year, month - 1, day);
		return true;
	}
	const wall = daysFromCivil(year, month - 1, day) * DAY_MS + hour * HOUR_MS + minute * MINUTE_MS + second * 1000 + ms;
	const time = zone === null ? wall - offset : instantInZone(wall, zone, hasTime);
	if (isLeapSecond && !isBeforeNewMonth(time)) {
		return false;
	}
	if (isStrictParse() && Math.abs(wall - time) > MAX_OFFSET_MS && (zone === null || isOffset(zone))) {
		noteMismatch(); // (one with a name had it: Manila was 15:56 behind UTC until 1844)
	}
	kk.date = new Date(isNoOffset(text, offset === null ? null : offset / 1000, year) ? Number.NaN : time);
	kk.detected_format = 'ISO8601';
	return true;
}

module.exports = { parseIso };
