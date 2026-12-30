# Testing Guide

How the tests of kk-date are run and written. (For tests of your own application see
[Advanced Usage](ADVANCED-USAGE.md#testing-code-that-uses-kk-date).)

## Running

```bash
npm test                                   # everything
npx jest test/timezone.test.js             # one file
npx jest -t "strict"                       # tests with this in their name
npm run test:coverage                      # with coverage, in three timezones of the system (scripts/coverage.js)
TZ=America/New_York npm test               # with another timezone of the system
LC_ALL=tr_TR.UTF-8 npm test                # with another language of the system (Windows has a setting for it instead)
npx jest --randomize                       # the tests of each file in random order
```

(They also start `npm` and `bash`; the images of Node.js with Alpine Linux do not have the latter.)

Every test has to pass in every timezone and language of the system, on every day of the year, in any order and alone (`-t`). (`TZ` has to be
the id of a timezone, `Asia/Tokyo`: with `JST`, `Date` is in UTC, and `Intl`, from which the tests take the name, says otherwise.) Pull
requests run all of them in 18 timezones, on Node.js 22.0.0, 22, 24 and 26 and on Windows (`.github/workflows/pr-checks.yml`), and the
tests of the fallback for Hermes in jobs of their own.

A new test most often fails there for one of three reasons: the clocks of a timezone change between its dates (Chile in September), Node.js 22.0.0
has other names and signs for some languages, or a text has the name of a timezone in the language of the system (`toString()`). Run the
changed files with `TZ=America/Santiago`, with Node.js 22.0.0 and with another `LC_ALL` before you push.

## Writing

### A test has to be able to fail

A test that passes whatever the code does hides errors.

- **See it fail.** Write the test of a bug before the fix. For a new test of existing code, break the code on purpose and
  see that the test notices.
- **Make sure the test reaches the rule.** Another limit can come first: a text of 148 characters says nothing about the rule for texts of
  more than 24 words when nothing over 128 characters is looked at. Expect this as well (`expect(text.length).toBeLessThan(128)`).
- **After rewriting code, put small mistakes into the changed lines**, one at a time (`===` to `!==`, `59` to `60`, a line less), and look at
  each one that no test notices: it either changes no result, or a test is missing.
- **Expect exact results.** `toMatch(/\d+ minutes ago/)`, `typeof x === 'string'` or `not.toThrow()` accept almost any wrong
  answer.
- **When a test fails, suspect the code first.** Change the expectation only when it is wrong itself, and say why.
- **Take expected values from elsewhere**: moment, Luxon, Temporal, `Intl`, or the calendar. Never copy what kk-date prints.
  The other libraries have errors, too: moment-timezone shows a time that a clock change skips.
- **Make sure there is something to compare.** When the inputs are generated or filtered, also expect how many there are. A
  test without any assertion fails (`test/helpers/require-assertions.js`).
- **Count instead of measuring time.** `countIntlCalls()` shows that a cache works; a time limit fails on a slow machine and
  proves nothing on a fast one. Where only the time can tell, as for a pattern that never ends, take the time of the
  processor (`process.cpuUsage()`) and a limit far from both.
  Whether it grows with the square of the length is seen by comparing a text with a quarter of it: it takes four times as long, or sixteen
  times, on every machine.

### Independent of the machine

- Pin the global timezone (`kk_date.config({ timezone })`) and restore it afterwards.
- What depends on the timezone of the **system** runs in a process of its own with `runInZone()`
  (`test/helpers/run-in-zone.js`), and so does what depends on its language (`LC_ALL`).
- What depends on the current date uses fake timers. That includes every time without a date (`'14:30'`) and every date
  without a year: on some days a timezone has no midnight, or an hour twice. `pinToOrdinaryDay()` (`test/helpers/ordinary-day.js`)
  takes a day on which no clock changes. Another library can depend on it as well: `dayjs.tz()` starts with the offset of
  today, so it reads a time that occurs twice in one way in summer and in another one in winter.
- The settings and caches of the library stay as the test before left them. A test that needs a library nobody has
  configured loads a copy of its own (`jest.isolateModules()`).
- Names, offsets and the list of timezones are data of the engine and differ between versions of Node.js: ask `Intl` what to
  expect (`test/helpers/offset-in-intl.js`). moment-timezone has data of its own, which are newer than those of Node.js 22.0.
- `test/helpers/temporal.js` has the polyfill of Temporal, and the engine's own where there is one (Node.js 26).

## Contracts

Some files hold behavior in place that must not change by accident:

- `test/format-parity.test.js` with `test/fixtures/format-parity.json`: the output of `format()`. New entries can be added;
  existing ones are only changed together with an intended change of the output. `scripts/generate-format-fixtures.js`
  overwrites the whole file.
- `test/timezone-database.test.js` with `test/fixtures/iana-periods.json`: offset, `isDST`, `standardOffset` and `daylightOffset` of every
  timezone at every change from 1900 to 2027. The fixture is made from the source of the IANA database, never with kk-date; its version
  is in the file. An engine with other data is compared with its own offsets, and the test names or counts what is different.
- `test/parse-behavior-lock.test.js`: how texts without a format are read.
- `test/package-contents.test.js`: the files that are published are those the library loads.
- `test/docs.test.js`: the documentation. Every ` ```javascript ` block in `README.md` and `docs/` is run, and a line that ends
  with a comment such as `// '2024-08-23'`, `// 2 (remark)` or `// throws 'Invalid Date'` has to give this value. Links, the
  completeness of the [API Reference](API-REFERENCE.md) and the tables of tokens and formats are checked, too. Code
  that cannot run there goes in blocks named `js`. How many values each document has at least is in the test: a new document with examples needs a
  number there.
