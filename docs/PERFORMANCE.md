# Performance Guide

- [Benchmarks](#benchmarks)
- [How It Works](#how-it-works)
- [The First Call](#the-first-call)
- [The Optional Cache of Texts](#the-optional-cache-of-texts)
- [Recommendations](#recommendations)

## Benchmarks

The numbers are from Node.js 26. They depend on the machine; the relation between the libraries is more stable than the
times. To measure yourself:

```bash
npm run benchmark        # single operations
npm run benchmark:days   # 1000 consecutive days
```

(They make the package that npm gets, and measure it, not the source.)

Unless a test says otherwise, no date is formatted again while kk-date still has its text, so that no library is measured
on repeating answers. The offsets of a timezone are another matter: kk-date keeps them, and except for the 1000 consecutive
days and the [new days](#new-days), the tests go over the same days several times. That is what an application does that shows
dates of the same months all the time. A library is only compared where its results are those of Moment.js.

<!-- BENCH:perf-metrics -->
- **Single operations**: Moment.js takes 12.4x, Day.js 6.7x, and Luxon 15.6x as long (geometric mean of 29 tests)
<!-- /BENCH:perf-metrics -->

### 1000 Consecutive Days, 100 Operations a Day

<!-- BENCH:perf-seq -->
| Operation | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-----------|---------|-----------|--------|-------|-----------------------|
| **Date Creation & Formatting** | **97ms** | 1079ms | 641ms | 765ms | **6.6x faster** than Day.js |
| **Time Operations** | **94ms** | 1097ms | 440ms | 2115ms | **4.7x faster** than Day.js |
| **Timezone Conversions** | **222ms** | 2282ms | 22026ms | 4210ms | **10.3x faster** than Moment.js |
| **Complex Operations** | **144ms** | 2331ms | 999ms | 2498ms | **6.9x faster** than Day.js |
| **Overall** | 0.56s | 6.79s | 24.11s | 9.59s | **12.2x faster** than Moment.js |
<!-- /BENCH:perf-seq -->

### Single Operations

Microseconds per operation, over 20,000 days; `–`: the library has no such function or gives another result.

<!-- BENCH:perf-tests -->
| Group | Test | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-------|------|---------|-----------|--------|-------|-----------------------|
| Parsing | `YYYY-MM-DD (ISO)` | 0.25 | 4.24 | 0.51 | 2.52 | **2.1x faster** than Day.js |
| Parsing | `YYYY-MM-DDTHH:mm:ss.SSSZ (ISO, UTC)` | 0.31 | 9.62 | 0.38 | 3.13 | **1.2x faster** than Day.js |
| Parsing | `YYYY-MM-DD HH:mm:ss` | 0.46 | 7.16 | 2.95 | 11.8 | **6.4x faster** than Day.js |
| Parsing | `DD.MM.YYYY` | 0.30 | 4.08 | 1.77 | 7.10 | **5.9x faster** than Day.js |
| Parsing | `DD.MM.YYYY HH:mm:ss` | 0.45 | 7.16 | 2.92 | 11.1 | **6.5x faster** than Day.js |
| Parsing | `DD-MM-YYYY` | 0.32 | 4.07 | 1.76 | 6.82 | **5.5x faster** than Day.js |
| Parsing | `YYYY.MM.DD HH:mm` | 0.41 | 6.17 | 2.53 | 9.82 | **6.2x faster** than Day.js |
| Parsing | `YYYYMMDD` | 0.28 | 2.28 | 1.62 | 5.09 | **5.7x faster** than Day.js |
| Parsing | `YYYY-MM` | 0.28 | 4.21 | 1.50 | 5.74 | **5.5x faster** than Day.js |
| Parsing | `HH:mm:ss` | 0.32 | 4.95 | 1.84 | 6.70 | **5.7x faster** than Day.js |
| Parsing | `D MMMM YYYY` | 1.00 | 20.6 | 1.85 | 10.5 | **1.9x faster** than Day.js |
| Parsing | `DD MMM YYYY` | 0.94 | 20.7 | 2.03 | 10.2 | **2.2x faster** than Day.js |
| Parsing | `dddd, DD MMMM YYYY` | 1.10 | 37.0 | – | 16.9 | **15.3x faster** than Luxon |
| Parsing | `MMMM YYYY` | 0.92 | 20.4 | 1.53 | 9.00 | **1.7x faster** than Day.js |
| Creating | `from a Date` | 0.09 | 0.60 | 0.13 | 0.51 | **1.4x faster** than Day.js |
| Creating | `from milliseconds` | 0.10 | 0.64 | 0.14 | 0.43 | **1.3x faster** than Day.js |
| Formatting | `YYYY-MM-DD` | 0.25 | 1.60 | 1.95 | 1.76 | **6.3x faster** than Moment.js |
| Formatting | `DD.MM.YYYY HH:mm:ss` | 0.29 | 2.12 | 2.47 | 2.46 | **7.3x faster** than Moment.js |
| Formatting | `dddd, DD MMMM YYYY` | 0.31 | 1.80 | 2.11 | 2.62 | **5.7x faster** than Moment.js |
| Comparing | `isBefore` | 0.25 | 1.52 | 1.15 | 1.09 | **4.4x faster** than Luxon |
| Comparing | `difference in days` | 0.26 | 3.02 | 0.93 | 13.6 | **3.6x faster** than Day.js |
| Comparing | `difference in months` | 0.52 | 6.88 | 9.58 | 8.67 | **13.1x faster** than Moment.js |
| Calculating | `add 5 days` | 0.18 | 1.62 | 1.44 | 3.57 | **7.8x faster** than Day.js |
| Calculating | `add 2 months` | 0.28 | 1.76 | 3.74 | 3.60 | **6.2x faster** than Moment.js |
| Calculating | `start of the day` | 0.18 | 1.32 | 0.86 | 1.58 | **4.7x faster** than Day.js |
| Calculating | `end of the month` | 0.27 | 1.25 | 1.40 | 8.18 | **4.5x faster** than Moment.js |
| Validating | `YYYY-MM-DD (strict)` | 0.04 | 4.57 | 4.41 | 7.21 | **118.2x faster** than Day.js |
| Timezone conversion | `to one timezone, formatted` | 0.35 | 3.61 | 85.9 | 9.32 | **10.3x faster** than Moment.js |
| Timezone conversion | `to 8 timezones, formatted` | 2.74 | 23.9 | 701.2 | 69.0 | **8.7x faster** than Moment.js |
<!-- /BENCH:perf-tests -->

### New Days

Microseconds to format a date in a timezone, on days that nobody has asked for before. kk-date asks `Intl` for the offsets
of four days at a time: once for four dates on consecutive days, but once for each date when they are four days apart, and
twice when they are nine. Then `Intl` alone is faster.

<!-- BENCH:perf-new-days -->
| Days | kk-date | Moment.js | Day.js | Luxon | Date / Intl | Temporal |
|------|---------|-----------|--------|-------|-------------|----------|
| 1 day apart | **0.87** | 3.62 | 76.2 | 8.73 | 1.68 | 2.12 |
| 4 days apart | 2.43 | 3.64 | 69.7 | 8.76 | **1.70** | 2.15 |
| 9 days apart | 3.67 | 3.62 | 69.4 | 8.81 | **1.69** | 2.14 |
<!-- /BENCH:perf-new-days -->

### Date, Intl and Temporal

Microseconds per operation. `Date / Intl` is the shortest code with the same result, with one `Intl.DateTimeFormat` for
all dates; `–`: there is none.

<!-- BENCH:perf-platform -->
| Operation | kk-date | Date / Intl | Temporal |
|-----------|---------|-------------|----------|
| ISO text to milliseconds | 0.30 | **0.25** | 0.33 |
| milliseconds to ISO text | 0.64 | **0.58** | 1.16 |
| add 15 minutes | 0.17 | **0.07** | 0.95 |
| add 1 month in a timezone | **0.54** | – | 2.10 |
| format in a timezone, every 15 minutes | **0.37** | 1.66 | 2.12 |
| format in a timezone, 60,000 dates in 55 years | **0.39** | 1.68 | 2.11 |
| format in a timezone, 100 dates again and again | **0.13** | 1.64 | 2.14 |
<!-- /BENCH:perf-platform -->

## How It Works

- **Texts** are recognized by their length and separators and read character by character, without trying one format
  after the other.
- **Templates** are compiled once, so that combinations of your own are as fast as the predefined formats.
- **Formatting** calculates all fields from the instant and the offset with integers.
- **Offsets** come from `Intl`, which is slow. It is asked for the ends of blocks of four days. No two changes of an offset
  are that close in any timezone, so the offset in between is known, or there is one change to look for.
- **Names**, the texts of `fromNow()` and formatters are asked for once and kept. `toLocaleString()` needs one formatter for a language and a set
  of options, whatever the timezone is; only when the text names the timezone (`timeZoneName`, `timeStyle: 'full'` or `'long'`), and for `zzz`,
  there is one for each timezone and language. Up to 700 are kept. For the rest of a table that needs more, a text takes as long as with `Date`.

Everything that is kept has a limit, in number and in size, so the memory does not grow in processes that run for long: templates and texts
of more than 256 characters (for `isValid()` and the constructor, templates of more than 128) are calculated each time. A text of more than
100,000 characters (without the white space around it) is no date, nor is one of more than 128 with the name of a month in another language than
English (`23 Ağustos 2024 10:30` with a remark of 110 characters behind it). `isValid()` takes texts of up to 256 characters. So does the
constructor with a format.

One thing is up to you: `Intl` takes any text of the right form for a language (`de-x-1`, `de-x-2`), and V8 does not count the memory of its
formatters. A server that hands a language from its requests to `config({ locale })` or `toLocaleString()` should look it up in a list of its own
first. Timezones need no list: there are only as many as exist, however they are spelt.

## The First Call

Loading kk-date takes about 30 ms in Node.js, longer than Moment.js with its timezones (7 ms), Luxon (3 ms) and Day.js (2 ms). About 11 ms of it
are the first question of a program to `Intl.DateTimeFormat`, here for the timezone of the system; the others ask it later, if at all. Some answers
of `Intl` are needed only once, by the first call that depends on them:

| The first | takes about | and memory |
|-----------|-------------|------------|
| offset, or name of a month in English or the global language | a few ms | – |
| name of a month in another one of the 80 common languages | 0.1 s | 20 MB |
| word that is a name in none of them, in a text with a number (`Born: 23.08.2024`): 170 more languages are asked | 0.1 s more | 30 MB more |
| date with the words or in the order of a language (`23 de agosto de 2024`) | 5 to 20 ms more | – |
| remark behind a time that ends like the name of a timezone, but is not that of its own (`10:30 (lunch time)`) | 0.2 s, in a browser up to 1 s | 20 MB |

**Node.js prepares most of it on its own**: the offsets of the global timezone from a year ago to a year ahead, the names
of the global language, and those of the common languages. This starts a second after kk-date was loaded, so that it knows
the global settings, and goes in steps of about a millisecond with pauses of 30 times as long. After 7 to 10 seconds it is
done, and has taken 0.1 to 0.3 s of processor time and 10 to 15 MB of memory.

- While the process is busy it waits, and so it does in a function that sleeps between two requests (AWS Lambda).
- It does not keep a program running. One that ends within a second does not notice it at all.
- What it has not done yet, a call does itself. The results are the same.

**Nothing is prepared in** browsers, React Native, Cloudflare Workers, Deno and Bun: it could slow down the start of an
app, or use up the processor time a request may take. Neither is it in tests with fake timers, nor while Node.js builds a startup snapshot.

`prepare()` does this at a moment you choose, for the names of all 250 languages, in about 0.2 s and 50 MB in Node.js. (The words and orders
of dates are only prepared in English, the global language and the `locales` it is given: the first text in another one takes a few
milliseconds for each language that has its month. The names of timezones, for the last row of the table, are not prepared.) It also
takes other timezones and languages; each timezone adds half a millisecond and less than 0.1 MB:

```javascript
kk_date.prepare({ timezones: ['America/New_York'], locales: ['de'] }); // true
```

## The Optional Cache of Texts

`kk_date.caching({ status: true })` also remembers what texts stand for. **Use it only when the same texts come again and
again**, for example the same few dates in many rows. Looking up and storing a text that comes once costs more than
reading it:

<!-- BENCH:perf-cache -->
- Parsing the same texts again and again: **5.4x faster** with `caching()` (1.13 µs → 0.21 µs)
- Parsing texts that hardly ever repeat: **2.3x slower** with `caching()` (1.15 µs → 2.63 µs) — leave it off for them
- Converting and formatting the same dates again (always cached, no setting): 0.37 µs → 0.14 µs
<!-- /BENCH:perf-cache -->

```javascript
kk_date.caching({ status: true, defaultTtl: 3600 }); // time to live in seconds, by default 1300

for (let i = 0; i < 10; i++) {
	new kk_date('23 August 2024');
}
const { totalHits, totalMisses } = kk_date.caching_status();
totalHits / (totalHits + totalMisses); // 0.9
```

The share of hits tells whether it is worth it. Only results that could be used are hits: the same text read with another
`strict`, in another language, or on another day when it has no year (`'15 March'`), is a miss. A time alone and
`YYYY-MM-DD` are never stored when they have no format: reading them is faster.

**It stays small.** There are at most 10,000 entries (when it is full, the 2,000 go that were not used for the longest
time), and texts of more than 128 characters are not stored. That takes 3 to 4 MB of memory with ordinary texts, and
never more than about 8 MB. An entry is not used any longer than its time to live, and a timer removes what has expired
every 5 seconds. The timer does not keep a program running, and where timers are not allowed, as in Cloudflare Workers
outside of a request, the cache works without it.

## Recommendations

- **Give `kk_date` a timestamp or a `Date` when you have one.** They need no parsing.
- **Give the format of a text with the name of a month.** `'23 August 2024 10:30'` is read four times as fast with it, and
  `'23 de agosto de 2024'` more than 20 times. (A date in numbers takes 0.2 to 0.4 µs longer with its format. That is no reason to
  [leave it out](ADVANCED-USAGE.md#give-the-format).)
- **Do not parse a text twice**: `date.clone()` takes a fraction of the time.
- **When you measure, use different dates and call `format()`.** With one date again and again you measure the cache of
  formatted texts, and `tz()` alone only notes the timezone.
