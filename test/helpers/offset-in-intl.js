const formatters = new Map();
const offsets = new Map(); // "M, GMT-03:30" -> the offset (there are not many, and reading one takes longer than asking Intl)

/**
 * The offset of a timezone in the data of the engine, as Intl writes it: "GMT-03:30". (moment-timezone has data of its own, which can be newer)
 *
 * @param {string} timeZone
 * @param {number} ms
 * @returns {number} in milliseconds
 */
function offsetInIntl(timeZone, ms) {
	if (!formatters.has(timeZone)) {
		formatters.set(timeZone, new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset', weekday: 'narrow' }));
	}
	const text = formatters.get(timeZone).format(ms);
	if (!offsets.has(text)) {
		const [, sign, hours, minutes, seconds = '0'] = /GMT(?:([+-])(\d\d):(\d\d)(?::(\d\d))?)?$/.exec(text);
		offsets.set(text, sign === undefined ? 0 : (sign === '-' ? -1 : 1) * (hours * 3600000 + minutes * 60000 + seconds * 1000));
	}
	return offsets.get(text);
}

module.exports = { offsetInIntl };
