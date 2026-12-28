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
- **Single operations**: Moment.js takes 13.7x, Day.js 7.4x, and Luxon 17.2x as long (geometric mean of 29 tests)
- **Slower** in "Timezone conversion: new days, 9 days apart" (Moment.js)
<!-- /BENCH:perf-metrics -->

### 1000 Consecutive Days, 100 Operations a Day

<!-- BENCH:perf-seq -->
| Operation | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-----------|---------|-----------|--------|-------|-----------------------|
| **Date Creation & Formatting** | **74ms** | 760ms | 478ms | 589ms | **6.5x faster** than Day.js |
| **Time Operations** | **67ms** | 791ms | 328ms | 1666ms | **4.9x faster** than Day.js |
| **Timezone Conversions** | **231ms** | 1669ms | 13537ms | 3263ms | **7.2x faster** than Moment.js |
| **Complex Operations** | **122ms** | 1613ms | 751ms | 1841ms | **6.2x faster** than Day.js |
| **Overall** | 0.49s | 4.83s | 15.09s | 7.36s | **9.8x faster** than Moment.js |
<!-- /BENCH:perf-seq -->

### Single Operations

Microseconds per operation, over 20,000 days; `–`: the library has no such function or gives another result.

<!-- BENCH:perf-tests -->
| Group | Test | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-------|------|---------|-----------|--------|-------|-----------------------|
| Parsing | `YYYY-MM-DD (ISO)` | 0.14 | 3.25 | 0.36 | 2.03 | **2.7x faster** than Day.js |
| Parsing | `YYYY-MM-DDTHH:mm:ss.SSSZ (ISO, UTC)` | 0.19 | 7.06 | 0.27 | 2.53 | **1.4x faster** than Day.js |
| Parsing | `YYYY-MM-DD HH:mm:ss` | 0.28 | 5.30 | 2.28 | 8.79 | **8.3x faster** than Day.js |
| Parsing | `DD.MM.YYYY` | 0.16 | 3.12 | 1.41 | 5.00 | **9.0x faster** than Day.js |
| Parsing | `DD.MM.YYYY HH:mm:ss` | 0.23 | 5.33 | 2.26 | 8.03 | **9.8x faster** than Day.js |
| Parsing | `DD-MM-YYYY` | 0.17 | 3.11 | 1.41 | 5.02 | **8.3x faster** than Day.js |
| Parsing | `YYYY.MM.DD HH:mm` | 0.25 | 4.57 | 1.93 | 7.16 | **7.6x faster** than Day.js |
| Parsing | `YYYYMMDD` | 0.17 | 1.80 | 1.31 | 3.88 | **7.9x faster** than Day.js |
| Parsing | `YYYY-MM` | 0.16 | 3.20 | 1.24 | 4.12 | **7.8x faster** than Day.js |
| Parsing | `HH:mm:ss` | 0.19 | 3.78 | 1.44 | 4.95 | **7.6x faster** than Day.js |
| Parsing | `D MMMM YYYY` | 0.68 | 15.6 | 1.50 | 7.37 | **2.2x faster** than Day.js |
| Parsing | `DD MMM YYYY` | 0.65 | 15.9 | 1.66 | 7.32 | **2.6x faster** than Day.js |
| Parsing | `dddd, DD MMMM YYYY` | 0.80 | 27.8 | – | 12.4 | **15.5x faster** than Luxon |
| Parsing | `MMMM YYYY` | 0.66 | 15.8 | 1.25 | 6.39 | **1.9x faster** than Day.js |
| Creating | `from a Date` | 0.08 | 0.42 | 0.11 | 0.37 | **1.4x faster** than Day.js |
| Creating | `from milliseconds` | 0.09 | 0.47 | 0.10 | 0.31 | **1.1x faster** than Day.js |
| Formatting | `YYYY-MM-DD` | 0.16 | 1.25 | 1.51 | 1.40 | **7.7x faster** than Moment.js |
| Formatting | `DD.MM.YYYY HH:mm:ss` | 0.21 | 1.66 | 1.88 | 1.92 | **7.7x faster** than Moment.js |
| Formatting | `dddd, DD MMMM YYYY` | 0.21 | 1.41 | 1.65 | 2.16 | **6.7x faster** than Moment.js |
| Comparing | `isBefore` | 0.17 | 1.14 | 0.81 | 0.80 | **4.8x faster** than Luxon |
| Comparing | `difference in days` | 0.18 | 2.30 | 0.68 | 10.7 | **3.7x faster** than Day.js |
| Comparing | `difference in months` | 0.40 | 5.29 | 7.00 | 7.09 | **13.3x faster** than Moment.js |
| Calculating | `add 5 days` | 0.14 | 1.26 | 0.98 | 2.88 | **7.1x faster** than Day.js |
| Calculating | `add 2 months` | 0.24 | 1.38 | 2.68 | 2.90 | **5.7x faster** than Moment.js |
| Calculating | `start of the day` | 0.14 | 0.93 | 0.65 | 1.21 | **4.5x faster** than Day.js |
| Calculating | `end of the month` | 0.22 | 0.89 | 1.02 | 6.47 | **4.0x faster** than Moment.js |
| Validating | `YYYY-MM-DD (strict)` | 0.03 | 3.49 | 3.38 | 5.32 | **114.5x faster** than Day.js |
| Timezone conversion | `to one timezone, formatted` | 0.26 | 2.82 | 54.5 | 6.66 | **10.7x faster** than Moment.js |
| Timezone conversion | `to 8 timezones, formatted` | 2.07 | 18.3 | 439.2 | 50.3 | **8.8x faster** than Moment.js |
<!-- /BENCH:perf-tests -->

### New Days

Microseconds to format a date in a timezone, on days that nobody has asked for before. kk-date asks `Intl` for the offsets
of four days at a time: once for four dates on consecutive days, but once for each date when they are four days apart, and
twice when they are nine. Then `Intl` alone is faster.

<!-- BENCH:perf-new-days -->
| Days | kk-date | Moment.js | Day.js | Luxon | Date / Intl | Temporal |
|------|---------|-----------|--------|-------|-------------|----------|
| 1 day apart | **0.78** | 2.84 | 44.6 | 6.51 | 1.23 | 1.63 |
| 4 days apart | 2.19 | 2.89 | 41.1 | 6.88 | **1.24** | 1.63 |
| 9 days apart | 3.38 | 2.84 | 41.4 | 6.76 | **1.24** | 1.65 |
<!-- /BENCH:perf-new-days -->

### Date, Intl and Temporal

Microseconds per operation. `Date / Intl` is the shortest code with the same result, with one `Intl.DateTimeFormat` for
all dates; `–`: there is none.

<!-- BENCH:perf-platform -->
| Operation | kk-date | Date / Intl | Temporal |
|-----------|---------|-------------|----------|
| ISO text to milliseconds | 0.20 | **0.18** | 0.27 |
| milliseconds to ISO text | 0.45 | **0.40** | 0.88 |
| add 15 minutes | 0.14 | **0.06** | 0.71 |
| add 1 month in a timezone | **0.36** | – | 1.67 |
| format in a timezone, every 15 minutes | **0.27** | 1.22 | 1.58 |
| format in a timezone, 60,000 dates in 55 years | **0.27** | 1.23 | 1.58 |
| format in a timezone, 100 dates again and again | **0.09** | 1.19 | 1.60 |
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
- Parsing the same texts again and again: **7.9x faster** with `caching()` (1.17 µs → 0.15 µs)
- Parsing texts that hardly ever repeat: **2.7x slower** with `caching()` (0.80 µs → 2.16 µs) — leave it off for them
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
