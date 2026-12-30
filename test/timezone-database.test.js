const { beforeAll, describe, test, expect } = require('@jest/globals');
const kk_date = require('../index');
const { daylightException } = require('../src/timezone/daylight-exceptions');
const { zones: ZONES } = require('./fixtures/iana-periods.json');
const { offsetInIntl } = require('./helpers/offset-in-intl');

const HOUR = 3600000;
const DAY = 24 * HOUR;
const YEAR = 366 * DAY;
const iso = (ms) => new Date(ms).toISOString();
const day = (ms) => iso(ms).slice(0, 10);
// (the last day of 2027 is already one of 2028 somewhere)
const END = Date.UTC(2027, 11, 31);

/** The periods of a row of the fixture: from (inclusive) and until in ms, offset and standard offset in ms, whether it is daylight saving time. */
function periodsOf({ types, times }) {
	let seconds = Date.UTC(1900, 0, 1) / 1000;
	const periods = times.split(' ').map((entry) => {
		const [after, type] = entry.split(':');
		seconds += Number.parseInt(after, 36);
		const [offset, standard, isDaylight] = types[type];
		return { from: seconds * 1000, offset: offset * 1000, standard: standard * 1000, isDaylight: isDaylight === 1 };
	});
	return periods.map((period, i) => ({ ...period, until: periods[i + 1]?.from ?? END }));
}

// (docs/TIMEZONE-GUIDE.md: the hour less in Ramadan is no standard time, and the rest of the year no daylight time)
const MOROCCO = Date.UTC(2018, 9, 28, 2);
const ofMorocco = (period) => {
	const before = period.from < MOROCCO ? [{ ...period, until: Math.min(period.until, MOROCCO) }] : [];
	const since = { ...period, from: Math.max(period.from, MOROCCO), standard: period.offset, isDaylight: false };
	return period.until > MOROCCO ? [...before, since] : before;
};

/**
 * The largest offset with daylight saving time in the year the clocks show at `ms`, which is in the period `index`: of the same standard time, or
 * else of another one. The offset itself when there is none.
 */
function daylightOffsetAt(periods, index, ms) {
	const { offset, isDaylight } = periods[index];
	const year = new Date(ms + offset).getUTCFullYear();
	const [start, end] = [Date.UTC(year, 0, 1) - offset, Date.UTC(year + 1, 0, 1) - offset];
	const ofYear = [];
	for (let i = index; i >= 0 && periods[i].until > start; i--) {
		ofYear.push(periods[i]);
	}
	for (let i = index; i < periods.length && periods[i].from < end; i++) {
		ofYear.push(periods[i]);
	}
	const largestOf = (list) => Math.max(offset, ...list.map((period) => period.offset));
	const daylight = ofYear.filter((period) => period.isDaylight);
	const own = largestOf(daylight.filter((period) => period.standard === offset));
	if (isDaylight) {
		return offset;
	}
	return own > offset ? own : largestOf(daylight);
}

const isKnownToEngine = (timeZone) => {
	try {
		new Intl.DateTimeFormat('en', { timeZone });
		return true;
	} catch {
		return false;
	}
};

/** The first and the last moment of a period, and between them the middle and 1 July of every year. */
function instantsOf({ from, until }) {
	const summers = [];
	for (let year = new Date(from).getUTCFullYear(); Date.UTC(year, 6, 1) < until; year++) {
		summers.push(Date.UTC(year, 6, 1));
	}
	return { compared: [from, Math.floor((from + until) / 2), until - 1], all: [from, ...summers.filter((ms) => ms > from), until - 1] };
}

/**
 * The first and the 15th of every month of a period that is shorter than a year, at noon. The rule compares an offset with those on the same day of
 * other months: where only the list of kk-date knows the answer, it can be right at the beginning, in the middle and at the end of a period.
 */
