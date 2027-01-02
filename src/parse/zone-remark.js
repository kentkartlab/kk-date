// Timezones where readDateText() skips words: between parentheses, "09:05 (CET)", "9:05:07 (hora estándar de Europa central)", as Intl
// writes them in nine languages and people in all, and in front of the date, "UTC 2024-01-05 09:05".
//
// Such a timezone must not be skipped: the time would be read in another one without a word. Only where it is the one the text is
// read in anyway, it says nothing new. But a remark counts only when all of it is certainly a timezone. What only looks like one, or has
// one in it, is skipped like every other: "Hora de Embarque", "+10 MIN", "SGT Miller", "local time, not UTC", "End of summer time".

const { late } = require('../core/letters');
const { presentMs } = require('../core/now');
const { MINUTE_MS, HALF_YEAR_MS } = require('../core/numbers');
const { offsetAt } = require('../timezone/offset');
const { isOwnMinWeekday, isOwnWeekday, isValidDayName, languageOfParse } = require('../locale/names');
const { timezoneName } = require('../timezone/info');
const { plainName, timezoneOfId, timezoneOfCity, timezonesNamed, hasNamesOf, isOtherName } = require('../timezone/names');
const { resolveWallClock, wallClockToInstant } = require('../timezone/wall-clock');
const { periodNamed } = require('./word-order');
const { givenDisambiguation, timezoneOfParse, followInParse, noteTimezoneUsed } = require('./capture');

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
		UT: 0,
		WIB: 420,
		WITA: 480,
	}),
);
// "TSİ" (Turkish) and "МСК" (Russian). (Not as names of properties: in a page that is not in UTF-8, the script would not start)
const ABBREVIATIONS_ELSEWHERE = new Map([
	['TS\u0130', 'TRT'],
	['\u041c\u0421\u041a', 'MSK'],
]);
// What else they mean, and where
const LOCAL_ABBREVIATIONS = [
	[/^(?:Asia\/(?:Shanghai|Chongqing|Chungking|Harbin|Macau|Macao|Taipei)|PRC|ROC)$/i, { CST: 480, CDT: 540 }],
	[/^(?:America\/Havana|Cuba)$/i, { CST: -300, CDT: -240 }],
	[/^Asia\/Manila$/i, { PST: 480, PDT: 540 }],
	[/^Asia\/(?:Riyadh|Baghdad|Kuwait|Bahrain|Qatar|Aden)$/i, { AST: 180 }],
	[/^Pacific\/(?:Guam|Saipan)$/i, { GST: 600 }],
	[/^Asia\/Pyongyang$/i, { KST: 510 }], // (from 2015 to 2018)
	[/^(?:Europe\/(?:Moscow|Simferopol|Kirov|Volgograd)|W-SU)$/i, { MSK: 240 }], // (from 2011 to 2014)
];
const LOCAL_NAMES = new Set(LOCAL_ABBREVIATIONS.flatMap(([, local]) => Object.keys(local)));
// Those that are something else as well, for texts that say the offset, too
const OTHER_ABBREVIATIONS = { CAT: [120], EAT: [180], GMT: [0], IST: [330, 60, 120], UTC: [0], WAT: [60], WEST: [60], WET: [0], WIT: [540] };
// In front of a date, where a label can be: "EDT: " is a timetable in French, "SST: ", "KST: " and "ADT: " are anything
const IN_FRONT = new Set(['CET', 'CEST', 'EET', 'EEST', 'MEZ', 'MESZ']);
// (in small letters, "est" can be an estimate, and "ast" is a word)
const SMALL_WORDS = new Set(['est', 'ast', 'ut']);

