// README.md: [part of a sentence, value of its first example, of its second, …]
const kk_date = require('../../index');
const { INVALID, OTHER, resultOf, is } = require('./values');

const JANUARY = '2024-01-04';

module.exports = [
	["`import kk_date from 'kk-date'` works in Node.js and with a bundler", OTHER], // (build-tools.test.js, module.mts)

	['The offset counts: `09:00 +01:00` is 10:00 on the clocks of Berlin in July.', OTHER], // clock-changes-in-four-libraries.test.js
	["`'Marketing 2024'` and `'May 5-10'` are dates for `Date`, Moment.js and Day.js.", INVALID, INVALID], // clock-changes-in-four-libraries.test.js

	// Upgrading to 6
	[
		"many more texts are read, such as `'2:30 pm'`, `'2024-W34'` and dates as `Intl` writes them in other languages.",
		'2026-08-19 14:30',
		'2024-08-19',
	],
	[
		"| `'2026-02-30'`, `'31.04.2026'` | 2 March and 1 May, like `Date` | `Invalid Date` |",
		[INVALID, is('2026-03-02', () => new Date('2026-02-30').toISOString().slice(0, 10))],
		INVALID,
	],
	[
		"| `'Marketing 2024'`, `'May contain 5%'`, `'15 May meeting'`, `'Version 1.2.10'`, `'1250.10'`, `'10,20,30'` | some date | `Invalid Date` |",
		...Array(6).fill(INVALID),
	],
	["| `'23.08.2024 19:00-21:00'`, `'2024-08-23 09:00-17:30'` | 19:00 with the offset -21:00, on the next day | `Invalid Date` |", INVALID, INVALID],
	[
		"| `new kk_date(text, { timeZone })`, `config({ timezone: '' })`, `new kk_date([2024, 7, 23])` | no error | an error |",
		is('Invalid timezone: ', () => kk_date.config({ timezone: '' })),
		INVALID,
	],
	[
		"| `format('dd')` in Turkish, Arabic, Portuguese and others | the first two letters, `Pz` for Monday | a name for each day, `Pt` |",
		is([7, 7, 7, 'Pt'], () => {
			const week = (locale) => [1, 2, 3, 4, 5, 6, 7].map((day) => new kk_date(`2024-01-0${day}`).config({ locale }).format('dd')); // (from a Monday on)
			return [...['tr', 'ar', 'pt'].map((locale) => new Set(week(locale)).size), week('tr')[0]];
		}),
	],
	[
		"| `format('D. MMM YYYY')` in German, Norwegian and others | `3. Mär 2024`, `3. Okt 2024` | `3. März 2024`, `3. Okt. 2024`, as `Intl` writes it |",
		is(['3. mars 2024', '3. okt. 2024'], () =>
			['2024-03-03', '2024-10-03'].map((day) => new kk_date(day).config({ locale: 'nb' }).format('D. MMM YYYY')),
		),
		...Array(2).fill(OTHER),
		...['2024-03-03', '2024-10-03'].map((day) => (text) => new kk_date(day).config({ locale: 'de' }).format('D. MMM YYYY') === text),
	],
	[
		'`new kk_date(-1262304000)`, seconds of ten digits with a minus | milliseconds: 17 December 1969 | 1 January 1930 |',
		['1930-01-01', is(['1969-12-17', '1930-01-01'], () => [1, 1000].map((unit) => new Date(-1262304000 * unit).toISOString().slice(0, 10)))],
	],
	[
		"as in `add(1, 'day')` | `type is wrong` | `Invalid unit for add: day. Must be one of: …` |",
		OTHER,
		(message) => resultOf(() => new kk_date().add(1, 'day')).startsWith(message.slice(0, -1)),
	],

	// Upgrading to 5.2
	['| `4.1.2024`, `4-1-2024`, `4 1 2024` | 1 April | 4 January, like `04.01.2024` |', JANUARY, JANUARY, JANUARY, JANUARY],
	['| `04-01-24` | 1 April 2024 | 4 January 2024 |', JANUARY],
	['| `15 Jan 24` | 24 January 2015 | 15 January 2024 |', '2024-01-15'],
	['| `January 15` | in 2001 | in the current year, like `15 January` |', '2026-01-15', '2026-01-15'],
	['| `5`, `1/15`, `Foo 2024`, `12.30.45`, `32 January` | some date | `Invalid Date` |', INVALID, INVALID, INVALID, INVALID],
	['Dates with slashes are still month first (`1/4/2024` is 4 January).', JANUARY],
];
