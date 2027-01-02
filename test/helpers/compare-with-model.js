const { duration } = require('../../index');
const { DAY, MAX_DATE, LENGTHS, MONTHS, UNITS, dayOf, tokensAt, randomNumbers } = require('./calendar-model');

// Every method that calculates, asked for the same as the model in calendar-model.js. It is a file of its own because the timezone of the system
// needs a process of its own, which loads it, too (see run-in-zone.js).

const HOUR = 3600000;
const AMOUNTS = [1, -1, 2, -2, 3, -3, 5, 7, -7, 11, 12, -12, 13, -13, 24, 25, 31, 48, 100, -366, 0.5, -0.5, 1.5, -1.5, 2.5, 0.4, -0.6, 1 / 3];
const VALUES = {
	milliseconds: [0, 1, 999, 1000, -1, 1.9, -0.5],
	seconds: [0, 1, 30, 59, 60, -1, 1.9, -0.5, 3601],
	minutes: [0, 15, 30, 59, 60, -1, 1.9, -0.5, 1441],
	hours: [0, 1, 2, 3, 12, 23, 24, 25, -1, 1.9, -0.5, 49],
	days: [0, 1, 15, 28, 29, 30, 31, 32, -1, 366, 28.9, -0.5],
	months: [0, 1, 2, 5, 10, 11, 12, 13, -1, -13, 1.9, -0.5, 25],
	quarters: [1, 2, 3, 4, 0, 5, -3, 2.9, -0.5],
};
const ALL_TOKENS = `${Object.keys(tokensAt(0, 0, 0)).join('[|]')}[|]`;
// Instants around a change of the clocks, from whole days before and after it: that is where add() and set() come back to it
const DAYS_AWAY = [0, 0, 0, 1, -1, 2, 7, -7, 14, 30, 31, -31, 90, 365, -365, 730];

// [-1 when the period of the date comes before that of the other one, 0 when it is the same, 1] for which each is true
const COMPARISONS = { isBefore: [-1], isSameOrBefore: [-1, 0], isSame: [0], isSameOrAfter: [0, 1], isAfter: [1] };

const iso = (ms) => (Math.abs(ms) <= MAX_DATE ? new Date(ms).toISOString() : String(ms));

/** The answer, or the message of the error */
function answerOf(call) {
	try {
		const answer = call();
		return typeof answer === 'object' && !Array.isArray(answer) ? answer.getTime() : answer;
	} catch ({ message }) {
		return message;
	}
}

/**
 * Counts comparisons, and keeps the first ones that fail: the list of all could have a hundred thousand.
 *
 * @returns {{count: number, wrong: string[], same: function(string|function(): string, *, *): void}} (a function for a text that takes time to write)
 */
function comparisons() {
	const shown = (value) => (typeof value === 'number' && Math.abs(value) > 1e9 ? iso(value) : String(value));
	return {
		count: 0,
		wrong: [],
		same(call, answer, expected) {
			this.count++;
			if (!Object.is(answer, expected) && this.wrong.length < 25) {
				this.wrong.push(`${typeof call === 'function' ? call() : call}: ${shown(answer)} instead of ${shown(expected)}`);
			}
		},
	};
}

/**
 * Some instants of a model: most of them next to a change of the clocks, the others anywhere in its years. A change across a midnight, or by another
 * length than an hour, is rare, and a day can end in the last minute before one: both are taken as often as all the others.
 *
 * @param {Model} model
 * @param {{next: function(): number, pick: function(Array): *}} random
 * @param {number} count
 * @param {number[]} years - the first and the last one
 * @returns {number[]}
 */
function instantsOf(model, { next, pick }, count, [firstYear, lastYear]) {
	const [first, last] = [dayOf(firstYear, 0, 1) * DAY, dayOf(lastYear + 1, 0, 1) * DAY];
	const changes = model.changes.filter((ms) => ms > first && ms < last);
	const isRare = (ms) => {
		const [before, after] = [ms + model.offsetAt(ms - 1), ms + model.offsetAt(ms)];
		return Math.abs(after - before) !== HOUR || Math.floor(before / DAY) !== Math.floor(after / DAY);
	};
	const rare = changes.filter(isRare);
	const instants = [];
	while (instants.length < count) {
		let ms = first + next() * (last - first);
		if (changes.length > 0 && next() < 0.8) {
			ms = pick(rare.length > 0 && next() < 0.5 ? rare : changes);
			if (next() < 0.4) {
				ms += pick([0, -1, 1, -30000, 30000]);
			} else {
				ms +=
					pick(DAYS_AWAY) * DAY +
					pick([0, -1, 1, -HOUR, HOUR, HOUR / 2, (next() - 0.5) * 3 * HOUR, (next() - 0.5) * 8 * HOUR, (next() - 0.5) * 3 * DAY]);
			}
		}
		if (ms >= first && ms < last) {
			instants.push(Math.floor(ms));
		}
	}
	return instants;
}

