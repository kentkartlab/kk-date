const { mapOfAnswers } = require('./src/core/intl');
const { system, zonesWithShortPeriods, onSystemTimezoneChange } = require('./src/timezone/system');
const { ORDINAL_SUFFIX_ALTS } = require('./src/core/ordinals');

// Every unit there is, longest first: a method that takes a unit takes all of them (set() and get() all but weeks).
// The lengths are those of duration(), which has no date to count from; what is calculated with a date only uses the ones
// that are always the same (ELAPSED_UNIT_MS in src/math/periods.js).
const timeInMilliseconds = {
	years: 365 * 24 * 60 * 60 * 1000, // 1 year (365 days)
	quarters: 3 * 31 * 24 * 60 * 60 * 1000, // 1 quarter (3 months)
	months: 31 * 24 * 60 * 60 * 1000, // 1 month (31 days)
	weeks: 7 * 24 * 60 * 60 * 1000, // 1 week (7 days)
	days: 24 * 60 * 60 * 1000, // 1 day (24 hours)
	hours: 60 * 60 * 1000, // 1 hour
	minutes: 60 * 1000, // 1 minute
	seconds: 1000, // 1 second
	milliseconds: 1,
};

const ordinal_suffix = ['th', 'st', 'nd', 'rd'];

const format_types = {
	dddd: 'dddd',
	YYYY: 'YYYY',
	DD: 'DD',
	MM: 'MM',
	'YYYY-MM-DD': 'YYYY-MM-DD',
	'YYYY-MM-DD HH:mm:ss': 'YYYY-MM-DD HH:mm:ss',
	'YYYY-MM-DD HH:mm': 'YYYY-MM-DD HH:mm',
	'YYYY.MM.DD': 'YYYY.MM.DD',
	'MM/DD/YYYY': 'MM/DD/YYYY',
	'DD/MM/YYYY': 'DD/MM/YYYY',
	'YYYY-MM-DD HH': 'YYYY-MM-DD HH',
	'DD-MM-YYYY HH': 'DD-MM-YYYY HH',
	'YYYY.MM.DD HH': 'YYYY.MM.DD HH',
	YYYYMMDD: 'YYYYMMDD',
	YYYYMMDDHHmmss: 'YYYYMMDDHHmmss',
	'YYYY.MM.DD HH:mm:ss': 'YYYY.MM.DD HH:mm:ss',
	'YYYY.MM.DD HH:mm': 'YYYY.MM.DD HH:mm',
	'DD.MM.YYYY': 'DD.MM.YYYY',
	'DD.MM.YYYY HH:mm:ss': 'DD.MM.YYYY HH:mm:ss',
	'DD.MM.YYYY HH:mm': 'DD.MM.YYYY HH:mm',
	'DD-MM-YYYY': 'DD-MM-YYYY',
	'DD-MM-YYYY HH:mm:ss': 'DD-MM-YYYY HH:mm:ss',
	'DD-MM-YYYY HH:mm': 'DD-MM-YYYY HH:mm',
	'DD MMMM YYYY': 'DD MMMM YYYY',
	'Do MMMM YYYY': 'Do MMMM YYYY',
	'Do MMM YYYY': 'Do MMM YYYY',
	'DD MMMM YYYY dddd': 'DD MMMM YYYY dddd',
	'dddd, DD MMMM YYYY': 'dddd, DD MMMM YYYY',
	'DD MMMM dddd YYYY': 'DD MMMM dddd YYYY',
	'MMMM YYYY': 'MMMM YYYY',
	'HH:mm:ss': 'HH:mm:ss',
	'HH:mm:ss.SSS': 'HH:mm:ss.SSS',
	'HH:mm': 'HH:mm',
	'mm:ss': 'mm:ss',
	'hh:mm': 'hh:mm',
	'hh:mm:ss': 'hh:mm:ss',
	'hh:mm:ss.SSS': 'hh:mm:ss.SSS',
	HH: 'HH',
	mm: 'mm',
	ss: 'ss',
	MMM: 'MMM', // Short month name (Jan, Feb, etc.)
	MMMM: 'MMMM', // Full month name (January, February, etc.)
	ddd: 'ddd', // Short weekday name (Mon, Tue, etc.)
	'DD MMM YYYY': 'DD MMM YYYY',
	'DD MMMM dddd, YYYY': 'DD MMMM dddd, YYYY',
	'DD MMM': 'DD MMM', // 01 Jan
	'MMM YYYY': 'MMM YYYY', // Jan 2024
	'DD MMM YYYY HH:mm': 'DD MMM YYYY HH:mm', // 01 Jan 2024 13:45
	'YYYY-MM-DDTHH:mm:ss': 'YYYY-MM-DDTHH:mm:ss',
	'YYYY-MM': 'YYYY-MM',
	'YYYY MMM DD': 'YYYY MMM DD',
	'YYYY MMMM DD': 'YYYY MMMM DD',
	'DD MMMM dddd': 'DD MMMM dddd',
	'YYYY-DD-MM': 'YYYY-DD-MM',
	'D MMMM YYYY': 'D MMMM YYYY',
	'DD MMMM': 'DD MMMM', // 19 August
};

