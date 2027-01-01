const { zones: ZONES } = require('../fixtures/iana-periods.json');

// (the last day of 2027 is already one of 2028 somewhere)
const END = Date.UTC(2027, 11, 31);

/**
 * @param {{types: number[][], times: string}} row - of the fixture
 * @returns {Array<{from: number, until: number, offset: number, standard: number, isDaylight: boolean}>} its periods from 1900 to 2027: from
 *   (inclusive) and until in ms, offset and standard offset in ms, whether it is daylight saving time
 */
function periodsOf({ types, times }) {
	let seconds = Date.UTC(1900, 0, 1) / 1000;
	const periods = times.split(' ').map((entry) => {
		const [after, type] = entry.split(':');
		seconds += Number.parseInt(after, 36);
		const [offset, standard, isDaylight] = types[type];
		return { from: seconds * 1000, offset: offset * 1000, standard: standard * 1000, isDaylight: isDaylight === 1 };
	});
	return periods.map((period, i) => ({ ...period, until: periods[i + 1]?.from ?? END }));
}

// (docs/TIMEZONE-GUIDE.md: the hour less in Ramadan is no standard time, and the rest of the year no daylight time)
const MOROCCO = Date.UTC(2018, 9, 28, 2);
const ofMorocco = (period) => {
	const before = period.from < MOROCCO ? [{ ...period, until: Math.min(period.until, MOROCCO) }] : [];
	const since = { ...period, from: Math.max(period.from, MOROCCO), standard: period.offset, isDaylight: false };
	return period.until > MOROCCO ? [...before, since] : before;
};

/** The periods of a row as kk-date understands them: the same for all of its names. */
const periodsForUsers = (row) => (/Casablanca|El_Aaiun/.test(row.names) ? periodsOf(row).flatMap(ofMorocco) : periodsOf(row));

/** @returns {string[]} the names of a row, without those an older engine does not know yet */
const namesInEngine = ({ names }) => names.split(' ').filter(isKnownToEngine);

function isKnownToEngine(timeZone) {
	try {
		new Intl.DateTimeFormat('en', { timeZone });
		return true;
	} catch {
		return false;
	}
}

module.exports = { ZONES, END, periodsForUsers, namesInEngine, isKnownToEngine };
