// Timezones where readDateText() skips words: between parentheses, "09:05 (CET)", "9:05:07 (hora estándar de Europa central)", as Intl
// writes them in nine languages and people in all, and in front of the date, "UTC 2024-01-05 09:05".
//
// Such a timezone must not be skipped: the time would be read in another one without a word. Only where it is the one the text is
// read in anyway, it says nothing new. But a remark counts only when all of it is certainly a timezone. What only looks like one, or has
// one in it, is skipped like every other: "Hora de Embarque", "+10 MIN", "SGT Miller", "local time, not UTC", "End of summer time".

const { DAY_MS, MINUTE_MS } = require('../core/numbers');
const { offsetAt, checkTimezone } = require('../timezone/offset');
const { timezoneName } = require('../timezone/info');
const { plainName, timezoneOfCity, timezonesNamed } = require('../timezone/names');
const { resolveWallClock, wallClockToInstant } = require('../timezone/wall-clock');
const { givenDisambiguation, timezoneOfParse, noteTimezoneUsed } = require('./capture');

// The abbreviations of the IANA database since 1990 and some others (Intl, Java, German, Russian, Turkish), in minutes from UTC. Those of
// the United States are what readDateText() takes them for. Without those that are something else as well: IST is also the airport of
// Istanbul and the actual time in German, and CAT, EAT, WAT, WEST, WET and WIT are words.
const ABBREVIATIONS = new Map(
	Object.entries({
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
		CDT: -300,
		CEST: 120,
		CET: 60,
		CST: -360,
		ChST: 600,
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
		UT: 0,
		WIB: 420,
		WITA: 480,
		МСК: 180,
	}),
);
// What else they mean, and where
const LOCAL_ABBREVIATIONS = [
	[/^(?:Asia\/(?:Shanghai|Chongqing|Chungking|Harbin|Macau|Macao|Taipei)|PRC|ROC)$/i, { CST: 480, CDT: 540 }],
	[/^(?:America\/Havana|Cuba)$/i, { CST: -300, CDT: -240 }],
	[/^Asia\/Manila$/i, { PST: 480, PDT: 540 }],
	[/^Asia\/(?:Riyadh|Baghdad|Kuwait|Bahrain|Qatar|Aden)$/i, { AST: 180 }],
	[/^Pacific\/(?:Guam|Saipan)$/i, { GST: 600 }],
	[/^Asia\/Pyongyang$/i, { KST: 510 }], // (from 2015 to 2018)
	[/^(?:Europe\/(?:Moscow|Simferopol|Kirov|Volgograd)|W-SU)$/i, { MSK: 240, МСК: 240 }], // (from 2011 to 2014)
];
// In front of a date, where a label can be: "EDT: " is a timetable in French, "SST: ", "KST: " and "ADT: " are anything
const IN_FRONT = new Set(['CET', 'CEST', 'EET', 'EEST', 'MEZ', 'MESZ']);
// (small letters are read outside of the parentheses, too, but "est" can be an estimate)
const SMALL_US_REGEX = /^(?:[ecmp]dt|[cmp]st)$/;

// "UTC", "GMT+3", "+03:00", "Z", and in Persian "+3 گرینویچ"
const OFFSET_REGEX = /^(UTC|GMT|Z|گرینویچ)?(?: ?([+-]) ?(\d{1,2})(?::?(\d{2}))?)?(?: گرینویچ)?$/i;
// "Istanbul, UTC+3", "GMT+03:00 Istanbul"
const OFFSET_AND_PLACE_REGEX = /^(?:[^\d+-]+, ?)?((?:UTC|GMT) ?[+-] ?\d{1,2}(?::?\d{2})?)(?:[ ,][^\d+-]+)?$/i;
// No timezone is further from UTC than 14 hours: "+30" is something else
const MAX_OFFSET_MINUTES = 14 * 60;
const ID_REGEX = /^(?:Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Brazil|Canada|Chile|Etc|Europe|Indian|Mexico|Pacific|US)\/[\w+/-]+$/;
// What can be around it: "all times UTC", "in CET", "TZ: Europe/Berlin", "Timestamp UTC", "UTC time", "CET timezone", "hora CET"
const FRAME_REGEX =
	/^(?:(?:tz|time ?zone)(?:: ?| )|(?:all )?times?:? (?:in )?|in |(?:date|timestamp|datetime|date\/time) |hora )?(\S.*?)(?: time(?: ?zone)?)?$/i;

