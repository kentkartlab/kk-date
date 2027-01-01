const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { spawnSync } = require('node:child_process');
const moment = require('moment-timezone');
const { other_languages } = require('../constants');
const { countIntlCalls } = require('./helpers/count-intl-calls');
const { runInZone } = require('./helpers/run-in-zone');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

beforeEach(() => {
	kk_date.config({ timezone: 'Europe/Istanbul', locale: 'en' });
});

afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' });
});

// Creating an Intl formatter takes 20 to 100 times as long as everything else kk-date does for a date. A process
// of its own counts how many are created (and how often one is asked), from before kk-date is loaded.
const COUNTING = `
	const counts = { created: 0, asked: 0 };
	for (const name of ['DateTimeFormat', 'RelativeTimeFormat', 'Locale']) {
		const Original = Intl[name];
		const create = (args, target) => { counts.created++; return Reflect.construct(Original, args, target); };
		Intl[name] = new Proxy(Original, {
			construct: (_, args, target) => create(args, target === Intl[name] ? Original : target),
			apply: (_, self, args) => create(args, Original),
		});
	}
	const format = Object.getOwnPropertyDescriptor(Intl.DateTimeFormat.prototype, 'format');
	Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', { ...format, get() { counts.asked++; return format.get.call(this); } });
	const toParts = Intl.DateTimeFormat.prototype.formatToParts;
	Intl.DateTimeFormat.prototype.formatToParts = function (...args) { counts.asked++; return toParts.apply(this, args); };
	for (const name of ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString']) {
		const original = Date.prototype[name];
		Date.prototype[name] = function (...args) { counts.created++; return original.apply(this, args); };
	}
	const createdBy = (run) => { const before = counts.created; run(); return counts.created - before; };
	const usedBy = (run) => { const before = counts.created + counts.asked; run(); return counts.created + counts.asked - before; };`;
const counted = (body) => runInZone('Europe/Istanbul', body, Date.UTC(2026, 11, 22, 12), COUNTING);

describe('no formatter is created twice', () => {
	test.each([
		['config({ locale }) of an instance', "new kk_date(i * 1e9).config({ locale: 'tr' }).format('DD MMMM')"],
		['config({ locale }) of all', "kk_date.config({ locale: i % 2 ? 'tr' : 'de' })"],
		['a language the engine does not have', "new kk_date(i * 1e9).config({ locale: i % 2 ? 'xx' : 'jp' }).format('DD MMMM')"],
		['fromNow()', "new kk_date(i * 1e9).config({ locale: 'de' }).fromNow()"],
		['toLocaleDateString()', 'new kk_date(i * 1e9).toLocaleDateString()'],
		['toLocaleTimeString()', "new kk_date(i * 1e9).tz('Asia/Tokyo').toLocaleTimeString()"],
		['toLocaleString(options)', "new kk_date(i * 1e9).config({ locale: 'de' }).toLocaleString({ dateStyle: 'long' })"],
		['toLocaleDateString(locale, options)', "new kk_date(i * 1e9).toLocaleDateString('de-DE', { month: 'long', day: 'numeric' })"],
		['toLocaleTimeString(locales)', "new kk_date(i * 1e9).toLocaleTimeString(['xx-invented', 'fr'], { timeStyle: 'short' })"],
		['getTimezoneInfo()', "new kk_date(i * 1e9).getTimezoneInfo('America/New_York')"],
	])('%s', (_name, code) => {
		const [first, later] = counted(
			`const run = (i) => { ${code}; }; return [createdBy(() => { run(1); run(2); }), createdBy(() => { for (let i = 3; i < 300; i++) { run(i); } })];`,
		);
		expect(first).toBeGreaterThan(0); // (the counter works)
		expect(later).toBe(0);
	});
});

// (a Proxy that gives every method its object back, as many do: each look at supportedLocalesOf() was another function, so every call took it for
// another Intl, forgot all it knew, and asked for the names of all languages again: 0.3 s for a text)
test('nor behind a Proxy that binds what it hands out', () => {
	const [created, texts] = counted(
		`Intl.DateTimeFormat = new Proxy(Intl.DateTimeFormat, {
			get: (target, name) => typeof target[name] === 'function' && name !== 'prototype' ? target[name].bind(target) : target[name],
		});
		const run = () => [
			new kk_date('2024-08-23 10:30').tz('Asia/Tokyo').config({ locale: 'de' }).format('dddd D MMMM HH:mm'),
			new kk_date('23 Ağustos 2024').format('YYYY-MM-DD'),
			new kk_date('15 Bealtaine 2024').format('YYYY-MM-DD'),
		].join();
		const texts = [];
		return [[createdBy(() => texts.push(run())), createdBy(() => texts.push(run(), run()))], texts];`,
	);
	expect(created[0]).toBeGreaterThan(1000); // (Irish is one of the rare languages)
	expect(created[1]).toBe(0);
	expect(texts).toEqual(Array(3).fill('Freitag 23 August 16:30,2024-08-23,2024-05-15'));
});

