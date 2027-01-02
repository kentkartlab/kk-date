/**
 * What a test can choose for a process of its own. Elsewhere LC_ALL is the language of the system, and TZ takes offsets
 * ("UTC-3"). On Windows the language is a setting of the user, and TZ only takes the names of timezones.
 */
const isWindows = process.platform === 'win32';

/** The language of this computer, e.g. 'en-US'. */
const SYSTEM_LANGUAGE = Intl.DateTimeFormat().resolvedOptions().locale;

/** The language that a process started with LC_ALL=`name` has, e.g. 'de-AT' for 'de_AT'. */
const languageOf = (name) => (isWindows ? SYSTEM_LANGUAGE : name.replace('_', '-'));

/** The name of a timezone in the texts of Date, which are in the language of the system. */
const longName = (language, timeZone, ms) =>
	new Intl.DateTimeFormat(language, { timeZone, timeZoneName: 'long' }).formatToParts(ms).find(({ type }) => type === 'timeZoneName').value;

module.exports = { isWindows, SYSTEM_LANGUAGE, languageOf, longName };
