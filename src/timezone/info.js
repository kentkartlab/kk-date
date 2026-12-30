// Timezone information for display: DST, abbreviations, names, the list of timezones.

const { boundedSet, TIMEZONE_CACHE_LIMIT } = require('../core/bounded-set');
const { shown } = require('../core/errors');
const { presentDate, presentMs } = require('../core/now');
const { DAY_MS, HOUR_MS, MAX_DATE_MS, MINUTE_MS } = require('../core/numbers');
const { daysInMonth, daysFromCivil } = require('../calendar/fields');
const { getTimezoneOffset, zoneOffsetMs, checkTimezone, firstSpelling, engineName } = require('./offset');
const { wallClockToInstant } = require('./wall-clock');
const { daylightException } = require('./daylight-exceptions');
const { timezone_abbreviation_cache, global_config, COMMON_TIMEZONES, timezone_long_name_cache } = require('../../constants');

/**
 * Get timezone information including DST status
 *
 * @param {string} timezone - IANA timezone identifier
 * @param {Date} date - Date for which to get info (defaults to current date)
 * @returns {object} - Timezone information. `standardOffset` and `daylightOffset` are the offsets without and
 * with daylight saving time, of which `offset` is one; they are the same when the year has none
 */
function getTimezoneInfo(timezone, date = presentDate()) {
	try {
		checkTimezone(timezone);

		const offset = getTimezoneOffset(timezone, date);
		const isDST = isDaylightOffset(timezone, date.getTime(), offset);
		const { standardOffset, daylightOffset } = isDST ? offsetsInDaylightTime(timezone, date, offset) : offsetsInStandardTime(timezone, date, offset);

		return { timezone, offset, isDST, abbreviation: abbreviationAt(timezone, date), standardOffset, daylightOffset };
	} catch (error) {
		throw new Error(`Failed to get timezone info for ${shown(timezone)}: ${error.message}`);
	}
}

// The nearest standard time that is lower than the daylight time in force at `ms`, for up to ten years back (-1) or ahead (1). It is looked for
// at fixed dates, so that all days of a summer have the same one: in 2004, Ushuaia had another one for three weeks
function nearestStandardOffset(timezone, ms, offset, direction) {
	const step = 30 * DAY_MS;
	const start = (direction < 0 ? Math.floor(ms / step) : Math.ceil(ms / step)) * step;
	for (let i = 0; i < 122; i++) {
		const other = start + direction * i * step; // (behind the range of Date, the offset is that of its end)
		const lower = zoneOffsetMs(timezone, other);
		if (lower < offset && !isDaylightOffset(timezone, other, lower)) {
			return lower;
		}
	}
	return Number.NEGATIVE_INFINITY;
}

// The standard time of the summers for which the offsets do not tell it: it began together with the daylight time, or the clocks were not one hour
// ahead. (The column STDOFF of the IANA database: names in small letters, a time before and one behind, the offset. Another daylight time was
// in force before two of them: these begin at the moment of the change)
const STANDARD_OFFSETS = [
	['america/argentina/buenos_aires america/buenos_aires america/argentina/rio_gallegos', [1999, 9, 1], [2000, 2, 10], -4 * HOUR_MS],
	['america/indiana/marengo america/kentucky/louisville america/louisville', [1974, 0, 1], [1974, 10, 1], -6 * HOUR_MS],
	['america/montevideo', [1923, 8, 1], [1924, 3, 10], -3.5 * HOUR_MS],
	['america/montevideo', [1942, 11, 14, 3], [1943, 2, 20], -3 * HOUR_MS],
	['asia/qyzylorda', [1991, 2, 1], [1991, 9, 10], 4 * HOUR_MS],
	['europe/moscow w-su', [1918, 4, 1], [1919, 6, 1], 2 * HOUR_MS + 31 * MINUTE_MS + 19000],
	['europe/monaco europe/paris', [1944, 7, 24, 22], [1945, 9, 1], 0],
	['europe/samara', [1991, 2, 1], [1991, 9, 10], 2 * HOUR_MS],
	['pacific/rarotonga', [1978, 10, 1], [1979, 2, 10], -10 * HOUR_MS],
].map(([names, from, until, offset]) => ({ names: names.split(' '), from: Date.UTC(...from), until: Date.UTC(...until), offset }));

