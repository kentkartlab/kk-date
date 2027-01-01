const { describe, test, expect, beforeAll, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { DAY, Model, addMonths, dateOf, dayOf, tokensAt, randomNumbers } = require('./helpers/calendar-model');
const { comparisons } = require('./helpers/compare-with-model');

// Ten small programs, each with the whole way of a date through it: a text comes in, is checked and read, something is calculated, a text goes out
// in the language of a person, and comes back. applications.test.js has the calculations alone. What has to come out is written by a second
// implementation: the calendar and the clocks of calendar-model.js, and names of months and weekdays that are written here.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const HOUR = 3600000;
const MINUTE = 60000;
const FRIDAY = 5;
const SATURDAY = 6;

const LANGUAGES = {
	en: [
		'January February March April May June July August September October November December',
		'Sunday Monday Tuesday Wednesday Thursday Friday Saturday',
	],
	tr: ['Ocak Şubat Mart Nisan Mayıs Haziran Temmuz Ağustos Eylül Ekim Kasım Aralık', 'Pazar Pazartesi Salı Çarşamba Perşembe Cuma Cumartesi'],
	de: [
		'Januar Februar März April Mai Juni Juli August September Oktober November Dezember',
		'Sonntag Montag Dienstag Mittwoch Donnerstag Freitag Samstag',
	],
	fr: ['janvier février mars avril mai juin juillet août septembre octobre novembre décembre', 'dimanche lundi mardi mercredi jeudi vendredi samedi'],
	es: [
		'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre',
		'domingo lunes martes miércoles jueves viernes sábado',
	],
};
for (const [language, names] of Object.entries(LANGUAGES)) {
	const [months, weekdays] = names.map((list) => list.split(' '));
	LANGUAGES[language] = { months, weekdays };
}

// [timezone, language, first day of the week]: every program runs in all of them, with both classes, and with the cache on and off
const SETTINGS = [
	['Europe/Istanbul', 'tr', 1],
	['America/New_York', 'en', 0],
	['Europe/Berlin', 'de', 1],
	['America/Santiago', 'es', 1],
	['Africa/Casablanca', 'fr', 6],
	['Asia/Kathmandu', 'en', 0],
	['Australia/Lord_Howe', 'de', 1],
	['UTC', 'tr', 0],
	['America/St_Johns', 'fr', 0],
	['Asia/Beirut', 'es', 1],
].map(([timezone, language, weekStartDay], index) => ({
	timezone,
	language,
	weekStartDay,
	KkDate: index % 2 === 0 ? kk_date : kk_date.immutable,
	hasCache: index % 3 !== 1,
	number: index + 1,
}));
const MODELS = new Map([...new Set(SETTINGS.map(({ timezone }) => timezone))].map((timezone) => [timezone, new Model(timezone, 2023, 2030)]));

const pad = (number, length = 2) => String(number).padStart(length, '0');
/** '2024-08-23' */
const textOf = (day) => {
	const { year, month, day: dayOfMonth } = dateOf(day);
	return `${year}-${pad(month + 1)}-${pad(dayOfMonth)}`;
};
const clock = (minutes) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
/** 'Friday, 23 August 2024', in a language */
const longDate = (day, language) => {
	const { year, month, day: dayOfMonth, weekday } = dateOf(day);
	const { months, weekdays } = LANGUAGES[language];
	return `${weekdays[weekday]}, ${dayOfMonth} ${months[month]} ${year}`;
};
const LONG_DATE = 'dddd, D MMMM YYYY';
const iso = (ms) => new Date(ms).toISOString();
/** The time of day of an instant, in minutes */
const minutesAt = (model, ms) => Math.floor(model.split(ms)[1] / MINUTE);
const isWeekend = (day) => [0, SATURDAY].includes(dateOf(day).weekday);
const messageOf = (call) => {
	try {
		return call().toISOString();
	} catch ({ message }) {
		return message;
	}
};

/** Some days of 2024 to 2027: those with a change of the clocks, those around them, the ends of months, and others */
function daysFor(model, { next, pick }, count) {
	const changes = model.changes.map((ms) => model.split(ms)[0]).filter((day) => day > dayOf(2024, 0, 10) && day < dayOf(2027, 10, 1));
	const others = [dayOf(2024, 1, 29), dayOf(2024, 11, 31), dayOf(2025, 1, 28), dayOf(2026, 0, 31), dayOf(2026, 7, 1)];
	return Array.from({ length: count }, (_, index) => {
		const kind = index % 3;
		return kind === 0 && changes.length > 0
			? pick(changes) + pick([0, 0, -1, 1])
			: kind === 1
				? pick(others)
				: dayOf(2024, 0, 1) + Math.floor(next() * 1300);
	});
}

/** Runs a program in every setting */
function inEverySetting(program) {
	const checks = comparisons();
	for (const setting of SETTINGS) {
		const { timezone, language, weekStartDay, hasCache, number } = setting;
		kk_date.config({ timezone, locale: language, weekStartDay });
		kk_date.caching({ status: hasCache });
		const model = MODELS.get(timezone);
		const same = (what, answer, expected) => checks.same(`${timezone}, ${language}: ${what}`, answer, expected);
		program({ ...setting, model, random: randomNumbers(number), same });
	}
	expect(checks.wrong).toEqual([]);
	return checks.count;
}

const restore = () => {
	kk_date.caching({ status: false });
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', weekStartDay: 0 });
};
beforeAll(restore);
afterAll(restore);

describe('ten programs, from a text to a text', () => {
	test('tickets: every tap of a night is read from the file of the validators and paid once, and the receipt can be read', () => {
		// The day of a line ends at 04:00: "25:30" is 01:30 of the next day. 2.50 for a trip, nothing within 90 minutes, 10.00 for a day at the most
		function sell(KkDate, lines) {
			const receipts = [];
			let [paid, last] = [0, null];
			for (const line of lines) {
				if (!kk_date.isValid(line, 'YYYY-MM-DD HH:mm:ss')) {
					receipts.push([line, 'not a time', 0]);
					continue;
				}
				const tap = new KkDate(line);
				const isTransfer = last !== null && last.diff(tap, 'minutes') < 90;
				const price = isTransfer ? 0 : Math.min(250, 1000 - paid);
				paid += price;
				last = isTransfer ? last : tap;
				receipts.push([tap.toISOString(), tap.format(`${LONG_DATE} HH:mm`), price]);
			}
			return receipts;
		}
		const count = inEverySetting(({ KkDate, language, model, random, same }) => {
			for (const day of daysFor(model, random, 12)) {
				const seconds = Array.from({ length: 9 }, () => 4 * 3600 + Math.floor(random.next() * 25 * 3600)).sort((a, b) => a - b);
				const lines = seconds.map((second) => `${textOf(day)} ${clock(Math.floor(second / 60))}:${pad(second % 60)}`);
				const broken = `${textOf(day)} ${random.pick(['30:00:00', '24:60:00', '12:15:60', '7:15:00'])}`;
				const receipts = sell(KkDate, [broken, ...lines]);
				same(broken, receipts[0].join(), [broken, 'not a time', 0].join());

				let [paid, last] = [0, Number.NEGATIVE_INFINITY];
				for (const [index, second] of seconds.entries()) {
					const ms = model.instantOf(day * DAY + second * 1000);
					// (two taps in an hour that is skipped can be in the other order: nobody has them)
					const isTransfer = Math.trunc((ms - last) / MINUTE) < 90;
					const price = isTransfer ? 0 : Math.min(250, 1000 - paid);
					paid += price;
					last = isTransfer ? last : ms;
					const [date] = model.split(ms);
					const shown = `${longDate(date, language)} ${clock(minutesAt(model, ms))}`;
					same(lines[index], receipts[index + 1].join(), [iso(ms), shown, price].join());
					// (the receipt has no seconds, and does not say which of two hours it was)
					same(`receipt "${shown}"`, new KkDate(shown).getTime(), model.instantOf(date * DAY + minutesAt(model, ms) * MINUTE));
				}
			}
		});
		expect(count).toBe(SETTINGS.length * 12 * (1 + 9 * 2));
	});

	// how people write a date with a time in a language, and how a program gets it into a format the constructor takes
	const STAMPS = {
		en: ['MM/DD/YYYY hh:mm A', (text) => new Date(`${text} UTC`).toISOString().slice(0, 16).replace('T', ' ')],
		tr: ['DD.MM.YYYY HH:mm', null],
		de: ['DD.MM.YYYY HH:mm', null],
		fr: ['DD/MM/YYYY HH:mm', (text) => text.replace(/^(\d\d)\/(\d\d)\/(\d{4})/, '$3-$2-$1')],
		es: ['DD-MM-YYYY HH:mm', null],
	};
	const stampOf = (day, minutes, language) => {
		const { year, month, day: dayOfMonth } = dateOf(day);
		const [d, m] = [pad(dayOfMonth), pad(month + 1)];
		const hour = Math.floor(minutes / 60);
		return (
			{
				en: `${m}/${d}/${year} ${pad(hour % 12 || 12)}:${pad(minutes % 60)} ${hour < 12 ? 'AM' : 'PM'}`,
				fr: `${d}/${m}/${year} ${clock(minutes)}`,
				es: `${d}-${m}-${year} ${clock(minutes)}`,
			}[language] ?? `${d}.${m}.${year} ${clock(minutes)}`
		);
	};

	test('payroll: stamps as they are written in a country become the hours of a month, with overtime for each week', () => {
		function readStamp(KkDate, text, language) {
			const [template, convert] = STAMPS[language];
			if (!kk_date.isValid(text, template, true)) {
				throw new Error(`No stamp: ${text}`);
			}
			return convert === null ? new KkDate(text, template, { strict: true }) : new KkDate(convert(text), 'YYYY-MM-DD HH:mm', { strict: true });
		}
		// minutes of each month, those over 40 hours of a week half as much again
		function payslip(KkDate, stamps, language) {
			const [months, weeks] = [new Map(), new Map()];
			for (const [start, end] of stamps) {
				const [from, to] = [readStamp(KkDate, start, language), readStamp(KkDate, end, language)];
				const [month, week] = [from.format('MMMM YYYY'), from.clone().startOf('weeks').format('YYYY-MM-DD')];
				const minutes = from.diff(to, 'minutes');
				const before = weeks.get(week) ?? 0;
				weeks.set(week, before + minutes);
				const overtime = Math.max(before + minutes, 2400) - Math.max(before, 2400);
				months.set(month, (months.get(month) ?? 0) + minutes + overtime / 2);
			}
			return [...months].map(
				([month, minutes]) =>
					`${month}: ${kk_date
						.duration(Math.round(minutes * 60), 'seconds')
						.asHours()
						.toFixed(3)}`,
			);
		}
		const count = inEverySetting(({ KkDate, language, weekStartDay, model, random, same }) => {
			for (const first of daysFor(model, random, 5)) {
				const [stamps, months, weeks] = [[], new Map(), new Map()];
				for (let day = first - 16; day < first + 16; day++) {
					if (random.next() < 0.2) {
						continue;
					}
					const start = random.pick([360, 480, 840, 1320, 1410]);
					const end = start + random.pick([450, 495, 510, 600]);
					stamps.push([stampOf(day, start, language), stampOf(day + Math.floor(end / 1440), end % 1440, language)]);
					const minutes = (model.instantOf(day * DAY + end * MINUTE) - model.instantOf(day * DAY + start * MINUTE)) / MINUTE;
					// (the day the shift begins on, also when the clocks skip its time)
					const [begins] = model.split(model.instantOf(day * DAY + start * MINUTE));
					const { year, month, weekday } = dateOf(begins);
					const key = `${LANGUAGES[language].months[month]} ${year}`;
					const week = begins - ((weekday - weekStartDay + 7) % 7);
					// the hours of a week in the order they were worked: every minute behind the 2400th counts one and a half
					let sum = months.get(key) ?? 0;
					let worked = weeks.get(week) ?? 0;
					for (let left = minutes; left > 0; left -= 15) {
						sum += worked >= 2400 ? 22.5 : 15;
						worked += 15;
					}
					months.set(key, sum);
					weeks.set(week, worked);
				}
				const expected = [...months].map(([month, minutes]) => `${month}: ${(minutes / 60).toFixed(3)}`);
				same(`from ${stamps[0][0]}`, payslip(KkDate, stamps, language).join('; '), expected.join('; '));

				// the heading of the payslip chooses the month again
				const [heading] = [...months.keys()];
				const month = new KkDate(heading);
				const { year, month: index } = dateOf(first - 16);
				same(heading, month.format('YYYY-MM-DD'), textOf(dayOf(year, index, 1)));
				same(`${heading}, its end`, month.clone().endOf('months').getTime(), model.startOfDay(dayOf(year, index + 1, 1)) - 1);

				// stamps with a mistake are none: day and month in the wrong order, a day that does not exist, a wrong hour
				const { year: y } = dateOf(first);
				const mistakes = [stampOf(dayOf(y, 0, 31), 480, language).replaceAll('31', '32'), stampOf(first, 480, language).replace('08:00', '08:60')];
				for (const text of [...mistakes, stampOf(dayOf(y, 3, 30), 480, language).replaceAll('30', '31')]) {
					same(
						text,
						messageOf(() => readStamp(KkDate, text, language)),
						`No stamp: ${text}`,
					);
				}
			}
		});
		expect(count).toBe(SETTINGS.length * 5 * 6);
	});

	test('a hotel: the dates a guest has typed, the price of every night, and until when it costs nothing to cancel', () => {
		// a night to Saturday or Sunday costs 120, every other one 80. Free until 18:00 two days before, on the clocks of the hotel
		function book(KkDate, [arrival, departure], guest) {
			const [from, to] = [arrival, departure].map((text) => new KkDate(text, 'D MMMM YYYY', { strict: true }));
			const nights = from.diff_range(to, 'days', 'E').slice(0, -1);
			const price = nights.reduce((sum, weekday) => sum + (weekday === '5' || weekday === '6' ? 120 : 80), 0);
			const deadline = from.clone().add(-2, 'days').set('hours', 18);
			const shown = deadline.clone().tz(guest.timezone).config({ locale: guest.language }).format(`${LONG_DATE}, HH:mm`);
			return { nights: nights.length, price, deadline: deadline.toISOString(), shown };
		}
		const count = inEverySetting(({ KkDate, timezone, language, model, random, same }) => {
			const typed = (day) => longDate(day, language).replace(/^.*, /, '');
			for (const day of daysFor(model, random, 14)) {
				const nights = random.pick([1, 2, 3, 7, 14, 30]);
				const guest = random.pick(SETTINGS);
				const guestModel = MODELS.get(guest.timezone);
				const deadline = model.instantOf((day - 2) * DAY + 18 * HOUR);
				const days = Array.from({ length: nights }, (_, index) => dateOf(day + index).weekday);
				const price = days.reduce((sum, weekday) => sum + ([FRIDAY, SATURDAY].includes(weekday) ? 120 : 80), 0);
				const shown = `${longDate(guestModel.split(deadline)[0], guest.language)}, ${clock(minutesAt(guestModel, deadline))}`;
				const what = `${typed(day)}, ${nights} nights, a guest in ${guest.timezone}`;
				const booking = book(KkDate, [typed(day), typed(day + nights)], guest);
				same(what, JSON.stringify(booking), JSON.stringify({ nights, price, deadline: iso(deadline), shown }));

				// the guest writes back with the date of the message, and has cancelled a minute before the end or a minute after it
				const quoted = new KkDate(booking.shown, { timezone: guest.timezone });
				same(`${what}: "${shown}"`, quoted.getTime(), guestModel.instantOf(guestModel.wallAt(deadline)));
				const now = new KkDate(new Date(deadline)).add(-1, 'minutes');
				same(`${what}, in time`, `${now.isBefore(booking.deadline)} ${now.clone().add(2, 'minutes').isBefore(booking.deadline)}`, 'true false');

				// a day the month does not have, and texts that are not in the format of the form
				const { year } = dateOf(day);
				const { months } = LANGUAGES[language];
				const NO_FORMAT = 'Invalid format ! D MMMM YYYY !';
				for (const [text, message] of [
					[`31 ${months[3]} ${year}`, 'Invalid Date'],
					[`30 ${months[1]} ${year}`, 'Invalid Date'],
					[`0 ${months[4]} ${year}`, NO_FORMAT],
					[`15 ${months[4]}`, NO_FORMAT],
					[`15 ${year}`, NO_FORMAT],
				]) {
					same(
						`${timezone}, "${text}"`,
						messageOf(() => new KkDate(text, 'D MMMM YYYY', { strict: true })),
						message,
					);
				}
			}
		});
		expect(count).toBe(SETTINGS.length * 14 * 8);
	});

	test('flights: a table of departures becomes boarding passes and entries of a calendar, which are read back', () => {
		const NAMES = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
		// "23AUG24 23:40" in the timezone of the airport
		function readDeparture(KkDate, text, timezone) {
			if (!kk_date.isValid(text, 'DDMMMYY HH:mm', true)) {
				throw new Error(`No departure: ${text}`);
			}
			return new KkDate(text.replace(/^(\d\d)([A-Z]{3})(\d\d)/, '$1 $2 20$3'), 'DD MMM YYYY HH:mm', { timezone, strict: true });
		}
		const count = inEverySetting(({ KkDate, timezone, language, random, same }) => {
			// (the names of the table are English whatever the language of the program is)
			kk_date.config({ locale: 'en' });
			for (const to of SETTINGS) {
				const [model, arrivalModel] = [MODELS.get(timezone), MODELS.get(to.timezone)];
				for (const day of daysFor(random.pick([model, arrivalModel]), random, 4)) {
					const [minutes, length] = [random.pick([5, 390, 725, 1420]), random.pick([55, 185, 640, 1015])];
					const { year, month, day: dayOfMonth } = dateOf(day);
					const line = `${pad(dayOfMonth)}${NAMES[month]}${pad(year % 100)} ${clock(minutes)}`;
					const departs = model.instantOf(day * DAY + minutes * MINUTE);
					const arrives = departs + length * MINUTE;
					const what = `${line} ${timezone} to ${to.timezone}, ${length} minutes`;

					const departure = readDeparture(KkDate, line, timezone);
					same(what, departure.getTime(), departs);
					const arrival = departure.clone().add(length, 'minutes').tz(to.timezone);
					const pass = arrival.clone().config({ locale: to.language }).format(`${LONG_DATE}, HH:mm`);
					const [arrivalDay] = arrivalModel.split(arrives);
					same(`${what}: pass`, pass, `${longDate(arrivalDay, to.language)}, ${clock(minutesAt(arrivalModel, arrives))}`);

					// the entry of a calendar has the instant in UTC, or the local time and the timezone next to it
					const [stamp, local] = [arrival.clone().tz('UTC').format('YYYYMMDD[T]HHmmss[Z]'), arrival.format('YYYYMMDD[T]HHmmss')];
					same(`${what}: DTEND:${stamp}`, new KkDate(stamp).getTime(), arrives);
					same(
						`${what}: DTEND;TZID=${to.timezone}:${local}`,
						new KkDate(local, { timezone: to.timezone }).getTime(),
						arrivalModel.instantOf(arrivalModel.wallAt(arrives)),
					);

					// "+1" next to the arrival
					const [first, last] = [departure, arrival].map((date) => new KkDate(date.format('YYYY-MM-DD'), { timezone: 'UTC' }));
					same(`${what}: days`, first.diff(last, 'days'), arrivalDay - model.split(departs)[0]);
				}
			}
			const wrong = ['31JUN24 10:00', '23AUG24 24:01', '3AUG24 10:00', '23AUX24 10:00', '23AUG2024 10:00'];
			for (const text of wrong) {
				same(
					text,
					messageOf(() => readDeparture(KkDate, text, timezone)),
					`No departure: ${text}`,
				);
			}
			kk_date.config({ locale: language });
		});
		expect(count).toBe(SETTINGS.length * (SETTINGS.length * 4 * 5 + 5));
	});

	test('a calendar: an event that repeats, without its exceptions, in the agenda of a week and in the notation of RFC 9557', () => {
		// { start: '20240823T193000', count, step, except: ['20240906', …] }
		function occurrences(KkDate, { start, count, step, except }) {
			const first = new KkDate(start);
			return Array.from({ length: count }, (_, index) => first.clone().add(index * step, 'weeks')).filter(
				(date) => !except.includes(date.format('YYYYMMDD')),
			);
		}
		const count = inEverySetting(({ KkDate, timezone, language, weekStartDay, model, random, same }) => {
			for (const day of daysFor(model, random, 8)) {
				const [minutes, step] = [random.pick([0, 30, 150, 570, 1170, 1425]), random.pick([1, 2])];
				const event = { start: `${textOf(day - 14 * step).replaceAll('-', '')}T${clock(minutes).replace(':', '')}00`, count: 6, step };
				const start = model.instantOf((day - 14 * step) * DAY + minutes * MINUTE);
				const [startDay, time] = model.split(start);
				const isException = (index) => index === 1 || index === 4;
				const dates = [0, 1, 2, 3, 4, 5].map((index) => startDay + index * 7 * step);
				event.except = dates.filter((_, index) => isException(index)).map((date) => textOf(date).replaceAll('-', ''));
				const expected = dates.filter((_, index) => !isException(index)).map((date) => model.instantOf(date * DAY + time, model.offsetAt(start)));
				const found = occurrences(KkDate, event);
				const what = `${event.start}, every ${step} weeks`;
				same(what, found.map((date) => date.toISOString()).join(), expected.map(iso).join());

				for (const [index, date] of found.entries()) {
					const ms = expected[index];
					const [current] = model.split(ms);
					const firstDay = current - ((dateOf(current).weekday - weekStartDay + 7) % 7);
					// the agenda of its week, with the name of its day
					const week = date.clone().startOf('weeks').diff_range(date.clone().endOf('weeks'), 'days', LONG_DATE);
					same(
						`${what}, the week of ${textOf(current)}`,
						week.join('; '),
						Array.from({ length: 7 }, (_, i) => longDate(firstDay + i, language)).join('; '),
					);
					same(`${what}, its day`, week.indexOf(date.format(LONG_DATE)), current - firstDay);
					// the way through another program: with the offset the two times of an hour that is repeated differ
					const { Z } = tokensAt(ms, model.offsetAt(ms), 0);
					const written = `${textOf(current)}T${clock(minutesAt(model, ms))}:00${Z}[${timezone}]`;
					const printed = `${date.format()}[${timezone}]`;
					same(`${what}, written`, printed, written);
					same(`${what}, ${printed}`, new KkDate(printed).getTime(), ms);
				}
			}
		});
		expect(count).toBe(SETTINGS.length * 8 * (1 + 4 * 4));
	});

	test('reports: the label of a column in the language of the reader chooses the same sales again', () => {
		function report(sales) {
			const [columns, sums] = [new Map(), {}];
			for (const { at, amount } of sales) {
				for (const template of ['MMMM YYYY', 'YYYY-[Q]Q', LONG_DATE]) {
					const label = at.format(template);
					sums[label] = (sums[label] ?? 0) + amount;
					columns.set(label, template);
				}
			}
			return { columns, sums };
		}
		const PERIODS = { 'MMMM YYYY': 'months', 'YYYY-[Q]Q': 'quarters', [LONG_DATE]: 'days' };
		const count = inEverySetting(({ KkDate, language, model, random, same }) => {
			for (const first of daysFor(model, random, 3)) {
				const amounts = Array.from({ length: 60 }, () => [
					Math.floor(model.startOfDay(first) + (random.next() - 0.5) * 80 * DAY),
					Math.ceil(random.next() * 500),
				]);
				// the instants come from a database, as texts in UTC, and as numbers
				const sales = amounts.map(([ms, amount], index) => ({ at: new KkDate(index % 2 === 0 ? iso(ms) : ms), amount }));
				const expected = {};
				for (const [ms, amount] of amounts) {
					const day = model.dayAt(ms);
					const { year, month } = dateOf(day);
					for (const label of [`${LANGUAGES[language].months[month]} ${year}`, `${year}-Q${Math.floor(month / 3) + 1}`, longDate(day, language)]) {
						expected[label] = (expected[label] ?? 0) + amount;
					}
				}
				const { columns, sums } = report(sales);
				same(`${textOf(first)}, all columns`, JSON.stringify(sums), JSON.stringify(expected));
				for (const [label, template] of [...columns].slice(0, 24)) {
					const quarter = /^(\d{4})-Q([1-4])$/.exec(label);
					const chosen = quarter === null ? new KkDate(label) : new KkDate(`${quarter[1]}-01-01`).set('quarters', +quarter[2]);
					const unit = PERIODS[template];
					const total = sales.filter(({ at }) => at.isBetween(chosen, chosen, unit)).reduce((sum, { amount }) => sum + amount, 0);
					same(`column "${label}"`, total, expected[label]);
				}
			}
		});
		expect(count).toBeGreaterThan(SETTINGS.length * 3 * 20);
	});

	test('a shop: the date of a delivery and the end of the 14 days, in the language of the customer, who answers in it', () => {
		// (New Year, 1 May and Christmas in every year)
		const HOLIDAYS = ['01-01', '05-01', '12-25', '12-26'];
		function deliver(KkDate, ordered, customer) {
			// (the shop works in its own timezone, the global one, and takes orders until 14:00)
			const day = new KkDate(ordered);
			let date = day.get('hours') < 14 ? day.clone() : day.clone().add(1, 'days');
			const isOpen = () => Number(date.format('E')) <= 5 && !HOLIDAYS.includes(date.format('MM-DD'));
			for (let left = 3; left > 0 || !isOpen(); ) {
				left -= isOpen() ? 1 : 0;
				date = date.clone().add(1, 'days');
			}
			const letter = date.clone().config({ locale: customer }).format(LONG_DATE);
			const until = date.clone().add(14, 'days').endOf('days');
			return { letter, until: until.toISOString(), last: until.config({ locale: customer }).format('D MMMM YYYY') };
		}
		const count = inEverySetting(({ KkDate, model, random, same }) => {
			for (const customer of Object.keys(LANGUAGES)) {
				for (const day of daysFor(model, random, 6)) {
					const minutes = random.pick([1, 600, 839, 840, 1439]);
					const ordered = model.instantOf(day * DAY + minutes * MINUTE);
					const isOpen = (current) => !isWeekend(current) && !HOLIDAYS.includes(textOf(current).slice(5));
					// three days on which somebody works, and the next one on which somebody does
					const [start, time] = model.split(ordered);
					const open = [];
					for (let current = time < 14 * HOUR ? start : start + 1; open.length < 4; current++) {
						if (isOpen(current)) {
							open.push(current);
						}
					}
					const [, , , delivery] = open;
					const until = model.startOfDay(delivery + 15) - 1;
					const last = longDate(delivery + 14, customer).replace(/^.*, /, '');
					const what = `${customer}, ordered ${iso(ordered)}`;
					const answer = deliver(KkDate, iso(ordered), customer);
					same(what, JSON.stringify(answer), JSON.stringify({ letter: longDate(delivery, customer), until: iso(until), last }));

					// "Freitag, 23. August 2024 …": the customer quotes the letter, and it is read whatever the language of the shop is
					const quoted = new KkDate(answer.letter, { strict: true });
					same(`${what}, "${answer.letter}"`, quoted.format('YYYY-MM-DD'), textOf(delivery));
					same(`${what}, "${answer.last}"`, new KkDate(answer.last).endOf('days').getTime(), until);
					// with the weekday of the day before, it is not the date of the letter
					const wrong = answer.letter.replace(/^[^,]+/, LANGUAGES[customer].weekdays[(dateOf(delivery).weekday + 6) % 7]);
					same(
						`${what}, "${wrong}"`,
						messageOf(() => new KkDate(wrong, { strict: true })),
						'Invalid Date',
					);
				}
			}
		});
		expect(count).toBe(SETTINGS.length * 5 * 6 * 4);
	});

	test('logs of nine programs: every line is the instant it was written at, and a line that is cut off is none', () => {
		const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
		const WEEKDAYS = 'Sun Mon Tue Wed Thu Fri Sat'.split(' ');
		// how each of them writes a time: with the offset, in UTC, or as the clocks show it
		const WRITERS = {
			'Apache, nginx': ({ d, mon, YYYY, time, ZZ }) => `${d}/${mon}/${YYYY}:${time} ${ZZ}`,
			'ISO 8601': ({ date, time, SSS, Z }) => `${date}T${time}.${SSS}${Z}`,
			JavaScript: ({ ms }) => iso(ms),
			'e-mail, RSS': ({ ddd, d, mon, YYYY, time, ZZ }) => `${ddd}, ${d} ${mon} ${YYYY} ${time} ${ZZ}`,
			Go: ({ date, time, SSS, ZZ }) => `${date} ${time}.${SSS} ${ZZ}`,
			PostgreSQL: ({ date, time, SSS, Z }) => `${date} ${time}.${SSS}${Z.replace(/:00$/, '')}`,
			'log4j, Python': ({ date, time, SSS }) => `${date} ${time},${SSS}`,
			'ctime of C': ({ ddd, mon, D, time, YYYY }) => `${ddd} ${mon} ${D.padStart(2)} ${time} ${YYYY}`,
			'a Unix timestamp': ({ ms }) => ms / 1000,
		};
		const HAS_NO_OFFSET = ['log4j, Python', 'ctime of C'];
		const HAS_SECONDS_ONLY = ['Apache, nginx', 'e-mail, RSS', 'ctime of C'];
		const count = inEverySetting(({ KkDate, timezone, model, random, same }) => {
			const buckets = [new Map(), new Map()];
			for (const day of daysFor(model, random, 16)) {
				for (const [program, write] of Object.entries(WRITERS)) {
					const ms = Math.floor(model.startOfDay(day) + random.next() * DAY);
					const tokens = tokensAt(ms, model.offsetAt(ms), 0);
					const time = `${tokens.HH}:${tokens.mm}:${tokens.ss}`;
					const line = write({
						...tokens,
						ms,
						d: tokens.DD,
						mon: MONTHS[tokens.M - 1],
						ddd: WEEKDAYS[tokens.d],
						time,
						date: `${tokens.YYYY}-${tokens.MM}-${tokens.DD}`,
					});
					const written = HAS_SECONDS_ONLY.includes(program) ? Math.floor(ms / 1000) * 1000 : ms;
					// (a clock that goes back shows some times twice, and without an offset the first one counts)
					const expected = HAS_NO_OFFSET.includes(program) ? model.instantOf(model.wallAt(written)) : written;
					same(`${program}: ${line}`, new KkDate(line).getTime(), expected);
					// the lines of an hour, on the clocks of the reader
					const hour = tokensAt(expected, model.offsetAt(expected), 0);
					const keys = [new KkDate(line).tz(timezone).format('YYYY-MM-DD HH'), `${hour.YYYY}-${hour.MM}-${hour.DD} ${hour.HH}`];
					keys.forEach((key, index) => {
						buckets[index].set(key, (buckets[index].get(key) ?? 0) + 1);
					});
					if (typeof line === 'string') {
						// the disk was full: the file ends within the minutes of the last line
						const cut = line.slice(0, line.indexOf(':', line.indexOf(`${tokens.HH}:`)) + 1);
						same(
							`${program}, cut off: ${cut}`,
							messageOf(() => new KkDate(cut)),
							'Invalid Date',
						);
					}
				}
			}
			same('lines in every hour', JSON.stringify([...buckets[0]]), JSON.stringify([...buckets[1]]));
		});
		expect(count).toBe(SETTINGS.length * (16 * (9 + 8) + 1));
	});

	test('a form: what is typed is a date exactly when the calendar has it, and what was read is shown as it was typed', () => {
		// [the template of the country, how a program without a library reads it]
		const FORMS = {
			en: ['MM/DD/YYYY', /^(?<m>\d\d)\/(?<d>\d\d)\/(?<y>\d{4})$/],
			tr: ['DD.MM.YYYY', /^(?<d>\d\d)\.(?<m>\d\d)\.(?<y>\d{4})$/],
			de: ['DD.MM.YYYY', /^(?<d>\d\d)\.(?<m>\d\d)\.(?<y>\d{4})$/],
			fr: ['DD/MM/YYYY', /^(?<d>\d\d)\/(?<m>\d\d)\/(?<y>\d{4})$/],
			es: ['DD-MM-YYYY', /^(?<d>\d\d)-(?<m>\d\d)-(?<y>\d{4})$/],
		};
		const TODAY = '2026-02-28';
		function check(KkDate, text, template) {
			if (!kk_date.isValid(text, template, true)) {
				return 'not a date';
			}
			const birthday = new KkDate(text, template, { strict: true });
			if (birthday.isAfter(TODAY)) {
				return 'in the future';
			}
			return birthday.clone().add(18, 'years').isAfter(TODAY) ? 'too young' : `welcome, born on ${birthday.format(template)}`;
		}
		function expectedFor(text, pattern) {
			const { d, m, y } = pattern.exec(text)?.groups ?? {};
			const day = d === undefined ? Number.NaN : dayOf(+y, +m - 1, +d);
			// (strict takes the years 1700 to 2199)
			if (!(+m >= 1 && +m <= 12 && +d >= 1 && dateOf(day).month === +m - 1) || +y < 1700 || +y > 2199) {
				return 'not a date';
			}
			if (day > dayOf(2026, 1, 28)) {
				return 'in the future';
			}
			return addMonths(day, 18 * 12) > dayOf(2026, 1, 28) ? 'too young' : `welcome, born on ${text}`;
		}
		const answers = {};
		const count = inEverySetting(({ KkDate, language, random, same }) => {
			const [template, pattern] = FORMS[language];
			const write = (day) => {
				const { year, month, day: dayOfMonth } = dateOf(day);
				return template
					.replace('YYYY', pad(year, 4))
					.replace('MM', pad(month + 1))
					.replace('DD', pad(dayOfMonth));
			};
			const birthdays = [dayOf(2008, 1, 28), dayOf(2008, 1, 29), dayOf(2008, 2, 1), dayOf(1980, 1, 29), dayOf(2026, 1, 28), dayOf(2026, 2, 1)];
			for (let i = 0; i < 40; i++) {
				birthdays.push(dayOf(1930, 0, 1) + Math.floor(random.next() * 100 * 365));
			}
			for (const text of birthdays.map(write)) {
				const at = Math.floor(random.next() * text.length);
				// as it is, and with the mistakes of a hurry: two characters the other way round, one missing, one twice, another digit
				const typed = [
					text,
					text.slice(0, at) + (text[at + 1] ?? '') + text[at] + text.slice(at + 2),
					text.slice(0, at) + text.slice(at + 1),
					text.slice(0, at) + text[at] + text.slice(at),
					text.slice(0, at) + random.pick([...'0123456789']) + text.slice(at + 1),
				];
				for (const input of typed) {
					const expected = expectedFor(input, pattern);
					answers[expected.split(',')[0]] = (answers[expected.split(',')[0]] ?? 0) + 1;
					same(`"${input}" (${template})`, check(KkDate, input, template), expected);
				}
			}
			// a card is good until the last moment of its month
			for (const [text, expected] of [
				['02/26', true],
				['01/26', false],
				['13/27', 'no month'],
				['00/27', 'no month'],
			]) {
				const isGood = () => new KkDate(`20${text.slice(3)}-${text.slice(0, 2)}`, 'YYYY-MM').endOf('months').isAfter(`${TODAY} 23:59:58`);
				same(`card ${text}`, kk_date.isValid(text, 'MM/YY', true) ? isGood() : 'no month', expected);
			}
		});
		expect(count).toBe(SETTINGS.length * (46 * 5 + 4));
		expect(Object.keys(answers).sort()).toEqual(['in the future', 'not a date', 'too young', 'welcome']);
	});

	test('a server: the requests of many customers take turns, and each of them gets what is right for it', async () => {
		const checks = comparisons();
		const { next, pick } = randomNumbers(99);
		const turn = () => new Promise((resolve) => setImmediate(resolve));
		// (the settings of the process are those of the operator, and stay)
		for (const hasCache of [false, true]) {
			kk_date.config({ timezone: 'UTC', locale: 'en', weekStartDay: 0 });
			kk_date.caching({ status: hasCache });
			const answer = async ({ KkDate, timezone, language, weekStartDay }, text, end) => {
				const date = new KkDate(text, { timezone }).config({ timezone, locale: language, weekStartDay });
				await turn();
				const reminder = date.clone().add(-1, 'days').set('hours', 9);
				await turn();
				const week = date.clone().startOf('weeks').format('YYYY-MM-DD');
				const until = date.diff(new KkDate(end, { timezone }), 'days');
				await turn();
				return [date.toISOString(), date.format(`${LONG_DATE} HH:mm`), reminder.toISOString(), week, until].join(' | ');
			};
			const requests = SETTINGS.flatMap((setting) => {
				const model = MODELS.get(setting.timezone);
				return daysFor(model, { next, pick }, 16).map((day) => {
					const [minutes, days] = [pick([15, 90, 540, 1290]), pick([0, 1, 7, 45])];
					const ms = model.instantOf(day * DAY + minutes * MINUTE);
					const [date, time] = model.split(ms);
					// a day before on the clocks of the customer, and then nine o'clock
					const before = model.add(ms, -1, 'days');
					const firstDay = date - ((dateOf(date).weekday - setting.weekStartDay + 7) % 7);
					// (the end is at midnight, or later when the clocks skip it: a day is only over when its time of day is)
					const end = model.wallAt(model.startOfDay(date + days));
					const expected = [
						iso(ms),
						`${longDate(date, setting.language)} ${clock(Math.floor(time / MINUTE))}`,
						iso(model.set(before, 'hours', 9)),
						textOf(firstDay),
						Math.trunc((end - (date * DAY + time)) / DAY) || 0,
					].join(' | ');
					return { setting, text: `${textOf(day)} ${clock(minutes)}`, end: textOf(date + days), expected, order: next() };
				});
			});
			requests.sort((a, b) => a.order - b.order);
			const answers = await Promise.all(requests.map(({ setting, text, end }) => answer(setting, text, end)));
			for (const [index, { setting, text, expected }] of requests.entries()) {
				checks.same(`${setting.timezone}, ${setting.language}, ${text}`, answers[index], expected);
			}
			checks.same('the timezone of the process', kk_date.getTimezone(), 'UTC');
			checks.same('the language of the process', new kk_date('2024-08-23').format(LONG_DATE), longDate(dayOf(2024, 7, 23), 'en'));
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBe(2 * (SETTINGS.length * 16 + 2));
	});
});