// A list of the time in every timezone, with the names Intl knows besides those it lists: with more names than the maps had room for (500), every
// call asked again, 50 times as slow
describe('the names of all timezones', () => {
	const names = moment.tz.names().filter((name) => {
		try {
			return kk_date.checkTimezone(name);
		} catch {
			return false;
		}
	});

	test.each(['HH:mm', 'HH:mm Z', 'HH:mm z', 'HH:mm zzz'])('are kept at the same time (%s)', (template) => {
		expect(names.length).toBeGreaterThan(560);
		const [first, second] = counted(
			`const names = ${JSON.stringify(names)};
			const run = (minute) => createdBy(() => names.forEach((timezone) => new kk_date(1724407200000 + minute * 60000).tz(timezone).format('${template}')));
			return [run(0), run(1)];`,
		);
		expect(first).toBeGreaterThanOrEqual(names.length);
		expect(second).toBe(0);
	});

	test('what Intl does not take is no other spelling', () => {
		expect(kk_date.checkTimezone('Asia/Kolkata')).toBe(true);
		expect(kk_date.checkTimezone('ASIA/kolkata')).toBe(true);
		// (the Kelvin sign, and the two letters i of Turkish)
		for (const name of ['Asia/\u212aolkata', 'As\u0131a/Kolkata', 'AS\u0130A/KOLKATA', 'Asia/Kolkata ', 'Asia/Ko\u00adlkata']) {
			expect(() => new Intl.DateTimeFormat('en', { timeZone: name })).toThrow(RangeError);
			expect(() => kk_date.checkTimezone(name)).toThrow('Invalid timezone');
			expect(() => new kk_date('2024-08-23').tz(name)).toThrow('Invalid timezone');
			expect(() => new kk_date('2024-08-23').toLocaleString('en', { timeZone: name })).toThrow(RangeError);
		}
	});

	// A server that takes the timezone of its visitors: V8 does not see the memory of a formatter, and the process grew until it was ended
	test('in another spelling they need nothing new', () => {
		const [first, others, texts] = counted(
			`const names = ${JSON.stringify(names)};
			const run = (spell) => names.map((timezone) => {
				const date = new kk_date(1724407200000).tz(spell(timezone));
				return [date.format('HH:mm Z z zzz'), date.toLocaleString('de'), date.isDST(), kk_date.getTimezoneOffset(spell(timezone))].join();
			});
			let as_usual, small, capital;
			return [
				createdBy(() => { as_usual = run((name) => name); }),
				createdBy(() => { small = run((name) => name.toLowerCase()); capital = run((name) => name.toUpperCase()); }),
				as_usual.every((text, i) => text === small[i] && text === capital[i]),
			];`,
		);
		expect(first).toBeGreaterThan(3 * names.length);
		expect([others, texts]).toEqual([0, true]);
	});
});

describe('toLocale…String() gives what the methods of Date give', () => {
	const OPTIONS = [
		undefined,
		{},
		{ year: 'numeric' },
		{ month: 'long' },
		{ weekday: 'short' },
		{ day: '2-digit', month: '2-digit', year: '2-digit' },
		{ hour: '2-digit' },
		{ minute: '2-digit', second: '2-digit' },
		{ hour: 'numeric', hour12: true },
		{ hourCycle: 'h23' },
		{ era: 'short' },
		{ timeZoneName: 'short' },
		{ timeZoneName: 'long', year: 'numeric' },
		{ fractionalSecondDigits: 3 },
		{ dayPeriod: 'long' },
		{ dateStyle: 'full' },
		{ timeStyle: 'short' },
		{ dateStyle: 'medium', timeStyle: 'long' },
		{ timeZone: 'Asia/Tokyo' },
		{ timeZone: 'Asia/Tokyo', hour: '2-digit' },
		{ timeZone: undefined, month: undefined },
		{ calendar: 'buddhist' },
		{ numberingSystem: 'arab' },
		{ month: 'long', day: 'numeric', hour: 'numeric' },
		// invalid ones
		{ month: 'wrong' },
		{ timeZone: 'Mars/Olympus' },
		{ dateStyle: 'full', month: 'long' },
		{ fractionalSecondDigits: 9 },
	];
	const attempt = (run) => {
		try {
			return run();
		} catch (error) {
			return `${error.name}: ${error.message}`;
		}
	};
	test.each(['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'])('%s', (method) => {
		for (const locale of ['en', 'tr', 'de', 'ar-EG', 'ja', 'fa']) {
			for (const timezone of ['Europe/Istanbul', 'America/New_York']) {
				for (const options of OPTIONS) {
					for (const ms of [Date.UTC(2024, 7, 23, 10, 5, 7, 45), Date.UTC(1995, 0, 1, 23, 59, 59)]) {
						const what = `${locale} ${timezone} ${JSON.stringify(options)} ${ms}`;
						const expected = attempt(() =>
							new Date(ms)[method](locale, options?.timeZone === undefined ? { ...options, timeZone: timezone } : options),
						);
						// twice: created, and answered by the formatter that is kept
						for (const time of ['first', 'second']) {
							const date = new kk_date(ms).config({ locale, timezone });
							expect(`${what} ${time} ${attempt(() => date[method](options))}`).toBe(`${what} ${time} ${expected}`);
						}
					}
				}
			}
		}
	});

	test('options that are no plain object are read like Date reads them', () => {
		const date = new kk_date(Date.UTC(2024, 7, 23, 10)).config({ locale: 'en', timezone: 'UTC' });
		date.toLocaleDateString({});
		const inherited = Object.create({ month: 'long' });
		expect(date.toLocaleDateString(inherited)).toBe(new Date(Date.UTC(2024, 7, 23, 10)).toLocaleDateString('en', { month: 'long', timeZone: 'UTC' }));
	});

	test('changed options are seen', () => {
		const date = new kk_date(Date.UTC(2024, 7, 23, 10)).config({ locale: 'en', timezone: 'UTC' });
		const options = { month: 'long' };
		expect(date.toLocaleDateString(options)).toBe('August');
		options.month = 'short';
		expect(date.toLocaleDateString(options)).toBe('Aug');
	});
});