const format_types_regex = {
	YYYY: /^(17|18|19|20|21)\d\d$/,
	MM: /^(0[1-9]|1[0-2])$/,
	DD: /^(0[1-9]|[12][0-9]|3[01])$/,
	'YYYY-MM-DD': /^(|17|18|19|20|21)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/,
	// Digits that are a year of 1900-2099 and lack the day or the seconds are no date with a year of two digits ("201011", "201012011030")
	YYYYMMDD: /^(?!(?:19|20)\d\d(?:0[1-9]|1[0-2])$)(|17|18|19|20|21)\d\d(0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])$/,
	YYYYMMDDHHmmss:
		/^(?!(?:19|20)\d\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?:[01]\d|2[0-3])[0-5]\d$)(|17|18|19|20|21)\d\d(0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])([01]\d|2[0-3])([0-5]\d)([0-5]\d)$/,
	'YYYY-MM-DD HH:mm:ss': /^(|17|18|19|20|21)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01]) ([01]\d|2[0-9]):([0-5]\d):([0-5]\d)$/,
	'YYYY-MM-DD HH:mm': /^(|17|18|19|20|21)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01]) ([01]\d|2[0-9]):([0-5]\d)$/,
	'YYYY.MM.DD': /^(|17|18|19|20|21)\d\d\.(0[1-9]|1[0-2])\.(0[1-9]|[12][0-9]|3[01])$/,
	'YYYY.MM.DD HH:mm:ss': /^(|17|18|19|20|21)\d\d\.(0[1-9]|1[0-2])\.(0[1-9]|[12][0-9]|3[01]) ([01]\d|2[0-9]):([0-5]\d):([0-5]\d)$/,
	'YYYY.MM.DD HH:mm': /^(|17|18|19|20|21)\d\d\.(0[1-9]|1[0-2])\.(0[1-9]|[12][0-9]|3[01]) ([01]\d|2[0-9]):([0-5]\d)$/,
	'DD.MM.YYYY': /^(0[1-9]|[12][0-9]|3[01])\.(0[1-9]|1[0-2])\.(|17|18|19|20|21)\d\d$/,
	'DD.MM.YYYY HH:mm:ss': /^(0[1-9]|[12][0-9]|3[01])\.(0[1-9]|1[0-2])\.(|17|18|19|20|21)\d\d ([01]\d|2[0-9]):([0-5]\d):([0-5]\d)$/,
	'DD.MM.YYYY HH:mm': /^(0[1-9]|[12][0-9]|3[01])\.(0[1-9]|1[0-2])\.(|17|18|19|20|21)\d\d ([01]\d|2[0-9]):([0-5]\d)$/,
	'DD-MM-YYYY': /^(0[1-9]|[12][0-9]|3[01])-(0[1-9]|1[0-2])-(|17|18|19|20|21)\d\d$/,
	'DD-MM-YYYY HH:mm:ss': /^(0[1-9]|[12][0-9]|3[01])-(0[1-9]|1[0-2])-(|17|18|19|20|21)\d\d ([01]\d|2[0-9]):([0-5]\d):([0-5]\d)$/,
	'DD-MM-YYYY HH:mm': /^(0[1-9]|[12][0-9]|3[01])-(0[1-9]|1[0-2])-(|17|18|19|20|21)\d\d ([01]\d|2[0-9]):([0-5]\d)$/,
	'DD MMMM YYYY': /^(0?[1-9]|[12][0-9]|3[01]) \p{L}+ (17|18|19|20|21)\d\d$/u,
	// The text templates below are anchored at both ends: an unanchored pattern silently claimed the
	// date prefix of longer inputs and dropped the rest (the time of an RFC 2822 / HTTP date, …).
	'Do MMM YYYY': new RegExp(`^(0?[1-9]|[12]\\d|3[01])(${ORDINAL_SUFFIX_ALTS})\\s+[\\p{L}\\p{M}]+\\s+\\d{4}$`, 'u'),
	'Do MMMM YYYY': new RegExp(`^(0?[1-9]|[12]\\d|3[01])(${ORDINAL_SUFFIX_ALTS})?\\s+[\\p{L}\\p{M}]+\\s+\\d{4}$`, 'u'),
	'DD MMMM YYYY dddd': /^(0?[1-9]|[12][0-9]|3[01]) \p{L}+ (17|18|19|20|21)\d\d \p{L}+$/u,
	// One day group, no "+": the former "([1-9]|[12][0-9]|3[01])+" let ambiguous digit runs
	// backtrack exponentially (a 54-character input blocked the event loop for ~20 s).
	'dddd, DD MMMM YYYY': /^[\p{L}\p{M}]+, (0?[1-9]|[12][0-9]|3[01]) [\p{L}\p{M}]+ (17|18|19|20|21)\d\d$/u,
	'DD MMMM dddd, YYYY': /^(0?[1-9]|[12][0-9]|3[01]) [\p{L}\p{M}]+ [\p{L}\p{M}]+, (17|18|19|20|21)\d\d$/u,
	'MMMM YYYY': /^\p{L}+ (17|18|19|20|21)\d\d$/u,
	'DD MMMM dddd YYYY': /^(0?[1-9]|[12][0-9]|3[01]) [\p{L}\p{M}]+ [\p{L}\p{M}]+ (17|18|19|20|21)\d\d$/u,
	'HH:mm:ss': /^([01]\d|2[0-9]):([0-5]\d):([0-5]\d)$/,
	'HH:mm:ss.SSS': /^([01]\d|2[0-9]):([0-5]\d):([0-5]\d)\.(\d{3})$/,
	'HH:mm': /^([01]\d|2[0-9]):([0-5]\d)(?::[0-5]\d)?$/,
	'mm:ss': /^[0-5]\d:[0-5]\d$/,
	'hh:mm': /^(0[1-9]|1[0-2]):([0-5][0-9]) (AM|PM)$/,
	'hh:mm:ss': /^(0[1-9]|1[0-2]):([0-5][0-9]):([0-5]\d) (AM|PM)$/,
	'hh:mm:ss.SSS': /^(0[1-9]|1[0-2]):([0-5][0-9]):([0-5][0-9])\.(\d{3}) (AM|PM)$/,
	HH: /^([01]\d|2[0-9])$/,
	mm: /^([0-5]\d)$/,
	ss: /^([0-5]\d)$/,
	MMM: /^[\p{L}\p{M}]+$/u,
	MMMM: /^\p{L}+$/u,
	ddd: /^[\p{L}\p{M}]+$/u,
	'DD MMM YYYY': /^(0[1-9]|[12][0-9]|3[01]) [\p{L}\p{M}]+ (|17|18|19|20|21)\d\d$/u,
	'DD MMM': /^(0[1-9]|[12][0-9]|3[01]) [\p{L}\p{M}]+$/u,
	'MMM YYYY': /^[\p{L}\p{M}]+ (|17|18|19|20|21)\d\d$/u,
	'DD MMM YYYY HH:mm': /^(0[1-9]|[12][0-9]|3[01]) [\p{L}\p{M}]+ (|17|18|19|20|21)\d\d ([01]\d|2[0-9]):([0-5]\d)$/u,
	'YYYY-MM': /^(17|18|19|20|21)\d\d-(0[1-9]|1[0-2])$/,
	'DD MMMM dddd': /^(0[1-9]|[12][0-9]|3[01]) [\p{L}\p{M}]+ [\p{L}\p{M}]+$/u,
	'YYYY-DD-MM': /^(17|18|19|20|21)\d\d-(0[1-9]|[12][0-9]|3[01])-(0[1-9]|1[0-2])$/,
	'D MMMM YYYY': /^(0?[1-9]|[12][0-9]|3[01]) \p{L}+ (|17|18|19|20|21)\d\d$/u,
	'MM/DD/YYYY': /^(0[1-9]|1[0-2])\/(0[1-9]|[12][0-9]|3[01])\/(17|18|19|20|21)\d\d$/,
	'DD/MM/YYYY': /^(0[1-9]|[12][0-9]|3[01])\/(0[1-9]|1[0-2])\/(17|18|19|20|21)\d\d$/,
	'YYYY-MM-DD HH': /^(17|18|19|20|21)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01]) ([01]\d|2[0-3])$/,
	'DD-MM-YYYY HH': /^(0[1-9]|[12][0-9]|3[01])-(0[1-9]|1[0-2])-(17|18|19|20|21)\d\d ([01]\d|2[0-3])$/,
	'YYYY.MM.DD HH': /^(17|18|19|20|21)\d\d\.(0[1-9]|1[0-2])\.(0[1-9]|[12][0-9]|3[01]) ([01]\d|2[0-3])$/,
	'YYYY MMM DD': /^(|17|18|19|20|21)\d\d [\p{L}\p{M}]+ (0[1-9]|[12][0-9]|3[01])$/u,
	'YYYY MMMM DD': /^(|17|18|19|20|21)\d\d [\p{L}\p{M}]+ (0[1-9]|[12][0-9]|3[01])$/u,
	'YYYY-MM-DDTHH:mm:ss': /^(17|18|19|20|21)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)$/,
	'DD MMMM': /^(0?[1-9]|[12][0-9]|3[01]) \p{L}+$/u,
};

