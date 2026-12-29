// The timezones by their names, for texts like "09:05 (London time)" and "09:05 (hora de Europa central)".

const { DAY_MS } = require('../core/numbers');
const { getAvailableTimezones, printedName } = require('./info');

const HALF_YEAR_MS = 182 * DAY_MS;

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
 * A name without what differs between its spellings: white space, apostrophes, signs and digits, and marks that cannot be seen.
 *
 * @param {string} name
 * @returns {string}
 */
const plainName = (name) =>
	name
		.replace(/[\u200e\u200f]/g, '')
		.replace(/[‘’ʻʼ]/g, "'")
		.replace(/[−–](?=[\d۰-۹])/g, '-')
		.replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
		.replace(/\s+/g, ' ')
		.trim();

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

module.exports = { plainName, timezoneOfCity, timezonesNamed };
