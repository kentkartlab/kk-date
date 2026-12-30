const formatters = new Map();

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
	const [, sign, hours, minutes, seconds = '0'] = /GMT(?:([+-])(\d\d):(\d\d)(?::(\d\d))?)?$/.exec(formatters.get(timeZone).format(ms));
	return sign === undefined ? 0 : (sign === '-' ? -1 : 1) * (hours * 3600000 + minutes * 60000 + seconds * 1000);
}

module.exports = { offsetInIntl };