// timezone as it is spelt -> its rows of STANDARD_OFFSETS (bounded)
const foundRows = new Map();

function standardOffsetsOf(timezone) {
	let rows = foundRows.get(timezone);
	if (rows === undefined) {
		const spellings = [timezone.toLowerCase(), engineName(timezone)];
		rows = STANDARD_OFFSETS.filter(({ names }) => spellings.some((name) => names.includes(name)));
		boundedSet(foundRows, timezone, rows, TIMEZONE_CACHE_LIMIT);
	}
	return rows;
}

function offsetsInDaylightTime(timezone, date, offset) {
	const ms = date.getTime();
	const listed = standardOffsetsOf(timezone).find(({ from, until }) => ms >= from && ms < until);
	if (listed !== undefined) {
		return { standardOffset: listed.offset, daylightOffset: offset };
	}
	// When there was another one before than there is behind it, the daylight time belongs to the higher one: Samoa was 11 hours behind UTC
	// until it moved across the date line in the summer of 2011, and is 13 hours ahead since. (The clocks do not show one that began
	// together with the daylight time)
	const offsets = [-1, 1].map((direction) => nearestStandardOffset(timezone, ms, offset, direction));
	// (or to the one that is an hour behind it, as nearly every standard time is: Tehran in 1977)
	const standardOffset = offsets.find((other) => offset - other === HOUR_MS) ?? Math.max(...offsets);
	return { standardOffset: Number.isFinite(standardOffset) ? standardOffset : offset, daylightOffset: offset };
}

function offsetsInStandardTime(timezone, date, offset) {
	const year = wallClockAt(date.getTime(), offset).getUTCFullYear();
	const isWarTime = isInWar(year);
	// The daylight time of this standard time, and that of another one: Samoa had both in 2011, before and after it moved across the date line
	let daylightOffset = offset;
	let otherOffset = offset;
	// On the first day of each month and in the last moment of the year. (A larger offset can also be a standard time: that before or
	// after a change that stayed.) No year had its only daylight time inside a month but in the war: that of Vienna in 1945 lasted for
	// ten days. So these years are looked at every six days
	for (let step = 0; step <= (isWarTime ? 61 : 12); step++) {
		const day = isWarTime ? daysFromCivil(year, 0, 1) + 6 * step : daysFromCivil(year, step, 1);
		const ms = Math.min(day * DAY_MS, daysFromCivil(year + 1, 0, 1) * DAY_MS - 1) - offset;
		const larger = zoneOffsetMs(timezone, ms);
		if (larger > daylightOffset && isDaylightOffset(timezone, ms, larger)) {
			// (nearly every daylight time is one hour ahead of its standard time)
			if (larger - offset === HOUR_MS || offsetsInDaylightTime(timezone, new Date(ms), larger).standardOffset === offset) {
				daylightOffset = larger;
			} else {
				otherOffset = Math.max(otherOffset, larger);
			}
		}
	}
	return { standardOffset: offset, daylightOffset: daylightOffset > offset ? daylightOffset : otherOffset };
}

/**
 * Whether `offset`, which is in force at `ms`, is daylight saving time.
 *
 * Intl does not tell, so the offsets have to: daylight time is a larger offset, between two lower ones.
 * - Larger: isLargerOffset(), moment's definition. moment stops there, and so takes a change that stays for daylight
 *   time until the end of the year (Istanbul 2016, Vancouver 2026).
 * - A lower one after it, by the third January that follows the year: Cuba left the clocks forward from March 2004 to
 *   October 2006, Russia made it its standard time from March 2011 to October 2014.
 * - A lower one before it, at most two years before the year: Almaty went back in March 2024 from the
 *   standard time of 20 years.
 * - Or, where one of the two is missing, isRepeated(): a zone that goes forward as every year and then stays there looks
 *   like one that changes its standard time. It is daylight time until the date on which it had ended the
 *   year before. (The other way round, San Luis in 2008: the standard time of years becomes daylight time.)
 *
 * In the years of the Second World War daylight time lasted for up to six years (USA, United Kingdom, Ireland), so
 * the lower offsets are looked for in all of these years.
 *
 * The numbers were chosen by comparing the result with the isdst flag of the IANA database, for all timezones and
 * days from 1900 to 2100. What cannot be told apart by offsets is listed in daylight-exceptions.js, which is asked first.
 *
 * @param {string} timezone
 * @param {number} ms
 * @param {number} offset - the offset in force there
 * @returns {boolean}
 */
