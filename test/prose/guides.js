// docs/*.md but for the API reference: [part of a sentence, value of its first example, of its second, …]
const moment = require('moment-timezone');
const dayjs = require('dayjs');
const { DateTime, Duration } = require('luxon');
const kk_date = require('../../index');
const { INVALID, OTHER, resultOf, readAs, within, behind, whereCalled, read, valid, notValid, prints, is } = require('./values');
const { implementations } = require('../helpers/temporal');

dayjs.extend(require('dayjs/plugin/duration'));

const NEW_YORK = 'America/New_York';
const TIME = '2024-08-23 10:30';
const AUGUST = '2024-08-23';
const FRIDAY = '2024-08-23 10:30:45';
const show = (locale, template, date = FRIDAY) => new kk_date(date).config({ locale }).format(template);
const showIn = (timezone, date, template) => new kk_date(date).tz(timezone).format(template);
const [, Temporal] = implementations.at(-1);
const startOfWeek = (weekStartDay) => new kk_date(AUGUST).config({ weekStartDay }).startOf('weeks').format('YYYY-MM-DD');
/** The hours from 01:00 to 04:00 in Berlin, when it is noon on this day. */
function hoursOnThisDay(day) {
	jest.setSystemTime(Date.parse(`${day}T10:00:00Z`));
	kk_date.config({ timezone: 'Europe/Berlin' });
	return new kk_date('01:00').diff('04:00', 'hours');
}
/** kk-date as it is loaded in an engine without a list of the timezones, like Hermes. */
function withoutList(call) {
	const { supportedValuesOf } = Intl;
	Intl.supportedValuesOf = undefined;
	try {
		let result;
		jest.isolateModules(() => {
			result = call(require('../../index'));
		});
		return result;
	} finally {
		Intl.supportedValuesOf = supportedValuesOf;
	}
}
/** The days of one month in a duration of each library: `duration(1, 'months').asDays()`. */
const daysOfAMonth = (days, theirs) => is([31, days], () => [kk_date.duration(1, 'months').asDays(), theirs()]);
/** From the last day of a month: [what stands in the guide about another library, what both give] */
const wholeMonths = (library, theirs) => [
	`from 30 April 12:00 to 31 August 11:00 it is 4 months, and 3 in ${library}, which counts back from the 31st. \`add(4, 'months')\` leads to 30 August 12:00 in both.`,
	is([4, 3, '08-30 12:00', '08-30 12:00'], () => {
		const [start, end] = ['2024-04-30 12:00', '2024-08-31 11:00'];
		const months = [new kk_date(start).diff(end, 'months'), theirs(end).diff(theirs(start), 'months')];
		return [...months, ...[new kk_date(start), theirs(start)].map((date) => date.add(4, 'months').format('MM-DD HH:mm'))];
	}),
];
/** The example is what a template prints. */
const printed = (locale, template, date) => (text) => resultOf(() => show(locale, template, date)) === text || show(locale, template, date);

const MARCH_3 = '2024-03-03';
const OCTOBER_3 = '2024-10-03';
const inDayjs = (template) => {
	require('dayjs/locale/de');
	return dayjs(OCTOBER_3).locale('de').format(template);
};
const inLuxon = (template) => DateTime.fromISO(OCTOBER_3, { locale: 'de' }).toFormat(template);
/** A date as Intl writes it with a short month. */
const ofIntl = (locale, date) => (text) =>
	new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(date)) === text;

// The texts with a time and no date are those of today, see ../prose.test.js
const IN_THE_AFTERNOON = '2026-08-19 14:30';

// What the guides for migrating have in common
const DAY_OF_WEEK = [
	"A text can say it (`'2024-W34-1'` is the Monday of week 34), and `new kk_date('2024-01-01').add(n - 1, 'days')` is day `n` of a year.",
	'2024-08-19',
	is(['01-01', '12-31'], () => [1, 366].map((n) => new kk_date('2024-01-01').add(n - 1, 'days').format('MM-DD'))),
];
const SAME_IN_ALL = [
	["It does not find a `diff()` with the wrong sign, `get('days')`, numbers of seconds", is(23, () => new kk_date(AUGUST).get('days'))],
	[
		"When both dates have the same timezone, `other.diff(date, 'days')` says the same",
		is([5, 5, -5], () => {
			const [date, other] = [new kk_date(TIME), new kk_date('2024-08-18 10:30')];
			return [other.diff(date, 'days'), -date.diff(other, 'days'), date.diff(other, 'days')];
		}),
	],
	['`toBe(0)` of Jest does not take for `0`.', is(true, () => Object.is(-new kk_date(TIME).diff(TIME, 'days'), -0))],
	[
		'give a `Date`: `new kk_date(new Date(ms))`, `new kk_date(new Date(seconds * 1000))`.',
		is([-5, 5000], () => [-5, 5 * 1000].map((ms) => new kk_date(new Date(ms)).getTime())),
	],
	["`'14:30'` is a time of today, `'29 Aralık 2026'` is Turkish.", IN_THE_AFTERNOON, '2026-12-29'],
	['ten days are `weeks: 1` and `days: 3`.', is(1, () => kk_date.duration(10, 'days').weeks), is(3, () => kk_date.duration(10, 'days').days)],
	["and `duration('PT1H')`.", is(true, () => resultOf(() => kk_date.duration('PT1H')).startsWith('Invalid '))],
	DAY_OF_WEEK,
];

const withoutYear = (library, readIn) => [
	`**A day without a year** (\`'29 Dec'\`) is in the current one, and in ${library} in 2001.`,
	['2026-12-29', (text) => readIn(text).year() === 2001],
];

// What the guides say about texts that contradict themselves: [template, the hour Moment.js takes]
const CONTRADICTIONS = [
	['YYYY-MM-DD E', 0],
	['HH:mm A', 14],
	['h:mm', 2],
];