// "UTC", "GMT+3", "UT+3", "+03:00", "Z", and in Persian "+3 گرینویچ"
const OFFSET_REGEX = /^(UTC|UT(?= ?[+-])|GMT|Z|گرینویچ)?(?: ?([+-]) ?(\d{1,2})(?::?(\d{2}))?)?(?: گرینویچ)?$/i;
// Also in hours that are no whole ones, "UTC+5.5": offsetOf() has no number for them, which is another offset than any. ("GMT-04:21:40" is left out: behind
// the offset in minutes, Date#toString() has it for the time before the timezones)
const NAMED_OFFSET_SRC = '(?:UTC?|GMT) ?[+-] ?\\d{1,2}(?::?\\d{2}|[.,:]\\d+)?';
// A place, with the dashes it can have: "Port-au-Prince", "Istanbul - "
const PLACE_SRC = '(?:[^\\d+-]|-(?=[^\\d+-]))+';
// "Istanbul, UTC+3", "Istanbul UTC+3", "Istanbul (UTC+3)", "GMT+03:00 Istanbul", "UTC+3h" ("+3h" alone can be a delay), "UTC+3 hours". No list has
// all places: any words are one, but not those that say the time is none of this timezone, "converted from UTC+3". (And "Istanbul, Etc/GMT-3" is UTC+3)
const OFFSET_AND_PLACE_REGEX = new RegExp(
	[
		'^(?!.*\\betc/|(?:.* )?(?:not|from|was|nicht|pas|no|non)(?: in)? (?:UT|GMT))',
		`(?:${PLACE_SRC}[^a-z\\d+])?(${NAMED_OFFSET_SRC})(?:h(?:rs|ours)?|(?![a-z])${PLACE_SRC})?$`,
	].join(''),
	'i',
);
// No timezone is further from UTC than 14 hours: "+30" is something else
const MAX_OFFSET_MINUTES = 14 * 60;
// What can be around it: "all times UTC", "in CET", "TZ: Europe/Berlin", "Timestamp UTC", "UTC time", "CET timezone", "hora CET"
const FRAME_REGEX =
	/^(?:(?:tz|time ?zone)(?:: ?| ?= ?| )|(?:all )?times?:? (?:in )?|in |(?:date|timestamp|datetime|date\/time) |hora )?(\S.*?)(?: time(?: ?zone)?)?$/i;

