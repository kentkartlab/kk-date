const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { common_languages, other_languages } = require('../constants');

// Danish and Finnish write a time with dots: new Date().toLocaleString('da') is "23.8.2024, 14.05.07", and threw. In other languages it can be a price or
// a second date, so there something next to it has to say that it is a time. The expected instants are those Intl has printed. (Indonesian writes them
// so, too, but behind "23/8/2024": a date with slashes is month first, whatever the language is.)

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';
const STRICT = { strict: true };
const LANGUAGES = Intl.DateTimeFormat.supportedLocalesOf([
	...common_languages,
	...other_languages,
	'en-GB',
	'en-FI',
	'en-DK',
	'sv-FI',
	'de-AT',
	'fr-CH',
]);

beforeEach(() => kk_date.config({ timezone: 'UTC', locale: 'en', strict: false }));
afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
	kk_date.caching({ status: false });
});

const read = (text, options) => {
	try {
		return new kk_date(text, options).format('YYYY-MM-DD HH:mm:ss');
	} catch ({ message }) {
		return message;
	}
};
/** Rows of [text, the same with colons or null for an invalid one]: what is read with and without strict */
const shown = (rows) => rows.map(([text]) => [text, read(text), read(text, STRICT)]);
const expected = (rows, answer = INVALID) => rows.map(([text, clock = answer]) => [text, clock, clock]);

const signBetween = (locale, options, one, other) => {
	const parts = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).formatToParts(Date.UTC(2024, 7, 23, 14, 5));
	const at = parts.findIndex(({ type }) => type === one);
	return parts[at + 2]?.type === other ? parts[at + 1].value : undefined;
};
const MINUTES = { hour: 'numeric', minute: 'numeric' };
const DAY = { day: 'numeric', month: 'numeric', year: 'numeric' };
/** Whether Intl writes "14.05" in a language */
const hasDots = (locale) => signBetween(locale, MINUTES, 'hour', 'minute') === '.';

