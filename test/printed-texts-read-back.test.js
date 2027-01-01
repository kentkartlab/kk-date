const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');

// What format() prints is read back without the template: as the same date, or not at all, but never as another one. The fields of the date come from
// the instant and the offset of the timezone, not from format().

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const YEAR = 2024;
const HOUR = 3600000;
// (without daylight saving time, 3 hours ahead of UTC)
const TIMEZONE = 'Europe/Istanbul';
const OFFSET = 3 * HOUR;

beforeEach(() => {
	jest.useFakeTimers({ now: Date.UTC(YEAR, 5, 15, 12) });
	kk_date.config({ timezone: TIMEZONE, locale: 'en' });
});

afterEach(() => {
	jest.useRealTimers();
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const read = (text) => {
	try {
		return new kk_date(text).getTime();
	} catch (error) {
		return error.message;
	}
};

// The day behind the month where there are slashes, and four digits of the year unless there are dots, dashes or a name
const DATES = [
	...['YYYY-MM-DD', 'YYYY-M-D', 'YYYY/MM/DD', 'YYYY.MM.DD', 'YYYY MM DD', 'YYYYMMDD', 'DD.MM.YYYY', 'D.M.YYYY', 'D. M. YYYY', 'DD-MM-YYYY'],
	...['D-M-YYYY', 'DD MM YYYY', 'DD.MM.YY', 'D.M.YY', 'DD-MM-YY', 'MM/DD/YYYY', 'M/D/YYYY', 'M/D/YY'],
	...['D MMMM YYYY', 'DD MMM YYYY', 'D. MMMM YYYY', 'D. MMM YYYY', 'MMMM D, YYYY', 'MMM D YYYY', 'Do MMMM YYYY', 'MMMM Do, YYYY', 'YYYY MMMM D'],
	...[
		'YYYY, MMMM D',
		'D-MMM-YYYY',
		'D-MMMM-YYYY',
		'DD-MMM-YY',
		'MMM-D-YYYY',
		'YYYY-MMM-DD',
		'YYYY/MMMM/D',
		'DD/MMM/YYYY',
		'DD/MMM/YY',
		'DD.MMM.YYYY',
	],
	...[
		'DDMMMYYYY',
		'DDMMMYY',
		'D MMMM, YYYY',
		'D MMMM',
		'MMMM D',
		'D-MMM',
		"D MMM 'YY",
		'GGGG-[W]WW-E',
		'GGGG[W]WWE',
		'YYYY-DDDD',

		'[#]DD MMM YYYY',
	],
];
const TIMES = ['HH:mm', 'H:mm', 'HH:mm:ss', 'HH:mm:ss.SSS', 'HH:mm:ss,SSS', 'hh:mm A', 'h:mm:ss a', 'h:mma', 'HH.mm', 'HHmm', 'HHmmss', 'HH'];
const ZONES = ['', '', 'Z', ' Z', ' ZZ', 'ZZ', ' [UTC]Z', ' [(UTC]Z[)]', ' z'];
// {d}: the date, {t}: the time and its timezone, {w}: the weekday
const ORDERS = [
	...['{d}', '{d} {w}', '{w}, {d}', '{w} {d}', '{d} [(]{w}[)]', '[(]{w}[)] {d}', '{d}, {w}'],
	...['{d} {t}', '{d}, {t}', '{d}[T]{t}', '{d} [-] {t}', '{d} [at] {t}', '{t} {d}', '{t}, {d}', '{w}, {d} {t}', '{d} {w} {t}', '{d} {t} {w}'],
	...['{t}, {w}, {d}', '{d} [(]{w}[)] {t}', '{t} {d} [(]{w}[)]', '{d} {t} [(]{w}[)]', '{t} [(]{w}[)] {d}'],
];
const LANGUAGES = ['en', 'tr', 'de', 'fr', 'es', 'ru', 'ja', 'pt', 'pl', 'ar'];

// A generator with a fixed start: the same templates in every run
function* numbers(seed) {
	let state = seed;
	while (true) {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		yield state >>> 8;
	}
}

/**
 * The instant a text with these templates stands for.
 *
 * @param {number} instant - the one that was printed
 * @param {string} date
 * @param {string|null} time - null when there is none
 */
function meant(instant, date, time) {
	const wall = instant + OFFSET;
	const midnight = wall - (wall % (24 * HOUR));
	// (a date without a year is one of this year)
	const day = /Y|G/.test(date) ? midnight : Date.UTC(YEAR, new Date(midnight).getUTCMonth(), new Date(midnight).getUTCDate());
	const unit = time === null ? 24 * HOUR : /SSS/.test(time) ? 1 : /ss/.test(time) ? 1000 : /mm/.test(time) ? 60000 : HOUR;
	const ofDay = wall - midnight;
	return day + (ofDay - (ofDay % unit)) - OFFSET;
}

// A number behind a date without a colon can be its year: "23 August 1730", "23 Aug 17"
const isAmbiguous = (date, time) => time !== null && !time.includes(':') && !/Y|G/.test(date);

test('the same date, or none', () => {
	const next = numbers(20241231);
	const pick = (list) => list[next.next().value % list.length];
	const wrong = [];
	let readable = 0;
	let count = 0;
	for (let i = 0; i < 9000; i++) {
		const locale = pick(LANGUAGES);
		kk_date.config({ locale });
		const [date, order, weekday] = [pick(DATES), pick(ORDERS), pick(['dddd', 'ddd', 'dd'])];
		const time = order.includes('{t}') ? pick(TIMES) : null;
		if (isAmbiguous(date, time)) {
			continue;
		}
		const template = order
			.replace('{d}', date)
			.replace('{w}', weekday)
			.replace('{t}', `${time}${pick(ZONES)}`);
		const instant = Date.UTC(2020 + (next.next().value % 10), next.next().value % 12, 1 + (next.next().value % 28)) + (next.next().value % 86400000);
		const text = new kk_date(instant).format(template);
		const result = read(text);
		count++;
		if (result === 'Invalid Date') {
			continue;
		}
		readable++;
		if (result !== meant(instant, date, time)) {
			wrong.push(`${locale} ${template} ${JSON.stringify(text)}: ${new Date(result).toISOString()}`);
		}
	}
	expect(wrong).toEqual([]);
	expect(count).toBeGreaterThan(8000);
	expect(readable).toBeGreaterThan(4500);
});

// Of the templates people use, with every weekday, day and month of a year: read back always or never, so that nobody finds out in March
describe('which templates are read back', () => {
	const DAYS = Array.from({ length: 24 }, (_, i) => Date.UTC(YEAR, i % 12, 1 + ((i * 7) % 28), 6 + (i % 12), 5 + 2 * i) - OFFSET);
	const outcome = (template, locale) => {
		kk_date.config({ locale });
		const results = DAYS.map((instant) => {
			const result = read(new kk_date(instant).format(template));
			const time = template.includes('A') ? 'HH:mm A' : (/H.*/.exec(template)?.[0] ?? null);
			return result === 'Invalid Date' ? 'refused' : result === meant(instant, template, time) ? 'read' : 'wrong';
		});
		return [...new Set(results)].join(' and ');
	};

	test.each([
		...['DD.MM.YYYY dddd', 'DD.MM.YYYY ddd', 'YYYY-MM-DD ddd', 'YYYY-M-D dddd', 'YYYY-MM-DD ddd HH:mm', 'DD.MM.YYYY HH:mm dddd', 'M/D/YYYY dddd'],
		...['dddd DD.MM.YYYY', 'ddd, DD.MM.YYYY HH:mm', 'HH:mm, DD.MM.YYYY', 'HH:mm, YYYY-MM-DD', 'HH:mm YYYY-MM-DD dddd', 'h:mm A, YYYY/MM/DD'],
		...['D MMMM YYYY [(]dddd[)]', '[(]ddd[)] D MMMM YYYY', 'D MMMM YYYY dddd HH:mm', 'D MMMM YYYY HH:mm dddd'],
		...['HH:mm, D MMMM YYYY', 'HH:mm D MMMM YYYY', 'HH:mm dddd, D MMMM YYYY', 'h:mm A, MMMM D, YYYY', 'HH:mm, D MMMM', 'MMMM D h:mm A'],
		...[
			'YYYY-MMM-DD',
			'YYYY-MMMM-D HH:mm',
			'DD-MMM-YY',
			'D-MMM',
			'MMM-D-YYYY',
			'DDMMMYYYY',
			'DDMMMYY HH:mm',
			'YYYY/MMM/DD',
			'ddd MMM DD HH:mm:ss YYYY',
		],
	])('read: %s', (template) => {
		const locales = ['en', 'tr', 'de', 'fr', 'es', 'it', 'pt', 'ru', 'pl'];
		expect(locales.map((locale) => [locale, outcome(template, locale)])).toEqual(locales.map((locale) => [locale, 'read']));
	});

	test.each([
		// digits without separators are rather a number, except in front of a time
		...['YYYYMMDD dddd', 'dddd YYYYMMDD', 'HH:mm YYYYMMDD', 'YYYYMMDD, HH:mm', 'DDMMYYYY', 'YYMMDD', 'YYYYMMDD HHmm'],
		// ISO 8601 has a T in front of the time
		...['GGGG-[W]WW-E HH:mm', 'YYYY-DDDD', 'YYYY-DDDD HH:mm'],
		// a range, an amount, a version
		...['YYYY-MM-DD [-] HH:mm', 'D MMMM YYYY [-] HH:mm', 'DD.MM.YYYY HH.mm', 'D-MMMM-YYYY dddd', 'DD.MM.YYYY dddd [KW] W'],
	])('refused: %s', (template) => {
		const locales = ['en', 'tr', 'fr'];
		expect(locales.map((locale) => [locale, outcome(template, locale)])).toEqual(locales.map((locale) => [locale, 'refused']));
	});
});
