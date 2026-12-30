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
- A template needs at least one token: with `'---'` or `'[hello]'`, `format()` throws `'template is not right'` and
  `isValid()` `'Invalid template !'`.
- **`hh` and `h` add AM or PM at the end** when the template has no `A` or `a`. (moment and Day.js do not.)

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
| `dd` | Weekday, two letters, or more where the [language](#languages) needs them | `Fr` |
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
  Around New Year the year of the week can be another one than that of the date.
- **Years** before 1000 are filled up to four digits (`0050`), those before the year 0 have a sign (`-0090`).
- **Ordinals** are English in every language.
- **Names of timezones** come from the engine, which has none for many of them: `z` is `GMT+3` for Istanbul.
- `X` and `x` as the whole template give numbers.
- moment's `Y`, `YYYYYY`, its tokens for eras and its localized formats (`L`, `LT`, …) do not exist.

```javascript
new kk_date('2021-01-01').format('GGGG-[W]WW'); // '2020-W53'
new kk_date('2024-12-31').format('w gggg');     // '1 2025'
new kk_date('2024-08-23 00:15').format('k:mm'); // '24:15'
```

## Predefined Formats

`format()` and `isValid()` take every template. The second argument of the constructor has to be one of these:

| Kind | Formats |
|------|---------|
| Date | `YYYY-MM-DD` · `YYYY.MM.DD` · `YYYYMMDD` · `YYYY-DD-MM` · `DD.MM.YYYY` · `DD-MM-YYYY` · `DD/MM/YYYY` · `MM/DD/YYYY` |
| Date and time | `YYYY-MM-DD HH:mm:ss` · `YYYY-MM-DD HH:mm` · `YYYY-MM-DD HH` · `YYYY-MM-DDTHH:mm:ss` · `YYYY.MM.DD HH:mm:ss` · `YYYY.MM.DD HH:mm` · `YYYY.MM.DD HH` · `YYYYMMDDHHmmss` · `DD.MM.YYYY HH:mm:ss` · `DD.MM.YYYY HH:mm` · `DD-MM-YYYY HH:mm:ss` · `DD-MM-YYYY HH:mm` · `DD-MM-YYYY HH` · `DD MMM YYYY HH:mm` |
| Date with names | `DD MMMM YYYY` · `D MMMM YYYY` · `Do MMMM YYYY` · `DD MMM YYYY` · `Do MMM YYYY` · `YYYY MMMM DD` · `YYYY MMM DD` · `dddd, DD MMMM YYYY` · `DD MMMM YYYY dddd` · `DD MMMM dddd YYYY` · `DD MMMM dddd, YYYY` |
| Time | `HH:mm:ss.SSS` · `HH:mm:ss` · `HH:mm` · `mm:ss` · `hh:mm:ss.SSS` · `hh:mm:ss` · `hh:mm` |
| Part of a date | `YYYY-MM` · `MMMM YYYY` · `MMM YYYY` · `DD MMMM` · `DD MMM` · `DD MMMM dddd` · `YYYY` · `MMMM` · `MMM` · `MM` · `DD` · `dddd` · `ddd` · `HH` · `mm` · `ss` |

Texts with `hh` end with ` AM` or ` PM`. How missing parts are filled in, and that a time can be written shorter (`2:30 pm`), is
described in the [API Reference](API-REFERENCE.md#with-a-format). Without a format, more notations are read than these:
those of [ISO 8601 and other systems](API-REFERENCE.md#iso-8601-and-other-notations), names in another order, `9:30`.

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
- **An abbreviation is the same everywhere**: `15 Jan 2024` in German, where `Intl` writes `15. Jan. 2024`. `MMM` only has the form
  of a date when the short name is the full one (`май 2024`, but `15 мая 2024`).
- **A preposition is part of the template**: `D [de] MMMM` for `15 de gener` in Catalan.
- **`dd`** is the first two letters of the short name (`ddd`). Where two days would be the same, a letter would be cut
  apart, or nobody would write the day that way, it is the shortest name [CLDR](https://cldr.unicode.org) has: `Pt` for
  Monday in Turkish (`Pz` is Sunday to many), `T2` in Vietnamese, `seg.` in Portuguese.
- **`MMM` in Bulgarian and Lithuanian** is the abbreviation of CLDR (`авг`, `rugp.`): `Intl` only has the number of the month.

```javascript
const date = new kk_date('2024-08-23');
date.config({ locale: 'tr' }).format('dddd, DD MMMM YYYY'); // 'Cuma, 23 Ağustos 2024'
date.config({ locale: 'fr' }).format('dddd, DD MMMM YYYY'); // 'vendredi, 23 août 2024'
date.config({ locale: 'el' }).format('MMMM YYYY');          // 'Αύγουστος 2024'
date.config({ locale: 'el' }).format('D MMMM YYYY');        // '23 Αυγούστου 2024'
date.config({ locale: 'lt' }).format('YYYY [m.] MMMM D [d.]'); // '2024 m. rugpjūčio 23 d.'
date.config({ locale: 'de' }).format('dd, DD MMM YYYY');    // 'Fr, 23 Aug 2024'
```

For the order and the punctuation a language uses, take
[`toLocaleDateString()`](API-REFERENCE.md#tolocaledatestringlocales-options).

### Reading Dates in Other Languages

Names are read in every language the engine knows (about 250 in Node.js), whatever language is set: as `format()` prints
them, in the form they have in a date (`15 января 2024`, `15 בינואר 2024`), in capitals, and with accents that are
characters of their own (Unicode NFD, as in the names of files in macOS). A word that is a month in one language and
another month in a second one is read in the global language, if it is one of them. If not, the more common languages
come first; between two rare ones kk-date does not guess, and the text is invalid.

In the about 170 rarer languages many short names are everyday words elsewhere: `PM` is July in Nheengatu. Their names of up
to three Latin letters, and most dates without a year, are therefore only read when the language is the global one.

```javascript
new kk_date('15 KASIM 2024').format('YYYY-MM-DD');    // '2024-11-15'
new kk_date('15 listopad 2024').format('YYYY-MM-DD'); // '2024-11-15' (Polish)
new kk_date('segunda-feira', 'dddd').format('dddd');  // 'Monday' (Portuguese)
kk_date.config({ locale: 'hr' });
new kk_date('15 listopad 2024').format('YYYY-MM-DD'); // '2024-10-15' (Croatian)
kk_date.config({ locale: 'de-AT' });
new kk_date('15 Jänner 2024').format('YYYY-MM-DD');   // '2024-01-15' (only in Austria)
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
- **The word for "at" in front of a time**, and one for the hour behind it: `'15 Ocak saat 14:30'`, `'23.08.2024 um 10:30 Uhr'`,
  `'23-08-2024 om 10:30'`, `'5 May 2024 at 10:30 pm'`.
- **What `format()` prints** with the day and the name of the month in any order: `'Ağustos 23, 2024'`,
  `'mardi, mai 14, 2024'`, `'23-août-2024'`, `'23 Ağustos, 2024'`. Ordinals are read as `Do` writes them
  (`'August 23rd, 2024'`), and as `1er` and `1º`.

The years are always those of the Gregorian calendar. `Intl` prints others in some languages: `new Date().toLocaleDateString('th')` is
`'5/2/2567'` in 2024, and would be the year 2567. For a text kk-date can read, ask it for
`{ calendar: 'gregory', dateStyle: 'long' }`: with the calendar alone, `'5/2/2024'` is 5 February in Thai, and 2 May for kk-date.

What is not read:

- hours that `Intl` writes with other signs than `:` and `.`, as in Canadian French (`'23 février 2051 à 20 h 41'`), and the parts of the
  day of `zh-TW` (`'8月23日 上午1:30'`) in some hours;
- a timezone behind the time in the letters of a language (`Гринуич+3`, `غرينتش+3`), or with other words or signs around it, as in Persian,
  Bengali, Thai, Vietnamese and Basque;
- a text with any other word or sign, also in front of the date (`'le 23 août 2024'`, `'Freitag, den 1. März 2024'`);
- a year outside 1700-2199 or with two digits in one of these spellings;
- a month in front of the day without a year, when the language does not write it that way and is not the global one:
  `'here 12'` has the Breton word for October;
- an abbreviation of up to three Latin letters in another order than that of its language (`'out. 5, 2024'` in Portuguese),
  unless it is the global one;
- an abbreviation without its period: `'16 out 2024'`. Only longer ones, such as `'janv'`, are read, in the global language;
- a month that is another one in a second language, when the order and the signs do not tell which is meant.

```javascript
new kk_date('viernes, 23 de agosto de 2024').format('YYYY-MM-DD'); // '2024-08-23'
new kk_date('23 août 2024 à 14:30').format('YYYY-MM-DD HH:mm');    // '2024-08-23 14:30'
new kk_date('15. listopada 2026.').format('YYYY-MM-DD');           // '2026-10-15' (the periods are Croatian, not Polish)
new kk_date('9 de Julio 1200');                                    // throws 'Invalid Date' (an address)
new kk_date('Nisan 12');                                           // throws 'Invalid Date'
kk_date.config({ locale: 'tr' });
new kk_date('Nisan 12').format('MM-DD');                           // '04-12'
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
