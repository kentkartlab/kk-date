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
- **Single operations**: Moment.js takes 13.9x, Day.js 7.6x, and Luxon 17.8x as long (geometric mean of 29 tests)
- **Slower** in "Timezone conversion: new days, 9 days apart" (Moment.js)
<!-- /BENCH:perf-metrics -->

### 1000 Consecutive Days, 100 Operations a Day

<!-- BENCH:perf-seq -->
| Operation | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-----------|---------|-----------|--------|-------|-----------------------|
| **Date Creation & Formatting** | **55ms** | 576ms | 379ms | 436ms | **6.9x faster** than Day.js |
| **Time Operations** | **44ms** | 573ms | 236ms | 1179ms | **5.4x faster** than Day.js |
| **Timezone Conversions** | **122ms** | 1299ms | 8205ms | 2546ms | **10.6x faster** than Moment.js |
| **Complex Operations** | **82ms** | 1144ms | 559ms | 1313ms | **6.8x faster** than Day.js |
| **Overall** | 0.30s | 3.59s | 9.38s | 5.47s | **11.9x faster** than Moment.js |
<!-- /BENCH:perf-seq -->

### Single Operations

Microseconds per operation, over 20,000 days; `–`: the library has no such function or gives another result.

<!-- BENCH:perf-tests -->
| Group | Test | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-------|------|---------|-----------|--------|-------|-----------------------|
| Parsing | `YYYY-MM-DD (ISO)` | 0.09 | 2.38 | 0.27 | 1.46 | **3.0x faster** than Day.js |
| Parsing | `YYYY-MM-DDTHH:mm:ss.SSSZ (ISO, UTC)` | 0.14 | 5.36 | 0.20 | 1.78 | **1.4x faster** than Day.js |
| Parsing | `YYYY-MM-DD HH:mm:ss` | 0.19 | 3.78 | 1.57 | 6.30 | **8.2x faster** than Day.js |
| Parsing | `DD.MM.YYYY` | 0.11 | 2.22 | 0.97 | 3.99 | **8.7x faster** than Day.js |
| Parsing | `DD.MM.YYYY HH:mm:ss` | 0.19 | 4.06 | 1.66 | 6.12 | **8.9x faster** than Day.js |
| Parsing | `DD-MM-YYYY` | 0.11 | 2.24 | 0.97 | 3.73 | **8.6x faster** than Day.js |
| Parsing | `YYYY.MM.DD HH:mm` | 0.17 | 3.27 | 1.32 | 5.41 | **7.9x faster** than Day.js |
| Parsing | `YYYYMMDD` | 0.11 | 1.24 | 0.89 | 2.79 | **8.4x faster** than Day.js |
| Parsing | `YYYY-MM` | 0.10 | 2.25 | 0.85 | 2.98 | **8.5x faster** than Day.js |
| Parsing | `HH:mm:ss` | 0.14 | 2.65 | 1.03 | 3.81 | **7.6x faster** than Day.js |
| Parsing | `D MMMM YYYY` | 0.52 | 11.6 | 1.09 | 5.65 | **2.1x faster** than Day.js |
| Parsing | `DD MMM YYYY` | 0.49 | 11.4 | 1.20 | 5.31 | **2.5x faster** than Day.js |
| Parsing | `dddd, DD MMMM YYYY` | 0.59 | 20.0 | – | 8.38 | **14.3x faster** than Luxon |
| Parsing | `MMMM YYYY` | 0.49 | 11.5 | 0.88 | 4.71 | **1.8x faster** than Day.js |
| Creating | `from a Date` | 0.05 | 0.27 | 0.07 | 0.24 | **1.6x faster** than Day.js |
| Creating | `from milliseconds` | 0.05 | 0.31 | 0.07 | 0.22 | **1.4x faster** than Day.js |
| Formatting | `YYYY-MM-DD` | 0.11 | 0.85 | 1.10 | 0.99 | **7.7x faster** than Moment.js |
| Formatting | `DD.MM.YYYY HH:mm:ss` | 0.14 | 1.10 | 1.39 | 1.33 | **7.7x faster** than Moment.js |
| Formatting | `dddd, DD MMMM YYYY` | 0.15 | 0.96 | 1.18 | 1.44 | **6.5x faster** than Moment.js |
| Comparing | `isBefore` | 0.13 | 0.75 | 0.60 | 0.57 | **4.6x faster** than Luxon |
| Comparing | `difference in days` | 0.13 | 1.58 | 0.48 | 7.31 | **3.6x faster** than Day.js |
| Comparing | `difference in months` | 0.31 | 3.66 | 5.39 | 4.73 | **11.9x faster** than Moment.js |
| Calculating | `add 5 days` | 0.09 | 0.87 | 0.82 | 2.01 | **8.7x faster** than Day.js |
| Calculating | `add 2 months` | 0.16 | 0.95 | 2.08 | 1.95 | **6.0x faster** than Moment.js |
| Calculating | `start of the day` | 0.10 | 0.67 | 0.49 | 0.88 | **5.1x faster** than Day.js |
| Calculating | `end of the month` | 0.16 | 0.66 | 0.79 | 4.59 | **4.2x faster** than Moment.js |
| Validating | `YYYY-MM-DD (strict)` | 0.02 | 2.47 | 2.40 | 3.96 | **122.4x faster** than Day.js |
| Timezone conversion | `to one timezone, formatted` | 0.18 | 1.95 | 31.2 | 4.75 | **11.0x faster** than Moment.js |
| Timezone conversion | `to 8 timezones, formatted` | 1.58 | 12.9 | 249.4 | 35.2 | **8.2x faster** than Moment.js |
<!-- /BENCH:perf-tests -->

