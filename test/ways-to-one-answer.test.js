const { describe, test, expect, beforeEach, afterEach } = require('@jest/globals');
const kk_date = require('../index');
const { Model, UNITS, randomNumbers } = require('./helpers/calendar-model');
const { iso, comparisons, instantsOf } = require('./helpers/compare-with-model');
const { runInZone } = require('./helpers/run-in-zone');

// Two ways to ask for the same have one answer: the class that changes its instances and the one that does not, the settings in any order, and the four
// ways to a timezone (that of the system, the global one, the option of the constructor, tz()).

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const NOW = Date.UTC(2026, 9, 25, 0, 30);

beforeEach(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', weekStartDay: 0 });
	jest.spyOn(Date, 'now').mockReturnValue(NOW);
});
afterEach(() => {
	jest.restoreAllMocks();
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', weekStartDay: 0 });
});

const SETTINGS = [
	{},
	{ timezone: 'America/New_York' },
	{ locale: 'tr' },
	{ weekStartDay: 1 },
	{ weekStartDay: 0, locale: 'de' },
	{ timezone: 'Asia/Beirut', weekStartDay: 6 },
	{ timezone: 'America/St_Johns', locale: 'ar' },
	{ timezone: '+05:45', locale: 'ja', weekStartDay: 3 },
];
const settingsOf = ({ temp_config: { timezone, locale, weekStartDay } }) => JSON.stringify({ timezone, locale, weekStartDay });

// [arguments of a call] for every method of an instance. A new one makes the first test fail until it is here, and with it in the right list
const OTHER = new Date('2024-06-15T10:00:00Z');
const CHANGING = {
	add: [...UNITS.map((unit, i) => [[3, -1, 1.5][i % 3], unit]), [0, 'days'], [kk_date.duration(90, 'minutes')], [1, 'fortnights'], ['1', 'days']],
	set: [
		...UNITS.filter((unit) => unit !== 'weeks').map((unit) => [unit, unit === 'years' ? 2023 : 2]),
		['days', 31],
		['months', '1'],
		['hours', null],
		['weeks', 1],
	],
	startOf: [...UNITS.map((unit) => [unit]), ['week']],
	endOf: [...UNITS.map((unit) => [unit]), [undefined]],
	tz: [['Asia/Tokyo'], ['UTC'], ['Not/AZone']],
	config: [[{ timezone: 'Europe/London' }], [{ locale: 'fr', weekStartDay: 5 }], [{ weekStartDay: 0 }], [{}], [{ weekStartDay: 7 }]],
};
const READING = {
	...Object.fromEntries(
		['getTime', 'valueOf', 'valueOfLocal', 'isValid', 'getDate', 'fromNow', 'isDST', 'getTimezoneInfo', 'getTimezoneAbbreviation'].map((name) => [
			name,
			[[]],
		]),
	),
	...Object.fromEntries(['toString', 'toDateString', 'toTimeString', 'toISOString', 'toJSON', 'toUTCString'].map((name) => [name, [[]]])),
	_getTimestamp: [[OTHER], ['2024-06-15T10:00:00Z']],
	...Object.fromEntries(
		['isBefore', 'isSameOrBefore', 'isSame', 'isSameOrAfter', 'isAfter'].map((name) => [
			name,
			[[OTHER], ['2024-06-15T10:00:00Z'], ...UNITS.map((unit) => [OTHER, unit]), [new Date('2024-03-10T01:00:00Z'), 'days'], [OTHER, 'day']],
		]),
	),
	...Object.fromEntries(['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'].map((name) => [name, [[], ['en-GB', { timeZone: 'UTC' }]]])),
	isBetween: UNITS.map((unit) => [new Date(0), OTHER, unit]),
	diff: UNITS.flatMap((unit) => [
		[OTHER, unit],
		[OTHER, unit, true],
	]),
	diff_range: [
		[new Date('2024-03-12T10:00:00Z'), 'days'],
		[OTHER, 'months', 'dddd D MMMM w Z'],
		[OTHER, 'weeks', 'x'],
	],
	get: [...UNITS.map((unit) => [unit])],
	format: [[], ['YYYY-MM-DD HH:mm:ss.SSS dddd z e gggg w'], ['X'], ['...']],
	duration: [[3700]],
	clone: [[]],
	toTemporalInstant: [[]],
};
const INSTANTS = ['2024-03-10T06:30:00Z', '2024-01-31T23:59:59.999Z', '2009-11-01T02:30:30Z', '1969-12-31T23:59:59Z'];

