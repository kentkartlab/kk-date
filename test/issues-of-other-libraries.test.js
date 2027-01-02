const { describe, test, expect, beforeAll } = require('@jest/globals');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const rows = require('./fixtures/issues-of-other-libraries.json');

// What people have reported to the other date libraries: 1,330 issues, each as a task for kk-date with its right result. The results were checked by
// hand, or come from Temporal, Intl, or the library itself where it does it right today. kk-date 5.2.0 had another one in 128 of them. (An issue is only
// here when its result is the same in every version of Node.js that is tested, on any day.)
const REPOSITORIES = {
	moment: 'moment/moment',
	mtz: 'moment/moment-timezone',
	dayjs: 'iamkun/dayjs',
	luxon: 'moment/luxon',
	datefns: 'date-fns/date-fns',
	dftz: 'marnusw/date-fns-tz',
	joda: 'js-joda/js-joda',
	temporal: 'js-temporal/temporal-polyfill',
};
const libraryOf = ({ id }) => id.split('#')[0];

let results;
beforeAll(() => {
	const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(__dirname, 'helpers', 'run-issues.js')], {
		encoding: 'utf8',
		maxBuffer: 2 ** 26,
	});
	if (status !== 0) {
		throw new Error(stderr);
	}
	results = JSON.parse(stdout);
}, 120000);

describe('a problem reported to', () => {
	test.each([
		['moment', 321],
		['mtz', 117],
		['dayjs', 394],
		['luxon', 220],
		['datefns', 146],
		['dftz', 105],
		['joda', 17],
		['temporal', 10],
	])('%s', (library, count) => {
		const own = rows.filter((row) => libraryOf(row) === library);
		expect(own.length).toBe(count);
		const wrong = [];
		for (const { id, what, timezone, code, expected } of own) {
			const result = results[id];
			// (refused is refused: an error, or isValid() is false)
			const isRefused = result === false || (typeof result === 'string' && result.startsWith('throws '));
			if (JSON.stringify(result) !== JSON.stringify(expected) && !(expected === 'INVALID' && isRefused)) {
				const link = `https://github.com/${REPOSITORIES[library]}/issues/${id.split('#')[1]}`;
				wrong.push({ link, what, timezone, code, expected, result });
			}
		}
		expect(wrong).toEqual([]);
	});

	test('one of them, once', () => {
		expect(new Set(rows.map(({ id }) => id)).size).toBe(rows.length);
		expect(new Set(rows.map(libraryOf))).toEqual(new Set(Object.keys(REPOSITORIES)));
		expect(Object.keys(results).length).toBe(rows.length);
	});
});
