// Notations that only differ in a detail from one kk-date reads.

const { isDigitCode } = require('../core/digits');
const { MERIDIEM_SRC } = require('./numeric');

// A bare "+3" is none of them: it can be a number of days. Nor is "est": it can be an estimate
const ZONE_SRC = '(?:UTC?|GMT|utc?|gmt)(?:[+-]\\d{1,2}(?::?\\d{2})?)?|[+-]\\d{2}:?\\d{2}|[Zz]|[ECMP][SD]T';

// Each of them only changes a text once: the result is read like any other text, and must not come back here for ever
const SPELLINGS = [
	// "23 Aug 2024 10:30:00,123" (log4j). (What starts like ISO 8601 has been read, unless there is no such day.)
	[/^((?!\d{4}-\d\d-\d\d)[^:]*\d:[0-5]\d:[0-5]\d),(?=\d)/, '$1.'],
	// "Aug 23 2024 10:30AM" (SQL Server), "2024-08-23 2:30 p.m.": behind a date, like in a time alone
	[new RegExp(`(\\d:[0-5]\\d(?::[0-5]\\d(?:[.:]\\d+)?)?)${MERIDIEM_SRC}`, 'i'), '$1 $2m'],
	// "10:30 (UTC)", "10:30:00 (GMT+5:30)": a timezone behind the time, as Intl writes it in Uzbek
	[new RegExp(`(\\d:[0-5]?\\d(?:[:.,]\\d+){0,2}(?: ?[AaPp]\\.?[Mm]\\.?)?) ?\\( ?(${ZONE_SRC}) ?\\)$`), '$1 $2'],
	// "23/Aug/2024:10:30:00 +0300": the log format of web servers (Apache, nginx)
	[/^(\d\d\/[a-z]{3}\/\d{4}):(?=\d\d:\d\d:\d\d(?: |$))/i, '$1 '],
	// "2024:08:23 10:30:00": photos (Exif)
	[/^(\d{4}):(\d\d):(\d\d) (?=\d\d:\d\d:\d\d)/, '$1-$2-$3 '],
	// "20240823103000Z": certificates and LDAP (GeneralizedTime of ASN.1)
	[/^(\d{8})(?=\d{6}(?:[.,]\d+)?(?:Z|[+-]\d{4})$)/, '$1T'],
];

/**
 * @param {string} text - one that could not be read
 * @returns {string|null} the same as kk-date reads it, null when there is no other notation of it
 */
function otherSpelling(text) {
	if (text.indexOf(':') === -1 && !isDigitCode(text.charCodeAt(13))) {
		return null; // (only the last one has no colon)
	}
	let other = text;
	for (const [regex, replacement] of SPELLINGS) {
		other = other.replace(regex, replacement);
	}
	return other === text ? null : other;
}

module.exports = { otherSpelling };
