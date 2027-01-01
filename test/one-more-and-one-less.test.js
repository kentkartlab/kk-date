const { describe, test, expect, beforeEach, afterEach } = require('@jest/globals');
const kk_date = require('../index');
const { comparisons } = require('./helpers/compare-with-model');

// Limits in the code that no other test comes close to: the last value on this side, and the first one on the other. What is right on both sides
// is said by the calendar, by the documentation, or by a model of a few lines next to the test.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
beforeEach(() => {
	jest.useFakeTimers({ now: Date.UTC(2026, 5, 15, 12) });
	kk_date.config({ timezone: 'UTC', locale: 'en' });
});
afterEach(() => {
	jest.useRealTimers();
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const INVALID = 'Invalid Date';
/** The instant, or the message of the error */
function read(text, options) {
	try {
		return new kk_date(text, options).toISOString();
	} catch ({ message }) {
		return message;
	}
}
const pad = (number) => String(number).padStart(2, '0');
const expectRows = (rows) => expect(rows.map(([text]) => [text, read(text)].join(' | '))).toEqual(rows.map((row) => row.join(' | ')));

describe('isValid() without strict takes a year of two digits, as up to 5.0', () => {
	const DAYS = [0, 1, 2, 28, 29, 30, 31, 32, 99];
	const MONTHS = [0, 1, 2, 11, 12, 13, 99];

	test('in every format with separators, with the days and months a calendar can have', () => {
		const checks = comparisons();
		for (const [template, write] of [
			['YYYY-MM-DD', (y, m, d) => `${y}-${m}-${d}`],
			['YYYY.MM.DD', (y, m, d) => `${y}.${m}.${d}`],
			['DD.MM.YYYY', (y, m, d) => `${d}.${m}.${y}`],
			['DD-MM-YYYY', (y, m, d) => `${d}-${m}-${y}`],
		]) {
			for (const month of MONTHS) {
				for (const day of DAYS) {
					const isDay = month >= 1 && month <= 12 && day >= 1 && day <= 31;
					for (const year of ['00', '24', '99']) {
						const date = write(year, pad(month), pad(day));
						checks.same(`${date} ${template}`, kk_date.isValid(date, template), isDay);
						checks.same(`${date} ${template}, strict`, kk_date.isValid(date, template, true), false);
						for (const [hour, minute] of [
							[0, 0],
							[29, 59],
							[30, 0],
							[29, 60],
						]) {
							const text = `${date} ${pad(hour)}:${pad(minute)}`;
							checks.same(`${text} ${template} HH:mm`, kk_date.isValid(text, `${template} HH:mm`), isDay && hour < 30 && minute < 60);
						}
					}
				}
			}
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBe(4 * MONTHS.length * DAYS.length * 3 * 6);
	});

	test('six digits are a date for YYYYMMDD, unless they are a year and a month', () => {
		const checks = comparisons();
		for (const century of [0, 18, 19, 20, 21, 99]) {
			for (let rest = 0; rest < 10000; rest++) {
				const text = `${pad(century)}${String(rest).padStart(4, '0')}`;
				const [year, last, month, day] = [Number(text.slice(0, 4)), Number(text.slice(4)), Number(text.slice(2, 4)), Number(text.slice(4))];
				const isYearAndMonth = year >= 1900 && year <= 2099 && last >= 1 && last <= 12;
				checks.same(text, kk_date.isValid(text, 'YYYYMMDD'), !isYearAndMonth && month >= 1 && month <= 12 && day >= 1 && day <= 31);
			}
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBe(60000);
	});

	test('twelve digits are a date with a time for YYYYMMDDHHmmss, unless they are one without its seconds', () => {
		const checks = comparisons();
		const isIn = (value, from, to) => value >= from && value <= to;
		for (const start of ['190', '195', '200', '201', '209', '180', '210']) {
			for (const digit of ['0', '1', '9']) {
				for (const middle of ['0001', '0100', '0101', '1231', '1232', '1301', '1031', '0830', '1100']) {
					for (const end of ['0000', '2359', '2360', '2400', '1160', '2300', '5959']) {
						const text = `${start}${digit}${middle}${end}`;
						const [, m, d, h, mi, s] = text.match(/\d\d/g).map(Number);
						const [year, month, day, hour, minute] = [
							Number(text.slice(0, 4)),
							+text.slice(4, 6),
							+text.slice(6, 8),
							+text.slice(8, 10),
							+text.slice(10),
						];
						const lacksSeconds = isIn(year, 1900, 2099) && isIn(month, 1, 12) && isIn(day, 1, 31) && hour < 24 && minute < 60;
						const isTime = isIn(m, 1, 12) && isIn(d, 1, 31) && h < 24 && mi < 60 && s < 60;
						checks.same(text, kk_date.isValid(text, 'YYYYMMDDHHmmss'), isTime && !lacksSeconds);
					}
				}
			}
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBe(7 * 3 * 9 * 7);
	});
});

describe('isValid() with a timezone', () => {
	const TEMPLATES = ['HH:mmZ', 'HH:mm ZZ', 'YYYY-MM-DDTHH:mm:ssZ', 'Z, HH:mm'];
	const write = (template, zone) =>
		template
			.replace(/ZZ?/, '#')
			.replace(/YYYY.*ss/, '2024-08-23T10:30:00')
			.replace('HH:mm', '10:30')
			.replace('#', () => zone);

	test('every offset of a quarter of an hour: strict takes those up to 14 hours, and nothing else does without two digits', () => {
		const checks = comparisons();
		for (const template of TEMPLATES) {
			for (const sign of ['+', '-']) {
				for (let hours = 0; hours <= 24; hours++) {
					for (const minutes of [0, 15, 30, 45, 59, 60, 99]) {
						const isOffset = minutes < 60 && hours * 60 + minutes <= 14 * 60;
						for (const zone of [`${pad(hours)}:${pad(minutes)}`, `${pad(hours)}${pad(minutes)}`, ...(minutes === 0 ? [pad(hours)] : [])]) {
							const text = write(template, `${sign}${zone}`);
							checks.same(`${text} ${template}`, kk_date.isValid(text, template), true);
							checks.same(`${text} ${template}, strict`, kk_date.isValid(text, template, true), isOffset);
						}
					}
				}
			}
			for (const [zone, expected] of [
				['Z', true],
				['z', false],
				['+3', false],
				['+030', false],
				['+03:0', false],
				['+03:000', false],
				['03:00', false],
				['*03:00', false],
				['', false],
				['+03:00:00', false],
				['UTC', false],
			]) {
				const text = write(template, zone);
				checks.same(
					`"${text}" ${template}`,
					[false, true].map((strict) => kk_date.isValid(text, template, strict)).join(),
					`${expected},${expected}`,
				);
			}
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBe(4 * (2 * 25 * (7 * 4 + 2) + 11));
	});

	test('the names of timezones: z and zz in English, zzz in the language', () => {
		const ZONES = [
			'UTC',
			'Europe/Istanbul',
			'Europe/Berlin',
			'America/New_York',
			'Asia/Kolkata',
			'America/Caracas',
			'Asia/Kathmandu',
			'Pacific/Apia',
			'America/St_Johns',
		];
		const checks = comparisons();
		for (const locale of ['en', 'de', 'tr', 'fr', 'ru', 'hi']) {
			kk_date.config({ locale });
			for (const timeZone of ZONES) {
				for (const [token, timeZoneName, language] of [
					['z', 'short', 'en'],
					['zz', 'short', 'en'],
					['zzz', 'long', locale],
				]) {
					const name = new Intl.DateTimeFormat(language, { timeZone, timeZoneName })
						.formatToParts(Date.UTC(2024, 7, 23))
						.find(({ type }) => type === 'timeZoneName').value;
					for (const strict of [false, true]) {
						const isValid = (text) => kk_date.isValid(text, `HH:mm ${token}`, strict);
						checks.same(`10:30 ${name} (${token}, ${locale}, ${strict})`, isValid(`10:30 ${name}`), true);
						checks.same(`10:30 without ${name} (${token}, ${locale}, ${strict})`, isValid('10:30 ;'), false);
						checks.same(`25:60 ${name} (${token}, ${locale}, ${strict})`, isValid(`25:60 ${name}`), false);
					}
				}
			}
			for (const token of ['z', 'zz', 'zzz']) {
				checks.same(`a number for ${token}`, kk_date.isValid('10:30 2024', `HH:mm ${token}`, true), false);
				checks.same(`nothing for ${token}`, kk_date.isValid('10:30 ', `HH:mm ${token}`, true), false);
			}
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBe(6 * (ZONES.length * 3 * 2 * 3 + 6));
	});
});

describe('texts', () => {
	test('eight digits behind the comma of a time are the date of the next column from 1900 to 2099, else a fraction', () => {
		const at = (ms) => new Date(Date.UTC(2026, 5, 15, 10, 30, 15, ms)).toISOString();
		expectRows([
			['10:30:15,18991231', at(189)],
			['10:30:15,19000101', INVALID],
			['10:30:15,20240823', INVALID],
			['10:30:15,20240230', at(202)],
			['10:30:15,20991231', INVALID],
			['10:30:15,21000101', at(210)],
			['10:30:15,2024082', at(202)],
			['10:30:15,202408231', at(202)],
			['10:30:15.20240823', at(202)],
		]);
	});

	test('the hours of a timetable end with 29, also with a fraction or a tail', () => {
		const next = (hour, minute, second = 0, ms = 0) => new Date(Date.UTC(2026, 5, 16, hour, minute, second, ms)).toISOString();
		expectRows([
			['29:59', next(5, 59)],
			['30:00', INVALID],
			['29:59:59', next(5, 59, 59)],
			['30:00:00', INVALID],
			['29:59:59.9999', next(5, 59, 59, 999)],
			['30:00:00.0001', INVALID],
			['24:00:00,5', next(0, 0, 0, 500)],
			['12:59 PM', '2026-06-15T12:59:00.000Z'],
			['13:00 PM', INVALID],
			['1:00 AM', '2026-06-15T01:00:00.000Z'],
			['0:59 AM', INVALID],
			['12:30:15.1239 AM', '2026-06-15T00:30:15.123Z'],
			['13:30:15.1239 AM', INVALID],
			['0:30:15.1239 AM', INVALID],
		]);
	});

	test('a year of ISO 8601 with a space behind the date has at least three digits, or is that of a time that was never set', () => {
		expectRows([
			['0100-01-01 10:30', '0100-01-01T10:30:00.000Z'],
			['0099-12-31 10:30', INVALID],
			['0099-12-31T10:30', '0099-12-31T10:30:00.000Z'],
			['0001-01-01 00:00:00', '0001-01-01T00:00:00.000Z'],
			['0001-01-02 00:00:00', INVALID],
			['0000-12-31 00:00:00', INVALID],
			['0000-12-31T00:00', '0000-12-31T00:00:00.000Z'],
		]);
	});

	test('the parts of an offset with seconds', () => {
		expectRows([
			['1850-08-23T10:30:00+01:55:52', '1850-08-23T08:34:08.000Z'],
			['1850-08-23T10:30:00+01:55:59', '1850-08-23T08:34:01.000Z'],
			['1850-08-23T10:30:00+01:55:60', INVALID],
			['1850-08-23T10:30:00+01:59:00', '1850-08-23T08:31:00.000Z'],
			['1850-08-23T10:30:00+01:60:00', INVALID],
			['1850-08-23T10:30:00+23:59:59', '1850-08-22T10:30:01.000Z'],
			['1850-08-23T10:30:00+24:00:00', INVALID],
			['2024-08-23T10:30+23:00[+23:00]', '2024-08-22T11:30:00.000Z'],
			['2024-08-23T10:30+20:00[+20:00]', '2024-08-22T14:30:00.000Z'],
			['2024-08-23T10:30+19:00[+20:00]', INVALID],
			['2024-08-23T10:30[+24:00]', INVALID],
		]);
	});

	test('a number of three digits is neither a day nor a year', () => {
		expectRows([
			['May 12', '2026-05-12T00:00:00.000Z'],
			['May 123', INVALID],
			['123 May', INVALID],
			['May 012', INVALID],
			['May 1234', '1234-05-01T00:00:00.000Z'],
			['12 May 123', INVALID],
			['May 12, 123', INVALID],
			['12/05/123', INVALID],
			['12.05.123', INVALID],
			['123-05-12', INVALID],
			['012/05/2024', INVALID],
			['12/005/2024', INVALID],
		]);
	});
});

describe('format()', () => {
	test('a year without a template has four digits from 0 to 9999, and six with a sign outside of them', () => {
		const on = (year) => new kk_date(new Date(new Date(0).setUTCFullYear(year, 0, 1))).format();
		expect([-1, 0, 1, 99, 100, 999, 1000, 9999, 10000].map(on)).toEqual(
			['-000001', '0000', '0001', '0099', '0100', '0999', '1000', '9999', '+010000'].map((year) => `${year}-01-01T00:00:00+00:00`),
		);
	});

	test('an offset is positive from 0 on', () => {
		// (Liberia was 44 minutes and 30 seconds behind UTC until 1972, Monrovia; the seconds are not printed)
		const rows = [
			['UTC', '+00:00'],
			['Etc/GMT+1', '-01:00'],
			['Etc/GMT-1', '+01:00'],
			['Africa/Monrovia', '-00:44'],
			['Asia/Kathmandu', '+05:30'],
		];
		expect(rows.map(([timezone]) => new kk_date('1971-08-23T10:30Z').tz(timezone).format('Z'))).toEqual(rows.map(([, offset]) => offset));
	});

	test('the fraction of a second in one to nine digits', () => {
		const date = new kk_date('2024-08-23T10:30:15.067Z');
		const tokens = Array.from({ length: 9 }, (_, i) => 'S'.repeat(i + 1));
		expect(tokens.map((token) => date.format(`[.]${token}`))).toEqual(
			['0', '06', '067', '0670', '06700', '067000', '0670000', '06700000', '067000000'].map((digits) => `.${digits}`),
		);
	});

	test('the hours around noon and midnight', () => {
		const at = (time) => new kk_date(`2024-08-23 ${time}`).format('H h k A a hh');
		expect(['00:00', '00:59', '01:00', '11:59', '12:00', '12:59', '13:00', '23:59'].map(at)).toEqual([
			'0 12 24 AM am 12',
			'0 12 24 AM am 12',
			'1 1 1 AM am 01',
			'11 11 11 AM am 11',
			'12 12 12 PM pm 12',
			'12 12 12 PM pm 12',
			'13 1 13 PM pm 01',
			'23 11 23 PM pm 11',
		]);
	});
});
