# Testing Guide

How the tests of kk-date are run and written. (For tests of your own application see
[Advanced Usage](ADVANCED-USAGE.md#testing-code-that-uses-kk-date).)

## Running

```bash
npm test                                   # everything
npx jest test/timezone.test.js             # one file
npx jest -t "strict"                       # tests with this in their name
npm run test:coverage                      # with coverage, in three timezones of the system; all of the code has to run
npm run test:package                       # with the code of the package, but for the tests about the text of the source
TZ=America/New_York npm test               # with another timezone of the system
LC_ALL=tr_TR.UTF-8 npm test                # with another language of the system (Windows has a setting for it instead)
npx jest --randomize                       # the tests of each file in random order
```

(They also start `npm` and `bash`; the images of Node.js with Alpine Linux do not have the latter.)

Every test has to pass in every timezone and language of the system, on every day of the year, in any order and alone (`-t`). (`TZ` has to be
the id of a timezone, `Asia/Tokyo`: with `JST`, `Date` is in UTC, and `Intl`, from which the tests take the name, says otherwise.) Pull
requests run all of them in 18 timezones, on Node.js 22.0.0, 22, 24 and 26, on Windows, and with the code of the package
(`.github/workflows/pr-checks.yml`). When only documents (`*.md`) have changed since the last commit that has passed, only the tests that read one run.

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
  Whether it grows with the square of the length is seen by comparing a text with a quarter of it (`test/helpers/growth.js`): it takes four times
  as long, or sixteen times, on every machine.

### Independent of the machine

- Pin the global timezone (`kk_date.config({ timezone })`) and restore it afterwards.
- What depends on the timezone of the **system** runs in a process of its own with `runInZone()`
  (`test/helpers/run-in-zone.js`), and so does what depends on its language (`LC_ALL`).
- What depends on the current date uses fake timers. That includes every time without a date (`'14:30'`) and every date
  without a year: on some days a timezone has no midnight, or an hour twice. `pinToOrdinaryDay()` (`test/helpers/ordinary-day.js`)
  takes a day on which no clock changes. Another library can depend on it as well: `dayjs.tz()` starts with the offset of
  today, so it reads a time that occurs twice in one way in summer and in another one in winter. Moment completes a text with
  today: whether it takes week 53 without a year depends on the year in which the test runs, and day 31 on the month.
- kk-date forgets what `Intl` has said when another one is in its place, or the one of a test is gone. A test about what is kept
  after an error leaves the failing one there until it has asked again, and makes its functions once: with a new one for each
  look at `supportedLocalesOf`, nothing would be kept at all, and nothing noticed.
- The settings and caches of the library stay as the test before left them. A test that needs a library nobody has
  configured loads a copy of its own (`jest.isolateModules()`).
- Names, offsets and the list of timezones are data of the engine and differ between versions of Node.js: ask `Intl` what to
  expect (`test/helpers/offset-in-intl.js`). moment-timezone has data of its own, which are newer than those of Node.js 22.0.
- What an earlier call may have spoilt is asked of a copy nobody has used: `test/helpers/fresh-copies.js` loads one in a millisecond, in a process
  of its own.
- `test/helpers/temporal.js` has the polyfill of Temporal, and the engine's own where there is one (Node.js 26).
- `engineWithLanguages()` (`test/helpers/engine-with-languages.js`) makes `Intl` that of an engine without the data of most languages.
- A test also has to pass with the data of the next version of `Intl`: try it with a nightly build of Node.js from time to time. What `Intl` writes there
  in a language few dates are written in, and kk-date does not read, is listed in `test/helpers/names-not-read.js`, each with the question to `Intl`
  that tells whether the engine has it.

### The same question a thousand times

An error most often has relatives: another token, another month, another timezone. A test that asks for all of them needs an answer from
elsewhere for each. Two second implementations have it, written from the definitions in this documentation. They share nothing with `src/`, and
they are simple instead of fast:

- `test/helpers/calendar-model.js`: the calculations, and the tokens that print numbers. The offsets are those of `Intl`, the calendar is that of
  `Date.UTC()`. It says what to expect where Temporal has other rules (a month that ends on the last day of a shorter one, an hour that ends at a
  change of the clocks). `compareWithModel()` in `test/helpers/compare-with-model.js` asks both for every method and unit, `comparisons()` counts and
  keeps the first ones that differ.
- `test/helpers/strict-model.js`: strict `isValid()`. It divides a text among the tokens of a template in every way there is, and also writes the
  texts. `test/helpers/token-pairs.js` puts any two tokens next to one another.

For other tests of this kind:

- `test/helpers/mixed-questions.js` has texts, templates and settings of all kinds, for two ways to the same answer.
- `test/helpers/guide-tables.js` reads the tables in the guides for migrating, and `test/helpers/compare-tables.js` runs both sides of their rows for
  hundreds of dates. (Day.js has the right times only in the timezone of the system: `runInZone()`.)
- `test/helpers/month-in-date.js` has the names of months and weekdays as `Intl` writes them in a date and alone, in any language.

## Contracts

Some files hold behavior in place that must not change by accident:

- `test/format-parity.test.js` with `test/fixtures/format-parity.json`: the output of `format()`. New entries can be added;
  existing ones are only changed together with an intended change of the output. `scripts/generate-format-fixtures.js`
  overwrites the whole file.
- `test/timezone-database.test.js` with `test/fixtures/iana-periods.json`: offset, `isDST`, `standardOffset` and `daylightOffset` of every
  timezone at every change from 1900 to 2027. The fixture is made from the source of the IANA database, never with kk-date; its version
  is in the file. An engine with other data is compared with its own offsets, and the test names or counts what is different.
  `test/daylight-saving-time.test.js` asks for the days between the changes, too (both read the file with `test/helpers/iana-periods.js`).
- `test/versions-of-the-timezone-data.test.js`: is kk-date wrong, or has the engine other data? Every change of the clocks from 1900 to 2037, with the
  offsets of the engine (`Intl`, Temporal), where no difference is allowed, and with those of moment-timezone, where an answer may only differ when
  its offsets do. The name of the test and the message of a failure have both versions in them.
- `test/limits-of-all-tables.test.js`: every variable of `src/` that holds something, while no call is ever repeated. A new table that grows is
  found without being named in the test; with its limit it belongs in the list there, and the limit itself in `test/helpers/limits-of-the-tables.js`.
- `test/source.test.js`: rules for the source that the linter does not know. Every name that is exported is used, `Intl` is asked in one place, names
  are written in one way. And for the tests: none is left out, and none reads the clock while its file is loaded.
- `test/format-in-three-ways.test.js`: a predefined format is checked by `isValid()`, compiled like any other template, and read by the constructor. A
  correction in one of the three has to be made in the others.
- `test/second-implementation.test.js` and `test/calculation-laws.test.js`: every method that calculates, with every unit, next to the changes of
  the clocks, for the instance, the option, the global timezone and that of the system, in all the years a `Date` can hold. A new unit or method
  belongs in `compareWithModel()`. An intended change of a rule is made in the second implementation as well, from its definition.
- `test/token-pairs.test.js`, `test/random-templates.test.js` and `test/tokens-of-is-valid.test.js`: what strict `isValid()` takes and refuses for
  every token, and for any two of them. A new token belongs in `test/helpers/strict-model.js`. `test/names-side-by-side.test.js` has names with the
  letters of another token next to them, in every language: none may become the name of another day.
- `test/parse-behavior-lock.test.js`: how texts without a format are read.
- The files `test/every-….test.js`: each word, sign, timezone and notation a pattern or a table in `src/parse/` lists is in a text that is read, or
  refused, only because of it. Who adds a word to such a list adds a row there, with a date that does not come from kk-date.
  `test/every-value-in-a-notation.test.js` has the first and the last value of every field and the ones next to them, for each notation of a program.
- `test/refused-and-read.test.js`: a text that has to be invalid stands next to one that differs in one place and is read, because the message is the
  same for every reason. A new rule that refuses something gets such a pair.
- `test/ten-applications.test.js`: small programs with the whole way of a date through them, from a text that comes in to one that goes out and is read
  back, in several timezones and languages, with and without the cache.
- `test/upgrading-to-6.test.js` with `test/helpers/changes-since-5.2.js`: the tables of [Upgrading to 6](UPGRADING-TO-6.md). What 5.2.0 gave was
  copied from a run of it. A new row is run with the published version first.
- `test/package-contents.test.js`: the files that are published are those the library loads.
- `test/docs.test.js`: the documentation. Every ` ```javascript ` block in `README.md` and `docs/` is run, and a line that ends
  with a comment such as `// '2024-08-23'`, `// 2 (remark)` or `// throws 'Invalid Date'` has to give this value. Links, the
  completeness of the [API Reference](API-REFERENCE.md) and the tables of tokens and formats are checked, too. Code
  that cannot run there goes in blocks named `js`. How many values each document has at least is in the test: a new document with examples needs a
  number there.
- `test/prose.test.js` with the tables in `test/prose/`: the examples in the sentences of the documentation and of the newest section of the
  changelog. A table has a row for each part of a sentence with examples, and what it says about them: whoever writes or changes such a sentence
  adds a row. (`whereCalled()` is for names that Node.js 22.0 does not have yet.) For a new version, `test/prose/changelog.js` starts again.
- The rest of the documentation over everything it is about: its numbers (`test/documented-limits.test.js`), what it says of every error, language and
  timezone (`test/documented-promises.test.js`), its functions (`test/recipes.test.js`), the tables of the guides for migrating
  (`test/migration-guides.test.js`, `test/migration-tables.test.js`) and its code for TypeScript (`test/types-of-the-documents.test.js`).
