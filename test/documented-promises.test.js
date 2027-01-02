const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const fs = require('node:fs');
const path = require('node:path');
const moment = require('moment-timezone');
const dayjs = require('dayjs');
const { DateTime } = require('luxon');
const kk_date = require('../index');
const { timeInMilliseconds } = require('../constants');
const { engineWithLanguages } = require('./helpers/engine-with-languages');
const { implementations } = require('./helpers/temporal');

// Sentences of the documentation that say "every", "always", "all" or "never", over everything they are about. (The examples in the
// sentences are run by prose.test.js, the numbers in them by documented-limits.test.js. Many other sentences have a test of their own.)

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const [, Temporal] = implementations.at(-1);
const ENGINE_TEMPORAL = globalThis.Temporal;

const reset = (timezone) => {
	kk_date.config({ timezone, locale: 'en', weekStartDay: 0, strict: false, disambiguation: 'compatible' });
	kk_date.setUserTimezone(timezone);
	kk_date.caching({ status: false, defaultTtl: 1300 });
};
beforeEach(() => reset('UTC'));
afterEach(() => {
	jest.useRealTimers();
	if (ENGINE_TEMPORAL === undefined) {
		delete globalThis.Temporal;
	} else {
		globalThis.Temporal = ENGINE_TEMPORAL;
	}
});
afterAll(() => reset(SYSTEM_TIMEZONE));

const documentOf = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const isSaid = (file, sentence) => documentOf(file).replace(/\s+/g, ' ').includes(sentence);
const REFERENCE = 'docs/API-REFERENCE.md';

/** The message of the error of a call, or null. */
function messageOf(call) {
	try {
		call();
		return null;
	} catch (error) {
		return error.message;
	}
}

const LETTERS = [...'abcdefghijklmnopqrstuvwxyz'];
const CODES = LETTERS.flatMap((a) => LETTERS.flatMap((b) => [a + b, ...LETTERS.map((c) => a + b + c)]));
const LANGUAGES = [...new Set(Intl.DateTimeFormat.supportedLocalesOf(CODES))];

