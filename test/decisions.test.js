const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { iso6391_languages, other_languages } = require('../constants');
const { system } = require('../src/timezone/system');
const { offsetAt, isSystemZone } = require('../src/timezone/offset');
const { wallClockToInstant, toWallClock } = require('../src/timezone/wall-clock');
const { runInZone } = require('./helpers/run-in-zone');
const { offsetInIntl } = require('./helpers/offset-in-intl');

// Decisions of the code that only programs in processes of their own had met, or nothing. (The coverage counts what runs in this one.)
// Expected values come from the calendar, moment, Intl, or from how the engine is changed here.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const isSupported = (language) => Intl.DateTimeFormat.supportedLocalesOf([language]).length > 0;

beforeEach(() => kk_date.config({ timezone: 'UTC', locale: 'en' }));
afterEach(() => jest.restoreAllMocks());
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' }));

const read = (text, { locale = 'en', ...options } = {}) => {
	kk_date.config({ locale });
	try {
		return new kk_date(text, options).format('YYYY-MM-DD');
	} catch (error) {
		return error.message;
	} finally {
		kk_date.config({ locale: 'en' });
	}
};

/** Loads a copy of a module, for an engine that is changed before. */
function load(path) {
	let library;
	jest.isolateModules(() => {
		library = require(path);
	});
	return library;
}

const { formatToParts } = Intl.DateTimeFormat.prototype;

/** Changes the parts Intl gives until the test ends. */
function changeParts(change) {
	jest.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts').mockImplementation(function (date) {
		return change(formatToParts.call(this, date), date);
	});
}

describe('an instance', () => {
	test('that ignores its new date without an error still says so, and stays as it was', () => {
		const date = new kk_date('2024-08-23T10:30:45.123Z');
		const own = date.date;
		Object.defineProperty(date, 'date', { get: () => own, set: () => {} });
		for (const change of [() => date.add(1, 'hours'), () => date.set('days', 1), () => date.startOf('months'), () => date.endOf('years')]) {
			expect(change).toThrow(TypeError);
			expect(date.getTime()).toBe(Date.UTC(2024, 7, 23, 10, 30, 45, 123));
		}
	});
});

// Containers of a state and "watch this object" helpers hand out everything they hold behind another Proxy. (The date was changed, and an error came)
test('an instance behind a Proxy that puts one around everything is calculated with', () => {
	const behind = (target) =>
		new Proxy(target, {
			get(object, name) {
				const value = object[name];
				if (typeof value === 'function') {
					return object instanceof Date ? value.bind(object) : value;
				}
				return value !== null && typeof value === 'object' ? behind(value) : value;
			},
		});
	const date = behind(new kk_date('2024-08-23T10:30:00Z'));
	expect(date.add(1, 'days').format('YYYY-MM-DD HH:mm')).toBe('2024-08-24 10:30');
	expect(date.set('hours', 9).startOf('months').add(-1, 'seconds').format('YYYY-MM-DD HH:mm:ss')).toBe('2024-07-31 23:59:59');
	expect(date.endOf('years').toISOString()).toBe('2024-12-31T23:59:59.999Z');
	expect(date.isAfter('2024-12-31')).toBe(true);
	// (and one that is frozen still says so)
	expect(() => Object.freeze(new kk_date('2024-08-23')).add(1, 'days')).toThrow(TypeError);
});

describe('an object that fails when it is converted', () => {
	const fail = () => {
		throw new Error('it does not want to');
	};
	const TEXT = '2024-08-23T10:30:45Z';

	test.each([
		['toDate()', { toDate: fail }],
		['valueOf()', { valueOf: fail }],
		['both', { toDate: fail, valueOf: fail }],
	])('%s: it is what its text says', (_, methods) => {
		const instant = (text) => new kk_date({ ...methods, toString: () => text });
		expect(instant(TEXT).toISOString()).toBe('2024-08-23T10:30:45.000Z');
		expect(() => instant('no date')).toThrow(INVALID);
		expect(() => instant('')).toThrow(INVALID);
	});

	test('without a text it is none', () => {
		expect(() => new kk_date({ toDate: fail, valueOf: fail, toString: fail })).toThrow(INVALID);
	});
});

