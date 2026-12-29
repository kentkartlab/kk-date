// The timezones by their names, for texts like "09:05 (London time)" and "09:05 (hora de Europa central)".

const { DAY_MS } = require('../core/numbers');
const { checkTimezone } = require('./offset');
const { getAvailableTimezones, printedName } = require('./info');

const HALF_YEAR_MS = 182 * DAY_MS;

const ID_SRC =
	'(?:Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Brazil|Canada|Chile|Etc|Europe|Indian|Mexico|Pacific|US)/[\\w+/-]+(?: [\\w+/-]+){0,3}';
const ID_REGEX = new RegExp(`^${ID_SRC}$`, 'i');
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

// language -> the names Intl has in it -> the timezones with this name all year: "nepal time" -> ["Asia/Kathmandu"], and none for
// "central european summer time"
const names = new Map();
// (Intl writes Türkiye and South Korea)
const OTHER_NAMES = [
	['korea time', ['Asia/Seoul']],
	['turkey time', ['Europe/Istanbul']],
	['uk time', ['Europe/London']],
];
// Some timezones had other names: Almaty that of East Kazakhstan until 2024
const YEARS = [2023, 2017, 2012, 2004, 1998, 1992];

/**
 * A name without what differs between its spellings: white space, apostrophes, signs and digits, marks that cannot be seen, and what is
 * around it ("[UTC]", "UTC:", '"UTC"', "= UTC"). The patterns are not made for long texts.
 *
 * @param {string} name
 * @returns {string}
 */
const plainName = (name) =>
	name
		.replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
		.replace(/[‘’ʻʼ]/g, "'")
		.replace(/[−–](?=\s?[\d۰-۹])/g, '-')
		.replace(/±(?=0{1,2}(?::?00)?(?!\d))/g, '+')
		.replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
		.replace(/\s+/g, ' ')
		.replace(/ ?\/ ?/g, '/')
		.replace(/^\((.*)\)$/, '$1')
		.replace(/^[^\p{L}\p{N}+-]+|[^\p{L}\p{N})]+$/gu, '');

/**
 * @param {string} text - "Europe/Berlin", "europe/berlin" or "America/New York"
 * @returns {string|undefined} the id of a timezone that exists
 */
function timezoneOfId(text) {
	if (!ID_REGEX.test(text)) {
		return undefined;
	}
	// "America/New York", "America/New-York", "America/Port au Prince", "Etc/GMT + 3"
	const spellings = [text, text.replace(/[ -]/g, '_'), text.replace(/ /g, '-'), text.replace(/ ?([+-]) ?/g, '$1')];
	return spellings.find(isTimezone);
}

function isTimezone(id) {
	try {
		return checkTimezone(id);
	} catch {
		return false;
	}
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

// The names of all timezones at some dates, with those timezones. (About 1,000 formatters that nobody needs again: about 100 ms)
function namesAt(language, dates) {
	const found = [];
	try {
		// (people write "Egypt Time", which Intl calls the time of Eastern Europe)
		for (const timeZoneName of ['long', 'longGeneric', ...(language === 'en' ? ['shortGeneric'] : [])]) {
			for (const timeZone of getAvailableTimezones()) {
				const formatter = new Intl.DateTimeFormat(language, { timeZone, timeZoneName, calendar: 'gregory' });
				dates.forEach((date, index) => {
					const name = plainName(printedName(formatter, date) ?? '').toLowerCase();
					found.push([index, name, timeZoneName === 'long' ? null : timeZone]);
				});
			}
		}
	} catch {
		// an engine without these styles (Hermes)
	}
	return found;
}

function readNames(language) {
	const now = Date.now();
	const known = new Map(OTHER_NAMES);
	const since = new Map();
	// today's names first: an older one only counts when no timezone has it any more
	const dates = [now, now + HALF_YEAR_MS, ...YEARS.flatMap((year) => [Date.UTC(year, 0, 1), Date.UTC(year, 6, 1)])];
	const found = namesAt(language, dates).sort(([a], [b]) => a - b);
	for (const [index, name, id] of found) {
		const year = Math.floor(index / 2);
		if (!known.has(name)) {
			known.set(name, []);
			since.set(name, year);
		}
		if (id !== null && since.get(name) === year && !known.get(name).includes(id)) {
			known.get(name).push(id);
		}
	}
	return known;
}

/**
 * The timezones with a name of Intl.
 *
 * @param {string} language
 * @param {string} name - see plainName()
 * @returns {string[]|undefined} the ids of those that have it all year; undefined for another name
 */
function timezonesNamed(language, name) {
	let known = names.get(language);
	if (known === undefined) {
		known = readNames(language);
		names.set(language, known);
	}
	return known.get(name.toLowerCase());
}

module.exports = { plainName, timezoneOfId, withoutTimezoneIds, timezoneOfCity, timezonesNamed };
