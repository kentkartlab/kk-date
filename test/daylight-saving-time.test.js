const { describe, test, expect, afterEach } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { timezone_cache } = require('../constants');
const { countIntlCalls } = require('./helpers/count-intl-calls');
const { runInZone } = require('./helpers/run-in-zone');
const { zones: FLAGS } = require('./fixtures/iana-isdst.json');

const HOUR = 3600000;
const DAY = 86400000;
const at = (date) => new Date(`${date}T12:00:00Z`);

afterEach(() => {
	jest.useRealTimers();
});

/**
 * Intl has only offsets, so isDST() concludes from them what the IANA database says with a flag. Expected here is that flag
 * (isdst of the files zic makes of version 2026b), with the standard offset the database gives next to it.
 *
 * [timezone, day, isDST, standardOffset, daylightOffset]
 */
describe('isDST() and getTimezoneInfo() are those of the IANA database', () => {
	test.each([
		// a change that stays: moment and Luxon say true for all the days after it
		['Europe/Istanbul', '2016-07-15', true, 2, 3],
		['Europe/Istanbul', '2016-12-01', false, 3, 3],
		['Europe/Istanbul', '2016-12-31', false, 3, 3],
		['Europe/Istanbul', '2017-07-15', false, 3, 3],
		['America/Vancouver', '2026-07-15', true, -8, -7],
		['America/Whitehorse', '2020-07-15', true, -8, -7],
		['America/Whitehorse', '2020-12-15', false, -7, -7],
		['Europe/Moscow', '2011-12-15', false, 4, 4],
		['Europe/Moscow', '2012-07-15', false, 4, 4],
		['Europe/Moscow', '2014-12-15', false, 3, 3],
		['America/Caracas', '2007-12-15', false, -4.5, -4.5],
		['America/Caracas', '2016-05-15', false, -4, -4],
		['America/Caracas', '2016-12-15', false, -4, -4],
		['Asia/Pyongyang', '2018-06-15', false, 9, 9],
		['Asia/Pyongyang', '2018-12-15', false, 9, 9],
		['Pacific/Kwajalein', '1993-10-15', false, 12, 12],
		['Africa/Sao_Tome', '2018-07-15', false, 1, 1],
		// also one that goes back, before and after it
		['Asia/Almaty', '2024-01-15', false, 6, 6],
		['Asia/Almaty', '2024-02-15', false, 6, 6],
		['Asia/Almaty', '2024-07-15', false, 5, 5],
		// the clocks forward, all year or from the first days of January
		['America/New_York', '1944-01-15', true, -5, -4],
		['America/New_York', '1944-07-15', true, -5, -4],
		['America/New_York', '1945-02-15', true, -5, -4],
		['Europe/London', '1943-12-15', true, 0, 1],
		['Europe/Dublin', '1946-02-15', true, 0, 1],
		['America/Mexico_City', '1929-07-15', false, -6, -6], // (another standard time from 1927 to 1930)
		['Asia/Hong_Kong', '1974-01-15', true, 8, 9],
		['America/New_York', '1974-01-15', true, -5, -4],
		['America/New_York', '1974-07-15', true, -5, -4],
		['America/Jamaica', '1974-07-15', true, -5, -4],
		['America/New_York', '1974-12-15', false, -5, -4],
		['America/Havana', '2004-12-15', true, -5, -4],
		// another standard time before the daylight time than behind it (the values of java.time): Samoa moved across the date line
		['Pacific/Apia', '2011-12-31', true, 13, 14],
		['Pacific/Apia', '2012-01-01', true, 13, 14],
		['America/Bahia_Banderas', '2010-06-01', true, -6, -5],
		['America/Indiana/Winamac', '2007-05-01', true, -5, -4],
		['Europe/Simferopol', '1994-06-01', true, 3, 4],
		['America/Cancun', '1998-07-30', true, -5, -4],
		['America/Juneau', '1983-09-15', true, -8, -7],
		// every year: north and south, half an hour, two hours, over the turn of the year, over a skipped day
		['America/New_York', '2024-01-15', false, -5, -4],
		['America/New_York', '2024-07-15', true, -5, -4],
		['Australia/Sydney', '2024-01-15', true, 10, 11],
		['Australia/Sydney', '2024-07-15', false, 10, 11],
		['Australia/Lord_Howe', '2024-01-15', true, 10.5, 11],
		['Australia/Lord_Howe', '2024-07-15', false, 10.5, 11],
		['Antarctica/Troll', '2024-07-15', true, 0, 2],
		['America/Santiago', '2017-02-15', true, -4, -3],
		// (daylight time until May and from August, after a year that had nothing else)
		['America/Santiago', '2016-07-15', false, -4, -3],
		// (from October on: neither on 1 January nor on 1 July of this year)
		['Pacific/Norfolk', '2019-08-01', false, 11, 12],
		['Pacific/Norfolk', '2019-12-01', true, 11, 12],
		['Pacific/Apia', '2011-12-15', true, -11, -10],
		['Pacific/Apia', '2012-01-15', true, 13, 14],
		['America/New_York', '2099-07-15', true, -5, -4],
		// daylight time of a few months, forward in the middle of a month moment looks at or in none of them: on all of its days
		['America/Costa_Rica', '1991-01-10', false, -6, -5],
		['America/Costa_Rica', '1991-01-25', true, -6, -5],
		['America/Costa_Rica', '1991-04-10', true, -6, -5],
		['America/Costa_Rica', '1991-06-30', true, -6, -5],
		['America/Costa_Rica', '1991-12-01', false, -6, -5],
		['America/Costa_Rica', '1992-02-01', true, -6, -5],
		['America/Costa_Rica', '1992-06-01', false, -6, -5],
		['America/Costa_Rica', '1979-12-01', false, -6, -5],
		['America/Costa_Rica', '1990-06-01', false, -6, -6],
		['America/Argentina/San_Luis', '1991-02-20', true, -4, -3],
		['America/Metlakatla', '2019-05-15', true, -9, -8],
		['America/Metlakatla', '2019-11-02', true, -9, -8],
		['America/Montevideo', '1979-02-01', true, -3, -2],
		['America/Argentina/Buenos_Aires', '1963-12-20', true, -4, -3],
		['Pacific/Guam', '1969-07-23', true, 10, 11],
		// and no daylight time: another standard time for most of a year
		['Africa/Sao_Tome', '2018-03-15', false, 1, 1],
		// or for some months, which nothing but the name of the place tells from daylight time
		['Antarctica/Casey', '2020-01-15', false, 11, 11],
		['Antarctica/Casey', '2020-07-15', false, 8, 8],
		['Antarctica/Casey', '2016-12-15', false, 11, 11],
		['Asia/Khandyga', '2010-07-15', true, 10, 11],
		['Asia/Khandyga', '2011-07-15', false, 11, 11],
		['Asia/Khandyga', '2011-12-15', false, 10, 10],
		['Asia/Ust-Nera', '2011-07-15', false, 12, 12],
		['Europe/Vilnius', '1920-04-15', false, 1, 1],
		['Europe/Vilnius', '1920-08-15', false, 2, 2],
		['Europe/Vilnius', '2024-07-15', true, 2, 3],
		['Europe/Volgograd', '2018-05-30', false, 3, 3],
		// in summer, although the database calls the winter the exception (its form for older programs, "rearguard", does not)
		['Europe/Dublin', '2024-01-15', false, 0, 1],
		['Europe/Dublin', '2024-07-15', true, 0, 1],
		['Africa/Windhoek', '2010-01-15', true, 1, 2],
		['Africa/Windhoek', '2010-07-15', false, 1, 2],
		// no daylight saving time, but the weeks of Ramadan with an hour less
		['Africa/Casablanca', '2024-07-15', false, 1, 1],
		// (Ramadan ended on 9 June 2019: the 5th and the 15th of that month have other offsets)
		['Africa/Casablanca', '2018-07-15', true, 0, 1],
		['Africa/Casablanca', '2018-12-15', false, 1, 1],
		...['07', '08', '09', '10', '11'].flatMap((month) => ['05', '15'].map((day) => ['Africa/Casablanca', `2019-${month}-${day}`, false, 1, 1])),
		['Africa/Casablanca', '2025-01-15', false, 1, 1],
		['africa/casablanca', '2019-07-01', false, 1, 1], // (Intl takes every spelling)
		['EUROPE/VILNIUS', '1920-08-15', false, 2, 2],
		// the time of an occupying power is another standard time, under every name of the place
		['Asia/Singapore', '1943-06-15', false, 9, 9],
		['Singapore', '1945-01-15', false, 9, 9],
		['Asia/Ho_Chi_Minh', '1944-06-15', false, 8, 8],
		['Asia/Hong_Kong', '1943-06-15', false, 9, 9],
		['America/Santiago', '1943-06-15', false, -4, -4],
		// the standard time changed on the day on which daylight time began, so that the clocks did not
		['Europe/Moscow', '1991-07-15', true, 2, 3],
		['Europe/Moscow', '1991-11-15', false, 2, 3],
		['America/Indiana/Knox', '2006-07-15', true, -6, -5],
		['America/Indiana/Knox', '2006-11-15', false, -6, -5],
		['Asia/Almaty', '1992-06-15', true, 6, 7],
		// the standard time went up after the summer (+3:30 to +4), and there was another one for three weeks in 2004
		['Asia/Tehran', '1977-05-01', true, 3.5, 4.5],
		...['14', '20', '25'].map((day) => ['America/Argentina/Ushuaia', `1999-10-${day}`, true, -4, -3]),
		// daylight time for longer than a year, and a double one
		['America/Havana', '2005-07-15', true, -5, -4],
		['America/Santiago', '2015-07-15', true, -4, -3],
		['Europe/London', '1941-07-15', true, 0, 2],
		// the standard time that began together with it, UTC-4, was never on the clocks (but is that of the database)
		['America/Argentina/Buenos_Aires', '1999-12-15', true, -4, -3],
		['America/Argentina/Buenos_Aires', '2000-04-15', false, -3, -3],
		// it depended on the time of the day: the clocks changed at 4 o'clock on 1 January
		['America/Managua', '1992-05-01', false, -5, -5],
		// from January on, of which nothing is to be seen in the year before
		['Australia/Adelaide', '1916-07-15', false, 9.5, 9.5],
		['Asia/Tokyo', '2024-07-15', false, 9, 9],
		['UTC', '2024-07-15', false, 0, 0],
	])('%s %s: %s, %d and %d', (timezone, day, isDST, standard, daylight) => {
		const info = kk_date.getTimezoneInfo(timezone, at(day));
		expect([info.isDST, info.standardOffset / HOUR, info.daylightOffset / HOUR]).toEqual([isDST, standard, daylight]);
		expect(info.offset).toBe(isDST ? info.daylightOffset : info.standardOffset);
		expect(kk_date.isDST(timezone, at(day))).toBe(isDST);
		expect(new kk_date(at(day)).tz(timezone).isDST()).toBe(isDST);
	});
});

