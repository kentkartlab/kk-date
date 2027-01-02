// The names of the eras before Christ and of the calendars that are not Gregorian, as Intl prints them next to a date: "MÖ", "v. Chr.", "Hicri", "BE".

const { late } = require('../core/letters');
const { DAY_MS } = require('../core/numbers');
const { presentMs } = require('../core/now');
const { boundedSet } = require('../core/bounded-set');
const { dateTimeFormat, mapOfAnswers } = require('../core/intl');
const { foldName, languageOfParse } = require('./names');

const BEFORE_CHRIST = -2500 * 365 * DAY_MS;
// The calendars of Intl whose years have four digits, with those the dates from 1800 to 2199 have in them, and the next one. (The Ethiopian one has
// the names of the Coptic one. In Japan and Taiwan, the years have less digits)
const CALENDARS = [
	['islamic-civil', 1214, 1627],
	['persian', 1178, 1579],
	['buddhist', 2343, 2743],
	['hebrew', 5560, 5961],
	['ethioaa', 7292, 7693],
	['coptic', 1516, 1917],
	['indian', 1721, 2122],
];
// "π.χ." is "for example" in Greek, and only "π.Χ." before Christ
const FOR_EXAMPLE_REGEX = /[πΠ]\.?\s?χ/;
// "am 28. August 1749" is German, for "on 28 August", and "AM" the sign of the Coptic and of the Hebrew calendar
const SHORT_WORD_REGEX = /^\s*([a-z]{1,3}\.?)[\s:,]*$/i;

const BETWEEN_LETTERS_REGEX = late(String.raw`[^\p{L}\p{M}]+`, 'gu');

/**
 * The form names are compared in: folded, and without spaces, periods and apostrophes, which people leave out ("M.Ö.", "MÖ"), nor what is between
 * parentheses.
 *
 * @param {string} name
 * @returns {string}
 */
const plainEra = (name) =>
	foldName(name)
		.replace(/\([^()]*\)/g, '')
		.replace(BETWEEN_LETTERS_REGEX, '');

// language and calendar -> its names
const foundNames = mapOfAnswers();

/**
 * @param {string} language
 * @param {string} calendar
 * @param {number} [ms] - a day in the era
 * @returns {{whole: Set<string>, all: Set<string>, printed: Set<string>}} the whole name and all of them in their plain form, and as they are
 * printed; none for an engine without formatToParts(), or without the calendar: it would print "AD"
 */
function eraNames(language, calendar, ms = presentMs()) {
	const key = `${language} ${calendar} ${ms < 0}`;
	let names = foundNames.get(key);
	if (names === undefined) {
		const [whole, short, narrow] = ['long', 'short', 'narrow'].map((era) => {
			const format = dateTimeFormat(language, { calendar, era, year: 'numeric', timeZone: 'UTC' });
			const hasNames = typeof format.formatToParts === 'function' && format.resolvedOptions().calendar === calendar;
			return hasNames ? format.formatToParts(ms).flatMap(({ type, value }) => (type === 'era' ? [value] : [])) : [];
		});
		const printed = [...whole, ...short, ...narrow];
		names = { whole: new Set(whole.map(plainEra)), all: new Set(printed.map(plainEra)), printed: new Set(printed) };
		boundedSet(foundNames, key, names);
	}
	return names;
}

/**
 * @param {number} year
 * @returns {boolean} whether a text with this year is hardly one of another era
 */
const isOfToday = (year) => year >= 1800 && year < 2200;

const isInBoth = (find) => [languageOfParse(), 'en'].some(find);

/**
 * @param {string} text
 * @returns {boolean} whether it is the era after Christ in the global language or in English
 */
const isAfterChrist = (text) => isInBoth((language) => eraNames(language, 'gregory').all.has(plainEra(text)));

/**
 * Whether a name next to a date says that its year is not one after Christ, in the global language or in English: in others, such a word can mean
 * anything. In the years of today, only the whole words count, as nobody writes a day in 2024 before Christ, and an abbreviation can be
 * anything, too ("לפני" is "before" in Hebrew, and "ق.م" without its periods the city of Qom).
 *
 * @param {string} text
 * @param {number} year - the one in the text, as it is written
 * @param {boolean} isAlone - false: next to other words, where up to three plain letters can be anything
 * @returns {boolean}
 */
function isOtherEra(text, year, isAlone) {
	const name = plainEra(text);
	const isShort = /^[a-z]{0,3}$/.test(name);
	// ("BC" is British Columbia as well. The sign of the Islamic calendar, "هـ", is a single letter without its line)
	if (/^[a-z]?$/.test(name) || (isShort && (isOfToday(year) || !isAlone)) || FOR_EXAMPLE_REGEX.test(text)) {
		return false;
	}
	if (isOfToday(year)) {
		return isInBoth((language) => eraNames(language, 'gregory', BEFORE_CHRIST).whole.has(name) || eraNames(language, 'indian').whole.has(name));
	}
	// (CLDR has "BCE" as another name of "BC", which Intl does not print)
	if (name === 'bce' || isInBoth((language) => eraNames(language, 'gregory', BEFORE_CHRIST).all.has(name))) {
		return true;
	}
	const word = SHORT_WORD_REGEX.exec(text);
	const isNameOf = (calendar) => (language) => {
		const { all, printed } = eraNames(language, calendar);
		return word === null ? all.has(name) : printed.has(word[1]);
	};
	return !isAfterChrist(text) && CALENDARS.some(([calendar, first, last]) => year >= first && year < last && isInBoth(isNameOf(calendar)));
}

module.exports = { isOfToday, isAfterChrist, isOtherEra };
