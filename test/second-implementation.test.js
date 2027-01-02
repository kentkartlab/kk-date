const { describe, test, expect, afterEach } = require('@jest/globals');
const kk_date = require('../index');
const { DAY, MAX_DATE, MONTHS, CALENDAR_UNITS, Model, addMonths, dayOf, tokensAt, randomNumbers } = require('./helpers/calendar-model');
const { iso, comparisons, instantsOf, compareWithModel } = require('./helpers/compare-with-model');
const { runInZone } = require('./helpers/run-in-zone');
const { implementations } = require('./helpers/temporal');

// Every method that calculates, with every unit, next to every kind of change of the clocks and on every way to a timezone. The expected values are
// those of a second implementation (test/helpers/calendar-model.js), which is compared with Temporal first.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

// Timezones with unusual rules: changes at midnight (Santiago, Beirut, Havana, the Azores, Cairo), after midnight back to the evening before (St. John's,
// Casey), across a midnight (Toronto in 1919), a last hour of the day that is skipped (Nuuk), changes by half an hour (Lord Howe) or two hours
// (Troll), a day that was skipped (Apia), summer time that pauses for Ramadan (Casablanca, Cairo) or was given up (Istanbul), and ordinary ones
const ZONES = [
	'Europe/Istanbul',
	'America/New_York',
	'America/Santiago',
	'Australia/Lord_Howe',
	'America/St_Johns',
	'Pacific/Apia',
	'Africa/Casablanca',
	'Asia/Beirut',
	'America/Havana',
	'Atlantic/Azores',
	'Africa/Cairo',
	'America/Toronto',
	'America/Nuuk',
	'Antarctica/Troll',
	'Antarctica/Casey',
];
const YEARS = [1903, 2056];
const models = new Map(['UTC', ...ZONES].map((timezone) => [timezone, new Model(timezone)]));
// (what leads out of them is left out: the second implementation has not read the offsets of all years)
const KNOWN = [dayOf(1901, 0, 1) * DAY, dayOf(2060, 0, 1) * DAY];

afterEach(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, weekStartDay: 0 });
});