describe('the table of errors in the API reference', () => {
	const [, section] = documentOf(REFERENCE).split('\n## Errors\n');
	// "`Invalid Date: … occurs twice in …`, `… does not exist in …`": all messages of a row, as patterns
	const rows = section.split('\n').filter((line) => /^\| .*`/.test(line));
	const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const patterns = rows.flatMap((row) => {
		const [, messages] = /^\| (.*?) \| /.exec(row);
		return [...messages.matchAll(/`([^`]+)`/g)].map(([, text]) => text);
	});
	const patternOf = (text) => new RegExp(`^${text.split('…').map(escaped).join('[\\s\\S]*')}$`);

	const LONDON = { timezone: 'Europe/London', disambiguation: 'reject' };
	const withoutRelativeTime = (call) => {
		const { RelativeTimeFormat } = Intl;
		delete Intl.RelativeTimeFormat;
		try {
			jest.isolateModules(() => call(require('../index')));
		} finally {
			Intl.RelativeTimeFormat = RelativeTimeFormat;
		}
	};
	// A call for each message, by what the second column says about it
	const CALLS = {
		'Invalid Date': () => new kk_date('no date'),
		'Invalid Date: … occurs twice in …': () => new kk_date('2026-10-25 01:30', LONDON),
		'… does not exist in …': () => new kk_date('2026-03-29 01:30', LONDON),
		'Invalid format ! … !': () => new kk_date('2024-08-23', 'DD.MM.YYYY'),
		'Unsupported Format! … !': () => new kk_date('2024-W34', 'YYYY-[W]WW'),
		'Invalid template !': () => kk_date.isValid('2024-08-23'),
		'template is not right': () => new kk_date().format('[hello]'),
		'Invalid timezone: …': () => new kk_date().tz('Mars/Olympus'),
		'Invalid unit for …: …. Must be one of: …': () => new kk_date().add(1, 'day'),
		'Invalid amount for …: …': () => new kk_date().add('one', 'days'),
		'fromNow() requires …': () => withoutRelativeTime((own) => new own().fromNow()),
		'toTemporalInstant() requires …': () => {
			delete globalThis.Temporal;
			new kk_date().toTemporalInstant();
		},
		'caching() takes …': () => kk_date.caching('on'),
		'status must be …': () => kk_date.caching({ status: 'on' }),
		'defaultTtl must be …': () => kk_date.caching({ defaultTtl: 0 }),
		'prepare() takes …': () => kk_date.prepare('de'),
		'timezones must be an array': () => kk_date.prepare({ timezones: 'UTC' }),
		'locales must be an array': () => kk_date.prepare({ locales: 'de' }),
		'weekStartDay must be …': () => kk_date.config({ weekStartDay: 7 }),
		'strict must be …': () => kk_date.config({ strict: 1 }),
		'disambiguation must be …': () => kk_date.config({ disambiguation: 'first' }),
		'locale not valid …': () => new kk_date().config({ locale: 'pt_BR' }),
		"Unknown option '…': did you mean '…'?": () => new kk_date('2024-08-23', { timeZone: 'UTC' }),
		"Option '…' belongs to …": () => new kk_date('2024-08-23', { locale: 'de' }),
		'config() takes an object of settings, …': () => kk_date.config('de'),
		'Invalid arguments: the order is …': () => new kk_date('2024-08-23', ['YYYY-MM-DD']),
	};

	test('has every message, with the reason it gives', () => {
		expect(rows.length).toBeGreaterThan(17);
		const OF_INTL = ['Intl', 'Incorrect locale information provided'];
		expect([...new Set(patterns)].filter((text) => CALLS[text] === undefined && !OF_INTL.includes(text))).toEqual([]);
		const wrong = Object.entries(CALLS).filter(([text, call]) => !patterns.includes(text) || !patternOf(text).test(messageOf(call)));
		expect(wrong.map(([text, call]) => [text, patterns.includes(text), messageOf(call)])).toEqual([]);
	});

	// Values nobody means, in every place of every function
	const HOSTILE = {
		...{ undefined, null: null, true: true, false: false, zero: 0, minus: -1, half: 0.5, NaN: Number.NaN, Infinity: Number.POSITIVE_INFINITY },
		...{ huge: 1e21, beyond: 8.64e15 + 1, bigint: 5n, symbol: Symbol('days'), empty: '', space: ' ', day: 'day', Days: 'Days', number: '5' },
		...{ proto: '__proto__', constructor: 'constructor', list: [], units: ['days'], object: {}, bare: Object.create(null), code: () => 1 },
		...{ invalid: new Date(Number.NaN), date: new Date(0), regex: /x/, boxed: new String('days'), map: new Map(), text: '2024-08-23' },
		...{
			long: 'x'.repeat(5000),
			duration: kk_date.duration(5, 'days'),
			zone: 'Asia/Tokyo',
			language: 'de',
			token: 'YYYY',
			options: { strict: true },
		},
		...{
			wrong: { timezone: 'Mars/Olympus' },
			bytes: new Uint8Array(3),
			throwing: {
				toString: () => {
					throw new Error('own');
				},
			},
		},
	};
	const ARGUMENTS = {
		...{ add: [1, 'days'], diff: ['2024-08-25', 'days', true], diff_range: ['2024-08-25', 'days', 'YYYY'], set: ['days', 5], get: ['days'] },
		...{ isBetween: ['2024-08-20', '2024-08-25', 'days'], startOf: ['days'], endOf: ['days'], format: ['YYYY'], tz: ['UTC'], config: [{}] },
		...{ toLocaleString: ['de', { dateStyle: 'long' }], toLocaleDateString: ['de', {}], toLocaleTimeString: ['de', {}] },
	};
	const STATIC_ARGUMENTS = {
		...{ isValid: ['2024-08-23', 'YYYY-MM-DD', true], duration: [5, 'days'], getTimezoneInfo: ['UTC', '2024-08-23'], isDST: ['UTC', '2024-08-23'] },
		...{ getTimezoneAbbreviation: ['UTC', '2024-08-23'], getTimezoneOffset: ['UTC', '2024-08-23'], convertToTimezone: ['2024-08-23', 'UTC', 'UTC'] },
	};
	/** The arguments of a function with every hostile value in each place, and one behind the last. */
	function* hostileCalls(name, all) {
		const args = Object.hasOwn(all, name) ? all[name] : [undefined];
		for (let place = 0; place <= args.length; place++) {
			for (const [name, value] of Object.entries(HOSTILE)) {
				yield [`${place} ${name}`, Object.assign([...args], { [place]: value })];
			}
		}
	}

	test('has every error of every function, whatever it is given', () => {
		expect(isSaid(REFERENCE, '`getTimezoneInfo()` and `convertToTimezone()` put `Failed to …` in front')).toBe(true);
		// "The error of Intl … A language or an option of toLocale…String() that does not exist, as for Date"
		const ofIntl = /Incorrect locale information|Language ID should be|[Ii]nvalid language tag|out of range|Invalid option|Cannot convert/;
		const known = [...new Set(patterns)].map(patternOf);
		const others = [];
		let thrown = 0;
		const call = (name, action) => {
			const message = messageOf(action)?.replace(/^Failed to .*?(?=Invalid timezone)/s, '') ?? null;
			reset('UTC');
			if (message !== null) {
				thrown++;
				if (!known.some((pattern) => pattern.test(message)) && !(ofIntl.test(message) && /ocale|config|prepare/.test(name))) {
					others.push(`${name}: ${message.slice(0, 100)}`);
				}
			}
		};
		const methods = Object.getOwnPropertyNames(kk_date.prototype).filter((name) => name !== 'constructor' && !name.startsWith('_'));
		for (const method of methods) {
			for (const [place, args] of hostileCalls(method, ARGUMENTS)) {
				call(`${method} ${place}`, () => new kk_date('2024-08-23T10:30:00Z')[method](...args));
			}
		}
		for (const name of Object.keys(kk_date).filter((key) => typeof kk_date[key] === 'function' && key !== 'immutable')) {
			for (const [place, args] of hostileCalls(name, STATIC_ARGUMENTS)) {
				call(`${name} ${place}`, () => kk_date[name](...args));
			}
		}
		for (const [place, args] of hostileCalls('new', { new: ['2024-08-23', 'YYYY-MM-DD', {}] })) {
			call(`new ${place}`, () => new kk_date(...args));
		}
		expect(others).toEqual([]);
		expect(thrown).toBeGreaterThan(1500);
	});

	test('"A method that throws leaves the instance as it was"', () => {
		expect(isSaid(REFERENCE, 'A method that throws leaves the instance as it was.')).toBe(true);
		const changed = [];
		let thrown = 0;
		const units = [...Object.keys(timeInMilliseconds), 'day', undefined];
		const amounts = [Number.NaN, '5', null, 1e21, -1e21, 1e15, {}, 'x'];
		for (const Class of [kk_date, kk_date.immutable]) {
			// (the last one is close to the end of the range)
			for (const start of [
				() => new Class('2024-08-23 10:30'),
				() => new Class('2024-10-27 02:30', { timezone: 'Europe/Berlin' }).config({ locale: 'tr', weekStartDay: 1 }),
				() => new Class(new Date(8.64e15)).tz('Asia/Tokyo'),
			]) {
				const calls = [
					...units.flatMap((unit) => amounts.flatMap((amount) => [(date) => date.add(amount, unit), (date) => date.set(unit, amount)])),
					...units.flatMap((unit) => [(date) => date.startOf(unit), (date) => date.endOf(unit)]),
					...Object.values(HOSTILE).flatMap((value) => [
						(date) => date.tz(value),
						(date) => date.config(value),
						(date) => date.config({ timezone: 'Asia/Tokyo', locale: value }),
					]),
				];
				for (const call of calls) {
					const date = start();
					const [time, settings, format] = [date.getTime(), date.temp_config, date.detected_format];
					if (messageOf(() => call(date)) !== null) {
						thrown++;
						if (date.getTime() !== time || date.temp_config !== settings || date.detected_format !== format) {
							changed.push(String(call));
						}
					}
				}
			}
		}
		expect(changed).toEqual([]);
		expect(thrown).toBeGreaterThan(1600);
	});
});

