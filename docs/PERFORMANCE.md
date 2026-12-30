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
- **Single operations**: Moment.js takes 12.0x, Day.js 6.8x, and Luxon 17.4x as long (geometric mean of 29 tests)
- **Slower** in "Timezone conversion: new days, 9 days apart" (Moment.js)
<!-- /BENCH:perf-metrics -->

### 1000 Consecutive Days, 100 Operations a Day

<!-- BENCH:perf-seq -->
| Operation | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-----------|---------|-----------|--------|-------|-----------------------|
| **Date Creation & Formatting** | **64ms** | 623ms | 419ms | 522ms | **6.5x faster** than Day.js |
| **Time Operations** | **58ms** | 634ms | 257ms | 1399ms | **4.5x faster** than Day.js |
| **Timezone Conversions** | **219ms** | 1394ms | 10727ms | 3158ms | **6.4x faster** than Moment.js |
| **Complex Operations** | **110ms** | 1307ms | 674ms | 1656ms | **6.1x faster** than Day.js |
| **Overall** | 0.45s | 3.96s | 12.08s | 6.74s | **8.8x faster** than Moment.js |
<!-- /BENCH:perf-seq -->

### Single Operations

Microseconds per operation, over 20,000 days; `–`: the library has no such function or gives another result.

<!-- BENCH:perf-tests -->
| Group | Test | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-------|------|---------|-----------|--------|-------|-----------------------|
| Parsing | `YYYY-MM-DD (ISO)` | 0.13 | 2.59 | 0.31 | 1.67 | **2.4x faster** than Day.js |
| Parsing | `YYYY-MM-DDTHH:mm:ss.SSSZ (ISO, UTC)` | 0.17 | 5.76 | 0.26 | 2.07 | **1.6x faster** than Day.js |
| Parsing | `YYYY-MM-DD HH:mm:ss` | 0.24 | 4.14 | 1.93 | 8.19 | **8.2x faster** than Day.js |
| Parsing | `DD.MM.YYYY` | 0.16 | 2.30 | 1.04 | 4.52 | **6.5x faster** than Day.js |
| Parsing | `DD.MM.YYYY HH:mm:ss` | 0.23 | 3.99 | 1.94 | 7.50 | **8.3x faster** than Day.js |
| Parsing | `DD-MM-YYYY` | 0.16 | 2.46 | 1.05 | 4.65 | **6.4x faster** than Day.js |
| Parsing | `YYYY.MM.DD HH:mm` | 0.22 | 3.44 | 1.55 | 6.63 | **7.2x faster** than Day.js |
| Parsing | `YYYYMMDD` | 0.15 | 1.28 | 0.94 | 3.41 | **6.3x faster** than Day.js |
| Parsing | `YYYY-MM` | 0.14 | 2.62 | 0.83 | 3.67 | **5.8x faster** than Day.js |
| Parsing | `HH:mm:ss` | 0.19 | 2.99 | 1.12 | 4.52 | **6.0x faster** than Day.js |
| Parsing | `D MMMM YYYY` | 0.49 | 12.7 | 1.07 | 7.00 | **2.2x faster** than Day.js |
| Parsing | `DD MMM YYYY` | 0.47 | 12.8 | 1.23 | 6.82 | **2.6x faster** than Day.js |
| Parsing | `dddd, DD MMMM YYYY` | 0.57 | 21.9 | – | 11.6 | **20.4x faster** than Luxon |
| Parsing | `MMMM YYYY` | 0.46 | 12.6 | 0.84 | 6.03 | **1.8x faster** than Day.js |
| Creating | `from a Date` | 0.06 | 0.36 | 0.11 | 0.32 | **2.0x faster** than Day.js |
| Creating | `from milliseconds` | 0.06 | 0.40 | 0.11 | 0.29 | **1.8x faster** than Day.js |
| Formatting | `YYYY-MM-DD` | 0.16 | 0.88 | 1.25 | 1.16 | **5.4x faster** than Moment.js |
| Formatting | `DD.MM.YYYY HH:mm:ss` | 0.19 | 1.24 | 1.71 | 1.73 | **6.5x faster** than Moment.js |
| Formatting | `dddd, DD MMMM YYYY` | 0.24 | 0.99 | 1.37 | 1.74 | **4.1x faster** than Moment.js |
| Comparing | `isBefore` | 0.17 | 0.93 | 0.80 | 0.74 | **4.3x faster** than Luxon |
| Comparing | `difference in days` | 0.19 | 1.80 | 0.62 | 9.11 | **3.3x faster** than Day.js |
| Comparing | `difference in months` | 0.42 | 4.01 | 5.65 | 5.92 | **9.6x faster** than Moment.js |
| Calculating | `add 5 days` | 0.11 | 0.88 | 0.84 | 2.44 | **7.6x faster** than Day.js |
| Calculating | `add 2 months` | 0.20 | 0.97 | 2.18 | 2.43 | **5.0x faster** than Moment.js |
| Calculating | `start of the day` | 0.11 | 0.73 | 0.50 | 1.03 | **4.5x faster** than Day.js |
| Calculating | `end of the month` | 0.20 | 0.70 | 0.84 | 5.73 | **3.5x faster** than Moment.js |
| Validating | `YYYY-MM-DD (strict)` | 0.03 | 2.77 | 2.91 | 4.94 | **105.4x faster** than Moment.js |
| Timezone conversion | `to one timezone, formatted` | 0.25 | 2.18 | 43.0 | 6.60 | **8.6x faster** than Moment.js |
| Timezone conversion | `to 8 timezones, formatted` | 2.04 | 14.6 | 290.0 | 47.3 | **7.1x faster** than Moment.js |
<!-- /BENCH:perf-tests -->

