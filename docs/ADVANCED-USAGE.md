# Advanced Usage

- [Dates without a Time: Ages, Passes, Loops](#dates-without-a-time-ages-passes-loops)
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

## Service Days of a Timetable

Timetables (GTFS) write the trips after midnight with the hours 24-29 of the day before. kk-date reads them:

```javascript
new kk_date('2026-12-22 25:30:00').format('YYYY-MM-DD HH:mm'); // '2026-12-23 01:30'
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

## Checking Input

The constructor throws for everything that is no date. For the input of a form, take a format and `strict`, so that
neither the order of day and month nor a wrong day is guessed:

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
```

To check a text without using it, `kk_date.isValid(text, 'DD.MM.YYYY', true)` is enough.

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
  start (`TZ=America/New_York npx jest`): a test only has a copy of `process.env`, which changes nothing. A package that replaces the class
  `Date`, such as `timezone-mock`, is not noticed: load kk-date after it, and again for the next timezone. Do not replace
  `Date.prototype.getTimezoneOffset()` alone: the other methods of `Date` stay in the real timezone, and the dates are a mixture.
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