describe('the name of a month that is two', () => {
	// "Nyakanga" is July in Kinyarwanda and September in Rundi (Intl)
	test('counts in its own language only, for a template as well as for a text', () => {
		const inIntl = (locale, month) => new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(Date.UTC(2026, month, 5));
		expect([inIntl('rw', 6), inIntl('rn', 8)]).toEqual(['Nyakanga', 'Nyakanga']);
		for (const [locale, expected] of [
			['en', INVALID],
			['rw', '2026-07-21'],
			['rn', '2026-09-21'],
		]) {
			kk_date.config({ locale });
			// (the last two are formats of one's own)
			const isValid = [
				['2026 Nyakanga 21', 'YYYY MMMM DD'],
				['Nyakanga 2026', 'MMMM YYYY'],
				['21. Nyakanga 2026', 'DD. MMMM YYYY'],
				['Nyakanga, 2026', 'MMMM, YYYY'],
			].map(([text, format]) => kk_date.isValid(text, format, true));
			expect([locale, ...isValid]).toEqual([locale, ...Array(4).fill(expected !== INVALID)]);
			const found = (...args) => {
				try {
					return new kk_date(...args).format('YYYY-MM-DD');
				} catch (error) {
					return error.message;
				}
			};
			expect([locale, found('2026 Nyakanga 21', 'YYYY MMMM DD'), found('2026 Nyakanga 21')]).toEqual([locale, expected, expected]);
		}
	});

	// "lis" is October in Croatian and November in Czech
	test.each([
		['a weekday that is none in Croatian: the text is Czech', 'pátek 15. lis 2024', '2024-11-15', '2024-11-15'],
		['a weekday of Croatian', 'petak, 18. lis 2024.', '2024-10-18', '2024-10-18'],
		['its shortest name, which is also one in Czech', 'po 18. lis 2024', '2024-10-18', INVALID], // (a Friday, and no Monday)
		['no weekday', '18. lis 2024', '2024-10-18', '2024-10-18'],
		// (and words or an order only the other language has)
		['the Czech word in front of the time', '5. lis 2024 v 10:30', '2024-10-05', '2024-10-05'],
		['that and a weekday of both', 'po 21. lis 2024 v 10:30', '2024-10-21', '2024-10-21'],
		['that and a Croatian weekday', 'ponedjeljak 21. lis 2024 v 10:30', '2024-10-21', '2024-10-21'],
		['that and a Czech weekday', 'pátek 15. lis 2024 v 10:30', '2024-11-15', '2024-11-15'],
	])('with %s', (_, text, expected, strict) => {
		expect([read(text, { locale: 'hr' }), read(text, { locale: 'hr', strict: true })]).toEqual([expected, strict]);
	});

	test('an English date with the short name of another month in the global language', () => {
		// "Jan" is June in Sesotho and "may" November in Basaa, but "January" and "Màyɛsèp" are other words. (Which ones there are depends on the
		// version of CLDR)
		const monthIn = (locale, month, style) => new Intl.DateTimeFormat(locale, { month: style, timeZone: 'UTC' }).format(Date.UTC(2024, month, 5));
		const pad = (number) => String(number).padStart(2, '0');
		const clashes = [];
		for (const locale of [...Object.keys(iso6391_languages), ...other_languages].filter(isSupported)) {
			for (let month = 0; month < 12; month++) {
				const own = monthIn(locale, month, 'short');
				const english = MONTHS.findIndex((name) => name.slice(0, 3).toLowerCase() === own.toLowerCase());
				if (english !== -1 && english !== month) {
					clashes.push([locale, own, month, english]);
				}
			}
		}
		expect(clashes.length).toBeGreaterThan(0);
		for (const [locale, own, month, english] of clashes) {
			const found = [`${own} 3rd, 2024`, `${own} 3, 2024`, `3rd ${own} 2024`].map((text) => read(text, { locale }));
			expect([locale, own, ...found]).toEqual([locale, own, ...Array(3).fill(`2024-${pad(month + 1)}-03`)]);
			// ("May" is no other word than its first letters)
			if (MONTHS[english].length > 3) {
				expect([locale, read(`${MONTHS[english]} 3rd, 2024`, { locale })]).toEqual([locale, `2024-${pad(english + 1)}-03`]);
			}
		}
	});

	test('and a day none of its months has', () => {
		// (only Polish has "czwartek", and November no 31st: like "31 April", unless the parse is strict)
		expect([read('czwartek 31 listopada, 2024'), read('31 April 2024')]).toEqual(['2024-12-01', '2024-05-01']);
		expect([read('czwartek 31 listopada, 2024', { strict: true }), read('31 April 2024', { strict: true })]).toEqual([INVALID, INVALID]);
	});
});

