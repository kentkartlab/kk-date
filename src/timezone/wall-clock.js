// Conversions between instants and wall clocks (UTC-encoded milliseconds); all DST rules live here.

const { WHOLE_MINUTE_OFFSETS_FROM, DAY_MS, HOUR_MS, MINUTE_MS, MAX_DATE_MS } = require('../core/numbers');
const { offsetAt, isUtcZone, systemOffsetAt, isSystemZone } = require('./offset');
const { system, noteDate, onSystemTimezoneChange } = require('./system');

/**
 * Wall-clock reading of instant `ms` in `timezone`, encoded as UTC milliseconds (read it back
 * with the getUTC* accessors).
 *
 * @param {string|undefined} timezone
 * @param {number} ms
 * @returns {number}
 */
function toWallClock(timezone, ms) {
	return ms + offsetAt(timezone, ms);
}

/**
 * Converts a wall-clock reading in `timezone` (encoded as UTC milliseconds) to the real instant.
 *
 * The offsets in force a day before and a day after the reading bracket any DST transition that
 * can affect it (real instants lie within ±14h of the reading). Without a transition the answer
 * is immediate. Around one, both candidates are checked against the offset at the candidate
 * itself, so the result never depends on where the reading happens to fall relative to the
 * transition in UTC terms:
 * - exactly one candidate is consistent → that instant;
 * - both are (fall-back overlap) → the one with `preferOffset` (add()/set() pass the offset of
 *   the instant they started from, so the result stays on the same side of the change, like
 *   moment-timezone and Luxon), else the earlier instant (parsing, like moment and Luxon);
 * - neither is (spring-forward gap) → shifted forward by the gap, like moment/luxon.
 *
 * @param {string|undefined} timezone
 * @param {number} wallMs
 * @param {number} [preferOffset=NaN] - offset (ms) to keep when the reading is ambiguous
 * @returns {number} instant in ms (NaN for a NaN reading)
 */
function wallClockToInstant(timezone, wallMs, preferOffset = Number.NaN) {
	if (Number.isNaN(wallMs) || isUtcZone(timezone)) {
		return wallMs;
	}
	if ((timezone || system.timezone) === system.dateTimezone && Math.abs(wallMs) < MAX_DATE_MS - DAY_MS) {
		// The engine's own local-time resolution has exactly these semantics (ECMA-262 resolves a
		// skipped wall time with the offset before the transition, i.e. forward, and a repeated
		// one to the earlier instant) and costs no offset lookups. (Not on the first and the last day of the
		// range of Date, where the wall clock can lie beyond it: that is left to the arithmetic below.)
		const instant = systemWallClockToInstant(wallMs);
		return Number.isNaN(preferOffset) ? instant : keepSystemOffset(instant, preferOffset);
	}
	// Probes are snapped to the hour so neighbouring readings share cached offset lookups.
	const probe = wallMs - (((wallMs % HOUR_MS) + HOUR_MS) % HOUR_MS);
	const before = offsetAt(timezone, probe - DAY_MS);
	const after = offsetAt(timezone, probe + DAY_MS);
	if (before === after) {
		return wallMs - before;
	}
	const earlyCandidate = wallMs - before;
	const lateCandidate = wallMs - after;
	const earlyValid = offsetAt(timezone, earlyCandidate) === before;
	const lateValid = offsetAt(timezone, lateCandidate) === after;
	if (earlyValid && lateValid) {
		if (preferOffset === after) {
			return lateCandidate;
		}
		return preferOffset === before ? earlyCandidate : Math.min(earlyCandidate, lateCandidate);
	}
	if (earlyValid) {
		return earlyCandidate;
	}
	if (lateValid) {
		return lateCandidate;
	}
	return wallMs - Math.min(before, after);
}

/**
 * The instant at which a calendar day begins: right after the clock shows a time before its midnight for
 * the last time. That is midnight, and next to a change of the clocks:
 * - the change, when it skips midnight (Toronto went from 23:30 to 00:30 on 30 March 1919);
 * - the first midnight, when the clocks go back to it and the date stays (Cuba, 01:00 to 00:00);
 * - the second midnight, when they go back to the evening before (St. John's until 2010, 00:01 to 23:01):
 *   the day before is not over yet, so the minute before the change is a part of it, too.
 * So the days follow each other without a hole and without an overlap in every timezone.
 *
 * @param {string|undefined} timezone
 * @param {number} midnight - UTC-encoded ms, may lie beyond the range of Date
 * @returns {number} instant in ms
 */
function dayStartToInstant(timezone, midnight) {
	if (isUtcZone(timezone)) {
		return midnight;
	}
	const before = offsetAt(timezone, midnight - DAY_MS);
	const after = offsetAt(timezone, midnight + DAY_MS);
	const first = midnight - before;
	if (before === after) {
		return first;
	}
	const last = midnight - after;
	if (offsetAt(timezone, last - 1) === after) {
		return last; // the clock shows the end of the day before after the change
	}
	if (offsetAt(timezone, first - 1) === before) {
		return first;
	}
	return transitionInstant(timezone, last - 1, first, after);
}

