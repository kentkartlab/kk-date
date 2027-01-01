// kk_date.isValid().

const { asString } = require('../core/digits');
const { intl } = require('../core/intl');
const { MAX_TEXT_LENGTH } = require('../core/numbers');
const { isNameOfForm } = require('../locale/names');
const { followSystemTimezone } = require('../timezone/system');
const { format_validators } = require('./numeric');
const { validateDynamicTemplate } = require('./dynamic');
const { strictTemplateCheck } = require('./strict');
const { matchingInput } = require('./template-fields');
const { format_types, format_types_regex_cache } = require('../../constants');

// Hoisted 'dddd' sentinel so the static isValid fast path is a single identity compare
// instead of a property load on every call (the detection ladder calls isValid per rung).
const TEMPLATE_DDDD = format_types.dddd;

/**
 * validation
 *
 * Accepts every predefined template plus any display-token template the formatter
 * understands (compiled on first use). Templates with no recognizable token throw
 * 'Invalid template !'.
 *
 * @param {string|number|null|undefined} dateString
 * @param {string} template
 * @param {boolean} [isStrict=false] - Layers wall-clock semantics on top of the shape check
 * (moment strict parity): 4-digit years 1700-2199, real calendar days incl. leap years,
 * hours 00-23 plus exactly 24:00[:00], and no :ss tail on HH:mm.
 * @returns {boolean}
 */
function isValid(dateString, template, isStrict = false) {
	if (intl.isReplaced) {
		followSystemTimezone();
	}
	// A bare weekday name has no legacy regex: the shape of a name in default mode, a long weekday
	// name (any supported language) in strict mode, like moment strict 'dddd'.
	if (template === TEMPLATE_DDDD) {
		if (typeof dateString !== 'string' || dateString.length > MAX_TEXT_LENGTH) {
			return false;
		}
		return isStrict ? isNameOfForm(dateString, TEMPLATE_DDDD) : matchingInput(template, dateString) !== null;
	}

	// Hot path: hand-written charCode validators for the predefined numeric templates.
	// Default mode replicates the legacy regexes bit-for-bit; isStrict layers wall-clock
	// hours (24 only as exactly 24:00[:00]), 4-digit years (1700-2199) and real-calendar
	// day checks on top (moment strict parity).
	const validator = format_validators.get(template);
	if (validator !== undefined) {
		return validator(dateString, isStrict);
	}

	// Remaining predefined templates (name/unicode based, 12-hour times, 'YYYY-MM-DD HH' family)
	// keep their legacy regexes (see matchingInput); isStrict adds the moment-strict field checks
	// on top (known month/weekday names, real calendar days, 4-digit years, wall-clock hours, ordinal
	// on Do).
	if (format_types_regex_cache.has(template)) {
		const input = matchingInput(template, asString(dateString));
		return input !== null && (!isStrict || strictTemplateCheck(template, input));
	}

	// Any other display-token template is compiled into a validator on first use.
	// Templates with no recognizable token keep throwing 'Invalid template !'.
	return validateDynamicTemplate(template, dateString, isStrict);
}

module.exports = { isValid };
