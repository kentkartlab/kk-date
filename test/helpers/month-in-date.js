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
 * The month as Intl writes it behind a day: "января" for "15 января", while the name alone is "январь", and "Okt." for "15. Okt." in German, where
 * it is "Okt" alone. Where Intl has only a number there ("1月" in two parts), a part of the name ("སྤྱི་ཟླ་༡" in two parts), or the name with a
 * preposition ("de gener", "d’abril"), it is the name alone.
 *
 * @param {string} locale
 * @param {Date} date
 * @param {'long'|'short'} style
 * @param {string} [timeZone]
 * @returns {string}
 */
function monthInDate(locale, date, style, timeZone) {
	const name = monthAlone(locale, date, style, timeZone);
	const parts = formatter(locale, { day: 'numeric', month: style, timeZone }).formatToParts(date);
	const inDate = parts.find(({ type }) => type === 'month').value;
	const text = parts.map(({ value }) => value).join('');
	const isPart = text.includes(name) && !inDate.includes(name);
	const isWord = /\p{L}/u.test(inDate) && !isPart && ![' ', '’'].some((end) => inDate.endsWith(end + name));
	return isWord ? inDate : name;
}

/**
 * The month in front of a day: in the form of a date where the language writes its dates in this order ("2024 m. sausio 15 d." in Lithuanian, "Sept
 * 15, 2024" in Xhosa), and in Greek; else as it stands alone.
 *
 * @param {string} locale
 * @param {Date} date
 * @param {'long'|'short'} style
 * @param {string} [timeZone]
 * @returns {string}
 */
function monthBeforeDay(locale, date, style, timeZone) {
	const order = formatter(locale, { day: 'numeric', month: 'long', year: 'numeric' })
		.formatToParts(date)
		.map(({ type }) => type);
	const isInDate = order.indexOf('month') < order.indexOf('day') || locale.split('-')[0] === 'el';
	return (isInDate ? monthInDate : monthAlone)(locale, date, style, timeZone);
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

module.exports = { monthAlone, monthInDate, monthBeforeDay, weekdayInDate };
