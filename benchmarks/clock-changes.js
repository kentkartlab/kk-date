/**
 * Near how many changes of the clocks a library differs from Temporal: every change of all timezones in four years, and the calculations people do
 * most. What is compared is the date, the time and the offset each prints. Each calculation starts from an instant, as a time on the clocks can occur
 * twice. Only changes count in which the timezone data of Moment.js, which it has with it, agree with those of the engine.
 *
 * Usage: node benchmarks/clock-changes.js. (test/clock-changes-in-four-libraries.test.js takes its parts)
 */

const moment = require('moment-timezone');
const dayjs = require('dayjs');
const { DateTime } = require('luxon');
const { Temporal } = globalThis.Temporal === undefined ? require('@js-temporal/polyfill') : globalThis;
dayjs.extend(require('dayjs/plugin/utc'));
dayjs.extend(require('dayjs/plugin/timezone'));

const [FROM, TO] = [Date.UTC(2024, 0, 1), Date.UTC(2028, 0, 1)];
const HOUR = 3600000;
const PRINTED = 'YYYY-MM-DD HH:mm Z';
const PRINTED_TIME = 'YYYY-MM-DD HH:mm'.length;

/** The instants at which the offset of a timezone changes, to the minute. */
function changesOf(zone) {
	const offsetAt = (ms) => Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone).offsetNanoseconds;
	const changes = [];
	for (let start = FROM; start < TO; start += 24 * HOUR) {
		let [low, high] = [start, start + 24 * HOUR];
		if (offsetAt(low) === offsetAt(high)) {
			continue;
		}
		while (high - low > 60000) {
			const middle = low + Math.floor((high - low) / 120000) * 60000;
			[low, high] = offsetAt(middle) === offsetAt(low) ? [middle, high] : [low, middle];
		}
		if ([low - 48 * HOUR, low, high, high + 48 * HOUR].every((ms) => moment.tz(ms, zone).utcOffset() * 60e9 === offsetAt(ms))) {
			changes.push(high);
		}
	}
	return changes;
}

/** What each library prints for an instant and a calculation: [how many, unit], or [0, unit] for the start of the unit. */
const librariesWith = (KkDate) => ({
	'kk-date': (ms, zone, [amount, unit]) => {
		const date = new KkDate(new Date(ms)).tz(zone);
		return (amount === 0 ? date.startOf(`${unit}s`) : date.add(amount, `${unit}s`)).format(PRINTED);
	},
	Luxon: (ms, zone, [amount, unit]) => {
		const date = DateTime.fromMillis(ms, { zone });
		return (amount === 0 ? date.startOf(unit) : date.plus({ [unit]: amount })).toFormat('yyyy-MM-dd HH:mm ZZ');
	},
	'Moment.js': (ms, zone, [amount, unit]) => {
		const date = moment.tz(ms, zone);
		return (amount === 0 ? date.startOf(unit) : date.add(amount, unit)).format(PRINTED);
	},
	'Day.js': (ms, zone, [amount, unit]) => {
		const date = dayjs(ms).tz(zone);
		return (amount === 0 ? date.startOf(unit) : date.add(amount, unit)).format(PRINTED);
	},
});
const CALCULATIONS = { 'an hour later': [1, 'hour'], 'a day later': [1, 'day'], 'the start of the day': [0, 'day'] };

const shown = (date) => `${date.toPlainDateTime().toString({ smallestUnit: 'minute' }).replace('T', ' ')} ${date.offset}`;
function right(ms, zone, [amount, unit]) {
	const date = Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone);
	return shown(amount === 0 ? date.startOfDay() : date.add({ [`${unit}s`]: amount }));
}

/**
 * @param {Function} KkDate
 * @param {string[]} zones
 * @returns {{changes: number, asked: number, counts: Object<string, Object<string, {changes: number, results: number, times: number}>>,
 * examples: Object<string, string>}} asked: results of each calculation; counts, by calculation and library: the changes with a difference near them,
 * the results that differ (the same fault has one every half hour), and those of them with another date or time, not only another offset; examples:
 * the first one of each
 */
function differences(KkDate, zones) {
	const libraries = Object.entries(librariesWith(KkDate));
	const noCounts = () => Object.fromEntries(libraries.map(([library]) => [library, { changes: 0, results: 0, times: 0 }]));
	const counts = Object.fromEntries(Object.keys(CALCULATIONS).map((name) => [name, noCounts()]));
	const examples = {};
	let changes = 0;
	let asked = 0;
	for (const zone of zones) {
		for (const change of changesOf(zone)) {
			changes++;
			const found = new Set();
			// every half hour from a day before the change until three hours after it
			for (let ms = change - 25 * HOUR; ms <= change + 3 * HOUR; ms += HOUR / 2) {
				asked++;
				for (const [name, calculation] of Object.entries(CALCULATIONS)) {
					const expected = right(ms, zone, calculation);
					for (const [library, answer] of libraries) {
						const given = answer(ms, zone, calculation);
						if (given === expected) {
							continue;
						}
						const count = counts[name][library];
						count.results++;
						count.times += given.slice(0, PRINTED_TIME) === expected.slice(0, PRINTED_TIME) ? 0 : 1;
						const key = `${library}, ${name}`;
						count.changes += found.has(key) ? 0 : 1;
						found.add(key);
						examples[key] ??= `${zone} ${shown(Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone))}: ${given}, not ${expected}`;
					}
				}
			}
		}
	}
	return { changes, asked, counts, examples };
}

if (require.main === module) {
	const { changes, asked, counts, examples } = differences(require(require('./package')), Intl.supportedValuesOf('timeZone'));
	const versions = ['luxon', 'moment', 'moment-timezone', 'dayjs'].map((name) => `${name} ${require(`${name}/package.json`).version}`);
	console.log(`${changes} changes of the clocks, 2024 to 2027, and ${asked} results of each calculation.
Node.js ${process.versions.node}, timezone data ${process.versions.tz} (Moment Timezone: ${moment.tz.dataVersion}), system timezone ${Intl.DateTimeFormat().resolvedOptions().timeZone}, ${versions.join(', ')}.
Changes with a difference from Temporal near them, results that differ, and those with another date or time:`);
	const cell = ({ changes: near, results, times }) => `${near} (${results}, ${times})`;
	const row = (count) => Object.fromEntries(Object.entries(count).map(([library, numbers]) => [library, cell(numbers)]));
	console.table(Object.fromEntries(Object.entries(counts).map(([name, count]) => [name, row(count)])));
	console.log(examples);
}

module.exports = { librariesWith, right, differences };
