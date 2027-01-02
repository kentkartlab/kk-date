const { offsetInIntl } = require('./offset-in-intl');

// A second implementation of the calculations of kk-date, made for the tests: by the definitions in the documentation, not by the algorithms in
// src/, and as short as they allow. It shares nothing with the library: the calendar is that of Date.UTC, the offsets of a timezone are read from
// Intl once, and what a wall clock stands for is looked up in the list of its periods.

const DAY = 86400000;
// The calendar repeats after 400 years, which are 146097 days
const CYCLE_DAYS = 146097;
const MAX_DATE = 8.64e15;
const LENGTHS = { milliseconds: 1, seconds: 1000, minutes: 60000, hours: 3600000 };
const MONTHS = { months: 1, quarters: 3, years: 12 };
const CALENDAR_UNITS = ['days', 'weeks', ...Object.keys(MONTHS)];
const UNITS = [...Object.keys(LENGTHS), ...CALENDAR_UNITS];

/**
 * @param {number} day - from 1970-01-01
 * @returns {{year: number, month: number, day: number, weekday: number}} month 0-11, weekday 0-6 from Sunday
 */
function dateOf(day) {
	const cycles = Math.floor(day / CYCLE_DAYS);
	const date = new Date((day - cycles * CYCLE_DAYS) * DAY); // (1970 to 2369)
	return { year: date.getUTCFullYear() + cycles * 400, month: date.getUTCMonth(), day: date.getUTCDate(), weekday: date.getUTCDay() };
}

/**
 * @param {number} year
 * @param {number} month - 0-11; others are in the years before and after
 * @param {number} day - others than those of the month roll over
 * @returns {number} days from 1970-01-01
 */
function dayOf(year, month, day) {
	const realYear = year + Math.floor(month / 12);
	const cycles = Math.floor(realYear / 400) - 5; // (2000 to 2399)
	return Date.UTC(realYear - cycles * 400, month - Math.floor(month / 12) * 12, 1) / DAY + cycles * CYCLE_DAYS + day - 1;
}

/** The day some months after another one: the last one of its month, when that is shorter */
function addMonths(day, months) {
	const date = dateOf(day);
	const first = dayOf(date.year, date.month + months, 1);
	return Math.min(first + date.day - 1, dayOf(date.year, date.month + months + 1, 1) - 1);
}

/** A number without its fraction, never -0 */
const whole = (number) => Math.trunc(number) || 0;

/** The nearest whole number; a half is rounded away from zero */
const rounded = (number) => Math.sign(number) * Math.floor(Math.abs(number) + 0.5) || 0;

/** The first day of the calendar's period that a day is in, or of the one `count` later */
function firstDay(day, unit, weekStartDay, count = 0) {
	if (unit === 'days') {
		return day + count;
	}
	if (unit === 'weeks') {
		let first = day;
		while (dateOf(first).weekday !== weekStartDay) {
			first--;
		}
		return first + 7 * count;
	}
	const { year, month } = dateOf(day);
	return dayOf(year, (Math.floor(month / MONTHS[unit]) + count) * MONTHS[unit], 1);
}

/** The offsets of a timezone from one instant to another: [{ from, until, offset }] */
function periodsOf(timezone, from, until) {
	// (no two changes are within 6 days)
	const step = 6 * DAY;
	const periods = [{ from: Number.NEGATIVE_INFINITY, until: Number.POSITIVE_INFINITY, offset: offsetInIntl(timezone, from) }];
	for (let start = from; start < until; start += step) {
		const last = periods[periods.length - 1];
		const end = Math.min(start + step, until);
		const offset = offsetInIntl(timezone, end);
		if (offset !== last.offset) {
			let [lo, hi] = [start, end];
			while (hi - lo > 1000) {
				const middle = lo + Math.floor((hi - lo) / 2000) * 1000;
				if (offsetInIntl(timezone, middle) === offset) {
					hi = middle;
				} else {
					lo = middle;
				}
			}
			last.until = hi;
			periods.push({ from: hi, until: Number.POSITIVE_INFINITY, offset });
		}
	}
	return periods;
}

/** The clocks of a timezone, for instants of some years; before and after them they are as in the first and the last one. */
class Model {
	/**
	 * @param {string} timezone
	 * @param {number} [firstYear]
	 * @param {number} [lastYear]
	 * @param {function(string, number, number): Array<{from: number, until: number, offset: number}>} [readPeriods] - where the offsets come from
	 */
	constructor(timezone, firstYear = 1900, lastYear = 2060, readPeriods = periodsOf) {
		this.timezone = timezone;
		const bound = (year) => Math.max(-MAX_DATE, Math.min(MAX_DATE, dayOf(year, 0, 1) * DAY));
		this.periods = readPeriods(timezone, bound(firstYear), bound(lastYear + 1));
		/** When the offset changes */
		this.changes = this.periods.slice(1).map((period) => period.from);
	}

