const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const fs = require('node:fs');
const path = require('node:path');
const moment = require('moment/min/moment-with-locales');
const kk_date = require('../index');
const { otherNames } = require('../src/locale/other-names');
const { regions } = require('./fixtures/regional-locales.json');

// The names of a language that are not those Intl prints for it: those of its regions ("Jänner" in Austria, "تموز" in Lebanon), and those other
// libraries write ("Mrz", "Cts"). They are read when the language is the global one, and are never another month or day.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INVALID = 'Invalid Date';
const HAS_LETTER = /\p{L}/u;
const DAY_MS = 86400000;

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en' });
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const read = (...args) => {
	try {
		return new kk_date(...args).format('YYYY-MM-DD');
	} catch (error) {
		return error.message;
	}
};
const intl = (language, options) => new Intl.DateTimeFormat(language, { ...options, calendar: 'gregory', timeZone: 'UTC' });
const MONTHS = Array.from({ length: 12 }, (_, i) => Date.UTC(2024, i, 15));
const WEEKDAYS = Array.from({ length: 7 }, (_, i) => Date.UTC(2024, 7, 18 + i)); // 18 August 2024 was a Sunday

/** What a locale calls the months and weekdays: { MMMM: [[name, ms]...], MMM, dddd, ddd } */
const knownNames = new Map();
function namesOf(locale) {
	if (!knownNames.has(locale)) {
		knownNames.set(locale, askForNames(locale));
	}
	return knownNames.get(locale);
}

function askForNames(locale) {
	const months = (month) => {
		const inDate = intl(locale, { day: 'numeric', month, year: 'numeric' });
		return MONTHS.map((ms) => [inDate.formatToParts(ms).find(({ type }) => type === 'month').value, ms]).filter(([name]) => HAS_LETTER.test(name));
	};
	const weekdays = (weekday) => {
		const names = intl(locale, { weekday });
		return WEEKDAYS.map((ms) => [names.format(ms), ms]);
	};
	return { MMMM: months('long'), MMM: months('short'), dddd: weekdays('long'), ddd: weekdays('short') };
}

/** Whether a name is read as its month or day, in all questions */
function answersFor(token, name, ms) {
	const day = isoDay(ms);
	if (token[0] === 'M') {
		const text = `15 ${name} 2024`;
		const format = `DD ${token} YYYY`;
		return [read(text) === day, read(text, format) === day, kk_date.isValid(text, format, true)];
	}
	const format = `YYYY-MM-DD ${token}`;
	return [kk_date.isValid(`${day} ${name}`, format, true), !kk_date.isValid(`${isoDay(ms + DAY_MS)} ${name}`, format, true)];
}

