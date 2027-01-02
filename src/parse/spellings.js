// Notations that only differ in a detail from one kk-date reads.

const { SLASH } = require('../core/characters');
const { isDigitCode } = require('../core/digits');
const { late, LETTER_REGEX } = require('../core/letters');
const { MAX_DATE_LENGTH } = require('../core/numbers');
const { latinDigits, withPlainSigns } = require('../core/signs');
const { getDayOfWeek, isRealDate } = require('../calendar/fields');
const {
	irregularNamesIn,
	isCommonMonth,
	isOwnWeekday,
	isWordOfTime,
	languageOfParse,
	languagesOfMonths,
	weekdaysOfName,
} = require('../locale/names');
const { nameOfUtc } = require('../timezone/names');
const { hasTimesWithDots } = require('../locale/date-patterns');
const { MERIDIEM_SRC, isCompactDate } = require('./numeric');
const { isAbbreviationOf } = require('./zone-remark');
const { fullYear, isDayName } = require('./text-rules');
const { hasSizeOfDate, isOwnPeriod, periodNamed } = require('./word-order');

// A bare "+3" is none of them: it can be a number of days. Nor is "est": it can be an estimate
// (no timezone is further from UTC than 14 hours)
const OFFSET_SRC = '(?:[Uu][Tt][Cc]|UT|[Gg][Mm][Tt])(?: ?[+-](?:0?\\d|1[0-4])(?::?[0-5]\\d)?)?|[+-](?:0\\d|1[0-4]):?[0-5]\\d|[Zz]';
const US_ZONE_SRC = '[ECMP][SD]T|[ecmp]dt|[cmp]st';
const TIME_SRC = '\\d:[0-5]?\\d(?:[:.,]\\d+){0,2}(?: ?[AaPp]\\.?[Mm]\\.?)?';
// A date in numbers that need not end with its year
const NUMBERS_SRC = '[\\d./-]+|\\d{4} \\d\\d? \\d\\d?';
// A time in front of a date with a name: "3:2" is rather a score there
const TIME_IN_FRONT_SRC = `(?:[01]?\\d|2[0-4]):[0-5]\\d(?::[0-5]\\d(?:[.,]\\d+)?)?(?: ?[AaPp]\\.? ?[Mm]\\.?)?(?: ?(?:${OFFSET_SRC}|${US_ZONE_SRC}))?`;

// "5 Jan 10:00:00,2021": four digits behind the comma are the year, if there is none in front of the time
const isYearBehindTime = (digits, front) => /^(?:19|20)\d\d$/.test(digits) && !/\d{4}/.test(front);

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

// (other than that of "20240823103000Z")
const LETTER_BUT_Z_REGEX = late(String.raw`[^\P{L}Zz]`, 'u');
const LAST_WORD_REGEX = late(String.raw`[\p{L}\p{M}]+\.?$`, 'u');
// The words of the time that are no timezone
const NO_ZONE_REGEX = /^(?:t|[ap]m)$/i;
// (in other languages than the global one, such a name can be a part of the day: "SA" is "AM" in Vietnamese)
const SHORT_WORD_REGEX = /^[a-z]{1,3}\.?$/i;
// "August-23-2024": the sign behind the name of the month is none of the name
const SIGN_BEHIND_NAME_REGEX = late(String.raw`([\p{L}.])[-/]$`, 'u');

// A text without a name in it, whatever its case is
function withoutFirst(text, name) {
	const at = text.toLowerCase().indexOf(name.toLowerCase());
	return at === -1 ? text : text.slice(0, at) + text.slice(at + name.length);
}

/**
 * Whether what is behind a time can be a date with the name of its month, and with a weekday in front of it or behind it. Any other word there
 * belongs to the time, "2:30 ÖS, 23 Ağustos 2024", "12:30 23 thg 8, 2024 SA", and must not lose it.
 *
 * @param {string} text
 * @returns {boolean}
 */
