// Notations that only differ in a detail from one kk-date reads.

const { SLASH } = require('../core/characters');
const { isDigitCode } = require('../core/digits');
const { latinDigits, withPlainSigns } = require('../core/signs');
const { isRealDate } = require('../calendar/fields');
const { MERIDIEM_SRC, isCompactDate } = require('./numeric');
const { isAbbreviationOf } = require('./zone-remark');
const { fullYear } = require('./text-rules');

// A bare "+3" is none of them: it can be a number of days. Nor is "est": it can be an estimate
// (no timezone is further from UTC than 14 hours)
const OFFSET_SRC = '(?:[Uu][Tt][Cc]|UT|[Gg][Mm][Tt])(?: ?[+-](?:0?\\d|1[0-4])(?::?[0-5]\\d)?)?|[+-](?:0\\d|1[0-4]):?[0-5]\\d|[Zz]';
const US_ZONE_SRC = '[ECMP][SD]T|[ecmp]dt|[cmp]st';
const TIME_SRC = '\\d:[0-5]?\\d(?:[:.,]\\d+){0,2}(?: ?[AaPp]\\.?[Mm]\\.?)?';

// "5 Jan 10:00:00,2021": four digits behind the comma are the year, if there is none in front of the time
const isYearBehindTime = (digits, front) => /^(?:19|20)\d\d$/.test(digits) && !/\d{4}/.test(front);

// "2024-02-30": with a comma behind the seconds, a day that does not exist is an error, like in every notation of ISO 8601
const isNoDayOfIso = (text) => /^\d{4}-\d\d-\d\d/.test(text) && !isRealDate(+text.slice(0, 4), +text.slice(5, 7), +text.slice(8, 10));

// Whether the name behind an offset, if there is one, is that of a timezone that has it: "+0200 CEST", "+0300 +03"
function isSameOffset(zone, sign, hours, minutes) {
	if (zone === undefined || zone === `${sign}${hours}${minutes}` || (minutes === '00' && zone === `${sign}${hours}`)) {
		return true;
	}
	return isAbbreviationOf(zone, (sign === '-' ? -1 : 1) * (+hours * 60 + +minutes));
}

// "240812101530Z": the other time of certificates (UTCTime, YYMMDDHHMMSSZ), which has as many digits. It has to be 10:15:30 on 12 August 2024, and
// not a day in the year 2408, so that neither is read when both could be meant ("200812101530Z")
const UTC_TIME_REGEX = /^\d\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?:[01]\d|2[0-3])[0-5]\d[0-5]\dZ$/;

