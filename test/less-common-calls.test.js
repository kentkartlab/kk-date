const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const functions = require('../functions');
const { timezone_cache } = require('../constants');
const { readDateText, wallClockOfText } = require('../src/parse/date-text');
const { runInZone } = require('./helpers/run-in-zone');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

beforeEach(() => {
	kk_date.config({ timezone: 'Europe/Istanbul', locale: 'en' });
});

afterAll(() => {
	kk_date.caching({ status: false });
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

describe('calls without the optional argument', () => {
	test('config() and caching() change nothing', () => {
		const date = new kk_date('2024-08-23 10:30');
		expect(date.config()).toBe(date);
		expect(kk_date.config()).toBe(true);
		expect(date.format()).toBe('2024-08-23T10:30:00+03:00');
		expect(kk_date.getTimezone()).toBe('Europe/Istanbul');
		kk_date.caching({ status: true });
		expect(kk_date.caching()).toBe(true); // (without options it turns the cache off)
		expect(kk_date.caching_status().status).toBe(false);
	});

	test('the timezone is that of the instance, else the global one', () => {
		const date = new kk_date('2024-08-23 10:30');
		expect(date.getTimezoneInfo()).toEqual(kk_date.getTimezoneInfo('Europe/Istanbul', '2024-08-23'));
		expect([date.getTimezoneInfo().offset, date.isDST(), date.getTimezoneAbbreviation()]).toEqual([3 * 3600000, false, 'GMT+3']);
		date.tz('America/New_York');
		expect([date.getTimezoneInfo().offset, date.isDST(), date.getTimezoneAbbreviation()]).toEqual([-4 * 3600000, true, 'EDT']);
		expect([date.getTimezoneInfo('Asia/Tokyo').offset, date.isDST('Asia/Tokyo')]).toEqual([9 * 3600000, false]);
	});
});

describe('wrong arguments, in the timezone of the system and in another one', () => {
	test.each([SYSTEM_TIMEZONE, 'Asia/Tokyo', 'America/New_York'])('%s', (timezone) => {
		const date = new kk_date('2024-08-23 10:30').tz(timezone);
		const before = date.format();
		expect(() => date.set('fortnights', 1)).toThrow('Invalid unit for set: fortnights');
		expect(() => date.startOf('fortnights')).toThrow('Invalid unit for startOf: fortnights');
		expect(() => date.endOf('fortnights')).toThrow('Invalid unit for endOf: fortnights');
		expect(() => date.add({ $kk_date: { milliseconds: Number.NaN } })).toThrow('Invalid amount for add: [object Object]');
		expect(() => date.add({ $kk_date: { milliseconds: '5' } })).toThrow('Invalid amount for add: [object Object]');
		expect(date.format()).toBe(before);
	});

	test('an instance whose date was taken away', () => {
		const date = new kk_date('2024-08-23');
		date.date = null;
		for (const call of [() => date.getTime(), () => date.toISOString(), () => date.add(1, 'days'), () => date.fromNow()]) {
			expect(call).toThrow('Invalid Date');
		}
	});
});

test('diff_range() takes an instance as its end', () => {
	const end = new kk_date('2024-08-25').tz('Asia/Tokyo');
	expect(new kk_date('2024-08-23').diff_range(end, 'days')).toEqual(['2024-08-23', '2024-08-24', '2024-08-25']);
	expect(end.format('HH:mm Z')).toBe('06:00 +09:00'); // (and leaves it as it is)
});

test('a difference that is cut off to nothing is 0, not -0', () => {
	const date = new kk_date('2024-08-23 10:30');
	for (const unit of ['hours', 'days', 'weeks', 'months', 'years']) {
		const difference = date.diff('2024-08-23 10:29', unit);
		expect(`${unit} ${Object.is(difference, 0)}`).toBe(`${unit} true`);
		expect(`${unit} ${Object.is(date.diff(date, unit, true), 0)}`).toBe(`${unit} true`);
	}
});

test('a locale can be an Intl.Locale', () => {
	expect(new kk_date('2024-08-23').config({ locale: new Intl.Locale('tr') }).format('dddd')).toBe('Cuma');
});

test('months in the years before 100', () => {
	for (const timezone of [SYSTEM_TIMEZONE, 'Asia/Tokyo']) {
		kk_date.config({ timezone });
		const [start, end] = ['0050-01-31T10:00', '0051-03-01T10:00'];
		// (of moment the opposite sign; in UTC, because all of these dates have the same offset)
		const expected = moment.utc(`${end}Z`).diff(moment.utc(`${start}Z`), 'months');
		expect(expected).toBe(13);
		expect(new kk_date(start).diff(new kk_date(end), 'months')).toBe(expected);
	}
});

// The hour that occurs twice: wallClockToInstant() takes the first one, unless told the offset of the second
describe('a time that occurs twice in the timezone of the system', () => {
	const body = `
		const { wallClockToInstant } = require(${JSON.stringify(require.resolve('../functions'))});
		return ROWS.map(([wall, offset]) => wallClockToInstant(undefined, wall, offset));`;

	test('in New York', () => {
		const wall = Date.UTC(2024, 10, 3, 1, 30);
		const [summer, winter] = [-4 * 3600000, -5 * 3600000];
		const rows = [
			[wall, summer],
			[wall, winter],
			[wall, 0], // (an offset it does not have there)
			[Date.UTC(2024, 6, 1), winter], // (nor in July)
		];
		const read = runInZone('America/New_York', body.replace('ROWS', JSON.stringify(rows)));
		expect(read).toEqual([wall - summer, wall - winter, wall - summer, Date.UTC(2024, 6, 1) - summer]);
		expect(new Date(read[0]).toISOString()).toBe(moment.tz('2024-11-03 01:30', 'America/New_York').toISOString());
	});

	// every time the clocks went back by an hour from 1975 to 2024, with the first and with the second offset
	test.each([
		['America/Santiago', 25],
		['Europe/London', 45],
		['Australia/Sydney', 45],
	])('in %s, year after year', (zone, atLeast) => {
		const { untils, offsets } = moment.tz.zone(zone);
		const rows = [];
		const expected = [];
		for (let i = 1; i < untils.length; i++) {
			const [before, after] = [-offsets[i - 1] * 60000, -offsets[i] * 60000];
			const change = untils[i - 1];
			if (change < Date.UTC(1975, 0) || change > Date.UTC(2025, 0) || after !== before - 3600000) {
				continue;
			}
			const wall = change + after + 1800000; // half an hour after the clocks have gone back
			rows.push([wall, before], [wall, after], [wall, after - 3600000]); // (the last one is no offset of that day)
			expected.push(wall - before, wall - after, wall - before);
		}
		expect(rows.length / 3).toBeGreaterThan(atLeast);
		expect(runInZone(zone, body.replace('ROWS', JSON.stringify(rows)))).toEqual(expected);
	});

	test('a wall clock that is no number has no instant', () => {
		expect(functions.wallClockToInstant(undefined, Number.NaN, 0)).toBeNaN();
		expect(functions.wallClockToInstant('Asia/Tokyo', Number.NaN)).toBeNaN();
	});
});

describe('disambiguation where no clock ever changes', () => {
	test.each(['earlier', 'later', 'reject'])('%s', (disambiguation) => {
		for (const timezone of ['UTC', 'Asia/Tokyo']) {
			const expected = moment.tz('2024-03-31 02:30', timezone).valueOf();
			expect(new kk_date('2024-03-31 02:30', { timezone, disambiguation }).getTime()).toBe(expected);
		}
	});
});

describe('texts next to what is valid', () => {
	test.each([
		'02:30 XM',
		'02:30:15 XM',
		'12:30:45.1x3',
		'12:30:45.x23',
		'15 Jan 201',
		'15 Ocak 2024 14:30 15:30',
		'15 Ocak 2024 14:30:00 15:30',
	])('%s', (text) => {
		expect(() => new kk_date(text)).toThrow('Invalid Date');
	});

	test('a time in front of the date, also with one digit for the minutes', () => {
		kk_date.config({ timezone: SYSTEM_TIMEZONE });
		for (const text of ['10:3 1/5/2024', '10:03 1/5/2024', '10:3:7 Jan 5 24']) {
			const expected = new Date(text).getTime();
			expect(expected).not.toBeNaN();
			expect(`${text} ${new kk_date(text).getTime()}`).toBe(`${text} ${expected}`);
		}
	});

	test('a year of one digit is none, though Date reads one', () => {
		expect(new Date('15 Jan 5').getFullYear()).toBe(2005);
		expect(() => new kk_date('15 Jan 5')).toThrow('Invalid Date');
		expect(new kk_date('15 Jan 05').format('YYYY-MM-DD')).toBe('2005-01-15');
	});

	// The borders of the ISO format, against the parser of Node.js
	test('ISO times', () => {
		for (const text of [
			'2024-08-23T24:00Z',
			'2024-08-23T24:00:00.000Z',
			'2024-08-23T24:00:00.001Z',
			'2024-08-23T24:00:01Z',
			'2024-08-23T24:01Z',
			'2024-08-23T25:00Z',
			'2024-08-23T10:60Z',
			'2024-08-23T10:30:60Z',
			'2024-08-23T10:30:00.Z',
			'2024-08-23T10:30:00.1234567890123Z',
			'2024-08-23T10:30+2359',
			'2024-08-23T10:30+2400',
			'2024-08-23T10:30+0060',
			'2024-08-23T10:30+24:00',
			'2024-08-23T10:30-00:00',
			'2024-08-23T1030Z',
			'2024-08-23T10Z',
			'2024-08-23T10:30Zx',
			'\u20282024',
			'Jan\u20285 2024',
			'5 Jan 2024\u2029',
		]) {
			const read = readDateText(text);
			const actual = read === null ? Number.NaN : wallClockOfText(read) - (read.offset ?? 0) * 1000;
			const utc = /T/.test(text) ? Date.parse(text) : Date.parse(`${text} UTC`);
			expect(`${JSON.stringify(text)} ${actual}`).toBe(`${JSON.stringify(text)} ${utc}`);
		}
	});
});

describe('isValid() with less common tokens, like moment strict', () => {
	test.each([
		['ss.S', ['07.4', '07.45', '07.']],
		['ss.SS', ['07.45', '07.4', '07.456']],
		['HH:mm:ss.SSS S', ['10:30:07.456 4', '10:30:07.456']],
	])('%s', (template, texts) => {
		for (const text of texts) {
			expect(`${text} ${kk_date.isValid(text, template, true)}`).toBe(`${text} ${moment(text, template, true).isValid()}`);
		}
	});

	test('n letters S are n digits (moment takes any number of them for more than three)', () => {
		expect(kk_date.isValid('07.4567', 'ss.SSSS', true)).toBe(true);
		expect(kk_date.isValid('07.456', 'ss.SSSS', true)).toBe(false);
		expect(kk_date.isValid('07.45678', 'ss.SSSS', true)).toBe(false);
	});

	test('hours and years of formats with names', () => {
		for (const [text, template] of [
			['23 Aug 2024 23:59', 'DD MMM YYYY HH:mm'],
			['23 Aug 2024 24:00', 'DD MMM YYYY HH:mm'],
			['23 Aug 2024 24:01', 'DD MMM YYYY HH:mm'],
			['23 Aug 2024 25:00', 'DD MMM YYYY HH:mm'],
			['23rd Aug 2024', 'Do MMM YYYY'],
			['23 August 24', 'DD MMMM YYYY'],
		]) {
			expect(`${text} ${kk_date.isValid(text, template, true)}`).toBe(`${text} ${moment(text, template, true).isValid()}`);
		}
		// (unlike in moment, a year has to be from 1700 to 2199)
		expect(kk_date.isValid('1st Jan 1699', 'Do MMM YYYY', true)).toBe(false);
		expect(kk_date.isValid('1st Jan 1700', 'Do MMM YYYY', true)).toBe(true);
	});

	test('two letters of a weekday, also of a rare language', () => {
		expect(kk_date.isValid('Fr 23.08.2024', 'dd DD.MM.YYYY', true)).toBe(true);
		expect(kk_date.isValid('Mo 23.08.2024', 'dd DD.MM.YYYY', true)).toBe(false);
		expect(kk_date.isValid('Qq 23.08.2024', 'dd DD.MM.YYYY', true)).toBe(false);
		kk_date.config({ locale: 'kk' });
		const friday = new kk_date('2024-08-23').format('dd');
		expect(friday).toBe(new Intl.DateTimeFormat('kk', { weekday: 'short' }).format(new Date(2024, 7, 23)).slice(0, 2));
		expect(kk_date.isValid(`${friday} 23.08.2024`, 'dd DD.MM.YYYY', true)).toBe(true);
		expect(kk_date.isValid(`${friday} 22.08.2024`, 'dd DD.MM.YYYY', true)).toBe(false);
		kk_date.config({ locale: 'en' });
		expect(kk_date.isValid(`${friday} 23.08.2024`, 'dd DD.MM.YYYY', true)).toBe(true); // (found among all languages)
	});
});

describe('caches with keys from outside stay small', () => {
	test('validators of 1200 templates, which still work', () => {
		for (let i = 0; i < 1200; i++) {
			expect(kk_date.isValid(`2024 ${i}`, `YYYY [${i}]`)).toBe(true);
			expect(kk_date.isValid(`2024 ${i + 1}`, `YYYY [${i}]`)).toBe(false);
		}
		expect(kk_date.isValid('2024 0', 'YYYY [0]')).toBe(true);
	});

	test('spellings of a timezone', () => {
		// Intl takes a name in any case, so there is no end to the names of one timezone
		const name = 'america/argentina/buenos_aires';
		for (let i = 0; timezone_cache.size <= 10000; i++) {
			const spelling = [...name].map((letter, k) => ((i >> k) & 1 ? letter.toUpperCase() : letter)).join('');
			timezone_cache.set(spelling, { blocks: new Map(), edges: new Map() });
		}
		expect(functions.offsetAt('America/Argentina/BUENOS_aires', Date.UTC(2024, 0, 1))).toBe(-3 * 3600000);
		expect(timezone_cache.size).toBe(1);
	});
});

describe('kk-date/functions', () => {
	// (a day without a month is looked at nowhere else)
	test('strictTemplateCheck() knows the days a month can have', () => {
		const answers = (template, texts) => texts.map((text) => functions.strictTemplateCheck(template, text));
		expect(answers('DD', ['00', '01', '31', '32', '99', '1'])).toEqual([false, true, true, false, false, false]);
		expect(answers('D', ['0', '1', '31', '32', '01'])).toEqual([false, true, true, false, false]);
		expect(answers('YYYY DD', ['2023 31', '2023 32', '2023 00'])).toEqual([true, false, false]);
	});

	test('compileValidator() takes any name, and is not strict, when only a template is given', () => {
		const groups = (text, ...args) => {
			const { regex } = functions.compileValidator(...args);
			return regex.exec(text)?.slice(1);
		};
		expect(groups('23 Ağustos 2024', 'D MMMM YYYY')).toEqual(['23', 'Ağustos', '2024']);
		expect(groups('23 08 2024', 'D MMMM YYYY')).toBeUndefined();
		// (docs/API-REFERENCE.md: hours go up to 29; with strict up to 24:00, and a token of one letter has no leading zero)
		const texts = ['29:05', '30:05', '09:05', '9:5'];
		expect(texts.map((text) => groups(text, 'H:m') !== undefined)).toEqual([true, false, true, true]);
		expect(texts.map((text) => groups(text, 'H:m', undefined, true) !== undefined)).toEqual([false, false, false, true]);
	});

	test('names of weekdays', () => {
		expect([functions.getWeekdayIndex('Cuma'), functions.getWeekdayIndex('Pazar'), functions.getWeekdayIndex('Foo')]).toEqual([5, 0, -1]);
	});

	test('getTimezoneLongName() is the name now, in English, when nothing else is given', () => {
		expect(functions.getTimezoneLongName('Asia/Tokyo')).toBe('Japan Standard Time');
		expect(functions.getTimezoneLongName('Asia/Tokyo', new Date(0), 'de')).toBe('Japanische Normalzeit');
	});

	// (Intl takes milliseconds as well as a Date, and so did these functions up to 5.2.0)
	test('the functions for timezones take the milliseconds of a date', () => {
		const [winter, summer] = [Date.UTC(2023, 10, 14), Date.UTC(2024, 6, 1)];
		const nameOf = (timeZoneName, ms) =>
			new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Berlin', timeZoneName }).formatToParts(ms).find(({ type }) => type === 'timeZoneName')
				.value;
		for (const ms of [winter, summer]) {
			for (const date of [ms, new Date(ms)]) {
				expect(functions.getTimezoneAbbreviation('Europe/Berlin', date)).toBe(nameOf('short', ms));
				expect(functions.getTimezoneLongName('Europe/Berlin', date)).toBe(nameOf('long', ms));
				expect(functions.isDST('Europe/Berlin', date)).toBe(ms === summer);
			}
		}
		for (const noDate of ['x', {}, new Date(Number.NaN), Number.NaN]) {
			expect(functions.getTimezoneAbbreviation('Europe/Berlin', noDate)).toBe('Europe/Berlin');
			expect(functions.getTimezoneLongName('Europe/Berlin', noDate)).toBe('Europe/Berlin');
			expect(functions.isDST('Europe/Berlin', noDate)).toBe(false);
		}
	});

	test('parseWithTimezone() without the wall clock reads it from the date', () => {
		kk_date.setTimezone('Asia/Tokyo');
		const date = new Date(2024, 7, 23, 10, 30);
		const read = functions.parseWithTimezone({ date, detected_format: null, temp_config: {} });
		expect(read.getTime()).toBe(moment.tz('2024-08-23 10:30', 'Asia/Tokyo').valueOf());
	});
});
