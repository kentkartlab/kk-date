const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en' });
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
	moment.locale('en');
});

// The names Intl does not give the way format() needs them. The expected ones come from moment, from other options of
// Intl, or from the data of CLDR 48 (written out where Intl cannot be asked for them).
const MONTHS = Array.from({ length: 12 }, (_, month) => new Date(Date.UTC(2024, month, 15)));
const WEEK = Array.from({ length: 7 }, (_, day) => new Date(Date.UTC(2024, 7, 25 + day))); // Sunday 25 August 2024 first
const show = (date, locale, template) => new kk_date(date).config({ locale }).format(template);
const intl = (date, locale, options) => new Intl.DateTimeFormat(locale, { calendar: 'gregory', timeZone: 'UTC', ...options }).format(date);
const monthPart = (date, locale, options) =>
	new Intl.DateTimeFormat(locale, { calendar: 'gregory', timeZone: 'UTC', ...options }).formatToParts(date).find(({ type }) => type === 'month')
		.value;
const inMoment = (date, locale, template) => {
	require(`moment/locale/${locale}`);
	return moment.utc(date).locale(locale).format(template);
};
const read = (...args) => {
	try {
		return new kk_date(...args).format('YYYY-MM-DD');
	} catch (error) {
		return error.message;
	}
};

const LETTERS = [...'abcdefghijklmnopqrstuvwxyz'];
const CODES = LETTERS.flatMap((a) => LETTERS.flatMap((b) => [a + b, ...LETTERS.map((c) => a + b + c)]));
const LANGUAGES = [...new Set(Intl.DateTimeFormat.supportedLocalesOf(CODES))];
const VARIANTS = [
	'pt-PT',
	'pt-BR',
	'kk-CN',
	'hi-Latn',
	'ks-Deva',
	'sd-IN',
	'tr-TR',
	'TR',
	'ar-EG-u-nu-latn',
	'zh-Hant',
	'de-AT',
	'ff-Adlm',
	'yue-CN',
];

test('there are enough languages to say something about', () => {
	expect(LANGUAGES.length).toBeGreaterThan(200);
	expect(Intl.DateTimeFormat.supportedLocalesOf(VARIANTS)).toHaveLength(VARIANTS.length);
});

describe('a month that stands alone', () => {
	test('in Greek is the nominative, like in moment and in front of a year in Intl', () => {
		for (const date of MONTHS) {
			for (const template of ['MMMM', 'MMMM YYYY', 'YYYY MMMM', 'MMMM, DD.MM.YYYY']) {
				expect(show(date, 'el', template)).toBe(inMoment(date, 'el', template));
			}
			expect(show(date, 'el-CY', 'MMMM YYYY')).toBe(intl(date, 'el', { month: 'long', year: 'numeric' }));
			for (const template of ['D MMMM', 'DD MMMM YYYY', 'dddd, DD MMMM YYYY']) {
				expect(show(date, 'el', template)).toBe(inMoment(date, 'el', template));
			}
			expect(show(date, 'el', 'MMMM D')).toBe(`${monthPart(date, 'el', { day: 'numeric', month: 'long' })} 15`);
		}
		expect(show(MONTHS[0], 'el', 'MMMM YYYY')).toBe('Ιανουάριος 2024');
	});

	test('in every other language is the one Intl prints alone', () => {
		const others = new Set();
		for (const locale of [...LANGUAGES, ...VARIANTS]) {
			for (const date of MONTHS) {
				if (show(date, locale, 'MMMM') !== intl(date, locale, { month: 'long' })) {
					others.add(locale);
				}
			}
		}
		expect([...others]).toEqual(['el']);
	});

	test('is read back in Greek', () => {
		for (const locale of ['el', 'en']) {
			for (const [i, date] of MONTHS.entries()) {
				const text = intl(date, 'el', { month: 'long', year: 'numeric' });
				kk_date.config({ locale });
				const expected = `2024-${String(i + 1).padStart(2, '0')}-01`;
				expect([text, read(text), read(text, 'MMMM YYYY'), kk_date.isValid(text, 'MMMM YYYY', true)]).toEqual([text, expected, expected, true]);
			}
		}
	});
});