// Each of them only changes a text once: the result is read like any other text, and must not come back here for ever
const SPELLINGS = [
	// "2024:08:23 10:30:00": photos (Exif)
	[/^(\d{4}):(\d\d):(\d\d) (?=\d\d:\d\d:\d\d)/, '$1-$2-$3 '],
	// "23 Aug 2024 10:30:00,123" (log4j), "2024-08-23 10:30:00,123 UTC"
	[
		/^([^:]*\d:[0-5]\d:[0-5]\d),(\d+)(?![/.-]?\d)/,
		(all, front, digits) =>
			isYearBehindTime(digits, front) || (isCompactDate(digits) && !/\d{4}/.test(front)) || isNoDayOfIso(front) ? all : `${front}.${digits}`,
	],
	// "20240823 9:30", "2024-08-23 7:30:45.5 +00:00:00" (Rust): behind a date, one digit is enough
	[/^(\d{8}|\d{4}-\d\d-\d\d) (?=\d:)/, '$1 0'],
	// "2024-08-23 09:30:45 +0200 CEST m=+0.005" (Go): the second notation of the offset, and the clock of the program
	[
		/^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d+)? ([+-])(\d\d)(\d\d))(?: ([A-Z][A-Zh]{2,4}|[+-]\d\d(?:\d\d)?))?( m=[+-]\d+\.\d+)?$/,
		(all, front, sign, hours, minutes, zone) => (isSameOffset(zone, sign, hours, minutes) ? front : all),
	],
	// "Di 12 Mär 07:30:45 2024", strftime("%c") in the languages of Europe
	[/^([^\d:]*\d{1,2}\.? [^\d:]+) (\d\d:\d\d(?::\d\d)?(?: (?:UTC|GMT)(?:[+-]\d{1,2})?)?) (\d{4})$/, '$1 $3 $2'],
	// "Aug 23 2024 10:30AM" (SQL Server), "2024-08-23 2:30 p.m.": behind a date, like in a time alone
	[new RegExp(`(\\d:[0-5]\\d(?::[0-5]\\d(?:[.:]\\d+)?)?)${MERIDIEM_SRC}`, 'i'), '$1 $2m'],
	// "10:30 (UTC)", "10:30:00 (GMT+5:30)": a timezone behind the time, as Intl writes it in Uzbek
	[new RegExp(`(${TIME_SRC}) ?\\( ?(${OFFSET_SRC}|${US_ZONE_SRC}) ?\\)$`), '$1 $2'],
	// "10:30, 23 August 2024 (UTC)", "10:30, 23. Aug. 2024 (CEST)": the signatures of Wikipedia
	// (without the lookahead, the PM of "5:37 pm; 23 August 2024 (UTC)" would go to the date)
	[new RegExp(`^(\\d?${TIME_SRC})[,;]? (?![AaPp]\\.? ?[Mm])([^:()]*\\d{4}) (\\([^()]*\\))$`), '$2 $1 $3'],
	[new RegExp(`^(\\d?${TIME_SRC}), (?=[^:]*\\d{4}$)`), '$1 '],
	// "23/Aug/2024:10:30:00 +0300": the log format of web servers (Apache, nginx)
	[/^(\d\d)([-/])([a-z]{3})\2(\d{4}|\d\d):(?=\d\d:\d\d:\d\d(?: |$))/i, '$1$2$3$2$4 '],
	// "10NOV05:03:49:19", "10NOV2005:03:49:19.123": SAS (DATETIME)
	[/^(0?[1-9]|[12]\d|3[01])([a-z]{3})(\d{4}|\d\d):(?=\d\d:\d\d(?::\d\d(?:\.\d+)?)?$)/i, '$1 $2 $3 '],
	// "20240823103000Z": certificates and LDAP (GeneralizedTime of ASN.1). "20240823103000.123456": DICOM, HL7, and a time of MySQL as a number
	[/^(\d{8})(?=\d{6}(?:[.,]\d+)?(?:Z|[+-]\d{4})$|\d{6}[.,]\d+$)/, '$1T'],
	// The same without seconds. ("202408231030-0012" is rather an order)
	[/^((?:1[7-9]|2[01])\d{6})(\d{4})Z$/, (all, date, time) => (UTC_TIME_REGEX.test(all) ? all : `${date}T${time}Z`)],
];

const OFFSET_IN_COMMENT_REGEX = new RegExp(`${TIME_SRC} ?\\( ?(?:${OFFSET_SRC}) ?\\)$`);

/**
 * Whether a text has an offset between parentheses behind its time, "10:30 (UTC)", which otherSpelling() puts outside of them.
 *
 * @param {string} text
 * @returns {boolean}
 */
const hasOffsetInComment = (text) => OFFSET_IN_COMMENT_REGEX.test(text);

// "10:30", and "kl. 10.30" in Danish
const HAS_TIME_REGEX = /\d:|(?:^|[^\d.])\d{1,2}[.\u066b]\d\d(?![\d.])/;
// The ids of timezones with a number
const ID_IN_FRONT_REGEX = /^\[?(Etc\/GMT(?:0|\+(?:\d|1[0-2])|-(?:\d|1[0-4]))|GMT0|EST5EDT|CST6CDT|MST7MDT|PST8PDT)\]?:? (?=\S)/i;

/**
 * "[EST5EDT] 5 January 2024 09:05" with the id of the timezone behind the date, as its number is none of the date.
 *
 * @param {string} text
 * @returns {string} without the id when there is no time, as a date is the same in every timezone; the same text when it has none in front
 */
function withIdBehind(text) {
	// (each of them has a slash or a number behind three letters, and a bracket can be in front)
	const canBeId = [3, 4].some((at) => text.charCodeAt(at) === SLASH || isDigitCode(text.charCodeAt(at)));
	const id = canBeId ? ID_IN_FRONT_REGEX.exec(text) : null;
	if (id === null) {
		return text;
	}
	const date = text.slice(id[0].length);
	if (ID_IN_FRONT_REGEX.test(date)) {
		return text; // (one: the text comes back here for each of them)
	}
	return HAS_TIME_REGEX.test(latinDigits(withPlainSigns(date))) ? `${date} (${id[1]})` : date;
}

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

