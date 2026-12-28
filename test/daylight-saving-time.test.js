const { describe, test, expect, afterEach } = require('@jest/globals');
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

/**
 * Where isDST() is not the flag of the database, and cannot be: the offsets are the same as in cases where it is the other way
 * round. Periods of days (at noon UTC), 1970-2022, in the timezones of the fixture. Everywhere else, also where there
 * is no daylight saving time at all, it has to be the flag.
 */
const DEVIATIONS = {
	// The clocks went forward as every year and stayed there. When this became the standard time cannot be seen: true up to a
	// week after the date on which the daylight saving time of the year before had ended
	'Africa/Algiers': '1977-10-21/1977-12-31 1981-05-01/1981-11-05',
	'Africa/Tripoli': '1990-05-04/1990-10-06 1997-10-04/1997-10-05 2013-10-25/2013-11-15',
	'America/Anchorage': '1983-10-30/1983-11-05',
	'America/Ciudad_Juarez': '1998-04-05/1998-10-24 2022-10-30/2022-11-29',
	'America/Dawson_Creek': '1972-08-30/1972-11-04',
	'America/Fort_Nelson': '2015-03-08/2015-11-07',
	'America/Grand_Turk': '2015-03-08/2015-11-07 2018-03-11/2018-11-03',
	'America/Ojinaga': '1998-04-05/1998-10-24 2022-10-30/2022-11-12',
	'America/Scoresbysund': '1981-09-27/1981-10-03',
	'America/Whitehorse': '2020-11-01/2020-11-07',
	'Asia/Damascus': '2022-10-28/2022-11-03',
	'Asia/Famagusta': '2016-09-08/2016-12-31',
	'Asia/Tehran': '1977-10-21/1977-12-31',
	'Europe/Istanbul': '1978-06-29/1978-10-21 2016-09-07/2016-11-12',
	'Europe/Simferopol': '1994-09-25/1994-10-01 1997-03-30/1997-10-25 2014-03-30/2014-11-01',
	// The same in the south, where it is true until the end of the year
	'Africa/Windhoek': '1994-01-01/1994-03-20 2017-10-24/2017-12-31',
	'America/Argentina/San_Juan': '1999-10-03/2000-03-02 2004-01-01/2004-05-30 2004-07-25/2004-12-31',
	'America/Asuncion': '1972-10-01/1972-12-31 1974-01-01/1974-03-31',
	'Atlantic/Stanley': '1985-09-15/1985-12-31 2010-09-05/2010-12-31',
	// Daylight saving time for more than a year: not true in the second one
	'America/Havana': '2005-01-01/2006-10-28',
	'America/Punta_Arenas': '2015-01-01/2015-12-31 2016-12-04/2016-12-31',
	'America/Santiago': '2015-01-01/2015-12-31',
	'Antarctica/Macquarie': '2010-01-01/2010-12-31',
	'Antarctica/Palmer': '1982-01-01/1982-04-30 2015-01-01/2015-12-31 2016-12-04/2016-12-31',
	'Asia/Amman': '2013-01-01/2013-12-19 2022-10-28/2022-11-03',
	'Asia/Tbilisi': '1991-03-31/1991-09-28 1994-09-25/1994-10-01 1997-01-01/1997-10-25 2004-06-27/2004-10-30 2005-03-27/2005-11-05',
	'Pacific/Easter': '1982-01-01/1982-03-13 2015-01-01/2015-12-31',
	// Another standard time for a year or so
	'Africa/Casablanca': '1984-03-16/1984-12-31',
	'America/Cancun': '1981-12-26/1981-12-31 1983-01-01/1983-01-03 1997-10-26/1997-12-31 1998-08-02/1998-10-24 2015-02-01/2015-10-31',
	'America/Managua': '1973-05-01/1973-12-31 1975-01-01/1975-02-15',
	// The standard time changed together with the daylight saving time, so that the clocks did not
	'America/Argentina/Buenos_Aires': '1999-10-03/2000-03-02',
	'America/Indiana/Vincennes': '2006-04-02/2006-10-28',
	'America/Kentucky/Louisville': '1974-01-06/1974-10-26',
	'America/Resolute': '2000-10-29/2000-12-31 2001-04-01/2001-10-27 2006-10-29/2006-12-31 2007-03-11/2007-11-03',
	'Atlantic/Azores': '1992-12-27/1992-12-31 1993-06-17/1993-09-25',
	'Europe/Kyiv': '1990-07-01/1991-09-28',
	'Europe/Lisbon': '1992-09-27/1992-10-03 1996-03-31/1996-10-26',
	'Europe/Vilnius': '1989-03-26/1989-09-23 1998-03-29/1998-10-24',
	// Both: the Soviet Union in 1991, and Russia, whose winter time was given up in 1992 for ten weeks and in 2011 for three years
	'Asia/Almaty': '1991-03-31/1991-09-28 1992-02-01/1992-02-18 1992-03-01/1992-03-18 1992-10-01/1992-10-03',
	'Asia/Kamchatka':
		'1991-03-31/1991-09-28 1992-01-31/1992-02-18 1992-02-29/1992-03-18 1992-09-30/1992-10-03 2010-03-28/2010-10-30 2011-03-27/2011-11-05',
	'Asia/Novosibirsk':
		'1991-03-31/1991-09-28 1992-02-01/1992-02-18 1992-03-01/1992-03-18 1992-10-01/1992-10-18 1992-11-01/1992-11-18 1992-12-01/1992-12-18 1993-05-23/1993-09-25 2011-03-27/2011-11-05',
	'Asia/Qostanay':
		'1981-10-01/1981-12-31 1982-04-01/1982-09-30 1991-03-31/1991-09-28 1992-02-01/1992-02-18 1992-03-01/1992-03-18 1992-10-01/1992-10-03',
	'Asia/Tomsk': '1991-03-31/1991-09-28 1992-02-01/1992-02-18 1992-03-01/1992-03-18 1992-10-01/1992-10-03 2002-05-01/2002-10-26 2011-03-27/2011-11-05',
	'Asia/Vladivostok': '1991-03-31/1991-09-28 1992-02-01/1992-02-18 1992-03-01/1992-03-18 1992-10-01/1992-10-03 2011-03-27/2011-11-05',
	'Asia/Yekaterinburg': '1991-03-31/1991-09-28 1992-02-01/1992-02-18 1992-03-01/1992-03-18 1992-10-01/1992-10-03 2011-03-27/2011-11-05',
	'Europe/Kaliningrad': '1989-03-26/1989-09-23 2011-03-27/2011-11-05',
	'Europe/Minsk': '1991-03-31/1991-09-28 2011-03-27/2011-11-05',
	'Europe/Moscow': '1991-03-31/1991-09-28 1992-02-01/1992-02-18 1992-03-01/1992-03-18 1992-10-01/1992-10-03 2011-03-27/2011-11-05',
	'Europe/Samara': '1989-03-26/1989-09-23 1991-03-31/1991-09-28 2010-03-28/2010-10-30 2011-03-27/2011-11-05',
	// The clocks went forward in January, on a day moment does not look at: only true on the days of the month before that one
	'America/Costa_Rica':
		'1991-01-19/1991-01-31 1991-02-19/1991-02-28 1991-03-19/1991-03-31 1991-04-19/1991-04-30 1991-05-19/1991-05-31 1991-06-19/1991-06-30',
	// The clocks went back for eight weeks only, in March and April
	'America/Montevideo': '1979-01-01/1979-03-03 1979-04-29/1979-12-31',
};