function canBeDateWithName(text) {
	if (text.length > MAX_DATE_LENGTH) {
		return false; // (the last word is looked for at each of its letters: 100,000 of them would take minutes)
	}
	const isName = (word) =>
		word === '' ||
		(!isWordOfTime(word) && !isOwnPeriod(word) && (isOwnWeekday(word) || isCommonMonth(word) || (!SHORT_WORD_REGEX.test(word) && isDayName(word))));
	// (without the names that have a number or a space in them: "tháng 8", "Thứ Sáu")
	const rest = irregularNamesIn(text, false).reduce(withoutFirst, text);
	const front = /^\D*/
		.exec(rest)[0]
		.replace(SIGN_BEHIND_NAME_REGEX, '$1')
		.split(/ ?[,،] ?/);
	const areNames = front.every((part) => isName(part) || part.split(' ').every(isName));
	const last = LAST_WORD_REGEX.exec(text)?.[0] ?? '';
	// ("14:30 23 août 2024 EST")
	const isZone = isWordOfTime(last) && !NO_ZONE_REGEX.test(last);
	const isOfDate = isName(last) || isZone || (last.endsWith('.') ? periodNamed(last, true) === undefined : !SHORT_WORD_REGEX.test(last));
	return areNames && isOfDate && /\d/.test(text) && LETTER_BUT_Z_REGEX.test(text) && !isOnOtherDay(text);
}

const DATE_WITH_SLASHES_REGEX = /^(\D+)(\d{1,2})\/(\d{1,2})\/(\d{4}|\d\d)$/;
const NAME_REGEX = late(String.raw`[\p{L}\p{M}]+(?:\.[\p{L}\p{M}]+)*\.?`, 'gu');

/**
 * Whether a date with slashes would be read month first against the weekday in front of it: "Monday 05/08/2024" is meant to be 5 August (as behind the
 * date, see parseWeekdayBehind() in detect.js).
 *
 * @param {string} text
 * @returns {boolean}
 */
function isOnOtherDay(text) {
	const [, front, first, second, digits] = DATE_WITH_SLASHES_REGEX.exec(text) ?? [];
	const year = digits?.length === 2 ? fullYear(+digits) : +digits;
	if (front === undefined || !isRealDate(year, +second, +first)) {
		return false;
	}
	const names = [...irregularNamesIn(front, false), ...front.match(NAME_REGEX)];
	const days = names.reduce((all, name) => all | weekdaysOfName(name), 0);
	return days !== 0 && (days & (1 << getDayOfWeek(year, +first, +second))) === 0;
}