// No text of a date comes close to this length
const MAX_LENGTH = 128;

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
	// (a day that does not exist is an error in all notations of ISO 8601 Date does not read)
	if (match === null || !isRealDate(+text.slice(0, 4), +text.slice(5, 7), +text.slice(8, 10))) {
		return null;
	}
	return `${match[1]} ${match[2].replace(',', '.')} ${text.slice(match[0].length)}`;
}

// (with more than a year, which has to be alone: "[10:30]" is a part of a list in some programming languages)
const ENCLOSED_REGEX = /^(?=.*\d{4})(?:"([^"]{8,})"|'([^']{8,})'|\[([^[\]]{8,})\])$/;

/**
 * '"2024-08-23 10:30:00"' and "[23/Aug/2024:10:30:00 +0300]", as they stand in a CSV file or a log.
 *
 * @param {string} text
 * @returns {string} what is between the quotation marks or brackets around it, or the same text
 */
function withoutQuotes(text) {
	const match = ENCLOSED_REGEX.exec(text);
	return match === null ? text : (match[1] ?? match[2] ?? match[3]);
}

// "at" in front of a time, in the languages of Europe, in Turkish, Indonesian and Vietnamese, and what stands behind it
const AT_SRC = `(?:${[
	'at|@|um|om|à|às|ás|alle ore|alle|ore|a las?|a les|la|saat|klo|kell|kl|klockan|klokken|klukkan|o godz|godz|o|ob|v|ve|vo|u',
	'у|в|во|във|о|об|στις|στη|pukul|jam|lúc|plkst|në',
].join('|')})\\.?`;
const AT_REGEX = new RegExp(`^(.*?[\\d\\p{L}.]),? ${AT_SRC} (?=\\d{1,2}:[0-5]\\d)`, 'iu');
const AT_AT_END_REGEX = new RegExp(`(?:^| )${AT_SRC}$`, 'iu');
// Times, and not the offsets behind them
const TIMES_REGEX = /(?:^|[^\d:+-])\d{1,2}:[0-5]\d/g;
// (" H" is a timezone of RFC 822)
const HOUR_WORD_REGEX = /( \d{1,2}:[0-5]\d(?::[0-5]\d)?)(?: ?(?:[Uu]hr|UHR|[Uu]ur|UUR|[Hh]rs?|HRS?|[Hh]s|HS|h)|H)\.?$/;

/**
 * "23.08.2024 um 10:30 Uhr" and "15 Ocak saat 14:30" without the words that belong to a time.
 *
 * @param {string} text
 * @returns {string} the same text when it has none, and when it has no other number than the time ("9:30 Uhr")
 */
function withoutTimeWords(text) {
	// (the result comes back here: the words of ten times would be taken away in ten parses, and two times are no date)
	if (text.length > MAX_LENGTH || (text.match(TIMES_REGEX)?.length ?? 0) > 1) {
		return text;
	}
	const behind = HOUR_WORD_REGEX.exec(text);
	const isBehindDate = behind !== null && /\d/.test(text.slice(0, behind.index));
	const time = isBehindDate ? text.slice(0, behind.index) + behind[1] : text;
	const at = AT_REGEX.exec(time);
	// (once: "at at at 10:30" would come back here for every one of them)
	return at === null || AT_AT_END_REGEX.test(at[1]) ? time : `${at[1]} ${time.slice(at[0].length)}`;
}

// (readDateText() knows such a year behind a name that starts like the English one)
const YEAR_WITH_APOSTROPHE_REGEX = /^([^\p{L}'’‘]*\p{L}[\p{L}\p{M}. ]*?) ?['’‘](\d\d)$/u;

/**
 * "Eki '24" and "15 Ağustos ’24" with the four digits of the year.
 *
 * @param {string} text
 * @returns {string|null} null when there is no such year behind a word at the end
 */
function withFullYear(text) {
	const match = text.length > MAX_LENGTH ? null : YEAR_WITH_APOSTROPHE_REGEX.exec(text);
	return match === null ? null : `${match[1]} ${fullYear(+match[2])}`;
}

module.exports = { otherSpelling, withIdBehind, withoutT, withoutQuotes, withoutTimeWords, withFullYear, hasOffsetInComment };