### New Days

Microseconds to format a date in a timezone, on days that nobody has asked for before. kk-date asks `Intl` for the offsets
of four days at a time: once for four dates on consecutive days, but once for each date when they are four days apart, and
twice when they are nine. Then `Intl` alone is faster.

<!-- BENCH:perf-new-days -->
| Days | kk-date | Moment.js | Day.js | Luxon | Date / Intl | Temporal |
|------|---------|-----------|--------|-------|-------------|----------|
| 1 day apart | **0.63** | 2.17 | 33.0 | 6.23 | 1.05 | 1.50 |
| 4 days apart | 1.65 | 2.23 | 32.6 | 6.47 | **1.08** | 1.55 |
| 9 days apart | 2.57 | 2.17 | 32.4 | 6.25 | **1.07** | 1.54 |
<!-- /BENCH:perf-new-days -->

### Date, Intl and Temporal

Microseconds per operation. `Date / Intl` is the shortest code with the same result, with one `Intl.DateTimeFormat` for
all dates; `–`: there is none.

<!-- BENCH:perf-platform -->
| Operation | kk-date | Date / Intl | Temporal |
|-----------|---------|-------------|----------|
| ISO text to milliseconds | 0.17 | **0.17** | 0.26 |
| milliseconds to ISO text | 0.42 | **0.39** | 0.79 |
| add 15 minutes | 0.11 | **0.05** | 0.82 |
| add 1 month in a timezone | **0.36** | – | 1.70 |
| format in a timezone, every 15 minutes | **0.26** | 1.04 | 1.53 |
| format in a timezone, 60,000 dates in 55 years | **0.27** | 1.05 | 1.51 |
| format in a timezone, 100 dates again and again | **0.08** | 1.04 | 1.49 |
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
- Parsing the same texts again and again: **4.1x faster** with `caching()` (0.57 µs → 0.14 µs)
- Parsing texts that hardly ever repeat: **3.0x slower** with `caching()` (0.58 µs → 1.75 µs) — leave it off for them
- Converting and formatting the same dates again (always cached, no setting): 0.26 µs → 0.08 µs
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
