const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
require('moment/locale/de');
const { runInZone } = require('./helpers/run-in-zone');
const { isWindows, SYSTEM_LANGUAGE } = require('./helpers/system');
const { engineWithLanguages } = require('./helpers/engine-with-languages');

// config() takes every well-formed language tag. For one the engine has no names for, Intl answers in the language of
// the system: such a setting must not make the result depend on the machine.

// 23 August 2024 was a Friday
const FRIDAY = Date.UTC(2024, 7, 23, 10);
const NOW = Date.UTC(2024, 7, 23, 13);
// Not a language ('xx', 'zz-DE'), codes of a country instead of its language (Japan, Czechia, Greece, China, Ukraine,
// Korea, Denmark), and a language nobody has data for (Klingon)
const UNKNOWN = ['xx', 'zz-DE', 'jp', 'cz', 'gr', 'cn', 'ua', 'kr', 'dk', 'tlh', 'tlh-TR', 'xx-u-nu-latn'];

// Everything that is displayed in a language. (Code, as it also runs in other processes.)
const DISPLAY = `(date) => [
	date.format('dddd ddd dd MMMM MMM D MMMM'),
	date.fromNow(),
	date.clone().tz('Europe/Berlin').format('zzz'),
	date.toLocaleDateString({ dateStyle: 'full' }),
	date.toLocaleTimeString(),
	date.toLocaleString(),
]`;
const display = new Function(`return ${DISPLAY}`)();

// The same from Intl, for languages without another form of August behind a day
function expected(language) {
	const names = (options) => new Intl.DateTimeFormat(language, { ...options, timeZone: 'UTC' }).format(FRIDAY);
	const zone = new Intl.DateTimeFormat(language, { timeZone: 'Europe/Berlin', timeZoneName: 'long' });
	const [long, short, month] = [names({ weekday: 'long' }), names({ weekday: 'short' }), names({ month: 'long' })];
	return [
		`${long} ${short} ${short.slice(0, 2)} ${month} ${names({ month: 'short' })} 23 ${month}`,
		new Intl.RelativeTimeFormat(language).format(-3, 'hour'),
		zone.formatToParts(FRIDAY).find(({ type }) => type === 'timeZoneName').value,
		names({ dateStyle: 'full' }),
		new Date(FRIDAY).toLocaleTimeString(language, { timeZone: 'UTC' }),
		new Date(FRIDAY).toLocaleString(language, { timeZone: 'UTC' }),
	];
}

test('the expected texts are those of the languages', () => {
	expect(expected('en').slice(0, 4)).toEqual([
		'Friday Fri Fr August Aug 23 August',
		'3 hours ago',
		'Central European Summer Time',
		'Friday, August 23, 2024',
	]);
	expect(expected('de').slice(0, 4)).toEqual([
		'Freitag Fr Fr August Aug 23 August',
		'vor 3 Stunden',
		'Mitteleuropäische Sommerzeit',
		'Freitag, 23. August 2024',
	]);
});

