# Migrating from Luxon to kk-date

The two libraries have the same idea of a date: an instant that is shown in a timezone, with the data of the engine. The
names are different, so nearly every line changes, and most mistakes show at once. The others are [listed
below](#what-changes-without-an-error).

- [Before You Start](#before-you-start)
- [What Changes without an Error](#what-changes-without-an-error)
- [What Throws](#what-throws)
- [What to Write Instead](#what-to-write-instead)
- [Tokens](#tokens)
- [Timezones](#timezones)
- [What Has No Counterpart](#what-has-no-counterpart)
- [One File at a Time](#one-file-at-a-time)
- [Checklist](#checklist)

This guide compares kk-date 5.3 with Luxon 3.7. Its examples and tables are run with both by the [tests](TESTING-GUIDE.md) of
kk-date.

## Before You Start

Luxon is maintained and calculates correctly, so there is no need to leave it. Reasons to do so are

- speed: see the [benchmarks](PERFORMANCE.md);
- texts that are not ISO 8601, in many languages, which are read without a format;
- code that comes from Moment.js or Day.js, and shall look like the rest.

Stay with Luxon if you use `Interval`, calculate with `Duration`, or show dates in other calendars than the Gregorian one.
kk-date needs Node.js 22 or a browser of the last years, and is a [larger download](../README.md#benchmarks).

```bash
npm install kk-date
```

**Take the immutable class.** Luxon never changes an object. `kk_date` does, but `kk_date.immutable` is the same class
without that. And set the defaults once, where your application starts:

```js
const { immutable: kk_date } = require('kk-date');

kk_date.config({
	timezone: 'Europe/Istanbul', // was: Settings.defaultZone = 'Europe/Istanbul'
	locale: 'tr',                // was: Settings.defaultLocale = 'tr'
	weekStartDay: 1,             // Monday, as always in Luxon
	strict: true,                // 30 February is no date, as in Luxon
});
```

This finds the calls to look at:

```bash
grep -rnE "DateTime\.|Interval\.|Duration\.|Settings\." src
grep -rnE "\.(diff|month|weekday|set|startOf|endOf|hasSame|plus|minus|toFormat|toISO|toJSON|isValid)\b" src
```

## What Changes without an Error

**Months count from 0**, as in `Date`. In Luxon, January is 1:

```javascript
const { DateTime } = require('luxon');

DateTime.fromISO('2026-12-29').month;                                       // 12
new kk_date('2026-12-29').get('months');                                    // 11
DateTime.fromISO('2026-12-29').set({ month: 1 }).toFormat('yyyy-MM-dd');    // '2026-01-29'
new kk_date('2026-12-29').set('months', 1).format('YYYY-MM-DD');            // '2026-02-28'
```

**`diff()` counts the other way round, and gives whole numbers** unless the third argument is `true`:

```javascript
const { DateTime } = require('luxon');

const [start, end] = ['2026-12-24T00:00', '2026-12-26T12:00'];
DateTime.fromISO(end).diff(DateTime.fromISO(start), 'days').days; // 2.5
new kk_date(start).diff(end, 'days');                             // 2
new kk_date(start).diff(end, 'days', true);                       // 2.5
```

**The week starts on Sunday**, unless `weekStartDay` is 1. In Luxon, it is always Monday.

**A day that does not exist rolls over**, unless `strict` is on, as in the configuration above:

```javascript
const { DateTime } = require('luxon');

DateTime.fromISO('2026-02-30').isValid;         // false
new kk_date('2026-02-30').format('YYYY-MM-DD'); // '2026-03-02'
new kk_date('2026-02-30', { strict: true });    // throws 'Invalid Date'
```

**Parts of a day, a month or a year are rounded.** `plus({ days: 1.5 })` is a day and twelve hours, `add(1.5, 'days')` two
days, as in Moment.js. Hours and smaller units are exact in both.

**`isBetween()` includes both ends.** The end does not belong to an `Interval`.

**The JSON is in UTC**, as that of `Date`. Luxon writes the offset:

```javascript
const { DateTime } = require('luxon');

DateTime.fromISO('2026-12-29T10:30+03:00', { setZone: true }).toJSON(); // '2026-12-29T10:30:00.000+03:00'
new kk_date('2026-12-29T10:30+03:00').toJSON();                         // '2026-12-29T07:30:00.000Z'
```

**A number of up to ten digits is seconds.** `DateTime.fromMillis(ms)` is `new kk_date(new Date(ms))`; `new kk_date(ms)` is
the same from April 1970 on.

**More texts are dates.** `fromISO()` takes ISO 8601 only, the constructor of kk-date also `'29 Aralık 2026'` or
`'12/29/2026'`. Where only one form is right, give a format.

**`kk_date` changes the object**, `kk_date.immutable` does not. The rest of this guide uses the second one.

## What Throws

- **What is no date.** Luxon gives an object whose `isValid` is `false` (unless `Settings.throwOnInvalid` is set); kk-date
  always throws.
- **Objects of units**: `add({ days: 1 })`, `set({ hour: 9 })`.
- **Units in the singular**: `'day'` is `'days'`.

```javascript
const { DateTime } = require('luxon');

DateTime.fromISO('no date').isValid;            // false
DateTime.fromISO('no date').toISODate();        // null
kk_date.isValid('no date', 'YYYY-MM-DD', true); // false
new kk_date('no date');                         // throws 'Invalid Date'
```

## What to Write Instead

`kk_date` is the immutable class here, with `weekStartDay: 1`. `date` and `other` are dates, `iso` is `'2024-08-23T10:30'`,
`ms` a number of milliseconds and `seconds` one of seconds.

| Luxon | kk-date |
|-------|---------|
| `DateTime.fromISO(iso)` | `new kk_date(iso, { strict: true })` |
| `DateTime.fromFormat('23.08.2024', 'dd.MM.yyyy')` | `new kk_date('23.08.2024', 'DD.MM.YYYY', { strict: true })` |
| `DateTime.fromFormat('23.08.2024', 'dd.MM.yyyy').isValid` | `kk_date.isValid('23.08.2024', 'DD.MM.YYYY', true)` |
| `DateTime.fromMillis(ms)` | `new kk_date(new Date(ms))` |
| `DateTime.fromSeconds(seconds)` | `new kk_date(seconds)` |
| `DateTime.fromJSDate(new Date(ms))` | `new kk_date(new Date(ms))` |
| `DateTime.local(2024, 8, 23)` | `new kk_date(new Date(2024, 7, 23))` |
| `date.plus({ days: 1 })` | `date.add(1, 'days')` |
| `date.minus({ months: 1 })` | `date.add(-1, 'months')` |
| `date.plus({ days: 1, hours: 2 })` | `date.add(1, 'days').add(2, 'hours')` |
| `date.startOf('day')` | `date.startOf('days')` |
| `date.startOf('week')` | `date.startOf('weeks')` |
| `date.endOf('month')` | `date.endOf('months')` |
| `date.set({ hour: 9, minute: 30 })` | `date.set('hours', 9).set('minutes', 30)` |
| `date.set({ month: 1 })` | `date.set('months', 0)` |
| `date.year` | `date.get('years')` |
| `date.month` | `date.get('months') + 1` |
| `date.quarter` | `date.get('quarters')` |
| `date.day` | `date.get('days')` |
| `date.hour` | `date.get('hours')` |
| `date.weekday` | `Number(date.format('E'))` |
| `date.weekNumber` | `Number(date.format('W'))` |
| `date.ordinal` | `Number(date.format('DDD'))` |
| `date.daysInMonth` | `date.endOf('months').get('days')` |
| `date.isInDST` | `date.isDST()` |
| `date.diff(other, 'days').days` | `other.diff(date, 'days', true)` |
| `date.diff(other, 'hours').hours` | `other.diff(date, 'hours', true)` |
| `date.diff(other).milliseconds` | `other.diff(date, 'milliseconds')` |
| `date < other` | `date < other` |
| `date.hasSame(other, 'month')` | `date.isBetween(other, other, 'months')` |
| `DateTime.max(date, other)` | `date.isAfter(other) ? date : other` |
| `date.toFormat('dd.MM.yyyy HH:mm')` | `date.format('DD.MM.YYYY HH:mm')` |
| `date.toISODate()` | `date.format('YYYY-MM-DD')` |
| `date.toISO()` | `date.format('YYYY-MM-DDTHH:mm:ss.SSSZ')` |
| `date.toUTC().toISO()` | `date.toISOString()` |
| `date.toMillis()` | `date.getTime()` |
| `date.toUnixInteger()` | `date.format('X')` |
| `date.toJSDate()` | `date.getDate()` |
| `date.toLocaleString(DateTime.DATE_FULL)` | `date.toLocaleDateString('en-US', { dateStyle: 'long' })` |
| `Duration.fromObject({ minutes: 90 }).as('hours')` | `kk_date.duration(90, 'minutes').asHours()` |
| `DateTime.isDateTime(date)` | `date instanceof kk_date` |

`toRelative()` is `fromNow()`. It chooses the unit as Moment.js does ("2 months ago" for 50 days, "1 month ago" in Luxon),
and says "yesterday" instead of "1 day ago".

## Tokens

They are those of Moment.js, and text is in `[brackets]` instead of `'quotes'`. **`DD` and `D` exist in both**: in Luxon they
are localized dates, in kk-date the day of the month.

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

`h`, `hh` and `a` are `h`, `hh` and `A`; without `A`, kk-date adds AM or PM at the end. Luxon's `EEEE` and `MMMM` are `cccc`
and `LLLL` in English. The macros `D`, `DD`, `t`, `f`, … are `toLocaleDateString()`, `toLocaleTimeString()` and
`toLocaleString()` with the options of `Intl`.

## Timezones

`zone` is `'America/New_York'`.

| Luxon | kk-date |
|-------|---------|
| `DateTime.fromISO(iso, { zone })` | `new kk_date(iso, { timezone: zone })` |
| `date.setZone(zone)` | `date.tz(zone)` |
| `date.setZone(zone).toFormat('yyyy-MM-dd HH:mm ZZ')` | `date.tz(zone).format('YYYY-MM-DD HH:mm Z')` |
| `date.toUTC()` | `date.tz('UTC')` |
| `date.setZone(zone, { keepLocalTime: true })` | `new kk_date(date.format('YYYY-MM-DDTHH:mm:ss.SSS'), { timezone: zone })` |
| `date.setZone(zone).zoneName` | `date.tz(zone).getTimezoneInfo().timezone` |
| `date.offset` | `date.getTimezoneInfo().offset / 60000` |

Both calculate alike when the clocks change: days, months and years keep the time of day, hours are elapsed time, and a time
that is skipped moves forward. One thing is defined in kk-date and not in Luxon: a time that occurs twice, as `2024-11-03
01:30` in New York, is the first one, or what the option `disambiguation` says. Luxon tries the offset the timezone has
today, so the answer depends on the season in which the program runs.

```javascript
const twice = '2024-11-03T01:30';
new kk_date(twice, { timezone: 'America/New_York' }).format('HH:mm Z');                          // '01:30 -04:00'
new kk_date(twice, { timezone: 'America/New_York', disambiguation: 'later' }).format('HH:mm Z'); // '01:30 -05:00'
new kk_date(twice, { timezone: 'America/New_York', disambiguation: 'reject' });                  // throws 'Invalid Date'
```

## What Has No Counterpart

- `Interval`: `isBetween()` and [`diff_range()`](API-REFERENCE.md#diff_rangeend-unit-template), the list of the days or
  months between two dates, cover the most common uses.
- `Duration` beyond a whole number of one unit: `shiftTo()`, `toHuman()`, `fromISO('PT1H')`, sums. A `diff()` in several
  units (`['months', 'days']`) is a `diff()` for each.
- `setZone: true`: the offset of a text is used for the instant, but not kept. Other calendars and numbering systems
  (`reconfigure()`), except with `toLocaleString()`.
- `Info`, `invalidReason` and `toObject()`.

## One File at a Time

kk-date takes the objects of Luxon wherever it wants a date, with the same instant. To Luxon, give a `Date`:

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
- [ ] `timezone`, `locale`, `weekStartDay: 1` and `strict: true` are set where the application starts.
- [ ] Months are counted from 0 in `get()` and `set()`.
- [ ] The two sides of every `diff()` are swapped, with `true` where parts matter.
- [ ] All tokens are changed, above all `dd`, `d`, `yyyy` and text in quotes.
- [ ] Every place that asked `isValid` catches the error, or asks `kk_date.isValid()` first.
- [ ] Whoever reads the JSON accepts `Z` instead of an offset.
- [ ] Small numbers of milliseconds are given as a `Date`.
- [ ] Tests run in two timezones, with days on which the clocks change.
- [ ] `luxon` is gone from `package.json`.
