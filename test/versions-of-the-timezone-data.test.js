const path = require('node:path');
const { beforeAll, describe, test, expect } = require('@jest/globals');
const moment = require('moment-timezone');
const { implementations } = require('./helpers/temporal');
const { runInZone } = require('./helpers/run-in-zone');

// The rules of the timezones are data of the engine, and nearly every version of Node.js has other ones. Two libraries can differ because of their data
// or because one of them calculates wrongly, and this tells the two apart. kk-date, Temporal and the model of the tests ask the same engine: nothing
// excuses a difference between them. moment-timezone has data of its own: where its offsets are others, an answer may be another one, and nowhere else.
// (timezone-database.test.js compares with a third copy, the files of IANA.)

const VERSIONS = { engine: process.versions.tz ?? 'unknown', 'moment-timezone': moment.tz.dataVersion };

describe(`every change of the clocks from 1900 to 2037, with the data ${VERSIONS.engine} of the engine and ${VERSIONS['moment-timezone']} of moment-timezone`, () => {
	let result;
	// (the message of a failure has the versions in it)
	const expectNoDifference = ({ wrong }) => expect({ data: VERSIONS, wrong }).toEqual({ data: VERSIONS, wrong: [] });

	beforeAll(() => {
		const helper = JSON.stringify(path.join(__dirname, 'helpers', 'compare-timezone-data.js'));
		result = runInZone('UTC', `return require(${helper}).compareTimezoneData();`);
	}, 120000);

	test('is found in every timezone', () => {
		expect(result.timezones).toBeGreaterThan(400);
		expect(result.changes).toBeGreaterThan(25000);
	});

	test('kk-date has the offsets of the engine: on both sides of each change, and in every month', () => {
		expectNoDifference(result.offsets);
		expect(result.offsets.count).toBeGreaterThan(700000);
	});

	test('what it reads, shows and calculates next to them follows from these offsets', () => {
		expectNoDifference(result.engine);
		expect(result.engine.count).toBeGreaterThan(600000);
	});

	test('and is the same as with the data of moment-timezone, wherever this has the same offsets', () => {
		expectNoDifference(result.moment);
		expect(result.moment.count).toBeGreaterThan(600000);
	});

	test('two copies of the same version have the same offsets; of another one, some timezones have others', () => {
		const { otherChanges, otherAnswers } = result;
		if (VERSIONS.engine === VERSIONS['moment-timezone']) {
			expect({ data: VERSIONS, otherChanges }).toEqual({ data: VERSIONS, otherChanges: {} });
		}
		// (29 between 2024a and 2026b, 2 between 2025c and 2026b, 8 between 2026e and 2026b)
		expect(Object.keys(otherChanges).length).toBeLessThan(100);
		// (in each of them answers are others: the comparison does see it)
		expect(Object.keys(otherAnswers)).toEqual(Object.keys(otherChanges));
	});

	test('Temporal has the same ones, and reads the clocks like kk-date', () => {
		expectNoDifference(result.polyfill);
		expect(result.polyfill.count).toBeGreaterThan(5000);
		expect(Object.keys(result)).toEqual(expect.arrayContaining(implementations.length > 1 ? ['temporal', 'lists'] : ['polyfill']));
		for (const own of [result.temporal, result.lists].filter((checks) => checks !== undefined)) {
			expectNoDifference(own);
			expect(own.count).toBeGreaterThan(400);
		}
	});
});
