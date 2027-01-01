const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { iso6391_languages } = require('../constants');

// Texts that have a name or a number of a date and are none, or not the one they look like: ranges of months, codes, counted things, scores, and
// labels in front of a date. In 5.2.0 all of them were refused, or (the labels) read. The twin next to each of them is a date and has to be read.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const YEAR = 2026;
const INVALID = 'Invalid Date';

beforeEach(() => {
	jest.useFakeTimers({ now: Date.UTC(YEAR, 5, 15, 12) });
	kk_date.config({ timezone: 'UTC', locale: 'en' });
});

afterEach(() => {
	jest.useRealTimers();
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const read = (text, options) => {
	try {
		return new kk_date(text, options).format('YYYY-MM-DD HH:mm').replace(' 00:00', '');
	} catch (error) {
		return error.message;
	}
};
const readIn = (locale, texts, options) => {
	kk_date.config({ locale });
	return texts.map((text) => [text, read(text, options)]);
};
const allInvalid = (texts) => texts.map((text) => [text, INVALID]);

const UNSPACED = /[\u0e00-\u109f\u1780-\u17ff\u2e80-\udfff]/;
const COMMON = Object.keys(iso6391_languages).filter((language) => Intl.DateTimeFormat.supportedLocalesOf([language]).length > 0);

// The names of the months in a date, as Intl prints them
const monthsOf = (language, month) => {
	const format = new Intl.DateTimeFormat(language, {
		day: 'numeric',
		month,
		year: 'numeric',
		calendar: 'gregory',
		numberingSystem: 'latn',
		timeZone: 'UTC',
	});
	return Array.from({ length: 12 }, (_, i) => format.formatToParts(Date.UTC(2024, i, 5)).find(({ type }) => type === 'month').value);
};

describe('an abbreviation that is another month for somebody else', () => {
	// With lc_time_names = 'fr_FR', MySQL 5.7 has "jun" for June and "jui" for July: DATE_FORMAT('2024-07-05', '%d %b %Y') is "05 jui 2024".
	// CLDR has "jui." for June in Morocco
	test('"jui" in French', () => {
		const texts = ['5 jui 2024', '5 jui. 2024', 'JUI-2024', '5 jui', '5-jui-24', "jui '24", '10:30, 5 jui 2024'];
		for (const locale of ['fr', 'fr-FR', 'fr-CA', 'fr-BE', 'en']) {
			expect([locale, readIn(locale, texts)]).toEqual([locale, allInvalid(texts)]);
		}
		expect(kk_date.isValid('05 jui 2024', 'DD MMM YYYY', true)).toBe(false);
		expect(readIn('fr-MA', ['5 jui. 2024', '5 jui 2024'])).toEqual([
			['5 jui. 2024', '2024-06-05'],
			['5 jui 2024', '2024-06-05'],
		]);
	});

	test('the other names MySQL has in French are read', () => {
		const names = ['jan', 'fév', 'mar', 'avr', 'mai', 'jun', null, 'aoû', 'sep', 'oct', 'nov', 'déc'];
		kk_date.config({ locale: 'fr' });
		const days = names.map((name, i) => (name === null ? null : [name, read(`5 ${name} 2024`), `2024-${String(i + 1).padStart(2, '0')}-05`]));
		// ("aoû" is in no table)
		expect(days.filter((day) => day !== null && day[1] !== day[2]).map(([name, day]) => [name, day])).toEqual([['aoû', INVALID]]);
	});

	test('"Set" in Spanish, where only Peru calls September so', () => {
		const texts = ['Set 1', 'Set 2', 'SET-05', 'SET05', 'Set-2024', 'Set 1 (6-4)'];
		expect(readIn('es', texts)).toEqual(allInvalid(texts));
		expect(readIn('es', ['5 set 2024', '5 set. 2024', '5 setiembre 2024', 'setiembre 2024'])).toEqual([
			['5 set 2024', '2024-09-05'],
			['5 set. 2024', '2024-09-05'],
			['5 setiembre 2024', '2024-09-05'],
			['setiembre 2024', '2024-09-01'],
		]);
		expect(readIn('es-PE', ['Set-2024'])).toEqual([['Set-2024', '2024-09-01']]);
	});
});

describe('a month and a number', () => {
	const ENGLISH = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

	// Excel and its number format "mmm-yy" (17 of the built-in ones, ECMA-376 18.8.30) write August 2024 as "août-24" in French and "ago-24" in Spanish
	// and Italian. Where the day is in front of the month, nobody writes the 24th like that. ("Aug-24" is the 24th, as for Date: see the guide)
	test('"août-24" is August 2024 for Excel, and never the 24th', () => {
		const texts = {
			fr: ['août-24', 'déc-24', 'févr-24', 'avr/24', 'août24'],
			es: ['ago-24', 'ene-24', 'dic-24', 'abr/24'],
			it: ['ago-24', 'gen-24', 'dic/24', 'GEN5', 'Gen5'],
			pt: ['ago/24', 'out/24', 'dez/24', 'OUT-05'],
			nl: ['okt-24', 'mei-24', 'mrt-24'],
			de: ['Okt-24', 'Dez-24', 'Mrz-24', 'März-24'],
			tr: ['Ağu-24', 'Eki-24', 'KAS-05', 'KAS05', 'Kasım-23', 'Kasım-23 (not)', 'Kasım-23 10:30'],
			pl: ['paź-24', 'sie-24'],
			ru: ['октябрь-24', 'мая-24'],
			ja: ['8月-24', '8月/24'],
			vi: ['tháng 8-24', 'tháng 8/24'],
		};
		for (const [locale, list] of Object.entries(texts)) {
			expect([locale, readIn(locale, list)]).toEqual([locale, allInvalid(list)]);
		}
		expect(readIn('fr', ['24-août', '24/août', '24 août', 'août-2024', '24-août-24'])).toEqual([
			['24-août', `${YEAR}-08-24`],
			['24/août', `${YEAR}-08-24`],
			['24 août', `${YEAR}-08-24`],
			['août-2024', '2024-08-01'],
			['24-août-24', '2024-08-24'],
		]);
	});

	test('in every common language, with a hyphen, a slash and nothing in between', () => {
		const wrong = [];
		let count = 0;
		for (const language of COMMON) {
			kk_date.config({ locale: language });
			for (const [i, name] of [...monthsOf(language, 'long'), ...monthsOf(language, 'short')].entries()) {
				const month = i % 12;
				// (names that begin like the English one were always read like this, and "8月24" is the 24th in Chinese and Japanese)
				if (!/^\p{L}[\p{L}\p{M}.]*$/u.test(name) || ENGLISH.includes(name.slice(0, 3).toLowerCase())) {
					continue;
				}
				count++;
				// (Thai, Burmese and others have no spaces)
				const glued = UNSPACED.test(name) ? [] : [`${name.replace(/\.$/, '')}24`, `24${name}`];
				const texts = [`${name}-24`, `${name}/24`, ...glued];
				wrong.push(...texts.map((text) => [language, text, read(text)]).filter(([, , day]) => day !== INVALID));
				const day = read(`24-${name}`);
				if (day !== `${YEAR}-${String(month + 1).padStart(2, '0')}-24`) {
					wrong.push([language, `24-${name}`, day]);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(900);
	});

	// "3 dece" are three children in Serbian, "5 nove" (poruke) five new messages in Croatian and Slovenian, and "3DES" is a cipher
	test('counted things and codes', () => {
		for (const locale of ['en', 'sr', 'hr', 'sl', 'bs', 'it', 'hu']) {
			const texts = ['3 dece', '5 nove', '12 nove', '5 marc', '5 octo'];
			expect([locale, readIn(locale, texts)]).toEqual([locale, allInvalid(texts)]);
		}
		expect(readIn('id', ['3DES', 'DES3', '5MEI'])).toEqual(allInvalid(['3DES', 'DES3', '5MEI']));
		expect(readIn('en', ['5 Octo 2024', '5 dec', '5 Nov', '5 November'])).toEqual([
			['5 Octo 2024', '2024-10-05'],
			['5 dec', `${YEAR}-12-05`],
			['5 Nov', `${YEAR}-11-05`],
			['5 November', `${YEAR}-11-05`],
		]);
	});
});

describe('two months', () => {
	// "Ara" is December in Turkish and Wednesday in Bambara, "sht" September and Saturday in Albanian, "Meurzh" March and Tuesday in Breton
	test('one of them is a weekday as well, in this or in another language', () => {
		const texts = [
			'Ara-Oca 2024',
			'Ara/Oca 2024',
			'Ara-Oca-2024',
			'Ara 5-Oca 10',
			'Ara 23-Oca 24',
			'Ara-24 Oca-24',
			'Ara, Oca-2024',
			'Ara 5-Oca-2024',
		];
		expect(readIn('tr', texts)).toEqual(allInvalid(texts));
		// ("Mar" and "May" are English as well: these were read in 5.2.0)
		const withEnglish = ['Ara-Mar 2024', 'Ara - Mar 2024', 'Ara/May 2024', 'Ara 5-Mar 10'];
		expect(readIn('tr', withEnglish)).toEqual(allInvalid(withEnglish));
		expect(readIn('en', ['Ara-Şub 2024', 'Ara 5-Ağu 10'])).toEqual(allInvalid(['Ara-Şub 2024', 'Ara 5-Ağu 10']));
		expect(readIn('sq', ['sht-tet 2024'])).toEqual(allInvalid(['sht-tet 2024']));
		expect(readIn('br', ['Meurzh-Ebrel 2024', 'Meurzh 5-Ebrel 10'])).toEqual(allInvalid(['Meurzh-Ebrel 2024', 'Meurzh 5-Ebrel 10']));
	});

	test('but a weekday next to a whole date is one', () => {
		expect(readIn('br', ['Meurzh 16-Ebrel-2024'], { strict: true })).toEqual([['Meurzh 16-Ebrel-2024', '2024-04-16']]);
		expect(readIn('es', ['mar 16-abr-2024'], { strict: true })).toEqual([['mar 16-abr-2024', '2024-04-16']]);
		expect(readIn('es', ['mar 17-abr-2024'], { strict: true })).toEqual(allInvalid(['mar 17-abr-2024']));
		expect(readIn('id', ['Sen 15-Apr-2024', 'Sen 6-Mei-2024'])).toEqual([
			['Sen 15-Apr-2024', '2024-04-15'],
			['Sen 6-Mei-2024', '2024-05-06'],
		]);
	});

	test('in every common language', () => {
		const wrong = [];
		let count = 0;
		const notations = [
			(a, b) => `${a}-${b} 2024`,
			(a, b) => `${a}/${b} 2024`,
			(a, b) => `${a}-${b}-2024`,
			(a, b) => `${a} 5-${b} 10`,
			(a, b) => `${a}-24 ${b}-24`,
			(a, b) => `${a}2024-${b}2024`,
		];
		for (const language of COMMON) {
			kk_date.config({ locale: language });
			for (const names of [monthsOf(language, 'long'), monthsOf(language, 'short')]) {
				if (!names.every((name) => /\p{L}/u.test(name))) {
					continue;
				}
				for (let i = 0; i < 132; i++) {
					const [first, second] = [Math.floor(i / 11), (Math.floor(i / 11) + 1 + (i % 11)) % 12];
					const text = notations[count++ % notations.length](names[first], names[second]);
					if (read(text) !== INVALID) {
						wrong.push([language, text, read(text)]);
					}
				}
			}
		}
		// ("sht" is September and Saturday in Albanian)
		expect(wrong.filter(([language, text]) => !(language === 'sq' && text.startsWith('sht')))).toEqual([]);
		expect(count).toBeGreaterThan(18000);
	});

	// "7-8月" is July and August, "1-3월" the first quarter
	test('as numbers with one name', () => {
		for (const [locale, month] of [
			['ja', '月'],
			['zh', '月'],
			['zh-TW', '月'],
			['ko', '월'],
		]) {
			const texts = ['7-8', '1-3', '10-12', '5-10', '7/8', '07-08'].flatMap((months) => [
				`${months}${month}`,
				`${months}${month} 2024`,
				`2024 ${months}${month}`,
				`2024/${months}${month}`,
				`${months}${month} (x)`,
			]);
			expect([locale, readIn(locale, texts)]).toEqual([locale, allInvalid(texts)]);
			expect(readIn(locale, [`17-8${month}-2026`, `2025-12${month}-01`, `2024/8${month}/23`])).toEqual([
				[`17-8${month}-2026`, '2026-08-17'],
				[`2025-12${month}-01`, '2025-12-01'],
				[`2024/8${month}/23`, '2024-08-23'],
			]);
		}
		const texts = ['tháng 7-8', 'tháng 7-8/2024', 'tháng 7-8 2024', 'tháng 10-12/2024', '2024 tháng 7-8', 'tháng 7/8'];
		expect(readIn('vi', texts)).toEqual(allInvalid(texts));
		expect(readIn('vi', ['tháng 8-17-2026', '2024-tháng 10-05', 'tháng 8/2024', '5-tháng 10 2024'])).toEqual([
			['tháng 8-17-2026', '2026-08-17'],
			['2024-tháng 10-05', '2024-10-05'],
			['tháng 8/2024', '2024-08-01'],
			['5-tháng 10 2024', '2024-10-05'],
		]);
	});
});

// (the abbreviations of eras: see other-eras.test.js for those that make a date invalid)
describe('a word in front of a date that is an era somewhere, and an everyday word here', () => {
	test('"before" in Hebrew, "for example" in Greek, the city of Qom', () => {
		const texts = {
			he: ['לפני 23.08.2024', 'לפני 2024-08-23', 'נוצרו לפני 23.08.2024'],
			el: ['π.χ. 23.08.2024', 'π.χ. 2024-08-23', 'Π.χ. 23.08.2024', 'πχ. 23.08.2024', 'ημερομηνία, π.χ. 23.08.2024'],
			fa: ['قم 23.08.2024', 'قم 2024-08-23'],
			ar: ['قم 23.08.2024'],
			tr: ['MÖ 23.08.2024'],
		};
		for (const [locale, list] of Object.entries(texts)) {
			expect(readIn(locale, list)).toEqual(list.map((text) => [text, '2024-08-23']));
			expect(readIn(locale, list, { strict: true })).toEqual(list.map((text) => [text, '2024-08-23']));
		}
		for (const locale of ['el', 'en']) {
			expect(readIn(locale, ['π.χ. 29.05.1453'])).toEqual([['π.χ. 29.05.1453', '1453-05-29']]);
		}
	});

	test('the era itself makes a date invalid', () => {
		expect(readIn('el', ['π.Χ. 23.08.1200', 'προ Χριστού 23.08.2024'])).toEqual(allInvalid(['π.Χ. 23.08.1200', 'προ Χριστού 23.08.2024']));
		expect(readIn('he', ['לפנה״ס 23.08.1200', 'לפני הספירה 23.08.2024'])).toEqual(allInvalid(['לפנה״ס 23.08.1200', 'לפני הספירה 23.08.2024']));
		expect(readIn('fa', ['ق.م. 23.08.1200'])).toEqual(allInvalid(['ق.م. 23.08.1200']));
		expect(readIn('tr', ['MÖ 23.08.1200', 'Milattan Önce 23.08.2024'])).toEqual(allInvalid(['MÖ 23.08.1200', 'Milattan Önce 23.08.2024']));
	});
});

// An abbreviation is read without its period, also in another language ("15 janv 2024"), unless it is a word or a name there
describe('an abbreviation that is an everyday word without its period', () => {
	test('the months of Ukrainian, Kazakh and Chuvash in Russian', () => {
		// a sheet, of herbs, a sickle, of heaps, of lime trees; there, of mothers; of bunks
		const words = ['лист', 'трав', 'серп', 'груд', 'лип', 'там', 'мам', 'нар'];
		for (const locale of ['ru', 'en', 'bg']) {
			const texts = words.flatMap((word) => [
				`5 ${word}`,
				`5 ${word} 2024`,
				`${word[0].toUpperCase()}${word.slice(1)} 2024`,
				`${word}-2024`,
				`${word}2024`,
			]);
			expect([locale, readIn(locale, texts)]).toEqual([locale, allInvalid(texts)]);
		}
	});

	test('they are read with it, with a format, and in their own language', () => {
		expect(readIn('ru', ['5 лист. 2024', '5 трав. 2024', '5 серп. 2024', '15 жовт 2024', '15 нояб 2024'])).toEqual([
			['5 лист. 2024', '2024-11-05'],
			['5 трав. 2024', '2024-05-05'],
			['5 серп. 2024', '2024-08-05'],
			['15 жовт 2024', '2024-10-15'],
			['15 нояб 2024', '2024-11-15'],
		]);
		expect(new kk_date('05 лист 2024', 'DD MMM YYYY').format('YYYY-MM-DD')).toBe('2024-11-05');
		expect(readIn('uk', ['5 лист 2024', '5 трав', 'лист-2024'])).toEqual([
			['5 лист 2024', '2024-11-05'],
			['5 трав', `${YEAR}-05-05`],
			['лист-2024', '2024-11-01'],
		]);
		expect(readIn('be', ['5 трав 2024'])).toEqual([['5 трав 2024', '2024-05-05']]); // (as Moment.js writes it)
	});

	test('Gwen, which is September in Breton', () => {
		const texts = ['Gwen 2024', '5 Gwen 2024', 'Gwen-2024', "Gwen '24", 'Gwen/2024'];
		expect(readIn('en', texts)).toEqual(allInvalid(texts));
		expect(readIn('br', ['5 Gwen 2024'])).toEqual([['5 Gwen 2024', '2024-09-05']]);
	});
});

test('the score of a match in front of a date is no time', () => {
	const scores = [
		'3:2, 2024-08-23',
		'2:1 (1:0) 23.08.2024',
		'3:2 (n.V.) 23.08.2024',
		'2:1 (1:0) 23 Ağustos 2024',
		'3:2 23.08.2024',
		'3:2 23 août 2024',
	];
	for (const locale of ['en', 'de', 'tr', 'fr']) {
		expect([locale, readIn(locale, scores)]).toEqual([locale, allInvalid(scores)]);
	}
	expect(readIn('tr', ['9:05, 2024-08-23', '10:30, 2024-08-23', '9:05 (UTC) 23 Ağustos 2024', '(Cuma) 23 Ağustos 2024 10:30'])).toEqual([
		['9:05, 2024-08-23', '2024-08-23 09:05'],
		['10:30, 2024-08-23', '2024-08-23 10:30'],
		['9:05 (UTC) 23 Ağustos 2024', '2024-08-23 09:05'],
		['(Cuma) 23 Ağustos 2024 10:30', '2024-08-23 10:30'],
	]);
});

// (23 August 2024 was a Friday)
describe('a remark or a label that is a weekday in a rare language, with strict', () => {
	const strict = { strict: true };

	test('"yes" and "weeks" in Russian, "you" in Czech, "close to" in Vietnamese, a name and a country', () => {
		const texts = {
			ru: ['23.08.2024 (да)', '23.08.2024 (Да)', 'Оплачено: да 23.08.2024', '23.08.2024 (нед)', '23.08.2024 (нед.)'],
			cs: ['Zveme vás 23.08.2024', '23.08.2024 (vás)'],
			vi: ['Ngay sát 23.08.2024'],
			en: ['24.08.2024 (Gwen)', '24 Aug 2024 (Gwen)', '23.08.2024 (Dominica)', '23 Aug 2024 (Dominica)'],
		};
		for (const [locale, list] of Object.entries(texts)) {
			expect(readIn(locale, list, strict)).toEqual(list.map((text) => [text, text.startsWith('24') ? '2024-08-24' : '2024-08-23']));
		}
	});

	test('they are compared in their own language', () => {
		expect(readIn('mn', ['23.08.2024 (Да)', '26.08.2024 (Да)'], strict)).toEqual([
			['23.08.2024 (Да)', INVALID],
			['26.08.2024 (Да)', '2024-08-26'],
		]);
		expect(readIn('cy', ['24.08.2024 (Gwen)', '23.08.2024 (Gwen)'], strict)).toEqual([
			['24.08.2024 (Gwen)', INVALID],
			['23.08.2024 (Gwen)', '2024-08-23'],
		]);
		expect(readIn('en', ['23.08.2024 (Monday)', '23.08.2024 (Mon)', '23.08.2024 (lundi)'], strict)).toEqual(
			allInvalid(['23.08.2024 (Monday)', '23.08.2024 (Mon)', '23.08.2024 (lundi)']),
		);
	});
});
