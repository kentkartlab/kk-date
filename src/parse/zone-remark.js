// Timezones where readDateText() skips words: between parentheses, "09:05 (CET)", "9:05:07 (hora estándar de Europa central)", as Intl
// writes them in nine languages and people in all, and in front of the date, "UTC 2024-01-05 09:05".
//
// Such a timezone must not be skipped: the time would be read in another one without a word. Only where it is the one the text is
// read in anyway, it says nothing new. But what is not certainly a timezone is a remark like any other: "Hora de Embarque" looks like
// "Hora de Brasilia", and "IST" is the actual time in German.

const { DAY_MS, MINUTE_MS } = require('../core/numbers');
const { offsetAt, checkTimezone } = require('../timezone/offset');
const { timezoneName } = require('../timezone/info');
const { plainName, timezoneOfCity, timezonesNamed } = require('../timezone/names');
const { resolveWallClock, wallClockToInstant } = require('../timezone/wall-clock');
const { givenDisambiguation, timezoneOfParse, noteTimezoneUsed } = require('./capture');
const { global_config } = require('../../constants');

// The abbreviations of the IANA database since 1990 and some others (Intl, Java, German, Russian, Turkish), in minutes from UTC. Those of
// the United States are what readDateText() takes them for.
const ABBREVIATIONS = {
	ACDT: 630,
	ACST: 570,
	ADT: -180,
	AEDT: 660,
	AEST: 600,
	AKDT: -480,
	AKST: -540,
	AST: -240,
	AWDT: 540,
	AWST: 480,
	BST: 60,
	CAT: 120,
	CDT: -300,
	CEST: 120,
	CET: 60,
	CST: -360,
	ChST: 600,
	EAT: 180,
	EDT: -240,
	EEST: 180,
	EET: 120,
	EST: -300,
	GST: 240,
	HADT: -540,
	HAST: -600,
	HDT: -540,
	HKT: 480,
	HST: -600,
	IDT: 180,
	IST: 330,
	JST: 540,
	KST: 540,
	MDT: -360,
	MESZ: 120,
	MEZ: 60,
	MSD: 240,
	MSK: 180,
	MST: -420,
	NDT: -150,
	NST: -210,
	NZDT: 780,
	NZST: 720,
	PDT: -420,
	PKST: 360,
	PKT: 300,
	PST: -480,
	SAST: 120,
	SGT: 480,
	SST: -660,
	TRT: 180,
	TSİ: 180,
	WAT: 60,
	WEST: 60,
	WET: 0,
	WIB: 420,
	WIT: 540,
	WITA: 480,
	МСК: 180,
};
// What else they mean, and where
const LOCAL_ABBREVIATIONS = [
	[/^(?:Asia\/(?:Shanghai|Chongqing|Chungking|Harbin|Macau|Macao|Taipei)|PRC|ROC)$/i, { CST: 480, CDT: 540 }],
	[/^(?:America\/Havana|Cuba)$/i, { CST: -300, CDT: -240 }],
	[/^Asia\/Manila$/i, { PST: 480, PDT: 540 }],
	[/^(?:Asia\/(?:Jerusalem|Tel_Aviv|Gaza|Hebron)|Israel)$/i, { IST: 120 }],
	[/^(?:Europe\/Dublin|Eire)$/i, { IST: 60 }],
	[/^Asia\/(?:Riyadh|Baghdad|Kuwait|Bahrain|Qatar|Aden)$/i, { AST: 180 }],
	[/^Pacific\/(?:Guam|Saipan)$/i, { GST: 600 }],
	[/^Asia\/Pyongyang$/i, { KST: 510 }], // (from 2015 to 2018)
	[/^(?:Europe\/(?:Moscow|Simferopol|Kirov|Volgograd)|W-SU)$/i, { MSK: 240, МСК: 240 }], // (from 2011 to 2014)
];
// Alone: "CET", "CET (Argel)", "CET, Berlin", "Berlin, CET", "Berlin (CET)", "CET time", "hora CET"
const ABBREVIATION_REGEX = new RegExp(`^(?:\\D*[,(] ?|hora )?(${Object.keys(ABBREVIATIONS).join('|')})(?: time|\\)| ?[(,]\\D*)?$`);
// Next to other words, "all times CET": those that are neither words nor something else, like "est." and "IST"
const WORDS = new Set(['AST', 'BST', 'CAT', 'EAT', 'EST', 'GST', 'HST', 'IST', 'SST', 'WAT', 'WEST', 'WET', 'WIT']);
const CLEAR = Object.keys(ABBREVIATIONS).filter((name) => !WORDS.has(name));
const CLEAR_ABBREVIATION_REGEX = new RegExp(`^(?:\\D*[^\\p{L}\\d])?(${CLEAR.join('|')})(?:[^\\p{L}\\d]\\D*)?$`, 'u');
// (small letters are read outside of the parentheses, too)
const US_ABBREVIATION_REGEX = /^(?:[ecmp]dt|[cmp]st)$/i;

