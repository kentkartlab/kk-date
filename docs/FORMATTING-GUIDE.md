# Formatting Guide

The templates of `format()`, `isValid()`, `diff_range()` and of the constructor.

- [Templates](#templates)
- [Tokens](#tokens)
- [Predefined Formats](#predefined-formats)
- [Languages](#languages)
- [Upgrading from Version 4](#upgrading-from-version-4)

> The results in the examples are those with the global timezone UTC (`kk_date.setTimezone('UTC')`).

## Templates

A template is any combination of [tokens](#tokens), in any order. They mean what they mean in moment (`zzz`:
in Day.js).

```javascript
const date = new kk_date('2024-08-23 10:30:45');
date.format('YYYYMM');                 // '202408'
date.format('Do MMMM, YYYY');          // '23rd August, 2024'
date.format('GGGG-[W]WW-E');           // '2024-W34-5'
date.format('[Week] w [of] gggg');     // 'Week 34 of 2024'
```

- **Put words in brackets.** Many letters are tokens: `'[Created at] HH:mm'`, not `'Created at HH:mm'`. Characters
  that are no token (`-`, `/`, `:`, `,`, a space, `T`) stand for themselves.
- A template needs at least one token: with `'---'` or `'[hello]'`, `format()` throws `'template is not right'`,
  `isValid()` `'Invalid template !'` and the constructor `'Unsupported Format!'`.
- **`hh` and `h` add AM or PM at the end** when the template has no `A` or `a`. (moment and Day.js do not.)
- The same template reads a text: `new kk_date(text, template)`. Which ones name a date, and what is missing then, is described in the
  [API Reference](API-REFERENCE.md#with-a-format).

```javascript
const evening = new kk_date('2024-08-23 22:30');
evening.format('hh:mm');              // '10:30 PM'
evening.format('hh:mm, DD.MM.');      // '10:30, 23.08. PM'
evening.format('h:mm a, DD.MM.');     // '10:30 pm, 23.08.'
```

## Tokens

The examples are those of Friday, 23 August 2024, 09:05:07.045 in New York.

| Token | Meaning | Example |
|-------|---------|---------|
| `YYYY` | Year | `2024` |
| `YY` | Year, two digits | `24` |
| `Q` | Quarter | `3` |
| `Qo` | Quarter, ordinal | `3rd` |
| `MMMM` | Month, full name | `August` |
| `MMM` | Month, short name | `Aug` |
| `MM` | Month, two digits | `08` |
| `M` | Month | `8` |
| `Mo` | Month, ordinal | `8th` |
| `DD` | Day of the month, two digits | `23` |
| `D` | Day of the month | `23` |
| `Do` | Day of the month, ordinal | `23rd` |
| `DDDD` | Day of the year, three digits | `236` |
| `DDD` | Day of the year | `236` |
| `DDDo` | Day of the year, ordinal | `236th` |
| `dddd` | Weekday, full name | `Friday` |
| `ddd` | Weekday, short name | `Fri` |
| `dd` | Weekday, two letters, in some [languages](#languages) one or more than two | `Fr` |
| `d` | Weekday, 0 (Sunday) to 6 | `5` |
| `do` | Weekday, ordinal | `5th` |
| `e` | Weekday, 0 (first day of the week) to 6 | `5` |
| `E` | ISO weekday, 1 (Monday) to 7 | `5` |
| `ww` | Week, two digits | `34` |
| `w` | Week | `34` |
| `wo` | Week, ordinal | `34th` |
| `gggg` | Year of the week | `2024` |
| `gg` | Year of the week, two digits | `24` |
| `WW` | ISO week, two digits | `34` |
| `W` | ISO week | `34` |
| `Wo` | ISO week, ordinal | `34th` |
| `GGGG` | Year of the ISO week | `2024` |
| `GG` | Year of the ISO week, two digits | `24` |
| `HH` | Hour 00-23 | `09` |
| `H` | Hour 0-23 | `9` |
| `hh` | Hour 01-12 | `09` |
| `h` | Hour 1-12 | `9` |
| `kk` | Hour 01-24 | `09` |
| `k` | Hour 1-24 | `9` |
| `mm` | Minute, two digits | `05` |
| `m` | Minute | `5` |
| `ss` | Second, two digits | `07` |
| `s` | Second | `7` |
| `S` | Tenths of a second | `0` |
| `SS` | Hundredths of a second | `04` |
| `SSS` | Milliseconds | `045` |
| `SSSS` | Up to nine `S`: milliseconds, filled up with zeros | `0450` |
| `A` | AM or PM | `AM` |
| `a` | am or pm | `am` |
| `Z` | Offset | `-04:00` |
| `ZZ` | Offset without a colon | `-0400` |
| `z` | Timezone, short name | `EDT` |
| `zz` | Timezone, short name | `EDT` |
| `zzz` | Timezone, full name | `Eastern Daylight Time` |
| `X` | Unix timestamp in seconds | `1724418307` |
| `x` | Unix timestamp in milliseconds | `1724418307045` |

- **Weeks**: `w`, `gg` and `e` follow [`weekStartDay`](CONFIGURATION-GUIDE.md#week-start) (default: Sunday), and week 1 is
  the one with 1 January. ISO weeks (`W`, `GG`, `E`) start on Monday, and week 1 is the one with the first Thursday.
  Around New Year, the year of the week can be another one than that of the date: write `GGGG` next to `W` and `E`, not `YYYY`. With
  `YYYY-[W]WW-E`, 1 January 2021 is `2021-W53-5`, a week that year does not have: strict `isValid()` refuses it, and the constructor does not
  take this format.
- **Years** before 1000 are filled up to four digits (`0050`), those before the year 0 have a sign (`-0090`).
- **Ordinals** are English in every language.
- **Names of timezones** come from the engine, which has none for many of them: `z` is `GMT+3` for Istanbul. The constructor reads `GMT`, `UTC` and
  offsets, and no other name. In a text that is read again, write `Z`.
- `X` and `x` as the whole template give numbers.
- moment's `Y`, `YYYYYY`, its tokens for eras and its localized formats (`L`, `LT`, …) do not exist.

```javascript
new kk_date('2021-01-01').format('GGGG-[W]WW'); // '2020-W53'
new kk_date('2024-12-31').format('w gggg');     // '1 2025'
new kk_date('2024-08-23 00:15').format('k:mm'); // '24:15'
```

## Predefined Formats

`format()`, `isValid()` and the constructor take every template. These ones are predefined: where a text without a format has one of them, in
the years 1700 to 2199, `detected_format` says which.

| Kind | Formats |
|------|---------|
| Date | `YYYY-MM-DD` · `YYYY.MM.DD` · `YYYYMMDD` · `YYYY-DD-MM` · `DD.MM.YYYY` · `DD-MM-YYYY` · `DD/MM/YYYY` · `MM/DD/YYYY` |
| Date and time | `YYYY-MM-DD HH:mm:ss` · `YYYY-MM-DD HH:mm` · `YYYY-MM-DD HH` · `YYYY-MM-DDTHH:mm:ss` · `YYYY.MM.DD HH:mm:ss` · `YYYY.MM.DD HH:mm` · `YYYY.MM.DD HH` · `YYYYMMDDHHmmss` · `DD.MM.YYYY HH:mm:ss` · `DD.MM.YYYY HH:mm` · `DD-MM-YYYY HH:mm:ss` · `DD-MM-YYYY HH:mm` · `DD-MM-YYYY HH` · `DD MMM YYYY HH:mm` |
| Date with names | `DD MMMM YYYY` · `D MMMM YYYY` · `Do MMMM YYYY` · `DD MMM YYYY` · `Do MMM YYYY` · `YYYY MMMM DD` · `YYYY MMM DD` · `dddd, DD MMMM YYYY` · `DD MMMM YYYY dddd` · `DD MMMM dddd YYYY` · `DD MMMM dddd, YYYY` |
| Time | `HH:mm:ss.SSS` · `HH:mm:ss` · `HH:mm` · `mm:ss` · `hh:mm:ss.SSS` · `hh:mm:ss` · `hh:mm` |
| Part of a date | `YYYY-MM` · `MMMM YYYY` · `MMM YYYY` · `DD MMMM` · `DD MMM` · `DD MMMM dddd` · `YYYY` · `MMMM` · `MMM` · `MM` · `DD` · `dddd` · `ddd` · `HH` · `mm` · `ss` |

Without `strict`, they read a few things differently from all other templates:

- **Years**: many take two digits for `YYYY` (`'24-08-23'`).
- **Days**: `DD MMMM`, `DD MMMM YYYY` and its forms with a weekday take a day of one digit.
- **Times alone**: `HH:mm` takes seconds, and the constructor reads `'9:30'` with `HH:mm` and `'2:30 pm'` with `hh:mm`.
- **Weekdays**: in `dddd, DD MMMM YYYY`, `DD MMMM dddd, YYYY` and `DD MMMM dddd`, the constructor takes any word for `dddd`
  (`'Foo, 23 August 2024'`).

Which format takes which numbers is described for [`isValid()`](API-REFERENCE.md#isvalidtext-format-is_strict). Without a format, more notations
are read than these: those of [ISO 8601 and other systems](API-REFERENCE.md#iso-8601-and-other-notations), names in another order, `9:30`.

```javascript
new kk_date('02:30 PM', 'hh:mm').format('HH:mm');              // '14:30'
new kk_date('23 Ağustos 2024', 'DD MMMM YYYY').format('MM-DD'); // '08-23'
```

## Languages

`MMMM`, `MMM`, `dddd`, `ddd`, `dd` and `zzz` print the names of the engine (`Intl`) in the language of the instance, or else
the global one. (For one the engine does not have, see the [Configuration Guide](CONFIGURATION-GUIDE.md#language).) Months
are always those of the Gregorian calendar. AM and PM, ordinals and `z` are the same in every
language.

In some languages a name depends on its place:

- **The full name of a month has another form in a date** in languages like Russian, Polish, Czech, Finnish, Greek or
  Lithuanian: `январь 2024`, but `15 января 2024`. `MMMM` has it directly behind a day (`D MMMM`, whatever text is between
  them). In front of a day (`MMMM D`) it has it in the languages that write their own dates in this order
  (`2024 m. sausio 15 d.` in Lithuanian) and in Greek. Everywhere else it is the name as it stands alone: `Ιανουάριος 2024`.
- **The full name of a weekday has small letters next to other tokens** in Latvian, Mongolian, Ossetian and Turkmen: `Pirmdiena` alone,
  but `pirmdiena, 1. janvāris 2024`. Where `Intl` has another word in a date, as in Yoruba, `dddd` still is the name as it stands alone.
- **The short name of a month has another form in a date** as well, in German, Norwegian, Russian, Bengali, in the English of Australia and others:
  `Mär 2024` and `Okt 2024` in German, but `3. März 2024` and `3. Okt. 2024`. `MMM` has it in the same places as `MMMM`, and it is what `Intl`
  writes there (`{ day: 'numeric', month: 'short' }`). Where that is only a number, as in Czech, `MMM` is the name as it stands alone: `3 bře 2024`.
- **An abbreviation never has two periods**. Some have one of their own, others do not (`Okt.` and `Mai` in German, `oct.` and `mars` in French). When
  the template has a period directly behind `MMM`, `ddd` or `dd`, that is the only one: `D. MMM. YYYY` is `3. Okt. 2024`, and not `3. Okt.. 2024` as
  in Moment.js. But then every month has it (`3. Mai. 2024`): leave it out for the right form of each.
- **A preposition is part of the template**: `D [de] MMMM` for `15 de gener` in Catalan.
- **`dd`** is the first two letters of the short name (`ddd`). Where two days would be the same, a letter would be cut
  apart, or nobody would write the day that way, it is the shortest name [CLDR](https://cldr.unicode.org) has: `Pt` for
  Monday in Turkish, `T2` in Vietnamese, `seg.` in Portuguese. (`Pz` was Monday in Turkish up to 5.2.0, and is Sunday to many: strict parsing takes
  it for both.)
- **`MMM` in Bulgarian and Lithuanian** is the abbreviation of CLDR (`авг`, `rugp.`): `Intl` only has the number of the month.

```javascript
const date = new kk_date('2024-08-23');
date.config({ locale: 'tr' }).format('dddd, DD MMMM YYYY'); // 'Cuma, 23 Ağustos 2024'
date.config({ locale: 'fr' }).format('dddd, DD MMMM YYYY'); // 'vendredi, 23 août 2024'
date.config({ locale: 'el' }).format('MMMM YYYY');          // 'Αύγουστος 2024'
date.config({ locale: 'el' }).format('D MMMM YYYY');        // '23 Αυγούστου 2024'
date.config({ locale: 'lt' }).format('YYYY [m.] MMMM D [d.]'); // '2024 m. rugpjūčio 23 d.'
date.config({ locale: 'lv' }).format('dddd');               // 'Piektdiena'
date.config({ locale: 'lv' }).format('dddd, D. MMMM');      // 'piektdiena, 23. augusts'
date.config({ locale: 'de' }).format('dd, DD. MMM YYYY');   // 'Fr, 23. Aug. 2024'
```

For the order and the punctuation a language uses, take
[`toLocaleDateString()`](API-REFERENCE.md#tolocaledatestringlocales-options).

### Reading Dates in Other Languages

Names are read in every language the engine knows (about 250 in Node.js), whatever language is set: as `format()` prints
them, in the form they have in a date (`15 января 2024`, `15 בינואר 2024`), in capitals, and with accents that are
characters of their own (Unicode NFD, as in the names of files in macOS). A text without a format, one with a format and
[`isValid()`](API-REFERENCE.md#validation) take the same spellings:

- **An abbreviation with and without its period**: `15 janv. 2024`, `15 janv 2024`. In strict mode only an abbreviation can have one:
  `15 janvier. 2024` is not valid for `DD MMMM YYYY`.
- **Letters a keyboard has another character for**: the apostrophe of a word (`п'ятниця`, `п’ятниця`), the geresh of Hebrew (`אוג'`, or
  left out), the comma or the cedilla in Romanian (`marți`, `marţi`), yeh, kaf and heh of Arabic and Persian, alef with or without hamza
  (`أغسطس`, `اغسطس`), and U+200C, which can be missing (in the weekdays of Persian it can also be a space: `سه شنبه`). An accent that is
  missing makes another letter: `Agustos` is no month in Turkish.
- **The names a language has in other regions**, when it is the global one: `Jänner` in German, `تموز` and `غشت` in Arabic, `juill.` in French.
  The same for names Moment.js and Day.js write and `Intl` does not, such as `Cts` in Turkish, and for the German `Mrz` of Windows and Excel.

A word that is a month in one language and another month in a second one is read in the global language, if it is one of them. If not, the more
common languages come first; between two rare ones kk-date does not guess, and the text is invalid. `listopad`, `listopada`, `lis`, `lip`
and `srp` are different months in Croatian and in Polish or Czech: with a weekday, the month is that of its language, or the one in which the
date is on this day.

In the about 170 rarer languages (Hebrew, Irish, Galician and Kazakh are among them), many short names are everyday words elsewhere: `PM` is July in
Nheengatu. Their names of up to three letters from A to Z are therefore only read when the language is the global one. So are most dates without a
year, unless the format is given. The names of a more common language are read as `Intl` prints them: `'16 out. 2024'` is October in Portuguese.
Without the period, `'16 out 2024'` is only read when this is the global language, or with the format `DD MMM YYYY`.

Nine names of months are also a word of English: `here`, `led`, `lip`, `mat`, `me`, `met`, `now`, `pro` and `set`. Without a year, they are only read
when their language is the global one, or next to the whole name of a weekday in it: `'5 set 2024'` is 5 September (Italian), and `'5 set'`, `'5 now'`
and `'5. LED'` are no date.

```javascript
new kk_date('15 KASIM 2024').format('YYYY-MM-DD');    // '2024-11-15'
new kk_date('15 listopad 2024').format('YYYY-MM-DD'); // '2024-11-15' (Polish)
new kk_date('ponedjeljak, 21 listopada 2024').format('YYYY-MM-DD'); // '2024-10-21' (the weekday is Croatian)
new kk_date('15 avr 2024', 'DD MMM YYYY').format('YYYY-MM-DD'); // '2024-04-15' (French)
new kk_date('segunda-feira', 'dddd').format('dddd');  // 'Monday' (Portuguese)
kk_date.config({ locale: 'hr' });
new kk_date('15 listopad 2024').format('YYYY-MM-DD'); // '2024-10-15' (Croatian)
kk_date.config({ locale: 'de' });
new kk_date('15 Jänner 2024').format('YYYY-MM-DD');   // '2024-01-15' (Austrian)
new kk_date('17. Mrz 2026').format('YYYY-MM-DD');     // '2026-03-17'
```

Dates are read in the order and with the words of a language: of the more common ones whatever language is set, of the rarer ones best when
it is the global one. They come from the engine, too, so there is no list of them:

- **What `Intl.DateTimeFormat` prints** with the name of the month (`dateStyle` `'full'`, `'long'` and `'medium'`, or the
  same as parts), with and without weekday and year: `'23 de agosto de 2024'`, `'1 января 2026 г.'`, `'1. März'`,
  `'2026. január 1., csütörtök'`, `'2026년 1월 1일 목요일'`, also in the digits of the language (`'٢٣ أغسطس ٢٠٢٤'`) and with
  spaces around the characters (`'2024 年 8 月 23 日'`).
- **A time next to it** as `Intl` prints it (`'fredag den 1. maj 2026 kl. 14.30'`), or as behind any other date (`14:30`,
  `2:30 PM`, `GMT`, `+03:00`). Behind the time of `Intl` can be `UTC`, `GMT+3` or `EDT`, also as French, Croatian and Finnish write an
  offset (`'August 23, 2024 at 10:30:00 PM UTC'`, `UTC−5`, `GMT +3`, `UTC+5.30`).
- **A time with periods behind a date in numbers**, as `Intl` prints it in Danish and Finnish: `'23.8.2024, 14.05.07'` when a language that writes a
  time so is the global one. In every language when something next to it says that it is a time: `'23.8.2024 klo 14.05'`, `'23.08.2024 saat 14.05'`,
  `'23.08.2024 um 14.05 Uhr'`, `'23.8.2024 2.05 pm'`, `'23.8.2024 14.05 GMT+3'`. In front of `Uhr` also behind the name of a month:
  `'23. August 2024 um 14.05 Uhr'`.
- **The word for "at" in front of a time**, and one for the hour behind it: `'15 Ocak saat 14:30'`, `'23.08.2024 um 10:30 Uhr'`,
  `'23-08-2024 om 10:30'`, `'5 May 2024 at 10:30 pm'`.
- **What `format()` prints** with the day and the name of the month in any order: `'Ağustos 23, 2024'`,
  `'mardi, mai 14, 2024'`, `'23-août-2024'`, `'23 Ağustos, 2024'`. Ordinals are read as `Do` writes them
  (`'August 23rd, 2024'`), and as `1er` and `1º`.
- **A weekday in front of a date in numbers**, as `format()` prints it, also with a number of its own in the global language:
  `'Cuma 23.08.2024'`, `'mar. 2024-08-20'`, `'Thứ 6, 2024-08-23'` and `'T6 23.08.2024'` (Vietnamese), `'۲ش 19.08.2024'` (Persian).
- **Hyphens, slashes or nothing between day, month and year**, as they are read with an English month: `'2024-Ağu-23'`, `'März-2026'`,
  `'2024/août/23'`, `'23Ağu2024'`, and `'17-Dez-26'` when the global language is German. In all languages there can also be a time in front
  (`'14:30, 23 Ağustos 2024'`) and a remark in parentheses behind the date (`'23 de agosto de 2024 (viernes)'`).

The years are always those of the Gregorian calendar, after Christ. A date with the name of another one or before Christ is invalid
(`'Hicri 01.09.1447'` and `'MÖ 23.08.1200'` when the global language is Turkish). `Intl` prints others in some languages:
`new Date().toLocaleDateString('th')` is `'5/2/2567'` in 2024, and would be the year 2567. For a text kk-date can read, ask it for
`{ calendar: 'gregory', dateStyle: 'long' }`: with the calendar alone, `'5/2/2024'` is 5 February in Thai, and 2 May for kk-date.

Dates in numbers alone are not read in the order of a language, with one exception. With periods the day comes first (`'13.01.24'`), but two digits
in front are the year where the short date of `Intl` begins with them, as it does in Korean: `'24. 1. 13.'` and `'24.01.13'` are 13 January 2024 when
this is the global language, and 24 January 2013 in every other. With slashes the month comes first everywhere: `'06/01/2024'` is 1 June, also where
`Intl` writes it for 6 January, as in British English, French, Brazilian Portuguese and Friulian. Give the format, `DD/MM/YYYY`. Only when something
next to such a date says that it is not American, as in `'05/08/2024 saat 14:30'`, it is
[invalid](API-REFERENCE.md#dates-that-do-not-exist-texts-that-are-no-dates) instead of 8 May.

A date in the words of a language is for people. The words come from the engine and change with its version, and some mean another month in a second
language. What a program reads again should be ISO 8601 with an offset, as `toISOString()` and `format()` without a template write it.

This is not read without a format. With one, most of it is: see the last lines of the examples.

- hours that `Intl` writes with other signs than `:` and `.`, as in Canadian French (`'23 février 2051 à 20 h 41'`);
- a time with periods behind a date in numbers, when nothing says that it is one: `'23.8.2024 17.25'` can have a price, `'23.8.2024, 14.05.07'` a
  second date, and so can `'23.08.24, 14.05.07'` also in Danish. Behind a date with slashes it never is one: `'23/8/2024, 14.05.07'` in Indonesian;
- a timezone behind the time in the letters of a language (`Гринуич+3`, `غرينتش+3`), or with other words or signs around it, as in Persian,
  Bengali, Thai, Vietnamese and Basque;
- a text with any other word or sign, also in front of the date (`'le 23 août 2024'`, `'Freitag, den 1. März 2024'`);
- a year outside 1700-2199 in one of these spellings, and one with two digits, except in a date like `'17-Dez-26'` or `'17 Dez 26'`. In front of the
  name they are the day. So what `Intl` prints in Hungarian with `{ year: '2-digit' }` needs its format: `YY. MMMM D.` for `'99. január 23.'`;
- a month in front of the day without a year, when the language does not write it that way and is not the global one:
  `'here 12'` has the Breton word for October;
- a day and a month with a hyphen (`'17-Ocak'`), unless its language is the global one;
- a month in front of two digits with a hyphen or a slash, or nothing between them: `'août-24'` and `'Kasım/23'` are August 2024 and November 2023
  for Excel, and would be the 24th and the 23rd. (`'Aug-24'` is 24 August, as for `Date`);
- two months: `'Kasım-Aralık 2024'`, `'Ara-Oca 2024'`, `'7-8月 2024'`, `'tháng 7-8/2024'`;
- an abbreviation of up to three letters from A to Z in another order than that of its language (`'out. 5, 2024'` in Portuguese) or between
  hyphens and slashes, unless it is the global one: `'SET-2024'` and `'2024-KAS-05'` can be the number of an order;
- a month that is another one in a second language, when the order and the signs do not tell which is meant;
- some of what `Intl` prints in a few rare languages: times in Dzongkha, those with seconds in Upper Sorbian and Bodo, weekdays behind numbers in
  Sanskrit.

```javascript
new kk_date('viernes, 23 de agosto de 2024').format('YYYY-MM-DD'); // '2024-08-23'
new kk_date('23 août 2024 à 14:30').format('YYYY-MM-DD HH:mm');    // '2024-08-23 14:30'
new kk_date('15. listopada 2026.').format('YYYY-MM-DD');           // '2026-10-15' (the periods are Croatian, not Polish)
new kk_date('9 de Julio 1200');                                    // throws 'Invalid Date' (an address)
new kk_date('Nisan 12');                                           // throws 'Invalid Date'
new kk_date('10:30, 17 März 2026').format('YYYY-MM-DD HH:mm');     // '2026-03-17 10:30'
new kk_date('2026-KAS-17');                                        // throws 'Invalid Date'
kk_date.config({ locale: 'tr' });
new kk_date('Nisan 12').format('MM-DD');                           // '04-12'
new kk_date('2026-KAS-17').format('YYYY-MM-DD');                   // '2026-11-17'
new kk_date('17.11.2026 Salı').format('YYYY-MM-DD');               // '2026-11-17'

kk_date.config({ locale: 'en' }); // with a format, in any global language
new kk_date('Nisan 12', 'MMMM D').format('MM-DD');                          // '04-12'
new kk_date('août-24', 'MMMM-YY').format('YYYY-MM-DD');                     // '2024-08-01'
new kk_date('le 23 août 2024', '[le] D MMMM YYYY').format('YYYY-MM-DD');    // '2024-08-23'
new kk_date('23.8.2024 17.25', 'D.M.YYYY HH.mm').format('HH:mm');           // '17:25'
```

## Upgrading from Version 4

Version 4 had a fixed list of templates. Version 5 prints them all as before, and takes any combination of tokens.

`format_c(separator, ...templates)` is gone. Write one template, with the separator in brackets if it contains
letters:

```javascript
const date = new kk_date('2024-08-23 10:30:45');
// was: date.format_c(' ', 'DD', 'MMMM', 'YYYY')
date.format('DD MMMM YYYY');              // '23 August 2024'
// was: date.format_c(' at ', 'YYYY-MM-DD', 'HH:mm')
date.format('YYYY-MM-DD[ at ]HH:mm');     // '2024-08-23 at 10:30'
```
