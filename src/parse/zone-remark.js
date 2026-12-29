// Timezones where readDateText() skips them: between parentheses, "09:05 (CET)", "9:05:07 (hora estándar de Europa central)", as Intl
// writes them in nine languages and people in all, and in front of the date, "UTC 2024-01-05 09:05".
//
// A remark is skipped, but not a timezone: the time would be read in another one without a word. Only where it is the one the text is
// read in anyway, it says nothing new.

const { DAY_MS, MINUTE_MS } = require('../core/numbers');
const { offsetAt, checkTimezone } = require('../timezone/offset');
const { timezoneName } = require('../timezone/info');
const { timezoneOfCity, timezoneOfRegion } = require('../timezone/places');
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
// "CET", "Berlin, CET", "CET (Argel)", "CET time"
const ABBREVIATION_REGEX = new RegExp(`^(?:\\D*[,/] ?)?(${Object.keys(ABBREVIATIONS).join('|')})(?: time| ?[(,/]\\D*)?$`);
// (small letters are read outside of the parentheses, too; but "est" can also be an estimate)
const US_ABBREVIATION_REGEX = /^[ecmp][sd]t$/i;
// "+03:00", "Z", and in Persian "+3 گرینویچ". No timezone is further from UTC than 14 hours: "+30" is something else
const OFFSET_REGEX = /^(?:([+-])(\d{1,2})(?::?(\d{2}))?(?: گرینویچ)?|Z|UT|گرینویچ)$/i;
const MAX_OFFSET_MINUTES = 14 * 60;
// "UTC", "GMT+3", "Istanbul, UTC+3", "all times UTC"; but not "07:05 UTC", which is the same time once more
const UTC_REGEX = /^(?:\D*[^\p{L}\d])?(?:UTC|GMT)(?: ?([+-])(\d{1,2})(?::?(\d{2}))?)?(?:[^\p{L}\d]\D*)?$/iu;
const ID_REGEX = /^(?:Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Brazil|Canada|Chile|Etc|Europe|Indian|Mexico|Pacific|US)\/[\w+/-]+$/;

