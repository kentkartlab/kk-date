const { test, expect, beforeEach, afterEach } = require('@jest/globals');
const kk_date = require('../index');
const { DAY, Model, dateOf, dayOf, randomNumbers } = require('./helpers/calendar-model');
const { comparisons } = require('./helpers/compare-with-model');

// A time without a date, a date without a year and a weekday without a date belong to the present day, month, year or week. A day begins with a
// certain millisecond in each timezone, also where the clocks change at midnight. These texts are read in the one before it, in it and in the one
// after it, in several timezones in turn, as what is known about "today" is kept from one text to the next.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const ZONES = [
	'UTC',
	'Europe/Istanbul',
	'America/New_York',
	'Asia/Kathmandu',
	// changes at midnight, forwards and back
	'America/Santiago',
	'Asia/Beirut',
	'Africa/Cairo',
	'America/Havana',
	'Atlantic/Azores',
	// the date line
	'Pacific/Apia',
	'Pacific/Kiritimati',
	'Pacific/Pago_Pago',
];
const MODELS = ZONES.map((timezone) => new Model(timezone, 2025, 2029));

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
	jest.useRealTimers();
	kk_date.caching({ status: false });
	kk_date.config({ timezone: SYSTEM_TIMEZONE, weekStartDay: 0 });
});

const MINUTE = 60000;
// [text, format, the day it stands for, minutes behind midnight]
const TEXTS = [
	['10:30', undefined, (today) => today, 630],
	['9:05 PM', undefined, (today) => today, 1265],
	['25:15', undefined, (today) => today, 1515],
	['10:30', 'HH:mm', (today) => today, 630],
	['23 August', undefined, (_, { year }) => dayOf(year, 7, 23), 0],
	['August 23, 10:30', undefined, (_, { year }) => dayOf(year, 7, 23), 630],
	['1 Ocak', undefined, (_, { year }) => dayOf(year, 0, 1), 0],
	['31 December', 'DD MMMM', (_, { year }) => dayOf(year, 11, 31), 0],
	['15', 'DD', (_, { year, month }) => dayOf(year, month, 15), 0],
	['07', 'MM', (_, { year }) => dayOf(year, 6, 1), 0],
	// (of the week from Sunday to Saturday)
	['Sunday', 'dddd', (today, { weekday }) => today - weekday, 0],
	['Sat', 'ddd', (today, { weekday }) => today - weekday + 6, 0],
];

/** The instants around the beginning of some days: those of a year and of a month, 29 February, and all days the clocks change on */
function momentsOf(model) {
	const days = [
		dayOf(2026, 0, 1),
		dayOf(2026, 2, 1),
		dayOf(2027, 0, 1),
		dayOf(2028, 1, 29),
		dayOf(2028, 2, 1),
		...model.changes.map((ms) => model.split(ms)[0]).filter((day) => day >= dayOf(2026, 0, 1) && day < dayOf(2028, 0, 1)),
	];
	return days.flatMap((day) => [day, day + 1]).flatMap((day) => [-1, 0, 1].map((ms) => model.startOfDay(day) + ms));
}

/** What a text has to be when it is read at a moment */
function expectedOf(model, now, dayOfText, minutes) {
	const today = model.dayAt(now);
	const day = dayOfText(today, dateOf(today));
	return minutes === 0 ? model.startOfDay(day) : model.instantOf(day * DAY + minutes * MINUTE);
}

test.each([false, true])('the day begins with its first millisecond in every timezone (cache: %s)', (status) => {
	kk_date.caching({ status });
	const checks = comparisons();
	const { pick, next } = randomNumbers(11);
	const reads = MODELS.flatMap((model) =>
		momentsOf(model).flatMap((now) =>
			TEXTS.map(([text, format, dayOfText, minutes]) => ({ model, now, text, format, dayOfText, minutes, order: next() })),
		),
	);
	// one timezone after the other, and then in any order
	for (const list of [reads, [...reads].sort((a, b) => a.order - b.order)]) {
		for (const { model, now, text, format, dayOfText, minutes } of list) {
			jest.setSystemTime(now);
			const { timezone } = model;
			const isGlobal = next() < 0.5;
			kk_date.config({ timezone: isGlobal ? timezone : pick(ZONES) });
			const answer = new kk_date(text, format, isGlobal ? {} : { timezone }).getTime();
			checks.same(
				() => `"${text}" ${format ?? ''} in ${timezone} at ${new Date(now).toISOString()}`,
				answer,
				expectedOf(model, now, dayOfText, minutes),
			);
		}
	}
	expect(checks.wrong).toEqual([]);
	expect(checks.count).toBeGreaterThan(2 * ZONES.length * 30 * TEXTS.length);
});