describe('the names of the regions and scripts of a language', () => {
	// Konkani in Latin letters has "Mon" for Tuesday, and for Vai in Latin letters and Kurdish in Iraq Intl has no names of months
	const NOT_READ = ['kok-Latn', 'ku', 'vai-Latn'];
	// (June in Morocco, and July for MySQL: see what-is-no-date.test.js)
	const AMBIGUOUS = ['fr-MA MMM jui.'];
	// (the short name among the long ones of Montenegro, in CLDR 49 only)
	const NOT_STRICT = ['sr-Latn-ME MMMM sept'];

	test('are read when the language itself is the global one', () => {
		const wrong = [];
		let count = 0;
		for (const [language, list] of Object.entries(regions)) {
			kk_date.config({ locale: language });
			// (most regions have the names of the language itself, which are in all-languages.test.js)
			const known = new Set(Object.entries(namesOf(language)).flatMap(([token, names]) => names.map(([name, ms]) => `${token} ${name} ${ms}`)));
			for (const region of list.split(' ')) {
				const locale = `${language}-${region}`;
				if (NOT_READ.some((name) => locale.startsWith(name))) {
					continue;
				}
				const namesOfLocale = namesOf(locale);
				const longMonths = namesOfLocale.MMMM.map(([name]) => name);
				for (const [token, names] of Object.entries(namesOfLocale)) {
					for (const [name, ms] of names) {
						const key = `${token} ${name} ${ms}`;
						if (known.has(key) || AMBIGUOUS.includes(`${locale} ${token} ${name}`)) {
							continue;
						}
						known.add(key);
						count++;
						const answers = answersFor(token, name, ms);
						if (token === 'MMM' && longMonths.includes(name)) {
							answers.pop(); // ("June" is the short name in Australia, but for English it is the long one: MMMM in strict mode)
						}
						if (NOT_STRICT.includes(`${locale} ${token} ${name}`)) {
							expect(answers).toEqual([true, true, false]);
							continue;
						}
						if (answers.includes(false)) {
							wrong.push(`${locale} ${token} "${name}": ${answers}`);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(700);
	});

	test('in Austria, Lebanon, Morocco, Algeria, Canada and Serbia', () => {
		const rows = [
			['de', '15. Jänner 2024', '2024-01-15'],
			['de', 'Montag, 15. Jänner 2024', '2024-01-15'],
			['de-DE', '15 Jän 2024', '2024-01-15'],
			['ar', '15 كانون الثاني 2024', '2024-01-15'],
			['ar', '15 كانون الأول 2024', '2024-12-15'],
			['ar', '15 تموز 2024', '2024-07-15'],
			['ar-EG', '15 غشت 2024', '2024-08-15'],
			['ar', '15 جويلية 2024', '2024-07-15'],
			['fr', '15 juill. 2024', '2024-07-15'],
			['fr', '15 juill 2024', '2024-07-15'],
			['sr', '15. avg 2024.', '2024-08-15'],
		];
		for (const [locale, text, day] of rows) {
			kk_date.config({ locale });
			expect([text, read(text), read(text, { strict: true })]).toEqual([text, day, day]);
		}
		kk_date.config({ locale: 'pt' });
		expect(kk_date.isValid('2024-08-23 sexta', 'YYYY-MM-DD ddd', true)).toBe(true); // (as in Portugal; "sex." in Brazil)
		kk_date.config({ locale: 'zh' });
		expect(kk_date.isValid('2024-08-23 週五', 'YYYY-MM-DD ddd', true)).toBe(true);
	});

	test('with English as the global language, they are the right month or refused', () => {
		const wrong = [];
		let count = 0;
		let refused = 0;
		for (const [language, list] of Object.entries(regions)) {
			const known = new Set();
			for (const region of list.split(' ')) {
				for (const [name, ms] of namesOf(`${language}-${region}`).MMMM.filter(([month]) => !known.has(month))) {
					known.add(name);
					count++;
					const day = read(`15 ${name} 2024`);
					refused += day === INVALID ? 1 : 0;
					if (day !== isoDay(ms) && day !== INVALID) {
						wrong.push(`${language}-${region} ${name}: ${day}`);
					}
				}
			}
		}
		// ("listopada" is October in Croatian: see disputed-months.test.js)
		expect(wrong.filter((text) => !/^hr-\w+ listopada/.test(text))).toEqual([]);
		expect(count).toBeGreaterThan(2500);
		expect(refused).toBeLessThan(200);
		expect(read('15. Jänner 2024')).toBe(INVALID);
	});
});

describe('the names other libraries write', () => {
	test('those of the German Windows and Excel, and of Day.js in Turkish', () => {
		kk_date.config({ locale: 'de' });
		expect(['17. Mrz 2026', '17 Mrz 2026', '17. Mrz. 2026', 'Di, 17. Mrz 2026', '17-Mrz-2026'].map((text) => read(text))).toEqual(
			Array(5).fill('2026-03-17'),
		);
		expect(kk_date.isValid('17 Mrz 2026', 'DD MMM YYYY', true)).toBe(true);
		expect(kk_date.isValid('17 Mrz 2026', 'DD MMMM YYYY', true)).toBe(false); // (an abbreviation)
		kk_date.config({ locale: 'tr' });
		expect(['Cts 17 Ağu 2024', 'Pts 19 Ağu 2024'].map((text) => read(text, { strict: true }))).toEqual(['2024-08-17', '2024-08-19']);
		expect(read('Cts 19 Ağu 2024', { strict: true })).toBe(INVALID);
		kk_date.config({ locale: 'en' });
		expect(read('17 Mrz 2026')).toBe(INVALID);
	});

	// Every locale of the two that Intl has names for. A name is right or refused; the refused ones are of rarer languages, or no single word of letters
	const NO_NAMES = ['x-pseudo', 'tlh', 'tzl', 'tet', 'me', 'bi', 'dv', 'cv']; // (made up, or not in Intl; and "me" is Montenegrin)
	const TAGS = { 'gom-deva': 'gom', 'gom-latn': 'gom', 'tzm-latn': 'tzm', 'oc-lnc': 'oc', 'hy-am': 'hy', 'tl-ph': 'fil', no: 'nb', 'ku-kmr': 'ku' };
	const isCommon = (tag) => require('../constants').common_languages.includes(tag.split('-')[0]);
	const localeOf = (name) => {
		const tag = TAGS[name] ?? name;
		return NO_NAMES.includes(name) || Intl.DateTimeFormat.supportedLocalesOf([tag]).length === 0 ? null : tag;
	};

	/** The names of moment and Day.js for a locale: [token, name, ms] */
	function* namesOfMoment(locale, withShortest = false) {
		for (const [tokens, days] of [
			[['MMMM', 'MMM'], MONTHS],
			[['dddd', 'ddd', ...(withShortest ? ['dd'] : [])], WEEKDAYS],
		]) {
			for (const token of tokens) {
				for (const ms of days) {
					yield [token, moment.utc(ms).locale(locale).format(token), ms];
				}
			}
		}
	}
	function* namesOfDayjs(locale, withShortest = false) {
		const { months, monthsShort, weekdays, weekdaysShort, weekdaysMin } = require(`dayjs/locale/${locale}`);
		for (const [token, names, days] of [
			['MMMM', months, MONTHS],
			['MMM', monthsShort, MONTHS],
			['dddd', weekdays, WEEKDAYS],
			['ddd', weekdaysShort, WEEKDAYS],
			['dd', withShortest ? weekdaysMin : null, WEEKDAYS],
		]) {
			for (const list of [names, names?.s, names?.f].filter(Array.isArray)) {
				yield* list.map((name, i) => [token, name, days[i]]);
			}
		}
	}
	const dayjsLocales = fs
		.readdirSync(path.join(path.dirname(require.resolve('dayjs/package.json')), 'locale'))
		.filter((file) => file.endsWith('.js'))
		.map((file) => file.slice(0, -3));

	test.each([
		['Moment.js', moment.locales(), namesOfMoment],
		['Day.js', dayjsLocales, namesOfDayjs],
	])('%s, in all of its languages', (_, locales, names) => {
		const other = [];
		const refused = [];
		let count = 0;
		for (const [name, tag] of locales.map((locale) => [locale, localeOf(locale)]).filter(([, locale]) => locale !== null)) {
			kk_date.config({ locale: tag });
			for (const [token, word, ms] of names(name)) {
				if (!HAS_LETTER.test(word)) {
					continue;
				}
				count++;
				const isMonth = token[0] === 'M';
				const text = isMonth ? `15 ${word} 2024` : `${isoDay(ms)} ${word}`;
				const format = isMonth ? `DD ${token} YYYY` : `YYYY-MM-DD ${token}`;
				const day = isMonth ? read(text) : null;
				if (isMonth ? day !== INVALID && day !== isoDay(ms) : kk_date.isValid(`${isoDay(ms + DAY_MS)} ${word}`, format, true)) {
					other.push(`${name} ${word}: ${day}`);
				} else if (day === INVALID || !kk_date.isValid(text, format)) {
					refused.push([tag, word]);
				}
			}
		}
		// In Māori "Here" is August for them and "Ma" Monday: for kk-date, October as in Breton, and Tuesday as in Esperanto. Day.js has "Mei" for June
		// in Irish, which is May in many languages, and Konkani "Mon" for Tuesday
		expect(other.filter((text) => !/^(?:mi (?:Here|Ma)\b|ga Mei|gom-(?:latn|deva) (?:Mon|Son|मं))/.test(text))).toEqual([]);
		// (the table has what the present Intl does not print: some names of three languages are in neither of them with older data)
		const isOlder = ([tag]) => Number.parseInt(process.versions.icu, 10) < 78 && ['bn', 'hi', 'si'].includes(tag.split('-')[0]);
		const isOneWord = ([tag, word]) => isCommon(tag) && !isOlder([tag]) && /^[\p{L}\p{M}]{2,}\.?$/u.test(word);
		// ("Gwe" is September and Friday in Breton)
		expect(refused.filter(([tag, word]) => isOneWord([tag, word]) && `${tag} ${word}` !== 'br Gwe')).toEqual([]);
		expect(refused.length).toBeLessThan(0.08 * count);
		expect(count).toBeGreaterThan(4000);
	});

	test('the table has nothing that neither of them writes', () => {
		const written = new Set(['de MMM mrz 3']); // (Windows, Excel, Java 8)
		for (const [locales, names] of [
			[moment.locales(), namesOfMoment],
			[dayjsLocales, namesOfDayjs],
		]) {
			for (const locale of locales) {
				for (const [token, name, ms] of names(locale, true)) {
					const number = token[0] === 'M' ? new Date(ms).getUTCMonth() + 1 : new Date(ms).getUTCDay() || 7;
					written.add(`${locale.split('-')[0]} ${token} ${String(name).normalize('NFC').toLowerCase().replace(/\.$/, '')} ${number}`);
				}
			}
			// ("15 траўня": moment has another form behind a day)
			for (const locale of locales === moment.locales() ? locales : []) {
				MONTHS.forEach((ms, i) => {
					const name = moment.utc(ms).locale(locale).format('D MMMM').slice(3);
					written.add(`${locale.split('-')[0]} MMMM ${name.toLowerCase()} ${i + 1}`);
				});
			}
		}
		const unknown = [];
		let count = 0;
		for (const [language, tokens] of Object.entries(otherNames)) {
			for (const [token, names] of Object.entries(tokens)) {
				for (const [, name, number] of names.matchAll(/(\D+)(\d+) ?/g)) {
					count++;
					if (!written.has(`${language} ${token} ${name.toLowerCase()} ${number}`)) {
						unknown.push(`${language} ${token} ${name} ${number}`);
					}
				}
			}
		}
		expect(unknown).toEqual([]);
		expect(count).toBeGreaterThan(290);
	});
});
