const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { common_languages, other_languages } = require('../constants');

// "Jan" is June in Sesotho, "may" November in Basaa and October in Duala, "Mar" May in Teso. Programs print English dates in every language, with a
// timezone: these are read in English. A strict parse only does so when the text says which month it is, by a weekday that is right in one of them, or by
// the way it is written. All expected values come from the calendar.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';
const ENGLISH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

beforeEach(() => kk_date.config({ timezone: 'UTC', locale: 'en' }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' }));

const show = (ms) => new Date(ms).toISOString();
const read = (text, strict = false) => {
	try {
		return new kk_date(text, { strict }).toISOString();
	} catch (error) {
		return error.message;
	}
};
const both = (text) => [text, read(text), read(text, true)];
const nameOf = (language, ms, options) => new Intl.DateTimeFormat(language, { ...options, timeZone: 'UTC', calendar: 'gregory' }).format(ms);

/** [language, name, month in this language, month in English] (0-based), for all languages the engine has */
const NAMES = Intl.DateTimeFormat.supportedLocalesOf([...common_languages, ...other_languages]).flatMap((language) =>
	ENGLISH.flatMap((_, month) => {
		const name = nameOf(language, Date.UTC(2024, month, 15), { month: 'short' });
		const english = ENGLISH.findIndex((other) => other.toLowerCase() === name.toLowerCase());
		return english === -1 || english === month ? [] : [[language, ENGLISH[english], month, english]];
	}),
);

test('there are such names', () => {
	// (Sesotho is new in Intl)
	expect(NAMES.map(([language, name]) => `${language} ${name}`)).toEqual(expect.arrayContaining(['bas May', 'dua May', 'teo Mar']));
});

describe.each(NAMES)('%s: "%s"', (language, name, month, english) => {
	// a day on other weekdays in the two months
	const at = (number, day = 6) => Date.UTC(2024, number, day, 13, 25);
	const weekday = (number, locale = 'en', style = 'short') => nameOf(locale, at(number), { weekday: style });

	beforeEach(() => kk_date.config({ timezone: 'UTC', locale: language }));

	test('with a timezone, it is the English one, and invalid when it is strict', () => {
		const texts = [
			`6 ${name} 2024 13:25 UTC`,
			`06 ${name} 2024 13:25:00 +0000`,
			`${name} 6, 2024 1:25 PM GMT`,
			`2024-${name}-06 13:25Z`,
			`06-${name}-2024 15:25 +02:00`,
			`6 ${name} 2024 13:25 (UTC)`,
			`13:25, 6 ${name} 2024 (UTC)`,
			`6 ${name} 2024 13:25 UTC (note)`,
			`06/${name}/2024:13:25:00 +0000`,
		];
		expect(texts.map(both)).toEqual(texts.map((text) => [text, show(at(english)), INVALID]));
		// any other month is read in both
		const other = `6 ${ENGLISH[(english + 7) % 12]} 2024 13:25 UTC`;
		kk_date.config({ locale: 'en' });
		const expected = [other, show(at((english + 7) % 12)), show(at((english + 7) % 12))];
		expect(both(other)).toEqual(expected);
		kk_date.config({ locale: language });
		expect(both(other)).toEqual(expected);
	});

	test('an English weekday says that the month is, too', () => {
		const date = new Date(at(english));
		const texts = [
			date.toUTCString(), // HTTP
			date.toUTCString().replace('GMT', '+0000'), // RFC 2822
			`${weekday(english)} ${name} 06 2024 13:25:00 GMT+0000 (Coordinated Universal Time)`, // Date#toString()
			`${weekday(english)} ${name} 6 13:25:00 UTC 2024`, // date, java.util.Date
			`${weekday(english, 'en', 'long')}, ${name} 6, 2024 13:25 UTC`,
			`${name} 6, 2024 13:25 UTC (${weekday(english)})`,
		];
		expect(texts.map(both)).toEqual(texts.map((text) => [text, show(at(english)), show(at(english))]));
	});

	test('one that is wrong in English is a contradiction', () => {
		const text = `${weekday(month)}, 06 ${name} 2024 13:25:00 GMT`;
		expect(both(text)).toEqual([text, show(at(english)), INVALID]);
	});

	// (what format() prints with "ddd, D MMM YYYY HH:mm Z", and Intl with { weekday: 'short', timeZoneName: 'short' })
	test('a weekday of the language that is right in its month says that it is this one', () => {
		const names = [weekday(month, language), weekday(month, language, 'long')];
		const texts = names.flatMap((day) => [`${day}, 6 ${name} 2024 13:25 +00:00`, `${day} 6 ${name} 2024 13:25 UTC`]);
		expect(texts.map(both)).toEqual(texts.map((text) => [text, show(at(month)), show(at(month))]));
	});

	test('a part of the day of the language does so, too, in front of the time and behind it', () => {
		const format = new Intl.DateTimeFormat(language, { hour: 'numeric', hour12: true, timeZone: 'UTC' });
		const period = format.formatToParts(at(month)).find(({ type }) => type === 'dayPeriod').value;
		const isEnglish = /^[ap]\.?m/i.test(period); // (Sesotho has AM and PM, which say nothing)
		const expected = show(at(isEnglish ? english : month));
		const texts = [
			`6 ${name} 2024 1:25 ${period} UTC`,
			`${name} 6, 2024 1:25 ${period} +00:00`,
			`2024 ${name} 6 1:25 ${period} (UTC)`,
			`6-${name}-2024, 4:25 ${period} GMT+3`,
			`1:25 ${period} UTC, 6 ${name} 2024`,
			`${period} 1:25 UTC 6 ${name} 2024`,
		];
		expect(texts.map(both)).toEqual(texts.map((text) => [text, expected, isEnglish ? INVALID : expected]));
		for (const text of [`6 ${name} 2024 1:25 ${period}`, `${period} 1:25 6 ${name} 2024`, `${period} 1:25 7 ${name} 2024`]) {
			expect(both(text)).toEqual([text, ...Array(2).fill(show(at(month, text.includes('7') ? 7 : 6)))]);
		}
		// (that of another language says nothing about this one)
		const greek = `6 ${name} 2024 1:25 μ.μ. UTC`;
		expect(both(greek)).toEqual([greek, show(at(english)), INVALID]);
		// (an English weekday counts more)
		const text = `${weekday(english, 'en', 'long')}, 6 ${name} 2024 1:25 ${period}`;
		expect(both(text)).toEqual([text, show(at(english)), show(at(english))]);
	});

	test('and nothing of it is left for the next text', () => {
		const { value } = new Intl.DateTimeFormat(language, { hour: 'numeric', hour12: true, timeZone: 'UTC' })
			.formatToParts(at(month))
			.find(({ type }) => type === 'dayPeriod');
		const program = `6 ${name} 2024 13:25 UTC`;
		for (const before of [
			`6 ${name} 2024 1:25 ${value}`,
			`${value} 1:25 6 ${name} 2024`,
			`${value} 1:25 6 ${name} 2024`,
			`${value} 1:25 kwijibo 6`,
		]) {
			read(before);
			expect([before, ...both(program)]).toEqual([before, program, show(at(english)), INVALID]);
		}
	});

	// (7 May and 2 January 2024 were Tuesdays, "ut" in Croatian)
	test('"UT" is a timezone, and no weekday that says which month it is', () => {
		const day = [1, 2, 3, 4, 5, 6, 7].find((number) => new Date(at(english, number)).getUTCDay() === 2);
		const text = `${day} ${name} 2024 13:25 UT`;
		expect(both(text)).toEqual([text, show(at(english, day)), INVALID]);
	});

	test('a weekday that is called like the month', () => {
		const text = `${name.toLowerCase()} 14 ${name.toLowerCase()} 2024`;
		expect(read(text, true)).toBe(INVALID); // ("mar 14 mar 2024" was no Tuesday in any of them)
	});

	test('an English word of the time does as well', () => {
		const text = `${name} 6, 2024 at 1:25 PM UTC`;
		expect(both(text)).toEqual([text, show(at(english)), show(at(english))]);
	});

	test('without a timezone, the language decides, and another word makes it English', () => {
		const day = (number) => show(Date.UTC(2024, number, 6));
		const texts = [
			[`6 ${name} 2024`, day(month), day(month)],
			[`${name} 6, 2024 13:25`, show(at(month)), show(at(month))],
			[`${weekday(english)} ${name} 6 2024`, day(english), day(english)],
			[`Date: ${name} 6, 2024`, day(english), INVALID],
			[`6 ${name} 2024 (note)`, day(english), INVALID],
		];
		expect(texts.map(([text]) => both(text))).toEqual(texts);
	});
});