function monthlyInstantsOf({ from, until }) {
	const start = new Date(from);
	const instants = [];
	for (let month = start.getUTCMonth(); until - from <= YEAR && Date.UTC(start.getUTCFullYear(), month, 1) < until; month++) {
		instants.push(...[1, 15].map((date) => Date.UTC(start.getUTCFullYear(), month, date, 12)));
	}
	return instants.filter((ms) => ms >= from && ms < until);
}

/**
 * Compares the four fields with the database, at the first and the last moment of every period and between them.
 *
 * An engine can have older or newer data than the fixture. Where its offset is another one, kk-date must have that of the engine, and what follows
 * from it for the years around cannot be compared: `otherOffsets` and `otherAnswers` name all of these periods, nothing is left out without a word.
 */
function compare() {
	const result = { compared: 0, monthly: 0, names: 0, wrong: [], otherOffsets: new Set(), otherAnswers: [] };
	for (const row of ZONES) {
		const common = periodsOf(row);
		for (const [nameIndex, timezone] of row.names.split(' ').filter(isKnownToEngine).entries()) {
			result.names++;
			const periods = /Casablanca|El_Aaiun/.test(timezone) ? common.flatMap(ofMorocco) : common;
			const others = [];
			const isOther = (ms, { from, until, offset }) => {
				const actual = kk_date.getTimezoneOffset(timezone, new Date(ms));
				if (actual === offset) {
					return false;
				}
				others.push(ms);
				result.otherOffsets.add(`${day(from)}/${day(until)} ${timezone}`);
				if (actual !== offsetInIntl(timezone, ms)) {
					result.wrong.push(`${timezone} ${iso(ms)} offset: ${actual / HOUR}, not that of the engine`);
				}
				return true;
			};
			const mismatches = [];
			for (const [index, period] of periods.entries()) {
				const { compared, all } = instantsOf(period);
				for (const ms of all) {
					isOther(ms, period);
				}
				for (const ms of compared) {
					if (isOther(ms, period)) {
						continue;
					}
					result.compared++;
					const date = new Date(ms);
					const info = kk_date.getTimezoneInfo(timezone, date);
					// (with any data)
					const isDaylightOffset = info.offset > info.standardOffset;
					if ([info.isDST, kk_date.isDST(timezone, date)].some((isDST) => isDST !== isDaylightOffset) || info.offset > info.daylightOffset) {
						result.wrong.push(`${timezone} ${iso(ms)} contradicts itself: ${JSON.stringify(info)}`);
					}
					const { offset, standard, isDaylight } = period;
					const actual = [info.isDST, info.offset, info.standardOffset, info.daylightOffset].join(' ');
					const expected = [isDaylight, offset, standard, daylightOffsetAt(periods, index, ms)].join(' ');
					if (actual !== expected) {
						mismatches.push([ms, `${timezone} ${iso(ms)}: ${actual}, database ${expected}`]);
					}
				}
				// (one name of each place is enough)
				for (const ms of nameIndex === 0 ? monthlyInstantsOf(period) : []) {
					if (!isOther(ms, period)) {
						result.monthly++;
						const isDST = kk_date.isDST(timezone, new Date(ms));
						if (isDST !== period.isDaylight) {
							mismatches.push([ms, `${timezone} ${iso(ms)}: ${isDST}, database ${period.isDaylight}`]);
						}
					}
				}
			}
			for (const [ms, text] of mismatches) {
				const list = others.some((other) => Math.abs(other - ms) < 4 * YEAR) ? result.otherAnswers : result.wrong;
				list.push(text);
			}
		}
	}
	return { ...result, otherOffsets: [...result.otherOffsets].sort() };
}

// What the engines did not know yet. (In 1965 and 1966, Brazil put its clocks back a day or an hour later than they have it, and Cuba did not do it in 2026)
const BRAZIL =
	'America/Araguaina America/Bahia America/Belem America/Boa_Vista America/Campo_Grande America/Cuiaba America/Eirunepe America/Fortaleza ' +
	'America/Maceio America/Manaus America/Noronha America/Porto_Acre America/Porto_Velho America/Recife America/Rio_Branco America/Santarem ' +
	'America/Sao_Paulo Brazil/Acre Brazil/DeNoronha Brazil/East Brazil/West';