test('isDST() is the flag of the database, in summer and winter from 1970 to 2022, without an exception', () => {
	const zones = Object.entries(FLAGS);
	expect(zones.length).toBeGreaterThan(100);
	const wrong = [];
	let compared = 0;
	let withOtherData = 0;
	for (const [timezone, { types, times }] of zones) {
		let minutes = 0;
		const changes = times.split(' ').map((entry) => {
			const [after, type] = entry.split(':');
			minutes += Number.parseInt(after, 36);
			return [minutes * 60000, ...types[type]];
		});
		// Days for which the engine has other data. isDST() also looks at the years around a day, up to the third January after its
		// year: near such a day it cannot be compared either.
		const otherData = [];
		const hasOtherData = (ms, [, offset]) => kk_date.getTimezoneOffset(timezone, new Date(ms)) !== offset * 60000;
		const check = (ms, current) => {
			const [, , isdst, rearguard = isdst] = current;
			if (otherData.some((other) => Math.abs(other - ms) < 4 * 366 * DAY)) {
				withOtherData++;
				return;
			}
			compared++;
			const actual = kk_date.isDST(timezone, new Date(ms)) ? 1 : 0;
			if (actual !== isdst && actual !== rearguard) {
				wrong.push(`${timezone} ${new Date(ms).toISOString()}: ${actual === 1}, database ${isdst} ${rearguard}`);
			}
		};
		// about every second week, at another time of the day each time
		const days = [];
		for (let ms = DAY / 2; ms < Date.UTC(2023, 0, 1); ms += 13 * DAY + 5 * HOUR) {
			days.push(ms);
		}
		for (let i = 0, next = 0; next < days.length; next++) {
			while (i + 1 < changes.length && changes[i + 1][0] <= days[next]) {
				i++;
			}
			if (hasOtherData(days[next], changes[i])) {
				otherData.push(days[next]);
			}
		}
		for (let j = 1; j < changes.length; j++) {
			for (const [ms, current] of [
				[changes[j][0] - 1000, changes[j - 1]],
				[changes[j][0], changes[j]],
			]) {
				if (hasOtherData(ms, current)) {
					otherData.push(ms);
				}
			}
		}
		let i = 0;
		for (const ms of days) {
			while (i + 1 < changes.length && changes[i + 1][0] <= ms) {
				i++;
			}
			check(ms, changes[i]);
		}
		// and to the second
		for (let j = 1; j < changes.length; j++) {
			const ms = changes[j][0];
			check(ms - 1000, changes[j - 1]);
			check(ms, changes[j]);
		}
	}
	expect(wrong).toEqual([]);
	expect(compared).toBeGreaterThan(170000);
	expect(withOtherData).toBeLessThan(0.02 * compared); // (Node.js 22.0.0 has the data of early 2024)
});