test('the list of timezones belongs to the caller', () => {
	const zones = kk_date.getAvailableTimezones();
	expect(zones.length).toBeGreaterThan(300);
	zones.length = 0;
	expect(kk_date.getAvailableTimezones()).toEqual(expect.arrayContaining(['UTC', 'Europe/Istanbul']));
});

describe('kk_date.prepare()', () => {
	const WORK = `() => {
		const fail = (text) => { try { new kk_date(text); throw new Error('valid'); } catch (error) { if (error.message !== 'Invalid Date') { throw error; } } };
		new kk_date('23 Ağustos 2024');
		new kk_date('15 января 2024 14:30 GMT');
		new kk_date('15 қаңтар 2024');
		fail('15 Fooak 2024');
		kk_date.isValid('23 August 2024', 'DD MMMM YYYY', true);
		for (let day = 0; day < 300; day += 7) {
			const date = new kk_date(Date.UTC(2026, 3, 1) + day * 86400000);
			for (const timezone of ['America/New_York', 'Asia/Tokyo', 'Europe/Istanbul']) {
				date.tz(timezone).format('DD.MM.YYYY HH:mm Z');
				date.add(1, 'days');
				date.isDST();
			}
			date.config({ locale: 'de' }).format('dddd, DD MMMM YYYY, ddd MMM dd');
			date.config({ locale: 'tr' }).format('dddd, DD MMMM YYYY');
		}
	}`;

	test('leaves nothing to ask Intl for', () => {
		const [prepared, after, result] = counted(`
			const work = ${WORK};
			let result;
			const prepared = usedBy(() => { result = kk_date.prepare({ timezones: ['America/New_York', 'Asia/Tokyo'], locales: ['de', 'tr'] }); });
			return [prepared, usedBy(work), result];`);
		expect(prepared).toBeGreaterThan(1000);
		expect(after).toBe(0);
		expect(result).toBe(true);
		// and without it, there is a lot
		expect(counted(`return usedBy(${WORK});`)).toBeGreaterThan(1000);
	});

	test('creates the formatter of the short names of timezones', () => {
		const show = "() => new kk_date(0).tz('America/New_York').format('z')";
		expect(counted(`return createdBy(${show});`)).toBeGreaterThan(0);
		expect(counted(`kk_date.prepare({ timezones: ['America/New_York'] }); return createdBy(${show});`)).toBe(0);
	});

	test('changes no setting and no result', () => {
		const texts = ['23 Ağustos 2024', '15 listopad 2024', '15 Fooak 2024', '4.1.2024'];
		const body = `
			const read = (text) => { try { return new kk_date(text).format('dddd, DD MMMM YYYY Z'); } catch (error) { return error.message; } };
			return [kk_date.getTimezone(), new kk_date(0).toLocaleDateString(), ...${JSON.stringify(texts)}.map(read)];`;
		const now = Date.UTC(2026, 11, 22);
		expect(runInZone('America/New_York', `kk_date.prepare({ timezones: ['Asia/Tokyo'], locales: ['hr'] }); ${body}`, now)).toEqual(
			runInZone('America/New_York', body, now),
		);
	});

	test('without options, and with ones that are wrong', () => {
		expect(kk_date.prepare()).toBe(true);
		expect(kk_date.immutable.prepare()).toBe(true);
		expect(() => kk_date.prepare({ timezones: ['Mars/Olympus'] })).toThrow('Invalid timezone: Mars/Olympus');
		expect(() => kk_date.prepare({ locales: ['no such language'] })).toThrow('Incorrect locale information provided');
	});

	test('null is nothing, as in config(); what is no list is an error', () => {
		expect(kk_date.prepare(null)).toBe(true);
		expect(kk_date.prepare({ timezones: null, locales: null })).toBe(true);
		expect(() => kk_date.prepare({ timezones: 'Asia/Tokyo' })).toThrow('timezones must be an array');
		expect(() => kk_date.prepare({ locales: 'de' })).toThrow('locales must be an array');
		expect(() => kk_date.prepare({ locales: 5 })).toThrow('locales must be an array');
	});

	test('what it would ignore throws', () => {
		for (const options of ['tr', ['tr'], 5, true]) {
			expect(() => kk_date.prepare(options)).toThrow("prepare() takes an object of settings, e.g. { locales: ['de'] }");
		}
		for (const [name, meant] of [
			['timezone', 'timezones'],
			['timeZone', 'timezones'],
			['timeZones', 'timezones'],
			['time_zones', 'timezones'],
			['locale', 'locales'],
			['Locales', 'locales'],
		]) {
			expect(() => kk_date.prepare({ [name]: ['de'] })).toThrow(`Unknown option '${name}': did you mean '${meant}'?`);
		}
		// no value, a name next to the right one, a name that has nothing to do with kk-date
		expect(kk_date.prepare({ timezone: undefined, locale: null })).toBe(true);
		expect(kk_date.prepare({ locale: 'de', locales: ['de'] })).toBe(true);
		expect(kk_date.prepare({ verbose: true })).toBe(true);
	});

	// V8 frees a formatter whose format() was asked for only at its next full garbage collection: with the names of all
	// languages this made a process up to 40 MB bigger
	test('the names of the languages are read without format()', () => {
		const [format, parts] = runInZone(
			'UTC',
			`const { DateTimeFormat } = Intl;
			const { get } = Object.getOwnPropertyDescriptor(DateTimeFormat.prototype, 'format');
			const { formatToParts } = DateTimeFormat.prototype;
			const read = { format: 0, parts: 0 };
			Object.defineProperty(DateTimeFormat.prototype, 'format', { get() { read.format++; return get.call(this); } });
			DateTimeFormat.prototype.formatToParts = function (date) { read.parts++; return formatToParts.call(this, date); };
			try { new kk_date('15 Fooak 2024'); } catch {}
			return [read.format, read.parts];`,
		);
		expect(format).toBe(0);
		expect(parts).toBeGreaterThan(10000);
	});
});

