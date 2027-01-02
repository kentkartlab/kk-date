# Configuration Guide

- [Settings](#settings)
- [Global and Instance Settings](#global-and-instance-settings)
- [Timezone](#timezone)
- [Language](#language)
- [Week Start](#week-start)
- [Reading Texts](#reading-texts)

## Settings

| Setting | Values | Default | Global | Instance |
|---------|--------|---------|--------|----------|
| `timezone` | [name of a timezone](TIMEZONE-GUIDE.md#names-of-timezones) (`'Europe/Istanbul'`) | that of the system, also when it changes | ✓ | ✓ |
| `locale` | BCP 47 language tag (`'tr'`, `'pt-BR'`) | `'en'` | ✓ | ✓ |
| `weekStartDay` | `0` (Sunday) to `6` (Saturday) | `0` | ✓ | ✓ |
| `strict` | `true`, `false` | `false` | ✓ | |
| `disambiguation` | `'compatible'`, `'earlier'`, `'later'`, `'reject'` | `'compatible'` | ✓ | |

`strict` and `disambiguation` say how texts are read. For a single text they are also
[options of the constructor](API-REFERENCE.md#options).

## Global and Instance Settings

`kk_date.config()` changes the settings of the whole process, `config()` of an instance those of this instance. The
settings of an instance come first.

```javascript
kk_date.config({ timezone: 'UTC', locale: 'en', weekStartDay: 1 });

const date = new kk_date('2024-08-23 10:00');
date.format('dddd HH:mm');                                                      // 'Friday 10:00'
date.config({ timezone: 'America/New_York', locale: 'tr' }).format('dddd HH:mm'); // 'Cuma 06:00'
```

- Settings that are not given stay as they are.
- All of them are checked first: when one is invalid, the call throws and changes nothing. `undefined` and `null` count
  as not given; every other value has to be a valid one (`''`, `0` and `false` are no timezone).
- A setting that would be ignored throws, too: one in other letters (`timeZone` or `time_zone` without `timezone`), and `strict` or
  `disambiguation` for an instance. All other names have no effect, so an object can have more in it. That is so for one with a letter missing,
  too (`timezon`).
- A change of a global setting also applies to existing instances without a setting of their own.
- Set the global ones once, when the application starts; for the users of a server see
  [Advanced Usage](ADVANCED-USAGE.md#timezone-of-the-user-in-a-server). A library should not change them at all.

```javascript
kk_date.config({ locale: 'de', timezone: 'Mars/Olympus' }); // throws 'Invalid timezone: Mars/Olympus'
new kk_date('2024-08-23').format('MMMM');                   // 'August'
kk_date.config({ weekStartDay: 7 });                        // throws 'weekStartDay must be between 0 and 6'
kk_date.config({ weekStartDay: '1' });                      // throws 'weekStartDay must be an integer'
kk_date.config({ timeZone: 'Asia/Tokyo' });                 // throws 'Unknown option 'timeZone': did you mean 'timezone'?'
```

## Timezone

See the [Timezone Guide](TIMEZONE-GUIDE.md). `kk_date.setTimezone(timezone)` is short for `kk_date.config({ timezone })`,
and `date.tz(timezone)` for `date.config({ timezone })`.

## Language

The language of the names `format()` prints, of `fromNow()` and of the `toLocale…String()` methods (which are in that of the system
[until a global one is set](API-REFERENCE.md#tolocalestringlocales-options)). Every language the engine knows can be used.

```javascript
kk_date.config({ locale: 'es' });
new kk_date('2024-08-23').format('dddd, DD MMMM YYYY');              // 'viernes, 23 agosto 2024'
new kk_date('2024-08-23').config({ locale: 'de' }).format('dddd');   // 'Freitag'
```

A text that is no language tag throws. A language the engine does not have does not, so that an application also starts where
one is missing. An instance then uses the global language, as in moment, and instead of a global one English is used; the
language of the system never is. Often such a tag is a mistake: it takes the code of the language, not that of the country. Chrome
lists a few languages without having their names, such as `az`, `bs`, `kk`, `pa` and `uz`; they are missing, too.

```javascript
kk_date.config({ locale: 'de' });
new kk_date('2024-08-23').config({ locale: 'jp' }).format('dddd'); // 'Freitag' (Japanese is 'ja')
new kk_date('2024-08-23').config({ locale: 'ja' }).format('dddd'); // '金曜日'
kk_date.config({ locale: 'cz' });
new kk_date('2024-08-23').format('dddd');                          // 'Friday' (Czech is 'cs')
Intl.DateTimeFormat.supportedLocalesOf('cz').length > 0;           // false (whether the engine lists a language)
```

The Node.js of nodejs.org and of the official Docker images has about 250 languages, browsers have the more common ones. The
package `nodejs` of Alpine Linux only has English until `icu-data-full` is installed: without it, names in other languages are
neither printed nor read there. A language that a polyfill of `Intl` loads while the application runs is used from then on.

How dates are read in other languages is described in the
[Formatting Guide](FORMATTING-GUIDE.md#reading-dates-in-other-languages). The global language comes first there:
`'Nisan 12'` is only read when it is Turkish, and `'15 listopad 2024'` is in October in Croatian and in November in Polish.

## Week Start

The first day of the week for `startOf('weeks')`, `endOf('weeks')`, `isSame(…, 'weeks')`, `isBetween(…, 'weeks')` and the tokens `w`, `gg` and
`e`. The global one also decides which day a weekday alone is: `new kk_date('Sunday', 'dddd')` is in the current week. And `e`, `w` and `gg` in a
text count from it, in the constructor and in strict `isValid()`. Neither knows the setting of an instance: what `e` prints when the week of an
instance starts on another day is not valid there, or another date (`gggg-ww-e`). `E` and `W` do not depend on any of them.

```javascript
new kk_date('2024-08-23').startOf('weeks').format('dddd, DD MMMM');                           // 'Sunday, 18 August'
new kk_date('2024-08-23').config({ weekStartDay: 1 }).startOf('weeks').format('dddd, DD MMMM'); // 'Monday, 19 August'

new kk_date('2024-08-23').config({ weekStartDay: 1 }).format('YYYY-MM-DD e'); // '2024-08-23 4'
kk_date.isValid('2024-08-23 4', 'YYYY-MM-DD e', true);                        // false (globally it starts on Sunday)
new kk_date('2024-08-23 4', 'YYYY-MM-DD e');                                  // throws 'Invalid Date'
kk_date.config({ weekStartDay: 1 });
kk_date.isValid('2024-08-23 4', 'YYYY-MM-DD e', true);                        // true
```

## Reading Texts

```javascript
kk_date.config({ strict: true });
new kk_date('2026-02-30');       // throws 'Invalid Date'
new kk_date('2026-02-30', { strict: false }).format('YYYY-MM-DD'); // '2026-03-02'
```

The settings also apply to texts in `date.isBefore('…')` and the like.

- `strict`: see [Dates that do not exist](API-REFERENCE.md#dates-that-do-not-exist-texts-that-are-no-dates).
- `disambiguation`: see [Times that Occur Twice or Never](TIMEZONE-GUIDE.md#times-that-occur-twice-or-never).