describe('whatever the language of the system is', () => {
	const LC_ALL = process.env.LC_ALL;
	afterEach(() => {
		if (LC_ALL === undefined) {
			delete process.env.LC_ALL;
		} else {
			process.env.LC_ALL = LC_ALL;
		}
	});

	const SYSTEMS = [
		['en-US', '3 hours ago'],
		['tr-TR', '3 saat önce'],
		['de-DE', 'vor 3 Stunden'],
		['ar-EG', 'قبل ٣ ساعات'],
		['hr-HR', 'prije 3 sata'],
	];
	const OWN = [[SYSTEM_LANGUAGE, new Intl.RelativeTimeFormat(SYSTEM_LANGUAGE).format(-3, 'hour')]];

	test.each(isWindows ? OWN : SYSTEMS)('%s', (system, inItsLanguage) => {
		process.env.LC_ALL = `${system.replace('-', '_')}.UTF-8`;
		const results = runInZone(
			'UTC',
			`const display = ${DISPLAY};
			const system = [Intl.DateTimeFormat().resolvedOptions().locale, new Intl.RelativeTimeFormat('xx').format(-3, 'hour')];
			const unconfigured = new kk_date(${FRIDAY}).toLocaleString();
			const own = ${JSON.stringify(UNKNOWN)}.map((locale) => [locale, ...display(new kk_date(${FRIDAY}).config({ locale }))]);
			const german = ['de-XX', 'de-Latn-XX'].map((locale) => [locale, ...display(new kk_date(${FRIDAY}).config({ locale }))]);
			const global = ${JSON.stringify(UNKNOWN)}.map((locale) => {
				kk_date.config({ locale });
				return [locale, ...display(new kk_date(${FRIDAY}))];
			});
			const read = ['23 August 2024', 'Friday, 23 August 2024', '15 listopad 2024'].map((text) => new kk_date(text).format('YYYY-MM-DD'));
			return { system, unconfigured, own, german, global, read, strict: kk_date.isValid('23 August 2024', 'DD MMMM YYYY', true) };`,
			NOW,
		);
		// (the process does have that language, and Intl falls back to it)
		expect(results.system).toEqual([system, inItsLanguage]);
		expect(results.own).toEqual(UNKNOWN.map((locale) => [locale, ...expected('en')]));
		expect(results.global).toEqual(UNKNOWN.map((locale) => [locale, ...expected('en')]));
		// a region or a script nobody has data for: the language, as in Intl
		expect(results.german).toEqual(['de-XX', 'de-Latn-XX'].map((locale) => [locale, ...expected('de')]));
		// Croatian for October, but the setting is not Croatian: November, as in Polish and Czech
		expect(results.read).toEqual(['2024-08-23', '2024-08-23', '2024-11-15']);
		expect(results.strict).toBe(true);
		// as long as no language is set, toLocaleString() is that of the system
		expect(results.unconfigured).toBe(new Date(FRIDAY).toLocaleString(system, { timeZone: 'UTC' }));
	});
});

describe('with a global language', () => {
	const kk_date = require('../index');
	const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

	beforeEach(() => {
		jest.useFakeTimers({ now: NOW });
		kk_date.config({ timezone: 'UTC', locale: 'de' });
	});
	afterEach(() => {
		jest.useRealTimers();
	});
	afterAll(() => {
		moment.locale('en');
		kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
	});

	test('an instance whose language is missing uses it, like moment', () => {
		moment.locale('de');
		for (const locale of UNKNOWN) {
			const date = new kk_date(FRIDAY).config({ locale });
			expect([locale, ...display(date)]).toEqual([locale, ...expected('de')]);
			// (moment does have Klingon)
			if (!locale.startsWith('tlh')) {
				const reference = moment.utc(FRIDAY).locale(locale);
				expect([date.format('dddd MMMM'), date.fromNow()]).toEqual([reference.format('dddd MMMM'), reference.fromNow()]);
			}
		}
	});

	test('it follows a change of the global one', () => {
		const date = new kk_date(FRIDAY).config({ locale: 'xx' });
		const german = new kk_date(FRIDAY).config({ locale: 'de' });
		for (const [locale, shown] of [
			['de', 'de'],
			['fr', 'fr'],
			['en', 'en'],
			['tr', 'tr'],
			['cz', 'en'],
			['de', 'de'],
		]) {
			kk_date.config({ locale });
			expect([locale, ...display(date)]).toEqual([locale, ...expected(shown)]);
			expect([locale, ...display(new kk_date(FRIDAY).config({ locale: 'xx' }))]).toEqual([locale, ...expected(shown)]);
			expect([locale, ...display(new kk_date(FRIDAY))]).toEqual([locale, ...expected(shown)]);
			expect([locale, ...display(german)]).toEqual([locale, ...expected('de')]);
		}
	});

	test('it follows it when no other language is asked for in between', () => {
		const date = new kk_date(FRIDAY).config({ locale: 'xx' });
		for (const locale of ['de', 'fr', 'en']) {
			kk_date.config({ locale });
			expect(display(date)).toEqual(expected(locale));
		}
	});

	test('an Intl.Locale is taken like its tag', () => {
		for (const [tag, shown] of [
			['tr', 'tr'],
			['xx', 'de'],
			['de-XX', 'de'],
		]) {
			expect([tag, ...display(new kk_date(FRIDAY).config({ locale: new Intl.Locale(tag) }))]).toEqual([tag, ...expected(shown)]);
		}
		kk_date.config({ locale: new Intl.Locale('jp') });
		expect(display(new kk_date(FRIDAY))).toEqual(expected('en'));
		kk_date.config({ locale: new Intl.Locale('fr') });
		expect(display(new kk_date(FRIDAY))).toEqual(expected('fr'));
		expect(new kk_date('23 août 2024').format('YYYY-MM-DD')).toBe('2024-08-23');
	});

	test('a text that is no language tag is still an error', () => {
		for (const locale of ['foo_bar', 'x', 'this is none', 'en-']) {
			expect(() => new kk_date(FRIDAY).config({ locale })).toThrow('locale not valid for BCP 47, config error !');
			expect(() => kk_date.config({ locale })).toThrow(RangeError);
			expect(() => kk_date.prepare({ locales: [locale] })).toThrow(RangeError);
		}
		expect(display(new kk_date(FRIDAY))).toEqual(expected('de'));
	});
});

