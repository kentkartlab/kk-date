const { describe, test, expect } = require('@jest/globals');
const moment = require('moment-timezone');
const { DateTime } = require('luxon');
const { runInZone } = require('./helpers/run-in-zone');

// Seen on a device (React Native 0.88, Android 14, timezone Europe/Istanbul): the Date of Hermes applies the
// present standard offset of the system timezone to every date. Istanbul is at +03:00 since September 2016, and was
// at +02:00 in winter before, so all these dates were an hour off. This Date does the same.
const HERMES = `
	globalThis.HermesInternal = {};
	const Original = Date;
	const OFFSET = 3 * 3600000;
	const shifted = (date) => new Original(date.getTime() + OFFSET);
	globalThis.Date = class Date extends Original {
		constructor(...args) {
			if (args.length < 2) {
				super(...args);
			} else {
				super(Original.UTC(...args) - OFFSET);
			}
		}
		getTimezoneOffset() {
			return -180;
		}
	};
	for (const field of ['FullYear', 'Month', 'Date', 'Day', 'Hours', 'Minutes', 'Seconds', 'Milliseconds']) {
		Date.prototype['get' + field] = function () {
			return shifted(this)['getUTC' + field]();
		};
		if (field !== 'Day') {
			Date.prototype['set' + field] = function (...args) {
				const local = shifted(this);
				local['setUTC' + field](...args);
				return this.setTime(local.getTime() - OFFSET);
			};
		}
	}`;
const onHermes = (body, before = HERMES) => runInZone('Europe/Istanbul', body, Date.UTC(2026, 11, 22, 12), before);

const ZONE = 'Europe/Istanbul';
// winter and summer, before and after 2016, and around changes of the clocks
const WALL_CLOCKS = [
	'1997-11-05 12:36:48',
	'1990-08-29 21:27:12',
	'2005-10-30 03:30:00',
	'2005-10-30 04:30:00',
	'2012-03-25 03:30:00',
	'2015-12-31 23:59:59',
	'2016-09-07 00:30:00',
	'2016-12-01 00:00:00',
	'2024-08-23 10:30:00',
];

test('the replaced Date is wrong like that of Hermes', () => {
	expect(onHermes("return [new Date(1997, 10, 5, 12).toISOString(), new Date('1997-11-05T10:00:00Z').getHours()];")).toEqual([
		'1997-11-05T09:00:00.000Z',
		13,
	]);
	expect(moment.tz('1997-11-05 12:00', ZONE).toISOString()).toBe('1997-11-05T10:00:00.000Z');
});

describe('in the timezone of the system, which is the global one', () => {
	test('texts, their display, and timestamps', () => {
		const read = onHermes(`return ${JSON.stringify(WALL_CLOCKS)}.map((text) => {
			const date = new kk_date(text);
			return [text, date.getTime(), date.format('YYYY-MM-DD HH:mm:ss Z'), new kk_date(date.getTime()).format('YYYY-MM-DD HH:mm:ss Z'), date.get('hours')];
		});`);
		expect(read).toEqual(
			WALL_CLOCKS.map((text) => {
				const expected = moment.tz(text, ZONE);
				// a time the clocks skip moves forward, and of one that occurs twice the first is meant (as Luxon does)
				const luxon = DateTime.fromSQL(text, { zone: ZONE });
				expect(luxon.toMillis()).toBe(expected.valueOf());
				const shown = expected.format('YYYY-MM-DD HH:mm:ss Z');
				return [text, expected.valueOf(), shown, shown, expected.hour()];
			}),
		);
	});

	test('texts with names, times and in other formats', () => {
		const read = onHermes(`return [
			new kk_date('5 Kasım 1997 12:36'), new kk_date('November 5, 1997 12:36 PM'), new kk_date('05.11.1997 12:36'),
			new kk_date('05.11.1997 12:36', 'DD.MM.YYYY HH:mm'), new kk_date('1997-11-05T12:36'), new kk_date('5 Kasım 1997 12:36 +02:00'),
		].map((date) => date.toISOString());`);
		expect(read).toEqual(Array(6).fill('1997-11-05T10:36:00.000Z'));
	});

	test('calculations', () => {
		const rows = [];
		for (const text of WALL_CLOCKS) {
			for (const [unit, amount] of [
				['days', 200],
				['weeks', -30],
				['months', 7],
				['years', -9],
				['hours', 5000],
			]) {
				rows.push([DateTime.fromSQL(text, { zone: ZONE }).toMillis(), unit, amount]);
			}
		}
		const calculated = onHermes(`return ${JSON.stringify(rows)}.map(([ms, unit, amount]) => {
			const date = () => new kk_date(ms);
			return [date().add(amount, unit).getTime(), date().startOf(unit).getTime(), date().endOf(unit).getTime(), date().set('hours', 7).getTime()];
		});`);
		expect(calculated).toEqual(
			rows.map(([ms, unit, amount]) => {
				const date = DateTime.fromMillis(ms, { zone: ZONE });
				const week = { days: unit === 'weeks' ? 1 : 0 }; // (weeks start on Sunday)
				const start = date.plus(week).startOf(unit).minus(week);
				const end = date.plus(week).endOf(unit).minus(week);
				return [date.plus({ [unit]: amount }).toMillis(), start.toMillis(), end.toMillis(), date.set({ hour: 7 }).toMillis()];
			}),
		);
	});
});

test('without Hermes, the faster Date is used', () => {
	const count = `
		let asked = 0;
		const original = Date.prototype.getTimezoneOffset;
		Date.prototype.getTimezoneOffset = function () { asked++; return original.call(this); };`;
	const body = "new kk_date('2024-08-23 10:30:00').add(1, 'days').format('HH:mm Z'); return asked;";
	expect(onHermes(body, count)).toBeGreaterThan(0);
	expect(onHermes(body, `globalThis.HermesInternal = {}; ${count}`)).toBe(0);
});