describe('in every language', () => {
	test('everything but the names is the same', () => {
		for (const [file, sentence] of [
			['docs/FORMATTING-GUIDE.md', '- **Ordinals** are English in every language.'],
			['docs/FORMATTING-GUIDE.md', 'AM and PM, ordinals and `z` are the same in every language.'],
			['docs/MIGRATING-FROM-MOMENT.md', 'and digits are always 0 to 9'],
		]) {
			expect([sentence, isSaid(file, sentence)]).toEqual([sentence, true]);
		}
		// (all tokens of the guide but MMMM, MMM, dddd, ddd, dd and zzz)
		const [, table] = documentOf('docs/FORMATTING-GUIDE.md').split('\n## Tokens\n');
		const tokens = [...table.split('\n## ')[0].matchAll(/^\| `([^|]+)` \|/gm)].map(([, token]) => token);
		const numeric = tokens.filter((token) => !['MMMM', 'MMM', 'dddd', 'ddd', 'dd', 'zzz'].includes(token));
		const template = numeric.map((token) => `[${token}] ${token}`).join(' | ');
		const wrong = [];
		for (const timezone of ['America/New_York', 'Europe/Istanbul', 'UTC']) {
			for (const time of ['2024-08-23T13:05:07.045Z', '2026-12-31T23:59:59.999Z', '0050-01-01T05:00:00Z']) {
				const date = new kk_date(time).tz(timezone);
				const inEnglish = date.format(template);
				wrong.push(...LANGUAGES.filter((locale) => date.clone().config({ locale }).format(template) !== inEnglish));
			}
		}
		expect(wrong).toEqual([]);
		expect([numeric.length, LANGUAGES.length > 200]).toEqual([tokens.length - 6, true]);
	});

	test('the week starts on Sunday, or on the day of weekStartDay', () => {
		for (const guide of ['MOMENT', 'DAYJS']) {
			expect(
				isSaid(`docs/MIGRATING-FROM-${guide}.md`, '- **The week starts on Sunday in every language**, unless `weekStartDay` says otherwise.'),
			).toBe(true);
		}
		expect(isSaid('docs/CONFIGURATION-GUIDE.md', '`E` and `W` do not depend on any of them.')).toBe(true);
		const friday = '2024-08-23';
		const wrong = LANGUAGES.filter((locale) => {
			const starts = [undefined, 0, 1, 2, 3, 4, 5, 6].map((weekStartDay) => {
				const date = new kk_date(friday).config({ locale, weekStartDay });
				return `${date.format('E GGGG-[W]WW e')} ${date.startOf('weeks').get('days')}`;
			});
			// (Sunday was the 18th; five days later it is Friday, on which a week that begins on Saturday is six days old)
			const expected = [undefined, 0, 1, 2, 3, 4, 5, 6].map((day) => `5 2024-W34 ${(5 - (day ?? 0) + 7) % 7} ${23 - ((5 - (day ?? 0) + 7) % 7)}`);
			return starts.join() !== expected.join();
		});
		expect(wrong).toEqual([]);
	});

	test('a language the engine does not have is the global one, or English, never that of the system', () => {
		expect(
			isSaid(
				'docs/CONFIGURATION-GUIDE.md',
				'An instance then uses the global language, as in moment, and instead of a global one English is used; the language of the system never is.',
			),
		).toBe(true);
		const restore = engineWithLanguages((tag) => (['en', 'tr'].includes(tag.split('-')[0]) ? tag : undefined), 'de');
		try {
			jest.isolateModules(() => {
				const own = require('../index');
				const wrong = LANGUAGES.filter((locale) => !['en', 'tr'].includes(locale.split('-')[0])).filter((locale) => {
					own.config({ locale: 'tr' });
					const ofInstance = new own('2024-08-23').config({ locale }).format('dddd');
					own.config({ locale });
					return ofInstance !== 'Cuma' || new own('2024-08-23').format('dddd') !== 'Friday';
				});
				expect(wrong).toEqual([]);
			});
		} finally {
			restore();
		}
	});
});

