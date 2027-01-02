// Auto-detection: picks the parser for a string input by its shape, not by trying the templates in turn.
//
// parseStringInput() looks at the length and at a few separator positions, in this order: YYYY-MM-DD,
// a bare time, ISO 8601 (iso.js), the numeric templates (numeric.js), a date with a month name in any supported
// language (text-date.js). What is left is read like V8's own parser does (date-text.js), and only taken when
// the text really names that date (text-rules.js). The engine is never asked: the standard leaves such texts to each of them.
// At last, a text can be a date in the order and with the words of another language (word-order.js).

const { cc2, cc4, isDigitCode } = require('../core/digits');
const { DASH, DOT, COLON, UPPER_T, UPPER_W, UPPER_Z } = require('../core/characters');
const { late, LETTER_REGEX, WORD_REGEX } = require('../core/letters');
const { MAX_TEXT_LENGTH, MAX_DATE_LENGTH } = require('../core/numbers');
const { hasOtherDigits, latinDigits, withPlainSigns } = require('../core/signs');
const { getDayOfWeek, isUsualYear } = require('../calendar/fields');
const {
	composed,
	configuredLanguage,
	endsWithCommonName,
	irregularNamesIn,
	isCommonMonth,
	isEnglishWord,
	isValidDayName,
	isWordOfTime,
	monthOfText,
	ownWeekdays,
	weekdaysOfName,
} = require('../locale/names');
const { isValid } = require('../validate');
const { matchesWithKnownNames, parseTemplateFields } = require('../validate/template-fields');
const { isWhiteSpaceCode, readDateText, wallClockOfText } = require('./date-text');
const {
	fullYear,
	dayFirstText,
	monthOfWord,
	isRangeOfMonths,
	isNoOffset,
	withoutWeekday,
	withoutDaysLikeMonths,
	monthOfTwo,
	namesDayOf,
	withPlainMonth,
	isMonthUnclear,
	missingDatePart,
	hasYearInComment,
	hasOtherTimezone,
	namesRealDate,
	withoutPadding,
	goesOnBehindNul,
} = require('./text-rules');
const { localFromFields, localFromDay, lastParsedDay, parseToday, isStrictParse, noteMismatch, checkDay, forgetMismatch } = require('./capture');
const { parseTimeOnly, parseTimeText, parseIsoExact, parseNumericDate } = require('./numeric');
const { parseIso } = require('./iso');
const {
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
} = require('./spellings');
const { isDayNameBehind, tryParseTextDate, withEnglishMonth } = require('./text-date');
const { parseForcedTemplate } = require('./forced-template');
const { readWords, hourOfPeriod, isOwnPeriod, withoutPeriod, withOwnWords } = require('./word-order');
const { DAY, MONTH, YEAR, WEEKDAY, isGap } = require('../locale/date-patterns');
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
const ZERO_PADDED_DAY_AFTER_WEEKDAY = late(String.raw`^[\p{L}\p{M}]+, 0\d `, 'u');
// "23 नवंबर 27": in front of a year of two digits, tryParseTextDate only knows names without combining marks
const TWO_DIGIT_DAY_REGEX = /^(?:0[1-9]|[12]\d|3[01]) /;
// "15 January GMT" has no weekday
const ZONE_AT_END_REGEX = / (?:GMT|UTC?|Z|[ECMP][SD]T)$/i;
// "ven. 23 août 2024,", from a list. (One: the text comes back for each of them.) And the period of a sentence behind a date with a
// time: "23.08.2024 10:30." (behind the seconds, it can be a fraction that was cut off)
const SIGN_AT_END_REGEX = /(?:[^\s,],|\S \d{1,2}:[0-5]\d\.)$/;
const withoutLastSign = (text) => (SIGN_AT_END_REGEX.test(text) ? text.slice(0, -1) : text);
// The only one of them that can start with a letter
const TEXT_TEMPLATES_WITH_WEEKDAY = ['dddd, DD MMMM YYYY'];
const FOUR_DIGITS_REGEX = /\d{4}/;

/**
 * Whether the year of a text is one without a format, see isUsualYear(). Next to the ordinal of a day, every one is: "1st Jan 0050".
 *
 * @param {string} template - that could be the one of the text
 * @param {string} date
 * @returns {boolean} true also when it has none, or one of two digits
 */
function hasUsualYear(template, date) {
	const year = FOUR_DIGITS_REGEX.exec(date);
	return year === null || template === 'Do MMM YYYY' || isUsualYear(+year[0]);
}

/**
 * Texts tryParseTextDate declined. One with the shape of a text template names a month kk-date does
 * not know: it is invalid, except after a weekday name and before a zero-padded day, which 5.0
 * handed to the engine ("Monday, 05 Febr 2024": readDateText() knows the abbreviations of English names).
 * Or it is a date without a year (see CAN_HIDE_MONTH), or what looks like a weekday is a timezone.
 *
 * @param {KkDate} kk
 * @param {string} date
 * @param {boolean} hasSpace
 * @returns {boolean} whether the parse may be cached (see parseStringInput()); kk.date is always assigned, possibly an Invalid Date
 */
