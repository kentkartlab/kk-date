const { describe, test, expect, beforeEach, afterEach } = require('@jest/globals');
const kk_date = require('../index');
const { common_languages } = require('../constants');

// A program writes its texts in one language, and another one reads them with other settings: a server in English gets what a page in Turkish has
// shown. In each of the common languages every month and every weekday has to come back, in all templates with a name, whatever the global
// language of the reader is. The date is the one the text was made from.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const YEAR = 2026;
const LANGUAGES = common_languages.filter((language) => Intl.DateTimeFormat.supportedLocalesOf(language).length > 0);
const TEMPLATES = [
	'DD MMMM YYYY',
	'DD MMM YYYY',
	'Do MMM YYYY',
	'DD MMMM YYYY dddd',
	'dddd, DD MMMM YYYY',
	'DD MMMM dddd YYYY',
	'DD MMMM dddd, YYYY',
	'YYYY MMM DD',
	'DD MMMM dddd',
	'DD MMMM',
	'DD MMM',
	'MMMM YYYY',
	'MMMM D, YYYY',
	'ddd, D MMM YYYY HH:mm',
	'DD MMMM YYYY HH:mm:ss',
	'DD MMMM HH:mm',
];

beforeEach(() => {
	jest.useFakeTimers({ now: Date.UTC(YEAR, 5, 15, 12) });
	kk_date.config({ timezone: 'UTC', locale: 'en' });
});
afterEach(() => {
	jest.useRealTimers();
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

/** Every month in every template, on days that are on all days of the week: { language, template, text, ms, month } */
function printed(language) {
	kk_date.config({ locale: language });
	return TEMPLATES.flatMap((template) =>
		Array.from({ length: 12 }, (_, month) => {
			const [hour, minute, second] = [template.includes('HH') ? 10 : 0, template.includes('mm') ? 30 + month : 0, template.includes('ss') ? 5 : 0];
			const ms = Date.UTC(YEAR, month, template.includes('D') ? 13 + month : 1, hour, minute, second);
			return { language, template, text: new kk_date(ms).format(template), ms, month };
		}),
	);
}

function read(text, strict) {
	try {
		return new kk_date(text, { strict }).getTime();
	} catch ({ message }) {
		expect(message).toBe('Invalid Date');
		return null;
	}
}

// What cannot be told (see "What is not read" in the formatting guide)
const REASONS = {
	// "listopad" is October in Croatian and November in Czech and Polish, "lip" June and July, "srp" July and August
	'another month in a second language': ({ language, text }) => ['hr', 'cs', 'pl'].includes(language) && /\b(?:lip|srp|lis)/i.test(text),
	'three letters in front of the day, where the language has them behind it': ({ template, text }) =>
		template === 'MMMM D, YYYY' && /^\w{2,3}\.? /.test(text),
	// Italian, Filipino and Quechua, Czech, Croatian, Sorbian and Bambara, Breton, Cornish, Xhosa (see words-with-two-meanings.test.js)
	'a word of English, without a year': ({ template, text }) =>
		!template.includes('YYYY') && /^\d\d (?:here|led|lip|mat|me|met|now|pro|set)\b/i.test(text),
	// August in Cornish
	'the name of a timezone': ({ language, text }) => language === 'kw' && /\bEst\b/.test(text),
};
const isKnown = (row) => Object.values(REASONS).some((reason) => reason(row));

describe('texts in all common languages', () => {
	const texts = [];
	beforeEach(() => {
		if (texts.length === 0) {
			texts.push(...LANGUAGES.flatMap(printed));
		}
		kk_date.config({ locale: 'en' });
	});

	test.each([
		['en', false],
		['en', true],
		['ar', false],
	])('are read with "%s" as the global language (strict: %s)', (locale, strict) => {
		kk_date.config({ locale });
		const others = texts.filter((row) => read(row.text, strict) !== row.ms);
		expect(others.filter((row) => !isKnown(row)).map(({ language, template, text }) => `${language} ${template}: ${text}`)).toEqual([]);
		// the known ones are refused, or the month of the other language: never a day that nobody has written
		const strange = others.filter(({ text, ms, month }) => {
			const answer = read(text, strict);
			const [date, said] = [new Date(ms), new Date(answer)];
			return answer !== null && !(said.getUTCDate() === date.getUTCDate() && Math.abs(said.getUTCMonth() - month) === 1);
		});
		expect(strange).toEqual([]);
		expect(others.length).toBeLessThan(50);
		expect(texts.length).toBe(LANGUAGES.length * TEMPLATES.length * 12);
		expect(LANGUAGES.length).toBeGreaterThan(75);
	});
});