describe('three numbers', () => {
	test.each([
		['99.12.31', '1999-12-31'], // (can only start with the year)
		['61.02.28', '1961-02-28'],
		['61.02.31', INVALID], // was 3 March
		['99-02-30', INVALID],
		['44 02 30', INVALID],
		['99.12.2024', INVALID],
		['11Z10.2023', INVALID], // (the day or the month first?)
		['reports/sales: 08.07.2023', '2023-07-08'],
		['reports/May_sales: 08.07.2023', INVALID], // (was 7 August)
	])('%s: %s', (text, expected) => {
		expect(read(text)).toBe(expected);
	});
});

// (the callers have looked for the month before)
test('a word behind something that is no month is no weekday', () => {
	const { isDayNameBehind } = require('../src/parse/text-date');
	expect(['Mar', 'Mar.', 'Sa'].map((word) => isDayNameBehind(word, 'Xyz'))).toEqual([false, false, false]);
	expect(['Mar', 'Mar.', 'Mon', 'Friday'].map((word) => isDayNameBehind(word, 'May'))).toEqual([false, false, true, true]);
	expect(read('15 Nyakanga Mar', { strict: true })).toBe(INVALID); // (a month in two languages, July and September)
});

describe('words that name nothing', () => {
	const { languagesOfMonths, canBeWeekday } = require('../src/locale/names');

	test('no language and no weekday', () => {
		expect(languagesOfMonths('23.08.2024', true)).toEqual([]);
		expect(languagesOfMonths('23 August 2024', true)).toContain('en');
		for (let weekday = 0; weekday < 7; weekday++) {
			expect([weekday, canBeWeekday('Foo', weekday)]).toEqual([weekday, false]);
			expect([weekday, canBeWeekday('Friday', weekday)]).toEqual([weekday, weekday === 5]);
		}
	});
});