describe('in an engine without the data of most languages', () => {
	let restore = () => {};
	beforeEach(() => {
		jest.useFakeTimers({ now: NOW });
	});
	afterEach(() => {
		restore();
		jest.useRealTimers();
	});

	function load(find, system) {
		restore = engineWithLanguages(find, system);
		let kk_date;
		jest.isolateModules(() => {
			kk_date = require('../index');
		});
		kk_date.config({ timezone: 'UTC' });
		return kk_date;
	}
	const onlyEnglish = (tag) => (tag.split('-')[0] === 'en' ? tag : undefined);

	// The Node.js package of Alpine Linux, on a German system. An application that starts with
	// kk_date.config({ locale: 'tr' }) has to start there, too.
	test('only English: names are English, and no text is read as another date', () => {
		const english = expected('en');
		const british = expected('en-GB');
		const kk_date = load(onlyEnglish, 'de');
		expect(new Intl.DateTimeFormat('tr', { month: 'long' }).format(Date.UTC(2024, 9, 15))).toBe('Oktober');
		expect(kk_date.prepare({ locales: ['tr', 'xx'] })).toBe(true);
		for (const locale of ['tr', 'de', 'fr-CA', 'zh-TW', 'xx', 'en']) {
			expect([locale, ...display(new kk_date(FRIDAY).config({ locale }))]).toEqual([locale, ...english]);
			expect(kk_date.config({ locale })).toBe(true);
			expect([locale, ...display(new kk_date(FRIDAY))]).toEqual([locale, ...english]);
			expect(new kk_date('Friday, 23 August 2024').format('YYYY-MM-DD')).toBe('2024-08-23');
			for (const text of ['15 Ocak 2024', '15 janvier 2024', '15 Oktober 2024', '15 kasım 2024']) {
				expect(() => new kk_date(text)).toThrow('Invalid Date');
			}
			expect(kk_date.isValid('15 Oktober 2024', 'DD MMMM YYYY', true)).toBe(false);
			expect(kk_date.isValid('15 October 2024', 'DD MMMM YYYY', true)).toBe(true);
			expect(display(new kk_date(FRIDAY).config({ locale: 'en-GB' }))).toEqual(british);
		}
	});

	// Hermes on Android compares a tag with the exact ones it has
	test('a tag with a region is not listed: its language', () => {
		const german = expected('de');
		const kk_date = load((tag) => (tag === 'de' || tag === 'en' ? tag : undefined), 'tr');
		for (const locale of ['de-XX', 'de-Latn-XX', 'DE-at', 'de-u-nu-latn']) {
			expect([locale, ...display(new kk_date(FRIDAY).config({ locale }))]).toEqual([locale, ...german]);
		}
		expect(display(new kk_date(FRIDAY).config({ locale: 'fr-CA' }))).toEqual(expected('en'));
	});

	// An app that loads the data of a language, or a polyfill for all of Intl, after its first screen: "no" was the answer until it was started again
	describe('a language that is there later', () => {
		const TURKISH = {
			names: [(kk_date) => new kk_date(FRIDAY).config({ locale: 'tr' }).format('dddd D MMMM'), 'Cuma 23 Ağustos'],
			'names with the global language': [
				(kk_date) => {
					kk_date.config({ locale: 'tr' });
					return new kk_date(FRIDAY).format('dddd D MMMM');
				},
				'Cuma 23 Ağustos',
			],
			'a text': [(kk_date) => new kk_date('23 Ağustos 2024 10:30').format('YYYY-MM-DD HH:mm'), '2024-08-23 10:30'],
			'a text with a format': [(kk_date) => new kk_date('23 Ağustos 2024', 'DD MMMM YYYY').format('YYYY-MM-DD'), '2024-08-23'],
			'isValid()': [(kk_date) => kk_date.isValid('23 Ağustos 2024 Cuma', 'D MMMM YYYY dddd', true), true],
			'fromNow()': [(kk_date) => new kk_date(FRIDAY).config({ locale: 'tr' }).fromNow(), '3 saat önce'],
			// ("23.08.2024", without the zero since CLDR 49)
			'toLocaleDateString()': [
				(kk_date) => new kk_date(FRIDAY).config({ locale: 'tr' }).toLocaleDateString(),
				new Date(FRIDAY).toLocaleDateString('tr', { timeZone: 'UTC' }),
			],
			'the name of a timezone': [
				(kk_date) => new kk_date(FRIDAY).config({ locale: 'tr', timezone: 'Europe/Berlin' }).format('zzz'),
				new Intl.DateTimeFormat('tr', { timeZone: 'Europe/Berlin', timeZoneName: 'long' })
					.formatToParts(FRIDAY)
					.find(({ type }) => type === 'timeZoneName').value,
			],
		};
		const names = Object.keys(TURKISH);
		const ask = (kk_date, name) => {
			try {
				return TURKISH[name][0](kk_date);
			} catch (error) {
				return error.message;
			}
		};
		const onlyWithTurkish = (tag) => (['en', 'tr'].includes(tag.split('-')[0]) ? tag : undefined);

		// What has been asked before: nothing, each of them alone, all of them. (Each copy is asked for one after another)
		const HISTORIES = [[], ...names.map((name) => [name]), names];
		const LATER = {
			'another Intl has it': () => {
				restore();
			},
			'a polyfill has it as soon as its data is loaded': (kk_date) => {
				let hasTurkish = false;
				restore();
				restore = engineWithLanguages((tag) => (hasTurkish ? onlyWithTurkish(tag) : onlyEnglish(tag)), 'en');
				for (const name of names) {
					ask(kk_date, name);
				}
				// (or the global language, which is looked for again first, would be the one that notices it for a text)
				kk_date.config({ locale: 'en' });
				hasTurkish = true;
			},
		};

		test.each(Object.keys(LATER))('%s', (title) => {
			const wrong = [];
			let missing = 0;
			HISTORIES.forEach((history, i) => {
				const kk_date = load(onlyEnglish, 'en');
				for (const name of history) {
					missing += ask(kk_date, name) === TURKISH[name][1] ? 0 : 1;
				}
				LATER[title](kk_date);
				// (another one is the first that notices it)
				for (let j = 0; j < names.length; j++) {
					const name = names[(i + j) % names.length];
					const answer = ask(kk_date, name);
					if (answer !== TURKISH[name][1]) {
						wrong.push([`after ${history}`, j, name, answer]);
					}
				}
				restore();
			});
			expect(wrong).toEqual([]);
			expect(missing).toBe(2 * names.length);
		});
	});

	test('a tag that is not listed but answered in its language, as on a phone in Taiwan', () => {
		// "zh" alone is written with the simplified characters
		const traditional = expected('zh-Hant-TW');
		expect(traditional[0]).toContain('週五');
		const kk_date = load((tag) => (tag === 'zh' || tag === 'en' ? tag : undefined), 'zh-Hant-TW');
		expect(display(new kk_date(FRIDAY).config({ locale: 'zh-TW' }))).toEqual(traditional);
	});
});

