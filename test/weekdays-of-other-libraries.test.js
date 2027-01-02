const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const fs = require('node:fs');
const path = require('node:path');
const moment = require('moment/min/moment-with-locales');
const kk_date = require('../index');
const { hasFinnishWeekdayInDate, hasNameNotRead } = require('./helpers/names-not-read');
const { common_languages, other_languages } = require('../constants');

// The weekdays Moment.js and Day.js write are not always those of Intl: "Cts" for Saturday in Turkish, "пнд" for Monday in Russian. In the global
// language each of them has to be this day and no other one, for isValid() and for the constructor, with strict: without it, any word is taken
// there. (names-of-regions.test.js has their months, and compares the table in src/ with both libraries.) The same for the forms Intl only writes
// in a date, and for the longer abbreviations of English.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
beforeEach(() => kk_date.config({ timezone: 'UTC', locale: 'en' }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' }));

/** 18 August 2024 was a Sunday */
const dateOf = (weekday) => `2024-08-${18 + (weekday % 7)}`;
const DAYS = [0, 1, 2, 3, 4, 5, 6];

/** Every weekday of a library: [language, token, name, weekday] */
function* ofMoment(tokens = ['dddd', 'ddd']) {
	for (const locale of moment.locales()) {
		for (const token of tokens) {
			yield* DAYS.map((day) => [locale, token, moment.utc(dateOf(day)).locale(locale).format(token), day]);
		}
	}
}
function* ofDayjs(tokens = ['dddd', 'ddd']) {
	const folder = path.join(path.dirname(require.resolve('dayjs/package.json')), 'locale');
	for (const file of fs.readdirSync(folder).filter((name) => name.endsWith('.js'))) {
		const { weekdays, weekdaysShort, weekdaysMin } = require(path.join(folder, file));
		for (const [token, names] of [
			['dddd', weekdays],
			['ddd', weekdaysShort],
			['dd', weekdaysMin],
		].filter(([token]) => tokens.includes(token))) {
			yield* (Array.isArray(names) ? names : []).map((name, day) => [file.slice(0, -3), token, name, day]);
		}
	}
}

const readStrict = (text) => {
	try {
		return new kk_date(text, { strict: true }).format('YYYY-MM-DD');
	} catch ({ message }) {
		return message;
	}
};

// Those that cannot be told: what Intl has for the other token, or has only in its newer data (Thai, Punjabi), the numbers of Vietnamese ("T2"), one
// letter (Latvian, Khmer), and short words that are the next day in a second language ("so" is Saturday in Czech and Sunday in German, "ma" Monday
// in Finnish and Tuesday in Breton)
const SHORT_ONES = ['ta', 'th', 'vi'];
const NAMES = {
	...{
		cs: 'so',
		sk: 'so',
		da: 'tir tor',
		sv: 'tor',
		eo: 'dim',
		fi: 'ma',
		hu: 'kedd',
		jv: 'Sep',
		my: 'ကြာ',
		pa: 'ਸ਼ਨੀ',
		km: 'ច អ ព ស',
		lv: 'P O T C S',
	},
	th: 'อาทิตย์ จันทร์ อังคาร พุธ ศุกร์ เสาร์',
};
const isException = (language, token, name) =>
	(token === 'ddd' && SHORT_ONES.includes(language)) || NAMES[language]?.split(' ').includes(name) === true;

test.each([
	['Moment.js', ofMoment],
	['Day.js', ofDayjs],
])('every weekday of %s is this day in its language, and no other one', (_, names) => {
	const wrong = [];
	let [count, exceptions] = [0, 0];
	for (const [locale, token, name, day] of names()) {
		const language = locale === 'no' ? 'nb' : locale.split('-')[0];
		const isCommon = common_languages.includes(language) && Intl.DateTimeFormat.supportedLocalesOf(language).length > 0;
		if (!isCommon || typeof name !== 'string' || !/\p{L}/u.test(name)) {
			continue;
		}
		kk_date.config({ locale: language });
		const [right, next] = [dateOf(day), dateOf(day + 1)];
		const isValid = (date) => kk_date.isValid(`${date} ${name}`, `YYYY-MM-DD ${token}`, true);
		const answers = [isValid(right), !isValid(next), readStrict(`${name} ${right}`) === right, readStrict(`${name} ${next}`) === 'Invalid Date'];
		count++;
		if (answers.includes(false)) {
			if (isException(language, token, name)) {
				exceptions++;
			} else {
				wrong.push(`${locale} ${token} ${name} (${day}): ${answers}`);
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(count).toBeGreaterThan(1200);
	expect(exceptions).toBeLessThan(60);
});

// What only isValid() says of two letters is in names-in-templates.test.js
describe('the shortest names', () => {
	// One letter can be anything (Arabic, Hebrew, Chinese and others have only that). Those of Swahili are numbers, and some of Portuguese
	const isSkipped = (name) => [...name.replace(/[.]$/, '')].length < 2 || /\d/.test(name);
	// (Node.js 22.0 has other names of Chuvash)
	const isOlder = (language) => language === 'cv' && Number.parseInt(process.versions.icu, 10) < 78;

	test.each([
		['Moment.js', ofMoment],
		['Day.js', ofDayjs],
	])('those of %s are read in front of their day and behind it', (_, names) => {
		const wrong = [];
		let count = 0;
		for (const [locale, , name, day] of names(['dd'])) {
			const language = locale === 'no' ? 'nb' : locale.split('-')[0];
			const isCommon = common_languages.includes(language) && Intl.DateTimeFormat.supportedLocalesOf(language).length > 0;
			if (!isCommon || isSkipped(name) || isOlder(language)) {
				continue;
			}
			kk_date.config({ locale: language });
			const date = `${18 + day}.08.2024`;
			for (const text of [`${name} ${date}`, `${name}, ${date}`, `${date} ${name}`, `${date}, ${name}`, `${date} (${name})`]) {
				count++;
				if (readStrict(text) !== dateOf(day)) {
					wrong.push(`${locale}: ${text}`);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(1000);
	});

	// (18 August 2024 was a Sunday. Words that no language has are remarks, and would be right for every day)
	test.each([
		['tr', 'Pz', [0, 1]], // (Monday for kk-date up to 5.2.0)
		['az', 'BE', [1]],
		['az', 'Bz', [0]],
		['id', 'Mg', [0]],
		['id', 'Jm', [5]],
		['ms', 'Rb', [3]],
		['da', 'tir', [2]],
		['bg', 'чет', [4]],
		['my', 'ကြာ', [4, 5]], // (Friday for format('dd'), as in CLDR)
	])('%s: "%s" is right for its own day only', (locale, name, days) => {
		kk_date.config({ locale });
		for (const text of [(date) => `${name} ${date}`, (date) => `${date} ${name}`, (date) => `${date} (${name})`]) {
			expect(DAYS.filter((day) => readStrict(text(dateOf(day))) === dateOf(day))).toEqual(days);
		}
	});
});

/** Whether a name is a weekday for a strict parse, in front of its date and of the two behind it */
const isThisDay = (name, day) =>
	readStrict(`${name}, ${dateOf(day)}`) === dateOf(day) && [1, 2].every((later) => readStrict(`${name}, ${dateOf(day + later)}`) === 'Invalid Date');

test('a weekday that Intl writes in another way in a date than alone is that day, too', () => {
	const wrong = [];
	const languages = new Set();
	for (const locale of [...common_languages, ...other_languages]) {
		if (Intl.DateTimeFormat.supportedLocalesOf(locale).length === 0) {
			continue;
		}
		kk_date.config({ locale });
		for (const style of ['long', 'short']) {
			const options = { weekday: style, timeZone: 'UTC', calendar: 'gregory' };
			const alone = new Intl.DateTimeFormat(locale, options);
			const inDate = new Intl.DateTimeFormat(locale, { ...options, day: 'numeric', month: style, year: 'numeric' });
			for (const day of DAYS) {
				const ms = Date.parse(dateOf(day));
				const name = inDate.formatToParts(ms).find(({ type }) => type === 'weekday')?.value;
				// ("sunnuntaina" in Finnish, for "sunnuntai")
				if (name !== undefined && name !== alone.format(ms)) {
					languages.add(locale);
					// (Ukrainian had another case there in the Intl of Node.js 22.0: "неділю", which is only known in the dates of Intl)
					if (locale !== 'uk' && !hasNameNotRead(locale, name) && !isThisDay(name, day)) {
						wrong.push(`${locale} ${name} (${day})`);
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	// (others have them in other versions of Intl)
	expect([...languages]).toEqual(expect.arrayContaining([...(hasFinnishWeekdayInDate() ? ['fi', 'nn'] : []), 'cy', 'yo']));
	expect(languages.size).toBeGreaterThan(12);
});

test('English weekdays with four and five letters', () => {
	for (const [name, day] of [
		['Tues', 2],
		['Weds', 3],
		['Thur', 4],
		['Thurs', 4],
	]) {
		for (const spelling of [name, `${name}.`, name.toUpperCase(), name.toLowerCase()]) {
			expect([spelling, isThisDay(spelling, day)]).toEqual([spelling, true]);
		}
	}
	// (any other word in front of a comma is skipped)
	expect(isThisDay('Tuesd', 2)).toBe(false);
});

test('months of Tamil and Chuvash that only these libraries or an older Intl write', () => {
	const read = (locale, text) => {
		kk_date.config({ locale });
		return readStrict(text);
	};
	expect(read('ta', '15 செப்டெம்பர் 2024')).toBe('2024-09-15');
	expect(read('cv', '15 ҫӗр 2024')).toBe('2024-06-15');
	expect(read('cv', '15 авн 2024')).toBe('2024-09-15');
	expect(read('en', '15 செப்டெம்பர் 2024')).toBe('Invalid Date');
});
