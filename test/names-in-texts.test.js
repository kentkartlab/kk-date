const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { common_languages } = require('../constants');
const { namesWrongWeekday } = require('../src/parse/weekday');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

const reset = () => kk_date.config({ timezone: 'UTC', locale: 'en', weekStartDay: 0 });
beforeEach(reset);
afterAll(() => {
	reset();
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
});

// Every language the engine has names in: it is asked for all codes of two and three letters. The names, and with them
// the expected dates, are those of Intl.
const LETTERS = [...'abcdefghijklmnopqrstuvwxyz'];
const CODES = LETTERS.flatMap((a) => LETTERS.flatMap((b) => [a + b, ...LETTERS.map((c) => a + b + c)]));
const LANGUAGES = [...new Set(Intl.DateTimeFormat.supportedLocalesOf(CODES))];
const COMMON = new Set(Intl.DateTimeFormat.supportedLocalesOf(common_languages));

const pad = (n) => String(n).padStart(2, '0');
const HAS_LETTER = /\p{L}/u;
const IS_WORD = /^[\p{L}\p{M}.]+$/u;
const namesOf = (language, options, dates) => {
	const formatter = new Intl.DateTimeFormat(language, { ...options, timeZone: 'UTC', calendar: 'gregory' });
	return dates.map((date) => formatter.format(date));
};
// 18 August 2024 was a Sunday
const WEEK = Array.from({ length: 7 }, (_, i) => Date.UTC(2024, 7, 18 + i));
const MONTHS = Array.from({ length: 12 }, (_, i) => Date.UTC(2024, i, 15));
const WEEKDAYS = new Map(LANGUAGES.map((language) => [language, namesOf(language, { weekday: 'long' }, WEEK)]));
const SHORT_WEEKDAYS = new Map(LANGUAGES.map((language) => [language, namesOf(language, { weekday: 'short' }, WEEK)]));
// The month as it is written behind a day, and alone
const MONTH_NAMES = new Map(
	LANGUAGES.map((language) => [
		language,
		['long', 'short'].map((style) => {
			const inDate = new Intl.DateTimeFormat(language, { day: 'numeric', month: style, year: 'numeric', timeZone: 'UTC', calendar: 'gregory' });
			return {
				alone: namesOf(language, { month: style }, MONTHS),
				inDate: MONTHS.map((date) => inDate.formatToParts(date).find(({ type }) => type === 'month').value),
			};
		}),
	]),
);

const read = (...args) => {
	try {
		return new kk_date(...args).format('YYYY-MM-DD');
	} catch (error) {
		return error.message;
	}
};

// What a name says, whatever its case
const meanings = (tables) => {
	const found = new Map();
	for (const names of tables) {
		for (const [i, name] of names.entries()) {
			found.set(name.toLowerCase(), (found.get(name.toLowerCase()) ?? new Set()).add(i));
		}
	}
	return found;
};
const DAYS_OF_NAME = meanings([...WEEKDAYS.values(), ...SHORT_WEEKDAYS.values()]);
const COMMON_DAYS_OF_NAME = meanings([...COMMON].flatMap((language) => [WEEKDAYS.get(language), SHORT_WEEKDAYS.get(language)]));
const ALL_MONTHS = new Set([...MONTH_NAMES.values()].flat().flatMap(({ alone, inDate }) => [...alone, ...inDate].map((name) => name.toLowerCase())));

test('there are names of several words, and of characters that are no letters', () => {
	const irregular = LANGUAGES.filter((language) => WEEKDAYS.get(language).some((name) => !IS_WORD.test(name)));
	expect(irregular).toEqual(expect.arrayContaining(['az', 'fa', 'he', 'mt', 'pt', 'sq', 'vi']));
	expect(irregular.length).toBeGreaterThan(40);
});

describe('the name of a weekday alone', () => {
	// Sunday 20 to Saturday 26 December 2026
	const NOW = Date.UTC(2026, 11, 23, 12);
	const inWeek = (weekday) => `2026-12-${20 + weekday}`;
	beforeEach(() => {
		jest.useFakeTimers({ now: NOW });
	});
	afterEach(() => {
		jest.useRealTimers();
	});

	test.each(['dddd', 'ddd'])('is read with %s in every language', (format) => {
		const problems = [];
		let names = 0;
		for (const language of LANGUAGES) {
			kk_date.config({ locale: language });
			(format === 'dddd' ? WEEKDAYS : SHORT_WEEKDAYS).get(language).forEach((name, i, all) => {
				names++;
				// (some languages have the same short name for two days)
				const possible = all.flatMap((other, day) => (other === name ? [inWeek(day)] : []));
				for (const args of [
					[name, format],
					[name, format, { strict: true }],
				]) {
					const result = read(...args);
					if (!possible.includes(result)) {
						problems.push(`${language} "${name}" ${inWeek(i)}: ${result}`);
					}
				}
			});
		}
		expect(problems).toEqual([]);
		expect(names).toBe(7 * LANGUAGES.length);
	});

	test('and whatever the global language is', () => {
		for (const [name, weekday] of [
			['segunda-feira', 1],
			['SEGUNDA-FEIRA', 1],
			['thứ hai', 1],
			['Chủ Nhật', 0],
			['יום שני', 1],
			['çərşənbə axşamı', 2],
			['ÇƏRŞƏNBƏ AXŞAMI', 2],
			['BAZAR ERTƏSİ', 1],
			['سه‌شنبه', 2],
			['Monday', 1],
			['Pazartesi', 1],
		]) {
			expect(`${name} ${read(name, 'dddd')}`).toBe(`${name} ${inWeek(weekday)}`);
			expect(`${name} ${kk_date.isValid(name, 'dddd', true)}`).toBe(`${name} true`);
		}
	});

	test('anything else does not match', () => {
		for (const text of ['segunda-feirax', 'segunda feira', 'feira', 'thứ', 'thứ hai ba', 'Monday Tuesday', 'Foo', '', ' ', '1', '-']) {
			expect(`"${text}" ${read(text, 'dddd')}`).toBe(`"${text}" Invalid format ! dddd !`);
		}
	});
});

