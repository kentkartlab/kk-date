const { describe, test, expect, beforeEach, afterEach } = require('@jest/globals');
const { Temporal } = require('@js-temporal/polyfill');
const kk_date = require('../index');
const { common_languages, other_languages, format_types } = require('../constants');

// A text with a day its month does not have (30 February, 31 April) is no date, in any notation, with every option and in every function. Date makes
// one of the next month of it, and up to 5.2.0 so did kk-date. Which days there are is asked of Temporal.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';
const NOW = Date.UTC(2026, 5, 15, 12);
const YEARS = [1900, 2000, 2023, 2024];
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

function reset() {
	kk_date.caching({ status: false });
	kk_date.config({ timezone: 'UTC', locale: 'en', strict: false, disambiguation: 'compatible' });
}
beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
	reset();
});
afterEach(() => {
	jest.useRealTimers();
	reset();
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
});

/** '2024-08-23T10:30:00', or the message of the error */
function read(...args) {
	try {
		return new kk_date(...args).toISOString().slice(0, 19);
	} catch ({ message }) {
		return message;
	}
}

const pad = (n) => String(n).padStart(2, '0');
const exists = (year, month, day) => {
	try {
		return Boolean(Temporal.PlainDate.from({ year, month, day }, { overflow: 'reject' }));
	} catch {
		return false;
	}
};
const lastDayOf = (year, month) => Temporal.PlainYearMonth.from({ year, month }).daysInMonth;
/** What a text with this day is: the date at this time, or none */
const expected = (year, month, day, time = '00:00') =>
	exists(year, month, day) ? Temporal.PlainDate.from({ year, month, day }).toPlainDateTime(time).toString() : INVALID;
const weekdayOf = (year, month, day, locale = 'en', weekday = 'long') =>
	new Intl.DateTimeFormat(locale, { weekday, timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, day)));
const nameOf = (month, locale, options) =>
	new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC', calendar: 'gregory' })
		.formatToParts(new Date(Date.UTC(2024, month - 1, 5)))
		.find(({ type }) => type === 'month').value;
const LONG = MONTHS.map((month) => nameOf(month, 'en', { month: 'long' }));
const SHORT = MONTHS.map((month) => nameOf(month, 'en', { month: 'short' }));