// CLDR has two names for a weekday, one that stands alone and one next to other fields. In most languages they are the same.
describe('the full name of a weekday in a date', () => {
	const FULL = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
	const inDate = (date, locale) =>
		new Intl.DateTimeFormat(locale, { calendar: 'gregory', timeZone: 'UTC', ...FULL }).formatToParts(date).find(({ type }) => type === 'weekday')
			.value;
	const IN_DATES = ['dddd, D MMMM', 'dddd, DD MMMM YYYY', 'DD MMMM YYYY dddd', 'YYYY-MM-DD dddd', 'D dddd', 'Do dddd', 'dddd HH:mm', 'dddd h:mm A'];
	IN_DATES.push('W dddd', '[x] dddd [y] YY', 'dddd MMMM', 'dddd dddd D', 'ddd dddd Q', 'dddd Z');
	const ALONE = ['dddd', '[Šodien ir] dddd', 'dddd.', 'dddd [D MMMM]', 'dddd dddd', 'ddd, dddd', 'dddd (dd)'];
	const wordOf = (date, locale, template) => show(date, locale, template.replace('dddd', '[<]dddd[>]')).split('<')[1].split('>')[0];

	test('is in small letters in Latvian, Mongolian and Turkmen, as Intl writes it there, and has a capital alone', () => {
		for (const [locale, alone, small] of [
			['lv', 'Pirmdiena', 'pirmdiena'],
			['mn', 'Даваа', 'даваа'],
			['tk', 'Duşenbe', 'duşenbe'],
		]) {
			const monday = WEEK[1];
			expect([intl(monday, locale, { weekday: 'long' }), inDate(monday, locale)]).toEqual([alone, small]);
			expect(IN_DATES.map((template) => [template, wordOf(monday, locale, template)])).toEqual(IN_DATES.map((template) => [template, small]));
			expect(ALONE.map((template) => [template, wordOf(monday, locale, template)])).toEqual(ALONE.map((template) => [template, alone]));
		}
		const first = new Date(Date.UTC(2024, 0, 1));
		expect(['dddd, D. MMMM', 'dddd D', 'YYYY dddd', 'ddddD', 'dddd'].map((template) => show(first, 'lv', template))).toEqual([
			'pirmdiena, 1. janvāris',
			'pirmdiena 1',
			'2024 pirmdiena',
			'pirmdiena1',
			'Pirmdiena',
		]);
	});

	test('is the word that stands alone in every language, with the capitals it has in a date', () => {
		const wrong = [];
		const small = new Set();
		for (const locale of [...LANGUAGES, ...VARIANTS]) {
			for (const date of WEEK) {
				const [alone, other] = [intl(date, locale, { weekday: 'long' }), inDate(date, locale)];
				// (another word or spelling, as "Ọjọ́ Ajé" for "Ajé" in Yoruba, is not taken: the name alone is right in both places)
				const expected = other.toLowerCase() === alone.toLowerCase() ? other : alone;
				if (expected !== alone) {
					small.add(locale);
				}
				const found = [wordOf(date, locale, 'dddd'), wordOf(date, locale, 'dddd, D MMMM YYYY')];
				if (found[0] !== alone || found[1] !== expected) {
					wrong.push([locale, alone, expected, ...found]);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect([...small]).toEqual(expect.arrayContaining(['lv', 'mn', 'tk']));
	});

	test('both spellings are read and valid, in a date and alone', () => {
		const wrong = [];
		for (const locale of ['lv', 'mn', 'tk', 'os']) {
			for (const global of [locale, 'en', 'de']) {
				for (const date of WEEK) {
					const day = date.toISOString().slice(0, 10);
					kk_date.config({ locale: global });
					const [alone, rest] = [show(date, locale, 'dddd'), show(date, locale, 'DD MMMM YYYY')];
					for (const name of [alone, alone.toLowerCase(), inDate(date, locale)]) {
						const text = `${name}, ${rest}`;
						const template = 'dddd, DD MMMM YYYY';
						const answers = [read(text), read(text, true), read(text, template, true), kk_date.isValid(text, template, true)];
						answers.push(kk_date.isValid(name, 'dddd', true), new kk_date(name, 'dddd').format('d') === String(date.getUTCDay()));
						if (answers.join() !== [day, day, day, true, true, true].join()) {
							wrong.push([global, text, ...answers]);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
	});

	test('the short names and those of dd are the same everywhere', () => {
		for (const locale of ['lv', 'mn', 'tk', 'os', 'az', 'de']) {
			for (const token of ['ddd', 'dd']) {
				expect(WEEK.map((date) => show(date, locale, `${token} D`))).toEqual(WEEK.map((date) => `${show(date, locale, token)} ${date.getUTCDate()}`));
			}
		}
	});
});

describe('short names of the months in Bulgarian and Lithuanian, for which Intl only has numbers', () => {
	const CLDR = {
		bg: ['яну', 'фев', 'март', 'апр', 'май', 'юни', 'юли', 'авг', 'сеп', 'окт', 'ное', 'дек'],
		lt: ['saus.', 'vas.', 'kov.', 'bal.', 'geg.', 'birž.', 'liep.', 'rugp.', 'rugs.', 'spal.', 'lapkr.', 'gruod.'],
	};

	test.each(Object.entries(CLDR))('%s', (locale, names) => {
		MONTHS.forEach((date, i) => {
			for (const [template, expected] of [
				['MMM', names[i]],
				['MMM YYYY', `${names[i]} 2024`],
				['DD MMM', `15 ${names[i]}`],
				['DD MMM YYYY', `15 ${names[i]} 2024`],
				['YYYY MMM DD', `2024 ${names[i]} 15`],
				['MMM D, YYYY', `${names[i]} 15, 2024`],
			]) {
				expect(show(date, locale, template)).toBe(expected);
				expect(show(date, `${locale}-${locale === 'bg' ? 'BG' : 'LT'}`, template)).toBe(expected);
			}
		});
	});

	test('they are those of moment (except March), and of the Buddhist calendar in Intl, which has the same months', () => {
		const bulgarian = MONTHS.map((date) => show(date, 'bg', 'MMM'));
		expect(bulgarian.filter((name, i) => name !== inMoment(MONTHS[i], 'bg', 'MMM'))).toEqual(['март']);
		expect(MONTHS.map((date) => show(date, 'lt', 'MMM'))).toEqual(MONTHS.map((date) => intl(date, 'lt', { month: 'short', calendar: 'buddhist' })));
	});

	test('are read back, whatever language is set', () => {
		for (const locale of ['bg', 'lt']) {
			for (const global of [locale, 'en', 'tr']) {
				MONTHS.forEach((date, i) => {
					const month = `2024-${String(i + 1).padStart(2, '0')}`;
					for (const [template, expected] of [
						['DD MMM YYYY', `${month}-15`],
						['YYYY MMM DD', `${month}-15`],
						['MMM YYYY', `${month}-01`],
					]) {
						const text = show(date, locale, template);
						kk_date.config({ locale: global });
						expect([text, read(text), read(text, template)]).toEqual([text, expected, expected]);
						expect([text, kk_date.isValid(text, template), kk_date.isValid(text, template, true)]).toEqual([text, true, true]);
					}
				});
			}
		}
	});

	test('no language prints a number for the name of a month', () => {
		const numbers = [...LANGUAGES, ...VARIANTS].filter((locale) => MONTHS.some((date) => !/\p{L}/u.test(show(date, locale, 'MMM'))));
		expect(numbers).toEqual([]);
	});
});

describe('a month in front of a day', () => {
	test.each([
		'MMMM D',
		'MMMM Do',
		'YYYY MMMM DD',
		'YYYY-MMMM-DD',
		'YYYY [m.] MMMM D [d.]',
		'dddd, MMMM D, YYYY',
	])('%s has the form of a date in Lithuanian, whose dates have this order', (template) => {
		for (const date of MONTHS) {
			const month = monthPart(date, 'lt', { day: 'numeric', month: 'long', year: 'numeric' });
			expect(month).not.toBe(intl(date, 'lt', { month: 'long' }));
			const others = template.split('MMMM').map((part) => (part === '' ? '' : show(date, 'lt', part)));
			expect(show(date, 'lt', template)).toBe(others.join(month));
		}
	});

	test('like in moment, for Lithuanian and for the languages that write the day first', () => {
		for (const locale of ['lt', 'ru', 'uk', 'pl', 'cs', 'hr', 'sk', 'fi', 'sl', 'de', 'tr', 'hu', 'eu']) {
			for (const date of MONTHS) {
				for (const template of ['MMMM D', 'MMMM D, YYYY', 'YYYY MMMM DD', 'YYYY [m.] MMMM D [d.]']) {
					// (moment has only one form for the commas and dashes of Lithuanian)
					expect(`${locale} ${show(date, locale, template)}`).toBe(`${locale} ${inMoment(date, locale, template)}`);
				}
			}
		}
	});

	test('in every language: the form of a date if its own dates have this order', () => {
		const inflected = [];
		for (const locale of [...LANGUAGES, ...VARIANTS]) {
			const order = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', calendar: 'gregory' })
				.formatToParts(MONTHS[0])
				.map(({ type }) => type);
			const isMonthFirst = order.indexOf('month') < order.indexOf('day');
			let differs = false;
			for (const date of MONTHS) {
				const behind = show(date, locale, 'D MMMM').slice(3);
				const alone = show(date, locale, 'MMMM');
				const expected = isMonthFirst || locale === 'el' ? behind : alone;
				expect(`${locale} ${show(date, locale, 'YYYY MMMM DD')}`).toBe(`${locale} 2024 ${expected} 15`);
				differs = differs || expected !== alone;
			}
			if (differs) {
				inflected.push(locale);
			}
		}
		expect(inflected).toEqual(expect.arrayContaining(['lt', 'kl', 'mn', 'el']));
		expect(inflected).not.toEqual(expect.arrayContaining(['ru']));
		expect(inflected.length).toBeGreaterThan(10);
	});

	test('a name next to a date in numbers is no part of it', () => {
		expect(show(MONTHS[0], 'lt', 'MMMM, DD.MM.YYYY')).toBe('sausis, 15.01.2024');
		expect(show(MONTHS[0], 'lt', '[MMMM] D MMMM')).toBe('MMMM 15 sausio');
		expect(show(MONTHS[0], 'lt', 'MMMM, dddd D')).toBe('sausis, pirmadienis 15');
		// (but the first of two dates has a form of its own)
		expect(show(MONTHS[0], 'lt', 'YYYY [m.] MMMM D [d.] (YYYY-MM-DD)')).toBe('2024 m. sausio 15 d. (2024-01-15)');
		expect(show(MONTHS[0], 'lt', '(YYYY-MM-DD) YYYY [m.] MMMM D [d.]')).toBe('(2024-01-15) 2024 m. sausio 15 d.');
	});

	test('is read back', () => {
		for (const locale of ['lt', 'mn', 'kl']) {
			for (const date of MONTHS) {
				const text = show(date, locale, 'YYYY MMMM DD');
				kk_date.config({ locale });
				expect([text, read(text, 'YYYY MMMM DD')]).toEqual([text, date.toISOString().slice(0, 10)]);
				expect([text, kk_date.isValid(text, 'YYYY MMMM DD', true)]).toEqual([text, true]);
			}
		}
	});
});

test('numbers that are letters are no name of a month', () => {
	expect(show(MONTHS[7], 'ja-u-nu-hanidec', 'D MMMM')).toBe('15 八月');
	expect(show(MONTHS[7], 'zh-u-nu-hanidec', 'YYYY MMMM DD')).toBe('2024 八月 15');
	expect(show(MONTHS[7], 'ja', 'D MMMM')).toBe('15 8月');
});

describe('dd', () => {
	// "short" of CLDR 48, Sunday first
	const CLDR = {
		tr: 'Pa Pt Sa Ça Pe Cu Ct',
		'tr-TR': 'Pa Pt Sa Ça Pe Cu Ct',
		TR: 'Pa Pt Sa Ça Pe Cu Ct',
		ar: 'أحد إثنين ثلاثاء أربعاء خميس جمعة سبت',
		'ar-EG-u-nu-latn': 'أحد إثنين ثلاثاء أربعاء خميس جمعة سبت',
		he: 'א׳ ב׳ ג׳ ד׳ ה׳ ו׳ ש׳',
		vi: 'CN T2 T3 T4 T5 T6 T7',
		az: 'B. B.E. Ç.A. Ç. C.A. C. Ş.',
		pt: 'dom. seg. ter. qua. qui. sex. sáb.',
		'pt-PT': 'dom. seg. ter. qua. qui. sex. sáb.',
		id: 'Min Sen Sel Rab Kam Jum Sab',
		hu: 'V H K Sze Cs P Szo',
		hi: 'र सो मं बु गु शु श',
		kn: 'ಭಾನು ಸೋಮ ಮಂಗಳ ಬುಧ ಗುರು ಶುಕ್ರ ಶನಿ',
		ne: 'आइत सोम मङ्गल बुध बिहि शुक्र शनि',
		th: 'อา. จ. อ. พ. พฤ. ศ. ส.',
		lv: 'Sv Pr Ot Tr Ce Pk Se',
		hy: 'կր եկ եք չք հգ ու շբ',
		yue: '日 一 二 三 四 五 六',
		sw: 'Jumapili Jumatatu Jumanne Jumatano Alhamisi Ijumaa Jumamosi',
		'pa-PK': 'اتوار پیر منگل بُدھ جمعرات جمعہ ہفتہ',
		'ks-Deva': 'आथवार चंदिरवार बुवार बोदवार ब्रेसवार जुमा बटवार',
	};

	test.each(Object.entries(CLDR))('is the short form of CLDR in %s, where two letters are not enough', (locale, names) => {
		expect(WEEK.map((date) => show(date, locale, 'dd')).join(' ')).toBe(names);
	});

	test('is the first two letters of the short name in all others', () => {
		for (const locale of [
			...['en', 'en-GB', 'de', 'de-AT', 'fr', 'es', 'es-MX', 'it', 'nl', 'ru', 'uk', 'be', 'bg', 'pl', 'cs', 'sk', 'sl', 'hr', 'sr', 'mk'],
			...['el', 'ro', 'sv', 'da', 'nb', 'nn', 'fi', 'et', 'is', 'lt', 'sq', 'ka', 'kk', 'uz', 'mn', 'ca', 'gl', 'eu', 'ga', 'af', 'cy', 'fil'],
			...['zh', 'zh-Hant', 'ja', 'ko'],
		]) {
			for (const date of WEEK) {
				expect(`${locale} ${show(date, locale, 'dd')}`).toBe(`${locale} ${intl(date, locale, { weekday: 'short' }).slice(0, 2)}`);
			}
		}
		expect(WEEK.map((date) => show(date, 'en', 'dd')).join(' ')).toBe('Su Mo Tu We Th Fr Sa');
		expect(WEEK.map((date) => show(date, 'de', 'dd')).join(' ')).toBe('So Mo Di Mi Do Fr Sa');
	});

	test('no other day of the week in moment has the letters of a Turkish day', () => {
		const inOrder = WEEK.map((date) => inMoment(date, 'tr', 'dd'));
		WEEK.forEach((date, i) => {
			expect([-1, i]).toContain(inOrder.indexOf(show(date, 'tr', 'dd')));
		});
		expect(show(WEEK[1], 'tr', 'dd')).toBe(inOrder[1]);
	});

	test('tells the seven days apart in every language, and cuts no letter apart', () => {
		const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
		const problems = [];
		for (const locale of [...LANGUAGES, ...VARIANTS]) {
			const names = WEEK.map((date) => show(date, locale, 'dd'));
			if (new Set(names.map((name) => name.toLowerCase())).size < 7) {
				problems.push(`${locale}: ${names}`);
			}
			names.forEach((name, i) => {
				const whole = intl(WEEK[i], locale, { weekday: 'short' });
				const ends = [...segmenter.segment(whole)].map(({ index }) => index);
				// (some forms of CLDR are the consonant without its vowel: "श" of "शनि")
				const isCut = name.length === 2 && whole.startsWith(name) && name !== whole;
				if (isCut && !ends.includes(2)) {
					problems.push(`${locale}: ${name} of ${whole}`);
				}
			});
		}
		expect(problems).toEqual([]);
	});

	test('is valid for its own day only, in every language', () => {
		const TEMPLATE = 'dd DD.MM.YYYY';
		const problems = [];
		for (const locale of [...LANGUAGES, ...VARIANTS]) {
			kk_date.config({ locale });
			const names = WEEK.map((date) => new kk_date(date).format('dd'));
			names.forEach((name, i) => {
				WEEK.forEach((date, j) => {
					const text = `${name} ${new kk_date(date).format('DD.MM.YYYY')}`;
					if (!kk_date.isValid(text, TEMPLATE) || kk_date.isValid(text, TEMPLATE, true) !== (i === j)) {
						problems.push(`${locale}: ${text}`);
					}
				});
			});
		}
		expect(problems).toEqual([]);
	});

	test('what it was up to 5.2.0 is still valid, unless it is another day now', () => {
		const TEMPLATE = 'dd DD.MM.YYYY';
		for (const [locale, text, expected] of [
			['tr', 'Pz 26.08.2024', true], // Monday
			['tr', 'Pz 25.08.2024', true], // (what it is for everybody else: Sunday)
			['tr', 'Pz 27.08.2024', false],
			['tr', 'Cm 31.08.2024', true],
			['hi', 'रव 25.08.2024', true],
			['pt', 'qu 28.08.2024', true], // Wednesday or Thursday
			['pt', 'qu 29.08.2024', true],
			['pt', 'qu 30.08.2024', false],
			['bo', 'པ་ 30.08.2024', true], // Friday
			['bo', 'པ་ 29.08.2024', false],
			['az', 'B. 25.08.2024', true],
			['az', 'B. 26.08.2024', false], // now "B.E."
			['en', 'Pt 26.08.2024', true], // (Turkish, found among all languages)
			['en', 'T2 26.08.2024', true],
			['en', 'T2 27.08.2024', false],
		]) {
			kk_date.config({ locale });
			expect(`${locale} ${text} ${kk_date.isValid(text, TEMPLATE, true)}`).toBe(`${locale} ${text} ${expected}`);
		}
	});

	test('its names are not taken for others', () => {
		kk_date.config({ locale: 'vi' });
		expect(kk_date.isValid('T2-2024', 'dd-YYYY')).toBe(true);
		expect(kk_date.isValid('T2-2024', 'MMMM-YYYY')).toBe(false);
		expect(kk_date.isValid('T2 23.08.2024', 'ddd DD.MM.YYYY')).toBe(false);
		expect(kk_date.isValid('T9-2024', 'dd-YYYY')).toBe(false);
	});
});

// "MMM D" in the languages whose own dates have this order (for MMMM, see printed-names.test.js). A short name that is the full one has the
// form of a date there, an abbreviation has only one form. In Japanese, Intl has the number of the month without its "月"
test('the short name of a month in front of a day has the form of a date, too', () => {
	const letters = [...'abcdefghijklmnopqrstuvwxyz'];
	const codes = letters.flatMap((a) => letters.flatMap((b) => [a + b, ...letters.map((c) => a + b + c)]));
	const partsOf = (locale, options, date) =>
		new Intl.DateTimeFormat(locale, { calendar: 'gregory', timeZone: 'UTC', ...options })
			.formatToParts(date)
			.filter(({ type }) => type === 'month' || type === 'day');
	const wrong = [];
	const inflected = new Set();
	kk_date.config({ timezone: 'UTC' });
	for (const locale of new Set(Intl.DateTimeFormat.supportedLocalesOf(codes))) {
		if (partsOf(locale, { day: 'numeric', month: 'long', year: 'numeric' }, 0)[0].type !== 'month') {
			continue;
		}
		for (let month = 0; month < 12; month++) {
			const date = new Date(Date.UTC(2024, month, 15));
			const [[{ value: short }], [{ value: long }]] = ['short', 'long'].map((style) => partsOf(locale, { month: style }, date));
			const inDate = partsOf(locale, { day: 'numeric', month: 'short' }, date).find(({ type }) => type === 'month').value;
			if (short !== long || short.startsWith(inDate) || !/\p{L}/u.test(inDate)) {
				continue;
			}
			const shown = new kk_date(date).config({ locale }).format('MMM D');
			if (shown !== `${inDate} 15`) {
				wrong.push([locale, shown, inDate]);
			}
			if (inDate !== short) {
				inflected.add(locale);
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(inflected.size).toBeGreaterThan(0); // (in the data of today, Kashmiri in July and Pashto in September)
});
