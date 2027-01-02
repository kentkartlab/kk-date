const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { common_languages, other_languages } = require('../constants');

// "05/08/2024" is 8 May in the United States and 5 August nearly everywhere else, and is read as the first. That is a guess, and a wrong one when the
// text has something no American writes: the month is unclear then, and the text invalid. Version 5.2 knew none of these words behind a number; each time
// a new one was read, such dates became wrong in silence. So there is one question for all of them. What stands in front of the date says nothing,
// as 5.2 skipped every word there.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';
const LANGUAGES = Intl.DateTimeFormat.supportedLocalesOf([
	...common_languages,
	...other_languages,
	...['es-AR', 'es-MX', 'es-US', 'es-419', 'pt-PT', 'nl-BE', 'fr-CA', 'zh-HK', 'zh-MO', 'zh-TW', 'ar-EG', 'en-GB', 'en-CA'],
]);
const DAY = 86400000;
// The days of 2024 whose month is unclear
const UNCLEAR_DAYS = Array.from({ length: 366 }, (_, i) => new Date(Date.UTC(2024, 0, 1 + i))).filter(
	(date) => date.getUTCDate() <= 12 && date.getUTCDate() !== date.getUTCMonth() + 1,
);

beforeEach(() => kk_date.config({ timezone: 'UTC', locale: 'en', strict: false }));
afterAll(() => {
	kk_date.caching({ status: false });
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', strict: false });
});

const read = (text, strict = false) => {
	try {
		return new kk_date(text, { strict }).format('YYYY-MM-DD HH:mm');
	} catch (error) {
		return error.message;
	}
};
/** What both modes make of texts, as [language, text, result]. */
const readAll = (rows) =>
	rows.flatMap(([locale, text]) => {
		kk_date.config({ locale });
		return [false, true].map((strict) => [locale, text, read(text, strict)]);
	});
const twice = (rows) => rows.flatMap((row) => [row, row]);
const refused = (locale, texts) => texts.map((text) => [locale, text, INVALID]);

