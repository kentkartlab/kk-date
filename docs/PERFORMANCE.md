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

Unless a test says otherwise, no date is formatted again while kk-date still has its text, so that no library is measured
on repeating answers. The offsets of a timezone are another matter: kk-date keeps them, and except for the 1000 consecutive
days and the [new days](#new-days), the tests go over the same days several times. That is what an application does that shows
dates of the same months all the time. A library is only compared where its results are those of Moment.js.

<!-- BENCH:perf-metrics -->
- **Single operations**: Moment.js takes 13.7x, Day.js 7.4x, and Luxon 17.4x as long (geometric mean of 29 tests)
- **Slower** in "Timezone conversion: new days, 9 days apart" (Moment.js)
<!-- /BENCH:perf-metrics -->

### 1000 Consecutive Days, 100 Operations a Day

<!-- BENCH:perf-seq -->
| Operation | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-----------|---------|-----------|--------|-------|-----------------------|
| **Date Creation & Formatting** | **68ms** | 715ms | 464ms | 546ms | **6.8x faster** than Day.js |
| **Time Operations** | **60ms** | 732ms | 315ms | 1527ms | **5.2x faster** than Day.js |
| **Timezone Conversions** | **199ms** | 1683ms | 10155ms | 3219ms | **8.4x faster** than Moment.js |
| **Complex Operations** | **110ms** | 1465ms | 705ms | 1673ms | **6.4x faster** than Day.js |
| **Overall** | 0.44s | 4.60s | 11.64s | 6.96s | **10.5x faster** than Moment.js |
<!-- /BENCH:perf-seq -->

### Single Operations

Microseconds per operation, over 20,000 days; `–`: the library has no such function or gives another result.

<!-- BENCH:perf-tests -->
| Group | Test | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-------|------|---------|-----------|--------|-------|-----------------------|
| Parsing | `YYYY-MM-DD (ISO)` | 0.12 | 3.10 | 0.34 | 1.89 | **2.7x faster** than Day.js |
| Parsing | `YYYY-MM-DDTHH:mm:ss.SSSZ (ISO, UTC)` | 0.15 | 6.49 | 0.27 | 2.37 | **1.8x faster** than Day.js |
| Parsing | `YYYY-MM-DD HH:mm:ss` | 0.25 | 4.95 | 2.10 | 7.90 | **8.5x faster** than Day.js |
| Parsing | `DD.MM.YYYY` | 0.14 | 2.92 | 1.25 | 4.82 | **9.1x faster** than Day.js |
| Parsing | `DD.MM.YYYY HH:mm:ss` | 0.25 | 5.02 | 2.02 | 7.72 | **8.0x faster** than Day.js |
| Parsing | `DD-MM-YYYY` | 0.14 | 2.93 | 1.25 | 4.86 | **9.1x faster** than Day.js |
| Parsing | `YYYY.MM.DD HH:mm` | 0.32 | 4.32 | 1.73 | 6.89 | **5.4x faster** than Day.js |
| Parsing | `YYYYMMDD` | 0.14 | 1.61 | 1.15 | 3.57 | **8.0x faster** than Day.js |
| Parsing | `YYYY-MM` | 0.12 | 2.98 | 1.11 | 3.83 | **8.9x faster** than Day.js |
| Parsing | `HH:mm:ss` | 0.18 | 3.57 | 1.31 | 4.71 | **7.3x faster** than Day.js |
| Parsing | `D MMMM YYYY` | 0.66 | 15.1 | 1.32 | 7.24 | **2.0x faster** than Day.js |
| Parsing | `DD MMM YYYY` | 0.62 | 15.2 | 1.48 | 6.76 | **2.4x faster** than Day.js |
| Parsing | `dddd, DD MMMM YYYY` | 0.76 | 27.1 | – | 11.1 | **14.6x faster** than Luxon |
| Parsing | `MMMM YYYY` | 0.65 | 15.1 | 1.13 | 6.02 | **1.8x faster** than Day.js |
| Creating | `from a Date` | 0.06 | 0.35 | 0.10 | 0.32 | **1.6x faster** than Day.js |
| Creating | `from milliseconds` | 0.07 | 0.39 | 0.09 | 0.27 | **1.4x faster** than Day.js |
| Formatting | `YYYY-MM-DD` | 0.14 | 1.08 | 1.45 | 1.39 | **7.7x faster** than Moment.js |
| Formatting | `DD.MM.YYYY HH:mm:ss` | 0.18 | 1.36 | 1.80 | 1.82 | **7.4x faster** than Moment.js |
| Formatting | `dddd, DD MMMM YYYY` | 0.19 | 1.23 | 1.50 | 1.94 | **6.4x faster** than Moment.js |
| Comparing | `isBefore` | 0.16 | 0.94 | 0.75 | 0.71 | **4.4x faster** than Luxon |
| Comparing | `difference in days` | 0.18 | 2.02 | 0.60 | 9.53 | **3.4x faster** than Day.js |
| Comparing | `difference in months` | 0.39 | 4.77 | 6.80 | 5.96 | **12.2x faster** than Moment.js |
| Calculating | `add 5 days` | 0.12 | 1.12 | 0.97 | 2.45 | **8.0x faster** than Day.js |
| Calculating | `add 2 months` | 0.21 | 1.21 | 2.65 | 2.43 | **5.8x faster** than Moment.js |
| Calculating | `start of the day` | 0.13 | 0.85 | 0.65 | 1.12 | **5.2x faster** than Day.js |
| Calculating | `end of the month` | 0.20 | 0.82 | 1.03 | 5.61 | **4.1x faster** than Moment.js |
| Validating | `YYYY-MM-DD (strict)` | 0.03 | 3.15 | 3.01 | 5.08 | **107.0x faster** than Day.js |
| Timezone conversion | `to one timezone, formatted` | 0.24 | 2.44 | 42.5 | 6.09 | **10.4x faster** than Moment.js |
| Timezone conversion | `to 8 timezones, formatted` | 2.07 | 16.1 | 325.3 | 45.6 | **7.8x faster** than Moment.js |
<!-- /BENCH:perf-tests -->

### New Days

Microseconds to format a date in a timezone, on days that nobody has asked for before. kk-date asks `Intl` for the offsets
of four days at a time: once for four dates on consecutive days, but once for each date when they are four days apart, and
twice when they are nine. Then `Intl` alone is faster.

<!-- BENCH:perf-new-days -->
| Days | kk-date | Moment.js | Day.js | Luxon | Date / Intl | Temporal |
|------|---------|-----------|--------|-------|-------------|----------|
| 1 day apart | **0.69** | 2.47 | 30.9 | 6.08 | 1.18 | 1.63 |
| 4 days apart | 2.07 | 2.56 | 31.0 | 6.24 | **1.23** | 1.67 |
| 9 days apart | 3.21 | 2.54 | 31.2 | 6.16 | **1.23** | 1.69 |
<!-- /BENCH:perf-new-days -->

### Date, Intl and Temporal

Microseconds per operation. `Date / Intl` is the shortest code with the same result, with one `Intl.DateTimeFormat` for
all dates; `–`: there is none.

<!-- BENCH:perf-platform -->
| Operation | kk-date | Date / Intl | Temporal |
|-----------|---------|-------------|----------|
| ISO text to milliseconds | 0.18 | **0.18** | 0.31 |
| milliseconds to ISO text | 0.41 | **0.39** | 0.84 |
| add 15 minutes | 0.12 | **0.05** | 0.77 |
| add 1 month in a timezone | **0.37** | – | 1.72 |
| format in a timezone, every 15 minutes | **0.24** | 1.18 | 1.65 |
| format in a timezone, 60,000 dates in 55 years | **0.24** | 1.20 | 1.62 |
| format in a timezone, 100 dates again and again | **0.09** | 1.18 | 1.60 |
<!-- /BENCH:perf-platform -->

## How It Works

- **Texts** are recognized by their length and separators and read character by character, without trying one format
  after the other.
- **Templates** are compiled once, so that combinations of your own are as fast as the predefined formats.
- **Formatting** calculates all fields from the instant and the offset with integers.
- **Offsets** come from `Intl`, which is slow. It is asked for the ends of blocks of four days. No two changes of an offset
  are that close in any timezone, so the offset in between is known, or there is one change to look for.
- **Names**, the texts of `fromNow()` and formatters are asked for once and kept.

Everything that is kept has a limit, in number and in size, so the memory does not grow in processes that run for long: templates and texts
of more than 256 characters (in `isValid()` 128) are calculated each time. A text of more than 100,000 characters is no date.

## The First Call

Some answers of `Intl` are needed only once, by the first call that depends on them. In Node.js:

| The first | takes about | and memory |
|-----------|-------------|------------|
| offset, or name of a month in English or the global language | a few ms | – |
| name of a month in one of 80 other common languages | 0.1 s | 20 MB |
| word that is a name in none of them (170 more languages are asked) | 0.2 s | 20 MB |
| date with the words or in the order of a language (`23 de agosto de 2024`) | 5 to 20 ms more | – |

**Node.js prepares most of it on its own**: the offsets of the global timezone from a year ago to a year ahead, the names
of the global language, and those of the common languages. This starts a second after kk-date was loaded, so that it knows
the global settings, and goes in steps of about a millisecond with pauses of 30 times as long. After about 7 seconds it is
done, and has taken 0.1 to 0.2 s of processor time and 10 to 12 MB of memory.

- While the process is busy it waits, and so it does in a function that sleeps between two requests (AWS Lambda).
- It does not keep a program running. One that ends within a second does not notice it at all.
- What it has not done yet, a call does itself. The results are the same.

**Nothing is prepared in** browsers, React Native, Cloudflare Workers, Deno and Bun: it could slow down the start of an
app, or use up the processor time a request may take. Neither is it in tests with fake timers.

`prepare()` does this at a moment you choose, for the names of all 250 languages, in about 0.3 s and 40 MB in Node.js. (The words and orders
of dates are only prepared in English, the global language and the `locales` it is given: the first text in another one takes a few
milliseconds for each language that has its month.) It also
takes other timezones and languages; each timezone adds half a millisecond and 0.2 MB:

```javascript
kk_date.prepare({ timezones: ['America/New_York'], locales: ['de'] }); // true
```

## The Optional Cache of Texts

`kk_date.caching({ status: true })` also remembers what texts stand for. **Use it only when the same texts come again and
again**, for example the same few dates in many rows. Looking up and storing a text that comes once costs more than
reading it:

<!-- BENCH:perf-cache -->
- Parsing the same texts again and again: **5.1x faster** with `caching()` (0.75 µs → 0.15 µs)
- Parsing texts that hardly ever repeat: **2.4x slower** with `caching()` (0.79 µs → 1.86 µs) — leave it off for them
- Converting and formatting the same dates again (always cached, no setting): 0.24 µs → 0.09 µs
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
`strict`, in another language, or on another day when it has no year (`'15 March'`), is a miss. Times, and `YYYY-MM-DD`
without a format, are never stored: reading them is faster.

**It stays small.** There are at most 10,000 entries (when it is full, the 2,000 go that were not used for the longest
time), and texts of more than 128 characters are not stored. That takes about 3 MB of memory with ordinary texts, and
never more than about 6 MB. An entry is not used any longer than its time to live, and a timer removes what has expired
every 5 seconds. The timer does not keep a program running, and where timers are not allowed, as in Cloudflare Workers
outside of a request, the cache works without it.

## Recommendations

- **Give `kk_date` a timestamp or a `Date` when you have one.** They need no parsing.
- **Do not parse a text twice**: `date.clone()` takes a fraction of the time.
- **When you measure, use different dates and call `format()`.** With one date again and again you measure the cache of
  formatted texts, and `tz()` alone only notes the timezone.
