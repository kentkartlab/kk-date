// The options of a parse: the constructor's last argument, and the same names in config().

const { checkTimezone } = require('../timezone/offset');
const { global_config } = require('../../constants');

const DISAMBIGUATIONS = new Set(['compatible', 'earlier', 'later', 'reject']);

/**
 * Throws unless the parse options in `options` have values that exist. Others are ignored.
 *
 * @param {{strict?: boolean, disambiguation?: string}} options
 */
function checkParseOptions(options) {
	if (options.strict !== undefined && typeof options.strict !== 'boolean') {
		throw new Error('strict must be a boolean');
	}
	if (options.disambiguation !== undefined && !DISAMBIGUATIONS.has(options.disambiguation)) {
		throw new Error("disambiguation must be 'compatible', 'earlier', 'later' or 'reject'");
	}
}

/**
 * The options in the arguments of the constructor: the third argument, or the second one when it is no
 * format. `true` stands for { strict: true }, as in moment.
 *
 * @param {Array<*>} params
 * @returns {{strict: boolean, disambiguation: string, ownTimezone?: string}} ownTimezone: the timezone the
 * text is read in and the instance gets, instead of the global one
 */
function readParseOptions(params) {
	const given = params.length > 2 ? params[2] : params[1];
	if (typeof given === 'boolean') {
		return { strict: given, disambiguation: global_config.disambiguation };
	}
	if (typeof given !== 'object' || given === null) {
		return global_config;
	}
	checkParseOptions(given);
	if (given.timezone !== undefined) {
		checkTimezone(given.timezone);
	}
	return {
		strict: given.strict ?? global_config.strict,
		disambiguation: given.disambiguation ?? global_config.disambiguation,
		ownTimezone: given.timezone,
	};
}

module.exports = { checkParseOptions, readParseOptions };
