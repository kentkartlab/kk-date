// The names of months and weekdays as format() prints them, and as they are read.

const { boundedSet } = require('../core/bounded-set');
const { dateTimeFormat } = require('../core/intl');
const { late, LETTER_REGEX } = require('../core/letters');
const { minWeekdays } = require('./min-weekdays');
const { displayed_names } = require('../../constants');

const NAME_STYLES = { MMMM: 'long', MMM: 'short', dddd: 'long', ddd: 'short', dd: 'short' };
// (without Array.from(), see converter.js)
const MONTHS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((month) => Date.UTC(2024, month, 15));
const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6].map((day) => Date.UTC(2024, 0, 7 + day)); // 2024-01-07 was a Sunday
const REGULAR_NAME_REGEX = late(String.raw`^[\p{L}\p{M}.]+$`, 'u');
const GREEK_REGEX = /^[\u0370-\u03ff]/;
// A mark or a joiner belongs to the letter in front of it
const STARTS_INSIDE_LETTER = late(String.raw`^[\p{M}\u200c\u200d]`, 'u');
// The two languages in which Intl has only the number of the month ("08") for the short name, as CLDR has a pattern
// with numbers for it. These are the abbreviations of CLDR.
const shortMonths = {
	bg: 'яну фев март апр май юни юли авг сеп окт ное дек',
	lt: 'saus. vas. kov. bal. geg. birž. liep. rugp. rugs. spal. lapkr. gruod.',
};

/**
 * A formatter for the names kk-date prints and reads. Dates are always Gregorian here, so the month
 * has to be, too: some locales default to another calendar ("fa": 15 January is in the month of Dey).
 *
 * @param {string} locale
 * @param {Intl.DateTimeFormatOptions} options
 * @returns {Intl.DateTimeFormat}
 */
function nameFormatter(locale, options) {
	return dateTimeFormat(locale, { timeZone: 'UTC', ...options, calendar: 'gregory' });
}

/**
 * The text of a formatter that is used for a moment only: that of format(). But V8 keeps a formatter whose
 * format() was asked for until its next full garbage collection, and each takes 25 KB of the process: the names of all
 * languages made it 15 to 40 MB bigger than they do with the parts.
 *
 * @param {Intl.DateTimeFormat} formatter
 * @param {Date|number} date
 * @returns {string}
 */
function printedBy(formatter, date) {
	let text = '';
	if (typeof formatter.formatToParts === 'function' && typeof globalThis.HermesInternal === 'undefined') {
		for (const { value } of formatter.formatToParts(date)) {
			text += value;
		}
	}
	return text === '' ? formatter.format(date) : text;
}

/**
 * The names of the months when they stand alone.
 *
 * @param {string} locale
 * @param {string} token - MMMM or MMM
 * @returns {string[]} January first
 */
function monthNames(locale, token) {
	const formatter = nameFormatter(locale, { month: NAME_STYLES[token] });
	const names = MONTHS.map((date) => printedBy(formatter, date));
	if (token === 'MMMM') {
		return GREEK_REGEX.test(names[0]) ? standAlone(locale, names) : names;
	}
	return LETTER_REGEX.test(names[0]) ? names : (shortMonths[formatter.resolvedOptions().locale.split('-')[0]]?.split(' ') ?? names);
}

// What Intl prints for January in a language it lists, but has no names of: Azeri, Uzbek and Punjabi in Chrome, Corsican in Safari
const NO_NAME = 'M01';

/**
 * The names of the months in full, kept for format().
 *
 * @param {string} locale
 * @returns {string[]}
 */
function longMonths(locale) {
	let tables = displayed_names.get(locale);
	if (tables === undefined) {
		tables = {};
		boundedSet(displayed_names, locale, tables);
	}
	tables.MMMM = tables.MMMM ?? monthNames(locale, 'MMMM');
	return tables.MMMM;
}

