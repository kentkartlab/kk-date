const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');

// Every rule for reading a text is tested in a file of its own. These texts need two of them at once: a timezone behind the time and the time in front
// of the date, a hyphen next to a name and a remark behind it, a weekday and a date whose order is not certain. Whatever is not read has to be refused,
// and never be another date.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const HOUR = 3600000;

beforeEach(() => {
	// (12 hours from UTC at most: a timezone that is lost changes the date)
	kk_date.config({ timezone: 'Asia/Tokyo', locale: 'en', strict: false });
});
afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', strict: false });
});

const read = (text, options) => {
	try {
		return new kk_date(text, options).toISOString();
	} catch (error) {
		return error.message;
	}
};
const answers = (texts, ask, options) => texts.map(([text]) => [text, ask(text, options)]);

describe('a timezone behind a time that is in front of the date', () => {
	// 5 July 2024, a Friday, 19:00
	const WALL = Date.UTC(2024, 6, 5, 19);
	const ZONES = { UTC: 0, GMT: 0, Z: 0, UT: 0, 'GMT+3': 3, '+03:00': 3, EST: -5, EDT: -4, CST: -6, MST: -7, PST: -8 };
	const TIMES = ['7:00 PM', '19:00', '19:00:00', '7:00 p.m.'];
	const DATES = {
		en: ['5 July 2024', 'Friday, July 5, 2024', 'Fri 5 July 2024', '5-July-2024', '05.07.2024', '2024-07-05', '7/5/2024', '5. 7. 2024'],
		tr: ['5 Temmuz 2024', 'Cuma, 5 Temmuz 2024', '5-Temmuz-2024', '2024-Tem-05', '05.07.2024'],
		de: ['5. Juli 2024', 'Freitag, 5. Juli 2024', '5-Juli-2024', '05.07.2024'],
		sk: ['5. júla 2024', 'piatok 5. júla 2024', '5/júla/2024', '5. 7. 2024'],
		hr: ['5. srpnja 2024.', 'petak, 5. srpnja 2024.', '05.07.2024'],
	};
	const REMARKS = ['', ' (x)', ' (Zoom)', ' (week 27)'];

	test.each(Object.keys(DATES))('is never lost: %s', (locale) => {
		kk_date.config({ locale });
		const lost = [];
		let [count, right] = [0, 0];
		for (const [zone, hours] of Object.entries(ZONES)) {
			for (const time of TIMES) {
				for (const date of DATES[locale]) {
					for (const remark of REMARKS) {
						for (const text of [`${time} ${zone} ${date}${remark}`, `${time} ${zone}, ${date}${remark}`]) {
							const result = read(text);
							count++;
							if (result === new Date(WALL - hours * HOUR).toISOString()) {
								right++;
							} else if (result !== 'Invalid Date') {
								lost.push([text, result]);
							}
						}
					}
				}
			}
		}
		expect(lost).toEqual([]);
		expect(right).toBeGreaterThan(count * 0.9);
	});

	test('the same with a remark as without it', () => {
		const TEXTS = [
			['7:00 PM EST Friday, July 5, 2024 (Zoom)', '2024-07-06T00:00:00.000Z'],
			['7:00 PM EST, Friday, July 5, 2024 (Zoom)', '2024-07-06T00:00:00.000Z'],
			['12:54 EST Fri, 05.07.2024 (x)', '2024-07-05T17:54:00.000Z'],
			['5:37 AM EST, (Wed) 3 July 2019', '2019-07-03T10:37:00.000Z'],
			['1:59 p.m. Z, 22. 9. 2023 (Fri)', '2023-09-22T13:59:00.000Z'],
			// ("est" can be an estimate)
			['7:00 pm est friday, july 5, 2024 (zoom)', 'Invalid Date'],
			['7:00 pm est friday, july 5, 2024', 'Invalid Date'],
		];
		expect(answers(TEXTS, read)).toEqual(TEXTS);
	});

	test('a word that is a name in the global language is one, unless it is in capitals', () => {
		const TEXTS = {
			// Tuesday in Slovak
			sk: [
				['19:00 ut, 2. júla 2024', '2024-07-02T10:00:00.000Z'],
				['19:00 ut, 2. júla 2024 (x)', '2024-07-02T10:00:00.000Z'],
				['19:00 UT, 5. júla 2024', '2024-07-05T19:00:00.000Z'],
				['19:00 UT, 5. júla 2024 (x)', '2024-07-05T19:00:00.000Z'],
				['19:00 UT Friday, 5 July 2024 (x)', '2024-07-05T19:00:00.000Z'],
				['2024-07-05 7:00 PM UT', '2024-07-05T19:00:00.000Z'],
				['5.7.2024 7:00 p.m. (UT)', '2024-07-05T19:00:00.000Z'],
				['2024-07-02 7:00 PM ut', '2024-07-02T10:00:00.000Z'],
			],
			// Tuesday in Estonian
			et: [['10:30 T, 20. august 2024 (x)', '2024-08-20T01:30:00.000Z']],
			// August in Cornish and in Koyra Chiini
			kw: [['19:00 EST, 23 mis Est 2027', '2027-08-24T00:00:00.000Z']],
			khq: [['19:00 Ut 23, 2027 (x)', '2027-08-23T10:00:00.000Z']],
		};
		const locales = Intl.DateTimeFormat.supportedLocalesOf(Object.keys(TEXTS));
		for (const locale of locales) {
			kk_date.config({ locale });
			expect([locale, answers(TEXTS[locale], read)]).toEqual([locale, TEXTS[locale]]);
		}
		expect(locales).toEqual(expect.arrayContaining(['sk', 'et']));
	});
});