describe('strict: the weekday has to be that of the date, also when its name has several words', () => {
	const SPELLINGS = [
		(weekday, day) => `${weekday}, ${day} August 2024`,
		(weekday, day) => `${day} August 2024 ${weekday}`,
		(weekday, day) => `${weekday}, ${day} Ağustos 2024 14:30`,
	];

	test.each(['the language of the name', 'en'])('in every language, without a format, the global one being %s', (locale) => {
		const wrong = [];
		let accepted = 0;
		let rejected = 0;
		for (const language of LANGUAGES) {
			kk_date.config({ locale: locale === 'en' ? 'en' : language });
			WEEKDAYS.get(language).forEach((name, i) => {
				const folded = name.toLowerCase();
				const is_common = COMMON_DAYS_OF_NAME.has(folded);
				if (locale === 'en' && !is_common && /^[a-z]{1,3}\d{0,2}\.?$/.test(folded)) {
					return; // (short names of rare languages are everyday words elsewhere)
				}
				// Names of the common languages win: "Ahad" is Sunday in Malay, and Wednesday in Kabyle
				const days = locale === 'en' && is_common ? COMMON_DAYS_OF_NAME.get(folded) : DAYS_OF_NAME.get(folded);
				// its own day, and two others
				for (const other of [0, 1, 4]) {
					const day = 18 + ((i + other) % 7);
					const text = SPELLINGS[(i + other) % 3](name, day);
					if (read(text) !== `2024-08-${day}`) {
						continue; // (not every spelling is read in every language)
					}
					const isAccepted = read(text, { strict: true }) === `2024-08-${day}`;
					accepted += isAccepted ? 1 : 0;
					rejected += isAccepted ? 0 : 1;
					// a name that is that day or a month somewhere else is not taken for a contradiction
					const canBe = days.has(day - 18) || ALL_MONTHS.has(folded);
					if (other === 0 && days.has(i) ? !isAccepted : isAccepted && !canBe) {
						wrong.push(`${language} "${text}": ${isAccepted}`);
					}
				}
			});
		}
		expect(wrong).toEqual([]);
		expect(accepted).toBeGreaterThan(1600);
		expect(rejected).toBeGreaterThan(3200);
	});

	test('in every language, with a format, and isValid() agrees', () => {
		const wrong = [];
		let rejected = 0;
		for (const language of LANGUAGES) {
			kk_date.config({ locale: language });
			const august = MONTH_NAMES.get(language)[0].inDate[7];
			if (!HAS_LETTER.test(august)) {
				continue;
			}
			WEEKDAYS.get(language).forEach((name, i, names) => {
				for (const day of [18 + i, 18 + ((i + 1) % 7), 18 + ((i + 5) % 7)]) {
					const text = `${name}, ${day} ${august} 2024`;
					const isRight = names[day - 18] === name;
					rejected += isRight ? 0 : 1;
					const results = [
						kk_date.isValid(text, 'dddd, DD MMMM YYYY'),
						kk_date.isValid(text, 'dddd, DD MMMM YYYY', true),
						read(text, 'dddd, DD MMMM YYYY'),
						read(text, 'dddd, DD MMMM YYYY', { strict: true }),
					];
					if (String(results) !== String([true, isRight, `2024-08-${day}`, isRight ? `2024-08-${day}` : 'Invalid Date'])) {
						wrong.push(`${language} ${i} "${text}": ${results}`);
					}
				}
			});
		}
		expect(wrong.slice(0, 20)).toEqual([]);
		expect(rejected).toBeGreaterThan(3200);
	});

	test('examples', () => {
		for (const [text, expected] of [
			// "çərşənbə" alone is Wednesday in Azeri, "çərşənbə axşamı" Tuesday
			['çərşənbə axşamı, 03 sentyabr 2024', '2024-09-03'],
			['çərşənbə axşamı, 04 sentyabr 2024', 'Invalid Date'],
			['çərşənbə, 04 sentyabr 2024', '2024-09-04'],
			['çərşənbə, 03 sentyabr 2024', 'Invalid Date'],
			['segunda-feira, 23 agosto 2024', 'Invalid Date'],
			['sexta-feira, 23 agosto 2024', '2024-08-23'],
			['SEXTA-FEIRA, 23 AGOSTO 2024', '2024-08-23'],
			['Thứ Hai, 23 tháng 8 2024', 'Invalid Date'],
			['Thứ Sáu, 23 tháng 8 2024', '2024-08-23'],
			// "سه‌شنبه" (Tuesday in Persian) has a zero width non-joiner, "شنبه" is Saturday
			['سه‌شنبه, 27 اوت 2024', '2024-08-27'],
			['سه‌شنبه, 24 اوت 2024', 'Invalid Date'],
			// "B.E." is Monday in Azeri, "Ç.A." Tuesday
			['B.E., 19 August 2024', '2024-08-19'],
			['Ç.A., 20 August 2024', '2024-08-20'],
			['Ç.A., 21 August 2024', 'Invalid Date'],
			['Fri.Aug.23.2024', '2024-08-23'],
			['Mon.Aug.23.2024', 'Invalid Date'],
		]) {
			expect(`${text} ${read(text, { strict: true })}`).toBe(`${text} ${expected}`);
		}
	});

	test('a name is not looked for inside of a longer word or number', () => {
		// "Thứ 2" is Monday in Vietnamese ("Th 2" in older versions of the engine); 23 August 2024 was a Friday
		const [monday, friday] = [19, 23].map((day) => new Intl.DateTimeFormat('vi', { weekday: 'short' }).format(new Date(2024, 7, day)));
		expect([monday, friday].join()).toMatch(/^Thứ? 2,Thứ? 6$/);
		for (const [text, isWrong, day = 23] of [
			[`${monday}, 23 August 2024`, true],
			[`${friday}, 23 August 2024`, false],
			// (a Thursday, which is what "Th" means in English)
			[`${monday.slice(0, -1)}22 August 2024`, false, 22],
			['segunda-feira, 23 August 2024', true],
			['segunda-feiras, 23 August 2024', false],
			['xsegunda-feira, 23 August 2024', false],
		]) {
			expect(`${text} ${namesWrongWeekday(text, 2024, 8, day)}`).toBe(`${text} ${isWrong}`);
		}
	});

	test('the words of a month are no weekdays', () => {
		// "saba", the last word of July in Bena, is Saturday in Swahili; 5 July 2024 was a Friday
		kk_date.config({ locale: 'bez' });
		expect(MONTH_NAMES.get('bez')[0].alone[6]).toBe('pa mwedzi gwa saba');
		for (const text of ['05 pa mwedzi gwa saba 2024', '05 pa mwedzi gwa saba 2024 14:30', '05 pa mwedzi gwa saba 2024 14:30 GMT']) {
			expect(`${text} ${read(text, { strict: true })}`).toBe(`${text} 2024-07-05`);
			expect(`Mon ${text} ${read(`Mon, ${text}`, { strict: true })}`).toBe(`Mon ${text} Invalid Date`);
		}
	});
});

