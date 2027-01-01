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
- **Single operations**: Moment.js takes 12.1x, Day.js 6.6x, and Luxon 17.3x as long (geometric mean of 29 tests)
- **Slower** in "Timezone conversion: new days, 9 days apart" (Moment.js)
<!-- /BENCH:perf-metrics -->

### 1000 Consecutive Days, 100 Operations a Day

<!-- BENCH:perf-seq -->
| Operation | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-----------|---------|-----------|--------|-------|-----------------------|
| **Date Creation & Formatting** | **65ms** | 617ms | 408ms | 496ms | **6.3x faster** than Day.js |
| **Time Operations** | **57ms** | 655ms | 243ms | 1372ms | **4.3x faster** than Day.js |
| **Timezone Conversions** | **176ms** | 1444ms | 10533ms | 3102ms | **8.2x faster** than Moment.js |
| **Complex Operations** | **95ms** | 1331ms | 678ms | 1602ms | **7.1x faster** than Day.js |
| **Overall** | 0.39s | 4.05s | 11.86s | 6.57s | **10.3x faster** than Moment.js |
<!-- /BENCH:perf-seq -->

### Single Operations

Microseconds per operation, over 20,000 days; `–`: the library has no such function or gives another result.

<!-- BENCH:perf-tests -->
| Group | Test | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-------|------|---------|-----------|--------|-------|-----------------------|
| Parsing | `YYYY-MM-DD (ISO)` | 0.13 | 2.54 | 0.31 | 1.59 | **2.4x faster** than Day.js |
| Parsing | `YYYY-MM-DDTHH:mm:ss.SSSZ (ISO, UTC)` | 0.17 | 5.64 | 0.26 | 2.05 | **1.6x faster** than Day.js |
| Parsing | `YYYY-MM-DD HH:mm:ss` | 0.23 | 4.17 | 1.87 | 8.19 | **8.0x faster** than Day.js |
| Parsing | `DD.MM.YYYY` | 0.16 | 2.30 | 1.05 | 4.54 | **6.5x faster** than Day.js |
| Parsing | `DD.MM.YYYY HH:mm:ss` | 0.23 | 4.01 | 1.92 | 7.56 | **8.2x faster** than Day.js |
| Parsing | `DD-MM-YYYY` | 0.17 | 2.46 | 1.03 | 4.73 | **6.2x faster** than Day.js |
| Parsing | `YYYY.MM.DD HH:mm` | 0.22 | 3.47 | 1.58 | 6.64 | **7.3x faster** than Day.js |
| Parsing | `YYYYMMDD` | 0.15 | 1.25 | 0.96 | 3.43 | **6.4x faster** than Day.js |
| Parsing | `YYYY-MM` | 0.14 | 2.61 | 0.83 | 3.70 | **5.9x faster** than Day.js |
| Parsing | `HH:mm:ss` | 0.18 | 2.99 | 1.10 | 4.50 | **6.2x faster** than Day.js |
| Parsing | `D MMMM YYYY` | 0.48 | 12.7 | 1.07 | 6.95 | **2.2x faster** than Day.js |
| Parsing | `DD MMM YYYY` | 0.45 | 13.0 | 1.22 | 6.81 | **2.7x faster** than Day.js |
| Parsing | `dddd, DD MMMM YYYY` | 0.55 | 22.3 | – | 10.9 | **19.8x faster** than Luxon |
| Parsing | `MMMM YYYY` | 0.46 | 12.7 | 0.84 | 5.97 | **1.8x faster** than Day.js |
| Creating | `from a Date` | 0.06 | 0.35 | 0.08 | 0.31 | **1.5x faster** than Day.js |
| Creating | `from milliseconds` | 0.06 | 0.39 | 0.08 | 0.28 | **1.4x faster** than Day.js |
| Formatting | `YYYY-MM-DD` | 0.15 | 0.87 | 1.22 | 1.10 | **5.8x faster** than Moment.js |
| Formatting | `DD.MM.YYYY HH:mm:ss` | 0.20 | 1.21 | 1.68 | 1.63 | **6.0x faster** than Moment.js |
| Formatting | `dddd, DD MMMM YYYY` | 0.23 | 0.98 | 1.32 | 1.65 | **4.2x faster** than Moment.js |
| Comparing | `isBefore` | 0.17 | 0.91 | 0.68 | 0.72 | **4.0x faster** than Day.js |
| Comparing | `difference in days` | 0.19 | 1.76 | 0.56 | 8.33 | **3.0x faster** than Day.js |
| Comparing | `difference in months` | 0.41 | 3.98 | 5.53 | 5.71 | **9.7x faster** than Moment.js |
| Calculating | `add 5 days` | 0.11 | 0.86 | 0.80 | 2.30 | **7.3x faster** than Day.js |
| Calculating | `add 2 months` | 0.19 | 0.95 | 2.14 | 2.33 | **4.9x faster** than Moment.js |
| Calculating | `start of the day` | 0.11 | 0.72 | 0.50 | 1.00 | **4.6x faster** than Day.js |
| Calculating | `end of the month` | 0.19 | 0.69 | 0.81 | 5.32 | **3.5x faster** than Moment.js |
| Validating | `YYYY-MM-DD (strict)` | 0.03 | 2.73 | 2.92 | 4.97 | **107.3x faster** than Moment.js |
| Timezone conversion | `to one timezone, formatted` | 0.25 | 2.17 | 42.3 | 6.33 | **8.7x faster** than Moment.js |
| Timezone conversion | `to 8 timezones, formatted` | 2.07 | 14.1 | 318.8 | 47.9 | **6.8x faster** than Moment.js |
<!-- /BENCH:perf-tests -->

