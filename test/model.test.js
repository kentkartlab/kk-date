const { test, expect } = require('@jest/globals');
const { loadWith } = require('./helpers/fresh-copies');
const { randomOf } = require('./helpers/mixed-questions');
const { runInZone } = require('./helpers/run-in-zone');
const { implementations } = require('./helpers/temporal');

// Dates that live long, while everything around them changes: the global settings, their own ones, the timezone of the system, the clock, the cache.
// Next to each of them there is a record of what it should be: an instant and its own settings. After every one of many random calls, the date shows
// what Temporal calculates from this record and the settings that are in force now. (The other tests make a new date for each question.)

/**
 * The code of the process.
 *
 * @param {Function} kk_date - a copy that nobody has used
 * @param {typeof Temporal} Temporal
 * @param {typeof randomOf} randomNumbers
 * @param {{now: number}} clock
 * @returns {(seed: number, calls: number, followsSystem: boolean) => {wrong: Object[], checks: number}} followsSystem: no global timezone is set
 */
function model(kk_date, Temporal, randomNumbers, clock) {
	const TIMEZONES = [
		...['UTC', 'Europe/Istanbul', 'America/New_York', 'America/Santiago', 'Asia/Kolkata'],
		...['Europe/Berlin', 'Asia/Tokyo', 'Asia/Beirut', 'Africa/Casablanca', 'Asia/Gaza'],
	];
	const SYSTEMS = ['Europe/Istanbul', 'UTC', 'America/New_York', 'Asia/Gaza', 'America/Santiago'];
	const LANGUAGES = ['en', 'de', 'tr', 'ru', 'ja', 'pl', 'ar'];
	const LENGTHS = { hours: 3600000, minutes: 60000, seconds: 1000, milliseconds: 1 };
	const UNITS = ['years', 'quarters', 'months', 'weeks', 'days', ...Object.keys(LENGTHS)];
	const MONTHS = { quarters: 3, months: 1 };

	return function run(seed, calls, followsSystem) {
		const { below, pick } = randomNumbers(seed);
		const maybe = (list) => (below(2) === 0 ? pick(list) : null);
		// The settings that are in force; the timezone is that of the system until one is set
		const settings = { system: SYSTEMS[0], timezone: null, locale: 'en', weekStartDay: 0 };
		process.env.TZ = settings.system;
		const wrong = [];
		const log = [];
		let checks = 0;
		const say = (text) => log.push(text);
		const check = (what, answer, expected) => {
			checks++;
			if (answer !== expected) {
				wrong.push({ what, answer, expected, before: log.slice(-6), settings: { ...settings } });
			}
		};

		// What a record means now
		const timezoneOf = (record) => record.timezone ?? settings.timezone ?? settings.system;
		const localeOf = (record) => record.locale ?? settings.locale;
		const weekStartOf = (record) => record.weekStartDay ?? settings.weekStartDay;
		const zonedAt = (ms, timezone) => Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(timezone);
		const zoned = (record) => zonedAt(record.ms, timezoneOf(record));
		const two = (number, length = 2) => String(number).padStart(length, '0');
		const nameOf = (locale, options, date) =>
			new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC', calendar: 'gregory' }).format(Date.UTC(date.year, date.month - 1, date.day));
		const TEMPLATES = {
			'YYYY-MM-DD HH:mm:ss.SSS Z': (_record, at) =>
				`${two(at.year, 4)}-${two(at.month)}-${two(at.day)} ${two(at.hour)}:${two(at.minute)}:${two(at.second)}.${two(at.millisecond, 3)} ${at.offset}`,
			'dddd e': (record, at) => `${nameOf(localeOf(record), { weekday: 'long' }, at)} ${((at.dayOfWeek % 7) - weekStartOf(record) + 7) % 7}`,
			'YYYY MMMM': (record, at) => `${two(at.year, 4)} ${nameOf(localeOf(record), { month: 'long' }, at)}`,
			'GGGG-[W]WW-E': (_record, at) => `${two(at.yearOfWeek, 4)}-W${two(at.weekOfYear)}-${at.dayOfWeek}`,
			'DDDD H k': (_record, at) => `${two(at.dayOfYear, 3)} ${at.hour} ${at.hour || 24}`,
			x: (record) => record.ms,
		};

		// The calculations. (A clock that shows a time twice stays on the side it was on)
		const instantOf = (date, from) =>
			Temporal.ZonedDateTime.from(`${date}${from.offset}[${from.timeZoneId}]`, { offset: 'prefer' }).epochMilliseconds;
		const add = (record, amount, unit) => {
			if (LENGTHS[unit] !== undefined) {
				return record.ms + amount * LENGTHS[unit];
			}
			const from = zoned(record);
			const by = MONTHS[unit] === undefined ? { [unit]: amount } : { months: amount * MONTHS[unit] };
			return amount === 0 ? record.ms : instantOf(from.toPlainDateTime().add(by), from);
		};
		const firstDay = (record, unit) => {
			const day = zoned(record).toPlainDate();
			switch (unit) {
				case 'years':
					return day.with({ month: 1, day: 1 });
				case 'quarters':
					return day.with({ month: day.month - ((day.month - 1) % 3), day: 1 });
				case 'months':
					return day.with({ day: 1 });
				case 'weeks':
					return day.subtract({ days: ((day.dayOfWeek % 7) - weekStartOf(record) + 7) % 7 });
				default:
					return day;
			}
		};
		const startOf = (record, unit, periods = 0) => {
			const length = LENGTHS[unit];
			if (length !== undefined) {
				const offset = zoned(record).offsetNanoseconds / 1e6;
				return record.ms - ((((record.ms + offset) % length) + length) % length) + periods * length;
			}
			const by = MONTHS[unit] === undefined ? { [unit]: periods } : { months: periods * MONTHS[unit] };
			return firstDay(record, unit).add(by).toZonedDateTime(timezoneOf(record)).epochMilliseconds;
		};

		// (years 1960 to 2060, where all these timezones have whole minutes)
		const randomInstant = () => Date.UTC(1960 + below(100), below(12), 1 + below(28), below(24), below(60), below(60), below(1000));
		const newRecord = (isNextToChange = false) => {
			const isImmutable = below(3) === 0;
			const Class = isImmutable ? kk_date.immutable : kk_date;
			const record = { timezone: null, locale: null, weekStartDay: null, isImmutable };
			const title = isImmutable ? 'new immutable' : 'new';
			const kind = isNextToChange ? 0 : below(4);
			if (kind < 2) {
				record.ms = randomInstant();
				// (in the hour before and after a clock change, where a time is shown twice or never)
				const change = isNextToChange ? zoned(record).getTimeZoneTransition('next') : null;
				record.ms = change === null ? record.ms : change.epochMilliseconds + (below(130) - 65) * 60000 + below(60000);
				say(`${title}(${record.ms})`);
				record.date = new Class(new Date(record.ms));
				return record;
			}
			if (kind === 2) {
				// a time of today, on a clock that moves
				const today = zonedAt(clock.now, timezoneOf(record)).toPlainDate();
				say(`${title}('14:30') at ${clock.now}`);
				record.date = new Class('14:30');
				record.ms = today.toZonedDateTime({ timeZone: timezoneOf(record), plainTime: '14:30' }).epochMilliseconds;
				return record;
			}
			const text = `${1975 + below(80)}-${two(1 + below(12))}-${two(1 + below(28))} ${two(below(24))}:${two(below(60))}`;
			record.timezone = maybe(TIMEZONES);
			say(`${title}('${text}', ${record.timezone})`);
			record.date = record.timezone === null ? new Class(text) : new Class(text, { timezone: record.timezone });
			record.ms = Temporal.PlainDateTime.from(text).toZonedDateTime(timezoneOf(record)).epochMilliseconds;
			return record;
		};

		const pool = Array.from({ length: 12 }, () => newRecord());
		// A call that changes a date, or gives a new one for an immutable one
		const change = (record, title, call, apply) => {
			say(`${record.isImmutable ? 'immutable ' : ''}${pool.indexOf(record)}.${title}`);
			const result = call(record.date);
			if (!record.isImmutable) {
				check(`${title} gives the same object`, result === record.date, true);
				apply(record);
				return record;
			}
			check(`${title} leaves an immutable date alone`, record.date.getTime(), record.ms);
			const changed = { ...record, date: result };
			apply(changed);
			pool[below(pool.length)] = changed;
			return changed;
		};
		const SETS = {
			years: ['year', () => 1975 + below(60)],
			months: ['month', () => below(12)],
			days: ['day', () => 1 + below(28)],
			hours: ['hour', () => below(24)],
			minutes: ['minute', () => below(60)],
		};
		const setRandom = (record, unit) => {
			const [field, random] = SETS[unit];
			const value = random();
			const from = zoned(record);
			const ms = instantOf(from.toPlainDateTime().with({ [field]: unit === 'months' ? value + 1 : value }), from);
			return change(
				record,
				`set(${unit}, ${value})`,
				(date) => date.set(unit, value),
				(changed) => Object.assign(changed, { ms }),
			);
		};
		const ACTIONS = [
			() => {
				pool[below(pool.length)] = newRecord();
			},
			() => {
				if (followsSystem) {
					return;
				}
				settings.timezone = pick(TIMEZONES);
				say(`timezone ${settings.timezone}`);
				if (below(2) === 0) {
					kk_date.setTimezone(settings.timezone);
				} else {
					kk_date.config({ timezone: settings.timezone });
				}
			},
			() => {
				settings.locale = pick(LANGUAGES);
				settings.weekStartDay = below(7);
				say(`locale ${settings.locale}, weekStartDay ${settings.weekStartDay}`);
				kk_date.config({ locale: settings.locale, weekStartDay: settings.weekStartDay });
			},
			() => {
				settings.system = pick(SYSTEMS);
				say(`TZ ${settings.system}`);
				process.env.TZ = settings.system;
			},
			() => {
				clock.now += below(3) === 0 ? below(400) * 3600000 - 100 * 3600000 : below(60000);
			},
			() => {
				const status = below(2) === 0;
				say(`caching ${status}`);
				kk_date.caching({ status });
			},
			(record) => {
				const timezone = pick(TIMEZONES);
				return change(
					record,
					`tz(${timezone})`,
					(date) => date.tz(timezone),
					(changed) => Object.assign(changed, { timezone }),
				);
			},
			(record) => {
				const own = { timezone: maybe(TIMEZONES), locale: maybe(LANGUAGES), weekStartDay: maybe([0, 1, 2, 3, 4, 5, 6]) };
				return change(
					record,
					`config(${JSON.stringify(own)})`,
					(date) => date.config(own),
					// (null leaves a setting as it is)
					(changed) => Object.assign(changed, Object.fromEntries(Object.entries(own).filter(([, value]) => value !== null))),
				);
			},
			...[1, 2, 3].map(() => (record) => {
				const [amount, unit] = [below(60) - 30, pick(UNITS)];
				const ms = add(record, amount, unit);
				return change(
					record,
					`add(${amount}, ${unit})`,
					(date) => date.add(amount, unit),
					(changed) => Object.assign(changed, { ms }),
				);
			}),
			(record) => {
				const unit = pick(UNITS);
				const ms = startOf(record, unit);
				return change(
					record,
					`startOf(${unit})`,
					(date) => date.startOf(unit),
					(changed) => Object.assign(changed, { ms }),
				);
			},
			(record) => {
				const unit = pick(UNITS);
				const ms = startOf(record, unit, 1) - 1;
				return change(
					record,
					`endOf(${unit})`,
					(date) => date.endOf(unit),
					(changed) => Object.assign(changed, { ms }),
				);
			},
			(record) => setRandom(record, pick(Object.keys(SETS))),
			() => {
				const index = below(pool.length);
				pool[index] = newRecord(true);
				return setRandom(pool[index], pick(['minutes', 'hours', 'days']));
			},
			(record) => {
				say(`clone of ${pool.indexOf(record)}`);
				const copy = { ...record, date: record.date.clone() };
				pool[below(pool.length)] = copy;
				return copy;
			},
			(record) => {
				say(`new kk_date(${pool.indexOf(record)})`);
				const copy = { ms: record.ms, timezone: null, locale: null, weekStartDay: null, isImmutable: false, date: new kk_date(record.date) };
				pool[below(pool.length)] = copy;
				return copy;
			},
			(record) => {
				const other = pick(pool);
				check('diff() in milliseconds', record.date.diff(other.date, 'milliseconds'), other.ms - record.ms);
				const [is, was] = [other, record].map(({ ms }) => zonedAt(ms, timezoneOf(record)).toPlainDateTime().toZonedDateTime('UTC').epochMilliseconds);
				check('diff() in days', record.date.diff(other.date, 'days'), Math.trunc((is - was) / 86400000) + 0);
				check('isBefore()', record.date.isBefore(other.date), record.ms < other.ms);
			},
			(record) => {
				// what throws changes nothing
				const calls = [
					() => record.date.add(1, 'foo'),
					() => record.date.set('hours', Number.NaN),
					() => record.date.add(9e15, 'years'),
					() => record.date.tz('Mars/Olympus'),
					() => record.date.config({ locale: 'de', weekStartDay: 8 }),
					() => record.date.format('[x]'),
					() => kk_date.config({ locale: 'ru', timezone: 'Mars/Olympus' }),
					() => new kk_date('2024-13-45'),
				];
				for (const call of calls) {
					let isThrown = false;
					try {
						call();
					} catch {
						isThrown = true;
					}
					check(`${call} throws`, isThrown, true);
				}
			},
		];

		for (let i = 0; i < calls && wrong.length < 5; i++) {
			const record = pick(pool);
			const changed = pick(ACTIONS)(record) ?? record;
			for (const shown of new Set([changed, record, pick(pool)])) {
				const template = pick(Object.keys(TEMPLATES));
				check(`format(${template}) of ${shown.ms}`, shown.date.format(template), TEMPLATES[template](shown, zoned(shown)));
				check('getTime()', shown.date.getTime(), shown.ms);
			}
			// (far away, the years have another number of digits and the offsets seconds)
			pool.forEach(({ ms }, j) => {
				if (ms < -4e11 || ms > 4e12) {
					pool[j] = newRecord();
				}
			});
		}
		return { wrong, checks };
	};
}

const CALLS = 1500;

test.each(implementations)('long-lived dates and all settings, against Temporal (%s)', (name) => {
	const script = `
		const clock = { now: ${Date.UTC(2024, 7, 23, 9)} };
		Date.now = () => clock.now;
		const Temporal = ${name === 'engine' ? 'globalThis.Temporal' : `require(${JSON.stringify(require.resolve('@js-temporal/polyfill'))}).Temporal`};
		${randomOf}
		${loadWith(['en'])}
		return [1, 2, 3, 4].map((seed) => (${model})(load(), Temporal, randomOf, clock)(seed, ${CALLS}, seed % 2 === 0));`;
	const results = runInZone('Europe/Istanbul', script);
	expect(results.flatMap(({ wrong }) => wrong)).toEqual([]);
	expect(results).toHaveLength(4);
	for (const { checks } of results) {
		expect(checks).toBeGreaterThan(CALLS * 4);
	}
});
