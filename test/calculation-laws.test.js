const { describe, test, expect, afterEach } = require('@jest/globals');
const { DateTime } = require('luxon');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { DAY, CYCLE_DAYS, MAX_DATE, LENGTHS, MONTHS, UNITS, Model, dateOf, dayOf, randomNumbers } = require('./helpers/calendar-model');
const { iso, answerOf, comparisons, instantsOf, instantsOfAllYears, compareWithModel } = require('./helpers/compare-with-model');
const { offsetInIntl } = require('./helpers/offset-in-intl');
const { zones: IANA_ZONES } = require('./fixtures/iana-periods.json');

// What calculations have to obey in every timezone, in all the years a Date can hold, and with amounts of every size. (The methods one by one, next to
// the changes of the clocks, are in second-implementation.test.js.)

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

afterEach(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, weekStartDay: 0 });
});

function isKnown(timezone) {
	try {
		return Number.isFinite(offsetInIntl(timezone, 0));
	} catch {
		return false; // (an engine with older data does not know the youngest ones)
	}
}
/** Each history of the clocks in the IANA database: [the name of a timezone, the first instants of its periods since 1900] */
const HISTORIES = IANA_ZONES.map(({ names, times }) => {
	let seconds = Date.UTC(1900, 0, 1) / 1000;
	const starts = times.split(' ').map((entry) => {
		seconds += Number.parseInt(entry, 36); // ("time:type": it stops at the colon)
		return seconds * 1000;
	});
	return [names.split(' ').find(isKnown), starts];
}).filter(([timezone]) => timezone !== undefined);