// The languages in which Intl writes the names between parentheses, by their words for "time". (None of these languages has names
// without a capital letter or one of the other words)
const NAMES = [
	[['es', 'ca'], /^(?:hora(?:ri)?|horario|tiempo|temps) .*(?:\p{Lu}|central|oriental|occidental|británica|britànica|àrab|universal)/u],
	// (Catalan ones often begin with a capital letter)
	[['ca', 'es'], /^(?:Hora(?:ri)?|Horario|Temps) .*(?:\p{Lu}|central|oriental|occidental|británica|britànica|àrab|universal)/u],
	[['hr'], /(?:^| )vrijeme(?: |$)/],
	[['eu'], /(?:^| )ordu(?:a|tegia)?(?: |$)/],
	[['uz'], / vaqti?(?: |$)/],
	[['uz-Cyrl'], / вақти?(?: |$)/],
	[['mn'], /[ -]цаг(?: |$)| цагийн бүс$/],
	[['cv'], / (?:вӑхӑчӗ|вӑхӑт|вхч)(?: |$)/],
	[['fa'], /^(?:به )?(?:وقت|زمان) /],
	[['ps'], / وخت(?: |$)/],
];
// The time of a meeting. ("hora de Reunión" and the Catalan "Hora de Reunió" are that of the island, as Intl writes them)
const MEETING_REGEX = /^(?:[Hh]ora de reuni[óo]n?|Hora de Reuni[óo]n)$/;
// In English: "Eastern Time (US & Canada)", "US Pacific Time", "Mountain Time Zone", "London local time" -> with "Time" at the end
const ENGLISH_REGEX = /^(?:US )?(\p{L}.*?)(?: local)? time(?: zone)?(?: \([^()]*\))?$/iu;
const STANDARD_REGEX = /^(.+) standard$/i;
const UNIVERSAL_REGEX = /^(?:(?:coordinated )?universal|greenwich mean)$/i;
// Certainly a timezone, but this engine does not know which: "W. Europe Standard Time", and names other versions of Intl have, like
// "Hora estàndard del Centre d'Europa"
const SEASON_REGEX = new RegExp(
	[
		'^(?!Local )(?:\\p{Lu}[\\p{L}.-]* )+(?:Standard|Daylight|Summer) Time$',
		"^[Hh]ora (?:est[áà]ndard?|de verano|d'estiu) (?:de|d'|l').*\\p{Lu}",
		'^\\p{Lu}.* (?:ordu estandarra|udako ordua)$',
		'^\\p{Lu}.* (?:standart|yozgi|kunduzgi) vaqti$',
		'^\\p{Lu}.* (?:стандарт|ёзги|кундузги) вақти$',
		'^\\p{Lu}.* (?:стандарт|зуны) цаг$',
		'^\\p{Lu}.* (?:стандартлӑ|ҫуллахи) вӑхӑчӗ$',
	].join('|'),
	'u',
);
// Cities or islands for the IANA database, but hardly meant as one. (And words that are no place: Intl need not be asked)
const NO_PLACE_REGEX =
	/^(?:local|start|end|arrival|departure|boarding|opening|closing|meeting|estimated|exact|server|system|center|christmas|easter|oral|reunion|wake)$/i;
// "hora de Madrid"
const PLACE_REGEX = /^[Hh]ora de (\p{Lu}.*)$/u;
// No name is as long: the longest of Intl has 63 characters (in Catalan)
const MAX_NAME_LENGTH = 100;