function isDaylightOffset(timezone, ms, offset) {
	const known = daylightException(timezone, ms, offset);
	// (Older data can have the offset of a daylight time as the standard time of all years: Node.js 22.0 for EET in 1941)
	const isUsable = known === false || (known && offsetsInDaylightTime(timezone, new Date(ms), offset).standardOffset < offset);
	return isUsable ? known : looksLikeDaylightOffset(timezone, ms, offset);
}

const isInWar = (year) => year >= 1939 && year <= 1946;
// No place put its clocks forward before. (A larger offset is another standard time there, or its first one after the local mean time)
const FIRST_DAYLIGHT_YEAR = 1900;

function looksLikeDaylightOffset(timezone, ms, offset) {
	const wall = wallClockAt(ms, offset);
	const year = wall.getUTCFullYear();
	const isWarTime = isInWar(year);
	if (year < FIRST_DAYLIGHT_YEAR || (!isWarTime && !isLargerOffset(timezone, wall, offset))) {
		return false;
	}
	const january = 2 * year;
	const half = wall.getUTCMonth() < 6 ? january : january + 1;
	const first = isWarTime ? 2 * 1939 : january - 4;
	const last = isWarTime ? 2 * 1947 : january + 6;
	return (
		(hasLowerOffset(timezone, half + 1, last, offset) || isRepeated(timezone, ms, offset, -1)) &&
		(hasLowerOffset(timezone, half, first, offset) || isRepeated(timezone, ms, offset, 1))
	);
}

/**
 * moment's definition of daylight saving time: `offset` exceeds the offset in force at the same wall-clock
 * day and time in January or in June of the same (zone-local) year. For regular zones this equals "current >
 * standard"; sampling the same day also keeps years where a zone changed its base offset mid-year right
 * (e.g. Africa/Sao_Tome 2018).
 *
 * It misses a daylight time that begins around the New Year, on another day of the month than the one it looks at. In
 * the oil crisis of 1974 this was so in the USA, Jamaica, Uruguay and Hong Kong.
 *
 * @param {string} timezone
 * @param {Date} wall - UTC-encoded wall clock
 * @param {number} offset - the offset in force there
 * @returns {boolean}
 */
function isLargerOffset(timezone, wall, offset) {
	const year = wall.getUTCFullYear();
	return (
		offset > offsetInMonth(timezone, wall, 0) ||
		offset > offsetInMonth(timezone, wall, 5) ||
		(year === 1974 && offset > offsetOn(timezone, 1973, 11, 1))
	);
}

/**
 * Offset of `timezone` at the wall-clock reading `wall` moved to `month0` of the same year
 * (day clamped to the month length, time of day kept) — moment's `clone().month(m)`.
 *
 * @param {string} timezone
 * @param {Date} wall - UTC-encoded wall clock
 * @param {number} month0
 * @returns {number}
 */
function offsetInMonth(timezone, wall, month0) {
	const year = wall.getUTCFullYear();
	const first = offsetOn(timezone, year, month0, 1);
	if (first === offsetOn(timezone, year, month0, 31)) {
		// Without a change in the month the day does not matter, and all dates of the year share two lookups.
		return first;
	}
	const sample = new Date(wall.getTime());
	sample.setUTCFullYear(year, month0, Math.min(wall.getUTCDate(), daysInMonth(year, month0)));
	return zoneOffsetMs(timezone, wallClockToInstant(timezone, sample.getTime()));
}

// The clock in the UTC fields of a Date. (In the last hours a Date can hold, the clocks in the east show a time behind them)
const wallClockAt = (ms, offset) => new Date(Math.max(-MAX_DATE_MS, Math.min(MAX_DATE_MS, ms + offset)));

// (at midnight UTC; day 31 of June is 1 July)
const offsetOn = (timezone, year, month0, day) => zoneOffsetMs(timezone, daysFromCivil(year, month0, day) * DAY_MS);

