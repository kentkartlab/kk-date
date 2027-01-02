# Upgrading from 5.2 to 6

For an application that runs with kk-date 5.2. Look through the first column of the tables: what is not there gives the same as
before, as far as we know. The worst comes first.

**From an older version**, read first what changed before: from 5.1 the section [v5.2.0](../CHANGELOG.md#v520) of the changelog (the most important
is in the [README](../README.md#upgrading)), from 5.0 also [v5.1.0](../CHANGELOG.md#v510), and from 4 all sections of version 5.

- [Does This Concern You?](#does-this-concern-you): [another result without an error](#another-result-without-an-error), [an error](#an-error),
  [printed differently](#printed-differently), [inside](#inside)
- [Negative Numbers](#negative-numbers)
- [TypeScript](#typescript)
- [Try It with Your Own Data](#try-it-with-your-own-data)
- [What Stays](#what-stays)

The examples were run with both versions. Where nothing else is said, the global timezone is UTC and the language English. An example that is only
a text stands for `new kk_date(text)`, `date` is Monday, 19 August 2024, 10:30, and today is 19 August 2026.

## Does This Concern You?

### Another Result without an Error

| You use | 5.2.0 | 6.0.0 | What to do |
|---------|-------|-------|------------|
| Negative numbers of ten digits: `new kk_date(-1262304000)` | `1969-12-17 09:21:36` | `1930-01-01` | Say whether they are seconds or milliseconds, see [below](#negative-numbers) |
| `process.env.TZ`, set after kk-date was loaded (`dotenv`, tests), and no global timezone: texts are read in it and dates printed | in the timezone of the start | in the new one, like `Date` | Set the timezone you mean: `kk_date.setTimezone('Europe/Istanbul')` |
| A server with an abbreviation as its timezone: `TZ=JST`, `PST`, `CST`, `IST`. `Date` is in UTC there | `getTimezone()` is `Asia/Tokyo`, and `tz('Asia/Tokyo')` nine hours off | `UTC`, and right | Set `TZ=Asia/Tokyo`, or `kk_date.setTimezone('Asia/Tokyo')` |
| Texts with a timezone that was skipped: between parentheses, or behind a day without a year. Here in Istanbul: `'2024-08-23 10:30 (UTC)'`, `'2024-08-23 10:30 (GMT+2)'`, `'2024-08-23 10:30 (EST)'`, `'23 Aug UTC'` | `2024-08-23 10:30`, `2026-08-23` | `2024-08-23 13:30`, `2024-08-23 11:30`, `2024-08-23 18:30`, `2026-08-23 03:00` | It counts now. If it is wrong in your data, remove it before you read the text |
| Texts with AM or PM in front of the time: `'PM 2:30 23.08.2024'`, `'오후 2:30 2024-08-23'` | `2024-08-23 02:30` | `2024-08-23 14:30` | Nothing for new texts. Correct what was stored |
| Dates with names or digits of other languages: `'mardi, mai 14, 2024'`, `'mar ene 9 2024'` in Spanish, `'31 listopada 2024'`, `'Tháng 1 5 2024'`, `'15 févr. 60'`, `'٢٣ August 2024'` | `2024-03-14`, `2024-03-09`, `2024-12-01`, `2024-05-01`, `2060-02-15`, `2024-08-01` | `2024-05-14`, `2024-01-09`, `2024-10-31`, `2024-01-05`, `1960-02-15`, `2024-08-23` | Nothing for new texts. Correct what was stored. Names are for people; let programs exchange ISO 8601 |
| Short dates of Korean, when it is the global language, as `Intl` prints them and as people write them: `'24. 1. 13.'`, `'24.01.13'` | `2013-01-24` | `2024-01-13` | Nothing for new texts. Correct what was stored. If you have such texts with the day first, give the format: `DD.MM.YY` |
| Years with an apostrophe, or behind the period of a month: `"Aug '24"`, `'10:30 08-Nov.-14'` | `2026-08-24`, `2026-11-09 00:30` | `2024-08-01`, `2014-11-08 10:30` | Nothing for new texts. Correct what was stored |
| What programs print: SAS `'10NOV05:03:49:19'`, logs with a short year `'23/Aug/21:10:30:00'`, Go in China `'2024-08-23 15:30:45 +0800 CST'` | `2026-11-10 05:03:49.019`, `2026-08-23 21:10:30`, `2024-08-23 21:30:45` | `2005-11-10 03:49:19`, `2021-08-23 10:30`, `2024-08-23 07:30:45` | Nothing for new texts. Correct what was stored |
| The constructor to find out whether something is a date: `'9:30'`, `'2:30 pm'`, `'2024-W34'`, `'23 Ağustos 2024 2:30 ÖS'` | `Invalid Date` | `2026-08-19 09:30`, `2026-08-19 14:30`, `2024-08-19`, `2024-08-23 14:30` | More texts are read. Where one form is right, ask for it: `kk_date.isValid(text, format, true)`. Slashes are month first, also where the country writes the day first |
| `try` and `catch` around a format the constructor did not take, with another way behind it: `new kk_date('03/08/2024 10:30', 'DD/MM/YYYY HH:mm')` | `Unsupported Format! DD/MM/YYYY HH:mm !` | `2024-08-03 10:30` | Nothing: every format is read now. But where the other way was to leave the format out, the date is another one (8 March) |
| `isValid()`, or the constructor with a format, to refuse years nobody means: `kk_date.isValid('0202-08-23', 'YYYY-MM-DD')`, `kk_date.isValid('9999/12/31', 'YYYY/MM/DD', true)`, `new kk_date('9999-12-31', 'YYYY-MM-DD')` | `false`, `Invalid format ! YYYY-MM-DD !` | `true`, `9999-12-31` | Every year from 0000 to 9999 is one now, also with a typing error or from another calendar (2567 is 2024 in Thailand). In a form, compare the date as well: `date.isBetween('1900-01-01', '2100-12-31')` |
| Durations that are compared: `kk_date.duration(5, 'days') > kk_date.duration(1, 'days')` | `false` | `true` | Look at the code behind such a condition: it has never run, and with `<=` always |
| `add()` with a duration of days, weeks, months or years: `new kk_date('2024-02-10').add(kk_date.duration(1, 'months'))`, `new kk_date('2024-02-10').add(kk_date.duration(1, 'years'))` | `2024-03-12`, `2025-02-09` | `2024-03-10`, `2025-02-10` | Nothing, if you meant a month. It was elapsed time, with 31 days for a month, 365 for a year and 24 hours for a day: if you want that, write `add(31, 'days')` or `add(24, 'hours')`. A duration which 5.2.0 has made, stored as JSON, is added as before |
| `isBefore()`, `isAfter()`, `isSame()`, `isSameOrBefore()` and `isSameOrAfter()` with a unit: `date.isSame('2024-08-19', 'days')`, `date.isBefore('2024-08-19 17:00', 'days')` | `false`, `true` | `true`, `false` | Look at the code behind such a condition: the unit was ignored, and the instants compared |
| Seconds with more than three decimals (Python, PostgreSQL), dates of Moment.js and Day.js: `new kk_date(1724457599.999999)`, `new kk_date(moment('2024-08-23T10:30:45.123Z'))` | `2024-08-24`, `2024-08-23 10:30:45` | `2024-08-23 23:59:59.999`, `2024-08-23 10:30:45.123` | Nothing, unless you compare with values that were stored by 5.2.0: those were rounded up, or have no milliseconds |
| Strict `isValid()` for a weekday in numbers, or a field that is there twice: `kk_date.isValid('2024-08-23 1', 'YYYY-MM-DD E', true)`, `kk_date.isValid('30 August 2024 (02)', 'DD MMMM YYYY (MM)', true)`, `kk_date.isValid('29 10', 'HH HH', true)` | `true` | `false` | Nothing: this day was a Friday (5), there is no 30 February and no 29th hour |
| ... for week 53, or fields without separators: `kk_date.isValid('01.01.2027 KW 53', 'DD.MM.YYYY [KW] W', true)`, `kk_date.isValid('2024101', 'YYYYMD', true)`, `kk_date.isValid('2024-08-23 FridayUTC', 'YYYY-MM-DD ddddz', true)` | `false` | `true` | Nothing: `format()` prints them |
| `isDST()` and `getTimezoneInfo()` after a change of the clocks that stayed: `kk_date.isDST('Europe/Istanbul', '2016-12-15')`, `kk_date.isDST('Europe/Moscow', '2011-12-15')`; and in a year without a change back: `kk_date.isDST('America/Santiago', '2015-07-15')` | `true`, `false` | `false`, `true` | Remove corrections of your own. The offset is the same |
| `convertToTimezone()` for the hours around a change of the clocks: `kk_date.convertToTimezone('2024-03-10T04:00:00Z', 'UTC', 'America/New_York')` | `2024-03-10 09:00` | `2024-03-10 08:00` | Nothing: it was an hour off |
| `diff()` in months and years from the last day of a month to a later day of a longer one, at an earlier time: `new kk_date('2024-04-30 12:00').diff('2024-08-31 11:00', 'months')` | `3` | `4` | Nothing: `add(4, 'months')` leads to 30 August 12:00, which is before it. The decimal number is 4 as well, and was 3.9987 |
| `diff()` in the last minutes of a month, a quarter or a year that ends in an hour the clocks skip next to midnight, here in Nuuk: `new kk_date('2027-02-27 23:30').diff('2027-03-28 00:15', 'months')` | `1` | `0` | Nothing: the month ends at 00:30, where `add(1, 'months')` leads |
| `diff()` in months, quarters and years to a day on which the clocks go back at midnight, here in the Azores: `new kk_date('2026-01-25').diff('2026-10-25', 'months')` | `8` | `9` | Nothing |
| `startOf()` and `endOf()` on a day with two midnights (St. John's until 2010, and seven more timezones): `new kk_date('2010-11-07 12:00').startOf('days').toISOString()` | `2010-11-07T02:30:00.000Z` | `2010-11-07T03:30:00.000Z` | Nothing |
| A weekday behind the time that is a timezone in English, here in Slovak and in Bratislava: `'20.08.2024 10:30 ut'` (Tuesday, not Universal Time) | `2024-08-20 12:30` | `2024-08-20 10:30` | Nothing for new texts. Correct what was stored |
| A short weekday with the format `ddd`, when it is another day in a second language, here in Turkish: `new kk_date('Sa', 'ddd')` (Saturday in German) | `2026-08-22` | `2026-08-18` | Nothing: it is Tuesday, as `format('dd')` prints it |

### An Error

The first rows are about texts, which can fail at any time. The others are about code, and the first run shows them.

| You use | 5.2.0 | 6.0.0 | What to do |
|---------|-------|-------|------------|
| Days that do not exist: `'2026-02-30'`, `'31.04.2026'`, `'30 February 2026'`, `'29 Feb'` (in 2026), `new kk_date('30.02.2026', 'DD.MM.YYYY')` | `2026-03-02`, `2026-05-01`, `2026-03-02`, `2026-03-01`, `2026-03-02` | `Invalid Date` | Nothing if you catch the error: there is no such day. If the days from the first of the month on are meant, `new kk_date('2026-02-01').set('days', 30)` still is 2 March |
| A year of two digits in front of the name of a month: `'32 Jan 23 10:30'`, `'99-Jan-23'` | `2032-01-23 10:30`, `1999-01-23` | `Invalid Date` | Look whether it is a year or a wrong day: `'31-Jan-23'` is 31 January 2023 in both versions. For a year give the format, `YY-MMM-DD` |
| Free text without a format: `'Marketing 2024'`, `'15 May meeting'`, `'Version 1.2.10'`, `'1250.10'`, `'10,20,30'`, `'Due May 5'` | `2024-03-01`, `2026-05-15`, `2010-02-01`, `1250-10-01`, `2030-10-20`, `2026-05-05` | `Invalid Date` | Nothing if you catch the error. If you need the date in a text, cut it out yourself |
| A day and a month of another language that is a word of English, without a year: `'5 now'` (November in Sorbian), `'5 set'` (September in Italian) | `2026-11-05`, `2026-09-05` | `Invalid Date` | For texts in this language, make it the global one or give the format: `new kk_date('5 set', 'D MMM')` |
| Ranges: `'23.08.2024 19:00-21:00'`, `'May 5-10'`, `'Jan - Mar 2024'` | `2024-08-24 16:00`, `2010-05-05`, `2024-03-01` | `Invalid Date` | Read both ends on their own |
| Remarks between parentheses with a part of the date, or a timezone that is not that of the text (here in Istanbul): `'2024-08-23 10:30 (CEST)'`, `'10 August (1955)'`, `'23 August 2024 10:30 (PM)'` | `2024-08-23 10:30`, `2026-08-10`, `2024-08-23 10:30` | `Invalid Date` | Give the timezone as an option, `{ timezone: 'Europe/Berlin' }`; write the other parts without parentheses |
| Texts with a part too much, too little or too short: `'2024 10:30'`, `'August 2024 10:30'`, `'2024-08-23 10::30'`, `'5 Jan 3'`, `'2024 08'` | `2024-01-01 10:30`, `2024-08-01 10:30`, `2024-08-23 10:00:30`, `2003-01-05`, `2024-08-01` | `Invalid Date` | A year and a month alone are written `2024-08` |
| Dates with slashes when both numbers can be the month, and a weekday or a part of the day that is not English (here in Turkish) says that the day is first: `'Tuesday, 06/08/2024'` (6 August), `'05/08/2024 (Monday)'`, `'ÖS 14:30 5/8/2024'` (both 5 August) | `2024-06-08`, `2024-05-08`, `2024-05-08 14:30` | `Invalid Date` | Cut the weekday off and give the format, which is `DD/MM/YYYY` for the date (without it, this still is 8 June), or write it with periods: `'5.8.2024 14:30'` |
| A label in front of a date whose month is neither English nor a number, or whose numbers have only spaces between them, and a colon behind a time: `'Last update Tháng 1 13, 2024'`, `'Tarih: 23 08 2024'`, `'23.08.2024 14:30:'` | `2024-01-13`, `2024-08-23`, `2024-08-23 14:30` | `Invalid Date` | Cut the label or the sign off |
| `strict`, and the name of another weekday between parentheses: `new kk_date('2024-08-23 (Monday)', { strict: true })` | `2024-08-23` | `Invalid Date` | Nothing: it was a Friday |
| Dates before Christ: `'-2020-01-01'`, `'BC 1200-08-23'` | `2020-01-01`, `1200-08-23` | `Invalid Date` | With a sign, the year has six digits: `-002020-01-01` |
| A format and a text that is too short for it: `new kk_date('201011', 'YYYYMMDD')` (November 2010) | `2020-10-11` | `Invalid format ! YYYYMMDD !` | Nothing if you catch the error. With six digits for the whole date (`240823`), it still is read |
| An option in other letters: `new kk_date('2024-08-23 10:30', { timeZone: 'Asia/Tokyo' })` | `2024-08-23 10:30` | `Unknown option 'timeZone': did you mean 'timezone'?` | Correct the name, and look at what was calculated: the option had no effect |
| An option in the wrong place: `new kk_date('2024-08-23', { locale: 'tr' })`, `date.config({ strict: true })` | `2024-08-23`, `2024-08-19 10:30` | `Option 'locale' belongs to config(), not to the constructor`, `Option 'strict' belongs to the constructor or kk_date.config(), not to an instance` | Put the option where it belongs: it had no effect |
| An empty text as the timezone or language, as from an empty environment variable: `kk_date.config({ timezone: '' })` | `true` | `Invalid timezone: …` | `process.env.APP_TIMEZONE \|\| undefined` |
| Settings of the wrong type: `kk_date.caching({ status: 'true' })`, `kk_date.caching({ status: true, defaultTtl: 0 })`, `kk_date.prepare('tr')` | `true` | `status must be a boolean`, `defaultTtl must be a number of seconds above 0`, `prepare() takes an object of settings, …` | Correct them: they were ignored |
| Wrong arguments: `new kk_date('2024-08-23', 'YYYY-MM-DD', 'tr', true)` (the language of Moment.js), `new kk_date(2024, 7)` (year and month) | `2024-08-23`, `1970-01-01 00:33:44` | `Invalid arguments: the order is new kk_date(date, format, options), …` | `new kk_date(text, format, true)`: it was not strict. `new kk_date(new Date(2024, 7))`: only the first number counted, as seconds |
| Lists: `new kk_date([2024, 7, 23])` | `2024-07-23` | `Invalid Date` | Write a text, or `new Date(2024, 6, 23)` |
| `set()` with nothing: `date.set('days', null)`, `date.set('days', '')` | `2024-07-31 10:30` | `Invalid Date` | Ask for the value before. It counted as 0 |
| A list as the unit: `date.add(1, ['days'])` | `2024-09-19 10:30` | `Invalid unit for add: days (object). …` | Give the text. It added a month |
| `isBefore()`, `isAfter()`, `isSame()`, `isSameOrBefore()` and `isSameOrAfter()` with a second argument that is no unit, such as the index `some()` and `filter()` give a function: `date.isSame('2024-08-19 10:30', 'day')`, `[date].some(date.isSame, date)` | `true` | `Invalid unit for isSame: day. …`, `Invalid unit for isSame: 0 (number). …` | Write `'days'`, or leave it out: it was ignored. `dates.some((other) => date.isSame(other))` |
| Frozen dates, as in a store: `Object.freeze(date).add(1, 'days')` | `2024-08-19 10:30` | `TypeError` | `date.clone().add(1, 'days')`. Nothing was added |
| A language with an underscore: `date.toLocaleDateString('en_US')` | `8/19/2024` | `RangeError` | `'en-US'`. `Date` throws the same |
| The messages of errors: `date.add(1, 'day')`, `date.add('1', 'days')`, `date.diff(date, 'day')`, `kk_date.duration(1.5, 'hours')` | `type is wrong`, `amount is wrong`, `invalid type for diff`, `Invalid time` | `Invalid unit for add: day. Must be one of: …`, `Invalid amount for add: 1 (string)`, `Invalid unit for diff: day. Must be one of: …`, `Invalid amount for duration: 1.5` | Compare the beginning of the new ones. `'Invalid Date'` is the same |
| Files inside the package: `require('kk-date/functions').isDST('Europe/Berlin', new Date(0))` | `false` | `Cannot find module 'kk-date/functions'` | Only `require('kk-date')` is public. These do the same: `kk_date.isDST()`, `kk_date.getTimezoneInfo()`, `kk_date.getTimezoneOffset()`, `kk_date.getTimezoneAbbreviation()`, `kk_date.getAvailableTimezones()`, `kk_date.convertToTimezone()`, `kk_date.checkTimezone()`, `kk_date.duration()`. Nothing takes the place of the other functions. `kk-date/constants` and `kk-date/nope-redis` change without notice |

### Printed Differently

| You use | 5.2.0 | 6.0.0 | What to do |
|---------|-------|-------|------------|
| `dd` in more than half of the languages, not in English, German, French, Spanish, Italian or Russian: `date.config({ locale: 'tr' }).format('dd')`, `date.config({ locale: 'ar' }).format('dd')`, `date.config({ locale: 'pt' }).format('dd')` | `Pz`, `ال`, `se` | `Pt`, `إثنين`, `seg.` | Look at the width of calendars. What compares such a text has to be changed |
| Names of months and weekdays in Bulgarian, Greek, Latvian, Lithuanian, Mongolian, Turkmen and a few rare languages: `date.config({ locale: 'bg' }).format('D MMM YYYY')`, `date.config({ locale: 'el' }).format('MMMM YYYY')`, `date.config({ locale: 'lt' }).format('MMMM D')`, `date.config({ locale: 'lv' }).format('dddd, D. MMMM')` | `19 08 2024`, `Αυγούστου 2024`, `rugpjūtis 19`, `Pirmdiena, 19. augusts` | `19 авг 2024`, `Αύγουστος 2024`, `rugpjūčio 19`, `pirmdiena, 19. augusts` | Nothing |
| `MMM` behind a day in German, Norwegian, Welsh, Faroese, Bengali, Kyrgyz, Uzbek and some rare languages, and in `en-AU`, `es-CL`, `es-CO`, `es-PE` and `es-UY`: `date.config({ locale: 'de' }).format('D. MMM YYYY')`, `date.add(-2, 'months').config({ locale: 'de' }).format('D. MMM YYYY')`, `date.config({ locale: 'nb' }).format('D MMM')`, `date.config({ locale: 'uz' }).format('D-MMM')` | `19. Aug 2024`, `19. Jun 2024`, `19 aug`, `19-Avg` | `19. Aug. 2024`, `19. Juni 2024`, `19 aug.`, `19-avg` | Look at narrow columns. What compares such a text has to be changed. It is what `Intl` writes in a date. Alone (`MMM`, `MMM YYYY`) the name is the same as before |
| A period in the template behind `MMM`, `ddd` or `dd` in languages whose abbreviation has one: `date.config({ locale: 'fr' }).format('ddd. D')`, `date.config({ locale: 'pt' }).format('D MMM. YYYY')` | `lun.. 19`, `19 ago.. 2024` | `lun. 19`, `19 ago. 2024` | Nothing: there is only one period now |
| `toLocaleDateString()`, `toLocaleTimeString()` and `toLocaleString()` with a language: `date.toLocaleDateString('en-GB')`, `date.toLocaleDateString('de-DE', { dateStyle: 'long' })` | `8/19/2024` | `19/08/2024`, `19. August 2024` | Nothing: the arguments were ignored |
| `fromNow()`: `new kk_date('2026-08-17 23:00').fromNow()`, `new kk_date('2026-10-02').fromNow()`, `new kk_date('2028-01-31').fromNow()` | `yesterday`, `next month`, `next year` | `1 day ago`, `in 1 month`, `in 1 year` | Nothing: it says so only when it is true in the calendar. This was the day before yesterday |
| A language the engine does not have (`'jp'` for `'ja'`), on a computer in German | `23 Mai` | `23 May` | Correct the name. It was the language of the system, and is the global one or English |
| `format()` without a template after the year 9999 or before the year 0: `new kk_date(new Date('+012024-05-06')).format()` | `12024-05-06T00:00:00+00:00` | `+012024-05-06T00:00:00+00:00` | Nothing: the constructor reads it now |

### Inside

| You use | 5.2.0 | 6.0.0 | What to do |
|---------|-------|-------|------------|
| `temp_config` of a date to change it: `(date.tz('UTC').temp_config.timezone = 'Asia/Tokyo', date.format('HH:mm'))` | `19:30` | `10:30` | `tz()` and `config()`. In strict code (modules, classes), the assignment throws |
| The fields of a date, as in snapshots of a test: `Object.keys(date).join()` | `detected_format,temp_config,_fmt_sig,_fmt_sig_v,date` | `detected_format,temp_config,date` | Write the snapshots again. Two equal dates are equal now, also after `format()` |
| The sources in `node_modules`, to read them or to patch them (`patch-package`) | with comments | without comments and superfluous white space; the files and the names in them are those of the repository | Read them in the [repository](https://github.com/kentkartlab/kk-date), at the tag of the version. Make a patch again |

The package is larger than that of 5.2.0 (in an application for browsers 95 KB instead of 34, minified and compressed), and takes a little longer to
load (about 31 ms instead of 27). What is new or was corrected is in the [changelog](../CHANGELOG.md#v600).

## Negative Numbers

A number of up to ten digits is seconds, and a longer one milliseconds. 5.2.0 counted the minus as a digit, so that ten digits with a minus were
milliseconds. They are seconds now, as `format('X')` prints them:

| Digits | Number | 5.2.0 | 6.0.0 |
|--------|--------|-------|-------|
| 9 | `-999999999` | `1938-04-24 22:13:21` | the same |
| 10 | `-1000000000` | `1969-12-20 10:13:20` | **`1938-04-24 22:13:20`** |
| 10 | `-9999999999` | `1969-09-07 06:13:20.001` | **`1653-02-10 06:13:21`** |
| 11 | `-10000000000` | `1969-09-07 06:13:20` | the same |
| 10 | `1000000000` | `2001-09-09 01:46:40` | the same |

So exactly the numbers from -9999999999 to -1000000000 are another date, decades apart and without an error. As milliseconds they are the time from
7 September to 20 December 1969, as seconds from 10 February 1653 to 24 April 1938. That is the same for every argument that is a date, as in
`isBefore()` and `diff()`, and with all options. As a text, such a number is no date in either version (`'-1262304000'`).

**Say the unit**, and the number of digits does not matter. This is right in both versions, and can be changed before the upgrade:

```javascript
const number = -1262304000;
new kk_date(new Date(number * 1000)).toISOString(); // '1930-01-01T00:00:00.000Z' (it is seconds)
new kk_date(new Date(number)).toISOString();        // '1969-12-17T09:21:36.000Z' (it is milliseconds)
```

For milliseconds this is needed anyway: those from 20 December 1969 to 26 April 1970 have ten digits or less, and were seconds in 5.2.0, too.

**Find the rows** that are concerned, in SQL or in MongoDB:

```sql
SELECT id, born_at FROM people WHERE born_at > -10000000000 AND born_at <= -1000000000;
```

```js
db.people.find({ born_at: { $gt: -10000000000, $lte: -1000000000 } });
```

Without any, there is nothing to do. What the numbers are, you cannot see in them, but in the rest of the column: a date in 2027 is about
1,800,000,000 in seconds, and 1,800,000,000,000 in milliseconds.

- **The column has seconds**: 5.2.0 showed these people as born in the autumn of 1969, and 6.0.0 is right. But what 5.2.0 calculated from them
  and was stored, such as an age, is still wrong.
- **The column has milliseconds**: change the code to `new Date(number)` before you upgrade.

## TypeScript

These lines do not compile any more:

| Code | What to do |
|------|------------|
| `new kk_date(maybe)` with `maybe: string \| undefined` | `maybe === undefined ? new kk_date() : new kk_date(maybe)`. It compiled, and threw `'Invalid Date'` |
| `const labels: Record<kk_date.TimeUnit, string>`, or a `switch` over all units | Add `quarters` and `milliseconds` |
| `const text: string = date.format(template)` with `template: string`, and the same for `diff_range()` | `String(date.format(template))`. The template can be `'X'`, which gives a number |
| `const list: string[] = date.diff_range(end, 'days', 'X')` | `number[]`, which it always was |
| `date.temp_config.timezone = 'Asia/Tokyo'` | `date.tz('Asia/Tokyo')` |
| A `kk_date.DurationResult` written by hand | Add `asQuarters()` and `valueOf()` |
| A subclass with a `toLocaleDateString(options)` of its own | It has two parameters, `(locales, options)`, like that of `Date` |
| A subclass with a constructor of its own as a `typeof kk_date` | `new (date: string) => kk_date`, with the arguments it has |

## Try It with Your Own Data

Both versions can be installed side by side, and asked the same:

```bash
npm install kk-date@6 kk-date-5@npm:kk-date@5.2.0
```

```js
const versions = [require('kk-date-5'), require('kk-date')];
for (const kk_date of versions) {
	kk_date.config({ timezone: 'Europe/Istanbul', locale: 'tr' }); // as in your application
}

function differences(values, format) {
	const resultOf = (kk_date, value) => {
		try {
			return new kk_date(value, format).toISOString();
		} catch (error) {
			return error.message;
		}
	};
	return values.map((value) => [value, ...versions.map((kk_date) => resultOf(kk_date, value))]).filter(([, before, after]) => before !== after);
}

console.table(differences(['2024-08-23 10:30', 'Marketing 2024', -1262304000])); // values of your database, logs and forms
```

Take the values of a column as they are, above all where people type a date, and where numbers are stored. Uninstall `kk-date-5` at the end.

## What Stays

Both versions gave the same in all comparisons for

- dates in numbers with a year of four digits, with and without a time, in ISO 8601 and, from 1700 to 2199, in the
  [predefined formats](FORMATTING-GUIDE.md#predefined-formats), when their day exists;
- what `format()` and `Intl` print with the names of months, as far as 5.2.0 read it, but for the rows above. In Sesotho and a few other rare
  languages, a short month that is another one in English can now be that of the language;
- `set()`, `add()` with whole numbers, `startOf()`, `endOf()` and `diff()` but for the days in the table above. The last digit of a decimal result of
  `diff()` can differ: 8.4 hours are 0.05 weeks, and were 0.049999999999999996;
- every token of `format()` but `dd` and the names in the languages above.
