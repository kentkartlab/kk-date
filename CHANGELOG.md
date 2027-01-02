# Changelog

## v6.0.0

**[Upgrading to 6](docs/UPGRADING-TO-6.md) says in tables whom this concerns**: what you use, what 5.2.0 gave, what 6.0.0 gives, and what to do.

It is a major version, because some calls give another result without an error: numbers of ten digits with a minus, some texts that were read
wrong, `add()` with a duration, `diff()` in months from the end of one, comparisons with a unit, `format('dd')` in many languages,
`format('D MMM')` in German and some others, `fromNow()`, `isDST()` in some years, and `toLocaleDateString()` and the like with a language.
Some texts are no dates any more, options that were ignored throw, the messages of some errors are others, and `kk-date/functions` is gone.

New are above all the formats of the constructor, which takes all of them now, and dates in the words of 250 languages.

### Changed: negative numbers of ten digits

- **A minus is no digit**: `-1262304000`, which `format('X')` returns for 1 January 1930, is this day again. It was 17 December 1969: the rule "up
  to ten digits are seconds" counted the minus as well, so that the seconds of all days before 24 April 1938 were taken for milliseconds. The
  numbers from -9999999999 to -1000000000 are seconds now, like the positive ones, and no others are another date. The guide says
  [how to find them](docs/UPGRADING-TO-6.md#negative-numbers) in a database.

### Changed: texts that are another date

5.2.0 read these without an error, and wrong. Those of a few languages come last.

- **A timezone counts also between parentheses**, when the text has a time. It was skipped, and the text read in the global timezone.
  `'23 August 2024 10:30 (UTC)'` is UTC now, and `'(GMT+2)'`, `'(UTC+5.30)'` and `'(EST)'` are an offset. With another one the text throws, unless
  it is read in this timezone anyway: `'2024-08-23 10:30 (CEST)'`, `'(Europe/Berlin)'`, `'(London time)'`,
  `'(hora de verano de Europa central)'` and `'(hora de Egipto)'`, as `Intl` writes it in Spanish, and an offset with a place in any order
  (`'(Istanbul UTC+3)'`, `'(UTC+3, Istanbul)'`). The same for `UTC`, `GMT`, `CET` and the like
  and the ids of the IANA database in front of the date: `'UTC 2024-08-23 10:30'`, also next to a part of the day (`'UTC PM 2:30 23 August 2024'`).
  What is certainly a timezone, but none that `Intl` knows or that exists, always throws: `'(W. Europe Standard Time)'`, `'(+15:00)'`, `'(GMT+15)'`,
  `'(UTC+5.5)'`. Every other remark is skipped as before, also when it could be a timezone (`'(IST)'`).
- **A timezone behind a day without a year** was skipped, too: `15 January GMT` is an instant now.
- **The part of the day in front of the time**: `'PM 2:30 23 August 2024'` and `'오후 2:30 2024-08-23'` were 02:30, and are 14:30. With an hour of
  24, it has to be the right one: `'AM 14:30 2024-08-23'` is invalid. The words of the global language count in every spelling:
  `'SA 12:30 23.08.2024'` was half past twelve in Vietnamese, and is half past midnight.
- **A word that starts like an English month is the month of its own language**: `'mardi, mai 14, 2024'` was 14 March, and is 14 May;
  `'mar ene 9 2024'` in Spanish was 9 March, and is 9 January.
- **So is a month with a number for its name**: `'Tháng 1 5 2024'`, as `format('MMMM D YYYY')` prints it in Vietnamese, is 5 January (was 1 May),
  and `'Tháng 10-07-1945'` is 7 October (was 10 July).
- **`"Aug '24"` is August 2024** (was 24 August of this year), also between quotation marks (`"'Aug '24'"`), and `"Eki '24"` October 2024 in Turkish
  (was invalid). With quotation marks only around the number, `"Aug '24'"` throws.
- **The year behind the period of an abbreviation is no offset**: `'10:30 08-Nov.-14'` was 8 November of this year, 14 hours behind UTC.
- The century of a year with two digits depended on the spelling of the month: `'15 mars 60'` was 1960, `'15 févr. 60'` 2060.
- **Digits of another script next to an English month**: `'٢٣ August 2024'` was 1 August, and `'٢٠٢٤ August 23'` in the current year.
- **The datetime of SAS**: `'10NOV05:03:49:19'` was 10 November of the current year at 05:03:49, and is 03:49:19 in 2005. The same for
  the logs of web servers with two digits of the year: `'23/Aug/21:10:30:00'` was 23 August of this year, 21:10:30.
- **The offset counts, not the abbreviation behind it**, as Go prints them: `'2024-08-23 15:30:45 +0800 CST'` was in Chicago and not in China.
- **Seconds with more digits than milliseconds were rounded up**: `new kk_date(1724457599.999999)`, the last moment of a day in Python or
  PostgreSQL, was the next day, and next to a clock change it had the offset of the hour behind it. What is behind the milliseconds is cut off now,
  however many digits there are (`1724457599.9999995`): a number is the same instant as a text with the same digits. A text with more than nine
  digits of a second that start with zeros was up to a second off (`'2024-08-23 10:30:15.012345678901 UTC'`).
- **Dates of Moment.js and Day.js keep their milliseconds.**
- **A month that is another one in a second language is read to fit the weekday next to it**: `'ponedjeljak, 21 listopada 2024'` (Croatian, Monday,
  21 October) was 21 November, as in Polish, and `'sub, 01 lip 2024'` 1 July instead of 1 June. The month is that of the language of the weekday; if
  both have this weekday or neither, it is the one in which the date is on this day, and if there is none, the text throws. `'31 listopada 2024'`
  was 1 December, and is 31 October.
- **A weekday is no timezone in its own language**: `'20.08.2024 10:30 ut'` in Slovak, Croatian, Bosnian or Serbian (`ut` is Tuesday) was 10:30 in
  Universal Time, and `'20. augusta 2024 ut'` in New York the day before. The same for `Est` in Gusii and `mst` in Lingala. In other languages,
  and in capitals with a time (`'2024-08-20 10:30 UT'`), it still is Universal Time.
- **Nor is a month.** Where `Ut` or `Est` is August, in Cornish, Wolof and five other languages of West Africa, `'2024 Ut 1'` and `'2024 Est 1'`
  were 1 January. With a time such dates threw: `'3 Ut 2024 01:25 PM'` and `'23 Ut 2024 13:25 +03:00'` in Wolof.
- **A short month that is another one in English** was read as that in some spellings, with the global language Sesotho, Teso, Basaa or Duala:
  `'2024 Jan 3'` is 3 June in Sesotho. `'6 Jan 2024 13:25 UTC'` is read as an English date (6 January), and is invalid with `strict`, when no
  weekday says which month it is. `'Labone, 6 Jan 2024 13:25 UTC'` (Thursday) was 6 January, and is 6 June. A word for a part of the day says it as
  well: `'ebyámu 2:30 6 may 2024'` was 6 May in Duala, 02:30, and is 6 October, 14:30.
- **The short date of Korean has the year first**, when this is the global language: `'24. 1. 13.'`, as `Intl` prints 13 January 2024, was 24 January
  2013, also with `strict`. So was `'24.01.13'`, as people write it. On the first nine days of a month it threw (`'24. 1. 3.'`), and with the part
  of the day (`'24. 1. 13. 오후 2:05'`) always. In all other languages, such a date is day first.
- **With a format, a name of the global language is this one**, also when it is another day in a second language: `'Sa'` with the format `ddd` is
  Tuesday in Turkish, for which `format('dd')` prints it (was Saturday, as in German), and `'su'` Saturday in Croatian (was Sunday, as in Finnish).
  Names of other languages are still read where the global one does not have them.

### Changed: texts that are no dates

5.2.0 still took some texts for dates that name none. They throw `'Invalid Date'` now. **If your application passes free
text, check this list.**

- **A day its month does not have is no date**: `'2026-02-30'` and `'30 February 2026'` were 2 March, `'31.04.2026'` was 1 May, and `'29 Feb'`
  1 March in a year without one. Only some notations (`'30.2.2026'`) and the option `strict` refused them. Now all do, with and without a format.
  `isValid()` still looks at the form alone, unless `is_strict` is on, and the hours from 24 to 29 are those of the next day as before.
- **Nor is a number that can be no day a year in front of the name of a month**: `'32 Jan 23 10:30'` was 23 January 2032 and `'99-Jan-23'` 23 January
  1999, though `'31-Jan-23'` is 31 January 2023, and `'32 Jan 23'` was invalid without a time. With four digits (`'2032 Jan 23'`) it is one.
- **A word that only starts like an English month is none**: `'Marketing 2024'` was 1 March 2024, `'Marktstraße 12'` 12 March of this year. A month
  is a name in any language, or the first three or more letters of an English one (`'Sept 5, 2024'`). Misspelled names (`'Januray 5, 2024'`)
  throw, too.
- **The word behind a day and a month has to be a weekday**: `'15 Temmuz Meydanı'` (a square in Istanbul) was 15 July of
  this year. And only spaces, a comma, a period, a dash, a slash or an apostrophe can be between a month and its number:
  `'May contain 5%'` was 5 May.
- **Other words can only be in front of a complete date**, with a year of four digits and twice the same sign, no space: `'Tarih: 04.01.2024'` is
  read, `'Version 1.2.10'` (was 1 February 2010), `'Ubuntu 10.04 2024'` (was 10 April), `'Due May 5'` and `'Since May 2024'` throw.
- **One or two letters in front of a short date are no weekday of any language**: `'v. 1.2.10'`, `'# 1.2.10'` and `'PO 3/4/24'` were dates. German
  and other ones with dots are read (`'Fr 23.08.24'`), and those of the global language. Nor is a number with a comma in front of the month a day,
  when there is another word: `'Version 2, June 1991'` was 2 June.
- **A word of English is no month without a year**, unless its language is the global one: `'5 now'` was 5 November (Sorbian), `'5 LED'` 5 January
  (Czech), and `'5 set'` 5 September (Italian). `'5 set 2024'` still is a date.
- **Two months or two days are no date**: `'Jan - Mar 2024'` was 1 March 2024, `'5 Jan Mar'` 5 March of this year, `'May 5-10'` 5 May 2010,
  `'Feb 1/22'` 1 February 2022, `'Ekim 5-11 2024'` (in October) 5 November, `'Eylül 10-15, 2026'` 15 October, `'mar 14.30'` (a Tuesday at half past
  two in Italian) 14 March 2030, `'Ara-Mar 2024'` (December to March in Turkish) 1 March 2024. Nor is a year in front of the day and the month,
  `'2024-30-02'`, when there is no such day (was 1 March).
- **A range of times is no time with an offset**: `'23.08.2024 19:00-21:00'` was 24 August 16:00 UTC, `'23.08.2024 9:00-12'` 23 August 21:00 UTC,
  and `'2024-08-23 09:00-17:30'` 24 August 02:30. Behind a date of ISO 8601, an offset some timezone has still is one (`'2024-08-23 09:00-04:00'`).
- **A number no timezone has as its offset is none**: `'2024-08-23 10:30 +25'` was 22 August, `'2024-08-23 10:30 -4500'` 25 August. They can have up
  to 14 hours; directly behind a time with a `T` in front of it, up to 23:59, as in RFC 3339.
- **A year, and a year with the number of a month, have to be alone**: `'Est. 2024'`, `'$ 2024'` and `'2024 10:30'` were
  1 January 2024. The month is written `2024-05` or `2024/05`; with a dot only in the years 1700 to 2199, because the
  amount `'1250.10'` was 1 October 1250.
- **A month and a year have no time**: `'14:30-23 Aug 2024'` was 2 August, `'August 2024 10:30'` the 1st. Nor are numbers with spaces
  around their colons a date: `'10 : 30 : 45'` was 30 October 2045, `'August 10 : 30'` 10 August 2030.
- **A year has two or four digits**: `'10.15.7'` was 15 October 2007. With two in front, there has to be such a day: `'61.02.31'` was 3 March 1961.
  With a sign and six digits (`'-002020-01-01'`) it needs a month: `'-150000'`, the amount in a table, was the year -150,000. A minus in front of
  four digits is not skipped: `'-2020-01-01'`, a date before Christ in Java, SQLite and `format('YYYY-MM-DD')`, was in 2020 AD.
- **Two digits behind a time are no year**: `'5 January 09:05 07'` was in 2007.
- **With the formats `YYYYMMDD` and `YYYYMMDDHHmmss`, a date that lacks its last part has no year of two digits**: `'201011'` (November 2010) was
  11 October 2020 and `'201012011030'` (1 December 2010, without the seconds) 12 October 2020, in all years from 2001 to 2012. `'240823'` is still
  23 August 2024.
- **A day outside of 1 to 31 is none**, also in `isValid()`: `'33 August Friday 2024'` was 2 September.
- **No part of a time behind a date can be missing or too long**: `'2024-08-23 10::30'` was 10:00:30, `'2024-08-23 10:'` 10:00 and
  `'2024-08-23 10:30:001'` 10:30:01. The same for an offset (`'+03:001'` was three hours and a minute). One digit is still enough
  (`'2024-08-23 9:5'`), and milliseconds can have a colon in front of them (`'10:30:15:123'`, SQL Server). A fraction has to be one of seconds:
  `'10:30.01'` was 10:30:10.
- **A date with slashes that can be read in two ways, next to something no American writes**: `'ÖS 14:30 5/8/2024'` was 8 May, and is meant to be
  5 August. So is `'05/08/2024 (Monday)'`, which was a Wednesday in May, and `'Tuesday, 06/08/2024'` is meant to be 6 August, and was 8 June.
  `'8/23/2024'` has only one month, and with `AM` and `PM` slashes are month first as before.
- **A text that says something twice and differently is no date**: `'2024-08-23 10:30 +03:00 -07:00'` had the last offset, which also hid one
  that does not exist (`'+25:00 +03:00'`), and `'2024-08-23 10:30 AM PM'` was in the evening. The same timezone in two notations is fine, as in the
  `'-0500 EST'` of Go.
- **What is between parentheses is not skipped when it is the missing part**: `'10 August (1955)'` and `'10 Ağustos 10:30 (1955)'` were 10 August
  of this year, `'2024 (August)'` 1 January, `'23 August 2024 (10:30)'` was at midnight, `'23 August 2024 10:30 (PM)'` and
  `'23.08.2024 2:30 (ÖS)'` in the morning. The same in the digits and words of other languages: `'2:30 (오후)'`.
- **A number in front of a date is no day with a time**: `'Version 5.2: 23 August 2024'` was 5 August, 02:23, `'1.2: 23 August 2024'` 1 August,
  02:23, `'Section 3/4: 12 May 2024'` 3 May, 04:12, `'12 10:30: 5 January 2024'` 12 January, 10:30:05, and `'10:30: 23 Aug 24'` 24 August of this
  year. A time is in front of a date, behind it or in front of its year (`'Aug 23 10:30 2024'`), but not between the day and the month.
- **Three numbers need the signs of a date between them**: `'10,20,30'`, `'12*25*24'` and `'1 1 20%'` were dates, and so were `'1 3/16'`, `'8-16.00'`
  (opening hours) and `'10.10.10.10:53'` (an address with its port), which have two different ones. With a year of four digits behind them,
  dots, dashes and spaces can still be mixed (`'23.8 2024'`).
- **A date before Christ, or of another calendar, is invalid**: `'MÖ 23.08.1200'` and `'BC 1200-08-23'` were in the year 1200 after Christ, and
  `'Hicri 01.09.1447'`, which is in February 2026, in the year 1447. The words are those `Intl` prints in the global language and in English.
  `'AD 23.08.2024'` is read as before, and so are `'BC 2024-08-23'`, which can be in British Columbia, and `'π.χ. 23.08.2024'` ("for example" in
  Greek).
- **What is behind a NUL character is not dropped any more**: `'23 August\0 2024'` was in the current year, `'2024-08-23\0 10:30'` at
  midnight. Such a text throws. NUL characters at the end are skipped, now in every spelling (`'10:30\0'`).
- **Numbers in signs that are no digits are not skipped**: `'㉓ August 2024'`, `'½ August 2024'` and `'August ②, 2024'` were 1 August.
- **`'20 m2'` is an area**: it was 20 February, because that is `M2` in Rombo.
- **Lists and functions are no dates**: `new kk_date([2024, 7, 23])` was 23 July, and is August in moment.
- A text of more than 100,000 characters is `'Invalid Date'` at once (it could end in a `RangeError`).

### Changed: calculations

- **`add()` with a duration of days, weeks, months, quarters or years counts on the calendar**, as in moment and Luxon:
  `new kk_date('2024-02-10').add(kk_date.duration(1, 'months'))` is 10 March. It was 12 March, as a month was 31 days, a year 365 and a day 24 hours,
  also when the clocks change. A duration of hours and less is elapsed time as before, however long it is, and so is one that an older version has
  stored as JSON. The lengths (`asDays()` and the like) are the same.
- **`diff()` in months, quarters and years is as many as `add()` can add to the earlier date without passing the later one**, as in Luxon:
  `new kk_date('2024-04-30 12:00').diff('2024-08-31 11:00', 'months')` is 4, in both directions. It was 3, as it is in moment, which counts back
  from the 31st. Only differences between the last day of a month and a later day of a longer one, at an earlier time, are one more. And one less is
  the difference in the last minutes of a month that ends in an hour the clocks skip next to midnight, in Greenland and a few other places: in Nuuk,
  a month after 27 February 2027, 23:30, is 28 March, 00:30, and at 00:15 it was one already. Decimal numbers are those of moment as before, except
  where their whole part would be another number: 4 in the first example, which was 3.9987.

### Changed: options and arguments that were silently ignored

- **An option that is spelt otherwise throws**, in upper or lower case, with `-` or `_`: `new kk_date(text, { timeZone: 'Asia/Tokyo' })` read
  the text in the global timezone.
  The error names the right one: `Unknown option 'timeZone': did you mean 'timezone'?`. The same in `config()`,
  `caching()` and `prepare()`. Every other name is still ignored, also one with a letter missing (`timezon`).
- **An option in the wrong place throws**: `locale` and `weekStartDay` in the constructor, `strict` and `disambiguation`
  in `config()` of an instance.
- **Wrong arguments of the constructor throw**: a second one that is neither a format nor options, as in `new kk_date(2024, 7)`, which was 2,024
  seconds after 1970, and the language of moment in `new kk_date(text, format, 'tr', true)`, which was not strict.
- **`config({ timezone: '' })` throws** like every other value that is no timezone or no language (`0`, `false`, `NaN`). `null` stands for "not
  given" in every option.
- **`caching()` and `prepare()` throw for a wrong setting**: `status: 'true'`, `defaultTtl: 0` and `prepare('tr')` were
  ignored. So does `config()` with something that is no object of settings (`config('tr')`).
- **`add()`, `set()`, `startOf()` and `endOf()` of a frozen instance throw**, like `tz()`. They gave the unchanged date.
- **The unit of `isBefore()`, `isAfter()`, `isSame()`, `isSameOrBefore()` and `isSameOrAfter()` counts**, as in moment and Day.js:
  `new kk_date('2024-08-23 10:00').isSame('2024-08-23 12:00', 'days')` was `false`, and is `true`, because both are on the same day, and so none of
  them is before the other (`isBefore()` was `true`). They take the same units as `isBetween()` and throw for what is none, `null` included.
  `undefined` is none given.
- **A unit has to be a text**: `add(1, ['days'])` added a month.
- **`set()` with a value that is no number throws**, as documented. `null` and `''` counted as 0. A text has to be a
  number (`'5'`, `' 5 '`); every other one throws, also an empty one.
- **`toLocaleDateString()`, `toLocaleTimeString()` and `toLocaleString()` take the arguments of `Date`**:
  `(locales, options)`. A language was ignored together with the options behind it: `toLocaleDateString('tr-TR')` printed the global
  language. One that is none (`'en_US'`) throws, as for `Date`. The options alone work as before.

### Changed: messages of errors

- **A wrong unit has the same message in every method**, with the units it takes: `Invalid unit for add: day. Must be one of:
  milliseconds, seconds, …`. It was `type is wrong` (`add()`, `get()`), `type wrong` (`set()`), `invalid type for diff`,
  `Invalid unit type. …` (`isBetween()`) and `Invalid type` (`duration()`). The one of `startOf()` and `endOf()` begins as before.
- **So has a wrong amount**: `Invalid amount for add: 5 (string)`, which was `amount is wrong`, and `Invalid amount for duration: 1.5`,
  which was `Invalid time`.
- **Everything that is no date throws `'Invalid Date'`**: a symbol or an object without a prototype threw a `TypeError`, and an object whose
  `toString()` fails its own error, which is the `cause` now.

### Changed: names that are printed

- **`dd` tells the days apart in every language.** It was always the first two letters of the short name. In Turkish, Monday was `Pz` and is `Pt`
  (`Pz` is Sunday in moment), Saturday was `Cm` and is `Ct`; in Arabic all days were `ال`; in Vietnamese six were `Th` (now `T2` to `T7`). In some
  languages it is longer than two letters now (`seg.` in Portuguese). Where the two letters are not enough `dd` is the shortest name of CLDR now. It
  changes in more than half of the languages, not in English, German, French, Spanish, Italian or Russian.
- **`MMMM` in Greek is the name as it stands alone**: `format('MMMM YYYY')` is `Ιανουάριος 2024` (was
  `Ιανουαρίου 2024`), behind a day it stays `15 Ιανουαρίου 2024`. A month in front of a day has the form of a date in
  the languages that write it that way, such as Lithuanian and Mongolian.
- **`dddd` next to other tokens has small letters in Latvian, Mongolian, Ossetian and Turkmen**, as `Intl` writes it in a date:
  `pirmdiena, 1. janvāris` (was `Pirmdiena, 1. janvāris`). Alone it is still `Pirmdiena`, and both are read.
- **`MMM` behind a day is the abbreviation `Intl` writes in a date**: in German `3. März 2024`, `3. Juni 2024` and `3. Okt. 2024` (was `3. Mär 2024`,
  `3. Jun 2024` and `3. Okt 2024`, with the abbreviations that stand alone), as in moment and Luxon. Also in Norwegian (`3. mars`, was `3. mar`),
  Welsh, Faroese, Bengali, Kyrgyz, Uzbek and some rare languages, in Australia (`3 June 2024`) and in the Spanish of Chile, Colombia, Peru and
  Uruguay. Alone it is the same as before (`Okt 2024`), and both forms are read.
- **A period behind an abbreviation is never doubled**: `D MMM. YYYY` is `3 oct. 2024` in French (was `3 oct.. 2024`), and for `ddd.` and `dd.` it
  is the same. So a template made for the abbreviations without a period, like `D. MMM. YYYY` in German, still prints one. Moment, Luxon and Day.js
  print both.
- **`MMM` in Bulgarian and Lithuanian is a name**: `15 авг 2024` (was `15 08 2024`).
- **A language the engine does not have no longer prints in the language of the system.** With
  `config({ locale: 'jp' })` (Japanese is `'ja'`), names depended on the machine. An instance uses the global language
  now, as in moment, and a global one is English. The same where the engine lists a language without its names: in Chrome, Azeri, Bosnian,
  Kazakh, Uzbek and three more printed `'Wed, 25 M12 2024'`.

### Changed: relative time and daylight saving time

- **`fromNow()` says "yesterday", "next month" or "last year" only when it is true in the calendar.** 35 hours ago was
  "yesterday" also when it was the day before yesterday, and December was "next year" in January. The text counts there now: "1
  day ago", "in 1 year".
- **`isDST()` and `getTimezoneInfo()`: a clock change that stays is no daylight saving time.** They said `true` until the end of the year, as moment
  does: for Istanbul in December 2016, for Moscow in December 2011. For all timezones and all days since 1900, the answer is that of the IANA
  database now, in which a year can also begin with daylight saving time (Santiago was in it all through 2015), or have it for a few months (Costa
  Rica in 1991). In 5.2.0 it was another one in about 160 of 418 timezones on some days since 1970. In Morocco, the hour less in Ramadan is no
  daylight saving time, nor is the rest of the year.
- **`standardOffset` and `daylightOffset` of `getTimezoneInfo()` are the offsets without and with daylight saving time.** They were the smaller and
  the larger one of 1 January and 1 July, which is not the same in a year in which the standard time has changed: in Bahía de Banderas in the summer
  of 2010 it is -6, and was -7.

### Added: formats and notations of programs

- **The constructor takes every format**, any combination of tokens, like `format()` and `isValid()`:
  `new kk_date('03/08/2024 10:30', 'DD/MM/YYYY HH:mm')`, `D MMMM YYYY h:mm A`, `GGGG-[W]WW-E`, `YYYY-DDDD`, `X`. There were 56, and
  `'Unsupported Format!'` for all others. What is missing is that of today, as before. A text that says two different things
  (`'2024-08-23 1'` for `YYYY-MM-DD E`) or can be read in two ways (`'2024111'` for `YYYYMD`) is refused, where Moment.js takes one of them, and
  so are a day that does not exist (`'30.2.2024'` for `D.M.YYYY`) and a format that names no date (`YYYY-[W]WW`): see
  [With a format](docs/API-REFERENCE.md#with-a-format). A format next to an instant is ignored, as in moment: `new kk_date(new Date(), 'DD.MM.YYYY')`
  threw.
- **With a format, every year from 0000 to 9999 is one**, in the constructor and in `isValid()`, also when they are strict:
  `new kk_date('9999-12-31', 'YYYY-MM-DD')`, which stands for "no end" in databases and contracts, and `'1066-10-14'`. Most predefined formats, and
  every format in strict mode, only took 1700 to 2199. So `isValid()` does not find a year with a typing error any more (`'0202-08-23'`), nor one
  of another calendar: in a form, compare the date as well. Of two ways to divide numbers without separators, the one with a year from 1700 to 2199
  still counts. Without a format, nothing has changed: `'99991231'` can be the number of an order.
- **ISO 8601**: without separators (`'20240823T103000Z'`, as in iCalendar), weeks (`'2024-W34-5'`), days of the year
  with a time (`'2024-236T10:30'`), hours alone, offsets of hours (`+03`) or with seconds, a comma as the decimal sign
  (`'2024-08-23 10:30:00,123'`) and leap seconds (`'2016-12-31T23:59:60Z'` is 23:59:59, as in Temporal; only at the end of a month in
  UTC, which is `'2017-01-01T02:59:60'` in Istanbul), and a tab or spaces in front of the timezone (`'2024-08-23T10:30:00 UTC'`, as in Moment.js).
- **Dates with the name of their timezone** (RFC 9557), as `Temporal.ZonedDateTime` and java.time write them:
  `'2024-08-23T10:30:00+03:00[Europe/Istanbul]'`. An offset the timezone does not have then is invalid. One with seconds (before 1973) can
  be rounded to minutes, as Temporal writes it, or cut off, as Luxon, Moment.js and `format()` do. Without an offset it is the wall clock
  there, and `disambiguation` applies.
- The notations of web servers (`'23/Aug/2024:10:30:00 +0300'`), photos (`'2024:08:23 10:30:00'`), certificates
  (`'20240823103000Z'`), DICOM and HL7 (`'20240823103000.123456'`) and SQL Server (`'Aug 23 2024 10:30AM'`).
- **What Go, Rust and `strftime` print**: `'2024-08-23 09:30:45 +0200 CEST'` (only the abbreviations of the United States were read there), also with
  the `m=+0.005` of `time.Now()`; `'2024-08-23 7:30:45.5 +00:00:00'`; the year behind the time in every language, `'Di 12 Mär 07:30:45 2024'`; and
  the time that was never set, `'0001-01-01 00:00:00'`.
- The signatures of Wikipedia (`'10:30, 23 August 2024 (UTC)'`), and dates in quotation marks or brackets (`'"2024-08-23 10:30:15"'`) or with a
  comma behind them (`'ven. 23 août 2024,'`).
- More than the time behind eight digits (`'20240823 10:30 UTC'`, `'20240823 2:30 PM'`), and a period behind the minutes (`'23.08.2024 10:30.'`).
- **Timestamps of Firestore and Protocol Buffers** and other objects with `toDate()` are dates.

### Added: times

- **A time alone is read in every spelling it has behind a date**: `'9:30'`, `'2:30 pm'`, `'2:30PM'`, `'2:30 p.m.'`, `'2:30 p.m'`,
  `'14:30:15.123456'`. Only `'09:30'` and `'02:30 PM'` were. With a format as well (`new kk_date('2:30 pm', 'hh:mm')`),
  unless it is strict. Behind a date and for `A` in a format, `p. m.` with a space is read as well: `'23.8.2024, 2:05 p. m.'`. With slashes only
  when the date is clear: `'2/12/24, 2:05 p. m.'` is 2 December in Argentina, and invalid.
- **The time in front of the date** also with a comma behind it, with a weekday and in every language: `'14:30, 23 Ağustos 2024'`,
  `'10:30 1er août 2024'`, `'10:30, 2024-08-23'`, `'10:30 Friday, 23 August 2024'`. The timezone can be behind such a date in every language:
  `'14:30 23 Ağustos 2024 UTC'`.
- **The part of the day behind the time in every language**, also where `Intl` writes it in front: `'23 Ağustos 2024 2:30 ÖS'`, `'2:30 오후'`,
  `'2024-08-23 2:30 下午'`. They threw.
- What `toLocaleString()` prints in Korean and in Chinese of Taiwan and Hong Kong, `'2024. 8. 23. 오후 2:30:05'` and `'2024/8/23 下午2:30:05'`, and
  such a time alone, `'오후 2:30'`. In Taiwan also with the names of `{ timeStyle: 'short' }`: `'凌晨1:30'`, `'晚上7:30'`.
- What it prints in Danish and Finnish, when this is the global language: `'23.8.2024, 14.05.07'` and `'23.8.2024 klo 14.05.07'`. In every language,
  a time with periods is read behind a date in numbers when a word, `PM` or `GMT` says that it is one: `'23.08.2024 saat 14.05'`,
  `'23.08.2024 um 14.05 Uhr'`, `'23. August 2024 um 14.05 Uhr'`. `'23.8.2024 14.05'` can have a price, and throws as before. So does `'23/8/2024, 14.05.07'` in Indonesian: dates with
  slashes are month first.
- The word for "at" in front of a time in the languages of Europe and some others, and the one for the hour behind it: `'23.08.2024 um 10:30 Uhr'`,
  `'8/23/2024 at 10:30'`.
- **The time of `Intl` with its timezone** behind a date in the words of a language: `'August 23, 2024 at 10:30:00 PM UTC'`,
  `'9. April 2024 um 03:19:22 GMT+2'`, `'23. august 2024 kl. 07.30.45 UTC'`, `'23 août 2024 à 02:30:45 UTC−5'`.

### Added: languages

- **Dates in the order and with the words of their language**: what `Intl` prints with the name of a month is read back, with and
  without weekday, year and time, in the 80 most common languages whatever language is set, and in about 170 others when it is the
  global one (without that most, but not all). `'23 de agosto de 2024'`,
  `'четверг, 1 января 2026 г.'`, `'1. siječnja 2026.'`, `'2026. január 1., csütörtök'`, `'2026年1月1日木曜日'`,
  `'fredag den 1. maj 2026 kl. 14.30'` and `'August 23, 2024 at 2:30 PM'` threw `'Invalid Date'`. The words come from
  the engine, and every one in the text has to belong to the date: `'Calle 2 de Mayo'` is a street, and throws.
- **The month in front of the day in every language**: `'Ağustos 23, 2024'`. Also `'23 Ağustos, 2024'` and `'23-août-2024'`.
- **The weekday behind a date in numbers**, or behind its time, in the global language or in English: `'23.08.2024 Cuma'`, `'2024-08-23 Fri'`,
  `'2024-08-23 Fri 10:30'`, `'23.08.2024 10:30 Cuma'`, and behind its timezone (`'2024-08-23 10:30 +03:00 Cuma'`). The same
  behind the time of a date with a name: `'23 August 2024 10:30 Friday'`. `strict`
  compares it with the date.
- **Every weekday in front of a date in numbers**: `'mar. 2024-08-20'` (Tuesday in French, Spanish, Italian and Romanian) was invalid, unlike the
  six other days, because `mar` is March as well. The same for the days Vietnamese and some others write with a number, in the global language:
  `'Thứ 2, 19.08.2024'`.
- **More of what is read with the English name of a month is read with all others**: hyphens, slashes or nothing around it (`'2024-Ağu-23'`,
  `'23Ağu2024'`, and in German `'17-Dez-26'`), a remark behind a date without a time (`'23 Ağustos 2024 (Cuma)'`, `'23 de agosto de 2024 (viernes)'`),
  and the order of `ctime()` (in Turkish `'Cum Ağu 23 10:30:00 2024'`). It depended on the month: `'Januar-2026'` was a date, because it starts like
  the English name, and `'März-2026'` was none. Without a year, the day has to be in front (`'24-août'` in French): `'août-24'`, which Excel writes
  for August 2024, stays invalid, and so is `'janv.-24'` now (was 24 January of this year).
- **A date without a year in every month**: `'1. Januar'` was read, `'1. März'` was not.
- **`Tues`, `Weds`, `Thur` and `Thurs`** are weekdays behind a date and with the format `dddd` as well (they were in front of a date), and a short
  weekday behind a date does not need the period `Intl` writes (`'17 août 2023 jeu'`). `'5 Octo 2024'` is read like `'Octo 5, 2024'`.
- **Ordinals**: `'August 23rd, 2024'`, `'23rd of August 2024'`, `'1º de janeiro de 2026'`. In capitals (`'23RD AUGUST 2024'`) also with a format and
  in `isValid()`, for `Do` and the six other tokens of ordinals.
- **An abbreviation is read with and without its period**, whichever `Intl` prints, also with a format and in `isValid()`: `'15 janv 2024'` like
  `'15 janv. 2024'` in French. It depended on whether another language has the name that way: 17 of the common languages had such months. One of up
  to three letters from A to Z needs the global language or a format (`'16 out 2024'`, October in Portuguese), and so do some longer ones that are
  everyday words elsewhere: `'5 лист 2024'` is November in Ukrainian and five sheets in Russian.
- **A word in front of a date whose month has its period**: `'Termin, 3 Okt. 2024'` in German, `'Réunion, 1 juil. 2024'` in French. Only
  `'Termin, 3 Okt 2024'` was read.
- **Names typed with the character another keyboard has for a letter**: `п'ятниця` and `п’ятниця` in Ukrainian, `marţi` with a cedilla in
  Romanian, `اغسطس` without the hamza in Arabic, `يكشنبه` with the Arabic yeh and `سه شنبه` in two words in Persian, `אוג'` in Hebrew, and names
  without U+200C (all weekdays in Malayalam).
- **Names with accents as characters of their own** (NFD, as in file names of macOS): `'23 Ağustos 2024'`.
- **The names of a language in its other regions, when it is the global one**: `'15. Jänner 2024'` in German (Austria), `'15 كانون الثاني 2024'` and
  `'15 غشت 2024'` in Arabic (Lebanon, Morocco), `'15 juill. 2024'` in French (Canada). Not those of three letters from A to Z: `'5 jui 2024'` is
  June in Morocco, and July when MySQL prints it in French.
- **Names that Moment.js and Day.js write and `Intl` does not**, in the global language: `'Cts 17 Ağu 2024'` in Turkish, the months of the Gregorian
  calendar in Sinhala. Also `'17. Mrz 2026'`, as Windows and Excel write it in German, for `dddd` the weekday as in a date, where it has another
  form there (`sunnuntaina` in Finnish), and their shortest weekdays: `'18.08.2024 Mg'` in Indonesian, `'19.08.2024 BE'` in Azeri.
  `'Pz 18.08.2024'` in Turkish is right for Sunday and, because of 5.2.0, for Monday; alone it is neither.
- **Months with a preposition or an ending in the same word**, as `Intl` prints them: `'15 בינואר 2024'` (Hebrew), Basque, Kurdish, Mongolian.
- **Timezones behind a time as `Intl` writes them since CLDR 49** (in Node.js 28): `TSİ` in Turkish (`'23 Ağustos 2024 10:30 TSİ'`), an offset in
  front of `GMT` in Portuguese (`'23 de agosto de 2024 às 10:30 -3 GMT'`), and the word a language has for UTC, such as `TU` in French, in an engine
  whose `Intl` has it. Before, these were `GMT+3`, `GMT-3` and `UTC`.
- **A year of two digits next to names with combining marks, on all days**: `'23 नवंबर 27'` in Hindi was invalid, and `'3 नवंबर 27'` was read. The
  same in Bengali, Thai, Tamil and others.
- The digits of a language with the name of a month (`'٢٣ أغسطس ٢٠٢٤'`), and `'23.08.2024 г.'` (Bulgarian, Russian; `р.` in Ukrainian).
- What Chinese and Japanese keyboards, word processors and Windows make of a date: `'２０２４/０８/２３'`, `'2024年8月23日（金）'`,
  `'2024 年 8 月 23 日'`, `'“2024-08-23”'`, and invisible marks of direction.

### Added: calculations

- **The unit `'quarters'`** everywhere: `add(1, 'quarters')` from 31 January is 30 April, as in moment.
  `duration(1, 'quarters')` is three months of 31 days.
- **The unit `'milliseconds'`** for `set()`, `get()`, `startOf()`, `endOf()` and `duration()`, too.
- **`duration()` takes zero and negative whole numbers**, so that the difference of two dates can always be passed on:
  `duration(-90, 'minutes')` has -1 hours and -30 minutes.
- `convertToTimezone(undefined, timezone)` is the present clock there; it threw.

### Fixed: strict parsing

- **A strict parse takes no label for a weekday**: `'Son tarih: 2024-01-05'` ("deadline" in Turkish), `'Due to 2024-01-05'`, `'La Paz: …'` and
  `'America/St_Johns 2024-01-05 09:05'` were invalid on most days, because `Son`, `to`, `Paz` and `St` are the abbreviation of a weekday in
  some language. The name of a wrong weekday still is (`'Meeting Mon 5 January 2024'`).
- **It compares a weekday between parentheses, too**: `'2024-08-23 (Monday)'` was valid for a Friday, and `'2024. 1. 2. (수)'`, as `Intl`
  writes a Wednesday in Korean, for a Tuesday. So was `'2024-08-23 (一)'` with Chinese as the global language, where it says Monday. Everything else
  there is still a remark (`'(week 32)'`, `'(min)'`).
- **It compares an offset between parentheses with the one of the text**: `'2024-08-23 10:30 +03:00 (GMT-04:00)'` and
  `'2024-08-23 10:30 +03:00 (GMT+15)'` were valid, also with the offset alone (`'(-4:00)'`). They still are without `strict`. Names there
  are remarks (`'(EST)'`).
- **It knows the short names of the global language and of that of the month**: `'to 13 avg. 2024'` (Tuesday in Slovenian) and
  `'su, 14 prosinca 2024'` (Saturday in Croatian) were invalid. And `'Th, 09 Feb 2024'`, which was a Friday, was valid. (It still is with Vietnamese
  as the global language, in which `Th` was six days for `dd` in 5.2.0.)
- **It compares a weekday that is a month as well**, when it is not the month of the date: `'mar, 3 jul 2024'` was valid, though this was
  no Tuesday.
- **It rejects an offset of more than 14 hours in every notation**, like `isValid()`, and one of 60 minutes and more also in front of
  another one (`'+0060 +01:00'`).
- The formats `Do MMMM YYYY` and `Do MMM YYYY` want one space between the parts, like all others and like moment
  (`'1st  August 2025'` was valid).
- `new kk_date('ut', 'ddd')` is Tuesday, the Slovak name, as `isValid()` says. It threw, because `UT` is a word of a time.

### Fixed: `isValid()`

- **Strict `isValid()` looks at every field of a template**, not only at the last one of its kind: `isValid('Foo Aug', 'MMMM MMM', true)`,
  `isValid('29 10', 'HH HH', true)` and `isValid('+25:00 +0300', 'Z ZZ', true)` were `true`. `'23:59:59.999 24:00:00.000'` was refused, and by
  default `'99 10'` was taken for two hours. It takes no timestamp beyond the range of `Date` (`isValid('9999999999999999', 'x', true)`).
- When a template has a month with its name and its number, or a year with four and with two digits, the last one counts in strict
  `isValid()`, as in moment: `'30 August 2024 (02)'` was valid for `DD MMMM YYYY (MM)`, and `'30 February 2024 (08)'` was not.
- **Strict `isValid()` takes week 53 on the first days of January**: `'01.01.2027 KW 53'` was refused for `DD.MM.YYYY [KW] W`, although `format()`
  prints it (47 days in the years 2000 to 2099). It knows the short years of weeks, `GG` and `gg`: `'21-W53'` was valid, although 2021 has 52
  weeks, and `'2021-01-01 20-W53'` was not.
- **Strict `isValid()` compares a weekday with the date also when it is a number** (`E`, `e`, `do`), and a name with the numbers:
  `isValid('2024-08-23 1', 'YYYY-MM-DD E', true)` was `true` for a Friday (moment takes it, too), `'2024-W34-5 Monday'` as well.
- **Numbers without separators are divided so that each one is possible**: `'2024101'` (`YYYYMD`) and `'015'` (`Hm`) were refused with
  `is_strict`, `'359'` (`Hm`) always. Strict `isValid()` takes them when one of all ways to divide them is a date that exists: `'20240112401'` for
  `YYYYMMDHmm` is 12 January, 4:01, as there is no 24:01 on the 1st. What `format('YYYYMMDHmm')` prints was refused for a quarter of all minutes of
  a year.
- The name of a month or a weekday may have a text of the template directly next to it, also a letter: `'2024111 Cumadır'` for
  `YYYYMD dddd[dır]`, `'2024年111日金曜日'` for `YYYY年MD日dddd`. It may also begin directly behind an ordinal, whichever of the seven it is:
  `'2024111 44thCuma'` for `YYYYMD Wodddd`.
- **A name may have the letters of another field directly next to it**, as `format()` writes them: strict `isValid()` refused `'FridayAugust'` for
  `ddddMMMM`, `'2024-08-23 FridayUTC'` for `YYYY-MM-DD ddddz`, and `'2024111 FridayPM'` for `YYYYMD ddddA`. And it took `'2024-11-05 Kam'` for
  `YYYY-MM-DD dddA`, a Tuesday, as the Hungarian `K` and `am`: `Kam` is Thursday in Indonesian.
- **`z`, `zz` and `zzz` take every name of a timezone `format()` prints**: those with an apostrophe, a dash, a comma or digits were refused
  (`'heure d’été d’Europe centrale'`, `'GMT-03:00'`), and with `is_strict` what `format('dddd zzz')` prints in most languages. `zzz` takes no part
  of the other name: `'bazar ertəsi Türkiya standart vaxtı'` was a Sunday (`bazar`), but this is Monday in Azeri. The text of these tokens does not
  begin with a digit: `'2024-2-30UTC'` was valid for `YYYY-M-Dz`, as the 3rd in the timezone `0UTC`, and `'10:305UTC'` for `HH:mmz`.
- **Weekday names of several words** (Portuguese, Hebrew, Vietnamese, Persian and many more languages):
  `new kk_date('segunda-feira', 'dddd')` threw a `TypeError`, and `strict` accepted a wrong one and rejected a right
  one. `isValid('So 08.12.2024', 'ddd DD.MM.YYYY', true)` was `false`, because `So` is Saturday in Czech.
- **In Chrome, Safari, Deno and Bun**, `isValid('Fri', 'dddd', true)` was `true`, and `false` in Node.js. These browsers
  list languages whose names they do not have (`az`, `uz`), and print `Thu` and `M01` for them.

### Fixed: calculations and timezones

- **Durations can be compared**: `a > b` was `false` for any two of them and `a <= b` `true`, so that `if (elapsed <= limit)` was always taken.
- **The timezone of the system may change while the program runs**: `process.env.TZ` assigned after kk-date was loaded
  (by `dotenv`, in a test), or a laptop in another country. `Date` followed, kk-date kept the first one and mixed the
  two: started in UTC, then with Istanbul as `TZ`, `new kk_date('2026-07-01 12:00').format('HH:mm')` was `'09:00'`.
- **Servers whose timezone Node.js calls by a wrong name**: with `TZ=JST`, `PST`, `CST` and the like, `Date` is in UTC, but `Intl` says
  `Asia/Tokyo`, and kk-date took the local time of `Date` for that of Tokyo, also where Tokyo was asked for by its name (`tz('Asia/Tokyo')` was nine
  hours off). In a container without `tzdata` that has a copy of `Europe/Istanbul` as `/etc/localtime`, it says `Europe/Athens`: `toLocaleString()`,
  `getTimezoneInfo()` and `convertToTimezone()` were an hour off in winter.
- **`TZ` values without a name in the engine** (`''`, `'UTC-3'`): `getTimezone()` was `'Etc/Unknown'` or `undefined`, and
  `getTimezoneInfo()` failed.
- **`convertToTimezone()` was wrong for some hours around a clock change**: 04:00 in New York on 10 March 2024 was 09:00
  UTC, and is 08:00.
- **`endOf('days')` could lie before the date itself** where the clocks go back across midnight (since 1900: St. John's and Goose Bay until 2010,
  Moncton until 2006, Casey in 2010, Guam and Saipan in 1969, Phoenix and Creston in 1944). The day that begins there, and a week, month or year
  that begins with it, starts at its second midnight now, as in moment and Luxon (it was the first one). A text without a time is still the first
  one, which is a part of the day before now: in St. John's, `startOf('days')` of `'2010-11-07'` is 6 November, and was the 7th. And
  `startOf('days')` was not the first moment of the day where they skipped it (Toronto in 1919).
- **A date without a time is the first moment of its day** also where the clocks skipped midnight together with a time before it. That happened once:
  `'1919-03-31'` in Toronto and Nassau is 00:30, and was 01:00, like `'1919-03-31 00:00'` still is.
- `diff()` in months, quarters and years was one short when the later date was a day with two midnights (the Azores, Cuba) or in the hour that
  occurs twice: from 25 January to 25 October 2026 it is 9 months.
- The decimal results of `diff()` in weeks, days, hours and smaller units are the nearest numbers: 8.4 hours are 0.05 weeks, not
  0.049999999999999996.
- `add()` with a fraction of an hour, a minute or a second lost a millisecond next to 1 January 1970, and so `format('HH:mm')` a minute:
  `new kk_date(0).add(1.15, 'hours')` is 01:09. The same for sums of such fractions.
- **The ends of the range of `Date`** (the years -271821 and 275760): `get()` was `NaN`, `fromNow()` threw a
  `RangeError`, others threw although the result exists, and the constructor could return an invalid instance. The parts of a `duration()` of more
  than 285,000 years add up.
- **A month name with a time, read in another timezone than that of the system**, was a day late when that of the system had
  skipped the day (30 December 2011 in Samoa), and `disambiguation` had no effect on it.
- **`format()` without a template is ISO 8601 for every year**: `'+012024-05-06T07:08:09+00:00'`, as in `toISOString()`.
  It was `'12024-…'`, which `new kk_date()` rejects.
- **In Firefox and in Safari 14 and 15, dates in periods of less than 30 days between two clock changes** were an hour off in the timezone of the
  system (Fiji from 20 December 2020 to 17 January 2021), because its `Date` is.
- **React Native on Android with a Hermes without `longOffset`** (not the one of React Native 0.88): the instants of dates before 15 October 1582
  were 5 to 10 days off, more in the first centuries, because `Intl` shows these dates in the Julian calendar there. In the last hours a `Date` can
  hold, `format()` gave `0000-03-00`.

### Fixed: instances, engines and tests

- **Reading a date no longer changes the instance.** After `format()`, two equal dates were unequal for
  `assert.deepStrictEqual`, `toEqual` of Jest and `isEqual` of lodash, strict stores threw, and a frozen date could not
  be formatted in a bundle.
- **`clone()` of a subclass with a constructor of its own** has the date of the original, and so have the methods of a subclass of
  `kk_date.immutable`: the constructor of the subclass decided about it.
- **kk-date can be loaded in Cloudflare Workers again.** 5.2.0 started a timer while it was loaded, which is not allowed
  there. `caching()` works there now, too. It can also be loaded in a `Compartment` of SES (LavaMoat), which has no `Float64Array`, and an
  application started from a startup snapshot of Node.js does not lose its timers any more, because the snapshot kept one of kk-date.
- **Mocks that a test puts back leave nothing behind.** After `jest.spyOn(Date, 'now').mockImplementation()`, `new kk_date('14:30')` threw until the
  process ended. So did `tz('Asia/Tokyo')` after a mock of `Intl.DateTimeFormat` whose methods return nothing, as automocks do. After a mock of the
  class `Date`, the winter in New York was an hour off, and after one of `getTimezoneOffset()`, the texts of `format()` were those of the mock.
- `new kk_date()` asks `Date.now()`, like `'14:30'` and `fromNow()`: a test that has replaced only this function had two present times.
- **One failing answer of `Intl` no longer breaks the names of months until the process ends.** Nor is a failure an answer any more: without memory
  or with a full stack, `isDST()` was `false`, `getTimezoneAbbreviation()` the name of the timezone, and `format('zzz')` the short name, which was
  also kept.
- **A language that a polyfill of `Intl` loads later is used**, also for an instance (`config({ locale })`) and to read a text. An instance stayed
  with the names of the global language, and only a new global `config({ locale })` helped.
- `format('zzz')` with a language such as `my-u-ca-buddhist` ended the process, because of an error of V8.
- `toLocaleString()` with options that have an own `"__proto__"` (from `JSON.parse`) changed the texts of all later
  calls.
- **On pages with prototype.js or MooTools**, `format('DD.MM.YYYY')` printed `'undefined.undefined.2024'`: these libraries replace `Array.from()`.
- In a bundle made by Rollup or Vite (up to 7), `config({ locale })` did not reject what is no language; in one of uglify-js, the dates of Luxon
  were invalid.
- With `caching()`, a strict parse was reused although its weekday name had been checked in another language.
- `prepare({ timezones })` with more than 134 timezones threw its own work away.

### Fixed: memory, and texts that block

- **`toLocaleString()` and `format('zzz')` in many timezones and languages do not fill the memory any more.** With more than 500 combinations (all
  timezones in two languages), every text made a new formatter: after 100,000 texts, the process had more than 2 GB. It stays below 300 MB now.
- **Other spellings of a timezone need no memory of their own** (`'europe/BERLIN'`). A server that took the timezone of its visitors as it was
  given grew by 30 KB for each new spelling, and was ended when its memory was used up.
- **Long texts and templates are not kept**: `format()` keeps none of more than 256 characters, `isValid()` no template of more than 128, and
  `caching()` no text of more than 128. 8,000 dates in a template of 1,000 characters took 214 MB.
- **Long templates no longer block**: tens of thousands of unclosed `[` took seconds, `isValid()` with many tokens side by side
  minutes. Only relevant when users can write templates.
- `totalHits` of `caching_status()` counts only results that were used, and an entry lives exactly as long as `defaultTtl` says.

### Performance

- **The preparation in the background is not noticed any more.** It took 2 ms in every turn of the event loop right
  after loading, so that 300 file reads took five times as long. It starts a second later now, with pauses, and only
  prepares the common languages: the process grows by about 15 MB instead of 55. The first text in one of the
  rarer languages takes 0.2 s, once. Deno and Bun prepare nothing without `prepare()`.
- Faster: `startOf()`, `endOf()`, `add()` and `get()` in another timezone than that of the system by 20 to 50 %, `diff()` in months and years,
  ISO 8601 with an offset, `fromNow()` and `isDST()` by about half. The time in all 600 names of timezones and `toLocaleString()` in all
  timezones and two languages take a tenth and less from the second time on. `caching()` is up to 40 % faster for dates in numbers.
- **Slower to read without a format, as more is checked**: dates with slashes or with parts of one digit (`'8/23/2024'`, `'5.1.2024'`) by 0.2 to
  0.4 µs, dates with the name of a month and a time (`'5 January 2024 10:30'`) and RFC 2822 by a third to two thirds. A date in numbers behind a
  weekday takes two to three times as long, and a remark between parentheses behind a time, which was skipped unread, 5 to 13 µs. With a format, and
  for `'2024-08-23'` and `'23.08.2024'`, reading is as fast as before. To refuse a text takes 5 to 40 µs.
- Loading kk-date takes a little longer than before (about 31 ms instead of 27 on the same computer), as there is more to load: the package has about
  137 KB instead of 95, compressed. In an application for browsers, minified and compressed, it is 95 KB instead of 34.

### Types

- **What always throws no longer compiles**: `new kk_date(text)` with a `text` that may be `undefined`. Only
  `new kk_date()` is now.
- **The units have two more names**: a `Record<kk_date.TimeUnit, …>` or a `switch` over all of them needs `quarters` and
  `milliseconds`, and a `DurationResult` written by hand `asQuarters()` and `valueOf()`. A subclass with a constructor of its own is no longer a
  `typeof kk_date`, because `new kk_date()` is one of its signatures, and one that overrides `toLocaleDateString()` needs both parameters.
- `temp_config` of an instance is `readonly`, and frozen: `date.temp_config.timezone = …` has no effect any more (`tz()` and
  `config()` do that).
- **`format()` and `diff_range()` have the type of what they return**: with a template TypeScript only knows as some `string`, that is
  `string | number` (and `string[] | number[]`), as it can be `'X'`. It was `string`, and `.trim()` failed when the code ran.
  `String(date.format(template))` is a text in any case. With `'X'` or `'x'`, `diff_range()` returns `number[]`.
- Every setting takes `undefined`, also with
  `exactOptionalPropertyTypes`, `prepare()` takes `readonly` lists, and `toLocaleString()` takes `Intl.Locale`.
  `kk_date.immutable` can be used as a type.

### Package

- **Only `require('kk-date')` is public, and `kk-date/functions` is gone**, a list of internal functions. Those for timezones and `duration()` are
  static functions of `kk_date` as well, which do the same: see [Upgrading to 6](docs/UPGRADING-TO-6.md#an-error).
- `kk-date/constants` and `kk-date/nope-redis` are parts of the library. What it does not use itself is removed: `iso6391_languages`,
  `systemTimezone`, `dateTimezone`, `zonesWithShortPeriods`, and `setItemAsync`, `itemStats`, `deleteItem`, `SERVICE_KILL`, `runner`.
- **The files in the npm package have no comments and no superfluous white space.** They are the same files with the same names in them; the sources
  with their comments are in the repository, at the tag of the version.
- `THIRD-PARTY-LICENSES.txt` has the licenses of the names that come from Unicode CLDR, Moment.js and Day.js; that of kk-date is still MIT.
- New guides: migrating from [Moment.js](docs/MIGRATING-FROM-MOMENT.md), [Day.js](docs/MIGRATING-FROM-DAYJS.md) and
  [Luxon](docs/MIGRATING-FROM-LUXON.md), [kk-date and Temporal](docs/KK-DATE-VS-TEMPORAL.md), and recipes in
  [Advanced Usage](docs/ADVANCED-USAGE.md) for what is easily used wrongly without an error.

## v5.2.0

### Added

- **Strict parsing**: with `new kk_date(text, format, { strict: true })` a text that does not name an existing
  date throws `'Invalid Date'`: 30 February and 25:30 are not rolled over, and a weekday has to be that of the
  date. With a format it agrees with `isValid(text, format, true)`. The options can also be the second
  argument, `true` is short for them (as in moment), and `kk_date.config({ strict: true })` sets the default.
- **`timezone` as an option of the constructor**: `new kk_date('2024-08-23 14:00', { timezone: 'America/New_York' })`
  reads the text in that timezone and displays it there, whatever the global one is (like `moment.tz(text, zone)`).
- **`disambiguation`**, `'compatible'` (as before), `'earlier'`, `'later'` or `'reject'`: which instant a text
  stands for in the hour that a clock change repeats or skips, with the names and the results of Temporal. As
  an option of the constructor and of `kk_date.config()`.
- **Temporal**: `Instant`, `ZonedDateTime`, `PlainDateTime`, `PlainDate`, `PlainYearMonth` and `PlainTime`, of the
  engine or of a polyfill, are taken wherever a date is (constructor, comparisons, `diff()`, static functions).
  `toTemporalInstant()` gives a `Temporal.Instant`.
- **`kk_date.immutable`**: the same class, whose `add()`, `set()`, `startOf()`, `endOf()`, `tz()` and `config()`
  return a new instance.
- **`clone()`**: an independent copy with its timezone, language and week start.
- The unit `'milliseconds'` for `add()`, `diff()` and `diff_range()`. (The documentation had it, the code did not.)
- **What `Intl` has to be asked for only once is prepared in the background** in Node.js, right after an application has
  started. The first text in another language then takes 1 ms instead of 50.
  `kk_date.prepare({ timezones, locales })` does it at once, also for other timezones and outside of Node.js.
- **Names are read in every language of the engine**, about 250 instead of 80 (Hebrew, Kazakh, Irish, Mongolian, …), and
  in regional forms of the global language (`'15 Jänner 2024'` with `de-AT`). Of the added languages, names of up to
  three Latin letters and dates without a year are only read when it is the global one.
- **Names are read in the form they have in a date**: `'15 января 2024'`, `'15 stycznia 2024'`, `'15 marraskuuta 2024'`.
  In Russian, Polish, Czech, Finnish and 12 other languages only the name as it stands alone was read.
- **A time with a timezone, AM/PM or milliseconds after a date in any language**: `'18 Temmuz 1971 02:38 GMT'`,
  `'23 Ağustos 2024 2:30 PM'`. This only worked in English.
- A weekday in front of a date needs no comma in any language: `'Cuma 23 Ağustos 2024'`, `'ven. 23 août 2024'`.
  Only the English form was read.

### Changed: dates that were silently read wrong

Up to 5.1.1 many texts became a date the author did not mean, without an error. They are now either read
the way they are written or rejected with `'Invalid Date'`. **If your application passes such texts, check
this list.** The second argument of the constructor (`new kk_date(text, 'DD.MM.YYYY')`) always decides the
format explicitly.

- **Numeric dates with dots, dashes or spaces are day first, with or without leading zeros.** `'04.01.2024'`
  was 4 January, but `'4.1.2024'`, `'4-1-2024'` and `'4.1.2024 10:30'` were 1 April (and `'15.1.2024'` an
  error): the engine's parser read them month first. Dates with slashes keep the engine's order, month
  first (`'1/4/2024'` is January 4), and so do dates that can only be month first (`'12-25-2024'`). One that
  exists in neither order is invalid (`'04-31-2024'` was 1 May).
- **2-digit years**: `'04-01-24'` is 4 January 2024 (was 1 April 2024), `'04.01.24'` too (was an error), and
  `'15 Jan 24'` is 15 January 2024 (was 24 January 2015). The day is first here, too: `'24-08-23'`, an error
  before, is 24 August 2023. `00`-`49` are 2000-2049 and `50`-`99` are 1950-1999, as for `Date`; with a format the
  century still follows moment (`00`-`68`, `69`-`99`).
- **A month name and a day without a year are in the current year in every spelling**: `'January 15'` was in
  2001 while `'15 January'` was in the current year.
- **Texts that do not name a date are invalid.** The engine completes them: `'5'` was May 1, 2001, `'1/15'`
  January 15, 2001, `'Foo 2024'` January 1, 2024, `'010203'` a date in the year 102, `'12.30.45'` December 30,
  2045, `'32 January'` January 1, 2032, `'1/4/202'` a date in the year 202, `'3 EST'` August 3 (Cornish).
- **A month in another language that starts like an English one** was that one when a time with a timezone followed or
  the month came first: `'15 marraskuu 2024 14:30 GMT'` (Finnish for November) was 15 March.
- **A text means the same in every engine.** What no template claims went to the parser of `Date`, and the standard
  leaves these texts to each engine: Hermes rejects most of them (`'15 January 2024 14:30 GMT'`, `'1/15/2024'`). kk-date
  now reads them itself, exactly as V8 does. Only an "offset" of 100 hours and more is invalid.
- **White space**: tabs, no-break spaces, repeated, leading and trailing spaces are read like single spaces
  (`'15  Ocak 2024'` was an error, `'1st  Jan 2024'` was in 2001).

### Changed: names of months and weekdays

- **`format()` prints a month behind a day in the form it has in a date**, like moment: `DD MMMM YYYY` is `15 января 2024`
  in Russian (was `15 январь 2024`), and right in Polish, Czech, Ukrainian, Croatian, Finnish and others, too. A template
  that added an ending itself, like `D. MMMM[ta]` for Finnish, does not need it any more.
- **Names are always those of the Gregorian calendar.** In `fa`, `ps` and other languages with a calendar of
  their own, `format('DD MMMM YYYY')` mixed the month of that calendar with the Gregorian day and year.
- **Names are recognized in capitals in every language**, in Turkish and Greek too: `'15 KASIM 2024'`,
  `'15 HAZİRAN 2024'`, `'15 ΑΥΓΟΥΣΤΟΥ 2024'`. Names that are not a single word (`'15 tháng 1 2024'`,
  `'15 févr. 2024'`) are read back as `format()` prints them.
- `isValid(text, 'dddd')` needs the shape of a name; every text was valid.

### Fixed

- **Strict `isValid()`** (compared with moment strict): `YY` decides about 29 February, day 366 and the
  weekday (`'29/02/23'` with `DD/MM/YY` was valid); the weekday number `d` has to match the date; `Z` and `ZZ`
  accept `+03`, `+0300` and `+03:00`; `X` accepts a sign and decimals, `x` a sign.
- **The static timezone functions** (`getTimezoneInfo`, `isDST`, `getTimezoneAbbreviation`,
  `convertToTimezone`, `getTimezoneOffset`) take everything the constructor takes. For a text or a number
  `isDST()` always returned `false`, `getTimezoneAbbreviation()` the name of the timezone, and the others
  failed. An invalid date throws `'Invalid Date'`, not `Invalid timezone: …` (`isDST()` returned `false`).
- **React Native: dates in the timezone of the device were an hour off** when its standard offset has changed since (in
  Istanbul all dates before September 2016), because the `Date` of Hermes only knows the present one.
- **`weekStartDay` that is no number throws** `'weekStartDay must be an integer'`. `'1'` was ignored, and the week started
  on Sunday. `undefined` and `null` still leave it as it is.
- Which names were read could depend on the language of the machine.
- `toLocaleDateString()` and the others ignored options an object inherits.
- `getTimezoneInfo()` for the years 0-99 looked up the standard and daylight offsets of 1900-1999.
- A `Date` of another realm (an iframe, `vm`) or an instance of another copy of the library lost its
  milliseconds.
- `isBefore()`, `isAfter()` and the other comparisons with a number outside the range of `Date` throw
  `'Invalid Date'` instead of answering.
- `diff()` in months and years was 0 next to the ends of the range of `Date`. It is right now, or throws
  `'Invalid Date'` where the wall clock itself is beyond the range.
- 29 February of the year 0 had a wrong weekday and week number.
- `isValid()` accepts what `format()` prints for `h` without `A`: `'9:05 AM'` with `h:mm`.
- An error of V8 (Node.js 24 and later) no longer has an effect: in 17 timezones that once changed their offset twice
  in less than 19 days (Recife 2000, Vienna 1945, …), dates in between were an hour off.
- `caching({ defaultTtl })`: `Infinity`, `1e21` and `0.5` were misread.
- **Junk separators in UTC strings are rejected again.** From 5.0.0 on, a 20- or 24-character string
  ending in `Z` was read from fixed positions without checking the characters in between, so
  `'2024x01y15T10:00:00Z'` or `'2024/01/15T10:00:00Z'` became a date. They throw `'Invalid Date'`, as in
  4.x and as the engine does.
- **Years before year 1 keep their sign** when the display goes through `Intl` (a timezone other than
  the system one, a timestamp or a UTC string): `YYYY` showed 91 BC as `0091` instead of `-0090`, and
  the weekday, day-of-year and week tokens followed the wrong year. All year tokens now render
  negative years like moment: `YYYY` `-0090` (was `-90` where the sign was kept), `YY` `-90`.
- **`gggg` and `GGGG` are zero-padded to four digits and `gg`/`GG` to two**, like `YYYY`/`YY` and moment
  (year 50: `0050`, was `50`).
- **No silent invalid dates:** `set()` with a value that is not a number (`NaN`, `undefined`, `'abc'`),
  and `set()`, `add()`, `startOf()` and `endOf()` with a result outside the range of `Date`, throw
  `'Invalid Date'` and leave the instance unchanged. They used to return an instance holding an
  invalid date, which failed later in another call.
- **`isBefore()`, `isAfter()`, `isSame()`, `isSameOrBefore()` and `isSameOrAfter()` throw
  `'Invalid Date'` for an invalid native `Date`**, as they do for an invalid string and as
  `isBetween()` and `diff()` do. They used to return `false`.
- Names every object inherits (`'constructor'`, `'toString'`, …) are rejected as units by `add()`,
  `startOf()`, `endOf()`, `isBetween()` and `duration()`, and as a constructor format, with the message
  of any other unknown name.
- Hermes / React Native: the timezone offset fallback is right for years below 100 and before
  year 1 (local mean time).
- Types: the static timezone functions accept every kind of date.

### Performance

- **Dates in a timezone**: when the dates do not repeat, `tz()` with `format()` takes less than a tenth of the time of
  5.1.1, about a fourth of that of `Intl.DateTimeFormat` and a fifth of that of Temporal. The displayed fields are
  calculated, and `Intl` is only asked for the offset, once for four days.
- **Formatters are kept** instead of being created in every call: `config({ locale })` takes 0.15 µs instead of 9,
  `toLocaleString()`, `toLocaleDateString()` and `toLocaleTimeString()` 1 µs instead of 33, `getAvailableTimezones()`
  0.1 µs instead of 86.
- `caching_status()` with 10,000 entries: 43 ms → 4 ms.
- `caching()` is recommended only for texts that repeat: for others it costs time.

### Package

- The source is in `src/`, organized by subject. `require('kk-date/functions')`, `/constants` and `/nope-redis` keep
  working. Loading takes about 10 ms longer.
- Removed, never documented: `formatter_cache`, `converter_results_cache`, `cached_converter_int`,
  `timezone_formatter_cache`, `cached_dateTimeFormat`, `cached_dateTimeFormat_with_locale` and `default_en_day_number`
  from `kk-date/constants`, `hasExplicitZone`, `nativeZoneKind`, `closedEngineText`, `isWallCaptureEnabled`,
  `recordParsedWall` and `ZONE_…` from `kk-date/functions`, `rtf` from `temp_config`.
- `CHANGELOG.md` is no longer published to npm.

## v5.1.1

### Fixed

- **`diff_range()` with `days`, `weeks`, `months` or `years` lists every step whose date is on or
  before the end's date** in the instance's timezone; the time of day no longer matters. A start
  time later than the end time dropped the last date (`2024-01-01 10:00 → 2024-01-03 09:00` listed
  two dates; the same for weeks, months and years), and so did a range starting on a day whose
  midnight is skipped by DST, which begins at 01:00 (America/Santiago `2024-09-08`,
  America/Sao_Paulo `2018-11-04`, Asia/Beirut `2024-03-31`). A month-end step that would land after
  the end's date is still left out. `hours`, `minutes` and `seconds` still step up to the end instant.
- **`diff_range()` lists every date once**: after a date the timezone skipped entirely, 5.1.0
  repeated the next date (Pacific/Apia has no `2011-12-30` and `2011-12-31` appeared twice — a
  regression from 5.0.x; also Pacific/Fakaofo, Kiritimati, Enderbury and Kwajalein). A skipped date
  is not listed by `days`; a `weeks`/`months`/`years` step on it keeps `add()`'s next date, so the
  period is still listed. When the start's time of day falls in a DST gap that `add()` would carry
  into the next date (America/Nuuk skips 23:00–24:00 on 2024-03-30; Greenland every March, and
  older transitions in a dozen zones), that entry moves back by the gap instead (23:30 → 22:30), so
  it keeps its date and the next date is not listed twice.

### Documentation

- `diff(…, 'days' | 'weeks')` is unchanged: it counts whole days between the two wall-clock times,
  like moment — the docs wrongly called this "calendar days". From the 01:00 start of a day without
  a midnight to the next midnight is 23 hours, so `0` days (Luxon and Temporal agree there). For
  date-only values `Math.round(a.diff(b, 'days', true))` is the calendar-day difference in every
  timezone; `diff_range()` lists the dates.
- Timezone guide: runtimes ship different tzdata versions (Node 22: 2025c, Node 24+: 2026b), and a
  V8 issue in Node 24 and later can give the wrong local offset inside DST periods shorter than
  about two weeks; kk-date inherits it only when the timezone is the system timezone.

### Tests

- 1,426 → 1,454 tests. Expected lists come from Temporal and date-fns `eachDayOfInterval`; a Luxon
  reference scan checks random ranges in seven zones (DST gaps and overlaps, midnight transitions,
  the 23:00 gap in Nuuk, the skipped Apia day), and the new tests fail on 5.1.0. Offline, ~217,000
  random ranges around the real transitions of all 418 IANA zones matched Temporal with the global,
  instance and system timezone; the only differences came from the runtime (tzdata version, the V8
  issue above).

## v5.1.0

Correctness release from a full behavior review: every fix below was reproduced first and is
locked by tests whose expected values come from independent oracles (moment-timezone, Luxon,
`Intl`), and which fail on the previous release. 657 → 1,426 tests; the suite passes with the
system timezone set to each of 28 zones (DST zones east and west of UTC, half-hour and 45-minute
offsets, midnight transitions, UTC+14).

### ⚠️ Read before upgrading from 5.0.x

All of these are fixes, but code that relied on (or worked around) the old results sees a
different value — or an error where 5.0.1 silently returned something:

- **Now throws:** text with trailing junk (`'1st Jan 2024 foo'`, `'Monday, 15 January 2024 extra'`
  — 5.0.1 kept the date and dropped the rest); `setTimezone(undefined)` / `tz(undefined)`.
- **The constructor's format argument is honored for every template:**
  `new kk_date('04/01/2019', 'DD/MM/YYYY')` is January 4 (5.0.1: April 1).
- **Strings with their own offset or zone** are no longer shifted by the global timezone.
- **Calendar arithmetic around DST:** `add(n, 'days')` keeps the wall-clock time — drop any
  workaround for the old behavior; `diff(…, 'days')` counts calendar days; `isBetween(…, unit)`
  compares calendar periods; `add(1.5, 'hours')` adds 90 minutes, `add(1.5, 'days')` 2 days.
- **Dates without a year or time zone:** `new kk_date('2024')` is midnight in the global timezone
  (5.0.1: UTC midnight); a year-less text date with a time is in the current year (5.0.1: 2001).
- **Other outputs:** `toLocaleString()` & co. use the configured locale and timezone;
  `getAvailableTimezones()` lists every zone the runtime supports; strict `isValid(…, true)`
  follows moment strict and rejects more; `format('YYYY')` writes years below 1000 with four digits.

### 🔒 Security

- **ReDoS in two text templates.** `'dddd, DD MMMM YYYY'` and `'DD MMMM dddd, YYYY'` used
  `([1-9]|[12][0-9]|3[01])+`; a 54-character input such as `'Monday, ' + '1'.repeat(44) + ' x'`
  blocked the event loop for ~20 s in `new kk_date(input)` and `kk_date.isValid()`. The day group
  is single now; all predefined patterns were re-audited with adversarial inputs (linear time),
  and the dynamic `isValid` templates reject inputs longer than 256 characters up front.

### 🐛 Fixed — DST and timezones

- **`add` / `startOf` / `endOf` / `set` near DST transitions.** The new offset was looked up at the
  wall-clock-as-UTC instant, so in a window of |UTC offset| hours around each transition results
  were off by an hour — e.g. `add(1, 'days')` from midnight onto a transition day returned the
  previous date in America/Santiago, Sydney, Auckland, Cairo, Beirut, Jerusalem, Chisinau, Nuuk
  (23 zones in 2024-2026), `startOf('days')` landed on the previous day, `add(1, 'minutes')` at
  04:30 on New York's spring-forward day returned 05:31, and `set('months', 6)` moved 10:00 EST to
  11:00 EDT. Wall-clock results are now resolved at their own instant: a time a DST gap skips moves
  forward by the gap (V8 `Date`, Luxon); a time that occurs twice (DST overlap) stays on the side
  of the change the original instant was on when that reading exists — `add(-1, 'days')` from
  2024-11-04 01:30 EST in New York gives 2024-11-03 01:30 EST, `set('minutes', 0)` within the
  second 01:xx hour keeps EST (moment-timezone and Luxon agree) — and a parsed repeated time is the
  earlier instant (moment, Luxon); `endOf` is the instant before the next period starts.
- **Global-timezone parsing near DST transitions.** `new kk_date('2024-03-10 03:30:00')` with a UTC
  system and `setTimezone('America/New_York')` gave 04:30; up to 24 wall-clock hours a year were
  misread (Auckland). Also fixed when the *system* zone skips the time (Berlin system, Istanbul
  global, `'2024-03-31 02:30'`).
- **Strings with an explicit offset or zone are absolute instants.** `'2024-01-15T10:00:00+03:00'`,
  `'... 10:30:45+03'`, `'... 07:30:45 UTC'`, RFC 2822 / HTTP dates and `Date#toString()` output
  were shifted by the global timezone (a UTC container configured for Istanbul could not read its
  own `format()` output back: −3 h). They are never reinterpreted now; `detected_format` is
  `'ISO8601'` (ISO shape) or `'RFC2822'` (other). Whether a string carries a zone is decided the
  way the engine's own parser decides it (a zone name anywhere after a number, a sign after a time:
  `'Jan 15, 2024 10:00:00 PM UTC'`, `'15 Jan 2024 22:00 +3'`, `'… GMT +0300'`, trailing spaces),
  checked against the engine on ~400,000 generated strings.
- **Naive strings the engine parses keep their wall clock.** `'03/10/2024 02:30'` or
  `'March 10, 2024 02:30:00'` on a New York system with `setTimezone('Europe/Istanbul')` became
  03:30 (the system zone skips 02:30). ES5 date-only forms (`'2024'`, `'2200-07-01'`,
  `'+002024-01-15'`), which the engine reads as UTC midnight, are now dates like every other
  date-only input: `new kk_date('2024')` showed 2023-12-31 16:00 on a Los Angeles system (moment:
  2024-01-01 00:00).
- **"Today" and "this year" use the global timezone.** At 22:30 UTC in a UTC container configured
  for Istanbul, `new kk_date('14:30')` resolved onto the UTC date (yesterday in Istanbul).
- **Hour periods never straddle an offset change** (`startOf/endOf('hours')` in zones with 30-minute
  DST shifts or 45-minute offsets, and transitions at :01): `startOf ≤ instant ≤ endOf` always holds.
- **Historical local mean time** (offsets with seconds, e.g. Istanbul before 1880 `+01:55:52`):
  arithmetic and display used offsets truncated to minutes and disagreed by up to 59 s.
- **`isDST()`** follows moment's definition (same wall-clock day/time in January and June), fixing
  years where a zone changed its base offset mid-year (e.g. Africa/Sao_Tome 2018).
- **Hermes fallback:** an engine reporting midnight as hour `24` (h24 cycle) produced a +24 h offset.

### 🐛 Fixed — parsing

- **The constructor's format argument is applied for every predefined template.** It was honored
  only for `YYYY-MM-DD`, `YYYY-DD-MM` and `mm:ss`; the others were shape-checked and then
  auto-detected, so `new kk_date('04/01/2019', 'DD/MM/YYYY')` returned **April 1**, `'17/05/1986'`
  threw, `'YYYY-MM-DD HH'` / `'MMMM'` / `'ddd'` always threw and `('05', 'MM')` gave 2001-05-01.
  Missing fields follow moment (no date field → today; a bare weekday → that day of the current
  week). Results for all 56 templates were cross-checked against moment.
- **Text templates are anchored.** They used to claim the date prefix of longer inputs and drop the
  rest: HTTP dates (`toUTCString()`), `'Monday, 15 January 2024 14:30'` and
  `'15th May 2024 08:00:00'` silently became midnight (the time is kept now), and junk such as
  `'1st Jan 2024 foo'` was accepted (it throws now — fail-fast).
- **Text dates in other languages followed by a time** (`'Pazartesi, 15 Ocak 2024 14:30'`,
  `'1er janvier 2024 10:00'`) keep the time; they used to become the date at midnight. A year-less
  text date with a time is in the current year in every language, like the same text without the
  time: `'15 March 14:30'` and `'15 Mart 14:30'` were 2001 (the engine parser's default year).
- **A 2-digit year in a forced `YYYY` template keeps the template's field order** (moment):
  `new kk_date('12-11-10', 'DD-MM-YYYY')` is 2010-11-12 (00-68 -> 20xx, 69-99 -> 19xx); it was left
  to the engine, which read it month first (December 11).
- **Years 0-99 are not moved to 1900-1999:** `'1st Jan 0050'` was the year 1950. `format('YYYY')`
  writes years below 1000 with four digits (`'0050'`, like moment and dayjs; it wrote `'50'`, which
  did not parse back) and `YY` with two.
- **Zero-padded days in text templates:** `format('DD MMMM YYYY')` yields `'05 January 2024'`, which
  `isValid(…, 'DD MMMM YYYY')` and the forced constructor rejected.
- **New auto-detected shapes** (previously threw): `YYYY-MM-DD HH`, `DD-MM-YYYY HH`, `YYYY.MM.DD HH`,
  `DD MMMM YYYY dddd`, `DD MMMM dddd YYYY` (the weekday must be a real weekday name).
- **Fractional numeric timestamps** use the same seconds/milliseconds rule as integers
  (`1700000000.5` → 1700000000500 ms; `1.5` used to be string-parsed as the year 2001).
- **Month names in the configured locale's language win:** Croatian `'listopad'` is October with
  `config({ locale: 'hr' })` (Polish/Czech `listopad` is November).

### 🐛 Fixed — comparisons and arithmetic

- **`isBetween(a, b, unit)`** compares calendar periods in the instance's timezone (moment `'[]'`);
  it used 31-day/365-day buckets counted from 1970 (Feb 29 was "between" March 1 and 31 by
  months) and UTC days. An invalid instance now throws like the other comparisons.
- **`diff(…, 'days')`** counts calendar days (wall-clock difference, moment): a 23- or 25-hour DST
  day is one day. `diff(…, 'weeks')` is supported.
- **`diff(…, 'months' | 'years')`** applies moment's anchor swap (Jan 30 → Feb 29 next year is 13
  months in both directions) and reads the calendar in the instance's timezone. Fractional values
  equal `-moment(a).diff(b, unit, true)`.
- **`diff_range('months' | 'years')`** steps on the calendar: 2024-01-01 → 2024-06-01 used to skip
  February and drop June; `'days'` keeps every date at midnight across DST and includes the last one.
- **`add()` amounts:** seconds/minutes/hours are absolute durations with exact fractions
  (`add(1.5, 'hours')` added one hour); days/weeks/months/years round half away from zero like
  moment (`add(0.5, 'days')` added nothing).
- **`set('months' | 'years')` clamps the day** like moment (Jan 31 → set February → Feb 29, was Mar 2).
- **`fromNow()`** rounds every unit from the whole duration (90 s is "2 minutes", 36 h "2 days"),
  symmetrically for past and future, with moment's month measure.
- **`valueOfLocal()`** no longer depends on when it is called (it used today's global offset).
- **`toLocaleDateString/String/TimeString`** use the instance or (once configured) global locale and
  the instance/global timezone, as documented; unconfigured they still use the runtime default.

### 🐛 Fixed — caching and state

- **Parse cache:** forced templates and auto-detection shared the raw text as key
  (`'2024-05-03'` with `YYYY-DD-MM` poisoned later auto-detected parses), a cached text skipped
  forced-format validation, today-relative inputs (`'09:00'`, `'15 March'`) returned yesterday's /
  last year's date after midnight / New Year, and clones were looked up via `toString()`. A cached
  parse now records what it depended on and is reused only for the same kind of parse (the same
  forced template, or auto-detection — a text can never stand in for another input's key), on the
  same date (in the global timezone) and, when it resolved month/weekday names, under the same
  locale language; bare times and weekday names are not cached (parsing them is cheaper than a
  checked lookup).
- **Enabling caching no longer keeps the process alive** (the cleaner interval is `unref()`'d).
- **nope-redis:** expired entries were served until the 5-second cleaner ran; `caching_flush()` kept
  the key counter and permanently shrank the capacity; prototype keys counted as hits;
  `caching({ defaultTtl })` before enabling caching was ignored.
- **Global `config()` is atomic:** a call that throws (e.g. valid locale + invalid timezone) used to
  apply the locale anyway and leave stale cached formats; instance `config()` likewise.
- **`setTimezone(undefined)` / `tz(undefined)` throw** `Invalid timezone` (Intl silently accepted it).
- **Bounded caches:** Intl formatter caches keyed by timezone/locale strings, and failing format
  templates, could grow without limit.

### ⚠️ Changed

- `getAvailableTimezones()` returns every zone the engine supports (`Intl.supportedValuesOf`, plus
  `UTC`) instead of 14 hard-coded ones, as documented.
- Strict `isValid(…, true)` follows moment strict more closely: month/weekday names must have the
  token's form (`MMMM` long, `MMM` short, `dddd` long, `ddd` short, `dd` two letters — any supported
  language), a weekday must match the date, `DD` needs two digits and `D`/`M`/`H`/`h`/`m`/`s` take no
  leading zero, `Do` needs its suffix, week numbers must exist in their week-year, offsets are
  limited to ±14:00, and a bare `HH` of `24` is accepted. In both modes the meridiem tokens `A`/`a`
  accept moment's spellings — either case, `A`/`P`, `a.m.`/`p.m.` — where they used to accept only
  `AM`/`PM` for `A` and `am`/`pm` for `a` (strict stays a subset of the default mode). Otherwise the
  default (non-strict) mode is unchanged.
- Month/weekday name tables are built lazily: `require('kk-date')` takes ~19 ms instead of ~55 ms
  (Node.js 22, our measurement). English names and names in the configured locale's language need
  only their own tables; the tables of all 90 languages are built on the first other name (~37 ms,
  once).
- Packaging: `files` whitelist (the package no longer ships tests, the 526 KB fixture, docs,
  benchmarks or local editor settings), `jest` is a devDependency (`npx jest` no longer downloads
  the latest Jest), `npm run lint:fix`.
- CI: the timezone matrix also runs in Europe/Berlin, America/Santiago, Asia/Beirut (DST changes at
  midnight) and Australia/Lord_Howe (30-minute DST); the Jest coverage thresholds are raised to just
  below the measured coverage (statements/lines 88 %, branches 85 %, functions 95 %) and enforced
  by the Node.js 26 unit-test job; PR checks also run on reopened pull requests, with read-only
  permissions, and a newer push cancels the superseded run. Publishing runs the tests on the commit
  being released first, pins npm to 11 and never runs twice at once; benchmark runs on `dev` queue
  instead of cancelling one another.

## v5.0.1

Bug-fix release driven by a full code audit: every fix below was reproduced first,
locked with a failing test, then fixed (4 new test files, +71 tests, coverage
84.7% → 87.4% statements).

### 🐛 Fixed

- **`add(duration)` works as documented.** A boolean logic error made the documented
  `add(kk_date.duration(...))` form throw `amount is wrong` unconditionally; the duration
  branch was unreachable dead code.
- **Southern-hemisphere DST detection.** `getTimezoneInfo()`/`isDST()` assumed January is
  standard time and July is daylight time. For zones like `Australia/Sydney` this inverted
  `isDST` and swapped `standardOffset`/`daylightOffset`. Standard time is now derived as the
  smaller of the January/July offsets, which is hemisphere-independent (verified incl. the
  30-minute Lord Howe shift).
- **`startOf('weeks')`/`endOf('weeks')` honor an instance `weekStartDay: 0` override** when the
  global week start is non-zero (`||` → `??`, matching how the week format tokens resolve it).
- **nope-redis cache accounting.** Expired keys removed by the periodic cleaner stayed in the
  LRU index, wasting eviction slots and double-decrementing the key counter (which could stop
  eviction entirely); overwriting an existing key inflated the counter, eventually purging the
  cache. Both counters are now exact.
- **Timezone offset cache is bounded.** The 7-day TTL check was dead code (the cache key embeds
  the exact millisecond) and the cache had no size cap, growing without limit in long-running
  processes. It is now bounded at 10,000 entries like the other caches.
- **`isBetween` error message** now lists `weeks`, which was always a valid unit.
- **`add(0, type)` validates the type** instead of silently succeeding on the zero fast path.
- **Comparison methods are consistent on invalid instances**: `isAfter`/`isSame`/`isSameOrAfter`
  now throw `Invalid Date` like `isBefore`/`isSameOrBefore` did.
- Removed dead code: `target_timezone_cache`, `format_types_cache`, `cache_ttl` (all exported
  but never read) and a latent shadowed-variable bug in the cache size reporter.
- **Benchmark/report percentages corrected.** The cache hit ratio now uses real hit/miss counts —
  nope-redis stats gained a `totalMisses` counter (previously the ratio divided by the entry count,
  which is not the miss count); the overall vs-Luxon figure now averages kk-date over the same
  test subset Luxon runs (21 of 58 scenarios have no Luxon case, so the old comparison mixed
  test sets); an operator-precedence bug in the docs generator quantized the "Day.js takes ≈X%
  more time" figure to multiples of 100 (`round(x - 1) * 100` → `round((x - 1) * 100)`); and every
  published figure (benchmark console output, README/PERFORMANCE tables and bullets) now uses one
  unambiguous convention: **"X% less/more time (Nx faster/slower)"** — the bounded time percentage
  paired with the speed multiple — replacing the previous mix of two different "% faster" formulas.

### ⚠️ Changed (outputs previously wrong or inconsistent)

- **`diff('months')` / `diff('years')` are calendar-aware** (moment-compatible anchor
  arithmetic; verified against moment on 6,000 date pairs with zero mismatches). Previously they
  divided elapsed time by fixed averages, so a full 365-day year reported `diff('years') === 0`
  and `Jan 1 → Mar 1` reported 1 month. Code relying on the old average-based numbers will see
  different (correct) results. The sign convention `a.diff(b) = b − a` is unchanged;
  sub-month units are unchanged; `diff_range()` keeps its fixed-average stepping; `duration()`
  keeps its documented 31-day/365-day approximations (now called out in the docs).
- **`add(n, 'years')` clamps at month end**: `2024-02-29` + 1 year is now `2025-02-28`
  (was `2025-03-01`), making it consistent with `add(12, 'months')` and moment/dayjs.
- **Numeric arguments to `isSame`/`isBefore`/`isAfter`/`isSameOrBefore`/`isSameOrAfter`** now
  use the constructor's seconds-vs-milliseconds rule (≤10 digits = Unix seconds). Previously
  `new kk_date(X).isSame(X)` was `false` for every 10-digit Unix timestamp.
- **Instance `config({ timezone })` fails fast** with `Invalid timezone: ...` on invalid IANA
  names (matching `tz()` and the global config) instead of failing later inside `format()`.

### 📝 Docs

- `add()` mutation semantics corrected (mutates in place, returns `this` — the docs claimed a
  new instance was created); duration-object usage documented.
- `diff()` third parameter documented under its real name (`is_decimal`, was `asFloat`) and the
  new calendar-aware unit semantics explained.
- `duration()` examples fixed (the previous no-argument example threw) and the integer/positive
  input contract documented; `add()` TypeScript signature gains `'weeks'`.

## v5.0.0 — 2026-07-08

kk-date 5.0 rebuilds the formatting and validation engines around a compile-once dynamic
template compiler, completes the moment/dayjs display-token vocabulary, and rewrites the
constructor's auto-detection as shape-based dispatch — while keeping every 4.x output
**byte-for-byte identical** (locked by a committed parity fixture generated from the 4.x
formatter before the rewrite).

### 💥 Breaking Changes

- **`format_c()` was removed.** Dynamic templates cover every use case in a single `format()`
  call. Join the old arguments into one template; bracket separators that could read as tokens:
  ```js
  // before: date.format_c(' ', 'DD', 'MMMM', 'YYYY')
  date.format('DD MMMM YYYY');
  // before: date.format_c('T', 'YYYY-MM-DD', 'HH:mm:ss')
  date.format('YYYY-MM-DDTHH:mm:ss');
  ```
  See the migration guide in `docs/FORMATTING-GUIDE.md`.
- **Unbracketed letters in templates are now token-interpreted** (moment/dayjs semantics).
  With the full token vocabulary nearly every latin letter is a token, so literal words must
  be `[bracketed]`: `'[saat] HH:mm'`, `'[Today is] dddd'`. Letter-only strings such as
  `'hello'` no longer throw — they format (`h` and `e` are tokens). Only a template with no
  recognizable token still throws `Error: template is not right`.

### ✨ New Features

- **Dynamic format templates.** `format()` compiles any combination of supported tokens, in
  any order, with any separators (`'YYYYMM'`, `'HHmm'`, `'YYYY/MM ss'`, `'[Created:] DD MMMM'`).
  Templates are compiled once and cached, so custom combinations cost the same as the
  predefined ones.
- **Full moment/dayjs display-token vocabulary** (era tokens and localized `L`/`LT` macros
  excluded):
  - Years `YYYY YY`, week-years `gggg gg` (locale week) and `GGGG GG` (ISO)
  - Months `MM M Mo MMMM MMM`, quarters `Q Qo`
  - Days `DD D Do`, day-of-year `DDD DDDo DDDD`
  - Weekdays `dddd ddd dd d do e E`, week-of-year `w wo ww` (respects `weekStartDay`) and
    `W Wo WW` (ISO)
  - Hours `HH H hh h k kk` (`k`/`kk`: 1–24, midnight renders `24`), minutes `mm m`,
    seconds `ss s`, fractional seconds `S` … `SSSSSSSSS`
  - Meridiem `A a`, UTC offset `Z ZZ`, zone names `z zz zzz` (Intl/CLDR-derived),
    in-template unix `X x`
  - `[bracketed]` literal text, dayjs/moment style
- **Universal `isValid`.** The static `kk_date.isValid(value, template)` now accepts *any*
  display-token template (compiled and memoized on first use), not just the predefined list.
  `mm:ss` was added as a predefined template (usable in the forced-format constructor too,
  resolving onto today's date).
- **Strict validation mode** — `kk_date.isValid(value, template, true)` gives
  `moment(value, format, true).isValid()` parity: real calendar days with leap years
  (`2021-02-30` → false), wall-clock hours with the exact `24:00[:00]` allowance, 4-digit
  years (1700–2199) and no `:ss` tail on `HH:mm`. **Default mode is unchanged** — verified
  bit-for-bit against the 4.x regex semantics (day-overflow hours up to 29 still validate,
  preserving the GTFS-style overflow-time feature).

### ⚡ Performance

- **Formatting: ~6–13× faster.** The ~560-line fixed switch was replaced by a compiled-parts
  interpreter, and the per-call string cache key by a two-level cache with a packed numeric
  sub-key (`timestamp*1024 + config-signature`). A repeat `format()` is a single `Map` lookup
  (~24M ops/s; ~57M ops/s for a repeated single instance — measured on Apple Silicon, Node 22).
- **Constructor: up to ~4–5× faster.** Auto-detection dispatches by input shape
  (length + separator char codes) to per-family charCode parsers instead of walking a
  sequential regex ladder; field extraction avoids `split()` allocations. Examples (old → new):
  `DD.MM.YYYY` 3.4M → 9.0M ops/s, time-only `HH:mm[:ss[.SSS]]` ~2M → ~9M ops/s,
  `YYYY-MM-DD HH:mm:ss` ~1.4M → ~5.9M ops/s.
- **Validation: faster on every template.** Predefined templates are validated by charCode
  validators that replicate the legacy regex semantics exactly (+40–125% in validation
  microbenchmarks).
- **Timezone math:** system-timezone offsets use the native `Date` fast path; `Intl` is only
  consulted for non-system zones. Derived format fields (week-of-year, day-of-year, weekday
  numbers, offsets) are lazy pure-integer math — no `Intl` on the numeric path.
- **Honest benchmarks:** `benchmark.js` now loads dayjs's `customParseFormat` plugin so
  `dayjs(str, format)` actually parses the format string (previously it silently fell back to
  native `Date` parsing, producing Invalid Date in ~0 time). With that corrected, kk-date is
  the fastest library in **every** benchmark scenario vs Moment.js, Day.js and Luxon — see the
  CI-refreshed tables in `README.md` and `docs/PERFORMANCE.md`.

### 🐛 Fixes

- `kk_date.setTimezone()` now invalidates the formatter's cached config signature — previously
  an already-formatted instance could keep returning results rendered in the old global
  timezone.
- Constructor cache hits now restore `detected_format` — cached instances no longer lose the
  input classification that drives timezone reinterpretation and formatter cache lanes.
- `'DD MMMM dddd, YYYY'` inputs were mislabeled with a copy-pasted `detected_format`
  (`'YYYY.MM.DD HH:mm'`), silently sharing the wrong formatter cache lane.
- `weekStartDay` now participates in the formatter cache signature, so week-token output can
  never go stale after a global or per-instance week-start change.

### 🔒 Compatibility Guarantees

- **Byte-parity fixture:** `test/fixtures/format-parity.json` (2,376 entries generated from
  the pre-rewrite 4.x formatter, later extended append-only for the new tokens) is replayed in
  CI — every 4.x-era template renders byte-for-byte identically.
- **Parse-behavior lock:** `test/parse-behavior-lock.test.js` pins auto-detection across all
  input families, including overflow times (`'24:00:00'`, `'26:30:00'` still roll into the
  next day).
- Default `isValid` semantics, `diff()` sign, `.tz()` mutate-in-place behavior, whole-template
  `'X'`/`'x'` number returns, and the trailing ` AM`/` PM` on bare `h`/`hh` templates are all
  unchanged.
- Test suite grew from 522 to **585 tests** (24 suites).

### 📖 Documentation

- New supported-token table and template rules in `docs/FORMATTING-GUIDE.md`, plus a
  `format_c()` migration section; `isValid` strict-mode docs in `docs/API-REFERENCE.md`;
  README breaking-changes section; benchmark tables are refreshed automatically by CI with
  number-driven claims.

### ⚙️ CI / Internal

- GitHub Actions moved off deprecated Node 20 runtimes (`checkout@v5`, `setup-node@v5`,
  `upload-artifact@v6`, `github-push-action@v1.3.0`).
- The benchmark-docs workflow now runs on pushes to `dev` only (no PR runs), skips entirely
  when a push changes no `.js` file, and supports manual dispatch with an opt-in
  `commit_back`.