describe('an engine whose Intl lacks something', () => {
	test('the parts of a date: the orders of a language are not known, English texts are read', () => {
		delete Intl.DateTimeFormat.prototype.formatToParts;
		try {
			const { datesOf, timePatterns, dayPeriods } = load('../src/locale/date-patterns');
			expect(datesOf('es').patterns).toEqual([]);
			expect(dayPeriods('es').names.size).toBe(0);
			// (only the comma nearly all languages have, with 12 hours and with 24)
			expect(timePatterns('es').patterns.map(({ items }) => items[0])).toEqual([', ', ', ']);
		} finally {
			Object.defineProperty(Intl.DateTimeFormat.prototype, 'formatToParts', { value: formatToParts, configurable: true, writable: true });
		}
		expect(load('../src/locale/date-patterns').datesOf('es').patterns.length).toBeGreaterThan(3);
	});

	test('the month of a date: such a pattern is not used', () => {
		changeParts((parts) => parts.filter(({ type }) => type !== 'month'));
		expect(load('../src/locale/date-patterns').datesOf('es').patterns).toEqual([]);
	});

	test('the hour or the part of the day: no name stands for hours', () => {
		for (const missing of ['hour', 'dayPeriod']) {
			changeParts((parts) => parts.filter(({ type }) => type !== missing));
			expect([missing, load('../src/locale/date-patterns').dayPeriods('en').names.size]).toEqual([missing, 0]);
		}
	});

	test('two hours with the same name and number: neither is taken', () => {
		// (3 a.m. and 3 p.m. are both "3 x")
		changeParts((parts) => parts.map((part) => (part.type === 'dayPeriod' ? { ...part, value: 'x' } : part)));
		const { names } = load('../src/locale/date-patterns').dayPeriods('en');
		expect([...names.keys()]).toEqual(['x']);
		expect([...names.get('x').values()]).toEqual(Array(12).fill(-1));
	});

	test('names of months that are numbers, and no others are known for the language: they are printed', () => {
		const { monthNames } = load('../src/locale/printed-names');
		expect(monthNames('lt', 'MMM')[0]).not.toMatch(/^\d/); // (Intl has only numbers there: these are those of CLDR)
		const numberOf = (date) => String(new Date(date).getUTCMonth() + 1).padStart(2, '0');
		changeParts((_, date) => [{ type: 'month', value: numberOf(date) }]);
		jest.spyOn(Intl.DateTimeFormat.prototype, 'format', 'get').mockReturnValue(numberOf);
		expect(monthNames('de', 'MMM')).toEqual(Array.from({ length: 12 }, (_, month) => String(month + 1).padStart(2, '0')));
	});

	test('the name of a timezone: an empty one is that of none', () => {
		changeParts((parts) => parts.filter(({ type }) => type !== 'timeZoneName'));
		const { timezonesNamed } = load('../src/timezone/names');
		expect(timezonesNamed('en', 'nepal time', 'UTC')).toBeUndefined();
	});

	// ("(IST Indian)" is the name of Kolkata in the dates of Chuvash)
	test('the short name of a timezone: an abbreviation in Chuvash says nothing about it, so the text is none', () => {
		changeParts((parts) => parts.filter(({ type }) => type !== 'timeZoneName'));
		const own = load('../index');
		const readIn = (text) => {
			try {
				return new own(text, { timezone: 'Asia/Calcutta' }).toISOString();
			} catch (error) {
				return error.message;
			}
		};
		expect([readIn('2024, утӑ, 18, 17:15:16'), readIn('2024, утӑ, 18, 17:15:16 (IST Indian)')]).toEqual(['2024-07-18T11:45:16.000Z', INVALID]);
	});

	test('the same in another timezone, whatever the engine has: no name of its own, and a remark that is no timezone', () => {
		const readIn = (own, text) => {
			try {
				return new own(text, { timezone: 'Asia/Kathmandu' }).toISOString();
			} catch (error) {
				return error.message;
			}
		};
		const answers = (own) => ['(IST Indian)', '(Zoom)'].map((remark) => readIn(own, `2024, утӑ, 18, 17:15:16 ${remark}`));
		expect(answers(kk_date)).toEqual([INVALID, '2024-07-18T11:30:16.000Z']);
		changeParts((parts) => parts.filter(({ type }) => type !== 'timeZoneName'));
		expect(answers(load('../index'))).toEqual([INVALID, '2024-07-18T11:30:16.000Z']);
	});

	test('the lists of decimal numbers: an ordinary one takes their place', () => {
		const { Float64Array: FloatList } = globalThis;
		delete globalThis.Float64Array;
		try {
			expect(load('../src/core/numbers').DecimalList).toBe(Array);
		} finally {
			globalThis.Float64Array = FloatList;
		}
		expect(load('../src/core/numbers').DecimalList).toBe(FloatList);
	});

	describe('a style of the names of timezones', () => {
		const { DateTimeFormat } = Intl;
		afterEach(() => {
			Intl.DateTimeFormat = DateTimeFormat;
		});
		const failWith = (style, error, times = Number.POSITIVE_INFINITY) => {
			let left = times;
			Intl.DateTimeFormat = new Proxy(DateTimeFormat, {
				construct(target, args) {
					if ((style === undefined || args[1]?.timeZoneName === style) && left-- > 0) {
						throw error;
					}
					return new target(...args);
				},
			});
		};

		test('that it does not know (an older Hermes): the names of the others are found', () => {
			failWith('longGeneric', new RangeError('Value longGeneric out of range for Intl.DateTimeFormat options property timeZoneName'));
			expect(load('../src/timezone/names').timezonesNamed('en', 'central european summer time', 'UTC')).toBeDefined();
		});

		test('an error that passes is asked again, and one that stays is an error of the call', () => {
			failWith('longGeneric', new RangeError('Internal error. Icu error.'), 1);
			// (a name for summer and winter, which is only one of this style)
			expect(load('../src/timezone/names').timezonesNamed('en', 'central european time', 'UTC')).toContain('Europe/Berlin');
			failWith(undefined, new RangeError('Internal error. Icu error.'));
			expect(() => load('../src/timezone/names').timezonesNamed('en', 'nepal time', 'UTC')).toThrow('Internal error');
		});
	});
});

