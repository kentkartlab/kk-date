// Conversions between instants and wall clocks (UTC-encoded milliseconds); all DST rules live here.

const { WHOLE_MINUTE_OFFSETS_FROM, DAY_MS, HOUR_MS } = require('../core/numbers');
const { offsetAt, isUtcZone, systemOffsetAt, isSystemZone } = require('./offset');
const { systemTimezone, dateTimezone } = require('../../constants');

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
	if ((timezone || systemTimezone) === dateTimezone) {
		// The engine's own local-time resolution has exactly these semantics (ECMA-262 resolves a
		// skipped wall time with the offset before the transition, i.e. forward, and a repeated
		// one to the earlier instant) and costs no offset lookups.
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
		return ms - date.getTimezoneOffset() * 60000;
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

module.exports = { toWallClock, wallClockToInstant, resolveWallClock, keepSystemOffset, wallClockOf, keepOriginalSide, transitionInstant };
