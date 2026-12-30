// The timezones by their names, for texts like "09:05 (London time)" and "09:05 (hora de Europa central)".

const { boundedSet } = require('../core/bounded-set');
const { presentMs, presentDate } = require('../core/now');
const { DAY_MS } = require('../core/numbers');
const { latinDigits, withPlainSigns } = require('../core/signs');
const { timezoneError } = require('./offset');
const { getAvailableTimezones, printedName } = require('./info');

const HALF_YEAR_MS = 182 * DAY_MS;

const ID_SRC =
	'(?:Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Brazil|Canada|Chile|Etc|Europe|Indian|Mexico|Pacific|US)/[\\w+/-]+(?: [\\w+/-]+){0,3}';
const ID_REGEX = new RegExp(`^(?:${ID_SRC}|GMT0|EST5EDT|CST6CDT|MST7MDT|PST8PDT)$`, 'i');
const ID_IN_TEXT_REGEX = new RegExp(ID_SRC, 'gi');

// The cities in the ids of the IANA database: "sao paulo" -> America/Sao_Paulo. Made when the first one is needed. Engines list the
// old ids of some
let cities = null;
const OTHER_CITIES = [
	['beijing', 'Asia/Shanghai'],
	['ho chi minh city', 'Asia/Saigon'],
	['kathmandu', 'Asia/Katmandu'],
	['kolkata', 'Asia/Calcutta'],
	['kyiv', 'Europe/Kiev'],
	['yangon', 'Asia/Rangoon'],
];

// For each language `known`: the names Intl has in it -> the timezones with this name all year: "nepal time" -> ["Asia/Kathmandu"], and
// none for "central european summer time"; `since`: how many of YEARS back it was found; `read`: the timezones whose names these are; and
// `year`: when Intl was asked, as the names of today count first
const tables = new Map();
const MAX_TIMEZONES = 1000;
// (Intl writes Türkiye and South Korea)
const OTHER_NAMES = [
	['korea time', ['Asia/Seoul']],
	['turkey time', ['Europe/Istanbul']],
	['uk time', ['Europe/London']],
];
const isOtherName = (name) => OTHER_NAMES.some(([other]) => other === name.toLowerCase());
// Some timezones had other names: Almaty that of East Kazakhstan until 2024
const YEARS = [2023, 2017, 2012, 2004, 1998, 1992];

/**
 * A name without what differs between its spellings: white space, apostrophes, dashes and digits, marks that cannot be seen, and what is
 * around it ("[UTC]", "UTC:", '"UTC"', "= UTC"). The patterns are not made for long texts.
 *
 * @param {string} name
 * @returns {string}
 */
const plainName = (name) =>
	latinDigits(withPlainSigns(name))
		.replace(/\u200c|\u200d|\ufeff/g, '')
		.replace(/[‘’ʻʼ]/g, "'")
		.replace(/[\u2010\u2011]|[\u2012\u2013−](?=\s?\d)/g, '-')
		.replace(/±(?=0{1,2}(?::?00)?(?!\d))/g, '+')
		.replace(/\s+/g, ' ')
		.replace(/ ?\/ ?/g, '/')
		.replace(/^\((.*)\)$/, '$1')
		.replace(/^[^\p{L}\p{N}+-]+|[^\p{L}\p{N})]+$/gu, '');

// What timezoneOfId() has found, null for none: Intl takes as long to say no as for ten texts (bounded)
const foundIds = new Map();

/**
 * @param {string} text - "Europe/Berlin", "europe/berlin" or "America/New York"
 * @returns {string|undefined} the id of a timezone that exists
 */
function timezoneOfId(text) {
	if (!ID_REGEX.test(text)) {
		return undefined;
	}
	// "America/New York", "America/New-York", "America/Port au Prince", "Etc/GMT + 3"
	let id = foundIds.get(text);
	if (id === undefined) {
		const spellings = [text, text.replace(/[ -]/g, '_'), text.replace(/ /g, '-'), text.replace(/ ?([+-]) ?/g, '$1')];
		id = [...new Set(spellings)].find(isTimezone) ?? null;
		boundedSet(foundIds, text, id);
	}
	return id ?? undefined;
}

function isTimezone(id) {
	const error = timezoneError(id);
	// (V8 has "Internal error. Icu error." without memory, which does not say that there is no such timezone)
	if (error !== null && (error.name !== 'RangeError' || /internal/i.test(error.message))) {
		throw error;
	}
	return error === null;
}

