# Contributing Guide

## Setup

Node.js 22 or later is needed.

```bash
git clone https://github.com/kentkartlab/kk-date.git   # or your fork
cd kk-date
npm ci
npm test
```

| Command | |
|---------|---|
| `npm test` | all tests |
| `npm run test:coverage` | all tests in three timezones of the system; fails when none of them runs a part of the code |
| `npm run lint` | lint (Biome) |
| `npm run format` | check the formatting |
| `npm run lint:fix` | fix both |
| `npm run build` | makes the package for npm, in `build/package` |
| `npm run test:package` | the tests with the code of the package |
| `npm run benchmark`, `npm run benchmark:days` | [benchmarks](PERFORMANCE.md#benchmarks), of the package |

The package has the files of the source under the same names. Their code is without comments and superfluous white space (nearly half of its size),
and `package.json` has only what applications need. Nothing else is changed: every name stays, and every piece of code stays in its line, so that an
error in an application names the line of the source. A file is in the package when `files` in `package.json` names it. How big the package may be is
a limit in `test/package-build.test.js`.

## Making a Change

1. For a new feature, open an issue first.
2. Write the test and see it fail, then the code. The [Testing Guide](TESTING-GUIDE.md) says what a test has to look like.
3. Update what users see: the types (`index.d.ts`), the documentation and `CHANGELOG.md`, in the section of the version that
   will be released. The examples in the documentation are tests.
4. Run `npm run lint:fix` and `npm test`.
5. Open a pull request against `dev`. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/)
   (`fix(parse): …`, `feat: …`). Whether the version has to be changed is described in
   [Versioning & Releases](VERSIONING.md).

What kk-date promises, so a change must not break it:

- An input that is no date throws: `'Invalid Date'`, or `'Invalid format ! … !'` when it does not fit the format that was given. A method that
  throws leaves the instance as it was.
- Only the methods that change a date write to the instance. What `format()` calculates is kept elsewhere.
- The same input with the same settings gives the same result on every machine, whatever the language of its system is. The
  data of the timezones and the names of a language are those of the engine: where it has no names of a language, a text in
  it is invalid, never another date, and what is displayed is in the global language or in English
  (`src/locale/resolve.js`).
- There are no dependencies.
- What the [API Reference](API-REFERENCE.md) and `index.d.ts` describe stays as it is, and `require('kk-date')` is the only way to it. The other
  files of the package are parts of the library: what the library does not use itself is removed, also when somebody could reach it.

## Source

```
index.js              entry point
constants.js          formats, global settings, shared caches
nope-redis.js         the optional cache of texts
index.d.ts            types
src/
  kk-date.js          the class, the global settings, the static functions
  immutable.js        kk_date.immutable
  prepare.js          kk_date.prepare(), and its start on its own in Node.js
  core/               small helpers, the settings of an instance, the messages of wrong arguments, how Intl and the clock are asked
  calendar/           arithmetic with years, months and days
  locale/             names of months, weekdays and eras, the order of a date in a language, fromNow() and toLocale…String()
  timezone/           offsets, wall clocks (all rules for clock changes), information, names
  math/               add() and set(), periods, months, durations
  validate/           isValid()
  format/             templates, formatting, cache of formatted texts
  parse/              texts, Temporal, objects of other libraries, options
benchmarks/           comparisons with the other libraries, Date, Intl and Temporal
scripts/              the package, coverage, the numbers in the documentation, generated tables
test/                 see the Testing Guide
```

- Modules never require each other in a circle, and only `src/kk-date.js` knows the class.
- Everything about clock changes goes through `src/timezone/wall-clock.js`. Calculate on the wall clock and convert the
  result back; never subtract an offset that was read at another instant.
- The timezone of the system can change at any time. Read it from `system` (`src/timezone/system.js`), never copy it. A public
  function that depends on a timezone starts with `effectiveTimezone(this)`, or with `followSystemTimezone()`.
- Texts are never given to `Date`: apart from the ISO format, each engine reads them in its own way.
  `src/parse/date-text.js` reads what no template claims, like V8 does, and `src/parse/text-rules.js` rejects what does not
  really name a date.