test('format() without a template is read back to the second, in every timezone and year', () => {
	expect(isSaid(REFERENCE, 'The constructor reads it back to the second, except where the offset has seconds')).toBe(true);
	expect(isSaid(REFERENCE, 'behind it, it is read back to the second there, too.')).toBe(true);
	const timezones = kk_date.getAvailableTimezones();
	let seed = 41;
	const random = () => {
		seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) | 0;
		return (seed >>> 0) / 4294967296;
	};
	const wrong = [];
	let withSeconds = 0;
	for (let i = 0; i < 20000; i++) {
		const timezone = timezones[i % timezones.length];
		// (the whole range of Date, 130 years around 1970, and 3,800 years around it)
		const ms = Math.trunc((random() * 2 - 1) * [8.64e15, 2.05e12, 6e13][i % 3]);
		const text = new kk_date(new Date(ms)).tz(timezone).format();
		const hasSeconds = kk_date.getTimezoneOffset(timezone, new Date(ms)) % 60000 !== 0;
		withSeconds += hasSeconds ? 1 : 0;
		// (where the offset has seconds, with the timezone behind it)
		const whole = hasSeconds ? `${text}[${timezone}]` : text;
		if (new kk_date(whole).getTime() !== Math.floor(ms / 1000) * 1000) {
			wrong.push([timezone, ms, whole]);
		}
	}
	expect(wrong).toEqual([]);
	expect(withSeconds).toBeGreaterThan(1000);
});

