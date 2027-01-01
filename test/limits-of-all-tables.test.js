const path = require('node:path');
const { describe, test, expect } = require('@jest/globals');
const { LIMITS, withLimit } = require('./helpers/limits-of-the-tables');
const { runInZone } = require('./helpers/run-in-zone');

// A process that runs for months gets other names, texts, templates and dates every day. What the library keeps of them has a limit: here every table it
// has is looked at while nothing is ever asked for twice, also the ones that are not known to this test. The limits are a small part of the real ones, so
// that seconds are enough to reach them.
const SMALLER = {
	...{ languages: 20, timezones: 30, settings: 64, signatures: 50, templates: 50, validators: 50, 'patterns of names': 10 },
	...{ offsets: 1500, 'timezones with offsets': 40, 'refused texts': 5, 'parsed texts': 299 },
};
const CHANGES = Object.entries(SMALLER).map(([name, n]) => withLimit(name, n));

// The tables that grow, by what has an entry of its own in them, and how many there can be
const TABLES = [
	[
		20, // languages, and what is made for one (a template or a text together with its names)
		[
			...['constants.js displayed_names', 'src/locale/resolve.js foundLocales', 'src/locale/formatters.js relativeFormatters'],
			...['src/locale/names.js languageTables', 'src/locale/eras.js foundNames'],
			...['knownDates', 'knownTimes', 'knownPeriods'].map((name) => `src/locale/date-patterns.js ${name}`),
			...['searchedMonths', 'searchedWeekdays', 'searchedOwnWeekdays', 'searchedPeriods', 'numberedDays', 'joinedNames'].map(
				(name) => `src/parse/word-order.js ${name}`,
			),
			...['src/validate/dynamic.js compiledNameValidators', 'src/validate/template-fields.js compiledNameParsers', 'src/timezone/names.js foundIds'],
		],
	],
	[
		30, // timezones, and timezones in a language
		[
			'constants.js fallback_formatters', // (for an offset Intl does not write: in Node.js 22.0 that of UTC)
			...['timezone_check_cache', 'timezone_abbreviation_cache', 'timezone_long_name_cache', 'long_timezone_cache'].map(
				(name) => `constants.js ${name}`,
			),
			...['src/locale/formatters.js localeFormatters', 'src/timezone/daylight-exceptions.js foundPeriods', 'src/timezone/info.js foundRows'],
		],
	],
	[41, ['constants.js timezone_cache']],
	[50, ['src/format/formatter.js formatSigIntern']],
	[51, ['constants.js compiled_templates', 'src/validate/dynamic.js compiledValidators', 'src/validate/dynamic.js strictValidators']],
	[10, ['src/validate/dynamic.js namePatterns']],
	[5, ['src/parse/word-order.js refused']],
	[3000, ['offsets of all timezones']],
	[300, ['parsed texts']],
	// 64 settings. The names of those that find no room stay until all are forgotten, which is after 16 times as many
	[17 * 64, ['src/core/instance.js sharedSettings']],
	// (as many as there are)
	[Intl.supportedValuesOf('timeZone').length, ['src/timezone/offset.js firstSpellings']],
];
const LIMIT_OF = new Map(TABLES.flatMap(([limit, names]) => names.map((name) => [name, limit])));
// (what these hold is counted in others)
const COUNTED = ['nope-redis.js memory', 'src/core/instance.js lastSettings'];
// What is made for a text, a template or a day, and never for a language or a timezone alone
const OF_TEXTS = [
	...['constants.js compiled_templates', 'constants.js timezone_cache', 'offsets of all timezones', 'parsed texts'],
	...['compiledValidators', 'strictValidators', 'compiledNameValidators'].map((name) => `src/validate/dynamic.js ${name}`),
];

const load = (options) => {
	const helper = JSON.stringify(path.join(__dirname, 'helpers', 'load-without-repeats.js'));
	// (before the library is loaded: its files are changed)
	const before = `const result = require(${helper}).runLoad(${JSON.stringify(CHANGES)}, ${JSON.stringify(options)});`;
	return runInZone('UTC', 'return result;', undefined, before);
};

/** The largest size of each table, and the names of those that hold more in the end than in the middle, unless they may */
function sizesOf(rounds, mayGrow) {
	const largest = {};
	const growing = new Set();
	const middle = rounds.length / 2;
	for (const name of new Set(rounds.flatMap((round) => Object.keys(round)))) {
		const [sizes, contents] = ['size', 'all'].map((key) => rounds.map((round) => round[name]?.[key] ?? 0));
		largest[name] = Math.max(...sizes);
		if (!mayGrow.has(name) && [sizes, contents].some((list) => Math.max(...list.slice(middle)) > Math.max(...list.slice(0, middle)))) {
			growing.add(name);
		}
	}
	return { largest, growing: [...growing] };
}
const aboveLimit = (largest) =>
	[...LIMIT_OF].filter(([name, limit]) => largest[name] > limit).map(([name, limit]) => `${name}: ${largest[name]} of ${limit}`);

describe('no table grows without an end', () => {
	test('when every call has another language, timezone, template, text and date', () => {
		const { found, rounds } = load({ rounds: 8, calls: 20, isOnePlace: false });
		expect(found).toEqual(CHANGES.map(() => 1));
		const { largest, growing } = sizesOf(rounds, new Set([...LIMIT_OF.keys(), ...COUNTED]));
		expect(growing).toEqual([]);
		expect(aboveLimit(largest)).toEqual([]);
		// (every table in the list is there, and the load is large enough to fill most of them)
		expect([...LIMIT_OF.keys()].filter((name) => largest[name] === undefined)).toEqual([]);
		expect([...LIMIT_OF].filter(([name, limit]) => largest[name] >= limit * 0.9).length).toBeGreaterThan(20);
	});

	test('nor when only the dates, texts and templates are others, in one language and one timezone', () => {
		const { rounds } = load({ rounds: 8, calls: 40, isOnePlace: true });
		const { largest, growing } = sizesOf(rounds, new Set([...OF_TEXTS, ...COUNTED]));
		expect(growing).toEqual([]);
		expect(aboveLimit(largest)).toEqual([]);
		// (the texts of fromNow() are kept by language: here there is one)
		const relative = rounds.map((round) => round['src/locale/formatters.js relativeFormatters']);
		expect(relative.map(({ size }) => size)).toEqual(rounds.map(() => 1));
		expect(Math.max(...relative.map(({ all }) => all))).toBeLessThan(2 * SMALLER.languages);
	});

	test('the limits of this test are those of the library', () => {
		expect(Object.keys(LIMITS).filter((name) => SMALLER[name] === undefined)).toEqual(['texts']); // (a list with a fixed length)
	});
});