describe('strict isValid() with a name that is another weekday in another language', () => {
	test('"So" is Sunday in German and Saturday in Czech', () => {
		// 8 December 2024 was a Sunday
		const valid = (text, format = 'ddd DD.MM.YYYY') => kk_date.isValid(text, format, true);
		expect([valid('So 07.12.2024'), valid('So 08.12.2024'), valid('So 09.12.2024')]).toEqual([true, true, false]);
		// the global language decides when it has the name, like in moment, which writes it "So." in German and "so" in Czech
		for (const [locale, name, expected] of [
			['de', 'So.', [false, true, false]],
			['cs', 'so', [true, false, false]],
		]) {
			kk_date.config({ locale });
			const days = ['07.12.2024', '08.12.2024', '09.12.2024'];
			expect(days.map((day) => moment.utc(`${name} ${day}`, 'ddd DD.MM.YYYY', locale, true).isValid())).toEqual(expected);
			expect([locale, ...days.map((day) => valid(`${name} ${day}`))]).toEqual([locale, ...expected]);
			expect([locale, ...days.map((day) => valid(`So ${day}`))]).toEqual([locale, ...expected]);
		}
	});

	test('every short name of the common languages is valid with its own date, whatever the global language is', () => {
		const wrong = [];
		let compared = 0;
		for (const language of COMMON) {
			SHORT_WEEKDAYS.get(language).forEach((name, i) => {
				for (let day = 18; day < 25; day++) {
					const text = `${name} ${day}.08.2024`;
					const expected = DAYS_OF_NAME.get(name.toLowerCase()).has(day - 18);
					const result = kk_date.isValid(text, 'ddd DD.MM.YYYY', true);
					compared++;
					// its own day always, another one only when the name stands for it as well
					if ((day - 18 === i && !result) || (result && !expected)) {
						wrong.push(`${language} "${text}": ${result}`);
					}
				}
			});
		}
		expect(wrong).toEqual([]);
		expect(compared).toBeGreaterThan(3000);
	});
});