/** The answer of a call as a text that says everything about it, or the message of its error */
function outcomeOf(call) {
	try {
		const answer = call();
		if (answer instanceof kk_date) {
			return `${answer.getTime()} ${settingsOf(answer)} ${answer.detected_format}`;
		}
		return `${typeof answer} ${JSON.stringify(answer) ?? answer} ${answer}`;
	} catch ({ message }) {
		return `throws ${message}`;
	}
}

describe('kk_date and kk_date.immutable', () => {
	class OwnDate extends kk_date {}
	class OwnImmutable extends kk_date.immutable {}

	test('every method is in one of the lists', () => {
		const names = Object.getOwnPropertyNames(kk_date.prototype).filter((name) => name !== 'constructor');
		expect(names.sort()).toEqual([...Object.keys(CHANGING), ...Object.keys(READING)].sort());
	});

	test('give the same answer to every call with every setting, and only the first one changes itself, only by the methods for that', () => {
		const checks = comparisons();
		for (const [Mutable, Immutable, allSettings, texts] of [
			[kk_date, kk_date.immutable, SETTINGS, INSTANTS],
			[OwnDate, OwnImmutable, [SETTINGS[5]], [INSTANTS[2]]],
		]) {
			for (const settings of allSettings) {
				for (const text of texts) {
					const make = (Class) => new Class(new Date(text)).config(settings);
					for (const [name, calls] of [...Object.entries(CHANGING), ...Object.entries(READING)]) {
						for (const args of calls) {
							const isChange = Object.hasOwn(CHANGING, name);
							const [mutable, immutable] = [make(Mutable), make(Immutable)];
							const before = outcomeOf(() => immutable);
							const what = `${Mutable.name} ${text} ${JSON.stringify(settings)}: ${name}(${args.map(String).join(', ')})`;
							const outcomes = [mutable, immutable].map((date) => outcomeOf(() => date[name](...args)));
							checks.same(what, outcomes[1], outcomes[0]);
							checks.same(
								`${what}, the immutable instance afterwards`,
								outcomeOf(() => immutable),
								before,
							);
							const isSame = !isChange || outcomes[0].startsWith('throws');
							checks.same(
								`${what}, the other one afterwards`,
								outcomeOf(() => mutable),
								isSame ? before : outcomes[0],
							);
							if (isChange && !isSame) {
								const [first, second] = [mutable[name](...args), immutable[name](...args)];
								checks.same(`${what}, which instance`, first === mutable && second !== immutable && second.constructor === Immutable, true);
								if (name !== 'tz' && name !== 'config') {
									checks.same(`${what}, the settings`, settingsOf(second), settingsOf(immutable));
								}
							}
						}
					}
				}
			}
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBeGreaterThan(SETTINGS.length * INSTANTS.length * 100 * 3);
	});

	test('give the same answer to a chain of calls, and nobody else notices it', () => {
		const { pick } = randomNumbers(1);
		const checks = comparisons();
		const calls = Object.entries(CHANGING).flatMap(([name, list]) => list.map((args) => [name, args]));
		const FORMAT = 'YYYY-MM-DD HH:mm:ss.SSS dddd Z e w';
		for (let i = 0; i < 1500; i++) {
			const mutable = new kk_date(new Date(pick(INSTANTS))).config(pick(SETTINGS));
			let immutable = new kk_date.immutable(mutable).config(JSON.parse(settingsOf(mutable)));
			const bystander = mutable.clone();
			const untouched = outcomeOf(() => bystander);
			const chain = [pick(calls), pick(calls), pick(calls), pick(calls)];
			const steps = [];
			for (const [name, args] of chain) {
				steps.push([immutable, immutable.format(FORMAT)]);
				outcomeOf(() => mutable[name](...args));
				outcomeOf(() => {
					immutable = immutable[name](...args);
				});
			}
			const what = `${iso(bystander.getTime())} ${settingsOf(bystander)} ${JSON.stringify(chain)}`;
			checks.same(what, immutable.format(FORMAT), mutable.format(FORMAT));
			// (what an instance has got by a chain is what a new one with the same instant and settings has)
			const fresh = new kk_date(new Date(mutable.getTime())).config(JSON.parse(settingsOf(mutable)));
			checks.same(`${what}, a new one`, fresh.format(FORMAT), mutable.format(FORMAT));
			checks.same(
				`${what}, those before`,
				steps.every(([date, text]) => date.format(FORMAT) === text),
				true,
			);
			checks.same(
				`${what}, its clone`,
				outcomeOf(() => bystander),
				untouched,
			);
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBe(1500 * 4);
	});

	test('the order of settings does not matter, and the last one counts', () => {
		const checks = comparisons();
		const FORMAT = 'dddd D MMMM w e HH:mm Z';
		for (const { timezone = 'Asia/Tokyo', locale = 'es', weekStartDay = 4 } of SETTINGS) {
			for (const text of INSTANTS) {
				const date = () => new kk_date(new Date(text));
				const expected = date().config({ timezone, locale, weekStartDay }).format(FORMAT);
				const orders = {
					'one after the other': date().config({ weekStartDay }).config({ locale }).tz(timezone),
					'tz() first': date().tz(timezone).config({ locale }).config({ weekStartDay }),
					'tz() in the middle': date().config({ locale }).tz(timezone).config({ weekStartDay }),
					'others before': date()
						.config({ timezone: 'Africa/Cairo', locale: 'fi', weekStartDay: 2 })
						.tz('UTC')
						.config({ weekStartDay, locale })
						.tz(timezone),
					'as an option': new kk_date(new Date(text), { timezone }).config({ locale, weekStartDay }),
				};
				for (const [order, instance] of Object.entries(orders)) {
					checks.same(`${text} ${timezone} ${locale} ${weekStartDay}: ${order}`, instance.format(FORMAT), expected);
				}
			}
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBe(SETTINGS.length * INSTANTS.length * 5);
	});
});

/**
 * What an instance says about its timezone and in its language. (The calculations are in calculation-laws.test.js.) This function also runs in another
 * process: it knows nothing but its arguments.
 */
function answersOf(make, instants, now) {
	const answers = [];
	for (const [i, ms] of instants.entries()) {
		const date = make(new Date(ms));
		const { offset, isDST, standardOffset, daylightOffset, abbreviation } = date.getTimezoneInfo();
		answers.push(
			`${date.toISOString()} ${date.format()} ${date.format('dddd D MMMM YYYY h:mm z')} ${date.format('zzz')}`,
			`${offset} ${isDST} ${standardOffset} ${daylightOffset} ${abbreviation} ${date.isDST()} ${date.getTimezoneAbbreviation()}`,
			`${date.toLocaleString('de-DE')} ${date.toLocaleDateString('en-GB', { dateStyle: 'full' })} ${date.toLocaleTimeString('en-US', { timeZoneName: 'short' })}`,
		);
		// (as far from now as the instant is from the first one, up to some years)
		answers.push(make(new Date(now + ((ms - instants[0]) % (1000 * 86400000)) / (1 + (i % 7) ** 3))).fromNow());
	}
	return answers;
}

describe('the four ways to a timezone', () => {
	test.each([
		'Europe/Istanbul',
		'America/New_York',
		'America/Santiago',
		'Australia/Lord_Howe',
		'America/St_Johns',
		'Africa/Casablanca',
		'Pacific/Apia',
	])('%s', (timezone) => {
		const model = new Model(timezone, 1970, 2040);
		const instants = instantsOf(model, randomNumbers(2), 120, [1973, 2037]);
		const system = runInZone(timezone, `return (${answersOf})((date) => new kk_date(date), ${JSON.stringify(instants)}, ${NOW});`, NOW);
		expect(system).toHaveLength(120 * 4);
		const ways = {
			'tz()': (date) => new kk_date(date).tz(timezone),
			'the option': (date) => new kk_date(date, { timezone }),
			'the global one': (date) => {
				kk_date.config({ timezone });
				return new kk_date(date);
			},
		};
		for (const [way, make] of Object.entries(ways)) {
			const answers = answersOf(make, instants, NOW);
			expect([way, answers.filter((answer, i) => answer !== system[i])]).toEqual([way, []]);
			expect(answers).toHaveLength(system.length);
		}
		// they are not all the same: summer and winter, past and future
		expect(new Set(system).size).toBeGreaterThan(120);
	});
});