// The languages in which Intl writes the names between parentheses, by their words for "time"
const NAMES = [
	// ("hora de la montaña" is only a name in America)
	[['es', 'es-419', 'ca'], /^(?:hora(?:rio?)?|tiempo) /],
	// (Catalan ones often begin with a capital letter)
	[['ca', 'es', 'es-419'], /^(?:hora(?:rio?)?|temps) /i],
	[['hr'], /(?:^| )vrijeme(?: |$)/i],
	[['eu'], /(?:^| )ordu(?:a|tegia)?(?: |$)/i],
	[['uz'], / vaqti?(?: |$)/i],
	// (and one name in each of two languages has no word for "time": those of the Maldives and of Dumont d'Urville)
	[['uz-Cyrl'], / вақти?(?: |$)|^Мальдив ороллар$/i],
	[['mn'], /[ -]цаг(?: |$)| цагийн бүс$/i],
	[['cv'], / (?:вӑхӑчӗ|вӑхӑт|вхч)(?: |$)/i],
	[['fa'], /^(?:به )?(?:وقت|زمان) /],
	[['ps'], / وخت(?: |$)|^ډومونټ ډي ارول$/],
];
// Those with "hora" have a capital letter or one of these words: "hora de llegada" and "hora estimada" have neither. (Intl need not be
// asked, then)
const SPANISH_REGEX = late(String.raw`^.\S+ (?:.*\p{Lu}|.*(?:montaña|central|oriental|occidental|británica|britànica|àrab|universal))`, 'u');
// The time of a meeting. ("hora de Reunión" and the Catalan "Hora de Reunió" are that of the island, as Intl writes them)
const MEETING_REGEX = /^(?:[Hh]ora de reuni[óo]n?|Hora de Reuni[óo]n)$/;
// In English: "Eastern Time (US & Canada)", "US Pacific Time", "Mountain Time Zone", "London local time" -> with "Time" at the end
const ENGLISH_REGEX = late(String.raw`^(?:US )?(\p{L}.*?)(?: local)? time(?: zone)?(?: \([^()]*\))?$`, 'iu');
const STANDARD_REGEX = /^(.+) standard$/i;
const UNIVERSAL_REGEX = /^(?:(?:coordinated )?universal|greenwich mean)$/i;
// Certainly a timezone, but this engine does not know which: "W. Europe Standard Time", and names other versions of Intl have, like
// "Hora estàndard del Centre d'Europa"
const SEASON_REGEX = late(
	[
		'^(?!Local )(?:\\p{Lu}[\\p{L}.-]* )+(?:Standard|Daylight|Summer|STANDARD|DAYLIGHT|SUMMER) (?:Time|TIME)$',
		"^[Hh]ora (?:est[áà]ndard?|de verano|d'estiu) (?:de|d'|l').*\\p{Lu}",
		"^[Hh]ora (?:est[áà]ndard?|de verano|d'estiu) brit[áà]nica$",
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
const PLACE_REGEX = /^hora de (.+)$/i;
// No name is as long: the longest of Intl has 63 characters (in Catalan)
const MAX_NAME_LENGTH = 100;
// A date has one remark or two. With more different ones than these, a text is none: for each, Intl can be asked whether there is such a timezone
const MAX_REMARKS = 8;

// (one more pair inside, as in "CET (Argel)"; the last can lack its end)
const COMMENT_REGEX = /\(((?:[^()]|\([^()]*\))*)\)?/g;
// "Time zone: London time"
const ZONE_FRAME_REGEX = /^(?:tz|time ?zone)(?:: ?| ?= ?| )(?=\S)/i;

const STYLES = ['long', 'longGeneric', 'shortGeneric'];

/*
 * What a remark says about the timezone `here` at `instant`: true when it is this one, or another one with the same time, false when
 * it is another one, null when the remark is about something else.
 */

const hasOffset = (here, instant, offsets) => offsets.some((minutes) => minutes * MINUTE_MS === offsetAt(here, instant));
const areSame = (ids, here, instant) => ids.every((id) => offsetAt(id, instant) === offsetAt(here, instant));
// Whether a timezone has the same time as today. (Santarém has had that of Brasilia since 2008)
const isAsToday = (here, instant) => offsetAt(here, instant) === offsetAt(here, presentMs());

// The offset of "UTC+3", "+0300" or "Z", in minutes. NaN when there is no such time, "+00:60" and "+15:00": that is no timezone of any place. ("+30" and "+1500" can
// be anything)
function offsetOf(text) {
	const [match, zone, sign, hours = 0, minutes = 0] = OFFSET_REGEX.exec(text) ?? [];
	if (match === undefined || (zone ?? sign) === undefined) {
		return undefined;
	}
	const value = +hours * 60 + +minutes;
	if (value > MAX_OFFSET_MINUTES) {
		return text.includes(':') ? Number.NaN : undefined;
	}
	return minutes > 59 ? Number.NaN : sign === '-' ? -value : value;
}

// The offsets of an abbreviation, or an offset. Undefined for everything else
function offsetsOf(text, here) {
	const offset = offsetOf(text);
	if (offset !== undefined) {
		return [offset];
	}
	const written = text === text.toLowerCase() && !SMALL_WORDS.has(text) ? text.toUpperCase() : text;
	const name = ABBREVIATIONS_ELSEWHERE.get(written) ?? written;
	if (!ABBREVIATIONS.has(name)) {
		return undefined;
	}
	if (LOCAL_NAMES.has(name)) {
		noteTimezoneUsed(); // (whatever the answer is: it is another one elsewhere)
	}
	const local = LOCAL_ABBREVIATIONS.find(([regex]) => regex.test(here))?.[1][name];
	return local === undefined ? [ABBREVIATIONS.get(name)] : [ABBREVIATIONS.get(name), local];
}

// "CET", "CET/CEST", "Europe/Berlin", "Berlin, CET", "CET (Argel)"
function isCodeHere(name, isInFront, here, instant) {
	const text = FRAME_REGEX.exec(name)[1];
	const isAllowed = (code) => !isInFront || IN_FRONT.has(code) || /^(?:UTC|GMT)/i.test(code);
	const codes = text.replace(/ \([^()]*\)$/, '').split('/');
	const offsets = codes.map((code) => (isAllowed(code) ? offsetsOf(code, here) : undefined));
	if (offsets.every((list) => list !== undefined)) {
		return hasOffset(here, instant, offsets.flat());
	}
	const withPlace = OFFSET_AND_PLACE_REGEX.exec(text);
	if (withPlace !== null) {
		return hasOffset(here, instant, [offsetOf(withPlace[1])]);
	}
	const parts = text.split(/, ?/);
	const id = timezoneOfId(text) ?? (parts.length === 2 && !isInFront ? (timezoneOfId(parts[0]) ?? timezoneOfId(parts[1])) : undefined);
	if (id !== undefined) {
		return areSame([id], here, instant);
	}
	const code = parts.length === 2 && !isInFront ? parts.find((part) => offsetsOf(part, here) !== undefined) : undefined;
	return code === undefined ? null : hasOffset(here, instant, offsetsOf(code, here));
}

// Whether Intl calls a timezone so at this time
function isNameOf(name, language, timezone, instant) {
	return STYLES.some((style) => plainName(timezoneName(language, timezone, style, instant) ?? '').toLowerCase() === name.toLowerCase());
}

function isNameHere(language, name, here, instant) {
	if (!hasNamesOf(language) && isNameOf(name, language, here, instant)) {
		return true; // (its own name: nobody needs to know the others)
	}
	const ids = timezonesNamed(language, name, here);
	if (ids === undefined) {
		return null;
	}
	// (one that no timezone has all year, "Central European Summer Time", has to be printed for this one)
	if ((ids.includes(here) && isAsToday(here, instant)) || isNameOf(name, language, here, instant)) {
		return true;
	}
	// (Morocco has "Western European Standard Time" all year from 2027 on, and had another name before. "UK time" is no name of Intl at any time)
	const named = isOtherName(name) ? ids : ids.filter((id) => isNameOf(name, language, id, instant));
	return named.length > 0 && areSame(named, here, instant);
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
	const [id] = country === undefined ? [] : [timezoneOfCity(country), ...(timezonesNamed('en', `${country} time`, here) ?? [])].filter(Boolean);
	if (id !== undefined && offsetAt(id, instant) === offsetAt(id, instant - HALF_YEAR_MS)) {
		return areSame([id], here, instant);
	}
	return isNameHere('en', `${place} standard time`, here, instant) ?? (SEASON_REGEX.test(name) ? false : null);
}

// What is in front of a date: "UTC: ", "[Europe/Berlin] ", "UTC Monday, ", "UTC PM 3:47 ". (Names are rather what it is the time of)
function isFrontHere(front, here, instant) {
	const name = plainName(front);
	const answer = name === '' ? null : isCodeHere(name, true, here, instant);
	const words = name.split(' ');
	if (answer !== null || words.length === 1) {
		return answer;
	}
	const isWithout = (others, rest) => {
		const code = plainName(rest.join(' ')); // (none in "- Friday, ")
		const found = code === '' ? null : isCodeHere(code, true, here, instant);
		// (asked last: the names are those of all languages)
		const isOther = (word) => isValidDayName(word.replace(/[.,:]+$/, '')) || periodNamed(word) !== undefined;
		return found !== null && isOther(others.join(' ')) ? found : null;
	};
	return [-1, 1].reduce(
		(found, at) => found ?? isWithout(words.slice(at), words.slice(0, at)) ?? isWithout(words.slice(0, at), words.slice(at)),
		null,
	);
}

function isCommentHere(comment, here, instant) {
	const name = plainName(comment).replace(ZONE_FRAME_REGEX, '');
	if (name === '') {
		return null;
	}
	const answer = isCodeHere(name, false, here, instant);
	if (answer !== null) {
		return answer;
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
	if (languages.includes('es') && !SPANISH_REGEX.test(plain)) {
		return null;
	}
	const general = plain.replace(/ \([^()]*\)$/, ''); // ("hora de Europa oriental (Egipto)")
	const isIn = (language) => isNameHere(language, plain, here, instant) ?? isNameHere(language, general, here, instant);
	return languages.reduce((found, language) => found ?? isIn(language), null) ?? (SEASON_REGEX.test(plain) ? false : null);
}

// Chuvash is the only language in which Intl writes abbreviations between parentheses, "17:15:16 (IST Indian)". Many of them are words in
// others, "(ART)", "(PET)", and only count when it is the global language and in its dates: those with a letter of its own, and the months without
// one, which are "нар." (February), March, April, October and December
const CHUVASH_REGEX = late(String.raw`[ӑӗҫӳ]|(?:^|[^\p{L}])(?:нар|пуш|ака|юпа|раш(?:тав)?)(?!\p{L})`, 'iu');
const CHUVASH_NAME_REGEX = /^(?:[A-Z]{2,6}|VnzlT)(?: [A-Z][A-Za-z]+)*$| (?:вхч|ВХЧ)$/;

function isChuvashNameHere(comment, here, instant) {
	const name = plainName(comment);
	if (isOwnWeekday(name) || isOwnMinWeekday(name)) {
		return null; // "(FRI)", "(FR)"
	}
	const own = plainName(timezoneName('cv', here, 'short', instant) ?? '');
	return own.toLowerCase() === name.toLowerCase() ? true : CHUVASH_NAME_REGEX.test(name) ? false : null;
}

/**
 * Whether a text names another timezone than the one it is read in.
 *
 * @param {string} comments - see splitComments()
 * @param {string} front - what is in front of its date
 * @param {number} wall - the wall clock the text names, UTC-encoded
 * @param {string} plain - the text without the comments
 * @returns {boolean}
 */
function namesOtherTimezone(comments, front, wall, plain) {
	followInParse(true); // (the text can name the timezone the system had before, whose clock Date does not have any more)
	const here = timezoneOfParse();
	const option = givenDisambiguation();
	// (the constructor rejects what 'reject' does not take, when the timezone is this one)
	const isPlain = option === 'compatible' || option === 'reject';
	const instant = isPlain ? wallClockToInstant(here, wall) : resolveWallClock(here, wall, option);
	const isOther = (text, ask) => {
		// (first: the patterns are not made for long texts)
		const answer = text.length > MAX_NAME_LENGTH ? null : ask(text, here, instant);
		if (answer === true) {
			noteTimezoneUsed();
		}
		return answer === false;
	};
	const remarks = new Set();
	for (const [, comment] of comments.matchAll(COMMENT_REGEX)) {
		if (remarks.add(comment).size > MAX_REMARKS) {
			return true;
		}
	}
	const isChuvash = remarks.size > 0 && (languageOfParse() === 'cv' || CHUVASH_REGEX.test(plain));
	const isRemarkHere = (...remark) => isCommentHere(...remark) ?? (isChuvash ? isChuvashNameHere(...remark) : null);
	return isOther(front, isFrontHere) || [...remarks].some((comment) => isOther(comment, isRemarkHere));
}

// An offset and nothing else, "(+5:30)" as well. "(+1)" can be a day, "(+30)" and "(+1500)" anything, and "(UTC-05:00 New York)" is the name of a
// timezone in summer, too
const WHOLE_OFFSET_REGEX = new RegExp(`^(?:${NAMED_OFFSET_SRC}|[+-]\\d\\d?:\\d\\d|[+-](?:0\\d|1[0-4])(?:\\d\\d)?)$`, 'i');

/**
 * Whether one of the comments is another offset than that of the text, or none that exists: "10:30 +03:00 (GMT-04:00)", "10:30 +03:00 (GMT+15)".
 *
 * @param {string} comments - see splitComments()
 * @param {number} offset - in seconds
 * @returns {boolean}
 */
const namesOtherOffset = (comments, offset) =>
	[...comments.matchAll(COMMENT_REGEX)].some(([, comment]) => {
		const name = comment.length > MAX_NAME_LENGTH ? '' : plainName(comment);
		return WHOLE_OFFSET_REGEX.test(name) && offsetOf(name) * 60 !== offset;
	});

/**
 * Whether a timezone with this abbreviation has this offset: "+0200 CEST", as Go prints both.
 *
 * @param {string} abbreviation
 * @param {number} offset - in minutes
 * @returns {boolean}
 */
const isAbbreviationOf = (abbreviation, offset) =>
	ABBREVIATIONS.get(abbreviation) === offset ||
	OTHER_ABBREVIATIONS[abbreviation]?.includes(offset) === true ||
	LOCAL_ABBREVIATIONS.some(([, local]) => local[abbreviation] === offset);

module.exports = { offsetOf, namesOtherOffset, namesOtherTimezone, isAbbreviationOf };
