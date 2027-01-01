const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');

// A timezone next to a time counts, wherever the two stand and whatever else is in the text. Some of them are names as well, "Est" of August in Cornish
// and "ut" of Tuesday in Slovak: "14:30 EST, 23 Ağustos 2024 (Cuma)" was half past two in the timezone of the reader. A text is the instant it names, or
// no date. (In UTC, nobody could see that UTC was left out.)

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';
const HOUR = 3600000;
const DAY = Date.UTC(2024, 7, 23);

beforeEach(() => kk_date.config({ timezone: 'Asia/Kathmandu', locale: 'en' }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' }));

const read = (text, options) => {
	try {
		return new kk_date(text, options).getTime();
	} catch (error) {
		return error.message;
	}
};

// Hours ahead of UTC
const TIMEZONES = {
	...{ UTC: 0, GMT: 0, UT: 0, Z: 0, EST: -5, EDT: -4, CST: -6, CDT: -5, MST: -7, MDT: -6, PST: -8, PDT: -7 },
	...{ '+03:00': 3, '+0530': 5.5, 'GMT+2': 2, 'UTC-3': -3, 'GMT+05:30': 5.5, utc: 0, ut: 0, est: -5, Est: -5, pdt: -7 },
};
const DATES = [
	...['23 Ağustos 2024', '23 Ağu 2024', 'Ağustos 23, 2024', '2024-Ağu-23', 'Cuma, 23 Ağustos 2024', '23 Ağustos 2024 Cuma'],
	...['23 August 2024', 'Aug 23, 2024', 'Friday, 23 August 2024', 'Fri, 23 Aug 2024', '23 août 2024', '23 de agosto de 2024', '23. srpna 2024'],
	...['23 августа 2024', '2024年8月23日', '2024-08-23', '23.08.2024', '23.08.2024 Cuma', '2024-08-23 Fri', '8/23/2024', '20240823'],
];
const TIMES = [
	['14:30', 14.5],
	['2:30 PM', 14.5],
	['9:05 am', 9 + 5 / 60],
	['14:30:15', 14.5 + 15 / 3600],
];
const REMARKS = ['', ' (Cuma)', ' (Friday)', ' (note)'];
const PLACES = {
	'time, date': (time, zone, date, remark) => `${time} ${zone}, ${date}${remark}`,
	'time date': (time, zone, date, remark) => `${time} ${zone} ${date}${remark}`,
	'time and timezone in one word': (time, zone, date, remark) => `${time}${zone}, ${date}${remark}`,
	'date time': (time, zone, date, remark) => `${date} ${time} ${zone}${remark}`,
	'date, time': (time, zone, date, remark) => `${date}, ${time} ${zone}${remark}`,
	'date (remark) time': (time, zone, date, remark) => `${date}${remark} ${time} ${zone}`,
	'(remark) date time': (time, zone, date, remark) => `${remark} ${date} ${time} ${zone}`,
	'time (remark) date': (time, zone, date, remark) => `${time} ${zone}${remark} ${date}`,
	'date timezone time': (time, zone, date, remark) => `${date} ${zone} ${time}${remark}`,
	// (in small letters, "est" is an estimate there, and "ut" a Tuesday)
	'date time (timezone)': (time, zone, date, remark) => (/^(?:ut|[Ee]st)$/.test(zone) ? null : `${date} ${time} (${zone})${remark}`),
};

describe('a timezone next to a time is never left out', () => {
	test.each(Object.entries(PLACES))('%s', (_, textOf) => {
		const wrong = [];
		let [count, right] = [0, 0];
		for (const [i, locale] of ['en', 'tr'].entries()) {
			kk_date.config({ locale });
			Object.entries(TIMEZONES).forEach(([zone, hours], j) => {
				DATES.forEach((date, k) => {
					REMARKS.forEach((remark, l) => {
						// (every second one, with one of the times: the others in the other language and with another date)
						if ((i + j + k + l) % 2 === 1) {
							return;
						}
						const [time, hour] = TIMES[(i + j + k + l + (k >> 1)) % TIMES.length];
						const text = textOf(time, zone, date, remark);
						if (text === null) {
							return;
						}
						const instant = Math.round(DAY + (hour - hours) * HOUR);
						count++;
						for (const strict of [false, true]) {
							const result = read(text, { strict });
							right += result === instant ? 0.5 : 0;
							if (result !== instant && result !== INVALID) {
								wrong.push(`${locale} "${text}": ${new Date(result).toISOString()}`);
							}
						}
					});
				});
			});
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(18 * DATES.length * REMARKS.length);
		// (a word directly behind the time is only read in some notations)
		expect(right).toBeGreaterThan(count / 12);
	});
});

test.each([
	['14:30 EST, 23 Ağustos 2024 (Cuma)', 19.5],
	['2:30 PM EST, Friday, August 23, 2024 (note)', 19.5],
	['14:30 EST Friday, 23 August 2024 (note)', 19.5],
	['23 August 2024 UT 14:30', 14.5],
	['23 August 2024 ut 14:30:00', 14.5],
	['2:30 PM EST, August 23, 2024', 19.5],
])('"%s"', (text, hour) => {
	expect([read(text), read(text, { strict: true })]).toEqual([DAY + hour * HOUR, DAY + hour * HOUR]);
});

// (20 August 2024 was a Tuesday)
test('in Slovak, "ut" is Tuesday, and "UT" behind a time is Universal Time', () => {
	kk_date.config({ locale: 'sk' });
	const tuesday = DAY - 72 * HOUR;
	for (const [text, hour] of [
		['20. august 2024 ut 14:30', 14.5 - 5.75],
		['20.08.2024 14:30 UT', 14.5],
		['20.08.2024 2:30 PM UT', 14.5],
		['20.08.2024 2:30 PM (UT)', 14.5],
	]) {
		expect([text, read(text)]).toEqual([text, tuesday + hour * HOUR]);
	}
});
