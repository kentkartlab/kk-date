const formatters = new Map();
function formatter(locale, options) {
	const key = `${locale} ${JSON.stringify(options)}`;
	if (!formatters.has(key)) {
		formatters.set(key, new Intl.DateTimeFormat(locale, { ...options, calendar: 'gregory' }));
	}
	return formatters.get(key);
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
	const name = (month) => formatter(locale, { month, timeZone }).format(date);
	const inDate = formatter(locale, { day: 'numeric', month: style, timeZone })
		.formatToParts(date)
		.find(({ type }) => type === 'month').value;
	const isWord = /\p{L}/u.test(inDate) && ![' ', '’'].some((end) => inDate.endsWith(end + name(style)));
	const isAbbreviation = style === 'short' && name('short') !== name('long');
	return isWord && !isAbbreviation ? inDate : name(style);
}

module.exports = { monthInDate };
