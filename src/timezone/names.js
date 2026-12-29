// The timezones by their names, for texts like "09:05 (London time)" and "09:05 (hora de Europa central)".

const { getAvailableTimezones, printedName } = require('./info');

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

// language -> the names Intl has in it: "nepal time" -> ["Asia/Kathmandu"]
const names = new Map();
// (Intl writes Türkiye and South Korea)
const OTHER_NAMES = [
	['korea time', 'Asia/Seoul'],
	['turkey time', 'Europe/Istanbul'],
	['uk time', 'Europe/London'],
];
// Some timezones had other names: Almaty that of East Kazakhstan until 2024
const YEARS = [1992, 1998, 2004, 2012, 2017, 2023];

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

// (836 formatters that nobody needs again: about 100 ms)
function readNames(language) {
	const dates = [Date.now(), ...YEARS.map((year) => Date.UTC(year, 6, 1))];
	const found = new Map(OTHER_NAMES.map(([name, id]) => [name, new Set([id])]));
	const add = (id, timeZoneName) => {
		const formatter = new Intl.DateTimeFormat(language, { timeZone: id, timeZoneName, calendar: 'gregory' });
		for (const date of dates) {
			const name = plainName(printedName(formatter, date) ?? '').toLowerCase();
			found.set(name, (found.get(name) ?? new Set()).add(id));
		}
	};
	try {
		add('UTC', 'long');
		for (const id of getAvailableTimezones()) {
			add(id, 'longGeneric');
			add(id, 'shortGeneric');
		}
	} catch {
		// an engine without these styles (Hermes)
	}
	return found;
}

/**
 * The timezones to which Intl gives a name that holds all year, or has given it.
 *
 * @param {string} language
 * @param {string} name - see plainName()
 * @returns {string[]} their ids, none for another name
 */
function timezonesNamed(language, name) {
	let known = names.get(language);
	if (known === undefined) {
		known = readNames(language);
		names.set(language, known);
	}
	return [...(known.get(name.toLowerCase()) ?? [])];
}

module.exports = { plainName, timezoneOfCity, timezonesNamed };
