// kk_date.isValid().

const { asString } = require('../core/digits');
const { MAX_TEXT_LENGTH } = require('../core/numbers');
const { isNameOfForm } = require('../locale/names');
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
 * @param {KkDate.date_string} date_string
 * @param {string} template
 * @param {boolean} [is_strict=false] - Layers wall-clock semantics on top of the shape check
 * (moment strict parity): 4-digit years 1700-2199, real calendar days incl. leap years,
 * hours 00-23 plus exactly 24:00[:00], and no :ss tail on HH:mm.
 * @returns {boolean}
 */
function isValid(date_string, template, is_strict = false) {
	// A bare weekday name has no legacy regex: the shape of a name in default mode, a long weekday
	// name (any supported language) in strict mode, like moment strict 'dddd'.
	if (template === TEMPLATE_DDDD) {
		if (typeof date_string !== 'string' || date_string.length > MAX_TEXT_LENGTH) {
			return false;
		}
		return is_strict ? isNameOfForm(date_string, TEMPLATE_DDDD) : matchingInput(template, date_string) !== null;
	}

	// Hot path: hand-written charCode validators for the predefined numeric templates.
	// Default mode replicates the legacy regexes bit-for-bit; is_strict layers wall-clock
	// hours (24 only as exactly 24:00[:00]), 4-digit years (1700-2199) and real-calendar
	// day checks on top (moment strict parity).
	const validator = format_validators.get(template);
	if (validator !== undefined) {
		return validator(date_string, is_strict);
	}

	// Remaining predefined templates (name/unicode based, 12-hour times, 'YYYY-MM-DD HH' family)
	// keep their legacy regexes (see matchingInput); is_strict adds the moment-strict field checks
	// on top (known month/weekday names, real calendar days, 4-digit years, wall-clock hours, ordinal
	// on Do).
	if (format_types_regex_cache.has(template)) {
		const input = matchingInput(template, asString(date_string));
		return input !== null && (!is_strict || strictTemplateCheck(template, input));
	}

	// Any other display-token template is compiled into a validator on first use.
	// Templates with no recognizable token keep throwing 'Invalid template !'.
	return validateDynamicTemplate(template, date_string, is_strict);
}

module.exports = { TEMPLATE_DDDD, isValid };