function parseOtherText(kk, date, hasSpace) {
	// (a date has a number in every notation: no name of a language has to be looked for)
	if ((!/\d/.test(date) && !hasOtherDigits(date)) || isMonthUnclear(date)) {
		kk.date = new Date(Number.NaN);
		return true;
	}
	const text = withOwnWords(composed(withColon(withColons(date))));
	if (text !== date) {
		return parseStringInput(kk, text);
	}
	const templates = isDigitCode(date.charCodeAt(0)) ? TEXT_TEMPLATES : TEXT_TEMPLATES_WITH_WEEKDAY;
	const template = hasSpace
		? templates.find((candidate) => format_types_regex_cache.get(candidate).test(date) && hasUsualYear(candidate, date))
		: undefined;
	const isLoose =
		template === undefined ||
		(template === 'dddd, DD MMMM YYYY' && ZERO_PADDED_DAY_AFTER_WEEKDAY.test(date)) ||
		(template === 'YYYY MMM DD' && TWO_DIGIT_DAY_REGEX.test(date)) ||
		(template === 'DD MMMM dddd' && ZONE_AT_END_REGEX.test(date));
	if (isLoose) {
		parseLooseText(kk, date);
	} else {
		const english = withEnglishMonth(date);
		if (english !== null) {
			return parseStringInput(kk, english); // ("5 Octo 2024")
		}
		kk.date = new Date(Number.NaN);
		if (CAN_HIDE_MONTH.has(template) && irregularNamesIn(date, false).some(isCommonMonth)) {
			parseIrregularNames(kk, date);
		}
	}
	if (Number.isNaN(kk.date.getTime()) && !parseWords(kk, date, 'all')) {
		// "5 Ιαν 2024, 2:07 π.μ. UTC"
		forgetMismatch();
		const english = withEnglishWords(date, 'all');
		const read = english === null ? null : readDateText(english);
		if (read !== null && missingDatePart(english, read, english) === null) {
			assignDate(kk, english, read);
			return true;
		}
		const plain = withoutTimeWords(withoutQuotes(withPlainSigns(withoutLastSign(date))));
		return plain === date ? parseNewerTimezone(kk, date) : parseStringInput(kk, plain);
	}
	return true;
}

/**
 * "23 Ağustos 2024 10:30 TSİ", "23 de agosto de 2024 às 10:30 -5 GMT", "23 août 2024 à 10:30 TU": see withUsualTimezone(). Comes last: nothing else reads
 * them, but for "(TSİ)" where this is the timezone of the text, also before 2016.
 *
 * @param {KkDate} kk - with an invalid date, which stays when it is another text
 * @param {string} text
 * @returns {boolean} whether the parse may be cached (see parseStringInput())
 */
function parseNewerTimezone(kk, text) {
	const usual = withUsualTimezone(text);
	if (usual === text) {
		return true;
	}
	forgetMismatch();
	const isCacheable = parseStringInput(kk, usual);
	if (kk.date.getTime() < TURKISH_TIME_SINCE && hasTurkishTime(text)) {
		kk.date = new Date(Number.NaN);
	}
	return isCacheable;
}

// "23.08.2024 г." and "23.08.2024 р.": Bulgarian, Russian and Ukrainian have the abbreviation of "year" behind it
const YEAR_WORD_REGEX = /^(\d{1,2}\.(?:0?[1-9]|1[0-2])\.\d{4}) ?[гр]\.?(?:,? (\d{1,2}:\d{2}(?::\d{2})?))?$/i;

// The orders of the templates of parseIrregularNames(), as the numbers of word-order.js
const TEMPLATE_ORDERS = new Set(
	[
		[DAY, MONTH, YEAR],
		[DAY, MONTH, YEAR, WEEKDAY],
		[WEEKDAY, DAY, MONTH, YEAR],
		[YEAR, MONTH, DAY],
		[DAY, MONTH, WEEKDAY],
		[DAY, MONTH],
		[MONTH, YEAR],
	].map((parts) => parts.join('')),
);
const COMMA_AND_YEAR_REGEX = /, \d{4}/;
const PERIOD_BEHIND_DAY_REGEX = /\d\./;
const YEAR_AT_END_REGEX = /\d{4}$/;
// "15 févr. 2024", "15. Okt. 2024", "ven., 15 févr. 2024", "23 tháng 8 2024", "févr. 2024": for these there is no need to try anything else
const ONE_NAME_REGEX =
	/^(?:(?:\D+ )?\d{1,2} (?:[^\s\d,]+|\D+ \d{1,2})(?: \d{4})?|\d{1,2}\. [^\s\d,]+ \d{4}|[^\s\d,]+ \d{4}|\d{4} [^\s\d,]+ \d{1,2})$/;
// "August 23rd, 2024", "23rd of August", "August 23, 2024 at 10:30 PM"
const ENGLISH_REGEX = /\d(?:st|nd|rd|th)(?![a-z])| (?:of|at) /i;

// What parseWords() has read, null for a text something else has read
let lastWords = null;
// The English text withEnglishDate() has made of one, each of whose words belongs to the date in its language; else null
let lastEnglish = null;

/**
 * Notes a weekday that is not that of the date, for a strict parse.
 *
 * @param {Object} read - see readWords()
 * @param {number} year
 * @param {number} day
 */
function checkWeekday({ weekday, month }, year, day) {
	if (isStrictParse() && weekday !== null) {
		const days = weekday.value | weekdaysOfName(weekday.name);
		if ((days & (1 << getDayOfWeek(year, month, day))) === 0) {
			noteMismatch();
		}
	}
}