// "ğ" can also be written as "g" and U+0306, which looks the same: file names of macOS are
describe('names whose accents are characters of their own (Unicode NFD)', () => {
	const DATES = Array.from({ length: 12 }, (_, month) => Date.UTC(2024, month, 5 + 2 * month)); // (every weekday)

	test('every name of every language is read like in its usual form', () => {
		const problems = [];
		let compared = 0;
		for (const language of LANGUAGES) {
			kk_date.config({ locale: language });
			const [long, short] = MONTH_NAMES.get(language);
			DATES.forEach((date, i) => {
				const [month, day] = [new Date(date).getUTCMonth(), new Date(date).getUTCDate()];
				const weekday = WEEKDAYS.get(language)[new Date(date).getUTCDay()];
				const abbreviation = SHORT_WEEKDAYS.get(language)[new Date(date).getUTCDay()];
				const texts = [
					['D MMMM YYYY', `${day} ${long.inDate[month]} 2024`],
					['DD MMMM YYYY', `${pad(day)} ${long.alone[month]} 2024`],
					['DD MMM YYYY', `${pad(day)} ${short.alone[month]} 2024`],
					['YYYY MMM DD', `2024 ${short.alone[month]} ${pad(day)}`],
					['MMMM YYYY', `${long.alone[month]} 2024`],
					['dddd, DD MMMM YYYY', `${weekday}, ${pad(day)} ${long.inDate[month]} 2024`],
					['DD MMMM YYYY dddd', `${pad(day)} ${long.inDate[month]} 2024 ${weekday}`],
					['dddd', weekday],
					['ddd', abbreviation],
					// (no predefined format)
					['ddd DD/MM/YYYY', `${abbreviation} ${pad(day)}/${pad(month + 1)}/2024`],
					['D-MMMM-YYYY', `${day}-${long.inDate[month]}-2024`],
				];
				// (four of them for each month)
				for (const [format, text] of [0, 3, 6, 9].map((step) => texts[(i + step) % texts.length])) {
					for (const other of new Set(['NFD', 'NFKD', 'NFKC'].map((form) => text.normalize(form)))) {
						if (other === text) {
							continue;
						}
						compared++;
						const isPredefined = !format.includes('/') && !format.includes('-');
						const results = (written) => [
							kk_date.isValid(written, format),
							kk_date.isValid(written, format, true),
							...(isPredefined ? [read(written, format), read(written, format, { strict: true })] : []),
							...(format.includes('YYYY') && isPredefined ? [read(written), read(written, { strict: true })] : []),
						];
						const expected = results(text.normalize('NFC'));
						if (String(results(other)) !== String(expected)) {
							problems.push(`${language} ${format} "${text}": ${results(other)}, not ${expected}`);
						}
						// (CLDR 49 has the number of the month in some dates of Kikuyu: "17-07-2024")
						const hasName = /\D/.test(format.includes('MMMM') ? long.inDate[month] : 'x');
						if (HAS_LETTER.test(text.replace(/\d/g, '')) && hasName && expected[0] !== true) {
							problems.push(`${language} ${format} "${text}" is not valid`);
						}
					}
				}
			});
		}
		expect(problems.slice(0, 20)).toEqual([]);
		expect(compared).toBeGreaterThan(2000);
	});

	test('examples', () => {
		// (its spelling is not the same in every version of the engine)
		const bengaliFebruary = new Intl.DateTimeFormat('bn', { month: 'long' }).format(new Date(2024, 1, 15)).replace('\u09af\u09bc', '\u09df');
		expect(bengaliFebruary).toContain('\u09df');
		for (const [text, expected] of [
			['23 Ağustos 2024', '2024-08-23'],
			['15 août 2024', '2024-08-15'],
			['15 AOÛT 2024', '2024-08-15'],
			['1 März 2024', '2024-03-01'],
			['2ème août 2024', '2024-08-02'],
			['15 févr. 2024', '2024-02-15'],
			['Çarşamba 14.08.2024 10:30', '2024-08-14'],
			['23 Ağustos 2024 14:30 GMT', '2024-08-23'],
			['15 \u095eरवरी 2024', '2024-02-15'], // (Unicode never writes this letter as one, keyboards do)
			[`15 ${bengaliFebruary} 2024`, '2024-02-15'],
			['15 Μαΐου 2024', '2024-05-15'],
			['15 Foö 2024', 'Invalid Date'],
		]) {
			const forms = [text, text.normalize('NFC'), text.normalize('NFD')];
			expect(new Set(forms).size).toBeGreaterThan(1);
			for (const written of forms) {
				expect(`${text} ${read(written)}`).toBe(`${text} ${expected}`);
			}
		}
	});

	test('isValid(): what is no name has the same shape in both forms', () => {
		for (const format of ['D MMMM YYYY', 'DD MMM YYYY', 'DD.MMMM.YYYY']) {
			const text = format.includes('.') ? '15.Foö.2024' : '15 Foö 2024';
			for (const written of [text, text.normalize('NFD')]) {
				expect([format, kk_date.isValid(written, format), kk_date.isValid(written, format, true)]).toEqual([format, true, false]);
			}
		}
		// literal text of a template: either form matches the other
		expect(kk_date.isValid('23 août', 'DD [août]')).toBe(true);
		expect(kk_date.isValid('23 août'.normalize('NFD'), 'DD [août]')).toBe(true);
		expect(kk_date.isValid('23 août'.normalize('NFD'), 'DD [août]'.normalize('NFD'))).toBe(true);
	});
});

describe('a month and a day without a year, when the name of the month has several words or a number', () => {
	// '21 tháng 10' has the shape of '21 January 10', '05 Meán Fómhair' that of '05 January Monday'
	const NOW = Date.UTC(2026, 11, 23, 12);
	beforeEach(() => {
		jest.useFakeTimers({ now: NOW });
	});
	afterEach(() => {
		jest.useRealTimers();
	});

	test.each([
		['vi', 10],
		['ar-LB', 4],
		['ar-IQ', 4],
		['ar-JO', 4],
		['mn', 12],
		['ga', 2],
		['kw', 12],
		['ckb', 4],
	])('%s', (locale, count) => {
		kk_date.config({ locale });
		const formatter = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC', calendar: 'gregory' });
		const months = MONTHS.map((date) => formatter.format(date));
		expect(months.filter((name) => !IS_WORD.test(name)).length).toBeGreaterThanOrEqual(count);
		months.forEach((name, i) => {
			for (const day of [1, 5, 12, 28]) {
				const text = `${pad(day)} ${name}`;
				for (const args of [[text], [text, 'DD MMMM'], [text, { strict: true }], [`${text} 14:30`], [`${text} 2026`]]) {
					expect(`${args} ${read(...args)}`).toBe(`${args} 2026-${pad(i + 1)}-${pad(day)}`);
				}
			}
		});
	});

	test('of a common language also when another one is the global one, of a rare one not', () => {
		for (const locale of ['en', 'tr']) {
			kk_date.config({ locale });
			for (const [text, expected] of [
				['05 tháng 10', '2026-10-05'],
				['05 Tháng 12', '2026-12-05'],
				['5 tháng 1', '2026-01-05'],
				['05 thg 11', '2026-11-05'],
				['05 tháng 13', 'Invalid Date'],
				['32 tháng 10', 'Invalid Date'],
				['05 tháng 10 24', '2024-10-05'],
				['05 Meán Fómhair', 'Invalid Date'],
				['05 Meán Fómhair 2026', '2026-09-05'],
				['05 хоёрдугаар сар', 'Invalid Date'],
				['05 хоёрдугаар сар 2026', '2026-02-05'],
			]) {
				expect(`${text} ${read(text)}`).toBe(`${text} ${expected}`);
			}
		}
	});

	test('in every language that is the global one', () => {
		const problems = [];
		let read_back = 0;
		for (const language of LANGUAGES) {
			kk_date.config({ locale: language });
			// (a third of the months, others in each language)
			for (const month of [0, 3, 6, 9].map((step) => (step + LANGUAGES.indexOf(language)) % 12)) {
				const text = new kk_date(MONTHS[month]).format('DD MMMM');
				const result = read(text);
				read_back += result === `2026-${pad(month + 1)}-15` ? 1 : 0;
				if (result === 'Invalid Date') {
					problems.push(`${language} ${text}`);
				}
			}
		}
		expect(problems).toEqual([]);
		expect(LANGUAGES.length).toBeGreaterThanOrEqual(240);
		expect(read_back).toBe(4 * LANGUAGES.length);
	});
});

