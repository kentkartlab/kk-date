# kk-date and Temporal

`Temporal` is the new date API of JavaScript itself. This page says what it does better, what kk-date does better, and how to
use both: they are no opponents, and kk-date takes and gives the objects of Temporal.

- [Which One?](#which-one)
- [Side by Side](#side-by-side)
- [The Same Task in Both](#the-same-task-in-both)
- [Where Results Differ](#where-results-differ)
- [Using Both](#using-both)

This page compares kk-date 5.3 with the standard as Node.js 26 has it. Its examples are run by the [tests](TESTING-GUIDE.md)
of kk-date.

## Which One?

**Take Temporal** if every engine you support has it, or you can load a polyfill, and you want

- types that keep apart what is different: a day without a time (a birthday), a time without a day (an alarm), an instant,
  and a time in a timezone;
- nanoseconds, or other calendars (Hebrew, Islamic, Japanese) to calculate in;
- durations as values, which can be added, rounded and written as ISO 8601;
- no dependency at all.

**Take kk-date** if you

- run where Temporal is missing. Firefox has it since version 139, Chrome since 144 and Node.js since 26;
  [caniuse.com](https://caniuse.com/temporal) has the present state;
- read texts that are not ISO 8601: `'23.08.2024'`, `'August 23, 2024'`, `'23 Ağustos 2024'`;
- print with templates (`'DD.MM.YYYY HH:mm'`), or say "3 days ago";
- handle many dates in a timezone: see the [Performance Guide](PERFORMANCE.md#date-intl-and-temporal);
- have code in the style of Moment.js.

There is nothing to lose by starting with one of them: an instant moves from one to the other [without a
change](#using-both).

## Side by Side

| | Temporal | kk-date |
|---|---|---|
| What an object is | one of eight types | an instant, shown in a timezone (like `Temporal.ZonedDateTime`) |
| Smallest unit | a nanosecond | a millisecond |
| Changes the object | never | `kk_date`: yes, [`kk_date.immutable`](API-REFERENCE.md#kk_dateimmutable): no |
| Reads | ISO 8601 and RFC 9557 | those, and most spellings people and programs use, in many languages |
| Prints | ISO 8601, `toLocaleString()` | those, and templates |
| Relative time | no | `fromNow()` |
| Calendars | all of `Intl` | the Gregorian one |
| Durations | `Temporal.Duration` | whole numbers of a unit |
| Months | 1 to 12 | 0 to 11 in `get()` and `set()`, as in `Date` |
| Texts that are no date | throw a `RangeError` | throw `'Invalid Date'` |
| Download | none, or a polyfill | [see the README](../README.md#benchmarks) |

## The Same Task in Both

```javascript
// noon in New York, and the same time of day after the clocks went forward
Temporal.ZonedDateTime.from('2024-03-09T12:00[America/New_York]').add({ days: 1 }).toString();
// '2024-03-10T12:00:00-04:00[America/New_York]'
new kk_date('2024-03-09T12:00[America/New_York]').tz('America/New_York').add(1, 'days').format(); // '2024-03-10T12:00:00-04:00'

// the days between two dates
Temporal.PlainDate.from('2026-12-24').until('2026-12-29').days; // 5
new kk_date('2026-12-24').diff('2026-12-29', 'days');           // 5

// the end of a month
Temporal.PlainDate.from('2024-02-10').daysInMonth;               // 29
new kk_date('2024-02-10').endOf('months').format('YYYY-MM-DD');  // '2024-02-29'

// a time that is skipped, or occurs twice: the option has the same name and values in both
const skipped = '2024-03-10T02:30';
Temporal.PlainDateTime.from(skipped).toZonedDateTime('America/New_York', { disambiguation: 'earlier' }).toInstant().toString(); // '2024-03-10T06:30:00Z'
new kk_date(skipped, { timezone: 'America/New_York', disambiguation: 'earlier' }).toISOString();                               // '2024-03-10T06:30:00.000Z'
```

## Where Results Differ

**A day that does not exist** is an error in a text for Temporal, and rolls over in kk-date unless `strict` is on:

```javascript
Temporal.PlainDate.from('2026-02-30');          // throws
new kk_date('2026-02-30').format('YYYY-MM-DD'); // '2026-03-02'
new kk_date('2026-02-30', { strict: true });    // throws 'Invalid Date'
```

**A calculation that ends at a time which occurs twice**: Temporal takes the first one (`'compatible'`), kk-date the one with
the offset the date had before, like Moment.js and Luxon. Both keep the time of day:

```javascript
const monday = '2024-11-04T01:30:00-05:00[America/New_York]';
Temporal.ZonedDateTime.from(monday).add({ days: -1 }).offset;                       // '-04:00'
new kk_date(monday).tz('America/New_York').add(-1, 'days').format('YYYY-MM-DD HH:mm Z'); // '2024-11-03 01:30 -05:00'
```

**Months between two dates** can differ by one near the end of a month. Temporal counts from the first date, kk-date from the
one with the later day of the month, like Moment.js (see [`diff()`](API-REFERENCE.md#diffdate-unit-is_decimal)).

**The week** starts on Monday in Temporal, and in kk-date on the day `weekStartDay` says, Sunday by default.

**A day without a time** does not exist in kk-date: `new kk_date('2026-12-29')` is midnight in the global timezone, so in
another timezone it can be the day before. For birthdays and holidays, keep the text or a `Temporal.PlainDate`, or read and
print them in the same timezone.

## Using Both

The constructor, the comparisons and `diff()` take the objects of Temporal and their texts. `toTemporalInstant()` is the way
back:

```javascript
const instant = Temporal.Instant.from('2026-12-29T10:30:00Z');
new kk_date(instant).format('DD.MM.YYYY HH:mm');                                                // '29.12.2026 10:30'
new kk_date(Temporal.PlainDate.from('2026-12-29')).format('dddd');                              // 'Tuesday'
new kk_date('2026-12-24').isBefore(instant);                                                    // true
new kk_date('29.12.2026 10:30').toTemporalInstant().toZonedDateTimeISO('Asia/Tokyo').toString(); // '2026-12-29T19:30:00+09:00[Asia/Tokyo]'
```

- A `PlainDate` and a `PlainDateTime` are read in the global timezone, or that of the option `timezone`, like a text without
  an offset. A `PlainTime` is a time of today.
- A `ZonedDateTime` keeps its instant, not its timezone: give it with `tz()`.
- What is smaller than a millisecond is lost.
- `toTemporalInstant()` needs an engine with Temporal, or a polyfill that sets `globalThis.Temporal`. Everything else works
  without.