- Dates in the order and with the words of a language (`'23 de agosto de 2024'`) are read by `src/parse/word-order.js`, with
  patterns `Intl` is asked for (`src/locale/date-patterns.js`). A pattern has to account for every word and sign of a text.
  Before `Intl` is asked for another combination of parts, try it in every language in a process of its own: V8 ends the
  process for some (a short month with a year alone in Scottish Gaelic).
- Notations without spaces (`'2024-Ağu-23'`, `'23Ağu2024'`) are read with the English name of the month instead: `withEnglishMonth()` in
  `src/parse/text-date.js`. So one that is new in English works in every language, and a test for it takes all twelve months of a language.
- `src/locale/min-weekdays.js` (the names of `dd` that `Intl` does not have) is generated from CLDR by
  `scripts/generate-min-weekdays.js`. Run it again for a new version of CLDR.
- `src/locale/other-names.js` (the names of months and weekdays Moment.js and Day.js write and `Intl` does not) is generated by
  `scripts/generate-other-names.js`. A name is only in it when it can mean nothing else. Run it again for a new version of the two or of CLDR.
- `src/timezone/daylight-exceptions.js` is made from the IANA time zone database by `scripts/generate-daylight-exceptions.js`. Run it again when a
  timezone has changed its rules, as its comment says. The standard time of a few summers, which the offsets do not tell, is written by
  hand from the column STDOFF of the database: `STANDARD_OFFSETS` in `src/timezone/info.js`. `test/timezone-database.test.js` compares
  both with `test/fixtures/iana-periods.json`, which needs the periods of the new version as well. No script makes this file, as it must not depend on
  kk-date:
  1. Bring the source of the database into the form "rearguard" (`awk -v DATAFORM=rearguard -f ziguard.awk europe`, and so on: the files of the
     continents, `etcetera` and `backward`).
  2. Read its lines `Rule`, `Zone` and `Link` with a small program, by the rules in the manual of `zic`: for each name the periods from 1900 to
     2027, with their offset, the column STDOFF and whether they are daylight saving time. Write them as `format` in the fixture says.
  3. Compile the same files with `zic -b fat`. The offsets and the flag of daylight saving time in them have to be those of your periods.
  4. Format the file (`npx biome format --write test/fixtures/iana-periods.json`), and name in `OTHER_DATA` of the test what the engines do not know
     yet.
- What `Intl` is asked for is kept, in a cache with a limit. `test/calculated-once.test.js` counts the calls.
- `Intl` and `Date` can be mocks of a test, or fail for a moment: `src/core/intl.js`. A formatter is made with `dateTimeFormat()`, what is
  kept is in a `mapOfAnswers()` (or forgotten in `onIntlForgotten()`), and a question `Intl` can say no to goes through `askIntl()`, because it
  throws the same error without memory. Only `Intl.RelativeTimeFormat` is compared by `fromNow()` itself: in React Native it is a polyfill, and no
  other call has to look for a change there. `Intl` is given instants as numbers, because a `Date` can be that of a test.
- All files are loaded at the start, and none later: in a test of an application, `jest.resetModules()` can come in between, and a file that is loaded
  then has settings of its own. So it has to be quick to load. A regular expression with the letters of all languages (`\p{L}`) is made when it is
  first used, with `late()` of `src/core/letters.js`: written as `/…/`, V8 makes its list of letters twice while kk-date is loaded.
  `test/loading.test.js` finds those that are not.
- A wrong unit or amount has the same message everywhere: `src/core/errors.js`.
- Style is what Biome makes of it: tabs, single quotes, 150 columns. Names are written `likeThis`, and constants `LIKE_THIS`; names `like_this` are
  only those of `constants.js` and of what other programs can reach (`temp_config`, `is_strict`). Character codes and lengths
  of time have names, too: `src/core/characters.js` and `src/core/numbers.js`.
- Functions are short, unless a benchmark says otherwise: `_formatterCore()` is one long `switch`, because it is slower
  in parts.

## Reporting a Bug

Please include the version of kk-date and of Node.js or the browser, the timezone of the system, your global settings
(what you pass to `kk_date.config()`), and the shortest code that shows it, with the result you expect.
