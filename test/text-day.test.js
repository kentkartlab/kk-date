const { describe, test, expect } = require('@jest/globals');
const moment = require('moment-timezone');
const { runInZone } = require('./helpers/run-in-zone');
const { zonesWithShortPeriods } = require('../constants');

const iso = (ms) => new Date(ms).toISOString();

describe('the day of a text with a month name and a time', () => {
	// It must not go through a Date of the system: that one skips days, and V8 can be a day off
	const spelled = (day) => [
		[moment.utc(day).format('D MMMM YYYY [14:30]'), 'YYYY-MM-DD [14:30]'],
		[moment.utc(day).format('dddd, DD MMMM YYYY [14:30:15]'), 'YYYY-MM-DD [14:30]'],
		[`${moment.utc(day).locale('tr').format('D MMMM YYYY')} 02:30 PM`, 'YYYY-MM-DD [14:30]'],
		[`${moment.utc(day).locale('tr').format('D MMMM YYYY')} 14:30 GMT`, 'YYYY-MM-DD [14:30]'],
	];

	test.each([
		['Pacific/Apia', '2011-12-30'],
		['Pacific/Fakaofo', '2011-12-30'],
		['Pacific/Enderbury', '1994-12-31'],
		['Pacific/Kiritimati', '1994-12-31'],
		['Pacific/Kwajalein', '1993-08-21'],
		['Asia/Manila', '1844-12-31'],
	])('%s never had %s, other timezones did', (zone, day) => {
		const rows = spelled(day);
		const expected = rows.map(([, format]) => moment.utc(day).format(format));
		const texts = JSON.stringify(rows.map(([text]) => text));
		const read = (options) => `${texts}.map((text) => new kk_date(text, ${options}).format('YYYY-MM-DD HH:mm'))`;
		expect(
			runInZone(
				zone,
				`const own = [${read("{ timezone: 'UTC' }")}, ${read("{ timezone: 'UTC', strict: true }")}];
				kk_date.setTimezone('UTC');
				return [...own, ${read('{}')}, ${read('{ strict: true }')}];`,
			),
		).toEqual([expected, expected, expected, expected]);
	});

	test.each([...zonesWithShortPeriods])('%s: the days around its short periods, after dates before and behind them', (zone) => {
		const { untils, offsets } = moment.tz.zone(zone);
		const days = [];
		for (let i = 1; i < untils.length - 1; i++) {
			if (
				untils[i] >= Date.UTC(1900, 0) &&
				untils[i] - untils[i - 1] < 19 * 86400000 &&
				(offsets[i] !== offsets[i - 1] || offsets[i] !== offsets[i + 1])
			) {
				for (let day = Math.floor(untils[i - 1] / 86400000) - 2; day <= untils[i] / 86400000 + 2; day++) {
					days.push(day * 86400000);
				}
			}
		}
		expect(days.length).toBeGreaterThan(5);
		const texts = days.map((day) => moment.utc(day).format('D MMMM YYYY [14:30]'));
		// (14:30 exists on each of these days)
		const expected = days.map((day) => iso(moment.tz(moment.utc(day).format('YYYY-MM-DD [14:30]'), zone)));
		const [forwards, backwards] = runInZone(
			zone,
			`const texts = ${JSON.stringify(texts)};
			const around = (text) => { const day = Date.parse(text.slice(0, -6) + ' 00:00 UTC'); new Date(day - 20 * 864e5).getHours(); new Date(day + 20 * 864e5).getHours(); };
			const read = (list) => list.map((text) => { around(text); return new kk_date(text).toISOString(); });
			return [read(texts), read([...texts].reverse()).reverse()];`,
		);
		expect(forwards).toEqual(expected);
		expect(backwards).toEqual(expected);
	});
});
