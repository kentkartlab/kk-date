const moment = require('moment-timezone');
const dayjs = require('dayjs');
const { DateTime, Duration, Interval, Settings } = require('luxon');
const kk_date = require('../../index');
const { implementations } = require('./temporal');
const { rowsOf, run, plain, isSame } = require('./guide-tables');

const PLUGINS = ['utc', 'timezone', 'customParseFormat', 'isBetween', 'isSameOrBefore', 'isSameOrAfter', 'isoWeek', 'dayOfYear'];
PLUGINS.push('quarterOfYear', 'minMax', 'duration', 'isLeapYear', 'localizedFormat', 'isToday');
for (const plugin of PLUGINS) {
	dayjs.extend(require(`dayjs/plugin/${plugin}`));
}

const HOUR = 3600000;
const DAY = 24 * HOUR;
const NEW_YORK = 'America/New_York';
const [, Temporal] = implementations.at(-1);

// How each library makes a date of an instant in a timezone. (Day.js has none for all dates: it is run in processes with this timezone)
const LIBRARIES = {
	'Moment.js': { file: 'MIGRATING-FROM-MOMENT.md', names: { moment }, make: (ms, zone) => moment.tz(ms, zone), Class: kk_date },
	'Day.js': { file: 'MIGRATING-FROM-DAYJS.md', names: { dayjs }, make: (ms) => dayjs(ms), Class: kk_date.immutable },
	Luxon: {
		file: 'MIGRATING-FROM-LUXON.md',
		names: { DateTime, Duration, Interval },
		make: (ms, zone) => DateTime.fromMillis(ms, { zone }),
		Class: kk_date.immutable,
		firstMonth: 1,
	},
};

// What Temporal says about the rows in which another library is wrong or decides otherwise next to a change of the clocks, by the side
// of kk-date
const startOfDay = (date) => date.toPlainDate().toZonedDateTime(date.timeZoneId);
const isDay = (compare) => (date, other) => compare(Temporal.PlainDate.compare(date.toPlainDate(), other.toPlainDate()));
const inNewYork = (date) => date.toPlainDateTime().toZonedDateTime(NEW_YORK);
const TRUTH = {
	"date.add(1, 'days')": (date) => date.add({ days: 1 }),
	"date.set('years', 2025)": (date) => date.with({ year: 2025 }),
	"date.startOf('days')": startOfDay,
	"date.endOf('months')": (date) => startOfDay(date.with({ day: 1 }).add({ months: 1 })).subtract({ milliseconds: 1 }),
	"date.clone().endOf('days').isBefore(other)": isDay((order) => order < 0),
	"date.clone().endOf('days').isSameOrAfter(other)": isDay((order) => order >= 0),
	"date.clone().startOf('days').isAfter(other)": isDay((order) => order > 0),
	"date.clone().startOf('days').isSameOrBefore(other)": isDay((order) => order <= 0),
	"new kk_date(date.format('YYYY-MM-DD HH:mm:ss.SSS'), { timezone: zone })": inNewYork,
	"new kk_date(date.format('YYYY-MM-DDTHH:mm:ss.SSS'), { timezone: zone })": inNewYork,
	"date.tz('+03:00')": (date) => date.withTimeZone('+03:00'),
	'date.tz(zone)': (date) => date.withTimeZone(NEW_YORK),
	"date.tz(zone).format('YYYY-MM-DD HH:mm Z')": (date) => {
		const there = date.withTimeZone(NEW_YORK);
		return `${there.toString().slice(0, 16).replace('T', ' ')} ${there.offset}`;
	},
	// (the days between the clocks, and what is left of them: not the hours that have passed)
	"-date.diff(other, 'days', true)": (date, other) => {
		const wall = (one) => Temporal.Instant.from(`${one.toPlainDateTime()}Z`).epochMilliseconds;
		return Math.trunc((wall(date) - wall(other)) / DAY) === (wall(date) - wall(other)) / DAY ? (wall(date) - wall(other)) / DAY : null;
	},
};
const written = (value) =>
	value instanceof Temporal.ZonedDateTime
		? `${value.epochMilliseconds} ${value.toPlainDateTime().toString({ smallestUnit: 'millisecond' }).replace('T', ' ')} ${value.offset}`
		: value;

/** The changes of the clocks in a timezone in these years, to the half hour. */
function changesIn(zone, from, to) {
	const changes = [];
	const offset = (ms) => kk_date.getTimezoneOffset(zone, new Date(ms));
	for (let ms = Date.UTC(from, 0, 1); ms < Date.UTC(to, 0, 1); ms += DAY) {
		if (offset(ms) !== offset(ms + DAY)) {
			let change = ms + HOUR / 2;
			while (offset(change) === offset(ms)) {
				change += HOUR / 2;
			}
			changes.push(change);
		}
	}
	return changes;
}

