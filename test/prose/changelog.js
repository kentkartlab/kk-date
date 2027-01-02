// CHANGELOG.md, the section of the present version: [part of a sentence, value of its first example, of its second, …]
// The values are those of this version ("was …" is what the version before gave). For the next version, start a new list.
const kk_date = require('../../index');
const { INVALID, OTHER, resultOf, readAs, within, behind, onlyIn, whereCalled, read, valid, notValid, is } = require('./values');

const X = INVALID;
const AUGUST = '2024-08-23';
const TIME = '2024-08-23 10:30';
const WITH_TIME = `${TIME} `;
const inLocale = (locale, value) => within({ locale }, value);
const strict = (value) => read({ strict: true }, value);
const show = (locale, template, date) => new kk_date(date).config({ locale }).format(template);
const printed = (locale, template, date) => (text) => show(locale, template, date) === text || show(locale, template, date);
/** Code with something of an application in it is written out: its error starts like this. */
const throwsError = (start, call) => is(true, () => String(resultOf(call)).startsWith(start) || resultOf(call));

/** An instant for a text with a template, or the start of its error. */
const wrongFor =
	(template, start = INVALID) =>
	(text) =>
		String(resultOf(() => new kk_date(text, template).getTime())).startsWith(start);
const thisWeek = (day) => read('ddd', `2026-08-${day}`); // (from Sunday, the 16th)

