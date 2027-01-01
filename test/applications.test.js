const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { DAY, Model, addMonths, dateOf, dayOf, tokensAt, randomNumbers } = require('./helpers/calendar-model');
const { comparisons } = require('./helpers/compare-with-model');

// Whole calculations as an application makes them, one call after the other: pay for a shift, passes for a month, reports, journeys, nights, trips after
// midnight, events that repeat. In timezones with unusual rules, on the days their clocks change, from 2008 to 2030. What has to come out
// is counted here in another way: by the quarter of an hour, day by day, or from the offsets of the timezone.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const HOUR = 3600000;
const MINUTE = 60000;
const ZONES = [
	'Europe/Istanbul',
	'Australia/Lord_Howe',
	'America/St_Johns',
	'America/Santiago',
	'Pacific/Apia',
	'Africa/Casablanca',
	'Asia/Beirut',
	'America/New_York',
	'America/Havana',
	'Atlantic/Azores',
	'Europe/Berlin',
	'Asia/Kathmandu',
];
const MODELS = new Map(ZONES.map((timezone) => [timezone, new Model(timezone, 2007, 2032)]));
const FROM = dayOf(2008, 0, 1);
const UNTIL = dayOf(2030, 11, 31);

const pad = (number) => String(number).padStart(2, '0');
/** '2024-08-23' */
const textOf = (day) => {
	const date = dateOf(day);
	return `${date.year}-${pad(date.month + 1)}-${pad(date.day)}`;
};
/** What the clocks of a timezone show at an instant: '2024-08-23 10:30 +03:00' */
function shownAt(model, ms) {
	const tokens = tokensAt(ms, model.offsetAt(ms), 0);
	return `${textOf(model.split(ms)[0])} ${tokens.HH}:${tokens.mm} ${tokens.Z}`;
}
const SHOWN = 'YYYY-MM-DD HH:mm Z';

/** The days on which the clocks of a timezone change, or some others where they do not */
function daysOfChanges(model) {
	const days = model.changes.map((ms) => model.split(ms)[0]).filter((day) => day > FROM + 40 && day < UNTIL - 40);
	return days.length > 0 ? days : [dayOf(2010, 1, 28), dayOf(2020, 11, 31), dayOf(2024, 1, 29)];
}

beforeEach(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, weekStartDay: 0 });
});
afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, weekStartDay: 0 });
});