### New Days

Microseconds to format a date in a timezone, on days that nobody has asked for before. kk-date asks `Intl` for the offsets
of four days at a time: once for four dates on consecutive days, but once for each date when they are four days apart, and
twice when they are nine. Then `Intl` alone is faster.

<!-- BENCH:perf-new-days -->
| Days | kk-date | Moment.js | Day.js | Luxon | Date / Intl | Temporal |
|------|---------|-----------|--------|-------|-------------|----------|
| 1 day apart | **0.56** | 1.96 | 26.7 | 4.75 | 0.92 | 1.26 |
| 4 days apart | 1.65 | 1.98 | 24.7 | 4.86 | **0.93** | 1.27 |
| 9 days apart | 2.50 | 1.97 | 24.0 | 4.62 | **0.94** | 1.28 |
<!-- /BENCH:perf-new-days -->

### Date, Intl and Temporal

Microseconds per operation. `Date / Intl` is the shortest code with the same result, with one `Intl.DateTimeFormat` for
all dates; `–`: there is none.

<!-- BENCH:perf-platform -->
| Operation | kk-date | Date / Intl | Temporal |
|-----------|---------|-------------|----------|
| ISO text to milliseconds | **0.13** | 0.13 | 0.24 |
| milliseconds to ISO text | 0.31 | **0.29** | 0.65 |
| add 15 minutes | 0.09 | **0.04** | 0.63 |
| add 1 month in a timezone | **0.30** | – | 1.34 |
| format in a timezone, every 15 minutes | **0.18** | 0.93 | 1.24 |
| format in a timezone, 60,000 dates in 55 years | **0.18** | 0.93 | 1.24 |
| format in a timezone, 100 dates again and again | **0.06** | 0.90 | 1.23 |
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

One thing is up to you: `Intl` takes any text of the right form for a language (`de-x-1`, `de-x-2`), and V8 does not count the memory of its
formatters. A server that hands a language from its requests to `config({ locale })` or `toLocaleString()` should look it up in a list of its own
first. Timezones need no list: there are only as many as exist, however they are spelt.

## The First Call

Some answers of `Intl` are needed only once, by the first call that depends on them. In Node.js:

| The first | takes about | and memory |
|-----------|-------------|------------|
| offset, or name of a month in English or the global language | a few ms | – |
| name of a month in one of 80 other common languages | 0.1 s | 20 MB |
| word that is a name in none of them (170 more languages are asked) | 0.2 s | 20 MB |
| date with the words or in the order of a language (`23 de agosto de 2024`) | 5 to 20 ms more; 70 ms for the short name of a month in many languages (`15. mar. 2024`) | – |
| remark behind a time that ends like the name of a timezone, but is not that of its own (`10:30 (lunch time)`) | 0.3 s, in a browser up to 1 s | 20 MB |

**Node.js prepares most of it on its own**: the offsets of the global timezone from a year ago to a year ahead, the names
of the global language, and those of the common languages. This starts a second after kk-date was loaded, so that it knows
the global settings, and goes in steps of about a millisecond with pauses of 30 times as long. After about 7 seconds it is
done, and has taken 0.1 to 0.2 s of processor time and 10 to 12 MB of memory.

- While the process is busy it waits, and so it does in a function that sleeps between two requests (AWS Lambda).
- It does not keep a program running. One that ends within a second does not notice it at all.
- What it has not done yet, a call does itself. The results are the same.

**Nothing is prepared in** browsers, React Native, Cloudflare Workers, Deno and Bun: it could slow down the start of an
app, or use up the processor time a request may take. Neither is it in tests with fake timers, nor while Node.js builds a startup snapshot.

`prepare()` does this at a moment you choose, for the names of all 250 languages, in about 0.3 s and 40 MB in Node.js. (The words and orders
of dates are only prepared in English, the global language and the `locales` it is given: the first text in another one takes a few
milliseconds for each language that has its month. The names of timezones, the last row of the table, are not prepared.) It also
takes other timezones and languages; each timezone adds half a millisecond and 0.2 MB:

```javascript
kk_date.prepare({ timezones: ['America/New_York'], locales: ['de'] }); // true
```

## The Optional Cache of Texts

`kk_date.caching({ status: true })` also remembers what texts stand for. **Use it only when the same texts come again and
again**, for example the same few dates in many rows. Looking up and storing a text that comes once costs more than
reading it:

<!-- BENCH:perf-cache -->
- Parsing the same texts again and again: **5.3x faster** with `caching()` (0.58 µs → 0.11 µs)
- Parsing texts that hardly ever repeat: **2.5x slower** with `caching()` (0.59 µs → 1.46 µs) — leave it off for them
- Converting and formatting the same dates again (always cached, no setting): 0.19 µs → 0.07 µs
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
