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
- **Single operations**: Moment.js takes 12.4x, Day.js 6.7x, and Luxon 15.7x as long (geometric mean of 29 tests)
- **Slower** in "Timezone conversion: new days, 9 days apart" (Moment.js)
<!-- /BENCH:perf-metrics -->

### 1000 Consecutive Days, 100 Operations a Day

<!-- BENCH:perf-seq -->
| Operation | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-----------|---------|-----------|--------|-------|-----------------------|
| **Date Creation & Formatting** | **108ms** | 1130ms | 673ms | 812ms | **6.2x faster** than Day.js |
| **Time Operations** | **93ms** | 1113ms | 457ms | 2152ms | **4.9x faster** than Day.js |
| **Timezone Conversions** | **277ms** | 2199ms | 22607ms | 4314ms | **7.9x faster** than Moment.js |
| **Complex Operations** | **161ms** | 2334ms | 997ms | 2450ms | **6.2x faster** than Day.js |
| **Overall** | 0.64s | 6.78s | 24.73s | 9.73s | **10.6x faster** than Moment.js |
<!-- /BENCH:perf-seq -->

### Single Operations

Microseconds per operation, over 20,000 days; `–`: the library has no such function or gives another result.

<!-- BENCH:perf-tests -->
| Group | Test | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-------|------|---------|-----------|--------|-------|-----------------------|
| Parsing | `YYYY-MM-DD (ISO)` | 0.25 | 4.41 | 0.53 | 2.60 | **2.2x faster** than Day.js |
| Parsing | `YYYY-MM-DDTHH:mm:ss.SSSZ (ISO, UTC)` | 0.34 | 9.87 | 0.39 | 3.15 | **1.2x faster** than Day.js |
| Parsing | `YYYY-MM-DD HH:mm:ss` | 0.47 | 7.14 | 3.06 | 11.9 | **6.5x faster** than Day.js |
| Parsing | `DD.MM.YYYY` | 0.29 | 4.13 | 1.79 | 7.23 | **6.1x faster** than Day.js |
| Parsing | `DD.MM.YYYY HH:mm:ss` | 0.44 | 7.21 | 3.05 | 11.3 | **6.9x faster** than Day.js |
| Parsing | `DD-MM-YYYY` | 0.30 | 4.10 | 1.80 | 6.93 | **5.9x faster** than Day.js |
| Parsing | `YYYY.MM.DD HH:mm` | 0.41 | 6.14 | 2.57 | 9.95 | **6.2x faster** than Day.js |
| Parsing | `YYYYMMDD` | 0.27 | 2.28 | 1.62 | 5.12 | **6.0x faster** than Day.js |
| Parsing | `YYYY-MM` | 0.24 | 4.26 | 1.50 | 5.76 | **6.2x faster** than Day.js |
| Parsing | `HH:mm:ss` | 0.32 | 5.02 | 1.89 | 6.94 | **6.0x faster** than Day.js |
| Parsing | `D MMMM YYYY` | 0.91 | 21.0 | 1.87 | 11.2 | **2.1x faster** than Day.js |
| Parsing | `DD MMM YYYY` | 0.89 | 21.5 | 2.05 | 10.3 | **2.3x faster** than Day.js |
| Parsing | `dddd, DD MMMM YYYY` | 1.01 | 37.9 | – | 17.1 | **16.9x faster** than Luxon |
| Parsing | `MMMM YYYY` | 0.91 | 21.1 | 1.55 | 9.05 | **1.7x faster** than Day.js |
| Creating | `from a Date` | 0.09 | 0.61 | 0.14 | 0.50 | **1.5x faster** than Day.js |
| Creating | `from milliseconds` | 0.12 | 0.69 | 0.14 | 0.46 | **1.2x faster** than Day.js |
| Formatting | `YYYY-MM-DD` | 0.24 | 1.59 | 1.96 | 1.74 | **6.7x faster** than Moment.js |
| Formatting | `DD.MM.YYYY HH:mm:ss` | 0.30 | 2.15 | 2.45 | 2.50 | **7.2x faster** than Moment.js |
| Formatting | `dddd, DD MMMM YYYY` | 0.31 | 1.82 | 2.12 | 2.72 | **5.9x faster** than Moment.js |
| Comparing | `isBefore` | 0.29 | 1.64 | 1.21 | 1.20 | **4.1x faster** than Luxon |
| Comparing | `difference in days` | 0.29 | 3.08 | 0.93 | 13.8 | **3.2x faster** than Day.js |
| Comparing | `difference in months` | 0.57 | 6.88 | 9.41 | 8.87 | **12.1x faster** than Moment.js |
| Calculating | `add 5 days` | 0.19 | 1.60 | 1.39 | 3.63 | **7.4x faster** than Day.js |
| Calculating | `add 2 months` | 0.29 | 1.73 | 3.67 | 3.65 | **5.9x faster** than Moment.js |
| Calculating | `start of the day` | 0.19 | 1.30 | 0.91 | 1.65 | **4.8x faster** than Day.js |
| Calculating | `end of the month` | 0.29 | 1.26 | 1.42 | 8.30 | **4.4x faster** than Moment.js |
| Validating | `YYYY-MM-DD (strict)` | 0.04 | 4.63 | 4.43 | 7.53 | **103.7x faster** than Day.js |
| Timezone conversion | `to one timezone, formatted` | 0.36 | 3.60 | 86.8 | 9.33 | **9.9x faster** than Moment.js |
| Timezone conversion | `to 8 timezones, formatted` | 2.78 | 24.4 | 701.9 | 70.5 | **8.8x faster** than Moment.js |
<!-- /BENCH:perf-tests -->