/**
 * A date in the order and with the words of its language (see word-order.js), and with a time as the language writes it.
 *
 * @param {KkDate} kk
 * @param {string} text
 * @param {'en'|'common'|'all'} languages
 * @param {boolean} [isTemplateTried] - else a text of the common languages that one of the templates can read is left to it
 * @returns {boolean} false when it is none
 */
function parseWords(kk, text, languages, isTemplateTried = false) {
	const read = readWords(text, languages);
	if (read === null || (languages === 'common' && !isTemplateTried && canBeTemplate(read, text))) {
		return false;
	}
	const day = read.day === 0 ? 1 : read.day;
	const year = read.year === 0 ? parseToday().year : read.year;
	checkWeekday(read, year, day);
	kk.date = read.time === null ? localFromDay(year, read.month - 1, day) : localFromFields(year, read.month - 1, day, ...read.time, 0);
	lastWords = read;
	return true;
}

// Whether a date without words can be one parseIrregularNames() reads, which has a template for it. None has a comma in front of the
// year, and only "Do MMM YYYY" a period behind the day
function canBeTemplate({ pattern, time }, text) {
	if (time !== null || COMMA_AND_YEAR_REGEX.test(text)) {
		return false;
	}
	if (pattern.includes('de') && pattern.indexOf('de') === pattern.lastIndexOf('de')) {
		return irregularNamesIn(text, false).some((name) => name.startsWith('de ')); // "23 de nov." has the Catalan name "de nov."
	}
	const order = pattern.filter((item) => !isGap(item)).join('');
	return PERIOD_BEHIND_DAY_REGEX.test(text) ? order === `${DAY}${MONTH}${YEAR}` && YEAR_AT_END_REGEX.test(text) : TEMPLATE_ORDERS.has(order);
}

// A leading English ordinal day ("15th May…", "Monday, 15th May…"): readDateText() rejects the suffix but
// reads the rest. Only a leading position (optionally after a weekday name) is
// rewritten, so junk such as "foo 1st Jan 2024" keeps failing instead of being half-parsed.
const LEADING_ORDINAL_DAY_REGEX = late(String.raw`^(?:([\p{L}]+),?\s+)?(\d{1,2})(?:st|nd|rd|th)\b`, 'iu');
// A first word in front of a day, which can be a weekday
const WEEKDAY_WITHOUT_COMMA_REGEX = late(String.raw`^([\p{L}\p{M}]+)\.? (?=\d)`, 'u');
// ISO-8601 date prefix: an explicit-zone string starting with it is an ISO 8601 instant.
const ISO_DATE_PREFIX_REGEX = /^\d{4}-\d{2}-\d{2}/;