// Looking for a word in the languages kk-date does not know yet takes tenths of a second
describe('no language is asked for in vain', () => {
	test.each([
		['en', '15 January 2024', 6, 0],
		['tr', '15 Ocak 2024', 7, 6], // (the formatters of the English names)
		['ru', '15 января 2024', 7, 6],
	])('locale %s: %s with a time', (locale, date, own, english) => {
		const [first, withTime, value] = counted(`
			kk_date.config({ timezone: 'UTC', locale: '${locale}' });
			const first = createdBy(() => new kk_date('${date}'));
			let value;
			const withTime = createdBy(() => { value = new kk_date('${date} 10:30').getTime(); });
			return [first, withTime, value];`);
		expect([first, withTime]).toEqual([own, english]);
		expect(value).toBe(Date.UTC(2024, 0, 15, 10, 30));
	});

	// To learn the names of all timezones takes a second in a browser. A page that shows the dates of its own country does not need them.
	test.each([
		['Asia/Tokyo', 'Japan Standard Time', '2024-08-23T01:30:00.000Z'],
		['Europe/Berlin', 'Central European Summer Time', '2024-08-23T08:30:00.000Z'],
		['America/New_York', 'eastern daylight time', '2024-08-23T14:30:00.000Z'],
	])('the name of the own timezone: %s', (timezone, name, expected) => {
		const [created, value, other] = counted(`
			kk_date.config({ timezone: '${timezone}' });
			new kk_date('2024-08-23 10:30 (UTC)');
			let value;
			const created = createdBy(() => { value = new kk_date('2024-08-23 10:30 (${name})').toISOString(); });
			return [created, value, createdBy(() => { try { new kk_date('2024-08-23 10:30 (Brasilia Standard Time)'); } catch {} })];`);
		expect(value).toBe(expected);
		expect(created).toBeLessThan(6);
		expect(other).toBeGreaterThan(300); // (the counter works)
	});

	test('names that start with a digit are still found', () => {
		for (const language of ['ja', 'ko']) {
			for (let month = 1; month <= 12; month++) {
				const name = new Intl.DateTimeFormat(language, { month: 'long', timeZone: 'UTC' }).format(Date.UTC(2024, month - 1, 15));
				expect(name).toMatch(/^\d+\p{L}$/u); // "5月", "5월"
				expect(new kk_date(`15 ${name} 2024`).format('YYYY-MM-DD')).toBe(`2024-${String(month).padStart(2, '0')}-15`);
			}
		}
	});
});

