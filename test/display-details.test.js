const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { runInZone } = require('./helpers/run-in-zone');
const { isWindows, SYSTEM_LANGUAGE, languageOf, longName } = require('./helpers/system');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INSTANT = Date.UTC(2024, 7, 23, 22, 5, 7);

function reset() {
	kk_date.config({ timezone: 'UTC', locale: 'en' });
}
beforeEach(reset);
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' }));

describe('toString(), toDateString() and toTimeString() show the timezone of the system', () => {
	const METHODS = "['toString', 'toDateString', 'toTimeString']";
	// (the name of the timezone is in the language of the system)
	const ENGLISH = { LC_ALL: 'en_US.UTF-8', LANG: 'en_US.UTF-8' };

	test('whatever timezone is configured, for the instance or for all', () => {
		const shown = runInZone(
			'America/New_York',
			`const show = (date) => ${METHODS}.map((method) => date[method]());
			const alone = show(new kk_date(${INSTANT}));
			const own = show(new kk_date(${INSTANT}).tz('Asia/Tokyo'));
			const configured = show(new kk_date(${INSTANT}).config({ timezone: 'Europe/Istanbul', locale: 'tr' }));
			kk_date.config({ timezone: 'Asia/Tokyo', locale: 'de' });
			return [alone, own, configured, show(new kk_date(${INSTANT}))];`,
			undefined,
			'',
			ENGLISH,
		);
		const name = isWindows ? longName(SYSTEM_LANGUAGE, 'America/New_York', INSTANT) : 'Eastern Daylight Time';
		// 22:05 UTC is 18:05 in New York, and the next day in Tokyo and Istanbul
		expect(shown).toEqual(Array(4).fill([`Fri Aug 23 2024 18:05:07 GMT-0400 (${name})`, 'Fri Aug 23 2024', `18:05:07 GMT-0400 (${name})`]));
	});

	test('like the methods of Date, in this timezone', () => {
		const date = new kk_date(INSTANT).tz(SYSTEM_TIMEZONE === 'Asia/Tokyo' ? 'America/New_York' : 'Asia/Tokyo');
		for (const method of ['toString', 'toDateString', 'toTimeString', 'toUTCString', 'toISOString', 'toJSON']) {
			expect(date[method]()).toBe(new Date(INSTANT)[method]());
		}
	});
});

describe('the language of toLocaleString() and the like', () => {
	const show = (settings) => `${settings}
		const date = new kk_date(${INSTANT}).tz('America/New_York');
		return [date.toLocaleDateString({ dateStyle: 'full' }), date.toLocaleString(), date.toLocaleTimeString()];`;
	const expected = (locale) => {
		const date = new Date(INSTANT);
		const timeZone = 'America/New_York';
		return [
			date.toLocaleDateString(locale, { dateStyle: 'full', timeZone }),
			date.toLocaleString(locale, { timeZone }),
			date.toLocaleTimeString(locale, { timeZone }),
		];
	};
	const inLanguage = (name, settings) => runInZone('Asia/Tokyo', show(settings), undefined, '', { LC_ALL: `${name}.UTF-8`, LANG: `${name}.UTF-8` });

	test.each(['tr_TR', 'de_DE', 'en_US'])('is that of the system (%s) until one is configured', (name) => {
		const locale = languageOf(name);
		expect(inLanguage(name, '')).toEqual(expected(locale));
		// other settings are not a language
		expect(inLanguage(name, "kk_date.config({ timezone: 'UTC', weekStartDay: 1 }); kk_date.setTimezone('Asia/Tokyo');")).toEqual(expected(locale));
	});

	test('is the configured one afterwards, also when it is the default', () => {
		expect(inLanguage('tr_TR', "kk_date.config({ locale: 'de' });")).toEqual(expected('de'));
		expect(inLanguage('tr_TR', "kk_date.config({ locale: 'en' });")).toEqual(expected('en'));
	});

	test('is that of the instance first', () => {
		kk_date.config({ locale: 'de' });
		const date = new kk_date(INSTANT).config({ locale: 'fr' }).tz('America/New_York');
		expect([date.toLocaleDateString({ dateStyle: 'full' }), date.toLocaleString(), date.toLocaleTimeString()]).toEqual(expected('fr'));
	});

	test('of format() is not that of the system: it starts in English on every machine', () => {
		const names = "return new kk_date('2024-08-23').format('dddd, DD MMMM YYYY');";
		expect(runInZone('UTC', names, undefined, '', { LC_ALL: 'tr_TR.UTF-8', LANG: 'tr_TR.UTF-8' })).toBe('Friday, 23 August 2024');
	});
});

