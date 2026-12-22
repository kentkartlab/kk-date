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
- **Single operations**: Moment.js takes 11.8x, Day.js 6.2x, and Luxon 15.0x as long (geometric mean of 29 tests)
<!-- /BENCH:perf-metrics -->

### 1000 Consecutive Days, 100 Operations a Day

<!-- BENCH:perf-seq -->
| Operation | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-----------|---------|-----------|--------|-------|-----------------------|
| **Date Creation & Formatting** | **72ms** | 780ms | 495ms | 594ms | **6.8x faster** than Day.js |
| **Time Operations** | **106ms** | 793ms | 340ms | 1676ms | **3.2x faster** than Day.js |
| **Timezone Conversions** | **255ms** | 1733ms | 13332ms | 3265ms | **6.8x faster** than Moment.js |
| **Complex Operations** | **149ms** | 1610ms | 749ms | 1788ms | **5.0x faster** than Day.js |
| **Overall** | 0.58s | 4.92s | 14.92s | 7.32s | **8.4x faster** than Moment.js |
<!-- /BENCH:perf-seq -->

### Single Operations

Microseconds per operation, over 20,000 dates; `–`: the library has no such function or gives another result.

<!-- BENCH:perf-tests -->
| Group | Test | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-------|------|---------|-----------|--------|-------|-----------------------|
| Parsing | `YYYY-MM-DD (ISO)` | 0.15 | 3.44 | 0.38 | 2.02 | **2.4x faster** than Day.js |
| Parsing | `YYYY-MM-DDTHH:mm:ss.SSSZ (ISO, UTC)` | 0.21 | 7.58 | 0.28 | 2.54 | **1.3x faster** than Day.js |
| Parsing | `YYYY-MM-DD HH:mm:ss` | 0.27 | 5.47 | 2.24 | 8.47 | **8.3x faster** than Day.js |
| Parsing | `DD.MM.YYYY` | 0.17 | 3.15 | 1.37 | 5.21 | **8.3x faster** than Day.js |
| Parsing | `DD.MM.YYYY HH:mm:ss` | 0.27 | 5.41 | 2.30 | 8.15 | **8.5x faster** than Day.js |
| Parsing | `DD-MM-YYYY` | 0.17 | 3.18 | 1.40 | 5.05 | **8.4x faster** than Day.js |
| Parsing | `YYYY.MM.DD HH:mm` | 0.27 | 4.65 | 1.90 | 7.24 | **7.2x faster** than Day.js |
| Parsing | `YYYYMMDD` | 0.17 | 1.79 | 1.26 | 3.87 | **7.4x faster** than Day.js |
| Parsing | `YYYY-MM` | 0.17 | 3.31 | 1.20 | 4.10 | **7.1x faster** than Day.js |
| Parsing | `HH:mm:ss` | 0.20 | 3.86 | 1.43 | 5.04 | **7.2x faster** than Day.js |
| Parsing | `D MMMM YYYY` | 0.66 | 16.5 | 1.49 | 7.65 | **2.3x faster** than Day.js |
| Parsing | `DD MMM YYYY` | 0.63 | 15.9 | 1.71 | 7.41 | **2.7x faster** than Day.js |
| Parsing | `dddd, DD MMMM YYYY` | 0.78 | 29.2 | – | 11.9 | **15.3x faster** than Luxon |
| Parsing | `MMMM YYYY` | 0.62 | 15.8 | 1.22 | 6.52 | **2.0x faster** than Day.js |
| Creating | `from a Date` | 0.08 | 0.41 | 0.11 | 0.35 | **1.3x faster** than Day.js |
| Creating | `from milliseconds` | 0.08 | 0.44 | 0.11 | 0.32 | **1.4x faster** than Day.js |
| Formatting | `YYYY-MM-DD` | 0.17 | 1.19 | 1.47 | 1.38 | **7.0x faster** than Moment.js |
| Formatting | `DD.MM.YYYY HH:mm:ss` | 0.21 | 1.59 | 1.84 | 1.90 | **7.8x faster** than Moment.js |
| Formatting | `dddd, DD MMMM YYYY` | 0.22 | 1.34 | 1.61 | 2.15 | **6.2x faster** than Moment.js |
| Comparing | `isBefore` | 0.17 | 1.06 | 0.76 | 0.80 | **4.5x faster** than Day.js |
| Comparing | `difference in days` | 0.19 | 2.25 | 0.63 | 13.1 | **3.3x faster** than Day.js |
| Comparing | `difference in months` | 1.15 | 5.37 | 7.08 | 7.52 | **4.7x faster** than Moment.js |
| Calculating | `add 5 days` | 0.26 | 1.29 | 1.02 | 2.90 | **3.9x faster** than Day.js |
| Calculating | `add 2 months` | 0.43 | 1.38 | 2.66 | 2.94 | **3.2x faster** than Moment.js |
| Calculating | `start of the day` | 0.23 | 0.93 | 0.65 | 1.19 | **2.8x faster** than Day.js |
| Calculating | `end of the month` | 0.31 | 0.91 | 1.01 | 7.02 | **2.9x faster** than Moment.js |
| Validating | `YYYY-MM-DD (strict)` | 0.03 | 3.51 | 3.31 | 5.67 | **106.2x faster** than Day.js |
| Timezone conversion | `to one timezone, formatted` | 0.27 | 2.84 | 53.7 | 6.83 | **10.4x faster** than Moment.js |
| Timezone conversion | `to 8 timezones, formatted` | 6.03 | 18.2 | 432.6 | 51.2 | **3.0x faster** than Moment.js |
<!-- /BENCH:perf-tests -->

### Date, Intl and Temporal

Microseconds per operation. `Date / Intl` is the shortest code with the same result, with one `Intl.DateTimeFormat` for
all dates; `–`: there is none.

<!-- BENCH:perf-platform -->
| Operation | kk-date | Date / Intl | Temporal |
|-----------|---------|-------------|----------|
| ISO text to milliseconds | 0.20 | **0.18** | 0.26 |
| milliseconds to ISO text | 0.44 | **0.40** | 0.88 |
| add 15 minutes | 0.14 | **0.06** | 0.69 |
| add 1 month in a timezone | **0.56** | – | 1.69 |
| format in a timezone, every 15 minutes | **0.25** | 1.21 | 1.57 |
| format in a timezone, every date on another day | **0.27** | 1.21 | 1.58 |
| format in a timezone, 100 dates again and again | **0.10** | 1.17 | 1.56 |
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
- Parsing the same texts again and again: **5.0x faster** with `caching()` (0.76 µs → 0.15 µs)
- Parsing texts that hardly ever repeat: **2.5x slower** with `caching()` (0.80 µs → 2.00 µs) — leave it off for them
- Converting and formatting the same dates again (always cached, no setting): 0.27 µs → 0.10 µs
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