const OTHER_DATA = {
	'2026f': [],
	'2026e': [
		...['1965-01-31/1965-04-01', '1965-12-01/1966-03-01'].flatMap((period) => BRAZIL.split(' ').map((name) => `${period} ${name}`)),
		...['America/Havana', 'Cuba'].map((name) => `2026-03-08/2027-11-07 ${name}`),
	],
};

// How many other answers follow from other offsets, with the data of Node.js 22.0, 22.22 and 26.2: in 2027 those for the places in Canada that keep
// their summer time since 2026, and in the oldest version those for places like Ensenada before 1970
const OTHER_ANSWERS = { '2024a': 854, '2025c': 11, '2026b': 9 };

describe('the IANA database, version 2026f', () => {
	let result;
	beforeAll(() => {
		result = compare();
	}, 120000);

	test('offset, isDST, standardOffset and daylightOffset at every change from 1900 to 2027, for every name', () => {
		expect(result.wrong).toEqual([]);
		expect(result.names).toBeGreaterThan(590);
		expect(result.compared).toBeGreaterThan(100000);
		expect(result.monthly).toBeGreaterThan(50000);
	});

	test('the periods for which the engine has other data are known', () => {
		const known = OTHER_DATA[process.versions.tz];
		if (known !== undefined) {
			expect(result.otherOffsets).toEqual(known);
			expect(result.otherAnswers).toEqual([]);
		} else {
			// (80 names in the version of early 2024, 41 to 45 in those behind it)
			const names = new Set(result.otherOffsets.map((entry) => entry.split(' ')[1]));
			expect(names.size).toBeLessThan(100);
			expect(result.otherAnswers.length).toBeLessThanOrEqual(OTHER_ANSWERS[process.versions.tz] ?? 1000);
		}
	});
});

// Intl of V8 also takes these names, which are not in the database
describe('a short name of the engine has the answers of the timezone it stands for', () => {
	const NAMES = [
		['AGT', 'America/Argentina/Buenos_Aires'],
		['CNT', 'America/St_Johns'],
		['CST', 'America/Chicago'],
		['ECT', 'Europe/Paris'],
		['NST', 'Pacific/Auckland'],
	];

	test.each(NAMES)('%s: %s', (short, name) => {
		if (!isKnownToEngine(short)) {
			return expect(() => kk_date.isDST(short)).toThrow('Invalid timezone'); // (another engine)
		}
		let daylight = 0;
		for (const period of periodsOf(ZONES.find(({ names }) => names.split(' ').includes(name)))) {
			for (const ms of [period.from, Math.floor((period.from + period.until) / 2), period.until - 1]) {
				const [actual, expected] = [short, name].map((timezone) => {
					const { isDST, offset, standardOffset, daylightOffset } = kk_date.getTimezoneInfo(timezone, new Date(ms));
					return [iso(ms), isDST, kk_date.isDST(timezone, new Date(ms)), offset / HOUR, standardOffset / HOUR, daylightOffset / HOUR];
				});
				expect(actual).toEqual(expected);
				daylight += expected[1] ? 1 : 0;
			}
		}
		expect(daylight).toBeGreaterThan(20);
	});
});

// (V8 gives a timezone its oldest name, "Asia/Calcutta", and newer rules of the language say that it is the one asked for)
test('the lists of kk-date are asked for the name of a timezone itself, too', () => {
	const { resolvedOptions } = Intl.DateTimeFormat.prototype;
	const spy = jest.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function () {
		const options = resolvedOptions.call(this);
		return /Havana|Paris/.test(options.timeZone) ? { ...options, timeZone: 'Another/Name' } : options;
	});
	let own;
	jest.isolateModules(() => {
		own = require('../index');
	});
	try {
		const at = (timezone, date) => {
			const { isDST, standardOffset } = own.getTimezoneInfo(timezone, new Date(date));
			return [isDST, standardOffset / HOUR];
		};
		expect(at('America/Havana', '2005-01-15T12:00Z')).toEqual([true, -5]);
		expect(at('Europe/Paris', '1944-08-26T12:00Z')).toEqual([true, 0]);
	} finally {
		spy.mockRestore();
	}
});

