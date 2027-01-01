const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const fs = require('node:fs');
const path = require('node:path');
const kk_date = require('../index');
const { implementations } = require('./helpers/temporal');

// The functions people copy out of the guides, over the whole calendar and next to every change of the clocks. They are taken from the
// documents themselves (docs.test.js runs their examples); what is expected comes from Temporal or from the arithmetic of the calendar.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const [, Temporal] = implementations.at(-1);
const DAY = 86400000;
const HOUR = 3600000;

const reset = (timezone) => kk_date.config({ timezone, locale: 'en', weekStartDay: 0, strict: false });
beforeEach(() => reset('UTC'));
afterAll(() => reset(SYSTEM_TIMEZONE));

/** A function of a guide, by its name. */
function recipe(file, name, Class = kk_date) {
	const text = fs.readFileSync(path.join(__dirname, '..', 'docs', file), 'utf8');
	const source = new RegExp(`^(function ${name}\\([\\s\\S]*?^}|const ${name} = [\\s\\S]*?;$)`, 'm').exec(text)[1];
	return new Function('kk_date', `${source}\nreturn ${name};`)(Class);
}
const inAdvancedUsage = (name) => recipe('ADVANCED-USAGE.md', name);

const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const zoned = (ms, zone) => Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone);
const isWorkingDay = (ms) => ![0, 6].includes(new Date(ms).getUTCDay());

// [timezone, day of the change (UTC, at noon)]: one timezone for each kind of change in these years
const CHANGES = [];
for (const year of [1995, 2011, 2024, 2026]) {
	const kinds = new Map();
	for (const zone of kk_date.getAvailableTimezones()) {
		const offset = (day) => kk_date.getTimezoneOffset(zone, new Date(Date.UTC(year, 0, 1, 12) + day * DAY));
		const found = [];
		for (let day = 4; day < 370; day += 4) {
			for (let i = offset(day) === offset(day - 4) ? 0 : 4; i > 0; i--) {
				if (offset(day - i + 1) !== offset(day - i)) {
					found.push([day - i + 1, offset(day - i), offset(day - i + 1)]);
				}
			}
		}
		if (found.length > 0) {
			kinds.set(JSON.stringify(found), [zone, found.map(([day]) => Date.UTC(year, 0, 1, 12) + day * DAY)]);
		}
	}
	for (const [zone, days] of kinds.values()) {
		CHANGES.push(...days.map((day) => [zone, day]));
	}
}

/** What `check` finds wrong around every change: it gets the timezone and a day (UTC, midnight), from two days before to one after. */
function around(check) {
	const wrong = [];
	for (const [zone, noon] of CHANGES) {
		kk_date.config({ timezone: zone });
		for (let day = noon - DAY / 2 - 2 * DAY; day <= noon + DAY; day += DAY) {
			wrong.push(...check(zone, day));
		}
	}
	return wrong;
}
// In Samoa and Fakaofo there was no 30 December 2011: the day before the 31st is the 29th
const HAS_NO_DAY = ['Pacific/Apia', 'Pacific/Fakaofo'];
const isSkipped = (zone, day) => HAS_NO_DAY.includes(zone) && day === '2011-12-30';

test('there are changes of many kinds', () => {
	expect(CHANGES.length).toBeGreaterThan(200);
	expect(CHANGES.some(([zone, day]) => HAS_NO_DAY.includes(zone) && dayOf(day).startsWith('2011-12'))).toBe(true);
});