describe('the 28th to the 32nd of every month, in notations without a format', () => {
	// name: [the text, the time it has]
	const NOTATIONS = {
		'YYYY-MM-DD': [(y, m, d) => `${y}-${pad(m)}-${pad(d)}`],
		'YYYY-M-D': [(y, m, d) => `${y}-${m}-${d}`],
		'YYYY.MM.DD': [(y, m, d) => `${y}.${pad(m)}.${pad(d)}`],
		'YYYY/MM/DD': [(y, m, d) => `${y}/${pad(m)}/${pad(d)}`],
		YYYYMMDD: [(y, m, d) => `${y}${pad(m)}${pad(d)}`],
		YYYYMMDDHHmmss: [(y, m, d) => `${y}${pad(m)}${pad(d)}103000`, '10:30'],
		'DD.MM.YYYY': [(y, m, d) => `${pad(d)}.${pad(m)}.${y}`],
		'D.M.YYYY': [(y, m, d) => `${d}.${m}.${y}`],
		'DD-MM-YYYY': [(y, m, d) => `${pad(d)}-${pad(m)}-${y}`],
		'DD.MM.YYYY HH:mm': [(y, m, d) => `${pad(d)}.${pad(m)}.${y} 10:30`, '10:30'],
		'DD MM YYYY': [(y, m, d) => `${pad(d)} ${pad(m)} ${y}`],
		'M/D/YYYY': [(y, m, d) => `${m}/${d}/${y}`],
		'M/D/YYYY h:mm A': [(y, m, d) => `${m}/${d}/${y} 2:30 PM`, '14:30'],
		'YYYY-MM-DD HH:mm': [(y, m, d) => `${y}-${pad(m)}-${pad(d)} 10:30`, '10:30'],
		'the time in front': [(y, m, d) => `10:30 ${y}-${pad(m)}-${pad(d)}`, '10:30'],
		'ISO 8601, local': [(y, m, d) => `${y}-${pad(m)}-${pad(d)}T10:30`, '10:30'],
		'ISO 8601, local, with seconds': [(y, m, d) => `${y}-${pad(m)}-${pad(d)}T10:30:00`, '10:30'],
		'ISO 8601, UTC': [(y, m, d) => `${y}-${pad(m)}-${pad(d)}T10:30:00Z`, '10:30'],
		'ISO 8601, UTC, with milliseconds': [(y, m, d) => `${y}-${pad(m)}-${pad(d)}T10:30:00.000Z`, '10:30'],
		'ISO 8601, UTC, without seconds': [(y, m, d) => `${y}-${pad(m)}-${pad(d)}T10:30Z`, '10:30'],
		'ISO 8601, with an offset': [(y, m, d) => `${y}-${pad(m)}-${pad(d)}T13:30:00+03:00`, '10:30'],
		'ISO 8601, without separators': [(y, m, d) => `${y}${pad(m)}${pad(d)}T103000Z`, '10:30'],
		'ISO 8601, 24:00': [(y, m, d) => `${y}-${pad(m)}-${pad(d)}T24:00`, '24:00'],
		'RFC 9557': [(y, m, d) => `${y}-${pad(m)}-${pad(d)}T10:30[Etc/UTC]`, '10:30'],
		'a space and an offset': [(y, m, d) => `${y}-${pad(m)}-${pad(d)} 13:30:00 +0300`, '10:30'],
		'a space and a timezone': [(y, m, d) => `${y}-${pad(m)}-${pad(d)} 10:30 UTC`, '10:30'],
		'a timezone in parentheses': [(y, m, d) => `${y}-${pad(m)}-${pad(d)} 13:30 (GMT+3)`, '10:30'],
		'log4j, with a comma': [(y, m, d) => `${y}-${pad(m)}-${pad(d)} 10:30:00,123`, '10:30'],
		photos: [(y, m, d) => `${y}:${pad(m)}:${pad(d)} 10:30:00`, '10:30'],
		'web servers': [(y, m, d) => `${pad(d)}/${SHORT[m - 1]}/${y}:10:30:00 +0000`, '10:30'],
		'Date#toString()': [(y, m, d) => `${weekdayOf(y, m, d, 'en', 'short')} ${SHORT[m - 1]} ${pad(d)} ${y} 13:30:00 GMT+0300 (GMT+03:00)`, '10:30'],
		'RFC 2822': [(y, m, d) => `${weekdayOf(y, m, d, 'en', 'short')}, ${pad(d)} ${SHORT[m - 1]} ${y} 10:30:00 GMT`, '10:30'],
		'DD MMMM YYYY': [(y, m, d) => `${d} ${LONG[m - 1]} ${y}`],
		'MMMM D, YYYY': [(y, m, d) => `${LONG[m - 1]} ${d}, ${y}`],
		'MMM D YYYY h:mmA': [(y, m, d) => `${SHORT[m - 1]} ${d} ${y} 10:30AM`, '10:30'],
		'YYYY MMM DD': [(y, m, d) => `${y} ${SHORT[m - 1]} ${d}`],
		'DD-MMM-YYYY': [(y, m, d) => `${d}-${SHORT[m - 1]}-${y}`],
		'D. MMMM YYYY': [(y, m, d) => `${d}. ${LONG[m - 1]} ${y}`],
		'D MMMM YYYY HH:mm': [(y, m, d) => `${d} ${LONG[m - 1]} ${y} 10:30`, '10:30'],
		'dddd, D MMMM YYYY': [(y, m, d) => `${weekdayOf(y, m, d)}, ${d} ${LONG[m - 1]} ${y}`],
		'D MMMM YYYY dddd': [(y, m, d) => `${d} ${LONG[m - 1]} ${y} ${weekdayOf(y, m, d)}`],
		'D MMMM dddd, YYYY': [(y, m, d) => `${pad(d)} ${LONG[m - 1]} ${weekdayOf(y, m, d)}, ${y}`],
		'a weekday in parentheses': [(y, m, d) => `${y}-${pad(m)}-${pad(d)} (${weekdayOf(y, m, d)})`],
		'a weekday behind it': [(y, m, d) => `${pad(d)}.${pad(m)}.${y} ${weekdayOf(y, m, d)}`],
		'quotation marks': [(y, m, d) => `"${y}-${pad(m)}-${pad(d)} 10:30:00"`, '10:30'],
		'a label': [(y, m, d) => `Date: ${y}-${pad(m)}-${pad(d)}`],
		'white space': [(y, m, d) => ` ${y}-${pad(m)}-${pad(d)}\n`],
	};

	test.each(Object.entries(NOTATIONS))('%s', (_name, [spell, time]) => {
		const wrong = [];
		let refused = 0;
		for (const year of YEARS) {
			for (const month of MONTHS) {
				for (let day = 28; day <= 32; day++) {
					const text = spell(year, month, day);
					const right = expected(year, month, day, time === '24:00' ? '00:00' : time);
					const date = time === '24:00' && right !== INVALID ? Temporal.PlainDateTime.from(right).add({ days: 1 }).toString() : right;
					refused += date === INVALID ? 1 : 0;
					for (const options of [undefined, { strict: true }]) {
						const found = read(text, options);
						if (found !== date) {
							wrong.push(`${text} ${JSON.stringify(options)}: ${found}, ${date}`);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		// four months of 30 days and February in each year, and the 32nd of all of them
		expect(refused).toBe(4 * 4 + (3 + 2 + 3 + 2) + 4 * 12);
	});

	test('with two digits of the year, which are behind the day, or in front of the month when they are no day', () => {
		const wrong = [];
		for (const year of [2023, 2024]) {
			for (const month of MONTHS) {
				for (const day of [28, 29, 30, 31]) {
					const [yy, mm, dd] = [pad(year % 100), pad(month), pad(day)];
					for (const text of [`${dd}.${mm}.${yy}`, `${dd}-${mm}-${yy}`, `${month}/${day}/${yy}`, `${day} ${SHORT[month - 1]} ${yy}`]) {
						for (const [behind, time] of [
							['', '00:00'],
							[' 10:30', '10:30'],
						]) {
							const date = expected(year, month, day, time);
							if (read(text + behind) !== date) {
								wrong.push(`${text}${behind}: ${read(text + behind)}, ${date}`);
							}
						}
					}
					const inFront = expected(1961, month, day);
					for (const sign of ['.', '-', '/']) {
						const text = ['61', mm, dd].join(sign);
						if (read(text) !== inFront) {
							wrong.push(`${text}: ${read(text)}, ${inFront}`);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
	});

	// (29 February is a date of some years only)
	test.each([
		[2026, INVALID],
		[2028, '2028-02-29T00:00:00'],
	])('without a year, it has to be a day of this one: %i', (year, leapDay) => {
		jest.setSystemTime(Date.UTC(year, 5, 15, 12));
		for (const text of ['29 February', '29 Feb', 'Feb 29', 'February 29', '29 Şubat']) {
			expect([text, read(text)]).toEqual([text, leapDay]);
		}
		for (const text of ['30 February', 'Feb 30', '31 April', '31 Nisan', 'Apr 31 10:30']) {
			expect([text, read(text)]).toEqual([text, INVALID]);
		}
		expect(read('30 April')).toBe(`${year}-04-30T00:00:00`);
	});

	test('no other order is guessed for it', () => {
		for (const text of ['2026-31-04', '2024-30-02', '2024-31-02', '31/04/2024', '30/2/2024', '04-31-2024', '30.02.24', '31-04-24', '99-02-30']) {
			expect([text, read(text)]).toEqual([text, INVALID]);
		}
		// (the day and the month in the other order, of a date there is)
		expect([read('2026-13-01'), read('2024-30-04'), read('12.25.2024')]).toEqual([
			'2026-01-13T00:00:00',
			'2024-04-30T00:00:00',
			'2024-12-25T00:00:00',
		]);
	});
});

// Date takes 32 to 99, and 00, for the year, where 1 to 31 are the day: "31 Jan 23" is 31 January 2023, and "32 Jan 23 10:30" was 23 January 2032. (No
// program writes two digits of a year there. PostgreSQL reads them only in its mode for it, too)
describe('a 32nd in front of the name of a month is a wrong day, and no year', () => {
	const DATES = {
		spaces: (first, month) => `${first} ${month} 23`,
		dashes: (first, month) => `${first}-${month}-23`,
		slashes: (first, month) => `${first}/${month}/23`,
		dots: (first, month) => `${first}.${month}.23`,
		'a period': (first, month) => `${first}. ${month} 23`,
		'two periods, as in Hungarian': (first, month) => `${first}. ${month} 23.`,
		nothing: (first, month) => `${first}${month}23`,
		'a comma': (first, month) => `${first}, ${month} 23`,
		'an apostrophe': (first, month) => `'${first} ${month} 23`,
		'the day between them': (first, month) => `${first} 23 ${month}`,
	};
	const AROUND = [
		...['@', '@ 10:30', '@ 10:30:15', '@ 2:30 PM', '@T10:30', '10:30 @', '10:30, @', '@:10:30:00', '@:10:30:00 +0300', '"@ 10:30"', '@ (x)'],
		...[
			'@ UTC',
			'@ 10:30 GMT',
			'@ 10:30 +03:00',
			'@ 10:30 EST',
			'@ (UTC)',
			'Mon @',
			'Mon @ 10:30',
			'Friday, @ 10:30',
			'@ (Friday)',
			'@ Fri',
			'Date: @',
		],
	];

	test.each(Object.entries(DATES))('with %s', (_name, spell) => {
		const taken = [];
		for (const first of ['00', '32', '45', '68', '99']) {
			for (const month of ['Jan', 'January', 'AUG', 'Ağustos', 'août', 'január', 'мая', 'tháng 1']) {
				for (const around of AROUND) {
					const text = around.replace('@', spell(first, month));
					for (const options of [undefined, { strict: true }]) {
						if (read(text, options) !== INVALID) {
							taken.push([text, read(text, options)]);
						}
					}
				}
			}
		}
		expect(taken).toEqual([]);
	});

	test('in every common language', () => {
		const wrong = [];
		const languages = new Set();
		for (const locale of common_languages) {
			kk_date.config({ locale });
			for (const month of MONTHS) {
				const name = nameOf(month, locale, { day: 'numeric', month: 'long' });
				if (!/\p{L}/u.test(name)) {
					continue; // (Chinese and a few others have a number there: "32 1 23" is a date in numbers)
				}
				languages.add(locale);
				for (const text of [`32 ${name} 23`, `32 ${name} 23 10:30`, `99-${name}-23 UTC`, `00. ${name} 23. 10:30`]) {
					if (read(text) !== INVALID) {
						wrong.push([locale, text, read(text)]);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(languages.size).toBeGreaterThan(75);
	});

	test('the year behind the day is read, and so is one of four digits in front', () => {
		for (const [text, date] of [
			['31 Jan 23 10:30', '2023-01-31T10:30:00'],
			['31-Jan-23', '2023-01-31T00:00:00'],
			['23 Jan 32 10:30', '2032-01-23T10:30:00'],
			['23-Jan-99', '1999-01-23T00:00:00'],
			['Jan 23 32', '2032-01-23T00:00:00'], // ("Jan 23, 32" is what SQL Server writes with its style 7)
			['Jan 23, 32 10:30', '2032-01-23T10:30:00'],
			["23 Jan '32", '2032-01-23T00:00:00'],
			['2032 Jan 23 10:30', '2032-01-23T10:30:00'],
			['2032-Jan-23', '2032-01-23T00:00:00'],
			['2032. január 23. 10:30', '2032-01-23T10:30:00'],
			['2032 tháng 1 23', '2032-01-23T00:00:00'],
			['32.01.23', '2032-01-23T00:00:00'], // (numbers alone have no other order that is a date)
			['99-01-23 10:30', '1999-01-23T10:30:00'],
		]) {
			expect([text, read(text), read(text, { strict: true })]).toEqual([text, date, date]);
		}
	});

	test('with a format, it is the year the format says', () => {
		expect(read('32-Jan-23', 'YY-MMM-DD')).toBe('2032-01-23T00:00:00');
		expect(read('99 Jan 23 10:30', 'YY MMM DD HH:mm')).toBe('1999-01-23T10:30:00');
		// (what Intl prints in Hungarian with { year: '2-digit', month: 'long', day: 'numeric' })
		for (const ms of [Date.UTC(1999, 0, 23), Date.UTC(2024, 2, 5), Date.UTC(2032, 11, 31)]) {
			const text = new Intl.DateTimeFormat('hu', { year: '2-digit', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(ms);
			expect([text, read(text, 'YY. MMMM D.')]).toEqual([text, new Date(ms).toISOString().slice(0, 19)]);
		}
	});
});

describe('in every language', () => {
	// the months Date makes another date of a 31st
	const SHORT_MONTHS = [2, 4, 6, 9, 11];

	// for a language the last day of each of these months, which is read, and the day behind it
	function daysOf(locale, years, notations) {
		const wrong = [];
		let pairs = 0;
		kk_date.config({ locale });
		for (const year of years) {
			for (const month of SHORT_MONTHS) {
				const name = nameOf(month, locale, { day: 'numeric', month: 'long' });
				const last = lastDayOf(year, month);
				for (const [spell, time] of notations) {
					const [text, none] = [last, last + 1].map((day) => spell(day, name, year, () => weekdayOf(year, month, day, locale)));
					const date = read(text);
					if (date === INVALID) {
						continue; // (a notation of another language need not be read, as the month in front of the day. Then it does not count)
					}
					pairs++;
					if (date !== expected(year, month, last, time) || read(none) !== INVALID) {
						wrong.push([locale, text, date, none, read(none)]);
					}
				}
			}
		}
		return { locale, wrong, pairs };
	}

	const NOTATIONS = [
		[(day, month, year) => `${day} ${month} ${year}`, '00:00'],
		[(day, month, year) => `${day} ${month} ${year} 10:30 GMT`, '10:30'],
		[(day, month, year, weekday) => `${weekday()}, ${day} ${month} ${year} 10:30`, '10:30'],
		[(day, month, year, weekday) => `${day} ${month} ${year} (${weekday()})`, '00:00'],
		[(day, month, year) => `${month} ${day}, ${year} 2:30 PM`, '14:30'],
	];

	test.each([
		['the common ones', common_languages, [2023, 2024], NOTATIONS],
		['the others', other_languages, [2023], NOTATIONS.slice(0, 2)],
	])('%s', (_name, languages, years, notations) => {
		const results = languages.map((locale) => daysOf(locale, years, notations));
		expect(results.flatMap(({ wrong }) => wrong)).toEqual([]);
		// (in every language, one of two notations at least was read for each month)
		const fewest = (years.length * SHORT_MONTHS.length * notations.length) / 2;
		expect(results.filter(({ pairs }) => pairs < fewest).map(({ locale, pairs }) => [locale, pairs])).toEqual([]);
	});

	test('a name of two months stands for the one that has the day', () => {
		// listopad is October in Croatian and November in Polish, lis the same in short
		expect(read('31 listopada 2024')).toBe('2024-10-31T00:00:00');
		expect(read('31 listopada 2024 10:30')).toBe('2024-10-31T10:30:00');
		expect(read('31 listopada 2024 10:30 GMT')).toBe('2024-10-31T10:30:00');
		// only Polish has this weekday, and November no 31st
		expect([read('czwartek, 31 listopada 2024'), read('czwartek, 31 listopada 2024 10:30 GMT')]).toEqual([INVALID, INVALID]);
		kk_date.config({ locale: 'pl' });
		expect([read('30 listopada 2024'), read('31 listopada 2024')]).toEqual(['2024-11-30T00:00:00', INVALID]);
		// lip is June in Croatian, and July in Polish: the weekday in the remark says which, and the first reading of the date alone does not count
		kk_date.config({ locale: 'hr' });
		for (const options of [undefined, { strict: true }]) {
			expect([read('31 lip 2024', options), read('31 lip 2024 (środa)', options)]).toEqual([INVALID, '2024-07-31T00:00:00']);
			expect(read('10:30, 31 lip 2024 (środa)', options)).toBe('2024-07-31T10:30:00');
			// (and a Sunday in Czech, in which lis is November)
			expect(read('31 lis 2024 (neděle)', options)).toBe(INVALID);
		}
	});
});

describe('with a format', () => {
	// every predefined format with a day, and some that are not predefined
	const FORMATS = Object.keys(format_types).filter((template) => /D/.test(template));
	const OTHERS = [
		'DD/MM/YYYY HH:mm',
		'D.M.YYYY',
		'YYYY/MM/DD',
		'MMMM D, YYYY',
		'YY-MM-DD',
		'D MMMM',
		'dddd, D. MMMM YYYY h:mm A',
		'YYYY-M-D HH:mm Z',
	];

	function spell(template, year, month, day) {
		const parts = {
			YYYY: year,
			YY: pad(year % 100),
			MMMM: LONG[month - 1],
			MMM: SHORT[month - 1],
			MM: pad(month),
			M: month,
			Do: `${day}${['th', 'st', 'nd', 'rd'][day % 10 > 3 || day === 11 ? 0 : day % 10]}`,
			DD: pad(day),
			D: day,
			dddd: weekdayOf(year, month, day),
			HH: '10',
			h: '10',
			mm: '30',
			ss: '00',
			A: 'AM',
			Z: '+00:00',
			T: 'T',
		};
		return template.replace(/YYYY|YY|MMMM|MMM|MM|M|Do|DD|D|dddd|HH|h|mm|ss|A|Z/g, (token) => parts[token]);
	}

	test('there are as many predefined formats as the guide lists', () => {
		expect(FORMATS.length).toBe(8 + 14 + 11 + 4);
	});

	test.each([...FORMATS, ...OTHERS])('%s', (template) => {
		const wrong = [];
		let refused = 0;
		for (const year of [2023, 2024]) {
			for (const month of MONTHS) {
				// (what a format does not have is that of today)
				jest.setSystemTime(Date.UTC(year, month - 1, 15, 12));
				for (const day of [28, 29, 30, 31]) {
					const text = spell(template, year, month, day);
					const date = expected(year, month, day, template.includes('mm') ? '10:30' : template.includes('HH') ? '10:00' : undefined);
					refused += date === INVALID ? 1 : 0;
					for (const options of [undefined, { strict: true }]) {
						const found = read(text, template, options);
						if (found !== date) {
							wrong.push(`${text}: ${found}, ${date}`);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(refused).toBe(4 * 2 + 3 + 2);
	});

	test('isValid() looks at the form, unless it is strict: the constructor refuses more', () => {
		for (const [text, template] of [
			['2026-02-30', 'YYYY-MM-DD'],
			['30.02.2026 10:30', 'DD.MM.YYYY HH:mm'],
			['30 February 2026', 'DD MMMM YYYY'],
			['30/02/2026 10:30', 'DD/MM/YYYY HH:mm'],
		]) {
			expect([text, kk_date.isValid(text, template), kk_date.isValid(text, template, true)]).toEqual([text, true, false]);
			expect([text, read(text, template)]).toEqual([text, INVALID]);
		}
	});
});

describe('wherever a text is read', () => {
	const NO_DATES = ['2026-02-30', '2026-04-31T10:30:00Z', '30.02.2026 10:30', '30 February 2026', '30 Şubat 2026 10:30 GMT'];
	const DATE = '2026-02-10T10:30:00.000Z';

	const USES = {
		isBefore: (date, text) => date.isBefore(text),
		isAfter: (date, text) => date.isAfter(text),
		isSame: (date, text) => date.isSame(text),
		isSameOrBefore: (date, text) => date.isSameOrBefore(text),
		isSameOrAfter: (date, text) => date.isSameOrAfter(text),
		'isBetween, start': (date, text) => date.isBetween(text, '2026-12-01'),
		'isBetween, end': (date, text) => date.isBetween('2026-01-01', text),
		'isBetween, with a unit': (date, text) => date.isBetween('2026-01-01', text, 'days'),
		diff: (date, text) => date.diff(text, 'days'),
		'diff, decimals': (date, text) => date.diff(text, 'months', true),
		diff_range: (date, text) => date.diff_range(text, 'days'),
		'the class of dates that do not change': (_date, text) => new kk_date.immutable(text),
		'kk_date.isDST()': (_date, text) => kk_date.isDST('Europe/Berlin', text),
		'kk_date.getTimezoneOffset()': (_date, text) => kk_date.getTimezoneOffset('Europe/Berlin', text),
		'kk_date.getTimezoneInfo()': (_date, text) => kk_date.getTimezoneInfo('Europe/Berlin', text),
		'kk_date.getTimezoneAbbreviation()': (_date, text) => kk_date.getTimezoneAbbreviation('Europe/Berlin', text),
		'kk_date.convertToTimezone()': (_date, text) => kk_date.convertToTimezone(text, 'UTC', 'Europe/Berlin'),
		'an object with this text': (_date, text) => new kk_date({ toString: () => text }),
		'a String object': (_date, text) => new kk_date(new String(text)),
	};

	test.each(Object.entries(USES))('%s', (_name, use) => {
		for (const text of NO_DATES) {
			const date = new kk_date(DATE);
			expect(() => use(date, text)).toThrow(/^Invalid Date$/);
			// the instance stays as it was, and the next text is read
			expect(date.toISOString()).toBe(DATE);
			expect(read('2026-02-28')).toBe('2026-02-28T00:00:00');
			expect(() => use(date, '2026-02-28')).not.toThrow();
		}
	});

	test.each([
		['a timezone', { timezone: 'Europe/Istanbul' }],
		['a timezone and disambiguation', { timezone: 'America/New_York', disambiguation: 'later' }],
		['disambiguation: reject', { disambiguation: 'reject' }],
		['strict: false', { strict: false }],
	])('with the option %s', (_name, options) => {
		for (const text of NO_DATES) {
			expect([text, read(text, options)]).toEqual([text, INVALID]);
		}
	});

	test('with other global settings', () => {
		for (const timezone of ['Asia/Tokyo', 'Pacific/Apia', 'America/Sao_Paulo', SYSTEM_TIMEZONE]) {
			kk_date.config({ timezone });
			for (const text of NO_DATES) {
				expect([timezone, text, read(text)]).toEqual([timezone, text, INVALID]);
			}
		}
	});

	test('with the cache, which keeps nothing of it', () => {
		kk_date.caching({ status: true });
		for (let i = 0; i < 3; i++) {
			for (const text of NO_DATES) {
				expect([text, read(text)]).toEqual([text, INVALID]);
				expect([text, read(text, { strict: true })]).toEqual([text, INVALID]);
			}
			expect(read('30.02.2026 10:30', 'DD.MM.YYYY HH:mm')).toBe(INVALID);
		}
		expect(kk_date.caching_status()).toMatchObject({ cacheSize: 0, totalHits: 0 });
		// (29 February without a year is only kept for this one)
		jest.setSystemTime(Date.UTC(2028, 1, 29, 12));
		expect([read('29 February'), read('29 February')]).toEqual(Array(2).fill('2028-02-29T00:00:00'));
		expect(kk_date.caching_status()).toMatchObject({ cacheSize: 1, totalHits: 1 });
		jest.setSystemTime(Date.UTC(2029, 1, 28, 12));
		expect(read('29 February')).toBe(INVALID);
	});

	test('after prepare()', () => {
		kk_date.prepare({ timezones: ['Europe/Istanbul'], locales: ['tr'] });
		for (const text of [...NO_DATES, '30 Şubat 2026']) {
			expect([text, read(text)]).toEqual([text, INVALID]);
		}
		expect(read('28 Şubat 2026')).toBe('2026-02-28T00:00:00');
	});

	test('a text that is refused leaves nothing behind for the next one', () => {
		for (const text of NO_DATES) {
			for (const [next, date] of [
				['28.02.2026 10:30', '2026-02-28T10:30:00'],
				['10:30', '2026-06-15T10:30:00'],
				['2026-02-28T10:30:00Z', '2026-02-28T10:30:00'],
				['28 February 2026', '2026-02-28T00:00:00'],
			]) {
				expect(read(text)).toBe(INVALID);
				expect([text, next, read(next, { strict: true })]).toEqual([text, next, date]);
				expect(read(text)).toBe(INVALID);
				expect([text, next, read(next)]).toEqual([text, next, date]);
			}
		}
	});

	test('an object with a date and with a text that is none', () => {
		const object = (text, date) => ({ toString: () => text, toDate: () => new Date(date) });
		// its text is the date, when they are of the same time
		expect(read(object('2026-02-28', '2026-02-28T00:00:00Z'), { timezone: 'Asia/Tokyo' })).toBe('2026-02-27T15:00:00');
		expect(read(object('2026-02-30', '2026-03-02T00:00:00Z'), { timezone: 'Asia/Tokyo' })).toBe(INVALID);
		// and not when it is one of another calendar: 30 Safar 1445, which was 15 September 2023
		expect(read(object('1445-02-30', '2023-09-15T00:00:00Z'))).toBe('2023-09-15T00:00:00');
	});
});

describe('what still goes on to the next day or month', () => {
	test('the hours 24 to 29, also behind the last day of a month', () => {
		expect(read('2026-02-28 25:30')).toBe('2026-03-01T01:30:00');
		expect(read('30.04.2026 24:00')).toBe('2026-05-01T00:00:00');
		expect(read('31.12.2026 29:59', 'DD.MM.YYYY HH:mm')).toBe('2027-01-01T05:59:00');
		expect(read('2026-02-28T24:00')).toBe('2026-03-01T00:00:00');
		expect([read('2026-02-28 25:30', { strict: true }), read('2026-02-28 24:00', { strict: true })]).toEqual([INVALID, '2026-03-01T00:00:00']);
		expect(read('25:30')).toBe('2026-06-16T01:30:00');
		// (but not behind a day that is none)
		expect([read('2026-02-29 25:30'), read('31.04.2026 24:00')]).toEqual([INVALID, INVALID]);
	});

	test('numbers that are set or added', () => {
		const date = (text) => new kk_date(text);
		expect(date('2026-02-01').set('days', 30).format('YYYY-MM-DD')).toBe('2026-03-02');
		expect(date('2026-01-31').set('months', 1).format('YYYY-MM-DD')).toBe('2026-02-28');
		expect(date('2026-01-31').add(1, 'months').format('YYYY-MM-DD')).toBe('2026-02-28');
		expect(date('2026-02-28').add(2, 'days').format('YYYY-MM-DD')).toBe('2026-03-02');
	});

	test('a Date, which has done so itself', () => {
		expect(read(new Date(Date.UTC(2026, 1, 30)))).toBe('2026-03-02T00:00:00');
		expect(read(Date.UTC(2026, 1, 30))).toBe('2026-03-02T00:00:00');
	});

	test('a day of the calendar that a timezone has skipped', () => {
		// Samoa had no 30 December 2011
		const first = Temporal.PlainDate.from('2011-12-30').toZonedDateTime('Pacific/Apia').toInstant().toString().slice(0, 19);
		expect(read('2011-12-30', { timezone: 'Pacific/Apia' })).toBe(first);
		expect(read('30.12.2011', { timezone: 'Pacific/Apia', strict: true })).toBe(first);
		expect(read('2011-11-31', { timezone: 'Pacific/Apia' })).toBe(INVALID);
	});
});
