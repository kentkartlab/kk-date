const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { pinToOrdinaryDay } = require('./helpers/ordinary-day');
const { runInZone } = require('./helpers/run-in-zone');
const { iso6391_languages, other_languages } = require('../constants');

// Digits, marks and signs that are not those of ASCII, and the parts of the day in front of a time. What the texts mean is known from how
// they were made: from a date, with the digits and names Intl has.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en' });
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const read = (text, options) => {
	try {
		return new kk_date(text, options).format('YYYY-MM-DD HH:mm');
	} catch (error) {
		return error.message;
	}
};
const readAll = (rows, options) => rows.map(([text]) => [text, read(text, options)]);

describe('digits of another script', () => {
	// Every numbering system of Intl with ten digits: Arabic, Hindi, Bengali, Thai, Adlam ...
	const SYSTEMS = Intl.supportedValuesOf('numberingSystem').filter((system) => {
		const digits = new Intl.NumberFormat('en', { numberingSystem: system, useGrouping: false }).format(9876543210);
		return system !== 'latn' && /^\p{Nd}{10}$/u.test(digits);
	});
	const inDigits = (system) => (value) =>
		new Intl.NumberFormat('en', { numberingSystem: system, useGrouping: false, minimumIntegerDigits: value < 10 ? 2 : 1 }).format(value);

	// "٢٣ August 2024" was 1 August, and "٢٠٢٤ August 23" in the current year
	test('one number in them next to an English month is read, or the text is invalid', () => {
		const wrong = [];
		let right = 0;
		for (const system of SYSTEMS) {
			const n = inDigits(system);
			const texts = {
				[`${n(23)} August 2024`]: '2024-08-23 00:00',
				[`Friday, ${n(23)} August 2024`]: '2024-08-23 00:00',
				[`${n(23)}-Aug-2024`]: '2024-08-23 00:00',
				[`${n(2024)} August 23`]: '2024-08-23 00:00',
				[`23 August ${n(2024)}`]: '2024-08-23 00:00',
				[`23 Aug${n(2024)}`]: '2024-08-23 00:00',
				[`August ${n(23)}, 2024`]: '2024-08-23 00:00',
				[`${n(10)}:${n(30)} 23 August 2024`]: '2024-08-23 10:30',
				[`${n(10)}:${n(30)} 23.08.2024`]: '2024-08-23 10:30',
				[`2024-08-23 ${n(10)}:${n(30)}`]: '2024-08-23 10:30',
				[`2024-08-23 10:30 (UTC+${n(3)})`]: '2024-08-23 07:30',
			};
			for (const [text, expected] of Object.entries(texts)) {
				for (const strict of [false, true]) {
					const result = read(text, { strict });
					right += result === expected ? 1 : 0;
					if (result !== expected && result !== INVALID) {
						wrong.push(`${system} ${text}: ${result}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(SYSTEMS.length).toBeGreaterThan(60);
		expect(right).toBeGreaterThan(SYSTEMS.length * 8);
	});

	// "2024年8月23日 10：30 GMT+8" was midnight: the date was read, and the time behind it forgotten. (A Chinese or Japanese keyboard writes such a colon)
	test('a time in them that has a timezone behind it is not lost, in any language', () => {
		const at = Date.UTC(2024, 7, 23, 14, 30, 45);
		const instant = (text, options) => {
			try {
				return new kk_date(text, options).toISOString();
			} catch (error) {
				return error.message;
			}
		};
		const right = new Date(at).toISOString();
		const wrong = [];
		let count = 0;
		for (const language of Object.keys(iso6391_languages).filter((name) => Intl.DateTimeFormat.supportedLocalesOf([name]).length > 0)) {
			kk_date.config({ timezone: 'Asia/Tokyo', locale: language });
			const texts = new Set();
			for (const numberingSystem of ['latn', 'fullwide']) {
				for (const dateStyle of ['full', 'long', 'medium']) {
					const text = new Date(at).toLocaleString(language, { dateStyle, timeStyle: 'long', timeZone: 'UTC', calendar: 'gregory', numberingSystem });
					texts.add(text).add(text.replaceAll(':', '：'));
				}
				const date = new Date(at).toLocaleDateString(language, { dateStyle: 'long', timeZone: 'UTC', calendar: 'gregory', numberingSystem });
				for (const time of ['14:30:45 UTC', '22：30：45 GMT+8', '１４：３０：４５ UTC', '１６:３０:４５ +02:00', '14：30：45 (UTC)']) {
					texts.add(`${date} ${time}`);
				}
			}
			for (const text of texts) {
				for (const strict of [false, true]) {
					const result = instant(text, { strict });
					count += result === right ? 1 : 0;
					if (result !== right && result !== INVALID) {
						wrong.push(`${language} ${text}: ${result}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(2000);
		kk_date.config({ timezone: 'Asia/Tokyo', locale: 'en' });
		for (const [text, expected] of [
			['2024年8月23日 10：30 GMT+8', '2024-08-23T02:30:00.000Z'],
			['August 23rd, 2024 １０：３０ UTC', '2024-08-23T10:30:00.000Z'],
			['２０２４年８月２３日 １４:３０:４５ UTC', right],
			['2024年8月23日 10：30', '2024-08-23T01:30:00.000Z'],
		]) {
			expect([text, instant(text)]).toEqual([text, expected]);
		}
	});

	test('all numbers in them, as Intl writes a date with them', () => {
		const notRead = [];
		for (const system of SYSTEMS) {
			const format = new Intl.DateTimeFormat('en', { dateStyle: 'full', timeStyle: 'short', timeZone: 'UTC', numberingSystem: system });
			const text = format.format(Date.UTC(2024, 7, 23, 15, 4));
			if (read(text) !== '2024-08-23 15:04') {
				notRead.push(`${system} ${text}: ${read(text)}`);
			}
		}
		expect(notRead).toEqual([]);
	});

	test('a sign that is no digit of a number is still a word: "CO₂ 23.08.2024"', () => {
		expect(readAll([['CO₂ 23.08.2024'], ['5 m² 23.08.2024']])).toEqual([
			['CO₂ 23.08.2024', '2024-08-23 00:00'],
			['5 m² 23.08.2024', INVALID],
		]);
	});
});

describe('the part of the day in front of the time', () => {
	pinToOrdinaryDay(); // (a time alone is one of today, which must not end in the middle of a test)
	const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
	const isSupported = (language) => Intl.DateTimeFormat.supportedLocalesOf([language]).length > 0;
	const COMMON = Object.keys(iso6391_languages).filter(isSupported);
	const OTHERS = other_languages.filter(isSupported);
	const partsOf = (language, hour) => {
		const format = new Intl.DateTimeFormat(language, { hour: 'numeric', hour12: true, timeZone: 'UTC', numberingSystem: 'latn' });
		const parts = format.formatToParts(Date.UTC(2024, 7, 23, hour));
		return ['dayPeriod', 'hour'].map((type) => parts.find((part) => part.type === type)?.value);
	};

	// What a page in Korea or Taiwan shows and sends back
	test('between a date and the time, as toLocaleString() writes it, and alone', () => {
		const today = new Date(new Date().toISOString().slice(0, 10)).getTime();
		for (const locale of ['ko', 'zh-TW', 'zh-HK']) {
			const texts = new Set();
			for (let i = 0; i < 400; i++) {
				const ms = Date.UTC(1999, 0, 1) + i * 30_000_007_000;
				const text = new Date(ms).toLocaleString(locale, { timeZone: 'UTC', hour12: true });
				texts.add(text);
				if (/^\d{4}/.test(text)) {
					expect([text, new kk_date(text).toISOString()]).toEqual([text, new Date(ms).toISOString()]);
				}
				const time = new Date(ms).toLocaleTimeString(locale, { timeZone: 'UTC', hour12: true });
				expect([time, new kk_date(time).getTime()]).toEqual([time, today + (ms % 86400000)]);
			}
			expect(texts.size).toBe(400);
		}
		for (const [text, expected] of [
			['2024. 8. 23. 오후 2:30:05', '2024-08-23 14:30'],
			['2024/8/23 下午2:30:05', '2024-08-23 14:30'],
			['2024-08-23 PM 2:30', '2024-08-23 14:30'],
			['2024-08-23, AM 12:15', '2024-08-23 00:15'],
			['23.08.2024 PM 2:30:15.5', '2024-08-23 14:30'],
			['8/23/2024 PM 2:30', '2024-08-23 14:30'],
			// 14 is no hour of an afternoon, and there is another word or a number too much
			['2024. 8. 23. 오후 14:30', INVALID],
			['2024. 8. 23. 오후 0:30', INVALID],
			['2024-08-23 foo 2:30', INVALID],
			['2024-08-23 PM 2:30 PM', INVALID],
			['2024 PM 2:30', INVALID],
			['foo 2:30', INVALID],
			['PM 14:30', INVALID],
			// (23 August 2024 in Korean, 24 August 2023 in German; and what an Amharic page shows is 5 August)
			['24. 8. 23. 오후 2:30', INVALID],
			['5/8/2024 ከሰዓት 2:30:05', INVALID],
		]) {
			expect([text, read(text)]).toEqual([text, expected]);
		}
	});

	test('"PM 2:30" is 14:30, in English and in the languages that write it like that', () => {
		const rows = [
			['PM 2:30 23 August 2024', '2024-08-23 14:30'],
			['AM 2:30 23 August 2024', '2024-08-23 02:30'],
			['AM 12:30 23 August 2024', '2024-08-23 00:30'],
			['PM 12:30 23 August 2024', '2024-08-23 12:30'],
			['pm 02:30:15 August 23, 2024', '2024-08-23 14:30'],
			['p.m. 2:30 23.08.2024', '2024-08-23 14:30'],
			['p. m. 2:30 23.08.2024', '2024-08-23 14:30'],
			['Fri PM 2:30 23 August 2024', '2024-08-23 14:30'],
			['오후 2:30 2024-08-23', '2024-08-23 14:30'],
			['오늘 오후 2:30 2024-08-23', '2024-08-23 14:30'],
			['下午 2:30 2024/8/23', '2024-08-23 14:30'],
			['午前 12:30 2024-08-23', '2024-08-23 00:30'],
			['ÖS 2:30 23.08.2024', '2024-08-23 14:30'],
			['ɣetrɔ ga 2:30:00 8/23/2024', '2024-08-23 14:30'], // what Intl prints by default in Ewe
			['odp. 2:30 23.08.2024', '2024-08-23 14:30'], // Czech
			['PM 0:30 23.08.2024', INVALID],
			// behind the time as well: the same twice, or a contradiction
			['PM 2:30 PM 23.08.2024', '2024-08-23 14:30'],
			['AM 12:15 a.m. 23.08.2024', '2024-08-23 00:15'],
			['오후 2:30 PM 2024-08-23', '2024-08-23 14:30'],
			['AM 12:15 PM 23.08.2024', INVALID],
			['PM 2:30 AM 2024-08-23', INVALID],
			['PM 2:30:15.5 AM 2024-08-23', INVALID],
			['PM 2:30 2024-08-23 (10:30 AM)', '2024-08-23 14:30'], // (a comment says nothing)
			['AM 2:30 PM 23 August 2024', INVALID],
			['오전 2:30 PM 2024-08-23', INVALID],
			['PM 12:15 am 8/23/2024', INVALID],
			// a label, a word with the letters in it, and an hour that is none of twelve
			['AM/PM 2:30 23.08.2024', '2024-08-23 02:30'],
			['Spam 2:30 23.08.2024', '2024-08-23 02:30'],
			['I am late: 12:30 23.08.2024', '2024-08-23 12:30'],
			['I am 12:15 23.08.2024', '2024-08-23 12:15'], // (the word, and not the part of the day)
			['Fri am 12:15 23.08.2024', '2024-08-23 00:15'],
			['Fri, am 12:15 23.08.2024', '2024-08-23 00:15'],
			['am 12:15 23.08.2024', '2024-08-23 00:15'],
			['am 10:36 PM 16.08.1999', '1999-08-16 22:36'], // (a word again, as in German)
			['Ready AM 12:15 23.08.2024', '2024-08-23 00:15'],
			['PM 14:30 23.08.2024', '2024-08-23 14:30'],
			['오후 14:30 2024-08-23', '2024-08-23 14:30'],
			['AM 14:30 23.08.2024', INVALID],
			['오전 14:30 2024-08-23', INVALID],
			// everyday words that are a part of the day in a language that is not the global one ("Sa" in Vietnamese, "du" in Hungarian)
			['Sa 12:30 24.08.2024', '2024-08-24 12:30'],
			['du 2:30 23.08.2024', '2024-08-23 02:30'],
			['Termin 12:30 24.08.2024', '2024-08-24 12:30'],
			['Toplantı 2:30 23.08.2024', '2024-08-23 02:30'],
		];
		expect(readAll(rows)).toEqual(rows);
		expect(readAll(rows, { strict: true })).toEqual(rows);
		kk_date.config({ locale: 'hu' });
		expect([read('du. 2:30 23.08.2024'), read('de. 12:30 23.08.2024')]).toEqual(['2024-08-23 14:30', '2024-08-23 00:30']);
	});

	// "(PM)" and "(오후)" were not skipped, "(ÖS)" and "(μ.μ.)" were: 02:30 in the morning
	test('one between parentheses is not skipped in any language', () => {
		const read_ = [];
		let count = 0;
		for (const language of COMMON) {
			for (const isGlobal of [false, true]) {
				kk_date.config({ locale: isGlobal ? language : 'en' });
				for (const period of new Set([2, 14].map((hour) => partsOf(language, hour)[0]))) {
					// (a short word of ASCII can be anything in another language)
					if (period === undefined || (!isGlobal && /^[ -~]*$/.test(period) && !period.includes('.'))) {
						continue;
					}
					count++;
					for (const text of [`2024-08-23 2:30 (${period})`, `23.08.2024 2:30:15 ( ${period} )`, `2:30 (${period}) 23 August 2024`]) {
						if (read(text) !== INVALID) {
							read_.push(`${language} ${text}: ${read(text)}`);
						}
					}
				}
			}
		}
		expect(read_).toEqual([]);
		expect(count).toBeGreaterThan(150);
		kk_date.config({ locale: 'en' });
		// (every other remark still is, and with an offset the hour is one of 24)
		expect([read('2024-08-23 2:30 (öğle)'), read('2024-08-23 2:30 (not)'), read('2024-08-23 14:30 +03:00 (ÖS)')]).toEqual([
			'2024-08-23 02:30',
			'2024-08-23 02:30',
			'2024-08-23 11:30',
		]);
	});

	const wrongHours = (languages, isWanted, isGlobal) => {
		const wrong = [];
		let count = 0;
		for (const language of languages) {
			if (isGlobal) {
				kk_date.config({ locale: language });
			}
			const names = HOURS.map((hour) => partsOf(language, hour));
			names.forEach(([period, shown], hour) => {
				// (a name that is two hours: nobody can know)
				const isClear = names.every(([other, number], index) => index === hour || other !== period || number !== shown);
				// (and "दपेहरा/संजा" of Kangri looks like a label)
				if (period === undefined || !isClear || period.includes('/') || !isWanted(period)) {
					return;
				}
				count++;
				const text = `${period} ${shown}:30 2024-08-23`;
				const result = read(text);
				if (result !== `2024-08-23 ${String(hour).padStart(2, '0')}:30`) {
					wrong.push(`${language} "${text}": ${result}`);
				}
			});
		}
		return { wrong, count };
	};

	// Names in ASCII without a period can be anything in another language, see above
	test('in the common languages, and in all others when the name is not in ASCII', () => {
		const isOutsideAscii = (name) => /[^\0-\x7f]/.test(name.replace(/[\u00a0\u202f’]/g, ''));
		const isNamed = (name) => isOutsideAscii(name) || name.includes('.');
		const common = wrongHours(COMMON, isNamed, false);
		expect(common.wrong).toEqual([]);
		expect(common.count).toBeGreaterThan(24 * 25);
		// ("ip." is the morning in Inari Sami, and the afternoon in Finnish)
		const others = wrongHours(OTHERS, isOutsideAscii, false);
		expect(others.wrong).toEqual([]);
		expect(others.count).toBeGreaterThan(24 * 30);
	});

	test('in every language when it is the global one', () => {
		const { wrong, count } = wrongHours(COMMON, () => true, true);
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(24 * 70);
	});
});

describe('marks and signs', () => {
	// Marks of direction: Windows Explorer copies "‎23.‎08.‎2024 ‏‎10:30", Internet Explorer 11 had them around every part, Fluent around every value
	test('marks nobody sees do not matter', () => {
		const rows = [
			['\u200e2024-08-23', '2024-08-23 00:00'],
			['\u200e23.\u200e08.\u200e2024 \u200f\u200e10:30', '2024-08-23 10:30'],
			['\u206823 August 2024\u2069', '2024-08-23 00:00'],
			['\u202b٢٣ أغسطس ٢٠٢٤\u202c', '2024-08-23 00:00'],
			['Sep\u00adtember 5, 2024', '2024-09-05 00:00'],
			['2024-08-23T10:30\u200b', '2024-08-23 10:30'],
			['2024-08-23T10:30:00Z\u200b', '2024-08-23 10:30'],
		];
		expect(readAll(rows)).toEqual(rows);
		expect(readAll(rows, { strict: true })).toEqual(rows);
	});

	// "٠٣‏/٠١‏/٢٠٢٦" and "03‏/01‏/2026" are 3 January in Arabic; without the marks, the second one would be 1 March
	test('but no numeric date of Intl becomes another one without them', () => {
		const wrong = [];
		let marked = 0;
		for (const language of [...Object.keys(iso6391_languages), ...other_languages, 'ar-EG', 'ar-AE', 'ar-MA', 'he', 'ur', 'fa-AF']) {
			for (const numberingSystem of [undefined, 'latn']) {
				for (const options of [{}, { dateStyle: 'medium' }, { dateStyle: 'short', timeStyle: 'short' }]) {
					const format = new Intl.DateTimeFormat(language, { ...options, numberingSystem, calendar: 'gregory', timeZone: 'UTC' });
					const text = format.format(Date.UTC(2026, 0, 3, 9, 5));
					if (!/[\u061c\u200e\u200f]/.test(text)) {
						continue;
					}
					marked++;
					const result = read(text);
					if (result !== INVALID && !result.startsWith('2026-01-03')) {
						wrong.push(`${language} ${JSON.stringify(text)}: ${result}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(marked).toBeGreaterThan(5);
	});

	test('the signs of a keyboard for Chinese or Japanese, and what a word processor makes of quotation marks and hyphens', () => {
		const rows = [
			['２０２４/０８/２３', '2024-08-23 00:00'],
			['２０２４－０８－２３　１０：３０', '2024-08-23 10:30'],
			['２０２４年８月２３日（金）', '2024-08-23 00:00'],
			['2024年8月23日（金） 14:30', '2024-08-23 14:30'],
			['2024 年 8 月 23 日', '2024-08-23 00:00'],
			['2024 年 8 月 23 日 14:30', '2024-08-23 14:30'],
			['2024 년 8 월 23 일 오후 2:30', '2024-08-23 14:30'],
			['“2024-08-23”', '2024-08-23 00:00'],
			['2024-08-23…', '2024-08-23 00:00'],
			['2024\u201108\u201123', '2024-08-23 00:00'],
			['2024\u221208\u221223', '2024-08-23 00:00'],
			['2024-08-23T10:30:00\u221203:00', '2024-08-23 13:30'], // (the minus sign of mathematics, which ISO 8601 means)
			['23.08.2024 Г.', '2024-08-23 00:00'],
			// a range stays one
			['5\u221210 May 2024', INVALID],
			['5\u201310 May 2024', INVALID],
			['2024-08-23 09:00\u201317:30', INVALID],
		];
		expect(readAll(rows)).toEqual(rows);
	});

	test('what was read before these signs were known still is', () => {
		const rows = [
			['23 August％2024', '2024-08-23 00:00'],
			['23 August：2024', '2024-08-23 00:00'],
			['Fri％ 23 Aug 2024 10:30:45 GMT', '2024-08-23 10:30'],
		];
		expect(readAll(rows)).toEqual(rows);
	});
});

describe('two times and three numbers', () => {
	test('three numbers with spaces around their colons are no date', () => {
		for (const text of ['10 : 30 : 45', '10 :30 :45', '10\u00a0:\u00a030\u00a0:\u00a045', '8 : 23 : 24', '10 : 30']) {
			expect([text, read(text), read(text, { strict: true })]).toEqual([text, INVALID, INVALID]);
		}
		const rows = [
			['2024-08-23 : 10:30', '2024-08-23 10:30'],
			['Due : 23.08.2024', '2024-08-23 00:00'],
		];
		expect(readAll(rows)).toEqual(rows);
	});

	// "2024-08-23 09:00-17:30" was 02:30 on the next day: 17:30 looks like an offset
	test('a range of times is no time with an offset', () => {
		for (const text of [
			// (the usual way of events and shifts; no program writes an offset like that behind such a date)
			'23.08.2024 19:00-21:00',
			'23.08.2024 09:00-10:00',
			'23 Ağustos 2024 9:00-10:00',
			'Fri, 23 Aug 2024 09:00-04:00',
			'8/23/2024 09:00-10:00',
			'09:00-10:00 2024-08-23',
			// (opening hours: the end was an offset)
			'23.08.2024 9:00-12',
			'23.08.2024 14:00-08',
			'8/23/2024 9:00-5',
			'Fri, 23 Aug 2024 09:00-04',
			'23 Ağustos 2024 9:00-12',
			// behind a date of ISO 8601, when no timezone has this offset
			'2024-08-23 09:00-17:30',
			'2024-08-23 9:00-17',
			'2024-08-23 10:30-45',
			'2024-08-23 09:00-12:30',
			'23.08.2024 09:00-17:30',
			'23 August 2024 09:00-17:30',
			'23 Ağustos 2024 09:00-17:30',
			'8/23/2024 9:00-17:30',
			'09:00-17:30 2024-08-23',
			'2024-08-23 09:00\u201017:30',
		]) {
			expect([text, read(text)]).toEqual([text, INVALID]);
		}
		// the offsets there are, and texts of programs
		const rows = [
			['2024-08-23 09:00-10:00', '2024-08-23 19:00'], // (as ISO 8601 says)
			['2024-08-23 09:00-10', '2024-08-23 19:00'],
			['23.08.2024 09:00:00-10', '2024-08-23 19:00'], // (as PostgreSQL writes it in the style "German")
			['2024-08-23 09:00-12:00', '2024-08-23 21:00'], // "anywhere on earth"
			['23.08.2024 09:00 -10:00', '2024-08-23 19:00'],
			['23.08.2024 09:00:00-10:00', '2024-08-23 19:00'],
			['23.08.2024 09:00+03:00', '2024-08-23 06:00'],
			['Fri, 23 Aug 2024 09:00-0400', '2024-08-23 13:00'],
			['2024-08-23T09:00-17:30', '2024-08-24 02:30'],
			['1800-01-01 00:00:00-15:56', '1800-01-01 15:56'], // Manila
		];
		expect(readAll(rows)).toEqual(rows);
	});
});

// "- Friday, 23 August 2024 10:30", an entry of a list, was "Cannot read properties of null (reading '1')"
test('signs in front of a date and behind it give the same date or "Invalid Date", and no error of the engine', () => {
	const SIGNS = [
		'- ',
		'-',
		'+ ',
		'* ',
		'— ',
		'• ',
		'> ',
		'#',
		'(',
		'[',
		'] ',
		': ',
		', ',
		'. ',
		'/ ',
		'| ',
		'& ',
		'% ',
		'" ',
		"' ",
		'1) ',
		'a) ',
		'A ',
		'- - ',
		'() ',
		'- : ',
	];
	const DATE = Date.UTC(2024, 7, 23, 10, 30);
	const read = (text) => {
		try {
			return new kk_date(text, { timezone: 'UTC' }).getTime();
		} catch (error) {
			return error.message;
		}
	};
	const problems = [];
	let count = 0;
	let same = 0;
	for (const language of ['en', 'tr', 'de', 'fr', 'es', 'nl', 'sv', 'ru', 'el', 'hu', 'vi', 'ja', 'ar', 'cy']) {
		const print = (options) => new Intl.DateTimeFormat(language, { ...options, timeZone: 'UTC', calendar: 'gregory' }).format(DATE);
		const weekdays = ['long', 'short'].map((weekday) => print({ weekday }));
		const texts = [
			...['full', 'long', 'medium', 'short'].flatMap((dateStyle) => [print({ dateStyle }), print({ dateStyle, timeStyle: 'short' })]),
			...weekdays.flatMap((weekday) => [`${weekday}, 23 August 2024 10:30`, `${weekday}, August 23, 2024 10:30 AM`, `${weekday}, 2024-08-23 10:30`]),
		];
		for (const text of texts) {
			const alone = read(text);
			for (const sign of SIGNS) {
				for (const other of [`${sign}${text}`, `${text} ${sign.trim()}`]) {
					count++;
					const result = read(other);
					same += result === alone && result !== 'Invalid Date' ? 1 : 0;
					if (result !== 'Invalid Date' && (typeof result === 'string' || (typeof alone === 'number' && result !== alone))) {
						problems.push(`${other}: ${result}, alone ${alone}`);
					}
				}
			}
		}
	}
	expect(problems).toEqual([]);
	expect([count, same > count / 4]).toEqual([14 * 14 * SIGNS.length * 2, true]);
});

// They look like numbers, and were skipped like a word: "August ②, 2024" was 1 August
test('a sign that is no digit is no day behind the name of a month, and none of the numbers of a date', () => {
	const signs = ['②', '㉓', '½', '²³', '❷', 'Ⅷ', '㈡'];
	expect(signs.filter((sign) => /\p{Nd}/u.test(sign))).toEqual([]);
	const texts = signs.flatMap((sign) => [
		`August ${sign}, 2024`,
		`August ${sign} 2024`,
		`Friday, August ${sign}, 2024`,
		`2024 August ${sign}`,
		`23 August ${sign}`,
		`2024-08-${sign}`,
		`${sign}.08.2024`,
		`${sign}/08/2024`,
		`5${sign} August 2024`,
	]);
	for (const strict of [false, true]) {
		expect(texts.map((text) => [text, read(text, { strict })])).toEqual(texts.map((text) => [text, 'Invalid Date']));
	}
	expect(read('August 23, 2024')).toBe('2024-08-23 00:00');
});

// "㉓ August 2024" was 1 August, and "㉓ Aug 24" the 24th of this year
test('nor is it skipped in front of the name of a month', () => {
	const texts = ['②', '㉓', '½', '²³', '❷', 'Ⅷ', '㈡', '②③', '㊿'].flatMap((sign) => [
		`${sign} August 2024`,
		`${sign} May 2024`,
		`${sign}August 2024`,
		`${sign} Aug 24`,
		`${sign} Aug '24`,
		`${sign} August 23`,
		`${sign} August`,
		`${sign} Ağustos 2024`,
		`Friday, ${sign} August 2024`,
		`10:30 ${sign} August 2024`,
		`${sign} August 2024 10:30`,
	]);
	for (const strict of [false, true]) {
		expect(texts.map((text) => [text, read(text, { strict })])).toEqual(texts.map((text) => [text, 'Invalid Date']));
	}
	// next to a whole date, it is its number in a list, and a bullet never is a day
	for (const text of ['② 23 August 2024', '② 23.08.2024', '② 23.08.24', '② 2024-08-23', '• 23 August 2024']) {
		expect([text, read(text)]).toEqual([text, '2024-08-23 00:00']);
	}
	expect([read('• August 2024'), read('→ August 2024')]).toEqual(['2024-08-01 00:00', '2024-08-01 00:00']);
});

// Intl of Node.js 22.22 (ICU 78.2) writes "PM 2:30" in Korean, and today's writes "2:30 PM" in Tamil: "오후 2:30 2024-08-23" was half past two in the
// night there. What other programs have written does not change with the version of the engine
test('the names of the parts of the day in Korean and Tamil are known without Intl', () => {
	const { DateTimeFormat } = Intl;
	const EXPECTED = '2024-08-23 14:30';
	const texts = [
		'오후 2:30 2024-08-23',
		'2024-08-23 오후 2:30',
		'2024. 8. 23. 오후 2:30',
		'2024년 8월 23일 오후 2:30',
		'PM 2:30 2024-08-23',
		'பிற்பகல் 2:30 2024-08-23',
		'2024-08-23 பிற்பகல் 2:30',
	];
	const inTheMorning = ['오전 12:05 2024-08-23', '2024년 8월 23일 오전 12:05', 'முற்பகல் 12:05 2024-08-23'];
	let replaced = 0;
	Intl.DateTimeFormat = new Proxy(DateTimeFormat, {
		construct(target, [locales, options]) {
			const formatter = new target(locales, options);
			if (!/^(?:ko|ta)\b/.test(String(locales)) || options?.hour12 !== true) {
				return formatter;
			}
			const formatToParts = (date) =>
				formatter.formatToParts(date).map((part) => {
					replaced += part.type === 'dayPeriod' ? 1 : 0;
					return part.type === 'dayPeriod' ? { ...part, value: new Date(date).getUTCHours() < 12 ? 'AM' : 'PM' } : part;
				});
			return { formatToParts, format: (date) => formatter.format(date), resolvedOptions: () => formatter.resolvedOptions() };
		},
	});
	try {
		let own;
		jest.isolateModules(() => {
			own = require('../index');
		});
		for (const locale of ['en', 'ko', 'ta']) {
			own.config({ timezone: 'UTC', locale });
			const readOwn = (text) => {
				try {
					return new own(text).format('YYYY-MM-DD HH:mm');
				} catch (error) {
					return error.message;
				}
			};
			expect([locale, ...texts.map(readOwn)]).toEqual([locale, ...texts.map(() => EXPECTED)]);
			expect([locale, ...inTheMorning.map(readOwn)]).toEqual([locale, ...inTheMorning.map(() => '2024-08-23 00:05')]);
		}
	} finally {
		Intl.DateTimeFormat = DateTimeFormat;
	}
	expect(replaced).toBeGreaterThan(20); // (the engine was another one)
});

// The hour of a computer next to the word of a person. 5.2.0 skipped the word, and read the first one
test('the hour 0 in the morning is midnight, and in the afternoon none', () => {
	const midnight = [
		'AM 00:30 2024-08-23',
		'오전 00:30 2024-08-23',
		'2024-08-23 오전 00:30',
		'2024-08-23 上午 0:30',
		'2024年8月23日 上午00:30',
		'2024-08-23 00:30 AM',
	];
	expect(midnight.map((text) => [text, read(text)])).toEqual(midnight.map((text) => [text, '2024-08-23 00:30']));
	const invalid = ['PM 00:30 2024-08-23', '오후 00:30 2024-08-23', '2024-08-23 下午 0:30'];
	expect(invalid.map((text) => [text, read(text)])).toEqual(invalid.map((text) => [text, INVALID]));
	// (Japanese counts from 0)
	expect([read('午前 0:30 2024-08-23'), read('2024-08-23 午後0:30')]).toEqual(['2024-08-23 00:30', '2024-08-23 12:30']);
});

// For a language Intl does not have, it answers in that of the system: kk-date took its words for those of a common language, with the hours they
// have there. "午後 12:30" was noon in an English system and no time in a Japanese one, "e.m. 2:30" in the afternoon in a Norwegian one only.
// (Windows has another setting for its language)
test('what a text says about the part of the day does not depend on the language of the system', () => {
	const texts = [
		'午後 12:30 2024-08-23',
		'午前 12:30 2024-08-23',
		'午後 0:30 2024-08-23',
		'下午 12:30 2024-08-23',
		'上午 2:30 2024-08-23',
		'e.m. 2:30 2024-08-23',
		'i.n. 2:30 2024-08-23',
		'23.08.2024 12:30 (Ọ̀sán)',
		'23.08.2024 2:30 (غ.و.)',
		'2024-08-23 2:30 PM',
	];
	const readWith = (language) =>
		runInZone(
			'UTC',
			`return ${JSON.stringify(texts)}.map((text) => {
				try { return [text, new kk_date(text).format('YYYY-MM-DD HH:mm')]; } catch (error) { return [text, error.message]; }
			});`,
			undefined,
			'',
			{ LC_ALL: `${language}.UTF-8` },
		);
	const expected = readWith('en_US');
	expect(expected.slice(0, 5).map(([, result]) => result.slice(-5))).toEqual(['12:30', '00:30', '12:30', '12:30', '02:30']);
	for (const language of ['ja_JP', 'zh_TW', 'nn_NO', 'ga_IE', 'yo_NG', 'ps_AF']) {
		expect([language, readWith(language)]).toEqual([language, expected]);
	}
});
