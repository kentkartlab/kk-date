const moment = require('moment-timezone');

/**
 * The offsets of a timezone in the data of moment-timezone, for the model in calendar-model.js. It has a copy of the IANA database of its own, of
 * the version `moment.tz.dataVersion`, until 2037, and writes offsets in minutes west of UTC.
 *
 * @param {string} timezone
 * @param {number} from
 * @param {number} until
 * @returns {Array<{from: number, until: number, offset: number}>}
 */
function periodsOfMoment(timezone, from, until) {
	const { untils, offsets } = moment.tz.zone(timezone);
	const starts = [];
	for (const [i, minutes] of offsets.entries()) {
		const start = i === 0 ? Number.NEGATIVE_INFINITY : untils[i - 1];
		const offset = -Math.round(minutes * 60) * 1000 || 0;
		// (a new abbreviation is no change)
		if (untils[i] > from && start < until && starts[starts.length - 1]?.offset !== offset) {
			starts.push({ from: starts.length === 0 ? Number.NEGATIVE_INFINITY : start, offset });
		}
	}
	return starts.map((period, i) => ({ ...period, until: starts[i + 1]?.from ?? Number.POSITIVE_INFINITY }));
}

module.exports = { periodsOfMoment };
