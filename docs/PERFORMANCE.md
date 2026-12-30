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
- **Single operations**: Moment.js takes 12.8x, Day.js 7.0x, and Luxon 16.3x as long (geometric mean of 29 tests)
- **Slower** in "Timezone conversion: new days, 9 days apart" (Moment.js)
<!-- /BENCH:perf-metrics -->

### 1000 Consecutive Days, 100 Operations a Day

<!-- BENCH:perf-seq -->
| Operation | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-----------|---------|-----------|--------|-------|-----------------------|
| **Date Creation & Formatting** | **91ms** | 1062ms | 636ms | 762ms | **7.0x faster** than Day.js |
| **Time Operations** | **96ms** | 1070ms | 434ms | 2096ms | **4.5x faster** than Day.js |
| **Timezone Conversions** | **220ms** | 2101ms | 21872ms | 4169ms | **9.6x faster** than Moment.js |
| **Complex Operations** | **143ms** | 2245ms | 980ms | 2381ms | **6.8x faster** than Day.js |
| **Overall** | 0.55s | 6.48s | 23.92s | 9.41s | **11.8x faster** than Moment.js |
<!-- /BENCH:perf-seq -->

### Single Operations

Microseconds per operation, over 20,000 days; `–`: the library has no such function or gives another result.

<!-- BENCH:perf-tests -->
| Group | Test | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-------|------|---------|-----------|--------|-------|-----------------------|
| Parsing | `YYYY-MM-DD (ISO)` | 0.22 | 4.36 | 0.51 | 2.56 | **2.3x faster** than Day.js |
| Parsing | `YYYY-MM-DDTHH:mm:ss.SSSZ (ISO, UTC)` | 0.30 | 9.57 | 0.39 | 3.17 | **1.3x faster** than Day.js |
| Parsing | `YYYY-MM-DD HH:mm:ss` | 0.45 | 7.13 | 2.81 | 11.6 | **6.3x faster** than Day.js |
| Parsing | `DD.MM.YYYY` | 0.29 | 4.09 | 1.79 | 7.11 | **6.1x faster** than Day.js |
| Parsing | `DD.MM.YYYY HH:mm:ss` | 0.44 | 7.11 | 2.97 | 11.0 | **6.8x faster** than Day.js |
| Parsing | `DD-MM-YYYY` | 0.28 | 4.05 | 1.77 | 6.91 | **6.3x faster** than Day.js |
| Parsing | `YYYY.MM.DD HH:mm` | 0.39 | 6.15 | 2.53 | 10.0 | **6.5x faster** than Day.js |
| Parsing | `YYYYMMDD` | 0.27 | 2.27 | 1.61 | 5.08 | **6.0x faster** than Day.js |
| Parsing | `YYYY-MM` | 0.26 | 4.19 | 1.50 | 5.61 | **5.8x faster** than Day.js |
| Parsing | `HH:mm:ss` | 0.31 | 4.80 | 1.87 | 6.83 | **6.0x faster** than Day.js |
| Parsing | `D MMMM YYYY` | 0.92 | 20.4 | 1.86 | 10.7 | **2.0x faster** than Day.js |
| Parsing | `DD MMM YYYY` | 0.88 | 20.6 | 2.05 | 10.2 | **2.3x faster** than Day.js |
| Parsing | `dddd, DD MMMM YYYY` | 1.00 | 36.5 | – | 17.0 | **17.0x faster** than Luxon |
| Parsing | `MMMM YYYY` | 0.89 | 20.2 | 1.53 | 9.03 | **1.7x faster** than Day.js |
| Creating | `from a Date` | 0.09 | 0.61 | 0.14 | 0.51 | **1.6x faster** than Day.js |
| Creating | `from milliseconds` | 0.10 | 0.66 | 0.14 | 0.43 | **1.4x faster** than Day.js |
| Formatting | `YYYY-MM-DD` | 0.22 | 1.59 | 1.94 | 1.78 | **7.2x faster** than Moment.js |
| Formatting | `DD.MM.YYYY HH:mm:ss` | 0.28 | 2.14 | 2.44 | 2.49 | **7.6x faster** than Moment.js |
| Formatting | `dddd, DD MMMM YYYY` | 0.31 | 1.80 | 2.10 | 2.66 | **5.9x faster** than Moment.js |
| Comparing | `isBefore` | 0.23 | 1.55 | 1.13 | 1.12 | **4.8x faster** than Luxon |
| Comparing | `difference in days` | 0.25 | 3.05 | 0.88 | 13.4 | **3.5x faster** than Day.js |
| Comparing | `difference in months` | 0.53 | 6.78 | 9.01 | 8.66 | **12.7x faster** than Moment.js |
| Calculating | `add 5 days` | 0.17 | 1.58 | 1.39 | 3.56 | **8.0x faster** than Day.js |
| Calculating | `add 2 months` | 0.29 | 1.73 | 3.68 | 3.56 | **6.0x faster** than Moment.js |
| Calculating | `start of the day` | 0.17 | 1.30 | 0.92 | 1.59 | **5.3x faster** than Day.js |
| Calculating | `end of the month` | 0.26 | 1.22 | 1.44 | 8.07 | **4.7x faster** than Moment.js |
| Validating | `YYYY-MM-DD (strict)` | 0.04 | 4.53 | 4.40 | 7.27 | **118.6x faster** than Day.js |
| Timezone conversion | `to one timezone, formatted` | 0.37 | 3.38 | 84.9 | 9.14 | **9.2x faster** than Moment.js |
| Timezone conversion | `to 8 timezones, formatted` | 2.63 | 24.1 | 692.9 | 68.7 | **9.1x faster** than Moment.js |
<!-- /BENCH:perf-tests -->