// 1 January and 1 July, counted: 2 * year and 2 * year + 1
const halfYearStart = (half) => daysFromCivil(Math.floor(half / 2), half % 2 === 0 ? 0 : 6, 1) * DAY_MS;
const halfYearOffset = (timezone, half) => zoneOffsetMs(timezone, halfYearStart(half));

// (from the half year next to the date to the one farthest away: the first is enough almost always)
function hasLowerOffset(timezone, nearest, farthest, offset) {
	const step = nearest < farthest ? 1 : -1;
	for (let half = nearest; half !== farthest + step; half += step) {
		if (halfYearOffset(timezone, half) < offset) {
			return true;
		}
	}
	return false;
}

/**
 * Whether there was a lower offset and, on the other side of it, one as large as now, in the 53 weeks
 * before `ms` (direction -1) or after it (1): the clocks changed there and back within the year. (53, as
 * the last Sunday of a month can be a week later than in the year before.)
 */
function isRepeated(timezone, ms, offset, direction) {
	let hasLower = false;
	for (let step = 1; step <= 7; step++) {
		if (zoneOffsetMs(timezone, ms + direction * step * 53 * DAY_MS) < offset) {
			hasLower = true;
		} else if (hasLower) {
			return true;
		}
	}
	return false;
}

/**
 * The short English name of `timezone` in force at `date` ("EDT", "GMT+3"), the timezone itself when
 * the engine has none.
 *
 * @param {string} timezone - valid
 * @param {Date} date
 * @returns {string}
 */
function abbreviationAt(timezone, date) {
	const first = firstSpelling(timezone);
	let formatter = timezone_abbreviation_cache.get(first);
	if (formatter === undefined) {
		// the narrow weekday instead of the date Intl would add: the shortest text is the fastest
		formatter = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'short', weekday: 'narrow' });
		boundedSet(timezone_abbreviation_cache, first, formatter, TIMEZONE_CACHE_LIMIT);
	}
	const { format } = formatter;
	if (typeof format === 'function') {
		// "M, EDT": several times faster than formatToParts
		const text = format(date);
		const name = text.slice(text.indexOf(', ') + 2);
		if (name.length < text.length - 1 && name !== '') {
			return name;
		}
	}
	return printedName(formatter, date) || timezone;
}

/**
 * A Date whose UTC fields show the clock of `targetTimezone` at the instant at which the clock of
 * `sourceTimezone` shows the UTC fields of `date`. A clock the source shows twice stands for the first
 * time, one it skips for the time after the gap, as for a text (wallClockToInstant()).
 *
 * @param {Date} [date] - without it, it is now: an instant, so the source does not matter
 * @param {string} targetTimezone - Target timezone
 * @param {string} sourceTimezone - Source timezone (optional, defaults to user timezone)
 * @returns {Date} - Converted date
 */
function convertToTimezone(date, targetTimezone, sourceTimezone = global_config.userTimezone) {
	try {
		checkTimezone(targetTimezone);
		checkTimezone(sourceTimezone);

		const instant = date === undefined ? presentMs() : clockToInstant(sourceTimezone, date.getTime());
		const converted = instant + zoneOffsetMs(targetTimezone, instant);
		if (!(Math.abs(instant) <= MAX_DATE_MS && Math.abs(converted) <= MAX_DATE_MS)) {
			throw new Error('Invalid Date');
		}
		return new Date(converted);
	} catch (error) {
		throw new Error(`Failed to convert timezone: ${error.message}`);
	}
}

// (The clock read as an instant would have the offset of another time: wrong for hours around a change.)
function clockToInstant(timezone, wallMs) {
	// wallClockToInstant() without its preparations, for the dates that are not next to a change
	const offset = zoneOffsetMs(timezone, wallMs - DAY_MS);
	return offset === zoneOffsetMs(timezone, wallMs + DAY_MS) ? wallMs - offset : wallClockToInstant(timezone, wallMs);
}

// The list and the function of the engine it came from
let availableTimezones = null;

/**
 * Get all available timezones (if supported by the environment)
 *
 * @returns {string[]} - Array of available timezone identifiers
 */
