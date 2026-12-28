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
- **Single operations**: Moment.js takes 12.9x, Day.js 7.0x, and Luxon 16.6x as long (geometric mean of 29 tests)
- **Slower** in "Timezone conversion: new days, 9 days apart" (Moment.js)
<!-- /BENCH:perf-metrics -->

### 1000 Consecutive Days, 100 Operations a Day

<!-- BENCH:perf-seq -->
| Operation | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-----------|---------|-----------|--------|-------|-----------------------|
| **Date Creation & Formatting** | **92ms** | 1074ms | 639ms | 778ms | **7.0x faster** than Day.js |
| **Time Operations** | **93ms** | 1107ms | 455ms | 2137ms | **4.9x faster** than Day.js |
| **Timezone Conversions** | **266ms** | 2135ms | 22442ms | 4175ms | **8.0x faster** than Moment.js |
| **Complex Operations** | **156ms** | 2297ms | 988ms | 2428ms | **6.3x faster** than Day.js |
| **Overall** | 0.61s | 6.61s | 24.53s | 9.52s | **10.9x faster** than Moment.js |
<!-- /BENCH:perf-seq -->

### Single Operations

Microseconds per operation, over 20,000 days; `–`: the library has no such function or gives another result.

<!-- BENCH:perf-tests -->
| Group | Test | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-------|------|---------|-----------|--------|-------|-----------------------|
| Parsing | `YYYY-MM-DD (ISO)` | 0.23 | 4.39 | 0.50 | 2.52 | **2.2x faster** than Day.js |
| Parsing | `YYYY-MM-DDTHH:mm:ss.SSSZ (ISO, UTC)` | 0.32 | 9.74 | 0.38 | 3.18 | **1.2x faster** than Day.js |
| Parsing | `YYYY-MM-DD HH:mm:ss` | 0.40 | 7.24 | 3.00 | 12.6 | **7.5x faster** than Day.js |
| Parsing | `DD.MM.YYYY` | 0.28 | 4.15 | 1.80 | 7.27 | **6.4x faster** than Day.js |
| Parsing | `DD.MM.YYYY HH:mm:ss` | 0.40 | 7.31 | 3.07 | 11.5 | **7.6x faster** than Day.js |
| Parsing | `DD-MM-YYYY` | 0.26 | 4.15 | 1.80 | 6.92 | **6.9x faster** than Day.js |
| Parsing | `YYYY.MM.DD HH:mm` | 0.39 | 6.26 | 2.53 | 9.88 | **6.5x faster** than Day.js |
| Parsing | `YYYYMMDD` | 0.28 | 2.28 | 1.61 | 5.14 | **5.8x faster** than Day.js |
| Parsing | `YYYY-MM` | 0.25 | 4.23 | 1.51 | 5.72 | **6.1x faster** than Day.js |
| Parsing | `HH:mm:ss` | 0.28 | 5.01 | 1.88 | 6.69 | **6.6x faster** than Day.js |
| Parsing | `D MMMM YYYY` | 0.91 | 20.6 | 1.85 | 10.4 | **2.0x faster** than Day.js |
| Parsing | `DD MMM YYYY` | 0.88 | 20.9 | 2.05 | 10.2 | **2.3x faster** than Day.js |
| Parsing | `dddd, DD MMMM YYYY` | 1.07 | 37.3 | – | 17.2 | **16.1x faster** than Luxon |
| Parsing | `MMMM YYYY` | 0.88 | 20.5 | 1.56 | 8.94 | **1.8x faster** than Day.js |
| Creating | `from a Date` | 0.10 | 0.62 | 0.15 | 0.51 | **1.5x faster** than Day.js |
| Creating | `from milliseconds` | 0.10 | 0.70 | 0.14 | 0.45 | **1.4x faster** than Day.js |
| Formatting | `YYYY-MM-DD` | 0.24 | 1.59 | 1.95 | 1.82 | **6.8x faster** than Moment.js |
| Formatting | `DD.MM.YYYY HH:mm:ss` | 0.29 | 2.07 | 2.48 | 2.63 | **7.2x faster** than Moment.js |
| Formatting | `dddd, DD MMMM YYYY` | 0.29 | 1.79 | 2.12 | 2.79 | **6.2x faster** than Moment.js |
| Comparing | `isBefore` | 0.26 | 1.58 | 1.17 | 1.16 | **4.5x faster** than Luxon |
| Comparing | `difference in days` | 0.27 | 3.06 | 0.94 | 13.9 | **3.5x faster** than Day.js |
| Comparing | `difference in months` | 0.54 | 6.84 | 9.32 | 8.94 | **12.7x faster** than Moment.js |
| Calculating | `add 5 days` | 0.18 | 1.58 | 1.37 | 3.62 | **7.4x faster** than Day.js |
| Calculating | `add 2 months` | 0.30 | 1.74 | 3.61 | 3.64 | **5.7x faster** than Moment.js |
| Calculating | `start of the day` | 0.17 | 1.31 | 0.90 | 1.61 | **5.2x faster** than Day.js |
| Calculating | `end of the month` | 0.27 | 1.24 | 1.42 | 8.25 | **4.6x faster** than Moment.js |
| Validating | `YYYY-MM-DD (strict)` | 0.03 | 4.60 | 4.44 | 7.28 | **129.4x faster** than Day.js |
| Timezone conversion | `to one timezone, formatted` | 0.36 | 3.54 | 86.9 | 9.51 | **9.9x faster** than Moment.js |
| Timezone conversion | `to 8 timezones, formatted` | 2.71 | 23.6 | 710.9 | 71.2 | **8.7x faster** than Moment.js |
<!-- /BENCH:perf-tests -->