test('what a format leaves out is that of today, at every border of a day', () => {
	expect(
		isSaid(
			REFERENCE,
			'The parts a format does not have are those of today, like in moment: the current year and month (January when there is no day either), the first of the month, midnight.',
		),
	).toBe(true);
	const at = (date, time) => date.toPlainDateTime(Temporal.PlainTime.from(time));
	const march = (today, day) => at(Temporal.PlainDate.from({ year: today.year, month: 3, day }), '00:00');
	// { format: [text, what it is on a day] }
	const PARTS = {
		'HH:mm': ['14:30', (today) => at(today, '14:30')],
		HH: ['14', (today) => at(today, '14:00')],
		mm: ['45', (today) => at(today, '00:45')],
		ss: ['45', (today) => at(today, '00:00:45')],
		'mm:ss': ['05:45', (today) => at(today, '00:05:45')],
		'hh:mm': ['02:30 PM', (today) => at(today, '14:30')],
		DD: ['15', (today) => at(today.with({ day: 15 }), '00:00')],
		MM: ['03', (today) => march(today, 1)],
		MMMM: ['March', (today) => march(today, 1)],
		'DD MMMM': ['15 March', (today) => march(today, 15)],
		dddd: [
			'Wednesday',
			(today, weekStartDay) =>
				at(today.subtract({ days: ((today.dayOfWeek % 7) - weekStartDay + 7) % 7 }).add({ days: (3 - weekStartDay + 7) % 7 }), '00:00'),
		],
	};
	const WITHOUT_FORMAT = {
		'14:30': PARTS['HH:mm'][1],
		'2:30 pm': PARTS['HH:mm'][1],
		'26:30': (today) => at(today.add({ days: 1 }), '02:30'),
		'15 March': PARTS['DD MMMM'][1],
		'March 15': PARTS['DD MMMM'][1],
	};
	const calls = [
		...Object.entries(PARTS).map(([format, [text, expected]]) => [text, format, expected]),
		...Object.entries(WITHOUT_FORMAT).map(([text, expected]) => [text, undefined, expected]),
	];
	const ZONES = ['UTC', 'Pacific/Kiritimati', 'Pacific/Honolulu', 'America/New_York', 'Asia/Tokyo'];
	const NOW = [
		'2026-12-31T11:00:00Z',
		'2027-01-01T03:00:00Z',
		'2026-02-28T23:30:00Z',
		'2028-02-29T10:30:00Z',
		'2026-07-04T23:59:59.999Z',
		'2026-08-01T00:00:00Z',
	];
	const wrong = [];
	let count = 0;
	for (const now of NOW) {
		jest.useFakeTimers({ now: Date.parse(now) });
		for (const zone of ZONES) {
			for (const [weekStartDay, isOption] of [
				[0, false],
				[1, true],
				[6, false],
			]) {
				kk_date.config({ timezone: isOption ? 'Asia/Tokyo' : zone, weekStartDay });
				const today = Temporal.Instant.from(now).toZonedDateTimeISO(zone).toPlainDate();
				for (const [text, format, expected] of calls) {
					const found = new kk_date(text, format, isOption ? { timezone: zone } : undefined).getTime();
					count++;
					if (found !== expected(today, weekStartDay).toZonedDateTime(zone).epochMilliseconds) {
						wrong.push([now, zone, weekStartDay, text, format, new Date(found).toISOString()]);
					}
				}
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(count).toBe(1440);
});

test('the places the guides name for a change of the clocks at midnight', () => {
	expect(
		isSaid('docs/TIMEZONE-GUIDE.md', '- Where the clocks change at midnight (Egypt, Lebanon, Chile, Cuba, the Azores), a day can start at 01:00'),
	).toBe(true);
	expect(isSaid('docs/ADVANCED-USAGE.md', 'In Egypt, Lebanon, Chile, Cuba and on the Azores the clocks go forward at midnight')).toBe(true);
	expect(isSaid('docs/TIMEZONE-GUIDE.md', 'in Goose Bay (until 2010), Moncton (until 2006), Casey (2010)')).toBe(true);
	const DAY = 86400000;
	/** Timezones with a day in these years that does not begin at 00:00, or whose first midnight is not its beginning. */
	const daysIn = (from, to, isSo) => {
		const found = new Set();
		for (const timezone of kk_date.getAvailableTimezones()) {
			const offset = (ms) => kk_date.getTimezoneOffset(timezone, new Date(ms));
			for (let ms = Date.UTC(from, 0, 1); ms < Date.UTC(to, 0, 1); ms += 4 * DAY) {
				for (let day = offset(ms) === offset(ms + 4 * DAY) ? 5 : 0; day < 5; day++) {
					const text = new Date(ms + day * DAY).toISOString().slice(0, 10);
					if (isSo(text, timezone)) {
						found.add(timezone);
					}
				}
			}
		}
		return [...found].sort();
	};
	const startOf = (text, timezone) => new kk_date(`${text} 12:00`, { timezone }).startOf('days');
	const late = daysIn(2024, 2025, (text, timezone) => startOf(text, timezone).format('HH:mm') === '01:00');
	expect(late).toEqual(expect.arrayContaining(['Africa/Cairo', 'America/Havana', 'America/Santiago', 'Asia/Beirut', 'Atlantic/Azores']));
	// (Paraguay changed its clocks for the last time in that year; the south of Chile is a timezone of its own since 2025)
	expect(late.filter((timezone) => !['America/Asuncion', 'America/Coyhaique'].includes(timezone))).toHaveLength(5);
	const again = daysIn(2006, 2011, (text, timezone) => new kk_date(text, { timezone }).startOf('days').format('YYYY-MM-DD') < text);
	expect(again).toEqual(['America/Goose_Bay', 'America/Moncton', 'America/St_Johns', 'Antarctica/Casey']);
});

test('the dates of other libraries are taken wherever a date is wanted', () => {
	for (const [file, sentence] of [
		['docs/MIGRATING-FROM-MOMENT.md', 'kk-date takes the objects of Moment.js wherever it wants a date, with the same instant.'],
		['docs/MIGRATING-FROM-LUXON.md', 'kk-date takes the objects of Luxon wherever it wants a date, with the same instant;'],
		['README.md', 'Takes its objects and their texts wherever a date is expected'],
	]) {
		expect([sentence, isSaid(file, sentence)]).toEqual([sentence, true]);
	}
	const CALLS = {
		new: (date) => new kk_date(date).getTime(),
		immutable: (date) => new kk_date.immutable(date).getTime(),
		isBefore: (date) => new kk_date('2024-08-23').isBefore(date),
		isAfter: (date) => new kk_date('2024-08-23').isAfter(date),
		isSame: (date) => new kk_date('2024-08-23 10:30:45.123').isSame(date),
		isSameOrBefore: (date) => new kk_date('2024-08-23').isSameOrBefore(date),
		isSameOrAfter: (date) => new kk_date('2024-08-23').isSameOrAfter(date),
		isBetween: (date) => [new kk_date('2024-08-24').isBetween(date, '2024-08-25'), new kk_date('2024-08-22').isBetween('2024-08-20', date)],
		diff: (date) => new kk_date('2024-08-20').diff(date, 'hours', true),
		diff_range: (date) => new kk_date('2024-08-21').diff_range(date, 'days'),
		getTimezoneOffset: (date) => kk_date.getTimezoneOffset('America/New_York', date),
		getTimezoneInfo: (date) => kk_date.getTimezoneInfo('America/New_York', date),
		isDST: (date) => kk_date.isDST('America/New_York', date),
		getTimezoneAbbreviation: (date) => kk_date.getTimezoneAbbreviation('America/New_York', date),
		convertToTimezone: (date) => kk_date.convertToTimezone(date, 'Asia/Tokyo', 'UTC').getTime(),
	};
	const text = '2024-08-23T10:30:45.123Z';
	const ms = Date.parse(text);
	const DATES = {
		moment: moment(ms),
		'moment.tz': moment.tz(ms, 'Asia/Tokyo'),
		dayjs: dayjs(ms),
		luxon: DateTime.fromMillis(ms, { zone: 'America/New_York' }),
		instant: Temporal.Instant.fromEpochMilliseconds(ms),
		zoned: Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO('Asia/Tokyo'),
		plain: Temporal.PlainDateTime.from('2024-08-23T10:30:45.123'),
		'text of Temporal': '2024-08-23T19:30:45.123+09:00[Asia/Tokyo]',
		Date: new Date(ms),
		kk_date: new kk_date(text).tz('Asia/Tokyo'),
	};
	const wrong = [];
	for (const [call, run] of Object.entries(CALLS)) {
		const expected = JSON.stringify(run(text));
		for (const [name, date] of Object.entries(DATES)) {
			if (JSON.stringify(run(date)) !== expected) {
				wrong.push([call, name, run(date), expected]);
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(CALLS.isDST(text)).toBe(true);
	expect(CALLS.diff_range(text)).toEqual(['2024-08-21', '2024-08-22', '2024-08-23']);
});