test('the laws of the calendar, next to changes of the clocks in every timezone', () => {
	const { next, pick } = randomNumbers(21);
	const ofOthers = randomNumbers(22);
	const checks = comparisons();
	const HOUR = 3600000;
	const wallClock = (timezone, ms) => new Date(ms + offsetInIntl(timezone, ms));
	/** Whether the clocks show the same time of day, some days later or on the same day of another month */
	const isWhole = (from, to, amount, unit) =>
		unit in MONTHS
			? from.getUTCDate() === to.getUTCDate() && from.toISOString().slice(-13) === to.toISOString().slice(-13)
			: to - from === amount * (unit === 'weeks' ? 7 : 1) * DAY;
	/** Whether the clocks show this time a second time */
	const isRepeated = (timezone, ms) => {
		const [before, after] = [offsetInIntl(timezone, ms - DAY), offsetInIntl(timezone, ms + DAY)];
		return before > after && (offsetInIntl(timezone, ms + before - after) === after || offsetInIntl(timezone, ms - before + after) === before);
	};
	for (const [timezone, starts] of HISTORIES) {
		for (let i = 0; i < 2; i++) {
			const ms = Math.floor(pick(starts) + pick([0, 0, 1, -1, 7, 31, -365]) * DAY + pick([0, -1, 0.5 * HOUR, -HOUR, (next() - 0.5) * 6 * HOUR]));
			const weekStartDay = Math.floor(next() * 7);
			const at = (time = ms) => new kk_date(new Date(time)).tz(timezone).config({ weekStartDay });
			const holds = (law, unit, isTrue) => checks.same(() => `${timezone} ${iso(ms)}, week start ${weekStartDay}, ${unit}: ${law}`, isTrue, true);
			for (const unit of UNITS) {
				const [start, end] = [at().startOf(unit).getTime(), at().endOf(unit).getTime()];
				holds('it is in its period', unit, start <= ms && ms <= end);
				holds(
					'all of a period has the same start and end',
					unit,
					at(end).startOf(unit).getTime() === start && at(start).endOf(unit).getTime() === end,
				);
				holds(
					'periods follow one another',
					unit,
					at(end + 1)
						.startOf(unit)
						.getTime() ===
						end + 1 &&
						at(start - 1)
							.endOf(unit)
							.getTime() ===
							start - 1,
				);
				holds('isBetween() is true from the start to the end', unit, at().isBetween(new Date(start), new Date(end), unit));
				holds('isBetween() is false for the periods next to it', unit, !at().isBetween(new Date(end + 1), new Date(end + 2 * DAY), unit));
				holds('isBetween() is false for the periods next to it', unit, !at().isBetween(new Date(start - 2 * DAY), new Date(start - 1), unit));
				const ask = (method, time) => at()[method](new Date(time), unit);
				holds('isSame() is true from the start to the end', unit, ask('isSame', start) && ask('isSame', end));
				holds('isBefore() is true for the period behind it', unit, ask('isBefore', end + 1) && !ask('isBefore', end));
				holds('isAfter() is true for the period before it', unit, ask('isAfter', start - 1) && !ask('isAfter', start));
				const away = (ofOthers.next() - 0.5) * 3 * (LENGTHS[unit] ?? { days: 1, weeks: 7, months: 31, quarters: 92, years: 366 }[unit] * DAY);
				const times = [start - 1, start, end, end + 1, Math.floor(ms + away)];
				for (const time of times) {
					const [isBefore, isSame, isAfter] = ['isBefore', 'isSame', 'isAfter'].map((method) => ask(method, time));
					holds('of isBefore(), isSame() and isAfter() one is true', unit, Number(isBefore) + Number(isSame) + Number(isAfter) === 1);
					holds('isSameOrBefore() is not isAfter()', unit, ask('isSameOrBefore', time) === !isAfter);
					holds('isSameOrAfter() is not isBefore()', unit, ask('isSameOrAfter', time) === !isBefore);
				}
				const [from, to] = [ofOthers.pick(times), ofOthers.pick(times)];
				const isBetween = at().isBetween(new Date(from), new Date(to), unit);
				holds(
					'isBetween() is neither before the first nor after the last one',
					unit,
					isBetween === (ask('isSameOrAfter', from) && ask('isSameOrBefore', to)),
				);
				holds('there is nothing between a date and itself', unit, Object.is(at().diff(at(), unit, true), 0) && Object.is(at().diff(at(), unit), 0));
				if (unit !== 'weeks') {
					holds('setting what it has changes nothing', unit, at().set(unit, at().get(unit)).getTime() === ms);
				}
				const amount = pick([1, 2, 3, 5, 7, 12, 13, 30, -1, -2, -3, -7, -12, -13]);
				const moved = at().add(amount, unit);
				// (not when the clocks skip that time or that day, or the month is shorter)
				if (unit in LENGTHS || isWhole(wallClock(timezone, ms), wallClock(timezone, moved.getTime()), amount, unit)) {
					holds(`diff() counts what add(${amount}) adds`, unit, at().diff(moved, unit) === amount && at().diff(moved, unit, true) === amount);
					holds(`the difference is the same back from there (${amount})`, unit, moved.diff(at(), unit) === -amount);
					if (unit in LENGTHS || !isRepeated(timezone, ms)) {
						holds(`add(${-amount}) goes back again`, unit, moved.clone().add(-amount, unit).getTime() === ms);
					}
					holds(
						`diff_range() ends with what add(${amount}) gives`,
						unit,
						amount < 0 || at().diff_range(moved, unit, 'x')[amount] === moved.getTime(),
					);
				}
				const later = at().add(kk_date.duration(amount, unit)).getTime();
				holds('a duration is added like its amount and unit', unit, later === moved.getTime());
				holds('a duration of hours and less is elapsed time', unit, !(unit in LENGTHS) || later === ms + amount * LENGTHS[unit]);
				holds(`add(${amount}) goes the right way`, unit, Math.sign(moved.getTime() - ms) === Math.sign(amount));
			}
			for (const [amount, unit, sameAmount, sameUnit] of [
				[3, 'weeks', 21, 'days'],
				[-5, 'quarters', -15, 'months'],
				[2, 'years', 24, 'months'],
				[-1, 'years', -4, 'quarters'],
				[2, 'hours', 7200, 'seconds'],
			]) {
				holds(`${amount} ${unit} are ${sameAmount} ${sameUnit}`, unit, at().add(amount, unit).getTime() === at().add(sameAmount, sameUnit).getTime());
			}
			for (const time of [ms - 1, ms, ms + 1]) {
				const date = new Date(time);
				const answers = [at().isBefore(date), at().isSameOrBefore(date), at().isSame(date), at().isSameOrAfter(date), at().isAfter(date)];
				holds(
					'dates are compared to the millisecond',
					'milliseconds',
					answers.join() === [ms < time, ms <= time, ms === time, ms >= time, ms > time].join(),
				);
			}
			const other = at(ms + Math.floor((next() - 0.5) * 4000 * DAY));
			const [months, days, minutes] = ['months', 'days', 'minutes'].map((unit) => at().diff(other, unit));
			holds('12 months are a year', 'years', at().diff(other, 'years') === Math.trunc(months / 12) + 0);
			holds('3 months are a quarter', 'quarters', at().diff(other, 'quarters') === Math.trunc(months / 3) + 0);
			holds('7 days are a week', 'weeks', at().diff(other, 'weeks') === Math.trunc(days / 7) + 0);
			holds('60 minutes are an hour', 'hours', at().diff(other, 'hours') === Math.trunc(minutes / 60) + 0);
		}
	}
	expect(checks.wrong).toEqual([]);
	expect(HISTORIES.length).toBeGreaterThan(300);
	expect(checks.count).toBeGreaterThan(HISTORIES.length * 2 * 100);
});