describe('no timezone given', () => {
	const INSTANTS = [Date.UTC(1950, 0, 15), Date.UTC(1999, 6, 1), Date.UTC(2024, 0, 15, 12), Date.UTC(2024, 6, 15, 12), Date.UTC(2009, 10, 1, 12)];

	test('is that of the system, everywhere', () => {
		for (const ms of INSTANTS) {
			const offset = offsetInIntl(SYSTEM_TIMEZONE, ms);
			// (0 or -0)
			expect([ms, offsetAt(undefined, ms) === offset, offsetAt(system.timezone, ms) === offset]).toEqual([ms, true, true]);
			const wall = ms + offset;
			expect([ms, wallClockToInstant(undefined, wall), wallClockToInstant(system.timezone, wall)]).toEqual([ms, ms, ms]);
			expect([ms, toWallClock(undefined, ms)]).toEqual([ms, wall]);
		}
		expect(isSystemZone(undefined)).toBe(isSystemZone(system.timezone));
	});
});

// A day of the first century has the local mean time of its timezone. In St. John's that was still the standard time in 1935, and in Riga in 1919:
// when the clocks went back to it, an hour came twice, and the second one is meant, whether this is the timezone of the system or not
describe('from the first century to an hour that occurs twice', () => {
	test.each(['America/St_Johns', 'Europe/Riga'])('%s', (name) => {
		const { untils, offsets } = moment.tz.zone(name);
		const rows = untils.flatMap((until, i) => {
			const isBack = offsets[i + 1] > offsets[i] && offsets[i + 1] === offsets[0];
			const at = moment.tz(isBack ? until + 600000 : 0, name);
			return isBack ? [[`2001-${at.format('MM-DD HH:mm:ss')}`, at.year() - 50, at.valueOf()]] : [];
		});
		expect(rows.length).toBeGreaterThan(1);
		const expected = rows.map(([, , at]) => at);
		const add = "([text, years]) => new kk_date(text).set('years', 50).add(years, 'years').getTime()";
		expect(runInZone(name, `return ${JSON.stringify(rows)}.map(${add});`)).toEqual(expected);
		kk_date.config({ timezone: name });
		expect(rows.map(([text, years]) => new kk_date(text).set('years', 50).add(years, 'years').getTime())).toEqual(expected);
	});

	test('and to an ordinary day, which has another offset', () => {
		for (const name of [SYSTEM_TIMEZONE, 'America/St_Johns', 'Asia/Kolkata']) {
			kk_date.config({ timezone: name });
			const date = new kk_date('2001-06-15 12:00').set('years', 50).add(1950, 'years');
			const noon = Date.UTC(2000, 5, 15, 12);
			expect([name, date.getTime()]).toEqual([name, noon - offsetInIntl(name, noon)]);
		}
	});
});

// (one month later than the first of them, no Date can be)
test('months next to the end of the range of Date, in the timezone of the system and in others', () => {
	const DAY_MS = 86400000;
	const [from, until] = [new Date(Date.UTC(275760, 7, 20, 12)), new Date(Date.UTC(275760, 8, 12, 12))];
	// In Chile the clocks go forward between them, so that this month is an hour shorter
	const change = (from.getTimezoneOffset() - until.getTimezoneOffset()) * 60000;
	for (const [timezone, month] of [
		[SYSTEM_TIMEZONE, 31 * DAY_MS - change],
		['UTC', 31 * DAY_MS],
		['Asia/Tokyo', 31 * DAY_MS],
		['America/Santiago', 31 * DAY_MS - 3600000],
	]) {
		kk_date.config({ timezone });
		const [first, last] = [from, until].map((date) => new kk_date(date));
		expect([timezone, first.diff(last, 'months'), first.diff(last, 'months', true)]).toEqual([
			timezone,
			0,
			expect.closeTo((23 * DAY_MS) / month, 10),
		]);
	}
});