/** Instants of years with something special about them, of others, and next to both ends of the range of Date */
function instantsOfAllYears({ next, pick }, count) {
	const years = [
		-271820, -10000, -9999, -1001, -1000, -401, -400, -101, -100, -99, -5, -4, -1, 0, 1, 4, 49, 50, 68, 69, 99, 100, 101, 400, 999, 1000,
	];
	years.push(1582, 1899, 1900, 1969, 1970, 2000, 9998, 9999, 10000, 10001, 99999, 100000, 275759);
	const instants = [];
	for (const year of years) {
		// around 1 January, and around the end of February
		for (const day of [dayOf(year, 0, 1), dayOf(year, 2, 1)]) {
			instants.push(day * DAY + Math.floor(next() * DAY), day * DAY - pick([0, 1]));
		}
	}
	for (let i = 0; i < count; i++) {
		const nextToTheEnd = MAX_DATE - Math.floor(next() * pick([1, DAY, 40 * DAY, 800 * DAY]));
		instants.push(nextToTheEnd, -nextToTheEnd, Math.floor((next() - 0.5) * 2 * MAX_DATE));
	}
	return instants;
}

/**
 * All methods with all units and format() with all tokens, for each of the instants, with random amounts, ends and week starts.
 *
 * @param {object} options
 * @param {function(Date, number): KkDate} options.make - gives an instance in the timezone of the model, with this week start
 * @param {Model} options.model
 * @param {number[]} options.instants
 * @param {number} options.seed
 * @param {number[]} [options.known] - the first and the last instant whose offset the model knows: what leads out of it is left out
 * @returns {{count: number, wrong: string[]}}
 */
