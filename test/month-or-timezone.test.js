const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { common_languages, other_languages } = require('../constants');

// "Ut" is August in Wolof and five languages of West Africa, and "Est" in Cornish. For everybody else they are UT and EST. The place tells them
// apart: the month stands between the day and the year or in front of both, a timezone next to the time or behind the date.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';
const MINUTE = 60000;

// (not in UTC, where nobody could see that UT was lost)
beforeEach(() => kk_date.config({ timezone: 'Asia/Kathmandu', locale: 'en' }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' }));

const read = (text, options) => {
	try {
		return new kk_date(text, options).getTime();
	} catch (error) {
		return error.message;
	}
};
const show = (result) => (typeof result === 'number' ? new Date(result).toISOString() : result);
/** Both modes have to give this result. */
const wrongOf = (rows) =>
	rows.flatMap(([text, expected]) =>
		[false, true]
			.filter((strict) => read(text, { strict }) !== expected)
			.map((strict) => `${text}, strict ${strict}: ${show(read(text, { strict }))}`),
	);

const ZONE_WORDS = ['ut', 'utc', 'gmt', 'z', 'est', 'edt', 'cst', 'cdt', 'mst', 'mdt', 'pst', 'pdt'];
/** All names of months that are a timezone, or end with one, in all languages of the engine: [language, name, month (0-based)] */
const NAMES = Intl.DateTimeFormat.supportedLocalesOf([...common_languages, ...other_languages])
	.flatMap((language) =>
		['long', 'short'].flatMap((style) => {
			const format = new Intl.DateTimeFormat(language, { month: style, timeZone: 'UTC', calendar: 'gregory' });
			return Array.from({ length: 12 }, (_, month) => [language, format.format(Date.UTC(2024, month, 15)), month]);
		}),
	)
	.filter(([, name], i, all) => ZONE_WORDS.includes(name.toLowerCase().split(' ').at(-1)) && all.findIndex((other) => other[1] === name) === i);
// (one language for each name)
const LANGUAGES = NAMES.map(([language]) => language);

const TIMES = {
	'13:25': 805,
	'9:05': 545,
	'01:25 PM': 805,
	'1:25 pm': 805,
	'9:05 AM': 545,
	'1:25 p.m.': 805,
	'13:25:16': 805 + 16 / 60,
	'13:25:16.123': 805 + 16.123 / 60,
};
// minutes ahead of UTC; undefined: the timezone the text is read in
const ZONES = {
	'': undefined,
	' +0300': 180,
	'+03:00': 180,
	' UTC': 0,
	' UT': 0,
	' Z': 0,
	' EST': -300,
	' GMT+3': 180,
	' (UTC)': 0,
	' (GMT+3)': 180,
	' (x)': undefined,
	' +03:00 (x)': 180,
};
const KATHMANDU = 345;
const instantOf = (day, minutes, offset = KATHMANDU) => day + Math.round((minutes - offset) * MINUTE);

describe('a name between a day and a year, or in front of both, is the month', () => {
	test('there are such names', () => {
		expect(NAMES.map(([, name]) => name)).toEqual(expect.arrayContaining(['Ut', 'Est', 'mis Est']));
	});

	const ORDERS = {
		'day, month, year': (day, name) => `${day} ${name} 2024`,
		'with a period behind the day': (day, name) => `${day}. ${name} 2024`,
		'with a comma': (day, name) => `${day} ${name}, 2024`,
		'with an ordinal': (day, name) => `${day}${day === 3 ? 'rd' : 'th'} ${name} 2024`,
		'with two digits of the year': (day, name) => `${day} ${name} 24`,
		'with dashes': (day, name) => `${day}-${name}-2024`,
		'with slashes': (day, name) => `${day}/${name}/2024`,
		'year, month, day': (day, name) => `2024 ${name} ${day}`,
		'year, month, day, with dashes': (day, name) => `2024-${name}-${String(day).padStart(2, '0')}`,
		'month, day, year': (day, name) => `${name} ${day}, 2024`,
		'month, day, year without a comma': (day, name) => `${name} ${day} 2024`,
		'weekday in front': (day, name, weekday) => `${weekday}, ${day} ${name} 2024`,
		'weekday without a comma': (day, name, weekday) => `${weekday} ${day} ${name} 2024`,
		'weekday, month, day, year': (day, name, weekday) => `${weekday}, ${name} ${day}, 2024`,
		'month, day, year behind a weekday without a comma': (day, name, weekday) => `${weekday} ${name} ${day} 2024`,
		'weekday behind': (day, name, weekday) => `${day} ${name} 2024 ${weekday}`,
	};

	test.each(Object.entries(ORDERS))('%s', (_, dateOf) => {
		const wrong = [];
		for (const [language, name, month] of NAMES) {
			kk_date.config({ locale: language });
			for (const day of [3, 27]) {
				const ms = Date.UTC(2024, month, day);
				const weekday = new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'UTC' }).format(ms);
				for (const written of [name, name.toUpperCase()]) {
					const date = dateOf(day, written, weekday);
					const rows = Object.entries(TIMES).flatMap(([time, minutes]) =>
						Object.entries(ZONES).flatMap(([zone, offset]) => [
							[`${date} ${time}${zone}`, instantOf(ms, minutes, offset)],
							// (a remark between the time and the date is read in no language)
							...(zone.includes('(') ? [] : [[`${time}${zone}, ${date}`, instantOf(ms, minutes, offset)]]),
						]),
					);
					wrong.push(...wrongOf(rows));
				}
			}
		}
		expect(wrong).toEqual([]);
	});

	test('the texts of the outside report', () => {
		const rows = {
			wo: [
				['3 Ut 2024 01:25 PM', '2024-08-03T13:25:00.000Z'],
				['23 Ut 2024 13:25 +0300', '2024-08-23T10:25:00.000Z'],
			],
			kw: [['23 Est 2024 13:25:16.123', '2024-08-23T13:25:16.123Z']],
		};
		for (const [locale, texts] of Object.entries(rows)) {
			if (Intl.DateTimeFormat.supportedLocalesOf(locale).length > 0) {
				kk_date.config({ locale, timezone: 'UTC' });
				expect(texts.map(([text]) => [text, show(read(text))])).toEqual(texts);
			}
		}
		expect(Intl.DateTimeFormat.supportedLocalesOf('kw')).toEqual(['kw']);
	});

	test('with other signs, and next to other parts of a date', () => {
		for (const [locale, rows] of [
			[
				'wo',
				[
					["3 Ut '24 1:25 PM", '2024-08-03T13:25:00.000Z'],
					["3 Ut '24 13:25 UTC", '2024-08-03T13:25:00.000Z'],
					['Ut 2nd, 2024 Fri', '2024-08-02T00:00:00.000Z'],
					['Ut. 2, 2024 Fri', '2024-08-02T00:00:00.000Z'],
					['2 Ut 2024, PM 1:25', '2024-08-02T13:25:00.000Z'],
					['2 Ut 2024, Ngo 1:25', '2024-08-02T13:25:00.000Z'],
					// another month in front of it, and only a day in front of the time
					["Mar 23 Ut '24", INVALID],
					['Mar 23rd UT, 2024 1:25 PM', '2024-03-23T13:25:00.000Z'],
					['23 Ut 13:25 UTC', INVALID],
				],
			],
			// (a weekday of two words)
			[
				'kw',
				[
					['1:25 PM, dy Sul, Est 4, 2024', '2024-08-04T13:25:00.000Z'],
					['13:25 EST, dy Sul, Est 4, 2024', '2024-08-04T18:25:00.000Z'],
					['5 tre, dy Sul, Est 4, 2024', INVALID],
					['Mar 3-Est-2024', INVALID],
					['Mar 3/Est/2024 13:25 UTC', INVALID],
				],
			],
		]) {
			kk_date.config({ locale, timezone: 'UTC' });
			for (const strict of [false, true]) {
				expect([locale, strict, ...rows.map(([text]) => [text, show(read(text, { strict }))])]).toEqual([locale, strict, ...rows]);
			}
		}
	});

	test('in no other language, and not behind a word that is none of a date', () => {
		const texts = ['3 Ut 2024 01:25 PM', '23 Est 2024 13:25:16.123', '3 EST 2024 13:25 +0300', '2024 Ut 03 13:25 +0300'];
		for (const locale of ['en', 'tr', 'fr']) {
			kk_date.config({ locale });
			expect(texts.map((text) => read(text))).toEqual(texts.map(() => INVALID));
		}
		for (const [language, name] of NAMES) {
			kk_date.config({ locale: language });
			const others = [`Room 5 ${name} 2024 13:25 +0300`, `Meeting 3 ${name} 2024 1:25 PM`, `1 ${name} 3 2024 13:25`];
			expect(others.map((text) => [text, read(text)])).toEqual(others.map((text) => [text, INVALID]));
		}
	});

	// (July in Nheengatu)
	test('"PM" behind a time always belongs to it', () => {
		const rows = [
			['3 PM 2024 13:25', '2024-07-03T13:25:00.000Z'],
			['3 PM 2024 1:25 PM +03:00', '2024-07-03T10:25:00.000Z'],
			['1:25 PM, 3 PM 2024', '2024-07-03T13:25:00.000Z'],
			['1:25 PM 3, 2024', INVALID],
		];
		const [locale = 'en'] = Intl.DateTimeFormat.supportedLocalesOf('yrl');
		kk_date.config({ locale, timezone: 'UTC' });
		const expected = locale === 'en' ? rows.map(([text]) => [text, INVALID]) : rows;
		expect(rows.map(([text]) => [text, show(read(text))])).toEqual(expected);
	});

	test('the cache does not keep the month for another language', () => {
		kk_date.caching({ status: true });
		// ("mis Est" can be read in every language)
		const [language, name, month] = NAMES.find((row) => !row[1].includes(' '));
		const text = `3 ${name} 2024 01:25 PM`;
		const found = [language, 'en', language].map((locale) => {
			kk_date.config({ locale });
			return read(text);
		});
		kk_date.caching({ status: false });
		const expected = instantOf(Date.UTC(2024, month, 3), 805);
		expect(found).toEqual([expected, INVALID, expected]);
	});
});