// In Node.js nobody has to call prepare(): most of it happens once the application has started, in small steps
describe('prepare() on its own', () => {
	const INDEX = JSON.stringify(require.resolve('../index'));
	const PREPARE = JSON.stringify(require.resolve('../src/prepare'));
	const run = (script) => {
		const { status, stdout, stderr } = spawnSync(process.execPath, ['-e', script], {
			encoding: 'utf8',
			timeout: 120000, // (for one that never ends: a second of work takes half a minute on a busy computer)
			env: { ...process.env, TZ: 'Europe/Istanbul' },
		});
		expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
		return stdout === '' ? null : JSON.parse(stdout);
	};
	// What setTimeout() of Node.js has, and a replaced one usually not
	const FORM = "[Symbol.for('nodejs.util.promisify.custom')]: setTimeout[Symbol.for('nodejs.util.promisify.custom')]";
	// Timers that are run by hand, instead of waiting for ten seconds
	const BY_HAND = `
		const waiting = [];
		const original = setTimeout;
		globalThis.setTimeout = Object.assign((run) => { waiting.push(run); return { unref() {} }; }, { ${FORM} });
		const runTimers = (limit = Infinity) => { let runs = 0; while (waiting.length > 0 && runs < limit) { waiting.shift()(); runs++; } return runs; };`;

	test('knows the settings the application makes when it starts, and the common languages', () => {
		const work = `() => {
			const year = new Date().getFullYear(); // (the offsets of a year before and after today are prepared)
			new kk_date('23 Ağustos ' + year);
			new kk_date('15 mars ' + year);
			new kk_date('15 января ' + year + ' 14:30');
			new kk_date().format('dddd, DD MMMM YYYY HH:mm Z');
			new kk_date().add(-100, 'days').format('ddd DD MMM');
			new kk_date().fromNow();
		}`;
		const [loading, steps, prepared, asked, rare] = run(`${COUNTING}${BY_HAND}
			const kk_date = require(${INDEX});
			const loading = counts.created + counts.asked;
			kk_date.config({ timezone: 'America/New_York', locale: 'tr' });
			const steps = runTimers();
			const { isPrepared } = require(${PREPARE});
			const rare = () => createdBy(() => new kk_date('15 қаңтар 2024'));
			process.stdout.write(JSON.stringify([loading, steps, isPrepared(), usedBy(${work}), rare()]));`);
		expect(loading).toBeLessThan(20); // loading does not wait for it
		expect(steps).toBeGreaterThan(150); // (two for each of the common languages)
		expect(prepared).toBe(true);
		expect(asked).toBe(0);
		expect(rare).toBeGreaterThan(500); // the 170 other languages are left to the text that needs them
	});

	test('a text that comes in the middle of it is read like before and after', () => {
		const texts = ['23 Ağustos 2024', '15 января 2024', '15 қаңтар 2024', '15 listopad 2024', '15 Fooak 2024', '15 Mac 2024'];
		const read = `() => ${JSON.stringify(texts)}.map((text) => { try { return new kk_date(text).format('YYYY-MM-DD'); } catch (error) { return error.message; } })`;
		const expected = ['2024-08-23', '2024-01-15', '2024-01-15', '2024-11-15', 'Invalid Date', '2024-03-15'];
		for (const steps of [0, 1, 40, 81, 120, 200, 260]) {
			const result = run(`
				const kk_date = require(${INDEX});
				const work = require(${PREPARE}).prepareSteps();
				for (let i = 0; i < ${steps}; i++) { work.next(); }
				const read = ${read};
				const middle = read();
				while (!work.next().done) {}
				process.stdout.write(JSON.stringify([middle, read()]));
				process.exit();`);
			expect([steps, ...result]).toEqual([steps, expected, expected]);
		}
	});

	// The names of the months in every language of the engine, read before, during and after it
	test('no result depends on it', () => {
		const { iso6391_languages, other_languages } = require('../constants');
		const read = `
			const results = [];
			for (const language of ${JSON.stringify([...Object.keys(iso6391_languages), ...other_languages])}) {
				for (const day of [undefined, 'numeric']) {
					const month = new Intl.DateTimeFormat(language, { calendar: 'gregory', month: 'long', day, timeZone: 'UTC' });
					for (let i = 0; i < 12; i++) {
						const name = month.formatToParts(Date.UTC(2024, i, 15)).find(({ type }) => type === 'month')?.value;
						try { results.push(new kk_date('15 ' + name + ' 2024').getTime()); } catch (error) { results.push(error.message); }
					}
				}
			}`;
		const readings = ['', 'runTimers(100);', 'runTimers();'].map((before) =>
			run(`${BY_HAND}
				const kk_date = require(${INDEX});
				${before}
				${read}
				process.stdout.write(JSON.stringify(results));`),
		);
		expect(readings[0].length).toBe(24 * (Object.keys(iso6391_languages).length + other_languages.length));
		expect(readings[0].filter((result) => typeof result === 'number').length).toBeGreaterThan(4000);
		expect(readings[1]).toEqual(readings[0]);
		expect(readings[2]).toEqual(readings[0]);
	});

	test('does not keep a program running', () => {
		const prepared = run(`require(${INDEX}); process.on('exit', () => process.stdout.write(JSON.stringify(require(${PREPARE}).isPrepared())));`);
		expect(prepared).toBe(false);
	});

	// (with the timers of Node.js) `asked`: how often Intl was asked for a text, `first`: ms after the first timer was started. On a busy computer
	// each timer can come too late for a step (see "a timer that comes late does nothing"): so the clock kk-date looks at stands still
	test('starts a second after the application; an error in it does not reach the application', () => {
		const [asked, first] = run(`
			const now = performance.now.bind(performance);
			const original = setTimeout;
			let start;
			globalThis.setTimeout = Object.assign((...args) => { start ??= now(); return original(...args); }, { ${FORM} });
			const kk_date = require(${INDEX});
			globalThis.setTimeout = original;
			performance.now = () => 0;
			kk_date.config({ timezone: 'America/New_York' });
			let asked = 0;
			let first = null;
			const fail = () => { asked++; first ??= now() - start; throw new Error('broken'); };
			Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', { get: fail });
			Intl.DateTimeFormat.prototype.formatToParts = fail;
			const waiting = setInterval(() => {
				if (asked > 0) {
					clearInterval(waiting);
					setTimeout(() => process.stdout.write(JSON.stringify([asked, first])), 200);
				}
			}, 20);`);
		expect(asked).toBeGreaterThan(0);
		expect(first).toBeGreaterThan(998); // (the timers of Node.js count whole milliseconds)
	});

	describe('only in Node.js: elsewhere it would delay the start of an app, or fail', () => {
		// How many timers are started, and a date in a language that is not prepared; `before` runs before kk-date is loaded
		const timers = (before, form = FORM) =>
			run(`
				const saved = process;
				let timers = 0;
				const original = setTimeout;
				const set = (setTimeout) => { globalThis.setTimeout = setTimeout; };
				set(Object.assign((...args) => { timers++; return original(...args); }, { ${form} }));
				${before}
				const kk_date = require(${INDEX});
				const read = new kk_date('15 Ocak 2024').format('YYYY-MM-DD');
				globalThis.process = saved;
				process.stdout.write(JSON.stringify([timers, read]));`);

		test('Node.js', () => {
			expect(timers('')).toEqual([1, '2024-01-15']);
		});

		test.each([
			['Hermes', 'globalThis.HermesInternal = {};'],
			['a browser', 'globalThis.process = undefined;'],
			['a bundle for browsers', 'globalThis.process = { env: {}, versions: {} };'],
			// (as they are in the runtime of Cloudflare, and as wrangler replaces them)
			['Cloudflare Workers', "globalThis.process = { env: {}, versions: { node: '24.22.2', uv: '', v8: '' } };"],
			['Cloudflare Workers with an older date', "globalThis.process = { env: {}, versions: { node: '22.14.0' } };"],
			['Cloudflare Workers, by a global of theirs', 'globalThis.WebSocketPair = class {};'],
			['Deno', "globalThis.process = { env: {}, versions: { node: '24.15.0', uv: '1.43.0', deno: '2.8.3' } };"],
			['Bun', "globalThis.process = { env: {}, versions: { node: '26.3.0', uv: '1.48.0', bun: '1.4.4' } };"],
			['Node.js while it builds a startup snapshot', "process.execArgv.push('--build-snapshot');"],
			['no timers', 'set(undefined);'],
			['process.versions that cannot be read', "globalThis.process = { env: {}, get versions() { throw new Error('no access'); } };"],
		])('not with %s', (_name, before) => {
			expect(timers(before)).toEqual([0, '2024-01-15']);
		});

		test('nor with timers that are not those of Node.js', () => {
			expect(timers('', '')).toEqual([0, '2024-01-15']);
		});

		test('where a timer throws, kk-date can be loaded', () => {
			const tried = run(`
				let tried = 0;
				const original = setTimeout;
				globalThis.setTimeout = Object.assign(() => { tried++; throw new Error('Disallowed operation called within global scope'); }, { ${FORM} });
				const kk_date = require(${INDEX});
				process.stdout.write(JSON.stringify([tried, new kk_date('2024-01-15').format('DD.MM.YYYY')]));`);
			expect(tried).toEqual([1, '15.01.2024']);
		});
	});

	describe('with the timers of a test', () => {
		afterEach(() => {
			jest.useRealTimers();
		});

		const load = () => {
			let loaded;
			jest.isolateModules(() => {
				loaded = require('../index');
			});
			return loaded;
		};

		test('jest.useFakeTimers() counts none of kk-date', () => {
			jest.useFakeTimers();
			setTimeout(() => {}, 1);
			expect(jest.getTimerCount()).toBe(1); // (the counter works)
			expect(new (load())('2024-01-15').format('YYYY')).toBe('2024');
			expect(jest.getTimerCount()).toBe(1);
		});

		test('nor do the older ones', () => {
			jest.useFakeTimers({ legacyFakeTimers: true });
			setTimeout(() => {}, 1);
			expect(setTimeout.mock.calls.length).toBe(1);
			expect(new (load())('2024-01-15').format('YYYY')).toBe('2024');
			expect(setTimeout.mock.calls.length).toBe(1);
		});

		test('nor those of node:test', () => {
			const started = (enable) =>
				run(`
					process.removeAllListeners('warning'); // (they are experimental in Node.js 22)
					const { mock } = require('node:test');
					${enable}
					let started = 0;
					const count = (setTimeout, self, args) => { started++; return Reflect.apply(setTimeout, self, args); };
					globalThis.setTimeout = new Proxy(setTimeout, { apply: count });
					new (require(${INDEX}))('2024-01-15');
					process.stdout.write(JSON.stringify(started));`);
			expect(started('')).toBe(1); // (the counter works)
			expect(started("mock.timers.enable({ apis: ['setTimeout'] });")).toBe(0);
		});
	});
});