format_types_regex.dddd = format_types_regex.ddd;

const format_types_regex_cache = new Map();
for (const key in format_types_regex) {
	format_types_regex_cache.set(key, format_types_regex[key]);
}

const month_numbers = {
	1: 'January',
	2: 'February',
	3: 'March',
	4: 'April',
	5: 'May',
	6: 'June',
	7: 'July',
	8: 'August',
	9: 'September',
	10: 'October',
	11: 'November',
	12: 'December',
};

const day_numbers = {
	1: 'Monday',
	2: 'Tuesday',
	3: 'Wednesday',
	4: 'Thursday',
	5: 'Friday',
	6: 'Saturday',
	7: 'Sunday',
};

const iso6391_languages = {
	ab: 'Abkhazian',
	aa: 'Afar',
	af: 'Afrikaans',
	sq: 'Albanian',
	am: 'Amharic',
	ar: 'Arabic',
	hy: 'Armenian',
	as: 'Assamese',
	ay: 'Aymara',
	az: 'Azerbaijani',
	bm: 'Bambara',
	ba: 'Bashkir',
	eu: 'Basque',
	be: 'Belarusian',
	bn: 'Bengali',
	bh: 'Bihari',
	bi: 'Bislama',
	bs: 'Bosnian',
	br: 'Breton',
	bg: 'Bulgarian',
	my: 'Burmese',
	ca: 'Catalan',
	ch: 'Chamorro',
	ce: 'Chechen',
	ny: 'Chichewa',
	zh: 'Chinese',
	cv: 'Chuvash',
	kw: 'Cornish',
	co: 'Corsican',
	hr: 'Croatian',
	cs: 'Czech',
	da: 'Danish',
	dv: 'Divehi',
	nl: 'Dutch',
	en: 'English',
	eo: 'Esperanto',
	et: 'Estonian',
	fil: 'Filipino',
	fi: 'Finnish',
	fo: 'Faroese',
	fr: 'French',
	de: 'German',
	el: 'Greek',
	gu: 'Gujarati',
	hi: 'Hindi',
	hu: 'Hungarian',
	is: 'Icelandic',
	id: 'Indonesian',
	it: 'Italian',
	ja: 'Japanese',
	jv: 'Javanese',
	ka: 'Georgian',
	kn: 'Kannada',
	km: 'Khmer',
	ko: 'Korean',
	la: 'Latin',
	lv: 'Latvian',
	lt: 'Lithuanian',
	mk: 'Macedonian',
	ml: 'Malayalam',
	mr: 'Marathi',
	ms: 'Malay',
	ne: 'Nepali',
	no: 'Norwegian',
	fa: 'Persian',
	pl: 'Polish',
	pt: 'Portuguese',
	pa: 'Punjabi',
	qu: 'Quechua',
	ro: 'Romanian',
	ru: 'Russian',
	sr: 'Serbian',
	si: 'Sinhalese',
	sk: 'Slovak',
	sl: 'Slovenian',
	es: 'Spanish',
	su: 'Sundanese',
	sw: 'Swahili',
	sv: 'Swedish',
	ta: 'Tamil',
	te: 'Telugu',
	th: 'Thai',
	tr: 'Turkish',
	uk: 'Ukrainian',
	ur: 'Urdu',
	vi: 'Vietnamese',
	cy: 'Welsh',
	xh: 'Xhosa',
	yi: 'Yiddish',
	zu: 'Zulu',
};

