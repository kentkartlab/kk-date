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
- **Single operations**: Moment.js takes 13.8x, Day.js 7.5x, and Luxon 17.9x as long (geometric mean of 29 tests)
- **Slower** in "Timezone conversion: new days, 9 days apart" (Moment.js)
<!-- /BENCH:perf-metrics -->

### 1000 Consecutive Days, 100 Operations a Day

<!-- BENCH:perf-seq -->
| Operation | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-----------|---------|-----------|--------|-------|-----------------------|
| **Date Creation & Formatting** | **48ms** | 554ms | 359ms | 417ms | **7.5x faster** than Day.js |
| **Time Operations** | **45ms** | 568ms | 241ms | 1188ms | **5.4x faster** than Day.js |
| **Timezone Conversions** | **221ms** | 1196ms | 8171ms | 2642ms | **5.4x faster** than Moment.js |
| **Complex Operations** | **80ms** | 1145ms | 533ms | 1324ms | **6.7x faster** than Day.js |
| **Overall** | 0.39s | 3.46s | 9.30s | 5.57s | **8.8x faster** than Moment.js |
<!-- /BENCH:perf-seq -->

### Single Operations

Microseconds per operation, over 20,000 days; `–`: the library has no such function or gives another result.

<!-- BENCH:perf-tests -->
| Group | Test | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-------|------|---------|-----------|--------|-------|-----------------------|
| Parsing | `YYYY-MM-DD (ISO)` | 0.09 | 2.36 | 0.26 | 1.43 | **2.8x faster** than Day.js |
| Parsing | `YYYY-MM-DDTHH:mm:ss.SSSZ (ISO, UTC)` | 0.12 | 5.12 | 0.18 | 1.80 | **1.5x faster** than Day.js |
| Parsing | `YYYY-MM-DD HH:mm:ss` | 0.17 | 3.84 | 1.58 | 6.42 | **9.4x faster** than Day.js |
| Parsing | `DD.MM.YYYY` | 0.12 | 2.38 | 0.97 | 3.75 | **8.2x faster** than Day.js |
| Parsing | `DD.MM.YYYY HH:mm:ss` | 0.20 | 3.89 | 1.56 | 6.10 | **7.9x faster** than Day.js |
| Parsing | `DD-MM-YYYY` | 0.11 | 2.26 | 0.98 | 3.79 | **9.3x faster** than Day.js |
| Parsing | `YYYY.MM.DD HH:mm` | 0.16 | 3.31 | 1.32 | 5.48 | **8.3x faster** than Day.js |
| Parsing | `YYYYMMDD` | 0.11 | 1.22 | 0.90 | 2.81 | **8.2x faster** than Day.js |
| Parsing | `YYYY-MM` | 0.10 | 2.26 | 0.88 | 3.00 | **8.6x faster** than Day.js |
| Parsing | `HH:mm:ss` | 0.14 | 2.70 | 0.99 | 3.70 | **7.2x faster** than Day.js |
| Parsing | `D MMMM YYYY` | 0.56 | 11.5 | 1.03 | 5.61 | **1.9x faster** than Day.js |
| Parsing | `DD MMM YYYY` | 0.52 | 11.8 | 1.14 | 5.39 | **2.2x faster** than Day.js |
| Parsing | `dddd, DD MMMM YYYY` | 0.64 | 20.5 | – | 8.54 | **13.3x faster** than Luxon |
| Parsing | `MMMM YYYY` | 0.53 | 11.5 | 0.90 | 4.67 | **1.7x faster** than Day.js |
| Creating | `from a Date` | 0.05 | 0.25 | 0.07 | 0.26 | **1.6x faster** than Day.js |
| Creating | `from milliseconds` | 0.05 | 0.28 | 0.07 | 0.24 | **1.4x faster** than Day.js |
| Formatting | `YYYY-MM-DD` | 0.11 | 0.82 | 1.11 | 1.04 | **7.3x faster** than Moment.js |
| Formatting | `DD.MM.YYYY HH:mm:ss` | 0.14 | 1.08 | 1.42 | 1.34 | **7.8x faster** than Moment.js |
| Formatting | `dddd, DD MMMM YYYY` | 0.14 | 0.96 | 1.20 | 1.51 | **6.7x faster** than Moment.js |
| Comparing | `isBefore` | 0.13 | 0.72 | 0.62 | 0.59 | **4.7x faster** than Luxon |
| Comparing | `difference in days` | 0.13 | 1.56 | 0.49 | 7.46 | **3.7x faster** than Day.js |
| Comparing | `difference in months` | 0.30 | 3.66 | 5.23 | 4.62 | **12.0x faster** than Moment.js |
| Calculating | `add 5 days` | 0.09 | 0.90 | 0.74 | 1.93 | **7.9x faster** than Day.js |
| Calculating | `add 2 months` | 0.16 | 0.93 | 2.00 | 1.94 | **5.9x faster** than Moment.js |
| Calculating | `start of the day` | 0.09 | 0.66 | 0.49 | 0.89 | **5.2x faster** than Day.js |
| Calculating | `end of the month` | 0.16 | 0.66 | 0.78 | 4.46 | **4.2x faster** than Moment.js |
| Validating | `YYYY-MM-DD (strict)` | 0.02 | 2.51 | 2.40 | 4.13 | **118.9x faster** than Day.js |
| Timezone conversion | `to one timezone, formatted` | 0.17 | 1.92 | 31.2 | 4.68 | **11.1x faster** than Moment.js |
| Timezone conversion | `to 8 timezones, formatted` | 1.54 | 12.9 | 249.4 | 35.6 | **8.4x faster** than Moment.js |
<!-- /BENCH:perf-tests -->

