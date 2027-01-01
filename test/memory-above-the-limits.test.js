const { describe, test, expect } = require('@jest/globals');
const { runInZone } = require('./helpers/run-in-zone');

// Tables applications have: the time in all timezones and two languages, or in 60 timezones and 14 languages. They need some more formatters than the 700
// that are kept. V8 does not see that each of them has 25 to 50 KB, so that a new one for every text let the process grow to more than 2 GB within
// 100,000 texts, until the system ended it. (All limits are far away in the other tests, or it is only counted what is kept.)
const CALLS = 60000;
const LANGUAGES = ['en', 'tr', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'sv', 'da', 'fi', 'pl', 'cs', 'hu'];

/**
 * Shows a table again and again in a process of its own.
 *
 * @param {string} table - code: a list of [timezone, language]
 * @param {string} show - code of a function (date, timezone, language)
 * @returns {{size: number, passes: number[], megabytes: number, wrong: string[]}} passes: how many formatters were made each time; megabytes: the
 *   largest size of the process; wrong: texts that Intl does not write
 */
const showAgain = (table, show, expected) =>
	runInZone(
		'UTC',
		`const table = ${table};
		const show = ${show};
		const expected = ${expected};
		const DAY = 86400000;
		let made = 0;
		const { DateTimeFormat } = Intl;
		const passes = [];
		const wrong = [];
		let largest = 0;
		let calls = 0;
		Intl.DateTimeFormat = new Proxy(DateTimeFormat, { construct: (target, args) => { made++; return new target(...args); } });
		while (calls < ${CALLS}) {
			const before = made;
			for (const [timezone, language] of table) {
				// (every text is one of another minute, in winter and in summer)
				const ms = Date.UTC(2024, 0, 15) + calls * 60000 + (calls % 2) * 180 * DAY;
				const text = show(new kk_date(ms), timezone, language);
				if (calls % 199 === 0 && text !== expected(new Date(ms), timezone, language)) {
					wrong.push([ms, timezone, language, text].join());
				}
				calls++;
				if (calls % 1000 === 0) { largest = Math.max(largest, process.memoryUsage.rss()); }
			}
			passes.push(made - before);
		}
		return { size: table.length, passes, megabytes: Math.round(largest / 1e6), wrong: wrong.slice(0, 5) };`,
	);

const ALL_TIMEZONES = "Intl.supportedValuesOf('timeZone')";
const inLanguages = (timezones, languages) =>
	`${timezones}.flatMap((timezone) => ${JSON.stringify(languages)}.map((language) => [timezone, language]))`;

describe('the memory of a table that is shown again and again', () => {
	const nameOf = "formatToParts(date).find(({ type }) => type === 'timeZoneName').value";
	const LONG_NAME = [
		"(date, timezone, locale) => date.config({ timezone, locale }).format('zzz')",
		`(date, timeZone, language) => new DateTimeFormat(language, { timeZone, timeZoneName: 'long' }).${nameOf}`,
	];
	const TIME = [
		'(date, timezone, locale) => date.config({ timezone, locale }).toLocaleString()',
		'(date, timeZone, language) => date.toLocaleString(language, { timeZone })',
	];
	const TIME_WITH_NAME = [
		"(date, timezone, locale) => date.config({ timezone, locale }).toLocaleTimeString({ timeStyle: 'full' })",
		"(date, timeZone, language) => date.toLocaleTimeString(language, { timeZone, timeStyle: 'full' })",
	];

	// The last number: how many formatters a pass may make, for each combination above 700
	test.each([
		['the time in all timezones and two languages', inLanguages(ALL_TIMEZONES, LANGUAGES.slice(0, 2)), TIME, 0],
		['with the names of the timezones', inLanguages(ALL_TIMEZONES, LANGUAGES.slice(0, 2)), TIME_WITH_NAME, 1.2],
		['format() with the names of all timezones in two languages', inLanguages(ALL_TIMEZONES, LANGUAGES.slice(0, 2)), LONG_NAME, 1.2],
		['and of 60 timezones in 14 languages', inLanguages(`${ALL_TIMEZONES}.slice(0, 60)`, LANGUAGES), LONG_NAME, 1.2],
	])('%s', (_title, table, [show, expected], perCombination) => {
		const { size, passes, megabytes, wrong } = showAgain(table, show, expected);
		expect(wrong).toEqual([]);
		expect(size).toBeGreaterThan(800);
		expect(passes.length).toBeGreaterThan(50);
		// (the first pass makes them; and there are the ones that are compared with)
		expect(Math.max(...passes.slice(1))).toBeLessThanOrEqual((size - 700) * perCombination);
		// It is 100 to 250 MB. (Date#toLocaleString() alone needs 200, a new formatter for each text more than 1,200)
		expect(megabytes).toBeLessThan(600);
	});
});
