// docs/API-REFERENCE.md: [part of a sentence, value of its first example, of its second, …]
const moment = require('moment');
const kk_date = require('../../index');
const { INVALID, OTHER, resultOf, readAs, within, behind, onlyIn, whereCalled, read, valid, notValid, resultOfCall, is } = require('./values');

const TIME = '2024-08-23 10:30';
const WITH_TIME = `${TIME} `;
const AUGUST_23 = '2024-08-23';
const inLocale = (locale, value) => within({ locale }, value);
const strict = (value) => read({ strict: true }, value);
/** Strict, the text is no date, and by default it is this one. */
const onlyLoose = (value) => [value, strict(INVALID)];
const nameOfUtcIn = (locale) =>
	new Intl.DateTimeFormat(locale, { timeZone: 'UTC', timeZoneName: 'short' }).formatToParts(0).find(({ type }) => type === 'timeZoneName').value;

module.exports = [
	["a text such as `'2024-08-23 10:00:00'` is read and displayed in the timezone of the system", '2024-08-23 10:00'],
	["Only `require('kk-date')` is public", OTHER], // (package-contents.test.js)
	[
		'A text with a timezone of its own (`Z`, `+03:00`, `+0300`, `+03`, `GMT`, `EST`, …)',
		...Array(3).fill(within({ timezone: 'Asia/Tokyo' }, behind('2024-08-23T10:00:00', '2024-08-23 16:00'))),
	],
	[
		'Lists (`[2024, 7, 23]` is a day in August for moment, and in July for `Date`), functions, symbols and durations are invalid.',
		is(['2024-08-23', '2024-07-23', INVALID, INVALID, INVALID, INVALID], () => [
			moment([2024, 7, 23]).format('YYYY-MM-DD'),
			`2024-0${new Date([2024, 7, 23]).getMonth() + 1}-${new Date([2024, 7, 23]).getDate()}`,
			...[[2024, 7, 23], () => new Date(), Symbol('2024-07-23'), kk_date.duration(1, 'days')].map((input) => {
				try {
					return new kk_date(input).format();
				} catch (error) {
					return error.message;
				}
			}),
		]),
	],

	// ISO 8601 and other notations
	[
		'| `20240823T103000Z`, `20240823T1030`, `20240823 10:30:00`, `20240823 10:30 UTC`, `20240823 2:30 PM` | iCalendar, AWS, SQL Server.',
		...Array(3).fill(TIME),
		within({ timezone: 'Asia/Tokyo' }, '2024-08-23 19:30'),
		'2024-08-23 14:30',
	],
	['| Hours alone | `2024-08-23T10`, `2024-08-23T10:30+03` | |', '2024-08-23 10:00', '2024-08-23 07:30'],
	['`2024-08-23T10:30:00 UTC`, `2024-08-23T10:30:00 +03:00` | As Moment.js reads them |', TIME, '2024-08-23 07:30'],
	['`2024-08-23T10:30:00.123456789Z`, `2024-08-23 10:30:00,123` | Any number of digits', '2024-08-23 10:30:00.123', '2024-08-23 10:30:00.123'],
	[
		'| Weeks | `2024-W34-5`, `2024W345`, `2024-W34` | ISO weeks (Monday is 1). A week alone is its Monday |',
		'2024-08-23',
		'2024-08-23',
		'2024-08-19',
	],
	['`2024-236T10:30`, `2024236T1030` | Only with a time: `2024-236` alone is invalid', TIME, TIME, INVALID],
	[
		'A week without a time (`2024-W34`, `2024-W34-5`) is only read in the years 1700 to 2199, and so are eight digits alone (`20240823`).',
		'2024-08-19',
		'2024-08-23',
		[
			AUGUST_23,
			(text) => [1699, 2200].every((year) => readAs(text.replace('2024', year)) === INVALID && valid('YYYYMMDD')(text.replace('2024', year))),
		],
	], // documented-limits.test.js
	['| Leap seconds | `2016-12-31T23:59:60Z` | The second before it, as in Temporal.', '2016-12-31 23:59:59'],
	[
		'in Istanbul, `2017-01-01T02:59:60` is one, and `2016-12-31T23:59:60` is invalid, however the timezone is given.',
		onlyIn('Europe/Istanbul', '2017-01-01 02:59:59'),
		['2016-12-31 23:59:59', within({ timezone: 'Europe/Istanbul' }, INVALID)],
	], // leap-seconds.test.js
	['`31.12.2016 23:59:60`, `Sat, 31 Dec 2016 23:59:60 GMT` and `2016-12-31 23:59:60 UTC` are invalid', INVALID, INVALID, INVALID],
	['| Offsets with seconds | `1800-01-01T10:00:00+01:55:52` |', '1800-01-01 08:04:08'],
	['| With the name of the timezone | `2024-08-23T10:30:00+03:00[Europe/Istanbul]` |', '2024-08-23 07:30'],
	['| Logs of web servers | `23/Aug/2024:10:30:00 +0300` | Apache, nginx |', '2024-08-23 07:30'],
	['| SAS | `10NOV05:03:49:19`, `23AUG2024:10:30:00.5` | DATETIME |', '2005-11-10 03:49:19', '2024-08-23 10:30:00.5'],
	['| Photos | `2024:08:23 10:30:00` | Exif |', TIME],
	['`20240823103000Z`, `202408231030Z`, `20240823103000.123456` | GeneralizedTime |', TIME, TIME, '2024-08-23 10:30:00.123'],
	['With an offset, both have to fit: `+02:00[Europe/Istanbul]` is invalid in 2024', behind('2024-08-23T10:30', INVALID)],
	[
		'Niue was at -11:19:40 until 1952, which is `-11:20[Pacific/Niue]` or `-11:19[Pacific/Niue]`.',
		...Array(2).fill(behind('1940-06-15T10:30:00', '1940-06-15 21:49:40')),
	], // offsets-with-seconds.test.js
	['A date alone (`2024-09-08[America/Santiago]`) is its first moment, like in Temporal.', '2024-09-08 04:00'],
	[
		'the text is invalid, unless it is this calendar (`gregory`, `iso8601`).',
		is([true, true, false], () => ['gregory', 'iso8601', 'hebrew'].map((name) => read('2024-08-23')(`2024-08-23[!u-ca=${name}]`) === true)),
	],

	// Dates that do not exist, texts that are no dates
	[
		// (days-that-do-not-exist.test.js)
		'with and without `strict`: `2026-02-30`, `31.04.2026`, `30 February 2026`, and `29 February` in a year without this day.',
		...Array(4).fill([INVALID, strict(INVALID)]),
	],
	['Nor is a week or a day its year does not have (`2024-W53-1`, `2023-366T10:30`).', INVALID, INVALID],
	['With the option `strict` they are invalid, except `24:00`, the end of a day.', [read({ strict: true }, '2026-08-20')]],
	["(`'2024'` is 1 January, `'August 2024'`,", '2024-01-01', '2024-08-01'],
	["`'2024-08'`, `'2024/08'` and `'2024.8'` are 1 August.", '2024-08-01', '2024-08-01', '2024-08-01'],
	["the first three or more letters of an English one (`'Sept 5, 2024'`).", '2024-09-05'],
	["(`'Version 1.2.10'` is none, nor is `'5 January 09:05 24'`, with a time in between)", INVALID, INVALID],
	["are the day, and no year: `'31 Jan 23'` is 31 January 2023, and `'32 Jan 23'` is invalid.", '2023-01-31', INVALID],
	[
		"also between quotation marks: `\"Aug '24\"` and `\"'Aug '24'\"` are August 2024, `\"Eki '24\"` October 2024, `'Aug 24'` is 24 August.",
		'2024-08-01',
		'2024-08-01',
		'2024-10-01',
		'2026-08-24',
	],
	["A weekday can be in front (`'Fr 23.08.24'`)", '2024-08-23'],
	["only in the global language or in English: `'v. 1.2.10'`, `'# 1.2.10'` and `'PO 3/4/24'` are invalid.", INVALID, INVALID, INVALID],
	["`'10,20,30'`, `'1 3/16'` and `'8-16.00'` are invalid, `'23.8 2024'` is read.", INVALID, INVALID, INVALID, '2024-08-23'],
	["`'Flat 1 5 2024'` is invalid. `'Version 2, June 1991'` has no day, and is invalid.", INVALID, INVALID],
	["A time alone has minutes of two digits (`'2 PM'` and `'9:5'` are none).", INVALID, INVALID],
	["Behind a date, one digit is enough: `'2024-08-23 9:5'` is 09:05.", '2024-08-23 09:05'],
	["`'2024-08-23 10:'`, `'2024-08-23 10::30'` and `'2024-08-23 10:30:001'` are invalid.", INVALID, INVALID, INVALID],
	["as SQL Server writes them (`'23 Aug 2024 10:30:15:123'`)", '2024-08-23 10:30:15.123'],
	["A fraction is one of seconds: `'2024-08-23 10:30.5'` is invalid.", INVALID],
	[
		"Go prints `'2024-08-23 10:30:00 -0500 EST'` and `'2024-08-23 09:30:45 +0200 CEST'`, one timezone in two notations;",
		'2024-08-23 15:30',
		'2024-08-23 07:30:45',
	],
	["`'2024-08-23 10:30 +03:00 -07:00'`, `'2024-08-23 10:30 AM PM'` and a text with two times are invalid.", INVALID, INVALID],
	["`'23.08.2024 19:00-21:00'`, `'23.08.2024 9:00-12'` and `'2024-08-23 09:00-17:30'` are invalid.", INVALID, INVALID, INVALID],
	["`'2024-08-23 09:00-04:00'` is 13:00 in UTC.", '2024-08-23 13:00'],
	["No timezone is further from UTC than 14 hours: `'2024-08-23 10:30 +25'` is invalid.", INVALID],
	[
		"The time can be in front of the date: `'10:30, 23 August 2024 (UTC)'` (Wikipedia), `'10:30, 2024-08-23'`, `'14:30, 23 Ağustos 2024'`; but not in front of one without separators or of a week.",
		TIME,
		TIME,
		[
			'2024-08-23 14:30',
			is([INVALID, INVALID], () => ['14:30 20240823', '14:30 2024-W34-5'].map((text) => readAs(text))), // (both are dates without the time)
		],
	],
	["in front of its year (`'Aug 23 10:30:00 2024'`)", TIME],
	["`'Version 5.2: 23 August 2024'`, `'1.2: 23 August 2024'` and `'12 10:30: 5 January 2024'` are invalid.", ...Array(3).fill(INVALID)],
	[
		"those a language writes there (`'12:30 SA, 23 thg 8, 2024'` is half past midnight in Vietnamese).",
		['2024-08-23 00:30', inLocale('vi', '2024-08-23 00:30')],
	],
	[
		"`'2024. 8. 23. 오후 2:30:05'` (what `toLocaleString('ko')` prints), `'PM 2:30 23 August 2024'` and `'오후 2:30'` are half past two in the afternoon.",
		'2024-08-23 14:30:05',
		is('2024-08-23 14:30:05.000', () => readAs(new kk_date('2024-08-23 14:30:05').toLocaleString('ko'))),
		'2024-08-23 14:30',
		'2026-08-19 14:30',
	],
	[
		"So are `'2:30 오후'` and `'23 Ağustos 2024 2:30 ÖS'`: it can be behind the time in every language.",
		['2026-08-19 14:30', inLocale('ko', '2026-08-19 14:30')],
		['2024-08-23 14:30', inLocale('tr', '2024-08-23 14:30')],
	],
	[
		"The words of the global language count everywhere (`'SA 12:30 23.08.2024'` is half past midnight in Vietnamese).",
		['2024-08-23 12:30', inLocale('vi', '2024-08-23 00:30')],
	],
	[
		"a word for the time (`'05/08/2024 saat 14:30'`, `'05/08/2024 à 14:30'`, `'05/08/2024 14:30 h'`), a part of the day (`'2/12/24, 2:05 p. m.'` is 2 December in Argentina), a weekday of another language than English (`'07/11/2024 Perşembe'`),",
		[INVALID, inLocale('tr', INVALID)],
		[INVALID, inLocale('fr', INVALID)],
		[INVALID, inLocale('es', INVALID)],
		[INVALID, inLocale('es', INVALID)],
		[INVALID, inLocale('tr', INVALID)],
	],
	["`'Tarih: 05/08/2024'` is 8 May.", ['2024-05-08', inLocale('tr', '2024-05-08')]],
	["`'05/08/2024 Çarşamba'` is 8 May in Turkish, a Wednesday.", inLocale('tr', '2024-05-08')],
	["`'05/08/2024 (Pazartesi)'` is meant to be 5 August, a Monday, and invalid.", [INVALID, inLocale('tr', INVALID)]],
	[
		"`'ut'` is Tuesday in Slovak, Croatian, Bosnian and Serbian, and Universal Time in all other languages",
		(text) =>
			['sk', 'hr', 'bs', 'sr-Latn', 'de', 'en', 'cs'].every((locale, i) => {
				kk_date.config({ locale, timezone: 'Asia/Tokyo' });
				const isWeekday = new kk_date('2024-08-20').format('ddd').startsWith(text);
				const [small, capitals] = [text, text.toUpperCase()].map((word) => readAs(`20.08.2024 10:30 ${word}`).slice(11, 16));
				return isWeekday === i < 4 && small === (isWeekday ? '10:30' : '19:30') && capitals === '19:30';
			}),
	],
	[
		"(in capitals and with a time, `UT` is that everywhere: `'14:30 20 August 2024 UT'`)",
		(text) =>
			['sk', 'hr', 'de'].every((locale) => {
				kk_date.config({ locale, timezone: 'Asia/Tokyo' });
				return readAs(text) === '2024-08-20 23:30:00.000';
			}),
	],
	[
		"`'Du.'` is Thursday in Swiss German and Colognian, and `'du. 2:30'` the afternoon in Hungarian: when the global language is none of these, the capital letter tells which is meant.",
		is(['Du.', 'Du.'], () => ['gsw', 'ksh'].map((locale) => new kk_date('2024-08-22').config({ locale }).format('ddd'))),
		[
			behind('2024-08-22 ', '2024-08-22 14:30'),
			behind('2024-08-22 ', inLocale('hu', '2024-08-22 14:30')),
			is(['02', '14'], () => ['Du.', 'du.'].map((word) => readAs(`${word} 2:30 2024-08-22`).slice(11, 13))), // (a Thursday)
		],
	],
	[
		"as kk-date does not calculate such dates: `'BC 1200-08-23'`, `'BE 23.08.2567'`.",
		[INVALID, (text) => readAs(`${text.slice(3)} (BC)`) === INVALID, (text) => /^\d/.test(readAs(text.slice(3)))],
		INVALID,
	],
	["in Turkish also `'MÖ 23.08.1200'` and `'Hicri 01.09.1447'`.", inLocale('tr', INVALID), inLocale('tr', INVALID)],
	[
		"only the whole words count (`'Before Christ 2024-08-23'`), and no abbreviation: `'BC 2024-08-23'` can be in British Columbia, and `'π.χ. 23.08.2024'` is \"for example\" in Greek.",
		[
			INVALID,
			is([INVALID, '2024-09-01 00:00:00.000'], () => {
				const saka = new Intl.DateTimeFormat('en', { calendar: 'indian', era: 'long' }).formatToParts().find(({ type }) => type === 'era');
				return [`${saka.value} 1946-06-10`, 'Hijri 2024-09-01'].map((text) => readAs(text));
			}),
		],
		'2024-08-23',
		['2024-08-23', inLocale('el', '2024-08-23')],
	],
	["Signs that stand for nothing are skipped (`'2024-08-23!'`)", '2024-08-23'],
	["So are a comma at the end (`'ven. 23 août 2024,'`), a period behind the minutes (`'23.08.2024 10:30.'`)", '2024-08-23', TIME],
	["(`'\"2024-08-23 10:30:15\"'`, `'[23/Aug/2024:10:30:00 +0300]'`)", '2024-08-23 10:30:15', '2024-08-23 07:30'],
	["`'-2020-01-01'` is a date before Christ in Java and SQLite, and invalid here.", INVALID],
	["`'-002020-01-01'` is read. Without a month, `'-150000'` is an amount, and invalid.)", '-2020-01-01', INVALID],
	[
		"Chinese and Japanese keyboards (`'２０２４/０８/２３'`), the quotation marks and hyphens of word processors (`'“2024-08-23”'`)",
		'2024-08-23',
		'2024-08-23',
	],
	["(`'٢٣ August 2024'`), but not in a date of numbers alone (`'٢٠٢٤-٠٨-٢٣'`)", '2024-08-23', INVALID],
	["`'㉓ August 2024'` and `'½ August 2024'` are invalid.", INVALID, INVALID],
	["because many have more than one meaning: `'2024-08-23 10:30 CEST'`.", INVALID],
	["`'Fri Aug 23 15:30:45 CST 2024'` is 21:30 UTC", '2024-08-23 21:30:45'],
	["`TSİ`, the time of Turkey (`'23 Ağustos 2024 10:30 TSİ'`)", '2024-08-23 07:30'],
	[
		"wherever `GMT+3` is read (`'23.08.2024 10:30 TSİ Cuma'` in Turkish, `'23 Ağustos 2024, TSİ 10:30'`)",
		[INVALID, inLocale('tr', '2024-08-23 07:30')],
		'2024-08-23 07:30',
	],
	["but not before 7 September 2016 (`'23 Ağustos 2010 10:30 TSİ'`)", INVALID],
	["an offset in front of `GMT` (`'23 de agosto de 2024 às 10:30 -3 GMT'`)", '2024-08-23 13:30'],
	["such as `TU` in French (`'23 août 2024 à 10:30 TU'`)", nameOfUtcIn('fr') === 'TU' ? '2024-08-23 10:30' : INVALID],
	["(three numbers need twice the same sign between them: `'Ubuntu 10.04 2024'` is invalid)", INVALID],
	["`'Tarih: 23.08.2024'` and `'Datum: 17 Juni 2024'` are read, `'Tarih: 23 Ağustos 2024'` is invalid.", '2024-08-23', '2024-06-17', INVALID],
	["A weekday can also be in front of a shorter one (`'Fri, 23.08.24'`, `'Friday, August 23'`).", '2024-08-23', '2026-08-23'],
	["`mar` is Tuesday, as in Spanish, and not March (`'mar. 2024-08-20'`).", '2024-08-20'],
	[
		"`'23.08.2024 Cuma'` in Turkish, `'2024-08-23 Fri'`, `'2024-08-23 Fri 10:30'`, `'2024-08-23 10:30 Friday'`, `'2024-08-23 10:30 +03:00 Friday'`.",
		[INVALID, inLocale('tr', '2024-08-23')],
		inLocale('tr', '2024-08-23'),
		TIME,
		TIME,
		['2024-08-23 07:30', strict('2024-08-23 07:30')],
	],
	["those of a single letter not at all: `'10:30 R'` has a timezone.)", behind('2024-08-23 ', INVALID)],
	[
		"But behind a date with slashes or a year of two digits, which can be meant in another order, one that does not fit always makes the text invalid: `'05/08/2024 Monday'` is meant to be 5 August.",
		[
			INVALID,
			is(1, () => new Date('2024-08-05T00:00Z').getUTCDay()),
			is([INVALID, INVALID, INVALID, '2024-08-23 00:00:00.000'], () =>
				['8/23/2024 Mon', '2024/08/23 Mon', '23.08.24 Mon', '23.08.2024 Mon'].map((text) => readAs(text)),
			),
		],
	],
	[
		"What is between parentheses is skipped, as in `'23 Aug 2024 (Friday)'` and `'23 Ağustos 2024 (resmi tatil)'`",
		'2024-08-23',
		['2024-08-23', strict('2024-08-23')],
	],
	[
		"`'Ut'` is August in Wolof and five other languages of West Africa, and `'Est'` in Cornish.",
		(text) =>
			['wo', 'dje', 'dyo', 'khq', 'ses', 'twq'].every((locale) => {
				kk_date.config({ locale });
				return new kk_date('2024-08-23').format('MMM') === text && readAs(`3 ${text} 2024 01:25 PM`) === '2024-08-03 13:25:00.000';
			}),
		(text) => {
			kk_date.config({ locale: 'kw' });
			return new kk_date('2024-08-23').format('MMM') === text && readAs(`3 ${text} 2024 01:25 PM`) === '2024-08-03 13:25:00.000';
		},
	],
	[
		"(`'3 Ut 2024 01:25 PM'`, `'Ut 3, 2024 13:25 +03:00'`), and a timezone next to the time and behind the date (`'23 août 2024 10:30 EST'`).",
		[INVALID, inLocale('wo', '2024-08-03 13:25')],
		[INVALID, inLocale('wo', '2024-08-03 10:25')],
		['2024-08-23 15:30', inLocale('kw', '2024-08-23 15:30')],
	],
	[
		"with Sesotho as the global language, `'6 Jan 2024'` is 6 June",
		['2024-01-06', whereCalled('Jan', 'st', { month: 'short' }, '2024-06-06', inLocale('st', '2024-06-06'))],
	],
	[
		"`'6 Jan 2024 13:25 UTC'` is 6 January, unless a weekday of the language says which month it is, or its word for a part of the day:",
		whereCalled('Jan', 'st', { month: 'short' }, '2024-06-06', inLocale('st', onlyLoose('2024-01-06 13:25'))),
	],
	["`'6 may 2024 2:30 ebyámu UTC'` is 6 October in Duala.", inLocale('dua', '2024-10-06 14:30')],
	[
		"`'Sat, 06 Jan 2024 13:25:00 GMT'` is read.",
		whereCalled('Jan', 'st', { month: 'short' }, '2024-06-06', inLocale('st', strict('2024-01-06 13:25'))),
	],
	[
		"`'10 August (1955)'`, `'2024 (August)'`, `'August 2024 (15)'`, `'23 August 2024 (10:30)'`, `'23 August 2024 10:30 (PM)'` are invalid.",
		...Array(5).fill(INVALID),
	],
	[
		"`'23 August 2024 10:30 (UTC)'`, `'(GMT+3)'`, `'(+03:00)'` and `'(EST)'` are read like without parentheses, and so is `'(UTC+5.30)'`,",
		within({ timezone: 'Asia/Tokyo' }, '2024-08-23 19:30'),
		behind(WITH_TIME, '2024-08-23 07:30'),
		behind(WITH_TIME, '2024-08-23 07:30'),
		behind(WITH_TIME, '2024-08-23 15:30'),
		behind(WITH_TIME, '2024-08-23 05:00'),
	],
	[
		"unless it is read in this timezone anyway: `'2024-08-23 10:30 (CEST)'`, `'(Europe/Berlin)'`, `'(London time)'`, `'(Central European Summer Time)'`",
		onlyIn('Europe/Berlin', TIME),
		behind(WITH_TIME, onlyIn('Europe/Berlin', TIME)),
		behind(WITH_TIME, onlyIn('Europe/London', TIME)),
		behind(WITH_TIME, onlyIn('Europe/Berlin', TIME)),
	],
	["as `Intl` writes it in Spanish, `'(hora de verano de Europa central)'`.", behind(WITH_TIME, onlyIn('Europe/Berlin', TIME))],
	[
		"in any order and with any sign between them: `'(Istanbul UTC+3)'`, `'(UTC+3, Istanbul)'`.",
		...Array(2).fill(behind(WITH_TIME, onlyIn('Europe/Istanbul', TIME))),
	],
	[
		"`'UTC 2024-08-23 10:30'`, `'[Europe/Berlin] 2024-08-23 10:30'`, `'EST5EDT 2024-08-23 10:30'`.",
		[TIME, within({ timezone: 'Asia/Tokyo' }, INVALID)],
		onlyIn('Europe/Berlin', TIME),
		onlyIn('EST5EDT', TIME),
	],
	["(The others can be a place, and are skipped: `'Japan 2024-08-23 10:30'`.)", TIME],
	["`'(Istanbul)'`, `'(IST)'` (an airport), `'(est)'` (an estimate), `'(ET)'`,", ...Array(4).fill(behind(WITH_TIME, TIME))],
	["`'(BRT)'` (the IANA database does not have it any more), `'(heure de Paris)'`", behind(WITH_TIME, TIME), behind(WITH_TIME, TIME)],
	[
		"with `'(+3)'`, a timezone, a day or a delay, the text is only read where it is no difference",
		behind(WITH_TIME, onlyIn('Europe/Istanbul', TIME)),
	],
	[
		"but none that exists or that `Intl` knows, makes it invalid: `'(+15:00)'`, `'(GMT+15)'`, `'(UTC+5.5)'`, `'(W. Europe Standard Time)'`.",
		...Array(4).fill(behind(WITH_TIME, [INVALID, within({ timezone: 'Europe/Berlin' }, INVALID)])),
	],
	["when no timezone has them as its offset: `'(+30)'`, `'(+1500)'`.", ...Array(2).fill(behind(WITH_TIME, TIME))],
	["With the words of a language (`'23 de agosto de 2024'`), its order (`'Ağustos 23, 2024'`)", '2024-08-23', '2024-08-23'],
	["`'Calle 2 de Mayo'` is a street, and no date.", INVALID],

	// With a format, and options
	[
		'the hours of a time end at 23, or it is `24:00`, and a weekday in the text has to be that',
		[valid('HH:mm', true), read({ strict: true }, '2026-08-20')],
	],
	["`'23. Foo 2024'` is valid for `D. MMM YYYY` by default, and no date.", [valid('D. MMM YYYY'), read('D. MMM YYYY', INVALID)]],
	[
		"`'30.02.2024'` for `DD.MM.YYYY` is `'Invalid Date'`, as in Moment.js.",
		[read('DD.MM.YYYY', INVALID), is(false, () => moment('30.02.2024', 'DD.MM.YYYY').isValid())],
		OTHER,
	],
	[
		"Without a year, it has to be one of the current year: `'29 February'` for `D MMMM` is invalid in 2026.",
		[valid('D MMMM', true), read('D MMMM', INVALID)],
	],
	[
		"`'2024-08-23 W35'` for `YYYY-MM-DD [W]W` (it was in week 34), `'August 2024 (09)'` for `MMMM YYYY (MM)`, `'2024-236 5 September'` for `YYYY-DDDD D MMMM`, `'14:30 AM'` for `HH:mm A`. Moment.js takes one of the two.",
		...['YYYY-MM-DD [W]W', 'MMMM YYYY (MM)', 'YYYY-DDDD D MMMM', 'HH:mm A'].map((template) => [
			valid(template),
			read(template, INVALID),
			(text) => moment.utc(text, template).isValid(),
		]),
	],
	[
		"Only the name of a weekday is not compared with a date by default (`'Monday, 23.8.2024'` for `dddd, D.M.YYYY` is the 23rd, a Friday); with `strict` it is.",
		[read('dddd, D.M.YYYY', '2024-08-23'), read('dddd, D.M.YYYY', true, INVALID)],
	],
	[
		"`'9999-12-31'`, which often stands for \"no end\", and `'1066-10-14'`.",
		...['9999-12-31', '1066-10-14'].map((date) => [read('YYYY-MM-DD', date), read('YYYY-MM-DD', true, date)]),
	],
	[
		"Of two years, one from 1700 to 2199 counts: `'1120211'` for `DYYYYM` is 11 January 2021, and not 1 November 1202.",
		[read('DYYYYM', '2021-01-11'), read('DYYYYM', true, '2021-01-11')],
	],
	[
		"`'1202405'` is 12 May 240 when it is `strict`, and refused by default, as it can be meant to be 1 May 2024.",
		[read('DYYYYM', true, '0240-05-12'), (text) => String(resultOf(() => new kk_date(text, 'DYYYYM'))).includes('can be read in more than one way')],
	],
	[
		"`'2024111'` for `YYYYMD` can be 11 January or 1 November. `'2024101'` is 1 October, as `01` is no `D`.",
		[valid('YYYYMD', true), is(true, () => resultOf(() => new kk_date('2024111', 'YYYYMD')).includes('can be read in more than one way'))],
		read('YYYYMD', '2024-10-01'),
		OTHER,
	],
	[
		"`'2:30'` for `h:mm` can be in the afternoon. With `H:mm A`, `'2:30 PM'` is 14:30 as in Moment.js, unless it is `strict`.",
		[valid('h:mm'), read('h:mm', INVALID)],
		[read('H:mm A', '2026-08-19 14:30'), read('H:mm A', true, INVALID), (text) => moment.utc(text, 'H:mm A').hour() === 14],
	],
	[
		"`'10:30 CET'` for `HH:mm z` throws `'Invalid timezone: CET'`.",
		valid('HH:mm z'),
		(message) => resultOf(() => new kk_date('10:30 CET', 'HH:mm z')) === message,
	],
	["`A` without an hour is its midnight or noon there (`'2024-08-23 PM'` for `YYYY-MM-DD A`)", read('YYYY-MM-DD A', '2024-08-23 12:00')],
	[
		"as Python and JavaScript write them (`'1724407200.123456'`; three with `is_strict`).",
		[valid('X'), notValid('X', true), (text) => resultOf(() => new kk_date(text, 'X').getTime()) === 1724407200123],
	],
	[
		"With `X.SSS`, as `format()` prints it, the milliseconds are a number of their own that is added: `'-1.500'` is half a second before 1970, and one and a half with `X`.",
		[
			(text) => new kk_date(text, 'X.SSS').getTime() === -500 && new kk_date(new Date(-500)).format('X.SSS') === text,
			(text) => new kk_date(text, 'X').getTime() === -1500,
		],
	],
	[
		"Only the constructor takes a time alone that is written shorter than its format, `'2:30 pm'` for `hh:mm`, unless it is `strict`.",
		[read('hh:mm', '2026-08-19 14:30'), read('hh:mm', true, 'Invalid format ! hh:mm !'), notValid('hh:mm')],
	],
	[
		"also in parentheses (`'2024-08-23 (Monday)'`, `'2024. 1. 2. (수)'`) and behind other words (`'Date: Monday 2024-08-23'`).",
		onlyLoose('2024-08-23'),
		onlyLoose('2024-01-02'),
		onlyLoose('2024-08-23'),
	],
	[
		"can also be an everyday word, as in `'Son tarih: 2024-01-05'`, `'Due to 2024-01-05'`, `'(min)'` and `'(to)'`.",
		...Array(2).fill(strict('2024-01-05')),
		...Array(2).fill(behind(WITH_TIME, strict(TIME))),
	],
	[
		"`'Meeting Mon 2024-01-05'`, with two letters only behind a colon (`'Termin: Mo 05.01.2024'`).",
		onlyLoose('2024-01-05'),
		[
			inLocale('de', onlyLoose('2024-01-05')),
			inLocale('de', (text) => readAs(text.replace(':', ''), { strict: true }) === '2024-01-05 00:00:00.000'),
		],
	],
	[
		"in that of the month (`'23 août 2024 10:30 (sam)'`), and with its period (`'(sam.)'`).",
		onlyLoose(TIME),
		behind(WITH_TIME, [onlyLoose(TIME), (text) => readAs(text.replace('.', ''), { strict: true }) === `${TIME}:00.000`]),
	],
	[
		"or else that of the date (`'2024年8月23日 (一)'`, a Monday), as they are numbers everywhere else: `'2024-08-23 (一)'`.",
		onlyLoose('2024-08-23'),
		[strict('2024-08-23'), inLocale('ja', strict('2024-08-23')), inLocale('zh', onlyLoose('2024-08-23'))],
	],
	[
		"`'2024-08-23 10:30 +03:00 (GMT-04:00)'` and `'2024-08-23 10:30 +03:00 (GMT+15)'` are invalid, and so is `'2024-08-23 10:30 +03:00 (-4:00)'`.",
		...Array(3).fill(onlyLoose('2024-08-23 07:30')),
	],
	[
		"So are names (`'(EST)'`, `'(UTC)'`) and what can be something else (`'(+1)'`).",
		...Array(3).fill(behind(`${TIME} +03:00 `, strict('2024-08-23 07:30'))),
	],
	["`'2026-13-01'` is 13 January and `'12.25.2024'` 25 December", read({ strict: true }, '2026-01-13'), read({ strict: true }, '2024-12-25')],
	["`'2026-05-03'` is 3 May without one, and 5 March with `'YYYY-DD-MM'`.", ['2026-05-03', read('YYYY-DD-MM', '2026-03-05')], OTHER],

	// Instance methods
	["on Wednesday at 10:00, Monday at 23:00 is `'1 day ago'` (35 hours), not `'yesterday'`.", ...resultsOfFromNow()],
	[
		"[`kk_date.duration(seconds, 'seconds')`]",
		is(true, () => new kk_date().duration(90) > kk_date.duration(89, 'seconds') && new kk_date().duration(90).minutes === 1),
	],
	[
		"24 hours and 45 minutes on them are a day, also when `add(1, 'days')` leads behind a time that is skipped.",
		is([1, '03:30'], () => {
			const start = new kk_date('2026-03-07T07:30Z').tz('America/New_York');
			return [start.diff('2026-03-08T07:15Z', 'days'), start.add(1, 'days').format('HH:mm')];
		}),
	],
	[
		"compare with its end: `now.isSameOrAfter(start.clone().add(1, 'months'))`.",
		is([false, true], () => {
			const start = new kk_date('2027-02-28T01:30Z').tz('America/Nuuk');
			return ['2027-03-28T01:29:59Z', '2027-03-28T01:30Z'].map((now) => new kk_date(now).isSameOrAfter(start.clone().add(1, 'months')));
		}),
	],
	[
		"from 30 April 12:00 to 31 August 11:00 it is four: `add(4, 'months')` leads to 30 August 12:00.",
		is([4, 4, '08-30 12:00'], () => {
			const start = new kk_date('2024-04-30 12:00');
			const found = [false, true].map((is_decimal) => start.diff('2024-08-31 11:00', 'months', is_decimal));
			return [...found, start.add(4, 'months').format('MM-DD HH:mm')];
		}),
	],
	["A text has to be a number (`'5'`, from a form)", (text) => new kk_date('2024-08-23').set('days', text).format('DD') === '05'],
	[
		'up to `\'9999-12-31\'`, which often stands for "no end", there are 3 million days, and 70 million hours',
		is([3, 70], () => [new kk_date().diff('9999-12-31', 'days') / 1e6, new kk_date().diff('9999-12-31', 'hours') / 1e6].map(Math.round)),
	],
	["A column that has only a day gets the text, `date.format('YYYY-MM-DD')`", '2026-08-19'],
	["(`pg.types.setTypeParser(1082, (text) => text)`, `dateStrings: ['DATE']` in mysql2)", OTHER, OTHER],

	// isValid()
	["A number is converted to a text first (`2024` is valid for `'YYYY'`).", is(true, () => kk_date.isValid(2024, 'YYYY')), OTHER],
	["also take one digit for the day (`'5 January 2024'`; not `DD MMMM dddd`)", valid('DD MMMM YYYY')],
	[
		"So a typing error can be valid: `'0202-08-23'`. In a form, compare the date, too: `date.isBetween('1900-01-01', '2100-12-31')`.",
		[valid('YYYY-MM-DD'), valid('YYYY-MM-DD', true)],
		is([false, true], () => ['0202-08-23', '2024-08-23'].map((text) => new kk_date(text, 'YYYY-MM-DD').isBetween('1900-01-01', '2100-12-31'))),
	],
	[
		"(`'24-08-23'` is valid for `YYYY-MM-DD`, but `'201011'` not for `YYYYMMDD`: it is November 2010 without a day)",
		valid('YYYY-MM-DD'),
		notValid('YYYYMMDD'),
	],
	["Names and suffixes are taken in any case (`'23RD AUGUST 2024'`).", [valid('Do MMMM YYYY'), valid('Do MMMM YYYY', true)]],
	[
		"`M`, `D`, `Do`, `H`, `h`, `m` and `s` also take a zero in front (`'08'`).",
		(text) =>
			['M', 'D', 'H', 'h', 'm', 's'].every((token) => kk_date.isValid(text, token) && !kk_date.isValid(text, token, true)) &&
			kk_date.isValid(`${text}th`, 'Do'),
	],
	['29 February does when there is no year), hours end at 23 or `24:00`', valid('HH:mm', true)],
	[
		'and `24:00` is not taken by the five formats that end at 23 above.',
		is([false, false, false, false, false], () =>
			[
				['2024-08-23 24', 'YYYY-MM-DD HH'],
				['2024.08.23 24', 'YYYY.MM.DD HH'],
				['23-08-2024 24', 'DD-MM-YYYY HH'],
				['20240823240000', 'YYYYMMDDHHmmss'],
				['2024-08-23T24:00:00', 'YYYY-MM-DDTHH:mm:ss'],
			].map(([text, format]) => kk_date.isValid(text, format, true)),
		),
	],
	["`29` is no hour in `'29 10'`.", OTHER, notValid('HH HH', true)],
	[
		"(`'2024-236 Monday'` for `YYYY-DDDD dddd`, though that day was a Friday; only the day 366 needs a leap year)",
		[
			valid('YYYY-DDDD dddd', true),
			is(5, () => new Date(Date.UTC(2024, 0, 236)).getUTCDay()),
			is([true, false], () => ['2024-366', '2023-366'].map((text) => kk_date.isValid(text, 'YYYY-DDDD', true))),
		],
	],
	["(`'14:30 2:30 AM'` for `HH:mm h:mm A`)", valid('HH:mm h:mm A', true)],
	["Two different timezones are not compared, either (`'+03:00 UTC'` for `Z z`)", valid('Z z', true)],
	["whether the name of one exists: `'10:30 XYZ'` is valid for `HH:mm z`.", valid('HH:mm z', true)],
	["and `Mo` also with a zero in front: `'2024 08'` is valid for `YYYY Mo`.", valid('YYYY Mo', true)],
	["The suffix can be that of another number or language (`'3th'`, `'3.'`, `'3º'`, `'3日'`).", ...Array(4).fill(valid('Do', true))],
	["`'2024111'` is 11 January or 1 November for `YYYYMD`.", valid('YYYYMD', true)],
	["(`'2024-2-30UTC'` is not valid for `YYYY-M-Dz`)", notValid('YYYY-M-Dz', true)],
	[
		"`'bazar ertəsi'` is Monday in Azeri, `'bazar'` Sunday, and `'2024-01 UTC15'` the 15th for `YYYY-MM zD`.",
		// (newer versions of Intl begin them with a capital letter)
		is('bazar ertəsi', () => new kk_date('2024-08-19').config({ locale: 'az' }).format('dddd').toLowerCase()),
		is('bazar', () => new kk_date('2024-08-18').config({ locale: 'az' }).format('dddd').toLowerCase()),
		// (a Monday, and the 5th was a Friday)
		is([true, false], () => ['2024-01 UTC15 1', '2024-01 UTC15 5'].map((text) => kk_date.isValid(text, 'YYYY-MM zD E', true))),
	],
	[
		"`'2024111 Cumadır'` is valid for `YYYYMD dddd[dır]` (Friday, 1 November, in Turkish), `'2024111 44thCuma'` for `YYYYMD Wodddd`",
		valid('YYYYMD dddd[dır]', true),
		valid('YYYYMD Wodddd', true),
	],
	["`'FridayAugust'` for `ddddMMMM`, `'2024111 FridayPM'` for `YYYYMD ddddA`.", valid('ddddMMMM', true), valid('YYYYMD ddddA', true)],
	[
		"`'KamAMUTC'` for `dddAz` is `Kam` (Thursday in Indonesian), `AM` and `UTC`, and not `K` (Tuesday in Hungarian), `am` and `AMUTC`.",
		[
			is(['Kam', 'K'], () => [
				new Intl.DateTimeFormat('id', { weekday: 'short', timeZone: 'UTC' }).format(Date.UTC(2024, 7, 22)),
				new Intl.DateTimeFormat('hu', { weekday: 'short', timeZone: 'UTC' }).format(Date.UTC(2024, 7, 20)),
			]),
			is([true, false], () => ['2024-08-22 KamAMUTC', '2024-08-20 KamAMUTC'].map((text) => kk_date.isValid(text, 'YYYY-MM-DD dddAz', true))),
		],
	],
	[
		"`'DoMittlere Greenwich-Zeit'` is not valid for `dddzzz`, as it could be `Do`, Thursday in German, or `Dom`, Sunday in Italian. `'DoMEZ'` is not valid for `dddz`, `'DoUTC'` is.",
		[
			notValid('dddzzz', true),
			// (London in winter: the data of Node.js 28 have "GMT+00:00" for it)
			is(['Do', 'dom', true], () => [
				new Intl.DateTimeFormat('de', { weekday: 'short', timeZone: 'UTC' }).format(Date.UTC(2024, 7, 22)),
				new Intl.DateTimeFormat('it', { weekday: 'short', timeZone: 'UTC' }).format(Date.UTC(2024, 7, 18)),
				['Mittlere Greenwich-Zeit', 'GMT+00:00'].includes(
					new Intl.DateTimeFormat('de', { timeZone: 'Europe/London', timeZoneName: 'long' })
						.formatToParts(Date.UTC(2024, 0, 5))
						.find(({ type }) => type === 'timeZoneName').value,
				),
			]),
		],
		notValid('dddz', true),
		valid('dddz', true),
	],

	// Static functions, properties and errors
	["`… does not exist in …` | `disambiguation: 'reject'` |", OTHER], // (in promises.test.js, with the other messages)
	[
		"(`Intl.supportedValuesOf('timeZone')`; a list of common ones",
		is(true, () => {
			const names = kk_date.getAvailableTimezones();
			return Intl.supportedValuesOf('timeZone').every((name) => names.includes(name)) && names.includes('UTC');
		}),
	],
	["a text such as `'1.03 MB'`", sizeOfTheCache],
	[
		"`'10:30:00'` and `'02:30 PM'` give `HH:mm`, `'23 Aug 2024'` gives `DD MMMM YYYY`, `'23 Aug 2024 10:30'` and `'2024-08-23T10:30:45'` give `null`.",
		...['HH:mm', 'HH:mm', 'DD MMMM YYYY', null, null].map((format) => (text) => new kk_date(text).detected_format === format),
	],
];

/** 10,000 texts, the most it takes. */
function sizeOfTheCache(text) {
	kk_date.caching({ status: true });
	for (let i = 0; i < 10000; i++) {
		new kk_date(`${1 + (i % 28)} August ${1700 + (i % 500)} 10:${10 + (i % 50)}:${10 + (i % 49)} +03:00`);
	}
	const { size } = kk_date.caching_status();
	kk_date.caching({ status: false });
	return size.replace(/\d/g, '1') === text.replace(/\d/g, '1') || size;
}

function resultsOfFromNow() {
	const monday = () => new kk_date('2026-08-17 23:00').fromNow(); // (it is Wednesday, 19 August 2026, 10:00)
	return [resultOfCall(monday), is(false, () => monday() === 'yesterday')];
}