describe('pay', () => {
	/** Minutes of a shift by day and tariff: the night is from 20:00 to 06:00, and Sunday has a tariff of its own */
	function minutesByTariff(start, end) {
		const minutes = {};
		for (let from = start.clone(); from.isBefore(end); ) {
			const day = from.clone().startOf('days');
			const borders = [day.clone().set('hours', 6), day.clone().set('hours', 20), day.clone().endOf('days').add(1, 'milliseconds'), end];
			const until = borders.filter((border) => border.isAfter(from)).reduce((a, b) => (b.isBefore(a) ? b : a));
			const tariff = day.format('E') === '7' ? 'Sunday' : from.get('hours') >= 6 && from.get('hours') < 20 ? 'day' : 'night';
			const key = `${day.format('YYYY-MM-DD')} ${tariff}`;
			minutes[key] = (minutes[key] ?? 0) + from.diff(until, 'minutes');
			from = until.clone();
		}
		return minutes;
	}

	test('every quarter of an hour of a shift is paid once, by the tariff of its hour, also when the clocks change in it', () => {
		const checks = comparisons();
		const { pick } = randomNumbers(1);
		for (const [timezone, model] of MODELS) {
			kk_date.config({ timezone });
			for (const day of daysOfChanges(model)) {
				const hours = pick([-30, -24, -18, -12, -6, -3]) + pick([0, 1, 2]);
				const start = model.startOfDay(day) + hours * HOUR + pick([0, 15, 30, 45]) * MINUTE;
				const length = pick([450, 510, 720, 1440]);
				const expected = {};
				for (let ms = start; ms < start + length * MINUTE; ms += 15 * MINUTE) {
					const current = model.dayAt(ms);
					const hour = model.get(ms, 'hours');
					const tariff = dateOf(current).weekday === 0 ? 'Sunday' : hour >= 6 && hour < 20 ? 'day' : 'night';
					const key = `${textOf(current)} ${tariff}`;
					expected[key] = (expected[key] ?? 0) + 15;
				}
				const [from, to] = [new kk_date(new Date(start)), new kk_date(new Date(start)).add(length, 'minutes')];
				const paid = minutesByTariff(from, to);
				checks.same(`${timezone}, ${from.format(SHOWN)} to ${to.format(SHOWN)}`, JSON.stringify(paid), JSON.stringify(expected));
				checks.same(
					`${timezone}, ${from.format(SHOWN)}, all`,
					Object.values(paid).reduce((sum, minutes) => sum + minutes, 0),
					length,
				);
			}
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBeGreaterThan(2 * 300);
	});

	test('a stamp is rounded to the next quarter of an hour, never by more than half of one', () => {
		const checks = comparisons();
		const { next } = randomNumbers(2);
		const round = (stamp) => {
			const minutes = stamp.get('minutes') + stamp.get('seconds') / 60;
			return stamp
				.clone()
				.startOf('minutes')
				.add(Math.round(minutes / 15) * 15 - stamp.get('minutes'), 'minutes');
		};
		for (const [timezone, model] of MODELS) {
			for (const day of daysOfChanges(model)) {
				for (let i = 0; i < 12; i++) {
					const ms = Math.floor(model.startOfDay(day) + next() * 5 * HOUR);
					const rounded = round(new kk_date(new Date(ms)).tz(timezone));
					checks.same(`${timezone}, ${shownAt(model, ms)}`, Math.abs(rounded.getTime() - ms) <= 7.5 * MINUTE, true);
					checks.same(`${timezone}, ${shownAt(model, ms)}, minutes`, rounded.get('minutes') % 15, 0);
				}
			}
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBeGreaterThan(24 * 300);
	});
});

describe('passes for a month', () => {
	const STARTS = [
		dayOf(2008, 0, 31),
		dayOf(2010, 9, 31),
		dayOf(2011, 10, 30),
		dayOf(2015, 11, 29),
		dayOf(2023, 7, 31),
		dayOf(2024, 1, 29),
		dayOf(2026, 4, 30),
	];

	test('bought on the 29th, 30th or 31st, they are renewed on that day or the last one of the month, and one ends when the next one begins', () => {
		const checks = comparisons();
		for (const [timezone, model] of MODELS) {
			kk_date.config({ timezone });
			for (const day of STARTS) {
				for (const [time, minutes] of [
					['00:00', 0],
					['02:30', 150],
					['23:30', 1410],
				]) {
					const start = new kk_date(`${textOf(day)} ${time}`);
					const renewal = (count) => start.clone().add(count, 'months');
					for (let count = 1; count <= 26; count++) {
						const begin = renewal(count);
						const what = `${timezone}, ${start.format(SHOWN)}, pass ${count}`;
						const expected = model.instantOf(addMonths(day, count) * DAY + minutes * MINUTE, model.offsetAt(start.getTime()));
						checks.same(what, begin.getTime(), expected);
						// the last millisecond of the pass before it, and the first one of this one
						const last = begin.clone().add(-1, 'milliseconds');
						checks.same(`${what}, one after the other`, last.isAfter(renewal(count - 1)) && last.isBefore(begin), true);
						checks.same(`${what}, months until then`, start.diff(begin, 'months'), count);
						checks.same(`${what}, days`, Math.abs(renewal(count - 1).diff(begin, 'days') - 29.5) <= 2, true);
					}
				}
			}
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBe(ZONES.length * STARTS.length * 3 * 26 * 4);
	});

	test('one renewed from the one before it stays on the last day of the shortest month', () => {
		const pass = new kk_date('2026-01-31', { timezone: 'UTC' });
		const chain = Array.from({ length: 6 }, () => pass.add(1, 'months').format('MM-DD'));
		expect(chain).toEqual(['02-28', '03-28', '04-28', '05-28', '06-28', '07-28']);
		expect(new kk_date('2026-01-31').diff_range('2026-07-31', 'months', 'MM-DD')).toEqual([
			'01-31',
			'02-28',
			'03-31',
			'04-30',
			'05-31',
			'06-30',
			'07-31',
		]);
	});

	test('the number of the pass on a day, and the part of it that is over', () => {
		const checks = comparisons();
		const utc = (day) => new kk_date(textOf(day), { timezone: 'UTC' });
		for (const day of [...STARTS, dayOf(2023, 1, 28), dayOf(2024, 0, 1), dayOf(2025, 5, 15)]) {
			let number = 0;
			let before = -1;
			for (let current = day; current < day + 800; current++) {
				if (current === addMonths(day, number + 1)) {
					number++;
				}
				const [months, part] = [utc(day).diff(utc(current), 'months'), utc(day).diff(utc(current), 'months', true)];
				const what = `${textOf(day)} to ${textOf(current)}`;
				checks.same(what, months, number);
				checks.same(`${what}, back`, utc(current).diff(utc(day), 'months'), -number || 0);
				checks.same(`${what}, in years`, utc(day).diff(utc(current), 'years'), Math.floor(number / 12));
				checks.same(`${what}, with the part (${part})`, part >= before && Math.floor(part) === number, true);
				before = part;
			}
			checks.same(`${textOf(day)}: passes`, number, 26);
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBe(10 * (800 * 4 + 1));
	});
});

describe('reports', () => {
	const isoWeek = (day) => {
		const thursday = day - ((dateOf(day).weekday + 6) % 7) + 3;
		const { year } = dateOf(thursday);
		return `${year}-W${pad(Math.floor((thursday - dayOf(year, 0, 1)) / 7) + 1)}`;
	};
	const localeWeek = (day, weekStartDay) => {
		const last = day - ((dateOf(day).weekday - weekStartDay + 7) % 7) + 6;
		const { year } = dateOf(last);
		return `${year}-${pad(Math.floor((last - dayOf(year, 0, 1)) / 7) + 1)}`;
	};
	// [unit, template of the key, the key of a day]
	const BUCKETS = [
		['days', 'YYYY-MM-DD', textOf],
		['weeks', 'gggg-ww', localeWeek],
		['months', 'YYYY-MM', (day) => textOf(day).slice(0, 7)],
		['quarters', 'YYYY-[Q]Q', (day) => `${dateOf(day).year}-Q${Math.floor(dateOf(day).month / 3) + 1}`],
		['years', 'YYYY', (day) => String(dateOf(day).year)],
	];

	test('have every bucket once, and every event is in one of them', () => {
		const checks = comparisons();
		const { next, pick } = randomNumbers(3);
		for (const [timezone, model] of MODELS) {
			const changes = daysOfChanges(model);
			for (let i = 0; i < 42; i++) {
				const weekStartDay = i % 7;
				kk_date.config({ timezone, weekStartDay });
				const from = pick([pick(changes), dayOf(2008 + Math.floor(next() * 21), 0, 1)]) - Math.floor(next() * 12);
				const to = from + pick([0, 1, 6, 7, 20, 45, 100, 400]);
				const days = Array.from({ length: to - from + 1 }, (_, index) => from + index).filter(
					(day) => model.startOfDay(day) < model.startOfDay(day + 1),
				);
				const [first, end] = [model.startOfDay(days[0]), model.startOfDay(to + 1)];
				const events = Array.from({ length: 5 }, () => new kk_date(new Date(Math.floor(first + next() * (end - first)))));
				const keys = weekStartDay === 1 ? [...BUCKETS, ['weeks', 'GGGG-[W]WW', isoWeek]] : BUCKETS;
				for (const [unit, template, keyOf] of keys) {
					const what = `${timezone}, ${textOf(from)} to ${textOf(to)}, ${unit} (${weekStartDay})`;
					const expected = [...new Set(days.map((day) => keyOf(day, weekStartDay)))].join();
					// (from the first moment of the first period, not from the first day: a week that begins on another weekday would be missing)
					const start = () => new kk_date(new Date(first)).startOf(unit);
					const buckets = start().diff_range(new Date(end - 1), unit, template);
					checks.same(what, buckets.join(), expected);
					checks.same(`${what}, until a text`, start().diff_range(textOf(to), unit, template).join(), expected);
					for (const event of events) {
						// the bucket of an event begins with it or before it, and the next one after it
						const [bucket, following] = [event.clone().startOf(unit), event.clone().endOf(unit).add(1, 'milliseconds')];
						const index = buckets.indexOf(bucket.format(template));
						checks.same(`${what}, ${event.format(SHOWN)}`, index >= 0 && bucket.isSameOrBefore(event) && following.isAfter(event), true);
						checks.same(
							`${what}, the one after ${event.format(SHOWN)}`,
							buckets.indexOf(following.format(template)),
							index + 1 < buckets.length ? index + 1 : -1,
						);
					}
				}
			}
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBeGreaterThan(ZONES.length * 42 * 5 * 12);
	});
});

describe('journeys', () => {
	/** Calendar days between two texts such as '2024-08-23' */
	const daysBetween = (from, to) => new kk_date(from, { timezone: 'UTC' }).diff(new kk_date(to, { timezone: 'UTC' }), 'days');

	test('a flight arrives at the time its ticket shows, and is as long as that, with the day of the arrival', () => {
		const checks = comparisons();
		const { pick, next } = randomNumbers(4);
		const days = new Set();
		for (const from of ZONES) {
			for (const to of ZONES) {
				const [departureModel, arrivalModel] = [MODELS.get(from), MODELS.get(to)];
				for (const day of [
					...Array.from({ length: 6 }, () => pick(daysOfChanges(pick([departureModel, arrivalModel])))),
					FROM + Math.floor(next() * 8000),
				]) {
					const minutes = pick([55, 145, 410, 660, 1070]);
					const wall = (day + pick([0, 0, -1])) * DAY + pick([45, 415, 805, 1435]) * MINUTE;
					const departed = departureModel.instantOf(wall);
					const arrives = departed + minutes * MINUTE;
					const shown = [shownAt(departureModel, departed), shownAt(arrivalModel, arrives)];
					const what = `${from} ${shown[0]} to ${to}, ${minutes} minutes`;

					const departure = new kk_date(new Date(wall).toISOString().slice(0, 16), { timezone: from });
					const arrival = departure.clone().add(minutes, 'minutes').tz(to);
					checks.same(`${what}: departure`, departure.format(SHOWN), shown[0]);
					checks.same(`${what}: arrival`, arrival.format(SHOWN), shown[1]);

					// the other way round, from what the ticket shows: two local times, of which the second can be one that occurs twice
					const [printed, isSecond] = [shown[1].slice(0, 16), arrivalModel.instantsOf(arrivalModel.wallAt(arrives))[1] === arrives];
					const landing = new kk_date(printed, { timezone: to, disambiguation: isSecond ? 'later' : 'earlier' });
					checks.same(`${what}: duration`, departure.diff(landing, 'minutes'), minutes);

					const mark = daysBetween(departure.format('YYYY-MM-DD'), landing.format('YYYY-MM-DD'));
					days.add(mark);
					checks.same(`${what}: "+1"`, mark, (Date.parse(shown[1].slice(0, 10)) - Date.parse(shown[0].slice(0, 10))) / DAY);
				}
			}
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBe(ZONES.length ** 2 * 7 * 4);
		expect([...days].sort()).toEqual([-1, 0, 1, 2]);
	});

	test('a guest pays every night once, whatever the hours of arrival and departure', () => {
		const checks = comparisons();
		for (const [timezone, model] of MODELS) {
			kk_date.config({ timezone });
			const changes = daysOfChanges(model);
			for (const [i, change] of changes.entries()) {
				for (const nights of [0, 1, 2, 7, 30]) {
					const day = change - (i % 3);
					const [arrivalTime, departureTime] = [
						['14:00', '11:00'],
						['23:45', '00:15'],
						['01:15', '23:30'],
					][(i + nights) % 3];
					const [arrival, departure] = [new kk_date(`${textOf(day)} ${arrivalTime}`), new kk_date(`${textOf(day + nights)} ${departureTime}`)];
					const what = `${timezone}, ${arrival.format(SHOWN)} to ${departure.format(SHOWN)}`;
					// (Samoa had no 30 December 2011: nobody has slept there on that night)
					const all = Array.from({ length: nights + 1 }, (_, index) => day + index).filter(
						(date) => model.startOfDay(date) < model.startOfDay(date + 1),
					);
					const isSkipped = all.length <= nights;
					if (!isSkipped) {
						checks.same(what, daysBetween(arrival.format('YYYY-MM-DD'), departure.format('YYYY-MM-DD')), nights);
					}
					checks.same(`${what}, the dates`, arrival.diff_range(departure, 'days').join(), all.map(textOf).join());
					// the recipe of the API reference. (Until 2010 the day of the first midnight of two is the day before in St. John's)
					const [first, last] = [arrival, departure].map((date) => model.dayAt(date.getTime()));
					const recipe = Math.round(arrival.clone().startOf('days').diff(departure.clone().startOf('days'), 'days', true));
					checks.same(`${what}, from the starts of the days`, recipe, last - first);
				}
			}
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBeGreaterThan(300 * 5 * 2);
	});
});

describe('service days', () => {
	const departure = (serviceDay, seconds) => new kk_date(`${serviceDay} 12:00`).add(seconds - 12 * 3600, 'seconds');
	function businessDay(instant) {
		const date = new kk_date(instant);
		return (date.get('hours') < 4 ? date.add(-1, 'days') : date).format('YYYY-MM-DD');
	}

	test('a trip after midnight leaves so many seconds after noon less twelve hours, and belongs to the day before', () => {
		const checks = comparisons();
		for (const [timezone, model] of MODELS) {
			kk_date.config({ timezone });
			for (const change of daysOfChanges(model)) {
				for (const day of [change - 1, change, change + 1]) {
					const noon = model.instantOf(day * DAY + 12 * HOUR);
					if (model.split(noon)[0] !== day) {
						continue; // (30 December 2011 in Samoa)
					}
					for (const hour of [0, 4, 8, 23.75, 24.25, 25.5, 27.5, 35, 47]) {
						const expected = noon + (hour - 12) * HOUR;
						const trip = departure(textOf(day), hour * 3600);
						checks.same(`${timezone}, ${textOf(day)}, ${hour} hours`, trip.format(SHOWN), shownAt(model, expected));
						// before four in the morning it is the day before
						const [date] = model.split(expected);
						let owner = model.get(expected, 'hours') < 4 ? date - 1 : date;
						if (model.startOfDay(owner) === model.startOfDay(owner + 1)) {
							owner++; // (there is no day before: the 31st in Samoa)
						}
						checks.same(`${timezone}, business day of ${shownAt(model, expected)}`, businessDay(new Date(expected)), textOf(owner));
					}
				}
			}
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBeGreaterThan(300 * 3 * 9 * 2);
	});
});

describe('events that repeat', () => {
	const at = (day, time = '09:00') => new kk_date(`${day} ${time}`);
	const isWeekday =
		(...weekdays) =>
		(day) =>
			weekdays.includes(Number(new kk_date(day).format('E')));
	/** The days of the months after a date, a list for each of them */
	const months = (start, count, step = 1) =>
		Array.from({ length: count }, (_, index) => {
			const month = start
				.clone()
				.startOf('months')
				.add(index * step, 'months');
			return month.diff_range(month.clone().endOf('months'), 'days');
		});

	// "America/New_York" is that of 1997 and 1998: summer time until 26 October 1997, and from 5 April to 25 October 1998
	test('as in the examples of RFC 5545, section 3.8.5.3', () => {
		kk_date.config({ timezone: 'America/New_York' });
		const print = (days) => days.map((day) => at(day).format(SHOWN));
		const list = (year, offset, text) =>
			text.split('; ').flatMap((part) => {
				const [month, ...days] = part.split(/[ ,]/);
				return days.map((day) => `${year}-${pad('JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(month) / 3 + 1)}-${pad(day)} 09:00 ${offset}`);
			});
		const [EDT, EST] = ['-04:00', '-05:00'];
		const EXAMPLES = {
			'Daily for 10 occurrences': [at('1997-09-02').diff_range('1997-09-11', 'days'), list(1997, EDT, 'Sep 2,3,4,5,6,7,8,9,10,11')],
			'Every 10 days, 5 occurrences': [
				[0, 1, 2, 3, 4].map((index) =>
					at('1997-09-02')
						.add(10 * index, 'days')
						.format('YYYY-MM-DD'),
				),
				list(1997, EDT, 'Sep 2,12,22; Oct 2,12'),
			],
			'Weekly on Tuesday and Thursday for five weeks': [
				at('1997-09-02').diff_range('1997-10-06', 'days').filter(isWeekday(2, 4)),
				list(1997, EDT, 'Sep 2,4,9,11,16,18,23,25,30; Oct 2'),
			],
			'Every other week on Monday, Wednesday, and Friday until December 24, 1997, starting on Monday, September 1, 1997': [
				at('1997-09-01')
					.startOf('weeks')
					.diff_range('1997-12-23', 'weeks')
					.filter((_, index) => index % 2 === 0)
					.flatMap((sunday) => at(sunday).diff_range(at(sunday).endOf('weeks'), 'days'))
					.filter(isWeekday(1, 3, 5))
					.filter((day) => day < '1997-12-24'),
				[...list(1997, EDT, 'Sep 1,3,5,15,17,19,29; Oct 1,3,13,15,17'), ...list(1997, EST, 'Oct 27,29,31; Nov 10,12,14,24,26,28; Dec 8,10,12,22')],
			],
			'Monthly on the first Friday for 10 occurrences': [
				months(at('1997-09-05'), 10).map((days) => days.find(isWeekday(5))),
				[
					...list(1997, EDT, 'Sep 5; Oct 3'),
					...list(1997, EST, 'Nov 7; Dec 5'),
					...list(1998, EST, 'Jan 2; Feb 6; Mar 6; Apr 3'),
					...list(1998, EDT, 'May 1; Jun 5'),
				],
			],
			'Every other month on the first and last Sunday of the month for 10 occurrences': [
				months(at('1997-09-07'), 5, 2).flatMap((days) => [days.find(isWeekday(7)), days.filter(isWeekday(7)).at(-1)]),
				[...list(1997, EDT, 'Sep 7,28'), ...list(1997, EST, 'Nov 2,30'), ...list(1998, EST, 'Jan 4,25; Mar 1,29'), ...list(1998, EDT, 'May 3,31')],
			],
			'Monthly on the second-to-last Monday of the month for 6 months': [
				months(at('1997-09-22'), 6).map((days) => days.filter(isWeekday(1)).at(-2)),
				[...list(1997, EDT, 'Sep 22; Oct 20'), ...list(1997, EST, 'Nov 17; Dec 22'), ...list(1998, EST, 'Jan 19; Feb 16')],
			],
			'Monthly on the third-to-the-last day of the month': [
				months(at('1997-09-28'), 6).map((days) => days.at(-3)),
				[...list(1997, EDT, 'Sep 28'), ...list(1997, EST, 'Oct 29; Nov 28; Dec 29'), ...list(1998, EST, 'Jan 29; Feb 26')],
			],
			'Every Friday the 13th': [
				at('1997-09-13').diff_range('2000-10-31', 'months').filter(isWeekday(5)),
				[...list(1998, EST, 'Feb 13; Mar 13; Nov 13'), ...list(1999, EDT, 'Aug 13'), ...list(2000, EDT, 'Oct 13')],
			],
			'Every 4 years, the first Tuesday after a Monday in November': [
				[1996, 2000, 2004].map((year) => {
					const days = months(at(`${year}-11-01`), 1)[0];
					return days[days.findIndex(isWeekday(1)) + 1];
				}),
				[...list(1996, EST, 'Nov 5'), ...list(2000, EST, 'Nov 7'), ...list(2004, EST, 'Nov 2')],
			],
		};
		for (const [rule, [days, expected]] of Object.entries(EXAMPLES)) {
			expect([rule, print(days)]).toEqual([rule, expected]);
		}
	});

	test('at the same local time, every day, week, month and year', () => {
		const checks = comparisons();
		const { next, pick } = randomNumbers(5);
		for (const [timezone, model] of MODELS) {
			const changes = daysOfChanges(model);
			for (let i = 0; i < 40; i++) {
				const weekStartDay = i % 7;
				kk_date.config({ timezone, weekStartDay });
				const minutes = pick([0, 30, 60, 150, 720, 1410]);
				const time = `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
				const day = pick([pick(changes) - Math.floor(next() * 20), dayOf(pick([2008, 2012, 2020]), 1, 29)]);
				const start = at(textOf(day), time);
				if (model.split(start.getTime())[0] !== day) {
					continue; // (this day or this time of it does not exist)
				}
				// The dates by counting, and the instants from the offsets. (Where the clocks skip this time on the first day, it is later on all days)
				const [offset, [, timeOfDay]] = [model.offsetAt(start.getTime()), model.split(start.getTime())];
				const expected = (days) => days.map((date) => shownAt(model, model.instantOf(date * DAY + timeOfDay, offset))).join();
				const count = (length, later) =>
					Array.from({ length }, (_, index) => later(index)).filter((date) => model.startOfDay(date) < model.startOfDay(date + 1));
				const what = `${timezone}, ${start.format(SHOWN)}, week start ${weekStartDay}`;
				checks.same(`${what}, every day`, start.diff_range(textOf(day + 39), 'days', SHOWN).join(), expected(count(40, (index) => day + index)));
				checks.same(
					`${what}, every week`,
					start.diff_range(textOf(day + 200), 'weeks', SHOWN).join(),
					expected(count(29, (index) => day + 7 * index)),
				);
				const later = (amount, unit) => start.clone().add(amount, unit).format(SHOWN);
				const steps = [0, 1, 2, 3, 4, 5, 6, 7];
				checks.same(
					`${what}, every third month`,
					steps.map((index) => later(index, 'quarters')).join(),
					expected(steps.map((index) => addMonths(day, 3 * index))),
				);
				checks.same(
					`${what}, every year`,
					steps
						.slice(0, 3)
						.map((index) => later(index, 'years'))
						.join(),
					expected(steps.slice(0, 3).map((index) => addMonths(day, 12 * index))),
				);
				// every other week on two weekdays: the weeks are those of the calendar, which begin on another day in every country
				const firstDay = day - ((dateOf(day).weekday - weekStartDay + 7) % 7);
				const days = [];
				for (let date = day; date < firstDay + 56; date++) {
					if (Math.floor((date - firstDay) / 7) % 2 === 0 && [2, 0].includes(dateOf(date).weekday)) {
						days.push(date);
					}
				}
				const everyOther = [0, 2, 4, 6]
					.flatMap((week) => {
						const first = start.clone().startOf('weeks').add(week, 'weeks');
						return first.diff_range(first.clone().endOf('weeks'), 'days');
					})
					.filter(isWeekday(2, 7))
					.filter((date) => date >= textOf(day));
				checks.same(`${what}, every other week`, everyOther.join(), days.map(textOf).join());
			}
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBeGreaterThan(ZONES.length * 35 * 5);
	});
});