test('isDST() is the flag of the database, in summer and winter from 1970 to 2022, but for the listed periods', () => {
	const zones = Object.entries(FLAGS);
	expect(zones.length).toBeGreaterThan(100);
	expect(zones.map(([timezone]) => timezone)).toEqual(expect.arrayContaining(Object.keys(DEVIATIONS)));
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
		const deviations = (DEVIATIONS[timezone] ?? '')
			.split(' ')
			.flatMap((period) => (period === '' ? [] : [period.split('/').map((day) => at(day).getTime())]));
		// Days for which the engine has other data. isDST() also looks at the years around a day, up to the third January after its
		// year: near such a day it cannot be compared either.
		const otherData = [];
		const hasOtherData = (ms, [, offset]) => kk_date.getTimezoneOffset(timezone, new Date(ms)) !== offset * 60000;
		const check = (ms, current, isDeviation) => {
			const [, , isdst, rearguard = isdst] = current;
			if (otherData.some((other) => Math.abs(other - ms) < 4 * 366 * DAY)) {
				withOtherData++;
				return;
			}
			compared++;
			const actual = kk_date.isDST(timezone, new Date(ms)) ? 1 : 0;
			if ((actual !== isdst && actual !== rearguard) !== isDeviation) {
				wrong.push(
					`${timezone} ${new Date(ms).toISOString()}: ${actual === 1}, database ${isdst} ${rearguard}${isDeviation ? ', listed as different' : ''}`,
				);
			}
		};
		// about every second week, and on the days on which a listed period begins and ends, before it and after it
		const days = deviations.flatMap(([from, to]) => [from - DAY, from, to, to + DAY]);
		for (let ms = DAY / 2; ms < Date.UTC(2023, 0, 1); ms += 13 * DAY) {
			days.push(ms);
		}
		days.sort((a, b) => a - b);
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
			const isDeviation = deviations.some(([from, to]) => ms >= from && ms <= to);
			check(ms, changes[i], isDeviation);
		}
		// and to the second, away from these
		for (let j = 1; j < changes.length; j++) {
			const ms = changes[j][0];
			if (!deviations.some(([from, to]) => ms > from - DAY && ms < to + DAY)) {
				check(ms - 1000, changes[j - 1], false);
				check(ms, changes[j], false);
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(compared).toBeGreaterThan(170000);
	expect(withOtherData).toBeLessThan(0.02 * compared); // (Node.js 22.0.0 has the data of early 2024)
});

describe('how isDST() finds out', () => {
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
