// Builds system-local Dates from texts and split fields.

const { closedEngineText } = require('./engine-zone');
const { isWallCaptureEnabled, localFromFields, recordParsedWall } = require('./capture');

/**
 * new Date(text) for a naive date string (it carries no zone), which the engine reads as local
 * time. When the wall clock is captured (see localFromFields), the same text read as UTC is
 * recorded as the wall clock it denotes: the local Date has moved forward if the system zone
 * skips that time (DST gap).
 *
 * @param {string} text
 * @returns {Date}
 */
function nativeLocalDate(text) {
	const date = new Date(text);
	if (!Number.isNaN(date.getTime())) {
		recordNativeWall(text);
	}
	return date;
}

/**
 * Records the wall clock a naive string the engine parsed denotes (the same text read as UTC), when
 * the wall clock is captured (see localFromFields).
 *
 * @param {string} text
 */
function recordNativeWall(text) {
	if (isWallCaptureEnabled()) {
		// ' UTC' for the engine's legacy forms, 'Z' for an ES5 date-time ("2024-01-15T10:00"), appended
		// to the text the engine actually reads (see closedEngineText)
		const source = closedEngineText(text);
		let wall = Date.parse(`${source} UTC`);
		if (Number.isNaN(wall)) {
			wall = Date.parse(`${source}Z`);
		}
		if (!Number.isNaN(wall)) {
			recordParsedWall(wall);
		}
	}
}

/**
 * Builds a local-time Date from already-split numeric date parts using the numeric Date
 * constructor, which skips the engine's (much slower) string date parser.
 *
 * Guarded on a 4-digit year: the parse regexes' `(|17|18|19|20|21)\d\d` empty-alternative also
 * matches 2-digit years, for which the numeric constructor maps to 19xx and would accept inputs
 * that the legacy string form rejects. 2-digit years fall back to the exact legacy string so
 * behavior is preserved.
 *
 * @param {string} year
 * @param {string} month - 1-based month
 * @param {string} day
 * @returns {Date}
 */
function fastLocalDate(year, month, day) {
	if (year.length === 4) {
		return localFromFields(+year, +month - 1, +day, 0, 0, 0, 0);
	}
	return nativeLocalDate(`${year}-${month}-${day} 00:00:00`);
}

/**
 * Like {@link fastLocalDate} but with a time component. `timePart` is the raw "HH:mm[:ss]" slice;
 * seconds default to 0 when absent. Same 4-digit-year guard and legacy fallback.
 *
 * @param {string} year
 * @param {string} month - 1-based month
 * @param {string} day
 * @param {string} timePart - "HH:mm" or "HH:mm:ss"
 * @returns {Date}
 */
function fastLocalDateTime(year, month, day, timePart) {
	if (year.length === 4) {
		const [h, mi, s] = timePart.split(':');
		return localFromFields(+year, +month - 1, +day, +h, +mi || 0, +s || 0, 0);
	}
	return nativeLocalDate(`${year}-${month}-${day}T${timePart}`);
}

module.exports = { nativeLocalDate, recordNativeWall, fastLocalDate, fastLocalDateTime };