describe('days next to a change of the clocks', () => {
	test('businessDay() ends at 04:00', () => {
		const businessDay = inAdvancedUsage('businessDay');
		let count = 0;
		const wrong = around((zone, day) => {
			const found = [];
			for (let ms = day; ms < day + DAY; ms += 2 * HOUR) {
				const local = zoned(ms, zone);
				const expected = (local.hour < 4 ? local.toPlainDate().subtract({ days: 1 }) : local.toPlainDate()).toString();
				count++;
				if (businessDay(ms) !== expected && !isSkipped(zone, expected)) {
					found.push([zone, new Date(ms).toISOString(), businessDay(ms), expected]);
				}
			}
			return found;
		});
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(10000);
	});

	test('departure() counts from noon minus 12 hours', () => {
		const departure = inAdvancedUsage('departure');
		const wrong = around((zone, day) => {
			if (isSkipped(zone, dayOf(day))) {
				return [];
			}
			const noon = Temporal.PlainDateTime.from(`${dayOf(day)}T12:00`).toZonedDateTime(zone).epochMilliseconds;
			return [0, 3600, 9000, 19800, 28800, 25.5 * 3600, 35 * 3600]
				.filter((seconds) => departure(dayOf(day), seconds).getTime() !== noon + (seconds - 43200) * 1000)
				.map((seconds) => [zone, dayOf(day), seconds]);
		});
		expect(wrong).toEqual([]);
	});

	test('workingDays() counts both ends', () => {
		const workingDays = inAdvancedUsage('workingDays');
		const wrong = around((zone, day) =>
			[0, 1, 9].flatMap((length) => {
				const days = Array.from({ length: length + 1 }, (_, i) => day + i * DAY).filter((ms) => !isSkipped(zone, dayOf(ms)));
				const found = isSkipped(zone, dayOf(day)) ? null : workingDays(dayOf(day), dayOf(day + length * DAY));
				return found === null || found === days.filter(isWorkingDay).length ? [] : [[zone, dayOf(day), length, found]];
			}),
		);
		expect(wrong).toEqual([]);
	});

	test('the first moment of the next day, and the number of calendar days', () => {
		const wrong = around((zone, day) => {
			if (isSkipped(zone, dayOf(day)) || isSkipped(zone, dayOf(day + DAY))) {
				return [];
			}
			const date = new kk_date(`${dayOf(day)} 12:00`);
			const next = date.clone().endOf('days').add(1, 'milliseconds').getTime();
			const midnight = Temporal.PlainDate.from(dayOf(day + DAY)).toZonedDateTime(zone);
			// (in St. John's the clocks went back from 00:01 to 23:01: the day goes on until midnight comes again)
			const isOver = midnight.add({ minutes: 1 }).toPlainDate().equals(midnight.toPlainDate());
			const expected = midnight.epochMilliseconds + (isOver ? 0 : HOUR);
			// "To count calendar days whatever the time of day, take the starts of the days"
			const lengths = [1, 5].map((length) => {
				const end = new kk_date(`${dayOf(day + length * DAY)} 09:00`);
				return Math.round(date.clone().startOf('days').diff(end.startOf('days'), 'days', true)) - length;
			});
			return next === expected && lengths.every((difference) => difference === 0) ? [] : [[zone, dayOf(day), next - expected, ...lengths]];
		});
		// (it is one day less when the skipped one lies in between)
		expect(wrong.filter(([zone, day]) => !(HAS_NO_DAY.includes(zone) && day.startsWith('2011-12')))).toEqual([]);
	});

	test('shift() is the time that has passed', () => {
		const shift = inAdvancedUsage('shift');
		const wrong = around((zone, day) => {
			const [start, end] = [`${dayOf(day)} 22:00`, `${dayOf(day + DAY)} 06:00`];
			const at = (text) => Temporal.PlainDateTime.from(text.replace(' ', 'T')).toZonedDateTime(zone).epochMilliseconds;
			return shift(start, end) === (at(end) - at(start)) / HOUR ? [] : [[zone, start, shift(start, end)]];
		});
		expect(wrong).toEqual([]);
	});
});

