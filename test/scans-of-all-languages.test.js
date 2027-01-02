const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { isArmenianYearFirst } = require('./helpers/names-not-read');
const { common_languages, other_languages } = require('../constants');

// Whole scans: every language of the engine, every month, every hour. Each of the faults they found had passed tests with single examples. What is right is
// never asked from kk-date: the names and words come from Intl, and the instant is the one the text was made of.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const LANGUAGES = Intl.DateTimeFormat.supportedLocalesOf([
	...new Set([...common_languages, ...other_languages, 'es-AR', 'es-MX', 'pt-PT', 'zh-TW', 'en-GB']),
]);
// Languages whose words are not read in all places. Their texts may be refused, and never be another date:
const NOT_ALWAYS_READ = new Set([
	'sa', // "जनवरी:": a colon in front of a time
	'luo', // "Dwe mar Achiel" is January, and "mar" in front of a day March
	'blo', // "1ka" is AM
	'syr', // (a sign of abbreviation in front of the word)
	'tok', // (no name of a month, but signs)
	'sd', // "صبح، منجهند" is AM in Node.js 22.0, with a comma in it
	'gsw', // "am Namittag" is PM in Node.js 22.0, and begins like AM
]);
const YEAR = 2024;
const HOUR = 3600000;

beforeEach(() => kk_date.config({ timezone: 'UTC', locale: 'en' }));
afterAll(() => {
	kk_date.caching({ status: false });
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

/** @returns {number} NaN when the text is refused */
function read(text, options) {
	try {
		return new kk_date(text, options).getTime();
	} catch (error) {
		if (error.message !== 'Invalid Date') {
			throw error;
		}
		return Number.NaN;
	}
}
const formatIn = (language, options) =>
	new Intl.DateTimeFormat(language, { calendar: 'gregory', numberingSystem: 'latn', timeZone: 'UTC', ...options });
const partOf = (format, type, ms) => format.formatToParts(ms).find((part) => part.type === type)?.value;
const at = (month, day, hour = 0, minute = 0) => Date.UTC(YEAR, month - 1, day, hour, minute);
const show = (ms) => (Number.isNaN(ms) ? 'refused' : new Date(ms).toISOString());
const MODES = [false, true];

/** Collects what is not as wanted. */
function collector() {
	const problems = [];
	const check = (language, text, options, wanted) => {
		const found = read(text, options);
		if (!Object.is(found, wanted) && !(Number.isNaN(found) && NOT_ALWAYS_READ.has(language))) {
			problems.push(`${language}, ${JSON.stringify(options)}: ${text} is ${show(found)}, not ${show(wanted)}`);
		}
	};
	return { problems, check };
}

describe('a month with a name, next to a time and a timezone', () => {
	const NAME = { day: 'numeric', month: 'short', year: 'numeric' };
	const ENGLISH = Array.from({ length: 12 }, (_, i) => partOf(formatIn('en', NAME), 'month', at(i + 1, 23)).toLowerCase());
	// [text, hour in UTC, whether it has a timezone]
	const NOTATIONS = [
		[(name) => `23 ${name} ${YEAR}`, 0, false],
		[(name) => `23 ${name} ${YEAR} 13:25`, 13, false],
		[(name) => `23 ${name} ${YEAR} 01:25 PM`, 13, false],
		[(name) => `1:25 PM 23 ${name} ${YEAR}`, 13, false],
		[(name) => `23 ${name} ${YEAR} 13:25 +0300`, 10, true],
		[(name) => `23 ${name} ${YEAR} 13:25 UTC`, 13, true],
		[(name) => `23 ${name} ${YEAR} 13:25 EST`, 18, true],
		[(name) => `23 ${name} ${YEAR} 13:25 (UTC)`, 13, true],
		[(name) => `23 ${name} ${YEAR} 13:25 EST (Zoom)`, 18, true],
		[(name) => `${name} 23, ${YEAR} 1:25 PM UTC`, 13, true],
		[(name) => `${YEAR} ${name} 23 13:25 GMT+2`, 11, true],
		[(name) => `13:25 UTC, 23 ${name} ${YEAR}`, 13, true],
		[(name) => `13:25 EST 23 ${name} ${YEAR}`, 18, true],
	];

	test.each(MODES)('is the month of the language, in every notation (strict: %s)', (strict) => {
		const { problems, check } = collector();
		for (const language of LANGUAGES) {
			kk_date.config({ locale: language });
			const formats = ['long', 'short'].map((month) => formatIn(language, { ...NAME, month }));
			for (let month = 1; month <= 12; month++) {
				for (const name of new Set(formats.map((format) => partOf(format, 'month', at(month, 23))))) {
					if (!/\p{L}/u.test(name)) {
						continue; // (a number)
					}
					// "Jan" is June in Sesotho. With a timezone it is read in English, and not at all when the parse is strict
					const english = ENGLISH.indexOf(name.toLowerCase()) + 1;
					const isOther = english !== 0 && english !== month;
					for (const [notation, hour, hasZone] of NOTATIONS) {
						const isUnclear = isOther && hasZone;
						const right = at(isUnclear ? english : month, 23, hour, hour === 0 ? 0 : 25);
						check(language, notation(name), { strict }, isUnclear && strict ? Number.NaN : right);
					}
				}
			}
		}
		expect(problems).toEqual([]);
	});
});

describe('the part of the day in every language', () => {
	const ENGLISH_REGEX = /^[ap]\.?m\.?$/i;
	const ROWS = LANGUAGES.flatMap((language) => {
		const format = formatIn(language, { hour: 'numeric', minute: '2-digit', hour12: true });
		return Array.from({ length: 24 }, (_, hour) => {
			const ms = at(8, 23, hour, 30);
			return { language, hour, time: `${partOf(format, 'hour', ms)}:30`, word: partOf(format, 'dayPeriod', ms) };
		}).filter(({ word }) => word !== undefined && word !== 'UT'); // (PM in Embu, and in capitals a timezone everywhere)
	});
	const two = (number) => String(number).padStart(2, '0');
	const isFifth = (_, i) => i % 5 === 0;

	test('most languages have one, and many another than AM and PM', () => {
		const count = (rows) => new Set(rows.map(({ language }) => language)).size;
		expect(count(ROWS)).toBeGreaterThan(LANGUAGES.length * 0.7);
		expect(count(ROWS.filter(({ word }) => !ENGLISH_REGEX.test(word)))).toBeGreaterThan(60);
	});

	test('is read behind the time, at every hour', () => {
		const { problems, check } = collector();
		for (const [i, { language, hour, time, word }] of ROWS.entries()) {
			kk_date.config({ locale: language });
			const [month, day] = i % 2 === 0 ? [8, 23] : [1, 5];
			for (const date of [`${two(day)}.${two(month)}.${YEAR}`, `${YEAR}-${two(month)}-${two(day)}`]) {
				check(language, `${date} ${time} ${word}`, { strict: i % 3 === 0 }, at(month, day, hour, 30));
			}
		}
		expect(problems).toEqual([]);
	});

	test('is read behind the time of a date with the name of its month', () => {
		const { problems, check } = collector();
		for (const { language, hour, time, word } of ROWS.filter(isFifth)) {
			kk_date.config({ locale: language });
			const date = formatIn(language, { day: 'numeric', month: 'long', year: 'numeric' }).format(at(8, 23));
			const isRead = !(language === 'hy' && isArmenianYearFirst()); // ("2024 թ․ օգոստոսի 23 4:30 AM" is not, and the date alone is)
			for (const strict of MODES) {
				check(language, `${date} ${time} ${word}`, { strict }, isRead ? at(8, 23, hour, 30) : Number.NaN);
			}
		}
		expect(problems).toEqual([]);
	});

	// "05/01/24 AM 12:30" is 5 January in Italy, and was refused; when these words became readable behind a time, it was 1 May for a moment
	test('makes a date with slashes never another one: both numbers can be the month', () => {
		const { problems, check } = collector();
		for (const { language, hour, time, word } of ROWS.filter(isFifth)) {
			kk_date.config({ locale: language });
			// ("p.m." is no English word where the language writes it itself: all but English have the day or the year first then)
			const isEnglish = ENGLISH_REGEX.test(word) && (!word.includes('.') || language.startsWith('en'));
			for (const [month, day] of [
				[8, 23],
				[1, 5],
				[5, 1],
				[5, 5],
				[1, 1],
			]) {
				const isUnclear = day <= 12 && month !== day;
				for (const year of [YEAR, YEAR % 100]) {
					const date = `${month}/${day}/${year}`;
					const right = at(month, day, hour, 30);
					// (with an English word behind the time it is the notation of the United States)
					check(language, `${date} ${time} ${word}`, {}, isUnclear && !isEnglish ? Number.NaN : right);
					// in front of the time, nobody writes it like that in English: it may be refused
					const inFront = `${date} ${word} ${time}`;
					const isLikeBefore = isEnglish && year === YEAR;
					if (!Number.isNaN(read(inFront))) {
						check(language, inFront, {}, isUnclear && !isLikeBefore ? Number.NaN : right);
					}
				}
			}
		}
		expect(problems).toEqual([]);
	});
});

describe('a leap second in every timezone', () => {
	const ZONES = ['UTC', ...Intl.supportedValuesOf('timeZone')];
	const FIELDS = ['year', 'month', 'day', 'hour', 'minute', 'second'];
	const offsetOf = (zone, ms) => {
		const format = formatIn('en', { timeZone: zone, hourCycle: 'h23', ...Object.fromEntries(FIELDS.map((field) => [field, 'numeric'])) });
		const [year, month, ...rest] = FIELDS.map((field) => Number(partOf(format, field, ms)));
		return Date.UTC(year, month - 1, ...rest) - ms;
	};

	test.each(MODES)('is at the end of a month in UTC, whoever says the timezone (caching: %s)', (status) => {
		kk_date.caching({ status });
		const problems = [];
		for (const zone of ZONES) {
			for (const end of [Date.UTC(2017, 0, 1), Date.UTC(2015, 6, 1)].map((next) => next - 1000)) {
				const offset = offsetOf(zone, end);
				// the right minute, the last one of the month on the clocks there, and neighbours of both
				for (const shift of new Set([0, -offset || 0, HOUR, -24 * HOUR])) {
					const local = `${new Date(end + offset + shift).toISOString().slice(0, 17)}60`;
					const wanted = shift === 0 ? end : Number.NaN;
					const answers = { option: read(local, { timezone: zone }), brackets: read(`${local}[${zone}]`) };
					kk_date.config({ timezone: zone });
					answers.global = read(local);
					// (read in UTC in between, where it can be right, or wrong)
					kk_date.config({ timezone: 'UTC' });
					read(local);
					kk_date.config({ timezone: zone });
					answers.again = read(local);
					answers.strict = read(local, { strict: true });
					kk_date.config({ timezone: 'UTC' });
					for (const [way, found] of Object.entries(answers)) {
						if (!Object.is(found, wanted)) {
							problems.push(`${zone}, ${way}: ${local} is ${show(found)}`);
						}
					}
				}
			}
		}
		expect(problems).toEqual([]);
	});
});
