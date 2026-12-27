// The options of a parse: the constructor's last argument, and the same names in config(). And the names
// of all settings, wherever they are given.

const { checkTimezone } = require('../timezone/offset');
const { global_config } = require('../../constants');

const DISAMBIGUATIONS = new Set(['compatible', 'earlier', 'later', 'reject']);

// The settings that have an effect in a place
const isInstanceSetting = (name) => name === 'timezone' || name === 'locale' || name === 'weekStartDay';
const isParseOption = (name) => name === 'timezone' || name === 'strict' || name === 'disambiguation';
const isGlobalSetting = (name) => isInstanceSetting(name) || isParseOption(name);
// What to say about one that has none there
const ELSEWHERE = new Map([
	[isInstanceSetting, 'belongs to the constructor or kk_date.config(), not to an instance'],
	[isParseOption, 'belongs to config(), not to the constructor'],
]);
const foldName = (name) => name.replace(/[-_]/g, '').toLowerCase();
const setting_names = new Map(['timezone', 'locale', 'weekStartDay', 'strict', 'disambiguation'].map((name) => [foldName(name), name]));

/**
 * Whether a setting has a value. undefined and null leave it as it is.
 *
 * @param {*} value
 * @returns {boolean}
 */
function isGiven(value) {
	return value !== undefined && value !== null;
}

/**
 * Throws when options have a setting that would be ignored without a word: the name is spelt otherwise
 * ({ timeZone } of Intl: the text would be read in another timezone), or it has no effect there. Names that
 * are none of kk-date's are not looked at: applications hand over objects that have more in them.
 *
 * @param {object} options
 * @param {(name: string) => boolean} isKnown - isGlobalSetting, isInstanceSetting or isParseOption
 */
function checkOptionNames(options, isKnown) {
	for (const name in options) {
		if (!isKnown(name)) {
			checkForeignName(options, name, isKnown);
		}
	}
}

function checkForeignName(options, name, isKnown) {
	const meant = setting_names.get(foldName(name));
	if (meant === undefined || !isGiven(options[name])) {
		return;
	}
	if (!isKnown(meant)) {
		throw new Error(`Option '${meant}' ${ELSEWHERE.get(isKnown)}`);
	}
	// (next to the right name it is for somebody else: one object for kk-date and Intl)
	if (!isGiven(options[meant])) {
		throw new Error(`Unknown option '${name}': did you mean '${meant}'?`);
	}
}

/**
 * Throws unless the argument of config() is an object whose names are right (see checkOptionNames).
 *
 * @param {object} options
 * @param {(name: string) => boolean} isKnown
 */
function checkSettings(options, isKnown) {
	if (typeof options !== 'object' || options === null || Array.isArray(options)) {
		throw new Error("config() takes an object of settings, e.g. { timezone: 'Europe/Istanbul' }");
	}
	checkOptionNames(options, isKnown);
}

/**
 * Throws unless the parse options have values that exist, or none.
 *
 * @param {boolean|null|undefined} strict
 * @param {string|null|undefined} disambiguation
 */
function checkParseOptions(strict, disambiguation) {
	if (isGiven(strict) && typeof strict !== 'boolean') {
		throw new Error('strict must be a boolean');
	}
	if (isGiven(disambiguation) && !DISAMBIGUATIONS.has(disambiguation)) {
		throw new Error("disambiguation must be 'compatible', 'earlier', 'later' or 'reject'");
	}
}

/**
 * Whether three or more arguments of the constructor are not (date, format, options) or (date, options). In the
 * order of moment, (text, format, language, strict), `strict` would be lost without a word.
 *
 * @param {Array<*>} params
 * @returns {boolean}
 */
function areWrongArguments(params) {
	const second = params[1];
	const third = params[2];
	if (params.length > 3 && params.slice(3).some(isGiven)) {
		return true;
	}
	if (!isGiven(third)) {
		return false;
	}
	const isSecondOptions = typeof second === 'boolean' || (typeof second === 'object' && second !== null);
	return isSecondOptions || (typeof third !== 'boolean' && typeof third !== 'object');
}

/**
 * The options in the arguments of the constructor: the third argument, or the second one when it is no
 * format. `true` stands for { strict: true }, as in moment.
 *
 * @param {Array<*>} params - at least two
 * @returns {{strict: boolean, disambiguation: string, ownTimezone?: string}} ownTimezone: the timezone the
 * text is read in and the instance gets, instead of the global one
 */
function readParseOptions(params) {
	const given = params.length > 2 ? (params[2] ?? params[1]) : params[1];
	if (Array.isArray(given) || (params.length > 2 && areWrongArguments(params))) {
		throw new Error(
			'Invalid arguments: the order is new kk_date(date, format, options), with one format, no language, and options like { strict: true } or true',
		);
	}
	if (typeof given === 'boolean') {
		return { strict: given, disambiguation: global_config.disambiguation };
	}
	if (typeof given !== 'object' || given === null) {
		return global_config;
	}
	checkOptionNames(given, isParseOption);
	const { strict, disambiguation, timezone } = given;
	checkParseOptions(strict, disambiguation);
	if (isGiven(timezone)) {
		checkTimezone(timezone);
	}
	return {
		strict: strict ?? global_config.strict,
		disambiguation: disambiguation ?? global_config.disambiguation,
		ownTimezone: timezone ?? undefined,
	};
}

module.exports = { isGlobalSetting, isInstanceSetting, isGiven, checkSettings, checkParseOptions, readParseOptions };