describe('what Intl prints comes back with the same global language', () => {
	const SECONDS = { ...MINUTES, second: 'numeric' };
	const STYLES = [
		{ ...DAY, ...SECONDS }, // toLocaleString()
		{ ...DAY, ...MINUTES },
		{ dateStyle: 'short', timeStyle: 'short' },
		{ dateStyle: 'short', timeStyle: 'medium' },
		{ dateStyle: 'short', timeStyle: 'long' },
		{ year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' },
		{ weekday: 'short', ...DAY, ...MINUTES },
		{ weekday: 'long', ...DAY, ...SECONDS },
		{ ...DAY, ...SECONDS, hour12: true },
		{ ...DAY, ...SECONDS, timeZoneName: 'short' },
		{ ...DAY, ...SECONDS, fractionalSecondDigits: 3 },
	];
	const INSTANTS = [
		Date.UTC(2024, 0, 1, 4, 5, 9, 120),
		Date.UTC(2024, 7, 3, 18, 35, 0, 7),
		Date.UTC(2024, 7, 8, 11, 59, 59, 999),
		Date.UTC(2024, 1, 12, 23, 1, 1),
		Date.UTC(2024, 10, 13, 12, 30, 15, 500),
		Date.UTC(2024, 7, 23, 9, 5, 7, 45),
		Date.UTC(2024, 11, 31, 6, 0),
	];
	// (each with an offset that Intl prints as one: "GMT+5.30", "GMT-4". Not "EET")
	const ZONES = ['Asia/Kolkata', 'America/New_York', 'Europe/Istanbul'];
	/** What kk-date does not read as Intl has printed it: [text, strict, what it has read, the instant] */
	const mistakes = (locale) => {
		const texts = [];
		for (const timezone of ZONES) {
			kk_date.config({ locale, timezone });
			for (const options of STYLES) {
				const format = new Intl.DateTimeFormat(locale, { ...options, timeZone: timezone });
				const step =
					options.fractionalSecondDigits !== undefined ? 1 : options.second !== undefined || /medium|long/.test(options.timeStyle) ? 1000 : 60000;
				for (const ms of INSTANTS) {
					const text = format.format(ms);
					// (data of Intl that has colons here, or an abbreviation for the timezone)
					if (/\d\.\d\d(?:\.\d\d)?(?!.*\d:)/.test(text) && !/ [A-Z]{3,4}$/.test(text)) {
						for (const strict of [false, true]) {
							const found = attempt(() => new kk_date(text, { strict }).getTime());
							texts.push([text, strict, found, Math.floor(ms / step) * step]);
						}
					}
				}
			}
		}
		return { count: texts.length, wrong: texts.filter(([, , found, ms]) => found !== ms) };
	};
	const attempt = (run) => {
		try {
			return run();
		} catch ({ message }) {
			return message;
		}
	};

	// (the older data of Node.js 22.0.0 have colons in some of the styles of Swedish in Finland)
	test.each([
		['da', 350],
		['fi', 350],
		['da-DK', 350],
		['fi-FI', 350],
		['sv-FI', 250],
	])('%s', (locale, least) => {
		const { count, wrong } = mistakes(locale);
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThanOrEqual(hasDots(locale) ? least : 0);
	});

	test.each(['id', 'id-ID', 'ms-ID', 'en-FI', 'en-DK'])('%s: dates with slashes are refused, and never another day', (locale) => {
		const { count, wrong } = mistakes(locale);
		expect(new Set(wrong.map(([, , found]) => found))).toEqual(new Set(count === 0 ? [] : [INVALID]));
		expect(wrong.length).toBe(count);
	});
});

// [text, what it is when the global language writes such times]
const DATES = [
	['23.8.2024', '2024-08-23'],
	['23.08.2024', '2024-08-23'],
	['23-08-2024', '2024-08-23'],
	['2024-08-23', '2024-08-23'],
	['2024.8.23', '2024-08-23'],
	['2024/8/23', '2024-08-23'],
	['1.2.2024', '2024-02-01'],
	['Dato: 23.8.2024', '2024-08-23'],
	['Fri, 23.8.2024', '2024-08-23'],
];
const TIMES = [
	['14.05', '14:05:00'],
	['14.05.07', '14:05:07'],
	['9.05', '09:05:00'],
	['09.05.07', '09:05:07'],
	['0.00', '00:00:00'],
	['23.59.59', '23:59:59'],
	['14.05.07,123', '14:05:07'],
];
const GAPS = [' ', ', '];
const combined = (dates, times, gaps) =>
	dates.flatMap(([date, day]) => times.flatMap(([time, clock]) => gaps.map((gap) => [`${date}${gap}${time}`, `${day} ${clock}`])));

describe('without a word next to it', () => {
	test('it is a time in the languages in which Intl writes times so, and in no other', () => {
		const rows = combined(DATES, TIMES, GAPS);
		const sample = rows.filter((_, i) => i % 17 === 0);
		let [dots, colons] = [0, 0];
		for (const locale of LANGUAGES) {
			kk_date.config({ locale });
			const isOwn = hasDots(locale);
			const texts = isOwn ? rows : sample;
			expect([locale, ...shown(texts)]).toEqual([locale, ...(isOwn ? expected(texts) : expected(texts.map(([text]) => [text])))]);
			dots += isOwn ? 1 : 0;
			colons += isOwn ? 0 : 1;
		}
		expect(dots).toBeGreaterThanOrEqual(3); // (Danish, Finnish and Indonesian)
		expect(colons).toBeGreaterThan(150);
	});

	test('behind a date with slashes it is none, as no American writes it', () => {
		const dates = ['23/8/2024', '5/8/2024', '05/08/2024', '8/8/2024', '8/23/2024', '23/08/24', '5/8/24', 'Jum, 23/8/2024', 'Fri, 8/23/2024'];
		const times = [', 14.05.07', ', 14.05', ' 14.05', ' 2.05 pm', ', 2.05.07 PM', ' 14.05 GMT', ' kl. 14.05', ' pukul 14.05', ' saat 14.05'];
		const rows = dates.flatMap((date) => times.map((time) => [`${date}${time}`]));
		for (const locale of ['id', 'da', 'fi', 'en', 'en-GB', 'en-DK', 'tr']) {
			kk_date.config({ locale });
			expect([locale, ...shown(rows)]).toEqual([locale, ...expected(rows)]);
		}
	});

	// Danish has dots in its dates: a second one of the same kind is no time. And "24-08-23" is a day of 2024 in Sinhala
	test('behind a year of two digits it can be a second date', () => {
		for (const locale of ['da', 'fi', 'id', 'en', 'de']) {
			kk_date.config({ locale });
			const rows = ['23.08.24, 17.05.07', '23.08.24 17.05.07', '23.08.24, 17.05', '24-08-23, 17.05.07', '24-08-23 17.05', '23-08-24 kl. 17.05'];
			expect([locale, ...shown(rows.map((text) => [text]))]).toEqual([locale, ...expected(rows.map((text) => [text]))]);
		}
	});
});

describe('a word or a timezone next to it makes it a time in every language', () => {
	const ROWS = [
		...['klo', 'kl.', 'kl', 'KL.', 'klockan', 'klokken', 'pukul', 'jam', 'saat', 'Saat', 'godz.', 'o godz.', 'alle ore'].map((word) => [
			`${word} 14.05`,
		]),
		...['14.05 Uhr', 'um 14.05 Uhr', '2.05 pm', '2.05pm', '2.05 PM', '2.05 p.m.', '2.05 p. m.', 'at 2.05 pm', 'kl.14.05', 'kl. 14.05 (note)'].map(
			(time) => [time],
		),
		...['14.05 UTC', '14.05 GMT', '14.05 GMT+0', '14.05 UTC+00:00', 'klo 14.05 UTC', '2.05 pm GMT'].map((time) => [time]),
	].flatMap(([time]) => ['23.8.2024', '23.08.24', '2024-08-23', '23-08-2024'].map((date) => [`${date} ${time}`, '2024-08-23 14:05:00']));
	const SECONDS = [
		['23.8.2024 klo 14.05.07', '2024-08-23 14:05:07'],
		['23.8.2024, kl. 14.05.07', '2024-08-23 14:05:07'],
		['pe 23.8.2024 klo 14.05.07', '2024-08-23 14:05:07'],
		['23.08.2024 um 14.05.07 Uhr', '2024-08-23 14:05:07'],
		['23.8.2024, 2.05.07 PM', '2024-08-23 14:05:07'],
		['23.8.2024 14.05.07 GMT+3', '2024-08-23 11:05:07'],
		['23.8.2024 14.05.07 GMT+5.30', '2024-08-23 08:35:07'],
		['23.8.2024, 14.05 UTC\u22124', '2024-08-23 18:05:00'],
		['23.8.2024 klo 12.05 am', '2024-08-23 00:05:00'],
		['23.8.2024 klo 14.05 (UTC+3)', '2024-08-23 11:05:00'],
		['sexta-feira, 23.08.24 kl. 14.05', '2024-08-23 14:05:00'],
		['Abfahrts-Zeit: 23.8.2024 klo 14.05', '2024-08-23 14:05:00'],
	];

	test.each(['en', 'de', 'tr', 'pl', 'it', 'ja', 'ar', 'da', 'fi', 'id'])('%s', (locale) => {
		kk_date.config({ locale });
		const rows = [...ROWS, ...SECONDS];
		expect(shown(rows)).toEqual(expected(rows));
	});

	test('the part of the day is that of the global language', () => {
		kk_date.config({ locale: 'fi' });
		const rows = [
			['23.8.2024 klo 2.05.07 ip.', '2024-08-23 14:05:07'],
			['23.8.2024 klo 2.05.07 ap.', '2024-08-23 02:05:07'],
			['23.8.2024 2.05 ip.', '2024-08-23 14:05:00'],
			['23.8.2024 14.05 kr'],
			['23.8.2024 klo 2.05 foo'],
		];
		expect(shown(rows)).toEqual(expected(rows));
		kk_date.config({ locale: 'da' });
		expect(shown([['23.8.2024 2.05 ip.']])).toEqual(expected([['23.8.2024 2.05 ip.']]));
	});
});

describe('everything else stays no date', () => {
	const NONE = [
		// (an amount, a percentage, a quantity, hours that somebody has worked)
		...[
			'14.05 \u20ac',
			'\u20ac14.05',
			'$14.05',
			'14.05 kr',
			'14.05 EUR',
			'14.05%',
			'14.05 kg',
			'14.05 m',
			'14.05 h',
			'14.05 hrs',
			'14.05 uur',
			'14.05 x',
		],
		...['at 14.05', 'um 14.05', '@ 14.05', 'a 14.05', '\u00e0 14.05', 'Rev 14.05', 'v14.05', 'ca. 14.05', 'den 14.05', 'Zimmer 14.05'],
		// a version, an address, a list, a range, a second date
		...['3.4', '14.5', '14.05.07.08', '10.10.10.100', '14.05.07.000', '14.05,5', '14.05 15.05', '14.05, 15.05', '14.05.2024', '14.05.'],
		...['8.30-16.30', '8.30 - 16.30', '8.30 \u2013 16.30', 'kl. 8.30-16.30', 'klo 8.30 - 16.30', 'kl. 8.30 til 16.30', 'saat 8.30 9.30'],
		// no time of a clock
		...['24.00', '25.05', '14.60', '14.05.60', 'klo 24.05', 'kl. 14.60', 'klo 14', 'klo 14.5', '14.05 pm Abend', '15.05 foo'],
	];

	test.each(['en', 'de', 'tr', 'da', 'fi', 'id'])('%s', (locale) => {
		kk_date.config({ locale });
		const rows = ['23.8.2024', '2024-08-23'].flatMap((date) => NONE.flatMap((time) => GAPS.map((gap) => [`${date}${gap}${time}`])));
		expect(shown(rows)).toEqual(expected(rows));
	});

	// (the letters for GMT in Sinhala and Bulgarian, which are a remark for kk-date)
	test('with a number in a remark, which can be an offset', () => {
		for (const locale of ['da', 'si', 'bg']) {
			kk_date.config({ locale, timezone: 'Asia/Tokyo' });
			const rows = ['(ග්‍රිමවේ+5.30)', '(Гринуич+5)', '(14.06)', '(5)'].flatMap((remark) => [
				[`23.8.2024 14.05 ${remark}`],
				[`23.8.2024 kl. 14.05 ${remark}`],
			]);
			expect([locale, ...shown(rows)]).toEqual([locale, ...expected(rows)]);
		}
	});

	test('a part of a date, or something else in front of the time', () => {
		const rows = [
			'2024 14.05',
			'23.8. 14.05',
			'8.2024 14.05',
			'1.2.3 14.05',
			'32.1.2024 14.05',
			'23.8.2024 - 14.05',
			'23.8.2024: 14.05',
			'23.8.2024,14.05',
		];
		rows.push('Version 1.2.10 14.05', '5, 23.8.2024 14.05', '23.8.2024 24.8.2024 14.05', '14.05', '14.05 kl.', 'kl. 14.05');
		for (const locale of ['en', 'da', 'id']) {
			kk_date.config({ locale });
			expect([locale, ...shown(rows.map((text) => [text]))]).toEqual([locale, ...expected(rows.map((text) => [text]))]);
		}
	});
});

test('the cache does not keep the answer for another language', () => {
	kk_date.caching({ status: true });
	for (let i = 0; i < 2; i++) {
		for (const [locale, answer] of [
			['da', '2024-08-23 14:05:07'],
			['en', INVALID],
			['fi', '2024-08-23 14:05:07'],
			['tr', INVALID],
		]) {
			kk_date.config({ locale });
			expect([locale, read('23.8.2024, 14.05.07')]).toEqual([locale, answer]);
			expect([locale, read('23.8.2024 kl. 14.05')]).toEqual([locale, '2024-08-23 14:05:00']);
		}
	}
	kk_date.caching({ status: false });
});

// ("23.08.2024 um 14.05 Uhr" was read, and the same behind the name of a month refused)
describe('with "Uhr" behind it, also behind the name of a month', () => {
	test('is a time', () => {
		const DATES = [
			'23. August 2024',
			'23. Aug. 2024',
			'Freitag, 23. August 2024',
			'Fr., 23. Aug. 2024',
			'23 August 2024',
			'August 23, 2024',
			'23 août 2024',
		];
		const TIMES = {
			'14.05 Uhr': '14:05:00',
			'um 14.05 Uhr': '14:05:00',
			', 14.05 Uhr': '14:05:00',
			'14.05.07 Uhr': '14:05:07',
			'8.30 Uhr': '08:30:00',
		};
		for (const locale of ['de', 'en', 'tr']) {
			kk_date.config({ locale });
			for (const date of DATES) {
				const rows = Object.entries(TIMES).map(([time, clock]) => [`${date} ${time}`.replace(' ,', ','), `2024-08-23 ${clock}`]);
				expect([locale, ...shown(rows)]).toEqual([locale, ...expected(rows)]);
			}
		}
	});

	test('is none in a range, and without the word', () => {
		for (const locale of ['de', 'en']) {
			kk_date.config({ locale });
			const rows = [
				...['8.30-16.30 Uhr', '8.30 - 16.30 Uhr', '8.30 bis 16.30 Uhr', 'von 8.30 bis 16.30 Uhr', '24.30 Uhr', '14.65 Uhr', '14.5 Uhr', '14.055 Uhr'],
				...['14.05', 'um 14.05', '14.05 Euro', '1.2.14.05 Uhr', '14.05 Uhren', '14.05 und 15.05 Uhr'],
			].map((time) => [`23. August 2024 ${time}`, null]);
			expect(shown(rows)).toEqual(rows.map(([text]) => [text, INVALID, INVALID]));
		}
		// (a weekday that is another one, and a day that does not exist)
		kk_date.config({ locale: 'de' });
		expect(shown([['Montag, 23. August 2024 um 14.05 Uhr'], ['30. Februar 2024 um 14.05 Uhr']])).toEqual([
			['Montag, 23. August 2024 um 14.05 Uhr', '2024-08-23 14:05:00', INVALID],
			['30. Februar 2024 um 14.05 Uhr', INVALID, INVALID],
		]);
	});
});