	periodAt(ms) {
		let [lo, hi] = [0, this.periods.length - 1];
		while (lo < hi) {
			const middle = Math.ceil((lo + hi) / 2);
			if (this.periods[middle].from <= ms) {
				lo = middle;
			} else {
				hi = middle - 1;
			}
		}
		return lo;
	}

	offsetAt(ms) {
		return this.periods[this.periodAt(ms)].offset;
	}

	/** What the clock shows, as if it were UTC */
	wallAt(ms) {
		return ms + this.offsetAt(ms);
	}

	/** The periods in which the clock can show something within two days of a wall clock */
	periodsNear(wall) {
		return this.periods.slice(this.periodAt(wall - 2 * DAY), this.periodAt(wall + 2 * DAY) + 1);
	}

	/** All instants at which the clock shows a wall clock, in order: none in a gap, two in an hour that is repeated */
	instantsOf(wall) {
		return this.periodsNear(wall)
			.filter(({ from, until, offset }) => from <= wall - offset && wall - offset < until)
			.map(({ offset }) => wall - offset);
	}

	/**
	 * The two readings of a wall clock the clocks skip: with the offset after the gap, which is before it, and with the one before the gap.
	 *
	 * @returns {number[]} earlier, later
	 */
	readingsInGap(wall) {
		const near = this.periodsNear(wall);
		const index = near.findIndex(({ until, offset }, i) => until + offset <= wall && wall < until + near[i + 1]?.offset);
		return [wall - near[index + 1].offset, wall - near[index].offset];
	}

	/** The instant a wall clock stands for: the one with this offset, else the first one, and behind a gap that skips it */
	instantOf(wall, offset) {
		const instants = this.instantsOf(wall);
		return instants.find((ms) => ms + offset === wall) ?? instants[0] ?? this.readingsInGap(wall)[1];
	}

	/** When a day begins: the clock has shown a time before its midnight for the last time */
	startOfDay(day) {
		const midnight = day * DAY;
		return Math.max(
			...this.periodsNear(midnight)
				.filter(({ from, offset }) => from < midnight - offset)
				.map(({ until, offset }) => Math.min(until, midnight - offset)),
		);
	}

	/** The day an instant is in: the last one that has begun */
	dayAt(ms) {
		let day = Math.floor(ms / DAY) + 2;
		while (this.startOfDay(day) > ms) {
			day--;
		}
		return day;
	}

	startOf(ms, unit, weekStartDay) {
		if (unit in LENGTHS) {
			const { from, offset } = this.periods[this.periodAt(ms)];
			return Math.max(from, Math.floor((ms + offset) / LENGTHS[unit]) * LENGTHS[unit] - offset);
		}
		return this.startOfDay(firstDay(this.dayAt(ms), unit, weekStartDay));
	}

	endOf(ms, unit, weekStartDay) {
		if (unit in LENGTHS) {
			const { until, offset } = this.periods[this.periodAt(ms)];
			return Math.min(until, (Math.floor((ms + offset) / LENGTHS[unit]) + 1) * LENGTHS[unit] - offset) - 1;
		}
		return this.startOfDay(firstDay(this.dayAt(ms), unit, weekStartDay, 1)) - 1;
	}

	/** The day of an instant on the clock, and the time of day */
	split(ms) {
		const wall = this.wallAt(ms);
		const day = Math.floor(wall / DAY);
		return [day, wall - day * DAY];
	}

	add(ms, amount, unit) {
		if (unit in LENGTHS) {
			return whole(ms + Number((amount * LENGTHS[unit]).toFixed(3))); // (parts of a millisecond are cut off)
		}
		const [day, time] = this.split(ms);
		const count = rounded(unit === 'weeks' ? amount * 7 : unit === 'days' ? amount : amount * MONTHS[unit]);
		const target = unit === 'weeks' || unit === 'days' ? day + count : addMonths(day, count);
		return this.instantOf(target * DAY + time, this.offsetAt(ms));
	}

	get(ms, unit) {
		const [day, time] = this.split(ms);
		const { year, month, day: dayOfMonth } = dateOf(day);
		return {
			milliseconds: time % 1000,
			seconds: Math.floor(time / 1000) % 60,
			minutes: Math.floor(time / 60000) % 60,
			hours: Math.floor(time / 3600000),
			days: dayOfMonth,
			months: month,
			quarters: Math.floor(month / 3) + 1,
			years: year,
		}[unit];
	}