// (the end of the last month is behind the range of Date: it is calculated in the same year of another cycle of 400 years, which has 4800 months)
test('months to the last instant there is', () => {
	kk_date.config({ timezone: 'America/New_York' });
	const FAR = 8.64e15; // 275760-09-12 20:00 in New York
	const CYCLE_MS = 146097 * 86400000;
	const first = new kk_date('2024-08-31T12:00:00Z'); // 08:00
	const last = new kk_date(new Date(FAR));
	// from 31 August 08:00 it is 12.5 days, of 30 to the end of September
	const expected = (275760 - 2024) * 12 + 12.5 / 30;
	expect(first.diff(last, 'months', true)).toBeCloseTo(expected, 8);
	expect(last.diff(first, 'months', true)).toBeCloseTo(-expected, 8);
	expect([first.diff(last, 'months'), last.diff(first, 'months')]).toEqual([3284832, -3284832]);
	expect(first.diff(new kk_date(new Date(FAR - CYCLE_MS)), 'months', true)).toBeCloseTo(expected - 4800, 8);
});

describe('an offset that is preferred for a time of the clock', () => {
	const inNewYork = (wall, hours) => new Date(wallClockToInstant('America/New_York', Date.parse(`${wall}Z`), hours * 3600000)).toISOString();

	test('does not count where the timezone does not have it', () => {
		expect(inNewYork('2024-07-15T12:00:00', -5)).toBe('2024-07-15T16:00:00.000Z');
		expect(inNewYork('2024-01-15T12:00:00', -4)).toBe('2024-01-15T17:00:00.000Z');
	});

	test('decides in the hour that occurs twice', () => {
		expect([-4, -5, -6].map((hours) => inNewYork('2024-11-03T01:30:00', hours))).toEqual([
			'2024-11-03T05:30:00.000Z',
			'2024-11-03T06:30:00.000Z',
			'2024-11-03T05:30:00.000Z', // (none of the two: the first one)
		]);
	});
});

// (a Compartment of SES in Safari)
test('without random numbers, the engine of Safari follows the timezone of the system, too', () => {
	const Plain = Error;
	const random = jest.spyOn(Math, 'random').mockImplementation(() => {
		throw new TypeError('secure mode %SharedMath%.random() throws');
	});
	globalThis.Error = class SafariError extends Plain {
		constructor(...args) {
			super(...args);
			this.line = 1;
		}
	};
	try {
		const own = load('../index');
		expect(random).toHaveBeenCalledTimes(1);
		expect(own.getTimezone()).toBe(SYSTEM_TIMEZONE);
		expect(new own('2024-08-23 10:30').add(1, 'days').format('DD.MM.YYYY HH:mm')).toBe('24.08.2024 10:30');
	} finally {
		globalThis.Error = Plain;
	}
});

describe('the standard offset of a summer at the end of the range of Date', () => {
	// The last instant is in September 275760: behind it there is no winter to look at
	test.each([
		['America/New_York', -5, -4],
		['Europe/Berlin', 1, 2],
	])('%s', (timezone, standard, daylight) => {
		const info = kk_date.getTimezoneInfo(timezone, new Date(8.64e15 - 5 * 86400000));
		expect([info.isDST, info.standardOffset / 3600000, info.daylightOffset / 3600000]).toEqual([true, standard, daylight]);
	});
});