describe('times without a date', () => {
	const time = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
	const QUARTERS = Array.from({ length: 96 }, (_, i) => i * 15);

	afterAll(() => {
		jest.useRealTimers();
	});

	test('hoursBetween() is the same on every day, in every timezone', () => {
		const hoursBetween = inAdvancedUsage('hoursBetween');
		const wrong = [];
		// (the clocks go forward and back in Berlin, and on an ordinary day)
		for (const now of ['2026-03-29T00:30:00Z', '2026-10-25T00:30:00Z', '2026-08-19T10:00:00Z', '2026-12-31T23:30:00Z']) {
			jest.useFakeTimers({ now: Date.parse(now) });
			for (const timezone of ['Europe/Berlin', 'UTC', 'Pacific/Auckland']) {
				kk_date.config({ timezone });
				for (const start of QUARTERS) {
					for (const end of [0, 15, 120, 150, 360, 1035, 1425]) {
						const expected = ((end - start + 1440) % 1440) / 60;
						if (hoursBetween(time(start), time(end)) !== expected) {
							wrong.push([now, timezone, time(start), time(end), hoursBetween(time(start), time(end)), expected]);
						}
					}
				}
			}
		}
		expect(wrong.slice(0, 20)).toEqual([]);
		jest.useRealTimers();
	});

	test('isBetweenTimes() goes over midnight', () => {
		const isBetweenTimes = inAdvancedUsage('isBetweenTimes');
		const wrong = [];
		for (const start of QUARTERS) {
			for (const length of [15, 480, 720, 1425]) {
				for (const at of QUARTERS) {
					const expected = (at - start + 1440) % 1440 < length;
					if (isBetweenTimes(time(at), time(start), time((start + length) % 1440)) !== expected) {
						wrong.push([time(at), time(start), length]);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
	});
});

describe('dates that are read or counted', () => {
	const pad = (number) => String(number).padStart(2, '0');
	const isLeap = (year) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
	const lengthOf = (year, month) => [31, isLeap(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];

	/** The days there are, in the years 1700 to 2199 (every 7th and those around a century), as [year, month, day]; month and day go up to 32. */
	const DAYS = [];
	for (const year of [...Array.from({ length: 72 }, (_, i) => 1700 + i * 7), 1800, 1900, 2000, 2024, 2100, 2199]) {
		for (let month = 0; month <= 13; month++) {
			DAYS.push(...[0, 1, 13, 28, 29, 30, 31, 32].map((day) => [year, month, day]));
		}
	}
	const exists = ([year, month, day]) => month >= 1 && month <= 12 && day >= 1 && day <= lengthOf(year, month);

	const READERS = [
		['parseBirthday', () => inAdvancedUsage('parseBirthday'), 'DD.MM.YYYY', (result) => result],
		[
			'readDate of the guide for Moment.js',
			() => recipe('MIGRATING-FROM-MOMENT.md', 'readDate'),
			'DD.MM.YYYY',
			(result) => result?.format('YYYY-MM-DD') ?? null,
		],
		[
			'readDate of the guide for Day.js',
			() => recipe('MIGRATING-FROM-DAYJS.md', 'readDate', kk_date.immutable),
			'DD.MM.YYYY',
			(result) => result?.format('YYYY-MM-DD') ?? null,
		],
		// (the constructor has no recipe for it any more: it takes the format)
		['MM-DD-YYYY', () => (text) => new kk_date(text, 'MM-DD-YYYY', true), 'MM-DD-YYYY', (result) => result.format('YYYY-MM-DD')],
	];

	test.each(READERS)('%s', (_, load, format, shownBy) => {
		const readText = load();
		const refused = ['Invalid Date', `Invalid format ! ${format} !`];
		const wrong = [];
		let valid = 0;
		for (const fields of DAYS) {
			const [year, month, day] = fields;
			const text = format.replace('DD', pad(day)).replace('MM', pad(month)).replace('YYYY', year);
			let result;
			try {
				result = shownBy(readText(text));
			} catch ({ message }) {
				result = refused.includes(message) ? null : message;
			}
			const expected = exists(fields) ? `${year}-${pad(month)}-${pad(day)}` : null;
			valid += expected === null ? 0 : 1;
			if (result !== expected) {
				wrong.push([text, result, expected]);
			}
		}
		expect(wrong).toEqual([]);
		expect(valid).toBeGreaterThan(5000);
		// (the other order, two digits of the year, and one digit)
		for (const text of ['08/23/1990', '1990-08-23', '23.8.1990', '23.08.90', '', 'no date']) {
			let result;
			try {
				result = shownBy(readText(text));
			} catch ({ message }) {
				result = refused.includes(message) ? null : message;
			}
			expect([text, result]).toEqual([text, null]);
		}
	});

	test('ageOn() and ageFromMarch() on every day around a birthday', () => {
		const [ageOn, ageFromMarch] = ['ageOn', 'ageFromMarch'].map(inAdvancedUsage);
		const wrong = [];
		const at = (year, month, day) => dayOf(Date.UTC(year, month - 1, day));
		for (const [year, month, day] of [
			[2004, 2, 29],
			[2004, 2, 28],
			[2004, 3, 1],
			[2003, 12, 31],
			[2004, 1, 1],
			[2001, 8, 31],
			[1964, 6, 15],
		]) {
			for (let age = 0; age <= 40; age++) {
				for (let shift = -3; shift <= 3; shift++) {
					const today = new Date(Date.UTC(year + age, month - 1, Math.min(day, lengthOf(year + age, month)) + shift));
					const [thisYear, thisMonth, thisDay] = [today.getUTCFullYear(), today.getUTCMonth() + 1, today.getUTCDate()];
					if (thisYear < year || dayOf(today) < at(year, month, day)) {
						continue;
					}
					// Born on 29 February: 28 February in the other years for ageOn(), 1 March for ageFromMarch()
					const birthday = Math.min(day, lengthOf(thisYear, month));
					const isBefore = (first) => thisMonth < month || (thisMonth === month && thisDay < first);
					const expected = [birthday, day].map((first) => thisYear - year - (isBefore(first) ? 1 : 0));
					const found = [ageOn, ageFromMarch].map((ageAt) => ageAt(at(year, month, day), dayOf(today)));
					if (found.join() !== expected.join()) {
						wrong.push([at(year, month, day), dayOf(today), found, expected]);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
	});

	test('rowsOf() has a row for every day of a report, once, with the key format() prints for it', () => {
		const rowsOf = inAdvancedUsage('rowsOf');
		const KEYS = { weeks: 'GGGG-[W]WW', months: 'YYYY-MM', quarters: 'YYYY-[Q]Q', years: 'YYYY', days: 'YYYY-MM-DD' };
		const keyOf = {
			days: dayOf,
			// (the week of a day is that of its Thursday, in the year of this Thursday)
			weeks: (ms) => {
				const thursday = new Date(ms + (3 - ((new Date(ms).getUTCDay() + 6) % 7)) * DAY);
				const first = Date.UTC(thursday.getUTCFullYear(), 0, 1);
				return `${thursday.getUTCFullYear()}-W${pad(Math.floor((thursday - first) / DAY / 7) + 1)}`;
			},
			months: (ms) => dayOf(ms).slice(0, 7),
			quarters: (ms) => `${dayOf(ms).slice(0, 4)}-Q${Math.ceil((new Date(ms).getUTCMonth() + 1) / 3)}`,
			years: (ms) => dayOf(ms).slice(0, 4),
		};
		const wrong = [];
		let withoutStart = 0;
		for (const timezone of ['UTC', 'America/Santiago', 'Africa/Cairo']) {
			kk_date.config({ timezone });
			for (let start = Date.UTC(2023, 11, 20); start < Date.UTC(2027, 0, 20); start += 23 * DAY) {
				for (const length of [0, 6, 20, 45, 400]) {
					for (const [unit, template] of Object.entries(KEYS)) {
						const expected = [...new Set(Array.from({ length: length + 1 }, (_, i) => keyOf[unit](start + i * DAY)))];
						const [first, last] = [dayOf(start), dayOf(start + length * DAY)];
						if (rowsOf(first, last, unit, template).join() !== expected.join()) {
							wrong.push([timezone, first, last, unit]);
						}
						withoutStart += new kk_date(first).diff_range(last, unit, template).join() === expected.join() ? 0 : 1;
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		// (what the guide warns of: without startOf() rows are missing)
		expect(withoutStart).toBeGreaterThan(780);
	});

	test('steps from the first date keep its day, steps from the last one lose it', () => {
		const wrong = [];
		let lost = 0;
		for (let start = Date.UTC(2023, 0, 1); start < Date.UTC(2025, 0, 1); start += DAY) {
			const [year, month, day] = dayOf(start).split('-').map(Number);
			const chain = new kk_date(dayOf(start));
			for (let count = 1; count <= 13; count++) {
				const [y, m] = [year + Math.floor((month - 1 + count) / 12), ((month - 1 + count) % 12) + 1];
				const expected = `${y}-${pad(m)}-${pad(Math.min(day, lengthOf(y, m)))}`;
				chain.add(1, 'months');
				if (new kk_date(dayOf(start)).add(count, 'months').format('YYYY-MM-DD') !== expected) {
					wrong.push([dayOf(start), count]);
				}
				lost += chain.format('YYYY-MM-DD') === expected ? 0 : 1;
			}
			const list = new kk_date(dayOf(start)).diff_range(`${year + 1}-${pad(month)}-${pad(Math.min(day, lengthOf(year + 1, month)))}`, 'months');
			expect(list).toHaveLength(13);
		}
		expect(wrong).toEqual([]);
		expect(lost).toBeGreaterThan(350);
	});
});