	set(ms, unit, value) {
		const [day, time] = this.split(ms);
		const difference = whole(value) - this.get(ms, unit);
		const wall =
			unit in LENGTHS
				? day * DAY + time + difference * LENGTHS[unit]
				: (unit === 'days' ? day + difference : addMonths(day, difference * MONTHS[unit])) * DAY + time;
		return this.instantOf(wall, this.offsetAt(ms));
	}

	/**
	 * Where `end` is on the scale of the dates that are 0, 1, 2 … months (or -1, -2 …) after `start`, as in moment.
	 *
	 * @returns {number[]} the whole months, and the part of another one behind them
	 */
	months(start, end) {
		const [startDay, time] = this.split(start);
		const [endDay] = this.split(end);
		const [from, to] = [dateOf(startDay), dateOf(endDay)];
		if (from.day < to.day) {
			return this.months(end, start).map((part) => -part || 0); // counted from the date with the later day of the month
		}
		const nearest = (to.year - from.year) * 12 + to.month - from.month;
		const at = (count) => {
			const wall = addMonths(startDay, count) * DAY + time;
			const ms = this.instantOf(wall, this.offsetAt(start));
			// (a time that occurs twice is over when the end has reached it on its side of the change)
			return count === nearest && Math.abs(ms - end) < DAY ? this.instantOf(wall, this.offsetAt(end)) : ms;
		};
		const passed = at(nearest) > end ? nearest - 1 : nearest;
		const part = (end - at(passed)) / (at(passed + 1) - at(passed));
		return passed < 0 && part > 0 ? [passed + 1, part - 1] : [passed, part];
	}

	/** Where `count` months, quarters or years after `start` is over for `end`: a time that occurs twice, on its side of the change */
	overAt(start, count, unit, end) {
		const [day, time] = this.split(start);
		return this.instantOf(addMonths(day, count * MONTHS[unit]) * DAY + time, this.offsetAt(end));
	}

	/** How many months, quarters or years can be added to a date, or taken from it, without passing another one. */
	unitsBetween(start, end, unit) {
		const sign = start <= end ? 1 : -1;
		let count = Math.ceil(Math.abs(end - start) / (28 * DAY * MONTHS[unit])) + 1;
		while (count > 0 && (this.overAt(start, sign * count, unit, end) - end) * sign > 0) {
			count--;
		}
		return count;
	}

	/** The difference in a unit, with its fraction */
	diff(start, end, unit) {
		if (unit in LENGTHS) {
			return (end - start) / LENGTHS[unit];
		}
		if (unit in MONTHS) {
			const exact = this.months(start, end).reduce((sum, part) => sum + part) / MONTHS[unit];
			const count = this.wholeDiff(start, end, unit);
			if (Math.abs(exact) < Math.abs(count)) {
				return count; // (never less than the whole units)
			}
			if (Math.abs(exact) < Math.abs(count) + 1) {
				return exact;
			}
			// (the next unit is not over, though moment says so)
			const [next, last] = [this.overAt(start, count + 1, unit, end), this.overAt(start, count, unit, end)];
			return count + 1 - (next - end) / (next - last);
		}
		return (this.wallAt(end) - this.wallAt(start)) / (unit === 'weeks' ? 7 * DAY : DAY);
	}

	/** The difference in whole units. Forward, as many as can be added to the start. Backward, one counts when it is one in either direction */
	wholeDiff(start, end, unit) {
		if (!(unit in MONTHS)) {
			return whole(this.diff(start, end, unit));
		}
		if (start <= end) {
			return this.unitsBetween(start, end, unit);
		}
		return -Math.max(this.unitsBetween(start, end, unit), this.unitsBetween(end, start, unit)) || 0;
	}

	/** The instants of diff_range() */
	range(start, end, unit) {
		const list = [start];
		if (unit in LENGTHS) {
			for (let ms = start + LENGTHS[unit]; ms <= end; ms += LENGTHS[unit]) {
				list.push(ms);
			}
			return list;
		}
		const [startDay, time] = this.split(start);
		const [endDay] = this.split(end);
		for (let count = 1; ; count++) {
			const day = unit === 'days' || unit === 'weeks' ? startDay + count * (unit === 'weeks' ? 7 : 1) : addMonths(startDay, count * MONTHS[unit]);
			if (day > endDay) {
				return list;
			}
			const instant = this.instantOf(day * DAY + time, this.offsetAt(start));
			if (this.split(instant)[0] === day) {
				list.push(instant);
				continue;
			}
			// The time of day is skipped, and behind the gap it is the next day. Before the gap it is on this one, unless the whole day is skipped
			const [earlier] = this.readingsInGap(day * DAY + time);
			if (this.split(earlier)[0] === day) {
				list.push(earlier);
			} else if (unit !== 'days') {
				list.push(instant);
			}
		}
	}
}