// "Tu" and "Pt" are the names of format('dd'). Up to 5.2.0 every word was taken for a weekday there
describe('the two-letter names of weekdays', () => {
	const NOW = Date.UTC(2026, 11, 28, 12);
	beforeEach(() => {
		jest.useFakeTimers({ now: NOW });
		kk_date.config({ timezone: 'UTC', locale: 'en' });
	});
	afterEach(() => {
		jest.useRealTimers();
		kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
	});

	test.each(['en', 'tr', 'de', 'fr', 'es', 'it', 'sv', 'pl', 'nl', 'pt'])('what format() prints with dd is read, in %s', (locale) => {
		kk_date.config({ locale });
		const templates = ['dd, D MMMM YYYY', 'dd, DD.MM.YY', 'D MMMM dd', 'D MMMM YYYY dd', 'D MMMM dd YYYY', 'dd, D MMMM YYYY HH:mm'];
		// (in front of a date without a year only in the languages whose August starts like the English one)
		templates.push(...(['en', 'de', 'sv', 'nl'].includes(locale) ? ['dd, D MMMM', 'dd D MMMM'] : []));
		const wrong = [];
		for (let day = 0; day < 7; day++) {
			const ms = Date.UTC(2026, 7, 17 + day);
			for (const template of templates) {
				const text = new kk_date(new Date(ms)).format(template);
				for (const strict of [false, true]) {
					let read;
					try {
						read = new kk_date(text, { strict }).toISOString();
					} catch (error) {
						read = error.message;
					}
					if (read !== new Date(ms).toISOString()) {
						wrong.push(`${text}${strict ? ' (strict)' : ''}: ${read}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
	});

	test('strict still rejects the wrong one, and other words are none', () => {
		for (const text of ['Tu, 19 August 2026', '19 August 2026 Tu']) {
			expect(() => new kk_date(text, { strict: true })).toThrow('Invalid Date');
		}
		kk_date.config({ locale: 'tr' });
		// ("Pe" is Friday in Finnish, and so no contradiction)
		expect(() => new kk_date('Pt, 8 Kasım 2024', { strict: true })).toThrow('Invalid Date');
		for (const text of ['15 May St', '15 Temmuz Sk', '15 Mayıs Su', 'No, 18 August', 'At 18 August']) {
			expect(
				`${text}: ${(() => {
					try {
						return new kk_date(text).toISOString();
					} catch (error) {
						return error.message;
					}
				})()}`,
			).toBe(`${text}: Invalid Date`);
		}
	});
});

// The time of toLocaleString() with { timeStyle: 'long' }: a word in front of it, and its timezone behind it
test.each([
	['August 23, 2024 at 10:30:00 PM UTC', '2024-08-23T22:30:00.000Z'],
	['August 23, 2024 at 10:30 PM EDT', '2024-08-24T02:30:00.000Z'],
	['Friday, August 23, 2024 at 10:30:00 PM GMT+3', '2024-08-23T19:30:00.000Z'],
	['9. April 2024 um 03:19:22 UTC', '2024-04-09T03:19:22.000Z'],
	['9 avril 2024 à 03:19:22 UTC+2', '2024-04-09T01:19:22.000Z'],
	['9 aprilie 2024 la 03:19:22 UTC', '2024-04-09T03:19:22.000Z'],
	['9 de abril de 2024, 3:19:22 UTC', '2024-04-09T03:19:22.000Z'],
])('"%s" is an instant', (text, expected) => {
	for (const timezone of ['UTC', 'Asia/Tokyo']) {
		kk_date.config({ timezone });
		const date = new kk_date(text);
		expect([date.toISOString(), date.detected_format]).toEqual([expected, 'RFC2822']);
	}
	kk_date.config({ timezone: SYSTEM_TIMEZONE });
});

test('a word that is none in front of a time with a timezone is still invalid', () => {
	for (const text of [
		'August 23, 2024 foo 10:30:00 PM UTC',
		'9. April 2024 bis 03:19:22 UTC',
		'August 23, 2024 at 10:30:00 PM Foo',
		'2024 at 10:30 UTC',
	]) {
		expect(() => new kk_date(text)).toThrow('Invalid Date');
	}
});

describe('weekdays as people and other libraries write them', () => {
	const NOW = Date.UTC(2026, 11, 28, 12);
	beforeEach(() => jest.useFakeTimers({ now: NOW }));
	afterEach(() => {
		jest.useRealTimers();
		kk_date.config({ timezone: 'UTC', locale: 'en' });
	});
	const read = (text, options) => {
		try {
			return new kk_date(text, options).format('YYYY-MM-DD HH:mm').replace(' 00:00', '');
		} catch (error) {
			return error.message;
		}
	};

	// CLDR has "Tue", "Wed" and "Thu"
	test.each([
		['Tues Aug 20', '2026-08-20'],
		['Thurs, Aug 22', '2026-08-22'],
		['Thur 22 Aug', '2026-08-22'],
		['Weds, 21.08.24', '2024-08-21'],
		['Tues 8/20/24', '2024-08-20'],
		['Thurs 22 Aug 24 14:30', '2024-08-22 14:30'],
		['Tues, August 2024', '2024-08-01'],
		['20 August 2024 Tues', '2024-08-20'],
	])('"%s" is %s', (text, expected) => {
		expect(read(text)).toBe(expected);
	});

	test('strict knows which day they are', () => {
		expect(read('Tues, 20 August 2024', { strict: true })).toBe('2024-08-20');
		expect(read('Tues, 21 August 2024', { strict: true })).toBe('Invalid Date');
		expect(read('Thurs 22 Aug 2024', { strict: true })).toBe('2024-08-22');
		// they are no names of dddd or ddd
		expect(kk_date.isValid('Tues, 20.08.2024', 'ddd, DD.MM.YYYY', true)).toBe(false);
	});

	// Behind a date with a year of four digits, a short name needs no month of its own language, and its period does not matter
	test.each([
		['15 août 2023 mar', '2023-08-15'],
		['15 août 2023 mar.', '2023-08-15'],
		['19 mag 2023 ven.', '2023-05-19'],
		['19 mag 2023 ven', '2023-05-19'],
		['15 ago 2023 ter.', '2023-08-15'],
		['3 feb 2026 tis', '2026-02-03'],
		['14 jan 2026 ons', '2026-01-14'],
		['11 jan 2026 dom', '2026-01-11'],
		['3 März 2026 Di.', '2026-03-03'],
		['20 februar 2026 fre', '2026-02-20'],
		['14 jan ons 2026', '2026-01-14'],
		// of a language that is not common: the weekday has to be right
		['20 febreiro 2026 ven.', '2026-02-20'],
		['20 favrer 2026 ve', '2026-02-20'],
		['19 favrer 2026 ve', 'Invalid Date'],
		['15 Temmuz 2024 Sk', 'Invalid Date'],
		// a day with one digit
		['3 avril vendredi', '2026-04-03'],
		['3 Ocak Cumartesi', '2026-01-03'],
		// two names that start like the English March
		['3 mars mardi', '2026-03-03'],
		['3 marzo martes', '2026-03-03'],
		['14-mar-2023, mar', '2023-03-14'],
		['14/mar/2023 mar', '2023-03-14'],
	])('"%s" is %s', (text, expected) => {
		expect(read(text)).toBe(expected);
	});

	// (the languages in which it has the short names of CLDR, or nearly)
	test('what moment prints with "D MMM YYYY ddd" is read', () => {
		const wrong = [];
		let count = 0;
		for (const locale of ['sv', 'it', 'fr', 'tr', 'cs', 'fi', 'ru', 'el']) {
			require(`moment/locale/${locale}`);
			for (let day = 0; day < 730; day += 5) {
				const date = moment.utc(Date.UTC(2025, 0, 1 + day)).locale(locale);
				const text = date.format('D MMM YYYY ddd');
				count++;
				if (read(text) !== date.clone().locale('en').format('YYYY-MM-DD')) {
					wrong.push(`${locale} ${text}: ${read(text)}`);
				}
			}
		}
		moment.locale('en');
		expect(wrong).toEqual([]);
		expect(count).toBe(8 * 146);
	});
});

// "listopada" is October in Croatian and November in Polish: what the text ends with does not decide
// (some were refused with it, and in some a rare language had another month for the name: a list of dates has one behind each)
test('a comma at the end does not change what a text is', () => {
	const read = (text) => {
		try {
			return new kk_date(text).format('YYYY-MM');
		} catch (error) {
			return error.message;
		}
	};
	for (const [locale, expected] of [
		['pl', '2026-11'],
		['cs', '2026-11'],
		['hr', '2026-10'],
	]) {
		kk_date.config({ locale });
		for (const text of ['8 listopad 2026', '8 listopada 2026', 'listopad 2026']) {
			expect([locale, text, read(text), read(`${text},`)]).toEqual([locale, text, expected, expected]);
		}
	}
	kk_date.config({ locale: 'en' });
	for (const [text, expected] of [
		['8 listopad 2026', '2026-11'], // (two languages have it for November)
		['8 listopada 2026', '2026-11'],
		['23 août 2024', '2024-08'],
		['ven. 23 août 2024', '2024-08'],
		['ven 23 août 2024 10:30', '2024-08'],
		['Cuma, 23 Ağu 2024', '2024-08'],
		['Cum 23 Ağu 2024', '2024-08'],
		['Fri 23 Aug 2024', '2024-08'],
		['23.08.2024', '2024-08'],
		['2024-08-23 10:30', '2024-08'],
		['33 août 2024', 'Invalid Date'],
		['Rendez-vous', 'Invalid Date'],
	]) {
		expect([text, read(text), read(`${text},`)]).toEqual([text, expected, expected]);
	}
	jest.useFakeTimers({ now: Date.UTC(2026, 5, 15, 12) }); // (without a year, it is that of the clock)
	const withoutYear = ['23 août,', '23 Ağustos,', '23 August,'].map(read);
	jest.useRealTimers();
	expect(withoutYear).toEqual(Array(3).fill('2026-08'));
});

test('one comma: a text of many is refused, and at once', () => {
	expect(() => new kk_date('23 août 2024,,,')).toThrow(new Error('Invalid Date')); // (the names of all languages, once)
	const start = process.cpuUsage();
	for (const text of [','.repeat(90000), `23 août${','.repeat(90000)}`, `23 août${', '.repeat(45000)},`, '23 août 2024,,', '23 août 2024 ,']) {
		expect(() => new kk_date(text)).toThrow(new Error('Invalid Date'));
	}
	expect(process.cpuUsage(start).user / 1000).toBeLessThan(3000); // (20 ms)
});

// parseStringInput() is called again for these: what the text in front of it was read with must not count
test('a text does not depend on the one that was read before', () => {
	const texts = ['pet. 23 kolovoza 2024', 'ven. 23 août 2024', 'Cuma 23 Ağustos 2024', '23 de agosto de 2024', '2024年8月23日', 'Kam. 2024'];
	const read = (text) => {
		try {
			return new kk_date(text).toISOString();
		} catch (error) {
			return error.message;
		}
	};
	const alone = texts.map((text) => {
		read('2024-08-23');
		return read(text);
	});
	expect(alone.slice(0, 5)).toEqual(Array(5).fill('2024-08-23T00:00:00.000Z'));
	for (const before of texts) {
		expect([before, texts.map((text) => [read(before), read(text)][1])]).toEqual([before, alone]);
	}
});

// "mar" is Tuesday in French, Spanish, Italian and Romanian, and March in three of them
describe('a weekday between the month and the year, with a time behind it', () => {
	beforeEach(() => kk_date.config({ timezone: 'UTC', locale: 'en' }));

	test.each([
		['mars', 'lun.', 'mar.'],
		['mars', 'lundi', 'mardi'],
		['marzo', 'lun', 'mar'],
		['marzo', 'lunes', 'martes'],
		['martie', 'lun.', 'mar.'],
	])('%s: %s and %s', (month, monday, tuesday) => {
		for (const [time, expected] of [
			['4:16 AM', '04:16'],
			['4:16 PM', '16:16'],
			['10:30', '10:30'],
			['10:30 UTC', '10:30'],
		]) {
			// 5 March 1990 was a Monday
			for (const [day, weekday] of [
				[5, monday],
				[6, tuesday],
			]) {
				const text = `${day} ${month} ${weekday} 1990 ${time}`;
				expect(read(text)).toBe(`1990-03-0${day}`);
				expect(`${text} = ${new kk_date(text).tz('UTC').format('YYYY-MM-DD HH:mm')}`).toBe(`${text} = 1990-03-0${day} ${expected}`);
			}
		}
	});

	test('a word that is a month as well has to be the weekday of the date', () => {
		// 7 March 1990 was a Wednesday, 6 January a Saturday ("jan" and "mar" are January and Tuesday in Albanian)
		for (const text of ['7 marzo mar 1990 4:16 AM', '6 Jan Mar 1990 4:16 AM', '6 May Mar 1990 10:30 UTC', '6 Dec Mar 1990 4:16 AM']) {
			expect(`${text} ${read(text)}`).toBe(`${text} Invalid Date`);
		}
	});

	test('two months are no date there either', () => {
		for (const text of [
			'6 Jan Mar 1990 4:16 AM',
			'6 marzo mayo 1990 4:16 AM',
			'6 May Mar 1990 10:30 UTC',
			'Jan - Mar 1990 4:16 AM',
			'6 mars avril 1990 4:16 PM',
		]) {
			expect(`${text} ${read(text)}`).toBe(`${text} Invalid Date`);
		}
	});
});

describe('a short month that is another one in English', () => {
	// "Jan" is June in Sesotho, "Mar" May in Teso, "may" November in Basaa and October in Duala. The texts are those of Intl, or have its names
	// (Node.js 22.0 does not have all of them: Intl answers in the language of the system then)
	const LANGUAGES = ['st', 'teo', 'bas', 'dua'].filter((language) => Intl.DateTimeFormat.supportedLocalesOf([language]).length > 0);
	const read = (text, options) => {
		try {
			return new kk_date(text, { timezone: 'UTC', ...options }).toISOString().slice(0, 16);
		} catch (error) {
			return error.message;
		}
	};
	afterEach(() => {
		kk_date.config({ locale: 'en' });
		kk_date.caching({ status: false });
	});

	test.each(LANGUAGES)('is that of the global language: %s', (locale) => {
		kk_date.config({ locale });
		const format = (options) => new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC', calendar: 'gregory' });
		const wrong = [];
		let short = 0;
		for (let month = 0; month < 12; month++) {
			for (const day of [3, 23]) {
				const date = new Date(Date.UTC(2024, month, day));
				const name = format({ month: 'short', day: 'numeric' })
					.formatToParts(date)
					.find(({ type }) => type === 'month').value;
				short += /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)$/i.test(name);
				const iso = date.toISOString().slice(0, 10);
				for (const [text, expected] of [
					[format({ dateStyle: 'medium' }).format(date), `${iso}T00:00`],
					[`2024 ${name} ${day}`, `${iso}T00:00`],
					[`${name} ${day}, 2024`, `${iso}T00:00`],
					[`${day}-${name}-2024`, `${iso}T00:00`],
					[`${day} ${name} 2024 10:30`, `${iso}T10:30`],
					[`2024 ${name} ${day} 10:30`, `${iso}T10:30`],
				]) {
					for (const strict of [false, true]) {
						if (read(text, { strict }) !== expected) {
							wrong.push(`${text}, strict ${strict}: ${read(text, { strict })}, not ${expected}`);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(short).toBeGreaterThan(0);
	});

	test('but not in the texts of programs, which are English and have a timezone, nor in another language', () => {
		// (Sesotho is new in Intl: the first of these languages this engine has, with its month and the one English calls so)
		const [locale, name, own, english] = [
			['st', 'Jan', '06', '01'],
			['teo', 'Mar', '05', '03'],
		].find(([language]) => Intl.DateTimeFormat.supportedLocalesOf(language).length > 0);
		kk_date.config({ locale });
		const instant = new Date(`2024-${english}-23T10:30:00Z`);
		expect(read(instant.toUTCString())).toBe(`2024-${english}-23T10:30`);
		expect(read(instant.toString())).toBe(`2024-${english}-23T10:30`);
		expect(read(`2024 ${name} 23 10:30`)).toBe(`2024-${own}-23T10:30`);
		// with the word of another language, the month is of this language, too
		for (const text of [`Tue ${name} 23 2024`, `Dienstag 23 ${name} 2024`, `Date: ${name} 23, 2024`, `${name} 23, 2024, Tuesday`]) {
			expect([text, read(text)]).toEqual([text, `2024-${english}-23T00:00`]);
		}
		const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2024, +own - 1, 23));
		expect(read(`${weekday}, 23 ${name} 2024`)).toBe(`2024-${own}-23T00:00`);
		expect(read(`${name} 23, 2024 10:30 AM`)).toBe(`2024-${own}-23T10:30`);
		// the same text, kept by caching() for one language
		kk_date.caching({ status: true });
		for (const [language, month] of [
			['en', english],
			[locale, own],
			['tr', english],
			[locale, own],
			['en', english],
		]) {
			kk_date.config({ locale: language });
			const text = `${name} 23, 2024`;
			expect([language, read(text), read(text)]).toEqual([language, `2024-${month}-23T00:00`, `2024-${month}-23T00:00`]);
		}
	});
});

// "ཟླ་༡" is in "ཟླ་༡༠" is in "སྤྱི་ཟླ་༡༠པ་": with more than nine such names in a text it was invalid, though format() had printed it
test('two dates in Dzongkha and Tibetan are valid for the template they were printed with', () => {
	const wrong = [];
	let longest = 0;
	for (const [language, template] of [
		['dz', 'dddd ddd dd MMMM MMM'],
		['bo', 'dddd, D MMMM YYYY - dddd, D MMMM YYYY'],
		['de', 'dddd ddd dd MMMM MMM'],
	]) {
		for (let month = 1; month <= 12; month++) {
			for (let day = 1; day <= 7; day++) {
				const text = new kk_date(Date.UTC(2024, month - 1, day)).config({ locale: language }).format(template);
				longest = Math.max(longest, text.length);
				if (!kk_date.isValid(text, template)) {
					wrong.push(`${language}: ${text}`);
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(longest).toBeLessThan(128);
});

// (behind a date and in front of one: see above)
test('Tues, Weds, Thur and Thurs are weekdays with the format dddd, too', () => {
	for (const [name, weekday] of [
		['Tues', 'Tuesday'],
		['Weds', 'Wednesday'],
		['Thur', 'Thursday'],
		['Thurs', 'Thursday'],
	]) {
		expect(`${name}: ${new kk_date(name, 'dddd').format('dddd')}`).toBe(`${name}: ${weekday}`);
	}
	expect(() => new kk_date('Tuesd', 'dddd')).toThrow('Invalid format ! dddd !');
});

// "jeu." is Thursday in French: "17 août 2023 jeu" was no date. ("mar", "ven" and others were known without a period from Italian)
test('the period of a short weekday behind a date can be missing, in every common language that has one', () => {
	const wrong = [];
	const names = new Set();
	for (const language of common_languages) {
		const namesOf = (options) => new Intl.DateTimeFormat(language, { ...options, calendar: 'gregory', timeZone: 'UTC' });
		const parts = namesOf({ day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(Date.UTC(2023, 7, 17));
		const august = parts.find(({ type }) => type === 'month').value;
		for (let day = 14; day < 21; day++) {
			const weekday = namesOf({ weekday: 'short' }).format(Date.UTC(2023, 7, day));
			if (!/^\p{L}+\.$/u.test(weekday) || !/^\p{L}+$/u.test(august)) {
				continue;
			}
			names.add(weekday);
			for (const locale of ['en', language]) {
				kk_date.config({ locale });
				for (const text of [`${day} ${august} 2023 ${weekday}`, `${day} ${august} 2023 ${weekday.slice(0, -1)}`]) {
					let read;
					try {
						read = new kk_date(text, { strict: true }).format('YYYY-MM-DD');
					} catch (error) {
						read = error.message;
					}
					if (read !== `2023-08-${day}`) {
						wrong.push(`${locale} ${text}: ${read}`);
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect([...names]).toEqual(expect.arrayContaining(['jeu.', 'sam.', 'dim.']));
	expect(names.size).toBeGreaterThan(79);
});
