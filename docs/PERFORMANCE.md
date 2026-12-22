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
- **Single operations**: Moment.js takes 9.1x, Day.js 5.3x, and Luxon 12.7x as long (geometric mean of 29 tests)
<!-- /BENCH:perf-metrics -->

### 1000 Consecutive Days, 100 Operations a Day

<!-- BENCH:perf-seq -->
| Operation | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-----------|---------|-----------|--------|-------|-----------------------|
| **Date Creation & Formatting** | **53ms** | 431ms | 335ms | 371ms | **6.3x faster** than Day.js |
| **Time Operations** | **64ms** | 460ms | 182ms | 1039ms | **2.9x faster** than Day.js |
| **Timezone Conversions** | **99ms** | 1030ms | 10764ms | 2246ms | **10.4x faster** than Moment.js |
| **Complex Operations** | **72ms** | 928ms | 491ms | 1169ms | **6.8x faster** than Day.js |
| **Overall** | 0.29s | 2.85s | 11.77s | 4.82s | **9.9x faster** than Moment.js |
<!-- /BENCH:perf-seq -->

### Single Operations

Microseconds per operation, over 20,000 dates; `–`: the library has no such function or gives another result.

<!-- BENCH:perf-tests -->
| Group | Test | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-------|------|---------|-----------|--------|-------|-----------------------|
| Parsing | `YYYY-MM-DD (ISO)` | 0.13 | 1.69 | 0.25 | 1.35 | **2.0x faster** than Day.js |
| Parsing | `YYYY-MM-DDTHH:mm:ss.SSSZ (ISO, UTC)` | 0.15 | 4.07 | 0.20 | 1.65 | **1.4x faster** than Day.js |
| Parsing | `YYYY-MM-DD HH:mm:ss` | 0.20 | 2.90 | 1.58 | 6.21 | **8.1x faster** than Day.js |
| Parsing | `DD.MM.YYYY` | 0.15 | 1.61 | 0.85 | 3.49 | **5.7x faster** than Day.js |
| Parsing | `DD.MM.YYYY HH:mm:ss` | 0.19 | 2.91 | 1.57 | 6.04 | **8.2x faster** than Day.js |
| Parsing | `DD-MM-YYYY` | 0.15 | 1.61 | 0.87 | 3.38 | **5.8x faster** than Day.js |
| Parsing | `YYYY.MM.DD HH:mm` | 0.20 | 2.55 | 1.32 | 5.13 | **6.6x faster** than Day.js |
| Parsing | `YYYYMMDD` | 0.15 | 0.97 | 0.78 | 2.57 | **5.3x faster** than Day.js |
| Parsing | `YYYY-MM` | 0.14 | 1.89 | 0.77 | 2.69 | **5.6x faster** than Day.js |
| Parsing | `HH:mm:ss` | 0.14 | 2.13 | 0.84 | 3.29 | **6.2x faster** than Day.js |
| Parsing | `D MMMM YYYY` | 0.38 | 9.88 | 0.91 | 5.39 | **2.4x faster** than Day.js |
| Parsing | `DD MMM YYYY` | 0.37 | 9.96 | 0.99 | 5.18 | **2.7x faster** than Day.js |
| Parsing | `dddd, DD MMMM YYYY` | 0.48 | 17.9 | – | 8.65 | **18.2x faster** than Luxon |
| Parsing | `MMMM YYYY` | 0.37 | 10.1 | 0.78 | 4.60 | **2.1x faster** than Day.js |
| Creating | `from a Date` | 0.07 | 0.33 | 0.09 | 0.26 | **1.2x faster** than Day.js |
| Creating | `from milliseconds` | 0.07 | 0.37 | 0.09 | 0.23 | **1.3x faster** than Day.js |
| Formatting | `YYYY-MM-DD` | 0.19 | 0.84 | 1.11 | 0.94 | **4.4x faster** than Moment.js |
| Formatting | `DD.MM.YYYY HH:mm:ss` | 0.22 | 1.16 | 1.45 | 1.52 | **5.3x faster** than Moment.js |
| Formatting | `dddd, DD MMMM YYYY` | 0.23 | 0.89 | 1.23 | 1.49 | **3.9x faster** than Moment.js |
| Comparing | `isBefore` | 0.18 | 0.88 | 0.67 | 0.61 | **3.3x faster** than Luxon |
| Comparing | `difference in days` | 0.22 | 1.63 | 0.53 | 7.10 | **2.4x faster** than Day.js |
| Comparing | `difference in months` | 1.01 | 3.68 | 5.09 | 4.82 | **3.6x faster** than Moment.js |
| Calculating | `add 5 days` | 0.20 | 0.79 | 0.70 | 1.91 | **3.6x faster** than Day.js |
| Calculating | `add 2 months` | 0.30 | 0.85 | 1.94 | 1.94 | **2.8x faster** than Moment.js |
| Calculating | `start of the day` | 0.23 | 0.67 | 0.46 | 0.84 | **2.1x faster** than Day.js |
| Calculating | `end of the month` | 0.26 | 0.66 | 0.77 | 4.45 | **2.5x faster** than Moment.js |
| Validating | `YYYY-MM-DD (strict)` | 0.03 | 1.94 | 2.52 | 3.54 | **73.6x faster** than Moment.js |
| Timezone conversion | `to one timezone, formatted` | 0.22 | 1.80 | 36.0 | 5.32 | **8.0x faster** than Moment.js |
| Timezone conversion | `to 8 timezones, formatted` | 4.18 | 12.7 | 280.6 | 40.1 | **3.0x faster** than Moment.js |
<!-- /BENCH:perf-tests -->

### Date, Intl and Temporal

Microseconds per operation. `Date / Intl` is the shortest code with the same result, with one `Intl.DateTimeFormat` for
all dates; `–`: there is none.

<!-- BENCH:perf-platform -->
| Operation | kk-date | Date / Intl | Temporal |
|-----------|---------|-------------|----------|
| ISO text to milliseconds | **0.15** | 0.15 | 0.22 |
| milliseconds to ISO text | 0.47 | **0.44** | 0.69 |
| add 15 minutes | 0.12 | **0.05** | 0.59 |
| add 1 month in a timezone | **0.52** | – | 1.27 |
| format in a timezone, every 15 minutes | **0.23** | 0.84 | 1.17 |
| format in a timezone, every date on another day | **0.24** | 0.86 | 1.18 |
| format in a timezone, 100 dates again and again | **0.09** | 0.84 | 1.18 |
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

**In browsers and React Native it does not**, because it would slow down the start of an app (it takes about a second in
React Native). There, the first text with a month that is not English takes longer than the later ones.

`prepare()` does it at a moment you choose, in about 170 ms in Node.js, and also for other timezones and languages:

```javascript
kk_date.prepare({ timezones: ['America/New_York'], locales: ['de'] }); // true
```

## The Optional Cache of Texts

`kk_date.caching({ status: true })` also remembers what texts stand for. **Use it only when the same texts come again and
again**, for example the same few dates in many rows. Looking up and storing a text that comes once costs more than
reading it:

<!-- BENCH:perf-cache -->
- Parsing the same texts again and again: **4.0x faster** with `caching()` (0.51 µs → 0.13 µs)
- Parsing texts that hardly ever repeat: **2.3x slower** with `caching()` (0.49 µs → 1.15 µs) — leave it off for them
- Converting and formatting the same dates again (always cached, no setting): 0.23 µs → 0.09 µs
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