// Safari and Bun have names in them, Node.js does not. In an engine that has English and one of them, whose names are those of Maori here
// (which it does not have), a date with such a name is read
describe('languages other engines have names in', () => {
	const originals = Object.getOwnPropertyDescriptors(Intl);
	const AUGUST = new Intl.DateTimeFormat('mi', { month: 'long', timeZone: 'UTC' }).format(Date.UTC(2024, 7, 23)); // "Ākuhata"
	afterEach(() => Object.defineProperties(Intl, originals));
	const load = (language) => {
		engineWithLanguages((tag) => (tag === language ? 'mi' : tag === 'en' ? tag : undefined), 'en');
		let copy;
		jest.isolateModules(() => {
			copy = require('../index');
		});
		return copy;
	};
	const readIn = (language) => {
		const copy = load(language);
		try {
			return new copy(`23 ${AUGUST} 2024`, { timezone: 'UTC' }).format('YYYY-MM-DD');
		} catch (error) {
			return error.message;
		}
	};

	test.each('byn cic gez gn iu kaj kcg mus myv nr osa ss tig trv ts ve wal'.split(' '))('%s', (language) => {
		expect(readIn(language)).toBe('2024-08-23');
	});

	test('(an engine without any of them does not know the name)', () => {
		expect(readIn('tlh')).toBe('Invalid Date');
	});
});
