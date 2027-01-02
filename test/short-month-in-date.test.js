const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { monthAlone, monthInDate, monthBeforeDay } = require('./helpers/month-in-date');
const { runInZone } = require('./helpers/run-in-zone');

// "3. März 2024" and "3. Okt. 2024": in German, as in Norwegian, Kyrgyz and others, a month has another abbreviation in a date than alone ("Mär" and
// "Okt"). Up to 5.2.0, MMM was the one that stands alone everywhere. What is expected comes from Intl, and from moment where it agrees.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en' });
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

const LETTERS = [...'abcdefghijklmnopqrstuvwxyz'];
const CODES = LETTERS.flatMap((a) => LETTERS.flatMap((b) => [a + b, ...LETTERS.map((c) => a + b + c)]));
// The regions and scripts whose names are others than those of the language
const REGIONS = ['ar-IQ', 'bn-IN', 'de-AT', 'de-CH', 'en-AU', 'en-CA', 'en-GB', 'en-IN', 'en-US', 'es-CL', 'es-CO', 'es-MX', 'es-PE', 'es-UY'];
REGIONS.push('ff-Adlm', 'fr-CA', 'hi-Latn', 'ks-Deva', 'nb-NO', 'pt-BR', 'pt-PT', 'sd-Deva', 'sr-Latn', 'uz-Cyrl', 'zh-Hant');
const LANGUAGES = [...new Set(Intl.DateTimeFormat.supportedLocalesOf([...CODES, ...REGIONS]))];
const WIDELY_USED = ['de', 'nb', 'no', 'nn', 'en-AU', 'es-CL', 'es-PE', 'de-AT'];
const DAYS = Array.from({ length: 12 }, (_, month) => Date.UTC(2024, month, 3, 14, 7));

const show = (ms, locale, template) => new kk_date(ms).config({ locale }).format(template);
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const intl = (locale, options) => new Intl.DateTimeFormat(locale, { calendar: 'gregory', timeZone: 'UTC', ...options });
const inDate = (locale, ms) => monthInDate(locale, new Date(ms), 'short', 'UTC');
const alone = (locale, ms) => monthAlone(locale, new Date(ms), 'short', 'UTC');
const read = (...args) => {
	try {
		return new kk_date(...args).format('YYYY-MM-DD');
	} catch (error) {
		return error.message;
	}
};

