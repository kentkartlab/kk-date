// The language of names, fromNow() and the toLocale…String() methods when the engine does not have the one that is set.

const { boundedSet } = require('../core/bounded-set');
const { intl, noteIntl, dateTimeFormat, mapOfAnswers, onIntlForgotten, forgetIntl } = require('../core/intl');
const { NO_NAME, longMonths } = require('./printed-names');
const { global_config } = require('../../constants');

/**
 * Whether the engine has the names of a language (for others, Intl answers in the language of the system).
 *
 * @param {string} language
 * @returns {boolean}
 */
function isSupported(language) {
	const { supportedLocalesOf } = Intl.DateTimeFormat;
	return typeof supportedLocalesOf !== 'function' || supportedLocalesOf.call(Intl.DateTimeFormat, [language]).length > 0;
}

/**
 * @param {string} locale - a tag Intl accepts
 * @returns {string|null} what Intl can be asked for to get this language, null when the engine does not have it
 */
function findLocale(locale) {
	if (isSupported(locale)) {
		return locale === 'en' || longMonths(locale)[0] !== NO_NAME ? locale : null;
	}
	const [language] = locale.split('-');
	if (!isSupported(language)) {
		return null;
	}
	// Hermes on Android only finds the exact tags of its list, not the language of "de-XX". A phone set to the same
	// language is still the better answer: "zh" is not how Chinese is written in Taiwan.
	const [answer] = dateTimeFormat(locale).resolvedOptions().locale.split('-');
	return answer === language.toLowerCase() ? locale : language;
}

// locale -> findLocale() of it: the tags Intl accepts (bounded)
const foundLocales = mapOfAnswers();
// The last one that was asked for: a template asks for every name, and mostly for the same language as the one before
const last = { locale: '', found: null };
onIntlForgotten(() => {
	last.locale = '';
	global_config.language = null;
});

/**
 * findLocale(), which is asked once. Only what was put in the place of the Intl of the engine can have a language later that it did not have at
 * first: a polyfill that loads its data one by one.
 *
 * @param {string} tag - one Intl accepts
 * @returns {string|null}
 */
function foundLocale(tag) {
	let found = foundLocales.get(tag);
	if (found === null) {
		noteIntl();
		if (intl.isReplaced && findLocale(tag) !== null) {
			forgetIntl();
			found = undefined;
		}
	}
	if (found === undefined) {
		found = findLocale(tag);
		boundedSet(foundLocales, tag, found);
	}
	return found;
}

/**
 * The locale to ask Intl for. Without the data of a language ("xx", "jp" for Japanese, Turkish in a Node.js that only
 * has English) Intl does not fail but answers in the language of the system, and the same program would print something
 * else on another machine. Like in moment, such an instance uses the global language, and a global one is English.
 *
 * @param {string|Intl.Locale|undefined} locale - that of an instance, undefined for the global one
 * @returns {string}
 */
function resolveLocale(locale) {
	if (!locale) {
		return configuredLanguage();
	}
	if (last.locale !== locale) {
		const found = foundLocale(String(locale)); // (it can be an Intl.Locale)
		if (found === null) {
			return configuredLanguage();
		}
		last.locale = locale;
		last.found = found;
	}
	return last.found;
}

/**
 * The language of the global locale: its month and weekday names win when parsing.
 *
 * @returns {string}
 */
function configuredLanguage() {
	return global_config.language ?? findConfiguredLanguage();
}

// (apart from configuredLanguage(), which reading a name calls several times: V8 only inlines what is short)
function findConfiguredLanguage() {
	global_config.language = foundLocale(String(global_config.locale));
	return global_config.language ?? 'en';
}

/**
 * Whether the engine does not have a language (as far as resolveLocale() has asked for it). It can have it later.
 *
 * @param {string|Intl.Locale|undefined} locale - see resolveLocale()
 * @returns {boolean}
 */
const isMissing = (locale) => foundLocales.get(String(locale || global_config.locale)) === null;

module.exports = { isSupported, resolveLocale, configuredLanguage, isMissing };
