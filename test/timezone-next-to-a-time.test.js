const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');

// A timezone next to a time counts, wherever the two stand and whatever else is in the text. Some of them are names as well, "Est" of August in Cornish
// and "ut" of Tuesday in Slovak: "14:30 EST, 23 Ağustos 2024 (Cuma)" was half past two in the timezone of the reader. A text is the instant it names, or
// no date. (In UTC, nobody could see that UTC was left out.)

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';
const HOUR = 3600000;
const DAY = Date.UTC(2024, 7, 23);

beforeEach(() => kk_date.config({ timezone: 'Asia/Kathmandu', locale: 'en' }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' }));

const read = (text, options) => {
	try {
		return new kk_date(text, options).getTime();
	} catch (error) {
		return error.message;
	}
};

// Hours ahead of UTC
const TIMEZONES = {
	...{ UTC: 0, GMT: 0, UT: 0, Z: 0, EST: -5, EDT: -4, CST: -6, CDT: -5, MST: -7, MDT: -6, PST: -8, PDT: -7 },
	...{ '+03:00': 3, '+0530': 5.5, 'GMT+2': 2, 'UTC-3': -3, 'GMT+05:30': 5.5, utc: 0, ut: 0, est: -5, Est: -5, pdt: -7 },
};
const DATES = [
	...['23 Ağustos 2024', '23 Ağu 2024', 'Ağustos 23, 2024', '2024-Ağu-23', 'Cuma, 23 Ağustos 2024', '23 Ağustos 2024 Cuma'],
	...['23 August 2024', 'Aug 23, 2024', 'Friday, 23 August 2024', 'Fri, 23 Aug 2024', '23 août 2024', '23 de agosto de 2024', '23. srpna 2024'],
	...['23 августа 2024', '2024年8月23日', '2024-08-23', '23.08.2024', '23.08.2024 Cuma', '2024-08-23 Fri', '8/23/2024', '20240823'],
];
const TIMES = [
	['14:30', 14.5],
	['2:30 PM', 14.5],
	['9:05 am', 9 + 5 / 60],
	['14:30:15', 14.5 + 15 / 3600],
];
const REMARKS = ['', ' (Cuma)', ' (Friday)', ' (note)'];
const PLACES = {
	'time, date': (time, zone, date, remark) => `${time} ${zone}, ${date}${remark}`,
	'time date': (time, zone, date, remark) => `${time} ${zone} ${date}${remark}`,
	'time and timezone in one word': (time, zone, date, remark) => `${time}${zone}, ${date}${remark}`,
	'date time': (time, zone, date, remark) => `${date} ${time} ${zone}${remark}`,
	'date, time': (time, zone, date, remark) => `${date}, ${time} ${zone}${remark}`,
	'date (remark) time': (time, zone, date, remark) => `${date}${remark} ${time} ${zone}`,
	'(remark) date time': (time, zone, date, remark) => `${remark} ${date} ${time} ${zone}`,
	'time (remark) date': (time, zone, date, remark) => `${time} ${zone}${remark} ${date}`,
	'date timezone time': (time, zone, date, remark) => `${date} ${zone} ${time}${remark}`,
	// (in small letters, "est" is an estimate there, and "ut" a Tuesday)
	'date time (timezone)': (time, zone, date, remark) => (/^(?:ut|[Ee]st)$/.test(zone) ? null : `${date} ${time} (${zone})${remark}`),
};

describe('a timezone next to a time is never left out', () => {
	test.each(Object.entries(PLACES))('%s', (_, textOf) => {
		const wrong = [];
		let [count, right] = [0, 0];
		for (const [i, locale] of ['en', 'tr'].entries()) {
			kk_date.config({ locale });
			Object.entries(TIMEZONES).forEach(([zone, hours], j) => {
				DATES.forEach((date, k) => {
					REMARKS.forEach((remark, l) => {
						// (every second one, with one of the times: the others in the other language and with another date)
						if ((i + j + k + l) % 2 === 1) {
							return;
						}
						const [time, hour] = TIMES[(i + j + k + l + (k >> 1)) % TIMES.length];
						const text = textOf(time, zone, date, remark);
						if (text === null) {
							return;
						}
						const instant = Math.round(DAY + (hour - hours) * HOUR);
						count++;
						for (const strict of [false, true]) {
							const result = read(text, { strict });
							right += result === instant ? 0.5 : 0;
							if (result !== instant && result !== INVALID) {
								wrong.push(`${locale} "${text}": ${new Date(result).toISOString()}`);
							}
						}
					});
				});
			});
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(18 * DATES.length * REMARKS.length);
		// (a word directly behind the time is only read in some notations)
		expect(right).toBeGreaterThan(count / 12);
	});
});

test.each([
	['14:30 EST, 23 Ağustos 2024 (Cuma)', 19.5],
	['2:30 PM EST, Friday, August 23, 2024 (note)', 19.5],
	['14:30 EST Friday, 23 August 2024 (note)', 19.5],
	['23 August 2024 UT 14:30', 14.5],
	['23 August 2024 ut 14:30:00', 14.5],
	['2:30 PM EST, August 23, 2024', 19.5],
])('"%s"', (text, hour) => {
	expect([read(text), read(text, { strict: true })]).toEqual([DAY + hour * HOUR, DAY + hour * HOUR]);
});

// (20 August 2024 was a Tuesday)
test('in Slovak, "ut" is Tuesday, and "UT" behind a time is Universal Time', () => {
	kk_date.config({ locale: 'sk' });
	const tuesday = DAY - 72 * HOUR;
	for (const [text, hour] of [
		['20. august 2024 ut 14:30', 14.5 - 5.75],
		['20.08.2024 14:30 UT', 14.5],
		['20.08.2024 2:30 PM UT', 14.5],
		['20.08.2024 2:30 PM (UT)', 14.5],
	]) {
		expect([text, read(text)]).toEqual([text, tuesday + hour * HOUR]);
	}
});

// Intl has written these since CLDR 49 (ICU 79, Node.js 28), for texts of which it had "GMT-5", "GMT+3" and "UTC" before. Other versions of it read them, too
describe('the timezones of newer versions of Intl', () => {
	// (five of the short names are English as well)
	const SHORT_MONTHS = ['jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'];
	const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

	test('an offset in front of GMT, as in Portuguese', () => {
		const weekday = new Intl.DateTimeFormat('pt', { weekday: 'long', timeZone: 'UTC' });
		const wrong = [];
		let count = 0;
		for (let minutes = -14 * 60; minutes <= 14 * 60; minutes += 15) {
			const [hours, rest] = [Math.trunc(Math.abs(minutes) / 60), Math.abs(minutes) % 60];
			const two = (value) => String(value).padStart(2, '0');
			const short = `${hours}${rest === 0 ? '' : `:${two(rest)}`}`;
			for (const sign of minutes === 0 ? ['+', '-'] : minutes < 0 ? ['-', '\u2212'] : ['+']) {
				for (const offset of [`${sign}${short}`, `${sign}${two(hours)}:${two(rest)}`]) {
					const day = 1 + (count % 28);
					const month = count % 12;
					const inWords = [
						`${weekday.format(Date.UTC(2024, month, day))}, ${day} de ${MONTHS[month]} de 2024 às 21:05:09 ${offset} GMT`,
						`${day} de ${SHORT_MONTHS[month]} de 2024, 21:05:09 ${offset} GMT`,
						`${day} ${MONTHS[month]} 2024 21:05:09 ${offset} GMT`,
					];
					const inNumbers = [
						`2024-${two(month + 1)}-${two(day)} 21:05:09 ${offset} GMT`,
						`${two(day)}.${two(month + 1)}.2024, 9:05:09 PM ${offset} GMT`,
					];
					const expected = Date.UTC(2024, month, day, 21, 5, 9) - minutes * 60000;
					for (const locale of ['en', 'pt']) {
						kk_date.config({ locale });
						for (const strict of [false, true]) {
							wrong.push(...inWords.filter((text) => read(text, { strict }) !== expected));
							// (nothing says there that it is Portuguese: the two can be two timezones, see contradictions.test.js)
							wrong.push(...inNumbers.filter((text) => read(text, { strict }) !== (locale === 'pt' || minutes === 0 ? expected : INVALID)));
							count++;
						}
					}
				}
			}
		}
		expect(wrong.slice(0, 20)).toEqual([]);
		expect(count).toBeGreaterThan(900);
	});

	test.each([
		...['23 de agosto de 2024 às 10:30 +15 GMT', '23 de agosto de 2024 às 10:30 -14:30 GMT', '23 de agosto de 2024 às 10:30 +5:75 GMT'],
		...['23 de agosto de 2024 às 10:30 -5 GMT+3', '23 de agosto de 2024 às 10:30 GMT -5 GMT', '23 de agosto de 2024 às 10:30 +03:00 -5 GMT'],
		...[
			'23 de agosto de 2024 às 10:30 +0300 GMT',
			'2024-08-23 10:30 +3 CEST',
			'2024-08-23 -5 GMT',
			'10:30 23 de agosto -5',
			'30 de fevereiro de 2024 às 10:30 x GMT',
		],
	])('not %s', (text) => {
		for (const locale of ['en', 'pt']) {
			kk_date.config({ locale });
			expect(read(text)).toBe(INVALID);
		}
	});

	test('a text in the cache is read anew in another language', () => {
		const text = '2024-08-23 10:30 -3 GMT';
		try {
			kk_date.caching({ status: true });
			for (const [locale, expected] of [
				...Array(2).fill([
					['en', INVALID],
					['pt', DAY + 13.5 * HOUR],
					['pt-BR', DAY + 13.5 * HOUR],
					['tr', INVALID],
				]),
			].flat()) {
				kk_date.config({ locale });
				expect([locale, read(text), read(text)]).toEqual([locale, expected, expected]);
			}
		} finally {
			kk_date.caching({ status: false });
		}
	});

	// "Türkiye Saati ile". Since 7 September 2016, it is three hours ahead of UTC all year, before it was so only in summer
	test('TSİ, the time of Turkey', () => {
		const SINCE = moment.tz('2016-09-07 00:00', 'Europe/Istanbul');
		const wrong = [];
		let count = 0;
		for (let i = -40; i < 200; i++) {
			const date = SINCE.clone()
				.add(i * 17, 'days')
				.add(i * 97, 'minutes');
			const expected = i < 0 ? INVALID : date.valueOf();
			for (const locale of ['tr', 'en']) {
				kk_date.config({ locale });
				for (const text of [
					`${date.clone().locale('tr').format('D MMMM YYYY dddd HH:mm')} TSİ`,
					`${date.clone().locale('tr').format('D MMM YYYY HH:mm')} TSİ`,
					`${date.format('YYYY-MM-DD HH:mm')} TSİ`,
					`${date.format('DD.MM.YYYY, HH:mm')} TSI\u0307`,
				]) {
					count++;
					if (read(text, { strict: count % 2 === 0 }) !== expected) {
						wrong.push(`${text}: ${read(text)}, not ${expected}`);
					}
				}
			}
		}
		expect(wrong.slice(0, 10)).toEqual([]);
		expect(count).toBe(1920);
		// (small letters are a word, a date without a time has no timezone, and a text of more than 128 characters no words of a language)
		for (const text of [
			...['23 Ağustos 2024 10:30 tsi', '23 Ağustos 2024 TSİ', '23 Ağustos 2024 10:30 TSİ TSİ GMT', '23 Ağustos 2024 10:30 +02:00 TSİ'],
			'05/08/2024 10:30 TSİ',
		]) {
			expect([text, read(text)]).toEqual([text, INVALID]);
		}
		expect([read('23.08.2024 10:30 (x) TSİ'), read(`23.08.2024 10:30 (${'x'.repeat(110)}) TSİ`)]).toEqual([DAY + 7.5 * HOUR, INVALID]);
	});

	// (it was only read at the end of a text)
	test('TSİ is read wherever GMT+3 is, and as the same', () => {
		const PLACES = [
			...['23 Ağustos 2024 10:30 @ Cuma', '23 Ağustos 2024 10:30 (@)', '23 Ağustos 2024, @ 10:30', '23.08.2024 @ 10:30', '23.08.2024 10:30 (@)'],
			...['23.08.2024 10:30 @ Cuma', '2024-08-23 10:30 @, Cuma', '23.08.2024 saat 10.30 @', '2024-08-23T10:30:00 @', '2024-08-23 10:30 @ (Cuma)'],
			...['10:30 @ 23 Ağustos 2024', 'Cuma, 23 Ağustos 2024 10:30 @', '20240823 10:30 @', '23 Ağu 2024 Cuma 10:30 @', '23.08.2024 10:30 @ (not)'],
		];
		for (const timezone of ['UTC', 'Europe/Istanbul', 'America/New_York']) {
			for (const locale of ['tr', 'en']) {
				kk_date.config({ timezone, locale });
				// (in English, "Cuma" behind a date is no weekday)
				const texts = PLACES.filter((place) => locale === 'tr' || !/@,? Cuma/.test(place));
				expect(texts.length).toBeGreaterThan(11);
				const answers = (zone, options) => texts.map((place) => [place, read(place.replace('@', zone), options)]);
				const expected = texts.map((place) => [place, DAY + 7.5 * HOUR]);
				for (const options of [{}, { strict: true }]) {
					expect(answers('TSİ', options)).toEqual(expected);
					expect(answers('GMT+3', options)).toEqual(expected);
				}
			}
		}
		kk_date.config({ timezone: 'UTC', locale: 'tr' });
		// on another day, or a day that does not exist, and when the clocks of Turkey went back in winter
		for (const text of [
			'30 Şubat 2024 10:30 TSİ Cuma',
			'23.08.2010 10:30 (TSİ)',
			'23.08.2010 TSİ 10:30',
			'10:30 TSİ',
			'TSİ 10:30, 23 Ağustos 2024',
			'23.08.2024 TSİ',
		]) {
			expect([text, read(text)]).toEqual([text, INVALID]);
		}
		expect([read('22 Ağustos 2024 10:30 TSİ Cuma'), read('22 Ağustos 2024 10:30 TSİ Cuma', { strict: true })]).toEqual([DAY - 16.5 * HOUR, INVALID]);
		// a word that has these letters in it is another word
		expect([read('23.08.2024 10:30 TSİX'), read('23.08.2024 10:30 XTSİ'), read('23.08.2024 10:30 TSİ2')]).toEqual(Array(3).fill(INVALID));
	});

	describe('the name of UTC in the language of the text', () => {
		// (the names of CLDR 49)
		const NAMES = { fr: 'TU', ar: 'التوقيت العالمي', bn: 'ইউটিসি', ml: 'യു.ടി.സി.' };
		/** What a kk-date of its own makes of texts in an engine whose Intl has these names, by the global language */
		const readIn = (names, locale, texts, options) => {
			const { formatToParts } = Intl.DateTimeFormat.prototype;
			Intl.DateTimeFormat.prototype.formatToParts = function (date) {
				const used = this.resolvedOptions();
				const name = used.timeZone === 'UTC' ? names[used.locale.split('-')[0]] : undefined;
				return formatToParts.call(this, date).map((part) => (part.type === 'timeZoneName' && name ? { ...part, value: name } : part));
			};
			try {
				let own;
				jest.isolateModules(() => {
					own = require('../index');
				});
				own.config({ timezone: 'Asia/Kathmandu', locale });
				return texts.map((text) => {
					try {
						return new own(text, options).toISOString();
					} catch (error) {
						return error.message;
					}
				});
			} finally {
				Intl.DateTimeFormat.prototype.formatToParts = formatToParts;
			}
		};

		test.each(['en', 'tr', 'fr', 'ar'])('as Intl writes it, when the global language is %s', (locale) => {
			const texts = [
				...['vendredi 23 août 2024 à 10:30:15 TU', '23 août 2024, 10:30:15 TU', '23 août 2024 à 10:30:15 TU'],
				...['23 أغسطس 2024 في 10:30:15 ص التوقيت العالمي', '٢٣ أغسطس ٢٠٢٤ في ١٠:٣٠:١٥ ص التوقيت العالمي'],
				...['২৩ আগস্ট, ২০২৪ এ ১০:৩০:১৫ AM ইউটিসি', '2024 ഓഗ 23, യു.ടി.സി. 10:30:15 AM'],
			];
			for (const strict of [false, true]) {
				expect(readIn(NAMES, locale, texts, { strict })).toEqual(Array(7).fill('2024-08-23T10:30:15.000Z'));
			}
		});

		test('next to a date in numbers, or an English one, only in the global language', () => {
			const texts = ['2024-08-23 10:30 TU', '23.08.2024 10:30:00 TU', '23 August 2024 10:30 TU'];
			expect(readIn(NAMES, 'fr', texts)).toEqual(Array(3).fill('2024-08-23T10:30:00.000Z'));
			expect(readIn(NAMES, 'en', texts)).toEqual(Array(3).fill(INVALID));
			expect(readIn({ fr: 'UTC' }, 'fr', texts)).toEqual(Array(3).fill(INVALID));
		});

		test('not without a time, in other letters, or with another timezone', () => {
			const texts = ['23 août 2024 TU', '23 août 2024 10:30 tu', '23 août 2024 10:30 TU GMT+3', '23 août 2024 10:30 +02:00 TU', 'août 2024 TU'];
			expect(readIn(NAMES, 'fr', texts)).toEqual(Array(5).fill(INVALID));
		});

		test('as this engine writes it, in every common language', () => {
			const { common_languages } = require('../constants');
			const wrong = [];
			let count = 0;
			for (const language of Intl.DateTimeFormat.supportedLocalesOf(common_languages)) {
				const name = new Intl.DateTimeFormat(language, { timeZone: 'UTC', timeZoneName: 'short' })
					.formatToParts(DAY)
					.find((part) => part.type === 'timeZoneName').value;
				kk_date.config({ locale: language });
				for (const text of [`2024-08-23 10:30 ${name}`, `23.08.2024 10:30:00 ${name}`]) {
					count++;
					if (read(text) !== DAY + 10.5 * HOUR) {
						wrong.push(`${language} ${text}: ${read(text)}`);
					}
				}
			}
			expect(wrong).toEqual([]);
			expect(count).toBeGreaterThan(140);
		});
	});
});
