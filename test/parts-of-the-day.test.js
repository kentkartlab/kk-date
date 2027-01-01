const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { common_languages, other_languages } = require('../constants');

// "14:30" is "2:30 PM" in English, "PM 2:30" in Korean and "2:30 ch" in Vietnamese. In the global language, a text with the word for a part of the
// day is the hour Intl has printed that way, or it is invalid: a word that is skipped is a time twelve hours off.
const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
// The common languages, some of their variants, every third of the others, and those whose words are a weekday, a timezone or a choice elsewhere
const OTHERS = ['es-MX', 'es-CO', 'fr-CA', 'ar-EG', 'sr-Latn', 'uz-Cyrl', 'ak', 'ebu', 'fur', 'guz', 'gsw', 'ksh', 'ku', 'nn', 'uz', 'wo', 'xnr'];
const LANGUAGES = Intl.DateTimeFormat.supportedLocalesOf([
	...new Set([...common_languages, ...OTHERS, ...other_languages.filter((_, i) => i % 3 === 0)]),
]);

beforeEach(() => {
	kk_date.config({ timezone: 'Asia/Kathmandu', locale: 'en', strict: false });
});
afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', strict: false });
});

const read = (text, strict = false) => {
	try {
		return new kk_date(text, { strict }).format('YYYY-MM-DD HH:mm');
	} catch (error) {
		return error.message;
	}
};
const pad = (value) => String(value).padStart(2, '0');
// The hour as Intl writes it with its part of the day: 0:30 is "12:30 AM", and "0:30" in Japanese
function shown(language, hour) {
	const format = new Intl.DateTimeFormat(language, { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC', numberingSystem: 'latn' });
	const parts = format.formatToParts(Date.UTC(2024, 7, 23, hour, 30));
	const partOf = (wanted) => parts.find(({ type }) => type === wanted)?.value;
	return { period: partOf('dayPeriod'), number: partOf('hour') };
}

const PLACES = [
	(date, time, period) => `${date} ${time} ${period}`,
	(date, time, period) => `${date} ${period} ${time}`,
	(date, time, period) => `${date}, ${time} ${period}`,
	(date, time, period) => `${period} ${time} ${date}`,
	(date, time, period) => `${time} ${period} ${date}`,
	(date, time, period) => `${date} ${time}${period}`,
	(date, time, period) => `${date} ${period}${time}`,
	(date, time, period) => `${date} ${time} (${period})`,
	(date, time, period) => `Tarih: ${date} ${time} ${period}`,
];

describe('in the global language, the word for a part of the day is never skipped', () => {
	// (23 August 2024 was a Friday. In Embu, "UT" is PM, but next to an English month it is Universal Time)
	const dates = (language) => [
		'23.08.2024',
		'2024-08-23',
		'8/23/2024',
		...(language === 'ebu' ? [] : ['23 August 2024']),
		new Intl.DateTimeFormat(language, { dateStyle: 'long', calendar: 'gregory', timeZone: 'UTC' }).format(Date.UTC(2024, 7, 23)),
	];

	test.each([
		['half past two in the afternoon and at night, and half past ten', [2, 14, 10, 22]],
		['noon and midnight', [0, 12]],
	])('in every language and in every place: %s', (_, hours) => {
		const wrong = [];
		let [count, right] = [0, 0];
		LANGUAGES.forEach((language, index) => {
			kk_date.config({ locale: language });
			for (const hour of hours) {
				const { period, number } = shown(language, hour);
				if (period === undefined) {
					continue;
				}
				dates(language).forEach((date, i) => {
					PLACES.forEach((textOf, place) => {
						if ((place + i + index + (hour >> 1)) % 3 !== 0) {
							return; // (every third one: the others with another hour or in another language)
						}
						const text = textOf(date, `${number}:30`, period);
						const outcomes = [read(text), read(text, true)];
						const expected = `2024-08-23 ${pad(hour)}:30`;
						count++;
						right += outcomes[0] === expected ? 1 : 0;
						if (outcomes[0] !== outcomes[1] || (outcomes[0] !== expected && outcomes[0] !== 'Invalid Date')) {
							wrong.push(`${language}: ${text}: ${outcomes}`);
						}
					});
				});
			}
		});
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(1500);
		expect(right).toBeGreaterThan(count / 3);
	});
});

// (23:30 on 23 August is "11:30 PM" and not the day after)
describe('some of them one by one', () => {
	const inLanguage = (locale, texts) => {
		kk_date.config({ locale });
		const wrong = texts.filter(([text, expected, strict = expected]) => read(text) !== expected || read(text, true) !== strict);
		expect(wrong.map(([text]) => [locale, text, read(text), read(text, true)])).toEqual([]);
	};

	test('a word that is a weekday in another language, in front of the time', () => {
		// ("SA" is the morning in Vietnamese and Saturday in German, "TO" the morning in Uzbek and Thursday in Finnish)
		inLanguage('vi', [
			['SA 12:30 23.08.2024', '2024-08-23 00:30'],
			['SA 12:30 2024-08-23', '2024-08-23 00:30'],
			['Sa 2:30 23.08.2024', '2024-08-23 02:30'],
			['CH 2:30 23.08.2024', '2024-08-23 14:30'],
			['CH 12:30 23.08.2024', '2024-08-23 12:30'],
			['SA 14:30 23.08.2024', 'Invalid Date'],
			['23 August 2024 SA 12:30', '2024-08-23 00:30'],
		]);
		inLanguage('uz', [
			['TO 12:30 23.08.2024', '2024-08-23 00:30'],
			['TK 2:30 23.08.2024', '2024-08-23 14:30'],
			['23 August 2024 TO 12:30', '2024-08-23 00:30'],
		]);
		inLanguage('ku', [
			['PN 2:30 23.08.2024', '2024-08-23 14:30'],
			['23 August 2024 PN 10:30', '2024-08-23 22:30'],
			['BN 12:30 23.08.2024', '2024-08-23 00:30'],
		]);
		// ("Ma" and "Mo" in Gusii. In older data they are longer words)
		const [ma, mo] = [2, 14].map((hour) => shown('guz', hour).period);
		inLanguage('guz', [
			[`${mo} 2:30 23.08.2024`, '2024-08-23 14:30'],
			[`${ma} 12:30 23.08.2024`, '2024-08-23 00:30'],
			[`23 August 2024 ${mo} 10:30`, '2024-08-23 22:30'],
		]);
		inLanguage('wo', [['Sub 12:30 23.08.2024', '2024-08-23 00:30']]);
		inLanguage('ak', [['AN 12:30 23.08.2024', '2024-08-23 00:30']]);
		inLanguage('fur', [['p. 2:30 23.08.2024', '2024-08-23 14:30']]);
	});

	test('one with a slash, which is no choice between two, and one that is Universal Time elsewhere', () => {
		inLanguage('xnr', [['दपेहरा/संजा 2:30 23.08.2024', '2024-08-23 14:30']]);
		inLanguage('en', [['AM/PM: 10:30 23.08.2024', '2024-08-23 10:30']]);
		inLanguage('ebu', [
			['23.08.2024 2:30 UT', '2024-08-23 14:30'],
			['2024-08-23 UT 2:30', '2024-08-23 14:30'],
			['UT 2:30 2024-08-23', '2024-08-23 14:30'],
			['KI 12:30 2024-08-23', '2024-08-23 00:30'],
			['15 Mweri wa kaĩri 2024 10:30 UT', '2024-02-15 22:30'],
			// (Universal Time is 5:45 behind Nepal)
			['23 August 2024 2:30 UT', '2024-08-23 08:15'],
		]);
		// a date without a year, as Intl writes it: the sixth of January
		const format = new Intl.DateTimeFormat('ebu', {
			month: 'short',
			day: 'numeric',
			hour: 'numeric',
			minute: '2-digit',
			hour12: true,
			timeZone: 'UTC',
		});
		expect(read(format.format(Date.UTC(2026, 0, 6, 19, 23)))).toMatch(/^\d{4}-01-06 19:23$/);
	});

	test('in front of the time and behind a date in words, in English and in the global language', () => {
		inLanguage('en', [
			['23 August 2024 PM 2:30', '2024-08-23 14:30'],
			['23 August 2024 AM 12:30', '2024-08-23 00:30'],
			['23 August 2024 AM 14:30', 'Invalid Date'],
			['23 August 2024, PM 2:30', '2024-08-23 14:30'],
			['Friday, 23 August 2024, PM 2:30:15', '2024-08-23 14:30'],
			['23 août 2024, PM 2:30', '2024-08-23 14:30'],
			['23 August, 2024, AM 14:30', 'Invalid Date'],
			['23 August 2024 Fri 2:30', '2024-08-23 02:30'],
			['23 August 2024 Mon 2:30', '2024-08-23 02:30', 'Invalid Date'],
		]);
		inLanguage('sv', [['23 augusti 2024 em 2:30', '2024-08-23 14:30']]);
		// ("am" is "at" in Welsh, and written small: "12 Mai 2012 AM 12:46 EST" was three quarters past noon)
		for (const locale of ['de', 'fr', 'en', 'cy']) {
			inLanguage(locale, [
				['12 Mai 2012 AM 12:46 EST', 'Invalid Date'],
				['12 mai 2012 AM 12:46 UTC', 'Invalid Date'],
				['12 Mai 2012 AM 12:46', '2012-05-12 00:46'],
			]);
		}
		inLanguage('cy', [['12 Mai 2012 am 12:46 UTC', '2012-05-12 18:31']]);
		inLanguage('tr', [
			['23 Ağustos 2024 ÖS 2:30', '2024-08-23 14:30'],
			['23 Ağustos 2024 Cuma 2:30', '2024-08-23 02:30'],
		]);
	});
});