// (docs/TIMEZONE-GUIDE.md: a matter of definition. Versions of the database before 2026e go on with Ramadan until 2087)
test.each(['Africa/Casablanca', 'Africa/El_Aaiun'])('%s has no daylight saving time, now and in the plans of older data', (timezone) => {
	const offsets = new Set();
	for (let ms = Date.UTC(2018, 10, 1); ms < Date.UTC(2090, 0, 1); ms += 5 * DAY) {
		const { isDST, offset, standardOffset, daylightOffset } = kk_date.getTimezoneInfo(timezone, new Date(ms));
		offsets.add(offset);
		expect([iso(ms), isDST, standardOffset, daylightOffset]).toEqual([iso(ms), false, offset, offset]);
	}
	expect(offsets).toEqual(new Set([0, HOUR]));
	expect([2020, 2030, 2087].map((year) => daylightException(timezone, Date.UTC(year, 6, 1), HOUR))).toEqual([false, false, false]); // (whatever the engine has)
});

// The first ones were those of the First World War. A larger offset before is another standard time: Broken Hill, 1895
test('no timezone has a daylight saving time before 1900', () => {
	const wrong = [];
	const changes = new Set([Date.UTC(1895, 6, 1), Date.UTC(1887, 11, 31, 14, 45), Date.UTC(1899, 11, 30)]);
	for (let year = 1880; year < 1900; year++) {
		changes.add(Date.UTC(year, 0, 1, 12)).add(Date.UTC(year, 6, 1, 12));
	}
	for (const timezone of ZONES.flatMap(({ names }) => names.split(' ')).filter(isKnownToEngine)) {
		for (const ms of changes) {
			const { isDST, offset, standardOffset, daylightOffset } = kk_date.getTimezoneInfo(timezone, new Date(ms));
			if (isDST || standardOffset !== offset || daylightOffset !== offset) {
				wrong.push(`${timezone} ${iso(ms)}`);
			}
		}
	}
	expect(wrong).toEqual([]);
	expect([1895, 1896].map((year) => offsetInIntl('Australia/Broken_Hill', Date.UTC(year, 11, 1)) / HOUR)).toEqual([10, 9]);
});

// The clocks in the east show a time no Date can hold. The calendar and the rules repeat after 400 years
test.each([
	'Europe/London',
	'Europe/Berlin',
	'Australia/Sydney',
	'Pacific/Auckland',
	'America/New_York',
])('%s in the last hours of Date', (timezone) => {
	const CYCLE = 146097 * DAY;
	const at = (ms) => {
		const { timezone: name, isDST, offset, standardOffset, daylightOffset } = kk_date.getTimezoneInfo(timezone, new Date(ms));
		return [name, isDST, kk_date.isDST(timezone, new Date(ms)), offset, standardOffset, daylightOffset];
	};
	for (const hours of [0, 1, 2, 9, 11, 14, 30, 24 * 40]) {
		const ms = 8.64e15 - hours * HOUR;
		expect([hours, ...at(ms)]).toEqual([hours, ...at(ms - CYCLE)]);
	}
	expect(
		at(8.64e15)
			.slice(3)
			.map((offset) => offset / HOUR),
	).toEqual(
		{
			'Europe/London': [1, 0, 1],
			'Europe/Berlin': [2, 1, 2],
			'Australia/Sydney': [10, 10, 11],
			'Pacific/Auckland': [12, 12, 13],
			'America/New_York': [-4, -5, -4],
		}[timezone],
	);
});