module.exports = {
	'docs/FORMATTING-GUIDE.md': [
		["`'[Created at] HH:mm'`, not `'Created at HH:mm'`.", prints('Created at 10:30'), prints('Cr5amt55 amt 10:30')],
		[
			"with `'---'` or `'[hello]'`, `format()` throws",
			...Array(2).fill([prints('template is not right'), is('Invalid template !', () => kk_date.isValid('---', '---'))]),
		],
		[
			'are filled up to four digits (`0050`), those before the year 0 have a sign (`-0090`).',
			...[50, -90].map((year) => (text) => showIn('UTC', new Date(Date.UTC(2000, 5, 1)).setUTCFullYear(year), 'YYYY') === text),
		],
		["many take two digits for `YYYY` (`'24-08-23'`).", [read('YYYY-MM-DD', AUGUST), read('YYYY-MM-DD[]', 'Invalid format ! YYYY-MM-DD[] !')]],
		[
			"`HH:mm` takes seconds, and the constructor reads `'9:30'` with `HH:mm` and `'2:30 pm'` with `hh:mm`.",
			[read('HH:mm', '2026-08-19 09:30'), read('HH:mm[]', 'Invalid format ! HH:mm[] !'), is(true, () => kk_date.isValid('09:30:15', 'HH:mm'))],
			[read('hh:mm', IN_THE_AFTERNOON), read('hh:mm[]', 'Invalid format ! hh:mm[] !')],
		],
		[
			"`DD MMMM dddd, YYYY` and `DD MMMM dddd`, the constructor takes any word for `dddd` (`'Foo, 23 August 2024'`).",
			[
				read('dddd, DD MMMM YYYY', AUGUST),
				read('dddd, DD MMMM YYYY[]', INVALID),
				read('dddd, DD MMMM YYYY', true, INVALID),
				is([AUGUST, '2026-08-23', 'Invalid format ! DD MMMM dddd YYYY !'], () =>
					['DD MMMM dddd, YYYY', 'DD MMMM dddd', 'DD MMMM dddd YYYY'].map((template) =>
						resultOf(() => new kk_date(show('en', template, AUGUST).replace('Friday', 'Foo'), template).format('YYYY-MM-DD')),
					),
				),
			],
		],
		['names in another order, `9:30`.', '2026-08-19 09:30'],
		['`январь 2024`, but `15 января 2024`.', printed('ru', 'MMMM YYYY', '2024-01-15'), printed('ru', 'D MMMM YYYY', '2024-01-15')],
		['(`2024 m. sausio 15 d.` in Lithuanian) and in Greek.', printed('lt', 'YYYY [m.] MMMM D [d.]', '2024-01-15')],
		['Everywhere else it is the name as it stands alone: `Ιανουάριος 2024`.', printed('el', 'MMMM YYYY', '2024-01-15')],
		['`Pirmdiena` alone, but `pirmdiena, 1. janvāris 2024`.', printed('lv', 'dddd, D. MMMM YYYY', '2024-01-01')],
		[
			'`Mär 2024` and `Okt 2024` in German, but `3. März 2024` and `3. Okt. 2024`.',
			printed('de', 'MMM YYYY', MARCH_3),
			printed('de', 'MMM YYYY', OCTOBER_3),
			[printed('de', 'D. MMM YYYY', MARCH_3), ofIntl('de', MARCH_3)],
			[printed('de', 'D. MMM YYYY', OCTOBER_3), ofIntl('de', OCTOBER_3)],
		],
		[
			"it is what `Intl` writes there (`{ day: 'numeric', month: 'short' }`).",
			is(show('de', 'D. MMM', OCTOBER_3), () => new Intl.DateTimeFormat('de', { day: 'numeric', month: 'short' }).format(new Date(2024, 9, 3))),
		],
		['as in Czech, `MMM` is the name as it stands alone: `3 bře 2024`.', printed('cs', 'D MMM YYYY', MARCH_3)],
		[
			'`D. MMM. YYYY` is `3. Okt. 2024`, and not `3. Okt.. 2024` as in Moment.js. But then every month has it (`3. Mai. 2024`)',
			printed('de', 'D. MMM. YYYY', OCTOBER_3),
			(text) => moment.utc(OCTOBER_3).locale('de').format('D. MMM. YYYY') === text,
			printed('de', 'D. MMM. YYYY', '2024-05-03'),
		],
		['`D [de] MMMM` for `15 de gener` in Catalan.', printed('ca', 'D [de] MMMM', '2024-01-15')],

		// Reading dates in other languages
		[
			'**An abbreviation with and without its period**: `15 janv. 2024`, `15 janv 2024`.',
			...Array(2).fill(['2024-01-15', valid('DD MMM YYYY', true)]),
		],
		['`15 janvier. 2024` is not valid for `DD MMMM YYYY`.', notValid('DD MMMM YYYY', true)],
		[
			"the apostrophe of a word (`п'ятниця`, `п’ятниця`), the geresh of Hebrew (`אוג'`, or left out)",
			valid('dddd', true),
			(text) => ["'", ''].every((sign) => kk_date.isValid(text.replace("'", sign), 'MMM', true)),
		],
		[
			"`'16 out. 2024'` is October in Portuguese. Without the period, `'16 out 2024'` is only read when this is the global language, or with the format `DD MMM YYYY`.",
			'2024-10-16',
			[INVALID, within({ locale: 'pt' }, '2024-10-16'), read('DD MMM YYYY', '2024-10-16')],
		],
		[
			"`'5 set 2024'` is 5 September (Italian), and `'5 set'`, `'5 now'` and `'5. LED'` are no date.",
			'2024-09-05',
			[INVALID, within({ locale: 'it' }, '2026-09-05')],
			[INVALID, within({ locale: 'hsb' }, '2026-11-05')],
			[INVALID, within({ locale: 'cs' }, '2026-01-05')],
		],
		['in the form they have in a date (`15 января 2024`, `15 בינואר 2024`)', '2024-01-15', '2024-01-15'],
		[
			"(`dateStyle` `'full'`, `'long'` and `'medium'`, or the same as parts)",
			...Array(3).fill((dateStyle) => readAs(new Intl.DateTimeFormat('es', { dateStyle }).format(new Date(2024, 7, 23))).startsWith(AUGUST)),
		],
		["`'23 de agosto de 2024'`, `'1 января 2026 г.'`, `'1. März'`,", AUGUST, '2026-01-01', '2026-03-01'],
		["`'2026. január 1., csütörtök'`, `'2026년 1월 1일 목요일'`", '2026-01-01', '2026-01-01'],
		["(`'٢٣ أغسطس ٢٠٢٤'`) and with spaces around the characters (`'2024 年 8 月 23 日'`).", AUGUST, AUGUST],
		["(`'fredag den 1. maj 2026 kl. 14.30'`)", '2026-05-01 14:30'],
		[
			"as `Intl` prints it in Danish and Finnish: `'23.8.2024, 14.05.07'` when a language that writes a time so is the global one.",
			[INVALID, ...['da', 'fi', 'id'].map((locale) => within({ locale }, '2024-08-23 14:05:07'))],
		],
		[
			"`'23.8.2024 klo 14.05'`, `'23.08.2024 saat 14.05'`, `'23.08.2024 um 14.05 Uhr'`, `'23.8.2024 2.05 pm'`, `'23.8.2024 14.05 GMT+3'`.",
			...Array(4).fill('2024-08-23 14:05'),
			'2024-08-23 11:05',
		],
		["In front of `Uhr` also behind the name of a month: `'23. August 2024 um 14.05 Uhr'`.", '2024-08-23 14:05'],
		[
			'(`14:30`, `2:30 PM`, `GMT`, `+03:00`).',
			behind('23 août 2024 ', '2024-08-23 14:30'),
			behind('23 août 2024 ', '2024-08-23 14:30'),
			behind('23 août 2024 14:30 ', '2024-08-23 11:30'),
		],
		[
			"(`'August 23, 2024 at 10:30:00 PM UTC'`, `UTC−5`, `GMT +3`, `UTC+5.30`).",
			'2024-08-23 22:30',
			behind('23 août 2024 à 14:30:00 ', '2024-08-23 09:00'),
		],
		[
			"`'15 Ocak saat 14:30'`, `'23.08.2024 um 10:30 Uhr'`, `'23-08-2024 om 10:30'`, `'5 May 2024 at 10:30 pm'`.",
			'2026-01-15 14:30',
			TIME,
			TIME,
			'2024-05-05 22:30',
		],
		["`'Ağustos 23, 2024'`, `'mardi, mai 14, 2024'`, `'23-août-2024'`, `'23 Ağustos, 2024'`.", AUGUST, '2024-05-14', AUGUST, AUGUST],
		["Ordinals are read as `Do` writes them (`'August 23rd, 2024'`), and as `1er` and `1º`.", AUGUST],
		[
			"`'Cuma 23.08.2024'`, `'mar. 2024-08-20'`, `'Thứ 6, 2024-08-23'` and `'T6 23.08.2024'` (Vietnamese), `'۲ش 19.08.2024'` (Persian).",
			AUGUST,
			'2024-08-20',
			whereCalled('Thứ 6', 'vi', { weekday: 'short' }, AUGUST, within({ locale: 'vi' }, AUGUST)),
			within({ locale: 'vi' }, AUGUST),
			within({ locale: 'fa' }, '2024-08-19'),
		],
		[
			"`'2024-Ağu-23'`, `'März-2026'`, `'2024/août/23'`, `'23Ağu2024'`, and `'17-Dez-26'` when the global language is German.",
			AUGUST,
			'2026-03-01',
			AUGUST,
			AUGUST,
			[INVALID, within({ locale: 'de' }, '2026-12-17')],
		],
		["(`'14:30, 23 Ağustos 2024'`) and a remark in parentheses behind the date (`'23 de agosto de 2024 (viernes)'`).", '2024-08-23 14:30', AUGUST],
		[
			"A date with the name of another one or before Christ is invalid (`'Hicri 01.09.1447'` and `'MÖ 23.08.1200'` when the global language is Turkish).",
			within({ locale: 'tr' }, INVALID),
			within({ locale: 'tr' }, INVALID),
		],
		[
			"`new Date().toLocaleDateString('th')` is `'5/2/2567'` in 2024, and would be the year 2567.",
			is('5/2/2567', () => new Date(2024, 1, 5).toLocaleDateString('th')),
			'2567-05-02',
		],
		[
			"`{ calendar: 'gregory', dateStyle: 'long' }`: with the calendar alone, `'5/2/2024'` is 5 February in Thai, and 2 May for kk-date.",
			is('2024-02-05 00:00:00.000', () => readAs(new Date(2024, 1, 5).toLocaleDateString('th', { calendar: 'gregory', dateStyle: 'long' }))),
			['2024-05-02', is('5/2/2024', () => new Date(2024, 1, 5).toLocaleDateString('th', { calendar: 'gregory' }))],
		],
		[
			'With `YYYY-[W]WW-E`, 1 January 2021 is `2021-W53-5`, a week that year does not have: strict `isValid()` refuses it, and the constructor does not take this format.',
			is(['2021-W53-5', false, 'Unsupported Format! YYYY-[W]WW-E !', '2020-W53-5', true, '2021-01-01 00:00:00.000'], () =>
				['YYYY-[W]WW-E', 'GGGG-[W]WW-E'].flatMap((template) => {
					const text = new kk_date('2021-01-01').format(template);
					return [text, kk_date.isValid(text, template, true), readAs(text, template)];
				}),
			),
		],
		["With periods the day comes first (`'13.01.24'`),", '2024-01-13'],
		[
			"`'24. 1. 13.'` and `'24.01.13'` are 13 January 2024 when this is the global language, and 24 January 2013 in every other.",
			...Array(2).fill(['2013-01-24', within({ locale: 'ko' }, '2024-01-13'), within({ locale: 'hu' }, '2013-01-24')]),
		],
		[
			"`'06/01/2024'` is 1 June, also where `Intl` writes it for 6 January, as in British English, French, Brazilian Portuguese and Friulian.",
			[
				...['en-GB', 'fr', 'pt-BR', 'fur'].map((locale) => within({ locale }, '2024-06-01')),
				is(Array(4).fill('06/01/2024'), () =>
					['en-GB', 'fr', 'pt-BR', 'fur'].map((locale) =>
						new Intl.DateTimeFormat(locale, { ...(locale === 'fur' && { dateStyle: 'medium' }), timeZone: 'UTC' }).format(Date.UTC(2024, 0, 6)),
					),
				),
				read('DD/MM/YYYY', '2024-01-06'),
			],
		],
		["that it is not American, as in `'05/08/2024 saat 14:30'`, it is [invalid]", [INVALID, within({ locale: 'tr' }, INVALID)]],
		[
			"when nothing says that it is one: `'23.8.2024 17.25'` can have a price, `'23.8.2024, 14.05.07'` a second date, and so can `'23.08.24, 14.05.07'` also in Danish. Behind a date with slashes it never is one: `'23/8/2024, 14.05.07'` in Indonesian;",
			[INVALID, within({ locale: 'de' }, INVALID), read('D.M.YYYY HH.mm', '2024-08-23 17:25')],
			[INVALID, within({ locale: 'de' }, INVALID)],
			[INVALID, within({ locale: 'da' }, INVALID)],
			[INVALID, within({ locale: 'id' }, INVALID)],
		],
		["as in Canadian French (`'23 février 2051 à 20 h 41'`);", [INVALID, within({ locale: 'fr-CA' }, INVALID)]],
		["(`'le 23 août 2024'`, `'Freitag, den 1. März 2024'`);", INVALID, INVALID],
		["`'here 12'` has the Breton word for October;", INVALID],
		["except in a date like `'17-Dez-26'` or `'17 Dez 26'`.", ...Array(2).fill(within({ locale: 'de' }, '2026-12-17'))],
		[
			"what `Intl` prints in Hungarian with `{ year: '2-digit' }` needs its format: `YY. MMMM D.` for `'99. január 23.'`;",
			OTHER, // (days-that-do-not-exist.test.js)
			[INVALID, within({ locale: 'hu' }, INVALID), read('YY. MMMM D.', '1999-01-23')],
		],
		["a day and a month with a hyphen (`'17-Ocak'`), unless its language is the global one;", [INVALID, within({ locale: 'tr' }, '2026-01-17')]],
		[
			"`'août-24'` and `'Kasım/23'` are August 2024 and November 2023 for Excel, and would be the 24th and the 23rd. (`'Aug-24'` is 24 August, as for `Date`);",
			[INVALID, within({ locale: 'fr' }, INVALID)],
			[INVALID, within({ locale: 'tr' }, INVALID)],
			['2026-08-24', is([7, 24], () => [new Date('Aug-24').getMonth(), new Date('Aug-24').getDate()])],
		],
		[
			"two months: `'Kasım-Aralık 2024'`, `'Ara-Oca 2024'`, `'7-8月 2024'`, `'tháng 7-8/2024'`;",
			[INVALID, within({ locale: 'tr' }, INVALID)],
			[INVALID, within({ locale: 'tr' }, INVALID)],
			[INVALID, within({ locale: 'ja' }, INVALID)],
			[INVALID, within({ locale: 'vi' }, INVALID)],
		],
		[
			"(`'out. 5, 2024'` in Portuguese) or between hyphens and slashes, unless it is the global one: `'SET-2024'` and `'2024-KAS-05'` can be the number of an order;",
			[INVALID, within({ locale: 'pt' }, '2024-10-05')],
			[INVALID, within({ locale: 'pt' }, '2024-09-01')],
			[INVALID, within({ locale: 'tr' }, '2024-11-05')],
		],
	],

	'docs/TIMEZONE-GUIDE.md': [
		[
			"`'2024-08-23 10:00 (CST)'` is the time of Shanghai when it is read there, `'2024-08-23 10:00 CST'` that of Chicago.",
			within({ timezone: 'Asia/Shanghai' }, '2024-08-23 10:00'),
			within({ timezone: 'America/Chicago' }, '2024-08-23 11:00'), // (CDT is an hour ahead of it)
		],
		["like every other remark: `'(IST)'` is also an airport.", behind('2024-08-23 10:00 ', '2024-08-23 10:00')],
		[
			"a day can start at 01:00, and `startOf('days')` says so.",
			is('01:00', () => showIn('Africa/Cairo', new kk_date('2026-04-24T12:00Z').tz('Africa/Cairo').startOf('days'), 'HH:mm')),
		],
		[
			"the next one starts right after `endOf('days')`.",
			is('2024-08-24 00:00:00.000', () => readAs(new kk_date(TIME).endOf('days').add(1, 'milliseconds'))),
		],
		[
			"its `startOf('days')` is therefore the day before, unless it is read with `disambiguation: 'later'`.",
			...['compatible', 'later'].map((disambiguation, i) =>
				within(
					{ timezone: 'America/St_Johns' },
					is(['2010-11-06', '2010-11-07'][i], () => new kk_date('2010-11-07', { disambiguation }).startOf('days').format('YYYY-MM-DD')),
				),
			),
		],
		[
			"`startOf('hours')` can therefore be 01:30 or 02:45: the change.",
			is(['01:30', '02:45'], () => [
				showIn('Australia/Lord_Howe', new kk_date('2024-04-06T15:20:00Z').tz('Australia/Lord_Howe').startOf('hours'), 'HH:mm'),
				showIn('Pacific/Chatham', new kk_date('2024-04-06T14:10:00Z').tz('Pacific/Chatham').startOf('hours'), 'HH:mm'),
			]),
		],
		[
			'(`2026-10-25T01:30[Europe/London]`) is a wall clock there, for which it decides, too.',
			[read('2026-10-25 00:30'), read({ disambiguation: 'later' }, '2026-10-25 01:30')],
		],
		[
			"with `'reject'` it throws, and with `'earlier'` it is 23:00 of the day before.",
			within({ timezone: 'America/Santiago' }, (disambiguation) =>
				resultOf(() => new kk_date('2024-09-08', { disambiguation })).includes('does not exist'),
			),
			within({ timezone: 'America/Santiago' }, (disambiguation) => readAs('2024-09-08', { disambiguation }) === '2024-09-07 23:00:00.000'),
		],
		// (the timezone of the system: system-timezone.test.js)
		["`'UTC'` for `TZ=''` and for names that do not exist, `'+03:00'` for `TZ=UTC-3`.", OTHER, OTHER, OTHER],
		["`getTimezone()` is `'+03:00'` there.", OTHER],
		[
			"a remark with another city (`'2024-08-23 10:00 (Madrid time)'`) is skipped.",
			[
				INVALID,
				(text) =>
					withoutList((own) => {
						const read = ['Madrid', 'London'].map((city) => resultOf(() => new own(text.replace('Madrid', city), { timezone: 'UTC' }).toISOString()));
						return [own.getAvailableTimezones().length, ...read].join();
					}) === `14,2024-08-23T10:00:00.000Z,${INVALID}`,
			],
		],
	],

	'docs/CONFIGURATION-GUIDE.md': [
		["(`''`, `0` and `false` are no timezone)", is('Invalid timezone: ', () => kk_date.config({ timezone: '' }))],
		[
			"`'Nisan 12'` is only read when it is Turkish, and `'15 listopad 2024'` is in October in Croatian and in November in Polish.",
			[INVALID, within({ locale: 'de' }, INVALID), within({ locale: 'tr' }, '2026-04-12')],
			[within({ locale: 'hr' }, '2024-10-15'), within({ locale: 'pl' }, '2024-11-15')],
		],
		[
			"The first day of the week for `startOf('weeks')`, `endOf('weeks')`, all comparisons with `'weeks'`,",
			...['startOf', 'endOf'].map((method, i) =>
				is([[18, 24][i], [19, 25][i]], () => [0, 1].map((weekStartDay) => new kk_date(FRIDAY).config({ weekStartDay })[method]('weeks').get('days'))),
			),
			// (19 August was a Monday: [with the Sunday before it, and the one behind it] for both settings)
			is(
				[
					['isSame', [true, false], [false, true]],
					['isBefore', [false, true], [false, false]],
					['isAfter', [false, false], [true, false]],
					['isSameOrBefore', [true, true], [false, true]],
					['isSameOrAfter', [true, false], [true, true]],
					['isBetween', [true, false], [false, true]],
				],
				() =>
					['isSame', 'isBefore', 'isAfter', 'isSameOrBefore', 'isSameOrAfter', 'isBetween'].map((method) => [
						method,
						...[0, 1].map((weekStartDay) =>
							['2024-08-18', '2024-08-25'].map((sunday) => {
								const others = method === 'isBetween' ? [sunday, sunday] : [sunday];
								return new kk_date('2024-08-19').config({ weekStartDay })[method](...others, 'weeks');
							}),
						),
					]),
			),
		],
		[
			"`new kk_date('Sunday', 'dddd')` is in the current week.",
			['2026-08-16', within({ weekStartDay: 1 }, '2026-08-23')], // (today is Wednesday, the 19th)
		],
		[
			"The settings also apply to texts in `date.isBefore('…')` and the like.",
			within(
				{ strict: true },
				is(INVALID, () => new kk_date().isBefore('2026-02-28 25:30')),
			),
		],
	],

	'docs/ADVANCED-USAGE.md': [
		[
			"here with `day.isSameOrBefore('2026-04-30', 'days')`. Then it has all 11.",
			within(
				{ timezone: 'Africa/Cairo' },
				is([10, 11], () =>
					[undefined, 'days'].map((unit) => {
						const day = new kk_date('2026-04-20');
						let count = 0;
						for (; day.isSameOrBefore('2026-04-30', unit); day.add(1, 'days')) {
							count++;
						}
						return count;
					}),
				),
			),
		],
		[
			"**The first moment of the next day**: `endOf('days').add(1, 'milliseconds')`.",
			is('2026-04-24 01:00', () =>
				new kk_date('2026-04-23', { timezone: 'Africa/Cairo' }).endOf('days').add(1, 'milliseconds').format('YYYY-MM-DD HH:mm'),
			),
		],
		[
			"`ageOn('2004-02-29', '2022-02-28')` is 18.",
			is(18, () => new kk_date('2004-02-29', { timezone: 'UTC' }).diff(new kk_date('2022-02-28', { timezone: 'UTC' }), 'years')),
		],
		[
			"`kk_date.isValid(text, 'DD.MM.YYYY', true)` is enough. Both take every year of four digits, also one with a typing error (`'23.08.0990'`).",
			is([true, false], () => ['23.08.1990', '30.02.1990'].map((text) => kk_date.isValid(text, 'DD.MM.YYYY', true))),
			[valid('DD.MM.YYYY', true), read('DD.MM.YYYY', true, '0990-08-23')],
		],
		[
			"compare the date as well: `date.isBetween('1900-01-01', new kk_date())`.",
			is([false, true], () => ['0990-08-23', '1990-08-23'].map((text) => new kk_date(text).isBetween('1900-01-01', new kk_date()))),
		],
		[
			"it is two hours from `'01:00'` to `'04:00'` in Berlin, and four when they go back.",
			...Array(2).fill(is([3, 2, 4], () => ['2026-03-28', '2026-03-29', '2026-10-25'].map(hoursOnThisDay))),
		],
		[
			"with `endOf('months')` behind the step: `add(1, 'months')` on 28 February is 28 March.",
			...[(date) => date.endOf('months'), (date) => date].map((then, i) =>
				is(['03-31', '03-28'][i], () => then(new kk_date('2026-02-28').add(1, 'months')).format('MM-DD')),
			),
		],
		[
			"`'GGGG-[W]WW'` for weeks from Monday on, `'YYYY-MM'` for months, `'YYYY-[Q]Q'` for quarters.",
			prints('2024-W34'),
			prints('2024-08'),
			prints('2024-Q3'),
		],
		["So does `jest.spyOn(Date, 'now')`", OTHER], // changed-built-ins.test.js
		["or `vi.stubEnv('TZ', …)`.", OTHER],
	],

	'docs/KK-DATE-VS-TEMPORAL.md': [
		["(`'23.08.2024'`, `'August 23, 2024'`, `'23 Ağustos 2024'`)", AUGUST, AUGUST, AUGUST],
		["print with templates (`'DD.MM.YYYY HH:mm'`)", prints('23.08.2024 10:30')],
		['those, weeks (`2024-W34-5`)', AUGUST],
		[
			"From 31 January to 29 February is a month for kk-date, as for Moment.js: `add(1, 'months')` leads there.",
			is([1, '2024-02-29'], () => [
				new kk_date('2024-01-31').diff('2024-02-29', 'months'),
				new kk_date('2024-01-31').add(1, 'months').format('YYYY-MM-DD'),
			]),
		],
		[
			"`add(kk_date.duration(1, 'days'))` leads to the next day at the same time, `add(kk_date.duration(24, 'hours'))` is elapsed time.",
			...[kk_date.duration(1, 'days'), kk_date.duration(24, 'hours')].map((length, i) =>
				is(['12:00', '13:00'][i], () => new kk_date('2024-03-09 12:00', { timezone: NEW_YORK }).add(length).format('HH:mm')),
			),
		],
		[
			"`new kk_date('2026-12-29')` is midnight in the global timezone, so in another timezone it can be the day before.",
			['2026-12-29', is('2026-12-28', () => showIn(NEW_YORK, '2026-12-29', 'YYYY-MM-DD'))],
		],
		[
			"A `PlainMonthDay` and a `Duration` name no date, and throw `'Invalid Date'`.",
			(message) =>
				[Temporal.PlainMonthDay.from('12-29'), Temporal.Duration.from({ days: 5 })].every((value) => resultOf(() => new kk_date(value)) === message),
		],
	],

	'docs/PERFORMANCE.md': [
		["(`timeZoneName`, `timeStyle: 'full'` or `'long'`)", OTHER, OTHER], // calculated-once.test.js
		['in a text with a number (`Born: 23.08.2024`): 170 more languages', AUGUST],
		[
			"`'23 August 2024 10:30'` is read four times as fast with it, and `'23 de agosto de 2024'` more than 20 times.",
			[TIME, read('DD MMMM YYYY HH:mm', TIME)],
			[AUGUST, read('D [de] MMMM [de] YYYY', AUGUST)],
		],
		[
			'(`23 Ağustos 2024 10:30` with a remark of 110 characters behind it)',
			[TIME, (text) => readAs(`${text} (${'x'.repeat(110)})`) === INVALID && readAs(`${text} (${'x'.repeat(100)})`).startsWith(TIME)],
		],
		['with the words or in the order of a language (`23 de agosto de 2024`)', AUGUST],
		["or on another day when it has no year (`'15 March'`)", '2026-03-15'],
	],

	'docs/TESTING-GUIDE.md': [
		['Expect this as well (`expect(text.length).toBeLessThan(128)`).', OTHER],
		['(`===` to `!==`, `59` to `60`, a line less)', OTHER, OTHER],
		["`typeof x === 'string'` or `not.toThrow()` accept almost any wrong answer.", OTHER],
		["That includes every time without a date (`'14:30'`)", IN_THE_AFTERNOON],
		['`test/upgrading-to-6.test.js` with `test/helpers/changes-since-5.2.js`: the tables', OTHER],
		["a comment such as `// '2024-08-23'`, `// 2 (remark)` or `// throws 'Invalid Date'` has to give this value.", OTHER, OTHER], // docs.test.js
	],

	'docs/CONTRIBUTING.md': [
		["`require('kk-date')` is the only way to it.", OTHER],
		["Dates in the order and with the words of a language (`'23 de agosto de 2024'`)", AUGUST],
		["Notations without spaces (`'2024-Ağu-23'`, `'23Ağu2024'`)", AUGUST, AUGUST],
	],

	'docs/VERSIONING.md': [
		["negative numbers of ten digits are seconds, and `'Marketing 2024'` is no date.", INVALID],
		['A version with a hyphen (`6.1.0-beta.0`)', OTHER],
	],

	// (its tables are in helpers/changes-since-5.2.js, for upgrading-to-6.test.js)
	'docs/UPGRADING-TO-6.md': [
		["They are seconds now, as `format('X')` prints them:", is(-1262304000, () => new kk_date('1930-01-01').format('X'))],
		["As a text, such a number is no date in either version (`'-1262304000'`).", INVALID],
	],

	'docs/MIGRATING-FROM-MOMENT.md': [
		// (19 August 2026, 10:00 in UTC)
		[
			"`'5'` for `E` is a day of this week, and in Moment.js of the first week of the year; - `'2024'` for `gggg` is the start of its first week, and there that of the week with the number of the present one; - `'10:30 +14:00'` for `HH:mm Z` is today at that offset, and there today in UTC; - `'September 2024 3'` for `MMMM YYYY Q` is September, and there the first month of the quarter.",
			...[
				['E', '2026-08-21', '2026-01-02'],
				['gggg', '2023-12-31', '2024-08-18'],
				['HH:mm Z', '2026-08-19 20:30', '2026-08-18 20:30'],
				['MMMM YYYY Q', '2024-09-01', '2024-07-01'],
			].map(([template, here, there]) => [
				read(template, here),
				(text) => moment.utc(text, template).format('YYYY-MM-DD HH:mm').startsWith(there) || moment.utc(text, template).format(),
			]),
		],
		[
			"where Moment.js takes one of them: `'2024-08-23 1'` for `YYYY-MM-DD E` (5 is Friday), `'14:30 AM'` for `HH:mm A`; and `'2:30'` for `h:mm`, which is in the night for Moment.js. `'Invalid Date'`.",
			...CONTRADICTIONS.map(([template, hour]) => [
				read(template, INVALID),
				(text) => moment.utc(text, template).isValid() && moment.utc(text, template).hour() === hour,
			]),
			OTHER,
		],
		[
			"like `true` as the last argument of `moment()`: `'9:30'` does not match `HH:mm` then.",
			read('HH:mm', { strict: true }, 'Invalid format ! HH:mm !'),
		],
		...SAME_IN_ALL,
		withoutYear('Moment.js', (text) => {
			const suppressed = moment.suppressDeprecationWarnings;
			moment.suppressDeprecationWarnings = true;
			const date = moment(text);
			moment.suppressDeprecationWarnings = suppressed;
			return date;
		}),
		[
			"**The hours 24 to 29 are those of the next day** (`'2026-12-29 25:30'`), unless `strict` is on.",
			['2026-12-30 01:30', read({ strict: true }, INVALID)],
		],
		[
			"**A month in a duration has 31 days**, where Moment.js counts 30: `duration(1, 'months').asDays()`.",
			daysOfAMonth(30, () => moment.duration(1, 'months').asDays()),
		],
		wholeMonths('Moment.js', moment),
		[
			"`-date.diff(other, 'months', true)` is exact in one timezone, unless that is less than the whole number.",
			is(true, () => {
				const [date, other] = ['2024-08-23 10:30', '2024-03-10 08:00'];
				return -new kk_date(date).diff(other, 'months', true) === moment.utc(date).diff(moment.utc(other), 'months', true);
			}),
		],
		[
			"[`kk_date.immutable`](API-REFERENCE.md#kk_dateimmutable) is the same class, with methods that return a new one. Then `date.add(1, 'days')` alone does nothing",
			is(AUGUST, () => {
				const date = new kk_date.immutable(AUGUST);
				date.add(1, 'days');
				return date.format('YYYY-MM-DD');
			}),
		],
		[
			"**Numbers that could be those of an order**: `'2026-363'`, `'2026363'` and `'202612'` have to be read with a format. (A day of the year also counts with a time behind it: `'2026-363T00:00'`.)",
			INVALID,
			INVALID,
			INVALID,
			'2026-12-29',
		],
		[
			"`add('1', 'days')`, `add({ days: 1 })`, `set({ hour: 9 })`.",
			...[
				['Invalid amount for add: 1 (string)', (date) => date.add('1', 'days')],
				['Invalid amount for add', (date) => date.add({ days: 1 })],
				['Invalid unit for set', (date) => date.set({ hour: 9 })],
			].map(([message, call]) => is(true, () => resultOf(() => call(new kk_date())).startsWith(message))),
		],
		[
			"`format('[Closed]')` and `format('')` throw `'template is not right'`.",
			...['[Closed]', ''].map((template) => is('template is not right', () => new kk_date().format(template))),
			OTHER,
		],
		["`text` is `'2024-08-23 10:30'`, `ms` and `seconds` are numbers.", TIME],
		[
			'Moment.js writes `Z`, kk-date `+00:00`.',
			(text) => new kk_date(AUGUST).format() === `${AUGUST}T00:00:00${text}` && moment.utc(AUGUST).format().endsWith('Z'),
		],
		[
			"From such a day on, `add(1, 'days')` stays at 01:00, where `moment.tz()` goes back to 00:00.",
			is(['01:00', '00:00'], () => [
				new kk_date('2024-09-08', { timezone: 'America/Santiago' }).startOf('days').add(1, 'days').format('HH:mm'),
				moment.tz('2024-09-08 12:00', 'America/Santiago').startOf('day').add(1, 'day').format('HH:mm'),
			]),
		],
		["**`startOf('day')` and `endOf('day')` where the clocks go back at midnight**", OTHER, OTHER], // migration-tables.test.js
		["in the 80 most common languages (`'Cts 17 Ağu 2024'`).", [INVALID, within({ locale: 'tr' }, '2024-08-17')]],
		[
			"`date.config({ locale: 'tr' })` sets one for an instance, as `date.locale('tr')` does.",
			...['config', 'locale'].map((method) =>
				is('Ağustos', () => (method === 'config' ? show('tr', 'MMMM') : moment.utc(AUGUST).locale('tr').format('MMMM'))),
			),
		],
		[
			"the second one with `disambiguation: 'later'`.",
			within(
				{ timezone: NEW_YORK },
				is('-05:00', () => new kk_date('2024-11-03 01:30', { disambiguation: 'later' }).format('Z')),
			),
		],
		["(`require('moment/locale/tr')`)", OTHER],
		[
			"`moment(text, format, 'tr', true)` is `new kk_date(text, format, { strict: true })`.",
			is(TIME, () => moment.utc('23 Ağustos 2024 10:30', 'D MMMM YYYY HH:mm', 'tr', true).format('YYYY-MM-DD HH:mm')),
		],
		['`/Date(1198908717056)/`: take the number out.', (text) => readAs(text) === INVALID],
		[
			'(`3. Okt. 2024` in German; for September, `Intl` has `Sept.` and Moment.js `Sep.`).',
			[printed('de', 'D. MMM YYYY', OCTOBER_3), (text) => moment.utc(OCTOBER_3).locale('de').format('D. MMM YYYY') === text],
		],
		[
			'Alone, it can be another one: `Okt 2024`, where Moment.js has `Okt. 2024`.',
			printed('de', 'MMM YYYY', OCTOBER_3),
			(text) => moment.utc(OCTOBER_3).locale('de').format('MMM YYYY') === text,
		],
		[
			'`D. MMM. YYYY` is `3. Okt.. 2024` in Moment.js.',
			(text) => moment.utc(OCTOBER_3).locale('de').format('D. MMM. YYYY') === text && show('de', 'D. MMM. YYYY', OCTOBER_3) === '3. Okt. 2024',
		],
		["`format('MMMM')` or `Intl` has the names.", (_) => show('de', 'MMMM', '2024-03-01') === moment.localeData('de').months()[2]],
	],

	'docs/MIGRATING-FROM-DAYJS.md': [
		[
			"**A text that says two different things**: `'2024-08-23 1'` for `YYYY-MM-DD E` (5 is Friday), `'14:30 AM'` for `HH:mm A`; and `'2:30'` for `h:mm`, which is in the night for Day.js. `'Invalid Date'`.",
			...CONTRADICTIONS.map(([template]) => read(template, INVALID)),
			OTHER,
		],
		...SAME_IN_ALL,
		withoutYear('Day.js', dayjs),
		wholeMonths('Day.js', dayjs),
		[
			"**A month in a duration has 31 days**, and 365 / 12 in Day.js: `duration(1, 'months').asDays()`.",
			daysOfAMonth(365 / 12, () => dayjs.duration(1, 'months').asDays()),
		],
		[
			"`dayjs.tz('2026-12-29T10:30:00Z', zone)` ignores the `Z` and takes 10:30 in the zone, `new kk_date('2026-12-29T10:30:00Z', { timezone: zone })` is 10:30 UTC, shown in the zone.",
			OTHER, // migration-guides.test.js
			is('05:30', () => new kk_date('2026-12-29T10:30:00Z', { timezone: NEW_YORK }).format('HH:mm')),
		],
		[
			"**`format('X')` and `format('x')` are numbers**",
			is(Date.UTC(2024, 7, 23, 10, 30, 45) / 1000, () => new kk_date(FRIDAY).format('X')),
			is(Date.UTC(2024, 7, 23, 10, 30, 45), () => new kk_date(FRIDAY).format('x')),
		],
		['**`format()` without a template writes `+00:00`** in UTC', (text) => new kk_date(AUGUST).format().endsWith(text)],
		[
			"(Without `strict`, many [predefined formats](FORMATTING-GUIDE.md#predefined-formats) also take two digits for `YYYY`: `'24-08-23'`, and `HH:mm` alone takes seconds, which are kept.)",
			[read('YYYY-MM-DD', AUGUST), is('2026-08-19 10:30:45.000', () => readAs('10:30:45', 'HH:mm'))],
		],
		["**Amounts that are no number**: `add('1', 'days')`.", is('Invalid amount for add: 1 (string)', () => new kk_date().add('1', 'days'))],
		["`format('[Closed]')` throws `'template is not right'`.", is('template is not right', () => new kk_date().format('[Closed]')), OTHER],
		["`text` is `'2024-08-23 10:30'`, `ms` and `seconds` are numbers.", TIME],
		["(`require('dayjs/locale/tr')`)", OTHER],
		["`date.config({ locale: 'tr' })` sets the language of one date, as `date.locale('tr')` does.", is('Ağustos', () => show('tr', 'MMMM')), OTHER],
		["Those that only Day.js writes (`'Cts 17 Ağu 2024'`) are read in the global language", [INVALID, within({ locale: 'tr' }, '2024-08-17')]],
		["`dayjs(text, format, 'tr')` is `new kk_date(text, format)`.", is('2024-08-23 00:00:00.000', () => readAs('23 Ağustos 2024', 'DD MMMM YYYY'))],
		["`kk_date` is `require('kk-date').immutable` in every file", OTHER],
		[
			'In German, `MMM` is the same behind a day (`3. Okt. 2024`), and has no period alone (`Okt 2024` instead of `Okt. 2024`).',
			[printed('de', 'D. MMM YYYY', OCTOBER_3), (text) => inDayjs('D. MMM YYYY') === text],
			printed('de', 'MMM YYYY', OCTOBER_3),
			(text) => inDayjs('MMM YYYY') === text,
		],
		[
			'`D. MMM. YYYY` is `3. Okt.. 2024` in Day.js.',
			(text) => inDayjs('D. MMM. YYYY') === text && show('de', 'D. MMM. YYYY', OCTOBER_3) === '3. Okt. 2024',
		],
	],

	'docs/MIGRATING-FROM-LUXON.md': [
		[
			"and `yy` of Luxon only 00 to 60: `'23.08.65'` is 2065 here and 1965 there",
			[read('DD.MM.YY', '2065-08-23'), (text) => DateTime.fromFormat(text, 'dd.MM.yy').year === 1965],
		],
		["`date.day` is `date.get('days')` now", is(23, () => new kk_date(AUGUST).get('days'))],
		["and a column that has only a day `date.format('YYYY-MM-DD')`", is(AUGUST, () => new kk_date(AUGUST).format('YYYY-MM-DD'))],
		[
			"`plus({ days: 1.5 })` is a day and twelve hours, `add(1.5, 'days')` two days, as in Moment.js.",
			is(`${AUGUST}T12:00:00.000`, () => DateTime.fromISO('2024-08-22').plus({ days: 1.5 }).toISO({ includeOffset: false })),
			is(['2024-08-24', '2024-08-24'], () =>
				[new kk_date('2024-08-22'), moment.utc('2024-08-22')].map((date) => date.add(1.5, 'days').format('YYYY-MM-DD')),
			),
		],
		[
			"- A month in a duration has 31 days, and 30 in Luxon: `duration(1, 'months').asDays()`.",
			daysOfAMonth(30, () => Duration.fromObject({ months: 1 }).as('days')),
		],
		["the constructor of kk-date also `'29 Aralık 2026'`, `'12/29/2026'` or `'14:30'`.", '2026-12-29', '2026-12-29', IN_THE_AFTERNOON],
		[
			'**Objects of units**: `add({ days: 1 })`, `set({ hour: 9 })`.',
			is(true, () => resultOf(() => new kk_date().add({ days: 1 })).startsWith('Invalid amount for add')),
			is(true, () => resultOf(() => new kk_date().set({ hour: 9 })).startsWith('Invalid unit for set')),
		],
		[
			"**Timezones** called `'local'`, `'system'` or `'UTC+3'`.",
			...Array(3).fill((timezone) => resultOf(() => kk_date.checkTimezone(timezone)) === `Invalid timezone: ${timezone}`),
		],
		["**A day of the year with neither a time nor a format**: `'2024-236'`.", [INVALID, read('YYYY-DDDD', AUGUST)]],
		['with `weekStartDay: 1`. `date`, `other`,', is(true, () => startOfWeek(1) === DateTime.fromISO(AUGUST).startOf('week').toISODate())],
		['`timezone`, `locale`, `weekStartDay: 1` and `strict: true` are set', OTHER],
		["`iso` is `'2024-08-23T10:30'`, `ms` and `seconds` are numbers.", TIME],
		[
			"`date.toISO()` is `date.format('YYYY-MM-DDTHH:mm:ss.SSSZ')`. Only in UTC, Luxon writes `Z` instead of `+00:00`;",
			is(true, () => {
				const ms = Date.UTC(2024, 7, 23, 10, 30, 45, 123);
				return showIn(NEW_YORK, new Date(ms), 'YYYY-MM-DDTHH:mm:ss.SSSZ') === DateTime.fromMillis(ms, { zone: NEW_YORK }).toISO();
			}),
			(text) => new kk_date(AUGUST).format('Z') === text && DateTime.fromISO(AUGUST, { zone: 'UTC' }).toISO().endsWith('Z'),
		],
		["`date.diff(other, ['months', 'days'])` is a `diff()` for the months", OTHER], // (the block below it)
		["text is in `[brackets]` instead of `'quotes'`.", OTHER],
		[
			'the form some languages have inside of a date (`1 января`, and `3. Okt. 2024` in German, where `Okt` stands alone)',
			(text) =>
				[show('ru', 'D MMMM', '2024-01-01'), DateTime.fromISO('2024-01-01', { locale: 'ru' }).toFormat('d MMMM')].every((shown) => shown === text),
			(text) =>
				[show('de', 'D. MMM YYYY', OCTOBER_3), inLuxon('d. MMM yyyy')].join() === `${text},${text}` &&
				[show('de', 'MMM', OCTOBER_3), inLuxon('LLL')].join() === 'Okt,Okt',
		],
		[
			'as `2024-11-03 01:30` in New York, is the first one in kk-date',
			within(
				{ timezone: NEW_YORK },
				is('-04:00', () => new kk_date('2024-11-03 01:30').format('Z')),
			),
		],
		[
			"make it again with `disambiguation: 'later'`.",
			within(
				{ timezone: NEW_YORK },
				is('-05:00', () => new kk_date('2024-11-03 01:30', { disambiguation: 'later' }).format('Z')),
			),
		],
		[
			"**`hasSame(other, 'day')`** asks Luxon for the day of each date in its own timezone. `date.isSame(other, 'days')` takes that of `date` for both.",
			OTHER,
			OTHER,
		], // migration-guides.test.js
		["`fromISO('PT1H')`", is(true, () => resultOf(() => kk_date.duration('PT1H')).startsWith('Invalid '))],
		DAY_OF_WEEK,
		[
			"only with brackets, `'2014-10-25T13:46:20[America/New_York]'`.",
			['2014-10-25 17:46:20', is(INVALID, () => new kk_date('2014-10-25T13:46:20 America/New_York'))],
		],
		["`kk_date` is `require('kk-date').immutable` in every file.", OTHER],
		["or `format('YYYY-MM-DD')` for a column that has only a day", OTHER],
	],
};
