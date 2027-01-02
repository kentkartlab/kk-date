# Advanced Usage

- [Dates without a Time: Ages, Passes, Loops](#dates-without-a-time-ages-passes-loops)
- [Times without a Date: Hours of Work, Night Shifts](#times-without-a-date-hours-of-work-night-shifts)
- [What Repeats: Payments, Appointments](#what-repeats-payments-appointments)
- [Reports by Day, Week or Month](#reports-by-day-week-or-month)
- [Service Days of a Timetable](#service-days-of-a-timetable)
- [Timezone of the User in a Server](#timezone-of-the-user-in-a-server)
- [Checking Input](#checking-input)
- [Counting Working Days](#counting-working-days)
- [Testing Code that Uses kk-date](#testing-code-that-uses-kk-date)
- [Coming from Other Libraries](#coming-from-other-libraries)

> The results in the examples are those with the global timezone UTC (`kk_date.setTimezone('UTC')`).

## Dates without a Time: Ages, Passes, Loops

A date without a time is the first moment of that day. In Egypt, Lebanon, Chile, Cuba and on the Azores the clocks go forward at midnight, and one
day a year begins at 01:00 there; so it was in Brazil, Iran, Jordan and other countries, and until 1964 in Turkey. What is calculated from such a day
keeps 01:00, as in Luxon and Temporal, and compared with a day that begins at 00:00 it is an hour too late:

```javascript
kk_date.setTimezone('Africa/Cairo');
const day = new kk_date('2026-04-20');
const days = [];
for (; day.isSameOrBefore('2026-04-30'); day.add(1, 'days')) {
	days.push(day.format('DD'));
}
days.length;                                                   // 10 (on 24 April it became 01:00, and 30 April is missing)
new kk_date('2026-04-20').diff_range('2026-04-30', 'days').length; // 11
```

- **A loop over days**: compare the days and not the instants, here with `day.isSameOrBefore('2026-04-30', 'days')`. Then it has all 11.
- **The days between two dates**: `diff_range()`. **The first moment of the next day**: `endOf('days').add(1, 'milliseconds')`.
- **Ages, and passes counted in days, months or years**: read both dates in UTC, where every day has a midnight. They have to be texts. An
  instance keeps its instant, and when it is 01:00 in Istanbul, UTC still has the day before.

```javascript
kk_date.setTimezone('America/Sao_Paulo');
new kk_date('2008-10-19').diff('2026-10-19', 'years'); // 17 (born on a day that began at 01:00)

function ageOn(birthday, day) {
	return new kk_date(birthday, { timezone: 'UTC' }).diff(new kk_date(day, { timezone: 'UTC' }), 'years');
}
ageOn('2008-10-19', '2026-10-19'); // 18
ageOn('2008-10-19', '2026-10-18'); // 17

const now = new kk_date('2026-10-19 01:00');                     // new kk_date()
ageOn('2008-10-19', now.format('YYYY-MM-DD'));                   // 18 (in Sao Paulo)
ageOn('2008-10-19', now.tz('America/Lima').format('YYYY-MM-DD')); // 17 (it is 23:00 there, on the evening before)
```

  Who was born on 29 February is a year older on 28 February in the other years, as in Moment.js and Day.js: `ageOn('2004-02-29', '2022-02-28')`
  is 18. Where the law says 1 March, compare the texts:

```javascript
const ageFromMarch = (birthday, day) => day.slice(0, 4) - birthday.slice(0, 4) - (day.slice(5) < birthday.slice(5) ? 1 : 0);

ageFromMarch('2004-02-29', '2022-02-28'); // 17
ageFromMarch('2004-02-29', '2022-03-01'); // 18
```

- **A business day that ends at 04:00**: take the hour, not four hours less, which is another day after the clocks have changed.

```javascript
kk_date.setTimezone('Europe/London');
function businessDay(instant) {
	const date = new kk_date(instant);
	return (date.get('hours') < 4 ? date.add(-1, 'days') : date).format('YYYY-MM-DD');
}
businessDay('2026-10-25T03:30:00Z'); // '2026-10-24' (03:30 in London)
businessDay('2026-10-25T04:00:00Z'); // '2026-10-25'
```

## Times without a Date: Hours of Work, Night Shifts

A time alone is one of today, in the global timezone, and two of them are as far apart as they are today. On the day the clocks go forward it is two
hours from `'01:00'` to `'04:00'` in Berlin, and four when they go back. And the end of a night lies before its start:

```javascript
new kk_date('22:00').diff('06:00', 'hours');         // -16 (both are today)
new kk_date('23:30').isBetween('22:00', '06:00');    // false
```

For hours that do not belong to a certain day, read the times in UTC, where every day has 24 hours, and let the end be on the next day when it is
the earlier time:

```javascript
function hoursBetween(start, end) {
	const [from, to] = [start, end].map((time) => new kk_date(time, { timezone: 'UTC' }));
	return from.diff(to.isBefore(from) ? to.add(1, 'days') : to, 'hours', true);
}
hoursBetween('01:00', '04:00'); // 3 (on every day of the year)
hoursBetween('08:45', '17:15'); // 8.5
hoursBetween('22:00', '06:00'); // 8

// whether it is a time between two others: as texts, without any date
const isBetweenTimes = (time, start, end) => (start < end ? start <= time && time < end : start <= time || time < end);
isBetweenTimes(new kk_date('2026-03-28 23:30').format('HH:mm'), '22:00', '06:00'); // true
```

For the hours somebody has really worked, the day counts. Read both times with their dates, in the timezone of the place:

```javascript
const shift = (start, end) => new kk_date(start).diff(end, 'hours', true);
kk_date.setTimezone('Europe/Berlin');
shift('2026-03-21 22:00', '2026-03-22 06:00'); // 8
shift('2026-03-28 22:00', '2026-03-29 06:00'); // 7 (the clocks went forward that night)
shift('2026-10-24 22:00', '2026-10-25 06:00'); // 9
```

A time that occurs twice in such a night is the first one, unless [`disambiguation`](TIMEZONE-GUIDE.md#times-that-occur-twice-or-never) says
otherwise.

## What Repeats: Payments, Appointments

Count from the first date, not from the last one. A month that is too short, and an hour that is skipped, otherwise change all dates behind it,
without an error:

```javascript
new kk_date('2026-01-31').add(1, 'months').add(1, 'months').format('YYYY-MM-DD'); // '2026-03-28'
new kk_date('2026-01-31').add(2, 'months').format('YYYY-MM-DD');                  // '2026-03-31'
new kk_date('2026-01-31').diff_range('2026-04-30', 'months');                     // ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']

kk_date.setTimezone('Europe/Berlin'); // on 29 March 2026, 02:00 was followed by 03:00
const night = () => new kk_date('2026-03-28 02:30');
night().add(1, 'days').add(1, 'days').format('DD.MM. HH:mm'); // '30.03. 03:30'
night().add(2, 'days').format('DD.MM. HH:mm');                // '30.03. 02:30'
```

The last day of a month stays the last one with `endOf('months')` behind the step: `add(1, 'months')` on 28 February is 28 March.

## Reports by Day, Week or Month

`diff_range()` counts from the date it is called on. For the weeks or months a report has a row for, begin with `startOf()`: otherwise the last one is
missing whenever the end lies earlier in its month than the start.

```javascript
new kk_date('2026-01-15').diff_range('2026-03-10', 'months', 'YYYY-MM');                   // ['2026-01', '2026-02'] (15 March is after the end)
new kk_date('2026-01-15').startOf('months').diff_range('2026-03-10', 'months', 'YYYY-MM'); // ['2026-01', '2026-02', '2026-03']

function rowsOf(start, end, unit, template) {
	return new kk_date(start).config({ weekStartDay: 1 }).startOf(unit).diff_range(end, unit, template);
}
rowsOf('2025-12-31', '2026-01-12', 'weeks', 'GGGG-[W]WW'); // ['2026-W01', '2026-W02', '2026-W03']
```

The row of a date is what the same template prints for it: `'GGGG-[W]WW'` for weeks from Monday on, `'YYYY-MM'` for months, `'YYYY-[Q]Q'` for
quarters. The dates have to be in the timezone of the report: with `tz()`, or as the global one. Read with this template, a row is its first day:

```javascript
new kk_date('2026-W02', 'GGGG-[W]WW').format('YYYY-MM-DD'); // '2026-01-05'
new kk_date('2026-Q3', 'YYYY-[Q]Q').format('YYYY-MM-DD');   // '2026-07-01'
```

## Service Days of a Timetable

Timetables (GTFS) write the trips after midnight with the hours 24-29 of the day before. kk-date reads them:

```javascript
new kk_date('2026-12-22 25:30:00').format('YYYY-MM-DD HH:mm'); // '2026-12-23 01:30'
new kk_date('20261222 25:30:00', 'YYYYMMDD HH:mm:ss').format('YYYY-MM-DD HH:mm'); // '2026-12-23 01:30' (the day as in GTFS)
new kk_date('2026-12-22 30:00:00');                            // throws 'Invalid Date'
```

The service day is not part of the result. Where it matters, store it next to the time, for example as the seconds since
the start of the service day; this also covers hours after 29. GTFS counts from noon minus 12 hours, which is not
midnight on the days the clocks change:

```javascript
kk_date.setTimezone('Europe/London');

function departure(serviceDay, seconds) {
	return new kk_date(`${serviceDay} 12:00`).add(seconds - 12 * 3600, 'seconds');
}

departure('2026-12-22', 25.5 * 3600).format('YYYY-MM-DD HH:mm'); // '2026-12-23 01:30'
departure('2026-12-22', 35 * 3600).format('YYYY-MM-DD HH:mm');   // '2026-12-23 11:00'
departure('2026-10-25', 8 * 3600).format('YYYY-MM-DD HH:mm');    // '2026-10-25 08:00' (a day of 25 hours)
```

## Timezone of the User in a Server

The global settings belong to the process and are shared by all requests. Keep the timezone and the language with the
request:

```js
app.use((req, res, next) => {
	try {
		req.timezone = req.get('x-timezone') ?? 'UTC';
		kk_date.checkTimezone(req.timezone);
		next();
	} catch (error) {
		res.status(400).json({ error: error.message }); // 'Invalid timezone: …'
	}
});

app.get('/departures', async (req, res) => {
	const departures = await findDepartures(); // instants, e.g. Date objects of a database
	res.json(departures.map(({ line, at }) => ({ line, at, local: new kk_date(at).tz(req.timezone).format('DD.MM.YYYY HH:mm') })));
});
```

A time the user enters is read in the timezone of the user:

```javascript
const [text, timezone] = ['2024-08-23T14:00', 'America/New_York']; // e.g. of <input type="datetime-local">
new kk_date(text, { timezone }).toISOString(); // '2024-08-23T18:00:00.000Z'
```

Give the option to every text, also to those `diff()`, `diff_range()` and the comparisons get. Such a text is read in the global timezone,
whatever that of the date is:

```javascript
const timezone = 'America/New_York';
const arrival = new kk_date('2024-08-20', { timezone });
// (the 23rd of UTC begins at 20:00 on the 22nd in New York)
arrival.diff_range('2024-08-23', 'days');                            // ['2024-08-20', '2024-08-21', '2024-08-22']
arrival.diff_range(new kk_date('2024-08-23', { timezone }), 'days'); // ['2024-08-20', '2024-08-21', '2024-08-22', '2024-08-23']
```

## Checking Input

The constructor throws for everything that is no date, also for a day that does not exist. For the input of a form, take a format and `strict`, so
that the order of day and month is not guessed, and no other form is taken:

```javascript
function parseBirthday(text) {
	try {
		return new kk_date(text, 'DD.MM.YYYY', { strict: true }).format('YYYY-MM-DD');
	} catch {
		return null;
	}
}

parseBirthday('23.08.1990'); // '1990-08-23'
parseBirthday('08/23/1990'); // null
parseBirthday('30.02.1990'); // null
parseBirthday('23.08.90');   // null (without strict, it was 1990)
```

To check a text without using it, `kk_date.isValid(text, 'DD.MM.YYYY', true)` is enough. Both take every year of four digits, also one with a typing
error (`'23.08.0990'`). Where only some of them make sense, compare the date as well: `date.isBetween('1900-01-01', new kk_date())`.

### Give the Format

Without a format, the constructor follows rules: with dots and dashes the day comes first, with slashes the month, and two digits next to the name
of a month are the day. Where they do not fit your texts, the result is **another date, without an error**. So whenever you know how a text is
written, say it. Every template works that [names a date](API-REFERENCE.md#with-a-format):

```javascript
new kk_date('03-08-2024').format('D MMMM YYYY');               // '3 August 2024'
new kk_date('03-08-2024', 'MM-DD-YYYY').format('D MMMM YYYY'); // '8 March 2024'
new kk_date('24-08-03').format('D MMMM YYYY');                 // '24 August 2003'
new kk_date('24-08-03', 'YY-MM-DD').format('D MMMM YYYY');     // '3 August 2024'
new kk_date('Aug-24').format('D MMMM');                        // '24 August' (of the current year)
new kk_date('Aug-24', 'MMM-YY').format('D MMMM YYYY');         // '1 August 2024'
```

With a format, more is read: a name that can also be another word, and everything around the date that stands in the format.

```javascript
new kk_date('16 out 2024');                                        // throws 'Invalid Date' ("out" is an English word, too)
new kk_date('16 out 2024', 'D MMM YYYY').format('D MMMM YYYY');    // '16 October 2024' (Portuguese)
new kk_date('03/08/2024 14h30', 'DD/MM/YYYY HH[h]mm').format('D MMMM YYYY, HH:mm'); // '3 August 2024, 14:30' (French)
```

## Counting Working Days

```javascript
function workingDays(start, end) {
	return new kk_date(start).diff_range(end, 'days', 'E').filter((weekday) => Number(weekday) <= 5).length;
}

workingDays('2024-08-23', '2024-08-30'); // 6 (Friday to Friday)
```

## Testing Code that Uses kk-date

- Set the global timezone in the setup of the tests. Otherwise, the results depend on the machine.
- `new kk_date()` is the time of `Date`, so fake timers work: `jest.useFakeTimers({ now })`. So does `jest.spyOn(Date, 'now')`, and a class
  in the place of `Date` whose constructor has a fixed time.
- Another timezone of the system is `process.env.TZ`, which kk-date follows, or `vi.stubEnv('TZ', …)`. In Jest it has to be set before the tests
  start (`TZ=America/New_York npx jest`): a test only has a copy of `process.env`, which changes nothing. The timezone of a package that replaces
  the class `Date`, such as `timezone-mock`, is not noticed: load kk-date after it, and again for the next timezone. Do not replace
  `Date.prototype.getTimezoneOffset()` alone: the other methods of `Date` stay in the real timezone, and the dates are a mixture.
- **Mocks of the clock, `Date` and `Intl` leave nothing behind.** When a test puts them back, everything kk-date has calculated with them is
  forgotten. After one of `Intl`, that takes the time of the [first calls](PERFORMANCE.md#the-first-call) again. (Not after fake timers: their `Intl`
  answers like that of the engine.)
- The global settings stay from one test to the next.

```js
beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en', weekStartDay: 0 });
	jest.useFakeTimers({ now: Date.UTC(2024, 7, 23, 10) });
});

test('shows how long ago a trip has left', () => {
	expect(new kk_date('2024-08-23 09:45').fromNow()).toBe('15 minutes ago');
});
```

## Coming from Other Libraries

What to write instead of a call, which calls give another result without an error, and how to change one file at a time:

- [Migrating from Moment.js](MIGRATING-FROM-MOMENT.md)
- [Migrating from Day.js](MIGRATING-FROM-DAYJS.md)
- [Migrating from Luxon](MIGRATING-FROM-LUXON.md)
- [kk-date and Temporal](KK-DATE-VS-TEMPORAL.md)
