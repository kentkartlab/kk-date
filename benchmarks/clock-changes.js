/**
 * How often a library is wrong next to a change of the clocks: every change of all timezones in four years, and the calculations people do most. The
 * right answer is that of Temporal. Each calculation starts from an instant, as a time on the clocks can occur twice. Only changes count in which the timezone data of Moment.js, which it has with it, agree with those of the engine.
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
 * @returns {{changes: number, counts: Object<string, Object<string, number>>, examples: Object<string, string>}} counts: wrong answers by calculation and
 * library, and how many were asked for; examples: the first wrong one of each
 */
function wrongAnswers(KkDate, zones) {
	const libraries = Object.entries(librariesWith(KkDate));
	const counts = Object.fromEntries(Object.keys(CALCULATIONS).map((name) => [name, { asked: 0 }]));
	const examples = {};
	let changes = 0;
	for (const zone of zones) {
		for (const change of changesOf(zone)) {
			changes++;
			// every half hour from a day before the change until three hours after it
			for (let ms = change - 25 * HOUR; ms <= change + 3 * HOUR; ms += HOUR / 2) {
				for (const [name, calculation] of Object.entries(CALCULATIONS)) {
					const expected = right(ms, zone, calculation);
					counts[name].asked++;
					for (const [library, answer] of libraries) {
						const given = answer(ms, zone, calculation);
						counts[name][library] = (counts[name][library] ?? 0) + (given === expected ? 0 : 1);
						if (given !== expected) {
							examples[`${library}, ${name}`] ??=
								`${zone} ${shown(Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone))}: ${given}, not ${expected}`;
						}
					}
				}
			}
		}
	}
	return { changes, counts, examples };
}

if (require.main === module) {
	const { changes, counts, examples } = wrongAnswers(require(require('./package')), Intl.supportedValuesOf('timeZone'));
	console.log(
		`${changes} changes of the clocks, 2024 to 2027. Node.js ${process.versions.node}, timezone data ${process.versions.tz}. Wrong answers:`,
	);
	console.table(counts);
	console.log(examples);
}

module.exports = { librariesWith, right, wrongAnswers };
