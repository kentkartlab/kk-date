const { describe, test, expect } = require('@jest/globals');
const kk_date = require('../index');
const { version, zones: ZONES } = require('./fixtures/iana-periods.json');
const { offsetInIntl } = require('./helpers/offset-in-intl');

// Every change of the clocks since 1970, in every timezone. When it was and what the clocks showed is in the IANA time zone database, and what a time
// next to it means is arithmetic: of a time that occurs twice the first one, and a skipped one moves forward by the gap (Temporal, "compatible").
// Other libraries are no judges here. For moment-timezone the first half hour of 1982 does not exist in Singapore, and midnight of 3 October 2020 in
// Asunción plus a day is an instant of the same day (23:00). Of two times Luxon takes the one with the offset of the day the program runs on.

const DAY = 86400000;
const FROM = Date.UTC(1970, 0, 1);
const UNTIL = Date.UTC(2027, 11, 1);

/** The changes in a row of the fixture: the instant, and the offsets before and after it, in ms */
function changesOf({ types, times }) {
	let seconds = Date.UTC(1900, 0, 1) / 1000;
	let before;
	const changes = [];
	for (const entry of times.split(' ')) {
		const [after, type] = entry.split(':');
		seconds += Number.parseInt(after, 36);
		const offset = types[type][0] * 1000;
		if (before !== undefined && before !== offset && seconds * 1000 >= FROM && seconds * 1000 < UNTIL) {
			changes.push({ at: seconds * 1000, before, after: offset });
		}
		before = offset;
	}
	return changes;
}

/** The wall clocks next to a change (as UTC) with the instants they stand for */
function timesNextTo({ at, before, after }) {
	const size = Math.abs(after - before);
	const middle = Math.floor(size / 2000) * 1000;
	if (after > before) {
		return [
			['the last second before the gap', at + before - 1000, at - 1000],
			['the first second of the gap', at + before, at],
			['the middle of the gap', at + before + middle, at + middle],
			['the last second of the gap', at + after - 1000, at + size - 1000],
			['the first second behind the gap', at + after, at],
		];
	}
	return [
		['the last second that occurs once', at + after - 1000, at - size - 1000],
		['the first second that occurs twice', at + after, at - size, at],
		['the middle of the time that occurs twice', at + after + middle, at - size + middle, at + middle],
		['the last second that occurs twice', at + before - 1000, at - 1000, at + size - 1000],
		['the first second that occurs once again', at + before, at + size],
	];
}

const iso = (ms) => new Date(ms).toISOString().replace('.000Z', 'Z');
const read = (wall, timezone, options) => new kk_date(new Date(wall).toISOString().slice(0, 19).replace('T', ' '), { timezone, ...options });

describe(`the changes of the clocks since 1970 in the IANA database (${version})`, () => {
	const rows = [];
	for (const { names, ...row } of ZONES) {
		const changes = changesOf(row);
		for (const timezone of names.split(' ')) {
			for (const change of changes) {
				rows.push([timezone, change]);
			}
		}
	}
	// (an engine with older data does not know the last decisions)
	const known = rows.filter(([timezone, { at, before, after }]) => {
		try {
			return offsetInIntl(timezone, at - 1000) === before && offsetInIntl(timezone, at) === after;
		} catch {
			return false;
		}
	});

	test('the engine knows nearly all of them', () => {
		expect(rows.length).toBeGreaterThan(10000);
		expect(known.length / rows.length).toBeGreaterThan(0.95); // (Node.js 22.0, with data of early 2024: 98 %)
	});

	test('a text next to each of them is the instant the clocks showed it', () => {
		const wrong = [];
		for (const [timezone, change] of known) {
			for (const [what, wall, instant, second = instant] of timesNextTo(change)) {
				const results = [read(wall, timezone).getTime(), read(wall, timezone, { disambiguation: 'later' }).getTime()];
				if (results[0] !== instant || results[1] !== second) {
					wrong.push(`${timezone}, ${what}: ${results.map(iso).join(', ')} instead of ${iso(instant)}, ${iso(second)}`);
				}
			}
		}
		expect(wrong).toEqual([]);
	});

	test('a day or a week later is the same time of day, or behind the gap', () => {
		const wrong = [];
		const skipped = {};
		for (const [timezone, change] of known) {
			for (const [what, wall, instant] of timesNextTo(change)) {
				for (const [amount, unit, days] of [
					[1, 'days', 1],
					[1, 'weeks', 7],
				]) {
					// the time of day before the change, with the offset in force until then
					const start = wall - days * DAY - change.before;
					if (offsetInIntl(timezone, start) !== change.before) {
						skipped[timezone] = (skipped[timezone] ?? 0) + 1;
						continue;
					}
					const result = new kk_date(new Date(start)).tz(timezone).add(amount, unit).getTime();
					if (result !== instant) {
						wrong.push(`${timezone}, ${iso(start)} + ${amount} ${unit}, ${what}: ${iso(result)} instead of ${iso(instant)}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		// 27 of about 260,000 are not calculated, as the clocks did not show that time with this offset: in Brazil they had gone forward only 6 days and
		// 23 hours before they went back (October 2000), and the places in the Pacific have no such time a day before, as they skipped a whole day there
		expect(skipped).toEqual({
			'America/Boa_Vista': 5,
			'America/Noronha': 5,
			'America/Recife': 5,
			'Brazil/DeNoronha': 5,
			Kwajalein: 1,
			'Pacific/Apia': 1,
			'Pacific/Enderbury': 1,
			'Pacific/Fakaofo': 1,
			'Pacific/Kanton': 1,
			'Pacific/Kiritimati': 1,
			'Pacific/Kwajalein': 1,
		});
	});
});
