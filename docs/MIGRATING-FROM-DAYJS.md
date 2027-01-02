# Migrating from Day.js to kk-date

Most calls have the same name, and `format()` takes the same tokens. What needs care are the calls that run in both libraries
and give another result: they are [listed below](#same-call-other-result), and should be searched for first.

- [Before You Start](#before-you-start)
- [Same Call, Other Result](#same-call-other-result)
- [What Throws](#what-throws)
- [What to Write Instead](#what-to-write-instead)
- [Plugins You No Longer Need](#plugins-you-no-longer-need)
- [Timezones](#timezones)
- [Formats and Languages](#formats-and-languages)
- [What Has No Counterpart](#what-has-no-counterpart)
- [One File at a Time](#one-file-at-a-time)
- [Checklist](#checklist)

This guide compares kk-date 6.0 with Day.js 1.11. Its examples and tables are run with both by the [tests](TESTING-GUIDE.md)
of kk-date.

## Before You Start

Day.js is very small, and that is a good reason to keep it: when a web page only prints a few dates, in the timezone of the
browser, there is little to gain. A change pays off if you

- calculate in timezones other than that of the machine, where Day.js is [wrong after a clock change](#timezones);
- work with many dates: see the [benchmarks](PERFORMANCE.md), above all those with timezones;
- read texts from others, and want to know when one is no date.

kk-date needs Node.js 22 or a browser of the last years, and is a [much larger download](../README.md#benchmarks).

```bash
npm install kk-date
```

**Take the immutable class.** Day.js never changes an object. `kk_date` does, but `kk_date.immutable` is the same class
without that:

```js
const { immutable: kk_date } = require('kk-date'); // or: import { immutable as kk_date } from 'kk-date';
```

Set the defaults once, where your application starts. The configuration is that of both classes:

```js
kk_date.config({
	locale: 'tr',                // was: dayjs.locale('tr')
	weekStartDay: 1,             // Monday. In Day.js, the language decides
	timezone: 'Europe/Istanbul', // only if all dates are meant there, see below
});
```

`timezone` is more than `dayjs.tz.setDefault()`, which only counts for `dayjs.tz()`: every text without an offset is read in
it, and every date is shown in it. If your code uses plain `dayjs()` in the timezone of the browser or the server, leave it
out.

This finds the calls to look at. The first line is for those that can change their result without an error:

```bash
grep -rnE "\.(diff|isSame|isBefore|isAfter|isBetween|isSameOrBefore|isSameOrAfter|get|set|format|fromNow|toString|days|weeks|week|tz|as(Months|Years))\(" src
grep -rnE "\.(add|subtract|toDate|startOf|endOf|isValid|unix|years?|months?|date|day|hours?|minutes?|seconds?|milliseconds?|weekday|isoWeek|isoWeekday|quarter|dayOfYear|locale|utc|utcOffset|local)\(" src
grep -rnE "\.(daysInMonth|weekYear|isoWeekYear|isoWeeksInYear|isLeapYear|is(Today|Tomorrow|Yesterday)|isUTC|offsetName|calendar|toNow|toArray|toObject|localeData|humanize)\(" src
grep -rnE "dayjs(\.\w+)*\(|dayjs/plugin" src
```

(`from()` and `to()` are not in them, because of `Array.from()`. Calling them throws.)

With TypeScript, the compiler finds many of them: units in the singular, methods that do not exist, a unit for `isBefore()`,
and a `diff()` without one. It does not find a `diff()` with the wrong sign, `get('days')`, numbers of seconds or a format
that names no date.

## Same Call, Other Result

None of these gives an error. `date` is Tuesday, 29 December 2026, 10:30:45.250, and `other` is five days earlier.

| Call | Day.js | kk-date | Write instead |
|------|--------|---------|---------------|
| `date.diff(other, 'days')` | `5` | `-5` | `-date.diff(other, 'days')` |
| `date.isBefore('2026-12-29 17:00', 'days')` | `false` | `true` | `date.endOf('days').isBefore('2026-12-29 17:00')` |
| `date.isAfter('2026-12-29', 'days')` | `false` | `true` | `date.startOf('days').isAfter('2026-12-29')` |
| `date.isSameOrBefore('2026-12-29', 'days')` | `true` | `false` | `date.startOf('days').isSameOrBefore('2026-12-29')` |
| `date.isSameOrAfter('2026-12-29 17:00', 'days')` | `true` | `false` | `date.endOf('days').isSameOrAfter('2026-12-29 17:00')` |
| `other.isBetween(other, date)` | `false` | `true` | `other.isAfter(other) && other.isBefore(date)` |
| `date.isBetween(date.add(1, 'days'), other)` | `true` | `false` | `date.isBetween(other, date.add(1, 'days'))` |
| `date.get('days')` | `2` | `29` | `Number(date.format('d'))` |
| `date.set('days', 1).format('D MMM')` | `'28 Dec'` | `'1 Dec'` | `date.add(1 - Number(date.format('d')), 'days').format('D MMM')` |
| `date.format('h:mm')` | `'10:30'` | `'10:30 AM'` | `date.format('h:mm').slice(0, -3)` |
| `date.format('LT YYYY')` | `'10:30 AM 2026'` | `'LT 2026'` | `date.format('h:mm A YYYY')` |
| `date.add(1.5, 'months').format('D MMM')` | `'29 Jan'` | `'28 Feb'` | `date.add(1, 'months').format('D MMM')` |

In words:

- **`diff()` has the other sign.** Day.js asks how far the argument lies behind, kk-date how far it lies ahead. Put a minus in front of it. When
  both dates have the same timezone, `other.diff(date, 'days')` says the same, but for decimals of months, quarters and years. (For equal dates the
  minus gives `-0`, which `toBe(0)` of Jest does not take for `0`.)
- **Of the comparisons, only `isSame()` and `isBetween()` take a unit.** The others compare instants, and ignore a second argument.
  `isBetween()` includes both ends, wants the earlier one first, and ignores a fourth argument.
- **`'days'` in `get()` and `set()` is the day of the month**, not the weekday as `'day'` in Day.js.

What an input is can differ as well. This is `dayjs(input)` and `new kk_date(input)`:

| Input | Day.js | kk-date |
|-------|--------|---------|
| `1681210800` | 1970-01-20 | 2023-04-11 |
| `'2026-02-30'` | 2026-03-02 | Invalid Date |
| `'2026-13-01'` | 2027-01-01 | 2026-01-13 |
| `'4.1.2026'` | 2026-04-01 | 2026-01-04 |
| `'4/1/2026'` | 2026-04-01 | 2026-04-01 |

- **A number of up to ten digits is seconds** (the years 1653 to 2286); a longer one is milliseconds. Where milliseconds
  can be close to 1970, give a `Date`: `new kk_date(new Date(ms))`, `new kk_date(new Date(seconds * 1000))`.
- **Without a format, dates with dots, dashes or spaces are day first.** Day.js hands them to `Date`, which reads the month
  first. Dates with slashes are month first in both.
- **A day without a year** (`'29 Dec'`) is in the current one, and in Day.js in 2001.
- **More texts are dates**: `'14:30'` is a time of today, `'29 Aralık 2026'` is Turkish. A form that relied on
  `dayjs(text).isValid()` accepts more: ask `kk_date.isValid(text, format, true)`.
- **A text with an offset is an instant**, also with a timezone: `dayjs.tz('2026-12-29T10:30:00Z', zone)` ignores the `Z` and
  takes 10:30 in the zone, `new kk_date('2026-12-29T10:30:00Z', { timezone: zone })` is 10:30 UTC, shown in the zone.

And some things that do not fit into a table:

- **`kk_date` itself changes the object** in `add()`, `set()`, `startOf()`, `endOf()`, `tz()` and `config()`. This guide uses
  `kk_date.immutable`, which does not.
- **The week starts on Sunday in every language**, unless `weekStartDay` says otherwise.
- **`tz()` has one argument.** `date.tz(zone, true)`, which keeps the time of day, has [another spelling](#timezones); the
  `true` is ignored.
- **Parts of a duration include weeks**: ten days are `weeks: 1` and `days: 3`. `d.days()` is `d.weeks * 7 + d.days`.
- **A month in a duration has 31 days**, and 365 / 12 in Day.js: `duration(1, 'months').asDays()`. (`add()` with it is a month of the calendar in
  both.)
- **`add()` with a duration of many days adds these days.** Day.js divides them into months first: 45 days from noon on 10 February 2026 end on
  25 March there, and on 27 March here.
- **Whole months, quarters and years from the last day of a month** can be one more: from 30 April 12:00 to 31 August 11:00 it is 4 months, and 3 in
  Day.js, which counts back from the 31st. `add(4, 'months')` leads to 30 August 12:00 in both.
- **`toString()`, and with it `${date}`, is not in UTC**, but in the timezone of the system. Use `format()` or
  `toUTCString()`.
- **`fromNow()` uses the words of `Intl`** ("1 hour ago" instead of "an hour ago", "yesterday" instead of "a day ago"), and
  ignores its argument.
- **`format('X')` and `format('x')` are numbers**, not texts, when they are the whole template.
- **`format()` without a template writes `+00:00`** in UTC, where `dayjs.utc()` can write `Z`.

## What Throws

These are easier, because the first run shows them.

- **What is no date**: `'Invalid Date'`, where Day.js gives an object that prints `Invalid Date`. That includes `null`, and
  `undefined` (now, in Day.js), also in the comparisons.
- **A text that does not match its format**, or has something behind it: `'Invalid format ! … !'`. (Without `strict`, many
  [predefined formats](FORMATTING-GUIDE.md#predefined-formats) also take two digits for `YYYY`: `'24-08-23'`, and `HH:mm` alone takes seconds, which
  are kept.)
- **A text that says two different things**: `'2024-08-23 1'` for `YYYY-MM-DD E` (5 is Friday), `'14:30 AM'` for `HH:mm A`; and `'2:30'` for `h:mm`,
  which is in the night for Day.js. `'Invalid Date'`.
- **A format that names no date**: `'Unsupported Format!'`, as for `YYYY-[W]WW` (write `GGGG-[W]WW`). All others work, also with quarters, weeks and
  days of the year, which `customParseFormat` does not know: see [With a format](API-REFERENCE.md#with-a-format).
- **Units in the singular or short**: `'day'` and `'d'` are `'days'`.
- **`diff()` without a unit** (it is `'milliseconds'`), and `null` as the unit of `isSame()` or `isBetween()`.
- **Amounts that are no number**: `add('1', 'days')`.
- **Years outside of 1700 to 2199, with a [predefined format](FORMATTING-GUIDE.md#predefined-formats)**: `9999-12-31` as "no end" is only read
  without one.
- **A template without a token**: `format('[Closed]')` throws `'template is not right'`.

```javascript
const dayjs = require('dayjs');

dayjs('no date').isValid();                     // false
dayjs('no date').format('YYYY-MM-DD');          // 'Invalid Date'
kk_date.isValid('no date', 'YYYY-MM-DD', true); // false
new kk_date('no date');                         // throws 'Invalid Date'

// was: const date = dayjs(text, 'DD.MM.YYYY', true); return date.isValid() ? date : null;
function readDate(text) {
	return kk_date.isValid(text, 'DD.MM.YYYY', true) ? new kk_date(text, 'DD.MM.YYYY') : null;
}
readDate('31.02.2026'); // null
readDate('29.12.2026')?.format('YYYY-MM-DD'); // '2026-12-29'

// was: dayjs('03/08/2024 10:30', 'DD/MM/YYYY HH:mm')
new kk_date('03/08/2024 10:30', 'DD/MM/YYYY HH:mm').format('D MMMM'); // '3 August'
new kk_date('03/08/2024 10:30').format('D MMMM');                     // '8 March' (do not leave the format out)
```

## What to Write Instead

`kk_date` is the immutable class here. `date`, `other`, `start` and `end` are dates, `text` is `'2024-08-23 10:30'`, `ms` and
`seconds` are numbers.

| Day.js | kk-date |
|--------|---------|
| `dayjs()` | `new kk_date()` |
| `dayjs(text)` | `new kk_date(text)` |
| `dayjs('23.08.2024', 'DD.MM.YYYY')` | `new kk_date('23.08.2024', 'DD.MM.YYYY')` |
| `dayjs('23.08.2024', 'DD.MM.YYYY', true)` | `new kk_date('23.08.2024', 'DD.MM.YYYY', { strict: true })` |
| `dayjs('23.08.2024', 'DD.MM.YYYY', true).isValid()` | `kk_date.isValid('23.08.2024', 'DD.MM.YYYY', true)` |
| `dayjs(ms)` | `new kk_date(new Date(ms))` |
| `dayjs.unix(seconds)` | `new kk_date(new Date(seconds * 1000))` |
| `date.add(1, 'day')` | `date.add(1, 'days')` |
| `date.subtract(1, 'month')` | `date.add(-1, 'months')` |
| `date.startOf('day')` | `date.startOf('days')` |
| `date.endOf('month')` | `date.endOf('months')` |
| `date.startOf('isoWeek')` | `date.config({ weekStartDay: 1 }).startOf('weeks')` |
| `date.set('hour', 9).set('minute', 30)` | `date.set('hours', 9).set('minutes', 30)` |
| `date.year(2025)` | `date.set('years', 2025)` |
| `date.month(0)` | `date.set('months', 0)` |
| `date.quarter(2)` | `date.set('quarters', 2)` |
| `date.date(15)` | `date.set('days', 15)` |
| `date.day(1)` | `date.add(1 - Number(date.format('d')), 'days')` |
| `date.isoWeekday(1)` | `date.add(1 - Number(date.format('E')), 'days')` |
| `date.year()` | `date.get('years')` |
| `date.month()` | `date.get('months')` |
| `date.quarter()` | `date.get('quarters')` |
| `date.date()` | `date.get('days')` |
| `date.day()` | `Number(date.format('d'))` |
| `date.isoWeekday()` | `Number(date.format('E'))` |
| `date.isoWeek()` | `Number(date.format('W'))` |
| `date.dayOfYear()` | `Number(date.format('DDD'))` |
| `date.hour()` | `date.get('hours')` |
| `date.daysInMonth()` | `date.endOf('months').get('days')` |
| `date.isLeapYear()` | `date.endOf('years').format('DDD') === '366'` |
| `date.isToday()` | `date.isSame(new kk_date(), 'days')` |
| `date.diff(other)` | `-date.diff(other, 'milliseconds')` |
| `date.diff(other, 'day')` | `-date.diff(other, 'days')` |
| `date.diff(other, 'hour', true)` | `-date.diff(other, 'hours', true)` |
| `date.isBefore(other)` | `date.isBefore(other)` |
| `date.isSame(other, 'month')` | `date.isSame(other, 'months')` |
| `date.isBefore(other, 'day')` | `date.endOf('days').isBefore(other)` |
| `date.isAfter(other, 'day')` | `date.startOf('days').isAfter(other)` |
| `date.isSameOrBefore(other, 'day')` | `date.startOf('days').isSameOrBefore(other)` |
| `date.isSameOrAfter(other, 'day')` | `date.endOf('days').isSameOrAfter(other)` |
| `date.isBetween(start, end)` | `date.isAfter(start) && date.isBefore(end)` |
| `date.isBetween(start, end, null, '[)')` | `date.isSameOrAfter(start) && date.isBefore(end)` |
| `date.isBetween(start, end, null, '[]')` | `date.isBetween(start, end)` |
| `dayjs.max(date, other)` | `date.isBefore(other) ? other : date` |
| `date.format('YYYY-MM-DD HH:mm')` | `date.format('YYYY-MM-DD HH:mm')` |
| `date.format()` | `date.format()` |
| `date.valueOf()` | `date.valueOf()` |
| `date.unix()` | `date.format('X')` |
| `date.toDate()` | `date.getDate()` |
| `date.toISOString()` | `date.toISOString()` |
| `JSON.stringify(date)` | `JSON.stringify(date)` |
| `dayjs.duration(90, 'minutes').asHours()` | `kk_date.duration(90, 'minutes').asHours()` |
| `dayjs.duration(5400000).asHours()` | `kk_date.duration(5400000, 'milliseconds').asHours()` |
| `dayjs.duration(90, 'minutes').minutes()` | `kk_date.duration(90, 'minutes').minutes` |
| `dayjs.isDayjs(date)` | `date instanceof kk_date` |

Months count from 0 in both.

## Plugins You No Longer Need

These are built in: `utc`, `timezone`, `isBetween`, `isSameOrBefore`, `isSameOrAfter`, `isoWeek`, `weekOfYear`, `weekYear`,
`dayOfYear`, `quarterOfYear`, `relativeTime` (`fromNow()`), `advancedFormat`, `customParseFormat`, and what is most used of `duration`. No language
has to be loaded either (`require('dayjs/locale/tr')`).

With `badMutable`, take `kk_date` instead of the immutable class.

## Timezones

```js
// Day.js
const dayjs = require('dayjs');
dayjs.extend(require('dayjs/plugin/utc'));
dayjs.extend(require('dayjs/plugin/timezone'));
dayjs.tz('2024-03-09 12:00', 'America/New_York');

// kk-date
const { immutable: kk_date } = require('kk-date');
new kk_date('2024-03-09 12:00', { timezone: 'America/New_York' });
```

`zone` is `'America/New_York'`.

| Day.js | kk-date |
|--------|---------|
| `dayjs.tz(text, zone)` | `new kk_date(text, { timezone: zone })` |
| `dayjs.tz('23.08.2024', 'DD.MM.YYYY', zone)` | `new kk_date('23.08.2024', 'DD.MM.YYYY', { timezone: zone })` |
| `dayjs.utc()` | `new kk_date().tz('UTC')` |
| `dayjs.utc(text)` | `new kk_date(text, { timezone: 'UTC' })` |
| `date.tz(zone)` | `date.tz(zone)` |
| `date.tz(zone).format('YYYY-MM-DD HH:mm Z')` | `date.tz(zone).format('YYYY-MM-DD HH:mm Z')` |
| `date.utc()` | `date.tz('UTC')` |
| `date.utc().local()` | `date.tz('UTC').tz(kk_date.getUserTimezone())` |
| `date.utcOffset(180)` | `date.tz('+03:00')` |
| `date.tz(zone, true)` | `new kk_date(date.format('YYYY-MM-DD HH:mm:ss.SSS'), { timezone: zone })` |
| `date.utcOffset()` | `date.getTimezoneInfo().offset / 60000` |
| `dayjs.tz.guess()` | `kk_date.getUserTimezone()` |

**After a clock change, objects with a timezone are wrong in Day.js.** What `dayjs.tz()` and `.tz()` return keeps its offset
in `add()` and `set()`, so results on the other side of a clock change are an hour off: a day later as well as half a year
later. (Dates in the timezone of the machine, `dayjs()`, are not affected. Only when `add()` or `set()` leads to a time that occurs twice,
`dayjs()` takes the first one, and kk-date the one with the offset the date had before.) On the day the clocks of the machine change, `tz()` and
`utcOffset(n)` themselves can be an hour off, for some hours. In New York the clocks went forward on 10 March
2024:

```javascript
const dayjs = require('dayjs');
dayjs.extend(require('dayjs/plugin/utc'));
dayjs.extend(require('dayjs/plugin/timezone'));

const noon = '2024-03-09T17:00:00Z'; // 12:00 in New York
const old = dayjs(noon).tz('America/New_York').add(1, 'day');
old.format('YYYY-MM-DD HH:mm Z');  // '2024-03-10 12:00 -05:00'
old.toISOString();                 // '2024-03-10T17:00:00.000Z'

const date = new kk_date(noon).tz('America/New_York').add(1, 'days');
date.format('YYYY-MM-DD HH:mm Z'); // '2024-03-10 12:00 -04:00'
date.toISOString();                // '2024-03-10T16:00:00.000Z'
```

If your application has stored instants that were calculated like this, they are an hour off, and stay so after the change of
the library. A test that compares both libraries shows such differences: check them with `Temporal`, Luxon or a calendar, not
with Day.js.

A time that occurs twice is the first one in kk-date, and the option `disambiguation` changes that. In Day.js it depends on the
day on which the program runs: the time below is the first one in summer and the second one in winter, because Day.js starts
with the offset that New York has now.

```javascript
const twice = '2024-11-03 01:30';
new kk_date(twice, { timezone: 'America/New_York' }).format('HH:mm Z');                          // '01:30 -04:00'
new kk_date(twice, { timezone: 'America/New_York', disambiguation: 'later' }).format('HH:mm Z'); // '01:30 -05:00'
```

## Formats and Languages

All [tokens](FORMATTING-GUIDE.md#tokens) are built in. Without the plugin `advancedFormat`, Day.js prints `Q`, `w` or `W` as they are, and some
tokens it never knows (`E`, `DDD`): put text in brackets. For the `date` from above, with the plugins for formats and weeks:

| Language | Template | Day.js | kk-date | Write instead |
|----------|----------|--------|---------|---------------|
| `en` | `E YYYY` | E 2026 | 2 2026 | `[E] YYYY` |
| `de` | `w` | 53 | 1 | `W` |
| `de` | `Do MMMM` | 29. Dezember | 29th Dezember | `D. MMMM` |
| `en` | `L` | 12/29/2026 | template is not right | `MM/DD/YYYY` |
| `en` | `LL` | December 29, 2026 | template is not right | `MMMM D, YYYY` |
| `en` | `LT` | 10:30 AM | template is not right | `h:mm A` |

- **Week numbers**: `w`, `gggg` and `date.week()` count from the week with 1 January in kk-date. In languages with ISO weeks
  (most of Europe), Day.js counts from the one with 4 January: write `W` and `GGGG`.
- **Ordinals (`Do`) and `A` are English in every language.**
- **Names come from `Intl`** and can differ from the lists of Day.js, above all short ones: `Pzt` instead of `Pts` for Monday
  in Turkish. In German, `MMM` is the same behind a day (`3. Okt. 2024`), and has no period alone (`Okt 2024` instead of `Okt. 2024`). A period
  in the template behind it is not printed twice: `D. MMM. YYYY` is `3. Okt.. 2024` in Day.js.
- **`L`, `LL`, `LT` and the like do not exist.** In the language of the user, take `toLocaleDateString()`,
  `toLocaleTimeString()` and `toLocaleString()` with the options of `Intl`. They have no leading zeros where the language has
  none.
- `date.config({ locale: 'tr' })` sets the language of one date, as `date.locale('tr')` does. When a text is read, names are
  known in every language: `dayjs(text, format, 'tr')` is `new kk_date(text, format)`. Those that only Day.js writes (`'Cts 17 Ağu 2024'`) are read
  in the global language, in the 80 most common languages.
- **The codes of languages are those of `Intl` (BCP 47).** Some have another meaning: `sr` of Day.js is `sr-Latn` (in Latin letters), `uz` is
  `uz-Cyrl`, `ku` is `ckb`, and `me` is `sr-Latn-ME`. A language the engine does not know is displayed in the global one, without an error.

```javascript
const date = new kk_date('2026-01-04 14:30');
date.toLocaleDateString('en-US');                         // '1/4/2026'
date.toLocaleDateString('de-DE', { dateStyle: 'long' });  // '4. Januar 2026'
date.toLocaleTimeString('de-DE', { timeStyle: 'short' }); // '14:30'
```

## What Has No Counterpart

- `from()`, `to()`, `toNow()`, `calendar()` and `duration().humanize()` or `.format()`; `fromNow()` exists.
- Durations that are calculated with (`add()`, `subtract()`), and `duration('PT1H')`. A [duration](API-REFERENCE.md#durations) is a whole number of
  one unit, split into parts. `a > b` and `a - b` work.
- Setting a week, a weekday or a day of the year: `week(n)`, `isoWeek(n)`, `weekday(n)`, `dayOfYear(n)`. A text can say it (`'2024-W34-1'` is the
  Monday of week 34), and `new kk_date('2024-01-01').add(n - 1, 'days')` is day `n` of a year.
- Plugins of your own (`dayjs.extend()`), `updateLocale`, `localeData` and changed `thresholds`.
- `toObject()`, `toArray()`, `objectSupport`, `arraySupport`, `isoWeeksInYear()`, eras and `buddhistEra`.
- Reading a text with a list of formats: ask `kk_date.isValid(text, format, true)` for each of them.
- `dayjs.tz.setDefault()` without an argument: a global timezone cannot be taken back. Give the option `timezone`, or set another one.
- Asking for the global language (`dayjs.locale()`) or the start of the week: keep them where you set them. There is `kk_date.getTimezone()`.

## One File at a Time

Both libraries can live next to each other, and each takes the objects of the other, with the same instant:

```javascript
const dayjs = require('dayjs');

const old = dayjs('2026-12-29T10:30:00Z');
new kk_date(old).toISOString();                             // '2026-12-29T10:30:00.000Z'
new kk_date('2026-12-24').isBefore(old);                    // true
dayjs(new kk_date('2026-12-29T10:30:00Z')).toISOString();   // '2026-12-29T10:30:00.000Z'
```

The timezone and the language of the object are not taken over: give them again with `tz()` and `config({ locale: old.locale() })`. While both are
there, a test can compare them with dates of your own:

```javascript
const dayjs = require('dayjs');

const before = (text) => dayjs(text).add(1, 'month').endOf('month').format('DD.MM.YYYY');
const after = (text) => new kk_date(text).add(1, 'months').endOf('months').format('DD.MM.YYYY');

const dates = ['2024-01-31', '2024-02-29', '2025-12-31', '2026-03-29', '2026-10-25'];
dates.filter((text) => before(text) !== after(text)); // []
```

Run such a test in more than one timezone (`TZ=America/New_York npm test`).

## Checklist

- [ ] `kk_date` is `require('kk-date').immutable` in every file, or no code relies on an object that stays as it was.
- [ ] `locale` and `weekStartDay` are set where the application starts, and `timezone` is a decision.
- [ ] Every `diff()` has a unit and the right sign.
- [ ] `isBefore()`, `isAfter()`, `isSameOrBefore()` and `isSameOrAfter()` have no unit any more.
- [ ] Every `isBetween()` may include its ends and has the earlier one first, or is written with `isAfter()` and
  `isBefore()`.
- [ ] Small and negative numbers are given as a `Date`.
- [ ] Every format of the constructor [names a date](API-REFERENCE.md#with-a-format), and none was left out.
- [ ] Units are in the plural, `subtract()` is `add()` with a minus, and `'days'` is meant as the day of the month.
- [ ] Code that asked `isValid()` asks `kk_date.isValid()`, or catches the error.
- [ ] Templates have no `L`, `LT`, `w` or `Do` that prints something else, no `h` without `A`, and text in them is in
  brackets.
- [ ] Nothing prints `${date}`.
- [ ] Tests run in two timezones, with days on which the clocks change, and differences there were looked at one by one.
- [ ] `dayjs`, its plugins and its language files are gone.