test('AM and PM are the same in every language', () => {
	for (const locale of ['tr', 'de', 'ar', 'ja', 'zh', 'ko', 'hi', 'es', 'el', 'vi']) {
		for (const [text, upper, lower] of [
			['2024-08-23 10:30', '10:30 AM', 'am'],
			['2024-08-23 22:30', '10:30 PM', 'pm'],
			['2024-08-23 00:30', '12:30 AM', 'am'],
			['2024-08-23 12:30', '12:30 PM', 'pm'],
		]) {
			const own = new kk_date(text).config({ locale });
			expect(`${locale} ${own.format('hh:mm A')}|${own.format('hh:mm')}|${own.format('a')}`).toBe(`${locale} ${upper}|${upper}|${lower}`);
			kk_date.config({ locale });
			expect(`${locale} ${new kk_date(text).format('hh:mm A|a')}`).toBe(`${locale} ${upper}|${lower}`);
			kk_date.config({ locale: 'en' });
		}
	}
});

test('zzz is in the language of the instance, or else the global one', () => {
	const summer = Date.UTC(2024, 6, 15, 12);
	const nameOf = (locale, timeZone) =>
		new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: 'long' }).formatToParts(summer).find(({ type }) => type === 'timeZoneName').value;
	expect(nameOf('de', 'Asia/Tokyo')).toBe('Japanische Normalzeit');
	const names = new Set();
	// (timezones every version of the engine has a name for: Istanbul was only "GMT+3" for a long time)
	for (const zone of ['Asia/Tokyo', 'America/New_York', 'Europe/Berlin']) {
		for (const locale of ['de', 'tr', 'fr', 'ja', 'en']) {
			names.add(nameOf(locale, zone));
			expect(new kk_date(summer).tz(zone).config({ locale }).format('zzz')).toBe(nameOf(locale, zone));
			kk_date.config({ locale });
			expect(new kk_date(summer).tz(zone).format('[in] zzz')).toBe(`in ${nameOf(locale, zone)}`);
			// ... also for another date, and next to an instance with a language of its own
			expect(new kk_date(summer + 1).tz(zone).config({ locale: 'es' }).format('zzz')).toBe(nameOf('es', zone));
			kk_date.config({ locale: 'en' });
		}
	}
	expect(names.size).toBe(15);
});

describe('text without brackets that has no letters stays where it is', () => {
	test.each([
		'(YYYY)',
		'#YYYY',
		' YYYY-MM-DD ',
		'- DD.MM.',
		'...HH:mm...',
		'«dddd»',
		'/MM/',
		'[(]YYYY)',
		'((YYYY))',
		'1. MM',
		'.SSS',
		'→ dddd',
	])('%j', (template) => {
		const expected = moment.utc(INSTANT).format(template);
		expect(new kk_date(INSTANT).format(template)).toBe(expected);
		expect(expected[0]).toBe(template === '[(]YYYY)' ? '(' : template[0]);
	});
});

describe('an instance whose date has become invalid', () => {
	const invalid = () => {
		const date = new kk_date('2024-08-23');
		date.getDate().setTime(Number.NaN); // (the Date of the instance is no copy)
		return date;
	};

	test.each([
		'toString',
		'toDateString',
		'toTimeString',
		'toISOString',
		'toJSON',
		'toUTCString',
		'toLocaleString',
		'toLocaleDateString',
		'toLocaleTimeString',
		'getTime',
		'valueOf',
		'valueOfLocal',
		'format',
		'fromNow',
		'getDate',
		'clone',
	])('%s() throws the error of kk-date', (method) => {
		// (Date says "Invalid Date" as a text, or throws "Invalid time value")
		expect(() => invalid()[method]()).toThrow(new Error('Invalid Date'));
	});

	test('isValid() is false', () => {
		expect(invalid().isValid()).toBe(false);
		expect(new kk_date('2024-08-23').isValid()).toBe(true);
	});

	test('valueOfLocal(false) does not check it', () => {
		for (const timezone of [SYSTEM_TIMEZONE, 'Asia/Tokyo', 'America/New_York']) {
			kk_date.setTimezone(timezone);
			expect(invalid().valueOfLocal(false)).toBeNaN();
			expect(() => invalid().valueOfLocal(true)).toThrow(new Error('Invalid Date'));
		}
	});
});