function compareWithModel({ make, model, instants, seed, known = [-MAX_DATE, MAX_DATE] }) {
	const { next, pick } = randomNumbers(seed);
	const ofEnds = randomNumbers(seed + 1000);
	const checks = comparisons();
	const isKnown = (ms) => ms >= known[0] && ms <= known[1];
	const inRange = (ms) => (Math.abs(ms) <= MAX_DATE ? ms : 'Invalid Date');
	for (const ms of instants) {
		const weekStartDay = Math.floor(next() * 7);
		const at = () => make(new Date(ms), weekStartDay);
		const same = (method, args, answer, expected) => {
			const shown = () => args.map((arg) => (arg instanceof Date ? arg.toISOString() : arg)).join(', ');
			checks.same(() => `${model.timezone} ${iso(ms)}, week start ${weekStartDay}: ${method}(${shown()})`, answer, expected);
		};
		const text = answerOf(() => at().format(ALL_TOKENS));
		same('format', ['all tokens'], text, `${Object.values(tokensAt(ms, model.offsetAt(ms), weekStartDay)).join('|')}|`);
		for (const unit of UNITS) {
			const amount = pick(AMOUNTS);
			const moved = model.add(ms, amount, unit);
			if (isKnown(moved) || Math.abs(moved) > MAX_DATE) {
				const answer = answerOf(() => at().add(amount, unit));
				same('add', [amount, unit], answer, inRange(moved));
				if (Number.isInteger(amount)) {
					const added = answerOf(() => at().add(duration(amount, unit)));
					same('add', ['a duration of', amount, unit], added, inRange(moved));
				}
			}
			const [start, end] = [model.startOf(ms, unit, weekStartDay), model.endOf(ms, unit, weekStartDay)];
			const answers = [answerOf(() => at().startOf(unit)), answerOf(() => at().endOf(unit))];
			same('startOf', [unit], answers[0], inRange(start));
			same('endOf', [unit], answers[1], inRange(end));
			if (unit !== 'weeks') {
				const field = answerOf(() => at().get(unit));
				same('get', [unit], field, model.get(ms, unit));
				const value =
					unit === 'years' ? pick([0, 50, 99, 100, -0.5, 1999.9, ...[1, -1, 4, -4, 0.5].map((years) => years + field)]) : pick(VALUES[unit]);
				const changed = model.set(ms, unit, value);
				if (isKnown(changed) || Math.abs(changed) > MAX_DATE) {
					const answer = answerOf(() => at().set(unit, value));
					same('set', [unit, value], answer, inRange(changed));
				}
			}
			// The other end of a difference is near, some units away, or exactly some units away
			const away = (next() - 0.4) * 24 * (LENGTHS[unit] ?? (MONTHS[unit] === undefined ? 7 : MONTHS[unit] * 30) * DAY);
			const other = Math.floor(pick([ms + away, ms + away, moved, ms + (next() - 0.5) * 3 * DAY]));
			if (!isKnown(other)) {
				continue;
			}
			const otherDate = new Date(other);
			const difference = answerOf(() => at().diff(otherDate, unit));
			same('diff', [otherDate, unit], difference, model.wholeDiff(ms, other, unit));
			const exact = answerOf(() => at().diff(otherDate, unit, true));
			const expected = model.diff(ms, other, unit);
			// (the fraction of a month is calculated in another order here: its last digits are not the same)
			const isEqual = unit in MONTHS && Math.abs(exact - expected) <= 1e-9 * Math.max(1, Math.abs(expected));
			same('diff', [otherDate, unit, true], isEqual ? expected : exact, expected);
			const [low, high] = pick([
				[new Date(ms), otherDate],
				[otherDate, new Date(ms)],
				[otherDate, otherDate],
			]);
			const isBetween = answerOf(() => at().isBetween(low, high, unit));
			const starts = [low, high].map((time) => model.startOf(time.getTime(), unit, weekStartDay));
			same('isBetween', [low, high, unit], isBetween, starts[0] <= start && start <= starts[1]);
			for (const time of [other, pick([start, end, start - 1, end + 1])]) {
				if (Math.abs(time) <= MAX_DATE && isKnown(time)) {
					const order = Math.sign(start - model.startOf(time, unit, weekStartDay));
					for (const [method, orders] of Object.entries(COMPARISONS)) {
						const answer = answerOf(() => at()[method](new Date(time), unit));
						same(method, [new Date(time), unit], answer, orders.includes(order));
					}
				}
			}
			if (Math.abs(difference) < 400) {
				// (with a template that shows the timezone and the week start, when it is short)
				const template = Math.abs(difference) < 5 ? 'x w e Z' : 'x';
				const range = answerOf(() => at().diff_range(otherDate, unit, template));
				const list = model.range(ms, other, unit);
				if (list.every(isKnown)) {
					const textOf = (time) => {
						const tokens = tokensAt(time, model.offsetAt(time), weekStartDay);
						return template.replace(/\w/g, (token) => tokens[token]);
					};
					const texts = template === 'x' ? list : list.map(textOf);
					same('diff_range', [otherDate, unit, template], String(range), String(texts));
				}
			}
		}
		// From the last day of a month to the time that is some units away from it, and to the days next to that. (As many months have a 31st as not)
		for (const unit of Object.keys(MONTHS)) {
			const last = model.endOf(ms, 'months', 0) - Math.floor(ofEnds.next() * DAY);
			const amount = ofEnds.pick([1, 2, 3, 4, 6, 11, 12, 13, 25, -1, -4, -5, -12]);
			const other = model.add(last, amount, unit) + Math.floor((ofEnds.next() - 0.3) * 2 * DAY);
			if (![last, other].every((time) => isKnown(time) && Math.abs(time) <= MAX_DATE)) {
				continue;
			}
			for (const [from, to] of [
				[last, other],
				[other, last],
			]) {
				const answers = [false, true].map((isDecimal) => answerOf(() => make(new Date(from), weekStartDay).diff(new Date(to), unit, isDecimal)));
				const expected = [model.wholeDiff(from, to, unit), model.diff(from, to, unit)];
				const isEqual = Math.abs(answers[1] - expected[1]) <= 1e-9 * Math.max(1, Math.abs(expected[1]));
				same('diff', [new Date(from), 'to', new Date(to), unit], answers[0], expected[0]);
				same('diff', [new Date(from), 'to', new Date(to), unit, true], isEqual ? expected[1] : answers[1], expected[1]);
			}
		}
		// To this instant from a date that is some units before it, but for some hours: many of these units end at a time the clocks skip, or repeat
		for (const unit of Object.keys(MONTHS)) {
			const amount = ofEnds.pick([1, 2, 5, 12]);
			const from = model.add(ms, -amount, unit) + Math.floor((ofEnds.next() - 0.5) * 4 * 60) * 60000;
			const end = model.add(from, amount, unit);
			for (const to of [ms, end - 1, end]) {
				if (from < to && [from, to].every((time) => isKnown(time) && Math.abs(time) <= MAX_DATE)) {
					const [one, other] = [from, to].map((time) => make(new Date(time), weekStartDay));
					same(
						'diff',
						[new Date(from), 'to', new Date(to), unit],
						answerOf(() => one.diff(other, unit)),
						model.wholeDiff(from, to, unit),
					);
					same(
						'diff',
						[new Date(to), 'to', new Date(from), unit],
						answerOf(() => other.diff(one, unit)),
						model.wholeDiff(to, from, unit),
					);
				}
			}
		}
	}
	return { count: checks.count, wrong: checks.wrong };
}

module.exports = { iso, answerOf, comparisons, instantsOf, instantsOfAllYears, compareWithModel };
