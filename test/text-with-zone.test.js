const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

beforeEach(() => {
	kk_date.config({ timezone: 'Europe/Istanbul', locale: 'en' });
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const read = (...args) => {
	try {
		return new kk_date(...args).toISOString();
	} catch (error) {
		return error.message;
	}
};
const ENGLISH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// The engine reads what follows an English date. The same must hold for a date in any other language.
describe('a time with a timezone after a date in any language', () => {
	const RESTS = [
		' 02:38 GMT',
		' 02:38 UTC',
		' 02:38Z',
		' 2:38 GMT',
		' 14:30 +03:00',
		' 14:30:15 -0530',
		' 14:30:15.250 +0300',
		' 14:30 GMT+3',
		' 14:30 EST',
		' 2:30 PM GMT',
		' 12:15 AM PDT',
		' 14:30 (local) GMT',
		' GMT',
		', 14:30 GMT',
	];
	test.each(['tr', 'de', 'fr', 'es', 'ru', 'pl', 'cs', 'fi', 'el', 'vi', 'ar', 'ja', 'he', 'kk'])('%s', (language) => {
		const problems = [];
		for (let month = 0; month < 12; month++) {
			const date = new Date(2024, month, 15);
			const inside = new Intl.DateTimeFormat(language, { day: 'numeric', month: 'long', year: 'numeric', calendar: 'gregory' });
			const weekday = new Intl.DateTimeFormat(language, { weekday: 'long' }).format(date);
			for (const name of [
				new Intl.DateTimeFormat(language, { month: 'long', calendar: 'gregory' }).format(date),
				inside.formatToParts(date).find((part) => part.type === 'month').value,
			]) {
				for (const rest of RESTS) {
					const expected = new Date(`15 ${ENGLISH[month]} 2024${rest}`).toISOString();
					for (const text of [`15 ${name} 2024${rest}`, `${weekday}, 15 ${name} 2024${rest}`]) {
						if (read(text) !== expected || new kk_date(text).detected_format !== 'RFC2822') {
							problems.push(`${text} -> ${read(text)}, not ${expected}`);
						}
					}
				}
			}
		}
		expect(problems.slice(0, 5)).toEqual([]);
	});
});

test('the example of the audit, and the global timezone does not matter', () => {
	for (const timezone of ['UTC', 'Europe/Istanbul', 'America/New_York', SYSTEM_TIMEZONE]) {
		kk_date.config({ timezone });
		expect(read('18 Temmuz 1971 02:38 GMT')).toBe('1971-07-18T02:38:00.000Z');
		expect(read('Cuma, 23 Ağustos 2024 14:30 +03:00')).toBe('2024-08-23T11:30:00.000Z');
		expect(read('Cuma 23 Ağustos 2024 14:30 +03:00')).toBe('2024-08-23T11:30:00.000Z');
	}
});

test('a time the engine reads, without a timezone, is in the global one', () => {
	for (const timezone of ['UTC', 'Europe/Istanbul', 'America/New_York', 'Asia/Kolkata', SYSTEM_TIMEZONE]) {
		kk_date.config({ timezone });
		for (const [rest, time] of [
			[' 2:30 PM', '14:30'],
			[' 12:05 am', '00:05'],
			[' 14:30:15.250', '14:30:15.250'],
			[' 24:00', '24:00'],
		]) {
			for (const [text, day] of [
				[`23 Ağustos 2024${rest}`, '2024-08-23'],
				[`15 января 2024${rest}`, '2024-01-15'],
				[`15 marraskuuta 2024${rest}`, '2024-11-15'],
			]) {
				expect(`${timezone} ${text} ${read(text)}`).toBe(`${timezone} ${text} ${moment.tz(`${day} ${time}`, timezone).toISOString()}`);
			}
		}
	}
});

test('a date without a year is in the current one', () => {
	try {
		// in the global timezone, Istanbul: 2027 begins there at 21:00 UTC
		for (const [now, year] of [
			[Date.UTC(2026, 11, 31, 20, 59), 2026],
			[Date.UTC(2026, 11, 31, 21, 1), 2027],
		]) {
			jest.useFakeTimers({ now });
			expect(moment.tz('Europe/Istanbul').year()).toBe(year);
			expect(read('23 Ağustos 14:30 GMT')).toBe(`${year}-08-23T14:30:00.000Z`);
			expect(read('23 August 14:30 GMT')).toBe(`${year}-08-23T14:30:00.000Z`);
			// (a timezone, not a weekday)
			for (const text of ['23 August GMT', '23 Aug UTC', '23 Ağustos GMT', 'Aug 23 Z', '23 Ağustos UT']) {
				expect(`${text} ${read(text)}`).toBe(`${text} ${year}-08-23T00:00:00.000Z`);
			}
			expect(read('23 August EST')).toBe(`${year}-08-23T05:00:00.000Z`);
		}
	} finally {
		jest.useRealTimers();
	}
});

// The engine takes every word that starts like an English month for it: "marraskuu" (November) for March
describe('a month the engine takes for another one', () => {
	test.each([
		['15 marraskuu 2024 14:30 GMT', '2024-11-15T14:30:00.000Z'],
		['15 marraskuuta 2024 14:30 GMT', '2024-11-15T14:30:00.000Z'],
		['15 Marras 2024 14:30:00 +02:00', '2024-11-15T12:30:00.000Z'],
		['15 marraskuu 2024 2:30 PM', '2024-11-15T11:30:00.000Z'],
		['marraskuu 15, 2024', '2024-11-14T21:00:00.000Z'],
		['marraskuun 15, 2024 14:30', '2024-11-15T11:30:00.000Z'],
		['marraskuu 15 2024 14:30 GMT', '2024-11-15T14:30:00.000Z'],
		['Mayrnt 15, 2024 14:30 GMT', '2024-03-15T14:30:00.000Z'], // Manx: March
	])('%s', (text, expected) => {
		expect(read(text)).toBe(expected);
	});

	test('no name of any language is read as another month', () => {
		const wrong = [];
		const skipped = [];
		let looked = 0;
		for (const language of ['fi', 'gv', 'dua', 'tr', 'nl', 'da', 'sv', 'ro', 'hu', 'az', 'lt', 'lv', 'et', 'mt', 'id', 'sw']) {
			for (let month = 0; month < 12; month++) {
				for (const style of ['long', 'short']) {
					const name = new Intl.DateTimeFormat(language, { month: style, calendar: 'gregory' }).format(new Date(2024, month, 15));
					// "may" is October in Duala, but an English name is English
					if (ENGLISH.some((english, i) => i !== month && [english, english.slice(0, 3)].includes(name[0].toUpperCase() + name.slice(1)))) {
						skipped.push(`${language} ${name}`);
						continue;
					}
					for (const text of [`${name} 15, 2024 10:00 GMT`, `15 ${name} 2024 10:00 GMT`]) {
						const result = read(text);
						looked++;
						if (result !== 'Invalid Date' && result !== new Date(Date.UTC(2024, month, 15, 10)).toISOString()) {
							wrong.push(`${language} ${text} -> ${result}`);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(skipped).toEqual(['dua may']);
		expect(looked).toBe(2 * (16 * 24 - 1));
	});

	test('English texts stay English, whatever the global language is', () => {
		for (const locale of ['en', 'fi', 'st', 'hr', 'tr']) {
			kk_date.config({ locale });
			for (let month = 0; month < 12; month++) {
				for (const name of [ENGLISH[month], ENGLISH[month].slice(0, 3)]) {
					const text = `15 ${name} 2024 10:00:00 GMT`;
					expect(`${locale} ${text} ${read(text)}`).toBe(`${locale} ${text} ${new Date(Date.UTC(2024, month, 15, 10)).toISOString()}`);
				}
			}
		}
	});
});

test('what is no time or zone is an error in every language', () => {
	for (const rest of [' 14:30 foo', ' 14:30 GMT foo', ' 25:99 GMT', ' 14:30 14:30 GMT', ' foo 14:30 GMT', ' 14:60 GMT', ' 13:30 PM GMT']) {
		for (const date of ['15 January 2024', '15 Ocak 2024', '15 января 2024', 'Pazartesi, 15 Ocak 2024', '15 marraskuuta 2024']) {
			expect(`${date}${rest} ${read(`${date}${rest}`)}`).toBe(`${date}${rest} Invalid Date`);
		}
	}
	for (const text of ['32 Ocak 2024 14:30 GMT', '15 Fooak 2024 14:30 GMT', 'Ocak 14:30 GMT']) {
		expect(`${text} ${read(text)}`).toBe(`${text} Invalid Date`);
	}
});

test('strict: the date has to exist and the weekday to be right', () => {
	expect(read('30 Şubat 2024 14:30 GMT')).toBe('2024-03-01T14:30:00.000Z');
	expect(read('30 Şubat 2024 14:30 GMT', { strict: true })).toBe('Invalid Date');
	expect(read('29 Şubat 2024 14:30 GMT', { strict: true })).toBe('2024-02-29T14:30:00.000Z');
	expect(read('Perşembe, 23 Ağustos 2024 14:30 GMT', { strict: true })).toBe('Invalid Date');
	expect(read('Cuma, 23 Ağustos 2024 14:30 GMT', { strict: true })).toBe('2024-08-23T14:30:00.000Z');
	expect(read('perjantai, 15 marraskuuta 2024 14:30 GMT', { strict: true })).toBe('2024-11-15T14:30:00.000Z');
	expect(read('torstai, 15 marraskuuta 2024 14:30 GMT', { strict: true })).toBe('Invalid Date');
});

// "CST" is also the time of China and of Cuba, and the program "date" prints it there. But without parentheses it is that of the United States
// for Date, in every timezone, and a text must not have another meaning in the next one
test('the abbreviations of the United States stay those where they mean something else', () => {
	const TIMEZONES = ['Asia/Shanghai', 'Asia/Taipei', 'America/Havana', 'Asia/Manila', 'America/Chicago', 'UTC'];
	for (const [text, expected] of [
		['Fri Aug 23 15:30:45 CST 2024', '2024-08-23T21:30:45.000Z'],
		['Fri, 23 Aug 2024 15:30:45 CST', '2024-08-23T21:30:45.000Z'],
		['2024-08-23 15:30:45 CDT', '2024-08-23T20:30:45.000Z'],
		['Fri Aug 23 15:30:45 PST 2024', '2024-08-23T23:30:45.000Z'],
	]) {
		expect([text, new Date(text).toISOString()]).toEqual([text, expected]);
		for (const timezone of TIMEZONES) {
			for (const strict of [false, true]) {
				expect([text, timezone, read(text, { timezone, strict })]).toEqual([text, timezone, expected]);
			}
		}
		for (const timezone of TIMEZONES) {
			kk_date.config({ timezone });
			expect([text, timezone, read(text)]).toEqual([text, timezone, expected]);
		}
	}
});

// What the timezone of the computer and the global one are has nothing to do with these: none of the offsets is that of a timezone here
describe('a text with a zone in one of the rarer spellings is the instant it says', () => {
	afterEach(() => {
		kk_date.config({ timezone: SYSTEM_TIMEZONE });
	});

	test.each([
		['Jan 15, 2024 10:00:00 PM UTC', '2024-01-15T22:00:00.000Z'],
		['15 Jan 2024 22:00 +3', '2024-01-15T19:00:00.000Z'],
		['15 Jan 2024 22:00 -03', '2024-01-16T01:00:00.000Z'],
		['Mon Jan 15 2024 10:30:45 GMT +0300', '2024-01-15T07:30:45.000Z'],
		['2024-01-15 10:30:45 GMT +0300', '2024-01-15T07:30:45.000Z'],
		['15 Jan 2024 GMT 10:20', '2024-01-15T10:20:00.000Z'],
		['15 Jan 2024 22:00 +3   ', '2024-01-15T19:00:00.000Z'],
		['2024-01-15 10:30:45+03', '2024-01-15T07:30:45.000Z'],
	])('%s', (text, instant) => {
		for (const timezone of ['Asia/Kolkata', 'America/Los_Angeles', 'Pacific/Auckland']) {
			kk_date.config({ timezone });
			expect([timezone, new kk_date(text).toISOString()]).toEqual([timezone, instant]);
		}
	});
});

// Malayalam and some others have it there: '2024 ഓഗ 23, UTC 2:30 PM'
describe('a timezone in front of the time', () => {
	test('at every hour, with AM and PM as well', () => {
		const problems = [];
		for (const date of [
			'23 Aug 2024',
			'Aug 23, 2024',
			'2024-08-23',
			'Friday, 23 August 2024',
			'23.08.2024',
			'8/23/2024',
			'23 Ağustos 2024',
			'23. August 2024',
		]) {
			for (const [zone, hours] of [
				['UTC', 0],
				['GMT', 0],
				['GMT+3', 3],
				['UTC-5', -5],
				['EST', -5],
				['PDT', -7],
			]) {
				for (let hour = 0; hour < 24; hour++) {
					const expected = new Date(Date.UTC(2024, 7, 23, hour - hours, 5)).toISOString();
					const [short, half] = [hour % 12 || 12, hour < 12 ? 'AM' : 'PM'];
					for (const time of [
						`${zone} ${hour}:05`,
						`${zone} ${short}:05 ${half}`,
						`${zone} ${short}:05:00 ${half}`,
						`${zone}, ${short}:05 ${half}`,
					]) {
						for (const options of [{}, { strict: true }]) {
							const result = read(`${date} ${time}`, options);
							if (result !== expected) {
								problems.push(`${date} ${time} -> ${result}, not ${expected}`);
							}
						}
					}
				}
			}
		}
		expect(problems.slice(0, 5)).toEqual([]);
	});

	test('as Intl writes it', () => {
		const options = { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC', timeZoneName: 'short' };
		const instant = Date.UTC(2024, 7, 23, 14, 30);
		const text = new Intl.DateTimeFormat('ml', options).format(instant);
		for (const locale of ['ml', 'en']) {
			kk_date.config({ locale });
			expect([text, read(text)]).toEqual([text, new Date(instant).toISOString()]);
		}
	});

	// The name of a month in another language, and a part of the day: the timezone was lost without a word
	test('in front of the date as well, it is the one the text is read in, or the text is invalid', () => {
		const problems = [];
		let count = 0;
		for (const [locale, periods] of [
			['en', ['AM', 'PM']],
			['tr', ['ÖÖ', 'ÖS']],
			['ko', ['오전', '오후']],
			['bas', ['I bikɛ̂glà', 'I ɓugajɔp']],
		]) {
			for (const timezone of ['Asia/Kolkata', 'UTC']) {
				kk_date.config({ locale, timezone });
				for (const zone of ['UTC ', 'UTC, ', 'GMT ', '[UTC] ', 'UTC: ']) {
					for (const date of ['12 Ağustos 2027', '12 August 2027', '12 août 2027', '2027-08-12', '12.08.2027', 'Thursday, 12 August 2027']) {
						for (const [time, period] of [
							['13:31', ''],
							['1:31', 'PM'],
							['1:31', periods[1]],
						]) {
							for (const text of [`${zone}${date} ${time} ${period}`, `${zone}${date} ${period} ${time}`, `${zone}${period} ${time} ${date}`]) {
								const result = read(text.trim().replace('  ', ' '));
								count += result === '2027-08-12T13:31:00.000Z' ? 1 : 0;
								if (result !== 'Invalid Date' && (timezone !== 'UTC' || result !== '2027-08-12T13:31:00.000Z')) {
									problems.push(`${locale} ${timezone} ${text} -> ${result}`);
								}
							}
						}
					}
				}
			}
		}
		expect(problems).toEqual([]);
		expect(count).toBeGreaterThan(500);
		kk_date.config({ locale: 'en', timezone: 'Asia/Kolkata' });
		for (const front of ['Thursday UTC', 'Thursday, CET', 'PM UTC', 'time zone: Europe/Berlin Thursday', 'CET/CEST, Thursday']) {
			expect([front, read(`${front} 2027-08-12 1:31`)]).toEqual([front, 'Invalid Date']);
		}
	});

	test('a range of times stays none', () => {
		for (const time of ['UTC 2:30PM-4:30PM', 'EST 9:00 AM-05:00 PM', 'GMT 9:00AM-0500PM', '2:30 UTC PM', 'UTC 2:30 PM AM', 'UTC 14:30 PM']) {
			expect([time, read(`2024-08-23 ${time}`)]).toEqual([time, 'Invalid Date']);
		}
	});
});

// (the digits were only read without a timezone)
test('what Intl prints with the digits of the language and a timezone', () => {
	const DATE = Date.UTC(2027, 4, 16, 19, 22, 53);
	for (const language of ['ar-EG', 'bn', 'ne']) {
		const format = (options) =>
			new Intl.DateTimeFormat(language, { calendar: 'gregory', timeZone: 'UTC', dateStyle: 'long', ...options }).format(DATE);
		kk_date.config({ locale: language });
		for (const timeStyle of ['medium', 'long']) {
			const text = format({ timeStyle });
			expect(text).not.toMatch(/\d/);
			const isInUtc = timeStyle === 'long';
			expect(`${text} ${read(text)}`).toBe(`${text} ${new Date(DATE - (isInUtc ? 0 : 3 * 3600000)).toISOString()}`);
		}
	}
	// another day of the week, an hour that does not exist, and a timezone that is none
	kk_date.config({ locale: 'ar' });
	expect(read('الأحد، ١٦ مايو ٢٠٢٧ في ٧:٢٢:٥٣ م UTC', { strict: true })).toBe('2027-05-16T19:22:53.000Z');
	expect(read('الاثنين، ١٦ مايو ٢٠٢٧ في ٧:٢٢:٥٣ م UTC', { strict: true })).toBe('Invalid Date');
	expect(read('١٦ مايو ٢٠٢٧ في ٢٧:٢٢:٥٣ UTC')).toBe('Invalid Date');
	expect(read('١٦ مايو ٢٠٢٧ في ٧:٢٢:٥٣ م XYZ')).toBe('Invalid Date');
});
