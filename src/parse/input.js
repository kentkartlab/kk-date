// The parse of the constructor: from an input to a date and the wall clock its text names.

const { DAY_MS, MAX_DATE_MS } = require('../core/numbers');
const { isValid } = require('../validate');
const { captureWallForParse, takeParsedWall, isDateOfParsedWall, setNoTime, isStrictParse, hasMismatch } = require('./capture');
const { cacheKeyOf, cachedParse, keepParse } = require('./cache');
const { parseTimestampNumber } = require('./numeric');
const { parseStringInput } = require('./detect');
const { parseForcedTemplate } = require('./forced-template');
const { parseTemporalFields } = require('./temporal');
const { format_types_regex_cache } = require('../../constants');

/**
 * Gives an instance the date of an input, and its detected_format.
 *
 * @param {KkDate} kk
 * @param {string|number|number[]} input - see readInput()
 * @param {string|null} template - the forced template (null: auto-detected)
 * @returns {boolean} whether the parse may be cached
 */
function parse(kk, input, template) {
	if (typeof input === 'object') {
		parseTemporalFields(kk, input);
	} else if (template !== null) {
		return parseForcedTemplate(kk, input, template);
	} else if (typeof input === 'string') {
		return parseStringInput(kk, input);
	} else {
		parseTimestampNumber(kk, input);
	}
	return true;
}

/**
 * parse(), with the cache and the option strict. The options are those resetParseCapture() was called with: the global ones may be
 * others by now, when an object has changed them while it gave its text.
 *
 * @param {KkDate} kk
 * @param {string|number|number[]} input
 * @param {string|null} template
 * @param {boolean} needsWall - whether the instant is still to be chosen from the wall clock
 * @returns {number} the wall clock the text names, UTC-encoded; NaN for an instant, and when nobody needs it
 * @throws {Error} 'Invalid Date' when the input is none
 */
function parseInput(kk, input, template, needsWall) {
	const cacheKey = cacheKeyOf(input, template);
	const cached = cacheKey === null ? null : cachedParse(cacheKey, template);
	if (cached !== null) {
		// Restore detected_format and the wall clock alongside the instant: they drive timezone
		// reinterpretation and UTC formatting, so a hit must behave like the parse it cached.
		kk.date = new Date(cached.t);
		kk.detected_format = cached.f;
		setNoTime(cached.n);
		return cached.w;
	}
	if (cacheKey !== null || needsWall) {
		captureWallForParse();
	}
	const isCacheable = parse(kk, input, template);
	// (a template that is not predefined has asked isValid() itself)
	const isToCheck = template !== null && typeof input !== 'object' && format_types_regex_cache.has(template);
	if (isStrictParse() && (hasMismatch() || (isToCheck && !isValid(input, template, true)))) {
		throw new Error('Invalid Date');
	}
	const wall = takeParsedWall();
	// (On the first and the last day of the range of Date, a wall clock that lies beyond it in the
	// system timezone can lie in it in the one it is read in: the constructor looks again.)
	if (!kk.date || (Number.isNaN(kk.date.getTime()) && !(isDateOfParsedWall(kk.date) && Math.abs(wall) > MAX_DATE_MS - DAY_MS))) {
		throw new Error('Invalid Date');
	}
	if (cacheKey !== null && isCacheable) {
		keepParse(cacheKey, kk, wall, template);
	}
	return wall;
}

module.exports = { parseInput };