/** [timezone, date, other]: dates next to every change, each with the millisecond before it and with another one farther away. */
function pairsNextToChanges(zones) {
	const nextTo = [-DAY, -DAY - 1, -2 * HOUR, -HOUR, -HOUR / 2, -1, 0, 1, HOUR / 2, HOUR, 2 * HOUR, DAY, DAY + 1];
	const apart = [0, DAY, HOUR, -DAY, 30 * DAY, -400 * DAY];
	const pairs = [];
	for (const zone of zones) {
		for (const change of changesIn(zone, 2023, 2025)) {
			for (const distance of nextTo) {
				const date = change + distance;
				pairs.push([zone, date, date - 1], [zone, date, date + apart[(pairs.length / 2) % apart.length]]);
			}
		}
	}
	return pairs;
}

/** Pairs of any date from 2005 to 2030: some days or some months apart, the same one twice, and with the first and the last moment of its day. */
function randomPairs(zones, count) {
	let seed = 20240823;
	const random = () => {
		seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) | 0;
		return (seed >>> 0) / 4294967296;
	};
	return zones.flatMap((zone) =>
		Array.from({ length: count }, (_, i) => {
			const ms = Math.floor(Date.UTC(2005, 0, 1) + random() * 25 * 365 * DAY);
			const date = Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone);
			const others = [
				ms + Math.floor((random() - 0.5) * 4 * DAY),
				ms + Math.floor((random() - 0.5) * 800 * DAY),
				ms,
				startOfDay(date).epochMilliseconds,
				startOfDay(date.add({ days: 1 })).epochMilliseconds - 1,
			];
			return [zone, ms, others[i % others.length]];
		}),
	);
}

/**
 * Runs both sides of all rows of a guide with these pairs.
 *
 * @param {string} library - a name in LIBRARIES
 * @param {Array<[string, number, number]>} pairs
 * @returns {{checks: number, differing: Object<string, string>, wrong: string[], unchecked: string[]}} differing: the rows with another result
 * on both sides, with the first example; wrong: where kk-date has another result than Temporal; unchecked: the differing rows Temporal was not
 * asked about
 */
function compareTables(library, pairs) {
	const { file, names, make, Class, firstMonth = 0 } = LIBRARIES[library];
	const rows = rowsOf(file, `| ${library} | kk-date |`);
	const differing = {};
	const wrong = [];
	const unchecked = new Set();
	let checks = 0;
	kk_date.config({ locale: 'en', weekStartDay: library === 'Luxon' ? 1 : 0 });
	Settings.defaultLocale = 'en-US';
	pairs.forEach(([zone, ms, otherMs], index) => {
		moment.tz.setDefault(zone);
		Settings.defaultZone = zone;
		kk_date.config({ timezone: zone });
		const [low, high] = [Math.min(ms, otherMs), Math.max(ms, otherMs)];
		// (every second time, date lies on one of the ends)
		const [start, end] = index % 2 === 0 ? [low, high] : [low - 25 * HOUR, high + 25 * HOUR];
		const utc = new Date(ms);
		const values = {
			...{ ms, seconds: Math.floor(ms / 1000), text: utc.toISOString().slice(0, 16).replace('T', ' '), iso: utc.toISOString().slice(0, 16) },
			...{ zone: NEW_YORK, year: utc.getUTCFullYear(), month: utc.getUTCMonth() + firstMonth, day: utc.getUTCDate() },
		};
		const scopeOf = (makeDate) => ({ ...values, date: makeDate(ms), other: makeDate(otherMs), start: makeDate(start), end: makeDate(end) });
		const zoned = [ms, otherMs].map((one) => Temporal.Instant.fromEpochMilliseconds(one).toZonedDateTimeISO(zone));
		for (const [before, after] of rows) {
			let results;
			try {
				results = [
					run(before, { ...names, ...scopeOf((one) => make(one, zone)) }),
					run(after, { kk_date: Class, ...scopeOf((one) => new Class(new Date(one)).tz(zone)) }),
				].map(plain);
			} catch (error) {
				results = [error.message, undefined];
			}
			checks++;
			const where = `${zone} ${utc.toISOString()}, other ${new Date(otherMs).toISOString()}`;
			if (!isSame(...results) || results[0] === undefined) {
				differing[before] = differing[before] ?? `${where}: ${results.join(' and ')}`;
				if (TRUTH[after] === undefined) {
					unchecked.add(before);
				}
			}
			const truth = TRUTH[after] === undefined ? null : written(TRUTH[after](...zoned));
			if (truth !== null && !isSame(results[1], truth)) {
				wrong.push(`${after} (${where}): ${results[1]}, not ${truth}`);
			}
		}
	});
	return { checks, differing, wrong, unchecked: [...unchecked] };
}

module.exports = { compareTables, pairsNextToChanges, randomPairs };
