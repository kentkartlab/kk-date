// Month and weekday names in every supported language, for parsing and strict validation.

const { iso6391_languages, default_en_day_number, global_config, month_numbers, day_numbers } = require('../../constants');

// Prototype-less so inherited keys ("constructor", "toString") can never resolve as names.
const months = Object.create(null);
const days = Object.create(null);

// Month/day name tables are built lazily: ~360 Intl formatters across all supported languages
// cost tens of milliseconds, which only text-month parsing ever needs (not module load).
let name_tables_built = false;
// Lowercased name forms across all supported languages, for strict validation (moment strict
// requires MMMM/dddd long names, MMM/ddd short names and dd the two-letter form).
const month_long_names = new Set();
const month_short_names = new Set();
const day_long_names = new Set();
const day_short_names = new Set();
const day_min_names = new Set();

function buildNameTables() {
	for (const key in iso6391_languages) {
		const month_long = new Intl.DateTimeFormat(key, { month: 'long' });
		const month_short = new Intl.DateTimeFormat(key, { month: 'short' });
		const day_long = new Intl.DateTimeFormat(key, { weekday: 'long' });
		const day_short = new Intl.DateTimeFormat(key, { weekday: 'short' });
		for (let i = 1; i < 13; i++) {
			const date = new Date(2021, i, '0');
			const long = month_long.format(date).toLowerCase();
			const short = month_short.format(date).toLowerCase();
			months[long] = i;
			months[short] = i;
			month_long_names.add(long);
			month_short_names.add(short);
		}
		for (let i = 1; i < 8; i++) {
			const date = new Date(2021, 1, i);
			const number = parseInt(default_en_day_number.format(date), 10);
			const long = day_long.format(date).toLowerCase();
			const short = day_short.format(date).toLowerCase();
			days[long] = number;
			days[short] = number;
			day_long_names.add(long);
			day_short_names.add(short);
			day_min_names.add(short.slice(0, 2));
		}
	}
	name_tables_built = true;
}

/**
 * Whether a month or weekday name has the form a token formats (any supported language):
 * MMMM/dddd long, MMM/ddd short, dd the first two letters of the short weekday.
 *
 * @param {string} name
 * @param {string} token - MMMM, MMM, dddd, ddd or dd
 * @returns {boolean}
 */
function isNameOfForm(name, token) {
	if (!name_tables_built) {
		buildNameTables();
	}
	const lower = name.toLowerCase();
	switch (token) {
		case 'MMMM':
			return month_long_names.has(lower);
		case 'MMM':
			return month_short_names.has(lower);
		case 'dddd':
			return day_long_names.has(lower);
		case 'ddd':
			return day_short_names.has(lower);
		case 'dd':
			return day_min_names.has(lower);
		default:
			return false;
	}
}

// Primary language subtag of the global locale ('tr-TR' -> 'tr'), memoized per locale string.
let configured_language_locale = null;
let configured_language = 'en';

/**
 * Language whose month/weekday names win when parsing (see getMonthNumber/getWeekdayIndex).
 *
 * @returns {string}
 */
function configuredLanguage() {
	const locale = global_config.locale || 'en';
	if (locale !== configured_language_locale) {
		configured_language = `${locale}`.split('-')[0].toLowerCase();
		configured_language_locale = locale;
	}
	return configured_language;
}

// Set whenever a name is resolved with the configured language's preference: such a parse depends
// on the global locale, so the constructor's parse cache records the language (see takeLocaleNamesUsed).
let locale_names_used = false;

// Per-language weekday tables (locale preference, like the month tables), name -> 0-6 (Sunday 0).
const language_weekday_tables = new Map();

function getLanguageWeekdayTable(language) {
	let table = language_weekday_tables.get(language);
	if (table === undefined) {
		table = new Map();
		if (iso6391_languages[language] !== undefined) {
			const day_long = new Intl.DateTimeFormat(language, { weekday: 'long' });
			const day_short = new Intl.DateTimeFormat(language, { weekday: 'short' });
			for (let i = 1; i < 8; i++) {
				const date = new Date(2021, 1, i); // Feb 1 2021 was a Monday
				table.set(day_long.format(date).toLowerCase(), date.getDay());
				table.set(day_short.format(date).toLowerCase(), date.getDay());
			}
		}
		language_weekday_tables.set(language, table);
	}
	return table;
}

/**
 * Weekday name (any supported language, long or short form) to its day number, Sunday = 0.
 * Names of the globally configured locale's language win over other languages.
 *
 * @param {string} dayName
 * @returns {number} 0-6, or -1 when the name is unknown
 */
