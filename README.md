# kk-date

[![npm version](https://badge.fury.io/js/kk-date.svg)](https://badge.fury.io/js/kk-date)
[![CI](https://img.shields.io/github/actions/workflow/status/kentkartlab/kk-date/publish.yml?branch=main&label=CI)](https://github.com/kentkartlab/kk-date/actions/workflows/publish.yml)
[![Tests](https://img.shields.io/badge/tests-7617%20passed-brightgreen)](docs/TESTING-GUIDE.md)
[![Coverage](https://img.shields.io/badge/coverage-100%25-brightgreen)](docs/TESTING-GUIDE.md)
[![Downloads](https://img.shields.io/npm/dm/kk-date)](https://www.npmjs.com/package/kk-date)
[![Dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen)](package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

A fast and exact date library for JavaScript: it reads, formats, compares and calculates with dates, in every timezone, and
is right also on the days when the clocks change. No dependencies, no plugins, no timezone files to load.

- **🎯 Right when the clocks change** - The same results as `Temporal`, JavaScript's new standard, around all 1,042 changes of the clocks from
  2024 to 2027. Moment.js, Day.js and Luxon have differences: [see the examples](#when-the-clocks-change)
<!-- BENCH:readme-why -->
- **⚡ Fast** - The fastest library, or within 5% of it, in 32 of 32 single operations and 4 of 4 sequential scenarios of our benchmarks
<!-- /BENCH:readme-why -->
- **🛡️ No guessing** - A text that is no date throws: `'Marketing 2024'` and `'May 5-10'` are dates for `Date`, Moment.js and Day.js. And
  none is another date in another engine
- **🕐 Timezones built in** - With their daylight saving time from the engine, for parsing, display and calculations
- **🧩 Ready for Temporal** - Takes its objects and their texts wherever a date is expected, and gives a `Temporal.Instant`

## Installation

```bash
npm install kk-date
```

Node.js 22 or later; TypeScript types are included. It is a CommonJS package: `import kk_date from 'kk-date'` works in
Node.js and with a bundler, which browsers need. The JavaScript it is written in is that of Chrome and Edge 80, Firefox
78 and Safari 14; it was last checked in Chromium 159, Firefox 162 and WebKit 27, the engine of Safari. A bundle has names in
the letters of their languages: a page that is not in UTF-8 itself needs a server that says `charset=utf-8` for the script.

## Quick Start

The results are those with the global timezone UTC; by default it is the timezone of the system.

```javascript
const kk_date = require('kk-date');
kk_date.setTimezone('UTC');

// Read: day first with dots and dashes, names of months in every language of the engine
new kk_date('2024-08-23 10:30').format('DD MMMM YYYY');     // '23 August 2024'
new kk_date('23.08.2024 10:30').format('YYYY-MM-DD HH:mm'); // '2024-08-23 10:30'
new kk_date('23 Ağustos 2024').format('dddd');              // 'Friday'
new kk_date('03/08/2024', 'DD/MM/YYYY').format('D MMMM');   // '3 August' (slashes are month first, unless you give the format)

// Format: any combination of tokens, which are those of moment with few exceptions
const date = new kk_date('2024-08-23 10:30');
date.format('YYYYMMDD[-]HHmm');                             // '20240823-1030'
date.clone().config({ locale: 'tr' }).format('DD MMMM dddd'); // '23 Ağustos Cuma'

// Timezones
date.clone().tz('America/New_York').format('HH:mm Z');      // '06:30 -04:00'
new kk_date('2024-08-23 14:00', { timezone: 'Asia/Tokyo' }).toISOString(); // '2024-08-23T05:00:00.000Z'

// Calculate and compare
date.clone().add(1, 'months').format('YYYY-MM-DD');         // '2024-09-23'
date.clone().endOf('days').format('HH:mm:ss.SSS');          // '23:59:59.999'
date.isBefore('2024-08-24');                                // true
date.diff('2024-08-26 10:30', 'days');                      // 3 (positive: the argument is later)
date.diff_range('2024-08-25', 'days');                      // ['2024-08-23', '2024-08-24', '2024-08-25']

// Check
new kk_date('no date');                                     // throws 'Invalid Date'
new kk_date('2026-02-30');                                  // throws 'Invalid Date' (there is no such day)
kk_date.isValid('2024-13-45', 'YYYY-MM-DD');                // false
kk_date.isValid('2026-02-30', 'YYYY-MM-DD', true);          // false (true: the date has to exist, too)
```

`add()`, `set()`, `startOf()`, `endOf()`, `tz()` and `config()` change the instance. Copy it with `clone()` as above, or
use the class that returns new instances:

```javascript
const { immutable: kk_date } = require('kk-date');

const date = new kk_date('2026-12-22');
date.add(3, 'days').format('YYYY-MM-DD'); // '2026-12-25'
date.format('YYYY-MM-DD');                // '2026-12-22'
```

## When the Clocks Change

When the clocks move forward or back, a day can be shorter or longer than 24 hours. Some local times are skipped, others happen twice. In 2026:

| On the clocks there | Right | kk-date | Luxon | Moment.js | Day.js |
|---|---|---|---|---|---|
| Berlin: a meeting on 15 January at 09:00, six months later | 15 July, 09:00 +02:00 | ✅ | ✅ | ✅ | ❌ 09:00 +01:00 |
| Cairo: 23 April at 00:00, a day later (this midnight is skipped) | 24 April, 01:00 +03:00 | ✅ | ✅ | ❌ 00:00 +03:00 | ❌ 00:00 +02:00 |
| Cairo: 23 April at 23:30, an hour later | 24 April, 01:30 +03:00 | ✅ | ✅ | ✅ | ❌ 00:30 +02:00 |
| Santiago: the start of 6 September | 6 September, 01:00 -03:00 | ✅ | ✅ | ❌ 00:00 -04:00 | ❌ 00:00 -04:00 |

A cell with ❌ is what the library prints. The offset counts: `09:00 +01:00` is 10:00 on the clocks of Berlin in July.

We compared the date, time and offset each library prints with those of `Temporal`, every half hour around all 1,042 changes of the clocks from 2024 to
2027, in every timezone. So many of these changes have a difference near them:

| | kk-date | Luxon | Moment.js | Day.js |
|---|---|---|---|---|
| An hour later | **0** | 0 | 0 | 1,042 |
| A day later | **0** | 0 | 520 | 1,042 |
| The start of the day | **0** | 8 | 30 | 163 |

This does not say how often a library gives another result in everyday use. A day later, Day.js nearly always shows the right time, but with the offset
from before the change.

Counted by [a script](benchmarks/clock-changes.js) with Luxon 3.7, Moment.js 2.31 with Moment Timezone 0.6 and Day.js 1.11 in Node.js 26.2, with the
timezone data 2026b and the system timezone UTC (Day.js has other numbers in others). The rules are in the [Timezone Guide](docs/TIMEZONE-GUIDE.md).

## Documentation

- [API Reference](docs/API-REFERENCE.md): every method and function
- [Formatting Guide](docs/FORMATTING-GUIDE.md): tokens, predefined formats, languages
- [Timezone Guide](docs/TIMEZONE-GUIDE.md): how texts are read, daylight saving time
- [Configuration Guide](docs/CONFIGURATION-GUIDE.md): global and instance settings
- [Performance Guide](docs/PERFORMANCE.md): all benchmarks, the first call, the optional cache
- [Advanced Usage](docs/ADVANCED-USAGE.md): recipes
- Migrating from [Moment.js](docs/MIGRATING-FROM-MOMENT.md), [Day.js](docs/MIGRATING-FROM-DAYJS.md) or
  [Luxon](docs/MIGRATING-FROM-LUXON.md), and [kk-date and Temporal](docs/KK-DATE-VS-TEMPORAL.md)
- [Upgrading to 6](docs/UPGRADING-TO-6.md) from 5.2, and the [changelog](CHANGELOG.md)

## Upgrading

**To 6:** the constructor takes every combination of tokens as its format, `'quarters'` is a unit of every method, and many more texts
are read, such as `'2:30 pm'`, `'2024-W34'` and dates as `Intl` writes them in other languages. But some calls give another result
without an error, and some more texts and options throw. [Upgrading to 6](docs/UPGRADING-TO-6.md) says in tables whom it concerns, and
what to do. Check these first:

| Code | Before | Now |
|------|--------|-----|
| `new kk_date(-1262304000)`, seconds of ten digits with a minus | milliseconds: 17 December 1969 | 1 January 1930 |
| `process.env.TZ`, set after kk-date was loaded (by `dotenv`), and no global timezone | the timezone of the start | the new one, like `Date` |
| `'2026-02-30'`, `'31.04.2026'` | 2 March and 1 May, like `Date` | `Invalid Date` |
| `'Marketing 2024'`, `'May contain 5%'`, `'15 May meeting'`, `'Version 1.2.10'`, `'1250.10'`, `'10,20,30'` | some date | `Invalid Date` |
| `'23.08.2024 19:00-21:00'`, `'2024-08-23 09:00-17:30'` | 19:00 with the offset -21:00, on the next day | `Invalid Date` |
| `new kk_date(text, { timeZone })`, `config({ timezone: '' })`, `new kk_date([2024, 7, 23])` | no error | an error |
| `format('dd')` in Turkish, Arabic, Portuguese and others | the first two letters, `Pz` for Monday | a name for each day, `Pt` |
| `format('D. MMM YYYY')` in German, Norwegian and others | `3. Mär 2024`, `3. Okt 2024` | `3. März 2024`, `3. Okt. 2024`, as `Intl` writes it |
| `fromNow()` 35 hours ago, when that was the day before yesterday | "yesterday" | "1 day ago" |
| `error.message` of a wrong unit or amount, as in `add(1, 'day')` | `type is wrong` | `Invalid unit for add: day. Must be one of: …` |

**To 5.2:** some texts were read as a date nobody meant. They are now read as they are written, or rejected. Check these if
your application passes texts without a format:

| Text | Before | Now |
|------|--------|-----|
| `4.1.2024`, `4-1-2024`, `4 1 2024` | 1 April | 4 January, like `04.01.2024` |
| `04-01-24` | 1 April 2024 | 4 January 2024 |
| `15 Jan 24` | 24 January 2015 | 15 January 2024 |
| `January 15` | in 2001 | in the current year, like `15 January` |
| `5`, `1/15`, `Foo 2024`, `12.30.45`, `32 January` | some date | `Invalid Date` |

Dates with slashes are still month first (`1/4/2024` is 4 January). Everything else is in the [changelog](CHANGELOG.md).

**From 5.0 or 4:** see also "Read before upgrading from 5.0.x" in the changelog. In version 5, `format_c()` is gone, see the
[Formatting Guide](docs/FORMATTING-GUIDE.md#upgrading-from-version-4).

## Benchmarks

1000 consecutive days with 100 operations a day, time for all 100,000 on Node.js 26. The
[Performance Guide](docs/PERFORMANCE.md) has the single tests, the comparison with `Date`, `Intl` and Temporal, and how
to run them.

<!-- BENCH:readme-seq -->
| Operation | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-----------|---------|-----------|--------|-------|-----------------------|
| **Date Creation & Formatting** | **94ms** | 1051ms | 650ms | 755ms | **6.9x faster** than Day.js |
| **Time Operations** | **94ms** | 1072ms | 440ms | 2114ms | **4.7x faster** than Day.js |
| **Timezone Conversions** | **220ms** | 2191ms | 21713ms | 4239ms | **10.0x faster** than Moment.js |
| **Complex Operations** | **153ms** | 2311ms | 1013ms | 2441ms | **6.6x faster** than Day.js |
<!-- /BENCH:readme-seq -->

<!-- BENCH:readme-memory -->
| Library | Heap per instance | Size (gzipped, as loaded) |
|---------|-------------------|---------------------------|
| kk-date | ~144 bytes | 135 KB |
| Moment.js | ~456 bytes | 78 KB |
| Day.js | ~304 bytes | 7 KB |
| Luxon | ~680 bytes | 58 KB |
<!-- /BENCH:readme-memory -->

The size is that of all files Node.js loads, compressed. In an application for browsers, where a bundler puts them together and shortens the
names, kk-date has about 95 KB compressed (Day.js with its plugins for timezones and formats 6 KB, Luxon 22 to 25 KB, Moment.js with
its timezones 57 KB).

## React Native

kk-date works with Hermes, last checked with React Native 0.88 on a virtual device with Android 14. Hermes has neither
`Intl.RelativeTimeFormat` nor `Temporal`: `fromNow()` needs the polyfill `@formatjs/intl-relativetimeformat`, and
`toTemporalInstant()` one of Temporal.

## Contributing

Issues and pull requests are welcome, see the [Contributing Guide](docs/CONTRIBUTING.md).

## License

[MIT](LICENSE). Some names of months and weekdays are data of Unicode CLDR, Moment.js and Day.js, under
[their licenses](THIRD-PARTY-LICENSES.txt).
