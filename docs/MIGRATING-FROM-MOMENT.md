# Migrating from Moment.js to kk-date

Most calls have the same name, and `format()` takes the same tokens. What needs care are the few calls that run in both
libraries and give another result: they are [listed below](#same-call-other-result), and should be searched for first.

- [Before You Start](#before-you-start)
- [Same Call, Other Result](#same-call-other-result)
- [What Throws](#what-throws)
- [What to Write Instead](#what-to-write-instead)
- [Timezones](#timezones)
- [Formats and Languages](#formats-and-languages)
- [What Has No Counterpart](#what-has-no-counterpart)
- [One File at a Time](#one-file-at-a-time)
- [Checklist](#checklist)

This guide compares kk-date 5.3 with Moment.js 2.31 and Moment Timezone 0.6. Its examples and tables are run with all of them
by the [tests](TESTING-GUIDE.md) of kk-date.

## Before You Start

Moment.js is a finished project: it still works, but its authors [advise against
it](https://momentjs.com/docs/#/-project-status/) for new code. kk-date is close to it, much [faster](PERFORMANCE.md), and
has timezones without `moment-timezone` and its data. It may not be for you if you

- support Node.js before 22, or Internet Explorer;
- need the smallest download in a browser: with all languages for reading, kk-date is larger than Moment.js (see the
  [sizes](../README.md#benchmarks));
- use something that [has no counterpart](#what-has-no-counterpart).

```bash
npm install kk-date
```

Set the defaults once, where your application starts:

```js
const kk_date = require('kk-date');

kk_date.config({
	timezone: 'Europe/Istanbul', // was: moment.tz.setDefault('Europe/Istanbul')
	locale: 'tr',                // was: moment.locale('tr')
	weekStartDay: 1,             // Monday. In Moment.js, the language decides
	strict: true,                // 30 February is no date, as in Moment.js
});
```

This finds the calls to look at. The first line is for the calls that change their result without an error:

```bash
grep -rnE "\.(diff|isSame|isBefore|isAfter|isBetween|isSameOrBefore|isSameOrAfter|startOf|endOf|isValid)\(" src
grep -rnE "\.(subtract|toDate|unix|year|month|date|day|hour|minute|second|week|isoWeek|isoWeekday|calendar|humanize|locale|utc|local)\(" src
grep -rnE "moment(\.\w+)*\(" src
```

With TypeScript, the compiler finds most of them: units in the singular, methods that do not exist, a unit for `isSame()`,
and a `diff()` without one. It does not find a `diff()` whose sides are not swapped.

## Same Call, Other Result

None of these gives an error. **Check every place where you use them.**

**`diff()` counts the other way round.** Moment.js asks how far the argument lies behind, kk-date how far it lies ahead:

```javascript
const moment = require('moment');

moment('2026-12-29').diff('2026-12-24', 'days');      // 5
new kk_date('2026-12-24').diff('2026-12-29', 'days'); // 5
```

**`isSame()`, `isBefore()` and `isAfter()` compare instants, and take no unit.** A second argument is ignored:

```javascript
const moment = require('moment');

moment('2026-12-29 09:00').isSame('2026-12-29 17:00', 'day');                             // true
new kk_date('2026-12-29 09:00').isSame('2026-12-29 17:00', 'days');                       // false
new kk_date('2026-12-29 09:00').isBetween('2026-12-29 17:00', '2026-12-29 17:00', 'days'); // true (the same day)
```

**`isBetween()` includes both ends**, and has no fourth argument (`'()'`, `'[)'`):

```javascript
const moment = require('moment');

moment('2026-12-24').isBetween('2026-12-24', '2026-12-29');      // false
new kk_date('2026-12-24').isBetween('2026-12-24', '2026-12-29'); // true
```

**A number of up to ten digits is seconds**, not milliseconds. Milliseconds that small, those until April 1970, need a
`Date`:

```javascript
const moment = require('moment');

moment(1724409045).utc().year();                               // 1970
new kk_date(1724409045).tz('UTC').get('years');                // 2024
new kk_date(new Date(1724409045)).tz('UTC').get('years');      // 1970
```

**A day that does not exist rolls over**, unless `strict` is on, as in the configuration above:

```javascript
const moment = require('moment');

moment('2026-02-30').isValid();                            // false
new kk_date('2026-02-30').format('YYYY-MM-DD');            // '2026-03-02'
new kk_date('2026-02-30', { strict: true });               // throws 'Invalid Date'
```

**The week starts on Sunday in every language.** `moment.locale('tr')` makes it Monday; kk-date only listens to
`weekStartDay`:

```javascript
const thursday = new kk_date('2026-12-31');
thursday.clone().startOf('weeks').format('YYYY-MM-DD');                              // '2026-12-27'
thursday.clone().config({ weekStartDay: 1 }).startOf('weeks').format('YYYY-MM-DD'); // '2026-12-28'
```

**`get('days')` is the day of the month.** In Moment.js, `get('days')` is the weekday, and `get('date')` the day of the
month.

**`h` and `hh` print AM or PM**, also when the template has no `A`:

```javascript
const moment = require('moment');

moment('2026-12-29 14:30').format('h:mm');      // '2:30'
new kk_date('2026-12-29 14:30').format('h:mm'); // '2:30 PM'
```

**Dates with dots, dashes or spaces are day first** when no format is given. Moment.js hands such a text to `Date`, which
reads the month first:

```javascript
new kk_date('4.1.2026').format('YYYY-MM-DD'); // '2026-01-04' (1 April for Moment.js in Node.js)
new kk_date('4/1/2026').format('YYYY-MM-DD'); // '2026-04-01' (with slashes, both read the month first)
```

**`fromNow()` uses other words**: "1 hour ago" is "an hour ago" in Moment.js, and "yesterday" is "a day ago". The words are
those of `Intl`.

What does not change: `add()`, `startOf()` and the like **change the object** in both. If that was a source of errors, now is
the time for [`kk_date.immutable`](API-REFERENCE.md#kk_dateimmutable), where they return a new one.

## What Throws

These are easier, because the first run shows them.

- **What is no date.** Moment.js gives an object whose `isValid()` is `false`; kk-date throws `'Invalid Date'`. That includes
  `null`, `undefined` (now, in Moment.js), and arrays and objects of fields.
- **A text that does not match its format.** Moment.js skips what it does not know, unless it is strict.
- **Units in the singular or short**: `'day'` and `'d'` are `'days'`.
- **Amounts that are no number**: `add('1', 'days')`, `add({ days: 1 })`.
- **The localized formats alone** (`format('L')`). Next to other tokens their letters are printed.

```javascript
const moment = require('moment');

moment('no date', 'YYYY-MM-DD').isValid();        // false
kk_date.isValid('no date', 'YYYY-MM-DD', true);   // false
new kk_date('no date');                           // throws 'Invalid Date'

// was: const date = moment(text, 'DD.MM.YYYY', true); return date.isValid() ? date : null;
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

`date` and `other` are dates, `text` is `'2024-08-23 10:30'`, `ms` a number of milliseconds and `seconds` one of seconds.

| Moment.js | kk-date |
|-----------|---------|
| `moment(text)` | `new kk_date(text)` |
| `moment('23.08.2024', 'DD.MM.YYYY')` | `new kk_date('23.08.2024', 'DD.MM.YYYY')` |
| `moment('23.08.2024', 'DD.MM.YYYY', true)` | `new kk_date('23.08.2024', 'DD.MM.YYYY', { strict: true })` |
| `moment('23.08.2024', 'DD.MM.YYYY', true).isValid()` | `kk_date.isValid('23.08.2024', 'DD.MM.YYYY', true)` |
| `moment(ms)` | `new kk_date(new Date(ms))` |
| `moment.unix(seconds)` | `new kk_date(seconds)` |
| `moment([2024, 7, 23])` | `new kk_date(new Date(2024, 7, 23))` |
| `date.clone()` | `date.clone()` |
| `date.add(1, 'day')` | `date.add(1, 'days')` |
| `date.subtract(1, 'month')` | `date.add(-1, 'months')` |
| `date.add({ days: 1, hours: 2 })` | `date.add(1, 'days').add(2, 'hours')` |
| `date.startOf('day')` | `date.startOf('days')` |
| `date.endOf('month')` | `date.endOf('months')` |
| `date.startOf('isoWeek')` | `date.config({ weekStartDay: 1 }).startOf('weeks')` |
| `date.year(2025)` | `date.set('years', 2025)` |
| `date.month(0)` | `date.set('months', 0)` |
| `date.date(15)` | `date.set('days', 15)` |
| `date.set({ hour: 9, minute: 30 })` | `date.set('hours', 9).set('minutes', 30)` |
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
| `date.diff(other, 'days')` | `other.diff(date, 'days')` |
| `date.diff(other, 'hours', true)` | `other.diff(date, 'hours', true)` |
| `date.isBefore(other)` | `date.isBefore(other)` |
| `date.isSame(other, 'month')` | `date.isBetween(other, other, 'months')` |
| `date.isBefore(other, 'day')` | `date.isBefore(other.clone().startOf('days'))` |
| `date.isAfter(other, 'day')` | `date.isAfter(other.clone().endOf('days'))` |
| `other.isBetween(date, date)` | `other.isAfter(date) && other.isBefore(date)` |
| `moment.max(date, other)` | `date.isAfter(other) ? date : other` |
| `date.format('YYYY-MM-DD HH:mm')` | `date.format('YYYY-MM-DD HH:mm')` |
| `date.format()` | `date.format()` |
| `date.valueOf()` | `date.valueOf()` |
| `date.unix()` | `date.format('X')` |
| `date.toDate()` | `date.getDate()` |
| `date.toISOString()` | `date.toISOString()` |
| `JSON.stringify(date)` | `JSON.stringify(date)` |
| `moment.duration(90, 'minutes').asHours()` | `kk_date.duration(90, 'minutes').asHours()` |
| `moment.duration(90, 'minutes').minutes()` | `kk_date.duration(90, 'minutes').minutes` |
| `moment.isMoment(date)` | `date instanceof kk_date` |

`daysInMonth()` and `isoWeek` change the date in kk-date: `clone()` it first if you still need it. Months count from 0 in
both.

## Timezones

Without a plugin and without data to load: kk-date asks the engine. `zone` is `'America/New_York'`.

| Moment.js | kk-date |
|-----------|---------|
| `moment.tz(text, zone)` | `new kk_date(text, { timezone: zone })` |
| `moment.utc(text)` | `new kk_date(text, { timezone: 'UTC' })` |
| `date.tz(zone)` | `date.tz(zone)` |
| `date.tz(zone).format('YYYY-MM-DD HH:mm Z')` | `date.tz(zone).format('YYYY-MM-DD HH:mm Z')` |
| `date.utc()` | `date.tz('UTC')` |
| `date.tz(zone, true)` | `new kk_date(date.format('YYYY-MM-DD HH:mm:ss.SSS'), { timezone: zone })` |
| `date.utcOffset()` | `date.getTimezoneInfo().offset / 60000` |
| `date.tz(zone).isDST()` | `date.tz(zone).isDST()` |

The timezone of the user, `moment.tz.guess()`, is `kk_date.getUserTimezone()`. A text without a timezone is read in the
global one, a text with an offset is an instant, in both. The next table is about the times at which the clocks change; more
is in the [Timezone Guide](TIMEZONE-GUIDE.md#times-that-occur-twice-or-never).

| | Moment.js | kk-date |
|---|---|---|
| A time that does not exist, or exists twice | later by the hour that is missing; the first one | the same, or as the option `disambiguation` says |
| Midnight on a day without one (Santiago, 8 September 2024) | shows `00:00`, a time that was skipped | `01:00`, when the day began |
| `isDST()` after a country has kept its summer time | `true` until the end of the year | `false`: it is the standard time now |

```javascript
const moment = require('moment-timezone');

const noon = '2024-09-08T15:00:00Z';
moment.tz(noon, 'America/Santiago').startOf('day').format('YYYY-MM-DD HH:mm');       // '2024-09-08 00:00'
new kk_date(noon).tz('America/Santiago').startOf('days').format('YYYY-MM-DD HH:mm'); // '2024-09-08 01:00'
```

## Formats and Languages

- The [tokens](FORMATTING-GUIDE.md#tokens) are those of Moment.js, and `[text in brackets]` works as before. Only `h` and
  `hh` differ, see [above](#same-call-other-result), and `z`: it is the short name of `Intl`, for Athens `GMT+3` instead of
  `EEST`.
- **`L`, `LL`, `LT` and the like do not exist.** Use `toLocaleDateString()`, `toLocaleTimeString()` and `toLocaleString()`,
  which take the options of `Intl`:

```javascript
const date = new kk_date('2026-12-29 14:30');
date.toLocaleDateString('en-US');                                               // '12/29/2026' (was: format('L'))
date.toLocaleDateString('en-US', { dateStyle: 'long' });                        // 'December 29, 2026' (was: format('LL'))
date.toLocaleDateString('de-DE', { dateStyle: 'long' });                        // '29. Dezember 2026'
```

- No language has to be loaded (`require('moment/locale/tr')`). Names come from the engine and can differ a little from the
  lists of Moment.js. `config({ locale: 'tr' })` sets one for an instance, as `locale('tr')` does.
- A language is no argument when a text is read: names are read in every language. `moment(text, format, 'tr', true)` is `new
  kk_date(text, format, { strict: true })`.

## What Has No Counterpart

- `calendar()`, `from()`, `to()` and `duration().humanize()`; `fromNow()` exists.
- `add()` and `subtract()` of durations with each other, and `duration('PT1H')`. A [duration](API-REFERENCE.md#durations) is
  a whole number of one unit, and `date.add(kk_date.duration(2, 'hours'))` adds it.
- `moment.defineLocale()`, `updateLocale()`, `relativeTimeThreshold()` and `moment.fn`.
- `toObject()`, `toArray()`, `creationData()`, `parsingFlags()`.
- Eras, and reading a text with a list of formats: try them one after the other with `kk_date.isValid()`.

## One File at a Time

Both libraries can live next to each other. kk-date takes the objects of Moment.js wherever it wants a date, with the same
instant:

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
moment(date).isValid();                      // false
moment('2026-12-24').isBefore(date);         // false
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

- [ ] `timezone`, `locale`, `weekStartDay` and `strict` are set where the application starts.
- [ ] The two sides of every `diff()` are swapped.
- [ ] `isSame()`, `isBefore()` and `isAfter()` have no unit any more.
- [ ] Every `isBetween()` may include its ends, or is written with `isAfter()` and `isBefore()`.
- [ ] Numbers are seconds with up to ten digits, or milliseconds with more; small ones are given as a `Date`.
- [ ] Units are in the plural, `subtract()` is `add()` with a minus.
- [ ] Code that asked `isValid()` catches the error, or asks `kk_date.isValid()` first.
- [ ] `L`, `LT` and the like are replaced, `h` without `A` is checked.
- [ ] Moment.js gets no object of kk-date.
- [ ] Tests run in two timezones, with days on which the clocks change.
- [ ] `moment`, `moment-timezone` and their language files are gone from `package.json`.
