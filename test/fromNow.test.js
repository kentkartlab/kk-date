const { describe, test, expect, beforeEach, afterEach } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { runInZone } = require('./helpers/run-in-zone');
const { implementations } = require('./helpers/temporal');

const NOW = Date.UTC(2026, 5, 15, 12);

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
	kk_date.config({ locale: 'en' });
});
afterEach(() => {
	jest.useRealTimers();
	kk_date.config({ locale: 'en' });
});

describe('fromNow()', () => {
	// the texts of Intl.RelativeTimeFormat with numeric: 'auto', the units and amounts by hand
	test.each([
		[-15, 'seconds', '15 seconds ago'],
		[-5, 'minutes', '5 minutes ago'],
		[-1, 'hours', '1 hour ago'],
		[-5, 'hours', '5 hours ago'],
		[-1, 'days', 'yesterday'],
		[-5, 'days', '5 days ago'],
		[-1, 'months', 'last month'],
		[-5, 'months', '5 months ago'],
		[-1, 'years', 'last year'],
		[-5, 'years', '5 years ago'],
		[0, 'seconds', 'now'],
		[15, 'seconds', 'in 15 seconds'],
		[5, 'minutes', 'in 5 minutes'],
		[1, 'hours', 'in 1 hour'],
		[5, 'hours', 'in 5 hours'],
		[1, 'days', 'tomorrow'],
		[5, 'days', 'in 5 days'],
		[1, 'months', 'next month'],
		[5, 'months', 'in 5 months'],
		[1, 'years', 'next year'],
		[5, 'years', 'in 5 years'],
	])('%d %s: %s', (amount, unit, expected) => {
		expect(new kk_date().add(amount, unit).fromNow()).toBe(expected);
	});

	test('changes the unit where moment does', () => {
		// moment's text names the unit: "a minute", "5 minutes", "a few seconds"
		const second = 1000;
		const minute = 60 * second;
		const hour = 60 * minute;
		const day = 24 * hour;
		const wrong = [];
		const units = new Set();
		for (const around of [45 * second, 90 * second, 45 * minute, 90 * minute, 22 * hour, 36 * hour, 26 * day, 45 * day, 320 * day, 548 * day]) {
			for (const difference of [-hour, -minute, -second, 0, second, minute, hour]) {
				const ago = around + difference;
				if (ago < 0) {
					continue;
				}
				const [, unit] = /(second|minute|hour|day|month|year)s?$/.exec(moment.duration(ago).humanize());
				const text = new kk_date(new Date(NOW - ago)).fromNow();
				const own =
					{ now: 'second', yesterday: 'day', 'last month': 'month', 'last year': 'year' }[text] ??
					/(second|minute|hour|day|month|year)/.exec(text)[1];
				units.add(unit);
				if (own !== unit) {
					wrong.push(`${ago} ms ago: "${text}", moment "${moment.duration(ago).humanize()}"`);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(units.size).toBe(6);
	});

	test('the global language', () => {
		kk_date.config({ locale: 'tr-TR' });
		expect(new kk_date().add(-3, 'days').fromNow()).toBe('3 gün önce');
		expect(new kk_date().add(3, 'hours').fromNow()).toBe('3 saat sonra');
		expect(new kk_date().add(-1, 'days').fromNow()).toBe('dün');
	});

	test('the language of the instance', () => {
		expect(new kk_date().add(-5, 'minutes').config({ locale: 'de-DE' }).fromNow()).toBe('vor 5 Minuten');
		expect(new kk_date().add(1, 'months').config({ locale: 'de-DE' }).fromNow()).toBe('nächsten Monat');
		expect(new kk_date().add(1, 'months').fromNow()).toBe('next month');
	});

	test('a language that does not exist is an error and changes nothing', () => {
		expect(() => kk_date.config({ locale: 'absolutely-invalid-locale' })).toThrow('locale');
		expect(new kk_date().add(-10, 'seconds').fromNow()).toBe('10 seconds ago');
	});
});

/** The text for `date` at the moment `now` */
const textAt = (now, date, config) => {
	jest.setSystemTime(Date.parse(now));
	return new kk_date(new Date(date)).config(config).fromNow();
};

// "yesterday" is a day of the calendar, the amount is the time that has passed: 35 hours are one day to moment, and can
// be the day before yesterday. What is true was looked up in a calendar, the texts are those of CLDR.
describe('a word of the calendar is only used where it is true', () => {
	test.each([
		// a Wednesday; Monday, 35 hours ago; the same day, 22.5 hours ago and ahead; Friday, 37 hours ahead
		['2026-12-23T10:00Z', '2026-12-21T23:00Z', ['1 day ago', '1 gün önce', 'vor 1 Tag']],
		['2026-12-23T23:00Z', '2026-12-23T00:30Z', ['1 day ago', '1 gün önce', 'vor 1 Tag']],
		['2026-12-23T01:00Z', '2026-12-23T23:30Z', ['in 1 day', '1 gün sonra', 'in 1 Tag']],
		['2026-12-23T23:00Z', '2026-12-25T10:00Z', ['in 1 day', '1 gün sonra', 'in 1 Tag']],
		['2026-12-23T10:00Z', '2026-12-22T00:00Z', ['yesterday', 'dün', 'gestern']],
		['2026-12-23T10:00Z', '2026-12-22T11:59Z', ['yesterday', 'dün', 'gestern']],
		['2026-12-23T10:00Z', '2026-12-24T21:59Z', ['tomorrow', 'yarın', 'morgen']],
		// two days: 58 hours ago is Sunday, 37 hours ago is Tuesday (English has no word for it)
		['2026-12-23T08:00Z', '2026-12-20T22:00Z', ['2 days ago', '2 gün önce', 'vor 2 Tagen']],
		['2026-12-23T23:30Z', '2026-12-22T10:30Z', ['2 days ago', '2 gün önce', 'vor 2 Tagen']],
		['2026-12-23T23:30Z', '2026-12-26T09:00Z', ['in 2 days', '2 gün sonra', 'in 2 Tagen']],
		['2026-12-23T10:00Z', '2026-12-21T10:00Z', ['2 days ago', 'evvelsi gün', 'vorgestern']],
		['2026-12-23T10:00Z', '2026-12-25T10:00Z', ['in 2 days', 'öbür gün', 'übermorgen']],
		// 28 days within December, 46 days from October to December, 30 days from January to March
		['2026-12-30T10:00Z', '2026-12-02T10:00Z', ['1 month ago', '1 ay önce', 'vor 1 Monat']],
		['2026-12-01T10:00Z', '2026-12-29T10:00Z', ['in 1 month', '1 ay sonra', 'in 1 Monat']],
		['2026-10-19T12:00Z', '2026-12-04T12:00Z', ['in 1 month', '1 ay sonra', 'in 1 Monat']],
		['2026-03-01T12:00Z', '2026-01-30T12:00Z', ['1 month ago', '1 ay önce', 'vor 1 Monat']],
		['2026-12-30T10:00Z', '2026-11-30T10:00Z', ['last month', 'geçen ay', 'letzten Monat']],
		['2027-01-05T10:00Z', '2026-12-05T10:00Z', ['last month', 'geçen ay', 'letzten Monat']],
		['2024-01-31T10:00Z', '2024-02-29T10:00Z', ['next month', 'gelecek ay', 'nächsten Monat']],
		// eleven months within a year, 13 months from December 2025 to January 2027
		['2026-01-05T10:00Z', '2026-12-10T10:00Z', ['in 1 year', '1 yıl sonra', 'in 1 Jahr']],
		['2026-12-28T10:00Z', '2026-01-20T10:00Z', ['1 year ago', '1 yıl önce', 'vor 1 Jahr']],
		['2027-01-10T10:00Z', '2025-12-10T10:00Z', ['1 year ago', '1 yıl önce', 'vor 1 Jahr']],
		['2025-02-28T10:00Z', '2024-02-29T10:00Z', ['last year', 'geçen yıl', 'letztes Jahr']],
		['2026-12-31T10:00Z', '2027-12-31T10:00Z', ['next year', 'gelecek yıl', 'nächstes Jahr']],
	])('at %s, %s', (now, date, [en, tr, de]) => {
		const texts = ['en', 'tr', 'de'].map((locale) => textAt(now, date, { locale, timezone: 'UTC' }));
		expect(texts).toEqual([en, tr, de]);
	});

	test.each([
		// 22 hours ago
		['2026-06-15T23:00Z', '2026-06-15T01:00Z', { UTC: '1 day ago', 'Asia/Tokyo': 'yesterday', 'America/New_York': 'yesterday' }],
		// 35 hours ago
		['2026-06-15T10:00Z', '2026-06-13T23:00Z', { UTC: '1 day ago', 'Asia/Tokyo': 'yesterday', 'America/New_York': '1 day ago' }],
		// the end of May, and the first of July or the last of June
		['2026-07-01T02:00Z', '2026-05-31T12:00Z', { UTC: '1 month ago', 'Asia/Tokyo': '1 month ago', 'America/New_York': 'last month' }],
		// the end of 2025, and the first of 2027 or the last of 2026
		['2027-01-01T03:00Z', '2025-12-31T12:00Z', { UTC: '1 year ago', 'Asia/Tokyo': '1 year ago', 'America/New_York': 'last year' }],
		// Santiago had no midnight on 8 September 2024, the first instant (04:00Z) was 01:00. The dates are 01:30 on the 7th
		// and 23:30 on the 6th.
		['2024-09-08T04:00Z', '2024-09-07T05:30Z', { 'America/Santiago': 'yesterday' }],
		['2024-09-08T04:00Z', '2024-09-07T03:30Z', { 'America/Santiago': '1 day ago' }],
		// 3 November 2024 had 25 hours in New York: from 00:30 to 23:30 are 24 hours
		['2024-11-04T04:30Z', '2024-11-03T04:30Z', { 'America/New_York': '1 day ago', UTC: 'yesterday' }],
		// Samoa had no 30 December 2011: 24 hours before the 31st is the 29th
		['2011-12-30T22:00Z', '2011-12-29T22:00Z', { 'Pacific/Apia': '1 day ago', UTC: 'yesterday' }],
	])('in the timezone of the instance: at %s, %s', (now, date, expected) => {
		const texts = Object.keys(expected).map((timezone) => [timezone, textAt(now, date, { timezone })]);
		expect(Object.fromEntries(texts)).toEqual(expected);
	});

	test('in the global timezone, and in the one of the system', () => {
		const texts = (setup) =>
			runInZone(
				'America/New_York',
				`${setup} return ['2026-06-15T01:00Z', '2026-06-14T12:00Z', '2026-06-14T01:00Z'].map((date) => new kk_date(new Date(date)).fromNow());`,
				Date.parse('2026-06-15T23:00Z'),
			);
		// 19:00 in New York: 21:00 and 08:00 on the 14th, 21:00 on the 13th, which are 22, 35 and 46 hours ago
		expect(texts('')).toEqual(['yesterday', 'yesterday', '2 days ago']);
		expect(texts("kk_date.config({ timezone: 'UTC' });")).toEqual(['1 day ago', 'yesterday', '2 days ago']);
		// 08:00 on the 16th in Tokyo: 10:00 on the 15th, 21:00 and 10:00 on the 14th
		expect(texts("kk_date.config({ timezone: 'Asia/Tokyo' });")).toEqual(['yesterday', '1 day ago', '2 days ago']);
	});
});

// Expected: value and unit are those of moment, the calendar is Temporal's, the texts are those of Intl.
describe('every distance', () => {
	const [, Temporal] = implementations[0];
	const SECOND = 1000;
	const MINUTE = 60 * SECOND;
	const HOUR = 60 * MINUTE;
	const DAY = 24 * HOUR;
	const range = (from, to, step) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
	const DISTANCES = [
		...[0, 400, 44 * SECOND, 45 * SECOND, 89 * SECOND, 90 * SECOND, 44 * MINUTE, 45 * MINUTE, 89 * MINUTE, 90 * MINUTE],
		...range(20 * HOUR, 62 * HOUR, 4 * HOUR),
		...range(3 * DAY, 25 * DAY, 10 * DAY),
		...range(25 * DAY, 78 * DAY, 5 * DAY),
		...range(100 * DAY, 1000 * DAY, 60 * DAY),
		...range(1100 * DAY, 30 * 365 * DAY, 3000 * DAY),
	];
	// Month ends, 29 February, New Year, and in the timezones below days with 23 and 25 hours and without midnight
	const NOW_THERE = [
		...['2024-01-01T00:20', '2024-01-31T18:00', '2024-02-29T23:59:59', '2024-03-31T03:10', '2024-04-26T01:30'],
		...['2024-09-08T01:00', '2025-02-28T00:00', '2025-11-02T23:30', '2025-12-31T10:00', '2026-06-15T12:00'],
	];
	const TIMEZONES = ['UTC', 'America/New_York', 'America/Santiago', 'Africa/Cairo', 'Pacific/Kiritimati'];
	const LANGUAGES = 'en tr de fr es it pt nl sv da fi pl cs sk ru uk bg el hu ro hr lt ar fa he hi ja zh ko th vi id gd'.split(' '); // (gd has a word for the year before last)

	const formats = (numeric) => {
		const formatters = new Map();
		const texts = new Map();
		return (locale, value, unit) => {
			const key = `${locale} ${value} ${unit}`;
			if (!texts.has(key)) {
				if (!formatters.has(locale)) {
					formatters.set(locale, new Intl.RelativeTimeFormat(locale, { numeric }));
				}
				texts.set(key, formatters.get(locale).format(value, unit));
			}
			return texts.get(key);
		};
	};
	const inWords = formats('auto');
	const inNumbers = formats('always');

	// A language of moment that prints the unit and the amount
	const UNITS = {
		s: 'second',
		ss: 'second',
		m: 'minute',
		mm: 'minute',
		h: 'hour',
		hh: 'hour',
		d: 'day',
		dd: 'day',
		M: 'month',
		MM: 'month',
		y: 'year',
		yy: 'year',
	};
	const amount = (value, _withoutSuffix, key) => `${UNITS[key]} ${value}`;
	moment.defineLocale('amounts', {
		relativeTime: { future: '%s', past: '%s', ...Object.fromEntries(Object.keys(UNITS).map((key) => [key, amount])) },
	});
	moment.locale('en'); // (defineLocale() makes it the global one)

	/** Unit and signed value of moment */
	function amountOf(date, now, timezone) {
		if (Math.abs(date - now) < 500) {
			return ['second', 0]; // (moment prints "a few seconds" for it, and gives 1)
		}
		const [unit, value] = moment.tz(date, timezone).locale('amounts').from(moment.tz(now, timezone)).split(' ');
		return [unit, date < now ? -value : +value];
	}

	const dateOf = (ms, timezone) => Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(timezone).toPlainDate();

	/** Whether the date is this many days, months or years away in the calendar */
	function isTrue(unit, value, today, date) {
		switch (unit) {
			case 'day':
				return today.until(date, { largestUnit: 'day' }).days === value;
			case 'month':
				return today.with({ day: 1 }).until(date.with({ day: 1 }), { largestUnit: 'month' }).months === value;
			case 'year':
				return date.year - today.year === value;
		}
	}

	test.each(TIMEZONES)('%s', (timezone) => {
		const wrong = [];
		const words = { day: 0, month: 0, year: 0 };
		const avoided = { day: 0, month: 0, year: 0 };
		let turn = 0;
		for (const now of NOW_THERE.map((time) => Temporal.PlainDateTime.from(time).toZonedDateTime(timezone))) {
			jest.setSystemTime(now.epochMilliseconds);
			for (const distance of DISTANCES.flatMap((ms) => [-ms, ms])) {
				const ms = now.epochMilliseconds + distance;
				const [unit, value] = amountOf(ms, now.epochMilliseconds, timezone);
				const expected = !(unit in words) || isTrue(unit, value, now.toPlainDate(), dateOf(ms, timezone)) ? inWords : inNumbers;
				const languages = [1, 2, 3, 4, 5, 6].map((i) => LANGUAGES[(turn + i) % LANGUAGES.length]);
				turn += 6;
				for (const locale of languages) {
					const text = new kk_date(ms).config({ timezone, locale }).fromNow();
					if (text !== expected(locale, value, unit)) {
						wrong.push(`${locale}, now ${now}, ${distance / HOUR} h: "${text}" instead of "${expected(locale, value, unit)}"`);
					}
					if (unit in words && inWords(locale, value, unit) !== inNumbers(locale, value, unit)) {
						(expected === inWords ? words : avoided)[unit]++;
					}
				}
			}
		}
		expect(wrong.slice(0, 5)).toEqual([]);
		// there were many of both
		expect(Math.min(...Object.values(words))).toBeGreaterThan(200);
		expect(Math.min(...Object.values(avoided))).toBeGreaterThan(100);
	});
});

test('in every language of the engine', () => {
	const letters = [...'abcdefghijklmnopqrstuvwxyz'];
	const codes = letters.flatMap((a) => letters.flatMap((b) => [a + b, ...letters.map((c) => a + b + c)]));
	const languages = [...new Set(Intl.RelativeTimeFormat.supportedLocalesOf(codes))];
	expect(languages.length).toBeGreaterThan(200);
	const amounts = [
		// value and unit, now, a date for which they are true in the calendar, and one for which they are not
		[-2, 'day', '2026-06-15T10:00Z', '2026-06-13T10:00Z', '2026-06-12T23:00Z'],
		[-1, 'day', '2026-06-15T10:00Z', '2026-06-14T10:00Z', '2026-06-13T23:00Z'],
		[1, 'day', '2026-06-15T14:00Z', '2026-06-16T14:00Z', '2026-06-17T01:00Z'],
		[2, 'day', '2026-06-15T14:00Z', '2026-06-17T14:00Z', '2026-06-18T01:00Z'],
		[-1, 'month', '2026-06-30T10:00Z', '2026-05-30T10:00Z', '2026-06-02T10:00Z'],
		[1, 'month', '2026-06-01T14:00Z', '2026-07-01T14:00Z', '2026-06-29T14:00Z'],
		[-2, 'year', '2026-06-15T10:00Z', '2024-06-15T10:00Z', '2023-12-31T10:00Z'],
		[-1, 'year', '2026-06-15T10:00Z', '2025-06-15T10:00Z', '2024-12-31T10:00Z'],
		[1, 'year', '2026-08-15T14:00Z', '2027-08-15T14:00Z', '2028-01-01T14:00Z'],
	];
	const wrong = [];
	let words = 0;
	for (const locale of languages) {
		const inWords = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
		const inNumbers = new Intl.RelativeTimeFormat(locale, { numeric: 'always' });
		for (const [value, unit, now, yes, no] of amounts) {
			const texts = [yes, no].map((date) => textAt(now, date, { locale, timezone: 'UTC' }));
			const expected = [inWords.format(value, unit), inNumbers.format(value, unit)];
			words += expected[0] === expected[1] ? 0 : 1;
			if (texts.join() !== expected.join()) {
				wrong.push([locale, value, unit, ...texts, ...expected].join(' | '));
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(words).toBeGreaterThan(languages.length * 6);
});

describe('Intl is asked once', () => {
	const { RelativeTimeFormat } = Intl;
	let created;
	let asked;

	beforeEach(() => {
		created = [];
		asked = [];
		Intl.RelativeTimeFormat = class extends RelativeTimeFormat {
			constructor(locale, options) {
				super(locale, options);
				this.name = `${locale} ${options.numeric}`;
				created.push(this.name);
			}
			format(value, unit) {
				asked.push(`${this.name}: ${value} ${unit}`);
				return super.format(value, unit);
			}
		};
		jest.setSystemTime(TODAY);
	});

	afterEach(() => {
		Intl.RelativeTimeFormat = RelativeTimeFormat;
	});

	const load = () => {
		let own;
		jest.isolateModules(() => {
			own = require('../index');
		});
		own.config({ timezone: 'UTC' });
		return own;
	};
	const TODAY = Date.parse('2026-06-15T10:00Z');
	const YESTERDAY = Date.parse('2026-06-14T10:00Z');
	const DAY_BEFORE = Date.parse('2026-06-13T23:00Z'); // 35 hours ago

	test('for a formatter without words, when a word is first not true', () => {
		const own = load();
		own.config({ locale: 'tr' });
		const past = (ms) => new own(ms).config({ locale: 'tr' }).fromNow();
		expect([past(YESTERDAY), past(YESTERDAY - 86400000), past(TODAY - 300000), past(TODAY)]).toEqual([
			'dün',
			'evvelsi gün',
			'5 dakika önce',
			'şimdi',
		]);
		expect(created).toEqual(['tr auto']);
		// 35 and 59 hours ago
		expect([past(DAY_BEFORE), past(DAY_BEFORE - 86400000)]).toEqual(['1 gün önce', '2 gün önce']);
		expect(created).toEqual(['tr auto', 'tr always']);
	});

	test('for each text of a language', () => {
		const own = load();
		const hour = 3600000;
		const distances = [-24 * hour, -35 * hour, 24 * hour, -300000, -5 * hour, -120 * hour, -5000, 0, -152 * 24 * hour, -1826 * 24 * hour];
		const texts = () => ['tr', 'de'].flatMap((locale) => distances.map((distance) => new own(TODAY + distance).config({ locale }).fromNow()));
		const expected = [
			...['dün', '1 gün önce', 'yarın', '5 dakika önce', '5 saat önce', '5 gün önce', '5 saniye önce', 'şimdi', '5 ay önce', '5 yıl önce'],
			...['gestern', 'vor 1 Tag', 'morgen', 'vor 5 Minuten', 'vor 5 Stunden', 'vor 5 Tagen', 'vor 5 Sekunden', 'jetzt'],
			...['vor 5 Monaten', 'vor 5 Jahren'],
		];
		for (let i = 0; i < 3; i++) {
			expect(texts()).toEqual(expected);
		}
		expect(asked.length).toBe(expected.length);
		expect(created).toEqual(['tr auto', 'tr always', 'de auto', 'de always']);
	});

	test('but neither languages nor texts are kept without limit', () => {
		const own = load();
		const past = (i) => new own(DAY_BEFORE).config({ locale: `en-x-u${i}` }).fromNow();
		for (let i = 0; i < 600; i++) {
			past(i);
		}
		created = [];
		// the last one is still there, the first one is not
		expect([past(599), past(0)]).toEqual(['1 day ago', '1 day ago']);
		expect(created).toEqual(['en-x-u0 auto', 'en-x-u0 always']);

		const ahead = (years) => new own(Date.UTC(2026 + years, 5, 15, 10)).config({ locale: 'en-x-u0' }).fromNow();
		for (let years = 2; years < 602; years++) {
			ahead(years);
		}
		asked = [];
		expect([ahead(601), ahead(2)]).toEqual(['in 601 years', 'in 2 years']);
		expect(asked).toEqual(['en-x-u0 auto: 2 year']);
	});

	test('and one of a polyfill that is loaded later', () => {
		const Polyfill = Intl.RelativeTimeFormat;
		delete Intl.RelativeTimeFormat;
		const own = load();
		const date = new own(DAY_BEFORE).config({ locale: 'de' });
		expect(() => date.fromNow()).toThrow('fromNow() requires Intl.RelativeTimeFormat which is not available in this environment.');
		Intl.RelativeTimeFormat = Polyfill;
		expect(date.fromNow()).toBe('vor 1 Tag');
		expect(created).toEqual(['de auto', 'de always']);
	});
});