function getWeekdayIndex(dayName) {
	const name = dayName.toLowerCase();
	locale_names_used = true;
	const language = configuredLanguage();
	const own = getLanguageWeekdayTable(language).get(name);
	if (own !== undefined) {
		return own;
	}
	// English names mean the same day in every language: no need for the all-language table yet
	const english = language === 'en' ? undefined : getLanguageWeekdayTable('en').get(name);
	if (english !== undefined) {
		return english;
	}
	if (!name_tables_built) {
		buildNameTables();
	}
	// days[] holds 1 (Monday) .. 7 (Sunday)
	return days[name] ? days[name] % 7 : -1;
}

// Per-language month tables: a few names mean different months in different languages
// (Croatian "listopad" is October, Polish/Czech "listopad" is November), so the configured
// locale's own language is consulted before the shared all-language table.
const language_month_tables = new Map();

function getLanguageMonthTable(language) {
	let table = language_month_tables.get(language);
	if (table === undefined) {
		table = new Map();
		if (iso6391_languages[language] !== undefined) {
			const month_long = new Intl.DateTimeFormat(language, { month: 'long' });
			const month_short = new Intl.DateTimeFormat(language, { month: 'short' });
			for (let i = 1; i < 13; i++) {
				const date = new Date(2021, i, '0');
				table.set(month_long.format(date).toLowerCase(), i);
				table.set(month_short.format(date).toLowerCase(), i);
			}
		}
		language_month_tables.set(language, table);
	}
	return table;
}

/**
 * Month name (any supported language, long or short form) to its 1-based month number.
 * Names of the globally configured locale's language win over other languages.
 *
 * @param {string} monthName
 * @returns {number} 1-12, or 0 when the name is unknown
 */
function getMonthNumber(monthName) {
	const name = monthName.toLowerCase();
	locale_names_used = true;
	const language = configuredLanguage();
	const own = getLanguageMonthTable(language).get(name);
	if (own !== undefined) {
		return own;
	}
	// English names mean the same month in every language: no need for the all-language table yet
	const english = language === 'en' ? undefined : getLanguageMonthTable('en').get(name);
	if (english !== undefined) {
		return english;
	}
	if (!name_tables_built) {
		buildNameTables();
	}
	return months[name] || 0;
}

/**
 * if valid will be turn english month name
 *
 * @param {string} monthName
 * @returns {string|Boolean}
 */
function isValidMonth(monthName) {
	const monthNumber = getMonthNumber(monthName);
	return monthNumber ? month_numbers[monthNumber] : false;
}

/**
 * if valid will be turn english day name
 *
 * @param {string} dayname
 * @returns {string|Boolean}
 */
function isValidDayName(dayname) {
	if (!name_tables_built) {
		buildNameTables();
	}
	const dayNameLower = dayname.toLowerCase();
	return days[dayNameLower] ? day_numbers[days[dayNameLower]] : false;
}

/**
 * Returns and clears whether a month/weekday name was resolved with the configured language's
 * preference since the last reset (see getMonthNumber/getWeekdayIndex).
 *
 * @returns {boolean}
 */
function takeLocaleNamesUsed() {
	const used = locale_names_used;
	locale_names_used = false;
	return used;
}

/**
 * Two-letter weekday form ("Fr") to its day number via the short names it abbreviates; the
 * configured locale's language first (across languages "Th" is Thursday in English but the
 * Vietnamese "Th 2".."Th 7" are Monday..Saturday).
 *
 * @param {string} name
 * @returns {number} 0-6, or -1 when ambiguous/unknown
 */
function getMinWeekdayIndex(name) {
	const lower = name.toLowerCase();
	let own = -1;
	for (const [short, index] of getLanguageWeekdayTable(configuredLanguage())) {
		if (short.slice(0, 2) === lower) {
			if (own !== -1 && own !== index) {
				own = -1;
				break;
			}
			own = index;
		}
	}
	if (own !== -1) {
		return own;
	}
	let found = -1;
	for (const short of day_short_names) {
		if (short.slice(0, 2) === lower) {
			const index = getWeekdayIndex(short);
			if (found !== -1 && found !== index) {
				return -1;
			}
			found = index;
		}
	}
	return found;
}

module.exports = {
	isNameOfForm,
	configuredLanguage,
	getWeekdayIndex,
	getMonthNumber,
	isValidMonth,
	isValidDayName,
	takeLocaleNamesUsed,
	getMinWeekdayIndex,
};
