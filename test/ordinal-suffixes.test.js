const { test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');

// "23RD AUGUST 2024": names and AM/PM are taken in any case, and so is what stands behind the number of an ordinal.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en' });
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const read = (...args) => {
	try {
		return new kk_date(...args).format('YYYY-MM-DD');
	} catch {
		return INVALID;
	}
};

const SUFFIXES = ['st', 'nd', 'rd', 'th', '.', 'er', 'ème', 'te', 'º', 'ª', '-й', 'वां', '日', '일', 'z', 'день'];
const title = (text) => text.replace(/\p{L}/u, (letter) => letter.toUpperCase());
// ("Z" is a timezone)
const casesOf = (suffix) =>
	suffix === 'z' ? [suffix] : new Set([suffix, suffix.toUpperCase(), title(suffix), suffix.toUpperCase().normalize('NFD')]);

test('every suffix in every case, for each of the seven ordinals', () => {
	const wrong = [];
	let count = 0;
	for (const [token, number] of [
		['Mo', 11],
		['Qo', 4],
		['Do', 23],
		['DDDo', 306],
		['do', 5],
		['wo', 44],
		['Wo', 44],
	]) {
		for (const suffix of SUFFIXES) {
			for (const spelling of casesOf(suffix)) {
				for (const [text, template] of [
					[`${number}${spelling}`, token],
					[`${number}${spelling} 2024`, `${token} YYYY`],
					[`2024/${number}${spelling}/x`, `YYYY/${token}[/x]`],
				]) {
					count++;
					if (!kk_date.isValid(text, template) || !kk_date.isValid(text, template, true)) {
						wrong.push(`${text} ${template}`);
					}
				}
			}
			// what is no suffix
			for (const text of [`${number}${suffix}x`, `${number}x${suffix}`, `${number} ${suffix}`]) {
				count++;
				if (kk_date.isValid(text, token)) {
					wrong.push(`${text} ${token} is valid`);
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(count).toBeGreaterThan(1000);
});

test('a date with one is read, with and without a format, in every case', () => {
	const wrong = [];
	for (const suffix of SUFFIXES) {
		for (const spelling of casesOf(suffix)) {
			for (const [month, format] of [
				['AUGUST', 'Do MMMM YYYY'],
				['August', 'Do MMMM YYYY'],
				['AUG', 'Do MMM YYYY'],
			]) {
				const text = `23${spelling} ${month} 2024`;
				const answers = [read(text), read(text, { strict: true }), read(text, format), read(text, format, { strict: true })];
				if (answers.some((day) => day !== '2024-08-23') || !kk_date.isValid(text, format, true)) {
					wrong.push(`${text}: ${answers}`);
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	kk_date.config({ locale: 'fr' });
	expect(['1ER AOÛT 2024', '1Er août 2024'].map((text) => [read(text), read(text, 'Do MMMM YYYY')])).toEqual(
		Array(2).fill(['2024-08-01', '2024-08-01']),
	);
	kk_date.config({ locale: 'en' });
	expect(['FRIDAY, 23RD AUGUST 2024', 'AUGUST 23RD, 2024', '23RD AUGUST 2024 10:30'].map((text) => read(text, { strict: true }))).toEqual(
		Array(3).fill('2024-08-23'),
	);
	for (const text of ['23R AUGUST 2024', '23DR AUGUST 2024', '23 RD AUGUST 2024', '32ND AUGUST 2024', '31ST APRIL 2024']) {
		expect([text, kk_date.isValid(text, 'Do MMMM YYYY', true)]).toEqual([text, false]);
	}
});

test('a Z behind a number is a timezone, as before', () => {
	kk_date.config({ timezone: 'America/New_York' });
	const instant = (text) => new kk_date(text).toISOString();
	expect(['23Z AUGUST 2024 10:30', '12Z AUG 2024'].map(instant)).toEqual(['2024-08-23T10:30:00.000Z', '2024-08-12T00:00:00.000Z']);
	expect(kk_date.isValid('12Z AUGUST 2024', 'Do MMMM YYYY', true)).toBe(false);
	expect(instant('12TH AUG 2024')).toBe('2024-08-12T04:00:00.000Z');
});
