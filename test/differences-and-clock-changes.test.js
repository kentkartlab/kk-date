const { describe, test, expect, beforeAll, afterAll } = require('@jest/globals');
const { DateTime } = require('luxon');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { implementations } = require('./helpers/temporal');

// A month is over when add(1, 'months') is reached, and not before. In Nuuk, the last hour of 27 March 2027 is skipped: a month that began on
// 27 February at 23:30 ends on 28 March at 00:30, and at 00:15 diff() said that it was over. What is expected is calculated by Temporal, which
// counts backward from the later date. (At the end of a shorter month, diff() counts a month backward as well when it is one forward, like
// Luxon. Days and weeks are the difference of the two clocks, like in moment: see calendar-semantics.test.js.)

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const Temporal = implementations.at(-1)[1];
const UNITS = { months: ['months', 1], quarters: ['months', 3], years: ['years', 1] };

beforeAll(() => kk_date.config({ timezone: 'UTC', locale: 'en' }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' }));

const at = (ms, timezone) => new kk_date(new Date(ms)).tz(timezone);
const inTemporal = (ms, timezone) => Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(timezone);
/** The whole units between two instants, the second one later: [there, back] */
function wholeUnits(from, to, unit, timezone) {
	const [largestUnit, size] = UNITS[unit];
	const count = (a, b) => Math.trunc(inTemporal(a, timezone).until(inTemporal(b, timezone), { largestUnit })[largestUnit] / size);
	const there = count(from, to);
	return [there, Math.min(count(to, from), 0 - there) + 0];
}
/** What diff() says in both directions, and the whole part of its decimal numbers: [there, back, decimal there, decimal back] */
function differences(from, to, unit, timezone) {
	const [a, b] = [at(from, timezone), at(to, timezone)];
	return [a.diff(b, unit), b.diff(a, unit), Math.trunc(a.diff(b, unit, true)), Math.trunc(b.diff(a, unit, true))].map((value) => value + 0);
}

describe('the end of a month, a quarter or a year in an hour the clocks skip', () => {
	// [timezone, start, unit, how many, the end as add() gives it]
	test.each([
		['America/Nuuk', '2027-02-27 23:30', 'months', 1, '2027-03-28 00:30'],
		['America/Nuuk', '2023-12-30 23:30', 'quarters', 1, '2024-03-31 00:30'],
		['America/Nuuk', '2023-03-30 23:30', 'years', 1, '2024-03-31 00:30'],
		['America/Nuuk', '2022-03-30 23:59', 'years', 2, '2024-03-31 00:59'],
		['America/Scoresbysund', '2027-02-27 23:30', 'months', 1, '2027-03-28 00:30'],
		['Asia/Pyongyang', '2018-04-04 23:45', 'months', 1, '2018-05-05 00:15'],
		['Asia/Dhaka', '2009-05-19 23:10', 'months', 1, '2009-06-20 00:10'],
		['America/New_York', '2026-02-08 02:30', 'months', 1, '2026-03-08 03:30'],
		['Pacific/Apia', '2011-11-30 10:00', 'months', 1, '2011-12-31 10:00'],
	])('%s: %s, %s × %i ends at %s', (timezone, start, unit, count, end) => {
		const from = moment.tz(start, timezone).valueOf();
		const due = moment.tz(end, timezone).valueOf();
		expect(at(from, timezone).add(count, unit).getTime()).toBe(due);
		for (const [ms, whole] of [
			[due - 1, count - 1],
			[due, count],
			[due + 1, count],
		]) {
			const [there, back] = wholeUnits(from, ms, unit, timezone);
			expect([ms - due, there]).toEqual([ms - due, whole]);
			expect([ms - due, ...differences(from, ms, unit, timezone)]).toEqual([ms - due, whole, back, whole, back]);
		}
		// (and the decimal number grows up to there. Behind it, moment counts the hour that was skipped as well)
		const exact = [due - 1800000, due - 60000, due - 1, due].map((ms) => at(from, timezone).diff(new Date(ms), unit, true));
		expect(exact).toEqual([...exact].sort((a, b) => a - b));
		expect([exact[0] > count - 1, exact[2] < count]).toEqual([true, true]);
		const ofMoment = moment.tz(due, timezone).diff(moment.tz(from, timezone), unit, true);
		expect([exact[3] >= count, exact[3] <= ofMoment + 1e-9, ofMoment < count + 0.05]).toEqual([true, true, true]);
	});

	// 30 December 2011 was skipped in Samoa and Tokelau
	test('a day that is skipped', () => {
		for (const timezone of ['Pacific/Apia', 'Pacific/Fakaofo']) {
			for (const [start, unit] of [
				['2011-11-30 10:00', 'months'],
				['2011-11-29 23:59', 'months'],
				['2011-09-30 10:00', 'quarters'],
				['2010-12-30 10:00', 'years'],
				['2010-12-31 10:00', 'years'],
			]) {
				const from = moment.tz(start, timezone).valueOf();
				for (const end of [
					'2011-12-29 23:59',
					'2011-12-31 00:00',
					'2011-12-31 09:59',
					'2011-12-31 10:00',
					'2011-12-31 12:00',
					'2012-01-01 09:59',
					'2012-01-01 10:00',
				]) {
					const to = moment.tz(end, timezone).valueOf();
					const whole = wholeUnits(from, to, unit, timezone);
					expect([timezone, start, end, unit, ...differences(from, to, unit, timezone)]).toEqual([timezone, start, end, unit, ...whole, ...whole]);
				}
			}
		}
	});

	// Kiribati skipped 31 December 1994 in Kiritimati: five years after 31 December 1989, 16:00, is 1 January 1995, 16:00. But 1 January 1995, 00:00, and
	// five years less is 1 January 1990, 00:00, which is behind it
	test('a last day of the month that is skipped, counted backward', () => {
		const zone = 'Pacific/Kiritimati';
		const [from, to] = ['1989-12-31 16:00', '1995-01-01 00:00'].map((clock) => moment.tz(clock, zone).valueOf());
		expect([at(from, zone).add(5, 'years'), at(to, zone).add(-5, 'years')].map((date) => date.format('YYYY-MM-DD HH:mm'))).toEqual([
			'1995-01-01 16:00',
			'1990-01-01 00:00',
		]);
		for (const [unit, whole] of [
			['years', [4, -5]],
			['quarters', [19, -20]],
			['months', [59, -60]],
		]) {
			expect(wholeUnits(from, to, unit, zone)).toEqual(whole);
			expect([unit, ...differences(from, to, unit, zone)]).toEqual([unit, ...whole, ...whole]);
		}
	});

	// (Temporal says 0 months from 31 January to 29 February, where add() gives this day. Luxon counts as add() does)
	test('the last day of a shorter month is a month after a later day of the one before', () => {
		const [from, due] = ['2024-01-31 23:30', '2024-02-29 23:30'].map((clock) => moment.tz(clock, 'Europe/Istanbul').valueOf());
		const luxon = (ms) => DateTime.fromMillis(ms, { zone: 'Europe/Istanbul' });
		for (const ms of [due - 1, due, due + 1]) {
			const whole = Math.trunc(luxon(ms).diff(luxon(from), 'months').months);
			expect(whole).toBe(ms < due ? 0 : 1);
			expect(differences(from, ms, 'months', 'Europe/Istanbul')).toEqual([whole, 0 - whole, whole, 0 - whole]);
		}
	});
});

// Every change of the clocks: dates that begin some units before it, at a time next to the one that is skipped or repeated, and that end next to it
describe('around every change of the clocks from 2015 to 2030', () => {
	const FROM = Date.UTC(2015, 0, 1);
	const TO = Date.UTC(2031, 0, 1);
	// (each list of changes once: many timezones are another name of one, or have the same clocks)
	const ZONES = [
		...new Map(
			moment.tz.names().flatMap((name) => {
				const { untils, offsets } = moment.tz.zone(name);
				const changes = untils.flatMap((until, i) =>
					until > FROM && until < TO && offsets[i] !== offsets[i + 1] ? [`${until} ${offsets[i + 1] - offsets[i]}`] : [],
				);
				return changes.length === 0 || !isKnown(name) ? [] : [[changes.join(), name]];
			}),
		).values(),
	];
	function isKnown(timeZone) {
		try {
			return new Intl.DateTimeFormat('en', { timeZone }) !== null;
		} catch {
			return false;
		}
	}

	/** [timezone, start, end, unit] for a change: the end is next to what add() gives, and next to the change */
	function* pairsAround(change, skipped, timezone) {
		const wall = change + moment.tz(change - 1, timezone).utcOffset() * 60000;
		const shift = Math.abs(skipped);
		for (const part of [0, 0.5, 1]) {
			const target = moment.utc(wall + (skipped > 0 ? 1 : -1) * part * shift - (part === 1 && skipped > 0 ? 1 : 0));
			for (const [unit, count] of [
				['months', 1],
				['quarters', 1],
				['years', 1],
			]) {
				const clock = target.clone().subtract(count, unit);
				const start = moment.tz(clock.format('YYYY-MM-DD HH:mm:ss.SSS'), timezone);
				if (clock.date() !== target.date()) {
					continue; // (a shorter month)
				}
				const from = start.valueOf();
				const due = at(from, timezone).add(count, unit).getTime();
				for (const ms of [due - 1, due, due + shift / 2, change - 1, change, change + shift / 2]) {
					if (ms > from) {
						yield [from, ms, unit];
					}
				}
			}
		}
	}

	test('the whole number is that of Temporal in both directions, and that of the decimal number', () => {
		const wrong = [];
		let count = 0;
		for (const timezone of ZONES) {
			const { untils, offsets } = moment.tz.zone(timezone);
			untils.forEach((change, i) => {
				if (!(change > FROM && change < TO) || offsets[i] === offsets[i + 1] || (i % 4 !== 0 && ZONES.length > 40 && i % 4 !== 1)) {
					return;
				}
				for (const [from, to, unit] of pairsAround(change, (offsets[i] - offsets[i + 1]) * 60000, timezone)) {
					count++;
					const whole = wholeUnits(from, to, unit, timezone);
					const found = differences(from, to, unit, timezone);
					if (found.join() !== [...whole, ...whole].join()) {
						wrong.push(`${inTemporal(from, timezone)} ${inTemporal(to, timezone)} ${unit}: ${found}, not ${whole}`);
					}
				}
			});
		}
		expect(wrong.slice(0, 10)).toEqual([]);
		expect(count).toBeGreaterThan(20000);
	});
});