// The days on which a month, a quarter or a year is over are in dispute between the libraries: those next to the ends of months, and leap days
describe('whole months, quarters and years between dates next to the ends of months', () => {
	const HOUR = 3600000;
	const MONTH_UNITS = Object.keys(MONTHS);
	/** One of the last days of a month, or of the first, some months later */
	const nextToAnEnd = ({ next, pick }, month) => dayOf(1970, month + 1, 1) + pick([-1, -1, -1, -2, -3, -4, 0]) + (next() < 0.1 ? 1 : 0);

	test('are as many as add() can add without passing the later date, and those of Luxon, in every timezone', () => {
		const random = randomNumbers(61);
		const { next, pick } = random;
		const checks = comparisons();
		let moreThanInMoment = 0;
		for (const [timezone] of HISTORIES) {
			for (let i = 0; i < 12; i++) {
				const month = 24 + Math.floor(next() * 12 * 64); // (1972 to 2035)
				const months = [month, month + pick([1, 2, 3, 4, 6, 9, 11, 12, 13, 24, 36, 48, Math.floor(next() * 300)])];
				// (between 08:00 and 20:00, where hardly any clock changes: the hours next to a change are in second-implementation.test.js)
				const dates = months.map((count) => {
					const wall = new Date(nextToAnEnd(random, count) * DAY + Math.floor((8 + next() * 12) * HOUR));
					return DateTime.fromISO(wall.toISOString().slice(0, 23), { zone: timezone });
				});
				// (Samoa, Tokelau and some other islands have skipped a day, which a month can lead to)
				if (dates.some((date) => Math.abs(date.plus({ days: 2 }).offset - date.minus({ days: 2 }).offset) > 20 * 60)) {
					continue;
				}
				const [start, end] = dates.map((date) => date.toMillis());
				const at = (ms) => new kk_date(new Date(ms)).tz(timezone);
				for (const unit of MONTH_UNITS) {
					const expected = Math.trunc(dates[1].diff(dates[0], unit).get(unit));
					const [whole, exact] = [at(start).diff(at(end), unit), at(start).diff(at(end), unit, true)];
					const same = (what, answer, value) => checks.same(() => `${dates.join(' to ')} in ${timezone}, ${unit}: ${what}`, answer, value);
					same('as in Luxon', whole, expected);
					same('the same back', at(end).diff(at(start), unit), -expected || 0);
					same(
						'as many as add() can add',
						at(start).add(whole, unit).getTime() <= end &&
							at(start)
								.add(whole + 1, unit)
								.getTime() > end,
						true,
					);
					same('the decimal number without its fraction', Math.trunc(exact), whole);
					same('the decimal number back', Math.trunc(at(end).diff(at(start), unit, true)) || 0, -whole || 0);
					moreThanInMoment += Number.isInteger(exact) && at(start).add(whole, unit).getTime() !== end ? 1 : 0;
				}
			}
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBeGreaterThan(HISTORIES.length * 11 * 3 * 5);
		expect(moreThanInMoment).toBeGreaterThan(50);
	});

	test('the decimal number is that of moment, and never less than the whole one', () => {
		const random = randomNumbers(71);
		const wrong = [];
		const counts = { moment: 0, whole: 0 };
		for (let i = 0; i < 6000; i++) {
			const month = Math.floor(random.next() * 800);
			const [start, end] = [month, month + random.pick([0, 1, 2, 3, 4, 6, 12, 13, 36, -1, -5, -12])].map(
				(count) => nextToAnEnd(random, count) * DAY + random.pick([0, 9, 12, 12.5, 23.99]) * HOUR,
			);
			for (const unit of MONTH_UNITS) {
				const ofMoment = -moment.utc(start).diff(moment.utc(end), unit, true) || 0;
				const [earlier, later] = [Math.min(start, end), Math.max(start, end)].map((ms) => DateTime.fromMillis(ms, { zone: 'UTC' }));
				const whole = Math.sign(end - start) * Math.trunc(later.diff(earlier, unit).get(unit)) || 0;
				const isLess = Math.abs(ofMoment) < Math.abs(whole);
				counts[isLess ? 'whole' : 'moment']++;
				const answer = new kk_date(new Date(start)).tz('UTC').diff(new Date(end), unit, true);
				if (Math.abs(answer - (isLess ? whole : ofMoment)) > (isLess ? 0 : 1e-10)) {
					wrong.push(`${iso(start)} to ${iso(end)} in ${unit}: ${answer}, in moment ${ofMoment}, whole ${whole}`);
				}
			}
		}
		expect(wrong.slice(0, 20)).toEqual([]);
		expect(counts.whole).toBeGreaterThan(100);
		expect(counts.moment).toBeGreaterThan(15000);
	});
});

test('the calendar repeats after 400 years, also the changes of the clocks', () => {
	const random = randomNumbers(31);
	const { next, pick } = random;
	const checks = comparisons();
	const CYCLE = CYCLE_DAYS * DAY;
	const TEMPLATE = 'MM-DD HH:mm:ss.SSS dddd DDDD Q e w W Z';
	for (const timezone of ['UTC', 'America/New_York', 'America/Santiago', 'Australia/Lord_Howe', 'Europe/Berlin', 'America/Havana', 'Asia/Kolkata']) {
		// The rules that are in force today go on for ever. (Before the first law about time a timezone has one offset)
		for (let i = 0; i < 250; i++) {
			const cycles = timezone === 'UTC' ? pick([1, 2, 600, -1, -5, -600]) : pick([1, 2, 5, 600]);
			const ms = Math.floor((dayOf(2101, 0, 1) + next() * CYCLE_DAYS) * DAY);
			const unit = pick(UNITS);
			const weekStartDay = Math.floor(next() * 7);
			const [now, then] = [0, cycles * CYCLE].map((shift) => {
				const at = () => new kk_date(new Date(ms + shift)).tz(timezone).config({ weekStartDay });
				return { shift, at };
			});
			const same = (what, calculate) => checks.same(() => `${timezone} ${iso(ms)} and ${cycles} cycles, ${what}`, calculate(then), calculate(now));
			const amount = pick([1, -1, 3, -7, 12, 30, 100]);
			const away = Math.floor((next() - 0.5) * pick([3, 70, 900]) * DAY);
			same(`add(${amount}, ${unit})`, ({ at, shift }) => at().add(amount, unit).getTime() - shift);
			same(`startOf(${unit})`, ({ at, shift }) => at().startOf(unit).getTime() - shift);
			same(`endOf(${unit})`, ({ at, shift }) => at().endOf(unit).getTime() - shift);
			same('set(months)', ({ at, shift }) => at().set('months', amount).getTime() - shift);
			same(`diff(${away}, ${unit})`, ({ at, shift }) => at().diff(new Date(ms + shift + away), unit, true));
			same('format()', ({ at }) => at().format(TEMPLATE));
			same('gggg', ({ at, shift }) => at().format('gggg') - (shift / CYCLE) * 400);
			same('GGGG', ({ at, shift }) => at().format('GGGG') - (shift / CYCLE) * 400);
		}
	}
	expect(checks.wrong).toEqual([]);
	expect(checks.count).toBe(7 * 250 * 8);
});

test('a timezone with a fixed offset is UTC some time earlier or later', () => {
	const { next, pick } = randomNumbers(41);
	const checks = comparisons();
	const TEMPLATE = 'YYYY-MM-DD HH:mm:ss.SSS dddd DDDD Q e gggg w GGGG W';
	for (const [timezone, hours] of [
		['+05:45', 5.75],
		['-03:30', -3.5],
		['+14:00', 14],
		['-12:00', -12],
		['Etc/GMT-3', 3],
		['+00:01', 1 / 60],
	]) {
		const offset = Math.round(hours * 3600000);
		for (let i = 0; i < 300; i++) {
			const ms = Math.floor((next() - 0.5) * pick([1e13, 1.7e16]));
			const unit = pick(UNITS);
			const weekStartDay = Math.floor(next() * 7);
			const there = () => new kk_date(new Date(ms)).tz(timezone).config({ weekStartDay });
			const inUtc = () => new kk_date(new Date(ms + offset)).tz('UTC').config({ weekStartDay });
			const same = (what, answer, expected) => checks.same(() => `${timezone} ${iso(ms)}, ${what}`, answer, expected);
			const amount = pick([1, -1, 3, -7, 12, 30, 100]);
			const other = Math.floor((next() - 0.5) * pick([3, 70, 900]) * DAY);
			same(`add(${amount}, ${unit})`, there().add(amount, unit).getTime(), inUtc().add(amount, unit).getTime() - offset);
			same(`startOf(${unit})`, there().startOf(unit).getTime(), inUtc().startOf(unit).getTime() - offset);
			same(`endOf(${unit})`, there().endOf(unit).getTime(), inUtc().endOf(unit).getTime() - offset);
			same(`diff(${other}, ${unit})`, there().diff(new Date(ms + other), unit, true), inUtc().diff(new Date(ms + offset + other), unit, true));
			same('format()', there().format(TEMPLATE), inUtc().format(TEMPLATE));
		}
	}
	expect(checks.wrong).toEqual([]);
	expect(checks.count).toBe(6 * 300 * 5);
});

test('in years far away, where the clocks still change', () => {
	for (const timezone of ['America/New_York', 'America/Santiago', 'Australia/Lord_Howe']) {
		for (const [firstYear, lastYear] of [
			[9992, 10008],
			[275740, 275756],
		]) {
			const model = new Model(timezone, firstYear - 3, lastYear + 3);
			expect(model.changes.length).toBeGreaterThan(30);
			const years = [firstYear, lastYear];
			const instants = instantsOf(model, randomNumbers(firstYear), 40, years);
			const make = (date, weekStartDay) => new kk_date(date).tz(timezone).config({ weekStartDay });
			const { count, wrong } = compareWithModel({
				make,
				model,
				instants,
				seed: 5,
				known: [dayOf(firstYear - 2, 0, 1) * DAY, dayOf(lastYear + 3, 0, 1) * DAY],
			});
			expect(wrong).toEqual([]);
			expect(count).toBeGreaterThan(40 * 60);
		}
	}
});

test('in all the years there are, up to both ends of the range of Date, where a result throws that lies beyond it', () => {
	const instants = instantsOfAllYears(randomNumbers(6), 50);
	for (const timezone of ['UTC', '+05:45', '-11:30']) {
		const make = (date, weekStartDay) => new kk_date(date).tz(timezone).config({ weekStartDay });
		const { count, wrong } = compareWithModel({ make, model: new Model(timezone, 1970, 1971), instants, seed: 7 });
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(instants.length * 60);
	}
});

test('with amounts and values of every size: the date they lead to, or "Invalid Date"', () => {
	const { next, pick } = randomNumbers(8);
	const UTC = new Model('UTC', 1970, 1971);
	const checks = comparisons();
	let refused = 0;
	for (let i = 0; i < 6000; i++) {
		const ms = Math.floor(next() * 4e12) - 2e12;
		const unit = pick(UNITS);
		const size = 10 ** (next() * 18);
		// (a fraction of a small number is in the tests above)
		const amount = pick([1, -1]) * Math.floor(size);
		// (Date.UTC, which the model asks, ends at the same instants)
		const isFar = size * (LENGTHS[unit] ?? DAY * (MONTHS[unit] === undefined ? 1 : MONTHS[unit] * 28)) > 2 * MAX_DATE;
		for (const [method, args] of [
			['add', [amount, unit]],
			['set', [unit, amount]],
		]) {
			if (args[0] === 'weeks') {
				continue;
			}
			const expected = isFar ? Number.NaN : UTC[method](ms, ...args);
			const date = new kk_date(new Date(ms)).tz('UTC');
			const answer = answerOf(() => date[method](...args));
			const isRefused = !(Math.abs(expected) <= MAX_DATE);
			refused += isRefused ? 1 : 0;
			checks.same(`${iso(ms)}: ${method}(${args.join(', ')})`, answer, isRefused ? 'Invalid Date' : expected);
			checks.same(`${iso(ms)} after ${method}(${args.join(', ')})`, date.getTime(), isRefused ? ms : expected);
		}
	}
	expect(checks.wrong).toEqual([]);
	expect(checks.count).toBeGreaterThan(20000);
	expect(refused).toBeGreaterThan(5000);
});

describe('fromNow()', () => {
	const [MINUTE, HOUR] = [60000, 3600000];

	/** The amount and the unit by the documented limits, and whether a word such as "yesterday" is true in the calendar */
	function relative(model, now, ms) {
		const distance = Math.abs(ms - now);
		const sign = ms < now ? -1 : 1;
		const [seconds, minutes, hours, days] = [1000, MINUTE, HOUR, DAY].map((length) => Math.floor(distance / length + 0.5));
		if (hours < 22) {
			// (up to 44 seconds, 44 minutes and 21 hours)
			const [amount, unit] = seconds < 45 ? [seconds, 'second'] : minutes < 45 ? [Math.max(minutes, 1), 'minute'] : [Math.max(hours, 1), 'hour'];
			return [sign * amount || 0, unit, true];
		}
		const [from, to] = [now, ms].map((time) => model.split(time)[0]);
		if (days < 26) {
			const amount = sign * Math.max(days, 1);
			return [amount, 'day', to - from === amount];
		}
		// whole months of the calendar from the earlier one, and the rest of the days in months of 146097 / 4800
		const [earlier, later] = [Math.min(now, ms), Math.max(now, ms)];
		let count = 0;
		while (model.add(earlier, count + 1, 'months') <= later) {
			count++;
		}
		const months = count + ((later - model.add(earlier, count, 'months')) / DAY) * (4800 / 146097);
		const [first, last] = [dateOf(from), dateOf(to)];
		const years = last.year - first.year;
		if (Math.round(months) < 11) {
			const amount = sign * Math.max(Math.round(months), 1);
			return [amount, 'month', years * 12 + last.month - first.month === amount];
		}
		const amount = sign * Math.max(Math.round(months / 12), 1);
		return [amount, 'year', years === amount];
	}

	test('says the amount that has passed, and a word only when it is true on the calendar of the timezone', () => {
		const { next, pick } = randomNumbers(51);
		const checks = comparisons();
		const words = new Set();
		// (a half of each unit is where the next amount begins)
		const LIMITS = [45, 90].map((seconds) => seconds * 1000);
		LIMITS.push(...[1.5, 44.5, 90].map((minutes) => minutes * MINUTE), ...[21.5, 22, 24, 35, 36, 47, 48].map((hours) => hours * HOUR));
		LIMITS.push(...[25.5, 26, 27, 28, 29, 30, 31, 44, 45, 46, 47, 60, 304, 319, 320, 321, 345, 365, 366, 547, 548, 731].map((days) => days * DAY));
		const languages = { en: {}, tr: {}, de: {} };
		for (const [locale, formatters] of Object.entries(languages)) {
			formatters.always = new Intl.RelativeTimeFormat(locale, { numeric: 'always' });
			formatters.auto = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
		}
		for (const [timezone, presents] of Object.entries({
			UTC: ['2026-12-31T23:59:59Z', '2027-01-01T00:00:00Z', '2024-02-29T12:00:00Z', '2026-03-31T23:30:00Z'],
			'Europe/Berlin': ['2026-10-25T00:30:00Z', '2026-10-25T01:30:00Z', '2026-03-29T01:00:00Z'],
			'America/New_York': ['2026-03-08T06:59:59Z', '2026-11-01T05:30:00Z', '2026-01-31T04:30:00Z'],
			'America/Santiago': ['2026-09-06T04:00:00Z', '2026-04-05T02:30:00Z'],
			'Asia/Tokyo': ['2026-05-31T15:00:00Z', '2026-08-31T14:59:59Z'],
		})) {
			const model = new Model(timezone, 2015, 2040);
			for (const present of presents) {
				const now = Date.parse(present);
				const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
				for (let i = 0; i < 260; i++) {
					const away = i < 100 ? LIMITS[i % LIMITS.length] + pick([-1, 0, 1, -HOUR, HOUR]) : Math.floor(next() ** 3 * pick([60, 1200]) * DAY);
					const ms = now + pick([1, -1]) * away;
					const locale = pick(['en', 'tr', 'de']);
					const [amount, unit, isTrue] = relative(model, now, ms);
					words.add(`${unit} ${isTrue}`);
					const expected = languages[locale][isTrue ? 'auto' : 'always'].format(amount, unit);
					const text = new kk_date(new Date(ms)).config({ timezone, locale }).fromNow();
					checks.same(() => `${timezone}, now ${present}, ${iso(ms)} in ${locale}`, text, expected);
				}
				clock.mockRestore();
			}
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBe(14 * 260);
		expect([...words].sort()).toEqual([
			...['day false', 'day true', 'hour true', 'minute true', 'month false', 'month true', 'second true', 'year false', 'year true'],
		]);
	});
});