describe('MMM behind a day', () => {
	test('is what Intl writes in a date, in every language', () => {
		const wrong = [];
		const others = new Set();
		for (const locale of LANGUAGES) {
			for (const ms of DAYS) {
				const name = inDate(locale, ms);
				if (name !== alone(locale, ms)) {
					others.add(locale);
				}
				for (const [template, expected] of [
					['D MMM', `3 ${name}`],
					['D. MMM YYYY', `3. ${name} 2024`],
					['DD-MMM-YYYY HH:mm', `03-${name}-2024 14:07`],
					['DD [de] MMM', `03 de ${name}`],
					['DDMMMYYYY', `03${name}2024`],
					['Do MMM YYYY', `3rd ${name} 2024`],
				]) {
					const text = show(ms, locale, template);
					if (text !== expected) {
						wrong.push(`${locale} ${template}: ${text}, not ${expected}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		// (there are more, which depend on the data of the engine: in Node.js 22.0, "June" is also the one that stands alone in Australia)
		expect([...others]).toEqual(
			expect.arrayContaining(['de', 'de-AT', 'nb', 'no', 'nn', 'es-CL', 'es-PE', 'bn', 'cy', 'fo', 'ky', 'lb', 'ru', 'uz']),
		);
	});

	test('is the whole date of Intl, in the languages that write it in this order', () => {
		for (const [locale, template] of [
			['de', 'D. MMM YYYY'],
			['de-AT', 'D. MMM YYYY'],
			['nb', 'D. MMM YYYY'],
			['nn', 'D. MMM YYYY'],
			['en-AU', 'D MMM YYYY'],
			['es-CL', 'D MMM YYYY'],
			['ru', 'D MMM YYYY [г.]'],
		]) {
			const dates = intl(locale, { day: 'numeric', month: 'short', year: 'numeric' });
			expect([locale, ...DAYS.map((ms) => show(ms, locale, template))]).toEqual([locale, ...DAYS.map((ms) => dates.format(ms))]);
		}
		expect([2, 5, 9].map((month) => show(DAYS[month], 'de', 'D. MMM YYYY'))).toEqual(['3. März 2024', '3. Juni 2024', '3. Okt. 2024']);
	});

	test('is that of moment in German and Norwegian', () => {
		const different = [];
		for (const locale of ['de', 'de-at', 'nb', 'nn']) {
			require(`moment/locale/${locale}`);
			for (const ms of DAYS) {
				const expected = moment.utc(ms).locale(locale).format('D. MMM YYYY');
				if (show(ms, locale, 'D. MMM YYYY') !== expected) {
					different.push(expected);
				}
			}
		}
		// (for September, Intl has "Sept.")
		expect(different).toEqual(['3. Sep. 2024']);
	});

	test('is the name alone where Intl has a number, a part of the name or a preposition in a date', () => {
		for (const [locale, text] of [
			['cs', '3 bře 2024'],
			['zh', '3 3月 2024'],
			['ja', '3 3月 2024'],
			['pt-PT', '3 mar. 2024'],
			['ca', '3 març 2024'],
			['dz', '3 སྤྱི་ཟླ་༣ 2024'],
		]) {
			expect([locale, show(DAYS[2], locale, 'D MMM YYYY')]).toEqual([locale, text]);
			expect(show(DAYS[2], locale, 'D MMM YYYY')).toContain(intl(locale, { month: 'short' }).format(DAYS[2]));
		}
		expect(show(DAYS[3], 'ca', 'D MMM')).toBe('3 abr.'); // ("d’abr." in Intl)
	});
});

describe('MMM anywhere else', () => {
	const ALONE = ['MMM', 'MMM YYYY', 'YYYY MMM', '[x] MMM [D]', 'MMM, DD.MM.YYYY', 'DD.MM.YYYY, MMM', 'D HH MMM'];
	const wordOf = (ms, locale, template) => show(ms, locale, template.replace('MMM', '[<]MMM[>]')).split('<')[1].split('>')[0];

	test('is the name that stands alone, in every language', () => {
		const wrong = [];
		for (const locale of LANGUAGES) {
			for (const ms of DAYS) {
				for (const template of ALONE) {
					if (wordOf(ms, locale, template) !== alone(locale, ms)) {
						wrong.push(`${locale} ${template}: ${wordOf(ms, locale, template)}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(ALONE.map((template) => wordOf(DAYS[2], 'de', template))).toEqual(ALONE.map(() => 'Mär'));
	});

	test('so it is in front of a day, but in languages that write their dates in this order, as MMMM', () => {
		const wrong = [];
		let inThisOrder = 0;
		for (const locale of LANGUAGES) {
			for (const ms of DAYS) {
				const name = monthBeforeDay(locale, new Date(ms), 'short', 'UTC');
				inThisOrder += name === alone(locale, ms) ? 0 : 1;
				for (const [template, expected] of [
					['MMM D', `${name} 3`],
					['MMM DD, YYYY', `${name} 03, 2024`],
					['YYYY-MMM-DD', `2024-${name}-03`],
				]) {
					if (show(ms, locale, template) !== expected) {
						wrong.push(`${locale} ${template}: ${show(ms, locale, template)}, not ${expected}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(inThisOrder).toBeGreaterThan(0);
		expect(show(DAYS[2], 'de', 'MMM D, YYYY')).toBe('Mär 3, 2024');
	});

	test('the full name is what it was: in German the same everywhere', () => {
		for (const ms of DAYS) {
			const name = intl('de', { month: 'long' }).format(ms);
			expect(show(ms, 'de', 'D. MMMM YYYY, MMMM')).toBe(`3. ${name} 2024, ${name}`);
		}
	});
});

describe('a period in the template behind an abbreviation', () => {
	test('is the one of the name: there are never two', () => {
		expect([0, 2, 4, 9].map((month) => show(DAYS[month], 'de', 'D. MMM. YYYY'))).toEqual([
			'3. Jan. 2024',
			'3. März. 2024',
			'3. Mai. 2024',
			'3. Okt. 2024',
		]);
		expect([0, 2, 4, 9].map((month) => show(DAYS[month], 'fr', 'D MMM. YYYY'))).toEqual([
			'3 janv. 2024',
			'3 mars. 2024',
			'3 mai. 2024',
			'3 oct. 2024',
		]);
		expect(show(DAYS[9], 'fr', 'ddd. D MMM., MMM. YYYY')).toBe('jeu. 3 oct., oct. 2024');
		expect(show(DAYS[9], 'pt', 'dd. D')).toBe('qui. 3');
		expect(show(DAYS[9], 'de', 'D. MMM[.] YYYY')).toBe('3. Okt. 2024'); // (in brackets it is the same text)
		expect(show(DAYS[9], 'de', 'D. MMM...')).toBe('3. Okt...');
		// Nothing but a period directly behind it
		expect(show(DAYS[9], 'de', 'D. MMM .YYYY, D. MMM, ')).toBe('3. Okt. .2024, 3. Okt., ');
		expect(show(DAYS[9], 'fr', 'ddd .D')).toBe('jeu. .3');
		expect(show(DAYS[9], 'en', 'D. MMM. YYYY')).toBe('3. Oct. 2024');
	});

	test('in every language, for every abbreviation', () => {
		const wrong = [];
		let withPeriod = 0;
		const week = Array.from({ length: 7 }, (_, day) => Date.UTC(2024, 8, 1 + day));
		for (const locale of LANGUAGES) {
			for (const [token, days] of [
				['MMM', DAYS],
				['ddd', week],
				['dd', week],
			]) {
				for (const ms of days) {
					for (const [front, behind] of [
						['', '[|]'],
						['D ', ' YYYY'],
						['', ' D'],
					]) {
						const [name, withBoth] = [show(ms, locale, `${front}[<]${token}[>]${behind}`), show(ms, locale, `${front}[<]${token}.[>]${behind}`)];
						withPeriod += name.includes('.>') ? 1 : 0;
						if (withBoth !== name.replace(/\.?>/, '.>')) {
							wrong.push(`${locale} ${token}: ${withBoth}, for ${name}`);
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(withPeriod).toBeGreaterThan(1000);
	});

	test('a full name has no period of its own, and keeps that of the template', () => {
		expect(show(DAYS[9], 'de', 'dddd. D. MMMM. YYYY')).toBe('Donnerstag. 3. Oktober. 2024');
	});
});

describe('what is printed is read', () => {
	const TEMPLATES = ['D MMM YYYY', 'D. MMM YYYY', 'DD MMM YYYY', 'Do MMM YYYY', 'D. MMM. YYYY', 'DD MMM YYYY HH:mm', 'dddd, D. MMM YYYY'];
	// (with a format: "2024年1月" and a day without a space is more than one date)
	const WITH_FORMAT = ['DDMMMYYYY', 'D-MMM-YY', 'ddd. D. MMM. YYYY', 'dd., D MMM YYYY', 'MMM. D, YYYY'];
	// (a third of the templates for each month, and four months for each template)
	const wrongIn = (locale, global, templates, hasPlain) => {
		const wrong = [];
		for (const [month, ms] of DAYS.entries()) {
			for (const template of templates.filter((_, i) => i % 3 === month % 3)) {
				const text = show(ms, locale, template);
				kk_date.config({ locale: global });
				const days = [read(text, template), read(text, template, { strict: true })];
				if (hasPlain) {
					days.push(read(text), read(text, { strict: true }));
				}
				const isRight = days.every((day) => day === isoDay(ms)) && kk_date.isValid(text, template) && kk_date.isValid(text, template, true);
				if (!isRight) {
					wrong.push(`${locale} in ${global}, ${template}: ${text} ${days}`);
				}
			}
		}
		return wrong;
	};

	test('in every language, when it is the global one', () => {
		expect(LANGUAGES.flatMap((locale) => wrongIn(locale, locale, TEMPLATES, true))).toEqual([]);
		expect(LANGUAGES.flatMap((locale) => wrongIn(locale, locale, WITH_FORMAT, false))).toEqual([]);
	});

	test('with caching() on, and the second time', () => {
		kk_date.caching({ status: true, defaultTtl: 60 });
		try {
			for (let i = 0; i < 2; i++) {
				expect(WIDELY_USED.flatMap((locale) => wrongIn(locale, locale, TEMPLATES, true))).toEqual([]);
			}
		} finally {
			kk_date.caching({ status: false });
		}
	});

	test('in German and Norwegian, whatever language is global', () => {
		for (const global of ['en', 'tr', 'fr', 'ja']) {
			expect(['de', 'nb'].flatMap((locale) => wrongIn(locale, global, TEMPLATES, true))).toEqual([]);
		}
	});

	test('and the text of before: the name alone behind a day', () => {
		const wrong = [];
		for (const locale of LANGUAGES) {
			kk_date.config({ locale });
			for (const [month, ms] of DAYS.entries()) {
				const template = ['D MMM YYYY', 'D. MMM YYYY', 'DD MMM YYYY'][month % 3];
				const text = template.replace(/D+/, (day) => '3'.padStart(day.length, '0')).replace('MMM YYYY', `${alone(locale, ms)} 2024`);
				const days = [read(text), read(text, template), read(text, template, { strict: true })];
				if (days.some((day) => day !== isoDay(ms)) || !kk_date.isValid(text, template) || !kk_date.isValid(text, template, true)) {
					wrong.push(`${locale} ${text}: ${days}`);
				}
			}
		}
		expect(wrong).toEqual([]);
		for (const text of ['3. Mär 2024', '3. März 2024', '3 Okt 2024', '3 Okt. 2024']) {
			kk_date.config({ locale: 'en' });
			expect([text, read(text), kk_date.isValid(text, text[1] === '.' ? 'D. MMM YYYY' : 'D MMM YYYY', true)]).toEqual([
				text,
				text.includes('M') ? '2024-03-03' : '2024-10-03',
				true,
			]);
		}
	});

	// "Termin, 3 Okt 2024" was read, and no text with a period
	test('behind a word with a comma, as a name without a period is', () => {
		for (const [global, locale, label] of [
			['de', 'de', 'Termin'],
			['en', 'de', 'Termin'],
			['nb', 'nb', 'Avtale'],
			['fr', 'fr', 'Réunion'],
			['en', 'nn', 'tys'],
		]) {
			for (const ms of DAYS) {
				const text = show(ms, locale, `[${label}], D MMM YYYY`);
				const withTime = show(ms, locale, `[${label}], D MMM YYYY HH:mm`);
				kk_date.config({ locale: global });
				expect([text, read(text), new kk_date(text).detected_format]).toEqual([text, isoDay(ms), 'dddd, DD MMMM YYYY']);
				expect([withTime, new kk_date(withTime).format('YYYY-MM-DD HH:mm')]).toEqual([withTime, `${isoDay(ms)} 14:07`]);
			}
		}
		kk_date.config({ locale: 'de' });
		for (const text of ['Termin, 3 Abs. 2024', 'Termin, 3 Okt.. 2024', 'Termin, 32 Okt. 2024', 'Termin, 3. Okt. 24 Uhr']) {
			expect([text, read(text)]).toEqual([text, 'Invalid Date']);
		}
		// Two months are no date, but for a weekday that is a month as well; nor is a month that is another one in a second language (June in Croatian)
		for (const [text, expected] of [
			['Nov, 10 Okt. 2024', 'Invalid Date'],
			['Jan, 10 juil. 2024', 'Invalid Date'],
			['mar, 10 juil. 2024', '2024-07-10'],
			['Termin, 14 lip. 2015', 'Invalid Date'],
			['Sonntag, 14 lip. 2015', 'Invalid Date'],
		]) {
			expect([text, read(text)]).toEqual([text, expected]);
		}
		// A weekday in front of it has to be the right one in a strict parse
		expect([read('Montag, 30 Sept. 2024', { strict: true }), read('Dienstag, 30 Sept. 2024', { strict: true })]).toEqual([
			'2024-09-30',
			'Invalid Date',
		]);
	});
});

describe('wherever a template is used', () => {
	test('diff_range(), immutable, a global language, and after a change of the language', () => {
		const range = ['30. Sept.', '1. Okt.', '2. Okt.'];
		expect(new kk_date('2024-09-30').config({ locale: 'de' }).diff_range('2024-10-02', 'days', 'D. MMM')).toEqual(range);
		const date = new kk_date.immutable('2024-03-03');
		const german = date.config({ locale: 'de' });
		expect([date, german, german.config({ locale: 'nb' }), date].map((each) => each.format('D. MMM YYYY'))).toEqual([
			'3. Mar 2024',
			'3. März 2024',
			'3. mars 2024',
			'3. Mar 2024',
		]);
		kk_date.config({ locale: 'de' });
		expect(date.format('D. MMM, MMM')).toBe('3. März, Mär');
		kk_date.config({ locale: 'en' });
		expect(date.format('D. MMM, MMM')).toBe('3. Mar, Mar');
	});

	test('toLocaleDateString() is that of Date, as ever', () => {
		for (const options of [undefined, { month: 'short' }, { dateStyle: 'medium' }, { day: 'numeric', month: 'short', year: 'numeric' }]) {
			for (const ms of DAYS) {
				const expected = new Date(ms).toLocaleDateString('de', { ...options, timeZone: 'UTC' });
				expect(new kk_date(ms).toLocaleDateString('de', options)).toBe(expected);
			}
		}
	});
});

describe('how often Intl is asked', () => {
	const COUNTING = `
		let asked = 0;
		const { formatToParts } = Intl.DateTimeFormat.prototype;
		Intl.DateTimeFormat.prototype.formatToParts = function (...args) { asked++; return formatToParts.apply(this, args); };
		const format = Object.getOwnPropertyDescriptor(Intl.DateTimeFormat.prototype, 'format');
		Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', { ...format, get() { asked++; return format.get.call(this); } });`;

	test('once for each month and place, and never again', () => {
		const counts = runInZone(
			'UTC',
			`kk_date.config({ timezone: 'UTC', locale: 'de' });
			const date = new kk_date('2024-10-03');
			const counts = ['D. MMM YYYY', 'D MMM', 'MMM', 'D. MMM. YYYY', 'DD-MMM.'].map((template) => {
				asked = 0;
				date.format(template);
				return asked;
			});
			asked = 0;
			for (let month = 0; month < 12; month++) {
				new kk_date(Date.UTC(2024, month, 3)).format('D. MMM YYYY');
			}
			return [...counts, asked];`,
			undefined,
			COUNTING,
		);
		// (the twelve full names, which show that the engine has the language, the short ones alone, and those in a date. As many as up to now)
		expect(counts).toEqual([36, 0, 0, 0, 0, 0]);
	});

	test('not at all after prepare()', () => {
		const [texts, count] = runInZone(
			'UTC',
			`kk_date.config({ timezone: 'UTC' });
			kk_date.prepare({ locales: ['de'] });
			asked = 0;
			const date = new kk_date(Date.UTC(2024, 9, 3)).config({ locale: 'de' });
			return [['D. MMM YYYY', 'D. MMM. YYYY', 'MMM', 'MMM D', 'ddd. D'].map((template) => date.format(template)), asked];`,
			undefined,
			COUNTING,
		);
		expect(texts).toEqual(['3. Okt. 2024', '3. Okt. 2024', 'Okt', 'Okt 3', 'Do. 3']);
		expect(count).toBe(0);
	});
});

test('an engine without formatToParts() prints the name alone', () => {
	const texts = runInZone(
		'UTC',
		`delete Intl.DateTimeFormat.prototype.formatToParts;
		return ['D. MMM YYYY', 'D. MMM. YYYY', 'MMM D', 'MMM'].map((template) => new kk_date('2024-03-03').config({ locale: 'de' }).format(template));`,
	);
	expect(texts).toEqual(['3. Mär 2024', '3. Mär. 2024', 'Mär 3', 'Mär']);
});
