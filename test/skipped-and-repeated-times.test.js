const { test, expect, afterEach } = require('@jest/globals');
const kk_date = require('../index');
const { format_types } = require('../constants');
const { DAY, Model, dateOf, tokensAt, randomNumbers } = require('./helpers/calendar-model');
const { iso, comparisons, instantsOf } = require('./helpers/compare-with-model');

// A text next to a change of the clocks, in every notation of a whole date: which instant it is with each choice of `disambiguation`, wherever that
// is made. The expected instants are those at which the clock shows the text, looked up in the periods of the timezone.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const CHOICES = ['compatible', 'earlier', 'later', 'reject'];
const ZONES = [
	'Europe/Istanbul',
	'America/New_York',
	'America/Santiago',
	'Australia/Lord_Howe',
	'America/St_Johns',
	'Pacific/Apia',
	'Africa/Casablanca',
	'Asia/Beirut',
	'America/Havana',
	'Atlantic/Azores',
	'Africa/Cairo',
	'America/Toronto',
	'Antarctica/Troll',
	'America/Nuuk',
];

afterEach(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, disambiguation: 'compatible', strict: false });
	kk_date.caching({ status: false });
});

// The predefined formats are read with their format, and most of them without one: not those that can mean another date
const isWholeDate = (template) => /YYYY/.test(template) && /M/.test(template) && /D/.test(template);
const FORMATS = Object.keys(format_types).filter(isWholeDate);
const WITHOUT_FORMAT = [
	...FORMATS.filter((template) => !['MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-DD-MM'].includes(template)),
	'M/D/YYYY',
	'YYYY-MM-DDTHH:mm',
	'YYYY-MM-DDTHH:mm:ss.SSS',
	'YYYY-MM-DD H:mm:ss.SSS',
	'YYYY/MM/DD HH:mm',
	'D.M.YYYY H:mm',
	'M/D/YYYY h:mm:ss A',
	'YYYYMMDD[T]HHmmss',
	'GGGG-[W]WW-E',
	'GGGG-[W]WW-E[T]HH:mm',
	'YYYY-DDDD[T]HH:mm:ss',
	'MMMM D, YYYY',
	'MMMM Do, YYYY h:mm a',
	'D MMMM YYYY HH:mm:ss',
	'dddd, D MMMM YYYY HH:mm',
	'HH:mm D MMMM YYYY',
	'DD/MMM/YYYY:HH:mm:ss',
	'YYYY:MM:DD HH:mm:ss',
];
const MONTH_NAMES = 'January February March April May June July August September October November December'.split(' ');
const DAY_NAMES = 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ');

/** Writes a wall clock without the help of format() */
function write(template, wall) {
	const { month, weekday } = dateOf(Math.floor(wall / DAY));
	const values = { ...tokensAt(wall, 0, 0), MMMM: MONTH_NAMES[month], MMM: MONTH_NAMES[month].slice(0, 3), dddd: DAY_NAMES[weekday] };
	return template.replace(/\[(\w+)\]|YYYY|GGGG|MMMM|MMM|dddd|DDDD|SSS|MM|DD|WW|HH|hh|mm|ss|Do|[MDEHhAa]/g, (token, text) => text ?? values[token]);
}

/** How much of a wall clock a notation leaves out */
function precisionOf(template) {
	const [, precision] = [
		[/SSS/, 1],
		[/ss/, 1000],
		[/mm/, 60000],
		[/H|h/, 3600000],
		[/D|E/, DAY],
	].find(([token]) => token.test(template));
	return precision;
}

/** @returns {{instants: Array<number|string>, kind: string}} for each of the CHOICES the instant, or the message of the error */
function expectedOf(model, wall, isDate) {
	const instants = model.instantsOf(wall);
	const kind = ['is skipped', 'occurs once', 'occurs twice'][instants.length];
	const [earlier, later] = instants.length === 0 ? model.readingsInGap(wall) : [instants[0], instants.at(-1)];
	const why = instants.length === 0 ? 'does not exist' : 'occurs twice';
	const reject = instants.length === 1 ? instants[0] : `Invalid Date: ${iso(wall).slice(0, 19).replace('T', ' ')} ${why} in ${model.timezone}`;
	let compatible = instants[0] ?? later;
	if (isDate) {
		// the first moment of the day: the clock shows its midnight or a later time for the first time
		const first = model.periodsNear(wall).find(({ until, offset }) => until + offset > wall);
		compatible = Math.max(first.from, wall - first.offset);
	}
	return { instants: [compatible, earlier, later, reject], kind };
}