// Before each of them another daylight time was in force, with another standard time (in the table: on the first day of the month)
describe('the standard time of a daylight time that follows another one', () => {
	test.each([
		['Europe/Paris', '1944-08-24T22:00:00Z', 1, 0],
		['Europe/Monaco', '1944-08-24T22:00:00Z', 1, 0],
		['America/Montevideo', '1942-12-14T03:00:00Z', -3.5, -3],
	])('%s changes at %s', (timezone, change, before, since) => {
		const standardAt = (ms) => [kk_date.getTimezoneInfo(timezone, new Date(ms)), new kk_date(ms).getTimezoneInfo(timezone)];
		const start = Date.parse(change);
		for (const [ms, expected] of [
			[Date.parse(`${change.slice(0, 8)}01T00:00:00Z`), before],
			[start - 1, before],
			[start, since],
			[start + 1, since],
		]) {
			for (const info of standardAt(ms)) {
				expect([iso(ms), info.isDST, info.standardOffset / HOUR]).toEqual([iso(ms), true, expected]);
			}
		}
	});
});

// The only daylight time of the year is inside a month
describe('a daylight time of a few days', () => {
	test.each([
		['Europe/Vienna', '1945-04-02T01:00:00Z', '1945-04-12T01:00:00Z', 1, 2],
		['Europe/Simferopol', '1944-04-03T01:00:00Z', '1944-04-12T22:00:00Z', 1, 2],
		['Europe/Athens', '1941-04-06T22:00:00Z', '1941-04-29T21:00:00Z', 2, 3],
	])('%s from %s to %s', (timezone, from, until, standard, daylight) => {
		const at = (ms) => {
			const { isDST, offset, standardOffset, daylightOffset } = kk_date.getTimezoneInfo(timezone, new Date(ms));
			return [iso(ms), isDST, offset / HOUR, standardOffset / HOUR, daylightOffset / HOUR];
		};
		const [start, end] = [Date.parse(from), Date.parse(until)];
		const winter = [Date.UTC(new Date(start).getUTCFullYear(), 0, 16), start - 1];
		for (const ms of winter) {
			expect(at(ms)).toEqual([iso(ms), false, standard, standard, daylight]);
		}
		for (const ms of [start, start + 1, end - 1]) {
			expect(at(ms)).toEqual([iso(ms), true, daylight, standard, daylight]);
		}
	});
});

// Cuba left the clocks forward in the winter of 2026/27 (version 2026f). In older data they go back, and forward again in March
describe('a daylight time of 20 months', () => {
	const START = Date.UTC(2026, 2, 8, 5);
	const END_OF_IT = Date.UTC(2027, 10, 7, 5);

	test.each(['America/Havana', 'Cuba'])('%s has it as long as the engine has its offset', (timezone) => {
		let count = 0;
		for (const ms of [START - 1, START, ...Array.from({ length: 87 }, (_, week) => START + 7 * DAY * week), END_OF_IT - 1, END_OF_IT]) {
			const offset = offsetInIntl(timezone, ms);
			const { isDST, standardOffset, daylightOffset } = kk_date.getTimezoneInfo(timezone, new Date(ms));
			expect([iso(ms), isDST, standardOffset, daylightOffset]).toEqual([iso(ms), offset === -4 * HOUR, -5 * HOUR, -4 * HOUR]);
			count += isDST ? 1 : 0;
		}
		expect(count).toBeGreaterThan(60); // (88 in version 2026f)
	});

	test('whatever the engine has', () => {
		for (const ms of [START, Date.UTC(2027, 0, 15), Date.UTC(2027, 6, 15), END_OF_IT - 1]) {
			expect([-4, -5].map((hours) => daylightException('America/Havana', ms, hours * HOUR))).toEqual([true, undefined]);
		}
		for (const ms of [START - 1, END_OF_IT]) {
			expect(daylightException('America/Havana', ms, -4 * HOUR)).toBeUndefined();
		}
	});
});
