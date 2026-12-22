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
- **Single operations**: Moment.js takes 11.8x, Day.js 6.6x, and Luxon 15.2x as long (geometric mean of 29 tests)
<!-- /BENCH:perf-metrics -->

### 1000 Consecutive Days, 100 Operations a Day

<!-- BENCH:perf-seq -->
| Operation | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-----------|---------|-----------|--------|-------|-----------------------|
| **Date Creation & Formatting** | **50ms** | 601ms | 388ms | 441ms | **7.8x faster** than Day.js |
| **Time Operations** | **81ms** | 604ms | 252ms | 1247ms | **3.1x faster** than Day.js |
| **Timezone Conversions** | **188ms** | 1449ms | 8725ms | 2787ms | **7.7x faster** than Moment.js |
| **Complex Operations** | **101ms** | 1260ms | 584ms | 1397ms | **5.8x faster** than Day.js |
| **Overall** | 0.42s | 3.91s | 9.95s | 5.87s | **9.3x faster** than Moment.js |
<!-- /BENCH:perf-seq -->

### Single Operations

Microseconds per operation, over 20,000 dates; `–`: the library has no such function or gives another result.

<!-- BENCH:perf-tests -->
| Group | Test | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-------|------|---------|-----------|--------|-------|-----------------------|
| Parsing | `YYYY-MM-DD (ISO)` | 0.10 | 2.54 | 0.28 | 1.55 | **2.8x faster** than Day.js |
| Parsing | `YYYY-MM-DDTHH:mm:ss.SSSZ (ISO, UTC)` | 0.14 | 5.84 | 0.21 | 1.89 | **1.5x faster** than Day.js |
| Parsing | `YYYY-MM-DD HH:mm:ss` | 0.20 | 4.13 | 1.72 | 6.78 | **8.6x faster** than Day.js |
| Parsing | `DD.MM.YYYY` | 0.14 | 2.39 | 1.07 | 4.33 | **7.5x faster** than Day.js |
| Parsing | `DD.MM.YYYY HH:mm:ss` | 0.20 | 4.18 | 1.70 | 6.58 | **8.6x faster** than Day.js |
| Parsing | `DD-MM-YYYY` | 0.12 | 2.47 | 1.06 | 3.99 | **8.8x faster** than Day.js |
| Parsing | `YYYY.MM.DD HH:mm` | 0.21 | 3.55 | 1.51 | 5.82 | **7.0x faster** than Day.js |
| Parsing | `YYYYMMDD` | 0.12 | 1.32 | 0.98 | 2.98 | **8.4x faster** than Day.js |
| Parsing | `YYYY-MM` | 0.11 | 2.43 | 0.94 | 3.17 | **8.8x faster** than Day.js |
| Parsing | `HH:mm:ss` | 0.13 | 2.90 | 1.09 | 3.83 | **8.1x faster** than Day.js |
| Parsing | `D MMMM YYYY` | 0.54 | 12.0 | 1.12 | 6.02 | **2.1x faster** than Day.js |
| Parsing | `DD MMM YYYY` | 0.52 | 11.9 | 1.25 | 5.55 | **2.4x faster** than Day.js |
| Parsing | `dddd, DD MMMM YYYY` | 0.65 | 21.6 | – | 9.33 | **14.3x faster** than Luxon |
| Parsing | `MMMM YYYY` | 0.51 | 12.0 | 1.00 | 4.97 | **2.0x faster** than Day.js |
| Creating | `from a Date` | 0.06 | 0.32 | 0.08 | 0.25 | **1.4x faster** than Day.js |
| Creating | `from milliseconds` | 0.06 | 0.33 | 0.07 | 0.22 | **1.3x faster** than Day.js |
| Formatting | `YYYY-MM-DD` | 0.13 | 0.88 | 1.24 | 1.07 | **6.9x faster** than Moment.js |
| Formatting | `DD.MM.YYYY HH:mm:ss` | 0.15 | 1.13 | 1.50 | 1.42 | **7.5x faster** than Moment.js |
| Formatting | `dddd, DD MMMM YYYY` | 0.16 | 1.01 | 1.25 | 1.54 | **6.4x faster** than Moment.js |
| Comparing | `isBefore` | 0.14 | 0.80 | 1.12 | 0.59 | **4.3x faster** than Luxon |
| Comparing | `difference in days` | 0.16 | 1.70 | 0.54 | 9.73 | **3.4x faster** than Day.js |
| Comparing | `difference in months` | 0.92 | 3.92 | 5.82 | 5.30 | **4.3x faster** than Moment.js |
| Calculating | `add 5 days` | 0.20 | 0.93 | 0.81 | 2.07 | **4.1x faster** than Day.js |
| Calculating | `add 2 months` | 0.33 | 0.99 | 2.24 | 2.05 | **3.0x faster** than Moment.js |
| Calculating | `start of the day` | 0.17 | 0.69 | 0.52 | 0.93 | **3.1x faster** than Day.js |
| Calculating | `end of the month` | 0.24 | 0.67 | 0.84 | 4.76 | **2.8x faster** than Moment.js |
| Validating | `YYYY-MM-DD (strict)` | 0.02 | 2.66 | 2.55 | 4.20 | **119.4x faster** than Day.js |
| Timezone conversion | `to one timezone, formatted` | 0.18 | 2.00 | 32.8 | 5.64 | **10.9x faster** than Moment.js |
| Timezone conversion | `to 8 timezones, formatted` | 4.66 | 13.6 | 282.8 | 38.7 | **2.9x faster** than Moment.js |
<!-- /BENCH:perf-tests -->

### Date, Intl and Temporal

Microseconds per operation. `Date / Intl` is the shortest code with the same result, with one `Intl.DateTimeFormat` for
all dates; `–`: there is none.

<!-- BENCH:perf-platform -->
| Operation | kk-date | Date / Intl | Temporal |
|-----------|---------|-------------|----------|
| ISO text to milliseconds | 0.18 | **0.15** | 0.25 |
| milliseconds to ISO text | 0.34 | **0.31** | 0.72 |
| add 15 minutes | 0.11 | **0.04** | 0.64 |
| add 1 month in a timezone | **0.43** | – | 1.40 |
| format in a timezone, every 15 minutes | **0.19** | 0.96 | 1.34 |
| format in a timezone, every date on another day | **0.21** | 0.97 | 1.34 |
| format in a timezone, 100 dates again and again | **0.08** | 0.94 | 1.33 |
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
- Parsing the same texts again and again: **5.3x faster** with `caching()` (0.63 µs → 0.12 µs)
- Parsing texts that hardly ever repeat: **2.3x slower** with `caching()` (0.68 µs → 1.55 µs) — leave it off for them
- Converting and formatting the same dates again (always cached, no setting): 0.19 µs → 0.08 µs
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
