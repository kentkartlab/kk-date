// Objects of Temporal, the engine's or those of a polyfill.

const { localFromFields, localFromDay, parseToday } = require('./capture');

/**
 * What an object of Temporal says. Instant and ZonedDateTime are instants; the plain types are wall clocks
 * like a text without a zone (a PlainTime is today, a PlainYearMonth its first day). They are
 * recognized by their tag, so that the objects of a polyfill and of another realm are, too.
 *
 * @param {object} value
 * @returns {number|number[]|undefined} the time of an instant; the fields of a wall clock (see
 * parseTemporalFields); NaN for one that names no date (the text of a PlainMonthDay in another calendar than that of ISO 8601 has the
 * year 1972); undefined when it is no object of Temporal
 */
function readTemporal(value) {
	switch (Object.prototype.toString.call(value)) {
		case '[object Temporal.Instant]':
		case '[object Temporal.ZonedDateTime]':
			return typeof value.epochMilliseconds === 'number' ? value.epochMilliseconds : Number.NaN;
		case '[object Temporal.PlainDateTime]':
			return [...dateFields(value), ...timeFields(value)];
		case '[object Temporal.PlainDate]':
			return dateFields(value);
		case '[object Temporal.PlainYearMonth]':
			return dateFields(value.toPlainDate({ day: 1 }));
		case '[object Temporal.PlainTime]':
			return timeFields(value);
		case '[object Temporal.PlainMonthDay]':
		case '[object Temporal.Duration]':
			return Number.NaN;
		default:
			return undefined;
	}
}

function dateFields(value) {
	const { year, month, day } = value.withCalendar('iso8601');
	return [year, month, day].map(Number);
}

function timeFields({ hour, minute, second, millisecond }) {
	return [hour, minute, second, millisecond].map(Number);
}

/**
 * @param {KkDate} kk
 * @param {number[]} fields - of readTemporal(): year, month, day, hour, minute, second and millisecond, or only the
 * first three of them, or only the last four, for a time of today
 */
function parseTemporalFields(kk, fields) {
	let date = fields;
	if (fields.length === 4) {
		const today = parseToday();
		date = [today.year, today.month + 1, today.day, ...fields];
	}
	const [year, month, day, ...time] = date;
	kk.date = time.length === 0 ? localFromDay(year, month - 1, day) : localFromFields(year, month - 1, day, ...time);
}

module.exports = { readTemporal, parseTemporalFields };
