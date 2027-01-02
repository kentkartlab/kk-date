// kk_date.duration().

const { DAY_MS } = require('../core/numbers');
const { invalidUnit, invalidAmount } = require('../core/errors');
const { timeInMilliseconds } = require('../../constants');

/**
 * @description A length of time, divided into parts. Every part has the sign of the whole.
 * @param {number} time - a whole number, also zero or negative
 * @param {"years" | "quarters" | "months" | "weeks" | "days" | "hours" | "minutes" | "seconds" | "milliseconds"} type
 * @returns {{years: number, months: number, weeks: number, days: number, hours: number, minutes: number, seconds: number, milliseconds: number, $kk_date: {milliseconds: number, amount?: number, unit?: string}, asMilliseconds: function(): number, asSeconds: function(): number, asMinutes: function(): number, asHours: function(): number, asDays: function(): number, asWeeks: function(): number, asMonths: function(): number, asQuarters: function(): number, asYears: function(): number, valueOf: function(): number}}
 * @example
 * // Example usage:
 * const result = duration(1234, 'minutes');
 * console.log(result);
 * // Output: { years: 0, months: 0, weeks: 0, days: 0, hours: 20, minutes: 34, seconds: 0, milliseconds: 0 }
 */
function duration(time, type) {
	if (!Number.isInteger(time)) {
		throw invalidAmount('duration', time);
	}
	const length = typeof type === 'string' ? timeInMilliseconds[type] : undefined;
	if (typeof length !== 'number') {
		throw invalidUnit('duration', type);
	}
	// (|| 0: a zero has no sign)
	const _milliseconds = time * length || 0;
	const sign = time < 0 ? -1 : 1;
	const signed = (count) => sign * count || 0;

	// The milliseconds of a long duration are no exact number any more, so the years are counted in the unit itself:
	// after `cycle` units a whole number of years is over (365 weeks are 7 years), and less than that is exact.
	const amount = Math.abs(time);
	const cycle = length < DAY_MS ? timeInMilliseconds.years / length : 365;
	let rest = (amount % cycle) * length;
	let years = Math.floor(rest / timeInMilliseconds.years);
	rest -= years * timeInMilliseconds.years;
	years += Math.floor(amount / cycle) * ((cycle * length) / timeInMilliseconds.years);
	const months = Math.floor(rest / timeInMilliseconds.months);
	rest -= months * timeInMilliseconds.months;
	const weeks = Math.floor(rest / timeInMilliseconds.weeks);
	rest -= weeks * timeInMilliseconds.weeks;
	const days = Math.floor(rest / timeInMilliseconds.days);
	rest -= days * timeInMilliseconds.days;
	const hours = Math.floor(rest / timeInMilliseconds.hours);
	rest -= hours * timeInMilliseconds.hours;
	const minutes = Math.floor(rest / timeInMilliseconds.minutes);
	rest -= minutes * timeInMilliseconds.minutes;
	const seconds = Math.floor(rest / timeInMilliseconds.seconds);

	return {
		years: signed(years),
		months: signed(months),
		weeks: signed(weeks),
		days: signed(days),
		hours: signed(hours),
		minutes: signed(minutes),
		seconds: signed(seconds),
		milliseconds: signed(rest - seconds * timeInMilliseconds.seconds),
		// What add() reads. A month has no length on the calendar: a duration of days and longer is added as what it was made of
		$kk_date: length < DAY_MS ? { milliseconds: _milliseconds } : { milliseconds: _milliseconds, amount: time || 0, unit: type },
		asMilliseconds: () => _milliseconds,
		asSeconds: () => _milliseconds / timeInMilliseconds.seconds,
		asMinutes: () => _milliseconds / timeInMilliseconds.minutes,
		asHours: () => _milliseconds / timeInMilliseconds.hours,
		asDays: () => _milliseconds / timeInMilliseconds.days,
		asWeeks: () => _milliseconds / timeInMilliseconds.weeks,
		asMonths: () => _milliseconds / timeInMilliseconds.months,
		asQuarters: () => _milliseconds / timeInMilliseconds.quarters,
		asYears: () => _milliseconds / timeInMilliseconds.years,
		valueOf: () => _milliseconds, // (a > b, a <= b, a - b)
	};
}

module.exports = { duration };
