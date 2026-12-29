// The timezones by the names of places, for texts like "09:05 (London time)".

const { getAvailableTimezones, printedName } = require('./info');

// The cities in the names of the IANA database: "sao paulo" -> America/Sao_Paulo. Made when the first one is needed
let cities = null;
// The countries and other regions, as Intl has them in English: "nepal" -> Asia/Kathmandu, "alaska" -> America/Anchorage. (It writes
// Türkiye. The United States have several timezones: "ET".)
let regions = null;
const SHORT_NAMES = [
	['uk', 'Europe/London'],
	['turkey', 'Europe/Istanbul'],
];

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
	cities = cities ?? new Map(getAvailableTimezones().map((id) => [cityOf(id), id]));
	return cities.get(name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase());
}

// (836 formatters that nobody needs again: about 80 ms)
function readRegions() {
	const now = new Date();
	const found = [];
	try {
		for (const timeZoneName of ['longGeneric', 'shortGeneric']) {
			for (const timeZone of getAvailableTimezones()) {
				const name = printedName(new Intl.DateTimeFormat('en', { timeZone, timeZoneName }), now);
				const region = /^(.+?) Time(?: \(|$)/.exec(name)?.[1];
				if (region !== undefined) {
					found.push([region.replace(/’/g, "'").toLowerCase(), timeZone]);
				}
			}
		}
	} catch {
		// an engine without these styles (Hermes)
	}
	return new Map([...found, ...SHORT_NAMES]);
}

/**
 * @param {string} name - "Nepal", "Alaska", "Dumont d'Urville"
 * @returns {string|undefined} the id of a timezone there
 */
function timezoneOfRegion(name) {
	regions = regions ?? readRegions();
	return regions.get(name.toLowerCase());
}

module.exports = { timezoneOfCity, timezoneOfRegion };
