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

(They make the package that npm gets, and measure it, not the source.)

Unless a test says otherwise, no date is formatted again while kk-date still has its text, so that no library is measured
on repeating answers. The offsets of a timezone are another matter: kk-date keeps them, and except for the 1000 consecutive
days and the [new days](#new-days), the tests go over the same days several times. That is what an application does that shows
dates of the same months all the time. A library is only compared where its results are those of Moment.js.

<!-- BENCH:perf-metrics -->
- **Single operations**: Moment.js takes 13.0x, Day.js 7.0x, and Luxon 16.4x as long (geometric mean of 29 tests)
<!-- /BENCH:perf-metrics -->

### 1000 Consecutive Days, 100 Operations a Day

<!-- BENCH:perf-seq -->
| Operation | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-----------|---------|-----------|--------|-------|-----------------------|
| **Date Creation & Formatting** | **78ms** | 766ms | 479ms | 586ms | **6.1x faster** than Day.js |
| **Time Operations** | **68ms** | 790ms | 325ms | 1664ms | **4.8x faster** than Day.js |
| **Timezone Conversions** | **235ms** | 1685ms | 12833ms | 3312ms | **7.2x faster** than Moment.js |
| **Complex Operations** | **127ms** | 1616ms | 736ms | 1831ms | **5.8x faster** than Day.js |
| **Overall** | 0.51s | 4.86s | 14.37s | 7.39s | **9.6x faster** than Moment.js |
<!-- /BENCH:perf-seq -->

### Single Operations

Microseconds per operation, over 20,000 days; `–`: the library has no such function or gives another result.

<!-- BENCH:perf-tests -->
| Group | Test | kk-date | Moment.js | Day.js | Luxon | vs Fastest Competitor |
|-------|------|---------|-----------|--------|-------|-----------------------|
| Parsing | `YYYY-MM-DD (ISO)` | 0.16 | 3.32 | 0.35 | 2.05 | **2.2x faster** than Day.js |
| Parsing | `YYYY-MM-DDTHH:mm:ss.SSSZ (ISO, UTC)` | 0.17 | 7.18 | 0.25 | 2.55 | **1.4x faster** than Day.js |
| Parsing | `YYYY-MM-DD HH:mm:ss` | 0.29 | 5.37 | 2.29 | 8.43 | **7.8x faster** than Day.js |
| Parsing | `DD.MM.YYYY` | 0.19 | 3.20 | 1.44 | 5.02 | **7.8x faster** than Day.js |
| Parsing | `DD.MM.YYYY HH:mm:ss` | 0.28 | 5.39 | 2.26 | 8.04 | **8.1x faster** than Day.js |
| Parsing | `DD-MM-YYYY` | 0.20 | 3.15 | 1.42 | 5.06 | **7.2x faster** than Day.js |
| Parsing | `YYYY.MM.DD HH:mm` | 0.24 | 4.62 | 1.93 | 7.15 | **7.9x faster** than Day.js |
| Parsing | `YYYYMMDD` | 0.17 | 1.81 | 1.28 | 3.89 | **7.4x faster** than Day.js |
| Parsing | `YYYY-MM` | 0.17 | 3.28 | 1.21 | 4.12 | **7.0x faster** than Day.js |
| Parsing | `HH:mm:ss` | 0.20 | 3.88 | 1.44 | 4.96 | **7.3x faster** than Day.js |
| Parsing | `D MMMM YYYY` | 0.86 | 15.6 | 1.51 | 7.49 | **1.8x faster** than Day.js |
| Parsing | `DD MMM YYYY` | 0.79 | 15.8 | 1.63 | 7.38 | **2.1x faster** than Day.js |
| Parsing | `dddd, DD MMMM YYYY` | 0.90 | 27.7 | – | 11.8 | **13.1x faster** than Luxon |
| Parsing | `MMMM YYYY` | 0.73 | 15.8 | 1.24 | 6.52 | **1.7x faster** than Day.js |
| Creating | `from a Date` | 0.07 | 0.39 | 0.11 | 0.34 | **1.5x faster** than Day.js |
| Creating | `from milliseconds` | 0.08 | 0.44 | 0.10 | 0.31 | **1.4x faster** than Day.js |
| Formatting | `YYYY-MM-DD` | 0.17 | 1.17 | 1.47 | 1.38 | **7.1x faster** than Moment.js |
| Formatting | `DD.MM.YYYY HH:mm:ss` | 0.21 | 1.56 | 1.87 | 1.95 | **7.4x faster** than Moment.js |
| Formatting | `dddd, DD MMMM YYYY` | 0.23 | 1.36 | 1.60 | 2.17 | **5.8x faster** than Moment.js |
| Comparing | `isBefore` | 0.18 | 1.08 | 0.81 | 0.84 | **4.6x faster** than Day.js |
| Comparing | `difference in days` | 0.19 | 2.22 | 0.70 | 10.7 | **3.8x faster** than Day.js |
| Comparing | `difference in months` | 0.44 | 5.16 | 7.11 | 7.06 | **11.7x faster** than Moment.js |
| Calculating | `add 5 days` | 0.14 | 1.25 | 1.03 | 2.89 | **7.4x faster** than Day.js |
| Calculating | `add 2 months` | 0.23 | 1.36 | 2.78 | 2.91 | **5.9x faster** than Moment.js |
| Calculating | `start of the day` | 0.15 | 0.95 | 0.66 | 1.22 | **4.5x faster** than Day.js |
| Calculating | `end of the month` | 0.22 | 0.92 | 1.04 | 6.55 | **4.2x faster** than Moment.js |
| Validating | `YYYY-MM-DD (strict)` | 0.03 | 3.54 | 3.30 | 5.37 | **112.4x faster** than Day.js |
| Timezone conversion | `to one timezone, formatted` | 0.28 | 2.84 | 52.2 | 6.70 | **10.3x faster** than Moment.js |
| Timezone conversion | `to 8 timezones, formatted` | 2.20 | 18.1 | 422.0 | 49.4 | **8.2x faster** than Moment.js |
<!-- /BENCH:perf-tests -->

### New Days

Microseconds to format a date in a timezone, on days that nobody has asked for before. kk-date asks `Intl` for the offsets
of four days at a time: once for four dates on consecutive days, but once for each date when they are four days apart, and
twice when they are nine. Then `Intl` alone is faster.

<!-- BENCH:perf-new-days -->
| Days | kk-date | Moment.js | Day.js | Luxon | Date / Intl | Temporal |
|------|---------|-----------|--------|-------|-------------|----------|
| 1 day apart | **0.68** | 2.83 | 42.5 | 6.46 | 1.19 | 1.60 |
| 4 days apart | 1.91 | 2.86 | 40.3 | 6.51 | **1.20** | 1.64 |
| 9 days apart | 2.89 | 2.86 | 40.2 | 6.51 | **1.20** | 1.63 |
<!-- /BENCH:perf-new-days -->

### Date, Intl and Temporal

Microseconds per operation. `Date / Intl` is the shortest code with the same result, with one `Intl.DateTimeFormat` for
all dates; `–`: there is none.

<!-- BENCH:perf-platform -->
| Operation | kk-date | Date / Intl | Temporal |
|-----------|---------|-------------|----------|
| ISO text to milliseconds | **0.17** | 0.18 | 0.26 |
| milliseconds to ISO text | 0.46 | **0.41** | 0.87 |
| add 15 minutes | 0.14 | **0.06** | 0.69 |
| add 1 month in a timezone | **0.39** | – | 1.67 |
| format in a timezone, every 15 minutes | **0.26** | 1.18 | 1.58 |
| format in a timezone, 60,000 dates in 55 years | **0.28** | 1.19 | 1.58 |
| format in a timezone, 100 dates again and again | **0.10** | 1.16 | 1.56 |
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
of more than 256 characters (for `isValid()` and the constructor, templates of more than 128) are calculated each time. A text of more than
100,000 characters (without the white space around it) is no date, nor is one of more than 128 with the name of a month in another language than
English (`23 Ağustos 2024 10:30` with a remark of 110 characters behind it). `isValid()` takes texts of up to 256 characters. So does the
constructor with a format.

One thing is up to you: `Intl` takes any text of the right form for a language (`de-x-1`, `de-x-2`), and V8 does not count the memory of its
formatters. A server that hands a language from its requests to `config({ locale })` or `toLocaleString()` should look it up in a list of its own
first. Timezones need no list: there are only as many as exist, however they are spelt.

## The First Call

Loading kk-date takes about 30 ms in Node.js, longer than Moment.js with its timezones (7 ms), Luxon (3 ms) and Day.js (2 ms). About 11 ms of it
are the first question of a program to `Intl.DateTimeFormat`, here for the timezone of the system; the others ask it later, if at all. Some answers
of `Intl` are needed only once, by the first call that depends on them:

| The first | takes about | and memory |
|-----------|-------------|------------|
| offset, or name of a month in English or the global language | a few ms | – |
| name of a month in another one of the 80 common languages | 0.1 s | 20 MB |
| word that is a name in none of them, in a text with a number (`Born: 23.08.2024`): 170 more languages are asked | 0.1 s more | 30 MB more |
| date with the words or in the order of a language (`23 de agosto de 2024`) | 5 to 20 ms more | – |
| remark behind a time that ends like the name of a timezone, but is not that of its own (`10:30 (lunch time)`) | 0.2 s, in a browser up to 1 s | 20 MB |

**Node.js prepares most of it on its own**: the offsets of the global timezone from a year ago to a year ahead, the names
of the global language, and those of the common languages. This starts a second after kk-date was loaded, so that it knows
the global settings, and goes in steps of about a millisecond with pauses of 30 times as long. After 7 to 10 seconds it is
done, and has taken 0.1 to 0.3 s of processor time and 10 to 15 MB of memory.

- While the process is busy it waits, and so it does in a function that sleeps between two requests (AWS Lambda).
- It does not keep a program running. One that ends within a second does not notice it at all.
- What it has not done yet, a call does itself. The results are the same.

**Nothing is prepared in** browsers, React Native, Cloudflare Workers, Deno and Bun: it could slow down the start of an
app, or use up the processor time a request may take. Neither is it in tests with fake timers, nor while Node.js builds a startup snapshot.

`prepare()` does this at a moment you choose, for the names of all 250 languages, in about 0.2 s and 50 MB in Node.js. (The words and orders
of dates are only prepared in English, the global language and the `locales` it is given: the first text in another one takes a few
milliseconds for each language that has its month. The names of timezones, for the last row of the table, are not prepared.) It also
takes other timezones and languages; each timezone adds half a millisecond and less than 0.1 MB:

```javascript
kk_date.prepare({ timezones: ['America/New_York'], locales: ['de'] }); // true
```

## The Optional Cache of Texts

`kk_date.caching({ status: true })` also remembers what texts stand for. **Use it only when the same texts come again and
again**, for example the same few dates in many rows. Looking up and storing a text that comes once costs more than
reading it:

<!-- BENCH:perf-cache -->
- Parsing the same texts again and again: **5.9x faster** with `caching()` (0.87 µs → 0.15 µs)
- Parsing texts that hardly ever repeat: **2.2x slower** with `caching()` (0.89 µs → 1.95 µs) — leave it off for them
- Converting and formatting the same dates again (always cached, no setting): 0.28 µs → 0.10 µs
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
`strict`, in another language, or on another day when it has no year (`'15 March'`), is a miss. A time alone and
`YYYY-MM-DD` are never stored when they have no format: reading them is faster.

**It stays small.** There are at most 10,000 entries (when it is full, the 2,000 go that were not used for the longest
time), and texts of more than 128 characters are not stored. That takes 3 to 4 MB of memory with ordinary texts, and
never more than about 8 MB. An entry is not used any longer than its time to live, and a timer removes what has expired
every 5 seconds. The timer does not keep a program running, and where timers are not allowed, as in Cloudflare Workers
outside of a request, the cache works without it.

## Recommendations

- **Give `kk_date` a timestamp or a `Date` when you have one.** They need no parsing.
- **Give the format of a text with the name of a month.** `'23 August 2024 10:30'` is read four times as fast with it, and
  `'23 de agosto de 2024'` more than 20 times. (A date in numbers takes 0.2 to 0.4 µs longer with its format. That is no reason to
  [leave it out](ADVANCED-USAGE.md#give-the-format).)
- **Do not parse a text twice**: `date.clone()` takes a fraction of the time.
- **When you measure, use different dates and call `format()`.** With one date again and again you measure the cache of
  formatted texts, and `tz()` alone only notes the timezone.