// The other languages Intl has names in (CLDR 48). A name is only looked for in them when none of the
// languages above has it.
const other_languages = [
	'agq ak ars asa ast bas bem bez bgc bho blo bo brx bua byn ccp ceb cgg chr cic ckb csw dav dje doi dsb dua dyo dz ebu',
	'ee ewo fa-AF ff fur fy ga gaa gd gez gl gn gsw guz gv ha haw he hsb ia ie ig ii iu jgo jmc kab kaj kam kcg kde kea kgp',
	'khq ki kk kkj kl kln kok ks ksb ksf ksh ku kxv ky lag lb lg lij lkt lmo ln lo lrc lu luo luy mai mas mer mfe mg mgh',
	'mgo mi mn mni mt mua mus myv mzn naq nb nd nds nmg nn nnh nqo nr nso nus nyn oc om or os osa pcm pms prg ps raj rm rn',
	'rof rw rwk sa sah saq sat sbp sc scn sd se seh ses sg shi shn smn sn so sr-Latn sr-ME ss st sw-CD syr szl teo tg ti',
	'tig tk tn to tok trv ts tt twq tyv tzm ug uz vai ve vec vmw vun wae wal wo xnr xog yav yo yrl yue za zgh',
]
	.join(' ')
	.split(' ');

const timezone_cache = mapOfAnswers();
const timezone_check_cache = mapOfAnswers();
const timezone_abbreviation_cache = mapOfAnswers();
const timezone_long_name_cache = mapOfAnswers();
const long_timezone_cache = mapOfAnswers();
// locale -> { MMMM, MMM, dddd, ddd, dd }: the names format() prints, by month or weekday (bounded)
const displayed_names = mapOfAnswers();

