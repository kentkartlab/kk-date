# Migrating from Moment.js to kk-date

Most calls have the same name, and `format()` takes the same tokens but for a [few](#formats-and-languages). What needs care are the calls that run
in both libraries and give another result: they are [listed below](#same-call-other-result), and should be searched for first.

- [Before You Start](#before-you-start)
- [Same Call, Other Result](#same-call-other-result)
- [What Throws](#what-throws)
- [What to Write Instead](#what-to-write-instead)
- [Timezones](#timezones)
- [Formats and Languages](#formats-and-languages)
- [What Has No Counterpart](#what-has-no-counterpart)
- [One File at a Time](#one-file-at-a-time)
- [Checklist](#checklist)

This guide compares kk-date 6.0 with Moment.js 2.31 and Moment Timezone 0.6. Its examples and tables are run with all of them
by the [tests](TESTING-GUIDE.md) of kk-date.

## Before You Start

Moment.js is a finished project: it still works, but its authors
[advise against it](https://momentjs.com/docs/#/-project-status/) for new code. kk-date is close to it, much
[faster](PERFORMANCE.md), and has timezones without `moment-timezone` and its data. It may not be for you if you

- support Node.js before 22, or Internet Explorer;
- need the smallest download in a browser: with all languages for reading, kk-date is larger than Moment.js (see the
  [sizes](../README.md#benchmarks));
- use something that [has no counterpart](#what-has-no-counterpart).

```bash
npm install kk-date
```

Set the defaults once, where your application starts:

```js
const kk_date = require('kk-date'); // or: import kk_date from 'kk-date';

kk_date.config({
	timezone: 'Europe/Istanbul', // was: moment.tz.setDefault('Europe/Istanbul')
	locale: 'tr',                // was: moment.locale('tr')
	weekStartDay: 1,             // Monday. In Moment.js, the language decides
	strict: true,                // 25:30 is no time, as in Moment.js
});
```

`strict` also makes every format strict, like `true` as the last argument of `moment()`: `'9:30'` does not match `HH:mm`
then. If your application relies on that being read, leave it out and give `{ strict: true }` where it matters.

This finds the calls to look at. The first line is for those that can change their result without an error:

```bash
grep -rnE "\.(diff|isSame|isBefore|isAfter|isBetween|isSameOrBefore|isSameOrAfter|get|set|format|fromNow|toISOString|toDate|toString|days|weeks|tz|as(Months|Quarters|Years))\(" src
grep -rnE "\.(add|subtract|startOf|endOf|isValid|unix|years?|months?|date|day|hours?|minutes?|seconds?|milliseconds?|week|weekday|isoWeeks?|isoWeekday|quarters?|dayOfYear|locale|localeData|utc|utcOffset|local)\(" src
grep -rnE "\.(daysInMonth|weekYear|isoWeekYear|weeksInYear|isoWeeksInYear|isLeapYear|isLocal|isUTC|isUtc|parseZone|zoneAbbr|zoneName|calendar|toNow|toArray|toObject|humanize)\(" src
grep -rnE "['\"][^'\"]*(yyyy|\byy\b|\b[yY]\b)" src # the year in Moment.js, letters in kk-date
grep -rnE "moment(\.\w+)*\(" src
```

(`from()` and `to()` are not in them, because of `Array.from()`. Calling them throws.)

With TypeScript, the compiler finds many of them: units in the singular, methods that do not exist, a unit for `isBefore()`,
and a `diff()` without one. It does not find a `diff()` with the wrong sign, `get('days')`, numbers of seconds or a format
that names no date.

## Same Call, Other Result

None of these gives an error. `date` is Tuesday, 29 December 2026, 10:30:45.250 in Istanbul, and `other` is five days
earlier.

| Call | Moment.js | kk-date | Write instead |
|------|-----------|---------|---------------|
| `date.diff(other, 'days')` | `5` | `-5` | `-date.diff(other, 'days')` |
| `date.isBefore('2026-12-29 17:00', 'days')` | `false` | `true` | `date.clone().endOf('days').isBefore('2026-12-29 17:00')` |
| `date.isAfter('2026-12-29', 'days')` | `false` | `true` | `date.clone().startOf('days').isAfter('2026-12-29')` |
| `date.isSameOrBefore('2026-12-29', 'days')` | `true` | `false` | `date.clone().startOf('days').isSameOrBefore('2026-12-29')` |
| `date.isSameOrAfter('2026-12-29 17:00', 'days')` | `true` | `false` | `date.clone().endOf('days').isSameOrAfter('2026-12-29 17:00')` |
| `other.isBetween(other, date)` | `false` | `true` | `other.isAfter(other) && other.isBefore(date)` |
| `date.isBetween(other, date, 'days', '[)')` | `false` | `true` | `date.isBetween(other, date, 'days') && !date.isBetween(date, date, 'days')` |
| `date.get('days')` | `2` | `29` | `Number(date.format('d'))` |
| `date.clone().set('days', 1).format('D MMM')` | `'28 Dec'` | `'1 Dec'` | `date.clone().add(1 - Number(date.format('d')), 'days').format('D MMM')` |
| `date.format('h:mm')` | `'10:30'` | `'10:30 AM'` | `date.format('h:mm').slice(0, -3)` |
| `date.format('X')` | `'1798529445'` | `1798529445` | `String(date.format('X'))` |
| `date.format('LT YYYY')` | `'10:30 AM 2026'` | `'LT 2026'` | `date.format('h:mm A YYYY')` |
| `date.toISOString(true)` | `'2026-12-29T10:30:45.250+03:00'` | `'2026-12-29T07:30:45.250Z'` | `date.format('YYYY-MM-DDTHH:mm:ss.SSSZ')` |
| `date.clone().tz('Asia/Tokyo', true).format('HH:mm Z')` | `'10:30 +09:00'` | `'16:30 +09:00'` | `new kk_date(date.format('YYYY-MM-DD HH:mm:ss.SSS'), { timezone: 'Asia/Tokyo' }).format('HH:mm Z')` |

In words:

- **`diff()` has the other sign.** Moment.js asks how far the argument lies behind, kk-date how far it lies ahead. Put a minus in front of it. When
  both dates have the same timezone, `other.diff(date, 'days')` says the same, but for decimals of months, quarters and years. (For equal dates the
  minus gives `-0`, which `toBe(0)` of Jest does not take for `0`.)
- **Of the comparisons, only `isSame()` and `isBetween()` take a unit.** The others compare instants, and ignore a second argument.
  `isBetween()` includes both ends, and ignores a fourth argument.
- **`'days'` in `get()` and `set()` is the day of the month**, not the weekday.

What an input is can differ as well. This is `moment(input)` and `new kk_date(input)`:

| Input | Moment.js | kk-date |
|-------|-----------|---------|
| `1681210800` | 1970-01-20 | 2023-04-11 |
| `'2026-12-29 25:30'` | Invalid date | 2026-12-30 |
| `'2026-13-01'` | Invalid date | 2026-01-13 |
| `'4.1.2026'` | 2026-04-01 | 2026-01-04 |
| `'4/1/2026'` | 2026-04-01 | 2026-04-01 |

- **A number of up to ten digits is seconds** (the years 1653 to 2286); a longer one is milliseconds. Where milliseconds
  can be close to 1970, give a `Date`: `new kk_date(new Date(ms))`, `new kk_date(new Date(seconds * 1000))`.
- **The hours 24 to 29 are those of the next day** (`'2026-12-29 25:30'`), unless `strict` is on. A month above 12 is taken for the day, with `strict`
  as well.
- **Without a format, dates with dots, dashes or spaces are day first.** Moment.js hands them to `Date`, which reads the
  month first. Dates with slashes are month first in both.
- **A day without a year** (`'29 Dec'`) is in the current one, and in Moment.js in 2001.
- **More texts are dates**: `'14:30'` is a time of today, `'29 Aralık 2026'` is Turkish. Where only one form is right, give a
  format.

With the same format, a few texts are another date, all of them without a complete one or with a part too many:

- `'5'` for `E` is a day of this week, and in Moment.js of the first week of the year;
- `'2024'` for `gggg` is the start of its first week, and there that of the week with the number of the present one;
- `'10:30 +14:00'` for `HH:mm Z` is today at that offset, and there today in UTC;
- `'September 2024 3'` for `MMMM YYYY Q` is September, and there the first month of the quarter.

And some things that do not fit into a table:

- **The week starts on Sunday in every language**, unless `weekStartDay` says otherwise.
- **Parts of a duration include weeks**: ten days are `weeks: 1` and `days: 3`. `d.days()` is `d.weeks * 7 + d.days`.
- **A month in a duration has 31 days**, where Moment.js counts 30: `duration(1, 'months').asDays()`. (`add()` with it is a month of the calendar in
  both.)
- **`new kk_date(date)` has the global timezone**, not that of `date`. `clone()` keeps it.
- **`getDate()` is the `Date` of the instance itself**, `toDate()` a copy. Do not change it, or take `kk_date.immutable`.
- **`toString()`, and with it `${date}`, shows the timezone of the system.** Use `format()`.
- **`fromNow()` uses the words of `Intl`** ("1 hour ago" instead of "an hour ago", "yesterday" instead of "a day ago"), and
  ignores its argument.
- **Whole months, quarters and years from the last day of a month** can be one more: from 30 April 12:00 to 31 August 11:00 it is 4 months, and 3 in
  Moment.js, which counts back from the 31st. `add(4, 'months')` leads to 30 August 12:00 in both.
- **Decimal differences of months, quarters and years** can differ behind the point: `-date.diff(other, 'months', true)` is
  exact in one timezone, unless that is less than the whole number.

What does not change: `add()`, `startOf()` and the like **change the object** in both.
[`kk_date.immutable`](API-REFERENCE.md#kk_dateimmutable) is the same class, with methods that return a new one. Then
`date.add(1, 'days')` alone does nothing: a loop that counts with it never ends.

## What Throws

These are easier, because the first run shows them.

- **What is no date**: `'Invalid Date'`, where Moment.js gives an object whose `isValid()` is `false`. That includes `null`,
  `undefined` (now, in Moment.js), and arrays and objects of fields. A text that does not match its format throws
  `'Invalid format ! … !'`, also where Moment.js skips what is different: another separator, a zero that is missing in a date, a time behind it.
  (Without `strict`, many [predefined formats](FORMATTING-GUIDE.md#predefined-formats) also take two digits for `YYYY`, as in Moment.js, and `HH:mm`
  alone takes seconds, which are kept. Other formats, such as `YYYY/MM/DD`, do not.)
- **Numbers that could be those of an order**: `'2026-363'`, `'2026363'` and `'202612'` have to be read with a format. (A day of the year also counts
  with a time behind it: `'2026-363T00:00'`.)
- **A text that says two different things**, where Moment.js takes one of them: `'2024-08-23 1'` for `YYYY-MM-DD E` (5 is Friday), `'14:30 AM'` for
  `HH:mm A`; and `'2:30'` for `h:mm`, which is in the night for Moment.js. `'Invalid Date'`.
- **A format that names no date**: `'Unsupported Format!'`. Most likely is `YYYY-[W]WW`, for `GGGG-[W]WW`. All others are read: see
  [With a format](API-REFERENCE.md#with-a-format). The few that are another date are [above](#same-call-other-result).
- **Units in the singular or short**: `'day'` and `'d'` are `'days'`.
- **Amounts that are no number**: `add('1', 'days')`, `add({ days: 1 })`, `set({ hour: 9 })`.
- **`diff()` without a unit** (it is `'milliseconds'`), and `null` as the unit of `isSame()` or `isBetween()`.
- **Years outside of 1700 to 2199, with a [predefined format](FORMATTING-GUIDE.md#predefined-formats)**: `9999-12-31` as "no end" is only read
  without one.
- **A template without a token**: `format('[Closed]')` and `format('')` throw `'template is not right'`.

```javascript
const moment = require('moment');

moment('no date', 'YYYY-MM-DD').isValid();        // false
kk_date.isValid('no date', 'YYYY-MM-DD', true);   // false
new kk_date('no date');                           // throws 'Invalid Date'

// was: const date = moment(text, 'DD.MM.YYYY', true); return date.isValid() ? date : null;
function readDate(text) {
	return kk_date.isValid(text, 'DD.MM.YYYY', true) ? new kk_date(text, 'DD.MM.YYYY') : null;
}
readDate('31.02.2026'); // null
readDate('29.12.2026')?.format('YYYY-MM-DD'); // '2026-12-29'

// was: moment('03/08/2024 10:30', 'DD/MM/YYYY HH:mm')
new kk_date('03/08/2024 10:30', 'DD/MM/YYYY HH:mm').format('D MMMM'); // '3 August'
new kk_date('03/08/2024 10:30').format('D MMMM');                     // '8 March' (do not leave the format out)
```

## What to Write Instead

`date`, `other`, `start` and `end` are dates, `text` is `'2024-08-23 10:30'`, `ms` and `seconds` are numbers.

| Moment.js | kk-date |
|-----------|---------|
| `moment()` | `new kk_date()` |
| `moment(text)` | `new kk_date(text)` |
| `moment('23.08.2024', 'DD.MM.YYYY')` | `new kk_date('23.08.2024', 'DD.MM.YYYY')` |
| `moment('23.08.2024', 'DD.MM.YYYY', true)` | `new kk_date('23.08.2024', 'DD.MM.YYYY', { strict: true })` |
| `moment('23.08.2024', 'DD.MM.YYYY', true).isValid()` | `kk_date.isValid('23.08.2024', 'DD.MM.YYYY', true)` |
| `moment(ms)` | `new kk_date(new Date(ms))` |
| `moment.unix(seconds)` | `new kk_date(new Date(seconds * 1000))` |
| `moment([year, month, day])` | `` new kk_date(`${year}-${month + 1}-${day}`) `` |
| `moment(date)` | `date.clone()` |
| `date.add(1, 'day')` | `date.add(1, 'days')` |
| `date.subtract(1, 'month')` | `date.add(-1, 'months')` |
| `date.add({ months: 1, days: 2 })` | `date.add(1, 'months').add(2, 'days')` |
| `date.startOf('day')` | `date.startOf('days')` |
| `date.endOf('month')` | `date.endOf('months')` |
| `date.startOf('isoWeek')` | `date.config({ weekStartDay: 1 }).startOf('weeks')` |
| `date.year(2025)` | `date.set('years', 2025)` |
| `date.month(0)` | `date.set('months', 0)` |
| `date.date(15)` | `date.set('days', 15)` |
| `date.day(1)` | `date.add(1 - Number(date.format('d')), 'days')` |
| `date.isoWeekday(1)` | `date.add(1 - Number(date.format('E')), 'days')` |
| `date.set({ hour: 9, minute: 30 })` | `date.set('hours', 9).set('minutes', 30)` |
| `date.year()` | `date.get('years')` |
| `date.month()` | `date.get('months')` |
| `date.quarter()` | `date.get('quarters')` |
| `date.date()` | `date.get('days')` |
| `date.day()` | `Number(date.format('d'))` |
| `date.isoWeekday()` | `Number(date.format('E'))` |
| `date.isoWeek()` | `Number(date.format('W'))` |
| `date.isoWeekYear()` | `Number(date.format('GGGG'))` |
| `date.dayOfYear()` | `Number(date.format('DDD'))` |
| `date.hour()` | `date.get('hours')` |
| `date.daysInMonth()` | `date.clone().endOf('months').get('days')` |
| `date.isLeapYear()` | `date.clone().endOf('years').format('DDD') === '366'` |
| `date.diff(other)` | `-date.diff(other, 'milliseconds')` |
| `date.diff(other, 'days')` | `-date.diff(other, 'days')` |
| `date.diff(other, 'hours', true)` | `-date.diff(other, 'hours', true)` |
| `date.isBefore(other)` | `date.isBefore(other)` |
| `date.isSame(other, 'month')` | `date.isSame(other, 'months')` |
| `date.isBefore(other, 'day')` | `date.clone().endOf('days').isBefore(other)` |
| `date.isAfter(other, 'day')` | `date.clone().startOf('days').isAfter(other)` |
| `date.isSameOrBefore(other, 'day')` | `date.clone().startOf('days').isSameOrBefore(other)` |
| `date.isSameOrAfter(other, 'day')` | `date.clone().endOf('days').isSameOrAfter(other)` |
| `date.isBetween(start, end)` | `date.isAfter(start) && date.isBefore(end)` |
| `date.isBetween(start, end, null, '[)')` | `date.isSameOrAfter(start) && date.isBefore(end)` |
| `date.isBetween(start, end, null, '[]')` | `date.isBetween(start, end)` |
| `moment.max(date, other)` | `date.isBefore(other) ? other : date` |
| `date.format('YYYY-MM-DD HH:mm')` | `date.format('YYYY-MM-DD HH:mm')` |
| `date.valueOf()` | `date.valueOf()` |
| `date.unix()` | `date.format('X')` |
| `date.toDate()` | `new Date(date.getTime())` |
| `date.toISOString()` | `date.toISOString()` |
| `JSON.stringify(date)` | `JSON.stringify(date)` |
| `moment.duration(90, 'minutes').asHours()` | `kk_date.duration(90, 'minutes').asHours()` |
| `moment.duration(5400000).asHours()` | `kk_date.duration(5400000, 'milliseconds').asHours()` |
| `moment.duration(90, 'minutes').minutes()` | `kk_date.duration(90, 'minutes').minutes` |
| `moment.isMoment(date)` | `date instanceof kk_date` |

Several units at once are added from the largest to the smallest, whatever their order in the object: write the chain that
way. Months count from 0 in both.

## Timezones

Without a plugin and without data to load: kk-date asks the engine. `zone` is `'America/New_York'`. So a new rule of a country comes with an
update of Node.js or the browser, not with one of `moment-timezone` (see [Timezone Data](TIMEZONE-GUIDE.md#timezone-data)).

| Moment.js | kk-date |
|-----------|---------|
| `moment.tz(text, zone)` | `new kk_date(text, { timezone: zone })` |
| `moment.tz('23.08.2024', 'DD.MM.YYYY', zone)` | `new kk_date('23.08.2024', 'DD.MM.YYYY', { timezone: zone })` |
| `moment.tz(zone)` | `new kk_date().tz(zone)` |
| `moment.utc(text)` | `new kk_date(text, { timezone: 'UTC' })` |
| `date.tz(zone)` | `date.tz(zone)` |
| `date.tz(zone).format('YYYY-MM-DD HH:mm Z')` | `date.tz(zone).format('YYYY-MM-DD HH:mm Z')` |
| `date.utc()` | `date.tz('UTC')` |
| `date.local()` | `date.tz(kk_date.getUserTimezone())` |
| `date.utcOffset(120)` | `date.tz('+02:00')` |
| `date.tz(zone, true)` | `new kk_date(date.format('YYYY-MM-DD HH:mm:ss.SSS'), { timezone: zone })` |
| `date.utcOffset()` | `date.getTimezoneInfo().offset / 60000` |
| `date.tz(zone).isDST()` | `date.tz(zone).isDST()` |

Where many offsets are asked for, take `kk_date.getTimezoneOffset(zone, date) / 60000`: it is many times as fast, as `getTimezoneInfo()` finds out the
names as well.

The timezone of the user, `moment.tz.guess()`, is `kk_date.getUserTimezone()`. A text without a timezone is read in the
global one, a text with an offset is an instant, in both. `format()` without a template is the same, but for UTC: Moment.js
writes `Z`, kk-date `+00:00`.

When the clocks change, the two agree with these exceptions. More is in the
[Timezone Guide](TIMEZONE-GUIDE.md#times-that-occur-twice-or-never).

- **`add()` and `set()` that lead to a time which is skipped** go forward in kk-date, to a time that exists. `moment.tz()`
  shows the skipped time:

```javascript
const moment = require('moment-timezone');

const zone = 'America/New_York'; // on 10 March 2024, 02:00 was followed by 03:00
moment.tz('2024-03-09 02:30', zone).add(1, 'day').format('HH:mm Z');                       // '02:30 -04:00'
new kk_date('2024-03-09 02:30', { timezone: zone }).add(1, 'days').format('HH:mm Z');      // '03:30 -04:00'

const noon = '2024-09-08T15:00:00Z'; // the day on which Santiago had no midnight
moment.tz(noon, 'America/Santiago').startOf('day').format('YYYY-MM-DD HH:mm');              // '2024-09-08 00:00'
new kk_date(noon).tz('America/Santiago').startOf('days').format('YYYY-MM-DD HH:mm');        // '2024-09-08 01:00'
```

  From such a day on, `add(1, 'days')` stays at 01:00, where `moment.tz()` goes back to 00:00. A loop over days with `isSameOrBefore()` can lose
  its last one; how to avoid it is in [Advanced Usage](ADVANCED-USAGE.md#dates-without-a-time-ages-passes-loops).

- **`add()` and `set()` that lead to a time which occurs twice**: `moment()`, in the timezone of the computer, takes the first one, like `Date`.
  kk-date keeps the offset the date had before, like `moment.tz()`: a day before 01:30 on 4 November 2024 in New York is 01:30 in standard time.
- **`startOf('day')` and `endOf('day')` where the clocks go back at midnight**: for `moment.tz()`, the day is over an hour too early (Egypt, Lebanon,
  Chile), or begins an hour too late, at the second midnight (Cuba, the Azores). `moment()`, in the timezone of the computer, does it like kk-date.

```javascript
const moment = require('moment-timezone');

const longDay = '2024-04-06T15:00:00Z'; // in Santiago, 24:00 was 23:00 again
moment.tz(longDay, 'America/Santiago').endOf('day').format('HH:mm:ss Z');       // '23:59:59 -03:00'
new kk_date(longDay).tz('America/Santiago').endOf('days').format('HH:mm:ss Z'); // '23:59:59 -04:00'
```

- **`tz(zone, true)` to a time that occurs twice** in the other timezone: what replaces it takes the first one, and the second one with
  `disambiguation: 'later'`.
- **`isDST()` after a country has kept its summer time** (Istanbul in December 2016) is `true` until the end of the year in
  Moment.js, and `false` in kk-date. In New York in January 1974, when summer time began in
  winter, it is the other way round.

## Formats and Languages

The [tokens](FORMATTING-GUIDE.md#tokens) are those of Moment.js, and `[text in brackets]` works as before. These print
something else, for the `date` from above:

| Language | Template | Moment.js | kk-date | Write instead |
|----------|----------|-----------|---------|---------------|
| `de` | `w gggg` | 53 2026 | 1 2027 | `W GGGG` |
| `de` | `Do MMMM` | 29. Dezember | 29th Dezember | `D. MMMM` |
| `tr` | `h:mm A` | 10:30 ÖÖ | 10:30 AM | `HH:mm` |
| `en` | `yyyy-MM-DD` | 2026-12-29 | yyyy-12-29 | `YYYY-MM-DD` |
| `en` | `D MMMM Y` | 29 December 2026 | 29 December Y | `D MMMM YYYY` |
| `en` | `YYYYYY` | +002026 | 202626 | `YYYY` |
| `en` | `L` | 12/29/2026 | template is not right | `MM/DD/YYYY` |
| `en` | `LL` | December 29, 2026 | template is not right | `MMMM D, YYYY` |
| `en` | `LT` | 10:30 AM | template is not right | `h:mm A` |

- **Week numbers**: `w` and `gggg` count from the week with 1 January. In languages with ISO weeks (most of Europe),
  Moment.js counts from the one with 4 January: write `W` and `GGGG`.
- **Ordinals (`Do`) and `A` are English in every language**, and digits are always 0 to 9 (Moment.js has others in Arabic,
  Persian and Hindi).
- **Names come from `Intl`.** `MMM` behind a day is what you know from Moment.js in most languages (`3. Okt. 2024` in German; for September, `Intl`
  has `Sept.` and Moment.js `Sep.`). Alone, it can be another one: `Okt 2024`, where Moment.js has `Okt. 2024`. A period in the template behind it is
  not printed twice: `D. MMM. YYYY` is `3. Okt.. 2024` in Moment.js.
- **`z`** is the short name of `Intl`: for Athens `GMT+3` instead of `EEST`.
- **`L`, `LL`, `LT` and the like do not exist.** In the language of the user, take `toLocaleDateString()`,
  `toLocaleTimeString()` and `toLocaleString()` with the options of `Intl`. They have no leading zeros where the language has
  none.

```javascript
const date = new kk_date('2026-01-04 14:30');
date.toLocaleDateString('en-US');                                               // '1/4/2026'
date.toLocaleDateString('de-DE', { dateStyle: 'long' });                        // '4. Januar 2026'
date.toLocaleTimeString('de-DE', { timeStyle: 'short' });                       // '14:30'
```

- No language has to be loaded (`require('moment/locale/tr')`). Names come from the engine and can differ from the lists of
  Moment.js, above all short ones. Texts with nearly all of its names are read when their language is the global one, in the 80 most common
  languages (`'Cts 17 Ağu 2024'`). `date.config({ locale: 'tr' })` sets one for an instance, as `date.locale('tr')` does.
- A language is no argument when a text is read: names are read in every language. `moment(text, format, 'tr', true)` is
  `new kk_date(text, format, { strict: true })`.
- **The codes of languages are those of `Intl` (BCP 47).** Some have another meaning: `sr` of Moment.js is `sr-Latn` (in Latin letters), `uz` is
  `uz-Cyrl`, `ku` is `ckb`, and `me` is `sr-Latn-ME`. A language the engine does not know is displayed in the global one, without an error. An
  underscore (`pt_BR`) and a list of codes throw.

## What Has No Counterpart

- `calendar()`, `from()`, `to()`, `toNow()` and `duration().humanize()`; `fromNow()` exists.
- Durations that are calculated with (`add()`, `subtract()`), and `duration('PT1H')`. A [duration](API-REFERENCE.md#durations) is a whole
  number of one unit, split into parts. `a > b` and `a - b` work.
- `parseZone()`: the offset of a text is used for the instant, but not kept.
- `moment.defineLocale()`, `updateLocale()`, `relativeTimeThreshold()` and `moment.fn`.
- `toObject()`, `toArray()`, `creationData()`, `parsingFlags()`, eras.
- Setting a week, a weekday or a day of the year: `week(n)`, `isoWeek(n)`, `weekday(n)`, `dayOfYear(n)`. A text can say it (`'2024-W34-1'` is the
  Monday of week 34), and `new kk_date('2024-01-01').add(n - 1, 'days')` is day `n` of a year.
- The dates in the JSON of old versions of ASP.NET, `/Date(1198908717056)/`: take the number out.
- Reading a text with a list of formats: ask `kk_date.isValid(text, format, true)` for each of them.
- `moment.tz.setDefault()` without an argument: a global timezone cannot be taken back. Give the option `timezone`, or set another one.
- Asking for the global language (`moment.locale()`) or the start of the week: keep them where you set them. There is `kk_date.getTimezone()`.
- `moment.localeData()`, `moment.months()`, `weekdaysMin()` and the like: `format('MMMM')` or `Intl` has the names.
- `moment.now = …` in tests: see [Testing](ADVANCED-USAGE.md#testing-code-that-uses-kk-date).

## One File at a Time

Both libraries can live next to each other. kk-date takes the objects of Moment.js wherever it wants a date, with the same
instant. The timezone of a `moment.tz()` or `moment.utc()` object is given with `tz()`, its language with `config({ locale: old.locale() })`:

```javascript
const moment = require('moment');

const old = moment.utc('2026-12-29T10:30:00Z');
new kk_date(old).toISOString();                      // '2026-12-29T10:30:00.000Z'
new kk_date('2026-12-24').isBefore(old);             // true
```

**Not the other way round:** Moment.js does not know the objects of kk-date, and says so with a wrong answer instead of an
error. Give it a `Date`:

```javascript
const moment = require('moment');

const date = new kk_date('2026-12-29T10:30:00Z');
moment(date).isValid();                        // false
moment('2026-12-24').isBefore(date);           // false
moment('2026-12-24').isBefore(date.getDate()); // true
```

So start with the code that calls others, such as pages and routes, or convert at the border between old and new files. While
both are there, a test can compare them with dates of your own:

```javascript
const moment = require('moment');

const before = (text) => moment(text, 'YYYY-MM-DD').add(1, 'month').endOf('month').format('DD.MM.YYYY');
const after = (text) => new kk_date(text, 'YYYY-MM-DD').add(1, 'months').endOf('months').format('DD.MM.YYYY');

const dates = ['2024-01-31', '2024-02-29', '2025-12-31', '2026-03-29', '2026-10-25'];
dates.filter((text) => before(text) !== after(text)); // []
```

Run such a test in more than one timezone (`TZ=America/New_York npm test`), and choose days on which the clocks change there.

## Checklist

- [ ] `timezone`, `locale` and `weekStartDay` are set where the application starts, and `strict` is a decision.
- [ ] Every `diff()` has a unit and the right sign.
- [ ] `isBefore()`, `isAfter()`, `isSameOrBefore()` and `isSameOrAfter()` have no unit any more.
- [ ] Every `isBetween()` may include its ends, or is written with `isAfter()` and `isBefore()`.
- [ ] Small and negative numbers are given as a `Date`.
- [ ] Every format of the constructor [names a date](API-REFERENCE.md#with-a-format), and none was left out.
- [ ] Units are in the plural, `subtract()` is `add()` with a minus, and `'days'` is meant as the day of the month.
- [ ] Code that asked `isValid()` asks `kk_date.isValid()`, or catches the error.
- [ ] Templates have no `L`, `LT`, `w`, `gggg` or `Do` that prints something else, and no `h` without `A`.
- [ ] Moment.js gets no object of kk-date, and nothing prints `${date}`.
- [ ] Tests run in two timezones, with days on which the clocks change.
- [ ] `moment`, `moment-timezone` and their language files are gone from `package.json`.