describe.each(implementations)('the second implementation says the same as Temporal (%s)', (_name, Temporal) => {
	test.each([
		'Europe/Istanbul',
		'America/New_York',
		'America/Santiago',
		'Australia/Lord_Howe',
		'Pacific/Apia',
		'America/Havana',
	])('%s', (timezone) => {
		const model = models.get(timezone);
		const random = randomNumbers(11);
		const checks = comparisons();
		// (the polyfill does not know offsets with seconds in a text, and the model has read the offsets until 2060)
		for (const ms of instantsOf(model, random, 60, [1973, 2038])) {
			const date = Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(timezone);
			const same = (what, answer, expected) => checks.same(() => `${timezone} ${iso(ms)}: ${what}`, answer, expected);
			same('offset', model.offsetAt(ms), date.offsetNanoseconds / 1e6);
			const tokens = tokensAt(ms, model.offsetAt(ms), 1);
			same(
				'fields',
				['YYYY', 'M', 'D', 'E', 'DDD', 'GGGG', 'W', 'H', 'm', 's', 'SSS'].map((token) => Number(tokens[token])).join(),
				[
					...[date.year, date.month, date.day, date.dayOfWeek, date.dayOfYear, date.yearOfWeek, date.weekOfYear],
					...[date.hour, date.minute, date.second, date.millisecond],
				].join(),
			);
			for (const unit of CALENDAR_UNITS) {
				const amount = Math.floor(random.next() * 40) - 20;
				const wall = date.toPlainDateTime().add(unit === 'quarters' ? { months: 3 * amount } : { [unit]: amount });
				// (add() of Temporal takes the first of two times, and kk-date, like moment and Luxon, the one with the offset it comes from)
				const moved = Temporal.ZonedDateTime.from(`${wall}${date.offset}[${timezone}]`, { offset: 'prefer' });
				same(`${amount} ${unit} later`, model.add(ms, amount, unit), moved.epochMilliseconds);
			}
			const day = date.toPlainDate();
			const starts = {
				days: day,
				weeks: day.subtract({ days: day.dayOfWeek - 1 }),
				months: day.with({ day: 1 }),
				quarters: day.with({ month: Math.floor((day.month - 1) / 3) * 3 + 1, day: 1 }),
				years: day.with({ month: 1, day: 1 }),
			};
			for (const [unit, start] of Object.entries(starts)) {
				const next = start.add(unit === 'quarters' ? { months: 3 } : { [unit]: 1 });
				same(`start of ${unit}`, model.startOf(ms, unit, 1), start.toZonedDateTime(timezone).epochMilliseconds);
				same(`end of ${unit}`, model.endOf(ms, unit, 1), next.toZonedDateTime(timezone).epochMilliseconds - 1);
			}
			const other = date.add({ hours: Math.floor(random.next() * 20000) - 10000 });
			same('days', model.wholeDiff(ms, other.epochMilliseconds, 'days'), date.toPlainDateTime().until(other.toPlainDateTime()).days);
			// (until() of Temporal has another rule for months: no 31st has been reached on 29 February. So they are added and compared)
			const last = date.with({ day: 31 });
			for (const end of [other, last.add({ months: random.pick([3, 4, 12, -3, -4, -12]) }).add({ hours: random.pick([-25, -1, 1, 23, 25]) })]) {
				const [from, to] = [last, end].map((time) => time.toPlainDateTime());
				const isForward = Temporal.PlainDateTime.compare(from, to) <= 0;
				const [earlier, later] = isForward ? [from, to] : [to, from];
				const plain = [from, to].map((time) => Date.UTC(time.year, time.month - 1, time.day, time.hour, time.minute, time.second, time.millisecond));
				for (const [unit, length] of Object.entries(MONTHS)) {
					let count = 0;
					while (Temporal.PlainDateTime.compare(earlier.add({ months: (count + 1) * length }), later) <= 0) {
						count++;
					}
					same(`${unit} from ${from} to ${to}`, models.get('UTC').wholeDiff(...plain, unit), isForward ? count : -count || 0);
				}
			}
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBe(60 * (2 + 5 + 10 + 1 + 6));
	});
});

/** compareWithModel() in a process whose system has this timezone; `instants` is code that gives them */
function inSystemTimezone(timezone, yearsOfModel, instants, known) {
	const file = (name) => JSON.stringify(require.resolve(`./helpers/${name}`));
	return runInZone(
		timezone,
		`const { Model, randomNumbers } = require(${file('calendar-model')});
		const { instantsOf, instantsOfAllYears, compareWithModel } = require(${file('compare-with-model')});
		const YEARS = ${JSON.stringify(YEARS)};
		const model = new Model(...${JSON.stringify([timezone, ...yearsOfModel])});
		const make = (date, weekStartDay) => new kk_date(date).config({ weekStartDay });
		return compareWithModel({ make, model, instants: ${instants}, seed: 4, known: ${JSON.stringify(known)} });`,
	);
}

describe('every method with every unit is what the second implementation says', () => {
	// (three ways to a timezone in this process; the one of the system has a code of its own, which uses the setters of Date)
	const WAYS = {
		// (what an instance has of its own counts, whatever the global settings are)
		'tz()': (timezone) => (date, weekStartDay) => {
			kk_date.config({ timezone: 'Asia/Tokyo', weekStartDay: (weekStartDay + 2) % 7 });
			return new kk_date(date).tz(timezone).config({ weekStartDay });
		},
		'the option': (timezone) => (date, weekStartDay) => new kk_date.immutable(date, { timezone }).config({ weekStartDay }),
		'the global timezone': (timezone) => {
			kk_date.config({ timezone });
			return (date, weekStartDay) => {
				kk_date.config({ weekStartDay });
				return new kk_date(date);
			};
		},
	};

	test.each(ZONES)('%s', (timezone) => {
		const model = models.get(timezone);
		expect(model.changes.length).toBeGreaterThan(10);
		for (const [seed, [way, makeWith]] of Object.entries(WAYS).entries()) {
			const instants = instantsOf(model, randomNumbers(seed), 30, YEARS);
			const { count, wrong } = compareWithModel({ make: makeWith(timezone), model, instants, seed, known: KNOWN });
			expect([way, wrong]).toEqual([way, []]);
			expect(count).toBeGreaterThan(30 * 60);
		}
	});

	test.each([
		'Europe/Istanbul',
		'America/New_York',
		'America/Santiago',
		'Australia/Lord_Howe',
		'America/St_Johns',
		'Pacific/Apia',
		'Asia/Beirut',
		'America/Havana',
		'Antarctica/Casey',
	])('%s as the timezone of the system', (timezone) => {
		const { count, wrong } = inSystemTimezone(timezone, [], 'instantsOf(model, randomNumbers(4), 400, YEARS)', KNOWN);
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(400 * 60);
	});

	test('what leads into the times that are skipped or repeated, up to two units away from them', () => {
		const checks = comparisons();
		const isNear = (ms) => ms > dayOf(1904, 0, 1) * DAY && ms < dayOf(2050, 0, 1) * DAY;
		let skippedDays = 0;
		for (const timezone of ZONES) {
			const model = models.get(timezone);
			for (const [i, change] of model.changes.entries()) {
				const [before, after] = [model.periods[i].offset, model.periods[i + 1].offset];
				const [low, high] = [change + Math.min(before, after), change + Math.max(before, after)];
				// every eleventh change is enough, and the day Samoa has skipped
				const isDay = high - low === DAY;
				skippedDays += isDay ? 1 : 0;
				if (!isNear(change) || !(isDay || i % 11 === 0)) {
					continue;
				}
				for (const wall of [low, low + Math.floor((high - low) / 2), high - 1]) {
					for (const unit of CALENDAR_UNITS) {
						for (const amount of wall === low ? [1, -1, 2] : [1, -1]) {
							// (from the same time of day before or after it, with one offset and with the other)
							const [day, time] = [Math.floor(wall / DAY), wall - Math.floor(wall / DAY) * DAY];
							const from = unit in MONTHS ? addMonths(day, -amount * MONTHS[unit]) : day - amount * (unit === 'weeks' ? 7 : 1);
							const start = model.instantOf(from * DAY + time, amount === 1 ? before : after);
							const at = () => new kk_date(new Date(start)).tz(timezone);
							const same = (method, answer, expected) =>
								checks.same(() => `${timezone} ${iso(start)}: ${method}(${amount} ${unit}), to ${iso(change)}`, answer, expected);
							const moved = model.add(start, amount, unit);
							same('add', at().add(amount, unit).getTime(), moved);
							same('diff', at().diff(new Date(moved), unit), model.wholeDiff(start, moved, unit));
							const end = model.add(start, amount + 1, unit);
							same('diff_range', at().diff_range(new Date(end), unit, 'x').join(), model.range(start, end, unit).join());
						}
					}
				}
			}
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBeGreaterThan(ZONES.length * 5 * 5 * 7 * 3);
		expect(skippedDays).toBe(1);
	});

	test('in all years there are, in the timezone of the system', () => {
		// (Tokyo had one offset before 1888, with seconds, and has had another one since its last change in 1951: the model knows both)
		const { count, wrong } = inSystemTimezone('Asia/Tokyo', [1880, 1960], 'instantsOfAllYears(randomNumbers(5), 100)', [-MAX_DATE, MAX_DATE]);
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(400 * 60);
	});
});