function getAvailableTimezones() {
	if (availableTimezones === null || availableTimezones.source !== Intl.supportedValuesOf) {
		availableTimezones = { source: Intl.supportedValuesOf, names: listTimezones() };
	}
	return availableTimezones.names.slice();
}

// The list of the engine, undefined when it has none. (Asked a second time after an error, which can have passed)
function supportedTimezones() {
	try {
		return Intl.supportedValuesOf('timeZone');
	} catch {
		try {
			return Intl.supportedValuesOf('timeZone');
		} catch {
			return undefined;
		}
	}
}

function listTimezones() {
	// Every IANA zone the engine supports (Node 18+, modern browsers). V8 omits the "UTC" alias
	// from the list, so it is added. Engines without Intl.supportedValuesOf (e.g. older Hermes)
	// fall back to the common-zone list below.
	const zones = supportedTimezones();
	if (zones?.length > 0) {
		return zones.includes('UTC') ? zones.slice() : ['UTC', ...zones];
	}
	return COMMON_TIMEZONES.filter((tz) => {
		try {
			return checkTimezone(tz);
		} catch {
			return false;
		}
	});
}

/**
 * Check if a date is in DST for a given timezone
 *
 * @param {string} timezone - IANA timezone identifier
 * @param {Date} date - Date to check (defaults to current date)
 * @returns {boolean} - True if DST is active
 */
function isDST(timezone, date = presentDate()) {
	try {
		const offset = getTimezoneOffset(timezone, date);
		return isDaylightOffset(timezone, date.getTime(), offset);
	} catch {
		return false;
	}
}

/**
 * Get timezone abbreviation
 *
 * @param {string} timezone - IANA timezone identifier
 * @param {Date} date - Date for abbreviation (defaults to current date)
 * @returns {string} - Timezone abbreviation
 */
function getTimezoneAbbreviation(timezone, date = presentDate()) {
	try {
		checkTimezone(timezone);
		return abbreviationAt(timezone, date);
	} catch {
		return timezone;
	}
}

/**
 * The name of the timezone in what a formatter prints.
 *
 * @param {Intl.DateTimeFormat} formatter - with timeZoneName
 * @param {Date} date
 * @returns {string|undefined} undefined when it prints none
 */
function printedName(formatter, date) {
	return formatter.formatToParts(date).find((part) => part.type === 'timeZoneName')?.value;
}

/**
 * The name of a timezone in a language.
 *
 * @param {string} locale
 * @param {string} timezone
 * @param {'long'|'short'|'longGeneric'|'shortGeneric'} style - timeZoneName of Intl
 * @param {Date} date
 * @returns {string|undefined} undefined on engines without this style (Hermes)
 */
function timezoneName(locale, timezone, style, date) {
	try {
		checkTimezone(timezone);
		const cacheKey = `${locale}_${firstSpelling(timezone)}_${style}`;
		let formatter = timezone_long_name_cache.get(cacheKey);
		if (formatter === undefined) {
			// (gregory: with another calendar in the locale, "my-u-ca-buddhist", V8 ends the process in formatToParts())
			formatter = new Intl.DateTimeFormat(locale, { timeZone: timezone, timeZoneName: style, calendar: 'gregory' });
			boundedSet(timezone_long_name_cache, cacheKey, formatter, TIMEZONE_CACHE_LIMIT);
		}
		return printedName(formatter, date);
	} catch {
		return undefined;
	}
}

/**
 * Long localized timezone name (e.g. 'Eastern Standard Time') for the zzz
 * token. Falls back to the abbreviation on engines without timeZoneName
 * support (Hermes-style degrade, same pattern as getTimezoneAbbreviation).
 *
 * @param {string} timezone
 * @param {Date} date
 * @param {string} locale
 * @returns {string}
 */
function getTimezoneLongName(timezone, date = presentDate(), locale = 'en') {
	return timezoneName(locale, timezone, 'long', date) || getTimezoneAbbreviation(timezone, date);
}

module.exports = {
	getTimezoneInfo,
	convertToTimezone,
	getAvailableTimezones,
	isDST,
	getTimezoneAbbreviation,
	getTimezoneLongName,
	printedName,
	timezoneName,
};
