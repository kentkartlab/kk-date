const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const { DateTime } = require('luxon');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { offsetInIntl } = require('./helpers/offset-in-intl');
const { runInZone } = require('./helpers/run-in-zone');
const { implementations } = require('./helpers/temporal');

// Until 1972, the clocks of some places were not a whole number of minutes ahead of UTC or behind it: -11:19:40 in Niue until 1952. Few programs
// write these seconds. Luxon, Moment.js and format() cut them off (-11:19), Temporal rounds (-11:20). With the timezone in brackets behind it, each
// text is the instant it was made of. The offsets are those of Intl, the texts those of the other libraries.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;
const ENGINE_TEMPORAL = implementations.at(-1)[1]; // (the polyfill where the engine has none)

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en' });
});

afterAll(() => {
	kk_date.caching({ status: false });
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const iso = (ms) => new Date(ms).toISOString();
const read = (text, options) => {
	try {
		return new kk_date(text, options).toISOString();
	} catch (error) {
		return error.message;
	}
};

const cutOff = (offset) => Math.trunc(offset / MINUTE);
const rounded = (offset) => Math.sign(offset) * Math.round(Math.abs(offset) / MINUTE);
const two = (number) => String(number).padStart(2, '0');
/** "-11:19" for -679 */
const textOf = (minutes) => `${minutes < 0 ? '-' : '+'}${two(Math.trunc(Math.abs(minutes) / 60))}:${two(Math.abs(minutes) % 60)}`;
const clockAt = (ms, offset) => iso(ms + offset).slice(0, -1);

/** The periods of a timezone until 1972. (The first one is that of the sun, and has no beginning) */
function periodsOf(zone) {
	const periods = [{ zone, from: Date.UTC(1000, 0, 1), offset: offsetInIntl(zone, Date.UTC(1800, 0, 1)) }];
	for (let month = 1; month <= 173 * 12; month++) {
		const offset = offsetInIntl(zone, Date.UTC(1800, month, 1));
		if (offset !== periods.at(-1).offset) {
			let [before, from] = [Date.UTC(1800, month - 1, 1), Date.UTC(1800, month, 1)];
			while (from - before > SECOND) {
				const middle = Math.floor((before + from) / 2 / SECOND) * SECOND;
				[before, from] = offsetInIntl(zone, middle) === offset ? [before, middle] : [middle, from];
			}
			periods.push({ zone, from, offset });
		}
	}
	return periods.map((period, i) => ({ ...period, until: periods[i + 1]?.from ?? Date.UTC(1973, 0, 1) }));
}

const PERIODS = Intl.supportedValuesOf('timeZone').flatMap(periodsOf);
const WITH_SECONDS = PERIODS.filter(({ offset }) => offset % MINUTE !== 0);

// Where the clocks went back by a few seconds, these occurred twice, and two instants can have the same text
const SMALL_CHANGES = PERIODS.flatMap((period, i) => {
	const before = PERIODS[i - 1];
	const lost = before?.zone === period.zone ? before.offset - period.offset : 0;
	return lost > 0 && lost < 2 * MINUTE ? [{ ...period, before: before.offset, lost }] : [];
});
const ZONES_WITH_SMALL_CHANGES = new Set(SMALL_CHANGES.map(({ zone }) => zone));

/** The first and the last moments of a period, and some in it */
const momentsOf = ({ from, until }) => [
	from,
	from + 1,
	from + SECOND,
	from + MINUTE,
	Math.floor((from + until) / 2),
	until - MINUTE,
	until - SECOND,
	until - 1,
];

/**
 * The first instant a text can have been made of: the clocks of the timezone show its time, and one of the two kinds of programs writes these minutes
 * for the offset.
 */
function firstWith(zone, ms, minutes) {
	const wall = ms + offsetInIntl(zone, ms);
	const offsets = [ms - DAY, ms, ms + DAY].map((near) => offsetInIntl(zone, near));
	const possible = offsets.filter((offset) => offsetInIntl(zone, wall - offset) === offset && [cutOff(offset), rounded(offset)].includes(minutes));
	return Math.min(...possible.map((offset) => wall - offset));
}

test('there are hundreds of such periods, and for half of them the two ways to write the offset differ', () => {
	expect(WITH_SECONDS.length).toBeGreaterThan(480);
	expect(WITH_SECONDS.filter(({ offset }) => cutOff(offset) !== rounded(offset)).length).toBeGreaterThan(240);
});

describe('a text with the timezone in brackets is the instant it was made of', () => {
	const MODES = [
		['as it is', {}, false],
		['strict', { strict: true }, false],
		['with caching()', {}, true],
	];
	// [the writer, what it writes, the minutes of the offset in it]
	const WRITERS = [
		['format()', ({ zone }, ms) => `${new kk_date(new Date(ms)).tz(zone).format('YYYY-MM-DDTHH:mm:ss.SSSZ')}[${zone}]`, cutOff],
		['Luxon', ({ zone }, ms) => DateTime.fromMillis(ms, { zone }).toISO({ extendedZone: true }), cutOff],
		['Temporal', ({ zone }, ms) => ENGINE_TEMPORAL.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone).toString(), rounded],
	];

	test.each(WRITERS)('%s', (writer, write, minutesOf) => {
		const wrong = [];
		let count = 0;
		for (const period of WITH_SECONDS) {
			const { zone, offset } = period;
			for (const ms of momentsOf(period)) {
				const text = write(period, ms);
				// (what is asked is what has to be asked: this writer, and this offset)
				expect(text.slice(text.search(/[+-]\d\d:\d\d\[/))).toBe(`${textOf(minutesOf(offset))}[${zone}]`);
				const expected = firstWith(zone, ms, minutesOf(offset));
				if (expected !== ms && !ZONES_WITH_SMALL_CHANGES.has(zone)) {
					wrong.push(`${text}: why is this not ${iso(ms)}?`);
				}
				if (writer === 'Temporal') {
					expect([text, ENGINE_TEMPORAL.ZonedDateTime.from(text).epochMilliseconds]).toEqual([text, expected]);
				}
				for (const [mode, options, status] of MODES) {
					kk_date.caching({ status });
					count++;
					const result = [read(text, options), read(text, options)].at(-1); // (the second one is from the cache)
					if (result !== iso(expected)) {
						wrong.push(`${text}, ${mode}: ${result}, not ${iso(expected)}`);
					}
				}
			}
		}
		kk_date.caching({ status: false });
		expect(wrong).toEqual([]);
		expect(count).toBe(WITH_SECONDS.length * 8 * MODES.length);
	});

	// (its data are its own: only where it has the same offset)
	test('Moment.js', () => {
		const wrong = [];
		let count = 0;
		for (const period of WITH_SECONDS) {
			const { zone, offset } = period;
			for (const ms of momentsOf(period)) {
				const date = moment.tz(ms, zone);
				if (Math.round(date.utcOffset() * 60) * SECOND !== offset) {
					continue;
				}
				count++;
				const text = `${date.format('YYYY-MM-DDTHH:mm:ss.SSSZ')}[${zone}]`;
				const result = read(text, { strict: count % 2 === 0 });
				if (result !== iso(firstWith(zone, ms, cutOff(offset)))) {
					wrong.push(`${text}: ${result}, not ${iso(ms)}`);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(3500);
	});

	test('format() without a template, in every year', () => {
		const wrong = [];
		for (const [zone, offset] of [
			['Pacific/Niue', '-11:19'],
			['Europe/Istanbul', '+01:55'],
			['Asia/Manila', '-15:56'],
			['America/Juneau', '+15:02'],
			['Europe/London', '-00:01'],
		]) {
			for (const year of ['-271821-06', '-000001-01', '+000000-02', '0001-01', '0099-12', '1000-07', '1582-10', '1700-03', '1840-08']) {
				const ms = Date.parse(`${year}-15T20:30:45Z`);
				const text = new kk_date(new Date(ms)).tz(zone).format();
				expect(text.slice(-6)).toBe(offset);
				if (read(`${text}[${zone}]`) !== iso(ms)) {
					wrong.push(`${text}[${zone}]: ${read(`${text}[${zone}]`)}, not ${iso(ms)}`);
				}
			}
		}
		expect(wrong).toEqual([]);
	});

	test('in every notation that has room for a timezone', () => {
		const expected = '1940-06-15T21:49:40.000Z';
		const DATES = ['1940-06-15T10:30:00', '1940-06-15 10:30:00', '1940-06-15T10:30', '19400615T103000', '1940-06-15T10:30:00.000000'];
		const texts = DATES.flatMap((date) => ['-11:19', '-1119', '-11:20', '-1120', '-11:19:40', '-111940'].map((offset) => `${date}${offset}`));
		const ENDS = ['[Pacific/Niue]', '[!Pacific/Niue]', '[pacific/niue]', '[Pacific/Niue][u-ca=hebrew]'];
		const zoned = texts.flatMap((text) => ENDS.map((end) => text + end));
		expect(zoned.length).toBe(120);
		expect(zoned.filter((text) => read(text) !== expected || read(text, { strict: true }) !== expected)).toEqual([]);
		// (without the timezone, the offset is what it says)
		expect([read('1940-06-15T10:30:00-11:19'), read('1940-06-15T10:30:00-11:20')]).toEqual(['1940-06-15T21:49:00.000Z', '1940-06-15T21:50:00.000Z']);
	});

	test('in the timezone of the system', () => {
		const ZONES = ['Pacific/Niue', 'Africa/Monrovia', 'Europe/Amsterdam', 'America/Paramaribo', 'Asia/Kolkata'];
		const samples = ZONES.map((zone) => {
			const own = WITH_SECONDS.filter((period) => period.zone === zone || (zone === 'Asia/Kolkata' && period.zone === 'Asia/Calcutta'));
			expect(own.length).toBeGreaterThan(0);
			const rows = own.flatMap((period) =>
				momentsOf(period).flatMap((ms) =>
					[cutOff, rounded].map((minutesOf) => {
						const minutes = minutesOf(period.offset);
						return [`${clockAt(ms, period.offset)}${textOf(minutes)}[${zone}]`, iso(firstWith(zone, ms, minutes))];
					}),
				),
			);
			return [zone, rows];
		});
		for (const [zone, rows] of samples) {
			const body = `return ${JSON.stringify(rows)}.map(([text]) => {
				try { return new kk_date(text).toISOString(); } catch (error) { return error.message; }
			});`;
			const results = runInZone(zone, body);
			expect(rows.map(([text], i) => [zone, text, results[i]])).toEqual(rows.map(([text, expected]) => [zone, text, expected]));
		}
	});
});

describe('every other offset is a contradiction', () => {
	const middleOf = ({ from, until }) => Math.floor((from + until) / 2);

	test('a minute more or less than what is written for an offset with seconds', () => {
		const wrong = [];
		let count = 0;
		for (const period of WITH_SECONDS) {
			const { zone, offset } = period;
			const clock = clockAt(middleOf(period), offset);
			const written = [cutOff(offset), rounded(offset)];
			for (const minutes of [-2, -1, 0, 1, 2].map((more) => cutOff(offset) + more).filter((some) => !written.includes(some))) {
				for (const strict of [false, true]) {
					count++;
					const text = `${clock}${textOf(minutes)}[${zone}]`;
					if (read(text, { strict }) !== INVALID) {
						wrong.push(text);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(3000);
	});

	test('other seconds than those of the offset, when the text has some', () => {
		const wrong = [];
		for (const period of WITH_SECONDS) {
			const { zone, offset } = period;
			const ms = middleOf(period);
			const seconds = Math.abs(offset / SECOND) % 60;
			for (const second of new Set([0, 30, 59, seconds - 1, seconds, seconds + 1].map((some) => Math.min(some, 59)))) {
				const text = `${clockAt(ms, offset)}${textOf(cutOff(offset)).replace(/^./, offset < 0 ? '-' : '+')}:${two(second)}[${zone}]`;
				if (read(text) !== (second === seconds ? iso(ms) : INVALID)) {
					wrong.push(`${text}: ${read(text)}`);
				}
			}
		}
		expect(wrong).toEqual([]);
	});

	test('a minute more or less than an offset of whole minutes, before 1973 and after it', () => {
		const wrong = [];
		const periods = PERIODS.filter(({ offset }) => offset % MINUTE === 0);
		const zones = [...new Set(periods.map(({ zone }) => zone))];
		const day = Date.UTC(2024, 5, 15);
		const now = zones.map((zone) => ({ zone, from: day, until: day + DAY, offset: offsetInIntl(zone, day) }));
		for (const period of [...periods, ...now]) {
			const { zone, offset } = period;
			const ms = middleOf(period);
			const clock = clockAt(ms, offset);
			for (const more of [-1, 0, 1]) {
				const minutes = offset / MINUTE + more;
				const text = `${clock}${textOf(minutes)}[${zone}]`;
				if (read(text) !== (more === 0 ? iso(ms) : INVALID)) {
					wrong.push(`${text}: ${read(text)}`);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(periods.length).toBeGreaterThan(5000);
	});
});

describe('next to a change of a few seconds', () => {
	test('there are such changes', () => {
		expect(SMALL_CHANGES.length).toBeGreaterThan(15);
		const niue = SMALL_CHANGES.find(({ zone }) => zone === 'Pacific/Niue');
		expect([iso(niue.from), niue.before / SECOND, niue.offset / SECOND]).toEqual(['1952-10-16T11:19:40.000Z', -40780, -40800]);
	});

	test('a text that only one of the two instants has is this one, and of two it is the first, like in Temporal', () => {
		const wrong = [];
		const ways = { first: 0, second: 0, both: 0 };
		for (const { zone, from, before, offset, lost } of SMALL_CHANGES) {
			for (let passed = 0; passed < lost; passed += SECOND) {
				const second = from + passed;
				const first = second - lost;
				const clock = clockAt(second, offset);
				expect(clockAt(first, before)).toBe(clock);
				const written = (some) => [cutOff(some), rounded(some)];
				for (const minutes of new Set([...written(before), ...written(offset)])) {
					const text = `${clock}${textOf(minutes)}[${zone}]`;
					const [isFirst, isSecond] = [before, offset].map((some) => written(some).includes(minutes));
					ways[isFirst && isSecond ? 'both' : isFirst ? 'first' : 'second']++;
					const expected = iso(isFirst ? first : second);
					if (read(text) !== expected) {
						wrong.push(`${text}: ${read(text)}, not ${expected}`);
					}
					// what Temporal writes for one of them, Temporal and kk-date read in the same way
					if ([rounded(before), rounded(offset)].includes(minutes)) {
						expect([text, iso(ENGINE_TEMPORAL.ZonedDateTime.from(text).epochMilliseconds)]).toEqual([text, expected]);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(ways.both).toBeGreaterThan(200);
		expect(ways.first).toBeGreaterThan(50);
		expect(ways.second).toBeGreaterThan(20);
	});

	test('Niue, 1952: with its seconds the offset says which one', () => {
		const clock = '1952-10-15T23:59:50';
		for (const [offset, expected] of [
			['-11:19', '1952-10-16T11:19:30.000Z'],
			['-11:19:40', '1952-10-16T11:19:30.000Z'],
			['-11:20', '1952-10-16T11:19:30.000Z'],
			['-11:20:00', '1952-10-16T11:19:50.000Z'],
			['-11:18', INVALID],
			['-11:21', INVALID],
			['-11:19:00', INVALID],
		]) {
			expect([offset, read(`${clock}${offset}[Pacific/Niue]`)]).toEqual([offset, expected]);
		}
		// from the change on, the clocks are at -11:20, and no time is at -11:19 any more
		expect(['-11:19', '-11:20'].map((offset) => read(`1952-10-16T00:00:00${offset}[Pacific/Niue]`))).toEqual([INVALID, '1952-10-16T11:20:00.000Z']);
	});
});
