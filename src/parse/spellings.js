// Notations that only differ in a detail from one kk-date reads.

const { isDigitCode } = require('../core/digits');
const { MERIDIEM_SRC } = require('./numeric');

// A bare "+3" is none of them: it can be a number of days. Nor is "est": it can be an estimate
// (no timezone is further from UTC than 14 hours)
const OFFSET_SRC = '(?:[Uu][Tt][Cc]|UT|[Gg][Mm][Tt])(?: ?[+-](?:0?\\d|1[0-4])(?::?[0-5]\\d)?)?|[+-](?:0\\d|1[0-4]):?[0-5]\\d|[Zz]';
const US_ZONE_SRC = '[ECMP][SD]T|[ecmp]dt|[cmp]st';
const TIME_SRC = '\\d:[0-5]?\\d(?:[:.,]\\d+){0,2}(?: ?[AaPp]\\.?[Mm]\\.?)?';

// "5 Jan 10:00:00,2021": four digits behind the comma are the year, if there is none in front of the time
const isYearBehindTime = (digits, front) => /^(?:19|20)\d\d$/.test(digits) && !/\d{4}/.test(front);

// Each of them only changes a text once: the result is read like any other text, and must not come back here for ever
const SPELLINGS = [
	// "23 Aug 2024 10:30:00,123" (log4j). (What starts like ISO 8601 has been read, unless there is no such day.)
	[/^((?!\d{4}-\d\d-\d\d)[^:]*\d:[0-5]\d:[0-5]\d),(\d+)/, (all, front, digits) => (isYearBehindTime(digits, front) ? all : `${front}.${digits}`)],
	// "20240823 9:30": behind a date, one digit is enough
	[/^(\d{8}) (?=\d:)/, '$1 0'],
	// "Aug 23 2024 10:30AM" (SQL Server), "2024-08-23 2:30 p.m.": behind a date, like in a time alone
	[new RegExp(`(\\d:[0-5]\\d(?::[0-5]\\d(?:[.:]\\d+)?)?)${MERIDIEM_SRC}`, 'i'), '$1 $2m'],
	// "10:30 (UTC)", "10:30:00 (GMT+5:30)": a timezone behind the time, as Intl writes it in Uzbek
	[new RegExp(`(${TIME_SRC}) ?\\( ?(${OFFSET_SRC}|${US_ZONE_SRC}) ?\\)$`), '$1 $2'],
	// "23/Aug/2024:10:30:00 +0300": the log format of web servers (Apache, nginx)
	[/^(\d\d\/[a-z]{3}\/\d{4}):(?=\d\d:\d\d:\d\d(?: |$))/i, '$1 '],
	// "2024:08:23 10:30:00": photos (Exif)
	[/^(\d{4}):(\d\d):(\d\d) (?=\d\d:\d\d:\d\d)/, '$1-$2-$3 '],
	// "20240823103000Z": certificates and LDAP (GeneralizedTime of ASN.1). (Without seconds, "202408231030-0012" is rather an order.)
	[/^(\d{8})(?=\d{6}(?:[.,]\d+)?(?:Z|[+-]\d{4})$|\d{4}Z$)/, '$1T'],
];

const OFFSET_IN_COMMENT_REGEX = new RegExp(`${TIME_SRC} ?\\( ?(?:${OFFSET_SRC}) ?\\)$`);

/**
 * Whether a text has an offset between parentheses behind its time, "10:30 (UTC)", which otherSpelling() puts outside of them.
 *
 * @param {string} text
 * @returns {boolean}
 */
const hasOffsetInComment = (text) => OFFSET_IN_COMMENT_REGEX.test(text);

/**
 * @param {string} text - one that could not be read
 * @returns {string|null} the same as kk-date reads it, null when there is no other notation of it
 */
function otherSpelling(text) {
	if (text.indexOf(':') === -1 && !isDigitCode(text.charCodeAt(11))) {
		return null; // (only the last one has no colon)
	}
	let other = text;
	for (const [regex, replacement] of SPELLINGS) {
		other = other.replace(regex, replacement);
	}
	return other === text ? null : other;
}

const ISO_AND_ZONE_REGEX = new RegExp(
	`^(\\d{4}-\\d\\d-\\d\\d)T(\\d\\d:\\d\\d(?::\\d\\d(?:[.,]\\d+)?)?) (?=\\(?(?:${OFFSET_SRC}|${US_ZONE_SRC})\\)?$)`,
);

/**
 * "2024-08-23T10:30:00 UTC", a space in front of the timezone, with another one instead of the T.
 *
 * @param {string} text
 * @returns {string|null} null when it is no such text
 */
function withoutT(text) {
	const match = ISO_AND_ZONE_REGEX.exec(text);
	return match === null ? null : `${match[1]} ${match[2].replace(',', '.')} ${text.slice(match[0].length)}`;
}

module.exports = { otherSpelling, withoutT, hasOffsetInComment };
