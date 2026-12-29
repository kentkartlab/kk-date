# Migrating from Day.js to kk-date

Most calls have the same name, and `format()` takes the same tokens. What needs care are the few calls that run in both
libraries and give another result: they are [listed below](#same-call-other-result), and should be searched for first.

- [Before You Start](#before-you-start)
- [Same Call, Other Result](#same-call-other-result)
- [What Throws](#what-throws)
- [What to Write Instead](#what-to-write-instead)
- [Plugins You No Longer Need](#plugins-you-no-longer-need)
- [Timezones](#timezones)
- [What Has No Counterpart](#what-has-no-counterpart)
- [One File at a Time](#one-file-at-a-time)
- [Checklist](#checklist)

This guide compares kk-date 5.3 with Day.js 1.11. Its examples and tables are run with both by the [tests](TESTING-GUIDE.md)
of kk-date.

## Before You Start

Day.js is very small, and that is a good reason to keep it: when a web page only prints a few dates, in the timezone of the
browser, there is little to gain. A change pays off if you

- calculate in timezones, where Day.js [is wrong when the clocks change](#timezones);
- work with many dates: see the [benchmarks](PERFORMANCE.md), above all those with timezones;
- read texts from others, and want to know when one is no date.

kk-date needs Node.js 22 or a browser of the last years, and is a [much larger download](../README.md#benchmarks).

```bash
npm install kk-date
```

**Take the immutable class.** Day.js never changes an object. `kk_date` does, but `kk_date.immutable` is the same class
without that:

```js
const { immutable: kk_date } = require('kk-date');
// or: import { immutable as kk_date } from 'kk-date';
```

Set the defaults once, where your application starts. The configuration is that of both classes:

```js
const { config } = require('kk-date');

config({
	timezone: 'Europe/Istanbul', // was: dayjs.tz.setDefault('Europe/Istanbul'), but here for all dates
	locale: 'tr',                // was: dayjs.locale('tr')
	weekStartDay: 1,             // Monday. In Day.js, the language decides
});
```

This finds the calls to look at. The first line is for the calls that change their result without an error:

```bash
grep -rnE "\.(diff|isSame|isBefore|isAfter|isBetween|isSameOrBefore|isSameOrAfter|startOf|endOf|isValid)\(" src
grep -rnE "\.(subtract|toDate|unix|year|month|date|day|hour|minute|second|week|isoWeek|isoWeekday|humanize|locale|utc|local)\(" src
grep -rnE "dayjs(\.\w+)*\(|dayjs/plugin" src
```

With TypeScript, the compiler finds most of them: units in the singular, methods that do not exist, a unit for `isSame()`,
and a `diff()` without one. It does not find a `diff()` whose sides are not swapped.

## Same Call, Other Result

None of these gives an error. **Check every place where you use them.**

**`kk_date` changes the object, `kk_date.immutable` does not:**

```javascript
const dayjs = require('dayjs');

const a = dayjs('2026-12-29');
a.add(1, 'day');
a.format('YYYY-MM-DD'); // '2026-12-29'

const b = new kk_date('2026-12-29');
b.add(1, 'days');
b.format('YYYY-MM-DD'); // '2026-12-30'

const c = new kk_date.immutable('2026-12-29');
c.add(1, 'days');
c.format('YYYY-MM-DD'); // '2026-12-29'
```

**`diff()` counts the other way round.** Day.js asks how far the argument lies behind, kk-date how far it lies ahead:

```javascript
const dayjs = require('dayjs');

dayjs('2026-12-29').diff('2026-12-24', 'day');        // 5
new kk_date('2026-12-24').diff('2026-12-29', 'days'); // 5
```

**`isSame()`, `isBefore()` and `isAfter()` compare instants, and take no unit.** A second argument is ignored:

```javascript
const dayjs = require('dayjs');

dayjs('2026-12-29 09:00').isSame('2026-12-29 17:00', 'day');                               // true
new kk_date('2026-12-29 09:00').isSame('2026-12-29 17:00', 'days');                        // false
new kk_date('2026-12-29 09:00').isBetween('2026-12-29 17:00', '2026-12-29 17:00', 'days'); // true (the same day)
```

**`isBetween()` includes both ends**, and has no fourth argument (`'()'`, `'[)'`):

```javascript
const dayjs = require('dayjs');
dayjs.extend(require('dayjs/plugin/isBetween'));

dayjs('2026-12-24').isBetween('2026-12-24', '2026-12-29');       // false
new kk_date('2026-12-24').isBetween('2026-12-24', '2026-12-29'); // true
```

**A number of up to ten digits is seconds**, not milliseconds. Milliseconds that small, those until April 1970, need a
`Date`:

```javascript
const dayjs = require('dayjs');

dayjs(1724409045).year();                                 // 1970
new kk_date(1724409045).tz('UTC').get('years');           // 2024
new kk_date(new Date(1724409045)).tz('UTC').get('years'); // 1970
```

**The week starts on Sunday in every language**, unless `weekStartDay` says otherwise. In Day.js, the language decides.

**`h` and `hh` print AM or PM**, also when the template has no `A`:

```javascript
const dayjs = require('dayjs');

dayjs('2026-12-29 14:30').format('h:mm');       // '2:30'
new kk_date('2026-12-29 14:30').format('h:mm'); // '2:30 PM'
```

**More letters are tokens.** Without the plugin `advancedFormat`, Day.js prints `Q`, `w` or `E` as they are, and `DDD` is
`DD` and `D`. Text goes in brackets:

```javascript
const dayjs = require('dayjs');

dayjs('2026-12-29').format('[Quarter] Q');       // 'Quarter Q'
new kk_date('2026-12-29').format('[Quarter] Q'); // 'Quarter 4'
```

(The first line is that of a program without the plugin.)

**Dates with dots, dashes or spaces are day first** when no format is given. Day.js hands such a text to `Date`, which reads
the month first:

```javascript
new kk_date('4.1.2026').format('YYYY-MM-DD'); // '2026-01-04' (1 April for Day.js in Node.js)
new kk_date('4/1/2026').format('YYYY-MM-DD'); // '2026-04-01' (with slashes, both read the month first)
```

**`fromNow()` uses other words**: "1 hour ago" is "an hour ago" in Day.js, and "yesterday" is "a day ago". The words are
those of `Intl`.

What does not change: a day that does not exist rolls over in both. `dayjs('2026-02-30')` and `new kk_date('2026-02-30')` are
2 March; kk-date rejects it with `{ strict: true }`, also without a format.

## What Throws

These are easier, because the first run shows them.

- **What is no date.** Day.js gives an object that prints `Invalid Date`; kk-date throws. That includes `null`, and
  `undefined` (now, in Day.js).
- **A text that does not match its format**, or has something behind it.
- **Units in the singular or short**: `'day'` and `'d'` are `'days'`.
- **`diff()` without a unit**: use `'milliseconds'`.
- **Amounts that are no number**: `add('1', 'days')`.

```javascript
const dayjs = require('dayjs');

dayjs('no date').isValid();                     // false
dayjs('no date').format('YYYY-MM-DD');          // 'Invalid Date'
kk_date.isValid('no date', 'YYYY-MM-DD', true); // false
new kk_date('no date');                         // throws 'Invalid Date'

// was: const date = dayjs(text, 'DD.MM.YYYY', true); return date.isValid() ? date : null;
function readDate(text) {
	try {
		return new kk_date(text, 'DD.MM.YYYY', { strict: true });
	} catch {
		return null;
	}
}
readDate('31.02.2026'); // null
readDate('29.12.2026').format('YYYY-MM-DD'); // '2026-12-29'
```

## What to Write Instead

`kk_date` is the immutable class here. `date` and `other` are dates, `text` is `'2024-08-23 10:30'`, `ms` a number of
milliseconds and `seconds` one of seconds.

| Day.js | kk-date |
|--------|---------|
| `dayjs(text)` | `new kk_date(text)` |
| `dayjs('23.08.2024', 'DD.MM.YYYY')` | `new kk_date('23.08.2024', 'DD.MM.YYYY')` |
| `dayjs('23.08.2024', 'DD.MM.YYYY', true)` | `new kk_date('23.08.2024', 'DD.MM.YYYY', { strict: true })` |
| `dayjs('23.08.2024', 'DD.MM.YYYY', true).isValid()` | `kk_date.isValid('23.08.2024', 'DD.MM.YYYY', true)` |
| `dayjs(ms)` | `new kk_date(new Date(ms))` |
| `dayjs.unix(seconds)` | `new kk_date(seconds)` |
| `date.add(1, 'day')` | `date.add(1, 'days')` |
| `date.subtract(1, 'month')` | `date.add(-1, 'months')` |
| `date.startOf('day')` | `date.startOf('days')` |
| `date.endOf('month')` | `date.endOf('months')` |
| `date.startOf('isoWeek')` | `date.config({ weekStartDay: 1 }).startOf('weeks')` |
| `date.set('hour', 9).set('minute', 30)` | `date.set('hours', 9).set('minutes', 30)` |
| `date.year(2025)` | `date.set('years', 2025)` |
| `date.month(0)` | `date.set('months', 0)` |
| `date.date(15)` | `date.set('days', 15)` |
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
| `date.diff(other)` | `other.diff(date, 'milliseconds')` |
| `date.diff(other, 'day')` | `other.diff(date, 'days')` |
| `date.diff(other, 'hour', true)` | `other.diff(date, 'hours', true)` |
| `date.isBefore(other)` | `date.isBefore(other)` |
| `date.isSame(other, 'month')` | `date.isBetween(other, other, 'months')` |
| `date.isBefore(other, 'day')` | `date.isBefore(other.startOf('days'))` |
| `date.isAfter(other, 'day')` | `date.isAfter(other.endOf('days'))` |
| `other.isBetween(date, date)` | `other.isAfter(date) && other.isBefore(date)` |
| `dayjs.max(date, other)` | `date.isAfter(other) ? date : other` |
| `date.format('YYYY-MM-DD HH:mm')` | `date.format('YYYY-MM-DD HH:mm')` |
| `date.format()` | `date.format()` |
| `date.valueOf()` | `date.valueOf()` |
| `date.unix()` | `date.format('X')` |
| `date.toDate()` | `date.getDate()` |
| `date.toISOString()` | `date.toISOString()` |
| `JSON.stringify(date)` | `JSON.stringify(date)` |
| `dayjs.duration(90, 'minutes').asHours()` | `kk_date.duration(90, 'minutes').asHours()` |
| `dayjs.duration(90, 'minutes').minutes()` | `kk_date.duration(90, 'minutes').minutes` |
| `dayjs.isDayjs(date)` | `date instanceof kk_date` |

Months count from 0 in both.

## Plugins You No Longer Need

Everything is built in: `utc`, `timezone`, `customParseFormat`, `isBetween`, `isSameOrBefore`, `isSameOrAfter`, `isoWeek`,
`weekOfYear`, `weekYear`, `dayOfYear`, `quarterOfYear`, `relativeTime`, `advancedFormat` and the most used part of
`duration`. For `localizedFormat` (`L`, `LT`) use `toLocaleDateString()`, `toLocaleTimeString()` and `toLocaleString()`,
which take the options of `Intl`:

```javascript
const date = new kk_date('2026-12-29 14:30');
date.toLocaleDateString('en-US');                        // '12/29/2026' (was: format('L'))
date.toLocaleDateString('en-US', { dateStyle: 'long' }); // 'December 29, 2026' (was: format('LL'))
date.toLocaleDateString('de-DE', { dateStyle: 'long' }); // '29. Dezember 2026'
```

No language has to be loaded either (`require('dayjs/locale/tr')`).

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
| `dayjs.utc(text)` | `new kk_date(text, { timezone: 'UTC' })` |
| `date.tz(zone)` | `date.tz(zone)` |
| `date.tz(zone).format('YYYY-MM-DD HH:mm Z')` | `date.tz(zone).format('YYYY-MM-DD HH:mm Z')` |
| `date.utc()` | `date.tz('UTC')` |
| `date.tz(zone, true)` | `new kk_date(date.format('YYYY-MM-DD HH:mm:ss.SSS'), { timezone: zone })` |
| `date.utcOffset()` | `date.getTimezoneInfo().offset / 60000` |
| `dayjs.tz.guess()` | `kk_date.getUserTimezone()` |

**When the clocks change, results differ, and those of Day.js are wrong.** Its objects keep the offset they had. In New York the
clocks went forward on 10 March 2024, so noon was at `-04:00` that day:

```javascript
const dayjs = require('dayjs');
dayjs.extend(require('dayjs/plugin/utc'));
dayjs.extend(require('dayjs/plugin/timezone'));

const old = dayjs.tz('2024-03-09 12:00', 'America/New_York').add(1, 'day');
old.format('YYYY-MM-DD HH:mm Z'); // '2024-03-10 12:00 -05:00'

const date = new kk_date('2024-03-09 12:00', { timezone: 'America/New_York' }).add(1, 'days');
date.format('YYYY-MM-DD HH:mm Z'); // '2024-03-10 12:00 -04:00'
date.toISOString();                // '2024-03-10T16:00:00.000Z'
```

Which instant `old` is depends on the machine: 17:00 UTC on a server in UTC, an hour late, and 16:00 UTC on a computer in New York.
So a program can pass its tests at your desk and be wrong on the server. If your application has stored instants that were
calculated like this, they can be an hour off, and stay so after the change of the library. A test that compares both libraries on
such days shows differences: check them with `Temporal`, Luxon or a calendar, not with Day.js.

A time that occurs twice is the first one in kk-date (the second one in Day.js, in this example), and the option
`disambiguation` changes that:

```javascript
const twice = '2024-11-03 01:30';
new kk_date(twice, { timezone: 'America/New_York' }).format('HH:mm Z');                            // '01:30 -04:00'
new kk_date(twice, { timezone: 'America/New_York', disambiguation: 'later' }).format('HH:mm Z');   // '01:30 -05:00'
```

## What Has No Counterpart

- `from()`, `to()`, `calendar()` and `duration().humanize()` or `.format()`; `fromNow()` exists.
- Calculating with durations, and `duration('PT1H')`. A [duration](API-REFERENCE.md#durations) is a whole number of one unit,
  and `date.add(kk_date.duration(2, 'hours'))` adds it.
- Plugins of your own (`dayjs.extend()`), `updateLocale` and changed `thresholds`.
- `toObject()`, `toArray()`, eras, `buddhistEra`, and reading a text with a list of formats: try them one after the other
  with `kk_date.isValid()`.

## One File at a Time

Both libraries can live next to each other, and each takes the objects of the other, with the same instant:

```javascript
const dayjs = require('dayjs');

const old = dayjs('2026-12-29T10:30:00Z');
new kk_date(old).toISOString();                             // '2026-12-29T10:30:00.000Z'
new kk_date('2026-12-24').isBefore(old);                    // true
dayjs(new kk_date('2026-12-29T10:30:00Z')).toISOString();   // '2026-12-29T10:30:00.000Z'
```

The timezone of the object is not taken over: give it again with `tz()`. While both are there, a test can compare them with
dates of your own:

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
- [ ] `timezone`, `locale` and `weekStartDay` are set where the application starts.
- [ ] The two sides of every `diff()` are swapped, and it has a unit.
- [ ] `isSame()`, `isBefore()` and `isAfter()` have no unit any more.
- [ ] Every `isBetween()` may include its ends, or is written with `isAfter()` and `isBefore()`.
- [ ] Numbers are seconds with up to ten digits, or milliseconds with more; small ones are given as a `Date`.
- [ ] Units are in the plural, `subtract()` is `add()` with a minus.
- [ ] Code that asked `isValid()` catches the error, or asks `kk_date.isValid()` first.
- [ ] `L`, `LT` and the like are replaced, `h` without `A` is checked, text in templates is in brackets.
- [ ] Tests run in two timezones, with days on which the clocks change, and differences there were looked at one by one.
- [ ] `dayjs`, its plugins and its language files are gone.
