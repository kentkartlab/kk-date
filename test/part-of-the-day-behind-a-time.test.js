const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const { runInZone } = require('./helpers/run-in-zone');
const kk_date = require('../index');
const { common_languages, other_languages } = require('../constants');

// Intl writes "ÖS 2:30" in Turkish, and people "2:30 ÖS": the part of the day behind the time, in the languages that have it in front as well. An hour
// that does not go with it, or a second one, leaves the text invalid. Next to a date with slashes, such a word says that the text is not American, so
// that nobody can know which number is the month.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';
const LANGUAGES = Intl.DateTimeFormat.supportedLocalesOf([...common_languages, ...other_languages]);

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en', strict: false });
});
afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', strict: false });
});

const read = (text, strict = false) => {
	try {
		return new kk_date(text, { strict }).format('YYYY-MM-DD HH:mm:ss');
	} catch (error) {
		return error.message;
	}
};
// What is read of each text, in both modes, as [text, result]
const readAll = (locale, rows) => {
	kk_date.config({ locale });
	return rows.map(([text]) => [text, read(text), read(text, true)]);
};
const inBothModes = (rows) => rows.map(([text, expected]) => [text, expected, expected]);
const refused = (texts) => texts.map((text) => [text, INVALID]);

describe('behind the time', () => {
	const TURKISH = [
		['23 Ağustos 2024 2:30 ÖS', '2024-08-23 14:30:00'],
		['23 Ağustos 2024 02:30 ÖS', '2024-08-23 14:30:00'],
		['23 Ağustos 2024, 02:30:15 ÖS', '2024-08-23 14:30:15'],
		['23 Ağu 2024 2:30 ÖÖ', '2024-08-23 02:30:00'],
		['Ağustos 23, 2024 2:30 ÖS', '2024-08-23 14:30:00'],
		['Cuma, 23 Ağustos 2024 2:30 ÖS', '2024-08-23 14:30:00'],
		['23 Ağustos 2024 Cuma 2:30 ÖS', '2024-08-23 14:30:00'],
		['23 Ağustos 2024 2:30 ÖS Cuma', '2024-08-23 14:30:00'],
		['23.08.2024 02:30 ÖS', '2024-08-23 14:30:00'],
		['23.08.2024 02:30:15 ÖS', '2024-08-23 14:30:15'],
		['23-08-2024 2:30ÖS', '2024-08-23 14:30:00'],
		['2024-08-23 02:30 ÖS', '2024-08-23 14:30:00'],
		['20240823 2:30 ÖS', '2024-08-23 14:30:00'],
		['2:30 ÖS 23.08.2024', '2024-08-23 14:30:00'],
		['2:30 ÖS, 23.08.2024', '2024-08-23 14:30:00'],
		['2:30 ÖS 23 Ağustos 2024', '2024-08-23 14:30:00'],
		['2:30 ÖS, 23 Ağustos 2024', '2024-08-23 14:30:00'],
		['23 Ağustos 2024 12:30 ÖÖ', '2024-08-23 00:30:00'],
		['23 Ağustos 2024 12:30 ÖS', '2024-08-23 12:30:00'],
		['23 Ağustos 2024 2:30 ös', '2024-08-23 14:30:00'],
		// with a timezone it is an instant
		['23 Ağustos 2024 2:30 ÖS UTC', '2024-08-23 14:30:00'],
		['23 Ağustos 2024 2:30 ÖS +03:00', '2024-08-23 11:30:00'],
		['23.08.2024 2:30 ÖS GMT+3', '2024-08-23 11:30:00'],
		['23.08.2024 2:30 ÖS (UTC)', '2024-08-23 14:30:00'],
		['23 Ağustos 2024 2:30 ÖS +03:00 Cuma', '2024-08-23 11:30:00'],
	];

	test.each(['tr', 'en', 'ja'])('Turkish, when the global language is %s', (locale) => {
		// (a weekday behind the time is only read in the global language and in English)
		const rows = TURKISH.filter(([text]) => locale === 'tr' || !/ÖS.* ?Cuma/.test(text));
		expect(readAll(locale, rows)).toEqual(inBothModes(rows));
	});

	test.each([
		['ko', '2024년 8월 23일 2:30 오후', '2024-08-23 14:30:00'],
		['ko', '2024. 8. 23. 2:30 오후', '2024-08-23 14:30:00'],
		['ko', '2024-08-23 12:30 오전', '2024-08-23 00:30:00'],
		['zh', '2024年8月23日 2:30 下午', '2024-08-23 14:30:00'],
		['zh', '2024/8/23 2:30下午', '2024-08-23 14:30:00'],
		['zh', '2024-08-23 7:30 晚上', '2024-08-23 19:30:00'],
		['ja', '2024年8月23日 2:30 午後', '2024-08-23 14:30:00'],
		['ja', '2024/08/23 0:30 午後', '2024-08-23 12:30:00'], // (Japanese counts from 0)
		['el', '23.08.2024 2:30 μ.μ.', '2024-08-23 14:30:00'],
		['el', '2:30 μ.μ., 23 Αυγούστου 2024', '2024-08-23 14:30:00'],
		['ar', '23.08.2024 2:30 م UTC', '2024-08-23 14:30:00'],
		['uk', '23.08.2024 2:30 пп', '2024-08-23 14:30:00'],
		['ta', '23.08.2024 2:30 பிற்பகல்', '2024-08-23 14:30:00'], // (Tamil has AM as well)
	])('%s: %s', (language, text, expected) => {
		for (const locale of [language, 'en']) {
			expect([locale, ...readAll(locale, [[text]])]).toEqual([locale, [text, expected, expected]]);
		}
	});

	test('a time alone', () => {
		const time = (locale, text) => {
			kk_date.config({ locale });
			return read(text).slice(11);
		};
		expect([time('tr', '2:30 ÖS'), time('tr', '02:30:15 ÖÖ'), time('ko', '2:30 오후'), time('zh', '2:30下午'), time('ja', '0:30 午後')]).toEqual([
			'14:30:00',
			'02:30:15',
			'14:30:00',
			'14:30:00',
			'12:30:00',
		]);
	});

	test('an hour that does not go with it, and a second one', () => {
		const texts = ['14:30 ÖS', '0:30 ÖS', '13:30 ÖÖ', '2:30 ÖS ÖS', '10:30 ÖÖ ÖÖ', '10:30 ÖÖ ÖS', '10:30 ÖÖ AM', '10:30 AM ÖÖ', '2:30 ÖS, PM'];
		const behind = texts.flatMap((time) => [time, `23 Ağustos 2024 ${time}`, `23.08.2024 ${time}`, `${time} 23 Ağustos 2024`]);
		const around = [
			'ÖS 2:30 ÖS',
			'ÖÖ 2:30 ÖS',
			'23.08.2024 ÖÖ 2:30 ÖS',
			'23 Ağustos 2024 ÖS 2:30 ÖS',
			'ÖÖ 2:30 ÖS 23.08.2024',
			'AM 12:30 ÖS 23 Ağustos 2024',
		];
		const rows = refused([...behind, ...around]);
		for (const locale of ['tr', 'en']) {
			expect(readAll(locale, rows)).toEqual(inBothModes(rows));
		}
		const chinese = refused(['2024-08-23 9:30 中午', '2024-08-23 12:30 晚上', '2024-08-23 0:30 下午']);
		expect(readAll('zh', chinese)).toEqual(inBothModes(chinese));
	});

	// (AM and PM stay where they are. The text would come back for ever, until there is no more room for it)
	test('another word behind AM or PM', () => {
		const texts = ['2:30 PM kwijibo', '23.08.2024 2:30 PM kwijibo', '2:30 am kwijibo 23 August 2024', '2:30 P.M. kwijibo'];
		expect(readAll('en', refused(texts))).toEqual(inBothModes(refused(texts)));
	});

	test('another word there, a range and a date of two digits', () => {
		const rows = refused([
			'23.08.2024 2:30 ÖSY', // (a school exam)
			'23 08 -2024 2:30 ÖS', // (before Christ)
			'23.08.2024 2:30 öğle',
			'23 Ağustos 2024 2:30 ÖS toplantı',
			'23 Ağustos 2024 2:30 ÖS 5',
			'19 Mayıs Mahallesi 2:30 ÖS',
			'23.08.2024 2:30 ÖS - 4:30 ÖS',
			'23.08.2024 1-2:30 ÖS',
			'23.08.2024 2:5 ÖS',
			'23 Ağustos 2024 2 ÖS',
			'Ağustos 2024 2:30 ÖS',
			'24. 8. 23. 2:30 ÖS', // (2024 in Korean, 2023 in Turkish)
		]);
		expect(readAll('tr', rows)).toEqual(inBothModes(rows));
	});

	// "ip." is the afternoon in Finnish and the morning in Inari Sami, "du." the afternoon in Hungarian and Thursday in Swiss German. And so that a
	// Lithuanian time is not only read in the morning, neither is "priešpiet" in another language
	test('one in plain letters only in the global language', () => {
		for (const [language, text, expected] of [
			['fi', '23.08.2024 2:30 ip.', '2024-08-23 14:30:00'],
			['hu', '2024-08-23 2:30 du.', '2024-08-23 14:30:00'],
			['vi', '23.08.2024 12:30 SA', '2024-08-23 00:30:00'],
			['sv', '2024-08-23 2:30 em', '2024-08-23 14:30:00'],
			['lt', '2024-08-23 2:30 popiet', '2024-08-23 14:30:00'],
			['lt', '2024-08-23 2:30 priešpiet', '2024-08-23 02:30:00'],
		]) {
			expect([language, ...readAll(language, [[text]])]).toEqual([language, [text, expected, expected]]);
			expect(readAll('en', [[text]])).toEqual([[text, INVALID, INVALID]]);
		}
	});

	// The instants are those the names and the numbers of Intl stand for
	test('every language, every hour', () => {
		const wrong = [];
		let count = 0;
		for (const language of LANGUAGES) {
			kk_date.config({ locale: language });
			const format = new Intl.DateTimeFormat(language, {
				hour: 'numeric',
				minute: '2-digit',
				hour12: true,
				timeZone: 'UTC',
				numberingSystem: 'latn',
			});
			for (let hour = 0; hour < 24; hour++) {
				const parts = format.formatToParts(Date.UTC(2024, 7, 23, hour, 30));
				const [period, number] = ['dayPeriod', 'hour'].map((wanted) => parts.find(({ type }) => type === wanted)?.value);
				// (Neither "1ka" of Anii is read, nor the sign Syriac has in front of its names, nor "am Namittag" and a name with a comma, which Swiss German and
				// Sindhi have in Node.js 22.0. "UT" of Embu is Universal Time next to an English month)
				if (period === undefined || !/^(?!am )\p{L}[^،]*$/u.test(period) || (language === 'ebu' && hour >= 12)) {
					continue;
				}
				const expected = `2024-08-23 ${String(hour).padStart(2, '0')}:30:00`;
				for (const text of [`23.08.2024 ${number}:30 ${period}`, `${number}:30 ${period}, 2024-08-23`, `23 August 2024 ${number}:30 ${period}`]) {
					count++;
					if (read(text, hour % 2 === 0) !== expected) {
						wrong.push(`${language} ${text}: ${read(text, hour % 2 === 0)}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(200 * 24);
	});

	// (and a part of the day of several words)
	test('of several words', () => {
		for (const [language, text, expected] of [
			['sr-ME', '23.08.2024 2:30 po podne UTC', '2024-08-23 14:30:00'],
			['szl', '12:30 do połedniŏ, 2024-08-23', '2024-08-23 00:30:00'],
			['kab', '2024-08-23 2:30 n tmeddit', '2024-08-23 14:30:00'],
		].filter(([language]) => LANGUAGES.includes(language))) {
			expect(readAll(language, [[text]])).toEqual([[text, expected, expected]]);
		}
	});

	// (the names of the about 170 others take a tenth of a second)
	test('no rare language is asked for it, and for a date with words or a weekday none at all', () => {
		const TEXTS = ['23 Ağustos 2024 2:30 ÖS', '23.08.2024 02:30 ÖS', '21.08.2024 14:30 Çarşamba', '2:30 ÖS', '2:30 ÖS, 23 Ağustos 2024'];
		const asked = runInZone(
			'UTC',
			`kk_date.config({ locale: 'tr' });
			return ${JSON.stringify(TEXTS)}.map((text) => {
				languages.length = 0;
				const time = new kk_date(text).format('HH:mm');
				return [time, languages.filter((language) => language !== 'tr' && language !== 'en')];
			});`,
			undefined,
			`const { DateTimeFormat } = Intl;
			const languages = [];
			Intl.DateTimeFormat = new Proxy(DateTimeFormat, { construct: (_, args) => { languages.push(args[0]); return new DateTimeFormat(...args); } });`,
		);
		expect(asked.map(([time]) => time)).toEqual(Array(5).fill('14:30'));
		expect(asked.slice(0, 3).flatMap(([, others]) => others)).toEqual([]);
		expect(asked.flatMap(([, others]) => others.filter((language) => other_languages.includes(language)))).toEqual([]);
	});
});

// 2 December is "2/12/24, 2:05 p. m." in Argentina, and was read as 12 February for a while
describe('next to a date with slashes', () => {
	test('one whose numbers can both be the month is invalid', () => {
		for (const [locale, texts] of [
			['es', ['2/12/24, 2:05 p. m.', '02/12/2024 2:05 P. M.', '2/12/2024 p. m. 2:05', '2:05 a. m. 2/12/2024', 'lunes 2/12/2024 2:05 p. m.']],
			['tr', ['02 / 12 / 2024 2:30 ÖS', '5 / 8 / 2024 2:30 ÖS', '5/ 8/ 2024 2:30 ÖS']],
			['tr', ['02/12/2024 2:30 ÖS', '02/12/2024 ÖS 2:30', 'ÖS 2:30 02/12/2024', 'ÖÖ 2:30 02/12/2024', '2:30 ÖS, 2/12/24']],
			['el', ['2/12/24, 2:05 μ.μ.', '2:05 μ.μ. 2/12/2024']],
			['vi', ['2:05 CH 2/12/2024', '2/12/2024 CH 2:05', 'CH 2:05 2/12/2024']],
			['zh', ['2/12/2024 下午2:05', '下午2:05 2/12/2024']],
		]) {
			const rows = refused(texts);
			expect(readAll(locale, rows)).toEqual(inBothModes(rows));
		}
	});

	test('one that can only be read in one way is read', () => {
		for (const [locale, rows] of [
			[
				'es',
				[
					['8/23/2024 2:05 p. m.', '2024-08-23 14:05:00'],
					['2024/12/02 2:05 p. m.', '2024-12-02 14:05:00'],
					['2-12-2024 2:05 p. m.', '2024-12-02 14:05:00'],
					['2.12.2024 2:05 p. m.', '2024-12-02 14:05:00'],
				],
			],
			[
				'tr',
				[
					['8/23/2024 2:30 ÖS', '2024-08-23 14:30:00'],
					['ÖS 2:30 8/23/2024', '2024-08-23 14:30:00'],
					['2024/12/02 2:30 ÖS', '2024-12-02 14:30:00'],
					['23/Ağu/2024 2:30 ÖS', '2024-08-23 14:30:00'],
					['02.12.2024 2:30 ÖS', '2024-12-02 14:30:00'],
				],
			],
			[
				'zh',
				[
					['2024/12/02 下午2:30', '2024-12-02 14:30:00'],
					['2024/8/23 下午01:30', '2024-08-23 13:30:00'],
				],
			],
			// not as another day either: a 23rd month
			['tr', refused(['23/8/2024 2:30 ÖS', '23/8/2024 ÖS 2:30'])],
		]) {
			expect(readAll(locale, rows)).toEqual(inBothModes(rows));
		}
	});

	// (the first of January is the same day in both orders)
	test('one with the same number twice is read, and with another one it is not', () => {
		for (const [locale, rows] of [
			[
				'es',
				[
					['01/01/2024 09:05 p. m.', '2024-01-01 21:05:00'],
					['1/01/2024, 9:05 p. m.', '2024-01-01 21:05:00'], // (as Intl writes it in Colombia)
					['1/1/24 12:30 a. m.', '2024-01-01 00:30:00'],
					['12/12/24, 2:05 p. m.', '2024-12-12 14:05:00'],
					['2:05 p. m. 5/5/2024', '2024-05-05 14:05:00'],
					...refused(['01/02/2024 09:05 p. m.', '1/10/2024, 9:05 p. m.', '1/11/24 12:30 a. m.', '11/1/24 12:30 a. m.', '2:05 p. m. 5/6/2024']),
				],
			],
			[
				'tr',
				[
					['05/05/2024 2:30 ÖS', '2024-05-05 14:30:00'],
					['5/5/24 2:30 ÖS', '2024-05-05 14:30:00'],
					['ÖS 2:30 05/05/2024', '2024-05-05 14:30:00'],
					['05/05/2024 ÖS 2:30', '2024-05-05 14:30:00'],
					...refused(['05/06/2024 2:30 ÖS', '5/6/24 2:30 ÖS', 'ÖS 2:30 05/06/2024', '05/06/2024 ÖS 2:30']),
				],
			],
		]) {
			expect(readAll(locale, rows)).toEqual(inBothModes(rows));
		}
	});

	// Nobody writes "5/1/24 AM 12:30" in English: with two digits of the year, it is a text of another language, for 5 January
	test('a year of two digits and a part of the day in front of the time, in every language', () => {
		const wrong = [];
		const rows = [
			...refused(['05/01/24 AM 12:30', '5/1/24 AM 12:30', '05/04/24 a.m. 8:30', '5/1/24, PM 2:30', '5/1/24 p. m. 2:30', '05.01.24 AM 12:30']),
			['5/1/24 12:30 AM', '2024-05-01 00:30:00'],
			['05/04/24 8:30 AM', '2024-05-04 08:30:00'],
			['05/01/2024 AM 12:30', '2024-05-01 00:30:00'],
			['05.01.2024 AM 12:30', '2024-01-05 00:30:00'],
		];
		for (const language of LANGUAGES) {
			kk_date.config({ locale: language });
			rows.forEach(([text, expected], i) => {
				const result = read(text, i % 2 === 0);
				// (in Korean, two digits in front of a period are the year: see short-dates-of-intl.test.js)
				if (result !== (language === 'ko' && text === '05.01.24 AM 12:30' ? '2005-01-24 00:30:00' : expected)) {
					wrong.push(`${language} ${text}: ${result}`);
				}
			});
		}
		expect(wrong).toEqual([]);
		expect(LANGUAGES.length).toBeGreaterThan(200);
		const own = refused(['5/1/24 ÖS 2:30', '8/23/24 ÖS 2:30', '5/5/24 ÖS 2:30']);
		expect(readAll('tr', own)).toEqual(inBothModes(own));
	});

	test('with AM and PM, slashes are month first', () => {
		const rows = ['2:05 PM', '2:05PM', '2:05 pm', '2:05 p.m.', '2:05 P.M.', 'PM 2:05', '14:05'].map((time) => [
			`2/12/2024 ${time}`,
			'2024-02-12 14:05:00',
		]);
		for (const locale of ['en', 'de', 'tr']) {
			expect(readAll(locale, rows)).toEqual(inBothModes(rows));
		}
		expect(read('PM 2:05 2/12/2024')).toBe('2024-02-12 14:05:00');
	});

	test('what Intl prints with dateStyle short is that day, or invalid', () => {
		const REGIONS = ['es-AR', 'es-CO', 'es-PE', 'es-VE', 'ca-AD', 'ar-EG', 'ar-AE', 'ar-MA', 'zh-TW', 'zh-HK', 'el-CY', 'tr-CY', 'fa-AF'];
		// (Embu has "UT" for PM, see parts-of-the-day.test.js)
		const languages = Intl.DateTimeFormat.supportedLocalesOf([...LANGUAGES, ...REGIONS]).filter((language) => language !== 'ebu');
		const wrong = [];
		let [count, right] = [0, 0];
		for (const language of languages) {
			const format = new Intl.DateTimeFormat(language, {
				dateStyle: 'short',
				timeStyle: 'short',
				hour12: true,
				calendar: 'gregory',
				numberingSystem: 'latn',
				timeZone: 'UTC',
			});
			for (const [month, day] of [
				[11, 2],
				[1, 12],
				[7, 23],
			]) {
				for (const hour of [2, 12, 14]) {
					const date = Date.UTC(2024, month, day, hour, 5);
					const text = format.format(date);
					const period = format.formatToParts(date).find(({ type }) => type === 'dayPeriod')?.value;
					if (!text.includes('/') || period === undefined || /^[ap]\.?m\.?$/i.test(period)) {
						continue;
					}
					for (const locale of [language, 'en']) {
						kk_date.config({ locale });
						const result = read(text, hour === 14);
						count++;
						right += result === INVALID ? 0 : 1;
						if (result !== INVALID && result !== new Date(date).toISOString().slice(0, 19).replace('T', ' ')) {
							wrong.push(`${locale} ${language} ${text}: ${result}`);
						}
					}
				}
			}
		}
		// (N'Ko has the year in front and then the day, "2024 / 02 / 12" for 2 December, where the year means the month everywhere else)
		expect(wrong.filter((text) => !/^(?:nqo|en) nqo /.test(text))).toEqual([]);
		expect(count).toBeGreaterThan(300);
		expect(right).toBeGreaterThan(10);
	});
});