describe('a text that is not American', () => {
	test.each([
		['tr', ['05/08/2024 saat 14:30', '05/08/2024, saat 14:30', '5/8/24 saat 14:30', '14:30 05/08/2024 Pazartesi']],
		['fr', ['05/08/2024 à 14:30', '05/08/2024 à 14:30:15']],
		['pt', ['05/08/2024 às 14:30']],
		[
			'es',
			['05/08/2024 a las 14:30', '05/08/2024 14:30 h', '05/08/2024 14:30h', '05/08/2024 14:30 hs', '05/08/2024 2:30 p.m.', '05/08/2024 2:30 p. m.'],
		],
		['it', ['05/08/2024 alle 14:30', '05/08/2024 ore 14:30', '05/08/2024 alle ore 14:30']],
		['de', ['05/08/2024 um 14:30', '05/08/2024 um 14:30 Uhr', '05/08/2024 14:30 Uhr']],
		['nl', ['05/08/2024 om 14:30', '05/08/2024 14:30 uur', '05/08/2024 2:30 p.m.']],
		['da', ['05/08/2024 kl. 14:30']],
		['el', ['05/08/2024 στις 14:30', '05/08/2024 2:30 μ.μ.']],
		['vi', ['05/08/2024 lúc 14:30', '05/08/2024 2:30 CH']],
		['id', ['05/08/2024 pukul 14:30']],
		['ru', ['05/08/2024 в 14:30']],
		['ja', ['05/08/2024（月）', '（注）05/08/2024', '05/08/2024（水）14:30（注）', '０５／０８／２０２４']],
	])('%s: with a word or a sign of its own it is invalid, in every global language', (language, texts) => {
		const rows = [language, 'tr', 'ja'].flatMap((locale) =>
			refused(
				locale,
				texts.filter((text) => locale === language || !/p\.m\./.test(text)),
			),
		);
		expect(readAll(rows)).toEqual(twice(rows));
	});

	test('the same words next to a date that is clear', () => {
		const rows = [
			['tr', '8/23/2024 saat 14:30', '2024-08-23 14:30'],
			['tr', '05/05/2024 saat 14:30', '2024-05-05 14:30'],
			['tr', '2024/08/05 saat 14:30', '2024-08-05 14:30'],
			['tr', '05.08.2024 saat 14:30', '2024-08-05 14:30'],
			['fr', '8/23/2024 à 14:30', '2024-08-23 14:30'],
			['de', '05-08-2024 um 14:30 Uhr', '2024-08-05 14:30'],
			['es', '8/23/2024 14:30 h', '2024-08-23 14:30'],
			['es-MX', '8/23/2024 2:30 p.m.', '2024-08-23 14:30'],
			['ja', '８/２３/２０２４', '2024-08-23 00:00'],
			// (this has no 23rd month)
			['tr', '23/08/2024 saat 14:30', INVALID],
		];
		expect(readAll(rows)).toEqual(twice(rows));
	});

	test('what Americans write', () => {
		const texts = [
			'05/08/2024 14:30',
			'05/08/2024 at 14:30',
			'05/08/2024 @ 14:30',
			'05/08/2024 2:30 PM',
			'05/08/2024 2:30pm',
			'05/08/2024 2:30 p.m.',
		];
		texts.push(
			'2:30 PM, 05/08/2024',
			'05/08/2024 14:30 UTC',
			'05/08/2024 14:30Z',
			'05/08/2024 (note) 14:30',
			'05/08/2024 14:30 Wed',
			'“05/08/2024 14:30”',
		);
		const rows = ['en', 'en-CA', 'tr'].flatMap((locale) => texts.map((text) => [locale, text, '2024-05-08 14:30']));
		expect(readAll(rows)).toEqual(twice(rows));
		expect(new kk_date('05/08/2024 14:30 EST').toISOString()).toBe('2024-05-08T19:30:00.000Z');
	});

	// (version 5.2 read all of these like this)
	test('a word in front of the date', () => {
		const rows = [
			['tr', 'Tarih: 05/08/2024', '2024-05-08 00:00'],
			['tr', 'saat 14:30 05/08/2024', '2024-05-08 14:30'],
			['fr', 'le 05/08/2024', '2024-05-08 00:00'],
			['tr', '05/08/2024 (resmi tatil)', '2024-05-08 00:00'],
			['tr', 'Çarşamba 05/08/2024', '2024-05-08 00:00'],
		];
		expect(readAll(rows)).toEqual(twice(rows));
		// (but it is a guess: 7 November and 11 July 2024 were both a Thursday)
		kk_date.config({ locale: 'tr' });
		expect(read('Perşembe 07/11/2024')).toBe('2024-07-11 00:00');
	});
});