// "+03:00", "+3", "Z", "+0530 IST", and in Persian "+3 گرینویچ". No timezone is further from UTC than 14 hours: "+30" is something else
const OFFSET_REGEX = /^(?:(?:[A-Z]{3,4} )?([+-])(\d{1,2})(?::?(\d{2}))?(?: گرینویچ| [A-Z]{3,4})?|[Zz]|UT|گرینویچ)$/;
const MAX_OFFSET_MINUTES = 14 * 60;
// "UTC", "GMT+3", "Istanbul, UTC+3", "all times UTC", "Coordinated Universal Time"
const UTC_REGEX = /^(?:\D*[^\p{L}\d])?(?:UTC|GMT|universal time|greenwich mean time)(?: ?([+-]) ?(\d{1,2})(?::?(\d{2}))?)?(?:[^\p{L}\d]\D*)?$/iu;
const ID_REGEX =
	/(?:^|[^\w/])((?:Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Brazil|Canada|Chile|Etc|Europe|Indian|Mexico|Pacific|US)\/[\w+/-]+)/;
// "07:05 UTC" is the same time once more. (But "UTC+5:45" has none)
const OWN_TIME_REGEX = /(?:^|[^\d+-])\d{1,2}:\d/;

// The names in the languages in which Intl writes them between parentheses. All have the word for "time". `season`: those that are
// certainly one, also when this engine does not know it; `name`: those that can be one.
const NAMES = [
	{
		languages: ['es', 'ca'],
		season: /^(?:hora(?:rio?)? (?:est[áà]ndard?|de verano|d'estiu) \S|(?:tiempo|temps) universal)/i,
		name: /^hora(?:rio?)? (?:local )?(?:del?:? |d'|central|oriental|occidental|àrab)/i,
	},
	{
		languages: ['hr', 'sr-Latn'],
		season:
			/(?:\S (?:standardno|ljetno|letnje)|(?:standardno|ljetno|letnje) \S+) vr(?:ij)?eme|(?:standardno|ljetno|letnje) vr(?:ij)?eme \S|(?:univerzalno|svjetsko) vrijeme/i,
		name: /(?:^| )vr(?:ij)?eme(?: |$)/i,
	},
	{ languages: ['eu'], season: /\S (?:ordu estandarra|udako ordua)|^ordu unibertsal/, name: / ordu(?:a|tegia)(?: |$)/ },
	{ languages: ['uz'], season: /\S (?:standart|yozgi|kunduzgi) vaqti|universal vaqt/, name: / vaqti(?: |$)/ },
	{ languages: ['uz-Cyrl'], season: /\S (?:стандарт|ёзги|кундузги) вақти/, name: / вақти(?: |$)/ },
	{ languages: ['mn'], season: /\S (?:стандарт|зуны) цаг/, name: /[ -]н? ?цаг(?:ийн бүс)?(?: |$)/ },
	{ languages: ['cv'], season: /(?:стандартлӑ|ҫуллахи) (?:\S+ )*вӑхӑчӗ|тӗнчери .*вӑхӑ/i, name: / (?:вӑхӑчӗ|вхч)(?: |$)/ },
	{ languages: ['fa'], season: /^وقت (?:عادی|تابستانی) \S|^زمان هماهنگ/, name: /^وقت \S/ },
	{ languages: ['ps'], season: /(?:معياري|معیاري|معیاری|اوړي|سمر|ورځې).* وخت/, name: /\S وخت(?: |$)/ },
];
// In English: "Central European Standard Time", "Eastern Time (US & Canada)", "US Pacific Time", "Mountain Time Zone"
const ENGLISH_REGEX = /^(?:US )?(\p{L}[^,/]*?) time(?: zone)?(?: ?[(,/].*)?$/iu;
const SEASON_REGEX = /^(.+) (standard|daylight|summer)$/i;
// (No places, or hardly meant as one, like the Easter Island: Intl need not be asked for its names)
const NO_PLACE_REGEX =
	/^(?:local(?: .*)?|start|end|arrival|departure|boarding|opening|closing|estimated|approximate|exact|server|system|easter|center)$/i;
// The place in "hora de Madrid"
const PLACE_REGEX = /^[Hh]ora(?:rio?)? (?:de |d')(\p{Lu}.*)$/u;
// No name is as long: the longest of Intl has 63 characters (in Catalan)
const MAX_NAME_LENGTH = 100;

// (one more pair inside, as in "CET (Argel)"; the last can lack its end)
const COMMENT_REGEX = /\(((?:[^()]|\([^()]*\))*)\)?/g;
// What can be behind a name: "UTC: "
const END_REGEX = /[\s:,;-]+$/;

const HALF_YEAR_MS = 182 * DAY_MS;
const STYLES = ['long', 'short', 'longGeneric', 'shortGeneric'];

// The offset a remark says, in minutes. ("Z: " in front of a date is a label)
function offsetOf(name, isInFront) {
	const match = (isInFront ? null : OFFSET_REGEX.exec(name)) ?? UTC_REGEX.exec(name);
	if (match === null) {
		return undefined;
	}
	const [, sign, hours = 0, minutes = 0] = match;
	const value = +hours * 60 + +minutes;
	return value > MAX_OFFSET_MINUTES ? undefined : sign === '-' ? -value : value;
}

function isTimezone(id) {
	try {
		return checkTimezone(id);
	} catch {
		return false;
	}
}

// Whether Intl calls a timezone so at this time, in one of the languages
function isNameOf(name, languages, timezone, instant) {
	const isPrinted = (language, style) => plainName(timezoneName(language, timezone, style, instant) ?? '').toLowerCase() === name.toLowerCase();
	return languages.some((language) => STYLES.some((style) => isPrinted(language, style)));
}

/*
 * What the remark `name` says about the timezone `here` at `instant`: true when it is this one, or another one with the same time,
 * false when it is another one, null when the remark is about something else.
 */

// (all of several with the name have to agree: "Moscow Time" was also that of Samara)
function areHere(ids, here, instant) {
	return ids.length === 0 ? null : ids.every((id) => offsetAt(id, instant) === offsetAt(here, instant));
}

function isHereInEnglish(name, here, instant) {
	const place = ENGLISH_REGEX.exec(name)?.[1];
	if (place === undefined || NO_PLACE_REGEX.test(place)) {
		return null;
	}
	if (isNameOf(name, ['en'], here, instant) || isNameOf(`${place} time`, ['en'], here, instant)) {
		return true;
	}
	const [, region, season] = SEASON_REGEX.exec(place) ?? [];
	const city = timezoneOfCity(region ?? place);
	const named = city === undefined ? timezonesNamed('en', `${region ?? place} time`) : [city];
	if (region === undefined) {
		return areHere(named.length > 0 ? named : timezonesNamed('en', `${place} standard time`), here, instant);
	}
	if (named.length === 0 && !/^\p{Lu}/u.test(region)) {
		return null; // "in summer time"
	}
	// "Turkey Standard Time" is no name of Intl. (A country with a summer time has another name then)
	const isSameAllYear = named.every((id) => offsetAt(id, instant) === offsetAt(id, instant - HALF_YEAR_MS));
	return /standard/i.test(season) && isSameAllYear && areHere(named, here, instant) === true;
}

function isHereInWords(name, here, instant) {
	const plain = name.replace(/(\S) local /, '$1 '); // ("hora local de Colombia", "London local time")
	const found = NAMES.find((names) => names.season.test(plain) || names.name.test(plain));
	if (found === undefined) {
		return isHereInEnglish(plain, here, instant);
	}
	const { languages, season } = found;
	// (some countries of Latin America have names of their own)
	if (isNameOf(plain, [...languages, global_config.locale], here, instant)) {
		return true;
	}
	if (season.test(plain)) {
		return false;
	}
	const city = timezoneOfCity(PLACE_REGEX.exec(plain)?.[1] ?? '');
	const general = plain.replace(/ \(.*$/, ''); // ("hora de Europa oriental (Egipto)")
	const named = languages.map((language) => timezonesNamed(language, general)).find((ids) => ids.length > 0) ?? [];
	return areHere(city === undefined ? named : [city], here, instant);
}

function isHere(name, isInFront, here, instant) {
	if (OWN_TIME_REGEX.test(name)) {
		return null;
	}
	const isOffsetHere = (minutes) => minutes * MINUTE_MS === offsetAt(here, instant);
	const offset = offsetOf(name, isInFront);
	if (offset !== undefined) {
		return isOffsetHere(offset);
	}
	const id = ID_REGEX.exec(name)?.[1];
	if (id !== undefined && isTimezone(id)) {
		return offsetAt(id, instant) === offsetAt(here, instant);
	}
	const alone = isInFront ? undefined : (ABBREVIATION_REGEX.exec(name)?.[1] ?? US_ABBREVIATION_REGEX.exec(name)?.[0].toUpperCase());
	const abbreviation = alone ?? CLEAR_ABBREVIATION_REGEX.exec(name)?.[1];
	if (abbreviation !== undefined) {
		const local = LOCAL_ABBREVIATIONS.find(([regex]) => regex.test(here))?.[1][abbreviation];
		return isOffsetHere(ABBREVIATIONS[abbreviation]) || isOffsetHere(local);
	}
	if (!isInFront) {
		return isHereInWords(name, here, instant);
	}
	// "London time: ". (Other names in front of a date are rather what it is the time of)
	const city = timezoneOfCity(ENGLISH_REGEX.exec(name)?.[1] ?? '');
	return city === undefined ? null : areHere([city], here, instant);
}

/**
 * Whether a text names another timezone than the one it is read in.
 *
 * @param {string} comments - see splitComments()
 * @param {string} front - what is in front of its date
 * @param {number} wall - the wall clock the text names, UTC-encoded
 * @returns {boolean}
 */
function namesOtherTimezone(comments, front, wall) {
	const here = timezoneOfParse();
	const option = givenDisambiguation();
	// (the constructor rejects what 'reject' does not take, when the timezone is this one)
	const isPlain = option === 'compatible' || option === 'reject';
	const instant = isPlain ? wallClockToInstant(here, wall) : resolveWallClock(here, wall, option);
	const isOther = (remark, isInFront) => {
		// (first: the patterns are not made for long texts)
		if (remark.length > MAX_NAME_LENGTH) {
			return false;
		}
		const name = plainName(remark.replace(END_REGEX, ''));
		const answer = name === '' ? null : isHere(name, isInFront, here, instant);
		if (answer === true) {
			noteTimezoneUsed();
		}
		return answer === false;
	};
	return isOther(front, true) || Array.from(comments.matchAll(COMMENT_REGEX)).some(([, comment]) => isOther(comment, false));
}

module.exports = { namesOtherTimezone };