// Each of them only changes a text once: the result is read like any other text, and must not come back here for ever
const SPELLINGS = [
	// "2024:08:23 10:30:00": photos (Exif)
	[/^(\d{4}):(\d\d):(\d\d) (?=\d\d:\d\d:\d\d)/, '$1-$2-$3 '],
	// "23 Aug 2024 10:30:00,123" (log4j), "2024-08-23 10:30:00,123 UTC"
	[
		/^([^:]*\d:[0-5]\d:[0-5]\d),(\d+)(?![/.-]?\d)/,
		(all, front, digits) => (isYearBehindTime(digits, front) || (isCompactDate(digits) && !/\d{4}/.test(front)) ? all : `${front}.${digits}`),
	],
	// "20240823 9:30", "2024-08-23 7:30:45.5 +00:00:00" (Rust): behind a date, one digit is enough
	[/^(\d{8}|\d{4}-\d\d-\d\d) (?=\d:)/, '$1 0'],
	// "20240823 10:30 UTC", "20240823 2:30 PM": with the dashes it is read with everything that can be behind it
	[late(String.raw`^((?:1[7-9]|2[01])\d\d)(\d\d)(\d\d) (?=\d\d:\d\d[^-]*[\p{L}(])`, 'u'), '$1-$2-$3 '],
	// "2024-08-23 09:30:45 +0200 CEST m=+0.005" (Go): the second notation of the offset, and the clock of the program
	[
		/^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d+)? ([+-])(\d\d)(\d\d))(?: ([A-Z][A-Zh]{2,4}|[+-]\d\d(?:\d\d)?))?( m=[+-]\d+\.\d+)?$/,
		(all, front, sign, hours, minutes, zone) => (isSameOffset(zone, sign, hours, minutes) ? front : all),
	],
	// "Di 12 Mär 07:30:45 2024", strftime("%c") in the languages of Europe, and "Cum Ağu 23 10:30:00 2024", in the order of C. (Two numbers only with
	// a name that has one: "Tháng 5 24 05:30:15 1998")
	[
		/^([^\d:]*(\d\d? )?\d{1,2}\.?(?: [^\d:]+)?) (\d\d:\d\d(?::\d\d)?(?: (?:UTC|GMT)(?:[+-]\d{1,2})?)?) (\d{4})$/,
		(all, date, number, time, year) => (number === undefined || irregularNamesIn(date, false).some(isCommonMonth) ? `${date} ${year} ${time}` : all),
	],
	// "Aug 23 2024 10:30AM" (SQL Server), "2024-08-23 2:30 p.m.": behind a date, like in a time alone
	[new RegExp(`(\\d:[0-5]\\d(?::[0-5]\\d(?:[.:]\\d+)?)?)${MERIDIEM_SRC}`, 'i'), '$1 $2m'],
	// "10:30 (UTC)", "10:30:00 (GMT+5:30)": a timezone behind the time, as Intl writes it in Uzbek
	[new RegExp(`(${TIME_SRC}) ?\\( ?(${OFFSET_SRC}|${US_ZONE_SRC}) ?\\)$`), '$1 $2'],
	// "10:30, 23 August 2024 (UTC)", "10:30, 23. Aug. 2024 (CEST)": the signatures of Wikipedia
	// (without the lookahead, the PM of "5:37 pm; 23 August 2024 (UTC)" would go to the date)
	[
		new RegExp(`^(\\d?${TIME_SRC})[,;]? (?![AaPp]\\.? ?[Mm])([^:()]*\\d{4}|${NUMBERS_SRC}) (\\([^()]*\\))$`),
		(all, time, date, remark) => (LETTER_REGEX.test(date) && !canBeDateWithName(date) ? all : `${date} ${time} ${remark}`),
	],
	[new RegExp(`^(\\d?${TIME_SRC}), (?=[^:]*\\d{4}$)`), '$1 '],
	// ("3:2, 2024-08-23" is rather the score of a match)
	[new RegExp(`^(?!\\d\\d?:\\d,)(\\d?${TIME_SRC}), (?=(?:${NUMBERS_SRC})$)`), '$1 '],
	// "23/Aug/2024:10:30:00 +0300": the log format of web servers (Apache, nginx). (Longer names are those of withEnglishMonth())
	[/^(\d\d)([-/])([a-z]{3,9})\2(\d{4}|\d\d):(?=\d\d:\d\d:\d\d(?: |$))/i, '$1$2$3$2$4 '],
	// "10NOV05:03:49:19", "10NOV2005:03:49:19.123": SAS (DATETIME)
	[/^(0?[1-9]|[12]\d|3[01])([a-z]{3,9})(\d{4}|\d\d):(?=\d\d:\d\d(?::\d\d(?:\.\d+)?)?$)/i, '$1 $2 $3 '],
	// "20240823103000Z": certificates and LDAP (GeneralizedTime of ASN.1). "20240823103000.123456": DICOM, HL7, and a time of MySQL as a number
	[/^(\d{8})(?=\d{6}(?:[.,]\d+)?(?:Z|[+-]\d{4})$|\d{6}[.,]\d+$)/, '$1T'],
	// The same without seconds. ("202408231030-0012" is rather an order)
	[/^((?:1[7-9]|2[01])\d{6})(\d{4})Z$/, (all, date, time) => (UTC_TIME_REGEX.test(all) ? all : `${date}T${time}Z`)],
];