const global_config = {
	locale: 'en',
	// what is asked for to get the names of that locale, null until it is needed (see src/locale/resolve.js)
	language: 'en',
	// true once config({ locale }) ran: toLocale*() then use the configured locale instead of
	// the runtime default (which they used before any configuration, and still do)
	localeConfigured: false,
	timezone: system.timezone,
	userTimezone: system.timezone,
	// true once they were set: they then stay, also when the timezone of the system changes
	timezoneConfigured: false,
	userTimezoneConfigured: false,
	weekStartDay: 0,
	// how texts are read (see src/parse/options.js)
	strict: false,
	disambiguation: 'compatible',
};

// timezone -> Intl.DateTimeFormat of the offset fallback for engines without longOffset (bounded)
const fallback_formatters = mapOfAnswers();

// Dynamic formatter: part kinds of a compiled template. Each compiled part is
// { t: <one of these ints>, v: <string> } — produced by compileFormat() in src/format/compile.js.
// Numeric fields get one kind each, so that the formatter core has a case for every one.
const format_part_types = Object.freeze({
	LITERAL: 0,
	YEAR: 1,
	MONTH: 2,
	DAY: 3,
	HOURS: 4,
	MINUTES: 5,
	SECONDS: 6,
	MILLISECONDS: 7,
	NAME: 8,
	HOUR12: 9,
	DAY_UNPADDED: 10,
	DAY_ORDINAL: 11,
	MERIDIEM_UPPER: 12,
	MERIDIEM_LOWER: 13,
	YEAR2: 14, // YY
	MONTH_UNPADDED: 15, // M
	MONTH_ORDINAL: 16, // Mo
	QUARTER: 17, // Q
	QUARTER_ORDINAL: 18, // Qo
	DAY_OF_YEAR: 19, // DDD
	DAY_OF_YEAR_ORDINAL: 20, // DDDo
	DAY_OF_YEAR_PADDED: 21, // DDDD
	WEEKDAY: 22, // d (0-6, Sunday=0)
	WEEKDAY_ORDINAL: 23, // do
	WEEKDAY_LOCALE: 24, // e (0-6 relative to weekStartDay)
	WEEKDAY_ISO: 25, // E (1-7, Monday=1)
	WEEK: 26, // w
	WEEK_ORDINAL: 27, // wo
	WEEK_PADDED: 28, // ww
	WEEK_YEAR2: 29, // gg
	WEEK_YEAR: 30, // gggg
	ISO_WEEK: 31, // W
	ISO_WEEK_ORDINAL: 32, // Wo
	ISO_WEEK_PADDED: 33, // WW
	ISO_WEEK_YEAR2: 34, // GG
	ISO_WEEK_YEAR: 35, // GGGG
	HOURS_UNPADDED: 36, // H
	HOUR12_UNPADDED: 37, // h
	HOUR24: 38, // k (1-24)
	HOUR24_PADDED: 39, // kk
	MINUTES_UNPADDED: 40, // m
	SECONDS_UNPADDED: 41, // s
	MS_FRACTION: 42, // S runs of length 1,2,4..9 (v = matched run; SSS stays MILLISECONDS)
	OFFSET_COLON: 43, // Z  -> +03:00
	OFFSET_BASIC: 44, // ZZ -> +0300
	TZ_ABBR: 45, // z / zz
	TZ_LONG: 46, // zzz
	UNIX_SECONDS: 47, // X (in-template)
	UNIX_MS: 48, // x (in-template)
	ISO_YEAR: 49, // the year of format() without a template (no token)
});

