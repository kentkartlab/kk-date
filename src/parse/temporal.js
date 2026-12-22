// Objects of Temporal, the engine's or those of a polyfill.

const { localFromFields, parseToday } = require('./capture');

/**
 * Reads an object of Temporal. Instant and ZonedDateTime are instants; the plain types are wall clocks
 * like a text without a zone (a PlainTime is today, a PlainYearMonth its first day). They are
 * recognized by their tag, so that the objects of a polyfill and of another realm are, too.
 *
 * @param {KkDate} kk
 * @param {object} value
 * @returns {boolean} false when it is no object of Temporal, or one that names no date
 */
function parseTemporal(kk, value) {
	switch (Object.prototype.toString.call(value)) {
		case '[object Temporal.Instant]':
		case '[object Temporal.ZonedDateTime]':
			kk.date = new Date(value.epochMilliseconds);
			kk.detected_format = 'now';
			return true;
		case '[object Temporal.PlainDateTime]': {
			const { year, month, day, hour, minute, second, millisecond } = value.withCalendar('iso8601');
			kk.date = localFromFields(year, month - 1, day, hour, minute, second, millisecond);
			return true;
		}
		case '[object Temporal.PlainDate]':
			readPlainDate(kk, value);
			return true;
		case '[object Temporal.PlainYearMonth]':
			readPlainDate(kk, value.toPlainDate({ day: 1 }));
			return true;
		case '[object Temporal.PlainTime]': {
			const today = parseToday();
			kk.date = localFromFields(today.year, today.month, today.day, value.hour, value.minute, value.second, value.millisecond);
			return true;
		}
		default:
			return false;
	}
}

function readPlainDate(kk, date) {
	const { year, month, day } = date.withCalendar('iso8601');
	kk.date = localFromFields(year, month - 1, day, 0, 0, 0, 0);
}

module.exports = { parseTemporal };
