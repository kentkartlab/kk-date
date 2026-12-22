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
npm run benchmark    # single operations
npm run benchmark2   # 1000 consecutive days
```

Unless a test says otherwise, every operation has a date of its own, so that no library is measured on answers it has
cached. A library is only compared where its results are those of Moment.js.

<!-- BENCH:perf-metrics -->
- **Single operations**: Moment.js takes 11.8x, Day.js 6.3x, and Luxon 15.0x as long (geometric mean of 29 tests)
<!-- /BENCH:perf-metrics -->

### 1000 Consecutive Days, 100 Operations a Day

<!-- BENCH:perf-seq -->
| Operation | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-----------|---------|-----------|--------|-------|-----------------------|
| **Date Creation & Formatting** | **50ms** | 593ms | 385ms | 445ms | **7.7x faster** than Day.js |
| **Time Operations** | **82ms** | 623ms | 268ms | 1290ms | **3.3x faster** than Day.js |
| **Timezone Conversions** | **233ms** | 1324ms | 8473ms | 2589ms | **5.7x faster** than Moment.js |
| **Complex Operations** | **97ms** | 1261ms | 586ms | 1396ms | **6.0x faster** than Day.js |
| **Overall** | 0.46s | 3.80s | 9.71s | 5.72s | **8.2x faster** than Moment.js |
<!-- /BENCH:perf-seq -->

### Single Operations

Microseconds per operation, over 20,000 dates; `–`: the library has no such function or gives another result.

<!-- BENCH:perf-tests -->
| Group | Test | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-------|------|---------|-----------|--------|-------|-----------------------|
| Parsing | `YYYY-MM-DD (ISO)` | 0.10 | 2.50 | 0.25 | 1.53 | **2.6x faster** than Day.js |
| Parsing | `YYYY-MM-DDTHH:mm:ss.SSSZ (ISO, UTC)` | 0.14 | 5.49 | 0.21 | 1.95 | **1.5x faster** than Day.js |
| Parsing | `YYYY-MM-DD HH:mm:ss` | 0.20 | 4.17 | 1.86 | 6.76 | **9.5x faster** than Day.js |
| Parsing | `DD.MM.YYYY` | 0.14 | 2.42 | 1.09 | 4.01 | **7.9x faster** than Day.js |
| Parsing | `DD.MM.YYYY HH:mm:ss` | 0.19 | 4.21 | 1.69 | 6.49 | **9.1x faster** than Day.js |
| Parsing | `DD-MM-YYYY` | 0.12 | 2.41 | 1.06 | 4.01 | **8.9x faster** than Day.js |
| Parsing | `YYYY.MM.DD HH:mm` | 0.18 | 3.55 | 1.42 | 5.72 | **7.8x faster** than Day.js |
| Parsing | `YYYYMMDD` | 0.12 | 1.31 | 0.95 | 3.02 | **7.9x faster** than Day.js |
| Parsing | `YYYY-MM` | 0.11 | 2.42 | 0.93 | 3.14 | **8.5x faster** than Day.js |
| Parsing | `HH:mm:ss` | 0.14 | 3.42 | 1.08 | 3.87 | **7.7x faster** than Day.js |
| Parsing | `D MMMM YYYY` | 0.53 | 14.9 | 1.19 | 6.23 | **2.2x faster** than Day.js |
| Parsing | `DD MMM YYYY` | 0.54 | 12.5 | 1.29 | 5.69 | **2.4x faster** than Day.js |
| Parsing | `dddd, DD MMMM YYYY` | 0.66 | 22.7 | – | 9.17 | **14.0x faster** than Luxon |
| Parsing | `MMMM YYYY` | 0.51 | 12.1 | 0.95 | 5.00 | **1.9x faster** than Day.js |
| Creating | `from a Date` | 0.06 | 0.29 | 0.08 | 0.27 | **1.4x faster** than Day.js |
| Creating | `from milliseconds` | 0.05 | 0.32 | 0.07 | 0.22 | **1.3x faster** than Day.js |
| Formatting | `YYYY-MM-DD` | 0.12 | 0.87 | 1.16 | 1.04 | **7.2x faster** than Moment.js |
| Formatting | `DD.MM.YYYY HH:mm:ss` | 0.15 | 1.11 | 1.48 | 1.38 | **7.6x faster** than Moment.js |
| Formatting | `dddd, DD MMMM YYYY` | 0.15 | 1.01 | 1.24 | 1.55 | **6.7x faster** than Moment.js |
| Comparing | `isBefore` | 0.13 | 0.82 | 0.67 | 0.61 | **4.5x faster** than Luxon |
| Comparing | `difference in days` | 0.15 | 1.74 | 0.52 | 9.42 | **3.3x faster** than Day.js |
| Comparing | `difference in months` | 0.93 | 3.93 | 5.64 | 5.16 | **4.2x faster** than Moment.js |
| Calculating | `add 5 days` | 0.20 | 0.94 | 0.80 | 2.06 | **4.0x faster** than Day.js |
| Calculating | `add 2 months` | 0.34 | 0.99 | 2.16 | 2.03 | **2.9x faster** than Moment.js |
| Calculating | `start of the day` | 0.17 | 0.70 | 0.51 | 0.95 | **3.0x faster** than Day.js |
| Calculating | `end of the month` | 0.42 | 0.68 | 0.82 | 4.80 | **1.6x faster** than Moment.js |
| Validating | `YYYY-MM-DD (strict)` | 0.02 | 2.62 | 2.53 | 4.21 | **120.2x faster** than Day.js |
| Timezone conversion | `to one timezone, formatted` | 0.18 | 1.95 | 33.1 | 5.24 | **10.7x faster** than Moment.js |
| Timezone conversion | `to 8 timezones, formatted` | 4.45 | 13.8 | 268.7 | 38.5 | **3.1x faster** than Moment.js |
<!-- /BENCH:perf-tests -->

### Date, Intl and Temporal

Microseconds per operation. `Date / Intl` is the shortest code with the same result, with one `Intl.DateTimeFormat` for
all dates; `–`: there is none.

<!-- BENCH:perf-platform -->
| Operation | kk-date | Date / Intl | Temporal |
|-----------|---------|-------------|----------|
| ISO text to milliseconds | **0.13** | 0.14 | 0.26 |
| milliseconds to ISO text | 0.35 | **0.31** | 0.71 |
| add 15 minutes | 0.11 | **0.04** | 1.00 |
| add 1 month in a timezone | **0.42** | – | 1.41 |
| format in a timezone, every 15 minutes | **0.19** | 0.96 | 1.30 |
| format in a timezone, every date on another day | **0.19** | 0.96 | 1.30 |
| format in a timezone, 100 dates again and again | **0.07** | 0.94 | 1.29 |
<!-- /BENCH:perf-platform -->

## How It Works

- **Texts** are recognized by their length and separators and read character by character, without trying one format
  after the other.
- **Templates** are compiled once, so that combinations of your own are as fast as the predefined formats.
- **Formatting** calculates all fields from the instant and the offset with integers.
- **Offsets** come from `Intl`, which is slow. It is asked for the ends of blocks of four days. No two changes of an offset
  are that close in any timezone, so the offset in between is known, or there is one change to look for.
- **Names** and formatters are asked for once and kept.

Everything that is kept has a limit, so the memory does not grow in processes that run for long.

## The First Call

Some answers of `Intl` are needed only once: the names of months and weekdays in all languages, and the offsets of the
global timezone.

**In Node.js, kk-date gets them on its own**, in some tenths of a second after the application has started and in
steps of a few milliseconds, so that it knows the global settings and does not hold anything up. A call that needs something earlier
gets it itself.

**In browsers and React Native it does not**, because it would slow down the start of an app (it took one to three seconds
in React Native). There, the first text with a month that is not English takes longer than the later ones.

`prepare()` does it at a moment you choose, in about 170 ms in Node.js, and also for other timezones and languages:

```javascript
kk_date.prepare({ timezones: ['America/New_York'], locales: ['de'] }); // true
```

## The Optional Cache of Texts

`kk_date.caching({ status: true })` also remembers what texts stand for. **Use it only when the same texts come again and
again**, for example the same few dates in many rows. Looking up and storing a text that comes once costs more than
reading it:

<!-- BENCH:perf-cache -->
- Parsing the same texts again and again: **5.1x faster** with `caching()` (0.62 µs → 0.12 µs)
- Parsing texts that hardly ever repeat: **2.4x slower** with `caching()` (0.64 µs → 1.56 µs) — leave it off for them
- Converting and formatting the same dates again (always cached, no setting): 0.22 µs → 0.08 µs
<!-- /BENCH:perf-cache -->

```javascript
kk_date.caching({ status: true, defaultTtl: 3600 }); // time to live in seconds, by default 1300

for (let i = 0; i < 10; i++) {
	new kk_date('23 August 2024');
}
const { totalHits, totalMisses } = kk_date.caching_status();
totalHits / (totalHits + totalMisses); // 0.9
```

The share of hits tells whether it is worth it. Times, and `YYYY-MM-DD` without a format, are never
stored: reading them is faster.

## Recommendations

- **Give `kk_date` a timestamp or a `Date` when you have one.** They need no parsing.
- **Do not parse a text twice**: `date.clone()` takes a fraction of the time.
- **When you measure, use different dates and call `format()`.** With one date again and again you measure the cache of
  formatted texts, and `tz()` alone only notes the timezone.