module.exports = [
	[
		"comparisons with a unit, `format('dd')` in many languages, `format('D MMM')` in German and some others",
		is('Pt', () => show('tr', 'dd', '2024-08-19')),
		is('3 März', () => show('de', 'D MMM', '2024-03-03')),
	],
	// Every format
	[
		"`new kk_date('03/08/2024 10:30', 'DD/MM/YYYY HH:mm')`, `D MMMM YYYY h:mm A`,",
		is('2024-08-03 10:30:00.000', () => readAs('03/08/2024 10:30', 'DD/MM/YYYY HH:mm')),
	],
	[
		"There were 56, and `'Unsupported Format!'` for all others.",
		(message) => String(resultOf(() => new kk_date('x', 'YYYY-[W]WW'))).startsWith(message),
	],
	[
		"A text that says two different things (`'2024-08-23 1'` for `YYYY-MM-DD E`) or can be read in two ways (`'2024111'` for `YYYYMD`) is refused",
		wrongFor('YYYY-MM-DD E'),
		wrongFor('YYYYMD', 'Invalid format !'),
	],
	["so are a day that does not exist (`'30.2.2024'` for `D.M.YYYY`)", wrongFor('D.M.YYYY')],
	[
		"also when they are strict: `new kk_date('9999-12-31', 'YYYY-MM-DD')`, which stands for \"no end\" in databases and contracts, and `'1066-10-14'`.",
		is('9999-12-31 00:00:00.000', () => readAs('9999-12-31', 'YYYY-MM-DD')),
		[read('YYYY-MM-DD', '1066-10-14'), read('YYYY-MM-DD', true, '1066-10-14'), valid('YYYY-MM-DD', true)],
	],
	["So `isValid()` does not find a year with a typing error any more (`'0202-08-23'`)", [valid('YYYY-MM-DD'), valid('YYYY-MM-DD', true)]],
	["Without a format, nothing has changed: `'99991231'` can be the number of an order.", [X, read('YYYYMMDD', '9999-12-31')]],
	// Names
	[
		"`'24. 1. 13.'`, as `Intl` prints 13 January 2024, was 24 January 2013, also with `strict`. So was `'24.01.13'`, as people write it.",
		[
			inLocale('ko', ['2024-01-13', strict('2024-01-13')]),
			'2013-01-24',
			is('24. 1. 13.', () => new Date(2024, 0, 13).toLocaleDateString('ko', { dateStyle: 'short' })),
		],
		[inLocale('ko', ['2024-01-13', strict('2024-01-13')]), '2013-01-24'],
	],
	[
		"On the first nine days of a month it threw (`'24. 1. 3.'`), and with the part of the day (`'24. 1. 13. 오후 2:05'`) always.",
		inLocale('ko', '2024-01-03'),
		[inLocale('ko', '2024-01-13 14:05'), X],
	],
	[
		"`'Sa'` with the format `ddd` is Tuesday in Turkish, for which `format('dd')` prints it",
		inLocale('tr', thisWeek(18)),
		is('Sa', () => show('tr', 'dd', '2026-08-18')),
	],
	["and `'su'` Saturday in Croatian", inLocale('hr', thisWeek(22))],
	["`'18.08.2024 Mg'` in Indonesian, `'19.08.2024 BE'` in Azeri.", inLocale('id', strict('2024-08-18')), inLocale('az', strict('2024-08-19'))],
	["`'Pz 18.08.2024'` in Turkish is right for Sunday", inLocale('tr', strict('2024-08-18'))],

	// Texts that are no dates
	[
		"`'mardi, mai 14, 2024'` was 14 March, and is 14 May; `'mar ene 9 2024'` in Spanish was 9 March, and is 9 January.",
		'2024-05-14',
		inLocale('es', '2024-01-09'),
	],
	[
		"`'2026-02-30'` and `'30 February 2026'` were 2 March, `'31.04.2026'` was 1 May, and `'29 Feb'` 1 March in a year without one.",
		...Array(4).fill(X),
	],
	["Only some notations (`'30.2.2026'`) and the option `strict` refused them. Now all do, with and without a format.", X],
	[
		"`'32 Jan 23 10:30'` was 23 January 2032 and `'99-Jan-23'` 23 January 1999, though `'31-Jan-23'` is 31 January 2023, and `'32 Jan 23'` was invalid without a time. With four digits (`'2032 Jan 23'`) it is one.",
		...[X, X, '2023-01-31', X, '2032-01-23'],
	],
	["`'Marketing 2024'` was 1 March 2024, `'Marktstraße 12'` 12 March of this year.", X, X],
	["(`'Sept 5, 2024'`). Misspelled names (`'Januray 5, 2024'`) throw, too.", '2024-09-05', X],
	["`'15 Temmuz Meydanı'` (a square in Istanbul) was 15 July of this year.", X],
	["`'May contain 5%'` was 5 May.", X],
	[
		"`'5 now'` was 5 November (Sorbian), `'5 LED'` 5 January (Czech), and `'5 set'` 5 September (Italian). `'5 set 2024'` still is a date.",
		[X, inLocale('hsb', '2026-11-05')],
		[X, inLocale('cs', '2026-01-05')],
		[X, inLocale('it', '2026-09-05')],
		'2024-09-05',
	],
	[
		"`'Jan - Mar 2024'` was 1 March 2024, `'5 Jan Mar'` 5 March of this year, `'May 5-10'` 5 May 2010, `'Feb 1/22'` 1 February 2022, `'Ekim 5-11 2024'` (in October) 5 November, `'Eylül 10-15, 2026'` 15 October, `'mar 14.30'` (a Tuesday at half past two in Italian) 14 March 2030, `'Ara-Mar 2024'` (December to March in Turkish) 1 March 2024.",
		...Array(6).fill(X),
		[X, within({ locale: 'it' }, X)],
		inLocale('tr', X),
	],
	["`'2024-30-02'`, when there is no such day (was 1 March).", X],
	[
		"`'201011'` (November 2010) was 11 October 2020 and `'201012011030'` (1 December 2010, without the seconds) 12 October 2020",
		read('YYYYMMDD', 'Invalid format ! YYYYMMDD !'),
		read('YYYYMMDDHHmmss', 'Invalid format ! YYYYMMDDHHmmss !'),
	],
	["`'240823'` is still 23 August 2024.", read('YYYYMMDD', AUGUST)],
	["`'Est. 2024'`, `'$ 2024'` and `'2024 10:30'` were 1 January 2024.", X, X, X],
	['The month is written `2024-05` or `2024/05`;', '2024-05-01', '2024-05-01'],
	["the amount `'1250.10'` was 1 October 1250.", X],
	[
		"`'23.08.2024 19:00-21:00'` was 24 August 16:00 UTC, `'23.08.2024 9:00-12'` 23 August 21:00 UTC, and `'2024-08-23 09:00-17:30'` 24 August 02:30.",
		X,
		X,
		X,
	],
	["an offset some timezone has still is one (`'2024-08-23 09:00-04:00'`).", '2024-08-23 13:00'],
	["`'2024-08-23 10:30 +25'` was 22 August, `'2024-08-23 10:30 -4500'` 25 August.", X, X],
	["`'14:30-23 Aug 2024'` was 2 August, `'August 2024 10:30'` the 1st.", X, X],
	["`'10 : 30 : 45'` was 30 October 2045, `'August 10 : 30'` 10 August 2030.", X, X],
	["`'10.15.7'` was 15 October 2007.", X],
	["`'61.02.31'` was 3 March 1961.", X],
	["(`'-002020-01-01'`) it needs a month: `'-150000'`, the amount in a table, was the year -150,000.", '-2020-01-01', X],
	[
		"`'-2020-01-01'`, a date before Christ in Java, SQLite and `format('YYYY-MM-DD')`, was in 2020 AD.",
		X,
		(_) => new kk_date('-002020-01-01').format('YYYY-MM-DD') === '-2020-01-01',
	],
	["`'2024-08-23 10::30'` was 10:00:30, `'2024-08-23 10:'` 10:00 and `'2024-08-23 10:30:001'` 10:30:01.", X, X, X],
	["(`'+03:001'` was three hours and a minute)", behind(WITH_TIME, X)],
	[
		"One digit is still enough (`'2024-08-23 9:5'`), and milliseconds can have a colon in front of them (`'10:30:15:123'`, SQL Server).",
		'2024-08-23 09:05',
		behind('23 Aug 2024 ', '2024-08-23 10:30:15.123'),
	],
	["A fraction has to be one of seconds: `'10:30.01'` was 10:30:10.", behind('2024-08-23 ', X)],
	[
		"`'2024-08-23 10:30 +03:00 -07:00'` had the last offset, which also hid one that does not exist (`'+25:00 +03:00'`), and `'2024-08-23 10:30 AM PM'` was in the evening.",
		X,
		behind(WITH_TIME, X),
		X,
	],
	["as in the `'-0500 EST'` of Go.", behind(WITH_TIME, '2024-08-23 15:30')],
	["`'23 August\\0 2024'` was in the current year, `'2024-08-23\\0 10:30'` at midnight. Such a text throws.", X, X],
	["NUL characters at the end are skipped, now in every spelling (`'10:30\\0'`).", '2026-08-19 10:30'],
	["`'5 January 09:05 07'` was in 2007.", X],
	[
		"`'Version 5.2: 23 August 2024'` was 5 August, 02:23, `'1.2: 23 August 2024'` 1 August, 02:23, `'Section 3/4: 12 May 2024'` 3 May, 04:12, `'12 10:30: 5 January 2024'` 12 January, 10:30:05, and `'10:30: 23 Aug 24'` 24 August of this year.",
		...Array(5).fill(X),
	],
	["in front of its year (`'Aug 23 10:30 2024'`), but not between the day and the month.", TIME],
	[
		"`'10,20,30'`, `'12*25*24'` and `'1 1 20%'` were dates, and so were `'1 3/16'`, `'8-16.00'` (opening hours) and `'10.10.10.10:53'` (an address with its port)",
		...Array(6).fill(X),
	],
	["can still be mixed (`'23.8 2024'`).", AUGUST],
	["`'v. 1.2.10'`, `'# 1.2.10'` and `'PO 3/4/24'` were dates.", X, X, X],
	["German and other ones with dots are read (`'Fr 23.08.24'`)", AUGUST],
	["`'Version 2, June 1991'` was 2 June.", X],
	["**`'20 m2'` is an area**", X],
	["`'㉓ August 2024'`, `'½ August 2024'` and `'August ②, 2024'` were 1 August.", X, X, X],
	[
		"`'Tarih: 04.01.2024'` is read, `'Version 1.2.10'` (was 1 February 2010), `'Ubuntu 10.04 2024'` (was 10 April), `'Due May 5'` and `'Since May 2024'` throw.",
		'2024-01-04',
		...Array(4).fill(X),
	],
	["`'ÖS 14:30 5/8/2024'` was 8 May, and is meant to be 5 August. So is `'05/08/2024 (Monday)'`, which was a Wednesday in May,", X, X],
	["`'8/23/2024'` has only one month,", AUGUST],
	[
		"`'10 August (1955)'` and `'10 Ağustos 10:30 (1955)'` were 10 August of this year, `'2024 (August)'` 1 January, `'23 August 2024 (10:30)'` was at midnight, `'23 August 2024 10:30 (PM)'` and `'23.08.2024 2:30 (ÖS)'` in the morning.",
		...Array(6).fill(X),
	],
	["The same in the digits and words of other languages: `'2:30 (오후)'`.", behind('23.08.2024 ', X)],
	[
		"`'23 August 2024 10:30 (UTC)'` is UTC now, and `'(GMT+2)'`, `'(UTC+5.30)'` and `'(EST)'` are an offset.",
		within({ timezone: 'Asia/Tokyo' }, '2024-08-23 19:30'),
		behind(WITH_TIME, within({ timezone: 'Asia/Tokyo' }, '2024-08-23 17:30')),
		behind(WITH_TIME, within({ timezone: 'Asia/Tokyo' }, '2024-08-23 14:00')),
		behind(WITH_TIME, within({ timezone: 'Asia/Tokyo' }, '2024-08-24 00:30')),
	],
	[
		"`'2024-08-23 10:30 (CEST)'`, `'(Europe/Berlin)'`, `'(London time)'`, `'(hora de verano de Europa central)'` and `'(hora de Egipto)'`, as `Intl` writes it in Spanish",
		onlyIn('Europe/Berlin', TIME),
		...['Europe/Berlin', 'Europe/London', 'Europe/Berlin', 'Africa/Cairo'].map((timezone) => behind(WITH_TIME, onlyIn(timezone, TIME))),
	],
	[
		"an offset with a place in any order (`'(Istanbul UTC+3)'`, `'(UTC+3, Istanbul)'`)",
		...Array(2).fill(behind(WITH_TIME, onlyIn('Europe/Istanbul', TIME))),
	],
	["in front of the date: `'UTC 2024-08-23 10:30'`,", within({ timezone: 'Asia/Tokyo' }, X)],
	[
		"but none that `Intl` knows or that exists, always throws: `'(W. Europe Standard Time)'`, `'(+15:00)'`, `'(GMT+15)'`, `'(UTC+5.5)'`.",
		...Array(4).fill(behind(WITH_TIME, onlyIn('Europe/Berlin', X))),
	],
	["also when it could be a timezone (`'(IST)'`).", behind(WITH_TIME, TIME)],
	[
		"`'MÖ 23.08.1200'` and `'BC 1200-08-23'` were in the year 1200 after Christ, and `'Hicri 01.09.1447'`, which is in February 2026, in the year 1447.",
		inLocale('tr', X),
		X,
		[
			inLocale('tr', X),
			is('9/1447 AH', () => new Intl.DateTimeFormat('en-u-ca-islamic-civil', { year: 'numeric', month: 'numeric' }).format(Date.UTC(2026, 1, 20))),
		],
	],
	[
		"`'AD 23.08.2024'` is read as before, and so are `'BC 2024-08-23'`, which can be in British Columbia, and `'π.χ. 23.08.2024'` (\"for example\" in Greek).",
		AUGUST,
		AUGUST,
		[AUGUST, inLocale('el', AUGUST)],
	],
	["`'10:30 08-Nov.-14'` was 8 November of this year, 14 hours behind UTC.", '2014-11-08 10:30'],
	["`'Tuesday, 06/08/2024'` is meant to be 6 August, and was 8 June.", X],
	["also in `isValid()`: `'33 August Friday 2024'` was 2 September.", [X, notValid('DD MMMM dddd YYYY')]],
	["also in front of another one (`'+0060 +01:00'`).", behind(WITH_TIME, read({ strict: true }, X))],
	['`new kk_date([2024, 7, 23])` was 23 July, and is August in moment.', X],
	[
		'**`"Aug \'24"` is August 2024** (was 24 August of this year), also between quotation marks (`"\'Aug \'24\'"`), and `"Eki \'24"` October 2024 in Turkish (was invalid).',
		'2024-08-01',
		'2024-08-01',
		'2024-10-01',
	],
	['With quotation marks only around the number, `"Aug \'24\'"` throws.', X],
	[
		"`'Tháng 1 5 2024'`, as `format('MMMM D YYYY')` prints it in Vietnamese, is 5 January (was 1 May), and `'Tháng 10-07-1945'` is 7 October (was 10 July).",
		'2024-01-05',
		is('Tháng 1 5 2024', () => show('vi', 'MMMM D YYYY', '2024-01-05')),
		[inLocale('vi', '1945-10-07'), is('Tháng 10-07-1945', () => show('vi', 'MMMM-DD-YYYY', '1945-10-07'))],
	],

	// Calculations
	["`new kk_date('2024-02-10').add(kk_date.duration(1, 'months'))` is 10 March.", '2024-03-10'],
	[
		"`new kk_date('2024-04-30 12:00').diff('2024-08-31 11:00', 'months')` is 4, in both directions.",
		is([4, -4, 4], () => {
			const [start, end] = [new kk_date('2024-04-30 12:00'), new kk_date('2024-08-31 11:00')];
			return [start.diff(end, 'months'), end.diff(start, 'months'), start.diff(end, 'months', true)];
		}),
	],

	// Options that were silently ignored, and messages
	[
		"`new kk_date(text, { timeZone: 'Asia/Tokyo' })` read the text in the global timezone.",
		throwsError("Unknown option 'timeZone'", () => new kk_date(TIME, { timeZone: 'Asia/Tokyo' })),
	],
	[
		"The error names the right one: `Unknown option 'timeZone': did you mean 'timezone'?`.",
		(message) => resultOf(() => new kk_date(TIME, { timeZone: 'Asia/Tokyo' })) === message,
	],
	[
		"as in `new kk_date(2024, 7)`, which was 2,024 seconds after 1970, and the language of moment in `new kk_date(text, format, 'tr', true)`",
		throwsError('Invalid arguments: the order is ', () => new kk_date(2024, 7)),
		throwsError('Invalid arguments: the order is ', () => new kk_date(AUGUST, 'YYYY-MM-DD', 'tr', true)),
	],
	["**`config({ timezone: '' })` throws**", throwsError('Invalid timezone: ', () => kk_date.config({ timezone: '' }))],
	[
		"`status: 'true'`, `defaultTtl: 0` and `prepare('tr')` were ignored.",
		throwsError('status must be ', () => kk_date.caching({ status: 'true' })),
		throwsError('defaultTtl must be ', () => kk_date.caching({ defaultTtl: 0 })),
		throwsError('prepare() takes ', () => kk_date.prepare('tr')),
	],
	["no object of settings (`config('tr')`).", throwsError('config() takes an object of settings', () => kk_date.config('tr'))],
	[
		"`new kk_date('2024-08-23 10:00').isSame('2024-08-23 12:00', 'days')` was `false`, and is `true`",
		is([true, false, false], () =>
			['isSame', 'isBefore', 'isAfter'].map((method) => new kk_date('2024-08-23 10:00')[method]('2024-08-23 12:00', 'days')),
		),
	],
	["`add(1, ['days'])` added a month.", throwsError('Invalid unit for add: ', () => new kk_date().add(1, ['days']))],
	[
		"`null` and `''` counted as 0. A text has to be a number (`'5'`, `' 5 '`); every other one throws, also an empty one.",
		is(X, () => new kk_date().set('days', '')),
		...Array(2).fill((text) => new kk_date().set('days', text).get('days') === 5),
	],
	[
		'`Invalid unit for add: day. Must be one of: milliseconds, seconds, …`.',
		(message) => resultOf(() => new kk_date().add(1, 'day')).startsWith(message.slice(0, -1)),
	],
	['`Invalid amount for add: 5 (string)`', (message) => resultOf(() => new kk_date().add('5', 'days')) === message],
	['`Invalid amount for duration: 1.5`', (message) => resultOf(() => kk_date.duration(1.5, 'days')) === message],

	// Names
	[
		"`format('MMMM YYYY')` is `Ιανουάριος 2024` (was `Ιανουαρίου 2024`), behind a day it stays `15 Ιανουαρίου 2024`.",
		OTHER,
		printed('el', 'MMMM YYYY', '2024-01-15'),
		OTHER,
		printed('el', 'D MMMM YYYY', '2024-01-15'),
	],
	['`pirmdiena, 1. janvāris` (was `Pirmdiena, 1. janvāris`).', printed('lv', 'dddd, D. MMMM', '2024-01-01'), OTHER],
	[
		'in German `3. März 2024`, `3. Juni 2024` and `3. Okt. 2024` (was `3. Mär 2024`, `3. Jun 2024` and `3. Okt 2024`, with the abbreviations that stand alone), as in moment and Luxon.',
		...['2024-03-03', '2024-06-03', '2024-10-03'].map((day) => printed('de', 'D. MMM YYYY', day)),
		...['2024-03-03', '2024-06-03', '2024-10-03'].map((day) => inLocale('de', read('D. MMM YYYY', day))),
	],
	['Also in Norwegian (`3. mars`, was `3. mar`),', printed('nb', 'D. MMM', '2024-03-03'), inLocale('nb', valid('D. MMM', true))],
	[
		'in Australia (`3 June 2024`)',
		// (the data of Node.js 28 have "3 Jun 2024" there: it is what Intl writes)
		is(true, () => {
			const written = new Intl.DateTimeFormat('en-AU', { dateStyle: 'medium', timeZone: 'UTC' }).format(Date.UTC(2024, 5, 3));
			return /^3 June? 2024$/.test(written) && show('en-AU', 'D MMM YYYY', '2024-06-03') === written;
		}),
	],
	['Alone it is the same as before (`Okt 2024`), and both forms are read.', printed('de', 'MMM YYYY', '2024-10-03')],
	['`D MMM. YYYY` is `3 oct. 2024` in French (was `3 oct.. 2024`)', printed('fr', 'D MMM. YYYY', '2024-10-03'), OTHER],
	['`15 авг 2024` (was `15 08 2024`).', printed('bg', 'D MMM YYYY', '2024-08-15'), OTHER],
	[
		"With `config({ locale: 'jp' })` (Japanese is `'ja'`)",
		is('August', () => show('jp', 'MMMM', AUGUST)),
		(locale) => show(locale, 'MMMM', AUGUST) === '8月',
	],
	["Kazakh, Uzbek and three more printed `'Wed, 25 M12 2024'`.", OTHER], // missing-languages.test.js
	[
		"`toLocaleDateString('tr-TR')` printed the global language. One that is none (`'en_US'`) throws, as for `Date`.",
		// (without the zero in newer versions of Intl)
		is('23.8.2024', () => new kk_date(AUGUST).toLocaleDateString('tr-TR').replace('.08.', '.8.')),
		(locale) => resultOf(() => new kk_date(AUGUST).toLocaleDateString(locale)) === resultOf(() => new Date().toLocaleDateString(locale)),
	],

	// Negative numbers of ten digits
	[
		"`-1262304000`, which `format('X')` returns for 1 January 1930, is this day again.",
		[(text) => readAs(Number(text)) === '1930-01-01 00:00:00.000', is(Date.UTC(1930, 0, 1), () => -1262304000 * 1000)],
		is(-1262304000, () => new kk_date('1930-01-01').format('X')),
	],

	// Added
	[
		"`'9:30'`, `'2:30 pm'`, `'2:30PM'`, `'2:30 p.m.'`, `'2:30 p.m'`, `'14:30:15.123456'`. Only `'09:30'` and `'02:30 PM'` were.",
		...['09:30', '14:30', '14:30', '14:30', '14:30', '14:30:15.123', '09:30', '14:30'].map((time) => `2026-08-19 ${time}`),
	],
	[
		"(`new kk_date('2:30 pm', 'hh:mm')`), unless it is strict.",
		['2026-08-19 14:30', is('Invalid format ! hh:mm !', () => new kk_date('2:30 pm', 'hh:mm', { strict: true }))],
	],
	["(`'20240823T103000Z'`, as in iCalendar), weeks (`'2024-W34-5'`), days of the year with a time (`'2024-236T10:30'`)", TIME, AUGUST, TIME],
	['offsets of hours (`+03`)', behind('2024-08-23T10:30', '2024-08-23 07:30')],
	[
		"(`'2024-08-23 10:30:00,123'`) and leap seconds (`'2016-12-31T23:59:60Z'` is 23:59:59, as in Temporal;",
		'2024-08-23 10:30:00.123',
		'2016-12-31 23:59:59',
	],
	["at the end of a month in UTC, which is `'2017-01-01T02:59:60'` in Istanbul)", onlyIn('Europe/Istanbul', '2017-01-01 02:59:59')],
	["`'2024-08-23T10:30:00+03:00[Europe/Istanbul]'`.", '2024-08-23 07:30'],
	["(`'23/Aug/2024:10:30:00 +0300'`), photos (`'2024:08:23 10:30:00'`), certificates (`'20240823103000Z'`)", '2024-08-23 07:30', TIME, TIME],
	["(`'20240823103000.123456'`) and SQL Server (`'Aug 23 2024 10:30AM'`).", '2024-08-23 10:30:00.123', TIME],
	["`'10NOV05:03:49:19'` was 10 November of the current year at 05:03:49, and is 03:49:19 in 2005.", '2005-11-10 03:49:19'],
	["`'23/Aug/21:10:30:00'` was 23 August of this year, 21:10:30.", '2021-08-23 10:30'],
	["Behind a date and for `A` in a format, `p. m.` with a space is read as well: `'23.8.2024, 2:05 p. m.'`.", '2024-08-23 14:05'],
	["`'2/12/24, 2:05 p. m.'` is 2 December in Argentina, and invalid.", INVALID],
	["(`'10:30, 23 August 2024 (UTC)'`), and dates in quotation marks or brackets (`'\"2024-08-23 10:30:15\"'`)", TIME, '2024-08-23 10:30:15'],
	["with a comma behind them (`'ven. 23 août 2024,'`).", AUGUST],
	["`'2024-08-23 15:30:45 +0800 CST'` was in Chicago and not in China.", '2024-08-23 07:30:45'],
	["`TSİ` in Turkish (`'23 Ağustos 2024 10:30 TSİ'`)", '2024-08-23 07:30'],
	["in Portuguese (`'23 de agosto de 2024 às 10:30 -3 GMT'`)", '2024-08-23 13:30'],
	["`'2024-08-23 09:30:45 +0200 CEST'` (only the abbreviations of the United States were read there)", '2024-08-23 07:30:45'],
	[
		"`m=+0.005` of `time.Now()`; `'2024-08-23 7:30:45.5 +00:00:00'`; the year behind the time in every language, `'Di 12 Mär 07:30:45 2024'`; and the time that was never set, `'0001-01-01 00:00:00'`.",
		'2024-08-23 07:30:45.5',
		'2024-03-12 07:30:45',
		'0001-01-01',
	],
	["`'23 de agosto de 2024'`, `'четверг, 1 января 2026 г.'`, `'1. siječnja 2026.'`,", AUGUST, '2026-01-01', '2026-01-01'],
	["`'2026. január 1., csütörtök'`, `'2026年1月1日木曜日'`,", '2026-01-01', '2026-01-01'],
	["`'fredag den 1. maj 2026 kl. 14.30'` and `'August 23, 2024 at 2:30 PM'`", '2026-05-01 14:30', '2024-08-23 14:30'],
	["`'Calle 2 de Mayo'` is a street, and throws.", X],
	["`'Ağustos 23, 2024'`. Also `'23 Ağustos, 2024'` and `'23-août-2024'`.", AUGUST, AUGUST, AUGUST],
	[
		"in the global language or in English: `'23.08.2024 Cuma'`, `'2024-08-23 Fri'`, `'2024-08-23 Fri 10:30'`, `'23.08.2024 10:30 Cuma'`, and behind its timezone (`'2024-08-23 10:30 +03:00 Cuma'`).",
		[X, inLocale('tr', AUGUST)],
		inLocale('tr', AUGUST),
		inLocale('tr', TIME),
		[X, inLocale('tr', TIME)],
		[X, inLocale('tr', '2024-08-23 07:30')],
	],
	["The same behind the time of a date with a name: `'23 August 2024 10:30 Friday'`. `strict` compares it with the date.", [TIME, strict(TIME)]],
	[
		"hyphens, slashes or nothing around it (`'2024-Ağu-23'`, `'23Ağu2024'`, and in German `'17-Dez-26'`)",
		AUGUST,
		AUGUST,
		inLocale('de', '2026-12-17'),
	],
	["a remark behind a date without a time (`'23 Ağustos 2024 (Cuma)'`, `'23 de agosto de 2024 (viernes)'`)", AUGUST, AUGUST],
	["the order of `ctime()` (in Turkish `'Cum Ağu 23 10:30:00 2024'`)", inLocale('tr', TIME)],
	["`'Januar-2026'` was a date, because it starts like the English name, and `'März-2026'` was none.", '2026-01-01', '2026-03-01'],
	[
		"Without a year, the day has to be in front (`'24-août'` in French): `'août-24'`, which Excel writes for August 2024, stays invalid, and so is `'janv.-24'` now",
		inLocale('fr', '2026-08-24'),
		[X, inLocale('fr', X)],
		[X, inLocale('fr', X)],
	],
	[
		"in every language: `'14:30, 23 Ağustos 2024'`, `'10:30 1er août 2024'`, `'10:30, 2024-08-23'`, `'10:30 Friday, 23 August 2024'`.",
		'2024-08-23 14:30',
		'2024-08-01 10:30',
		TIME,
		TIME,
	],
	["does not need the period `Intl` writes (`'17 août 2023 jeu'`).", '2023-08-17'],
	[
		"when this is the global language: `'23.8.2024, 14.05.07'` and `'23.8.2024 klo 14.05.07'`.",
		[X, inLocale('da', '2024-08-23 14:05:07')],
		inLocale('fi', '2024-08-23 14:05:07'),
	],
	[
		"says that it is one: `'23.08.2024 saat 14.05'`, `'23.08.2024 um 14.05 Uhr'`, `'23. August 2024 um 14.05 Uhr'`.",
		...Array(3).fill('2024-08-23 14:05'),
	],
	["So does `'23/8/2024, 14.05.07'` in Indonesian: dates with slashes are month first.", inLocale('id', X)],
	["`'23.8.2024 14.05'` can have a price, and throws as before.", X],
	["`'23.08.2024 um 10:30 Uhr'`, `'8/23/2024 at 10:30'`.", TIME, TIME],
	["`'August 23rd, 2024'`, `'23rd of August 2024'`, `'1º de janeiro de 2026'`.", AUGUST, AUGUST, '2026-01-01'],
	["In capitals (`'23RD AUGUST 2024'`) also with a format and in `isValid()`", [read('Do MMMM YYYY', AUGUST), valid('Do MMMM YYYY', true)]],
	[
		"`'Termin, 3 Okt. 2024'` in German, `'Réunion, 1 juil. 2024'` in French. Only `'Termin, 3 Okt 2024'` was read.",
		...['2024-10-03', '2024-07-01', '2024-10-03'].map((day) => [day, strict(day)]),
	],
	[
		"also with a format and in `isValid()`: `'15 janv 2024'` like `'15 janv. 2024'` in French.",
		...Array(2).fill(['2024-01-15', read('DD MMM YYYY', '2024-01-15'), valid('DD MMM YYYY', true)]),
	],
	[
		"needs the global language or a format (`'16 out 2024'`, October in Portuguese), and so do some longer ones that are everyday words elsewhere: `'5 лист 2024'` is November in Ukrainian and five sheets in Russian.",
		[X, inLocale('pt', '2024-10-16'), read('DD MMM YYYY', '2024-10-16')],
		[X, inLocale('ru', X), inLocale('uk', '2024-11-05')],
	],
	["`'23 नवंबर 27'` in Hindi was invalid, and `'3 नवंबर 27'` was read.", '2027-11-23', '2027-11-03'],
	[
		"Not those of three letters from A to Z: `'5 jui 2024'` is June in Morocco, and July when MySQL prints it in French.",
		[X, inLocale('fr', X), inLocale('fr-MA', '2024-06-05')],
	],
	["`п'ятниця` and `п’ятниця` in Ukrainian", [valid('dddd', true), read('dddd', '2026-08-21')]],
	["`אוג'` in Hebrew", valid('MMM', true)],
	[
		"`'15. Jänner 2024'` in German (Austria), `'15 كانون الثاني 2024'` and `'15 غشت 2024'` in Arabic (Lebanon, Morocco), `'15 juill. 2024'` in French (Canada).",
		[X, inLocale('de', '2024-01-15')],
		[X, inLocale('ar', '2024-01-15')],
		[X, inLocale('ar', '2024-08-15')],
		[X, inLocale('fr', '2024-07-15')],
	],
	["in the global language: `'Cts 17 Ağu 2024'` in Turkish", [X, inLocale('tr', '2024-08-17')]],
	["Also `'17. Mrz 2026'`, as Windows and Excel write it in German", [X, inLocale('de', '2026-03-17')]],
	["`'1. Januar'` was read, `'1. März'` was not.", '2026-01-01', '2026-03-01'],
	[
		"`'mar. 2024-08-20'` (Tuesday in French, Spanish, Italian and Romanian) was invalid",
		['en', 'fr', 'es', 'it', 'ro'].map((l) => inLocale(l, '2024-08-20')),
	],
	[
		"write with a number, in the global language: `'Thứ 2, 19.08.2024'`.",
		whereCalled('Thứ 2', 'vi', { weekday: 'short' }, '2024-08-19', inLocale('vi', '2024-08-19')),
	],
	["`'٢٣ August 2024'` was 1 August, and `'٢٠٢٤ August 23'` in the current year.", AUGUST, AUGUST],
	["`'PM 2:30 23 August 2024'` and `'오후 2:30 2024-08-23'` were 02:30, and are 14:30.", '2024-08-23 14:30', '2024-08-23 14:30'],
	["`'AM 14:30 2024-08-23'` is invalid.", X],
	["`'SA 12:30 23.08.2024'` was half past twelve in Vietnamese, and is half past midnight.", inLocale('vi', '2024-08-23 00:30')],
	[
		"also where `Intl` writes it in front: `'23 Ağustos 2024 2:30 ÖS'`, `'2:30 오후'`, `'2024-08-23 2:30 下午'`.",
		'2024-08-23 14:30',
		'2026-08-19 14:30',
		'2024-08-23 14:30',
	],
	[
		"`'2024. 8. 23. 오후 2:30:05'` and `'2024/8/23 下午2:30:05'`, and such a time alone, `'오후 2:30'`.",
		'2024-08-23 14:30:05',
		'2024-08-23 14:30:05',
		'2026-08-19 14:30',
	],
	[
		"In Taiwan also with the names of `{ timeStyle: 'short' }`: `'凌晨1:30'`, `'晚上7:30'`.",
		OTHER, // hours-in-all-languages.test.js
		inLocale('zh-TW', '2026-08-19 01:30'),
		inLocale('zh-TW', '2026-08-19 19:30'),
	],
	["(`'20240823 10:30 UTC'`, `'20240823 2:30 PM'`)", TIME, '2024-08-23 14:30'],
	[
		"and a tab or spaces in front of the timezone (`'2024-08-23T10:30:00 UTC'`, as in Moment.js)",
		[' ', '  ', '\t'].map((space) => (text) => readAs(text.replace(' ', space)) === `${TIME}:00.000`),
	],
	["behind the minutes (`'23.08.2024 10:30.'`).", TIME],
	["`'5 Octo 2024'` is read like `'Octo 5, 2024'`.", '2024-10-05', '2024-10-05'],
	["`'２０２４/０８/２３'`, `'2024年8月23日（金）'`, `'2024 年 8 月 23 日'`, `'“2024-08-23”'`,", AUGUST, AUGUST, AUGUST, AUGUST],
	["(`'٢٣ أغسطس ٢٠٢٤'`), and `'23.08.2024 г.'` (Bulgarian, Russian; `р.` in Ukrainian).", AUGUST, AUGUST],
	["as `Intl` prints them: `'15 בינואר 2024'` (Hebrew)", '2024-01-15'],
	[
		"`add(1, 'quarters')` from 31 January is 30 April, as in moment.",
		is('04-30', () => new kk_date('2024-01-31').add(1, 'quarters').format('MM-DD')),
	],
	[
		"`duration(1, 'quarters')` is three months of 31 days.",
		is([93, 3], () => [kk_date.duration(1, 'quarters').asDays(), kk_date.duration(1, 'quarters').months]),
	],
	[
		"`duration(-90, 'minutes')` has -1 hours and -30 minutes.",
		is([-1, -30], () => [kk_date.duration(-90, 'minutes').hours, kk_date.duration(-90, 'minutes').minutes]),
	],
	["`'August 23, 2024 at 10:30:00 PM UTC'`, `'9. April 2024 um 03:19:22 GMT+2'`,", '2024-08-23 22:30', '2024-04-09 01:19:22'],
	["`'23. august 2024 kl. 07.30.45 UTC'`, `'23 août 2024 à 02:30:45 UTC−5'`.", '2024-08-23 07:30:45', '2024-08-23 07:30:45'],

	// Fixed
	[
		"`'Son tarih: 2024-01-05'` (\"deadline\" in Turkish), `'Due to 2024-01-05'`, `'La Paz: …'` and `'America/St_Johns 2024-01-05 09:05'` were invalid on most days",
		read({ strict: true }, '2024-01-05'),
		read({ strict: true }, '2024-01-05'),
		(text) => readAs(text.replace('…', '2024-01-05'), { strict: true }).startsWith('2024-01-05'),
		within({ timezone: 'America/St_Johns' }, read({ strict: true }, '2024-01-05 09:05')),
	],
	["The name of a wrong weekday still is (`'Meeting Mon 5 January 2024'`).", read({ strict: true }, X)],
	[
		"`'ponedjeljak, 21 listopada 2024'` (Croatian, Monday, 21 October) was 21 November, as in Polish, and `'sub, 01 lip 2024'` 1 July instead of 1 June.",
		'2024-10-21',
		'2024-06-01',
	],
	["`'31 listopada 2024'` was 1 December, and is 31 October.", '2024-10-31'],
	[
		"`'20.08.2024 10:30 ut'` in Slovak, Croatian, Bosnian or Serbian (`ut` is Tuesday) was 10:30 in Universal Time",
		['sk', 'hr', 'bs', 'sr-Latn'].map((locale) => within({ locale, timezone: 'Europe/Bratislava' }, '2024-08-20 10:30')),
	],
	["and `'20. augusta 2024 ut'` in New York the day before.", within({ locale: 'sk', timezone: 'America/New_York' }, '2024-08-20')],
	[
		"and in capitals with a time (`'2024-08-20 10:30 UT'`), it still is Universal Time.",
		within({ locale: 'sk', timezone: 'Europe/Bratislava' }, '2024-08-20 12:30'),
	],
	[
		"`'2024-08-23 (Monday)'` was valid for a Friday, and `'2024. 1. 2. (수)'`, as `Intl` writes a Wednesday in Korean, for a Tuesday.",
		[AUGUST, strict(X)],
		['2024-01-02', strict(X), is('수', () => show('ko', 'ddd', '2024-01-03'))],
	],
	["So was `'2024-08-23 (一)'` with Chinese as the global language, where it says Monday.", inLocale('zh', [AUGUST, strict(X)])],
	["Everything else there is still a remark (`'(week 32)'`, `'(min)'`).", ...Array(2).fill(behind(`${AUGUST} `, strict(AUGUST)))],
	[
		"`'to 13 avg. 2024'` (Tuesday in Slovenian) and `'su, 14 prosinca 2024'` (Saturday in Croatian) were invalid.",
		['en', 'sl'].map((locale) => inLocale(locale, strict('2024-08-13'))),
		['en', 'hr'].map((locale) => inLocale(locale, strict('2024-12-14'))),
	],
	[
		"And `'Th, 09 Feb 2024'`, which was a Friday, was valid. (It still is with Vietnamese as the global language",
		[...['en', 'de', 'tr', 'ja'].map((locale) => inLocale(locale, strict(X))), inLocale('vi', strict('2024-02-09'))],
	],
	["`'mar, 3 jul 2024'` was valid, though this was no Tuesday.", read({ strict: true }, X)],
	["(`'1st August 2025'` was valid)", (text) => notValid('Do MMMM YYYY', true)(text.replace(' ', '  '))],
	["started in UTC, then with Istanbul as `TZ`, `new kk_date('2026-07-01 12:00').format('HH:mm')` was `'09:00'`.", '12:00', OTHER], // system-timezone.test.js
	["**`TZ` values without a name in the engine** (`''`, `'UTC-3'`): `getTimezone()` was `'Etc/Unknown'`", OTHER, OTHER, OTHER],
	[
		"**`endOf('days')` could lie before the date itself**",
		within(
			{ timezone: 'America/St_Johns' },
			is(true, () => new kk_date('2010-11-07 03:30:30+01:00').endOf('days') > new Date('2010-11-07T02:30:30Z')),
		),
	],
	[
		"`startOf('days')` of `'2010-11-07'` is 6 November, and was the 7th. And `startOf('days')` was not the first moment of the day where they skipped it (Toronto in 1919).",
		...Array(2).fill(
			within(
				{ timezone: 'America/St_Johns' },
				is('11-06', () => new kk_date('2010-11-07').startOf('days').format('MM-DD')),
			),
		),
		within(
			{ timezone: 'America/Toronto' },
			is('00:30', () => new kk_date('1919-03-31 12:00').startOf('days').format('HH:mm')),
		),
	],
	[
		"`'1919-03-31'` in Toronto and Nassau is 00:30, and was 01:00, like `'1919-03-31 00:00'` still is.",
		...['00:30', '01:00'].map((time) => within({ timezone: 'America/Toronto' }, `1919-03-31 ${time}`)),
	],
	[
		"`'+012024-05-06T07:08:09+00:00'`, as in `toISOString()`. It was `'12024-…'`, which `new kk_date()` rejects.",
		(text) => new kk_date(new Date('+012024-05-06T07:08:09Z')).format() === text,
		(text) => readAs(text.replace('…', '05-06T07:08:09+00:00')) === X,
	],
	["After `jest.spyOn(Date, 'now').mockImplementation()`, `new kk_date('14:30')` threw until the process ended.", OTHER, '2026-08-19 14:30'], // mocks-put-back.test.js
	["So did `tz('Asia/Tokyo')` after a mock of `Intl.DateTimeFormat`", OTHER], // mocks-put-back.test.js
	["and `format('zzz')` the short name, which was also kept.", OTHER], // failing-intl.test.js
	["**`toLocaleString()` and `format('zzz')` in many timezones and languages", OTHER], // memory-above-the-limits.test.js
	["`format('zzz')` with a language such as `my-u-ca-buddhist` ended the process", OTHER], // timezone-name-calendar.test.js
	['`15 January GMT` is an instant now.', within({ timezone: 'Asia/Tokyo' }, '2026-01-15 09:00')],
	['`new kk_date(1724457599.999999)`, the last moment of a day in Python or PostgreSQL', '2024-08-23 23:59:59.999'],
	['however many digits there are (`1724457599.9999995`)', (text) => readAs(Number(text)) === '2024-08-23 23:59:59.999'],
	["`new kk_date('segunda-feira', 'dddd')` threw a `TypeError`", '2026-08-17'],
	["`isValid('So 08.12.2024', 'ddd DD.MM.YYYY', true)` was `false`", true],
	["(NFD, as in file names of macOS): `'23 Ağustos 2024'`.", [AUGUST, (text) => readAs(text.normalize('NFD')).startsWith(AUGUST)]],
	["`new kk_date(new Date(), 'DD.MM.YYYY')` threw.", '2026-08-19 10:00'],
	['`toLocaleString()` with options that have an own `"__proto__"` (from `JSON.parse`)', OTHER], // hostile-inputs.test.js
	["`'15 mars 60'` was 1960, `'15 févr. 60'` 2060.", '1960-03-15', '1960-02-15'],
	["(`'2024-08-23 10:30:15.012345678901 UTC'`).", '2024-08-23 10:30:15.012'],
	["`tz('Asia/Tokyo')` was nine hours off", OTHER], // system-timezone.test.js
	["`format('DD.MM.YYYY')` printed `'undefined.undefined.2024'`", OTHER, OTHER], // changed-built-ins.test.js
	["(`'heure d’été d’Europe centrale'`, `'GMT-03:00'`), and", valid('zzz', true), valid('zzz', true)],
	[
		"`isValid('Foo Aug', 'MMMM MMM', true)`, `isValid('29 10', 'HH HH', true)` and `isValid('+25:00 +0300', 'Z ZZ', true)` were `true`.",
		false,
		false,
		false,
	],
	[
		"`'23:59:59.999 24:00:00.000'` was refused, and by default `'99 10'` was taken for two hours.",
		valid('HH:mm:ss.SSS HH:mm:ss.SSS', true),
		notValid('HH HH'),
	],
	["(`isValid('9999999999999999', 'x', true)`).", false],
	[
		"`'30 August 2024 (02)'` was valid for `DD MMMM YYYY (MM)`, and `'30 February 2024 (08)'` was not.",
		notValid('DD MMMM YYYY (MM)', true),
		valid('DD MMMM YYYY (MM)', true),
	],
	["`'01.01.2027 KW 53'` was refused for `DD.MM.YYYY [KW] W`", valid('DD.MM.YYYY [KW] W', true)],
	[
		"`'21-W53'` was valid, although 2021 has 52 weeks, and `'2021-01-01 20-W53'` was not.",
		notValid('GG-[W]WW', true),
		valid('YYYY-MM-DD GG-[W]WW', true),
	],
	[
		"`isValid('2024-08-23 1', 'YYYY-MM-DD E', true)` was `true` for a Friday (moment takes it, too), `'2024-W34-5 Monday'` as well.",
		false,
		notValid('GGGG-[W]WW-E dddd', true),
	],
	[
		"`'2024101'` (`YYYYMD`) and `'015'` (`Hm`) were refused with `is_strict`, `'359'` (`Hm`) always.",
		valid('YYYYMD', true),
		valid('Hm', true),
		[valid('Hm'), valid('Hm', true)],
	],
	["`'20240112401'` for `YYYYMMDHmm` is 12 January, 4:01", valid('YYYYMMDHmm', true)],
	[
		"What `format('YYYYMMDHmm')` prints was refused",
		(_) => kk_date.isValid(new kk_date('2024-01-12 04:01').format('YYYYMMDHmm'), 'YYYYMMDHmm', true),
	],
	[
		"`'2024111 Cumadır'` for `YYYYMD dddd[dır]`, `'2024年111日金曜日'` for `YYYY年MD日dddd`.",
		valid('YYYYMD dddd[dır]', true),
		valid('YYYY年MD日dddd', true),
	],
	["directly behind an ordinal, whichever of the seven it is: `'2024111 44thCuma'` for `YYYYMD Wodddd`.", valid('YYYYMD Wodddd', true)],
	[
		"strict `isValid()` refused `'FridayAugust'` for `ddddMMMM`, `'2024-08-23 FridayUTC'` for `YYYY-MM-DD ddddz`, and `'2024111 FridayPM'` for `YYYYMD ddddA`.",
		valid('ddddMMMM', true),
		valid('YYYY-MM-DD ddddz', true),
		valid('YYYYMD ddddA', true),
	],
	["And it took `'2024-11-05 Kam'` for `YYYY-MM-DD dddA`, a Tuesday", notValid('YYYY-MM-DD dddA', true)],
	["what `format('dddd zzz')` prints in most languages", OTHER], // timezone-display.test.js, divisions.test.js
	["`'bazar ertəsi Türkiya standart vaxtı'` was a Sunday", [valid('dddd zzz', true), notValid('YYYY-MM-DD dddd zzz', true)]],
	[
		"`'2024-2-30UTC'` was valid for `YYYY-M-Dz`, as the 3rd in the timezone `0UTC`, and `'10:305UTC'` for `HH:mmz`.",
		notValid('YYYY-M-Dz', true),
		notValid('HH:mmz', true),
	],
	[
		"`new kk_date('ut', 'ddd')` is Tuesday, the Slovak name, as `isValid()` says.",
		['2026-08-18', is(true, () => kk_date.isValid('ut', 'ddd', true))],
	],
	["`isValid('Fri', 'dddd', true)` was `true`, and `false` in Node.js.", false],
	[
		"lost a millisecond next to 1 January 1970, and so `format('HH:mm')` a minute: `new kk_date(0).add(1.15, 'hours')` is 01:09.",
		OTHER,
		'1970-01-01 01:09',
	],
	["`new kk_date()` asks `Date.now()`, like `'14:30'` and `fromNow()`", '2026-08-19 14:30'],
	["`'2024 Jan 3'` is 3 June in Sesotho.", whereCalled('Jan', 'st', { month: 'short' }, '2024-06-03', inLocale('st', '2024-06-03'))],
	["`'2024 Ut 1'` and `'2024 Est 1'` were 1 January.", inLocale('wo', '2024-08-01'), inLocale('kw', '2024-08-01')],
	[
		"`'6 Jan 2024 13:25 UTC'` is read as an English date (6 January), and is invalid with `strict`, when no weekday says which month it is.",
		whereCalled('Jan', 'st', { month: 'short' }, '2024-06-06', inLocale('st', ['2024-01-06 13:25', read({ strict: true }, X)])),
	],
	[
		"`'Labone, 6 Jan 2024 13:25 UTC'` (Thursday) was 6 January, and is 6 June.",
		whereCalled('Jan', 'st', { month: 'short' }, '2024-06-06', inLocale('st', ['2024-06-06 13:25', read({ strict: true }, '2024-06-06 13:25')])),
	],
	["`'ebyámu 2:30 6 may 2024'` was 6 May in Duala, 02:30, and is 6 October, 14:30.", inLocale('dua', '2024-10-06 14:30')],
	[
		"also next to a part of the day (`'UTC PM 2:30 23 August 2024'`).",
		(text) => {
			const results = ['UTC', 'Asia/Tokyo'].map((timezone) => {
				kk_date.config({ timezone });
				return readAs(text);
			});
			return results[0] === '2024-08-23 14:30:00.000' && results[1] === X;
		},
	],
	[
		"`'2024-08-23 10:30 +03:00 (GMT-04:00)'` and `'2024-08-23 10:30 +03:00 (GMT+15)'` were valid, also with the offset alone (`'(-4:00)'`). They still are without `strict`. Names there are remarks (`'(EST)'`).",
		...Array(2).fill(['2024-08-23 07:30', read({ strict: true }, X)]),
		behind(`${WITH_TIME}+03:00 `, ['2024-08-23 07:30', read({ strict: true }, X)]),
		behind(`${WITH_TIME}+03:00 `, ['2024-08-23 07:30', read({ strict: true }, '2024-08-23 07:30')]),
	],
	["`'3 Ut 2024 01:25 PM'` and `'23 Ut 2024 13:25 +03:00'` in Wolof.", inLocale('wo', '2024-08-03 13:25'), inLocale('wo', '2024-08-23 10:25')],
	["The timezone can be behind such a date in every language: `'14:30 23 Ağustos 2024 UTC'`.", '2024-08-23 14:30'],

	['which has no `Float64Array`,', OTHER], // missing-engine-features.test.js
	['print `Thu` and `M01` for them.', OTHER], // missing-languages.test.js
	['`format()` gave `0000-03-00`.', OTHER], // hermes-fallback.test.js

	// Package
	["**Only `require('kk-date')` is public, and `kk-date/functions` is gone**", OTHER], // package-contents.test.js

	// Performance (the times are measured by the benchmarks)
	["**Other spellings of a timezone need no memory of their own** (`'europe/BERLIN'`).", is(true, () => kk_date.checkTimezone('europe/BERLIN'))],
	["or with parts of one digit (`'8/23/2024'`, `'5.1.2024'`)", AUGUST, '2024-01-05'],
	["for `'2024-08-23'` and `'23.08.2024'`, reading is as fast as before.", AUGUST, AUGUST],
	["the name of a month and a time (`'5 January 2024 10:30'`)", '2024-01-05 10:30'],
];