// Derived values a compiled template needs the formatter core to precompute
// (at most once per format call). Collected as a bitmask by compileFormat().
const format_derived_flags = Object.freeze({
	DOY: 1, // day of year
	ISO_WEEK: 2, // ISO week + ISO week-year
	LOCALE_WEEK: 4, // locale week + week-year (weekStartDay-dependent)
});

// template string -> frozen compiled template (see getCompiledTemplate in src/format/compile.js)
const compiled_templates = new Map();

onSystemTimezoneChange(() => {
	if (!global_config.timezoneConfigured) {
		global_config.timezone = system.timezone;
	}
	if (!global_config.userTimezoneConfigured) {
		global_config.userTimezone = system.timezone;
	}
});

// Common timezones list - defined once at module level for performance
const COMMON_TIMEZONES = [
	'UTC',
	'Europe/London',
	'Europe/Paris',
	'Europe/Berlin',
	'Europe/Istanbul',
	'America/New_York',
	'America/Chicago',
	'America/Denver',
	'America/Los_Angeles',
	'Asia/Tokyo',
	'Asia/Shanghai',
	'Asia/Kolkata',
	'Australia/Sydney',
	'Australia/Melbourne',
];

module.exports.timeInMilliseconds = timeInMilliseconds;
module.exports.format_types = format_types;
module.exports.format_types_regex_cache = format_types_regex_cache;
module.exports.month_numbers = month_numbers;
module.exports.day_numbers = day_numbers;
module.exports.iso6391_languages = iso6391_languages;
module.exports.other_languages = other_languages;
module.exports.format_types_regex = format_types_regex;
module.exports.timezone_cache = timezone_cache;
module.exports.timezone_check_cache = timezone_check_cache;
module.exports.timezone_abbreviation_cache = timezone_abbreviation_cache;
module.exports.timezone_long_name_cache = timezone_long_name_cache;
module.exports.long_timezone_cache = long_timezone_cache;
module.exports.global_config = global_config;
// Read when they are asked for: a copy in a variable keeps the timezone of that moment. (In this spelling Node.js also finds
// them as named exports.)
Object.defineProperty(module.exports, 'systemTimezone', {
	enumerable: true,
	get() {
		return system.timezone;
	},
});
Object.defineProperty(module.exports, 'dateTimezone', {
	enumerable: true,
	get() {
		return system.dateTimezone;
	},
});
module.exports.zonesWithShortPeriods = zonesWithShortPeriods;
module.exports.fallback_formatters = fallback_formatters;
module.exports.displayed_names = displayed_names;
module.exports.COMMON_TIMEZONES = COMMON_TIMEZONES;
module.exports.ordinal_suffix = ordinal_suffix;
module.exports.format_part_types = format_part_types;
module.exports.format_derived_flags = format_derived_flags;
module.exports.compiled_templates = compiled_templates;
