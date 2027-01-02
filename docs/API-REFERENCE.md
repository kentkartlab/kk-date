# API Reference

Every method and function of kk-date. For the tokens and formats see the [Formatting Guide](FORMATTING-GUIDE.md),
for timezones and daylight saving time the [Timezone Guide](TIMEZONE-GUIDE.md). Only `require('kk-date')` is public: the other files of the
package can change with every version.

> The results in the examples are those with the global timezone UTC (`kk_date.setTimezone('UTC')`). Without
> it, a text such as `'2024-08-23 10:00:00'` is read and displayed in the timezone of the system.

- [Constructor](#constructor)
- [Instance Methods](#instance-methods)
- [Static Functions](#static-functions)
- [Instance Properties](#instance-properties)
- [Errors](#errors)

## Constructor

### `new kk_date(date?, format?, options?)`

- `date`: what the instance stands for, see below. Without any argument, the current time; `undefined` and `null` are
  invalid.
- `format` (string): the template the text has to match, any combination of [tokens](FORMATTING-GUIDE.md#tokens) that names a date or a time, see
  [With a format](#with-a-format). Without it, the format is detected. A number is converted to a text for it. It is ignored for a `Date`, a
  `kk_date`, an object of Temporal and a date of another library: they have no text that could match it.
- `options`: how a text is read, see [Options](#options). They can also be the second argument.

Anything else in place of the options throws, also the order of moment, `(text, format, language, strict)`: names are
read in every language.

#### Inputs

```javascript
// Date and time
new kk_date('2024-08-23 10:30:00').format('YYYY-MM-DD HH:mm'); // '2024-08-23 10:30'
new kk_date('23.08.2024 10:30').format('YYYY-MM-DD HH:mm');    // '2024-08-23 10:30'
new kk_date('20240823103000').format('YYYY-MM-DD HH:mm');      // '2024-08-23 10:30'
new kk_date('2024-08-23T10:30:00+03:00').toISOString();        // '2024-08-23T07:30:00.000Z'
new kk_date('20240823T103000Z').toISOString();                 // '2024-08-23T10:30:00.000Z'
new kk_date('2024-08-23T10:30:00+03:00[Europe/Istanbul]').toISOString(); // '2024-08-23T07:30:00.000Z'

// Numbers: day first with dots, dashes and spaces, month first with slashes
new kk_date('4.1.2024').format('YYYY-MM-DD'); // '2024-01-04'
new kk_date('4-1-2024').format('YYYY-MM-DD'); // '2024-01-04'
new kk_date('4/1/2024').format('YYYY-MM-DD'); // '2024-04-01'
// ... with dots, dashes and spaces also month first, when the date only exists that way
new kk_date('12.25.2024').format('YYYY-MM-DD'); // '2024-12-25'
new kk_date('12.25.24');                        // throws 'Invalid Date' (with two digits of the year, dots are day first, in Korean year first)
// The year first: then the month, and the day only with dashes, when the date only exists that way
new kk_date('2024.08.23').format('YYYY-MM-DD'); // '2024-08-23'
new kk_date('2024-23-08').format('YYYY-MM-DD'); // '2024-08-23'
new kk_date('23/08/2024');                      // throws 'Invalid Date' (give the format 'DD/MM/YYYY')

// Two digits of a year: 00-49 are 2000-2049, 50-99 are 1950-1999
new kk_date('04.01.24').format('YYYY-MM-DD'); // '2024-01-04'
new kk_date('24-08-23').format('YYYY-MM-DD'); // '2023-08-24' (the day is first)

// Names of months and weekdays, in every language
new kk_date('23 August 2024').format('YYYY-MM-DD');                         // '2024-08-23'
new kk_date('Cuma, 23 Ağustos 2024 14:30').format('YYYY-MM-DD HH:mm');      // '2024-08-23 14:30'
new kk_date('15 января 2024').format('YYYY-MM-DD');                         // '2024-01-15'
new kk_date('23 Ağustos 2024 14:30 +03:00').toISOString();                  // '2024-08-23T11:30:00.000Z'
new kk_date('Aug 23, 2024 10:30 PM').format('YYYY-MM-DD HH:mm');            // '2024-08-23 22:30'
new kk_date('Fri, 23 Aug 2024 10:30:00 GMT').toISOString();                 // '2024-08-23T10:30:00.000Z'
new kk_date('23 August').format('MM-DD');                                   // '08-23' (of the current year)

// ... in the order and with the words of the language, as Intl writes them
new kk_date('23 de agosto de 2024').format('YYYY-MM-DD');                   // '2024-08-23'
new kk_date('Ağustos 23, 2024').format('YYYY-MM-DD');                       // '2024-08-23'
new kk_date('August 23rd, 2024').format('YYYY-MM-DD');                      // '2024-08-23'
new kk_date('четверг, 1 января 2026 г. в 14:30').format('YYYY-MM-DD HH:mm'); // '2026-01-01 14:30'
new kk_date('2026年1月1日木曜日').format('YYYY-MM-DD');                        // '2026-01-01'
new kk_date('August 23, 2024 at 10:30 PM').format('YYYY-MM-DD HH:mm');      // '2024-08-23 22:30'

// A time is today. (For the hours between two of them see "Times without a Date" in the guide "Advanced Usage")
new kk_date('14:30').format('HH:mm');   // '14:30'
new kk_date('9:30').format('HH:mm');    // '09:30'
new kk_date('2:30 pm').format('HH:mm'); // '14:30' (also 2:30PM and 2:30 p.m., alone and behind a date)

// Unix timestamps: numbers of up to 10 digits are seconds (the years 1653 to 2286), others milliseconds
new kk_date(1724407200).toISOString();          // '2024-08-23T10:00:00.000Z'
new kk_date(1724407200000).toISOString();       // '2024-08-23T10:00:00.000Z'
new kk_date(-1262304000).toISOString();         // '1930-01-01T00:00:00.000Z' (a minus is no digit)
new kk_date(1724457599.999999).toISOString();   // '2024-08-23T23:59:59.999Z' (what is behind the milliseconds is cut off)
new kk_date(Number('1724407200')).toISOString(); // '2024-08-23T10:00:00.000Z' (as a text, also from a BigInt, it needs the format 'X')
new kk_date(20240823).format('YYYY-MM-DD');     // '1970-08-23' (without a format, a number is no calendar date: pass the text '20240823')
// (milliseconds close to 1 January 1970 have so few digits, too: pass new Date(ms))

// Date, kk_date and the objects of Temporal (of the engine or a polyfill), to the millisecond
new kk_date(new Date(0)).toISOString();                                 // '1970-01-01T00:00:00.000Z'
new kk_date(new kk_date(0)).toISOString();                              // '1970-01-01T00:00:00.000Z'
new kk_date(Temporal.PlainDate.from('2024-08-23')).format('YYYY-MM-DD'); // '2024-08-23'
```

Negative numbers of ten digits were milliseconds up to 5.2.0: see [Upgrading to 6](UPGRADING-TO-6.md#negative-numbers) if such numbers are stored.

A text with a timezone of its own (`Z`, `+03:00`, `+0300`, `+03`, `GMT`, `EST`, …), a number, a `Date`, another `kk_date`, a
`Temporal.Instant` and a `Temporal.ZonedDateTime` are instants; only the instant is taken, not the timezone. Every
other input is a wall clock, which is read in the global timezone or in that of the [options](#options): texts, and
`Temporal.PlainDateTime`, `PlainDate`, `PlainYearMonth` and `PlainTime`.

The dates of moment, Day.js and Luxon and the timestamps of Firestore and Protocol Buffers (`google-protobuf`) are instants, too, to the
millisecond: every object whose `toDate()` or `valueOf()` gives a `Date`, or whose `valueOf()` is the number of
milliseconds of the instant its text names. An object whose text is a date without a timezone, such as a `LocalDate`,
is a wall clock like this text. Other objects are read by their text. Lists (`[2024, 7, 23]` is a day in August for
moment, and in July for `Date`), functions, symbols and durations are invalid.

A text is the same date in every engine; kk-date does not use the parser of `Date`. Only the names of months and weekdays
and the words between them come from the engine: where it does not have a language, a text in it is invalid (see
[Language](CONFIGURATION-GUIDE.md#language)). Which spellings are read in which language is described in the
[Formatting Guide](FORMATTING-GUIDE.md#reading-dates-in-other-languages).

White space around a text is ignored, and tabs, no-break and repeated spaces are read like single spaces, unless a
format is given.

#### ISO 8601 and other notations

| Notation | Examples | |
|----------|----------|---|
| Without separators | `20240823T103000Z`, `20240823T1030`, `20240823 10:30:00`, `20240823 10:30 UTC`, `20240823 2:30 PM` | iCalendar, AWS, SQL Server. Behind a space, the time needs its colons |
| Hours alone | `2024-08-23T10`, `2024-08-23T10:30+03` | |
| A space in front of the timezone | `2024-08-23T10:30:00 UTC`, `2024-08-23T10:30:00 +03:00` | As Moment.js reads them |
| Fractions of a second | `2024-08-23T10:30:00.123456789Z`, `2024-08-23 10:30:00,123` | Any number of digits; those after the milliseconds are cut off |
| Weeks | `2024-W34-5`, `2024W345`, `2024-W34` | ISO weeks (Monday is 1). A week alone is its Monday |
| Days of the year | `2024-236T10:30`, `2024236T1030` | Only with a time: `2024-236` alone is invalid, because the numbers of orders and invoices look like it |
| Leap seconds | `2016-12-31T23:59:60Z` | The second before it, as in Temporal. Only at the end of a month in UTC, see below |
| Offsets with seconds | `1800-01-01T10:00:00+01:55:52` | java.time and Python write them for the time before timezones |
| With the name of the timezone | `2024-08-23T10:30:00+03:00[Europe/Istanbul]` | RFC 9557: `Temporal.ZonedDateTime`, java.time |
| Logs of web servers | `23/Aug/2024:10:30:00 +0300` | Apache, nginx |
| SAS | `10NOV05:03:49:19`, `23AUG2024:10:30:00.5` | DATETIME |
| Photos | `2024:08:23 10:30:00` | Exif |
| Certificates, LDAP, DICOM, HL7 | `20240823103000Z`, `202408231030Z`, `20240823103000.123456` | GeneralizedTime |

A week without a time (`2024-W34`, `2024-W34-5`) is only read in the years 1700 to 2199, and so are eight digits alone
(`20240823`). With a [format](#with-a-format), these are dates in every year.

A **leap second** is at the end of a month in UTC (RFC 3339), which is another local time elsewhere: in Istanbul, `2017-01-01T02:59:60` is one,
and `2016-12-31T23:59:60` is invalid, however the timezone is given. In which years there was one is not checked. Only the notations of
ISO 8601 have leap seconds, and those of photos, certificates, LDAP, DICOM and HL7, which are made like them: `31.12.2016 23:59:60`,
`Sat, 31 Dec 2016 23:59:60 GMT` and `2016-12-31 23:59:60 UTC` are invalid, and so is every such text with a format.

A **timezone in brackets** belongs to the text like an offset. The instance is an instant and displayed in the global timezone,
and the option `timezone` does not change how the text is read.

- With an offset, both have to fit: `+02:00[Europe/Istanbul]` is invalid in 2024, and so is a timezone the engine does not know. With `Z`,
  the time is in UTC.
- An offset with seconds, as they were in use until 1972, can have only its minutes: rounded, as Temporal prints it, or cut off, as
  Luxon, Moment.js and `format()` do. Niue was at -11:19:40 until 1952, which is `-11:20[Pacific/Niue]` or `-11:19[Pacific/Niue]`. Where
  the clocks went back by a few seconds, two instants can have the same text: it is the first one, like in Temporal.
- Without an offset, it is the wall clock in this timezone. If that occurs twice or never, the option `disambiguation` decides.
  A date alone (`2024-09-08[America/Santiago]`) is its first moment, like in Temporal.
- Notes such as `[u-ca=hebrew]` are ignored: the date in the text is always one of the Gregorian calendar. With an exclamation mark
  (`[!u-ca=hebrew]`) they say that they must not be ignored, and the text is invalid, unless it is this calendar (`gregory`,
  `iso8601`).

```javascript
new kk_date('2024-W34-5').format('YYYY-MM-DD');                    // '2024-08-23'
new kk_date('2024-236T10:30').format('YYYY-MM-DD HH:mm');          // '2024-08-23 10:30'
new kk_date('2024-08-23 10:30:00,123').format('HH:mm:ss.SSS');     // '10:30:00.123'
new kk_date('2016-12-31T23:59:60Z').toISOString();                 // '2016-12-31T23:59:59.000Z'
new kk_date('2017-01-01T02:59:60', { timezone: 'Europe/Istanbul' }).toISOString(); // '2016-12-31T23:59:59.000Z'
new kk_date('23/Aug/2024:10:30:00 +0300').toISOString();           // '2024-08-23T07:30:00.000Z'
new kk_date('2024-08-23T10:30[Europe/Istanbul]').toISOString();    // '2024-08-23T07:30:00.000Z'
new kk_date('2024-08-23T10:30Z[Europe/Istanbul]').toISOString();   // '2024-08-23T10:30:00.000Z'
new kk_date('2024-08-23T10:30+02:00[Europe/Istanbul]');            // throws 'Invalid Date' (it was +03:00)
new kk_date('1940-06-15T10:30-11:19[Pacific/Niue]').toISOString(); // '1940-06-15T21:49:40.000Z' (it was -11:19:40)
new kk_date('20240230T103000Z');                                   // throws 'Invalid Date'
```

#### Dates that do not exist, texts that are no dates

A day its month does not have is no date, in every notation, language and format, with and without `strict`: `2026-02-30`, `31.04.2026`,
`30 February 2026`, and `29 February` in a year without this day. Nor is a week or a day its year does not have (`2024-W53-1`, `2023-366T10:30`).
In Node.js, `Date` makes 2 March of the first one, and [`isValid()`](#isvalidtext-format-is_strict) takes it unless `is_strict` is on, as it only
looks at the form. Numbers still go on to the next month: a day that is [set](#setunit-value), and the fields of a `Date`.

The hours 24-29, with which timetables write trips after midnight, roll over into the next day: in a time alone, and after a date in the format
`YYYY-MM-DD`, `YYYY.MM.DD`, `DD.MM.YYYY` or `DD-MM-YYYY` (also with two digits of the year), or in that of photos, and a space. With the option
`strict` they are invalid, except `24:00`, the end of a day.

```javascript
new kk_date('2026-02-30');                                      // throws 'Invalid Date'
new kk_date('2026-02-01').set('days', 30).format('YYYY-MM-DD'); // '2026-03-02'
new kk_date('2026-12-22 25:30:00').format('YYYY-MM-DD HH:mm');  // '2026-12-23 01:30'
new kk_date('2026-12-22 25:30:00', { strict: true });           // throws 'Invalid Date'
```

A text has to name a year, a day with the name of its month, or a time. (`'2024'` is 1 January, `'August 2024'`,
`'2024-08'`, `'2024/08'` and `'2024.8'` are 1 August. So a decimal number from 1700 to 2199 can be a month.) Everything else throws
`'Invalid Date'`, also where `Date` would add the missing parts, or skip what it does not know:

```javascript
new kk_date('foo');               // throws 'Invalid Date'
new kk_date('5');                 // throws 'Invalid Date' (May 1, 2001 for Date)
new kk_date('1/15');              // throws 'Invalid Date' (January 15, 2001)
new kk_date('Foo 2024');          // throws 'Invalid Date' (January 1, 2024)
new kk_date('12.30.45');          // throws 'Invalid Date' (December 30, 2045)
new kk_date('1250.10');           // throws 'Invalid Date' (October 1, 1250)
new kk_date('Marketing 2024');    // throws 'Invalid Date' (March 1, 2024)
new kk_date('May contain 5%');    // throws 'Invalid Date' (May 5, 2001)
new kk_date('Jan - Mar 2024');    // throws 'Invalid Date' (March 1, 2024)
new kk_date('15 Temmuz Meydanı'); // throws 'Invalid Date' (a square in Istanbul)
new kk_date('14:30Z');            // throws 'Invalid Date' (on which day in UTC?)
```

- A word is a month if it is the name of one in any language, or the first three or more letters of an English one
  (`'Sept 5, 2024'`).
- A year has four digits, or two next to the day and the month in a text without other words (`'Version 1.2.10'` is none, nor is
  `'5 January 09:05 24'`, with a time in between). An apostrophe marks it, also between quotation marks: `"Aug '24"` and `"'Aug '24'"` are August
  2024, `"Eki '24"` October 2024, `'Aug 24'` is 24 August. A weekday can be in front (`'Fr 23.08.24'`), but one of a single letter, and one of two in
  front of slashes, only in the global language or in English: `'v. 1.2.10'`, `'# 1.2.10'` and `'PO 3/4/24'` are invalid. Two digits in front of
  the name of a month are the day, and no year: `'31 Jan 23'` is 31 January 2023, and `'32 Jan 23'` is invalid.
- Between three numbers there have to be the signs of a date: dashes, dots, slashes or spaces, and twice the same, unless a year of four digits
  is behind them. `'10,20,30'`, `'1 3/16'` and `'8-16.00'` are invalid, `'23.8 2024'` is read. With other words in front of the date, spaces are no
  such signs: `'Flat 1 5 2024'` is invalid. `'Version 2, June 1991'` has no day, and is invalid.
- A time alone has minutes of two digits (`'2 PM'` and `'9:5'` are none). Behind a date, one digit is enough: `'2024-08-23 9:5'` is 09:05.
  But there has to be a number behind every colon, and none can have more than two digits: `'2024-08-23 10:'`, `'2024-08-23 10::30'` and
  `'2024-08-23 10:30:001'` are invalid. Only milliseconds have up to three behind a colon, as SQL Server writes them
  (`'23 Aug 2024 10:30:15:123'`), and any number of them behind a point. A fraction is one of seconds: `'2024-08-23 10:30.5'` is invalid.
- What is said twice has to be the same. Go prints `'2024-08-23 10:30:00 -0500 EST'` and `'2024-08-23 09:30:45 +0200 CEST'`, one timezone in
  two notations; `'2024-08-23 10:30 +03:00 -07:00'`, `'2024-08-23 10:30 AM PM'` and a text with two times are invalid.
- A range of times is no time: `'23.08.2024 19:00-21:00'`, `'23.08.2024 9:00-12'` and `'2024-08-23 09:00-17:30'` are invalid. Behind a date of
  ISO 8601, what can be the offset of a timezone still is one, because programs write it like that: `'2024-08-23 09:00-04:00'` is 13:00 in UTC. No
  timezone is further from UTC than 14 hours: `'2024-08-23 10:30 +25'` is invalid. (Directly behind a time with a `T` in front of it, up to 23:59,
  as in RFC 3339.)
- The time can be in front of the date: `'10:30, 23 August 2024 (UTC)'` (Wikipedia), `'10:30, 2024-08-23'`, `'14:30, 23 Ağustos 2024'`; but not in
  front of one without separators or of a week. It is there, behind the date or in front of its year (`'Aug 23 10:30:00 2024'`), and never between
  the day and the name of the month. A number there belongs to something else: `'Version 5.2: 23 August 2024'`, `'1.2: 23 August 2024'` and
  `'12 10:30: 5 January 2024'` are invalid. The only words between the time and the date are `AM` and `PM`, a timezone, a weekday and those a
  language writes there (`'12:30 SA, 23 thg 8, 2024'` is half past midnight in Vietnamese).
- A part of the day can be in front of the time, as in Korean, Chinese and Japanese: `'2024. 8. 23. 오후 2:30:05'` (what
  `toLocaleString('ko')` prints), `'PM 2:30 23 August 2024'` and `'오후 2:30'` are half past two in the afternoon. So are `'2:30 오후'` and
  `'23 Ağustos 2024 2:30 ÖS'`: it can be behind the time in every language. The words of the global language count everywhere
  (`'SA 12:30 23.08.2024'` is half past midnight in Vietnamese). Those of others count when they have other letters than `a` to `z`: in front of
  the time also when they have a period, behind it only those of the more common languages. In plain letters they are a label.
- Slashes are month first, as in the United States. When both numbers can be the month, and behind the first one there is something no American
  writes, nobody knows the month, and the text is invalid: a word for the time (`'05/08/2024 saat 14:30'`, `'05/08/2024 à 14:30'`,
  `'05/08/2024 14:30 h'`), a part of the day (`'2/12/24, 2:05 p. m.'` is 2 December in Argentina), a weekday of another language than English
  (`'07/11/2024 Perşembe'`), or a sign of a Chinese or Japanese keyboard. `p.m.` is American unless the global language writes it itself and has the
  day first, as in Mexico. In front of the date only a part of the day counts: `'Tarih: 05/08/2024'` is 8 May. With its format such a text is read,
  `DD/MM/YYYY [saat] HH:mm`.
- A weekday behind such a date tells the month when it fits one order only: `'05/08/2024 Çarşamba'` is 8 May in Turkish, a Wednesday.
  `'05/08/2024 (Pazartesi)'` is meant to be 5 August, a Monday, and invalid.
- A word with two meanings has that of the global language. `'ut'` is Tuesday in Slovak, Croatian, Bosnian and Serbian, and Universal Time in all
  other languages (in capitals and with a time, `UT` is that everywhere: `'14:30 20 August 2024 UT'`). `'Du.'` is Thursday in Swiss
  German and Colognian, and `'du. 2:30'` the afternoon in Hungarian: when the global language is none of these, the capital letter tells which is
  meant.
- `'Ut'` is August in Wolof and five other languages of West Africa, and `'Est'` in Cornish. With such a global language, they are the month between
  the day and the year and in front of both (`'3 Ut 2024 01:25 PM'`, `'Ut 3, 2024 13:25 +03:00'`), and a timezone next to the time and behind the date
  (`'23 août 2024 10:30 EST'`).
- In four languages a short month is another one in English: with Sesotho as the global language, `'6 Jan 2024'` is 6 June (so it is with `Mar` in
  Teso and `May` in Basaa and Duala). With a timezone, such a text is read in English, as programs print dates in it everywhere:
  `'6 Jan 2024 13:25 UTC'` is 6 January, unless a weekday of the language says which month it is, or its word for a part of the day:
  `'6 may 2024 2:30 ebyámu UTC'` is 6 October in Duala. With `strict`, something has to say which month it is, also an English weekday:
  `'Sat, 06 Jan 2024 13:25:00 GMT'` is read. Write data in ISO 8601, or give the format.
- An era before Christ or the name of another calendar in front of a date makes it invalid, as kk-date does not calculate such dates:
  `'BC 1200-08-23'`, `'BE 23.08.2567'`. The words are those `Intl` prints in the global language and in English: in Turkish also
  `'MÖ 23.08.1200'` and `'Hicri 01.09.1447'`. `AD`, `n. Chr.` and the like are skipped. In the years from 1800 to 2199, only the whole words count
  (`'Before Christ 2024-08-23'`), and no abbreviation: `'BC 2024-08-23'` can be in British Columbia, and `'π.χ. 23.08.2024'` is "for example" in
  Greek. In all other years, such a word also counts in parentheses behind the date.
- NUL characters (`\0`) at the end are skipped like white space. A text with one in front of something else is invalid.
- Signs that stand for nothing are skipped (`'2024-08-23!'`), except with the words of a language, see below. So are a comma at the end
  (`'ven. 23 août 2024,'`), a period behind the minutes (`'23.08.2024 10:30.'`), and quotation marks and brackets around a date with its year
  (`'"2024-08-23 10:30:15"'`, `'[23/Aug/2024:10:30:00 +0300]'`). A minus in front of a year does stand for something: `'-2020-01-01'` is a date
  before Christ in Java and SQLite, and invalid here. (ECMAScript, and so `toISOString()`, writes such years with a sign and six digits:
  `'-002020-01-01'` is read. Without a month, `'-150000'` is an amount, and invalid.)
- Other signs than those of ASCII are read like these when they mean the same: the full-width ones of Chinese and Japanese keyboards
  (`'２０２４/０８/２３'`), the quotation marks and hyphens of word processors (`'“2024-08-23”'`), and marks of direction, which nobody sees
  and Windows copies with a date. A numeric date with slashes and such marks between its numbers is invalid: `Intl` writes the day first in
  Arabic. The digits of other scripts are read next to the name of a month (`'٢٣ August 2024'`), but not in a date of numbers alone
  (`'٢٠٢٤-٠٨-٢٣'`). Numbers in signs that are no digits are none for a date: `'㉓ August 2024'` and `'½ August 2024'` are invalid.
- Abbreviations of timezones other than `UT`, `UTC`, `GMT`, `EST`, `EDT`, `CST`, `CDT`, `MST`, `MDT`, `PST` and `PDT` are invalid, because many have
  more than one meaning: `'2024-08-23 10:30 CEST'`. These are always those of the United States, as in `Date`, wherever the text is read:
  `'Fri Aug 23 15:30:45 CST 2024'` is 21:30 UTC, but the program `date` prints it in China at 07:30 UTC. Let it print an offset (`%z`).
- What `Intl` writes behind a time since CLDR 49 (in Node.js 28) is read in older engines as well: `TSİ`, the time of Turkey
  (`'23 Ağustos 2024 10:30 TSİ'`), wherever `GMT+3` is read (`'23.08.2024 10:30 TSİ Cuma'` in Turkish, `'23 Ağustos 2024, TSİ 10:30'`), but not before
  7 September 2016 (`'23 Ağustos 2010 10:30 TSİ'`), as its offset was another one in winter then; and in Portuguese an offset in front of `GMT` (`'23 de agosto de 2024 às 10:30 -3 GMT'`), which is invalid in other languages. A word for UTC in
  the language of the text, such as `TU` in French (`'23 août 2024 à 10:30 TU'`), is only read in an engine whose `Intl` writes it.
- Another word can only be in front of a date with a day, a month and a year of four digits (three numbers need twice the same sign between
  them: `'Ubuntu 10.04 2024'` is invalid), not in it or behind it, and only when the month is a number or has its English name, or one that
  starts like it: `'Tarih: 23.08.2024'` and `'Datum: 17 Juni 2024'` are read, `'Tarih: 23 Ağustos 2024'` is invalid. A weekday can also be in front
  of a shorter one (`'Fri, 23.08.24'`, `'Friday, August 23'`). A year, and a year with the number of a month, have to be alone. Next to a date in
  numbers, `mar` is Tuesday, as in Spanish, and not March (`'mar. 2024-08-20'`).
- Behind a date in numbers, or behind its time, a weekday is read when its name, long or short, is one of the global language or of English:
  `'23.08.2024 Cuma'` in Turkish, `'2024-08-23 Fri'`, `'2024-08-23 Fri 10:30'`, `'2024-08-23 10:30 Friday'`,
  `'2024-08-23 10:30 +03:00 Friday'`. (The shortest ones, which `dd` prints, only without a time, and those of a single letter not at all:
  `'10:30 R'` has a timezone.) As in front of a date, it says nothing new, and
  `strict` compares it. But behind a date with slashes or a year of two digits, which can be meant in another order, one that does not fit always
  makes the text invalid: `'05/08/2024 Monday'` is meant to be 5 August.
- What is between parentheses is skipped, as in `'23 Aug 2024 (Friday)'` and `'23 Ağustos 2024 (resmi tatil)'` (with `strict`, a weekday there has
  to be the right one), unless it is what is missing outside of them: `'10 August (1955)'`, `'2024 (August)'`, `'August 2024 (15)'`,
  `'23 August 2024 (10:30)'`, `'23 August 2024 10:30 (PM)'` are invalid.
- A timezone counts also between parentheses, when the text has a time. `'23 August 2024 10:30 (UTC)'`, `'(GMT+3)'`, `'(+03:00)'` and `'(EST)'` are
  read like without parentheses, and so is `'(UTC+5.30)'`, as Danish and Finnish write UTC+5:30. With another one the text is invalid, unless it is
  read in this timezone anyway: `'2024-08-23 10:30 (CEST)'`, `'(Europe/Berlin)'`, `'(London time)'`, `'(Central European Summer Time)'` or, as `Intl`
  writes it in Spanish, `'(hora de verano de Europa central)'`. An offset with a place is one of these, in any order and with any sign between them:
  `'(Istanbul UTC+3)'`, `'(UTC+3, Istanbul)'`. The same holds for `UTC`, `GMT`, `CET`, `CEST`, `EET`, `EEST`, `MEZ`, `MESZ` and
  the ids of the IANA database with a slash or a number in front of a date: `'UTC 2024-08-23 10:30'`, `'[Europe/Berlin] 2024-08-23 10:30'`,
  `'EST5EDT 2024-08-23 10:30'`. (The others can be a place, and are skipped: `'Japan 2024-08-23 10:30'`.)
- Everything else between parentheses is skipped, also when it can be something else than a timezone: `'(Istanbul)'`, `'(IST)'` (an
  airport), `'(est)'` (an estimate), `'(ET)'`, `'(BRT)'` (the IANA database does not have it any more), `'(heure de Paris)'` (`Intl` writes the
  names between parentheses only in Basque, Catalan, Chuvash, Croatian, Mongolian, Pashto, Persian, Spanish and Uzbek; besides them, the
  English ones count). There are two exceptions: with `'(+3)'`, a timezone, a day or a delay, the text is only read where it is no difference. And
  what is certainly a timezone, but none that exists or that `Intl` knows, makes it invalid: `'(+15:00)'`, `'(GMT+15)'`, `'(UTC+5.5)'`,
  `'(W. Europe Standard Time)'`. (Numbers without a colon are skipped when no timezone has them as its offset: `'(+30)'`, `'(+1500)'`. A text with a
  time and more than eight different remarks is no date.)
- With the words of a language (`'23 de agosto de 2024'`), its order (`'Ağustos 23, 2024'`) or an ordinal, every word and
  sign has to belong to the date: `'Calle 2 de Mayo'` is a street, and no date.

```javascript
new kk_date('Due: 23.08.2024').format('YYYY-MM-DD');      // '2024-08-23'
new kk_date('Due: August 23, 2024').format('YYYY-MM-DD'); // '2024-08-23'
new kk_date("Aug '24").format('YYYY-MM-DD');              // '2024-08-01'
new kk_date('2024-08-23 Fri 10:30').format('YYYY-MM-DD HH:mm'); // '2024-08-23 10:30'
new kk_date('2024-08-23 Mon', { strict: true });          // throws 'Invalid Date' (it was a Friday)
new kk_date('05/08/2024 Monday');                         // throws 'Invalid Date' (8 May was a Wednesday)
new kk_date('Version 5.2: 23 August 2024');               // throws 'Invalid Date' (5 August, 02:23 for Date)
new kk_date('Due: August 23');                            // throws 'Invalid Date'
new kk_date('Avenida 9 de Julio 1200');                   // throws 'Invalid Date'
new kk_date('10 August (1955)');                          // throws 'Invalid Date'
new kk_date('BC 1200-08-23');                             // throws 'Invalid Date' (before Christ)
new kk_date('BE 23.08.2567');                             // throws 'Invalid Date' (2024 in the Buddhist calendar)
new kk_date('2024-08-23 10:30 (+15:00)');                 // throws 'Invalid Date' (no timezone has this offset)
new kk_date('2024-08-23 (Monday)', { strict: true });     // throws 'Invalid Date' (it was a Friday)
new kk_date('2024-08-23 10:30 (UTC)').toISOString();      // '2024-08-23T10:30:00.000Z'
new kk_date('2024-08-23 10:30 (CEST)', { timezone: 'Europe/Berlin' }).toISOString(); // '2024-08-23T08:30:00.000Z'
new kk_date('2024-08-23 10:30 (CEST)', { timezone: 'Asia/Tokyo' });                  // throws 'Invalid Date'
new kk_date('2024-08-23 9:5').format('HH:mm');            // '09:05'
new kk_date('2024-08-23 10::30');                         // throws 'Invalid Date' (10:00:30 for Date)
new kk_date('2024-08-23 10:30 +03:00 -07:00');            // throws 'Invalid Date' (Date takes the last one)
new kk_date('2024-08-23 10:30:00 -0500 EST').toISOString(); // '2024-08-23T15:30:00.000Z'
new kk_date('2024-08-23 10:30 (GMT+3)').toISOString();     // '2024-08-23T07:30:00.000Z'
new kk_date('23 Aug 2024 10:30:15:123').format('SSS');    // '123'
```

#### With a format

The text has to match the format, as [`isValid()`](#isvalidtext-format-is_strict) says. The parts a format does not have are those of today, like
in moment: the current year and month (January when there is no day either), the first of the month, midnight. A time alone is today, a weekday
alone the one of the current week. When the text has an offset, today is the day at this offset. A `YYYY` takes every year from 0000 to 9999, and so
do the `GGGG` and `gggg` of weeks: `'9999-12-31'`, which often stands for "no end", and `'1066-10-14'`. With a format, no order is guessed, and no
name taken for an everyday word: give one whenever you know it.

```javascript
new kk_date('03/08/2024 10:30', 'DD/MM/YYYY HH:mm').format('YYYY-MM-DD HH:mm'); // '2024-08-03 10:30'
new kk_date('3 August 2024 2:30 PM', 'D MMMM YYYY h:mm A').format('YYYY-MM-DD HH:mm'); // '2024-08-03 14:30'
new kk_date('2024-W34-5', 'GGGG-[W]WW-E').format('YYYY-MM-DD'); // '2024-08-23'
new kk_date('23.08.2024 10:30 +03:00', 'DD.MM.YYYY HH:mm Z').toISOString(); // '2024-08-23T07:30:00.000Z'
new kk_date('at 1724407200', '[at] X').toISOString();         // '2024-08-23T10:00:00.000Z'
new kk_date('August 2024', 'MMMM YYYY').format('YYYY-MM-DD'); // '2024-08-01'
new kk_date('12-11-65', 'DD-MM-YY').format('YYYY-MM-DD');     // '2065-11-12' (00-68 are 2000-2068)
new kk_date('2:30 pm', 'hh:mm').format('HH:mm');              // '14:30'
new kk_date(new Date(0), 'DD.MM.YYYY').format('YYYY-MM-DD');  // '1970-01-01' (an instant has no text to match)
new kk_date('2024-08-23', 'DD.MM.YYYY');                      // throws 'Invalid format ! DD.MM.YYYY !'
new kk_date('2024-W34', 'YYYY-[W]WW');                        // throws 'Unsupported Format! YYYY-[W]WW !'
```

With `X`, `x` or a timezone the text is an instant, like one of ISO 8601: the option `timezone` only says how it is displayed.

What the constructor reads is valid for `isValid()`, too, with and without `strict` (but for a time alone, see below). The other way round, it is
stricter, because it needs exactly one date:

- **A word in the place of a name has to be one**: `'23. Foo 2024'` is valid for `D. MMM YYYY` by default, and no date. (By default, three
  [predefined formats](FORMATTING-GUIDE.md#predefined-formats) take any word for the weekday.)
- **A day has to exist**: `'30.02.2024'` for `DD.MM.YYYY` is `'Invalid Date'`, as in Moment.js. Without a year, it has to be one of the current year:
  `'29 February'` for `D MMMM` is invalid in 2026. The hours 24-29 are those of the night after the date with every format that
  [takes them](#isvalidtext-format-is_strict), unless it is `strict`.
- **Fields must not contradict each other**: `'2024-08-23 W35'` for `YYYY-MM-DD [W]W` (it was in week 34), `'August 2024 (09)'` for `MMMM YYYY (MM)`,
  `'2024-236 5 September'` for `YYYY-DDDD D MMMM`, `'14:30 AM'` for `HH:mm A`. Moment.js takes one of the two. Only the name of a weekday is not
  compared with a date by default (`'Monday, 23.8.2024'` for `dddd, D.M.YYYY` is the 23rd, a Friday); with `strict` it is.
- **A text that can be divided in two ways is none**, when they are two dates: `'2024111'` for `YYYYMD` can be 11 January or 1 November. `'2024101'`
  is 1 October, as `01` is no `D`. Of two years, one from 1700 to 2199 counts: `'1120211'` for `DYYYYM` is 11 January 2021, and not 1 November 1202.
  `'1202405'` is 12 May 240 when it is `strict`, and refused by default, as it can be meant to be 1 May 2024.
- **`h` and `hh` need AM or PM**: `'2:30'` for `h:mm` can be in the afternoon. With `H:mm A`, `'2:30 PM'` is 14:30 as in Moment.js, unless it is
  `strict`.
- **The name of a timezone is not read**, as many are ambiguous: `z`, `zz` and `zzz` take `UTC`, `GMT` and offsets such as `GMT+3`. `'10:30 CET'` for
  `HH:mm z` throws `'Invalid timezone: CET'`. Use `Z`, or cut the name off and give the option `timezone`.
- **A template has to name a date or a time**, else it is an `'Unsupported Format!'` for every text. `A` and `Z` alone name none. Nor does a year with
  a day and no month (`YYYY DD`), or a part of a date next to a weekday (`MMMM dddd`) or to a week (`YYYY-[W]WW`): 29 December 2025 is in the first
  week of 2026. Write `GGGG` with `W`, and `gggg` with `w`. Next to a complete date, every token is allowed. `A` without an hour is its midnight or
  noon there (`'2024-08-23 PM'` for `YYYY-MM-DD A`), but not next to minutes. A year has four digits at most: there is no `YYYYYY`.
- With `strict`, a weekday behind a date without a year has to be right in the current one.

`e`, `w`, `gg` and a weekday alone count from the global [`weekStartDay`](CONFIGURATION-GUIDE.md#week-start).

The [predefined formats](FORMATTING-GUIDE.md#predefined-formats) differ in a few things, in both functions. Only the constructor takes a time alone that
is written shorter than its format, `'2:30 pm'` for `hh:mm`, unless it is `strict`.

#### Options

- `timezone` (string): the text is read in this timezone instead of the global one, and the instance is displayed
  in it. An instant stays the same.
- `strict` (boolean, default `false`): the hours of a time end at 23, or it is `24:00`, and a weekday in the text has to be that of the
  date, also in parentheses (`'2024-08-23 (Monday)'`, `'2024. 1. 2. (수)'`) and behind other words (`'Date: Monday 2024-08-23'`).
  A name that is another day in a second language is no contradiction: `So` is Sunday in German and Saturday in Czech. Nor is
  the name of the month, though `mar` is Tuesday in Spanish.
  An abbreviation of up to three plain letters can also be an everyday word, as in `'Son tarih: 2024-01-05'`, `'Due to 2024-01-05'`, `'(min)'` and
  `'(to)'`. Next to other words in front of the date, it counts when a comma follows, and right in front of the date when it is one of the global
  language or of English: `'Meeting Mon 2024-01-05'`, with two letters only behind a colon (`'Termin: Mo 05.01.2024'`). In parentheses it counts
  in these two languages, in that of the month (`'23 août 2024 10:30 (sam)'`), and with its period (`'(sam.)'`). The signs with which Chinese writes
  its days count where the global language is Chinese, or else that of the date (`'2024年8月23日 (一)'`, a Monday), as they are numbers everywhere else:
  `'2024-08-23 (一)'`. What is the whole name of a day in some language, like `joi` in Romanian, always counts in parentheses and behind a colon.
  Nor can the text contradict its own offset: `'2024-08-23 10:30 +03:00 (GMT-04:00)'` and `'2024-08-23 10:30 +03:00 (GMT+15)'` are invalid,
  and so is `'2024-08-23 10:30 +03:00 (-4:00)'`. Without `strict`, the one in parentheses is skipped, like every other remark there. So are names
  (`'(EST)'`, `'(UTC)'`) and what can be something else (`'(+1)'`).
  `'2026-13-01'` is 13 January and `'12.25.2024'` 25 December: read so, the text names a date that exists, and it can be no other one. If you know the
  order, give the format: `'2026-05-03'` is 3 May without one, and 5 March with `'YYYY-DD-MM'`.
  An offset is at most 14 hours. With a format, the rules of [`isValid(text, format, true)`](#isvalidtext-format-is_strict) apply.
  `true` alone is short for `{ strict: true }`. The default can be changed with [`kk_date.config()`](#configoptions-1).
- `disambiguation` (`'compatible'`, `'earlier'`, `'later'` or `'reject'`, default `'compatible'`): which instant a
  wall clock stands for when the clocks change, see the
  [Timezone Guide](TIMEZONE-GUIDE.md#times-that-occur-twice-or-never).

`undefined` and `null` stand for the global setting. An option that would be ignored throws: one in other letters (`timeZone`, `time_zone`), and
the settings of `config()` that say nothing about how a text is read (`locale`, `weekStartDay`). All other names have no effect, also one with a
letter missing (`timezon`).

```javascript
new kk_date('2024-08-23 14:00', { timezone: 'America/New_York' }).toISOString(); // '2024-08-23T18:00:00.000Z'
new kk_date('Monday, 23 August 2024', { strict: true }); // throws 'Invalid Date' (it was a Friday)
new kk_date('Friday, 23 August 2024', { strict: true }).format('YYYY-MM-DD'); // '2024-08-23'
new kk_date('2026-13-01', { strict: true }).format('YYYY-MM-DD'); // '2026-01-13'
new kk_date('12.25.2024', { strict: true }).format('YYYY-MM-DD'); // '2024-12-25'
new kk_date('2026-13-01', 'YYYY-MM-DD', { strict: true }); // throws 'Invalid format ! YYYY-MM-DD !'
new kk_date('2026-05-03', { strict: true }).format('D MMMM'); // '3 May'
new kk_date('2026-05-03', 'YYYY-DD-MM', { strict: true }).format('D MMMM'); // '5 March'
new kk_date('2024-08-23 14:00', { timeZone: 'Asia/Tokyo' }); // throws 'Unknown option 'timeZone': did you mean 'timezone'?'
```

### `kk_date.immutable`

The same class, but `add()`, `set()`, `startOf()`, `endOf()`, `tz()` and `config()` return a new instance, and
`getDate()` returns a copy. The static functions and the global configuration are shared with `kk_date`.

```javascript
const { immutable } = require('kk-date');

const departure = new immutable('2024-08-23T10:00:00Z');
departure.add(3, 'days').format('YYYY-MM-DD');   // '2024-08-26'
departure.tz('Asia/Tokyo').format('HH:mm');      // '19:00'
departure.format('YYYY-MM-DD HH:mm');            // '2024-08-23 10:00'
```

## Instance Methods

`add()`, `set()`, `startOf()`, `endOf()`, `tz()` and `config()` **change the instance** and return it. Use
[`clone()`](#clone) to keep the original, or [`kk_date.immutable`](#kk_dateimmutable).

Calendar units and fields are those of the wall clock in the timezone of the instance, or else the global one.

### Units

Every method with a unit takes all of them, except that `set()` and `get()` have no `'weeks'`.

| Unit | Adding it | Field of `set()` and `get()`, here of 23 August 2024, 10:30:20.045 |
|------|-----------|------|
| `'milliseconds'` | adds elapsed time | 0 to 999: `45` |
| `'seconds'` | adds elapsed time | 0 to 59: `20` |
| `'minutes'` | adds elapsed time | 0 to 59: `30` |
| `'hours'` | adds elapsed time | 0 to 23: `10` |
| `'days'` | keeps the time of day | the day of the month: `23` |
| `'weeks'` | is adding 7 days | none |
| `'months'` | keeps the day, or takes the last one of the month | 0 to 11: `7` |
| `'quarters'` | is adding 3 months | 1 to 4: `3` |
| `'years'` | is adding 12 months | the year: `2024` |

A week has two numbers, by [`weekStartDay`](CONFIGURATION-GUIDE.md#week-start) and by ISO 8601, and around New Year it can
belong to another year than the date. The [tokens](FORMATTING-GUIDE.md#tokens) `w`, `gggg`, `W` and `GGGG` say which one is meant.

### Display

#### `format(template?)`

The date as text. A template is any combination of the [tokens](FORMATTING-GUIDE.md#tokens); other text goes in
brackets. Without a template, the result is ISO 8601 with the offset; as in `toISOString()`, a year before 0 or after 9999
then has a sign and six digits. The constructor reads it back to the second, except where the offset has seconds, as that of a
place before it had standard time: the text only has its minutes. With the name of the timezone
[in brackets](#iso-8601-and-other-notations) behind it, it is read back to the second there, too. The templates `'X'` and `'x'` alone
return numbers. So in TypeScript, the result for a template that is only known as a `string` is `string | number`:
`String(date.format(template))` is always a text.

```javascript
const date = new kk_date('2024-08-23 10:30:45');
date.format('DD.MM.YYYY HH:mm');  // '23.08.2024 10:30'
date.format('[Today is] dddd');   // 'Today is Friday'
date.format();                    // '2024-08-23T10:30:45+00:00'
new kk_date(new Date('+012024-08-23T10:30:45Z')).format(); // '+012024-08-23T10:30:45+00:00'
date.format('X');                 // 1724409045
```

#### `fromNow()`

The distance to now in words, in the [language](CONFIGURATION-GUIDE.md#language) of the instance or else the global one
(`Intl.RelativeTimeFormat`).

```javascript
new kk_date().add(-5, 'minutes').fromNow();                         // '5 minutes ago'
new kk_date().add(3, 'hours').config({ locale: 'tr' }).fromNow();   // '3 saat sonra'
new kk_date().add(-1, 'days').fromNow();                            // 'yesterday'
```

Unit and amount are those of moment: the time that has passed, rounded (minutes from 45 seconds on, hours from 45
minutes, days from 22 hours, months from 26 days, years from 11 months). A word such as "yesterday", "next month" or, in
some languages, "the day before yesterday" is only used when it is true in the calendar of the instance's timezone.
Otherwise the text counts: on Wednesday at 10:00, Monday at 23:00 is `'1 day ago'` (35 hours), not `'yesterday'`.

#### `toLocaleDateString(locales?, options?)`

#### `toLocaleTimeString(locales?, options?)`

#### `toLocaleString(locales?, options?)`

The methods of `Date`, with the same arguments: `locales` is a language or a list of them, `options` are those of
`Intl.DateTimeFormat` and can also be the only argument. The timezone is that of the instance, or else the global one,
unless `options` has a `timeZone`.

Without `locales` (also `undefined` and `[]`), the language is that of the instance, or else the global one. The global
language only counts once `kk_date.config({ locale })` has been called; before, it is that of the system.

```javascript
kk_date.config({ locale: 'de' });
const date = new kk_date('2024-08-23T10:00:00Z').tz('America/New_York');
date.toLocaleDateString();                          // '23.8.2024'
date.toLocaleTimeString();                          // '06:00:00'
date.toLocaleString({ dateStyle: 'long' });         // '23. August 2024'
date.toLocaleTimeString({ timeZone: 'Asia/Tokyo' }); // '19:00:00'
date.toLocaleDateString('fr', { dateStyle: 'long' }); // '23 août 2024'
```

#### `toISOString()`

#### `toJSON()`

The instant in UTC. `JSON.stringify()` uses `toJSON()`.

```javascript
new kk_date('2024-08-23T10:30:00+03:00').toISOString();       // '2024-08-23T07:30:00.000Z'
JSON.stringify({ at: new kk_date('2024-08-23T10:30:00Z') });  // '{"at":"2024-08-23T10:30:00.000Z"}'
```

#### `toString()`

#### `toDateString()`

#### `toTimeString()`

#### `toUTCString()`

The methods of `Date`. The first three show the timezone of the **system**, whatever timezone is configured.

```javascript
new kk_date('2024-08-23T10:30:00Z').toUTCString(); // 'Fri, 23 Aug 2024 10:30:00 GMT'
```

### Calculate

#### `add(amount, unit)`

Adds an amount of a [unit](#units), negative to subtract. A [duration](#durationtime-unit) can be given instead of
both arguments, and is added like the amount and the unit it was made of.

- Milliseconds to hours are elapsed time: fractions are exact, and an hour is an hour when the clocks change.
- Days to years keep the time of day. Fractions are rounded to whole days or months, and a day the month does not
  have becomes its last one. See the [Timezone Guide](TIMEZONE-GUIDE.md#calculations) for clock changes.

```javascript
new kk_date('2024-08-23 10:30').add(-2, 'hours').format('YYYY-MM-DD HH:mm');  // '2024-08-23 08:30'
new kk_date('2024-08-23 10:30').add(1.5, 'hours').format('YYYY-MM-DD HH:mm'); // '2024-08-23 12:00'
new kk_date('2024-01-31').add(1, 'months').format('YYYY-MM-DD');              // '2024-02-29'
new kk_date('2024-01-31').add(1, 'quarters').format('YYYY-MM-DD');            // '2024-04-30'
new kk_date('2024-08-23 10:30').add(kk_date.duration(90, 'minutes')).format('HH:mm'); // '12:00'
new kk_date('2024-02-10').add(kk_date.duration(1, 'months')).format('YYYY-MM-DD');    // '2024-03-10'
```

Two steps of a month are not always one of two: from 31 January, they lead to 28 or 29 March. For dates that repeat, count from the first one, see
[Advanced Usage](ADVANCED-USAGE.md#what-repeats-payments-appointments).

#### `set(unit, value)`

Sets one [field](#units). Setting the year, the quarter or the month keeps the day, or takes the last one of the
month; other values out of range roll over. Another quarter keeps the place of the month: August, the second month of
its quarter, becomes November in quarter 4.

The integer part of `value` counts. A text has to be a number (`'5'`, from a form); every other value that is
no finite number throws `'Invalid Date'`.

```javascript
new kk_date('2024-08-23 10:30').set('hours', 0).format('YYYY-MM-DD HH:mm'); // '2024-08-23 00:30'
new kk_date('2024-01-31').set('months', 1).format('YYYY-MM-DD');            // '2024-02-29'
new kk_date('2024-08-31').set('quarters', 4).format('YYYY-MM-DD');          // '2024-11-30'
new kk_date('2024-08-23').set('days', 32).format('YYYY-MM-DD');             // '2024-09-01'
new kk_date('2024-08-23').set('hours', null);                               // throws 'Invalid Date'
```

#### `get(unit)`

One [field](#units).

```javascript
const date = new kk_date('2024-08-23 10:30');
date.get('months');   // 7 (August)
date.get('quarters'); // 3
date.get('days');     // 23
```

#### `startOf(unit)`

#### `endOf(unit)`

The first and the last millisecond of the [unit](#units) the date is in: of its hour, its day, its quarter.
Weeks start on [`weekStartDay`](CONFIGURATION-GUIDE.md#week-start), by default on Sunday. One period ends right before the
next one starts, also [where the clocks change at midnight](TIMEZONE-GUIDE.md#calculations).

```javascript
const at = () => new kk_date('2024-08-23 10:30:45');
at().startOf('months').format('YYYY-MM-DD HH:mm:ss.SSS'); // '2024-08-01 00:00:00.000'
at().endOf('months').format('YYYY-MM-DD HH:mm:ss.SSS');   // '2024-08-31 23:59:59.999'
at().endOf('quarters').format('YYYY-MM-DD');              // '2024-09-30'
at().startOf('weeks').format('YYYY-MM-DD');               // '2024-08-18'
at().config({ weekStartDay: 1 }).startOf('weeks').format('YYYY-MM-DD'); // '2024-08-19'
```

### Compare

The other date can be everything the constructor takes. A text is read in the global timezone, also when the instance has
another one:

```javascript
const date = new kk_date('2024-08-23 14:00', { timezone: 'America/New_York' });
date.isSame('2024-08-23 14:00');                                                // false (14:00 UTC)
date.isSame(new kk_date('2024-08-23 14:00', { timezone: 'America/New_York' })); // true
```

The same in `diff()` and [`diff_range()`](ADVANCED-USAGE.md#timezone-of-the-user-in-a-server), where a day can be missing for that reason.

#### `isBefore(date, unit?)`

#### `isAfter(date, unit?)`

#### `isSame(date, unit?)`

#### `isSameOrBefore(date, unit?)`

#### `isSameOrAfter(date, unit?)`

Compare the instants, to the millisecond. With a [unit](#units), the periods are compared that the two dates are in: their hours, days or
quarters. So of two times of one day, neither is before the other with `'days'`. The calendar is that of this date, with its timezone and its
`weekStartDay`.

```javascript
const date = new kk_date('2024-08-23');
date.isBefore('2024-08-25');               // true
date.isAfter(new Date());                  // false
date.isSame('23.08.2024');                 // true
date.isSame('2024-08-23 12:00', 'days');   // true
date.isBefore('2024-08-23 12:00', 'days'); // false
date.isSameOrBefore('2024-08-23 00:00');   // true
date.isSameOrAfter('2024-08-24');          // false
```

#### `isBetween(start, end, unit?)`

Both ends count. With a [unit](#units), whole periods are compared, as in the others: hours, days, quarters.

```javascript
const afternoon = new kk_date('2024-08-25 15:00');
afternoon.isBetween('2024-08-20', '2024-08-25');         // false
afternoon.isBetween('2024-08-20', '2024-08-25', 'days'); // true
```

#### `diff(date, unit, is_decimal?)`

How far the other date is from this one: **positive when it is later** (moment and Day.js count the other way
round). Units are those of `add()`. The result is cut off to a whole number unless `is_decimal` is `true`.

Milliseconds to hours are elapsed time. Days and weeks are whole days between the two wall clocks; the time of day counts.

Months, quarters and years are as many as [`add()`](#addamount-unit) can add to the earlier date without passing the later one. So from
31 January to 29 February it is a month, and from 30 April 12:00 to 31 August 11:00 it is four: `add(4, 'months')` leads to 30 August 12:00.
(moment says three, because it counts back from the 31st.) The decimal numbers are those of moment, except where their whole part would be another
number: 4 here, and 3.9987 in moment.

```javascript
const date = new kk_date('2024-08-23');
date.diff('2024-08-25', 'days');                                   // 2
date.diff('2024-08-20', 'days');                                   // -3
new kk_date('2024-01-01 10:00').diff('2024-01-03 09:00', 'days');  // 1
new kk_date('2024-01-31').diff('2024-02-29', 'months');            // 1
new kk_date('2024-04-30 12:00').diff('2024-08-31 11:00', 'months'); // 4
new kk_date('2024-08-01').diff('2024-08-23 12:00', 'weeks', true); // 3.2142857142857144
```

**Where the clocks change**, the time of day decides, as in Temporal:

- A month that would end at a time the clocks skip ends where `add()` leads, behind it. Backward, it is counted from the later date, where that time may
  exist: then it can be a month in this direction only.
- In an hour that occurs twice, the clocks count and not the time that has passed: at the second 01:15, a month that ends at 01:30 is not over, although
  the first 01:30 was before it.
- Days and weeks are always the difference of the two clocks, as in moment: 24 hours and 45 minutes on them are a day, also when `add(1, 'days')` leads
  behind a time that is skipped.

```javascript
const inNewYork = (text) => new kk_date(text).tz('America/New_York');
// (the clocks skip the time from 02:00 to 03:00 on 8 March 2026)
const [february, march] = [inNewYork('2026-02-08T02:30-05:00'), inNewYork('2026-03-08T03:00-04:00')];
february.clone().add(1, 'months').format('D MMMM HH:mm');          // '8 March 03:30'
february.diff(march, 'months');                                    // 0
march.clone().add(-1, 'months').format('D MMMM HH:mm');            // '8 February 03:00'
march.diff(february, 'months');                                    // -1
inNewYork('2026-03-07T02:30-05:00').diff('2026-03-08T03:15-04:00', 'days'); // 1 (add(1, 'days') leads to 03:30)
// (they show the time from 01:00 to 02:00 twice on 1 November 2026)
inNewYork('2026-10-01T01:30-04:00').diff('2026-11-01T01:15-05:00', 'months'); // 0
```

To know whether a month has passed since a date, compare with its end: `now.isSameOrAfter(start.clone().add(1, 'months'))`.

To count calendar days whatever the time of day, take the starts of the days:

```javascript
const [a, b] = [new kk_date('2024-01-01 10:00'), new kk_date('2024-01-03 09:00')];
Math.round(a.clone().startOf('days').diff(b.clone().startOf('days'), 'days', true)); // 2
```

#### `diff_range(end, unit, template?)`

The formatted dates (default `'YYYY-MM-DD'`) from this one to `end`, one for each unit; numbers with the templates `'X'` and
`'x'`, as in [`format()`](#formattemplate). For days, weeks, months, quarters and years the time of day of `end` does not
matter; an `end` before this date gives this date only. The steps count from this date: from 15 January to 10 March, those of a month are
15 January and 15 February. For a report with a row for each month, begin with [`startOf()`](ADVANCED-USAGE.md#reports-by-day-week-or-month).

```javascript
new kk_date('2024-08-20').diff_range('2024-08-23', 'days');            // ['2024-08-20', '2024-08-21', '2024-08-22', '2024-08-23']
new kk_date('2024-01-31').diff_range('2024-04-30', 'months');          // ['2024-01-31', '2024-02-29', '2024-03-31', '2024-04-30']
new kk_date('2024-08-23 10:00').diff_range('2024-08-23 12:00', 'hours', 'HH:mm'); // ['10:00', '11:00', '12:00']
new kk_date('2024-08-23').diff_range('2024-08-24', 'days', 'X');       // [1724371200, 1724457600]
```

With `'days'`, a date the timezone has skipped is left out (Samoa had no 30 December 2011). The list has no limit but the memory: up to
`'9999-12-31'`, which often stands for "no end", there are 3 million days, and 70 million hours, for which a process has no room.

### Timezone

#### `tz(timezone)`

Shows and calculates in another [timezone](TIMEZONE-GUIDE.md#names-of-timezones). The instant stays the same.

```javascript
const date = new kk_date('2024-08-23T10:00:00Z').tz('America/New_York');
date.format('YYYY-MM-DD HH:mm'); // '2024-08-23 06:00'
date.getTime();                  // 1724407200000
```

#### `getTimezoneInfo(timezone?)`

What applies at this date in a timezone, by default that of the instance. Offsets are in milliseconds.
`standardOffset` is the offset without and `daylightOffset` that with [daylight saving
time](TIMEZONE-GUIDE.md#daylight-saving-time): `offset` is one of them, and in a year without daylight saving time they
are the same.

```javascript
new kk_date('2024-08-23').getTimezoneInfo('America/New_York'); // { timezone: 'America/New_York', offset: -14400000, isDST: true, abbreviation: 'EDT', standardOffset: -18000000, daylightOffset: -14400000 }
```

#### `isDST(timezone?)`

Whether [daylight saving time](TIMEZONE-GUIDE.md#daylight-saving-time) applies at this date: the offset is larger than the
standard one, and the clocks go back again. (Moment.js does not ask for the second: it says `true` until the end of the
year in which a timezone stays on its summer time.)

```javascript
new kk_date('2024-08-23').isDST('America/New_York'); // true
new kk_date('2024-08-23').isDST('Australia/Sydney'); // false
```

#### `getTimezoneAbbreviation(timezone?)`

The short name of the timezone at this date. It comes from the engine, which has an offset instead for many
timezones.

```javascript
new kk_date('2024-08-23').getTimezoneAbbreviation('America/New_York'); // 'EDT'
new kk_date('2024-08-23').getTimezoneAbbreviation('Europe/Istanbul');  // 'GMT+3'
```

### Value

#### `getTime()`

#### `valueOf()`

Milliseconds since 1 January 1970, UTC. Because of `valueOf()`, instances can be compared and subtracted. (To subtract them, TypeScript wants
`getTime()`, as for a `Date`.)

```javascript
new kk_date('2024-08-23T10:00:00Z').getTime();                  // 1724407200000
new kk_date('2024-08-23') < new kk_date('2024-08-24');          // true
new kk_date('2024-08-24') - new kk_date('2024-08-23');          // 86400000
```

#### `getDate()`

The `Date` of the instance itself, not a copy (a copy in `kk_date.immutable`).

```javascript
new kk_date('2024-08-23T10:00:00Z').getDate().toISOString(); // '2024-08-23T10:00:00.000Z'
```

**Databases** get this `Date`, and never the instance itself (as with Moment.js and Day.js). The drivers do not know it: those of PostgreSQL send its
JSON, the time in UTC, and a column of the type `date` or `timestamp` can then have another day without an error; that of MongoDB stores an object
that is no date, and finds nothing with it. A column that has only a day gets the text, `date.format('YYYY-MM-DD')`: a `Date` is that day only in the
timezone of the process. The same when such a column is read: the drivers make midnight of the process out of the day, which is the day before
in a global timezone west of it. Let the driver give the text (`pg.types.setTypeParser(1082, (text) => text)`, `dateStrings: ['DATE']` in mysql2).

#### `toTemporalInstant()`

The date as a `Temporal.Instant`. It throws in engines without Temporal (Node.js before 26).

```javascript
new kk_date('2024-08-23T10:00:00Z').toTemporalInstant().toString(); // '2024-08-23T10:00:00Z'
```

#### `clone()`

An independent instance with the same date, timezone, language and week start. (`new kk_date(date)` copies the date
only.)

```javascript
const start = new kk_date('2024-08-23T10:00:00Z').tz('Asia/Tokyo');
const end = start.clone().add(2, 'hours');
[start.format('HH:mm'), end.format('HH:mm')]; // ['19:00', '21:00']
```

`clone()` makes an instance of the same class, and so does every method of `kk_date.immutable`. For a class of your own that extends one of
them, its constructor has to work with an instance as its only argument, or the class needs a `clone()` of its own. The constructor itself must
not call `clone()`, nor such a method of `immutable`: each of them calls the constructor again. The date is always that of the original.

#### `isValid()`

`true`: an invalid input throws in the constructor. To check a text without an exception, use the static
[`kk_date.isValid()`](#isvalidtext-format-is_strict).

#### `duration(seconds)`

[`kk_date.duration(seconds, 'seconds')`](#durationtime-unit).

#### `valueOfLocal()`

The instant at which the clocks of the global timezone show what those of the system show at this date. Kept for
older code; it is `valueOf()` when both timezones are the same.

### Settings

#### `config(options)`

Settings of this instance: `timezone` (like `tz()`), `locale` and `weekStartDay`. See the
[Configuration Guide](CONFIGURATION-GUIDE.md#global-and-instance-settings), also for what throws.

```javascript
const date = new kk_date('2024-08-23 10:00').config({ timezone: 'Europe/Berlin', locale: 'de' });
date.format('dddd, DD MMMM YYYY HH:mm'); // 'Freitag, 23 August 2024 12:00'
```

## Static Functions

### Validation

#### `isValid(text, format, is_strict?)`

Whether a text has a format, which can be any combination of tokens. A number is converted to a text first (`2024` is valid for `'YYYY'`).
It compares a text with the form of a template. Whether it is exactly one date says the constructor, which [refuses a few more](#with-a-format).

**By default**, only the shape is checked:

- Digits and names are in their places, months go up to 12, days up to 31, also in a month that has fewer (the constructor refuses these).
  `DD MMMM`, `DD MMMM YYYY` and its forms with a weekday also take one digit for the day (`'5 January 2024'`; not `DD MMMM dddd`), and
  `Do MMMM YYYY` a day without its suffix (`Do MMM YYYY` does not). Names and suffixes are taken in any case (`'23RD AUGUST 2024'`).
- `hh:mm`, `hh:mm:ss` and `hh:mm:ss.SSS` need ` AM` or ` PM` at the end, as `format()` writes them. In every other template with `h` or `hh` and
  without `A` or `a` they can be missing. The same with `is_strict`.
- Hours go up to 29; up to 23 in `YYYY-MM-DD HH`, `YYYY.MM.DD HH`, `DD-MM-YYYY HH`, `YYYYMMDDHHmmss` and
  `YYYY-MM-DDTHH:mm:ss`. `HH:mm` also takes seconds.
- `YYYY`, `GGGG` and `gggg` take any four digits, 0000 to 9999, and with `is_strict` as well. So a typing error can be valid: `'0202-08-23'`. In a
  form, compare the date, too: `date.isBetween('1900-01-01', '2100-12-31')`.
- Many predefined formats take two digits for `YYYY` as well (`'24-08-23'` is valid for `YYYY-MM-DD`, but `'201011'` not for `YYYYMMDD`: it is
  November 2010 without a day).
- `M`, `D`, `Do`, `H`, `h`, `m` and `s` also take a zero in front (`'08'`).
- `X` takes up to 16 digits behind its point, as Python and JavaScript write them (`'1724407200.123456'`; three with `is_strict`). The constructor
  cuts off what is behind the milliseconds, however many digits there are. With `X.SSS`, as `format()` prints it, the milliseconds are a number of their
  own that is added: `'-1.500'` is half a second before 1970, and one and a half with `X`.

**With `is_strict`**, which everything below is about, the rules are those of moment's strict mode: the date has to exist (29 February does when there
is no year), hours end at 23 or `24:00`, names have the form of the token, in any language (an abbreviation [with or without its
period](FORMATTING-GUIDE.md#reading-dates-in-other-languages)), and tokens of one letter have no leading zero. When a template has a field twice,
also in another notation (`MMMM` and `MM`), the last one counts for the date. Some things are stricter than in moment:

- `Do` takes no leading zero, and `24:00` is not taken by the five formats that end at 23 above.
- The weekday of a text has to be that of the date, as a name and as a number (`d` or `do`, `E`, `e`). Without a year, a month and a day these
  only have to be the same one. Of two names, or of the same number twice, the last one counts, as for every field.
- Week 53 needs a year that has one: that of `GGGG` or `gggg`, else that of the date. The first three days of January can also be in
  that of the year before.
- Each value of a field that is there twice has to be possible on its own: `29` is no hour in `'29 10'`.

Everything else in which a text contradicts itself is taken, as in moment: a quarter, a day of the year or a week that is not that of the date, also
when nothing else tells the date (`'2024-236 Monday'` for `YYYY-DDDD dddd`, though that day was a Friday; only the day 366 needs a leap year), an hour
of `h` or `k`, AM or PM that are not those of `H` (`'14:30 2:30 AM'` for `HH:mm h:mm A`), and a timestamp of another day. Two different timezones
are not compared, either (`'+03:00 UTC'` for `Z z`), and nobody looks whether the name of one exists: `'10:30 XYZ'` is valid for `HH:mm z`. The
constructor refuses all of these.

Of the ordinals, only `Do` needs its suffix. `Mo`, `Qo`, `DDDo`, `do`, `wo` and `Wo`, which moment does not read, can be without it, and `Mo` also
with a zero in front: `'2024 08'` is valid for `YYYY Mo`. The suffix can be that of another number or language (`'3th'`, `'3.'`, `'3º'`, `'3日'`).

Without anything between two numbers, there can be several ways to divide a text. It is valid when one of them is a date that exists: `'2024111'` is
11 January or 1 November for `YYYYMD`. The text of a timezone does not begin with a digit (`'2024-2-30UTC'` is not valid for `YYYY-M-Dz`), and takes
no part of a name or a number next to it: `'bazar ertəsi'` is Monday in Azeri, `'bazar'` Sunday, and `'2024-01 UTC15'` the 15th for `YYYY-MM zD`.

`e`, `w` and `gg` count from the global [`weekStartDay`](CONFIGURATION-GUIDE.md#week-start); that of an instance is not known here. `GG` and
`gg` mean the year next to that of the date; without a date they are 1969 to 2068, like `YY`.

A name can have a text of the template or another field directly next to it: `'2024111 Cumadır'` is valid for `YYYYMD dddd[dır]` (Friday,
1 November, in Turkish), `'2024111 44thCuma'` for `YYYYMD Wodddd`, `'FridayAugust'` for `ddddMMMM`, `'2024111 FridayPM'` for `YYYYMD ddddA`. Where
letters can be divided in several ways, the one counts that is nearest to what `format()` writes for `A`, `a` and a timezone: `'KamAMUTC'` for `dddAz`
is `Kam` (Thursday in Indonesian), `AM` and `UTC`, and not `K` (Tuesday in Hungarian), `am` and `AMUTC`. Two things still need a space or a sign
between them:

- a name and a timezone that `z` does not write, above all its name in words (`zzz`): `'DoMittlere Greenwich-Zeit'` is not valid for `dddzzz`, as it
  could be `Do`, Thursday in German, or `Dom`, Sunday in Italian. `'DoMEZ'` is not valid for `dddz`, `'DoUTC'` is.
- a weekday and a month in one of the [rarer languages](FORMATTING-GUIDE.md#reading-dates-in-other-languages), unless it is the global one.

```javascript
kk_date.isValid('2024-08-23', 'YYYY-MM-DD');                // true
kk_date.isValid('2024-23-08', 'YYYY-MM-DD');                // false
kk_date.isValid('31/12/2024 23:59', 'DD/MM/YYYY HH:mm');    // true

kk_date.isValid('2021-02-30', 'YYYY-MM-DD');                // true
kk_date.isValid('2021-02-30', 'YYYY-MM-DD', true);          // false
kk_date.isValid('25:00', 'HH:mm');                          // true
kk_date.isValid('25:00', 'HH:mm', true);                    // false
kk_date.isValid('23 Aug 2024', 'DD MMMM YYYY', true);       // false (MMMM is the full name)
kk_date.isValid('Monday, 23 August 2024', 'dddd, DD MMMM YYYY', true); // false (a Friday)
kk_date.isValid('2024-08-23 1', 'YYYY-MM-DD E', true);      // false (5 is Friday)
kk_date.isValid('2021-01-01 20-W53', 'YYYY-MM-DD GG-[W]WW', true); // true (this day is in the last week of 2020)
kk_date.isValid('2021-01-01 21-W53', 'YYYY-MM-DD GG-[W]WW', true); // false (2021 has 52 weeks)
kk_date.isValid('01.01.2027 KW 53', 'DD.MM.YYYY [KW] W', true); // true
kk_date.isValid('30 August 2024 (02)', 'DD MMMM YYYY (MM)', true); // false (30 February)
kk_date.isValid('29 10', 'HH HH', true);                    // false
kk_date.isValid('20240112401', 'YYYYMMDHmm', true);         // true (12 January, 4:01)
kk_date.isValid('2024111 5', 'YYYYMD E', true);             // true (1 November, a Friday)
kk_date.isValid('2024-236 Monday', 'YYYY-DDDD dddd', true); // true (a Friday, but this is not compared)
kk_date.isValid('14:30 2:30 AM', 'HH:mm h:mm A', true);     // true (nor is this)
kk_date.isValid('2024 08', 'YYYY Mo', true);                // true
kk_date.isValid('2024-08 23', 'YYYY-MM Do', true);          // false (Do needs its suffix)
```

### Durations

#### `duration(time, unit)`

A length of time, split into `years`, `months`, `weeks`, `days`, `hours`, `minutes`, `seconds` and `milliseconds`. `time` is a
whole number of a [unit](#units); when it is negative, so are all parts. Without a date to count from, a month has 31 days, a
quarter three such months and a year 365 days; for the months between two dates use [`diff()`](#diffdate-unit-is_decimal).
[`add()`](#addamount-unit) has a date, and counts a duration of days, weeks, months, quarters or years on the calendar: 24 hours and one day
have the same length, but are not always added alike.

The methods `asMilliseconds()`, `asSeconds()`, `asMinutes()`, `asHours()`, `asDays()`, `asWeeks()`, `asMonths()`,
`asQuarters()` and `asYears()` give the whole length in one unit. Two durations can be compared and subtracted: `a > b`, `a - b` (in milliseconds).

```javascript
const flight = kk_date.duration(1530, 'minutes');
[flight.days, flight.hours, flight.minutes]; // [1, 1, 30]
flight.asHours();                            // 25.5
const early = kk_date.duration(-90, 'minutes');
[early.hours, early.minutes];                // [-1, -30]
early < flight;                              // true
kk_date.duration(1.5, 'hours');              // throws 'Invalid amount for duration: 1.5'
```

### Configuration

#### `config(options)`

Changes the global settings `timezone`, `locale`, `weekStartDay`, `strict` and `disambiguation`, see the
[Configuration Guide](CONFIGURATION-GUIDE.md).

#### `setTimezone(timezone)`

#### `getTimezone()`

The global timezone, in which texts are read and dates displayed. By default that of the system, also
[when it changes](TIMEZONE-GUIDE.md#when-the-timezone-of-the-system-changes).

```javascript
kk_date.setTimezone('Europe/Istanbul');
kk_date.getTimezone();                                    // 'Europe/Istanbul'
new kk_date('2024-08-23 10:00').toISOString();            // '2024-08-23T07:00:00.000Z'
kk_date.setTimezone('Mars/Olympus');                      // throws 'Invalid timezone: Mars/Olympus'
```

#### `setUserTimezone(timezone)`

#### `getUserTimezone()`

The default of the third argument of [`convertToTimezone()`](#converttotimezonedate-target-source), and nothing
else. To show dates in the timezone of a user, use `tz()`.

### Timezones

The `date` of these functions can be everything the constructor takes; without it, it is now.

#### `getTimezoneOffset(timezone, date?)`

The offset from UTC in milliseconds.

```javascript
kk_date.getTimezoneOffset('America/New_York', '2024-07-15') / 3600000; // -4
```

#### `getTimezoneInfo(timezone, date?)`

#### `isDST(timezone, date?)`

#### `getTimezoneAbbreviation(timezone, date?)`

The [methods of the same name](#timezone) for any date. For an unknown timezone, `isDST()` returns `false` and
`getTimezoneAbbreviation()` the name it was given; `getTimezoneInfo()` throws.

```javascript
kk_date.isDST('Europe/Paris', '2024-07-15');                   // true
kk_date.getTimezoneAbbreviation('America/New_York', '2024-01-15'); // 'EST'
```

#### `convertToTimezone(date, target, source?)`

A `Date` moved by the difference between two timezones, so that its UTC fields show the clock of `target` when those of
`date` show the clock of `source` (default: the [user timezone](#setusertimezonetimezone)). The result is another
instant: to display a date in a timezone use `tz()`.

```javascript
kk_date.convertToTimezone('2024-08-23T15:00:00Z', 'Asia/Tokyo', 'UTC').toISOString();       // '2024-08-24T00:00:00.000Z'
kk_date.convertToTimezone('2024-03-10T04:00:00Z', 'UTC', 'America/New_York').toISOString(); // '2024-03-10T08:00:00.000Z' (04:00 in New York)
```

A time that the clock of `source` shows twice is the first one, and one that it skips moves forward by the gap, as in
[texts](TIMEZONE-GUIDE.md#times-that-occur-twice-or-never). For now (`undefined` as the `date`), the result shows the
present clock of `target`, whatever `source` is.

#### `checkTimezone(timezone)`

Returns `true`, or throws for a name the engine does not know.

```javascript
kk_date.checkTimezone('Europe/Berlin'); // true
kk_date.checkTimezone('Berlin');        // throws 'Invalid timezone: Berlin'
```

#### `getAvailableTimezones()`

The names of all timezones of the engine and `'UTC'` (`Intl.supportedValuesOf('timeZone')`; a list of common ones in
engines without it).

### Performance

#### `prepare(options?)`

Asks `Intl` now for what the first calls would ask for: the names of months and weekdays in all languages, how a date is
written in the global one, and the offsets of the global timezone from a year ago to a year ahead. `options` can name more
`timezones` and `locales`, all of `getAvailableTimezones()` if need be; a name in other letters (`timeZones`) throws. In Node.js most of this
happens on its own for the global settings, see the [Performance Guide](PERFORMANCE.md#the-first-call).

```javascript
kk_date.prepare({ timezones: ['America/New_York', 'Asia/Tokyo'], locales: ['de', 'tr'] }); // true
```

### Cache

The optional cache of parsed texts, see the [Performance Guide](PERFORMANCE.md#the-optional-cache-of-texts).

#### `caching(options)`

`status` (boolean) turns it on or off, and `defaultTtl` is the time to live in seconds, above 0 (default 1300, `Infinity` for
no end). Only whole seconds count, and at least one. What is not given stays as it is. A wrong value or a name in other letters (`defaultTTL`)
throws, and then nothing changes; other names are ignored. `caching()` without any argument turns the cache off.

#### `caching_status()`

Its state: among others `status`, `totalHits` (results that were used), `totalMisses`, `cacheSize` (entries),
`maxCacheSize` and `size` (of the texts and numbers in it, a text such as `'1.03 MB'`).

#### `caching_flush()`

Empties it. Returns `false` when it is turned off.

```javascript
kk_date.caching({ status: true, defaultTtl: 3600 });
new kk_date('23 August 2024');
new kk_date('23 August 2024');
kk_date.caching_status().totalHits; // 1
kk_date.caching_flush();            // true
kk_date.caching({ status: 'on' });  // throws 'status must be a boolean'
```

## Instance Properties

- `date`: the `Date` of the instance.
- `detected_format`: how the input was read. The format that was given, a predefined format, `'ISO8601'` or `'RFC2822'` (texts with a timezone),
  `'Xx'` (numbers), `'now'` (no input, `Date`, `Temporal.Instant`, `Temporal.ZonedDateTime`, a date of another library),
  `'kkDate'` (another instance), or `null` (other texts, and the other types of Temporal). It is not always the
  predefined format you would choose: `'10:30:00'` and `'02:30 PM'` give `HH:mm`, `'23 Aug 2024'` gives `DD MMMM YYYY`, `'23 Aug 2024 10:30'` and
  `'2024-08-23T10:30:45'` give `null`. Whether a text has a format says [`kk_date.isValid(text, format)`](#isvalidtext-format-is_strict).
- `temp_config`: the settings of the instance. Change them with `config()` and `tz()`; the object itself is frozen.

There are no others, and only the methods that [change the instance](#instance-methods) write to them. Reading a date is
never noticed: two equal instances stay equal for `assert.deepStrictEqual()` and `toEqual()`, a frozen one can be
formatted (to change it is a `TypeError`), and the observers of Vue and Vuex report no change.

```javascript
new kk_date('23.08.2024').detected_format;           // 'DD.MM.YYYY'
new kk_date('23 Aug 2024').detected_format;          // 'DD MMMM YYYY'
new kk_date('23 Aug 2024 10:30').detected_format;    // null
new kk_date('2024-08-23T10:00:00Z').detected_format; // 'ISO8601'
```

## Errors

| Message | Reason |
|---------|--------|
| `Invalid Date` | The input is no date, the value for `set()` is no number, or a result is outside the range of `Date` (the years -271821 to 275760). When a method of an input threw, for example its `toString()`, `cause` is this error |
| `Invalid Date: … occurs twice in …`, `… does not exist in …` | `disambiguation: 'reject'` |
| `Invalid format ! … !` | The text does not match the format, or can be read with it in more than one way |
| `Unsupported Format! … !` | The format names no date, or one that is not complete in a way that can be read: [With a format](#with-a-format) |
| `Invalid template !` | `isValid()` without a format, or with one without any token |
| `template is not right` | `format()` with a template without any token |
| `Invalid timezone: …` | Not a [timezone](TIMEZONE-GUIDE.md#names-of-timezones) the engine knows; in a text with a format, also the name of one (for `z`), and an offset of more than 14 hours. `getTimezoneInfo()` and `convertToTimezone()` put `Failed to …` in front |
| `Invalid unit for …: …. Must be one of: …` | An unknown unit, like `'day'`: the message names the method, the unit and the units it takes |
| `Invalid amount for …: …` | An amount for `add()` that is no number, or one for `duration()` that is no whole number |
| `fromNow() requires …`, `toTemporalInstant() requires …` | The engine has no `Intl.RelativeTimeFormat` or no `Temporal` |
| `caching() takes …`, `status must be …`, `defaultTtl must be …` | A setting of `caching()` |
| `prepare() takes …`, `timezones must be an array`, `locales must be an array` | A setting of `prepare()` |
| `weekStartDay must be …`, `strict must be …`, `disambiguation must be …`, `locale not valid …` (or the error of `Intl`) | A setting |
| `Unknown option '…': did you mean '…'?` | A setting in other letters, like `timeZone` or `weekstartday` |
| `Option '…' belongs to …` | A setting that has no effect there: `locale` or `weekStartDay` in the constructor, `strict` or `disambiguation` in `config()` of an instance |
| `config() takes an object of settings, …` | The argument of `config()` is none |
| `Invalid arguments: the order is …` | The third argument of the constructor is no option, there are options twice, a list of formats, or a fourth argument |
| The error of `Intl` (`Incorrect locale information provided`, …) | A language or an option of `toLocale…String()` that does not exist, as for `Date`. Or `Intl` itself has failed, without memory or with a full stack: then no other answer is made up, and the next call asks again |

A method that throws leaves the instance as it was.
