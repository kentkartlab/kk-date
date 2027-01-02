const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { common_languages, other_languages } = require('../constants');

// A name of a weekday or a month with the letters of another token directly next to it: 'KamAMUTC' for dddAz is a Thursday in Indonesian ("Kam",
// "AM", "UTC"). But "K" is Tuesday in Hungarian, and "am" and "AMUTC" can be read as well. In 170 languages some name is in nearly every word, so
// each text here is written for one day from the names of Intl, and then asked about on every day of the week: a second day is only right when some
// language has the very same text for it.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
beforeEach(() => kk_date.config({ timezone: 'UTC', locale: 'en', weekStartDay: 0 }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', weekStartDay: 0 }));

const LANGUAGES = [...common_languages, ...other_languages].filter((locale) => Intl.DateTimeFormat.supportedLocalesOf(locale).length > 0);
const WIDELY_USED = 'en tr de fr es it pt nl pl cs sk ru uk ar fa hi id vi ja ko zh da sv nb fi el ro hu'.split(' ');
// 7 January 2024 was a Sunday
const WEEK = Array.from({ length: 7 }, (_, day) => Date.UTC(2024, 0, 7 + day));
const MONTHS = Array.from({ length: 12 }, (_, month) => Date.UTC(2024, month, 15));
const FORMS = {
	dddd: [{ weekday: 'long' }, WEEK],
	ddd: [{ weekday: 'short' }, WEEK],
	MMMM: [{ month: 'long' }, MONTHS],
	MMM: [{ month: 'short' }, MONTHS],
};
const isStrict = (text, template) => kk_date.isValid(text, template, true);
const dateOf = (ms) => new Date(ms).toISOString().slice(0, 10);

const tables = new Map();
/** The names of a token in a language, from Intl: seven from Sunday, or twelve. */
function namesOf(locale, form) {
	const key = `${locale} ${form}`;
	if (!tables.has(key)) {
		const [options, dates] = FORMS[form];
		const formatter = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', calendar: 'gregory', ...options });
		const names = dates.map((date) => formatter.format(date));
		// (some have only a number for the short name of a month, which kk-date does not print: "01" in Bulgarian. In Greek, Intl has another form)
		const isName = names.every((name) => /\p{L}/u.test(name));
		tables.set(key, isName ? names : null);
	}
	return tables.get(key);
}

// What the tokens write besides the names
const VALUES = [
	{ A: 'AM', a: 'am', Z: 'Z', ZZ: 'Z', z: 'UTC', zz: 'UTC' },
	{ A: 'PM', a: 'pm', Z: '+03:00', ZZ: '+0300', z: 'GMT+3', zz: 'GMT+3' },
	{ A: 'PM', a: 'am', Z: '-05:00', ZZ: '-0500', z: 'EST', zz: 'CDT' },
];
const PARTS = /\[([^\]]*)\]|dddd|ddd|zz|z|ZZ|Z|A|a/g;
/** What format() has to write: the template has nothing but brackets and the tokens above. */
const write = (template, name, values) =>
	template.replace(PARTS, (token, literal) => literal ?? (token.startsWith('ddd') ? name : values[token])).replace(/[[\]]/g, '');
// (names are compared in any case)
const folded = (text) => text.toLowerCase().normalize('NFC');

/** The days of the week on which some language writes a text with a template. */
function daysOfAll(template, values) {
	const days = new Map();
	for (const locale of LANGUAGES) {
		for (const [day, name] of namesOf(locale, template.includes('dddd') ? 'dddd' : 'ddd').entries()) {
			const text = folded(write(template, name, values));
			days.set(text, (days.get(text) ?? new Set()).add(day));
		}
	}
	return days;
}

const SIDES = ['A', 'a', 'z', 'zz', 'Z', 'ZZ', 'A[]z', 'a[]z', 'A[]Z', 'z[]A', 'Z[]z', 'A[]Z[]z'];
const TEMPLATES = ['dddd', 'ddd'].flatMap((form) => SIDES.flatMap((side) => [`${form}[]${side}`, `${side}[]${form}`]));

test.each(TEMPLATES.map((template, i) => [template, VALUES[(i >> 1) % 3]]))('%s: valid on its day, and on no other one', (template, values) => {
	const wrong = [];
	let count = 0;
	const all = daysOfAll(template, values);
	for (const locale of WIDELY_USED) {
		kk_date.config({ locale });
		for (const [day, name] of namesOf(locale, template.includes('dddd') ? 'dddd' : 'ddd').entries()) {
			const text = write(template, name, values);
			for (const [other, ms] of WEEK.entries()) {
				count++;
				const answer = isStrict(`${dateOf(ms)} ${text}`, `YYYY-MM-DD ${template}`);
				if (other === day ? !answer : answer && !all.get(folded(text)).has(other)) {
					wrong.push(`${locale}: ${dateOf(ms)} ${text} is ${answer}`);
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(count).toBe(7 * 7 * WIDELY_USED.length);
});

// "Pay" is Thursday in Uzbek, "P" Friday in Hungarian, and the letters behind this "P" are also those the template has next to the name:
// 'PAYAYAMUTC' for ddd[AY]Az is "PAY", "AY", "AM", "UTC", and not "P", "AY", "A" and "YAMUTC"
describe('a name that begins or ends with that of another day, in any language', () => {
	const PAIRS = ['dddd', 'ddd'].flatMap((form) => {
		const all = new Map();
		for (const locale of LANGUAGES) {
			for (const [day, name] of namesOf(locale, form).entries()) {
				all.set(name, (all.get(name) ?? new Set()).add(day));
			}
		}
		const short = new Map([...all].map(([name, days]) => [folded(name), days]));
		return [...all].flatMap(([name, days]) =>
			Array.from({ length: name.length - 1 }, (_, i) => i + 1).flatMap((at) =>
				[true, false].flatMap((isFront) => {
					const [part, rest] = isFront ? [name.slice(0, at), name.slice(at)] : [name.slice(at), name.slice(0, at)];
					const others = [...(short.get(folded(part)) ?? [])].filter((day) => !days.has(day));
					// (no piece of a letter: a mark belongs to the one in front of it)
					const isWhole = /^\P{M}+$/u.test(rest) && /^\P{M}/u.test(part) && !/[\ud800-\udfff]/.test(rest);
					return isWhole ? others.map((other) => ({ form, name, rest, other, isFront, days })) : [];
				}),
			),
		);
	});

	test.each([
		['z', 'UTC'],
		['z', 'CST'],
		['A[]z', 'AMGMT+3'],
		['a[]z', 'pmUTC'],
		['z[]A', 'ESTPM'],
		['Z[]z', '+03:00GMT+3'],
		['zzz', 'Mitteleuropäische Normalzeit'],
		['A[]zzz', 'AMCentral European Standard Time'],
	])('next to %s, %s', (side, written) => {
		const wrong = [];
		let count = 0;
		for (const [i, { form, name, rest, other, isFront, days }] of PAIRS.entries()) {
			const length = 1 + (i % 3);
			const gap = isFront ? rest.slice(0, length) : rest.slice(-length);
			if (/[[\]]/.test(gap)) {
				continue;
			}
			count++;
			const text = isFront ? name + gap + written : written + gap + name;
			const template = isFront ? `${form}[${gap}]${side}` : `${side}[${gap}]${form}`;
			const isSpaced = isStrict(`${dateOf(WEEK[other])} ${name}`, `YYYY-MM-DD ${form}`); // (the name of this day, too, in another spelling)
			if (!isSpaced && isStrict(`${dateOf(WEEK[other])} ${text}`, `YYYY-MM-DD ${template}`)) {
				wrong.push(`${dateOf(WEEK[other])} ${text} (${template}), written for ${[...days]}`);
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(900);
	});
});

test('two names, in both orders: the day and the month of one language', () => {
	const wrong = [];
	let count = 0;
	for (const locale of WIDELY_USED) {
		kk_date.config({ locale });
		for (const weekday of ['dddd', 'ddd']) {
			for (const month of ['MMMM', 'MMM']) {
				for (const [i, name] of (locale === 'el' ? [] : (namesOf(locale, month) ?? [])).entries()) {
					for (const day of [1, 17]) {
						const right = new Date(Date.UTC(2024, i, day)).getUTCDay();
						for (const [written, dayName] of namesOf(locale, weekday).entries()) {
							count++;
							for (const [text, template] of [
								[`2024 ${day} ${dayName}${name}`, `YYYY D ${weekday}${month}`],
								[`2024 ${day} ${name}${dayName}`, `YYYY D ${month}[]${weekday}`],
							]) {
								// (two days can have the same name: "К" in older data)
								if (isStrict(text, template) !== (namesOf(locale, weekday)[right] === dayName)) {
									wrong.push(`${locale}: ${text} (${template}), the day ${written} for ${right}`);
								}
							}
						}
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(count).toBeGreaterThan(15000);
});

test('every abbreviation of a timezone that z writes', () => {
	const refused = [];
	const abbreviations = new Set();
	for (const timeZone of Intl.supportedValuesOf('timeZone')) {
		const formatter = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' });
		// (before 1900, offsets with seconds: "GMT-7:52:58")
		for (const ms of [Date.UTC(1880, 0, 5), Date.UTC(1943, 6, 5), Date.UTC(1975, 0, 5), Date.UTC(2024, 0, 5), Date.UTC(2024, 6, 5)]) {
			abbreviations.add(formatter.formatToParts(ms).find(({ type }) => type === 'timeZoneName').value);
		}
	}
	for (const abbreviation of [...abbreviations, 'UTC']) {
		for (const [text, template] of [
			[`2024-01-05 Friday${abbreviation}`, 'YYYY-MM-DD dddd[]z'],
			[`2024-01-05 ${abbreviation}Friday`, 'YYYY-MM-DD z[]dddd'],
		]) {
			if (!isStrict(text, template) || isStrict(text.replace('05', '06'), template)) {
				refused.push(text);
			}
		}
	}
	expect(refused).toEqual([]);
	expect([...abbreviations].filter((name) => /^[A-Z]+$/.test(name)).length).toBeGreaterThan(10);
	expect(abbreviations.size).toBeGreaterThan(50);
});

describe('examples', () => {
	test.each([
		// Friday, 5 January 2024 (a short name of a rare language is none, but when that one is the global language)
		['en', '2024-01-05 PAYAYAMUTC', 'YYYY-MM-DD ddd[AY]Az', false],
		['uz', '2024-01-05 PAYAYAMUTC', 'YYYY-MM-DD ddd[AY]Az', false],
		['uz', '2024-01-04 PAYAYAMUTC', 'YYYY-MM-DD ddd[AY]Az', true],
		// "Kam" is Thursday in Indonesian, "K" Tuesday in Hungarian
		['id', '2024-01-11 KamAMUTC', 'YYYY-MM-DD dddAz', true],
		['id', '2024-01-09 KamAMUTC', 'YYYY-MM-DD dddAz', false],
		['hu', '2024-01-09 KamAMUTC', 'YYYY-MM-DD dddAz', false],
		['hu', '2024-01-09 KAMUTC', 'YYYY-MM-DD dddAz', true],
		// (without AM or PM it is no Tuesday, either)
		['en', '2024-01-09 Kam', 'YYYY-MM-DD dddA', false],
		['hu', '2024-01-09 Kam', 'YYYY-MM-DD ddda', true],
		// "Paz" is Sunday in Turkish, and "az" Wednesday in Basque
		['en', '2024-01-10 Paz', 'YYYY-MM-DD A[]ddd', false],
		['en', '2024-01-10 PMaz', 'YYYY-MM-DD A[]ddd', true],
		// "N" is Thursday in Estonian, "CN" Sunday in Vietnamese
		['en', '2024-01-11 UTCCN', 'YYYY-MM-DD z[C]ddd', true],
		['en', '2024-01-07 UTCCN', 'YYYY-MM-DD z[C]ddd', false],
		['en', '2024-01-07 UTCCCN', 'YYYY-MM-DD z[C]ddd', true],
		// "Al" is Thursday in Hausa, "červen" June in Czech, "červenec" July
		['ha', '2024-01-11 GMTTAl', 'YYYY-MM-DD z[T]dd', true],
		['cs', '30 červeneCST', 'D MMMM[e]z', true],
		['cs', '31 červeneCST', 'D MMMM[e]z', false],
		['cs', '31 červeneceCST', 'D MMMM[e]z', true],
		// "Mi" is Wednesday in German, "Min" Sunday in Indonesian, and "Njuni" June in Meru; "n" Thursday in Estonian, and "Marsu" March in
		// Makhuwa: two names are of one language
		['en', '2024 30 MinJuni', 'YYYY D dddMMMM', true],
		['en', '2024 26 MinJuni', 'YYYY D dddMMMM', false],
		['en', '2024 26 MiJuni', 'YYYY D dddMMMM', true],
		['en', '2024 31 MarSun', 'YYYY D MMM[]ddd', true],
		['en', '2024 28 MarSun', 'YYYY D MMM[]ddd', false],
		// (Tuesday and January in Meta', a rare language: names of more than letters end where they end)
		['en', '2024 23 Aneg 3iməg mbegtug', 'YYYY D ddd[]MMMM', true],
		['en', '2024 24 Aneg 3iməg mbegtug', 'YYYY D ddd[]MMMM', false],
		// "l" is Saturday in Estonian (and "Martsa" March in Malagasy)
		['tr', '2024 12 MartSal', 'YYYY D MMMM[]ddd', true],
		['tr', '2024 9 MartSal', 'YYYY D MMMM[]ddd', false],
		// names of dd: "t" is Tuesday in Estonian, "p" Friday in Hungarian, and "Pa" Sunday in Turkish
		['en', '2024-01-11 ThhUTC', 'YYYY-MM-DD dd[h]z', true],
		['en', '2024-01-09 ThhUTC', 'YYYY-MM-DD dd[h]z', false],
		['en', '2024-01-07 PaaUTC', 'YYYY-MM-DD dd[a]z', true],
		['en', '2024-01-12 PaaUTC', 'YYYY-MM-DD dd[a]z', false],
		// every other notation of AM and PM, and an offset
		['en', '2024-01-05 Fridayp.m.', 'YYYY-MM-DD ddddA', true],
		['en', '2024-01-06 Fridayp.m.', 'YYYY-MM-DD ddddA', false],
		['en', 'PMarch 2024', 'AMMMM YYYY', true],
		// a timezone has digits, too: the 15th was a Monday, the 5th a Friday
		['en', '2024-01 UTC15 1', 'YYYY-MM z[]D E', true],
		['en', '2024-01 UTC15 5', 'YYYY-MM z[]D E', false],
		['no', '2024-01 koordinert universaltid15 1', 'YYYY-MM zzz[]D E', true],
		['no', '2024-01 koordinert universaltid15 5', 'YYYY-MM zzz[]D E', false],
		['en', '2024 UTC7Tuesday 15', 'YYYY z[]M[]dddd D', false],
		['en', '2024 UTC7Monday 15', 'YYYY z[]M[]dddd D', true],
		// (what h adds at the end is no letter next to the name)
		['en', '2024-01-05 3Friday PM', 'YYYY-MM-DD hdddd', true],
		['en', '2024-01-05 3Friday', 'YYYY-MM-DD hdddd', true],
		['en', '2024-01-05 3UTCFriday', 'YYYY-MM-DD hz[]dddd', true],
		['en', '2024-01-06 3UTCFriday PM', 'YYYY-MM-DD hz[]dddd', false],
		['en', '2024-01-05 Friday+03:00', 'YYYY-MM-DD dddd[]z', true],
		// a timezone in words: "Do" is Thursday in German, and "Dom" Sunday in Italian
		['de', '2024-01-11 DoMittlere Greenwich-Zeit', 'YYYY-MM-DD ddd[]zzz', false],
		['de', '2024-01-07 DoMittlere Greenwich-Zeit', 'YYYY-MM-DD ddd[]zzz', false],
		['de', '2024-01-11 Do Mittlere Greenwich-Zeit', 'YYYY-MM-DD ddd zzz', true],
		['de', '2024-01-11 DoGMT+03:00', 'YYYY-MM-DD ddd[]zzz', true],
		// (with a text of the template next to the name, which is also in that of the timezone)
		['hu', '2024 21 5 középső államokbeli zónaidőkjúnius', 'YYYY D E zzz[k]MMMM', true],
		['hu', '2024 21 4 középső államokbeli zónaidőkjúnius', 'YYYY D E zzz[k]MMMM', false],
		['sv', '2024-09-06 centralnordamerikansk normaltidnfre', 'YYYY-MM-DD zzz[n]ddd', true],
		['sv', '2024-09-05 centralnordamerikansk normaltidnfre', 'YYYY-MM-DD zzz[n]ddd', false],
		// nor is an abbreviation that z does not write enough, but for a name of several words
		['de', '2024-01-11 DoMEZ', 'YYYY-MM-DD ddd[]z', false],
		['de', '2024-01-11 DoTMEZ', 'YYYY-MM-DD ddd[T]z', true],
		['vi', '2024-01-11 Thứ NămMEZ', 'YYYY-MM-DD dddd[]z', true],
		['vi', '2024-01-10 Thứ NămMEZ', 'YYYY-MM-DD dddd[]z', false],
		// (nor one with an apostrophe or a joiner: Friday in Ukrainian, Tuesday in Persian)
		['fa', '2024-01-09 وقت عادی مرکز اروپاسه\u200cشنبه', 'YYYY-MM-DD zzz[]ddd', true],
		['fa', '2024-01-10 وقت عادی مرکز اروپاسه\u200cشنبه', 'YYYY-MM-DD zzz[]ddd', false],
		['uk', '2024-01-12 пʼятницяMEZ', 'YYYY-MM-DD dddd[]z', true],
		['uk', '2024-01-11 пʼятницяMEZ', 'YYYY-MM-DD dddd[]z', false],
	])('%s: %s (%s) is %s', (locale, text, template, expected) => {
		kk_date.config({ locale });
		expect(isStrict(text, template)).toBe(expected);
		// (by default only the form is asked for)
		expect(kk_date.isValid(text, template)).toBe(true);
	});

	test('the constructor reads the same day, with the cache as well', () => {
		for (const status of [false, true]) {
			kk_date.caching({ status });
			for (let i = 0; i < 2; i++) {
				expect(new kk_date('2024111 FridayPM', 'YYYYMD ddddA').format('YYYY-MM-DD HH:mm')).toBe('2024-11-01 12:00');
				expect(new kk_date('2024-08-23 FridayUTC', 'YYYY-MM-DD dddd[]z', { strict: true }).toISOString()).toBe('2024-08-23T00:00:00.000Z');
				expect(new kk_date('23FridayAugust2024', 'DddddMMMMYYYY').format('YYYY-MM-DD')).toBe('2024-08-23');
				expect(() => new kk_date('2024111 SaturdayPM', 'YYYYMD ddddA', { strict: true })).toThrow('Invalid Date');
			}
		}
		kk_date.caching({ status: false });
	});
});