// The only year in which the clocks have skipped a midnight together with a time before it: in Toronto they went from 23:30 to 00:30.
// (test/clock-changes.test.js looks for another year in the IANA database)
const LAST_YEAR_WITH_SPLIT_GAP = 1919;
const SPLIT_GAPS_UNTIL = Date.UTC(LAST_YEAR_WITH_SPLIT_GAP + 1, 0, 1);

/**
 * The first instant at which the clock shows a time of a day: what a date without a time stands for, like in Temporal. It is midnight, the
 * first one of two, or the change of the clocks that skips it (see dayStartToInstant, for which this day can begin later: at the second one).
 *
 * @param {string|undefined} timezone
 * @param {number} midnight - UTC-encoded ms, may lie beyond the range of Date
 * @returns {number} instant in ms
 */
function dayToInstant(timezone, midnight) {
	const isSkipped = midnight < SPLIT_GAPS_UNTIL && offsetAt(timezone, midnight + DAY_MS) > offsetAt(timezone, midnight - DAY_MS);
	return isSkipped ? dayStartToInstant(timezone, midnight) : wallClockToInstant(timezone, midnight);
}

// By the year: 1 when it has plain midnights (see below), 2 when it has not, 0 when nobody has asked yet
const plainMidnights = new Uint8Array(10000);
onSystemTimezoneChange(() => plainMidnights.fill(0));

/**
 * Whether the days and the other periods with a date of `year` in them start at the local midnight that the Date
 * constructor gives in the system timezone. They do, unless the clocks change across a midnight (see
 * dayStartToInstant): the constructor takes the first of two, and moves a skipped one forward by the whole gap.
 * That is rare, for the last time in 2010, and is looked up once for each year.
 *
 * @param {number} year
 * @returns {boolean} false also for the years that are not looked up: before 100, which the constructor reads as
 * 1900-1999, and after 9999
 */
function hasPlainMidnights(year) {
	const known = plainMidnights[year];
	return known === 1 || (known === 0 && year >= 100 && readMidnights(year));
}

/**
 * Looks for a change of the clocks across a midnight in a year, and in the week before and after it, where the
 * weeks of its first and its last day begin and end.
 *
 * @param {number} year
 * @returns {boolean} whether there is none
 */
function readMidnights(year) {
	const end = Date.UTC(year + 1, 0, 9);
	let from = Date.UTC(year, 0, -7);
	let before = systemOffsetAt(from);
	let plain = true;
	while (from < end) {
		// one change at most: Date is not asked in timezones with two in less than 19 days (see system.dateTimezone)
		const to = from + 18 * DAY_MS;
		const after = systemOffsetAt(to);
		if (after !== before && changesAcrossMidnight(from, to, before, after)) {
			plain = false;
		}
		from = to;
		before = after;
	}
	plainMidnights[year] = plain ? 1 : 2;
	return plain;
}

/**
 * Whether a midnight lies between the two readings of the clock in the system timezone at its change in (lo, hi].
 * The change is only looked for as long as there can be one, for most changes until it is known to about an hour.
 *
 * @param {number} lo
 * @param {number} hi
 * @param {number} before - offset at `lo`
 * @param {number} after - offset at `hi`
 * @returns {boolean}
 */
function changesAcrossMidnight(lo, hi, before, after) {
	const behind = Math.min(before, after);
	const ahead = Math.max(before, after);
	const midnightAfter = (wallMs) => (Math.floor(wallMs / DAY_MS) + 1) * DAY_MS;
	while (hi - lo > 1 && midnightAfter(lo + behind) < hi + ahead) {
		const mid = Math.floor((lo + hi) / 2);
		if (systemOffsetAt(mid) === before) {
			lo = mid;
		} else {
			hi = mid;
		}
	}
	return midnightAfter(hi + behind) < hi + ahead;
}

/**
 * wallClockToInstant() with another choice for a reading that is ambiguous, like the option of the same
 * name in Temporal (whose 'compatible' is what wallClockToInstant() does).
 *
 * @param {string|undefined} timezone
 * @param {number} wallMs
 * @param {'earlier'|'later'|'reject'} disambiguation - which instant a reading that occurs twice, or
 * that is skipped, stands for; 'reject' throws
 * @returns {number} instant in ms (NaN for a NaN reading)
 */
function resolveWallClock(timezone, wallMs, disambiguation) {
	if (Number.isNaN(wallMs) || isUtcZone(timezone)) {
		return wallMs;
	}
	const before = offsetAt(timezone, wallMs - DAY_MS);
	const after = offsetAt(timezone, wallMs + DAY_MS);
	const earlier = wallMs - Math.max(before, after);
	const later = wallMs - Math.min(before, after);
	const earlierExists = earlier + offsetAt(timezone, earlier) === wallMs;
	const laterExists = later + offsetAt(timezone, later) === wallMs;
	if (earlier === later || earlierExists !== laterExists) {
		return earlierExists ? earlier : later;
	}
	if (disambiguation === 'reject') {
		const text = new Date(wallMs).toISOString().slice(0, 19).replace('T', ' ');
		throw new Error(`Invalid Date: ${text} ${earlierExists ? 'occurs twice' : 'does not exist'} in ${timezone}`);
	}
	return disambiguation === 'earlier' ? earlier : later;
}

