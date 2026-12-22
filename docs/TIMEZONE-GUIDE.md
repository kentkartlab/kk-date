# Timezone Guide

How kk-date reads, shows and calculates with timezones.

- [The Model](#the-model)
- [Calculations](#calculations)
- [Times that Occur Twice or Never](#times-that-occur-twice-or-never)
- [Recommendations](#recommendations)
- [Timezone Data](#timezone-data)

## The Model

An instance is an instant, with a timezone it is shown in. There are two settings:

- The **global timezone** (`kk_date.setTimezone()`, by default that of the system): texts without a timezone of their
  own are read in it, and dates are shown in it.
- The **timezone of an instance** (`tz()` or `config({ timezone })`): the instance is shown in it and calculates in it. It
  does not change the instant, so it comes too late to say how the text was meant.

To read a text in a timezone other than the global one, say so in the constructor. The instance is then shown in it, too:

```javascript
const appointment = new kk_date('2024-08-23 14:00', { timezone: 'America/New_York' });
appointment.toISOString();     // '2024-08-23T18:00:00.000Z'
appointment.format('HH:mm Z'); // '14:00 -04:00'
```

With the global timezone and `tz()`:

```javascript
kk_date.setTimezone('Europe/Istanbul');

const meeting = new kk_date('2024-08-23 10:00');  // 10:00 in Istanbul
meeting.toISOString();                            // '2024-08-23T07:00:00.000Z'
meeting.tz('America/New_York').format('HH:mm');   // '03:00'
meeting.tz('Asia/Tokyo').format('HH:mm Z');       // '16:00 +09:00'
meeting.toISOString();                            // '2024-08-23T07:00:00.000Z'
```

Texts with a timezone of their own, numbers and `Date` objects are instants: the global timezone does not change their
meaning.

```javascript
kk_date.setTimezone('America/New_York');
new kk_date('2024-08-23T10:00:00+03:00').format('YYYY-MM-DD HH:mm Z'); // '2024-08-23 03:00 -04:00'
```

`tz()` changes the instance. To keep several, use `date.clone().tz(…)`.

## Calculations

Days, weeks, months and years are units of the calendar: adding them keeps the time of day, also when the clocks change
in between. Hours, minutes, seconds and milliseconds are elapsed time. `set()`, `startOf()` and `endOf()` work on the
calendar.

```javascript
kk_date.setTimezone('America/New_York'); // the clocks go forward on 10 March 2024, 02:00 to 03:00
new kk_date('2024-03-09 12:00').add(1, 'days').format('YYYY-MM-DD HH:mm');   // '2024-03-10 12:00'
new kk_date('2024-03-09 12:00').add(24, 'hours').format('YYYY-MM-DD HH:mm'); // '2024-03-10 13:00'
new kk_date('2024-03-09 12:00').diff('2024-03-10 12:00', 'days');            // 1
new kk_date('2024-03-09 12:00').diff('2024-03-10 12:00', 'hours');           // 23
```

- A result in the hour that is skipped moves forward by the gap: 02:30 becomes 03:30.
- A result in the hour that occurs twice stays on the side of the change it came from. (`startOf()` in days to years takes
  the first midnight when there are two, as in Cuba.)
- Where the clocks change at midnight (Chile, Lebanon, Cuba), a day can start at 01:00, and `startOf('days')` says so.

```javascript
kk_date.setTimezone('America/New_York');
new kk_date('2024-03-09 02:30').add(1, 'days').format('HH:mm Z');   // '03:30 -04:00'
new kk_date('2024-11-04 01:30').add(-1, 'days').format('HH:mm Z');  // '01:30 -05:00' (from the winter side)
new kk_date('2024-11-02 01:30').add(1, 'days').format('HH:mm Z');   // '01:30 -04:00' (from the summer side)

kk_date.setTimezone('America/Santiago');
new kk_date('2024-09-08 12:00').startOf('days').format('YYYY-MM-DD HH:mm'); // '2024-09-08 01:00'
```

## Times that Occur Twice or Never

When the clocks go back, an hour occurs twice; when they go forward, one is skipped. For a text in such an hour the
option `disambiguation` says which instant is meant, with the names and the meaning of Temporal:

| `disambiguation` | Occurs twice | Is skipped |
|------------------|--------------|------------|
| `'compatible'` (default) | the first one | forward by the gap |
| `'earlier'` | the first one | back by the gap |
| `'later'` | the second one | forward by the gap |
| `'reject'` | throws | throws |

```javascript
kk_date.setTimezone('Europe/London'); // back on 25 October 2026, 02:00 to 01:00
new kk_date('2026-10-25 01:30').toISOString();                              // '2026-10-25T00:30:00.000Z'
new kk_date('2026-10-25 01:30', { disambiguation: 'later' }).toISOString(); // '2026-10-25T01:30:00.000Z'
new kk_date('2026-10-25 01:30', { disambiguation: 'reject' });              // throws 'Invalid Date: 2026-10-25 01:30:00 occurs twice in Europe/London'
```

`kk_date.config({ disambiguation })` sets it for every text. It has no effect on inputs that are instants, nor on
calculations.

## Recommendations

- **Store and send instants**: `toISOString()`, a timestamp, or a `Date`. Keep the name of the timezone next to them where
  the local time matters, as for an appointment.
- **Set the global timezone of a server** to the one its texts are in, instead of relying on the machine. For texts in
  another one, use the option `timezone`.
- **Use the names of the IANA database** (`America/New_York`). `EST` is not New York but a fixed offset, without daylight
  saving time:

```javascript
new kk_date('2024-08-23T18:00:00Z').tz('EST').format('HH:mm');              // '13:00'
new kk_date('2024-08-23T18:00:00Z').tz('America/New_York').format('HH:mm'); // '14:00'
```

## Timezone Data

The rules come from the engine (`Intl`); kk-date contains none. Engines of different age can therefore disagree about
changes that were decided recently, or about the future. In Node.js, `process.versions.tz` is the version of the data.

Before the introduction of standard time, offsets are the local mean time with seconds; `Z` shows whole minutes.

**An error of V8 13.6 and later** (Node.js 24, Chrome 136): the local time of `Date` can be wrong in a daylight saving period
of a few days, when dates on both sides of it have been used before (Recife in October 2000, Gaza in October 2040).
kk-date uses `Date` for calculations and texts in the timezone of the system, so this error is in its results there. Other
timezones are not affected, nor is the display of timestamps, `Date` objects and texts with a timezone.

**React Native with Hermes**: its `Date` applies the present standard offset of the system timezone to every date, so that all
dates in Istanbul before 2016 are an hour off. kk-date does not use the local time of `Date` there, but `Intl`. Older
versions of Hermes have no `longOffset` in `Intl.DateTimeFormat`; the offset is then calculated from the displayed time.
