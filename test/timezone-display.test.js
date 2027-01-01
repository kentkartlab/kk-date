const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { timezone_cache } = require('../constants');
const { clearTexts } = require('../src/format/result-cache');
const { BLOCK_MS } = require('../src/timezone/offset');
const { countIntlCalls } = require('./helpers/count-intl-calls');
const { runInZone } = require('./helpers/run-in-zone');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const DAY = 86400000;

beforeEach(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
	timezone_cache.clear();
	clearTexts();
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
});

// Reference: the wall clock Intl itself prints for the timezone.
const formatters = new Map();
function intlWallClock(timezone, ms) {
	let formatter = formatters.get(timezone);
	if (formatter === undefined) {
		const digits = { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' };
		formatter = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', ...digits, hourCycle: 'h23' });
		formatters.set(timezone, formatter);
	}
	const p = Object.fromEntries(formatter.formatToParts(ms).map((part) => [part.type, part.value]));
	return `${p.year.padStart(4, '0')}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

describe('the displayed wall clock equals Intl in every timezone', () => {
	const INPUTS = [(ms) => new Date(ms), (ms) => ms, (ms) => new Date(ms).toISOString()];
	const TEMPLATE = 'YYYY-MM-DD HH:mm:ss';

	test('instants of 1850-2150, also next to offset changes', () => {
		const wrong = [];
		let seed = 7;
		const random = () => {
			seed = (seed + 0x6d2b79f5) | 0;
			let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
		const zones = [...kk_date.getAvailableTimezones(), SYSTEM_TIMEZONE, 'Etc/UTC', 'GMT', 'europe/istanbul'];
		for (const zone of zones) {
			const year = 1970 + Math.floor(random() * 60);
			const instants = [
				Date.UTC(1850, 0, 1) + random() * 300 * 365 * DAY,
				Date.UTC(year, 2, 1 + random() * 60, random() * 24),
				Date.UTC(year, 8, 1 + random() * 90, random() * 24),
			];
			// the last millisecond before a change of the year's offset and the first one after it
			let [lo, hi] = [Date.UTC(year, 0, 15), Date.UTC(year, 6, 15)];
			const offset = (ms) => kk_date.getTimezoneOffset(zone, new Date(ms));
			if (offset(lo) !== offset(hi)) {
				while (hi - lo > 1) {
					const middle = Math.floor((lo + hi) / 2);
					if (offset(middle) === offset(hi)) {
						hi = middle;
					} else {
						lo = middle;
					}
				}
				instants.push(lo, hi, hi + 3600000);
			}
			for (const instant of instants) {
				const ms = Math.floor(instant);
				const expected = intlWallClock(zone, ms);
				for (const input of INPUTS) {
					// a number of up to 10 digits is Unix seconds
					if (typeof input(ms) === 'number' && Math.abs(ms) < 1e11) {
						continue;
					}
					const actual = new kk_date(input(ms)).tz(zone).format(TEMPLATE);
					if (actual !== expected) {
						wrong.push(`${zone} ${new Date(ms).toISOString()}: ${actual}, Intl ${expected}`);
					}
				}
			}
		}
		expect(wrong.slice(0, 5)).toEqual([]);
		expect(zones.length).toBeGreaterThan(400);
	});

	test('the ends of the range of Date, whose wall clock a Date cannot hold', () => {
		for (const [ms, zone, expected] of [
			[8.64e15, 'Asia/Tokyo', '275760-09-13 09:00:00'],
			[8.64e15, 'America/New_York', '275760-09-12 20:00:00'],
			[8.64e15, 'UTC', '275760-09-13 00:00:00'],
			[-8.64e15, 'Asia/Tokyo', '-271821-04-20 09:18:59'],
			[-8.64e15, 'America/New_York', '-271821-04-19 19:03:58'],
		]) {
			expect(`${zone} ${new kk_date(new Date(ms)).tz(zone).format(TEMPLATE)}`).toBe(`${zone} ${expected}`);
		}
	});

	test.each([
		['America/New_York', '-271821-04-19 19:03:58', '275760-09-12 20:00:00'],
		['Asia/Tokyo', '-271821-04-20 09:18:59', '275760-09-13 09:00:00'],
		['UTC', '-271821-04-20 00:00:00', '275760-09-13 00:00:00'],
	])('the ends of the range in the system timezone %s, whatever the machine', (timezone, first, last) => {
		// every kind of input takes its own way to the offset
		const read = runInZone(
			timezone,
			`return [-8.64e15, 8.64e15].map((ms) => [new Date(ms), ms, new Date(ms).toISOString()].map((input) => new kk_date(input).format('${TEMPLATE}')));`,
		);
		expect(read).toEqual([Array(3).fill(first), Array(3).fill(last)]);
	});

	test('an absolute instant in the system timezone, during a DST period the engine gets wrong', () => {
		// Recife had DST from 8 to 15 October 2000. V8 13.6 and later skip periods this short in Date's
		// own local time once both sides of them were looked up; Intl does not.
		const read = runInZone(
			'America/Recife',
			`for (const day of ['2000-09-01', '2000-11-01', '2000-10-01', '2000-10-20']) new Date(day + 'T12:00:00Z').getHours();
			return ['2000-10-10T12:00:00Z', '2000-10-10T15:00:00+03:00', 'Tue, 10 Oct 2000 12:00:00 GMT', Date.UTC(2000, 9, 10, 12), new Date(Date.UTC(2000, 9, 10, 12))].map((input) => new kk_date(input).format());`,
		);
		expect(read).toEqual(Array(5).fill('2000-10-10T10:00:00-02:00'));
	});
});

test('the abbreviation is the short name Intl gives, in every timezone, summer and winter', () => {
	const wrong = [];
	for (const zone of kk_date.getAvailableTimezones()) {
		const intl = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'short' });
		for (const ms of [Date.UTC(1950, 0, 1), Date.UTC(1985, 6, 1), Date.UTC(2024, 0, 15), Date.UTC(2024, 6, 15)]) {
			const expected = intl.formatToParts(ms).find((part) => part.type === 'timeZoneName').value;
			const date = new kk_date(new Date(ms)).tz(zone);
			if (date.format('z') !== expected || date.getTimezoneInfo().abbreviation !== expected) {
				wrong.push(`${zone} ${ms}: ${date.format('z')}, Intl ${expected}`);
			}
		}
	}
	expect(wrong).toEqual([]);
});

test('the abbreviation comes from the parts where the text of an engine has another form', () => {
	const { timezone_abbreviation_cache } = require('../constants');
	const original = Intl.DateTimeFormat;
	const asked = [];
	const mock = (text) => {
		timezone_abbreviation_cache.clear();
		Intl.DateTimeFormat = function DateTimeFormat(locale, options) {
			const real = new original(locale, options);
			if (options?.timeZoneName !== 'short') {
				return real;
			}
			asked.push(text);
			return {
				format: () => text,
				formatToParts: () => [
					{ type: 'weekday', value: 'M' },
					{ type: 'timeZoneName', value: 'ABC' },
				],
			};
		};
	};
	try {
		for (const text of ['M ABC', 'M', 'M, ']) {
			mock(text);
			expect(kk_date.getTimezoneAbbreviation('Asia/Tokyo', new Date(0))).toBe('ABC');
		}
		mock('M, XYZ');
		expect(kk_date.getTimezoneAbbreviation('Asia/Tokyo', new Date(0))).toBe('XYZ');
		expect(asked).toHaveLength(4);
	} finally {
		Intl.DateTimeFormat = original;
		timezone_abbreviation_cache.clear();
	}
});

test('names belong to the displayed date, in every language', () => {
	// 23:30 on Wednesday 31 January in New York is Thursday 1 February in Tokyo
	const instant = Date.UTC(2024, 1, 1, 4, 30);
	for (const locale of ['en', 'tr', 'de', 'ar', 'th', 'fa', 'zh', 'he', 'pt-BR', 'sr-Latn']) {
		for (const zone of ['America/New_York', 'Asia/Tokyo']) {
			const intl = (options) => new Intl.DateTimeFormat(locale, { ...options, timeZone: zone, calendar: 'gregory' }).format(instant);
			const date = new kk_date(instant).config({ locale }).tz(zone);
			expect(`${locale} ${date.format('dddd|ddd|MMMM|MMM')}`).toBe(
				`${locale} ${intl({ weekday: 'long' })}|${intl({ weekday: 'short' })}|${intl({ month: 'long' })}|${intl({ month: 'short' })}`,
			);
		}
	}
});

describe('formatting in another timezone does not ask Intl for every instant', () => {
	// The offset is asked for at the ends of blocks of four days, and where they differ, the moment of the
	// change is searched for once
	const SEARCH = 30; // calls to find one change to the second in four days (2^19 seconds), and its ends

	test('many instants of a few days', () => {
		const start = Date.UTC(2024, 6, 15);
		// (both at -04:00 in July; in the timezone of the system Date answers, without any call)
		const other = SYSTEM_TIMEZONE === 'America/New_York' ? 'America/Toronto' : 'America/New_York';
		const texts = [];
		kk_date.checkTimezone(other); // (the first use of a name asks Intl whether it knows it)
		const intl = countIntlCalls();
		try {
			for (let i = 0; i < 1500; i++) {
				texts.push(new kk_date(start + i * 170000).tz(other).format('YYYY-MM-DD HH:mm:ss'));
			}
			expect(intl.count()).toBeLessThanOrEqual(3); // (three days can be in two blocks, which have three ends)
			expect(intl.count()).toBeGreaterThan(0);
		} finally {
			intl.restore();
		}
		expect(texts).toEqual(
			Array.from({ length: 1500 }, (_, i) => new Date(start + i * 170000 - 4 * 3600000).toISOString().slice(0, 19).replace('T', ' ')),
		);
	});

	test('one instant a day for four years, with eight changes', () => {
		const days = Array.from({ length: 1461 }, (_, i) => Date.UTC(2020, 0, 1, 12) + i * DAY);
		const intl = countIntlCalls();
		let texts;
		try {
			// What one offset of the winter costs, when nothing is known: that of the two ends of its block. Up to ICU 76 (Node.js before
			// 22.16) the engine says only "GMT" for +00:00, and is asked for the parts of the text, too.
			kk_date.checkTimezone('Europe/London');
			intl.reset();
			kk_date.getTimezoneOffset('Europe/London', new Date(Date.UTC(1990, 0, 15)));
			const callsForOffset = intl.count() / 2;
			const says = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/London', timeZoneName: 'longOffset' }).format(Date.UTC(2020, 0, 15));
			expect(callsForOffset).toBe(says.endsWith('GMT') ? 3 : 1);
			intl.reset();
			texts = days.map((ms) => new kk_date(ms).tz('Europe/London').format('YYYY-MM-DD HH:mm:ss'));
			expect(intl.count()).toBeLessThanOrEqual((Math.ceil(1461 / 4) + 2 + 8 * SEARCH) * callsForOffset);
			intl.reset();
			for (const ms of days) {
				new kk_date(ms + 1000).tz('Europe/London').format('YYYY-MM-DD HH:mm:ss');
			}
			expect(intl.count()).toBe(0); // everything about these four years is known
		} finally {
			intl.restore();
		}
		expect(texts).toEqual(days.map((ms) => intlWallClock('Europe/London', ms)));
	});

	test('no two changes of an offset are in one block (moment-timezone has all of them)', () => {
		let changes = 0;
		let closest = Number.POSITIVE_INFINITY;
		for (const name of moment.tz.names()) {
			const { untils, offsets } = moment.tz.zone(name);
			let last = Number.NEGATIVE_INFINITY;
			for (let i = 0; i + 1 < offsets.length; i++) {
				if (offsets[i] !== offsets[i + 1]) {
					changes++;
					closest = Math.min(closest, untils[i] - last);
					last = untils[i];
				}
			}
		}
		expect(changes).toBeGreaterThan(50000);
		expect(closest).toBeGreaterThan(BLOCK_MS + DAY); // a day to spare
	});

	test.each([
		['America/Recife', Date.UTC(2000, 8, 28), 30], // summer time for one week
		['Asia/Gaza', Date.UTC(2040, 9, 10), 25],
		['Australia/Lord_Howe', Date.UTC(2026, 3, 1), 8], // 30 minutes
		['Asia/Kathmandu', Date.UTC(1985, 11, 28), 8], // 5:30 to 5:45
		['Pacific/Apia', Date.UTC(2011, 11, 27), 8], // a day is skipped
		['America/New_York', Date.UTC(1883, 10, 16), 5], // local mean time, with seconds
		['Africa/Monrovia', Date.UTC(1972, 0, 4), 7], // an offset with seconds until 1972
	])('every quarter of an hour around the changes in %s', (zone, start, days) => {
		const wrong = [];
		const offsets = new Set();
		// backwards, so that the change is not found from its earlier side only
		for (let ms = start + days * DAY; ms >= start; ms -= 900000) {
			for (const instant of [ms, ms - 1]) {
				const actual = new kk_date(new Date(instant)).tz(zone).format('YYYY-MM-DD HH:mm:ss');
				const expected = intlWallClock(zone, instant);
				offsets.add(kk_date.getTimezoneOffset(zone, new Date(instant)));
				if (actual !== expected) {
					wrong.push(`${new Date(instant).toISOString()}: ${actual}, Intl ${expected}`);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(offsets.size).toBeGreaterThan(1);
	});

	test('names of months and weekdays are asked for once', () => {
		const names = new Intl.DateTimeFormat('de', { weekday: 'long', month: 'long', timeZone: 'UTC' });
		const days = Array.from({ length: 800 }, (_, i) => Date.UTC(2023, 0, 1, 12) + i * DAY);
		const expected = days.map((ms) => {
			const parts = Object.fromEntries(names.formatToParts(ms).map((part) => [part.type, part.value]));
			return `${parts.weekday} ${parts.month}`;
		});
		kk_date.config({ timezone: 'UTC' });
		const intl = countIntlCalls();
		let texts;
		try {
			texts = days.map((ms) => new kk_date(ms).config({ locale: 'de' }).format('dddd MMMM'));
			// (the weekdays twice: alone, and next to another field, where Latvian writes them small)
			expect(intl.count()).toBeLessThanOrEqual(7 + 7 + 12);
		} finally {
			intl.restore();
		}
		expect(texts).toEqual(expected);
	});
});

// In Accra, the clocks were 52 seconds behind UTC until the 20th century. The timezone data of today's engines have another
// time for it, so that Intl gets the old one here.
test('an offset of less than a minute behind UTC keeps its sign, like in moment', () => {
	const noon = Date.UTC(1900, 0, 15, 12);
	moment.tz.add('Test/Accra|LMT|.Q|0|'); // (52 of 60 in the numbers of moment-timezone)
	const reference = moment.tz(noon, 'Test/Accra');
	expect(reference.utcOffset() * 60).toBe(-52);
	const TEMPLATE = 'YYYY-MM-DD HH:mm:ss Z ZZ';
	const shown = runInZone(
		'UTC',
		`return new kk_date(${noon}).tz('Africa/Accra').format('${TEMPLATE}');`,
		undefined,
		`const { get } = Object.getOwnPropertyDescriptor(Intl.DateTimeFormat.prototype, 'format');
		Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', {
			configurable: true,
			get() {
				const { timeZone, timeZoneName } = this.resolvedOptions();
				return timeZone.startsWith('Africa/') && timeZoneName === 'longOffset' ? () => 'M, GMT-00:00:52' : get.call(this);
			},
		});`,
	);
	expect(shown).toBe(reference.format(TEMPLATE));
	expect(shown).toBe('1900-01-15 11:59:08 -00:00 -0000');
});