describe('next to a time, and behind a date, the same word is a timezone', () => {
	const DAY = Date.UTC(2024, 7, 23);
	const WORDS = { UT: 0, Ut: 0, ut: 0, EST: -300, Est: -300 };
	const PLACES = {
		'behind the time': (date, time, word) => `${date} ${time} ${word}`,
		'behind the time, which is in front': (date, time, word) => `${time} ${word}, ${date}`,
		'with a remark behind the date': (date, time, word) => `${time} ${word}, ${date} (x)`,
		'in front of the time': (date, time, word) => `${date} ${word} ${time}`,
		'behind the date': (date, time, word) => `${time} ${date} ${word}`,
	};
	const DATES = [
		'23 août 2024',
		'23 August 2024',
		'23 Ağustos 2024',
		'August 23, 2024',
		'Fri, 23 Aug 2024',
		'23-août-2024',
		'2024-08-23',
		'23.08.2024',
	];

	test.each(Object.entries(PLACES))('%s', (_, textOf) => {
		const wrong = [];
		let [count, right] = [0, 0];
		for (const locale of ['en', 'tr', ...new Set(LANGUAGES)]) {
			kk_date.config({ locale });
			for (const date of DATES) {
				for (const [word, offset] of Object.entries(WORDS)) {
					const text = textOf(date, '2:30 PM', word);
					const results = [read(text), read(text, { strict: true })];
					count += 2;
					right += results.filter((result) => result === instantOf(DAY, 870, offset)).length;
					wrong.push(
						...results
							.filter((result) => ![INVALID, instantOf(DAY, 870, offset)].includes(result))
							.map((result) => `${locale} ${text}: ${show(result)}`),
					);
				}
			}
		}
		expect(wrong).toEqual([]);
		// (in small letters, some are a label in front of a date or behind it)
		expect(right).toBeGreaterThan(count * 0.6);
	});

	test('in these languages and in all others', () => {
		const rows = [
			['23 août 2024 10:30 EST', '2024-08-23T15:30:00.000Z'],
			['23 August 2024 UT 14:30', '2024-08-23T14:30:00.000Z'],
			['7:00 PM EST Friday, July 5, 2024 (Zoom)', '2024-07-06T00:00:00.000Z'],
			['Fri Aug 23 10:30:00 EST 2024', '2024-08-23T15:30:00.000Z'],
			// (Date reads these two, and 5.2.0 did)
			['Aug 23 EST 2024', '2024-08-23T05:00:00.000Z'],
			['Aug 23 EST 2024 10:30', '2024-08-23T15:30:00.000Z'],
			['14:30 UT, 23 août 2024', '2024-08-23T14:30:00.000Z'],
			['2:30 PM 23 août 2024 EST', '2024-08-23T19:30:00.000Z'],
			['14:30 23 Ağustos 2024 UTC (x)', '2024-08-23T14:30:00.000Z'],
			['2:30 PM UTC 23 Ağustos 2024 EST', INVALID],
			['2:30 23 Ağustos 2024 PM', INVALID],
			['2:30 23 Ağustos 2024 T', INVALID],
			['14:30 EST 23 Aug 2024 t', INVALID],
			['2:30 PM, 23 Aug 2024 T', INVALID],
		];
		for (const locale of ['en', 'tr', ...new Set(LANGUAGES)]) {
			kk_date.config({ locale });
			expect([locale, ...rows.map(([text]) => [text, show(read(text))])]).toEqual([locale, ...rows]);
		}
	});
});