/**
 * In Greek, Intl has the form of a date for a month alone: "Ιανουαρίου", as in "15 Ιανουαρίου". The right one,
 * "Ιανουάριος", is what it prints with a year. No other language of Intl needs this, and for some the month in front of a
 * year is another form still: "Yanvar" alone, but "yanvar 2024" in Uzbek.
 *
 * @param {string} locale
 * @param {string[]} names - as Intl prints { month: 'long' }
 * @returns {string[]}
 */
function standAlone(locale, names) {
	const formatter = nameFormatter(locale, { month: 'long', year: 'numeric' });
	return typeof formatter.formatToParts === 'function' ? monthsAmong(formatter).map(({ name }) => name) : names;
}

/**
 * The months in the texts of a formatter that prints more than the month.
 *
 * @param {Intl.DateTimeFormat} formatter - of an engine that has formatToParts()
 * @returns {Array<{name: string, front: string, behind: string}>} January first. front, behind: the text up to the next part
 */
function monthsAmong(formatter) {
	const textOf = (part) => (part?.type === 'literal' ? part.value : '');
	return MONTHS.map((date) => {
		const parts = formatter.formatToParts(date);
		const i = parts.findIndex(({ type }) => type === 'month');
		return { name: parts[i]?.value ?? '', front: textOf(parts[i - 1]), behind: textOf(parts[i + 1]) };
	});
}

/**
 * The names of the weekdays.
 *
 * @param {string} locale
 * @param {string} token - dddd, ddd or dd
 * @returns {string[]} Sunday first
 */
function weekdayNames(locale, token) {
	const formatter = nameFormatter(locale, { weekday: NAME_STYLES[token] });
	const names = WEEKDAYS.map((date) => printedBy(formatter, date));
	return token === 'dd' ? minWeekdayNames(formatter.resolvedOptions().locale, names) : names;
}

// (without a prototype: "id" and "is" are languages, and other libraries add such names to Object.prototype)
const minWeekdaysOf = { __proto__: null, ...minWeekdays };

/**
 * The names of dd. Intl has no option for them: they are the first two letters of the short names, or those of
 * the table where that will not do.
 *
 * @param {string} locale - as Intl resolves it
 * @param {string[]} names - the short ones, Sunday first
 * @returns {string[]}
 */
function minWeekdayNames(locale, names) {
	// "pt-PT", "pt": the tag without its last part, until there is an entry
	for (let tag = locale; tag !== ''; tag = tag.slice(0, Math.max(tag.lastIndexOf('-'), 0))) {
		if (minWeekdaysOf[tag] !== undefined) {
			return minWeekdaysOf[tag].split(' ');
		}
	}
	return firstLetters(names);
}

/**
 * The first two letters of the short weekday names. When two days would be the same, or a letter would be cut
 * apart, it is the whole names: the languages that are not in the table have no shorter ones ("Ju" would be five days
 * in Swahili).
 *
 * @param {string[]} names
 * @returns {string[]}
 */
function firstLetters(names) {
	const cut = names.map((name) => name.slice(0, 2));
	const isWhole = names.every((name) => !STARTS_INSIDE_LETTER.test(name.slice(2)));
	return isWhole && new Set(cut).size === names.length ? cut : names;
}

/**
 * The names of dd that are more than letters: "T2" and "א׳" of the table, and "པ་", Friday in Tibetan up to 5.2.0 (the only two
 * letters of a short name that were no word).
 *
 * @returns {string[]}
 */
function irregularMinWeekdays() {
	// (an abbreviation is read with and without its period)
	const names = Object.values(minWeekdays).flatMap((text) => text.split(' ').flatMap((name) => [name, name.replace(/\.$/, '')]));
	return [...new Set([...names, 'པ་'])].filter((name) => !REGULAR_NAME_REGEX.test(name));
}

module.exports = {
	NO_NAME,
	longMonths,
	GREEK_REGEX,
	REGULAR_NAME_REGEX,
	WEEKDAYS,
	nameFormatter,
	printedBy,
	monthNames,
	monthsAmong,
	weekdayNames,
	minWeekdayNames,
	irregularMinWeekdays,
	firstLetters,
};