// These only for a text that none of the others changes: what they make of it is read as it is, if it can be
const LATE_SPELLINGS = [
	// "14:30, 23 Ağustos 2024", "2:30 PM 23 de agosto de 2024 (viernes)": behind the date, a time is read in every language
	[
		new RegExp(`^(${TIME_IN_FRONT_SRC})[,;،]? (?![AaPp]\\.? ?[Mm])([^:()]+?)( \\([^()]*\\))?$`),
		(all, time, date, remark = '') => (canBeDateWithName(date) ? `${date} ${time}${remark}` : all),
	],
	// "23 Ağustos 2024, 10:30 Cuma": the weekday is read directly behind the date
	[
		new RegExp(`^([^:]*\\d),? (${TIME_IN_FRONT_SRC}),? ([^\\d\\s.,:;/(-][^\\d,:(]*)$`),
		(all, date, time, name) => (LETTER_BUT_Z_REGEX.test(date) && isOwnWeekday(name) && !isWordOfTime(name) ? `${date} ${name} ${time}` : all),
	],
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
	if (text.indexOf(':') === -1 && !/^\d{12}/.test(text)) {
		return null; // (only the last two have no colon)
	}
	let other = text;
	for (const spellings of [SPELLINGS, LATE_SPELLINGS]) {
		for (const [regex, replacement] of spellings) {
			other = other.replace(regex, replacement);
		}
		if (other !== text) {
			return other;
		}
	}
	return null;
}

// (not behind a score: "3:2 (2:1) 23.08.2024")
const REMARK_IN_FRONT_REGEX = /^(?!\d\d?:\d\D)([^()]*?) ?(\([^()]*\)) ([^()]*)$/;

/**
 * "(Cuma) 23 Ağustos 2024 10:30" and "10:30 (UTC) 23 août 2024" with the remark behind the date, where it is read in every language. (Only for a text
 * with a time: see withEnglishMonth() for the others)
 *
 * @param {string} text
 * @returns {string|null} null when there is no remark, or more than one, or nothing behind it
 */
function withRemarkBehind(text) {
	const match = text.length > MAX_DATE_LENGTH || !HAS_TIME_REGEX.test(text) ? null : REMARK_IN_FRONT_REGEX.exec(text);
	return match === null ? null : `${match[1]} ${match[3]} ${match[2]}`;
}