// (one more pair inside, as in "CET (Argel)"; the last can lack its end)
const COMMENT_REGEX = /\(((?:[^()]|\([^()]*\))*)\)?/g;
// What can be around a name in front of a date: "[UTC] ", "UTC: "
const SIGNS_REGEX = /^[\s["'<]+|[\s\]"'>:;,|=-]+$/g;

const HALF_YEAR_MS = 182 * DAY_MS;
const STYLES = ['long', 'longGeneric', 'shortGeneric'];

/*
 * What a remark says about the timezone `here` at `instant`: true when it is this one, or another one with the same time, false when
 * it is another one, null when the remark is about something else.
 */

const hasOffset = (here, instant, offsets) => offsets.some((minutes) => minutes * MINUTE_MS === offsetAt(here, instant));
const areSame = (ids, here, instant) => ids.every((id) => offsetAt(id, instant) === offsetAt(here, instant));
// Whether a timezone has the same time as today. (Santarém has had that of Brasilia since 2008)
const isAsToday = (here, instant) => offsetAt(here, instant) === offsetAt(here, Date.now());

function isTimezone(id) {
	try {
		return checkTimezone(id);
	} catch {
		return false;
	}
}

// The offset of "UTC+3", in minutes
function offsetOf(text) {
	const [match, zone, sign, hours = 0, minutes = 0] = OFFSET_REGEX.exec(text) ?? [];
	const value = +hours * 60 + +minutes;
	return match === undefined || (zone ?? sign) === undefined || value > MAX_OFFSET_MINUTES ? undefined : sign === '-' ? -value : value;
}

// The offsets of an abbreviation, or an offset. Undefined for everything else
function offsetsOf(text, here) {
	const offset = offsetOf(text);
	if (offset !== undefined) {
		return [offset];
	}
	const name = SMALL_US_REGEX.test(text) ? text.toUpperCase() : text;
	if (!ABBREVIATIONS.has(name)) {
		return undefined;
	}
	const local = LOCAL_ABBREVIATIONS.find(([regex]) => regex.test(here))?.[1][name];
	return local === undefined ? [ABBREVIATIONS.get(name)] : [ABBREVIATIONS.get(name), local];
}

// "CET", "CET/CEST", "Europe/Berlin", "Berlin, CET", "CET (Argel)"
function isCodeHere(name, isInFront, here, instant) {
	const text = FRAME_REGEX.exec(name)[1];
	const withPlace = OFFSET_AND_PLACE_REGEX.exec(text);
	if (withPlace !== null) {
		return hasOffset(here, instant, [offsetOf(withPlace[1])]);
	}
	if (ID_REGEX.test(text)) {
		return isTimezone(text) ? areSame([text], here, instant) : null;
	}
	const isAllowed = (code) => !isInFront || IN_FRONT.has(code) || /^(?:UTC|GMT)/i.test(code);
	const codes = text.replace(/ \([^()]*\)$/, '').split('/');
	const offsets = codes.map((code) => (isAllowed(code) ? offsetsOf(code, here) : undefined));
	if (offsets.every((list) => list !== undefined)) {
		return hasOffset(here, instant, offsets.flat());
	}
	const parts = text.split(/, ?/);
	const code = parts.length === 2 && !isInFront ? parts.find((part) => offsetsOf(part, here) !== undefined) : undefined;
	return code === undefined ? null : hasOffset(here, instant, offsetsOf(code, here));
}

// Whether Intl calls a timezone so at this time
function isNameOf(name, language, timezone, instant) {
	return STYLES.some((style) => plainName(timezoneName(language, timezone, style, instant) ?? '').toLowerCase() === name.toLowerCase());
}

function isNameHere(language, name, here, instant) {
	const ids = timezonesNamed(language, name);
	if (ids === undefined) {
		return null;
	}
	// (one that no timezone has all year, "Central European Summer Time", has to be printed for this one)
	const isKnownHere = ids.includes(here) && isAsToday(here, instant);
	return isKnownHere || isNameOf(name, language, here, instant) || (ids.length > 0 && areSame(ids, here, instant));
}

function isEnglishNameHere(name, here, instant) {
	const place = ENGLISH_REGEX.exec(name)?.[1];
	if (place === undefined || NO_PLACE_REGEX.test(place)) {
		return null;
	}
	if (UNIVERSAL_REGEX.test(place)) {
		return hasOffset(here, instant, [0]);
	}
	const city = timezoneOfCity(place);
	if (city !== undefined) {
		return areSame([city], here, instant);
	}
	const answer = isNameHere('en', name, here, instant) ?? isNameHere('en', `${place} time`, here, instant);
	if (answer !== null) {
		return answer;
	}
	// "Argentina Time" has a name with "standard" in it for Intl, "Turkey Standard Time" one without. (A country with a summer time has
	// another name then)
	const country = STANDARD_REGEX.exec(place)?.[1];
	const [id] = country === undefined ? [] : [timezoneOfCity(country), ...(timezonesNamed('en', `${country} time`) ?? [])].filter(Boolean);
	if (id !== undefined && offsetAt(id, instant) === offsetAt(id, instant - HALF_YEAR_MS)) {
		return areSame([id], here, instant);
	}
	return isNameHere('en', `${place} standard time`, here, instant) ?? (SEASON_REGEX.test(name) ? false : null);
}

function isHere(remark, isInFront, here, instant) {
	const name = plainName(remark);
	if (name === '') {
		return null;
	}
	const answer = isCodeHere(name, isInFront, here, instant);
	if (answer !== null || isInFront) {
		return answer; // (names in front of a date are rather what it is the time of)
	}
	const languages = NAMES.find(([, regex]) => regex.test(name))?.[0];
	if (languages === undefined || MEETING_REGEX.test(name)) {
		return isEnglishNameHere(name, here, instant);
	}
	const plain = name.replace(/^به | local(?= )/g, ''); // ("hora local de Colombia")
	const city = timezoneOfCity(PLACE_REGEX.exec(plain)?.[1] ?? '');
	if (city !== undefined) {
		// (some versions of Intl have the Catalan name of another island for Christmas Island)
		return areSame([city], here, instant) || languages.some((language) => isNameOf(plain, language, here, instant));
	}
	const general = plain.replace(/ \([^()]*\)$/, ''); // ("hora de Europa oriental (Egipto)")
	const isIn = (language) => isNameHere(language, plain, here, instant) ?? isNameHere(language, general, here, instant);
	return languages.reduce((found, language) => found ?? isIn(language), null) ?? (SEASON_REGEX.test(plain) ? false : null);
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
		const answer = remark.length > MAX_NAME_LENGTH ? null : isHere(isInFront ? remark.replace(SIGNS_REGEX, '') : remark, isInFront, here, instant);
		if (answer === true) {
			noteTimezoneUsed();
		}
		return answer === false;
	};
	return isOther(front, true) || Array.from(comments.matchAll(COMMENT_REGEX)).some(([, comment]) => isOther(comment, false));
}

module.exports = { namesOtherTimezone };