/** A year with four digits, and its sign in front */
const fourDigits = (year) => (year < 0 ? '-' : '') + String(Math.abs(year)).padStart(4, '0');
const twoDigits = (year) => (year < 0 && year % 100 !== 0 ? '-' : '') + String(Math.abs(year) % 100).padStart(2, '0');
const pad = (number, length = 2) => String(number).padStart(length, '0');

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st */
function ordinal(number) {
	const teen = Math.floor(number / 10) % 10 === 1;
	return number + (teen ? 'th' : (['th', 'st', 'nd', 'rd'][number % 10] ?? 'th'));
}

/** The number of a week, and the year it belongs to: the one that has `decidingDay` (0-6, counted from its first day) */
function weekOf(first, decidingDay) {
	const { year } = dateOf(first + decidingDay);
	const firstOfYear = dayOf(year, 0, 1);
	return { year, week: Math.floor((first + decidingDay - firstOfYear) / 7) + 1 };
}

/**
 * What every token prints that is neither a name nor the name of a timezone.
 *
 * @param {number} ms - instant
 * @param {number} offset - of the timezone
 * @param {number} weekStartDay
 * @returns {Object<string, string>}
 */
function tokensAt(ms, offset, weekStartDay) {
	const wall = ms + offset;
	const days = Math.floor(wall / DAY);
	const time = wall - days * DAY;
	const { year, month, day, weekday } = dateOf(days);
	const [hour, minute, second, thousandth] = [Math.floor(time / 3600000), Math.floor(time / 60000) % 60, Math.floor(time / 1000) % 60, time % 1000];
	const hour12 = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
	const dayOfYear = days - dayOf(year, 0, 1) + 1;
	const quarter = Math.floor(month / 3) + 1;
	// a week of the locale belongs to the year of its last day, one of ISO 8601 to that of its Thursday
	const localeWeek = weekOf(firstDay(days, 'weeks', weekStartDay), 6);
	const isoWeek = weekOf(firstDay(days, 'weeks', 1), 3);
	const fraction = pad(thousandth, 3);
	const minutes = Math.floor(Math.abs(offset) / 60000);
	const [sign, zone] = [offset < 0 ? '-' : '+', [pad(Math.floor(minutes / 60)), pad(minutes % 60)]];
	return {
		YYYY: fourDigits(year),
		YY: twoDigits(year),
		Q: String(quarter),
		Qo: ordinal(quarter),
		MM: pad(month + 1),
		M: String(month + 1),
		Mo: ordinal(month + 1),
		DD: pad(day),
		D: String(day),
		Do: ordinal(day),
		DDDD: pad(dayOfYear, 3),
		DDD: String(dayOfYear),
		DDDo: ordinal(dayOfYear),
		d: String(weekday),
		do: ordinal(weekday),
		e: String((weekday + 7 - weekStartDay) % 7),
		E: String(weekday || 7),
		gggg: fourDigits(localeWeek.year),
		gg: twoDigits(localeWeek.year),
		ww: pad(localeWeek.week),
		w: String(localeWeek.week),
		wo: ordinal(localeWeek.week),
		GGGG: fourDigits(isoWeek.year),
		GG: twoDigits(isoWeek.year),
		WW: pad(isoWeek.week),
		W: String(isoWeek.week),
		Wo: ordinal(isoWeek.week),
		HH: pad(hour),
		H: String(hour),
		hh: pad(hour12),
		h: String(hour12),
		kk: pad(hour || 24),
		k: String(hour || 24),
		mm: pad(minute),
		m: String(minute),
		ss: pad(second),
		s: String(second),
		S: fraction[0],
		SS: fraction.slice(0, 2),
		SSS: fraction,
		SSSS: `${fraction}0`,
		SSSSSS: `${fraction}000`,
		SSSSSSSSS: `${fraction}000000`,
		A: hour < 12 ? 'AM' : 'PM',
		a: hour < 12 ? 'am' : 'pm',
		Z: `${sign}${zone.join(':')}`,
		ZZ: `${sign}${zone.join('')}`,
		X: String(Math.floor(ms / 1000)),
		x: String(ms),
	};
}

/** Numbers that look like random ones, and are the same in every run (mulberry32) */
function randomNumbers(seed) {
	let state = seed;
	const next = () => {
		state = (state + 0x6d2b79f5) | 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
	const pick = (list) => list[Math.floor(next() * list.length)];
	return { next, pick };
}

module.exports = {
	DAY,
	CYCLE_DAYS,
	MAX_DATE,
	LENGTHS,
	MONTHS,
	CALENDAR_UNITS,
	UNITS,
	dateOf,
	dayOf,
	addMonths,
	Model,
	tokensAt,
	randomNumbers,
};
