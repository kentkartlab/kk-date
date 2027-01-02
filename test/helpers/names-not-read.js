/**
 * What Intl writes in a date since CLDR 49 (ICU 79, in Node.js 28) and kk-date does not read, in languages few dates are written in. Each of them is found
 * by what this engine prints, so that nothing is left out in one with other data, and no other name of the language anywhere.
 */
const partOf = (language, options, ms, type) =>
	new Intl.DateTimeFormat(language, { ...options, calendar: 'gregory', timeZone: 'UTC' }).formatToParts(ms).find((part) => part.type === type)?.value;

const MAY = Date.UTC(2024, 4, 15);
const SATURDAY = Date.UTC(2024, 7, 24);

const NAMES = {
	// May in Kikuyu: "Mũgĩranjara" alone, and with another letter in a date
	Mũgiranjara: ['ki', { month: 'long' }, { dateStyle: 'long' }, MAY, 'month'],
	// Saturday in Kikuyu and Pashto: "MŨT" and "شنبه" alone, and another word in a date
	NJU: ['ki', { weekday: 'short' }, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }, SATURDAY, 'weekday'],
	اونۍ: ['ps', { weekday: 'long' }, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }, SATURDAY, 'weekday'],
};

/**
 * @param {string} language
 * @param {string} text
 * @returns {boolean} whether it has a name that this engine only writes in dates, and that is not read
 */
const hasNameNotRead = (language, text) =>
	Object.entries(NAMES).some(
		([name, [ofLanguage, alone, inDate, ms, type]]) =>
			language === ofLanguage && text.includes(name) && partOf(language, inDate, ms, type) === name && partOf(language, alone, ms, type) !== name,
	);

/** Whether this engine writes the year of an Armenian date in front: "2026 թ. հունվարի 3". The order it had before, "3 հունվարի 2026 թ.", is not read then */
const isArmenianYearFirst = () => /^2024/.test(new Intl.DateTimeFormat('hy', { dateStyle: 'long', timeZone: 'UTC' }).format(MAY));

/** Whether this engine writes "2024. gada. janvāris" in Latvian. "2024. g. janv.", its short form, is not read then */
const hasLatvianYearInWords = () => /\bgada\. /.test(new Intl.DateTimeFormat('lv', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(MAY));

/**
 * The abbreviations in Cyrillic letters Intl has in Chuvash for the time of Ürümqi and of Turkey: "2024, утӑ, 18, 17:15:16 (ТСВ)". Like other words
 * between parentheses they are skipped there, as only those in Latin letters are known.
 */
const hasChuvashNameNotRead = (text) => /\((?:УВ|ТСВ)\)$/.test(text);

/** Whether this engine writes "sunnuntaina 18. elokuuta 2024" in Finnish. Since CLDR 49 it is "sunnuntai", as alone, and the other form is not known */
const hasFinnishWeekdayInDate = () =>
	partOf('fi', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }, SATURDAY, 'weekday') === 'lauantaina';

module.exports = { hasFinnishWeekdayInDate, hasChuvashNameNotRead, hasNameNotRead, isArmenianYearFirst, hasLatvianYearInWords };