const day = (text, options) => {
	try {
		return new kk_date(text, options).format('YYYY-MM-DD HH:mm');
	} catch (error) {
		return error.message;
	}
};

describe('a time in front of a date with a remark behind it', () => {
	test('every notation of the date', () => {
		const TEXTS = {
			en: [
				'5 August 2024',
				'August 5, 2024',
				'August-05-2024',
				'August/5/2024',
				'5-August-2024',
				'2024-August-05',
				'2024/Aug/5',
				'Monday, Aug-05-2024',
			],
			tr: ['5 Ağustos 2024', 'Ağustos 5, 2024', 'Ağustos-05-2024', 'Ağustos/5/2024', '5-Ağustos-2024', '2024-Ağu-05', 'Pazartesi, Ağu-05-2024'],
			fr: ['5 août 2024', 'août-05-2024', 'août/5/2024', '5-août-2024', '2024-août-05', 'lundi août-05-2024'],
		};
		for (const [locale, dates] of Object.entries(TEXTS)) {
			kk_date.config({ locale });
			const texts = dates.flatMap((date) => [`10:30, ${date} (x)`, `10:30 ${date} (x)`, `10:30:00, ${date} (week 32)`, `10:30, ${date}`]);
			expect(texts.map((text) => [text, day(text)])).toEqual(texts.map((text) => [text, '2024-08-05 10:30']));
		}
	});

	test('names of several words in capitals', () => {
		const TEXTS = {
			sq: ['10:30 E ENJTE 11 korrik 2024 (x)', '10:30, E Enjte, 11 korrik 2024 (x)', '10:30 e enjte 11 korr 2024 (x)'],
			pt: ['10:30 QUINTA-FEIRA, 11 de julho de 2024 (x)', '10:30, Quinta-feira, 11 de julho de 2024 (x)'],
			vi: ['10:30 THỨ NĂM, 11 THÁNG 7, 2024 (x)', '10:30 Thứ Năm, 11 tháng 7, 2024 (x)'],
		};
		for (const [locale, texts] of Object.entries(TEXTS)) {
			kk_date.config({ locale });
			expect(texts.map((text) => [text, day(text)])).toEqual(texts.map((text) => [text, '2024-07-11 10:30']));
		}
	});
});