const ISO_AND_ZONE_REGEX = new RegExp(
	`^(\\d{4}-\\d\\d-\\d\\d)T(\\d\\d:\\d\\d(?::\\d\\d(?:[.,]\\d+)?)?) (?=\\(?(?:${OFFSET_SRC}|${US_ZONE_SRC}|TS\u0130)\\)?$)`,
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

// (with more than a year, which has to be alone: "[10:30]" is a part of a list in some programming languages)
const ENCLOSED_REGEX = /^(?=["'[].*\d{4})(?:"([^"]{8,})"|'([^']{8,})'|\[([^[\]]{8,})\])$/;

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
const AT_REGEX = late(String.raw`^(.*?[\d\p{L}.]),? ${AT_SRC} (?=\d{1,2}:[0-5]\d)`, 'iu');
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
	// (the result comes back here: the words of ten times would be taken away in ten parses, and two times are no date. Without a time, there are no
	// words of one)
	if (text.length > MAX_DATE_LENGTH || text.match(TIMES_REGEX)?.length !== 1) {
		return text;
	}
	const behind = HOUR_WORD_REGEX.exec(text);
	const isBehindDate = behind !== null && /\d/.test(text.slice(0, behind.index));
	const time = isBehindDate ? text.slice(0, behind.index) + behind[1] : text;
	const at = AT_REGEX.exec(time);
	// (once: "at at at 10:30" would come back here for every one of them)
	return at === null || AT_AT_END_REGEX.test(at[1]) ? time : `${at[1]} ${time.slice(at[0].length)}`;
}

// Words that stand only in front of the time of a clock. (Behind "um" and "at" there can be a price: these need "Uhr" and "pm" behind the time)
const CLOCK_SRC = 'klo|kl|klockan|klokken|pukul|jam|saat|(?:o )?godz|alle ore';
// "23.8.2024, 14.05.07", "fre. 23.8.2024 kl. 14.05", "2024-08-23 2.05.07 PM GMT+5:30", "23.08.2024 um 14.05 Uhr", and nothing else. (A number in
// a remark can be that of an offset with another name than GMT: "(ග්‍රිමවේ+5.30)")
const TIME_WITH_DOTS_REGEX = new RegExp(
	[
		'^(?<date>\\D*(?:\\d{1,2}(?<sign>[.-])\\d{1,2}\\2(?:\\d{4}|(?<shortYear>\\d\\d))|\\d{4}([./-])\\d{1,2}\\4\\d{1,2})),? ',
		`(?:(?<clock>${CLOCK_SRC})\\.? ?|(?<at>at|um) )?(?<time>(?:[01]?\\d|2[0-3])\\.[0-5]\\d(?:\\.[0-5]\\d(?:,\\d{1,3})?)?)`,
		'(?: ?(?<half>[ap]\\.? ?m\\.?)| (?<hour>Uhr)| (?!UTC|GMT|TS\u0130)(?<period>[^\\d(]{1,12}?))?',
		'(?<zone> ?(?:TS\u0130|(?:UTC|GMT)(?: ?[-+\u2212]\\d{1,2}(?::?[0-5]\\d)?)?))?(?<remark> ?\\((?:[^()\\d]*|(?:UTC|GMT)[^()]*)\\))?$',
	].join(''),
	'i',
);

const TIME_BEFORE_UHR_REGEX = / (?:[01]?\d|2[0-3])\.[0-5]\d(?:\.[0-5]\d)?(?= Uhr(?:$|[ ,]))/;
// "8.30", "16.30" and "1.14.05", but not "23.08.2024"
const NUMBER_LIKE_TIME_REGEX = /(?:\d+\.)+\d+/g;
const withColonsInTime = (time) => time.replace(/\./g, ':');

/**
 * A text with colons in its time instead of dots, and without the word in front of this, when it has nothing but such a time behind a date in
 * numbers. "23.8.2024 14.05" can have a price, and "23.8.2024, 14.05.07" a second date. So something has to say that it is a time: a word, AM or PM
 * or a timezone next to it; or the global language, when Intl writes times so in it. (With slashes, a date is month first, and no American writes
 * such a time: those stay no date, "23/8/2024, 14.05.07" in Indonesian as well)
 *
 * @param {string} text
 * @returns {string} the same text when it is anything else
 */
function withColons(text) {
	const match = text.includes('.') ? TIME_WITH_DOTS_REGEX.exec(text) : null;
	if (match === null) {
		// "3. Oktober 2024 um 14.05 Uhr". (Not "8.30 - 16.30 Uhr")
		const isShort = text.length <= MAX_DATE_LENGTH && text.includes('Uhr');
		return isShort && text.match(NUMBER_LIKE_TIME_REGEX)?.length === 1 ? text.replace(TIME_BEFORE_UHR_REGEX, withColonsInTime) : text;
	}
	const { date, sign, shortYear, clock, at, time, half, hour, period, zone = '', remark = '' } = match.groups;
	const isMarked = half !== undefined || hour !== undefined;
	const isSure = clock !== undefined || isMarked || zone !== '';
	if ((at !== undefined && !isMarked) || (period !== undefined && !isOwnPeriod(period))) {
		return text;
	}
	// ("23.08.24, 17.05.07" are two dates as well, and "24-08-23" can be one of 2024)
	if (shortYear === undefined ? !isSure && !hasTimesWithDots(languageOfParse()) : !isSure || sign === '-') {
		return text;
	}
	const words = half ?? period;
	return `${date} ${withColonsInTime(time).replace(',', '.')}${words === undefined ? '' : ` ${words}`}${zone}${remark}`;
}

// (readDateText() knows such a year behind a name that starts like the English one, unless there are double quotation marks around both)
const YEAR_WITH_APOSTROPHE_REGEX = late(String.raw`^(["']?)([^\p{L}"'’‘]*\p{L}[\p{L}\p{M}. ]*?) ?['’‘](\d\d)\1?$`, 'u');

/**
 * "Eki '24" and "15 Ağustos ’24" with the four digits of the year, also from between quotation marks: "'Eki '24'".
 *
 * @param {string} text
 * @returns {string|null} null when there is no such year behind a word at the end
 */
function withFullYear(text) {
	const match = text.length > MAX_DATE_LENGTH ? null : YEAR_WITH_APOSTROPHE_REGEX.exec(text);
	return match === null ? null : `${match[2]} ${fullYear(+match[3])}`;
}

const OFFSET_AND_GMT_REGEX = / ([-+]\d{1,2}(?::[0-5]\d)?) GMT$/;
// "Türkiye Saati ile", the time of Turkey: three hours ahead of UTC all year since 7 September 2016, and only in summer before
const TURKISH_TIME_REGEX = /(^|[ (])TS\u0130(?=$|[ ,)])/;
const TURKISH_TIME_SINCE = Date.UTC(2016, 8, 6, 21);

const hasTurkishTime = (text) => TURKISH_TIME_REGEX.test(text);

/**
 * A text with a time whose timezone is written as Intl does it since CLDR 49, with the timezone as it was before: "TSİ" (Turkish) is "GMT+3", also in
 * front of the time and between parentheses; "-5 GMT" in Portuguese "GMT-5" (in other languages, these can be two timezones), and "TU" in French
 * "UTC". The last one is the name this Intl has in the global language or in one that has the month; Malayalam writes it in front of the time.
 *
 * @param {string} text
 * @returns {string} the same text when it has none of them
 */
function withUsualTimezone(text) {
	if (text.length > MAX_DATE_LENGTH || !/\d:\d\d/.test(latinDigits(text))) {
		return text;
	}
	if (hasTurkishTime(text)) {
		return text.replace(TURKISH_TIME_REGEX, '$1GMT+3');
	}
	const ofMonths = languagesOfMonths(text, true);
	// ("15 de jan. de 2024", but not "15 Jan 2024")
	const isPortuguese = /^pt\b/.test(languageOfParse()) || (ofMonths.includes('pt') && (!ofMonths.includes('en') || text.includes(' de ')));
	if (isPortuguese && OFFSET_AND_GMT_REGEX.test(text)) {
		return text.replace(OFFSET_AND_GMT_REGEX, ' GMT$1');
	}
	// (not for a list of names: Intl would be asked in every language that has one of them)
	for (const language of hasSizeOfDate(text) ? new Set([languageOfParse(), ...ofMonths]) : []) {
		const name = nameOfUtc(language);
		const at = name === 'UTC' ? -1 : `${text} `.indexOf(` ${name} `);
		if (at !== -1) {
			return `${text.slice(0, at)} UTC${text.slice(at + 1 + name.length)}`;
		}
	}
	return text;
}

module.exports = {
	OFFSET_SRC,
	US_ZONE_SRC,
	otherSpelling,
	withIdBehind,
	withRemarkBehind,
	withoutT,
	withoutQuotes,
	withoutTimeWords,
	withColons,
	withFullYear,
	withUsualTimezone,
	hasTurkishTime,
	TURKISH_TIME_SINCE,
	hasOffsetInComment,
};