// A text date followed by a 24-hour time ("Pazartesi, 15 Ocak 2024 14:30"): readDateText()
// knows only English month names (and gives a year-less date the year 2001); kk-date's text
// templates know those of every language but no time. The suffix pattern is matched in linear time, on
// inputs of bounded length.
const TEXT_TIME_SUFFIX_REGEX = /,?\s([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;
// Everything readDateText() can read behind a date: a time and what follows it ("2:30 PM", "14:30 +03:00"), the name
// of a zone, or a remark in parentheses
const TIME_AND_ZONE_REGEX = late(String.raw`^(.+?),?\s(\d{1,2}:\d.*|(?:GMT|UTC?|Z|[ECMP][SD]T)(?![\p{L}\p{M}]).*|\(.*)$`, 'iu');
const FRONT_REGEX = /^\D*/;
// "January 15, 2024", "Jan. 15 2024"
const ENGLISH_ORDER_REGEX = new RegExp(
	`^(?:${Object.values(month_numbers)
		.map((name) => `${name}|${name.slice(0, 3)}`)
		.join('|')})\\.? \\d{1,2},? \\d{4}$`,
);
// "19 Ağustos", "23 août 2024 à"
const WORD_AT_END_REGEX = / [^\s\d]+$/;
const WORD_BEHIND_YEAR_REGEX = /\d{4} \S+$/;
const TIME_WITH_MERIDIEM_REGEX = /^\d{1,2}:\d\d(?:[:.,]\d+)* ?[ap]\.? ?m(?![a-z])/i;
// Can only be read in one way
const USUAL_DATE_REGEX = /^(?:\d{4}([.-])\d{1,2}\1\d{1,2}|\d{1,2}([.-])\d{1,2}\2\d{4}|\d{8})\.?$/;
// (a weekday can have a single character in Chinese, Japanese and Korean)
const FIRST_IDEOGRAPH = 0x2e80;
// The typographic apostrophes of "Aug ’24" and "Aug ‘24"
const APOSTROPHE_REGEX = /[’‘](?=\d\d(?!\d))/;
// detected_format values of a date-only text parse that may take a trailing time
const TEXT_DATE_FORMATS = new Set([
	'DD MMMM YYYY',
	'D MMMM YYYY',
	'Do MMM YYYY',
	'DD MMMM YYYY dddd',
	'dddd, DD MMMM YYYY',
	'DD MMMM dddd YYYY',
	'DD MMMM dddd, YYYY',
	'YYYY MMM DD',
	'DD MMMM',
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
	const plain = withIdBehind(text);
	if (plain !== text) {
		parseStringInput(kk, plain);
		return;
	}
	const isCut = goesOnBehindNul(text);
	if (!isCut && parseTextDateTime(kk, text)) {
		return;
	}
	const source = isCut ? null : dayFirstText(text);
	if (source === null) {
		kk.date = new Date(Number.NaN);
		return;
	}
	const named = source.includes('’') || source.includes('‘') ? source.replace(APOSTROPHE_REGEX, "'") : source;
	const first = readDateText(named, monthOfWord);
	const hasTime = text.indexOf(':') !== -1;
	const isOneName = first === null && !hasTime && ONE_NAME_REGEX.test(text);
	if (first === null && !isOneName) {
		const numeric = text.charCodeAt(1) === DOT || text.charCodeAt(2) === DOT ? YEAR_WORD_REGEX.exec(text) : null;
		if (numeric !== null) {
			parseStringInput(kk, numeric[2] === undefined ? numeric[1] : `${numeric[1]} ${numeric[2]}`);
			return;
		}
		if (ENGLISH_REGEX.test(text) && parseWords(kk, text, 'en')) {
			return; // (before any other language is asked for)
		}
	}
	lastEnglish = null;
	const read = readLooseText(text, named, first);
	if (read !== null) {
		assignDate(kk, lastEnglish ?? text, read, text);
		lastWords = null; // (parseWords() can have read the date alone on the way)
		return;
	}
	if (parseOtherSpelling(kk, text) || parseWeekdayBehind(kk, text)) {
		return;
	}
	if (!isOneName && (first === null || !ONE_NAME_REGEX.test(text)) && parseWords(kk, text, 'common')) {
		return; // (before the rare ones are)
	}
	const english = withEnglishMonth(text) ?? withPlainMonth(text);
	if (english !== null) {
		forgetMismatch();
		parseStringInput(kk, english);
		return;
	}
	const weekday = WEEKDAY_WITHOUT_COMMA_REGEX.exec(text);
	if (weekday !== null && !isRangeOfMonths(text) && (isValidDayName(weekday[1]) || isValidDayName(`${weekday[1]}.`))) {
		// "Cuma 23 Ağustos 2024", "ven. 23 août 2024": like "Fri 23 August 2024"
		lastWords = null;
		parseStringInput(kk, text.replace(' ', ', '));
		if (!Number.isNaN(kk.date.getTime()) && lastWords === null) {
			return;
		}
		lastWords = null;
		// (or the word is the name of a month as well: "Kam. 2024" is June in Kinyarwanda)
	}
	kk.date = new Date(Number.NaN);
	parseIrregularNames(kk, text);
}

/**
 * @param {KkDate} kk
 * @param {string} text
 * @returns {boolean} whether there is another notation of the text (see spellings.js), which was read then
 */
function parseOtherSpelling(kk, text) {
	const other = otherSpelling(text) ?? withoutPeriod(text) ?? withFullYear(text) ?? withRemarkBehind(text);
	if (other === null) {
		return false;
	}
	forgetMismatch(); // ("Di 12. Mär 07:30 UTC 2024" is no Tuesday in this year)
	parseStringInput(kk, other);
	return true;
}

// "23.08.2024 Cuma", "2024-08-23 Fri 10:30", "23.08.2024, 10:30 Cuma", "2024-08-23 10:30 +03:00 Cuma": the date, a time with or without its timezone,
// a name, and a time or a remark. (Not "12:00 Zaterdag", a Saturday in Dutch. Eight digits need a time: "20240823 Fri" is a number and a word)
const WEEKDAY_BEHIND_REGEX = new RegExp(
	`^(\\d{1,4}[./ -]+\\d{1,2}[./ -]+\\d{1,4}\\.?|\\d{8}(?=.* \\d{1,2}:))(,? \\d{1,2}:[\\d:.]*\\d(?: ?[ap]\\.?m\\.?)?(?: ?(?:${OFFSET_SRC}|${US_ZONE_SRC}|[+-]\\d\\d)(?=[ ,]))?)?,? ([^\\d\\s.,:;/(-][^,:(]*?)(,? \\d{1,2}:.*| \\(.*)?$`,
	'i',
);

/**
 * A date in numbers with its weekday behind it, or behind its time. Only names of the global language and of English are taken for one, as the short
 * ones are everyday words in others, those of dd only without a time ("SA" is "AM" in Vietnamese), and none of a single letter ("10:30 R").
 *
 * @param {KkDate} kk
 * @param {string} text
 * @returns {boolean} false when it is no such text
 */
function parseWeekdayBehind(kk, text) {
	const match = text.length > MAX_DATE_LENGTH ? null : WEEKDAY_BEHIND_REGEX.exec(text);
	if (match === null) {
		return false;
	}
	const [, date, front = '', name, behind = ''] = match;
	const isLetter = name.length === 1 && name.charCodeAt(0) < FIRST_IDEOGRAPH;
	const days = isLetter ? 0 : ownWeekdays(name, front === '' && !behind.includes(':'));
	if (days === 0) {
		return false;
	}
	forgetMismatch();
	parseStringInput(kk, date); // (alone first: with an offset, the day of the text is not kept)
	const { year, month, day } = lastParsedDay();
	const isWrong = (days & (1 << getDayOfWeek(year, month + 1, day))) === 0;
	if (isWrong && !USUAL_DATE_REGEX.test(date)) {
		// "05/08/2024 Pazartesi" is a Monday in August, and would be read month first. "23.08. 1730 Friday" has a time
		kk.date = new Date(Number.NaN);
	} else if (!Number.isNaN(kk.date.getTime()) && front + behind !== '') {
		kk.detected_format = null;
		parseStringInput(kk, `${date}${front}${behind}`);
	}
	if (isStrictParse() && isWrong) {
		noteMismatch();
	}
	return true;
}

// "Date: mar. ", but not "Meeting Mar - "
const WORD_AND_SPACE_REGEX = late(String.raw`[\p{L}\p{M}][.,]{0,2}\s$`, 'u');

/**
 * A text without the weekday between a label and its date, for one that has two names of months: "Date: mar. 5 nov. 2024" and "Reçu le mar. 5 nov.
 * 2024" were a Tuesday in French. It has to be the day of the date, as "mar" is March as well.
 *
 * @param {string} text
 * @param {DateText} read - of two months, the last one counts
 * @returns {string} the same text when there is none
 */
function withoutWeekdayBehindLabel(text, { year, month, day, monthStart, positions }) {
	const start = Math.min(monthStart, positions[0]);
	const front = text.slice(0, start);
	const label = WORD_AND_SPACE_REGEX.test(front) ? withoutDaysLikeMonths(front, getDayOfWeek(year, month, day)) : null;
	return label === null ? text : `${label}${text.slice(start)}`;
}

/**
 * @param {string} text - as it was written
 * @param {string} source - after dayFirstText()
 * @param {DateText|null} first - what readDateText() makes of it
 * @returns {DateText|null} null for a text that names no date
 */
function readLooseText(text, source, first) {
	let named = source;
	let read = first;
	let asWritten = source; // (before the name of another language becomes the English one)
	const readAs = (other) => {
		named = other ?? text;
		read = named === text ? null : readDateText(named, monthOfWord);
	};
	if (read === null) {
		// "15th May 2024 08:00", then "18 Temmuz 1971 02:38 GMT"
		readAs(withoutOrdinalSuffix(text));
		asWritten = named;
	}
	if (read === null) {
		readAs(withEnglishDate(text));
	}
	if (read !== null && read.months === 2 && (read.numbers.length === 2 || (read.lengths[0] <= 2 && !named.includes("'")))) {
		// "mar, 2 jul 2024 10:30 GMT", "mar, 2 jul" (but neither "Mar, Jul 2024" nor "Mar, Jul '24")
		const plain = withoutWeekday(named);
		const rest = plain === named ? withoutWeekdayBehindLabel(named, read) : plain;
		if (rest === named) {
			// or between them: "6 marzo mar 1990 4:16 AM" (a Tuesday, but 6 January 1990 was none: "6 Jan Mar 1990 4:16 AM")
			readAs(withEnglishDate(text));
			if (read === null || !text.match(WORD_REGEX).some((word) => namesDayOf(word, read))) {
				return null;
			}
		} else {
			named = rest;
			read = readDateText(named, monthOfWord);
		}
	}
	let missing = read === null ? 'date' : missingDatePart(named, read, text);
	if (missing === 'date' && read !== null && read.months === 0 && (read.numbers.length === 1 || irregularNamesIn(text, false).length > 0)) {
		// "Kasım 5 9:05 AM": the name was skipped, and 5 taken for the month. (It is none in "Kasım 23 9:05 AM".) "Tháng 8 23, 2024 10:30 AM": the
		// first of the three numbers belongs to the name of the month
		readAs(withEnglishDate(text));
		missing = read === null ? 'date' : missingDatePart(named, read, text);
	}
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
	const front = named.slice(0, read.start);
	const isTimeNext = named.charCodeAt(read.start + 1) === COLON || named.charCodeAt(read.start + 2) === COLON;
	if (front !== '' && isTimeNext) {
		// "PM 2:30 23 August 2024", "오후 2:30 2024-08-23" (readDateText() only knows AM and PM behind the time)
		const isOneOf24 = read.hour > 12 || TIME_WITH_MERIDIEM_REGEX.test(named.slice(read.start));
		read.hour = hourOfPeriod(FRONT_REGEX.exec(text)[0], read.hour, isOneOf24);
		if (read.hour === -1) {
			return null;
		}
	}
	if (read.monthLength === 3 && read.months === 1 && named === asWritten) {
		read.month = monthOfTwo(named, read); // (behind the part of the day, which can say what the language is)
	}
	// "10:30 (UTC)" is read by otherSpelling()
	const isElsewhere = read.offset === null && text.indexOf('(') !== -1 && hasOffsetInComment(text);
	// ("UTC, 12 Ağustos 2027 1:31 PM": the English text begins with its date)
	return isElsewhere || hasOtherTimezone(named === asWritten ? front : FRONT_REGEX.exec(text)[0], read, text) ? null : read;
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
 * @param {string} text - as it was written, or the English text withEnglishDate() has made of it
 * @param {DateText} read
 * @param {string} [source] - as it was written
 */
function assignDate(kk, text, read, source = text) {
	if (isStrictParse() && !namesRealDate(text, read, source)) {
		noteMismatch();
	}
	if (read.offset === null) {
		kk.date = read.hasTime
			? localFromFields(read.year, read.month - 1, read.day, read.hour, read.minute, read.second, read.ms)
			: localFromDay(read.year, read.month - 1, read.day);
	} else if (isNoOffset(text, read.offset, read.year)) {
		kk.date = new Date(Number.NaN);
	} else {
		checkDay(read.year, read.month, read.day);
		kk.date = new Date(wallClockOfText(read) - read.offset * 1000);
		kk.detected_format = ISO_DATE_PREFIX_REGEX.test(text) ? 'ISO8601' : 'RFC2822';
	}
}

// The text templates in the order a text is matched against them, once readDateText() has rejected it
const IRREGULAR_NAME_TEMPLATES = [
	'DD MMMM YYYY',
	'D MMMM YYYY',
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
const countWords = (text) => text.split(' ').length;
const WORDS_OF_TEMPLATES = IRREGULAR_NAME_TEMPLATES.map(countWords);
// ("32 tháng 1 23" is a wrong day, and not in 2032: without a format, a year of two digits is never in front of a name, see isOutOfOrder() in
// text-rules.js)
const YEAR_IN_FRONT_REGEX = /^\d{4} /;

/**
 * Text dates with names that are not a single word of letters, as format() prints them in some
 * languages ("15 févr. 2024", "15 tháng 1 2024").
 *
 * @param {KkDate} kk
 * @param {string} date - with single spaces
 */
function parseIrregularNames(kk, date) {
	if (date.length > MAX_DATE_LENGTH || !/\d/.test(date) || !LETTER_REGEX.test(date)) {
		return;
	}
	// (without a name of several words, a text has as many of them as its template)
	const words = irregularNamesIn(date, false).length === 0 ? countWords(date) : 0;
	const isNumberFirst = isDigitCode(date.charCodeAt(0));
	const find = (isCommonOnly) =>
		IRREGULAR_NAME_TEMPLATES.find(
			(candidate, i) =>
				(isNumberFirst || candidate[0] === 'd' || candidate[0] === 'M') &&
				(candidate[0] !== 'Y' || YEAR_IN_FRONT_REGEX.test(date)) &&
				(words === 0 || !isCommonOnly || words === WORDS_OF_TEMPLATES[i]) &&
				matchesWithKnownNames(candidate, date, isCommonOnly) &&
				hasUsualYear(candidate, date) &&
				hasDayNameBehind(candidate, date) &&
				!isWordWithoutYear(candidate, date),
		);
	// (the names of the rare languages take a fifth of a second once: "15. Dez. 2024" does not need them, nor do dates in the words of a common one)
	const common = find(true);
	if (common === undefined && parseWords(kk, date, 'common', true)) {
		return;
	}
	// (all templates have a space)
	const hasOthers = () => date.includes(' ') && irregularNamesIn(date, true).length > irregularNamesIn(date, false).length;
	const template = common ?? (hasOthers() ? find(false) : undefined);
	if (template !== undefined) {
		parseForcedTemplate(kk, date, template, fullYear);
	}
}

// Whether the weekday behind the month, in a template that has one there, is one (see isDayNameBehind)
function hasDayNameBehind(template, date) {
	if (template.startsWith('dddd') || !template.includes('dddd')) {
		return true;
	}
	const { monthName, weekday, year, day } = parseTemplateFields(template, date);
	return isDayNameBehind(weekday, monthName, year, day);
}

// Whether the month in a template without a year is a word of English: "5 here."
const isWordWithoutYear = (template, date) => !template.includes('YYYY') && isEnglishWord(parseTemplateFields(template, date).monthName);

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
	if (date.length > MAX_DATE_LENGTH || !LETTER_REGEX.test(date)) {
		return false;
	}
	const match = TEXT_TIME_SUFFIX_REGEX.exec(date);
	if (match === null || (date.endsWith(' at', match.index) && configuredLanguage() === 'en')) {
		return false; // ("August 23, 2024 at 10:30" is read in one piece)
	}
	const whole = date.slice(0, match.index).trimEnd();
	if (ENGLISH_ORDER_REGEX.test(whole)) {
		return false; // (so is "January 15, 2024 10:30": no template has the month in front of the day)
	}
	// ("23 tebax 2024 PN 2:30": the word is no weekday, but PM in Kurdish. "23 Awst 2026 am 12:30": a small "am" is "at" in Welsh)
	const word = WORD_AT_END_REGEX.exec(whole);
	const isPeriod = word !== null && word[0] !== ' am' && isOwnPeriod(word[0]);
	const front = isPeriod ? whole.slice(0, word.index).replace(/,$/, '') : whole;
	const hour = isPeriod ? hourOfPeriod(word[0], +match[1], +match[1] > 12) : +match[1];
	// ("23 August 2024 UT 14:30" is in Universal Time, though "ut" is Tuesday in Slovak)
	if (hour === -1 || (!isPeriod && word !== null && isWordOfTime(word[0].trim()))) {
		return false;
	}
	let read = null;
	if (word !== null && !isPeriod) {
		// "1 января 2026 г. в 10:30" is read in one piece, too, before all languages are asked for a weekday of the name "в" (or "v", which is
		// Sunday in Hungarian)
		const isBehindYear = WORD_BEHIND_YEAR_REGEX.test(front);
		const isCommon = endsWithCommonName(front);
		read = isBehindYear && !isCommon ? null : readTextDate(front, true);
		if (read === null && (isBehindYear || !isCommon) && parseWords(kk, date, 'common')) {
			return true;
		}
	}
	read = read ?? readTextDate(front);
	if (read === null) {
		return false;
	}
	const [minute, second] = [+match[2], match[3] === undefined ? 0 : +match[3]];
	if (!isDigitCode(date.charCodeAt(0))) {
		// "UTC, 5 July 2024 09:05": what is in front of the comma need not be a weekday
		const fields = { ...read, month: read.month + 1, hour, minute, second, ms: 0, offset: null };
		if (hasOtherTimezone(FRONT_REGEX.exec(date)[0], fields, date)) {
			kk.date = new Date(Number.NaN);
			return true;
		}
	}
	kk.date = localFromFields(read.year, read.month, read.day, hour, minute, second, 0);
	kk.detected_format = null;
	lastWords = null; // (they are those of the date, without this time)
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
	const match = text.length > MAX_DATE_LENGTH || !LETTER_REGEX.test(text) ? null : TIME_AND_ZONE_REGEX.exec(text);
	if (match !== null && WORD_BEHIND_YEAR_REGEX.test(match[1])) {
		// "1 ianuarie 2025 la 21:05 UTC", "Enero 3, 2024 sa 2:25 PM": "la" is Saturday in Finnish, but Romanian has it in front of the time
		const english = withEnglishWords(text, 'common', true);
		if (english !== null) {
			return english;
		}
	}
	// (parseTextDateTime() has tried what is in front of a time at the end)
	const endsWithDigit = isDigitCode(text.charCodeAt(text.length - 1));
	const isTried = match !== null && endsWithDigit && TEXT_TIME_SUFFIX_REGEX.exec(text)?.index === match[1].length;
	const read = match === null || isTried ? null : readTextDate(match[1]);
	if (read === null) {
		return withEnglishWords(text, 'common');
	}
	if (!read.hasYear && hasYearInComment(text)) {
		return null; // ("10 Ağustos (1955)", "10 Ağustos 10:30 (1955)")
	}
	const month = monthOfText(read.month + 1, text, read.year, read.day);
	if (month === 0) {
		return null;
	}
	if (month !== read.month + 1) {
		forgetMismatch(); // ("31 lip 2024 (środa)" with Croatian as the global language: it is July, in Polish, and not June, which has no 31st)
	}
	const english = `${read.day} ${month_numbers[month]} ${String(read.year).padStart(4, '0')} ${plainZone(match[2])}`;
	if (lastWords !== null) {
		lastEnglish = english;
	}
	return english;
}

// "UTC+5.30", as Intl writes it in Danish, Finnish, Indonesian and Slovenian, is UTC+5:30. ("UTC+5.50" is rather five hours and a half, and no timezone
// has had such an offset since 1924)
const DOT_IN_OFFSET_REGEX = /((?:UTC?|GMT) ?[-+] ?\d{1,2})\.(?!25|50)(?=[0-5]\d(?!\.?\d))/i;
const withColon = (text) => (text.includes('.') ? text.replace(DOT_IN_OFFSET_REGEX, '$1:') : text);
// A timezone behind a time: "UTC", "GMT+3", "EDT", "GMT +3" (Croatian), "UTC\u22125" (French)
const ZONE_BEHIND_TIME_REGEX = / ((?:UTC?|GMT)(?: ?[-+\u2212]\d{1,2}(?::?\d{2})?)?|Z|[ECMP][SD]T)$/i;
const OFFSET_BEHIND_NAME_REGEX = /(UTC?|GMT) ?([-+\u2212])(\d{1,2})(?::?(\d\d))?$/i;

// The timezone behind a time as English writes it: "GMT +5:30" -> "GMT+5:30"
const plainZone = (text) =>
	text.replace(
		OFFSET_BEHIND_NAME_REGEX,
		(_, name, sign, hours, minutes) => `${name}${sign === '\u2212' ? '-' : sign}${hours}${minutes === undefined ? '' : `:${minutes}`}`,
	);

/**
 * withEnglishDate() for a date and a time in the words of a language: "August 23, 2024 at 10:30 PM UTC", "9. April 2024 um 03:19:22
 * GMT+2", as Intl prints them with { timeStyle: 'long' }.
 *
 * @param {string} source
 * @param {'common'|'all'} languages - see readWords()
 * @param {boolean} [isAlsoWithoutZone]
 * @returns {string|null}
 */
function withEnglishWords(source, languages, isAlsoWithoutZone = false) {
	const text = latinDigits(source); // ("١٦ مايو ٢٠٢٧ في ٧:٢٢ م UTC")
	const zone = text.length > MAX_DATE_LENGTH ? null : ZONE_BEHIND_TIME_REGEX.exec(text);
	const date = zone !== null ? text.slice(0, zone.index) : isAlsoWithoutZone ? text : '';
	const read = date === '' ? null : (readWords(date, 'en') ?? readWords(date, languages));
	if (read === null || read.time === null || read.day === 0 || read.year === 0) {
		return null;
	}
	checkWeekday(read, read.year, read.day);
	const time = read.time.map((value) => String(value).padStart(2, '0')).join(':');
	lastEnglish = `${read.day} ${month_numbers[read.month]} ${read.year} ${time} ${zone === null ? '' : plainZone(zone[1])}`;
	return lastEnglish;
}

/**
 * A date with a month name, in one of kk-date's text templates or in the words of its language, and nothing else.
 *
 * The day is the one the text names, not that of the local Date the parse builds: the system timezone can have skipped it
 * (30 December 2011 in Samoa), and V8 can be wrong about it (see zonesWithShortPeriods).
 *
 * @param {string} text
 * @param {boolean} [isQuick] - only the templates of tryParseTextDate()
 * @returns {{year: number, month: number, day: number, hasYear: boolean|undefined}|null} month is 0-based; hasYear: whether the text has the year,
 * undefined when it was quick; null for any other text
 */
function readTextDate(text, isQuick = false) {
	// one time only: a date part ending with a time of its own is no text date
	if (TEXT_TIME_SUFFIX_REGEX.test(text)) {
		return null;
	}
	const day = { date: null, detected_format: null };
	if (isQuick) {
		return tryParseTextDate(day, text) ? lastParsedDay() : null;
	}
	lastWords = null;
	parseStringInput(day, text);
	const isDay = lastWords === null ? TEXT_DATE_FORMATS.has(day.detected_format) : lastWords.day !== 0 && lastWords.time === null;
	if (!isDay || Number.isNaN(day.date.getTime())) {
		return null;
	}
	return { ...lastParsedDay(), hasYear: lastWords === null ? day.detected_format.includes('YYYY') : lastWords.year !== 0 };
}

const IRREGULAR_SPACE_REGEX = /[^\S ]|\s\s/;
const withSingleSpaces = (text) => text.replace(/\s+/g, ' ');

/**
 * UTC ISO strings, nearly always of one of two lengths. Other texts with a T and a Z ("Tue 1.4.2024 10:00Z") are not claimed.
 *
 * @param {KkDate} kk
 * @param {string} text - with a T, and a Z at its end
 * @returns {boolean}
 */
function parseUtcIso(kk, text) {
	const len = text.length;
	if ((len === 20 || len === 24) && parseIsoExact(kk, text, len, true)) {
		kk.detected_format = 'ISO8601';
		return true;
	}
	if (parseIso(kk, text)) {
		return true;
	}
	const read = readDateText(text);
	if (!read?.iso || goesOnBehindNul(text)) {
		return false;
	}
	assignDate(kk, text, read);
	kk.detected_format = 'ISO8601';
	return true;
}

/**
 * "YYYY-MM-DDT…" with another end: no other parser is asked. Without an offset, detected_format stays null.
 *
 * @param {KkDate} kk
 * @param {string} text
 */
function parseLocalIso(kk, text) {
	if ((text.length === 19 && parseIsoExact(kk, text, 19, false)) || parseIso(kk, text)) {
		return;
	}
	const read = readDateText(text);
	if (read?.iso && !goesOnBehindNul(text)) {
		assignDate(kk, text, read);
		return;
	}
	const other = withoutT(text) ?? withColon(withSingleSpaces(withPlainSigns(withoutLastSign(text))));
	if (other === text) {
		kk.date = new Date(Number.NaN);
	} else {
		parseStringInput(kk, other);
	}
}

/**
 * Auto-detects and parses a string input, assigning kk.date and kk.detected_format.
 *
 * @param {KkDate} kk
 * @param {string} date
 * @returns {boolean} whether the parse may be cached: all but an auto-detected YYYY-MM-DD (parsing it is cheaper than a lookup)
 */
function parseStringInput(kk, date) {
	const len = date.length;
	const probe2 = date.charCodeAt(2);
	const probe4 = date.charCodeAt(4);
	// Hottest shape first.
	if (probe4 === DASH && len === 10 && isValid(date, format_types['YYYY-MM-DD']) && isUsualYear(cc4(date, 0))) {
		kk.date = localFromDay(cc4(date, 0), cc2(date, 5) - 1, cc2(date, 8));
		kk.detected_format = 'YYYY-MM-DD';
		return false;
	}
	const last = date.charCodeAt(len - 1);
	if (isWhiteSpaceCode(date.charCodeAt(0)) || isWhiteSpaceCode(last) || last === 0) {
		return parseStringInput(kk, withoutPadding(date));
	}
	if (len > MAX_TEXT_LENGTH) {
		kk.date = new Date(Number.NaN);
		return true;
	}
	if (probe2 === COLON && len <= 15 && parseTimeOnly(kk, date, len)) {
		return true;
	}
	if (last === UPPER_Z && date.indexOf('T') !== -1 && parseUtcIso(kk, date)) {
		return true;
	}
	if (probe4 === DASH && date.charCodeAt(7) === DASH && date.charCodeAt(10) === UPPER_T && isDigitCode(date.charCodeAt(9))) {
		// "____-__-__T…" (dashes at index 4 & 7, 'T' at 10), so that "Tuesday, …" and "2024-11-5 Tuesday" are not caught
		parseLocalIso(kk, date);
		return true;
	}
	if (parseNumericDate(kk, date, len, probe2, probe4)) {
		return true;
	}
	// "20240823T1030", "2024-W34-5", "2024W345"
	if ((probe4 === DASH || probe4 === UPPER_W || isDigitCode(probe4)) && parseIso(kk, date)) {
		return true;
	}
	// "14:30:15.123456", "9:30", "T14:30"
	if ((probe2 === COLON || date.charCodeAt(1) === COLON || date.charCodeAt(3) === COLON) && parseTimeText(kk, date)) {
		return true;
	}
	if (IRREGULAR_SPACE_REGEX.test(date)) {
		// tabs, no-break spaces, more than one space: none of the templates has them
		return parseStringInput(kk, withSingleSpaces(date));
	}
	const hasSpace = date.indexOf(' ') !== -1;
	if (hasSpace && tryParseTextDate(kk, date)) {
		return true;
	}
	return parseOtherText(kk, date, hasSpace);
}

module.exports = { parseStringInput };
