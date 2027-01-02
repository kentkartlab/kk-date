# kk-date and Temporal

`Temporal` is the new date API of JavaScript itself. This page says what it does better, what kk-date does better, and how to
use both: they are no opponents, and kk-date takes and gives the objects of Temporal.

- [Which One?](#which-one)
- [Side by Side](#side-by-side)
- [The Same Task in Both](#the-same-task-in-both)
- [Where Results Differ](#where-results-differ)
- [Using Both](#using-both)

This page compares kk-date 6.0 with the standard as Node.js 26 has it. Its examples are run by the [tests](TESTING-GUIDE.md)
of kk-date.

## Which One?

**Take Temporal** if every engine you support has it, or you can load a polyfill, and you want

- types that keep apart what is different: a day without a time (a birthday), a time without a day (an alarm), an instant,
  and a time in a timezone;
- durations as values: differences in several units ("2 years, 4 months and 6 days"), sums, rounding to a quarter of an hour,
  ISO 8601;
- nanoseconds, or other calendars (Hebrew, Islamic, Japanese) to calculate in;
- texts that keep the name of the timezone, or the next clock change of one;
- no dependency at all.

**Take kk-date** if you

- run where Temporal is missing. Firefox has it since version 139, Chrome since 144 and Node.js since 26;
  [caniuse.com](https://caniuse.com/temporal) has the present state;
- read texts that are not ISO 8601 (`'23.08.2024'`, `'August 23, 2024'`, `'23 Ağustos 2024'`), or check them against a
  format;
- print with templates (`'DD.MM.YYYY HH:mm'`), or say "3 days ago";
- need the start and end of weeks, months and quarters, or the list of the days between two dates;
- handle many dates in a timezone. For single days far apart Temporal is faster, see the
  [Performance Guide](PERFORMANCE.md#new-days);
- have code in the style of Moment.js.

You can start with one of them: an instant moves from one to the other, [to the millisecond](#using-both).

## Side by Side

| | Temporal | kk-date |
|---|---|---|
| What an object is | one of eight types | an instant, shown in a timezone (like `Temporal.ZonedDateTime`) |
| Smallest unit | a nanosecond | a millisecond |
| Changes the object | never | `kk_date`: yes, [`kk_date.immutable`](API-REFERENCE.md#kk_dateimmutable): no |
| Reads | ISO 8601 dates and times, and RFC 9557 | those, weeks (`2024-W34-5`), and most spellings people and programs use, in many languages |
| Prints | ISO 8601 and RFC 9557 (with the name of the timezone), `toLocaleString()` | ISO 8601 with the offset, `toLocaleString()`, and templates |
| `JSON.stringify()` | keeps the timezone of a `ZonedDateTime` | the instant in UTC |
| Relative time | no | `fromNow()` |
| Calendars | most of `Intl` | the Gregorian one |
| Durations | `Temporal.Duration` | `kk_date.duration()`: a length of time in one unit, split into parts, with 31 days for a month |
| Comparing | `compare()`, `equals()`; `<` throws | `isBefore()`, `isSame()`, `<`, `-` |
| Months | 1 to 12 | 0 to 11 in `get()` and `set()`, as in `Date` |
| Texts that are no date | throw a `RangeError` | throw `'Invalid Date'` |
| Download | none, or a polyfill (20 to 50 KB) | [see the README](../README.md#benchmarks) (more) |

## The Same Task in Both

```javascript
// noon in New York, and the same time of day after the clocks went forward
const noon = '2024-03-09T12:00[America/New_York]';
Temporal.ZonedDateTime.from(noon).add({ days: 1 }).toString(); // '2024-03-10T12:00:00-04:00[America/New_York]'
new kk_date(noon).tz('America/New_York').add(1, 'days').format(); // '2024-03-10T12:00:00-04:00'

// the days between two dates
Temporal.PlainDate.from('2026-12-24').until('2026-12-29').days; // 5
new kk_date('2026-12-24').diff('2026-12-29', 'days');           // 5

// the end of a month
Temporal.PlainDate.from('2024-02-10').daysInMonth;               // 29
new kk_date('2024-02-10').endOf('months').format('YYYY-MM-DD');  // '2024-02-29'

// a time that is skipped, or occurs twice: the option has the same name and values in both
const skipped = '2024-03-10T02:30';
const zone = 'America/New_York';
Temporal.PlainDateTime.from(skipped).toZonedDateTime(zone, { disambiguation: 'earlier' }).toInstant().toString(); // '2024-03-10T06:30:00Z'
new kk_date(skipped, { timezone: zone, disambiguation: 'earlier' }).toISOString();                               // '2024-03-10T06:30:00.000Z'
```

## Where Results Differ

**Texts of days and times that do not exist** are an error for Temporal. kk-date lets days (without a format or with a predefined one) and the hours
24 to 29 (only 24:00 behind a `T`) roll over unless `strict` is on, and takes a month above 12 for the day, also with `strict`:

```javascript
Temporal.PlainDate.from('2026-02-30');                         // throws
new kk_date('2026-02-30').format('YYYY-MM-DD');                // '2026-03-02'
new kk_date('2026-02-30', { strict: true });                   // throws 'Invalid Date'
new kk_date('2026-08-23 25:30').format('YYYY-MM-DD HH:mm');    // '2026-08-24 01:30'
new kk_date('2026-13-01').format('YYYY-MM-DD');                // '2026-01-13'
```

**Setting a field to a value that does not exist**: `with()` takes the last one that does, `set()` rolls over. (Adding months
takes the last day of the month in both.)

```javascript
Temporal.PlainDate.from('2024-02-10').with({ day: 31 }).toString();   // '2024-02-29'
new kk_date('2024-02-10').set('days', 31).format('YYYY-MM-DD');       // '2024-03-02'
```

**Months and years between two dates** can differ by one at the end of a month. From 31 January to 29 February is a month for
kk-date, as for Moment.js: `add(1, 'months')` leads there. For Temporal it is 29 days, because no 31st was reached. In the
same way, who was born on 29 February is a year older on 28 February for kk-date, and on 1 March for Temporal:

```javascript
Temporal.PlainDate.from('2024-01-31').until('2024-02-29', { largestUnit: 'months' }).months; // 0
new kk_date('2024-01-31').diff('2024-02-29', 'months');                                      // 1
```

**Days between two times** can differ by one when one of them falls into the hour that is skipped or occurs twice. kk-date
compares the two clocks, Temporal also the instants. And decimal months and years (`diff(…, true)`, `total()`) differ behind
the point.

**Adding days, weeks, months or years that ends at a time which occurs twice**: Temporal takes the first one, kk-date the one
with the offset the date had before, like Moment Timezone and Luxon. Both keep the time of day:

```javascript
const monday = '2024-11-04T01:30:00-05:00[America/New_York]';
Temporal.ZonedDateTime.from(monday).add({ days: -1 }).offset;                            // '-04:00'
new kk_date(monday).tz('America/New_York').add(-1, 'days').format('YYYY-MM-DD HH:mm Z'); // '2024-11-03 01:30 -05:00'
```

**A duration** is added in the same way: `add(kk_date.duration(1, 'days'))` leads to the next day at the same time,
`add(kk_date.duration(24, 'hours'))` is elapsed time. But `add()` does not take a `Temporal.Duration`.

**The week** starts on Monday in Temporal, and in kk-date on the day `weekStartDay` says, Sunday by default. The number of
the ISO week, `weekOfYear`, is the token `W` whatever it says.

**A day without a time** does not exist in kk-date: `new kk_date('2026-12-29')` is midnight in the global timezone, so in
another timezone it can be the day before. For birthdays and holidays, keep the text or a `Temporal.PlainDate`, or read and
print them in the same timezone. For an age, read both dates in UTC (see
[Advanced Usage](ADVANCED-USAGE.md#dates-without-a-time-ages-passes-loops)).

## Using Both

The constructor, the comparisons and `diff()` take the objects of Temporal that name a date or a time, and their texts.
`toTemporalInstant()` is the way back:

```javascript
const instant = Temporal.Instant.from('2026-12-29T10:30:00Z');
new kk_date(instant).format('DD.MM.YYYY HH:mm');                                                 // '29.12.2026 10:30'
new kk_date(Temporal.PlainDate.from('2026-12-29')).format('dddd');                               // 'Tuesday'
new kk_date('2026-12-24').isBefore(instant);                                                     // true

const zoned = Temporal.ZonedDateTime.from('2026-12-29T19:30[Asia/Tokyo]');
const date = new kk_date(zoned).tz(zoned.timeZoneId);
date.format('YYYY-MM-DD HH:mm');                                                                 // '2026-12-29 19:30'
date.toTemporalInstant().toZonedDateTimeISO('Asia/Tokyo').toString();                            // '2026-12-29T19:30:00+09:00[Asia/Tokyo]'
Temporal.PlainDate.from(date.format('YYYY-MM-DD')).toString();                                   // '2026-12-29'
```

- **A `ZonedDateTime` and a text in brackets keep their instant, not their timezone**: give it with `tz()`, as above.
- A `PlainDate` and a `PlainDateTime` are read in the global timezone, or that of the option `timezone`, like a text without
  an offset. A `PlainYearMonth` is its first day, a `PlainTime` a time of today. In `diff()` and the comparisons it is always
  the global timezone, also when the date has another one. Then give `new kk_date(plainDate, { timezone })`:

```javascript
const eve = new kk_date('2026-12-24', { timezone: 'America/New_York' });
const plainDate = Temporal.PlainDate.from('2026-12-29');
eve.diff(plainDate, 'days');                                              // 4 (midnight of the global timezone, UTC)
eve.diff(new kk_date(plainDate, { timezone: 'America/New_York' }), 'days'); // 5
```

- A `PlainMonthDay` and a `Duration` name no date, and throw `'Invalid Date'`.
- What is smaller than a millisecond is lost.
- `toTemporalInstant()` needs `globalThis.Temporal`. A polyfill such as `@js-temporal/polyfill` does not set it by itself:
  assign it, or write `Temporal.Instant.fromEpochMilliseconds(date.getTime())`. Everything else works without.
