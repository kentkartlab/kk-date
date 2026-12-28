const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { spawnSync } = require('node:child_process');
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
});

// In Node.js nobody has to call prepare(): it happens once the application has started, in small steps
describe('prepare() on its own', () => {
	const INDEX = JSON.stringify(require.resolve('../index'));
	const PREPARE = JSON.stringify(require.resolve('../src/prepare'));
	// `done` runs when everything is prepared; the process fails when that never happens
	const run = (script) => {
		const { status, stdout, stderr } = spawnSync(process.execPath, ['-e', script], {
			encoding: 'utf8',
			timeout: 20000,
			env: { ...process.env, TZ: 'Europe/Istanbul' },
		});
		expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
		return stdout === '' ? null : JSON.parse(stdout);
	};
	const whenPrepared = (done) => `
		const waiting = setInterval(() => {
			if (require(${PREPARE}).isPrepared()) {
				clearInterval(waiting);
				process.stdout.write(JSON.stringify((() => { ${done} })()));
			}
		}, 1);`;

	test('knows the settings the application makes when it starts', () => {
		const work = `() => {
			const year = new Date().getFullYear(); // (the offsets of a year before and after today are prepared)
			new kk_date('23 Ağustos ' + year);
			new kk_date('15 қаңтар ' + year);
			try { new kk_date('15 Fooak ' + year); } catch {}
			new kk_date().format('dddd, DD MMMM YYYY HH:mm Z');
			new kk_date().add(-100, 'days').format('ddd DD MMM');
			new kk_date().fromNow();
		}`;
		const used = run(`${COUNTING}
			const kk_date = require(${INDEX});
			const loading = counts.created + counts.asked;
			kk_date.config({ timezone: 'America/New_York', locale: 'tr' });
			${whenPrepared(`return [loading, usedBy(${work})];`)}`);
		expect(used[0]).toBeLessThan(20); // loading does not wait for it
		expect(used[1]).toBe(0);
	});

	test('lets the application work in between', () => {
		const turns = run(`
			require(${INDEX});
			let turns = 0;
			const turn = () => { turns++; setImmediate(turn).unref(); };
			turn();
			${whenPrepared('return turns;')}`);
		expect(turns).toBeGreaterThan(10);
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

	test('does not keep a program running', () => {
		const prepared = run(`require(${INDEX}); process.on('exit', () => process.stdout.write(JSON.stringify(require(${PREPARE}).isPrepared())));`);
		expect(prepared).toBe(false);
	});

	test('an error in it does not reach the application', () => {
		const ended = run(`
			const kk_date = require(${INDEX});
			kk_date.config({ timezone: 'America/New_York' });
			let asked = 0;
			Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', { get() { asked++; throw new Error('broken'); } });
			setTimeout(() => process.stdout.write(JSON.stringify(asked > 0)), 100);`);
		expect(ended).toBe(true);
	});

	test('only in Node.js: elsewhere it would delay the start of an app', () => {
		const timers = (before) =>
			run(
				`
				let timers = 0;
				const original = setTimeout;
				globalThis.setTimeout = (...args) => { timers++; return original(...args); };
				${before}
				require(${INDEX});
				globalThis.process ??= saved;
				saved.stdout.write(JSON.stringify(timers));`.replace('let timers', 'const saved = process; let timers'),
			);
		expect(timers('')).toBe(1);
		expect(timers('globalThis.HermesInternal = {};')).toBe(0);
		expect(timers('globalThis.process = undefined;')).toBe(0);
		expect(timers('globalThis.process = { env: {}, versions: {} };')).toBe(0); // (as bundlers replace it)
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
	let waiting;
	let unrefs;
	let clock;

	beforeEach(() => {
		waiting = [];
		unrefs = 0;
		clock = 0;
		globalThis.setTimeout = (run, delay) => {
			waiting.push({ run, delay });
			return { unref: () => unrefs++ };
		};
	});

	afterEach(() => {
		globalThis.setTimeout = original;
		delete globalThis.HermesInternal;
		jest.restoreAllMocks();
	});

	const load = () => {
		let prepare;
		jest.isolateModules(() => {
			prepare = require('../src/prepare');
			require('../index');
		});
		return prepare;
	};

	test('one timer after the other, each for two milliseconds of work', () => {
		// every look at the clock takes a millisecond: one step fits into two
		jest.spyOn(performance, 'now').mockImplementation(() => clock++);
		const { isPrepared } = load();
		let slices = 0;
		while (waiting.length > 0) {
			expect(isPrepared()).toBe(false);
			expect(waiting.length).toBe(1);
			const { run, delay } = waiting.pop();
			expect(delay).toBe(0);
			run();
			slices++;
		}
		expect(isPrepared()).toBe(true);
		expect(slices).toBeGreaterThan(250); // (a step for each language)
		expect(unrefs).toBe(slices);
	});

	test('with a fast clock, everything at once', () => {
		jest.spyOn(performance, 'now').mockImplementation(() => 0);
		const { isPrepared } = load();
		waiting.pop().run();
		expect(isPrepared()).toBe(true);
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
});