describe('a weekday', () => {
	test('that fits both orders does not help, unless it is English', () => {
		const rows = [
			...refused('tr', [
				'07/11/2024 Perşembe',
				'07/11/2024 Per',
				'07/11/2024 Perşembe 14:30',
				'07/11/2024 14:30 Perşembe',
				'14:30 Perşembe, 07/11/2024',
			]),
			...refused('vi', ['07/11/2024 Thứ Năm', '14:30 Thứ Năm, 07/11/2024']),
			...refused('fr', ['07/11/2024 jeudi']),
			...refused('ja', ['07/11/2024 木曜日', '07/11/2024（木）']),
			['tr', '07/11/2024 Thursday', '2024-07-11 00:00'],
			['en', '07/11/2024 Thu 14:30', '2024-07-11 14:30'],
			['tr', '07/11/2024 Thu. 14:30', '2024-07-11 14:30'],
		];
		expect(readAll(rows)).toEqual(twice(rows));
	});

	test('that fits one order tells which one it is', () => {
		const rows = [
			// 8 May 2024 was a Wednesday, and 5 August a Monday
			['tr', '05/08/2024 Çarşamba', '2024-05-08 00:00'],
			['tr', '05/08/2024 14:30 Çarşamba', '2024-05-08 14:30'],
			['tr', '05/08/2024 (Çarşamba)', '2024-05-08 00:00'],
			['tr', '5/8/24 Çarşamba', '2024-05-08 00:00'],
			// (and 8 May 1999 a Saturday, 5 August a Thursday)
			['tr', '5/8/99 Cumartesi', '1999-05-08 00:00'],
			...refused('tr', ['5/8/24 Pazartesi', '5/8/24 (Pazartesi)', '5/8/99 Perşembe']),
			['ja', '05/08/2024 水', '2024-05-08 00:00'],
			['pt', '05/08/2024 quarta-feira', '2024-05-08 00:00'],
			...refused('tr', ['05/08/2024 Pazartesi', '05/08/2024 (Pazartesi)', '(Pazartesi) 05/08/2024', '05/08/2024 14:30 (Pzt)', '05/08/2024 (Monday)']),
			// 3 January 2024 was a Wednesday, and 1 March a Friday
			...refused('en', ['3/1/2024 (Wed)', '3/1/2024 (Çarşamba)', '3/1/2024 (周三)', '3/1/2024（週三）', '3/1/2024（周三）']),
			...refused('zh-HK', ['3/1/2024（週三）', '3/1/2024 (週三)', '3/1/2024 (三)', '3/1/2024（三）']),
			['en', '3/1/2024 (Fri)', '2024-03-01 00:00'],
			['tr', '3/1/2024 (Cuma)', '2024-03-01 00:00'],
			// (with another word, it does not: nobody writes this)
			...refused('tr', ['05/08/2024 saat 14:30 Çarşamba']),
		];
		expect(readAll(rows)).toEqual(twice(rows));
	});

	test('between parentheses that fits none is a remark, as before, unless the text is read strictly', () => {
		expect([read('05/08/2024 (Friday)'), read('05/08/2024 (Friday)', true)]).toEqual(['2024-05-08 00:00', INVALID]);
	});

	// "so" is Sunday in German: 7 April 2024 was one, and 4 July none
	test('between parentheses, a short word is one in the global language and in English only', () => {
		const rows = [
			...refused('de', ['7/4/2024 (so)']),
			...refused('en', ['7/4/2024 (Sun)', '7/4/2024 (Sunday, holiday)', '7/4/2024 (note) (Sun)', '7/4/2024 (Sonntag)', '7/4/2024 (日)']),
			['en', '7/4/2024 (so)', '2024-07-04 00:00'],
			['en', '7/4/2024 (Thu, Sun)', '2024-07-04 00:00'],
		];
		// (strict mode compares every weekday)
		expect(readAll(rows).filter((_, i) => i % 2 === 0)).toEqual(rows);
	});

	// "H" is Monday in Hungarian: on the days on which the American date is one, "14:30 h" was none of them
	test('of one letter is an hour', () => {
		const texts = UNCLEAR_DAYS.map((date) => `${date.getUTCDate()}/${date.getUTCMonth() + 1}/2024 14:30 h`);
		kk_date.config({ locale: 'hu' });
		expect(texts.filter((text) => read(text) !== INVALID)).toEqual([]);
		expect(texts.length).toBe(132);
	});

	// The names are those of Intl, and the day is the one the text was made of: the day first, as nearly all of these languages write it
	test('in every language, on every day of a year whose month is unclear: never another day', () => {
		const wrong = [];
		let [count, right] = [0, 0];
		LANGUAGES.forEach((language, index) => {
			if (language.startsWith('en')) {
				return;
			}
			kk_date.config({ locale: language });
			const names = ['long', 'short'].map((weekday) => new Intl.DateTimeFormat(language, { weekday, timeZone: 'UTC' }));
			UNCLEAR_DAYS.forEach((date, i) => {
				if ((i + index) % 4 !== 0) {
					return; // (every fourth one, and the others in another language)
				}
				const numbers = `${date.getUTCDate()}/${date.getUTCMonth() + 1}/2024`;
				for (const name of names.map((format) => format.format(date))) {
					if (/^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?$/i.test(name)) {
						continue; // (some have the names of English)
					}
					for (const text of [`${numbers} ${name}`, `${numbers} 14:30 ${name}`, `14:30 ${name}, ${numbers}`]) {
						const result = read(text, i % 8 < 4);
						count++;
						right += result === INVALID ? 0 : 1;
						if (result !== INVALID && result.slice(0, 10) !== date.toISOString().slice(0, 10)) {
							wrong.push(`${language} ${text}: ${result}`);
						}
					}
				}
			});
		});
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(40000);
		expect(right).toBe(0); // (the month is never clear in these)
	});
});

