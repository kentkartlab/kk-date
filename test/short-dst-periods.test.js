const { describe, test, expect } = require('@jest/globals');
const moment = require('moment-timezone');
const { DateTime } = require('luxon');
const { runInZone } = require('./helpers/run-in-zone');
const { zonesWithShortPeriods } = require('../constants');
const { zonesFirefoxMisses } = require('../src/timezone/system');

// V8 (Node.js 24 and later, Chrome 136) assumes that the offset of a timezone does not change twice in 19 days. Once it
// has been asked for dates on both sides of a shorter period, its local time is wrong inside of it: an hour in Recife
// in October 2000. In such timezones kk-date does not use the local time of Date.
const DAY = 86400000;

function shortPeriods(zone) {
	const { untils, offsets } = moment.tz.zone(zone);
	const periods = [];
	for (let i = 1; i < untils.length; i++) {
		if (untils[i] >= Date.UTC(1900, 0) && untils[i] < Date.UTC(2100, 0) && untils[i] - untils[i - 1] < 19 * DAY) {
			if (offsets[i] !== offsets[i - 1] || offsets[i] !== offsets[i + 1]) {
				periods.push([untils[i - 1], untils[i]]);
			}
		}
	}
	return periods;
}

test('the list has every timezone with such a period', () => {
	const zones = moment.tz.names().filter((zone) => shortPeriods(zone).length > 0);
	expect([...zonesWithShortPeriods].sort()).toEqual(zones.sort());
	expect(zones).toContain('America/Recife');
});

// The Date of Firefox misses a longer one, of up to 30 days, when the clocks go back to where they were: Fiji had summer time from 20
// December 2020 to 17 January 2021. (Seen in the shell of its engine, version 162.)
test('the list for Firefox has every timezone with a change that is taken back within 30 days', () => {
	const isTakenBack = (zone) => {
		const { untils, offsets } = moment.tz.zone(zone);
		return untils.some(
			(until, i) =>
				i > 0 && until >= Date.UTC(1900, 0) && until < Date.UTC(2100, 0) && until - untils[i - 1] < 30 * DAY && offsets[i - 1] === offsets[i + 1],
		);
	};
	const zones = moment.tz.names().filter((zone) => isTakenBack(zone) && !zonesWithShortPeriods.has(zone));
	expect([...zonesFirefoxMisses].sort()).toEqual(zones.sort());
	expect(zones).toContain('Pacific/Fiji');
	expect(zones).not.toContain('Europe/London');
});

// Whether the engine has the error depends on its version, and one day it will be corrected. So that the tests can fail in every
// engine, Date gets it here: between two such changes its local fields are those of the offset next to them.
const WITH_THE_ERROR = `
	for (const field of ['FullYear', 'Month', 'Date', 'Day', 'Hours', 'Minutes', 'Seconds', 'TimezoneOffset']) {
		const original = Date.prototype['get' + field];
		Date.prototype['get' + field] = function () {
			const ms = this.getTime();
			const period = PERIODS.find(([from, to]) => ms >= from && ms < to);
			if (period === undefined) {
				return original.call(this);
			}
			const offset = period[2];
			return field === 'TimezoneOffset' ? -offset : new Date(ms + offset * 60000)['getUTC' + field]();
		};
	}`;

describe('texts and calculations in the timezone of the system', () => {
	test.each([...zonesWithShortPeriods])('%s', (zone) => {
		const periods = shortPeriods(zone);
		const rows = periods.flatMap(([from, to]) =>
			[from - DAY, from + DAY / 2, (from + to) / 2, to - DAY / 2, to + DAY].map((at) => {
				const local = moment
					.tz(Math.floor(at / 60000) * 60000, zone)
					.hour(12)
					.minute(30);
				return [local.format('YYYY-MM-DD HH:mm'), local.valueOf()];
			}),
		);
		// the periods, with a wrong offset in minutes: the one before them, or behind them when it only differs from that
		const wrongOffsets = periods.map(([from, to]) => {
			const [before, inside, behind] = [from - 1, from, to].map((ms) => moment.tz(ms, zone).utcOffset());
			return [from, to, before === inside ? behind : before];
		});
		const { read, hours } = runInZone(
			zone,
			`const periods = ${JSON.stringify(periods)};
			const nextToThem = () => { for (const [from, to] of periods) { new Date(from - ${DAY}).getHours(); new Date(to + ${DAY}).getHours(); } };
			const read = ${JSON.stringify(rows)}.map(([text, ms]) => {
				nextToThem();
				return [
					new kk_date(text).getTime(),
					new kk_date(text).format('YYYY-MM-DD HH:mm Z'),
					new kk_date(new Date(ms)).format('YYYY-MM-DD HH:mm Z'),
					new kk_date(new kk_date(ms)).format('YYYY-MM-DD HH:mm Z'),
					new kk_date(ms).add(3, 'days').getTime(),
					new kk_date(ms).add(-1, 'months').getTime(),
					new kk_date(ms).startOf('days').getTime(),
					new kk_date(ms).set('hours', 5).getTime(),
				];
			});
			return { read, hours: PERIODS.map(([from, to]) => new Date((from + to) / 2).getHours()) };`,
			undefined,
			`const PERIODS = ${JSON.stringify(wrongOffsets)}; ${WITH_THE_ERROR}`,
		);
		expect(read).toEqual(
			rows.map(([, ms]) => {
				const date = DateTime.fromMillis(ms, { zone });
				const shown = moment.tz(ms, zone).format('YYYY-MM-DD HH:mm Z');
				return [
					ms,
					shown,
					shown,
					shown,
					date.plus({ days: 3 }).toMillis(),
					date.minus({ months: 1 }).toMillis(),
					date.startOf('day').toMillis(),
					date.set({ hour: 5 }).toMillis(),
				];
			}),
		);
		expect(rows.length).toBeGreaterThan(4);
		// (Date really is wrong there)
		expect(hours.every((hour, i) => hour !== moment.tz((periods[i][0] + periods[i][1]) / 2, zone).hour())).toBe(true);
	});
});