// React Native has no Intl.RelativeTimeFormat and no Temporal: an app can load a polyfill, also after kk-date
test('a polyfill that is loaded later is used', () => {
	const result = runInZone(
		'UTC',
		`const Missing = Intl.RelativeTimeFormat;
		delete Intl.RelativeTimeFormat;
		const attempt = (run) => { try { return run(); } catch (error) { return error.message; } };
		kk_date.config({ locale: 'tr' });
		const past = () => new kk_date().add(-5, 'minutes').fromNow();
		const before = attempt(past);
		Intl.RelativeTimeFormat = Missing;
		return [before, attempt(past)];`,
	);
	expect(result).toEqual(['fromNow() requires Intl.RelativeTimeFormat which is not available in this environment.', '5 dakika önce']);
});

// The same work, with timers and a clock of the test's own
describe('the steps in the background', () => {
	const original = globalThis.setTimeout;
	const FORM = Symbol.for('nodejs.util.promisify.custom');
	let waiting;
	let unrefs;
	let clock;

	beforeEach(() => {
		waiting = [];
		unrefs = 0;
		clock = 5000;
		globalThis.setTimeout = Object.assign(
			(run, delay) => {
				waiting.push({ run, at: clock + delay, delay });
				return { unref: () => unrefs++ };
			},
			{ [FORM]: original[FORM] ?? (() => {}) },
		);
		jest.spyOn(performance, 'now').mockImplementation(() => clock);
	});

	afterEach(() => {
		globalThis.setTimeout = original;
		delete globalThis.HermesInternal;
		jest.restoreAllMocks();
	});

	const load = (settings = {}) => {
		let prepare;
		jest.isolateModules(() => {
			prepare = require('../src/prepare');
			require('../index').config(settings);
		});
		return prepare;
	};

	// Runs the next timer `late` ms after its time. Its step takes `duration` ms on the clock.
	const next = (late = 0, duration = 0) => {
		expect(waiting.length).toBe(1);
		const { run, at } = waiting.pop();
		clock = at + late;
		let looks = 0;
		performance.now.mockImplementation(() => (looks++ === 0 ? clock : clock + duration));
		const intl = countIntlCalls();
		run();
		clock += duration;
		performance.now.mockImplementation(() => clock);
		const asked = intl.count();
		intl.restore();
		return asked;
	};

	test('one step after the other, the first after a second, with pauses of 30 times what a step took', () => {
		const { isPrepared } = load();
		expect(waiting[0].delay).toBe(1000);
		let steps = 0;
		while (waiting.length > 0) {
			expect(isPrepared()).toBe(false);
			next(0, steps % 3);
			if (waiting.length > 0) {
				expect(waiting[0].delay).toBe([30, 30, 60][steps % 3]);
			}
			steps++;
		}
		expect(isPrepared()).toBe(true);
		expect(steps).toBeGreaterThan(150);
		expect(unrefs).toBe(steps);
	});

	test('a step asks for the names of one language at most, or for two years of offsets', () => {
		load({ timezone: 'Europe/Istanbul' });
		const asked = [];
		while (waiting.length > 0) {
			asked.push(next());
		}
		asked.sort((a, b) => b - a);
		// 184 blocks of four days without a change, and the name of the timezone
		expect(asked[0]).toBeGreaterThan(180);
		expect(asked[0]).toBeLessThan(190);
		expect(asked[1]).toBeGreaterThan(30);
		expect(asked[1]).toBeLessThan(100);
	});

	test('a timer that comes late does nothing: the process is busy, or was asleep', () => {
		const { isPrepared } = load();
		next();
		for (let i = 0; i < 50; i++) {
			expect(next(21)).toBe(0);
			expect(waiting[0].delay).toBe(1000);
		}
		expect(isPrepared()).toBe(false);
		while (waiting.length > 0) {
			next(20);
		}
		expect(isPrepared()).toBe(true);
	});

	test('an Intl that a test has replaced meanwhile is not asked', () => {
		const { isPrepared } = load();
		next();
		const replaced = jest
			.spyOn(Intl, 'DateTimeFormat')
			.mockImplementation(() => ({ format: () => 'x', formatToParts: () => [{ type: 'month', value: 'x' }] }));
		waiting.pop().run();
		expect(replaced).not.toHaveBeenCalled();
		expect(isPrepared()).toBe(false);
		expect(waiting).toEqual([]);
	});

	test('an error ends it', () => {
		const { isPrepared } = load();
		jest.spyOn(Intl.DateTimeFormat.prototype, 'format', 'get').mockImplementation(() => {
			throw new Error('broken');
		});
		waiting.pop().run();
		expect(isPrepared()).toBe(false);
		expect(waiting).toEqual([]);
	});

	test('not at all in Hermes', () => {
		globalThis.HermesInternal = {};
		load();
		expect(waiting).toEqual([]);
	});

	test.each([
		['Cloudflare Workers', { node: '24.22.2', uv: '', v8: '' }],
		['Deno', { node: '24.15.0', uv: '1.43.0', deno: '2.8.3' }],
	])('nor in %s', (_name, versions) => {
		const { process } = globalThis;
		globalThis.process = Object.create(process, { versions: { value: versions } });
		try {
			load();
		} finally {
			globalThis.process = process;
		}
		expect(waiting).toEqual([]);
	});

	test('nor where Cloudflare has its globals', () => {
		globalThis.WebSocketPair = class {};
		try {
			load();
		} finally {
			delete globalThis.WebSocketPair;
		}
		expect(waiting).toEqual([]);
	});
});

