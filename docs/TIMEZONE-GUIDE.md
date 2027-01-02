# Timezone Guide

How kk-date reads, shows and calculates with timezones.

- [The Model](#the-model)
- [Calculations](#calculations)
- [Times that Occur Twice or Never](#times-that-occur-twice-or-never)
- [Daylight Saving Time](#daylight-saving-time)
- [Names of Timezones](#names-of-timezones)
- [Recommendations](#recommendations)
- [When the Timezone of the System Changes](#when-the-timezone-of-the-system-changes)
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
new kk_date('2024-08-23T10:00[Europe/Istanbul]').format('YYYY-MM-DD HH:mm Z'); // '2024-08-23 03:00 -04:00'
```

The name of the timezone in brackets, as `Temporal.ZonedDateTime` and java.time write it, is described in the
[API Reference](API-REFERENCE.md#iso-8601-and-other-notations).

A timezone can also be in words. An offset, `UTC`, `GMT` and the abbreviations of the United States are read, with and without
parentheses, and `TSİ`, the time of Turkey, without them. Behind a date, every other one has to be between parentheses. The text is then only right
where this is the timezone it is read in, and invalid everywhere else:

```javascript
new kk_date('2024-08-23 10:00 (GMT+3)').toISOString();                               // '2024-08-23T07:00:00.000Z'
new kk_date('2024-08-23 10:00 (CEST)', { timezone: 'Europe/Berlin' }).toISOString(); // '2024-08-23T08:00:00.000Z'
new kk_date('2024-08-23 10:00 (CEST)', { timezone: 'Asia/Tokyo' });                  // throws 'Invalid Date'
new kk_date('2024-08-23 10:00 CEST', { timezone: 'Europe/Berlin' });                 // throws 'Invalid Date'
```

What is not certainly a timezone is skipped, like every other remark: `'(IST)'` is also an airport. The
[API Reference](API-REFERENCE.md#dates-that-do-not-exist-texts-that-are-no-dates) has the details.

The abbreviations `EST`, `CST`, `MST`, `PST` and those of their summer time are the American ones, except between parentheses in a timezone
that has one of them itself: `'2024-08-23 10:00 (CST)'` is the time of Shanghai when it is read there, `'2024-08-23 10:00 CST'` that of Chicago.

A program that writes dates for another one should not leave this open: use `toISOString()`, or `format()` with an offset (`Z`).

`tz()` changes the instance. To keep several, use `date.clone().tz(…)`.

## Calculations

Days, weeks, months, quarters and years are units of the calendar: adding them keeps the time of day, also when the clocks
change in between. Hours, minutes, seconds and milliseconds are elapsed time. `set()`, `startOf()` and `endOf()` work on the
calendar. Leap seconds are not counted, as in `Date`. (How they are read: [ISO 8601](API-REFERENCE.md#iso-8601-and-other-notations))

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
- Where the clocks change at midnight (Egypt, Lebanon, Chile, Cuba, the Azores), a day can start at 01:00, and `startOf('days')` says so. What is
  calculated from it stays at 01:00: see [Dates without a Time](ADVANCED-USAGE.md#dates-without-a-time-ages-passes-loops).
- Every instant is in exactly one day: the next one starts right after `endOf('days')`. Where the clocks went back to the
  evening before (St. John's until 2010, from 00:01 to 23:01), a day goes on until its last hour is over for the second
  time, and the minute before the change is a part of it. A text without a time is the first midnight, before the change: there, and in Goose Bay
  (until 2010), Moncton (until 2006), Casey (2010), Guam and Saipan (1969), and Phoenix and Creston (1944), its `startOf('days')` is therefore the day
  before, unless it is read with `disambiguation: 'later'`.
- An hour ends where the clocks change, too. On Lord Howe Island, where they go back by half an hour, and on the Chatham Islands, where they
  go back to a quarter to three, `startOf('hours')` can therefore be 01:30 or 02:45: the change. (For `moment.tz()`, Luxon and `round()` of
  Temporal, this hour starts at 01:00 or 02:00, before the change.)

```javascript
kk_date.setTimezone('America/New_York');
new kk_date('2024-03-09 02:30').add(1, 'days').format('HH:mm Z');   // '03:30 -04:00'
new kk_date('2024-11-04 01:30').add(-1, 'days').format('HH:mm Z');  // '01:30 -05:00' (from the winter side)
new kk_date('2024-11-02 01:30').add(1, 'days').format('HH:mm Z');   // '01:30 -04:00' (from the summer side)

kk_date.setTimezone('America/Santiago');
new kk_date('2024-09-08 12:00').startOf('days').format('YYYY-MM-DD HH:mm'); // '2024-09-08 01:00'

kk_date.setTimezone('America/St_Johns');
new kk_date('2010-11-06 12:00').endOf('days').format('YYYY-MM-DD HH:mm:ss Z');   // '2010-11-06 23:59:59 -03:30' (the second one)
new kk_date('2010-11-07 12:00').startOf('days').format('YYYY-MM-DD HH:mm:ss Z'); // '2010-11-07 00:00:00 -03:30'
new kk_date('2010-11-07').startOf('days').format('YYYY-MM-DD');                  // '2010-11-06' (this midnight is before the change)
new kk_date('2010-11-07', { disambiguation: 'later' }).startOf('days').format('YYYY-MM-DD'); // '2010-11-07'

kk_date.setTimezone('Australia/Lord_Howe'); // back on 7 April 2024, 02:00 to 01:30
new kk_date('2024-04-07 01:40').endOf('hours').format('HH:mm:ss Z');                              // '01:59:59 +11:00'
new kk_date('2024-04-07 01:40', { disambiguation: 'later' }).startOf('hours').format('HH:mm Z');  // '01:30 +10:30'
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
calculations. A text with the name of its timezone but no offset (`2026-10-25T01:30[Europe/London]`) is a wall clock there, for which
it decides, too.

A date without a time is the first moment of its day by default, as in Temporal. Some timezones skip midnight once a year, and the day begins at
the change: in Santiago at 01:00 on 8 September 2024, in Toronto at 00:30 on 31 March 1919 (the clocks went from 23:30 to 00:30). With one of the
other choices such a date is the time 00:00, like every other one in the gap: with `'reject'` it throws, and with `'earlier'` it is 23:00 of the
day before.

```javascript
kk_date.setTimezone('America/Toronto');
new kk_date('1919-03-31').format('YYYY-MM-DD HH:mm');                                // '1919-03-31 00:30'
new kk_date('1919-03-31 00:00').format('YYYY-MM-DD HH:mm');                          // '1919-03-31 01:00' (forward by the gap)
new kk_date('1919-03-31', { disambiguation: 'earlier' }).format('YYYY-MM-DD HH:mm'); // '1919-03-30 23:00'
```

## Daylight Saving Time

`isDST()` and `getTimezoneInfo()` say whether daylight saving time applies. `Intl` does not tell this, only offsets, so
it is concluded from them: daylight saving time is an offset that is larger than in January or June of the year, with a
lower one before and after it. A change that stays is a new standard time. (Moment.js and Luxon call it daylight saving
time until the end of the year.)

```javascript
kk_date.isDST('Europe/Istanbul', '2016-07-01');  // true
kk_date.isDST('Europe/Istanbul', '2016-12-01');  // false (Turkey has stayed on UTC+3)
kk_date.isDST('Australia/Sydney', '2024-01-15'); // true
```

For all timezones and all days from 1900 to 2026, and for 2027 as it is planned, the answer is that of the IANA database (version
2026f). In some periods different decisions have led to the same offsets (Russia in 1991, Cuba from 2004 to 2006 and from 2026 to 2027,
Antarctic stations): kk-date has a list of them. The offsets themselves always come from `Intl`. An engine with an older version of the
database (`process.versions.tz` in Node.js) has the old ones, and `isDST()` says what follows from them: version 2026f is the first that
knows that Cuba did not put its clocks back in November 2026. Two things are a matter of definition:

- In Ireland and Namibia it is daylight saving time in summer, although the law calls or called winter the exception. The same in Prague
  and Bratislava in the winter of 1946/47, when their clocks went back by an hour.
- The hour less that Morocco had in Ramadan from 2019 to 2026 is none, nor is the rest of these years. (An older version of the database goes
  on with it until 2087.)

What will be decided after that is concluded from the offsets alone, until a new version of kk-date has it in its list: where the clocks
go forward as every year and then stay there, it is daylight saving time up to a week longer than in the year before, and when it lasts
longer than a year it is not recognized from the second year on.

## Names of Timezones

A timezone is a name of the IANA database, such as `Europe/Istanbul`: `kk_date.getAvailableTimezones()` lists them. What
else the `Intl` of the engine accepts can be used, too: `UTC`, in Node.js and Chrome short names such as `NST` for
`Pacific/Auckland`, and in newer engines (since Node.js 22, not in Hermes) an offset such as `+03:00`, which is the same all year round.

```javascript
new kk_date('2024-08-23 10:00', { timezone: '+03:00' }).toISOString(); // '2024-08-23T07:00:00.000Z'
new kk_date('2024-08-23T07:00:00Z').tz('-05:30').format('HH:mm Z');    // '01:30 -05:30'
kk_date.checkTimezone('UTC+3');                                        // throws 'Invalid timezone: UTC+3'
```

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

## When the Timezone of the System Changes

`process.env.TZ` is often assigned after the libraries were loaded (by `dotenv`, in a test), and a laptop or a phone is taken to
another country while its browser stays open. kk-date notices it, like `Date`: as long as no global timezone was set, it is the
new one of the system from then on. Texts are read in it, and every date without a timezone of its own is displayed in it.

```js
process.env.TZ = 'Europe/Istanbul';
new kk_date('2024-08-23T18:00:00Z').format('HH:mm'); // '21:00'
process.env.TZ = 'Asia/Tokyo';
new kk_date('2024-08-23T18:00:00Z').format('HH:mm'); // '03:00'
kk_date.getTimezone();                               // 'Asia/Tokyo'
```

A timezone that was set stays, also when it was the one of the system: with `setTimezone()`, `config()`, `tz()` or the option
`timezone`. The same applies to `getUserTimezone()` and `setUserTimezone()`.

In Node.js and Chrome, a change between two names of the same rules (`Africa/Lagos` and `Africa/Luanda`) is not noticed: `getTimezone()`
still gives the first one. In React Native (Hermes), it can take up to ten seconds until a change is noticed.

If the engine has no name for the timezone of the system, `Date` has a fixed offset, and `getTimezone()` is the timezone with
that offset: `'UTC'` for `TZ=''` and for names that do not exist, `'+03:00'` for `TZ=UTC-3`. Names are case-sensitive in `TZ`:
`europe/berlin` is not Berlin, but UTC or one hour ahead of it all year, as the operating system decides.

The same where `Intl` has a name, but that of another timezone: with `TZ=JST` or `PST`, `Date` is in UTC on most systems, and `Intl` says
`Asia/Tokyo` or `America/Los_Angeles`. In a container without the files of the timezones (`tzdata`) that has a copy of
`Europe/Istanbul` as `/etc/localtime`, it says `Europe/Athens`; `getTimezone()` is `'+03:00'` there. Set `TZ` to the name of the
timezone: Node.js needs no files for that.

## Timezone Data

The offsets come from the engine (`Intl`); kk-date contains none. Engines of different age can therefore disagree about
changes that were decided recently, or about the future. In Node.js, `process.versions.tz` is the version of the data.

Before the introduction of standard time, offsets are the local mean time with seconds; `Z` shows whole minutes.

**React Native with Hermes**: its `Date` applies the present standard offset of the system timezone to every date, so that all
dates in Istanbul before 2016 are an hour off. kk-date does not use the local time of `Date` there, but `Intl`. Older
versions of Hermes have no `longOffset` in `Intl.DateTimeFormat`; the offset is then calculated from the displayed time. Hermes has no list of
the timezones either: `getAvailableTimezones()` returns 14 common ones, and a remark with another city (`'2024-08-23 10:00 (Madrid time)'`) is
skipped.
