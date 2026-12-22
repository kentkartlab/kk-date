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
- **Single operations**: Moment.js takes 11.3x, Day.js 6.4x, and Luxon 15.8x as long (geometric mean of 29 tests)
<!-- /BENCH:perf-metrics -->

### 1000 Consecutive Days, 100 Operations a Day

<!-- BENCH:perf-seq -->
| Operation | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-----------|---------|-----------|--------|-------|-----------------------|
| **Date Creation & Formatting** | **126ms** | 1045ms | 705ms | 830ms | **5.6x faster** than Day.js |
| **Time Operations** | **156ms** | 1068ms | 497ms | 2177ms | **3.2x faster** than Day.js |
| **Timezone Conversions** | **253ms** | 2092ms | 17123ms | 4229ms | **8.3x faster** than Moment.js |
| **Complex Operations** | **187ms** | 2144ms | 1082ms | 2462ms | **5.8x faster** than Day.js |
| **Overall** | 0.72s | 6.35s | 19.41s | 9.70s | **8.8x faster** than Moment.js |
<!-- /BENCH:perf-seq -->

### Single Operations

Microseconds per operation, over 20,000 dates; `–`: the library has no such function or gives another result.

<!-- BENCH:perf-tests -->
| Group | Test | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-------|------|---------|-----------|--------|-------|-----------------------|
| Parsing | `YYYY-MM-DD (ISO)` | 0.22 | 4.38 | 0.48 | 2.72 | **2.2x faster** than Day.js |
| Parsing | `YYYY-MM-DDTHH:mm:ss.SSSZ (ISO, UTC)` | 0.28 | 9.46 | 0.37 | 3.35 | **1.3x faster** than Day.js |
| Parsing | `YYYY-MM-DD HH:mm:ss` | 0.36 | 7.33 | 3.15 | 12.5 | **8.8x faster** than Day.js |
| Parsing | `DD.MM.YYYY` | 0.25 | 4.00 | 1.87 | 8.30 | **7.4x faster** than Day.js |
| Parsing | `DD.MM.YYYY HH:mm:ss` | 0.36 | 6.92 | 3.06 | 13.1 | **8.5x faster** than Day.js |
| Parsing | `DD-MM-YYYY` | 0.26 | 4.03 | 1.90 | 7.10 | **7.4x faster** than Day.js |
| Parsing | `YYYY.MM.DD HH:mm` | 0.34 | 5.97 | 2.64 | 10.7 | **7.6x faster** than Day.js |
| Parsing | `YYYYMMDD` | 0.26 | 2.26 | 1.78 | 5.44 | **6.9x faster** than Day.js |
| Parsing | `YYYY-MM` | 0.25 | 4.26 | 1.58 | 5.74 | **6.4x faster** than Day.js |
| Parsing | `HH:mm:ss` | 0.27 | 4.88 | 1.93 | 7.28 | **7.2x faster** than Day.js |
| Parsing | `D MMMM YYYY` | 0.83 | 24.8 | 1.98 | 11.1 | **2.4x faster** than Day.js |
| Parsing | `DD MMM YYYY` | 0.78 | 20.8 | 2.15 | 10.6 | **2.8x faster** than Day.js |
| Parsing | `dddd, DD MMMM YYYY` | 1.03 | 39.2 | – | 17.6 | **17.0x faster** than Luxon |
| Parsing | `MMMM YYYY` | 0.81 | 20.4 | 1.62 | 9.30 | **2.0x faster** than Day.js |
| Creating | `from a Date` | 0.10 | 0.55 | 0.15 | 0.54 | **1.5x faster** than Day.js |
| Creating | `from milliseconds` | 0.10 | 0.65 | 0.15 | 0.48 | **1.5x faster** than Day.js |
| Formatting | `YYYY-MM-DD` | 0.24 | 1.41 | 2.13 | 1.93 | **5.8x faster** than Moment.js |
| Formatting | `DD.MM.YYYY HH:mm:ss` | 0.28 | 1.98 | 2.73 | 2.91 | **7.0x faster** than Moment.js |
| Formatting | `dddd, DD MMMM YYYY` | 0.30 | 1.68 | 2.32 | 2.96 | **5.6x faster** than Moment.js |
| Comparing | `isBefore` | 0.25 | 1.58 | 1.31 | 1.26 | **5.0x faster** than Luxon |
| Comparing | `difference in days` | 0.28 | 2.99 | 1.08 | 16.8 | **3.9x faster** than Day.js |
| Comparing | `difference in months` | 1.59 | 8.02 | 10.2 | 10.2 | **5.0x faster** than Moment.js |
| Calculating | `add 5 days` | 0.35 | 1.52 | 1.49 | 3.73 | **4.3x faster** than Day.js |
| Calculating | `add 2 months` | 0.59 | 1.68 | 3.98 | 3.78 | **2.9x faster** than Moment.js |
| Calculating | `start of the day` | 0.30 | 1.18 | 0.95 | 1.86 | **3.2x faster** than Day.js |
| Calculating | `end of the month` | 0.41 | 1.11 | 1.55 | 9.72 | **2.7x faster** than Moment.js |
| Validating | `YYYY-MM-DD (strict)` | 0.04 | 4.56 | 4.64 | 7.78 | **125.7x faster** than Moment.js |
| Timezone conversion | `to one timezone, formatted` | 0.36 | 3.61 | 63.1 | 10.2 | **10.1x faster** than Moment.js |
| Timezone conversion | `to 8 timezones, formatted` | 8.22 | 23.2 | 504.9 | 77.2 | **2.8x faster** than Moment.js |
<!-- /BENCH:perf-tests -->

### Date, Intl and Temporal

Microseconds per operation. `Date / Intl` is the shortest code with the same result, with one `Intl.DateTimeFormat` for
all dates; `–`: there is none.

<!-- BENCH:perf-platform -->
| Operation | kk-date | Date / Intl | Temporal |
|-----------|---------|-------------|----------|
| ISO text to milliseconds | 0.28 | **0.25** | 0.37 |
| milliseconds to ISO text | 0.61 | **0.57** | 1.18 |
| add 15 minutes | 0.20 | **0.07** | 1.16 |
| add 1 month in a timezone | **0.75** | – | 2.28 |
| format in a timezone, every 15 minutes | **0.35** | 1.70 | 2.15 |
| format in a timezone, every date on another day | **0.37** | 1.72 | 2.14 |
| format in a timezone, 100 dates again and again | **0.13** | 1.70 | 2.10 |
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
- Parsing the same texts again and again: **4.9x faster** with `caching()` (1.00 µs → 0.20 µs)
- Parsing texts that hardly ever repeat: **2.8x slower** with `caching()` (0.99 µs → 2.78 µs) — leave it off for them
- Converting and formatting the same dates again (always cached, no setting): 0.36 µs → 0.13 µs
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
