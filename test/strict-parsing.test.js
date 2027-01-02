const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { format_types } = require('../constants');
const { pinToOrdinaryDay } = require('./helpers/ordinary-day');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const STRICT = { strict: true };

function reset() {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', strict: false });
	kk_date.caching({ status: false });
}
beforeEach(reset);
afterAll(reset);
pinToOrdinaryDay(); // (times of today, and dates in the current year)

const pad = (value) => String(value).padStart(2, '0');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const outcome = (...args) => {
	try {
		return new kk_date(...args).format('YYYY-MM-DD HH:mm:ss');
	} catch (error) {
		return error.message;
	}
};

describe('strict: a date that does not exist is invalid', () => {
	// each spelling takes its own way through the parser
	const SPELLINGS = {
		'YYYY-MM-DD': (y, m, d) => `${y}-${pad(m)}-${pad(d)}`,
		'DD.MM.YYYY': (y, m, d) => `${pad(d)}.${pad(m)}.${y}`,
		'DD-MM-YYYY HH:mm': (y, m, d) => `${pad(d)}-${pad(m)}-${y} 00:00`,
		'YYYY-MM-DD HH:mm:ss': (y, m, d) => `${y}-${pad(m)}-${pad(d)} 00:00:00`,
		'YYYY.MM.DD': (y, m, d) => `${y}.${pad(m)}.${pad(d)}`,
		YYYYMMDD: (y, m, d) => `${y}${pad(m)}${pad(d)}`,
		YYYYMMDDHHmmss: (y, m, d) => `${y}${pad(m)}${pad(d)}000000`,
		'D.M.YYYY': (y, m, d) => `${d}.${m}.${y}`,
		'M/D/YYYY': (y, m, d) => `${m}/${d}/${y}`,
		'D MMM YYYY': (y, m, d) => `${d} ${MONTHS[m - 1]} ${y}`,
		'MMM D, YYYY': (y, m, d) => `${MONTHS[m - 1]} ${d}, ${y}`,
		'D MMM YYYY HH:mm': (y, m, d) => `${d} ${MONTHS[m - 1]} ${y} 00:00`,
		'YYYY-MM-DDTHH:mm:ss': (y, m, d) => `${y}-${pad(m)}-${pad(d)}T00:00:00`,
		'YYYY-MM-DDTHH:mm': (y, m, d) => `${y}-${pad(m)}-${pad(d)}T00:00`,
		'YYYY-MM-DDTHH:mm:ssZ': (y, m, d) => `${y}-${pad(m)}-${pad(d)}T00:00:00Z`,
		'YYYY-MM-DDTHH:mmZ': (y, m, d) => `${y}-${pad(m)}-${pad(d)}T00:00Z`,
		'YYYY-MM-DDTHH:mm:ss+03:00': (y, m, d) => `${y}-${pad(m)}-${pad(d)}T00:00:00+03:00`,
		'+YYYYYY-MM-DD': (y, m, d) => `+00${y}-${pad(m)}-${pad(d)}`,
		'ddd, DD MMM YYYY GMT': (y, m, d) => `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${pad(d)} ${MONTHS[m - 1]} ${y} 00:00:00 GMT`,
	};

	test.each(Object.keys(SPELLINGS))('%s', (name) => {
		kk_date.config({ timezone: 'UTC' });
		const wrong = [];
		for (const y of [1900, 2000, 2023, 2024]) {
			for (let m = 1; m <= 12; m++) {
				for (let d = 27; d <= 31; d++) {
					const text = SPELLINGS[name](y, m, d);
					const date = new Date(Date.UTC(y, m - 1, d));
					const exists = date.getUTCDate() === d;
					// (one of the spellings is the midnight of +03:00)
					const right = new Date(date - (name.includes('+03:00') ? 3 * 3600000 : 0)).toISOString().slice(0, 19).replace('T', ' ');
					const lenient = outcome(text);
					const strict = outcome(text, undefined, STRICT);
					// the date in the text, or none, also when the parse is not strict
					if (strict !== (exists ? right : 'Invalid Date') || lenient !== strict) {
						wrong.push(`${text}: ${strict}, ${lenient}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
	});

	test('a 0 is neither a day nor a month, and not the year 2000', () => {
		for (const text of ['Jan 0 15', '0/01-24']) {
			expect(() => new kk_date(text, { strict: true })).toThrow('Invalid Date');
		}
	});

	test('without strict it is, too, but the hours 24 to 29 are those of the next day', () => {
		for (const options of [undefined, { strict: false }, {}]) {
			expect(outcome('2026-02-30', undefined, options)).toBe('Invalid Date');
			expect(outcome('2026-02-28 25:30', undefined, options)).toBe('2026-03-01 01:30:00');
		}
	});

	test('the hours 24-29 are invalid, except 24:00 at the end of a day', () => {
		for (const [text, expected] of [
			['2026-12-22 25:30:00', 'Invalid Date'],
			['2026-12-22 25:30', 'Invalid Date'],
			['22.12.2026 29:59:59', 'Invalid Date'],
			['2026-12-22 24:00:01', 'Invalid Date'],
			['2026-12-22 24:00:00', '2026-12-23 00:00:00'],
			['22.12.2026 24:00', '2026-12-23 00:00:00'],
			['2026-12-22T24:00:00', '2026-12-23 00:00:00'],
			['2026-12-22 23:59:59', '2026-12-22 23:59:59'],
		]) {
			expect(`${text} ${outcome(text, undefined, STRICT)}`).toBe(`${text} ${expected}`);
		}
		expect(() => new kk_date('25:30:00', undefined, STRICT)).toThrow('Invalid Date');
		expect(new kk_date('23:30:00', undefined, STRICT).format('HH:mm:ss')).toBe('23:30:00');
		expect(new kk_date('25:30:00').format('HH:mm:ss')).toBe('01:30:00');
	});

	test('inputs that are no text are not affected', () => {
		const instant = Date.UTC(2026, 1, 28);
		expect(new kk_date(instant, undefined, STRICT).getTime()).toBe(instant);
		expect(new kk_date(new Date(instant), undefined, STRICT).getTime()).toBe(instant);
		expect(new kk_date(new kk_date(instant), undefined, STRICT).getTime()).toBe(instant);
	});
});

describe('strict: a weekday that is not that of the date is invalid', () => {
	test('in every place a weekday can be, in several languages', () => {
		kk_date.config({ timezone: 'UTC' }); // (one of them has a timezone: at UTC+14 it is the next day)
		// 23 August 2024 was a Friday
		for (const [right, wrong] of [
			['Friday, 23 August 2024', 'Monday, 23 August 2024'],
			['23 August 2024 Friday', '23 August 2024 Saturday'],
			['23 August Friday, 2024', '23 August Thursday, 2024'],
			['23 August Friday 2024', '23 August Thursday 2024'],
			['Friday, 23 August 2024 14:30', 'Monday, 23 August 2024 14:30'],
			['Fri Aug 23 2024 14:30', 'Mon Aug 23 2024 14:30'],
			['Fri, 23 Aug 2024 10:30:00 GMT', 'Mon, 23 Aug 2024 10:30:00 GMT'],
			['Fri 23.08.2024', 'Mon 23.08.2024'],
			['Friday, 8/23/2024', 'Monday, 8/23/2024'],
			['Cuma, 23 Ağustos 2024', 'Pazartesi, 23 Ağustos 2024'],
			['Cuma 23.8.2024 10:30', 'Pazar 23.8.2024 10:30'],
			['ven. 23 août 2024', 'lun. 23 août 2024'],
			// ("dim.", Sunday, is only known with its period)
			['ven. 23 août 2024', 'dim. 23 août 2024'],
		]) {
			const date = `2024-08-23 ${/\d\d:\d\d/.exec(right)?.[0] ?? '00:00'}:00`; // (the clock in the text is that of UTC)
			expect([right, outcome(right), outcome(right, STRICT)]).toEqual([right, date, date]);
			expect([wrong, outcome(wrong), outcome(wrong, STRICT)]).toEqual([wrong, date, 'Invalid Date']);
		}
	});

	// "mar" is Tuesday in Spanish, Italian, French and Romanian, and March in many more languages
	test('one that is the name of a month as well, next to the name or the number of the month', () => {
		for (const [right, wrong, date, nextDate] of [
			['mar, 2 jul 2024', 'mar, 3 jul 2024', '2024-07-02 00:00:00', '2024-07-03 00:00:00'],
			['2 jul 2024 mar', '3 jul 2024 mar', '2024-07-02 00:00:00', '2024-07-03 00:00:00'],
			['mar. 2 juil. 2024', 'mar. 3 juil. 2024', '2024-07-02 00:00:00', '2024-07-03 00:00:00'],
			['mar 13.08.2024', 'mar 14.08.2024', '2024-08-13 00:00:00', '2024-08-14 00:00:00'],
			['Mar 2 Jan 2024', 'Mar 5 Jan 2024', '2024-01-02 00:00:00', '2024-01-05 00:00:00'],
			['2 Jan Mar 2024', '5 Jan Mar 2024', '2024-01-02 00:00:00', '2024-01-05 00:00:00'],
			['mar, 2 jul 2024 10:30', 'mar, 3 jul 2024 10:30', '2024-07-02 10:30:00', '2024-07-03 10:30:00'],
			['mar 12 mar 2024', 'mar 14 mar 2024', '2024-03-12 00:00:00', '2024-03-14 00:00:00'],
			['12 mars 2024 mar', '14 mars 2024 mar', '2024-03-12 00:00:00', '2024-03-14 00:00:00'],
		]) {
			expect([right, outcome(right), outcome(right, STRICT)]).toEqual([right, date, date]);
			expect([wrong, outcome(wrong), outcome(wrong, STRICT)]).toEqual([wrong, nextDate, 'Invalid Date']);
		}
	});

	test('the weekday belongs to the date in the text, not to the displayed one', () => {
		// 23:30 on Friday in New York is Saturday in Tokyo
		kk_date.config({ timezone: 'Asia/Tokyo' });
		expect(outcome('Fri, 23 Aug 2024 23:30:00 -0400', STRICT)).toBe('2024-08-24 12:30:00');
		expect(outcome('Sat, 23 Aug 2024 23:30:00 -0400', STRICT)).toBe('Invalid Date');
	});

	test('a name that is another day or a month in another language is no contradiction', () => {
		for (const [text, expected] of [
			['So, 25.08.2024', '2024-08-25'], // Sunday in German, Saturday in Czech
			['So, 24.08.2024', '2024-08-24'],
			['15 mar 2024', '2024-03-15'], // Tuesday in Spanish
			['1st Jan 2024', '2024-01-01'], // "st" is Wednesday in Czech
			['Jan 1, 2024 10:30 PM', '2024-01-01'],
		]) {
			expect(`${text} ${outcome(text, STRICT).slice(0, 10)}`).toBe(`${text} ${expected}`);
		}
	});

	test('what Date and format() print is read back', () => {
		for (let i = 0; i < 60; i++) {
			const date = new Date(2024, 0, 1 + 13 * i, 10, 30);
			for (const text of [date.toString(), date.toUTCString(), date.toISOString(), new kk_date(date).format('dddd, DD MMMM YYYY HH:mm')]) {
				expect(`${text} ${new kk_date(text, STRICT).getTime()}`).toBe(`${text} ${date.getTime()}`);
			}
		}
	});

	test('with a format that has no year, it is the weekday in the current year', () => {
		const date = moment();
		const text = date.format('DD MMMM dddd');
		expect(outcome(text, 'DD MMMM dddd', STRICT)).toBe(date.format('YYYY-MM-DD 00:00:00'));
		expect(
			outcome(date.format('DD MMMM [').concat(moment(date).add(1, 'day').format('dddd'), ']').replace(/[[\]]/g, ''), 'DD MMMM dddd', STRICT),
		).toBe('Invalid Date');
	});
});

describe('strict with a format follows moment strict', () => {
	const SAMPLES = {
		'YYYY-MM-DD': ['2026-02-28', '2026-02-29', '2024-02-29', '2026-13-01', '26-02-01'],
		'DD.MM.YYYY': ['31.04.2026', '30.04.2026', '04.01.24', '1.2.2024'],
		'YYYY-DD-MM': ['2026-30-02', '2026-28-02'],
		'DD/MM/YYYY': ['29/02/2023', '29/02/2024'],
		'HH:mm': ['23:59', '24:00', '25:00', '12:30:15'],
		'HH:mm:ss': ['24:00:00', '24:00:01', '29:00:00'],
		'hh:mm': ['12:30 PM', '13:30 PM', '00:30 AM'],
		'DD MMMM YYYY': ['31 April 2026', '30 April 2026', '30 Apr 2026', '30 Foo 2026', '1 April 2026'],
		'DD MMM YYYY': ['30 Apr 2026', '30 April 2026', '31 Apr 2026'],
		'dddd, DD MMMM YYYY': ['Friday, 23 August 2024', 'Monday, 23 August 2024'],
		'YYYY-MM-DD HH:mm:ss': ['2026-12-22 25:30:00', '2026-12-22 23:30:00', '2026-02-30 10:00:00'],
	};

	test.each(Object.keys(SAMPLES))('%s', (template) => {
		// kk-date's 'hh:mm' stands for 'hh:mm A'
		const reference = template === 'hh:mm' ? 'hh:mm A' : template;
		for (const text of SAMPLES[template]) {
			const expected = moment(text, reference, true);
			let actual = null;
			try {
				actual = new kk_date(text, template, STRICT).getTime();
			} catch (error) {
				expect(error.message).toMatch(/^Invalid (Date|format)/);
			}
			expect(`${text} ${actual}`).toBe(`${text} ${expected.isValid() ? expected.valueOf() : null}`);
		}
	});

	test('it agrees with isValid(text, format, true) for every predefined format', () => {
		const values = ['2024-02-29 23:59:59', '2023-08-05 07:08:09', '2024-12-31 00:00:00'].map((text) => moment(text));
		const wrong = [];
		let valid = 0;
		for (const template of Object.keys(format_types)) {
			for (const value of values) {
				const text = new kk_date(value.toDate()).format(template);
				// (also with another last digit; the texts of the other formats are below)
				for (const candidate of [String(text), String(text).replace(/\d(?=\D*$)/, '9')]) {
					// isValid() cannot know the year of a text without one. The constructor takes the current
					// year, in which the day has to exist and to be on the weekday the text names. (moment
					// reads "05 August Saturday" as a Wednesday: its own weekday is compared here.)
					let allowed = kk_date.isValid(candidate, template, true);
					if (allowed && !template.includes('YYYY') && template.includes('DD')) {
						const date = moment(candidate, template, true);
						allowed = date.isValid() && (!template.includes('dddd') || candidate.includes(date.format('dddd')));
					}
					valid += allowed ? 1 : 0;
					if (!outcome(candidate, template, STRICT).startsWith('Invalid') !== allowed) {
						wrong.push(`${template} "${candidate}": isValid ${allowed}, constructor ${outcome(candidate, template, STRICT)}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(valid).toBeGreaterThan(280);
	});

	test('a day the current month does not have is invalid without a month', () => {
		for (const [now, daysInMonth] of [
			[new Date(2024, 0, 17, 12), 31],
			[new Date(2024, 1, 15, 12), 29],
			[new Date(2023, 1, 15, 12), 28],
			[new Date(2024, 5, 15, 12), 30],
		]) {
			jest.setSystemTime(now);
			expect(moment().daysInMonth()).toBe(daysInMonth);
			for (const day of [28, 29, 30, 31]) {
				expect(`${day} ${!outcome(String(day), 'DD', STRICT).startsWith('Invalid')}`).toBe(`${day} ${day <= daysInMonth}`);
			}
		}
	});

	test('a bare weekday is a day of this week, also when the week reaches into another month', () => {
		const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
		try {
			// a Tuesday, a Sunday and a Saturday next to the ends of a month and a year
			for (const now of [new Date(2026, 11, 1, 12), new Date(2026, 7, 30, 12), new Date(2026, 0, 31, 12), new Date(2026, 11, 31, 12)]) {
				jest.setSystemTime(now);
				for (let weekStartDay = 0; weekStartDay <= 6; weekStartDay++) {
					kk_date.config({ weekStartDay });
					const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() - weekStartDay + 7) % 7));
					const read = DAYS.map((name) => new kk_date(name, 'ddd', STRICT).format('YYYY-MM-DD')).sort();
					// the seven days from the start of the week on, each on its own weekday
					const week = Array.from({ length: 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
					expect(read).toEqual(week.map((date) => moment(date).format('YYYY-MM-DD')));
					for (const date of week) {
						expect(new kk_date(DAYS[date.getDay()], 'ddd').format('YYYY-MM-DD')).toBe(moment(date).format('YYYY-MM-DD'));
					}
				}
			}
		} finally {
			kk_date.config({ weekStartDay: 0 });
		}
	});
});

describe('how strict is turned on', () => {
	test('true is short for { strict: true }, like the third argument of moment', () => {
		expect(outcome('2026-02-28 25:30', 'YYYY-MM-DD HH:mm', true)).toBe('Invalid Date');
		expect(outcome('2026-02-28 23:30', 'YYYY-MM-DD HH:mm', true)).toBe('2026-02-28 23:30:00');
		expect(outcome('2026-02-28 25:30', 'YYYY-MM-DD HH:mm', false)).toBe('2026-03-01 01:30:00');
	});

	test('the options can be the second argument', () => {
		expect(outcome('2026-02-28 25:30', STRICT)).toBe('Invalid Date');
		expect(outcome('2026-02-28 23:30', STRICT)).toBe('2026-02-28 23:30:00');
	});

	test('config({ strict: true }) is the default of every text, and an option overrides it', () => {
		kk_date.config({ strict: true });
		const text = '2026-02-28 25:30';
		expect(outcome(text)).toBe('Invalid Date');
		expect(outcome(text, 'YYYY-MM-DD HH:mm')).toBe('Invalid Date');
		expect(() => new kk_date('2026-02-01').isBefore(text)).toThrow('Invalid Date');
		expect(() => new kk_date('2026-02-01').diff(text, 'days')).toThrow('Invalid Date');
		expect(outcome(text, undefined, { strict: false })).toBe('2026-03-01 01:30:00');
		kk_date.config({ locale: 'en' }); // says nothing about strict
		expect(outcome(text)).toBe('Invalid Date');
		kk_date.config({ strict: false });
		expect(outcome(text)).toBe('2026-03-01 01:30:00');
	});

	test('anything but a boolean is an error', () => {
		for (const strict of ['true', '', 1, 0]) {
			expect(() => kk_date.config({ strict })).toThrow('strict must be a boolean');
			expect(() => new kk_date('2026-02-28', undefined, { strict })).toThrow('strict must be a boolean');
		}
		expect(outcome('2026-02-28 25:30')).toBe('2026-03-01 01:30:00');
	});

	test('a cached parse is only used for the same strictness', () => {
		kk_date.caching({ status: true });
		for (let i = 0; i < 3; i++) {
			expect(outcome('28.02.2026 25:30')).toBe('2026-03-01 01:30:00');
			expect(outcome('28.02.2026 25:30', undefined, STRICT)).toBe('Invalid Date');
			// (this was a Saturday)
			expect(outcome('28 February 2026 Sunday', 'DD MMMM YYYY dddd')).toBe('2026-02-28 00:00:00');
			expect(outcome('28 February 2026 Sunday', 'DD MMMM YYYY dddd', STRICT)).toBe('Invalid Date');
			expect(outcome('28.02.2026 10:00', undefined, STRICT)).toBe('2026-02-28 10:00:00');
		}
	});
});

// A strict parse rejects a date with the name of another weekday. But "Son", "to", "St" and "Paz" are one in some language
describe('strict: a label in front of a date is no weekday', () => {
	const days = [1, 2, 3, 4, 5, 6, 7]; // (January 2024 began with a Monday)
	const reads = (text) => {
		try {
			return new kk_date(text, { strict: true, timezone: 'UTC' }).format('YYYY-MM-DD');
		} catch (error) {
			return error.message;
		}
	};

	test('ordinary words, cities and ids of timezones, on every day of the week', () => {
		const cities = Intl.supportedValuesOf('timeZone').map((id) => id.split('/').pop().replace(/_/g, ' '));
		const labels = [
			'Son tarih:',
			'Due to',
			'St. Moritz:',
			'Do not open before',
			'Mi casa:',
			'Sat nav update:',
			'From Mr. Li:',
			...cities.map((city) => `${city}:`),
		];
		const wrong = labels.flatMap((label) => days.map((day) => `${label} 2024-01-0${day}`)).filter((text) => reads(text) !== text.slice(-10));
		expect(wrong).toEqual([]);
		const ids = Intl.supportedValuesOf('timeZone').flatMap((id) => [id, `[${id}]`, id.toLowerCase(), id.replace(/_/g, ' ')]);
		expect(ids.flatMap((id) => days.map((day) => `${id} 2024-01-0${day}`)).filter((text) => reads(text) !== text.slice(-10))).toEqual([]);
	});

	test('also with the month in front of the day', () => {
		expect(reads('Meeting Fri January 5, 2024')).toBe('2024-01-05');
		expect(reads('Son tarih: January 5, 2024')).toBe('2024-01-05');
		for (const text of [
			'Meeting Mon January 5, 2024',
			'Mon January 5, 2024',
			'Mon, Jan 5 2024',
			'Meeting Monday January 5, 2024',
			'Meeting Mon 5 January 2024',
		]) {
			expect(`${text}: ${reads(text)}`).toBe(`${text}: Invalid Date`);
		}
	});

	// ("St" is Wednesday in Czech, "to" Thursday in Danish, "Do" in German, and "So" Sunday)
	test('next to the whole name of the right day, the short words are none', () => {
		const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
		const texts = days.flatMap((day) => {
			const name = names[day - 1];
			return [`${name} St 2024-01-0${day}`, `${name} to 2024-01-0${day}`, `Do ${name} 2024-01-0${day}`, `So ${name} 2024-01-0${day}`];
		});
		expect(texts.map((text) => [text, reads(text)])).toEqual(texts.map((text) => [text, text.slice(-10)]));
		// the whole name of another one stays wrong
		const wrong = days.map((day) => `${names[day % 7]} St 2024-01-0${day}`);
		expect(wrong.map((text) => [text, reads(text)])).toEqual(wrong.map((text) => [text, 'Invalid Date']));
	});

	test('the name of another weekday is still wrong', () => {
		// 5 January 2024 was a Friday
		for (const front of [
			'Monday,',
			'Mon',
			'Mon:',
			'Meeting Monday',
			'Meeting Mon',
			'Monday meeting:',
			'Montag, den',
			'Mo, den',
			'Pazartesi',
			'Pzt',
			'La Paz Monday',
			'Europe/Berlin Monday',
		]) {
			expect(`${front}: ${reads(`${front} 2024-01-05`)}`).toBe(`${front}: Invalid Date`);
		}
		for (const front of [
			'Friday,',
			'Fri',
			'Fri:',
			'Meeting Friday',
			'Meeting Fri',
			'Friday meeting:',
			'Freitag, den',
			'Fr, den',
			'Cuma',
			'Cum',
			'La Paz Friday',
			'Europe/Berlin Friday',
		]) {
			expect(`${front}: ${reads(`${front} 2024-01-05`)}`).toBe(`${front}: 2024-01-05`);
		}
	});
});

// 5 August 2024 was a Monday. Up to three letters are an abbreviation in Turkish or Spanish, and the whole name of a day in Chinese, Japanese, Korean,
// Romanian and Amharic
describe('strict: a weekday behind a label', () => {
	const dateOf = (...args) => outcome(...args).replace(' 00:00:00', '');
	const checked = (texts) => texts.map((text) => [text, dateOf(text), dateOf(text, STRICT)]);

	test('a whole name counts, however short it is', () => {
		const wrong = [
			'日付: 金曜日 2024/08/05',
			'日付 金曜日 2024/08/05',
			'日期: 星期五 2024-08-05',
			'날짜: 금요일 2024-08-05',
			'Data: joi 05.08.2024',
			'ቀን: ዓርብ 05.08.2024',
			'Tarih: Çar 05.08.2024',
			'Дата: пт 05.08.2024',
			'Date: Friday 2024/08/05',
			'Friday (deadline): 2024-08-05',
		];
		expect(checked(wrong)).toEqual(wrong.map((text) => [text, '2024-08-05', 'Invalid Date']));
		const right = [
			'日付: 月曜日 2024/08/05',
			'日付 月曜日 2024/08/05',
			'日期: 星期一 2024-08-05',
			'날짜: 월요일 2024-08-05',
			'Data: luni 05.08.2024',
			'ቀን: ሰኞ 05.08.2024',
			'Дата: пн 05.08.2024',
			'Date: Monday 2024/08/05',
		];
		expect(checked(right)).toEqual(right.map((text) => [text, '2024-08-05', '2024-08-05']));
	});

	test('an abbreviation right in front of the date counts in the global language, like those of English', () => {
		for (const [locale, wrong, right] of [
			['tr', 'Tarih: Cum 05.08.2024', 'Tarih: Pzt 05.08.2024'],
			['tr', 'Son tarih Cum 05.08.2024', 'Son tarih Pzt 05.08.2024'],
			['es', 'Fecha: vie 05.08.2024', 'Fecha: lun 05.08.2024'],
			['es', 'Fecha: mar 05.08.2024', 'Fecha: lun 05.08.2024'],
			['fr', 'Date : ven. 05.08.2024', 'Date : lun. 05.08.2024'],
			['fr', 'Date : ven 05.08.2024', 'Date : lun 05.08.2024'],
			['de', 'Termin: Fr 05.08.2024', 'Termin: Mo 05.08.2024'],
			['nl', 'Datum: vr 05-08-2024', 'Datum: ma 05-08-2024'],
			['en', 'Meeting Fri. 05.08.2024', 'Meeting Mon. 05.08.2024'],
			['da', 'Dato: tirs 05.08.2024', 'Dato: man 05.08.2024'],
		]) {
			kk_date.config({ locale });
			expect([locale, ...checked([wrong, right])]).toEqual([locale, [wrong, '2024-08-05', 'Invalid Date'], [right, '2024-08-05', '2024-08-05']]);
		}
	});

	// ("po" is "after" in Czech and Monday, "do" "until" in Polish and Thursday in German, "Sul" "south" in Portuguese and Sunday in Breton)
	test('an everyday word stays a label', () => {
		for (const [locale, text] of [
			['cs', 'Platí po 06.08.2024'],
			['pl', 'Termin: do 06.08.2024'],
			['pt', 'Zona Sul 06.08.2024'],
			['tr', 'Son tarih: 06.08.2024'],
			['en', 'Due to 06.08.2024'],
			['en', 'La Paz: 06.08.2024'],
			['de', 'Son of Sam 06.08.2024'],
			['fr', 'Sat nav update: 06.08.2024'],
		]) {
			kk_date.config({ locale });
			expect([locale, ...checked([text])]).toEqual([locale, [text, '2024-08-06', '2024-08-06']]);
		}
	});
});

describe('strict: a weekday in parentheses', () => {
	test('has to be that of the date, like one without them', () => {
		kk_date.config({ timezone: 'UTC' }); // (one has an offset: in Honolulu, 10:30 +03:00 is the evening before)
		const spellings = [
			(name) => `2024-08-23 (${name})`,
			(name) => `23.08.2024(${name})`,
			(name) => `8/23/2024 (${name})`,
			(name) => `(${name}) 23 August 2024`,
			(name) => `August 23, 2024 (${name})`,
			(name) => `23 Aug 2024 (${name}) 10:30`,
			(name) => `2024-08-23 10:30 (${name})`,
			(name) => `2024-08-23 10:30:00 +03:00 (${name})`,
			(name) => `10:30 (${name}) 23.08.2024`,
			(name) => `2024-08-23 (${name}, holiday)`,
			(name) => `2024-08-23 (note) (${name})`,
			(name) => `2024/08/23（${name}）`,
			(name) => `2024-08-23 (${name}`,
		];
		const names = [
			['Friday', 'Monday'],
			['Fri', 'Mon'],
			['Fri.', 'Mon.'],
			['FRIDAY', 'MONDAY'],
			['Cuma', 'Pazartesi'],
			['vendredi', 'lundi'],
			['ven.', 'lun.'],
			['金', '月'],
			['금', '월'],
			['星期五', '星期一'],
			['sexta-feira', 'segunda-feira'],
			['Thứ Sáu', 'Thứ Hai'],
			['пт', 'пн'],
			['пятница', 'понедельник'],
		];
		for (const [right, wrong] of names) {
			const texts = spellings.map((textOf) => [textOf(right), textOf(wrong)]);
			const dates = texts.map(([text]) => [text, outcome(text), outcome(text, STRICT)]);
			expect(dates.filter(([, loose, strict]) => !loose.startsWith('2024-08-23') || strict !== loose)).toEqual([]);
			const mistaken = texts.map(([, text]) => [text, outcome(text).slice(0, 10), outcome(text, STRICT)]);
			expect(mistaken).toEqual(texts.map(([, text]) => [text, '2024-08-23', 'Invalid Date']));
		}
	});

	// '2024. 1. 2. (화)' is how Intl wrote { weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric' } up to CLDR 48
	test('as Intl writes it in Korean, for every day of a week', () => {
		const korean = new Intl.DateTimeFormat('ko', { weekday: 'short', timeZone: 'UTC' });
		const days = [1, 2, 3, 4, 5, 6, 7].map((day) => `2024. 1. ${day}. (${korean.format(Date.UTC(2024, 0, day))})`);
		expect(days[1]).toBe('2024. 1. 2. (화)');
		const options = { weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' };
		kk_date.config({ locale: 'ko' });
		expect(outcome(new Intl.DateTimeFormat('ko', options).format(Date.UTC(2024, 0, 2)), STRICT)).toBe('2024-01-02 00:00:00');
		for (const locale of ['ko', 'en']) {
			kk_date.config({ locale });
			expect(days.map((text) => outcome(text, STRICT))).toEqual([1, 2, 3, 4, 5, 6, 7].map((day) => `2024-01-0${day} 00:00:00`));
			const wrong = days.map((text, i) => text.replace(/\(.*\)/, /\(.*\)/.exec(days[(i + 1) % 7])[0]));
			expect(wrong.map((text) => [outcome(text), outcome(text, STRICT)])).toEqual(
				[1, 2, 3, 4, 5, 6, 7].map((day) => [`2024-01-0${day} 00:00:00`, 'Invalid Date']),
			);
		}
	});

	// (the short names of a language that is neither the global one nor that of the date: "min" is Sunday in Indonesian, "to" Thursday in Finnish)
	test('what is no weekday stays a remark', () => {
		const remarks =
			'note|week 32|min|to|son|sub|per|set|St|MA|PO|Anna|China|5|31 days|Mon, Wed, Fri|moved from Monday|not on Monday|Mon-Wed|Mon/Wed|Moon';
		for (const locale of ['en', 'de', 'ja']) {
			kk_date.config({ locale });
			const texts = remarks.split('|').map((remark) => `23.08.2024 (${remark})`);
			expect(texts.map((text) => [text, outcome(text, STRICT)])).toEqual(texts.map((text) => [text, '2024-08-23 00:00:00']));
			// (these months are the same in many languages, and one of them has the word)
			for (const [text, date] of [
				['15. Jan. 2024 (son)', '2024-01-15 00:00:00'],
				['15 april 2024 (min)', '2024-04-15 00:00:00'],
				['15 november 2024 (to)', '2024-11-15 00:00:00'],
				['jan. de 2024 (son)', '2024-01-01 00:00:00'],
			]) {
				expect([text, outcome(text), outcome(text, STRICT)]).toEqual([text, date, date]);
			}
		}
	});

	test('a short name counts in the global language and in that of the date', () => {
		for (const [locale, wrong, right] of [
			['id', '23.08.2024 (Min)', '23.08.2024 (Jum)'],
			['tr', '23.08.2024 (Pzt)', '23.08.2024 (Cum)'],
			['en', '23 août 2024 10:30 (lun)', '23 août 2024 10:30 (ven)'],
			['en', '23 Ağustos 2024 10:30 (Pzt)', '23 Ağustos 2024 10:30 (Cum)'],
			['de', '23.08.2024 (Mo)', '23.08.2024 (Fr)'],
		]) {
			kk_date.config({ locale });
			expect([wrong, outcome(wrong).slice(0, 10), outcome(wrong, STRICT)]).toEqual([wrong, '2024-08-23', 'Invalid Date']);
			expect([right, outcome(right, STRICT).slice(0, 10)]).toEqual([right, '2024-08-23']);
		}
	});

	// ("jeu", "sam" and "dim" are everyday words elsewhere, "mar" is a month as well)
	test('each of the seven in the language of the month, without the period Intl writes', () => {
		const MONTHS = { fr: 'août', pl: 'sierpnia', pt: 'janeiro', ro: 'ianuarie', is: 'janúar', tr: 'Ağustos' };
		for (const [locale, month] of Object.entries(MONTHS)) {
			const monthIndex = /^[ij]/.test(month) ? 0 : 7;
			const { format } = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
			const nameOf = (day) => format(Date.UTC(2024, monthIndex, day)).replace(/\.$/, '');
			const days = [19, 20, 21, 22, 23, 24, 25];
			const date = `2024-0${monthIndex + 1}`;
			const answers = days.flatMap((day) => [nameOf(day), nameOf(day + 1)].map((name) => outcome(`${day} ${month} 2024 10:30 (${name})`, STRICT)));
			expect([locale, ...answers]).toEqual([locale, ...days.flatMap((day) => [`${date}-${day} 10:30:00`, 'Invalid Date'])]);
		}
	});

	// ("(週一)" and "(周一)" were compared, and "(一)" was a remark, which is how most people write it. Intl prints it with { weekday: 'narrow' })
	describe('of one sign', () => {
		const DAYS = [19, 20, 21, 22, 23, 24, 25]; // of August 2024, from a Monday on
		const signsOf = (locale) => {
			const { format } = new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' });
			return DAYS.map((day) => format(Date.UTC(2024, 7, day)));
		};
		const NOTATIONS = [
			(day, name) => `2024-08-${day} (${name})`,
			(day, name) => `2024/08/${day}（${name}）`,
			(day, name) => `2024/8/${day}(${name}) 10:30`,
			(day, name) => `${day}.08.2024 ( ${name} )`,
			(day, name) => `2024-08-${day} (${name}, 10)`,
			(day, name) => `2024-08-${day} 10:30 +08:00 (${name})`,
			(day, name) => `2024年8月${day}日 (${name})`,
			(day, name) => `2024年8月${day}日（${name}） 10:30`,
		];
		/** [text, whether it is valid, and with strict] for each day next to each sign */
		const answers = (notations, signs) =>
			DAYS.flatMap((day) =>
				signs.flatMap((name) =>
					notations.map((textOf) => [
						textOf(day, name),
						outcome(textOf(day, name)) !== 'Invalid Date',
						outcome(textOf(day, name), STRICT) !== 'Invalid Date',
					]),
				),
			);
		const expected = (notations, signs, isRight) =>
			DAYS.flatMap((day, i) => signs.flatMap((name, j) => notations.map((textOf) => [textOf(day, name), true, isRight(i, j)])));

		test.each(['zh', 'zh-Hant', 'zh-HK', 'zh-TW', 'yue', 'ja', 'ko'])('in the global language: %s', (locale) => {
			kk_date.config({ locale, timezone: 'UTC' });
			const signs = signsOf(locale);
			expect(new Set(signs).size).toBe(7);
			expect(signs.every((name) => name.length === 1)).toBe(true);
			expect(answers(NOTATIONS, signs)).toEqual(expected(NOTATIONS, signs, (i, j) => i === j));
		});

		test('in that of the date, with the other short names of Chinese', () => {
			const notations = NOTATIONS.slice(-2);
			for (const locale of ['en', 'tr', 'ko', 'de']) {
				kk_date.config({ locale, timezone: 'UTC' });
				for (const signs of [signsOf('zh'), signsOf('zh').map((name) => `週${name}`), signsOf('zh').map((name) => `周${name}`), signsOf('ja')]) {
					expect(answers(notations, signs)).toEqual(expected(notations, signs, (i, j) => i === j));
				}
			}
		});

		test('everywhere else, they are a number', () => {
			const numbers = signsOf('zh').slice(0, 6);
			for (const [locale, notations] of [
				['en', NOTATIONS.slice(0, 6)],
				['tr', NOTATIONS.slice(0, 6)],
				['ko', NOTATIONS.slice(0, 6)],
				['ja', NOTATIONS], // (also in "2024年8月23日 (一)", which is Japanese there)
			]) {
				kk_date.config({ locale, timezone: 'UTC' });
				expect(answers(notations, numbers)).toEqual(expected(notations, numbers, () => true));
			}
			// (and these are none in Chinese either)
			kk_date.config({ locale: 'zh' });
			const others = ['七', '八', '十', '一二', '一/五', '上', '休', '1', '一, 二', '第一'];
			expect(answers(NOTATIONS.slice(0, 1), others)).toEqual(expected(NOTATIONS.slice(0, 1), others, () => true));
		});
	});

	// (the month was looked for in the English text that is read in the place of some dates: "Ağustos" had become "August", and "(Pzt)" was a remark)
	test('a short name in the language of the month, in every order of the date and with a timezone', () => {
		for (const [text, wrong, right] of [
			['23 Ağustos 2024', 'Pzt', 'Cum'],
			['Ağustos 23, 2024', 'Pzt', 'Cum'],
			['Ağustos 23, 2024 10:30', 'Pzt', 'Cum'],
			['Ağustos 23, 2024 10:30 UTC', 'Pzt', 'Cum'],
			['sierpnia 23, 2024', 'wt', 'pt'],
			['23 août 2024 à 10:30', 'lun', 'ven'],
		]) {
			expect(outcome(text)).toMatch(/^2024-08-23/);
			expect([wrong, outcome(`${text} (${wrong})`, STRICT)]).toEqual([wrong, 'Invalid Date']);
			expect([right, outcome(`${text} (${right})`, STRICT)]).toEqual([right, outcome(text)]);
			expect([wrong, outcome(`${text} (${wrong})`)]).toEqual([wrong, outcome(text)]);
		}
	});
});

// What the name of a day in a second language is worth depends on the text, and not on the language that happens to be set
describe('strict: the short names of dd', () => {
	test('"Th" is Thursday in English, whatever the global language is', () => {
		for (const locale of ['en', 'tr', 'de', 'ja', 'fr']) {
			kk_date.config({ locale });
			expect([locale, outcome('Th, 08 Feb 2024', STRICT), outcome('Th, 09 Feb 2024', STRICT), outcome('Th, 09 Feb 2024')]).toEqual([
				locale,
				'2024-02-08 00:00:00',
				'Invalid Date',
				'2024-02-09 00:00:00',
			]);
			const isValid = (text) => kk_date.isValid(text, 'dd, DD MMM YYYY', true);
			expect([locale, isValid('Th, 08 Feb 2024'), isValid('Th, 09 Feb 2024')]).toEqual([locale, true, false]);
		}
	});

	// (13 August 2024 was a Tuesday: "torek" in Slovenian. "to" is Thursday in Finnish, and "do" in German)
	test('those of the global language are right there', () => {
		for (const [locale, right, date, wrong, otherDate] of [
			['sl', 'to 13 avg. 2024', '2024-08-13 00:00:00', 'to 14 avg. 2024', '2024-08-14 00:00:00'],
			['gl', 'do 7 xan. 2024', '2024-01-07 00:00:00', 'do 8 xan. 2024', '2024-01-08 00:00:00'],
			['hr', 'su, 14 prosinca 2024', '2024-12-14 00:00:00', 'su, 16 prosinca 2024', '2024-12-16 00:00:00'],
			['fa', '۲ش 17.08.2026', '2026-08-17 00:00:00', '۳ش 17.08.2026', '2026-08-17 00:00:00'],
			['kea', 'Marsu di 2024', '2024-03-01 00:00:00'],
		]) {
			kk_date.config({ locale });
			expect([right, outcome(right), outcome(right, STRICT)]).toEqual([right, date, date]);
			if (wrong !== undefined) {
				expect([wrong, outcome(wrong), outcome(wrong, STRICT)]).toEqual([wrong, otherDate, 'Invalid Date']);
			}
		}
	});

	// "su" is Sunday in English and Saturday in Croatian: next to a Croatian month it is the latter
	test('and in the language of the month', () => {
		for (const [text, expected] of [
			['su, 14 prosinca 2024', '2024-12-14 00:00:00'],
			['14 prosinca 2024 su', '2024-12-14 00:00:00'],
			['su, 16 prosinca 2024', 'Invalid Date'],
			['Su, 15 December 2024', '2024-12-15 00:00:00'],
			['Su, 14 December 2024', 'Invalid Date'],
		]) {
			expect([text, outcome(text, STRICT)]).toEqual([text, expected]);
		}
	});
});

// "۲ش" is Monday in Persian, with the digit 2: the constructor reads what format('dd') prints
test('the days of the week with a number are read in front of a date', () => {
	// (17 August 2026 was a Monday)
	for (const locale of ['fa', 'ckb', 'vi']) {
		const wrong = [];
		for (const global of locale === 'vi' ? ['vi'] : [locale, 'en']) {
			for (const token of ['dd', 'ddd']) {
				for (let day = 16; day < 23; day++) {
					for (const format of [`${token} DD.MM.YYYY`, `${token}, YYYY-MM-DD HH:mm`]) {
						const date = `2026-08-${day} 00:00:00`;
						kk_date.config({ locale });
						const text = new kk_date(date).format(format);
						const other = new kk_date(`2026-08-${day === 16 ? 22 : day - 1}`).format(token);
						const mistaken = text.replace(new kk_date(date).format(token), other);
						kk_date.config({ locale: global });
						// (in another language, only the names with a number are compared: "ش" is Saturday)
						const isKnown = global === locale || token === 'ddd' || /^\p{Nd}/u.test(other);
						const outcomes = [outcome(text), outcome(text, STRICT), outcome(mistaken, STRICT)];
						if (outcomes.join() !== `${date},${date},${isKnown ? 'Invalid Date' : date}`) {
							wrong.push(`${global}: ${text}, ${mistaken}: ${outcomes}`);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
	}
	kk_date.config({ locale: 'vi' });
	for (const text of ['Thứ 3, 06/08/2024', 'T3 6/8/2024 10:30', 'T2 10:30', 'T2 2024']) {
		expect([text, outcome(text)]).toEqual([text, 'Invalid Date']);
	}
	for (const text of ['٢٣ August 2024x', '٢٠٢٤-٠٨-٢٣', '۲ش ۱۷.۰۸.۲۰۲۶', '۲۳ 5 January']) {
		expect([text, outcome(text)]).toEqual([text, 'Invalid Date']);
	}
});

describe('a boolean as the second argument', () => {
	// (moment has it behind the format only)
	test('true is short for { strict: true }', () => {
		for (const [text, expected] of [
			['2026-02-30', 'Invalid Date'],
			['30.02.2026 10:00', 'Invalid Date'],
			['2026-12-22 25:30', 'Invalid Date'],
			['Monday, 23 August 2024', 'Invalid Date'], // (a Friday)
			['2026-02-28', '2026-02-28 00:00:00'],
			['Friday, 23 August 2024', '2024-08-23 00:00:00'],
		]) {
			expect(`${text} ${outcome(text, true)}`).toBe(`${text} ${expected}`);
			expect(`${text} ${outcome(text, { strict: true })}`).toBe(`${text} ${expected}`);
		}
	});

	test('false is short for { strict: false }, also when config() says otherwise', () => {
		expect(outcome('2026-02-28 25:30', false)).toBe('2026-03-01 01:30:00');
		kk_date.config({ strict: true });
		expect(outcome('2026-02-28 25:30')).toBe('Invalid Date');
		expect(outcome('2026-02-28 25:30', false)).toBe('2026-03-01 01:30:00');
	});
});

// Most texts of a format are none of another one. But "05" is a day, a month, an hour, a minute and a second, and "2023-08-05" is the
// text of two formats, of different days
describe('strict: every format reads the texts of all others like moment strict', () => {
	const FORMATS = Object.keys(format_types);
	// (without A, kk-date's hh stands for "hh:mm A")
	const forMoment = (format) => (format.startsWith('hh') ? `${format} A` : format);

	// (not in August: in Estonian, older versions of Intl have no shorter name for it, so that it is one of MMM)
	test.each(['2023-10-05 07:08:09', '2024-12-28 23:59:59'])('%s', (time) => {
		const date = moment(time);
		// what a text leaves out is that of today
		jest.useFakeTimers({ now: date.valueOf() });
		const wrong = [];
		let valid = 0;
		for (const text of new Set(FORMATS.map((format) => date.format(forMoment(format))))) {
			for (const format of FORMATS) {
				const reference = moment(text, forMoment(format), true);
				const expected = reference.isValid() ? reference.format('YYYY-MM-DD HH:mm:ss') : null;
				const actual = outcome(text, format, { strict: true });
				valid += expected === null ? 0 : 1;
				if (expected === null ? !actual.startsWith('Invalid') : actual !== expected) {
					wrong.push(`"${text}" ${format}: ${actual}, moment ${expected}`);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(valid).toBeGreaterThan(FORMATS.length);
	});
});

// Before 1900 there were local times further from UTC than 14 hours (Manila), so an offset like that is one. isValid() and strict do not take it
test('strict: an offset of more than 14 hours is none in the 19th century either, in every notation', () => {
	const NOTATIONS = [
		(offset) => `1850-08-23 10:30 ${offset}`,
		(offset) => `1850-08-23T10:30${offset}`,
		(offset) => `23.08.1850 10:30 ${offset}`,
		(offset) => `8/23/1850 10:30 ${offset}`,
		(offset) => `23 August 1850 10:30 ${offset}`,
		(offset) => `August 23, 1850 10:30 ${offset}`,
		(offset) => `Fri, 23 Aug 1850 10:30:00 ${offset}`,
		(offset) => `Cuma, 23 Ağustos 1850 10:30 ${offset}`,
	];
	const outcome = (text, options) => {
		try {
			return new kk_date(text, options).toISOString();
		} catch (error) {
			return error.message;
		}
	};
	const wrong = [];
	for (const [offset, minutes] of [
		['+14:00', 840],
		['-14:00', -840],
		['+14:01', 841],
		['+15:00', 900],
		['-15:56', -956],
		['+23:59', 1439],
	]) {
		const isOne = Math.abs(minutes) <= 14 * 60;
		const instant = new Date(Date.UTC(1850, 7, 23, 10, 30) - minutes * 60000).toISOString();
		expect(kk_date.isValid(`1850-08-23 10:30 ${offset}`, 'YYYY-MM-DD HH:mm Z', true)).toBe(isOne);
		for (const notation of NOTATIONS) {
			const text = notation(offset);
			const found = [outcome(text), outcome(text, { strict: true })];
			if (found[0] !== instant || found[1] !== (isOne ? instant : 'Invalid Date')) {
				wrong.push([text, ...found]);
			}
		}
	}
	expect(wrong).toEqual([]);
});
