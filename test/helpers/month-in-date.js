const formatters = new Map();
function formatter(locale, options) {
	const key = `${locale} ${JSON.stringify(options)}`;
	if (!formatters.has(key)) {
		formatters.set(key, new Intl.DateTimeFormat(locale, { ...options, calendar: 'gregory' }));
	}
	return formatters.get(key);
}

// CLDR 48. Intl only has the number of the month here
const BULGARIAN = ['яну', 'фев', 'март', 'апр', 'май', 'юни', 'юли', 'авг', 'сеп', 'окт', 'ное', 'дек'];

/**
 * The month as it stands alone, in an ordinary year of a common language. It is the one Intl prints, except where that is the
 * form of a date (Greek: the name in front of a year is the right one) or a number: Lithuanian has its
 * abbreviations in the Buddhist calendar of Intl, whose months are the same, and Bulgarian only in CLDR.
 *
 * @param {string} locale
 * @param {Date} date
 * @param {'long'|'short'} style
 * @param {string} [timeZone]
 * @returns {string}
 */
function monthAlone(locale, date, style, timeZone) {
	const language = locale.split('-')[0];
	if (language === 'el' && style === 'long') {
		return formatter(locale, { month: 'long', year: 'numeric', timeZone })
			.formatToParts(date)
			.find(({ type }) => type === 'month').value;
	}
	if (language === 'lt' && style === 'short') {
		return new Intl.DateTimeFormat(locale, { month: 'short', calendar: 'buddhist', timeZone }).format(date);
	}
	if (language === 'bg' && style === 'short') {
		return BULGARIAN[Number(formatter('en', { month: 'numeric', timeZone }).format(date)) - 1];
	}
	return formatter(locale, { month: style, timeZone }).format(date);
}

/**
 * The month as Intl writes it behind a day: "января" for "15 января", while the name alone is "январь". Where Intl
 * has only a number there ("1月" in two parts), or the name with a preposition ("de gener", "d’abril"), it is the name alone; so
 * it is for an abbreviation ("Jan", not "Jan.").
 *
 * @param {string} locale
 * @param {Date} date
 * @param {'long'|'short'} style
 * @param {string} [timeZone]
 * @returns {string}
 */
function monthInDate(locale, date, style, timeZone) {
	const name = (month) => monthAlone(locale, date, month, timeZone);
	const inDate = formatter(locale, { day: 'numeric', month: style, timeZone })
		.formatToParts(date)
		.find(({ type }) => type === 'month').value;
	const isWord = /\p{L}/u.test(inDate) && ![' ', '’'].some((end) => inDate.endsWith(end + name(style)));
	const isAbbreviation = style === 'short' && name('short') !== name('long');
	return isWord && !isAbbreviation ? inDate : name(style);
}

/**
 * The full name of a weekday as Intl writes it in a date: in small letters in Latvian ("pirmdiena", but "Pirmdiena" alone). Where it is
 * another word there, it is the name alone.
 *
 * @param {string} locale
 * @param {Date} date
 * @param {string} [timeZone]
 * @returns {string}
 */
function weekdayInDate(locale, date, timeZone) {
	const alone = formatter(locale, { weekday: 'long', timeZone }).format(date);
	const inDate = formatter(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone })
		.formatToParts(date)
		.find(({ type }) => type === 'weekday').value;
	return inDate.toLowerCase() === alone.toLowerCase() ? inDate : alone;
}

module.exports = { monthAlone, monthInDate, weekdayInDate };