### New Days

Microseconds to format a date in a timezone, on days that nobody has asked for before. kk-date asks `Intl` for the offsets
of four days at a time: once for four dates on consecutive days, but once for each date when they are four days apart, and
twice when they are nine. Then `Intl` alone is faster.

<!-- BENCH:perf-new-days -->
| Days | kk-date | Moment.js | Day.js | Luxon | Date / Intl | Temporal |
|------|---------|-----------|--------|-------|-------------|----------|
| 1 day apart | **0.48** | 1.98 | 23.5 | 4.76 | 0.90 | 1.29 |
| 4 days apart | 1.70 | 2.02 | 23.6 | 4.70 | **0.91** | 1.29 |
| 9 days apart | 2.15 | 1.99 | 23.6 | 4.74 | **0.91** | 1.29 |
<!-- /BENCH:perf-new-days -->

### Date, Intl and Temporal

Microseconds per operation. `Date / Intl` is the shortest code with the same result, with one `Intl.DateTimeFormat` for
all dates; `–`: there is none.

<!-- BENCH:perf-platform -->
| Operation | kk-date | Date / Intl | Temporal |
|-----------|---------|-------------|----------|
| ISO text to milliseconds | **0.12** | 0.14 | 0.23 |
| milliseconds to ISO text | 0.33 | **0.30** | 0.66 |
| add 15 minutes | 0.09 | **0.04** | 0.61 |
| add 1 month in a timezone | **0.30** | – | 1.34 |
| format in a timezone, every 15 minutes | **0.19** | 0.89 | 1.27 |
| format in a timezone, 60,000 dates in 55 years | **0.19** | 0.90 | 1.26 |
| format in a timezone, 100 dates again and again | **0.06** | 0.89 | 1.26 |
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

Loading kk-date takes about 50 ms in Node.js, longer than Moment.js with its timezones (7 ms), Luxon (3 ms) and Day.js (2 ms). Some answers of
`Intl` are needed only once, by the first call that depends on them:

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
- Parsing the same texts again and again: **5.8x faster** with `caching()` (0.63 µs → 0.11 µs)
- Parsing texts that hardly ever repeat: **2.0x slower** with `caching()` (0.65 µs → 1.32 µs) — leave it off for them
- Converting and formatting the same dates again (always cached, no setting): 0.17 µs → 0.07 µs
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