### New Days

Microseconds to format a date in a timezone, on days that nobody has asked for before. kk-date asks `Intl` for the offsets
of four days at a time: once for four dates on consecutive days, but once for each date when they are four days apart, and
twice when they are nine. Then `Intl` alone is faster.

<!-- BENCH:perf-new-days -->
| Days | kk-date | Moment.js | Day.js | Luxon | Date / Intl | Temporal |
|------|---------|-----------|--------|-------|-------------|----------|
| 1 day apart | **1.02** | 3.65 | 75.9 | 9.88 | 1.70 | 2.07 |
| 4 days apart | 2.83 | 3.62 | 69.8 | 9.64 | **1.72** | 2.10 |
| 9 days apart | 4.41 | 3.61 | 69.4 | 10.0 | **1.71** | 2.09 |
<!-- /BENCH:perf-new-days -->

### Date, Intl and Temporal

Microseconds per operation. `Date / Intl` is the shortest code with the same result, with one `Intl.DateTimeFormat` for
all dates; `–`: there is none.

<!-- BENCH:perf-platform -->
| Operation | kk-date | Date / Intl | Temporal |
|-----------|---------|-------------|----------|
| ISO text to milliseconds | 0.34 | **0.27** | 0.34 |
| milliseconds to ISO text | 0.64 | **0.58** | 1.15 |
| add 15 minutes | 0.17 | **0.07** | 0.95 |
| add 1 month in a timezone | **0.53** | – | 2.09 |
| format in a timezone, every 15 minutes | **0.38** | 1.67 | 2.05 |
| format in a timezone, 60,000 dates in 55 years | **0.39** | 1.70 | 2.04 |
| format in a timezone, 100 dates again and again | **0.13** | 1.68 | 2.00 |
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
of more than 256 characters (in `isValid()` 128) are calculated each time. A text of more than 100,000 characters is no date, nor is one of more
than 128 with the name of a month in another language than English (`23 Ağustos 2024 10:30` with a remark of a hundred characters behind it).
`isValid()` takes texts of up to 256 characters.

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
| date with the words or in the order of a language (`23 de agosto de 2024`) | 5 to 20 ms more | – |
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
- Parsing the same texts again and again: **4.5x faster** with `caching()` (1.01 µs → 0.22 µs)
- Parsing texts that hardly ever repeat: **2.4x slower** with `caching()` (1.02 µs → 2.48 µs) — leave it off for them
- Converting and formatting the same dates again (always cached, no setting): 0.38 µs → 0.15 µs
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
