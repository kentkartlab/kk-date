# Advanced Usage

- [Service Days of a Timetable](#service-days-of-a-timetable)
- [Timezone of the User in a Server](#timezone-of-the-user-in-a-server)
- [Checking Input](#checking-input)
- [Counting Working Days](#counting-working-days)
- [Testing Code that Uses kk-date](#testing-code-that-uses-kk-date)
- [Coming from Other Libraries](#coming-from-other-libraries)

> The results in the examples are those with the global timezone UTC (`kk_date.setTimezone('UTC')`).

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
- `new kk_date()` is the time of `Date`, so fake timers work: `jest.useFakeTimers({ now })`. So does `jest.spyOn(Date, 'now')`.
- Another timezone of the system is `process.env.TZ`, which kk-date follows, or `vi.stubEnv('TZ', …)`. A package that replaces the class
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