// The column STDOFF of the zone lines in the IANA database (version 2026f, form "rearguard"): in these summers the standard time began together with the
// daylight time, or the clocks were not one hour ahead, so that the offsets around them do not tell
describe('the standard time of a summer', () => {
	const DAY = 86400000;
	test.each([
		['America/Argentina/Buenos_Aires', '1999-10-04', '2000-03-02', -4],
		['America/Buenos_Aires', '1999-10-04', '2000-03-02', -4],
		['America/Argentina/Rio_Gallegos', '1999-10-04', '2000-03-02', -4],
		['America/Indiana/Marengo', '1974-01-07', '1974-10-26', -6],
		['America/Louisville', '1974-01-07', '1974-10-26', -6],
		['America/Kentucky/Louisville', '1974-01-07', '1974-10-26', -6],
		['America/Montevideo', '1923-10-02', '1924-03-31', -3.5],
		['America/Montevideo', '1942-12-15', '1943-03-13', -3],
		['Asia/Qyzylorda', '1991-04-01', '1991-09-28', 4],
		['Europe/Moscow', '1918-06-02', '1918-09-15', (2 * 3600 + 31 * 60 + 19) / 3600],
		['W-SU', '1919-06-02', '1919-06-30', (2 * 3600 + 31 * 60 + 19) / 3600],
		['Europe/Paris', '1944-08-27', '1944-10-06', 0],
		['Europe/Monaco', '1945-04-03', '1945-09-14', 0],
		['Europe/Samara', '1991-04-01', '1991-09-28', 2],
		['Pacific/Rarotonga', '1978-11-13', '1979-03-03', -10],
		// (summers next to them, as they are)
		['America/Argentina/Buenos_Aires', '2007-12-31', '2008-03-15', -3],
		['Asia/Tehran', '1977-04-01', '1977-10-19', 3.5],
		['Australia/Lord_Howe', '2024-10-07', '2025-04-05', 10.5],
		['Pacific/Rarotonga', '1990-11-01', '1991-03-01', -10],
	])('%s from %s to %s: %d hours', (timezone, from, to, hours) => {
		const wrong = [];
		for (let ms = Date.parse(from) + 12 * HOUR; ms <= Date.parse(to); ms += DAY) {
			const { isDST, offset, standardOffset, daylightOffset } = kk_date.getTimezoneInfo(timezone, new Date(ms));
			if (!isDST || Math.round(standardOffset) !== Math.round(hours * HOUR) || daylightOffset !== offset) {
				wrong.push([new Date(ms).toISOString().slice(0, 10), isDST, standardOffset / HOUR, daylightOffset / HOUR]);
			}
		}
		expect(wrong).toEqual([]);
	});

	test('is behind the daylight time in every timezone, from 1900 on', () => {
		const wrong = [];
		let count = 0;
		for (const timezone of Intl.supportedValuesOf('timeZone')) {
			for (let ms = Date.UTC(1900, 0, 15); ms < Date.UTC(2027, 0, 1); ms += 173 * DAY) {
				const { isDST, offset, standardOffset, daylightOffset } = kk_date.getTimezoneInfo(timezone, new Date(ms));
				count += isDST ? 1 : 0;
				const isRight = isDST ? daylightOffset === offset && standardOffset < offset : standardOffset === offset && daylightOffset >= offset;
				if (!isRight) {
					wrong.push([timezone, new Date(ms).toISOString().slice(0, 10), isDST, offset / HOUR, standardOffset / HOUR, daylightOffset / HOUR]);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(10000);
	});
});

describe('how isDST() finds out', () => {
	test('the exceptions of a timezone are read once, also when several are asked for in turn', () => {
		const ask = () =>
			['Europe/Moscow', 'America/Santiago', 'Europe/Istanbul', 'Asia/Tokyo'].map((timezone) => kk_date.isDST(timezone, at('2011-12-15')));
		expect(ask()).toEqual([false, true, false, false]); // (moment says true for Moscow)
		const split = jest.spyOn(String.prototype, 'split');
		try {
			for (let i = 0; i < 50; i++) {
				ask();
			}
			expect(split).toHaveBeenCalledTimes(0);
			kk_date.isDST('EUROPE/moscow', at('2011-12-15')); // (a spelling that is new: the counter works)
			expect(split.mock.calls.length).toBeGreaterThan(1);
		} finally {
			split.mockRestore();
		}
	});

	test('with a few questions to Intl, once for all dates of the year', () => {
		const calls = countIntlCalls();
		const asked = (timezone, day) => {
			timezone_cache.clear();
			calls.reset();
			kk_date.isDST(timezone, at(day));
			return calls.count();
		};
		try {
			kk_date.isDST('America/New_York', at('2024-07-15')); // (creates the formatters)
			kk_date.isDST('Europe/Istanbul', at('2024-07-15'));
			expect(asked('Europe/Istanbul', '2016-12-01')).toBeLessThan(40); // a change that stays: the longest way
			expect(asked('America/New_York', '2024-07-15')).toBeLessThan(16);
			// the other days of the summer only need their own offset (a day at the start and the end of 4 days)
			kk_date.isDST('America/New_York', at('2024-08-15'));
			calls.reset();
			for (let hour = 0; hour < 24; hour++) {
				kk_date.isDST('America/New_York', new Date(Date.UTC(2024, 7, 16, hour)));
			}
			expect(calls.count()).toBeLessThanOrEqual(2);
		} finally {
			calls.restore();
		}
	});

	test('from the date alone, whenever it is asked', () => {
		const days = [
			['Europe/Istanbul', '2016-07-15', true],
			['Europe/Istanbul', '2016-12-15', false],
			['America/New_York', '1944-01-15', true],
			['Asia/Almaty', '2024-02-15', false],
		];
		for (const now of ['1990-01-01', '2016-10-01', '2070-07-01']) {
			jest.useFakeTimers({ now: at(now) });
			for (const [timezone, day, expected] of days) {
				timezone_cache.clear();
				expect(`${now} ${day} ${kk_date.isDST(timezone, at(day))}`).toBe(`${now} ${day} ${expected}`);
			}
			jest.useRealTimers();
		}
	});

	test('also at the ends of the range of Date, where the clock of the timezone is outside of it', () => {
		const localMeanTime = -(4 * 3600 + 56 * 60 + 2) * 1000; // New York before 1883
		for (const [timezone, ms, standard, daylight] of [
			['Asia/Tokyo', 8.64e15, 9 * HOUR, 9 * HOUR],
			['America/New_York', -8.64e15, localMeanTime, localMeanTime],
		]) {
			expect(kk_date.getTimezoneInfo(timezone, new Date(ms))).toMatchObject({
				offset: standard,
				isDST: false,
				standardOffset: standard,
				daylightOffset: daylight,
			});
		}
	});

	test('the same for the timezone of the system, whose clocks Date knows', () => {
		// 20 January 2019: the clocks of Metlakatla went back, so that the day of the month matters
		const days = ['1944-01-15', '1974-01-15', '1974-07-15', '2019-01-15', '2019-01-25', '2019-07-25', '2024-01-15', '2024-07-15'];
		for (const [timezone, expected] of [
			['America/New_York', [true, true, true, false, false, true, false, true]],
			['America/Metlakatla', [true, true, true, false, false, true, false, true]],
		]) {
			const body = `return ${JSON.stringify(days)}.map((day) => kk_date.isDST('${timezone}', new Date(day + 'T12:00:00Z')));`;
			expect(runInZone(timezone, body)).toEqual(expected);
			expect(runInZone('UTC', body)).toEqual(expected);
		}
	});
});

// isDST() looks for a lower offset on the first days of January and July around a date. That it is July and no later month shows in Iqaluit alone:
// the IANA database has no clock there (the offset 0) before August 1942, and from then on the daylight time of the war (rule NT_YK).
test('the half years isDST() compares begin in January and July', () => {
	const noon = (day) => new Date(`${day}T12:00:00Z`);
	for (const day of ['1942-06-15', '1942-07-01', '1942-07-15', '1942-07-31']) {
		const date = moment.tz(noon(day), 'America/Iqaluit');
		expect([day, date.utcOffset(), date.isDST()]).toEqual([day, 0, false]);
		expect([day, kk_date.isDST('America/Iqaluit', noon(day))]).toEqual([day, false]);
	}
	expect(kk_date.getTimezoneInfo('America/Iqaluit', noon('1942-08-15'))).toMatchObject({
		isDST: true,
		offset: -4 * 3600000,
		standardOffset: -5 * 3600000,
	});
});

// From December to February the clocks went back by another hour, and the law called this the exception: the IANA database has its flag there
test('the winter of 1946/47 in Prague and Bratislava was no daylight saving time, but the summers were', () => {
	for (const timezone of ['Europe/Prague', 'Europe/Bratislava']) {
		for (const [day, isDST, hours] of [
			['1946-07-15', true, 2],
			['1946-11-15', false, 1],
			['1946-12-15', false, 0],
			['1947-02-15', false, 0],
			['1947-03-15', false, 1],
			['1947-07-15', true, 2],
			['1947-12-15', false, 1],
		]) {
			const instant = Date.parse(`${day}T12:00:00Z`);
			const { isDST: ofInfo, offset } = new kk_date(instant).getTimezoneInfo(timezone);
			expect([timezone, day, new kk_date(instant).isDST(timezone), ofInfo, offset / 3600000]).toEqual([timezone, day, isDST, isDST, hours]);
			expect([timezone, day, moment.tz(instant, timezone).utcOffset() / 60]).toEqual([timezone, day, hours]);
		}
	}
});

// Samoa moved across the date line in the middle of its daylight time: the clock went from 23:59 on 29 December 2011 to 00:00 on the 31st. (Noon
// in UTC on the 31st, the date of the row "2011-12-31" in daylight-saving-time.test.js, is already the year 2012 there, for which it was right)
test('the standard time of Samoa on the last day of 2011 is the one it has had since', () => {
	const offset = (text) => moment.tz(text, 'Pacific/Apia').utcOffset() * 60000;
	const [before, since] = [offset('2011-07-01'), offset('2012-07-01')];
	expect([before, since]).toEqual([-11 * HOUR, 13 * HOUR]);
	const actual = [];
	const expected = [];
	for (const [text, standard] of [
		['2011-12-29 23:59', before],
		['2011-12-31 00:00', since],
		['2011-12-31 23:59', since],
		['2012-01-01 00:00', since],
	]) {
		const info = kk_date.getTimezoneInfo('Pacific/Apia', moment.tz(text, 'Pacific/Apia').toDate());
		actual.push([text, info.isDST, info.offset, info.standardOffset, info.daylightOffset]);
		expected.push([text, true, offset(text), standard, standard + HOUR]);
	}
	expect(actual).toEqual(expected);
});

// The clocks stood one or two hours ahead for years, by order of an occupying power or by a law of their own. Expected is the flag of the
// IANA database (isdst of its compiled files), which is 0 on all of these days: it was another standard time.
// [day, offset in hours, all names of the places]
describe('a time that lasted for years in the war is no daylight saving time, under every name of the place', () => {
	test.each(
		[
			['1944-05-08', 9, 'Asia/Singapore Singapore Asia/Kuala_Lumpur Asia/Brunei Asia/Kuching Asia/Jakarta Asia/Pontianak'],
			['1944-05-08', 9, 'Asia/Makassar Asia/Ujung_Pandang Asia/Manila Asia/Rangoon Asia/Yangon Indian/Cocos'],
			['1943-12-10', 9, 'Asia/Hong_Kong Hongkong Asia/Macao Asia/Macau'],
			['1945-07-15', 9, 'Asia/Taipei ROC'],
			['1944-02-07', 8, 'Asia/Ho_Chi_Minh Asia/Saigon'],
			['1943-02-22', 6.5, 'Asia/Dhaka Asia/Dacca'],
			['1941-04-01', 3, 'Europe/Riga Europe/Tallinn Europe/Vilnius'],
			['1942-07-13', 2, 'Europe/Sofia'],
			['1946-04-25', 1, 'Europe/Prague Europe/Bratislava'],
			['1943-05-26', 1, 'Africa/Algiers'],
			['1941-12-31', -4, 'America/Santiago Chile/Continental America/Punta_Arenas'],
		].flatMap(([day, offset, names]) => names.split(' ').map((name) => [name, day, offset])),
	)('%s %s', (timezone, day, offset) => {
		const noon = `${day}T12:00:00Z`;
		expect([moment.tz(noon, timezone).utcOffset() / 60, moment.tz(noon, timezone).isDST()]).toEqual([offset, false]);
		expect(kk_date.getTimezoneInfo(timezone, noon)).toMatchObject({ offset: offset * 3600000, isDST: false, standardOffset: offset * 3600000 });
		expect(kk_date.isDST(timezone, noon)).toBe(false);
	});
});

// By the flag of the database it is one, but this engine knows no standard time for it: "EET" had the same offset in all years in Node.js 22.0.
// (isDST was true then, with the same standardOffset and daylightOffset)
test('a daylight time of the list is none for an engine that has no lower offset near it', () => {
	jest.doMock('../src/timezone/daylight-exceptions', () => ({ daylightException: () => true }));
	let own;
	jest.isolateModules(() => {
		own = require('../index');
	});
	jest.dontMock('../src/timezone/daylight-exceptions');
	const info = own.getTimezoneInfo('Asia/Dubai', at('2024-07-15'));
	expect(info).toMatchObject({ isDST: false, offset: 4 * HOUR, standardOffset: 4 * HOUR, daylightOffset: 4 * HOUR });
	expect(kk_date.getTimezoneInfo('Asia/Dubai', at('2024-07-15')).isDST).toBe(false);
});

// The other test of all timezones begins in 1970 and ends in 2022. The days are those of all periods before and behind it in which the clocks
// alone say something else (as 5.2.0 and moment did). The flag is isdst of the IANA database, version 2026f, compiled with zic.
describe('isDST() before 1970 and after 2022 is the flag of the IANA database', () => {
	test.each([
		[
			'daylight saving time',
			true,
			`America/Argentina/La_Rioja 1955-05-17, America/Argentina/La_Rioja 1963-12-24, America/Argentina/San_Juan 1955-05-17,
			America/Argentina/San_Juan 1963-12-24, America/Argentina/San_Luis 1955-05-17, America/Argentina/San_Luis 1963-12-24,
			America/Iqaluit 1944-03-01, America/Montevideo 1942-08-09, America/Punta_Arenas 1946-12-15, America/Santiago 1946-12-15,
			America/Scoresbysund 2024-07-14, Antarctica/McMurdo 1943-09-01, Europe/Istanbul 1963-05-31, Asia/Kuala_Lumpur 1934-07-02,
			Europe/Athens 1941-10-11, Europe/Chisinau 1941-11-19, Europe/Kiev 1941-12-21, Europe/Madrid 1939-02-05, Europe/Minsk 1941-11-09,
			Europe/Monaco 1945-01-04, Europe/Moscow 1919-03-17, Europe/Riga 1941-11-11, Europe/Simferopol 1942-01-11, Europe/Tallinn 1941-12-19,
			Pacific/Guam 1960-07-02, Pacific/Guam 1968-07-03, Pacific/Guam 1969-07-24`,
		],
		[
			'none',
			false,
			`Africa/Addis_Ababa 1928-10-03, Africa/Algiers 1940-07-30, America/Argentina/La_Rioja 1969-11-19, America/Argentina/San_Juan 1969-11-19,
			America/Argentina/San_Luis 1969-11-19, America/Asuncion 2024-11-24, America/Bahia_Banderas 1932-07-05, America/Chicago 1936-07-09,
			America/Chihuahua 1932-07-05, America/Ciudad_Juarez 1932-07-05, America/Edmonton 2026-11-05, America/Indianapolis 1955-11-17,
			America/Godthab 2023-07-17, America/Hermosillo 1932-07-05, America/Indiana/Knox 1962-08-31, America/Indiana/Marengo 1961-07-17,
			America/Indiana/Petersburg 1965-08-29, America/Indiana/Tell_City 1964-07-30, America/Indiana/Tell_City 1969-10-30,
			America/Indiana/Vincennes 1964-07-30, America/Indiana/Winamac 1961-07-17, America/Inuvik 2026-11-05, America/Louisville 1961-09-14,
			America/Mexico_City 1932-07-05, America/Monterrey 1932-07-05, America/Ojinaga 1932-07-05, America/Punta_Arenas 1918-11-06,
			America/Punta_Arenas 1942-04-03, America/Winnipeg 2026-11-05, America/Regina 1960-07-28, America/Santiago 1918-11-06,
			America/Santiago 1942-04-03, America/St_Johns 1935-04-18, America/St_Johns 1935-11-01, America/Vancouver 2026-11-05,
			America/Whitehorse 1966-07-04, Antarctica/Casey 2023-02-03, Antarctica/Palmer 1969-11-19, Asia/Brunei 1942-07-26, Asia/Dhaka 1942-03-24,
			Asia/Saigon 1945-06-08, Asia/Hong_Kong 1941-12-29, Asia/Jakarta 1948-06-10, Asia/Kuala_Lumpur 1942-07-26, Asia/Macau 1941-12-27,
			Asia/Makassar 1942-07-22, Asia/Pontianak 1948-05-29, Asia/Rangoon 1942-10-31, Asia/Seoul 1961-09-02, Atlantic/Azores 1966-10-06,
			Atlantic/Madeira 1966-10-06, Europe/Athens 1944-07-07, Europe/Dublin 1968-10-31, Europe/Bratislava 1947-03-22,
			Europe/Bratislava 1947-11-06, Europe/Gibraltar 1957-07-15, Europe/Kaliningrad 1945-04-19, Europe/Kaliningrad 1946-07-23,
			Europe/Lisbon 1966-10-06, Europe/Madrid 1940-06-30, Europe/Riga 1940-10-19, Europe/Sofia 1945-07-06, Europe/Tallinn 1940-09-08,
			Europe/Vilnius 1940-09-21, Europe/Warsaw 1918-09-20`,
		],
	])('%s', (_, isDaylight, rows) => {
		const days = rows.split(/,\s+/).map((row) => row.split(' '));
		expect(days.length).toBeGreaterThan(25);
		const flags = days.map(([timezone, day]) => {
			const date = new Date(`${day}T12:00:00Z`);
			return `${timezone} ${day}: ${kk_date.isDST(timezone, date)} ${kk_date.getTimezoneInfo(timezone, date).isDST}`;
		});
		expect(flags).toEqual(days.map((row) => `${row.join(' ')}: ${isDaylight} ${isDaylight}`));
	});
});