### New Days

Microseconds to format a date in a timezone, on days that nobody has asked for before. kk-date asks `Intl` for the offsets
of four days at a time: once for four dates on consecutive days, but once for each date when they are four days apart, and
twice when they are nine. Then `Intl` alone is faster.

<!-- BENCH:perf-new-days -->
| Days | kk-date | Moment.js | Day.js | Luxon | Date / Intl | Temporal |
|------|---------|-----------|--------|-------|-------------|----------|
| 1 day apart | **0.95** | 3.59 | 76.0 | 8.73 | 1.72 | 2.05 |
| 4 days apart | 2.76 | 3.48 | 68.7 | 8.96 | **1.74** | 2.09 |
| 9 days apart | 4.34 | 3.61 | 69.1 | 8.96 | **1.73** | 2.06 |
<!-- /BENCH:perf-new-days -->

### Date, Intl and Temporal

Microseconds per operation. `Date / Intl` is the shortest code with the same result, with one `Intl.DateTimeFormat` for
all dates; `–`: there is none.

<!-- BENCH:perf-platform -->
| Operation | kk-date | Date / Intl | Temporal |
|-----------|---------|-------------|----------|
| ISO text to milliseconds | 0.30 | **0.26** | 0.35 |
| milliseconds to ISO text | 0.65 | **0.58** | 1.16 |
| add 15 minutes | 0.17 | **0.06** | 0.91 |
| add 1 month in a timezone | **0.55** | – | 2.08 |
| format in a timezone, every 15 minutes | **0.38** | 1.69 | 2.04 |
| format in a timezone, 60,000 dates in 55 years | **0.39** | 1.70 | 2.02 |
| format in a timezone, 100 dates again and again | **0.14** | 1.66 | 1.99 |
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
- Parsing the same texts again and again: **4.5x faster** with `caching()` (0.99 µs → 0.22 µs)
- Parsing texts that hardly ever repeat: **2.4x slower** with `caching()` (1.03 µs → 2.46 µs) — leave it off for them
- Converting and formatting the same dates again (always cached, no setting): 0.38 µs → 0.14 µs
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
