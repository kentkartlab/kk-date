// The names of settings in the objects of options: the constructor, config(), caching() and prepare(). One that is
// misspelt throws, because it would be ignored without a word. Names that are none of kk-date's are not looked at:
// applications hand over objects that have more in them.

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
 * A value in the message of an error. (In a template, a symbol and an object without a prototype throw themselves.)
 *
 * @param {*} value
 * @returns {string}
 */
function shown(value) {
	try {
		return String(value);
	} catch {
		return Object.prototype.toString.call(value);
	}
}

// "timeZone", "time_zone" and "TIMEZONE" are all "timezone"
const foldSetting = (name) => name.replace(/[-_]/g, '').toLowerCase();

/**
 * @param {Array<[string, string]|string>} names - of settings; a pair is another name of one, and the right one
 * @returns {(name: string) => string|undefined} which of them a name stands for, however it is spelt
 */
function settingNames(names) {
	const right_names = new Map(names.map((name) => (Array.isArray(name) ? [foldSetting(name[0]), name[1]] : [foldSetting(name), name])));
	return (name) => right_names.get(foldSetting(name));
}

/**
 * Throws when a setting is given, but not under its right name. Next to that one it is for somebody else: one object for
 * kk-date and Intl.
 *
 * @param {Object} options
 * @param {string} name - in options
 * @param {string|undefined} meant - its right name
 */
function checkSpelling(options, name, meant) {
	if (meant !== undefined && meant !== name && isGiven(options[name]) && !isGiven(options[meant])) {
		throw new Error(`Unknown option '${name}': did you mean '${meant}'?`);
	}
}

module.exports = { isGiven, shown, settingNames, checkSpelling };