describe('a part of the day', () => {
	test('of every language, in front of the time and behind it', () => {
		const wrong = [];
		let count = 0;
		for (const language of LANGUAGES) {
			kk_date.config({ locale: language });
			const parts = new Intl.DateTimeFormat(language, { hour: 'numeric', hour12: true, timeZone: 'UTC' }).formatToParts(Date.UTC(2024, 0, 6, 14));
			const word = parts.find(({ type }) => type === 'dayPeriod')?.value;
			// ("UT" is PM in Embu, and Universal Time for everybody else. "am Namittag" is Swiss German in Node.js 22.0)
			if (word === undefined || language === 'ebu' || /^[ap]\.?m(?:\.?$| )/i.test(word)) {
				continue;
			}
			for (const text of [`${word} 2:30 6/1/2024`, `6/1/2024 ${word} 2:30`, `6/1/2024 2:30 ${word}`, `2:30 ${word}, 6/1/2024`]) {
				count++;
				if (read(text, count % 2 === 0) !== INVALID) {
					wrong.push(`${language} ${text}: ${read(text)}`);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(400);
	});

	test('that is English, behind a label', () => {
		const rows = ['tr', 'en'].map((locale) => [locale, 'Tarih: PM 2:30 05/08/2024', '2024-05-08 14:30']);
		expect(readAll(rows)).toEqual(twice(rows));
	});
});

describe('"p.m." with its periods', () => {
	// What toLocaleString() prints on every one of these days
	test.each(['es-MX', 'es-US', 'es-419', 'pt-PT', 'nl-BE', 'es-AR', 'ca'])('%s writes it itself, and has the day first', (locale) => {
		const wrong = [];
		let count = 0;
		kk_date.config({ locale });
		const format = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'medium', hour12: true, timeZone: 'UTC' });
		const numbers = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' });
		for (const date of UNCLEAR_DAYS) {
			const time = new Date(date.getTime() + DAY / 2 + 7500000);
			// (Node.js 22.0 has other words in Portugal)
			// (and that of Node.js 28 none in Argentina: "1/2/24, 02:05:00" is a time in the morning)
			const own = /\p{L}/u.test(format.format(time)) ? [format.format(time)] : [];
			const texts = own.length === 0 || /p\.\s?m/.test(own[0]) ? [...own, `${numbers.format(time)}, 2:05 p.m.`] : own;
			for (const text of texts) {
				count++;
				if (text.includes('/') && read(text) !== INVALID) {
					wrong.push(`${text}: ${read(text)}`);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThanOrEqual(132);
	});

	test('a language that has the month first, and English', () => {
		for (const locale of Intl.DateTimeFormat.supportedLocalesOf(['es-PR', 'es-PA'])) {
			const text = new Intl.DateTimeFormat(locale, {
				day: '2-digit',
				month: '2-digit',
				year: 'numeric',
				hour: 'numeric',
				minute: '2-digit',
				hour12: true,
				timeZone: 'UTC',
			}).format(Date.UTC(2024, 0, 3, 14, 5));
			expect(text).toMatch(/^01\/03\/2024/); // (the month first)
			expect(readAll([[locale, text]])).toEqual(twice([[locale, text, '2024-01-03 14:05']]));
		}
		const rows = ['en', 'en-CA', 'en-GB', 'tr', 'de'].map((locale) => [locale, '3/1/2024, 2:05 p.m.', '2024-03-01 14:05']);
		expect(readAll(rows)).toEqual(twice(rows));
	});

	test('a text that was read in one language is not taken from the cache in another one', () => {
		kk_date.caching({ status: true });
		const answers = ['en', 'es-MX', 'en', 'es-MX'].map((locale) => {
			kk_date.config({ locale });
			return [read('3/1/2024, 2:05 p.m.'), read('3/1/2024, 2:05 p.m.')];
		});
		kk_date.caching({ status: false });
		const march = '2024-03-01 14:05';
		expect(answers).toEqual([
			[march, march],
			[INVALID, INVALID],
			[march, march],
			[INVALID, INVALID],
		]);
	});
});
