const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en' });
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

// In many languages a month has another form behind a day: "январь", but "15 января". Up to 5.1.1 format() always
// printed the first one.
const DATES = Array.from({ length: 12 }, (_, month) => new Date(Date.UTC(2024, month, 15)));
const show = (date, locale, template) => new kk_date(date).config({ locale }).format(template);

describe('the month behind a day, like moment', () => {
	// the languages in which moment knows both forms and agrees with Intl
	test.each(['ru', 'uk', 'pl', 'cs', 'hr', 'lt', 'hy-am'])('%s', (language) => {
		require(`moment/locale/${language}`);
		const locale = language.split('-')[0];
		let inflected = 0;
		for (const date of DATES) {
			const expected = moment.utc(date).locale(language);
			for (const template of ['D MMMM', 'DD MMMM YYYY', 'DD MMMM YYYY HH:mm', 'dddd, DD MMMM YYYY', 'MMMM', 'MMMM YYYY', 'YYYY MMMM']) {
				const text = show(date, locale, template);
				expect(`${template} ${text.toLowerCase()}`).toBe(`${template} ${expected.format(template).toLowerCase()}`);
			}
			inflected += show(date, locale, 'D MMMM') === `15 ${show(date, locale, 'MMMM')}` ? 0 : 1;
		}
		expect(inflected).toBeGreaterThan(10);
	});
});

test('it is the form Intl prints in a date, in the languages moment has only one form for', () => {
	for (const [locale, expected] of [
		['fi', '15 tammikuuta 2024'],
		['sk', '15 januára 2024'],
		['be', '15 студзеня 2024'],
		['vi', '15 tháng 1 2024'],
		['kk', '15 қаңтар 2024'],
	]) {
		const inDate = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' })
			.formatToParts(DATES[0])
			.find(({ type }) => type === 'month').value;
		expect(expected).toContain(inDate);
		expect(show(DATES[0], locale, 'DD MMMM YYYY')).toBe(expected);
	}
});

test('only directly behind the day', () => {
	const may = DATES[4];
	for (const [template, expected] of [
		['DD MMMM', '15 мая'],
		['D MMMM', '15 мая'],
		['DD-MMMM-YYYY', '15-мая-2024'],
		['DD [число] MMMM', '15 число мая'],
		['DD MMM', '15 мая'],
		['MMMM', 'май'],
		['MMM', 'май'],
		['MMMM DD', 'май 15'],
		['YYYY MMMM DD', '2024 май 15'],
		['DD.MM.YYYY, MMMM', '15.05.2024, май'],
		['DD dddd, MMMM', '15 среда, май'],
	]) {
		expect(`${template}: ${show(may, 'ru', template)}`).toBe(`${template}: ${expected}`);
	}
	expect(show(may, 'ru', 'Do MMMM')).toBe('15th мая');
	expect(new kk_date('2024-05-01').config({ locale: 'ru' }).diff_range('2024-05-02', 'days', 'D MMMM')).toEqual(['1 мая', '2 мая']);
});

test('languages without another form print what they printed', () => {
	// (but for the short names: see short-month-in-date.test.js)
	const withShortNames = ['de', 'nb'];
	for (const locale of ['en', 'tr', 'de', 'fr', 'es', 'it', 'nl', 'pt', 'sv', 'da', 'nb', 'hu', 'ro', 'ar', 'ja', 'zh', 'ko', 'he', 'fa', 'ca']) {
		for (const date of DATES) {
			for (const [token, month] of [
				['MMMM', 'long'],
				['MMM', 'short'],
			]) {
				if (token === 'MMM' && withShortNames.includes(locale)) {
					continue;
				}
				const alone = new Intl.DateTimeFormat(locale, { month, calendar: 'gregory', timeZone: 'UTC' }).format(date);
				expect(`${locale} ${show(date, locale, `DD ${token} YYYY`)}`).toBe(`${locale} 15 ${alone} 2024`);
			}
		}
	}
});

test('what is printed is read back and valid', () => {
	for (const locale of ['ru', 'uk', 'be', 'pl', 'cs', 'sk', 'hr', 'lt', 'fi', 'hy', 'vi', 'kk', 'uz', 'ky']) {
		for (const date of DATES) {
			for (const template of ['DD MMMM YYYY', 'DD MMM YYYY', 'dddd, DD MMMM YYYY']) {
				const text = show(date, locale, template);
				kk_date.config({ locale });
				expect(`${text} ${new kk_date(text).format('YYYY-MM-DD')}`).toBe(`${text} ${date.toISOString().slice(0, 10)}`);
				expect(`${text} ${kk_date.isValid(text, template, true)}`).toBe(`${text} true`);
			}
		}
	}
});