/**
 * @param {string} text
 * @returns {string} without the ids of timezones, whose parts can be anything: "St" in "America/St_Johns"
 */
function withoutTimezoneIds(text) {
	if (text.indexOf('/') === -1) {
		return text;
	}
	return text.replace(ID_IN_TEXT_REGEX, (match) => {
		// ("America/La Paz Monday": as many words as belong to it)
		const words = match.split(' ');
		let count = words.length;
		while (count > 0 && timezoneOfId(words.slice(0, count).join(' ')) === undefined) {
			count--;
		}
		return ` ${words.slice(count).join(' ')}`;
	});
}

const cityOf = (id) =>
	id
		.slice(id.lastIndexOf('/') + 1)
		.replace(/_/g, ' ')
		.toLowerCase();

/**
 * @param {string} name - "São Paulo"
 * @returns {string|undefined} the id of its timezone
 */
function timezoneOfCity(name) {
	cities = cities ?? new Map([...getAvailableTimezones().map((id) => [cityOf(id), id]), ...OTHER_CITIES]);
	return cities.get(name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase());
}

/**
 * Whether the engine knows a style of the names (an older Hermes only has 'long' and 'short'). Any other error of Intl, for example without
 * memory, is one of the call: kept as "no names", it would make remarks of all timezones until the process ends.
 *
 * @param {string} style
 * @returns {boolean}
 */
function hasStyle(style) {
	const make = (options) => typeof new Intl.DateTimeFormat('en', options).formatToParts === 'function';
	try {
		return make({ timeZoneName: style });
	} catch {
		try {
			return make({ timeZoneName: style });
		} catch {
			make({}); // (throws when it is not the style)
			return false;
		}
	}
}

// The names of timezones at some dates. (For all of them, these are about 1,000 formatters that nobody needs again: 0.3 s)
function namesAt(language, dates, timezones) {
	const found = [];
	// (people write "Egypt Time", which Intl calls the time of Eastern Europe)
	for (const timeZoneName of ['long', 'longGeneric', ...(language === 'en' ? ['shortGeneric'] : [])].filter(hasStyle)) {
		for (const timeZone of timezones) {
			const formatter = new Intl.DateTimeFormat(language, { timeZone, timeZoneName, calendar: 'gregory' });
			dates.forEach((date, index) => {
				const name = plainName(printedName(formatter, date) ?? '').toLowerCase();
				found.push([index, name, timeZoneName === 'long' ? null : timeZone]);
			});
		}
	}
	return found;
}

function addNames({ known, since, read }, language, timezones) {
	const now = presentMs();
	// today's names first: an older one only counts when no timezone has it any more
	const dates = [now, now + HALF_YEAR_MS, ...YEARS.flatMap((year) => [Date.UTC(year, 0, 1), Date.UTC(year, 6, 1)])];
	const found = namesAt(language, dates, timezones).sort(([a], [b]) => a - b);
	for (const [index, name, id] of found) {
		const year = Math.floor(index / 2);
		if (!known.has(name) || since.get(name) > year) {
			known.set(name, []);
			since.set(name, year);
		}
		if (id !== null && since.get(name) === year && !known.get(name).includes(id)) {
			known.get(name).push(id);
		}
	}
	for (const timezone of timezones) {
		read.add(timezone);
	}
}

/**
 * @param {string} language
 * @returns {boolean} whether timezonesNamed() has the names of this language: to ask for them takes 0.3 s, and up to a second in a browser
 */
const hasNamesOf = (language) => tables.has(language);

/**
 * The timezones with a name of Intl.
 *
 * @param {string} language
 * @param {string} name - see plainName()
 * @param {string} here - a timezone whose names have to be known: Hermes has no list of the timezones, others have a few under another id
 * @returns {string[]|undefined} the ids of those that have it all year; undefined for another name
 */
function timezonesNamed(language, name, here) {
	const year = presentDate().getUTCFullYear();
	let table = tables.get(language);
	// (the clock of a device can be in 1970 until it is in a network)
	if (table === undefined || table.year !== year) {
		table = { known: new Map(OTHER_NAMES), since: new Map(), read: new Set(), year };
		addNames(table, language, getAvailableTimezones());
		tables.set(language, table);
	}
	if (!table.read.has(here) && table.read.size < MAX_TIMEZONES) {
		addNames(table, language, [here]);
	}
	return table.known.get(name.toLowerCase());
}

module.exports = { plainName, timezoneOfId, withoutTimezoneIds, timezoneOfCity, timezonesNamed, hasNamesOf, isOtherName };