### New Days

Microseconds to format a date in a timezone, on days that nobody has asked for before. kk-date asks `Intl` for the offsets
of four days at a time: once for four dates on consecutive days, but once for each date when they are four days apart, and
twice when they are nine. Then `Intl` alone is faster.

<!-- BENCH:perf-new-days -->
| Days | kk-date | Moment.js | Day.js | Luxon | Date / Intl | Temporal |
|------|---------|-----------|--------|-------|-------------|----------|
| 1 day apart | **0.66** | 2.19 | 32.8 | 6.23 | 1.05 | 1.49 |
| 4 days apart | 1.69 | 2.16 | 33.4 | 7.06 | **1.06** | 1.50 |
| 9 days apart | 2.54 | 2.16 | 32.7 | 6.24 | **1.07** | 1.48 |
<!-- /BENCH:perf-new-days -->

### Date, Intl and Temporal

Microseconds per operation. `Date / Intl` is the shortest code with the same result, with one `Intl.DateTimeFormat` for
all dates; `–`: there is none.

<!-- BENCH:perf-platform -->
| Operation | kk-date | Date / Intl | Temporal |
|-----------|---------|-------------|----------|
| ISO text to milliseconds | 0.17 | **0.17** | 0.26 |
| milliseconds to ISO text | 0.42 | **0.39** | 0.74 |
| add 15 minutes | 0.11 | **0.04** | 0.72 |
| add 1 month in a timezone | **0.36** | – | 1.61 |
| format in a timezone, every 15 minutes | **0.26** | 1.03 | 1.47 |
| format in a timezone, 60,000 dates in 55 years | **0.26** | 1.05 | 1.49 |
| format in a timezone, 100 dates again and again | **0.08** | 1.03 | 1.47 |
<!-- /BENCH:perf-platform -->

## How It Works

- **Texts** are recognized by their length and separators and read character by character, without trying one format
  after the other.
- **Templates** are compiled once, so that combinations of your own are as fast as the predefined formats.
- **Formatting** calculates all fields from the instant and the offset with integers.
- **Offsets** come from `Intl`, which is slow. It is asked for the ends of blocks of four days. No two changes of an offset
  are that close in any timezone, so the offset in between is known, or there is one change to look for.
- **Names**, the texts of `fromNow()` and formatters are asked for once and kept. `toLocaleString()` needs one formatter for a language and a set
  of options, whatever the timezone is; only when the text names the timezone (`timeZoneName`, `timeStyle: 'full'` or `'long'`), and for `zzz`,
  there is one for each timezone and language. Up to 700 are kept. For the rest of a table that needs more, a text takes as long as with `Date`.

Everything that is kept has a limit, in number and in size, so the memory does not grow in processes that run for long: templates and texts
of more than 256 characters (in `isValid()` 128) are calculated each time. A text of more than 100,000 characters (without the white space around
it) is no date, nor is one of more than 128 with the name of a month in another language than English (`23 Ağustos 2024 10:30` with a remark of 110
characters behind it). `isValid()` takes texts of up to 256 characters.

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
| word next to a date before 1800 or after 2199, which could be an era (`Born: 23.08.1750`) | 0.1 to 0.3 s | 40 to 60 MB |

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
milliseconds for each language that has its month. The names of timezones and of eras, the last two rows of the table, are not prepared.) It also
takes other timezones and languages; each timezone adds half a millisecond and 0.2 MB:

```javascript
kk_date.prepare({ timezones: ['America/New_York'], locales: ['de'] }); // true
```

## The Optional Cache of Texts

`kk_date.caching({ status: true })` also remembers what texts stand for. **Use it only when the same texts come again and
again**, for example the same few dates in many rows. Looking up and storing a text that comes once costs more than
reading it:

<!-- BENCH:perf-cache -->
- Parsing the same texts again and again: **4.0x faster** with `caching()` (0.54 µs → 0.13 µs)
- Parsing texts that hardly ever repeat: **2.9x slower** with `caching()` (0.56 µs → 1.61 µs) — leave it off for them
- Converting and formatting the same dates again (always cached, no setting): 0.25 µs → 0.09 µs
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