### New Days

Microseconds to format a date in a timezone, on days that nobody has asked for before. kk-date asks `Intl` for the offsets
of four days at a time: once for four dates on consecutive days, but once for each date when they are four days apart, and
twice when they are nine. Then `Intl` alone is faster.

<!-- BENCH:perf-new-days -->
| Days | kk-date | Moment.js | Day.js | Luxon | Date / Intl | Temporal |
|------|---------|-----------|--------|-------|-------------|----------|
| 1 day apart | **1.00** | 3.58 | 76.8 | 9.21 | 1.70 | 2.07 |
| 4 days apart | 2.83 | 3.57 | 71.1 | 9.58 | **1.71** | 2.10 |
| 9 days apart | 4.32 | 3.56 | 70.9 | 9.29 | **1.71** | 2.10 |
<!-- /BENCH:perf-new-days -->

### Date, Intl and Temporal

Microseconds per operation. `Date / Intl` is the shortest code with the same result, with one `Intl.DateTimeFormat` for
all dates; `–`: there is none.

<!-- BENCH:perf-platform -->
| Operation | kk-date | Date / Intl | Temporal |
|-----------|---------|-------------|----------|
| ISO text to milliseconds | 0.31 | **0.26** | 0.34 |
| milliseconds to ISO text | 0.62 | **0.56** | 1.18 |
| add 15 minutes | 0.18 | **0.07** | 0.95 |
| add 1 month in a timezone | **0.50** | – | 2.09 |
| format in a timezone, every 15 minutes | **0.35** | 1.68 | 2.04 |
| format in a timezone, 60,000 dates in 55 years | **0.36** | 1.70 | 2.04 |
| format in a timezone, 100 dates again and again | **0.12** | 1.66 | 2.01 |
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
- Parsing the same texts again and again: **4.9x faster** with `caching()` (1.05 µs → 0.21 µs)
- Parsing texts that hardly ever repeat: **2.2x slower** with `caching()` (1.09 µs → 2.44 µs) — leave it off for them
- Converting and formatting the same dates again (always cached, no setting): 0.36 µs → 0.12 µs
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