describe('a time, a weekday and a date with slashes, which are read month first', () => {
	const NAMES = {
		en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
		fr: ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'],
		it: ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'],
		vi: ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'],
	};

	// All dates of a year that have another one when their numbers change places
	test.each(Object.keys(NAMES))('never on another day than the weekday says: %s', (locale) => {
		kk_date.config({ locale });
		const wrong = [];
		let [readable, refused] = [0, 0];
		for (let month = 1; month < 13; month++) {
			for (let date = 1; date < 13; date++) {
				const weekday = new Date(Date.UTC(2024, month - 1, date)).getUTCDay();
				const usual = `2024-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')} 17:51`;
				for (const slashes of [`${month}/${date}/2024`, `${date}/${month}/2024`]) {
					for (const text of [`17:51, ${NAMES[locale][weekday]} ${slashes}`, `17:51 ${NAMES[locale][weekday]}, ${slashes} (x)`]) {
						const result = day(text);
						if (result === 'Invalid Date') {
							refused++;
						} else if (new Date(result.slice(0, 10)).getUTCDay() !== weekday) {
							wrong.push([text, result]);
						} else {
							readable++;
						}
						// (when a weekday that is not English fits both orders, nobody knows the month: see slashes-in-two-orders.test.js)
						const isInBoth = locale !== 'en' && month !== date && new Date(Date.UTC(2024, date - 1, month)).getUTCDay() === weekday;
						if (slashes.startsWith(`${month}/`) && result !== (isInBoth ? 'Invalid Date' : usual)) {
							wrong.push([text, result]);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		// (by the calendar: 120 days whose weekday fits one order only, in two texts, and 12 with the same number twice, in four)
		expect(locale === 'en' ? readable > 288 : readable === 288).toBe(true);
		expect(refused).toBeGreaterThan(200);
	});

	test('an abbreviation with periods is one name', () => {
		kk_date.config({ locale: 'az' });
		// ("C.a." is Thursday, and "C." Friday)
		expect(day('14:25 C.a., 7/10/2036')).toBe('2036-07-10 14:25');
		expect(day('14:25 C., 7/10/2036')).toBe('Invalid Date');
	});

	test('where there is only one such date, a weekday says nothing new', () => {
		const TEXTS = [
			['10:30, Monday 8/23/2024', '2024-08-23 10:30'], // (a Friday)
			['10:30, Friday 8/23/2024', '2024-08-23 10:30'],
			['10:30, Monday 05/08/2024', 'Invalid Date'],
			['10:30 AM, Mon, 05/08/24', 'Invalid Date'],
			['10:30, Wednesday 05/08/2024', '2024-05-08 10:30'],
			['10:30, 05/08/2024', '2024-05-08 10:30'],
		];
		expect(answers(TEXTS, day)).toEqual(TEXTS);
	});
});

test('the year behind the period of an abbreviation is no offset of the time in front', () => {
	const wrong = [];
	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
	for (const name of MONTHS) {
		const month = `${name} ` && new Date(`1 ${name} 2024 UTC`).getUTCMonth() + 1;
		for (let year = 0; year < 25; year++) {
			const yy = String(year).padStart(2, '0');
			for (const sign of ['-', '.']) {
				for (const time of ['10:30', '10:30 AM', '10:30:00']) {
					const text = `${time} 08${sign}${name}.-${yy}`;
					const expected = `20${yy}-${String(month).padStart(2, '0')}-08 10:30`;
					if (day(text) !== expected) {
						wrong.push([text, day(text)]);
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	// ("24-dec.-11" is what format('DD-MMM-YY') prints in Romanian)
	kk_date.config({ locale: 'ro' });
	expect(day('15:56 24-dec.-11 (sâmbătă)', { strict: true })).toBe('2011-12-24 15:56');
	// with a space, it can be an offset
	expect(read('10:30 8 Nov 2024 -07')).toBe('2024-11-08T17:30:00.000Z');
});

test('a weekday behind the time, with and without a comma behind the date', () => {
	const TEXTS = {
		en: [
			...['23.08.2024, 10:30 Friday', '23.08.2024 10:30 Friday', '2024-08-23, 10:30 Fri', '8/23/2024, 10:30:00 AM Friday', '23.8.2024, 10:30, Fri'],
			...['23 August 2024, 10:30 Friday', '23 August 2024 10:30 Friday', 'August 23, 2024, 10:30 AM Friday', '23 Aug 2024, 10:30, Fri'],
		],
		tr: ['23.08.2024, 10:30 Cuma', '23.08.2024, 10:30:00 Cum', '23 Ağustos 2024, 10:30 Cuma', '23 Ağustos 2024 10:30 Cuma'],
		// (as in the Date of Intl: "23. 8. 2024, 10:30")
		cs: ['23. 8. 2024, 10:30 pátek', '23. 8. 2024 10:30 pá', '23. srpna 2024, 10:30 pátek'],
	};
	for (const [locale, texts] of Object.entries(TEXTS)) {
		kk_date.config({ locale });
		expect(texts.map((text) => [text, day(text, { strict: true })])).toEqual(texts.map((text) => [text, '2024-08-23 10:30']));
	}
	kk_date.config({ locale: 'sk' });
	// "ut" is Tuesday, like "st" Wednesday
	expect(day('20.08.2024, 10:30 ut', { strict: true })).toBe('2024-08-20 10:30');
	expect(day('21.08.2024, 10:30 st', { strict: true })).toBe('2024-08-21 10:30');
	kk_date.config({ locale: 'en' });
	const WRONG = ['23.08.2024, 10:30 Monday', '23 August 2024, 10:30 Monday', '05/08/2024, 10:30 Monday'];
	expect(WRONG.map((text) => day(text, { strict: true }))).toEqual(WRONG.map(() => 'Invalid Date'));
	expect(day('05/08/2024, 10:30 Monday')).toBe('Invalid Date');
});

describe('the shortest names behind a label with a colon', () => {
	// (as format('dd') prints them)
	test.each([
		['en', 'Su Mo Tu We Th Fr Sa'],
		['tr', 'Pa Pt Sa Ça Pe Cu Ct'],
		['de', 'So Mo Di Mi Do Fr Sa'],
		['fr', 'di lu ma me je ve sa'],
		['pl', 'ni po wt śr cz pt so'],
		['sv', 'sö må ti on to fr lö'],
	])('a strict parse compares them: %s', (locale, names) => {
		kk_date.config({ locale });
		const printed = names.split(' ').map((_, i) => new kk_date(`2024-08-${18 + i}`).format('dd'));
		expect(printed.map((name) => name.toLowerCase())).toEqual(names.split(' ').map((name) => name.toLowerCase()));
		const taken = [];
		names.split(' ').forEach((name, i) => {
			for (const text of [`Date: ${name} 2024-08-${18 + i}`, `Date: ${name} ${18 + i}.08.2024 10:30`]) {
				expect([text, day(text, { strict: true }).slice(0, 10)]).toEqual([text, `2024-08-${18 + i}`]);
			}
			for (let other = 0; other < 7; other++) {
				if (day(`Date: ${name} 2024-08-${18 + other}`, { strict: true }) !== 'Invalid Date') {
					taken.push([name, other]);
				}
			}
		});
		// (a name can be another day in a second language: "Sa" is Tuesday in Turkish and Saturday in English and German)
		const right = names.split(' ').map((name, i) => [name, i]);
		expect(taken).toEqual(expect.arrayContaining(right));
		expect(taken.length).toBeLessThan(14);
	});

	test('as the documentation says, in every global language', () => {
		for (const locale of ['en', 'de', 'tr', 'ja']) {
			kk_date.config({ locale });
			expect([locale, day('Termin: Mo 05.01.2024', { strict: true })]).toEqual([locale, 'Invalid Date']); // (a Friday)
			expect([locale, day('Termin: Mo 05.01.2024')]).toEqual([locale, '2024-01-05 00:00']);
			expect([locale, day('Meeting Mo 05.01.2024', { strict: true })]).toEqual([locale, '2024-01-05 00:00']);
		}
	});
});

test('a weekday between parentheses is no timezone in Chuvash, which writes them there', () => {
	kk_date.config({ locale: 'cv' });
	const NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
	const texts = NAMES.flatMap((name, i) =>
		[name, name.slice(0, 2)].flatMap((short) => [`${18 + i}.08.2024 10:30 (${short})`, `10:30, 2024-08-${18 + i} (${short})`]),
	);
	expect(texts.map((text) => [text, day(text)])).toEqual(texts.map((text) => [text, `2024-08-${/\d{2}(?=\.08| \()/.exec(text)[0]} 10:30`]));
	expect(day('18.08.2024 10:30 (MON)', { strict: true })).toBe('Invalid Date');
	// (other abbreviations in capitals still are)
	expect(day('18.08.2024 10:30 (IST)')).toBe('Invalid Date');
	expect(day('18.08.2024 10:30 (JST)')).toBe('2024-08-18 10:30');
});

test('a year of two digits next to a name in every script, on every day', () => {
	const LANGUAGES = ['en', 'tr', 'ru', 'el', 'he', 'ar', 'hi', 'bn', 'mr', 'gu', 'ta', 'te', 'kn', 'ml', 'th', 'lo', 'my', 'km', 'si', 'ne'];
	const wrong = [];
	for (const locale of LANGUAGES) {
		kk_date.config({ locale });
		const names = new Intl.DateTimeFormat(`${locale}-u-ca-gregory-nu-latn`, { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
		for (let month = 0; month < 12; month++) {
			const name = names.formatToParts(Date.UTC(2027, month, 5)).find(({ type }) => type === 'month').value;
			for (const date of [5, 12, 23]) {
				const expected = `2027-${String(month + 1).padStart(2, '0')}-${String(date).padStart(2, '0')}`;
				for (const [text, time] of [
					[`${date} ${name} 27`, '00:00'],
					[`${String(date).padStart(2, '0')} ${name} 27 14:30`, '14:30'],
					[`${date} ${name} 27, 2:30 PM`, '14:30'],
				]) {
					if (day(text) !== `${expected} ${time}`) {
						wrong.push([locale, text, day(text)]);
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	// (a number that is no day is a wrong one, and no year in front: days-that-do-not-exist.test.js)
	for (const text of ['32 Aug 27', '32 अगस्त 27', '32 Aug 27 14:30', '32 अगस्त 27 14:30', '32-Aug-27']) {
		expect([text, day(text)]).toEqual([text, 'Invalid Date']);
	}
});

test('the number in the name of a month is the month, whatever is behind it', () => {
	const wrong = [];
	for (const locale of ['vi', 'en']) {
		kk_date.config({ locale });
		for (let month = 1; month < 13; month++) {
			for (const date of [3, 12, 13, 28]) {
				const [MM, DD] = [month, date].map((number) => String(number).padStart(2, '0'));
				for (const name of [`Tháng ${month}`, `tháng ${month}`]) {
					for (const text of [
						`${name}-${DD}-2024`,
						`${name}.${date}.2024`,
						`${name}. ${date}. 2024`,
						`${name} ${date} 2024`,
						`${name}/${date}/2024`,
						`${name}-${DD}-2024 10:30`,
						`"${name}-${DD}-2024 10:30 AM"`,
						`"${name}-${DD}-2024"`,
						`Fri, ${name}-${DD}-2024`,
						`10:30 ${name}-${DD}-2024`,
					]) {
						const expected = `2024-${MM}-${DD} ${text.includes(':') ? '10:30' : '00:00'}`;
						if (day(text) !== expected) {
							wrong.push([locale, text, day(text)]);
						}
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	kk_date.config({ locale: 'vi' });
	expect(day(new kk_date('1945-10-07 17:24').format('MMMM-DD-YYYY HH:mm'))).toBe('1945-10-07 17:24');
	expect(day('Tháng 2-31-2024')).toBe('Invalid Date');
	expect(day('Ngày 10-07-1945')).toBe('1945-07-10 00:00'); // ("day")
});

test('dates of the languages that share the name of a month with a common one, but not its letters', () => {
	// ("جنوري" in Pashto and "جنوری" in Urdu, "जन." in Dogri and "जन॰" in Hindi)
	const LANGUAGES = Intl.DateTimeFormat.supportedLocalesOf(['ps', 'sd', 'doi', 'ks', 'ur', 'hi', 'fa']);
	const STYLES = [{ dateStyle: 'full' }, { dateStyle: 'medium' }, { dateStyle: 'medium', timeStyle: 'short' }];
	const wrong = [];
	for (const language of LANGUAGES) {
		for (const style of STYLES) {
			const format = new Intl.DateTimeFormat(`${language}-u-ca-gregory`, { ...style, timeZone: 'Asia/Tokyo' });
			for (let month = 0; month < 12; month++) {
				const date = Date.UTC(2024, month, 4 + month, 1, 35);
				const text = format.format(date);
				const expected = `2024-${String(month + 1).padStart(2, '0')}-${String(4 + month).padStart(2, '0')} ${style.timeStyle ? '10:35' : '00:00'}`;
				if (day(text) !== expected) {
					wrong.push([language, text, day(text)]);
				}
			}
		}
	}
	expect(LANGUAGES.length).toBeGreaterThan(4);
	expect(wrong).toEqual([]);
});

describe('behind a label, "mar" is Tuesday, and not March', () => {
	// (three letters each, as Intl prints them, and the names of the months Date knows as well)
	const NAMES = {
		es: ['dom lun mar mié jue vie sáb', 'feb mar jul sept oct nov'],
		it: ['dom lun mar mer gio ven sab', 'feb mar apr nov'],
		fr: ['dim. lun. mar. mer. jeu. ven. sam.', 'mars sept. oct. nov.'],
		ro: ['dum. lun. mar. mie. joi vin. sâm.', 'mar. apr. aug. sept. oct. dec.'],
	};
	const MONTHS = {
		feb: 2,
		mar: 3,
		'mar.': 3,
		mars: 3,
		apr: 4,
		'apr.': 4,
		jul: 7,
		'aug.': 8,
		sept: 9,
		'sept.': 9,
		oct: 10,
		'oct.': 10,
		nov: 11,
		'nov.': 11,
		'dec.': 12,
	};
	const WAYS = [
		(weekday, date, month) => `Data: ${weekday} ${date} ${month} 2018`,
		(weekday, date, month) => `Meeting ${weekday}, ${date} ${month} 2018`,
		(weekday, date, month) => `Data: ${weekday} ${date} ${month} 2018 00:00`,
	];

	test.each(Object.keys(NAMES))('every day of these months is read like the others: %s', (locale) => {
		kk_date.config({ locale });
		const [weekdays, months] = NAMES[locale].map((names) => names.split(' '));
		const wrong = [];
		for (const month of months) {
			for (let date = 1; date < 29; date++) {
				const weekday = weekdays[new Date(Date.UTC(2018, MONTHS[month] - 1, date)).getUTCDay()];
				const expected = `2018-${String(MONTHS[month]).padStart(2, '0')}-${String(date).padStart(2, '0')} 00:00`;
				wrong.push(...WAYS.map((write) => write(weekday, date, month)).filter((text) => day(text, { strict: true }) !== expected));
			}
		}
		expect(wrong).toEqual([]);
	});

	test('but only on a Tuesday, as it can be March in another language', () => {
		const TEXTS = [
			['Open Mar 5 Oct 2024', 'Invalid Date'], // (a Saturday)
			['Between Mar 5 Jun 2024', 'Invalid Date'],
			['Open Mar 14-Oct 27 2024', 'Invalid Date'],
			['Date: Mar Jul 2024', 'Invalid Date'],
			['Fecha: mar 2 oct', 'Invalid Date'], // (a label needs the year)
			['Fecha: mar 2 oct 2018', '2018-10-02 00:00'],
			['Meeting mar 2-oct-2018 10:30', '2018-10-02 10:30'],
		];
		expect(answers(TEXTS, day)).toEqual(TEXTS);
	});
});

describe('a weekday in front of a date with slashes says when the day is the first number', () => {
	// every date of 2024 and 2025 that exists in both orders
	const DATES = [2024, 2025].flatMap((year) =>
		Array.from({ length: 12 }, (_, i) => i + 1).flatMap((first) =>
			Array.from({ length: 12 }, (_, i) => i + 1)
				.filter((second) => second !== first)
				.map((second) => ({ year, first, second, monthFirst: Date.UTC(year, first - 1, second), dayFirst: Date.UTC(year, second - 1, first) })),
		),
	);
	const two = (number) => String(number).padStart(2, '0');

	test.each(['en', 'es', 'fr', 'it', 'pt', 'de', 'tr', 'nl'])('%s: "martes, 06/08/2024" is no 8 June', (locale) => {
		kk_date.config({ locale, timezone: 'UTC' });
		const wrong = [];
		const counts = { other: 0, right: 0 };
		for (const weekday of ['long', 'short']) {
			const format = new Intl.DateTimeFormat(locale, { weekday, timeZone: 'UTC' });
			for (const { year, first, second, monthFirst, dayFirst } of DATES) {
				const date = `${two(first)}/${two(second)}/${year}`;
				const isShared = new Date(monthFirst).getUTCDay() === new Date(dayFirst).getUTCDay();
				const expected = new Date(monthFirst).toISOString();
				for (const write of [(name) => `${name}, ${date}`, (name) => `${name} ${date} 00:00`, (name) => `Date: ${name} ${date}`]) {
					const name = format.format(dayFirst);
					// (two letters are a weekday in many languages, and the right one in some of them: "Di", "So")
					if (!isShared && name.replace('.', '').length > 2) {
						counts.other++;
						const text = write(name);
						if (read(text) !== 'Invalid Date') {
							wrong.push([text, read(text)]);
						}
					}
					// (the order of kk-date, the month first. Some short names are only read in some places)
					const text = write(format.format(monthFirst));
					const result = read(text);
					counts.right += result === expected ? 1 : 0;
					if (result !== expected && !(weekday === 'short' && result === 'Invalid Date')) {
						wrong.push([text, result]);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(counts.other).toBeGreaterThan(600);
		expect(counts.right).toBeGreaterThan(1500);
	});

	test('a label that is a weekday somewhere, and one that fits neither order, change nothing', () => {
		kk_date.config({ timezone: 'UTC' });
		const texts = ['Due to 06/08/2024', 'Son tarih: 06/08/2024', 'La Paz 06/08/2024', '06/08/2024', 'Monday 06/08/2024'];
		expect(
			answers(
				texts.map((text) => [text]),
				read,
			),
		).toEqual(texts.map((text) => [text, '2024-06-08T00:00:00.000Z']));
		expect(read('Friday 8/23/2024')).toBe('2024-08-23T00:00:00.000Z');
	});
});