describe('the days of a timezone whose clocks change across a midnight', () => {
	// St. John's until 2010: from one minute after midnight back to the evening before, so that midnight comes twice
	const NEW_DAY = '2009-11-01T03:30:00.000Z';

	test('the day begins at the second one, and every time it is asked', () => {
		for (let i = 0; i < 2; i++) {
			const start = new kk_date('2009-11-01 12:00', { timezone: 'America/St_Johns' }).tz('America/St_Johns').startOf('days');
			expect([i, start.toISOString()]).toEqual([i, NEW_DAY]);
			const before = new kk_date(start.getTime() - 1).tz('America/St_Johns');
			expect(before.format('YYYY-MM-DD HH:mm:ss.SSS')).toBe('2009-10-31 23:59:59.999');
		}
		expect(moment.tz('2009-11-01 12:00', 'America/St_Johns').startOf('day').toISOString()).toBe(NEW_DAY);
	});

	// The start of the day in moment is the second midnight, also where the clocks go back to the same day, as in Cuba at one o'clock. There it is
	// the first one for kk-date and Temporal (docs/TIMEZONE-GUIDE.md): the clock of the millisecond before says how long ago that was
	function startOfDay(noon) {
		const second = noon.clone().startOf('day');
		const before = second.clone().subtract(1, 'milliseconds');
		const clock = ((before.hours() * 60 + before.minutes()) * 60 + before.seconds()) * 1000 + before.milliseconds();
		return before.date() === noon.date() ? before.valueOf() - clock : second.valueOf();
	}

	// (scripts/coverage.js runs the tests in St. John's, too)
	test.each([...new Set([SYSTEM_TIMEZONE, 'America/Havana', 'Asia/Amman'])])('all days of some years in %s, twice', (timezone) => {
		kk_date.config({ timezone });
		let twoMidnights = 0;
		for (const year of [1988, 2009, 2024]) {
			for (let round = 0; round < 2; round++) {
				for (let day = 0; day < 366; day++) {
					const noon = moment.tz([year, 0, 1, 12], timezone).add(day, 'days');
					const expected = startOfDay(noon);
					if ([noon.valueOf(), expected].some((ms) => offsetInIntl(timezone, ms) !== moment.tz(ms, timezone).utcOffset() * 60000)) {
						continue; // (the engine has older data)
					}
					twoMidnights += expected === noon.clone().startOf('day').valueOf() ? 0 : 1;
					expect([year, day, new kk_date(noon.valueOf()).startOf('days').getTime()]).toEqual([year, day, expected]);
				}
			}
		}
		if (timezone === 'America/Havana' || timezone === 'Asia/Amman') {
			expect(twoMidnights).toBeGreaterThan(0);
		}
	});
});

describe('the preparation in the background', () => {
	const { process: own, setTimeout: timer } = globalThis;
	const FORM = Symbol.for('nodejs.util.promisify.custom');

	/** The delays of the timers that are started when kk-date is loaded in a process like this. */
	function delaysWith(process) {
		const delays = [];
		globalThis.setTimeout = Object.assign(
			(_, delay) => {
				delays.push(delay);
				return { unref: () => {} };
			},
			{ [FORM]: timer[FORM] ?? (() => {}) },
		);
		globalThis.process = process;
		try {
			load('../index');
		} finally {
			globalThis.process = own;
			globalThis.setTimeout = timer;
		}
		return delays;
	}
	const like = (changes) =>
		Object.create(own, Object.getOwnPropertyDescriptors({ versions: own.versions, execArgv: [], getBuiltinModule: undefined, ...changes }));
	const building = (answer) => () => ({ startupSnapshot: { isBuildingSnapshot: () => answer } });

	test.each([
		['a usual start', like({}), [1000]],
		['other options', like({ execArgv: ['--no-warnings', '--max-old-space-size=100'] }), [1000]],
		['no options at all', like({ execArgv: undefined }), [1000]],
		['a snapshot is built (an option)', like({ execArgv: ['--no-warnings', '--build-snapshot'] }), []],
		['a snapshot is built (an option with its settings)', like({ execArgv: ['--build-snapshot-config=config.json'] }), []],
		['a snapshot is built (as Node.js says)', like({ getBuiltinModule: building(1) }), []],
		['no snapshot is built', like({ getBuiltinModule: building(0) }), [1000]],
		['no process, as in a browser', undefined, []],
		['a process without versions', { env: {} }, []],
	])('%s: the delays of the timers', (_, process, expected) => {
		expect(delaysWith(process)).toEqual(expected);
	});
});

// (the name of a function is what a profile and the trace of an error show)
test('the functions of kk_date that have a name have the one they are called by', () => {
	const names = ['caching', 'caching_status', 'checkTimezone', 'config', 'duration', 'getAvailableTimezones', 'isValid', 'prepare'];
	expect(names.map((name) => kk_date[name].name)).toEqual(names);
});