// "15 January 2024 10:30" and "15 marzo ven 2024" had asked each of the 80 common languages for its own names
test('for a weekday behind a month, only languages that have the month are asked for their names', () => {
	const Original = Intl.DateTimeFormat;
	const march = Date.UTC(2024, 2, 15);
	const hasMarzo = (language) => new Original(language, { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(march).includes('marzo');
	expect(['it', 'es', 'de', 'tr'].map(hasMarzo)).toEqual([true, true, false, false]);
	// (a copy of its own, which does not know any names yet)
	let copy;
	jest.isolateModules(() => {
		copy = require('../index');
	});
	copy.config({ timezone: 'UTC', locale: 'en' });
	const languages = new Set();
	const asked = (text) => {
		languages.clear();
		expect(new copy(text).format('YYYY-MM-DD')).toBe('2024-03-15'); // (a Friday: "venerdì" in Italian)
		return [...languages];
	};
	// (the same one for both texts: what an Intl has answered is forgotten when it is taken away)
	Intl.DateTimeFormat = new Proxy(Original, {
		construct(target, args) {
			languages.add(String(args[0]));
			return new target(...args);
		},
	});
	try {
		expect(asked('15 marzo 2024').length).toBeGreaterThan(50); // (the common languages, to know what "marzo" is)
		const ofBoth = asked('15 marzo ven 2024');
		expect(ofBoth).toContain('it');
		expect(ofBoth.filter((language) => !hasMarzo(language))).toEqual([]);
	} finally {
		Intl.DateTimeFormat = Original;
	}
});

// "August" was looked up among the short weekdays of all 250 languages before it was a month: 0.3 s, once in every process
test('the weekday in an English text is checked without the names of rare languages', () => {
	let copy;
	jest.isolateModules(() => {
		copy = require('../index');
	});
	copy.config({ timezone: 'UTC', locale: 'en' });
	const Original = Intl.DateTimeFormat;
	const asked = new Set();
	Intl.DateTimeFormat = new Proxy(Original, {
		construct(target, args) {
			asked.add(String(args[0]));
			return new target(...args);
		},
	});
	try {
		const strict = { strict: true };
		for (const [text, expected] of [
			['23 August 2024', '2024-08-23T00:00:00.000Z'],
			['Fri, 23 Aug 2024 10:30:00 +0300', '2024-08-23T07:30:00.000Z'],
			['Friday, 23 August 2024 10:30', '2024-08-23T10:30:00.000Z'],
			['Fri Aug 23 2024 10:30:00 GMT+0300 (GMT+03:00)', '2024-08-23T07:30:00.000Z'],
		]) {
			expect(new copy(text, strict).toISOString()).toBe(expected);
		}
		expect([...asked].filter((language) => other_languages.includes(language))).toEqual([]);
		// (a wrong weekday could be the right one in another language: all of them are asked before the text is refused)
		expect(() => new copy('Thu, 23 Aug 2024 10:30:00 +0300', strict)).toThrow('Invalid Date');
		expect([...asked].filter((language) => other_languages.includes(language)).length).toBeGreaterThan(100); // (the counter works)
	} finally {
		Intl.DateTimeFormat = Original;
	}
});

test('the engine is asked for its timezones once', () => {
	const asked = jest.spyOn(Intl, 'supportedValuesOf');
	try {
		const lists = [1, 2, 3].map(() => kk_date.getAvailableTimezones());
		expect(asked).toHaveBeenCalledTimes(1);
		const names = asked.mock.results[0].value;
		expect(names.length).toBeGreaterThan(300);
		for (const list of lists) {
			expect(list).toEqual(expect.arrayContaining(names));
		}
	} finally {
		asked.mockRestore();
	}
});

// Asking Intl for the names of 90 languages takes most of a tenth of a second. It was a part of require('kk-date'), of which most programs
// need the names of one language
describe('Intl is asked for the names of a language when a text needs them', () => {
	const Original = Intl.DateTimeFormat;
	let asked;
	let own;
	const languagesOf = (run) => {
		asked = new Set();
		run();
		return [...asked].sort();
	};
	beforeEach(() => {
		const note = (locales) => {
			for (const locale of [locales ?? 'en'].flat()) {
				asked.add(new Intl.Locale(String(locale)).language);
			}
		};
		Intl.DateTimeFormat = new Proxy(Original, {
			construct(target, args) {
				note(args[0]);
				return new target(...args);
			},
			apply(target, _self, args) {
				note(args[0]);
				return target(...args);
			},
		});
	});
	afterEach(() => {
		Intl.DateTimeFormat = Original;
	});
	const load = () =>
		languagesOf(() =>
			jest.isolateModules(() => {
				own = require('../index');
			}),
		);
	const read = (text, expected) => languagesOf(() => expect(new own(text).format('YYYY-MM-DD')).toBe(expected));

	test('not while kk-date is loaded', () => {
		// (the timezone of the system, which is asked for without a language, and whether Date has its clock)
		expect(load()).toEqual(['en', 'eo']);
	});

	test('English names, and those of the global language, need no other one', () => {
		load();
		expect(read('15 January 2024', '2024-01-15')).toEqual(['en']);
		expect(read('Friday, 15 March 2024', '2024-03-15')).toEqual([]);
		own.config({ locale: 'tr' });
		expect(read('15 Ocak 2024', '2024-01-15')).toEqual(['tr']);
		expect(read('16 March 2024', '2024-03-16')).toEqual([]);
	});

	test('the first name of another language needs those of all, and the next ones nothing more', () => {
		load();
		expect(read('15 janvier 2024', '2024-01-15').length).toBeGreaterThan(50);
		expect(read('16 février 2024', '2024-02-16')).toEqual([]);
		expect(read('17 Ağustos 2024', '2024-08-17')).toEqual([]);
	});
});

// The first list of a day asks for the offsets of all timezones, and needs their formatters again. (On the same day, their offsets are known)
test('the formatters of the offsets of all timezones are kept until the next day, and longer', () => {
	const { DateTimeFormat } = Intl;
	const names = moment.tz.names().filter((name) => {
		try {
			return new DateTimeFormat('en', { timeZone: name }) !== null;
		} catch {
			return false;
		}
	});
	expect(names.length).toBeGreaterThan(560);
	let created = 0;
	Intl.DateTimeFormat = new Proxy(DateTimeFormat, {
		construct: (target, [locale, options]) => {
			created++;
			return new target(locale, options);
		},
	});
	try {
		let own;
		jest.isolateModules(() => {
			own = require('../index');
		});
		// (a day in winter and one in summer: Node.js 22.0 needs a second formatter for two timezones that have the time of UTC in summer)
		const days = [Date.UTC(2023, 1, 10, 10), Date.UTC(2023, 7, 13, 10), Date.UTC(2023, 1, 20, 10), Date.UTC(2023, 7, 23, 10)];
		const counts = days.map((ms) => {
			created = 0;
			const shown = names.map((timezone) => `${timezone} ${new own(ms).tz(timezone).format('HH:mm Z')}`);
			expect(shown).toEqual(names.map((timezone) => `${timezone} ${moment.tz(ms, timezone).format('HH:mm Z')}`));
			return created;
		});
		expect(counts[0]).toBeGreaterThanOrEqual(names.length); // (the counter works)
		expect(counts[1]).toBeLessThan(10);
		expect(counts.slice(2)).toEqual([0, 0]);
	} finally {
		Intl.DateTimeFormat = DateTimeFormat;
	}
});
