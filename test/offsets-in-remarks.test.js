const { test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { common_languages } = require('../constants');

// "10:30 +03:00 (GMT-04:00)" says its offset twice, and differently. What is between parentheses is a remark, and the text is read with the offset
// outside of them. A strict parse refuses it, as "+03:00[America/New_York]". What is not certainly an offset stays a remark.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';
const INSTANT = '2024-08-23T07:30:00.000Z';

beforeEach(() => kk_date.config({ timezone: 'Asia/Tokyo', locale: 'en' }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' }));

const read = (text, strict) => {
	try {
		return new kk_date(text, { strict }).toISOString();
	} catch (error) {
		return error.message;
	}
};
const NOTATIONS = [
	(remark) => `2024-08-23 10:30 +03:00 (${remark})`,
	(remark) => `2024-08-23 10:30:00 +0300 (note) (${remark})`,
	(remark) => `Fri, 23 Aug 2024 10:30:00 +0300 (${remark})`,
	(remark) => `Fri Aug 23 2024 10:30:00 GMT+0300 (${remark})`,
	(remark) => `23 Ağustos 2024 10:30 +03:00 (${remark})`,
	(remark) => `10:30 +03:00, 23 August 2024 (${remark})`,
];
const answers = (remarks) =>
	remarks.flatMap((remark) => NOTATIONS.map((textOf) => [textOf(remark), read(textOf(remark), false), read(textOf(remark), true)]));
const expected = (remarks, strict) => remarks.flatMap((remark) => NOTATIONS.map((textOf) => [textOf(remark), INSTANT, strict]));

test('another offset, or one that does not exist, is invalid when it is strict', () => {
	const remarks = [
		'GMT-04:00',
		'GMT+15',
		'GMT+2',
		'UTC-3',
		'UTC +04:00',
		'utc+4',
		'+04:00',
		'-03:00',
		'-0300',
		'+02',
		'+10',
		'+15:00',
		'+03:60',
		'GMT\u22125',
		'UTC+\uff14',
		'UTC+5.30',
		'GMT-3.00',
		'UTC+3.5',
		'UT+4',
	];
	expect(answers(remarks)).toEqual(expected(remarks, INVALID));
});

test('the same one is not, however it is written', () => {
	const remarks = ['GMT+03:00', 'GMT+3', 'UTC+3', 'UTC+03:00', 'GMT+0300', 'UTC +3', '+03:00', '+0300', '+03', 'gmt+03', 'GMT+\uff13'];
	remarks.push('UTC+3.00', 'GMT +03.00', 'UT+3');
	expect(answers(remarks)).toEqual(expected(remarks, INSTANT));
});

// The program "date" prints "+0300 (UTC)" with TZ=UTC-3, "+1" is the next day in a timetable, and the names of Windows have the offset of the winter
test('everything else is a remark', () => {
	const remarks = [
		'UTC',
		'GMT',
		'Z',
		'EST',
		'CEST',
		'Eastern European Summer Time',
		'\u0130stanbul',
		'+1',
		'-7',
		'+30',
		'+1500',
		'+10 min',
		'GMT+2 Cairo',
	];
	remarks.push('UTC-05:00 Eastern Time', 'GMT+01:56:56', 'room +49', 'UTC+');
	expect(answers(remarks)).toEqual(expected(remarks, INSTANT));
	// (no offset is as long)
	expect(read(`2024-08-23 10:30 +03:00 (GMT+4${'.'.repeat(200)})`, true)).toBe(INSTANT);
});

// Date#toString() has the name of the timezone in the language of the system, and up to 1972 offsets with seconds: "GMT+0156 (GMT+01:56:56)"
test('what engines write between parentheses next to an offset is never refused', () => {
	const refused = [];
	let count = 0;
	const languages = Intl.DateTimeFormat.supportedLocalesOf(common_languages);
	const timezones = [
		'Europe/Istanbul',
		'America/St_Johns',
		'Africa/Monrovia',
		'Asia/Kathmandu',
		'America/New_York',
		'Asia/Almaty',
		'America/Argentina/Salta',
	];
	for (const timeZone of timezones) {
		for (const ms of [-4e12, -9e11, Date.UTC(2024, 0, 5, 9, 5, 7), Date.UTC(2024, 6, 5, 9, 5, 7)]) {
			const wall = new Intl.DateTimeFormat('sv', { timeZone, dateStyle: 'short', timeStyle: 'medium' }).format(ms);
			const minutes = Math.trunc((Date.parse(`${wall.replace(' ', 'T')}Z`) - ms) / 60000);
			const pad = (number) => String(number).padStart(2, '0');
			const offset = `${minutes < 0 ? '-' : '+'}${pad(Math.trunc(Math.abs(minutes) / 60))}${pad(Math.abs(minutes) % 60)}`;
			for (const language of languages) {
				for (const timeZoneName of ['long', 'short', 'longOffset', 'shortOffset']) {
					const name = new Intl.DateTimeFormat(language, { timeZone, timeZoneName })
						.formatToParts(ms)
						.find(({ type }) => type === 'timeZoneName').value;
					const text = `${wall} GMT${offset} (${name})`;
					count++;
					if (read(text, true) !== new Date(Date.parse(`${wall.replace(' ', 'T')}Z`) - minutes * 60000).toISOString()) {
						refused.push(text);
					}
				}
			}
		}
	}
	expect(refused).toEqual([]);
	expect(count).toBeGreaterThan(5000);
});

// ("(-04:00)" was compared, and "(-4:00)" was a remark)
test('an hour of one digit in front of a colon is an offset as well', () => {
	const others = ['-4:00', '+5:30', '+0:60', '+9:99', '-0:30'];
	expect(answers(others)).toEqual(expected(others, INVALID));
	const fitting = ['+3:00', '+03:00', '+1', '-4', '+5', '3:00', '+3:0', '+3:000', 'gate +3:45', '+1:30 h'];
	expect(answers(fitting)).toEqual(expected(fitting, INSTANT));
});