// How the names look that Intl writes between parentheses, and in English. Each has the word for "time" of its language, next to a place
// ("vrijeme Davisa") or to a word like "standard" or "eastern". "hora estimada" and "lokalno vrijeme" have neither.
const NAMES = [
	[
		['en'],
		/^(?:.+ (?:standard|daylight|summer)|(?:.* )?(?:universal|greenwich mean|eastern|western|central|mountain|pacific|atlantic|european|africa|arabian|amazon|argentina|brasilia)|(?:east|west) [^,]+) time(?: zone)?(?: ?[(,/].*)?$/i,
	],
	[
		['es', 'ca'],
		/^(?:hora(?:rio?)? (?:est[áà]ndard?|de verano|d'estiu|central|oriental|occidental|peninsular|británica|britànica|àrab|universal)(?!\p{L})|(?:tiempo|temps) universal)/iu,
	],
	[
		['es', 'ca'],
		/^[Hh]ora(?:rio?)? (?:local )?(?:del?:? |d')(?:(?:las?|los|les|islas?|illes?|illa|del?|meridi(?:ano|à)|océano|oceà|extremo?|oriental|est|oest|muntanya|mig|estiu) |d'|l')*(?!(?:Salida|Llegada|Inicio|Fin|Cierre|Apertura|Entrada|Sortida|Arribada|Inici)(?!\p{L}))\p{Lu}/u,
	],
	[['hr', 'sr-Latn'], /(?:^| )(?:standardno|univerzalno|ljetno|letnje|istočno|zapadno|središnje|[\p{L}-]+[sšč]ko) vr(?:ij)?eme(?!\p{L})/iu],
	[['hr'], /(?:^| )vr(?:ij)?eme (?:(?:za|grada|otoka) )?\p{Lu}/u],
	[['eu'], /^(?:(?!Tokiko)\p{Lu}.* |(?=ordu unibertsal))ordu(?:a|tegia)?(?!\p{L})/u],
	[['uz'], /^(?!Mahalliy)\p{Lu}.* vaqti?(?!\p{L})/u],
	[['uz-Cyrl'], /^(?!Маҳаллий)\p{Lu}.* вақти?(?!\p{L})/u],
	[['mn'], /^(?!Орон нутгийн)\p{Lu}.* цаг(?:ийн бүс)?(?!\p{L})/u],
	[['cv'], /^(?!Вырӑнти)\p{Lu}.* (?:вӑхӑчӗ|вӑхӑт|вхч)(?!\p{L})/u],
	[['fa'], /^(?!.*محلی).*(?:وقت|زمان هماهنگ)/],
	[['ps'], /^(?!.*(?:محلي|ځايي)).*وخت/],
];
// "London time", "Nepal Time". (The first words are no places, or hardly meant as one: Easter is an island, Center in North Dakota)
const PLACE_AND_TIME_REGEX = /^(?!(?:Local|Start|End|Arrival|Departure|Estimated|Easter|Center) time)(\p{L}.*?) time(?: \(.*)?$/iu;
// "Turkey Standard Time": Intl has no such name
const STANDARD_TIME_REGEX = /^(.+) standard time$/i;
// The place in "hora de Madrid"
const PLACE_REGEX = /^.[^\p{Lu}]*(\p{Lu}[^()]*)/u;
// No name is as long: the longest of Intl has 63 characters (in Catalan)
const MAX_NAME_LENGTH = 100;

// (one more pair inside, as in "CET (Argel)"; the last can lack its end)
const COMMENT_REGEX = /\(((?:[^()]|\([^()]*\))*)\)?/g;
// What can be behind a name: "UTC: "
const END_REGEX = /[\s:,;-]+$/;

// A name without what differs between its spellings: white space, apostrophes, signs and digits, and marks that cannot be seen. (Ruby on
// Rails and Windows have "Eastern Time (US & Canada)")
const plainName = (name) =>
	name
		.replace(/[\u200e\u200f]/g, '')
		.replace(/[‘’ʻʼ]/g, "'")
		.replace(/[−–](?=[\d۰-۹])/g, '-')
		.replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
		.replace(/ \(US & Canada\)$/, '')
		.replace(/\s+/g, ' ')
		.trim();
const HALF_YEAR_MS = 182 * DAY_MS;
const STYLES = ['long', 'short', 'longGeneric', 'shortGeneric'];

/**
 * What a remark says about the timezone.
 *
 * @param {string} name - see plainName()
 * @param {string} here - the timezone the text is read in
 * @returns {{offsets: number[]}|{timezone: string}|{languages: string[]}|null} its possible offsets in minutes, its id, or the languages
 * in which it is the name of one; null when it is about something else
 */
function readRemark(name, here) {
	const offset = OFFSET_REGEX.exec(name) ?? UTC_REGEX.exec(name);
	if (offset !== null) {
		const [, sign, hours = 0, minutes = 0] = offset;
		const value = +hours * 60 + +minutes;
		return value > MAX_OFFSET_MINUTES ? null : { offsets: [sign === '-' ? -value : value] };
	}
	const abbreviation = ABBREVIATION_REGEX.exec(name)?.[1] ?? (US_ABBREVIATION_REGEX.test(name) ? name.toUpperCase() : undefined);
	if (abbreviation !== undefined) {
		const local = LOCAL_ABBREVIATIONS.find(([regex]) => regex.test(here))?.[1][abbreviation];
		return { offsets: [ABBREVIATIONS[abbreviation], local] };
	}
	if (ID_REGEX.test(name)) {
		return isTimezone(name) ? { timezone: name } : null;
	}
	const languages = NAMES.find(([, regex]) => regex.test(name))?.[0];
	if (languages !== undefined) {
		return { languages };
	}
	const place = PLACE_AND_TIME_REGEX.exec(name)?.[1];
	const timezone = place === undefined ? undefined : (timezoneOfCity(place) ?? timezoneOfRegion(place));
	return timezone === undefined ? null : { timezone };
}

function isTimezone(id) {
	try {
		return checkTimezone(id);
	} catch {
		return false;
	}
}

/**
 * @param {string} name
 * @param {number} wall - what the clock shows, UTC-encoded
 * @param {string} timezone - in which the text is read
 * @returns {boolean} whether the remark names a timezone in which it is another instant
 */
function isOtherTimezone(name, wall, timezone) {
	const remark = readRemark(name, timezone);
	if (remark === null) {
		return false;
	}
	noteTimezoneUsed();
	const option = givenDisambiguation();
	const instant = option === 'compatible' ? wallClockToInstant(timezone, wall) : resolveWallClock(timezone, wall, option);
	const offset = offsetAt(timezone, instant);
	if (remark.offsets !== undefined) {
		return !remark.offsets.some((minutes) => minutes * MINUTE_MS === offset);
	}
	if (remark.timezone !== undefined) {
		return offsetAt(remark.timezone, instant) !== offset;
	}
	const isNameIn = (language) =>
		STYLES.some((style) => plainName(timezoneName(language, timezone, style, instant) ?? '').toLowerCase() === name.toLowerCase());
	if ([...remark.languages, global_config.locale].some(isNameIn)) {
		return false;
	}
	// "hora de Madrid" is no name of Intl
	const other = timezoneOfCity(PLACE_REGEX.exec(name)?.[1] ?? '') ?? timezoneOfStandardTime(name, instant);
	return other === undefined || offsetAt(other, instant) !== offset;
}

// The timezone of a place that has the same time all year: elsewhere a name with "standard" in it is none for the summer
function timezoneOfStandardTime(name, instant) {
	const place = STANDARD_TIME_REGEX.exec(name)?.[1];
	const timezone = place === undefined ? undefined : timezoneOfRegion(place);
	const isSame = timezone !== undefined && offsetAt(timezone, instant - HALF_YEAR_MS) === offsetAt(timezone, instant);
	return isSame ? timezone : undefined;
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
	const timezone = timezoneOfParse();
	const remarks = Array.from(comments.matchAll(COMMENT_REGEX), ([, comment]) => comment);
	return [...remarks, front].some((remark) => {
		// (first: the patterns are not made for long texts)
		if (remark.length > MAX_NAME_LENGTH) {
			return false;
		}
		const name = plainName(remark.replace(END_REGEX, ''));
		return name !== '' && isOtherTimezone(name, wall, timezone);
	});
}

module.exports = { namesOtherTimezone };