/**
 * `instant` resolved by the system zone (the earlier one for a repeated wall clock), moved to the
 * same wall clock at `preferOffset` when that is a valid reading too (DST overlap): add()/set()
 * then stay on the same side of the change as the instant they started from (moment-timezone,
 * Luxon).
 *
 * @param {number} instant
 * @param {number} preferOffset - offset (ms)
 * @returns {number}
 */
function keepSystemOffset(instant, preferOffset) {
	const offset = systemOffsetAt(instant);
	if (offset === preferOffset || Number.isNaN(instant)) {
		return instant;
	}
	const candidate = instant + offset - preferOffset;
	return systemOffsetAt(candidate) === preferOffset ? candidate : instant;
}

/**
 * Wall-clock reading (UTC-encoded ms) in the system timezone -> instant, via the Date constructor.
 * Years 0-99 go through setFullYear because the constructor maps them to 1900-1999.
 *
 * @param {number} wallMs
 * @returns {number}
 */
function systemWallClockToInstant(wallMs) {
	const w = new Date(wallMs);
	const year = w.getUTCFullYear();
	if (year >= 0 && year <= 99) {
		const local = new Date(0);
		local.setFullYear(year, w.getUTCMonth(), w.getUTCDate());
		local.setHours(w.getUTCHours(), w.getUTCMinutes(), w.getUTCSeconds(), w.getUTCMilliseconds());
		return local.getTime();
	}
	return new Date(year, w.getUTCMonth(), w.getUTCDate(), w.getUTCHours(), w.getUTCMinutes(), w.getUTCSeconds(), w.getUTCMilliseconds()).getTime();
}

/**
 * Wall clock (UTC-encoded ms) of a Date in `timezone`; for the system zone straight from the Date
 * itself (no allocation), otherwise via toWallClock.
 *
 * @param {string|undefined} timezone
 * @param {Date} date
 * @returns {number}
 */
function wallClockOf(timezone, date) {
	const ms = date.getTime();
	if (isSystemZone(timezone) && ms >= WHOLE_MINUTE_OFFSETS_FROM) {
		noteDate();
		return ms - date.getTimezoneOffset() * MINUTE_MS;
	}
	return toWallClock(timezone, ms);
}

/**
 * The result of a system-zone fast path (native local-time setters, which resolve a wall clock
 * that occurs twice to the earlier instant), kept on the side of a DST overlap the operation
 * started from, as wallClockToInstant() does with a preferred offset (moment-timezone, Luxon).
 *
 * @param {Date} local - result of the native setters
 * @param {Date} original - the instant the operation started from
 * @param {number} wallDelta - how far the operation moved the wall clock (ms)
 * @returns {Date}
 */
function keepOriginalSide(local, original, wallDelta) {
	const result = local.getTime();
	// How much larger the offset in force at the result is than the original's (for a wall clock a
	// DST gap skips: the offset the engine resolved it with). Zero: the offset did not change; below
	// zero: the result is not the earlier reading of a repeated wall clock (that one has the larger
	// offset) — nothing to choose either way, and no offset lookup is needed.
	const grown = wallDelta - (result - original.getTime());
	if (!(grown > 0)) {
		return local;
	}
	// The same wall clock at the original's offset, if that reading exists (DST overlap).
	const candidate = result + grown;
	return systemOffsetAt(candidate) === systemOffsetAt(original.getTime()) ? new Date(candidate) : local;
}

/**
 * First instant in (lo, hi] whose offset equals `offset` (the offset at `hi`; the one at `lo`
 * differs): the DST transition between them. Binary search to the millisecond — only reached for an
 * hour that a transition cuts (30-minute shifts, 45-minute offsets).
 *
 * @param {string|undefined} timezone
 * @param {number} lo
 * @param {number} hi
 * @param {number} offset
 * @returns {number}
 */
function transitionInstant(timezone, lo, hi, offset) {
	while (hi - lo > 1) {
		const mid = Math.floor((lo + hi) / 2);
		if (offsetAt(timezone, mid) === offset) {
			hi = mid;
		} else {
			lo = mid;
		}
	}
	return hi;
}

module.exports = {
	LAST_YEAR_WITH_SPLIT_GAP,
	toWallClock,
	wallClockToInstant,
	dayStartToInstant,
	dayToInstant,
	hasPlainMidnights,
	resolveWallClock,
	keepSystemOffset,
	wallClockOf,
	keepOriginalSide,
	transitionInstant,
};
