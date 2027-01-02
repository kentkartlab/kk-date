# Migrating from Luxon to kk-date

The two libraries have the same idea of a date: an instant that is shown in a timezone, with the data of the engine. The
names are different, so nearly every line changes. Many mistakes show at once, but not all: a property that does not exist is
`undefined` in JavaScript, and the rest is [listed below](#what-changes-without-an-error).

- [Before You Start](#before-you-start)
- [What Changes without an Error](#what-changes-without-an-error)
- [What Throws](#what-throws)
- [What to Write Instead](#what-to-write-instead)
- [Tokens](#tokens)
- [Timezones](#timezones)
- [What Has No Counterpart](#what-has-no-counterpart)
- [One File at a Time](#one-file-at-a-time)
- [Checklist](#checklist)

This guide compares kk-date 6.0 with Luxon 3.7. Its examples and tables are run with both by the [tests](TESTING-GUIDE.md) of
kk-date.

## Before You Start

Luxon is maintained and calculates correctly, so there is no need to leave it. Reasons to do so are

- speed: see the [benchmarks](PERFORMANCE.md);
- texts that are not ISO 8601, in many languages, which are read without a format;
- code that comes from Moment.js or Day.js, and shall look like the rest.

Stay with Luxon if you use `Interval`, calculate with `Duration`, read texts in many formats of your own, or show dates in
other calendars than the Gregorian one. kk-date needs Node.js 22 or a browser of the last years, and is a
[larger download](../README.md#benchmarks).

```bash
npm install kk-date
```

**Take the immutable class.** Luxon never changes an object. `kk_date` does, but `kk_date.immutable` is the same class
without that. And set the defaults once, where your application starts:

```js
const { immutable: kk_date } = require('kk-date'); // or: import { immutable as kk_date } from 'kk-date';

kk_date.config({
	timezone: 'Europe/Istanbul', // was: Settings.defaultZone = 'Europe/Istanbul'
	locale: 'tr',                // was: Settings.defaultLocale = 'tr'
	weekStartDay: 1,             // Monday, as in Luxon
	strict: true,                // 25:30 is no time, as in Luxon
});
```

This finds the calls to look at:

```bash
grep -rnE "DateTime\.|Interval\.|Duration\.|Settings\." src
grep -rnE "\.(diff|diffNow|get|set|startOf|endOf|hasSame|equals|until|plus|minus|toRelative|toRelativeCalendar|setZone|setLocale|reconfigure|toUTC|toLocal)\b" src
grep -rnE "\.to(Format|ISO|ISODate|ISOTime|ISOWeekDate|JSON|SQL|SQLDate|SQLTime|HTTP|RFC2822|Millis|Seconds|UnixInteger|JSDate|BSON|Object|String|LocaleString|LocaleParts)\b" src
grep -rnE "\.(year|quarter|month|day|hour|minute|second|millisecond|weekday|weekNumber|weekYear|ordinal|local(Weekday|WeekNumber|WeekYear)|daysIn(Month|Year))\b" src
grep -rnE "\.((month|weekday|offsetName)(Short|Long)|weeksIn(Local)?WeekYear|offset|zone|zoneName|locale|isInDST|isInLeapYear|isWeekend|isValid|invalidReason)\b" src
```

With TypeScript, the compiler finds nearly all of them, the forgotten getters included. It does not find months that count
from 1, a `diff()` with the wrong sign, tokens, or a format that names no date.

## What Changes without an Error

**A getter that was forgotten is `undefined`.** `date.day` is `date.get('days')` now, and `date.isValid` is a method, so it
is always truthy.

**Months count from 0**, as in `Date`. In Luxon, January is 1:

```javascript
const { DateTime } = require('luxon');

DateTime.fromISO('2026-12-29').month;                                       // 12
new kk_date('2026-12-29').get('months');                                    // 11
DateTime.fromISO('2026-12-29').set({ month: 1 }).toFormat('yyyy-MM-dd');    // '2026-01-29'
new kk_date('2026-12-29').set('months', 1).format('YYYY-MM-DD');            // '2026-02-28'
```

**`diff()` has the other sign, and gives whole numbers** unless the third argument is `true`:

```javascript
const { DateTime } = require('luxon');

const [start, end] = ['2026-12-24T00:00', '2026-12-26T12:00'];
DateTime.fromISO(end).diff(DateTime.fromISO(start), 'days').days; // 2.5
new kk_date(end).diff(start, 'days', true);                       // -2.5
new kk_date(start).diff(end, 'days');                             // 2
```

**The option of the constructor is `timezone`.** `zone` is a name like any other, and has no effect (TypeScript refuses it):

```javascript
new kk_date('2026-12-29T10:30', { zone: 'America/New_York' }).toISOString();     // '2026-12-29T10:30:00.000Z'
new kk_date('2026-12-29T10:30', { timezone: 'America/New_York' }).toISOString(); // '2026-12-29T15:30:00.000Z'
```

**The hours 24 to 29 are those of the next day**, unless `strict` is on, as in the configuration above. (A day that does not exist is no date in
both.)

```javascript
const { DateTime } = require('luxon');

DateTime.fromSQL('2026-12-29 25:30').isValid;               // false
new kk_date('2026-12-29 25:30').format('YYYY-MM-DD HH:mm'); // '2026-12-30 01:30'
new kk_date('2026-12-29 25:30', { strict: true });          // throws 'Invalid Date'
new kk_date('2026-02-30');                                  // throws 'Invalid Date'
```

**Texts for people and for programs:**

| | Luxon | kk-date |
|---|---|---|
| `toString()`, `${date}` | ISO 8601 in the timezone of the date | like `Date`, in the timezone of the system: write `format()` |
| `toJSON()`, `JSON.stringify()` | ISO 8601 with the offset | in UTC, like `Date` |
| `toLocaleString()` without arguments | the date | date and time: write `toLocaleDateString()` |
| `toLocaleString(options, { locale })` | in this language | neither has an effect, the language comes first as in `Date`: write `toLocaleString(locale, options)` |
| What the MongoDB driver stores | a date, by `toBSON()` | an object: give databases `date.getDate()`, and a column that has only a day `date.format('YYYY-MM-DD')` |

**Numbers and rounding:**

- A number of up to ten digits is seconds (the years 1653 to 2286); a longer one is milliseconds. Where milliseconds
  can be close to 1970, give a `Date`.
- Parts of a day, a month or a year are rounded: `plus({ days: 1.5 })` is a day and twelve hours, `add(1.5, 'days')` two
  days, as in Moment.js. Hours and smaller units are exact in both.
- `fromNow()` rounds, `toRelative()` cuts off: 100 minutes ago is "2 hours ago" and not "1 hour ago". It also says
  "yesterday" instead of "1 day ago".
- A month in a duration has 31 days, and 30 in Luxon: `duration(1, 'months').asDays()`. (`add()` with it is a month of the calendar in both.)

**Ends belong to it.** `isBetween()` includes both ends, and `diff_range()` lists the last day as well; the end does not
belong to an `Interval`.

**The week starts on Sunday**, unless `weekStartDay` is 1. In Luxon, it is Monday, except with `useLocaleWeeks`.

**More texts are dates.** `fromISO()` takes ISO 8601 only, the constructor of kk-date also `'29 Aralık 2026'`, `'12/29/2026'`
or `'14:30'`. Where only one form is right, ask `kk_date.isValid(text, format, true)`.

**`kk_date` changes the object**, `kk_date.immutable` does not. This guide uses the second one.

## What Throws

- **What is no date**: `'Invalid Date'`, where Luxon gives an object whose `isValid` is `false` (unless
  `Settings.throwOnInvalid` is set).
- **A format that names no date**: `'Unsupported Format!'`, as for `YYYY-[W]WW` (write `GGGG-[W]WW`). All others work, in the
  [tokens of kk-date](FORMATTING-GUIDE.md#tokens). A text that contradicts itself is `'Invalid Date'`: see
  [With a format](API-REFERENCE.md#with-a-format).
- **Objects of units**: `add({ days: 1 })`, `set({ hour: 9 })`. **Units in the singular**: `'day'` is `'days'`.
- **Timezones** called `'local'`, `'system'` or `'UTC+3'`. (`'+03:00'` is one.)
- **Years outside of 1700 to 2199, with a [predefined format](FORMATTING-GUIDE.md#predefined-formats)**, and a day of the year with neither a time
  nor a format (`'2024-236'`).

```javascript
const { DateTime } = require('luxon');

DateTime.fromISO('no date').isValid;            // false
DateTime.fromISO('no date').toISODate();        // null
kk_date.isValid('no date', 'YYYY-MM-DD', true); // false
new kk_date('no date');                         // throws 'Invalid Date'

// was: DateTime.fromFormat('03/08/2024 10:30', 'dd/MM/yyyy HH:mm')
new kk_date('03/08/2024 10:30', 'DD/MM/YYYY HH:mm').format('D MMMM'); // '3 August'
new kk_date('03/08/2024 10:30').format('D MMMM');                     // '8 March' (do not leave the format out)
```

## What to Write Instead

`kk_date` is the immutable class here, with `weekStartDay: 1`. `date`, `other`, `start` and `end` are dates, `iso` is
`'2024-08-23T10:30'`, `ms` and `seconds` are numbers.

| Luxon | kk-date |
|-------|---------|
| `DateTime.now()` | `new kk_date()` |
| `DateTime.fromISO(iso)` | `new kk_date(iso, { strict: true })` |
| `DateTime.fromFormat('23.08.2024', 'dd.MM.yyyy')` | `new kk_date('23.08.2024', 'DD.MM.YYYY', { strict: true })` |
| `DateTime.fromFormat('23.08.2024', 'dd.MM.yyyy').isValid` | `kk_date.isValid('23.08.2024', 'DD.MM.YYYY', true)` |
| `DateTime.fromMillis(ms)` | `new kk_date(new Date(ms))` |
| `DateTime.fromRFC2822('Fri, 23 Aug 2024 10:30:00 +0300')` | `new kk_date('Fri, 23 Aug 2024 10:30:00 +0300')` |
| `DateTime.fromHTTP('Fri, 23 Aug 2024 10:30:00 GMT')` | `new kk_date('Fri, 23 Aug 2024 10:30:00 GMT')` |
| `DateTime.fromSQL('2024-08-23 10:30:00')` | `new kk_date('2024-08-23 10:30:00')` |
| `DateTime.fromSeconds(seconds)` | `new kk_date(new Date(seconds * 1000))` |
| `DateTime.fromJSDate(new Date(ms))` | `new kk_date(new Date(ms))` |
| `DateTime.local(year, month, day)` | `` new kk_date(`${year}-${month}-${day}`, { strict: true }) `` |
| `date.plus({ days: 1 })` | `date.add(1, 'days')` |
| `date.minus({ months: 1 })` | `date.add(-1, 'months')` |
| `date.plus({ days: 2, months: 1 })` | `date.add(1, 'months').add(2, 'days')` |
| `date.plus({ years: 1, months: 1 })` | `date.add(13, 'months')` |
| `date.startOf('day')` | `date.startOf('days')` |
| `date.startOf('week')` | `date.startOf('weeks')` |
| `date.endOf('month')` | `date.endOf('months')` |
| `date.set({ hour: 9, minute: 30 })` | `date.set('hours', 9).set('minutes', 30)` |
| `date.set({ month: 1 })` | `date.set('months', 0)` |
| `date.set({ weekday: 1 })` | `date.add(1 - Number(date.format('E')), 'days')` |
| `date.year` | `date.get('years')` |
| `date.month` | `date.get('months') + 1` |
| `date.quarter` | `date.get('quarters')` |
| `date.day` | `date.get('days')` |
| `date.hour` | `date.get('hours')` |
| `date.weekday` | `Number(date.format('E'))` |
| `date.weekNumber` | `Number(date.format('W'))` |
| `date.weekYear` | `Number(date.format('GGGG'))` |
| `date.ordinal` | `Number(date.format('DDD'))` |
| `date.daysInMonth` | `date.endOf('months').get('days')` |
| `date.isInDST` | `date.isDST()` |
| `date.diff(other, 'days').days` | `-date.diff(other, 'days', true)` |
| `date.diff(other, 'hours').hours` | `-date.diff(other, 'hours', true)` |
| `date.diff(other).milliseconds` | `-date.diff(other, 'milliseconds')` |
| `date < other` | `date < other` |
| `date.hasSame(date, 'day')` | `date.isSame(date, 'days')` |
| `Interval.fromDateTimes(start, end).contains(date)` | `date >= start && date < end` |
| `DateTime.max(date, other)` | `date.isBefore(other) ? other : date` |
| `date.toFormat('dd.MM.yyyy HH:mm')` | `date.format('DD.MM.YYYY HH:mm')` |
| `date.setLocale('de').toFormat('LLLL')` | `date.config({ locale: 'de' }).format('MMMM')` |
| `date.toISODate()` | `date.format('YYYY-MM-DD')` |
| `date.toISOWeekDate()` | `date.format('GGGG-[W]WW-E')` |
| `date.toUTC().toISO()` | `date.toISOString()` |
| `date.toHTTP()` | `date.toUTCString()` |
| `date.toMillis()` | `date.getTime()` |
| `date.toSeconds()` | `date.getTime() / 1000` |
| `date.toJSDate()` | `date.getDate()` |
| `date.toLocaleString(DateTime.DATE_FULL)` | `date.toLocaleDateString({ dateStyle: 'long' })` |
| `date.toLocaleString(DateTime.TIME_24_SIMPLE)` | `date.toLocaleString({ hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })` |
| `date.toLocaleString({ month: 'long', day: 'numeric' })` | `date.toLocaleString({ month: 'long', day: 'numeric' })` |
| `date.toSQL({ includeOffset: false })` | `date.format('YYYY-MM-DD HH:mm:ss.SSS')` |
| `date.weekdayShort` | `date.format('ddd')` |
| `date.daysInYear` | `Number(date.endOf('years').format('DDD'))` |
| `Duration.fromObject({ minutes: 90 }).as('hours')` | `kk_date.duration(90, 'minutes').asHours()` |
| `DateTime.isDateTime(date)` | `date instanceof kk_date` |

- Several units at once are added from the largest to the smallest, whatever their order in the object: write the chain that way, years and months
  together as months. `set()` with a time of day and a day: the time first, then the year, the month and the day. (In Greenland an hour before
  midnight is skipped once a year: the day alone would be the next one then.)
- `date.toISO()` is `date.format('YYYY-MM-DDTHH:mm:ss.SSSZ')`. Only in UTC, Luxon writes `Z` instead of `+00:00`;
  `toISOString()` does, too.
- `date.diff(other, ['months', 'days'])` is a `diff()` for the months, and one from there for the days:

```javascript
const [start, end] = [new kk_date.immutable('2024-01-31'), new kk_date.immutable('2024-03-15')];
const months = start.diff(end, 'months');                  // 1
const days = start.add(months, 'months').diff(end, 'days'); // 15
```

## Tokens

They are those of Moment.js, and text is in `[brackets]` instead of `'quotes'`. `yyyy` alone throws, but others are tokens in
both and print something else:

| Token | Luxon | kk-date |
|-------|-------|---------|
| `dd` | 23 | Fr |
| `d` | 23 | 5 |
| `DD` | Aug 23, 2024 | 23 |
| `D` | 8/23/2024 | 23 |
| `ZZ` | -04:00 | -0400 |
| `Z` | -4 | -04:00 |
| `z` | America/New_York | EDT |
| `S` | 123 | 1 |
| `kk` | 24 | 10 |
| `a` | AM | am |

| Luxon | kk-date | Example |
|-------|---------|---------|
| `yyyy` | `YYYY` | 2024 |
| `yy` | `YY` | 24 |
| `LLLL` | `MMMM` | August |
| `LLL` | `MMM` | Aug |
| `MM` | `MM` | 08 |
| `M` | `M` | 8 |
| `dd` | `DD` | 23 |
| `d` | `D` | 23 |
| `ooo` | `DDDD` | 236 |
| `o` | `DDD` | 236 |
| `cccc` | `dddd` | Friday |
| `ccc` | `ddd` | Fri |
| `E` | `E` | 5 |
| `kkkk` | `GGGG` | 2024 |
| `WW` | `WW` | 34 |
| `q` | `Q` | 3 |
| `HH` | `HH` | 10 |
| `mm` | `mm` | 30 |
| `ss` | `ss` | 45 |
| `SSS` | `SSS` | 123 |
| `ZZ` | `Z` | -04:00 |
| `ZZZ` | `ZZ` | -0400 |
| `ZZZZ` | `z` | EDT |
| `X` | `X` | 1724423445 |

- `EEEE`, `MMMM` and `MMM` are `dddd`, `MMMM` and `MMM`, and so are `cccc`, `LLLL` and `LLL`: the form some languages have inside of a date
  (`1 января`, and `3. Okt. 2024` in German, where `Okt` stands alone) comes from the [place in the template](FORMATTING-GUIDE.md#languages).
- `h`, `hh` and `a` are `h`, `hh` and `A`; without `A`, kk-date adds AM or PM at the end. `A` is English in every language.
- `YY` reads 00 to 68 as 2000 to 2068, as in Moment.js, and `yy` of Luxon only 00 to 60: `'23.08.65'` is 2065 here and 1965 there, unless
  `Settings.twoDigitCutoffYear` is another one.
- The macros `D`, `DD`, `t`, `f`, … are `toLocaleDateString()`, `toLocaleTimeString()` and `toLocaleString()` with the
  options of `Intl`.

## Timezones

`zone` is `'America/New_York'`.

| Luxon | kk-date |
|-------|---------|
| `DateTime.fromISO(iso, { zone })` | `new kk_date(iso, { timezone: zone })` |
| `date.setZone(zone)` | `date.tz(zone)` |
| `date.setZone(zone).toFormat('yyyy-MM-dd HH:mm ZZ')` | `date.tz(zone).format('YYYY-MM-DD HH:mm Z')` |
| `date.toUTC()` | `date.tz('UTC')` |
| `date.toLocal()` | `date.tz(kk_date.getTimezone())` |
| `date.setZone(zone, { keepLocalTime: true })` | `new kk_date(date.format('YYYY-MM-DDTHH:mm:ss.SSS'), { timezone: zone })` |
| `date.setZone(zone).zoneName` | `date.tz(zone).getTimezoneInfo().timezone` |
| `date.offset` | `date.getTimezoneInfo().offset / 60000` |

Both calculate alike when the clocks change: days, months and years keep the time of day, hours are elapsed time, and a time
that is skipped moves forward. What differs:

- **A time that occurs twice**, as `2024-11-03 01:30` in New York, is the first one in kk-date, or what the option
  `disambiguation` says. Luxon tries the offset the timezone has today, so the answer depends on the season in which the
  program runs. A loop that makes the next time out of the clock of the last one never gets past the first of the two: when the result is not
  behind the start, make it again with `disambiguation: 'later'`.
- **A day with two midnights** (once a year in Cuba and on the Azores) starts at the second one in Luxon, and at the first one in kk-date.
- **`hasSame(other, 'day')`** asks Luxon for the day of each date in its own timezone. `date.isSame(other, 'days')`
  takes that of `date` for both.
- **`isDST()`** is `false` where a country has kept its summer time (Istanbul in December 2016); `isInDST` is `true` until
  the end of the year.
- **Decimal differences** of days with a clock change, and of months and years, differ behind the point. See
  [`diff()`](API-REFERENCE.md#diffdate-unit-is_decimal).

```javascript
const twice = '2024-11-03T01:30';
new kk_date(twice, { timezone: 'America/New_York' }).format('HH:mm Z');                          // '01:30 -04:00'
new kk_date(twice, { timezone: 'America/New_York', disambiguation: 'later' }).format('HH:mm Z'); // '01:30 -05:00'
new kk_date(twice, { timezone: 'America/New_York', disambiguation: 'reject' });                  // throws 'Invalid Date'
```

## What Has No Counterpart

- `Interval`: `isBetween()` and [`diff_range()`](API-REFERENCE.md#diff_rangeend-unit-template), the list of the days or
  months between two dates, cover the most common uses. Both include the end.
- `Duration` beyond a whole number of one unit: `shiftTo()`, `toHuman()`, `toFormat()`, `fromISO('PT1H')`, sums. (`a > b` and `a - b` work.)
- Setting a week or a day of the year with `set({ weekNumber })` and `set({ ordinal })`. A text can say it (`'2024-W34-1'` is the Monday of week
  34), and `new kk_date('2024-01-01').add(n - 1, 'days')` is day `n` of a year.
- The name of a timezone behind a text, as `toSQL({ includeZone: true })` prints it: only with brackets, `'2014-10-25T13:46:20[America/New_York]'`.
- `setZone: true`: the offset of a text is used for the instant, but not kept. Other calendars and numbering systems
  (`reconfigure()`), except with `toLocaleString()`.
- `toRelativeCalendar()` and the options of `toRelative()`; `Settings.now` (see
  [Testing](ADVANCED-USAGE.md#testing-code-that-uses-kk-date)) and `twoDigitCutoffYear`.
- `Info`, `invalidReason`, `fromObject()` and `toObject()`.

## One File at a Time

kk-date takes the objects of Luxon wherever it wants a date, with the same instant; the timezone is given with `tz()`,
the language with `config({ locale: old.locale })`. To Luxon, give a `Date`:

```javascript
const { DateTime } = require('luxon');

const old = DateTime.fromISO('2026-12-29T10:30:00Z');
new kk_date(old).toISOString();                 // '2026-12-29T10:30:00.000Z'
new kk_date('2026-12-24').isBefore(old);        // true

const date = new kk_date('2026-12-29T10:30:00Z');
DateTime.fromJSDate(date.getDate()).toMillis() === date.getTime(); // true
```

While both are there, a test can compare them with dates of your own:

```javascript
const { DateTime } = require('luxon');

const before = (text) => DateTime.fromISO(text).plus({ months: 1 }).endOf('month').toFormat('dd.MM.yyyy');
const after = (text) => new kk_date(text).add(1, 'months').endOf('months').format('DD.MM.YYYY');

const dates = ['2024-01-31', '2024-02-29', '2025-12-31', '2026-03-29', '2026-10-25'];
dates.filter((text) => before(text) !== after(text)); // []
```

Run such a test in more than one timezone (`TZ=America/New_York npm test`), and choose days on which the clocks change there.

## Checklist

- [ ] `kk_date` is `require('kk-date').immutable` in every file.
- [ ] `timezone`, `locale`, `weekStartDay: 1` and `strict: true` are set where the application starts, and no option is
  called `zone`.
- [ ] Every getter is a `get()`, `format()` or method, and months are counted from 0.
- [ ] Every `diff()` has the right sign, with `true` where parts matter.
- [ ] All tokens are changed, above all `dd`, `d`, `ZZ` and text in quotes.
- [ ] Every format of the constructor [names a date](API-REFERENCE.md#with-a-format), and none was left out.
- [ ] Every place that asked `isValid` asks `kk_date.isValid()`, or catches the error.
- [ ] Nothing prints `${date}`, databases get `getDate()`, or `format('YYYY-MM-DD')` for a column that has only a day, and whoever reads the JSON
  accepts `Z` instead of an offset.
- [ ] Small and negative numbers are given as a `Date`.
- [ ] Tests run in two timezones, with days on which the clocks change.
- [ ] `luxon` is gone from `package.json`.