function read(...args) {
	try {
		return new kk_date(...args).getTime();
	} catch ({ message }) {
		return message;
	}
}

test('every notation, next to the changes of the clocks', () => {
	const random = randomNumbers(1);
	const { next, pick } = random;
	const checks = comparisons();
	const kinds = {};
	const notations = [...FORMATS.map((template) => [template, template]), ...WITHOUT_FORMAT.map((template) => [template])];
	const used = new Set();
	for (const timezone of ZONES) {
		const model = new Model(timezone);
		for (const [i, ms] of instantsOf(model, random, 150, [1903, 2056]).entries()) {
			const [template, format] = notations[(i + ZONES.indexOf(timezone) * 7) % notations.length];
			used.add(template + format);
			const precision = precisionOf(template);
			// anywhere near a change, at its two readings of the clock, or between them, where the skipped and the repeated times are
			const change = pick(model.periods.slice(1));
			const [low, high] = [change.offset, model.offsetAt(change.from - 1)].sort((a, b) => a - b).map((offset) => change.from + offset);
			const near = pick([model.wallAt(ms), pick([low, high]) + pick([0, -1, 60000]), low + Math.floor(next() * (high - low))]);
			const wall = Math.floor(near / precision) * precision;
			const text = write(template, wall);
			const { instants, kind } = expectedOf(model, wall, precision === DAY);
			kinds[kind] = (kinds[kind] ?? 0) + 1;
			for (const [index, disambiguation] of CHOICES.entries()) {
				const same = (where, answer) =>
					checks.same(`${text} (${format}) ${kind} in ${timezone}, ${disambiguation} ${where}`, answer, instants[index]);
				same('as an option', read(text, format, { timezone, disambiguation }));
				same('and strict', read(text, format, { timezone, disambiguation, strict: true }));
				kk_date.config({ timezone, disambiguation: pick(CHOICES) });
				same('in the global timezone', read(text, format, { disambiguation }));
				kk_date.config({ disambiguation });
				same('as the global setting', read(text, format));
				kk_date.caching({ status: true });
				same('in the cache', [read(text, format), read(text, format)][1]);
				// (kept with another choice before)
				kk_date.config({ disambiguation: CHOICES[(index + 1) % 4] });
				same('in the cache, as an option', read(text, format, { disambiguation }));
				kk_date.caching({ status: false });
			}
			const [compatible, earlier, later, reject] = instants;
			checks.same(`${text} in ${timezone}: earlier, compatible, later`, earlier <= compatible && compatible <= later, true);
			checks.same(`${text} in ${timezone}: "reject" throws when they differ`, typeof reject === 'string', earlier !== later);
		}
	}
	expect(checks.wrong).toEqual([]);
	expect(checks.count).toBe(ZONES.length * 150 * (4 * 6 + 2));
	expect(used.size).toBe(notations.length);
	expect(FORMATS).toHaveLength(33);
	expect(Math.min(kinds['is skipped'], kinds['occurs once'], kinds['occurs twice'])).toBeGreaterThan(300); // of 2,100
});

test('a date without a time, on every day on which the clocks change', () => {
	const checks = comparisons();
	const NOTATIONS = ['YYYY-MM-DD', 'DD.MM.YYYY', 'D MMMM YYYY', 'YYYYMMDD'];
	for (const timezone of ZONES) {
		const model = new Model(timezone);
		for (const [i, change] of model.changes.entries()) {
			// the day before the change on the clock, and the one after it (another one where a midnight is skipped or repeated)
			for (const reading of [model.wallAt(change - 1), model.wallAt(change)]) {
				const wall = Math.floor(reading / DAY) * DAY;
				const text = write(NOTATIONS[i % NOTATIONS.length], wall);
				const { instants, kind } = expectedOf(model, wall, true);
				for (const [index, disambiguation] of CHOICES.entries()) {
					checks.same(`${text} ${kind} in ${timezone}, ${disambiguation}`, read(text, { timezone, disambiguation }), instants[index]);
				}
			}
		}
	}
	expect(checks.wrong).toEqual([]);
	expect(checks.count).toBeGreaterThan(ZONES.length * 100 * 2 * 4);
});
