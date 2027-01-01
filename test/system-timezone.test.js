const { describe, test, expect, beforeEach, afterEach } = require('@jest/globals');
const moment = require('moment-timezone');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { runInZone } = require('./helpers/run-in-zone');
const { isWindows, languageOf } = require('./helpers/system');

// The timezone of the system can change after kk-date was loaded: dotenv assigns process.env.TZ, a test does, a computer
// travels with its browser open. Each scenario is a process of its own that starts in one timezone and goes on in
// another one. The expected values are those of moment-timezone, asked for the timezone by its name.
const AT = Date.UTC(2026, 6, 1, 9, 45);
const TEXT = '2026-07-01 12:00';
const FULL = 'YYYY-MM-DD HH:mm Z';
const iso = (ms) => new Date(ms).toISOString();

const OPERATIONS = `
	const AT = ${AT};
	const operations = (zone) => {
		const own = (date) => zone === undefined ? date : date.tz(zone);
		const options = zone === undefined ? {} : { timezone: zone };
		return {
			shown: own(new kk_date(AT)).format('${FULL}'),
			read: new kk_date('${TEXT}', options).toISOString(),
			readAndShown: new kk_date('${TEXT}', options).format('${FULL}'),
			readMonthName: new kk_date('1 July 2026 12:00', options).toISOString(),
			readTemplate: new kk_date('01.07.2026', 'DD.MM.YYYY', options).toISOString(),
			startOf: own(new kk_date(AT)).startOf('days').toISOString(),
			endOf: own(new kk_date(AT)).endOf('months').toISOString(),
			set: own(new kk_date(AT)).set('hours', 0).toISOString(),
			get: own(new kk_date(AT)).get('hours'),
			add: own(new kk_date(AT)).add(6, 'months').toISOString(),
			diff: own(new kk_date(Date.UTC(2026, 9, 20, 12))).diff(new kk_date(Date.UTC(2026, 9, 27, 11, 30)), 'days'),
			offset: own(new kk_date(AT)).getTimezoneInfo().offset,
			isDST: own(new kk_date(AT)).isDST(),
			locale: own(new kk_date(AT)).config({ locale: 'en' }).toLocaleString({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).slice(-5),
		};
	};`;

const expectedIn = (zone) => {
	const at = () => moment.tz(AT, zone);
	const read = moment.tz(TEXT, zone);
	return {
		shown: at().format(FULL),
		read: iso(read),
		readAndShown: read.format(FULL),
		readMonthName: iso(read),
		readTemplate: iso(moment.tz('2026-07-01', zone)),
		startOf: iso(at().startOf('day')),
		endOf: iso(at().endOf('month')),
		set: iso(at().hour(0)),
		get: at().hour(),
		add: iso(at().add(6, 'month')),
		diff: moment.tz(Date.UTC(2026, 9, 27, 11, 30), zone).diff(moment.tz(Date.UTC(2026, 9, 20, 12), zone), 'days'),
		offset: at().utcOffset() * 60000,
		isDST: at().isDST(),
		locale: at().format('HH:mm'),
	};
};

describe('the timezone of the process changes after kk-date was loaded', () => {
	const PAIRS = [
		['UTC', 'Europe/Istanbul'],
		['Europe/Istanbul', 'UTC'],
		['Europe/Istanbul', 'Europe/Berlin'],
		['Europe/Istanbul', 'Europe/Moscow'], // both +03:00 now
		['Asia/Kolkata', 'America/New_York'],
		// (the local time of Date is not used in Gaza and Recife)
		['Europe/Istanbul', 'Asia/Gaza'],
		['Asia/Gaza', 'Europe/Istanbul'],
		['America/New_York', 'America/Recife'],
	];
	const scenarios = PAIRS.flatMap(([start, then]) => ['before the first use', 'after the first use'].map((when) => [start, then, when]));

	test.each(scenarios)('%s -> %s, %s', (start, then, when) => {
		const result = runInZone(
			start,
			`${OPERATIONS}
			if (${when === 'after the first use'}) { operations(); operations('${start}'); operations('${then}'); }
			process.env.TZ = '${then}';
			const out = { default: operations(), old: operations('${start}'), new: operations('${then}'), other: operations('Asia/Tokyo') };
			out.timezones = [kk_date.getTimezone(), kk_date.getUserTimezone()];
			for (const zone of ['${start}', '${then}', 'Asia/Tokyo']) {
				kk_date.setTimezone(zone);
				out['global ' + zone] = operations();
			}
			return out;`,
		);
		expect(result).toEqual({
			default: expectedIn(then),
			old: expectedIn(start),
			new: expectedIn(then),
			other: expectedIn('Asia/Tokyo'),
			timezones: [then, then],
			[`global ${start}`]: expectedIn(start),
			[`global ${then}`]: expectedIn(then),
			'global Asia/Tokyo': expectedIn('Asia/Tokyo'),
		});
	});

	test('whatever is called first notices it', () => {
		const calls = {
			format: `date.format('${FULL}')`,
			'format()': 'date.format()',
			'format of an instance that was never displayed': `fresh.format('${FULL}')`,
			toLocaleString: 'date.toLocaleString()',
			startOf: "fresh.startOf('days').toISOString()",
			endOf: "fresh.endOf('weeks').toISOString()",
			add: "fresh.add(5, 'months').toISOString()",
			set: "fresh.set('minutes', 5).add(-5, 'months').toISOString()",
			get: "date.get('hours')",
			'get days': "date.get('days')",
			'diff days': 'autumn.diff(new kk_date(Date.UTC(2026, 9, 27, 11, 30)), "days")',
			'diff months': 'autumn.diff(new kk_date(Date.UTC(2027, 2, 31, 22, 30)), "months", true)',
			diff_range: 'fresh.diff_range(new kk_date(AT + 3 * 864e5), "days", "DD HH")',
			isBetween: 'date.isBetween(new kk_date(AT + 13 * 36e5), new kk_date(AT + 20 * 36e5), "days")',
			valueOfLocal: 'date.valueOfLocal()',
			'valueOfLocal with a global timezone': 'inTokyo().valueOfLocal()',
			getTimezoneInfo: 'date.getTimezoneInfo()',
			'getTimezoneInfo of the first timezone': "date.getTimezoneInfo('Europe/Istanbul')",
			getTimezoneAbbreviation: 'date.getTimezoneAbbreviation()',
			isDST: 'date.isDST()',
			'read a text': `new kk_date('${TEXT}').toISOString()`,
			'read a time': "new kk_date('14:30').toISOString()",
			'read a text of another year': "new kk_date('1999-07-01 12:00').toISOString()",
			'read with disambiguation': `new kk_date('${TEXT}', { disambiguation: 'later' }).toISOString()`,
			'read a time with disambiguation': "new kk_date('14:30', { disambiguation: 'later' }).toISOString()",
			'read in the first timezone': `new kk_date('${TEXT}', { timezone: 'Europe/Istanbul' }).toISOString()`,
			'read a time in the first timezone': "new kk_date('14:30', { timezone: 'Europe/Istanbul' }).toISOString()",
			'read a month name and a time': "new kk_date('1 Temmuz 1999 12:00', { disambiguation: 'earlier' }).toISOString()",
			getTimezone: 'kk_date.getTimezone()',
			getUserTimezone: 'kk_date.getUserTimezone()',
			'static isDST of the first timezone': "kk_date.isDST('Europe/Istanbul', AT)",
			convertToTimezone: "kk_date.convertToTimezone(AT, 'Asia/Tokyo').toISOString()",
			'set the first timezone': `(kk_date.setTimezone('Europe/Istanbul'), new kk_date('${TEXT}').toISOString())`,
			'config with the first timezone': `(kk_date.config({ timezone: 'Europe/Istanbul' }), new kk_date('${TEXT}').toISOString())`,
			'functions.toWallClock': "functions.toWallClock('Europe/Istanbul', AT)",
			'functions.wallClockToInstant': 'functions.wallClockToInstant(undefined, AT)',
			'constants.systemTimezone': "(kk_date.getTimezone(), require('./constants').systemTimezone)",
			'constants.dateTimezone': "(kk_date.getTimezone(), require('./constants').dateTimezone)",
		};
		// One process, with a copy of the library for each call: the first one after the change is what matters
		// (it is 1 July in New York, and already the 2nd in Istanbul)
		const now = Date.UTC(2026, 6, 1, 22, 30);
		const run = (start, change) =>
			runInZone(
				start,
				`const { dirname, join } = require('node:path');
				const root = dirname(${JSON.stringify(require.resolve('../index'))});
				const out = {};
				for (const [name, code] of Object.entries(${JSON.stringify(calls)})) {
					process.env.TZ = '${start}';
					for (const file of Object.keys(require.cache)) { delete require.cache[file]; }
					const load = (file) => require(join(root, file));
					out[name] = new Function('kk_date', 'require', \`const AT = ${AT}; const functions = require('./functions');
						const date = new kk_date(AT); const fresh = new kk_date(AT); const autumn = new kk_date(Date.UTC(2026, 9, 20, 12));
						date.format('${FULL}'); date.format(); date.toLocaleString();
						const inTokyo = () => { kk_date.setTimezone('Asia/Tokyo'); return date; };
						${change};
						return \${code};\`)(load('index.js'), load);
				}
				return out;`,
				now,
			);
		const after = run('Europe/Istanbul', "process.env.TZ = 'America/New_York'");
		// The same calls in a process that always was in New York
		const always = run('America/New_York', '');
		expect(Object.keys(after)).toHaveLength(Object.keys(calls).length);
		expect(after).toEqual(always);
		expect(run('UTC', "process.env.TZ = 'America/New_York'")).toEqual(always);
		// (and they are right: the hour in New York, and a timezone that is asked for by its name)
		expect(after.format).toBe(moment.tz(AT, 'America/New_York').format(FULL));
		expect(after['read a time']).toBe(iso(moment.tz('2026-07-01 14:30', 'America/New_York')));
		expect(after['set the first timezone']).toBe(iso(moment.tz(TEXT, 'Europe/Istanbul')));
		expect(after['constants.systemTimezone']).toBe('America/New_York');
	});

	test('a timezone that was set stays, also when it was the one of the system', () => {
		expect(
			runInZone(
				'Europe/Istanbul',
				`kk_date.setTimezone('Europe/Istanbul');
				// (the text is read first: nothing else has noticed the change before)
				const read = () => [new kk_date('${TEXT}').toISOString(), kk_date.getTimezone(), kk_date.getUserTimezone(), new kk_date(${AT}).format('${FULL}')];
				process.env.TZ = 'Asia/Tokyo';
				const first = read();
				process.env.TZ = 'America/New_York';
				kk_date.setUserTimezone('America/New_York');
				process.env.TZ = 'UTC';
				return [first, read()];`,
			),
		).toEqual([
			[iso(moment.tz(TEXT, 'Europe/Istanbul')), 'Europe/Istanbul', 'Asia/Tokyo', moment.tz(AT, 'Europe/Istanbul').format(FULL)],
			[iso(moment.tz(TEXT, 'Europe/Istanbul')), 'Europe/Istanbul', 'America/New_York', moment.tz(AT, 'Europe/Istanbul').format(FULL)],
		]);
	});

	test.each(['date.isDST(first)', 'date.getTimezoneInfo(first).isDST'])('%s does not ask the Date of another timezone', (code) => {
		for (const [zone, at] of [
			// The offset of 20 August is compared with that of the same time in June: at 03:00 on the 20th, three hours after a change
			['America/Argentina/Catamarca', Date.UTC(2004, 7, 20, 6)],
			// That of 1 June is compared with its own: at 01:30, when the clocks had gone forward at midnight, to a time that stayed. Read with the
			// clock of Tokyo, this is a time in front of the change
			['America/Argentina/San_Luis', Date.UTC(1991, 5, 1, 4, 30)],
		]) {
			// (the name as the engine writes it: America/Catamarca in some versions)
			const body = `const date = new kk_date(${at}); const first = kk_date.getTimezone(); process.env.TZ = 'Asia/Tokyo'; return ${code};`;
			expect([zone, runInZone(zone, body)]).toEqual([zone, moment.tz(at, zone).isDST()]);
		}
	});

	test('config() with other settings does not fix the timezone', () => {
		expect(
			runInZone(
				'Europe/Istanbul',
				`kk_date.config({ locale: 'en', weekStartDay: 1 });
				process.env.TZ = 'Asia/Tokyo';
				return [kk_date.getTimezone(), new kk_date(${AT}).format('${FULL}')];`,
			),
		).toEqual(['Asia/Tokyo', moment.tz(AT, 'Asia/Tokyo').format(FULL)]);
	});

	test('texts of days next to a short period of the new timezone, before anything else is called', () => {
		// (where the local time of V8 is wrong, see test/short-dst-periods.test.js)
		const texts = ['2000-10-01 12:00', '2000-10-25 12:00', '2000-10-10 12:00', '10 October 2000 12:00'];
		const read = runInZone(
			'Europe/Istanbul',
			`process.env.TZ = 'America/Recife';
			return ${JSON.stringify(texts)}.map((text) => new kk_date(text)).map((date) => date.toISOString());`,
		);
		expect(read).toEqual(
			['2000-10-01 12:00', '2000-10-25 12:00', '2000-10-10 12:00', '2000-10-10 12:00'].map((text) => iso(moment.tz(text, 'America/Recife'))),
		);
	});

	test('there and back again: no text, date or "today" of the other timezone is left', () => {
		// 22:30 on 1 July in London is 2 July in Istanbul
		const now = Date.UTC(2026, 6, 1, 21, 30);
		const [london, istanbul] = ['Europe/London', 'Europe/Istanbul'];
		const seen = runInZone(
			london,
			`kk_date.caching({ status: true });
			const kept = new kk_date(${AT});
			// (first a text the cache has)
			const read = () => [new kk_date('${TEXT}').toISOString(), new kk_date('15 March 08:00').toISOString(), kept.format('${FULL}'),
				new kk_date('14:30').format('${FULL}'), new kk_date('2026-07-01T10:00:00Z').format('HH:mm')];
			const out = [];
			for (const zone of ['${london}', '${istanbul}', '${london}', '${istanbul}']) {
				process.env.TZ = zone;
				out.push(read(), read());
			}
			kk_date.caching({ status: false });
			return out;`,
			now,
		);
		const expected = (zone) => [
			iso(moment.tz(TEXT, zone)),
			iso(moment.tz('2026-03-15 08:00', zone)),
			moment.tz(AT, zone).format(FULL),
			moment.tz(`${moment.tz(now, zone).format('YYYY-MM-DD')} 14:30`, zone).format(FULL),
			moment.tz('2026-07-01T10:00:00Z', zone).format('HH:mm'),
		];
		const both = [expected(london), expected(london), expected(istanbul), expected(istanbul)];
		expect(seen).toEqual([...both, ...both]);
	});

	test('there and back again, while texts are read in another timezone: the cache keeps none of the timezone in between', () => {
		// While the global timezone is not that of the system, nothing needs to look at that one. But a cached text has its date in it.
		const ZONES = ['America/Santiago', 'Asia/Beirut', 'Asia/Kolkata', 'UTC'];
		const READ = [
			['2024-08-23 10:00', undefined, '2024-08-23 10:00'],
			['23.08.2024 10:00:30', undefined, '2024-08-23 10:00:30'],
			['2024-01-05T10:00', undefined, '2024-01-05 10:00'],
			['23 Ağustos 2024', undefined, '2024-08-23 00:00'],
			['Friday, August 23, 2024 10:00', undefined, '2024-08-23 10:00'],
			['20240823', undefined, '2024-08-23 00:00'],
			['08/23/2024', 'MM/DD/YYYY', '2024-08-23 00:00'],
			['23 August 2024', 'DD MMMM YYYY', '2024-08-23 00:00'],
		];
		// (a text that is read a second time asks the cache, which notices the change)
		const cases = ZONES.flatMap((home) =>
			ZONES.flatMap((away) => ZONES.flatMap((global) => [1, 2].map((times) => [home, away, global, times]))),
		).filter(([home, away, global]) => home !== away && global !== home);
		expect(cases).toHaveLength(4 * 3 * 3 * 2);
		const answers = runInZone(
			ZONES[0],
			`const read = () => ${JSON.stringify(READ)}.map(([text, format]) => (format ? new kk_date(text, format) : new kk_date(text)).toISOString());
			return ${JSON.stringify(cases)}.map(([home, away, global, times]) => {
				kk_date.caching({ status: false });
				process.env.TZ = home;
				kk_date.config({ timezone: home });
				kk_date.caching({ status: true });
				new kk_date('2023-05-05 05:05');
				kk_date.config({ timezone: global });
				process.env.TZ = away;
				const during = Array.from({ length: times }, read);
				process.env.TZ = home;
				kk_date.config({ timezone: home });
				return [read(), read(), ...during];
			});`,
		);
		const expected = (zone) => READ.map(([, , wall]) => iso(moment.tz(wall, zone)));
		const wrong = cases.flatMap(([home, away, global, times], i) =>
			[home, home, global, global].slice(0, 2 + times).flatMap((zone, j) =>
				READ.flatMap(([text], k) => {
					const wanted = expected(zone)[k];
					return answers[i][j][k] === wanted ? [] : [`${home} > ${away} (${global}) > ${home}, ${text}: ${answers[i][j][k]}, not ${wanted}`];
				}),
			),
		);
		expect(wrong).toEqual([]);
	});

	test('a year whose days all start at midnight in the old timezone, and not in the new one', () => {
		// tz database: on 30 October 2005 at 00:01, the clocks in St. John's went back to 23:01 of the day before (02:31 UTC). So
		// this day starts an hour later, at the second midnight. In Istanbul, this midnight
		// was still in summer time (UTC+3).
		const starts = runInZone(
			'Europe/Istanbul',
			`const start = () => new kk_date('2005-10-30T12:00:00Z').startOf('days').toISOString();
			const before = start();
			process.env.TZ = 'America/St_Johns';
			const after = start();
			process.env.TZ = 'Europe/Istanbul';
			return [before, after, start()];`,
		);
		expect(starts).toEqual(['2005-10-29T21:00:00.000Z', '2005-10-30T03:30:00.000Z', '2005-10-29T21:00:00.000Z']);
	});

	test('names of weekdays and months do not depend on it', () => {
		// The names are asked for after the change; an engine whose Date is still in the old timezone while Intl knows the new one
		// (Hermes) must not name the day before.
		const before = `
			const Original = Intl.DateTimeFormat;
			globalThis.IntlZone = undefined;
			Intl.DateTimeFormat = new Proxy(Original, { construct: (_, [locale, options]) => new Original(locale, { timeZone: globalThis.IntlZone, ...options }) });`;
		expect(
			runInZone(
				'Asia/Tokyo',
				`globalThis.IntlZone = 'America/New_York';
				return ['Friday, 23 August 2024', '23 Ağustos 2024 Cuma', '31 Oktober 2024'].map((text) => new kk_date(text, { strict: true }).format('YYYY-MM-DD'));`,
				undefined,
				before,
			),
		).toEqual(['2024-08-23', '2024-08-23', '2024-10-31']);
	});
});

describe('every timezone of the engine', () => {
	// In one process that goes from each timezone to the next one. What is displayed without a timezone has to be what Intl
	// displays in the timezone by its name, at instants that show the difference of any two (see src/timezone/system.js).
	const BODY = `
		const INSTANTS = [-5e12, Date.UTC(1900, 0, 1, 12), Date.UTC(1925, 6, 1, 12), Date.UTC(1945, 3, 20, 12), Date.UTC(1965, 0, 15, 12), Date.UTC(1988, 6, 1, 12), Date.UTC(2005, 9, 15, 12), Date.UTC(2026, 6, 1, 12), Date.UTC(2026, 11, 28, 12)];
		const dates = INSTANTS.map((ms) => new kk_date(ms));
		const formatters = new Map();
		const shownByIntl = (zone) => {
			let texts = formatters.get(zone);
			if (texts === undefined) {
				const formatter = new Intl.DateTimeFormat('en-US', { timeZone: zone, calendar: 'gregory', hourCycle: 'h23', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
				texts = INSTANTS.map((ms) => {
					const part = Object.fromEntries(formatter.formatToParts(ms).map(({ type, value }) => [type, value]));
					return part.day + ' ' + part.hour + ':' + part.minute + ':' + part.second;
				}).join();
				formatters.set(zone, texts);
			}
			return texts;
		};
		const wrong = [];
		let visited = 0;
		const visit = (zone) => {
			process.env.TZ = zone;
			visited++;
			const shown = dates.map((date) => date.format('DD HH:mm:ss')).join();
			if (shown !== shownByIntl(zone)) { wrong.push([zone, shown, shownByIntl(zone)]); }
		};
		const zones = ZONES;`;

	test('one after the other, forwards, backwards and in steps', () => {
		const { visited, wrong } = runInZone(
			'UTC',
			`${BODY.replace('ZONES', "['UTC', ...Intl.supportedValuesOf('timeZone')]")}
			zones.forEach(visit);
			[...zones].reverse().forEach(visit);
			for (const step of [7, 31]) { for (let i = 0; i < zones.length; i++) { visit(zones[(i * step) % zones.length]); } }
			return { visited, wrong };`,
		);
		expect(visited).toBeGreaterThan(1600);
		expect(wrong).toEqual([]);
	});

	test('those without a local mean time of their own, from each to each', () => {
		const zones = [
			'UTC',
			'Africa/Abidjan',
			'Africa/Sao_Tome',
			'America/Danmarkshavn',
			'America/Cambridge_Bay',
			'America/Inuvik',
			'America/Iqaluit',
			'America/Rankin_Inlet',
			'America/Resolute',
			'Antarctica/Casey',
			'Antarctica/Davis',
			'Antarctica/Macquarie',
			'Antarctica/Mawson',
			'Antarctica/Palmer',
			'Antarctica/Rothera',
			'Antarctica/Troll',
			'Antarctica/Vostok',
			'Pacific/Enderbury',
			'Asia/Baghdad',
			'Europe/Volgograd',
			'Europe/Belgrade',
			'Europe/Kaliningrad',
			'Etc/GMT+12',
			'Etc/GMT-12',
			'Etc/GMT-14',
			'Etc/GMT+10',
			'Etc/GMT-3',
			'Etc/GMT-1',
		];
		const { visited, wrong } = runInZone(
			'UTC',
			`${BODY.replace('ZONES', JSON.stringify(zones))}
			for (const from of zones) { for (const to of zones) { visit(from); visit(to); } }
			return { visited, wrong };`,
		);
		expect(visited).toBe(2 * zones.length ** 2);
		expect(wrong).toEqual([]);
	});
});

// How often a formatter is created, and the environment read
const COUNTING = `
	const counts = { intl: 0, env: 0 };
	const Original = Intl.DateTimeFormat;
	Intl.DateTimeFormat = new Proxy(Original, { construct: (_, args) => { counts.intl++; return new Original(...args); }, apply: (_, self, args) => { counts.intl++; return Original(...args); } });
	const env = process.env;
	Object.defineProperty(process, 'env', { get: () => { counts.env++; return env; } });`;

test('prepare() prepares the timezone the system has now', () => {
	// (in Gaza the offsets come from Intl)
	expect(
		runInZone(
			'Europe/Istanbul',
			`env.TZ = 'Asia/Gaza';
			const prepared = kk_date.prepare();
			const { intl } = counts;
			return [prepared, new kk_date(${AT}).format('${FULL} z'), counts.intl - intl];`,
			AT,
			COUNTING,
		),
	).toEqual([true, `${moment.tz(AT, 'Asia/Gaza').format(FULL)} GMT+3`, 0]);
});

test('as long as the timezone stays, neither Intl nor the environment is asked for it', () => {
	expect(
		runInZone(
			'Europe/Istanbul',
			`const run = (i) => {
				const date = new kk_date('2026-07-01 12:00').add(i, 'days').startOf('hours').set('minutes', 5).endOf('weeks');
				new kk_date('14:30');
				new kk_date('1999-07-01 12:00');
				return date.format('YYYY-MM-DD HH:mm Z') + date.get('hours') + date.diff(new kk_date(i * 1e9), 'days') + kk_date.getTimezone() + date.tz('Asia/Tokyo').format('HH:mm');
			};
			run(0);
			const loaded = { ...counts };
			for (let i = 0; i < 1000; i++) { run(i); }
			return [loaded.intl > 0, counts.intl - loaded.intl, counts.env - loaded.env];`,
			undefined,
			COUNTING,
		),
	).toEqual([true, 0, 0]);
});

test('the constants are still named exports of an ES module', () => {
	const file = JSON.stringify(pathToFileURL(require.resolve('../constants')).href);
	const script = `import { systemTimezone, dateTimezone } from ${file}; process.stdout.write(systemTimezone + ' ' + dateTimezone);`;
	const run = (TZ) => spawnSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, TZ }, encoding: 'utf8' }).stdout;
	expect(run('Asia/Tokyo')).toBe('Asia/Tokyo Asia/Tokyo');
	expect(run('Asia/Gaza')).toBe('Asia/Gaza null');
});

describe('Hermes, whose Date does not tell', () => {
	// An app that is taken to another timezone: only the answer of Intl changes
	const before = `
		globalThis.HermesInternal = {};
		let now = ${AT};
		Date.now = () => now;
		globalThis.device = { zone: 'Europe/Istanbul', asked: 0 };
		const Original = Intl.DateTimeFormat;
		const create = (args) => {
			const formatter = new Original(...args);
			if (args[1]?.timeZone === undefined) {
				formatter.resolvedOptions = () => { device.asked++; return { timeZone: device.zone }; };
			}
			return formatter;
		};
		Intl.DateTimeFormat = new Proxy(Original, { construct: (_, args) => create(args), apply: (_, self, args) => create(args) });`;

	test('Intl is asked again after ten seconds, and what it says is taken over', () => {
		const shown = (zone) => [moment.tz(AT, zone).format(FULL), iso(moment.tz(TEXT, zone)), zone];
		expect(
			runInZone(
				'Europe/Istanbul',
				`const read = () => [new kk_date(${AT}).format('${FULL}'), new kk_date('${TEXT}').toISOString(), kk_date.getTimezone()];
				const out = [read()];
				device.zone = 'America/New_York';
				now += 9000;
				out.push(read());
				now += 1000;
				out.push(read());
				const { asked } = device;
				for (let i = 0; i < 1000; i++) { now += 5; read(); }
				out.push(read(), device.asked - asked);
				now += 60000;
				read();
				out.push(device.asked - asked);
				return out;`,
				undefined,
				before,
			),
		).toEqual([shown('Europe/Istanbul'), shown('Europe/Istanbul'), shown('America/New_York'), shown('America/New_York'), 0, 1]);
	});
});

// (both were noticed after ten seconds, in which 'Europe/Berlin' had the clock of the new timezone: 10:00 there was 09:00 UTC, and 15:00 in New York)
test('Firefox, where a kept Date only follows to another standard offset', () => {
	// Simulated with what its engine does: the local fields of a Date are calculated once, and again after setTime() or when
	// the standard offset of the timezone is another one. Berlin and Lagos have the same.
	const before = `
		globalThis.InternalError = class InternalError extends Error {};
		let now = ${AT};
		Date.now = () => now;
		const getters = ['getFullYear', 'getMonth', 'getDate', 'getDay', 'getHours', 'getMinutes', 'getSeconds', 'getTimezoneOffset'].map((name) => [name, Date.prototype[name]]);
		const january = new Date(Date.UTC(2026, 0, 15));
		const standardOffset = getters[7][1].bind(january);
		const kept = new WeakMap();
		for (const [name] of getters) {
			Date.prototype[name] = function () {
				if (kept.get(this)?.standard !== standardOffset()) {
					kept.set(this, { standard: standardOffset(), ...Object.fromEntries(getters.map(([field, get]) => [field, get.call(this)])) });
				}
				return kept.get(this)[name];
			};
		}
		for (const name of ['setTime', 'setHours', 'setFullYear']) {
			const set = Date.prototype[name];
			Date.prototype[name] = function (...args) { kept.delete(this); return set.apply(this, args); };
		}`;
	// (the instance is the same one all the time, and no other has its date: a text that is kept would hide its fields)
	const DAY = 86400000;
	const read = (zone) => [
		moment.tz(AT, zone).format(FULL),
		iso(moment.tz(TEXT, zone)),
		zone,
		moment.tz(AT - DAY, zone).format(FULL),
		moment.tz(AT - DAY, zone).hour(),
		iso(moment.tz(AT - DAY, zone).startOf('month')),
		iso(moment.tz(TEXT, 'Europe/Berlin')),
	];
	expect(
		runInZone(
			'Europe/Berlin',
			`const instance = new kk_date(${AT - DAY});
			const read = () => [new kk_date(${AT}).format('${FULL}'), new kk_date('${TEXT}').toISOString(), kk_date.getTimezone(),
				instance.format('${FULL}'), instance.get('hours'), instance.clone().startOf('months').toISOString(),
				new kk_date('${TEXT}', { timezone: 'Europe/Berlin' }).toISOString()];
			const out = [read()];
			process.env.TZ = 'Africa/Lagos';
			out.push(read());
			process.env.TZ = 'Asia/Tokyo'; // (another standard offset)
			out.push(read());
			process.env.TZ = 'Europe/Berlin';
			out.push(read());
			return out;`,
			undefined,
			before,
		),
	).toEqual([read('Europe/Berlin'), read('Africa/Lagos'), read('Asia/Tokyo'), read('Europe/Berlin')]);
});

test('Safari, where a kept Date never follows', () => {
	// Simulated with what its engine does (seen in the one of macOS 15.8): the local fields of a Date are calculated once, and again only
	// when a setter has given it another time. Its errors have a property `line`.
	const before = `
		const Plain = Error;
		globalThis.Error = class Error extends Plain { constructor(...args) { super(...args); this.line = 1; } };
		let now = ${AT};
		Date.now = () => now;
		const getters = ['getFullYear', 'getMonth', 'getDate', 'getDay', 'getHours', 'getMinutes', 'getSeconds', 'getTimezoneOffset', 'toString',
			'toDateString', 'toTimeString'].map((name) => [name, Date.prototype[name]]);
		const kept = new WeakMap();
		for (const [name] of getters) {
			Date.prototype[name] = function () {
				if (kept.get(this)?.time !== this.getTime()) {
					kept.set(this, { time: this.getTime(), ...Object.fromEntries(getters.map(([field, get]) => [field, get.call(this)])) });
				}
				return kept.get(this)[name];
			};
		}`;
	const DAY = 86400000;
	const LATE = Date.UTC(2024, 7, 22, 22); // (23 August in Berlin and Tokyo, 22 August in New York)
	const read = (zone) => [
		moment.tz(LATE, zone).format('ddd MMM DD YYYY'),
		moment.tz(AT, zone).format(FULL),
		iso(moment.tz(TEXT, zone)),
		zone,
		moment.tz(AT - DAY, zone).format(FULL),
		moment.tz(AT - DAY, zone).hour(),
		iso(moment.tz(AT - DAY, zone).startOf('month')),
		moment.tz(AT, 'Europe/Berlin').format(FULL),
		moment.tz(AT - DAY, zone).format('ddd MMM DD YYYY HH:mm:ss [GMT]ZZ | ddd MMM DD YYYY | HH:mm:ss [GMT]ZZ'),
	];
	expect(
		runInZone(
			'Europe/Berlin',
			`const instance = new kk_date(${AT - DAY});
			const late = new kk_date(${LATE});
			const read = () => [late.toDateString(), new kk_date(${AT}).format('${FULL}'), new kk_date('${TEXT}').toISOString(), kk_date.getTimezone(),
				instance.format('${FULL}'), instance.get('hours'), instance.clone().startOf('months').toISOString(),
				new kk_date(${AT}).tz('Europe/Berlin').format('${FULL}'),
				[instance.toString(), instance.toDateString(), instance.toTimeString()].map((text) => text.replace(/ \\(.*/, '')).join(' | ')];
			const out = [read()];
			for (const zone of ['America/New_York', 'Asia/Tokyo', 'Europe/Berlin']) {
				process.env.TZ = zone;
				out.push(read());
			}
			return out;`,
			undefined,
			before,
		),
	).toEqual([read('Europe/Berlin'), read('America/New_York'), read('Asia/Tokyo'), read('Europe/Berlin')]);
});

// (WebKit keeps the fields of the instants it was asked for. A web page asks for thousands of dates before the computer is in another country)
test('Safari, which still knows the fields of all instants it was asked for before', () => {
	const before = `
		const Plain = Error;
		globalThis.Error = class Error extends Plain { constructor(...args) { super(...args); this.line = 1; } };
		Date.now = () => ${AT};
		const getters = ['getFullYear', 'getMonth', 'getDate', 'getDay', 'getHours', 'getMinutes', 'getSeconds', 'getTimezoneOffset'].map((name) => [name, Date.prototype[name]]);
		const known = new Map();
		for (const [name] of getters) {
			Date.prototype[name] = function () {
				const time = this.getTime();
				if (!known.has(time)) {
					known.set(time, Object.fromEntries(getters.map(([field, get]) => [field, get.call(this)])));
				}
				return known.get(time)[name];
			};
		}`;
	expect(
		runInZone(
			'Europe/Berlin',
			`const seen = new Set();
			for (let i = 0; i < 3000; i++) seen.add(kk_date.getTimezone());
			const zones = ['America/New_York', 'Asia/Tokyo', 'Europe/Berlin'];
			return [...seen, ...zones.map((zone) => { process.env.TZ = zone; return kk_date.getTimezone(); })];`,
			undefined,
			before,
		),
	).toEqual(['Europe/Berlin', 'America/New_York', 'Asia/Tokyo', 'Europe/Berlin']);
});

describe('the engine has no name for the timezone of the system', () => {
	const SHORT_NAMES = ['JST', 'PST', 'CST', 'IST', 'BST'];
	// TZ, the fixed offset Date then has (in hours), and the timezone with this offset
	const ON_UNIX = [
		['', 0, 'UTC'],
		['Foo/Bar', 0, 'UTC'],
		['Etc/Unknown', 0, 'UTC'],
		['Factory', 0, 'UTC'],
		['utc', 0, 'UTC'],
		[':UTC', 0, 'UTC'],
		['UTC-3', 3, '+03:00'],
		['UTC+3', -3, '-03:00'],
		['GMT+3', -3, '-03:00'],
		['GMT-3', 3, '+03:00'],
		['TRT-3', 3, '+03:00'],
		// The C library does not know them and takes UTC, but Intl calls the timezone Asia/Tokyo and so on
		...SHORT_NAMES.map((name) => [name, 0, 'UTC']),
	];
	// On Windows ICU reads TZ, and not the C library: an empty one is none, "GMT-3" is behind Greenwich and not ahead of it
	// (https://unicode-org.github.io/icu-docs/apidoc/released/icu4c/classicu_1_1TimeZone.html), and what is no name is UTC. ("PST" is one
	// there, with the clocks of Los Angeles)
	const ON_WINDOWS = ON_UNIX.filter(([tz]) => tz !== '' && !SHORT_NAMES.includes(tz)).map(([tz]) => {
		const hours = { 'GMT-3': -3, 'GMT+3': 3 }[tz] ?? 0;
		return [tz, hours, { [-3]: '-03:00', 0: 'UTC', 3: '+03:00' }[hours]];
	});
	const VALUES = isWindows ? ON_WINDOWS : ON_UNIX;
	const BODY = `
		const at = [${AT}, Date.UTC(1950, 0, 15, 12), Date.UTC(2026, 11, 28, 22, 30)];
		const zone = kk_date.getTimezone();
		const date = new kk_date(${AT});
		const local = new Date(2026, 6, 1, 12);
		return {
			timezone: zone,
			userTimezone: kk_date.getUserTimezone(),
			offset: -new Date(${AT}).getTimezoneOffset() / 60,
			shown: at.map((ms) => new kk_date(ms).format('YYYY-MM-DD HH:mm Z')),
			names: date.format('z|zz|zzz') + '|' + date.getTimezoneAbbreviation(),
			read: new kk_date('${TEXT}').toISOString(),
			readByDate: local.toISOString(),
			locale: date.toLocaleString({ dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23' }).replace(/[^ -~]/g, ' '),
			startOf: new kk_date(${AT}).startOf('days').toISOString(),
			add: new kk_date(${AT}).add(6, 'months').toISOString(),
			info: date.getTimezoneInfo(),
			ofName: [kk_date.getTimezoneOffset(zone, ${AT}), new kk_date(${AT}).tz(zone).format('HH:mm Z'), kk_date.checkTimezone(zone)],
			converted: kk_date.convertToTimezone(${AT}, 'Asia/Tokyo').toISOString(),
			prepared: kk_date.prepare(),
			set: (kk_date.setTimezone(zone), new kk_date('${TEXT}').toISOString()),
		};`;

	// With the timezone data of 2024a (Node.js 22.0.0 to 22.8.0) "Factory", its placeholder, is a name like any other
	const knowsFactory = (() => {
		try {
			return new Intl.DateTimeFormat('en', { timeZone: 'Factory' }).resolvedOptions().timeZone === 'Factory';
		} catch {
			return false;
		}
	})();

	test.each(VALUES)('TZ=%j', (tz, hours, usualName) => {
		const isFactory = tz === 'Factory' && knowsFactory;
		const name = isFactory ? 'Factory' : usualName;
		// (toLocaleString() is in the language of the system)
		const result = runInZone(tz, BODY, undefined, '', { LC_ALL: 'en_US.UTF-8' });
		const at = (ms) => moment.utc(ms).utcOffset(hours);
		const offset = hours * 3600000;
		const read = iso(Date.UTC(2026, 6, 1, 12 - hours));
		const abbreviation = isFactory ? 'GMT' : hours === 0 ? 'UTC' : `GMT${hours < 0 ? '-' : '+'}3`;
		expect(result).toEqual({
			timezone: name,
			userTimezone: name,
			offset: hours, // (what Date says)
			shown: [AT, Date.UTC(1950, 0, 15, 12), Date.UTC(2026, 11, 28, 22, 30)].map((ms) => at(ms).format(FULL)),
			names: expect.stringMatching(new RegExp(`^${abbreviation.replace('+', '\\+')}\\|.*\\|${abbreviation.replace('+', '\\+')}$`)),
			read,
			readByDate: read,
			locale: new Date(AT + offset)
				.toLocaleString(languageOf('en_US'), { dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23', timeZone: 'UTC' })
				.replace(/[^ -~]/g, ' '),
			startOf: iso(at(AT).startOf('day')),
			add: iso(at(AT).add(6, 'month')),
			info: { timezone: name, offset, isDST: false, abbreviation, standardOffset: offset, daylightOffset: offset },
			ofName: [offset, at(AT).format('HH:mm Z'), true],
			converted: iso(AT + 9 * 3600000 - offset),
			prepared: true,
			set: read,
		});
		expect(result.names).not.toMatch(/undefined|Unknown/);
	});

	// The name Intl gives the timezone of the system was believed, and the local time of Date was taken for that of Tokyo
	test.each([
		['JST', 'Asia/Tokyo'],
		['PST', 'America/Los_Angeles'],
		['CST', 'America/Chicago'],
		['IST', 'Asia/Kolkata'],
		['BST', 'Asia/Dhaka'],
		['CET', 'Europe/Brussels'],
		['EST', 'America/Panama'],
	])('TZ=%s does not change what is said about %s', (tz, timezone) => {
		const result = runInZone(
			tz,
			`const name = ${JSON.stringify(timezone)};
			const date = new kk_date(${AT});
			const shown = [date.clone().tz(name).format('${FULL}'), new kk_date(${AT}).tz(name).add(6, 'months').format('${FULL}')];
			const read = [new kk_date('${TEXT}', { timezone: name }).toISOString(), new kk_date('${TEXT}[' + name + ']').toISOString()];
			const others = [kk_date.getTimezoneOffset(name, ${AT}), date.getTimezoneInfo(name).offset, new kk_date(${AT}).isDST(name)];
			kk_date.config({ timezone: name, locale: 'en' });
			const configured = [new kk_date(${AT}).format('${FULL}'), new kk_date('${TEXT}').toISOString(), new kk_date(${AT}).toLocaleTimeString({ hour12: false })];
			return { shown, read, others, configured };`,
		);
		const there = moment.tz(AT, timezone);
		const read = iso(moment.tz(TEXT, timezone));
		const offset = there.utcOffset() * 60000;
		expect(result).toEqual({
			shown: [there.format(FULL), there.clone().add(6, 'month').format(FULL)],
			read: [read, read],
			others: [offset, offset, there.isDST()],
			configured: [there.format(FULL), read, there.format('HH:mm:ss')],
		});
	});

	// A container with a copy of Europe/Istanbul as /etc/localtime, but without the other files of the timezones: Date is right, but Intl
	// calls the timezone Europe/Athens, which is an hour behind it in winter (and that of Shanghai America/Chicago)
	test.each([
		['Europe/Istanbul', 'Europe/Athens', '+03:00'],
		['Asia/Shanghai', 'America/Chicago', '+08:00'],
		['Asia/Kolkata', 'Asia/Colombo', 'Asia/Colombo'], // (these two have the same clock)
	])('the clock of %s, which Intl calls %s', (timezone, intlName, expectedName) => {
		const winter = Date.UTC(2026, 0, 15, 9);
		const result = runInZone(
			timezone,
			`return [${winter}, ${AT}].map((ms) => {
				const date = new kk_date(ms);
				const info = date.getTimezoneInfo();
				return {
					name: [kk_date.getTimezone(), info.timezone],
					shown: [date.format('${FULL}'), date.toLocaleString('sv')],
					offsets: [info.offset, info.isDST, date.isDST()],
					named: new kk_date(ms).tz('${intlName}').format('${FULL}'),
					converted: kk_date.convertToTimezone(ms, 'Asia/Tokyo').toISOString(),
				};
			});`,
			undefined,
			`const Original = Intl.DateTimeFormat;
			Intl.DateTimeFormat = new Proxy(Original, {
				construct(target, args) {
					const formatter = new target(...args);
					if (args[1]?.timeZone !== undefined) { return formatter; }
					const resolved = { ...formatter.resolvedOptions(), timeZone: '${intlName}' };
					return new Proxy(formatter, { get: (_, key) => (key === 'resolvedOptions' ? () => resolved : typeof formatter[key] === 'function' ? formatter[key].bind(formatter) : formatter[key]) });
				},
				apply: (target, self, args) => new Intl.DateTimeFormat(...args),
			});`,
		);
		expect(result).toEqual(
			[winter, AT].map((ms) => {
				const local = moment.tz(ms, timezone);
				return {
					name: [expectedName, expectedName],
					shown: [local.format(FULL), local.format('YYYY-MM-DD HH:mm:ss')],
					offsets: [local.utcOffset() * 60000, false, false],
					named: moment.tz(ms, intlName).format(FULL),
					converted: iso(ms + (9 * 60 - local.utcOffset()) * 60000),
				};
			}),
		);
	});

	// timezone-mock replaces Date by one with the clock of London, and FormatJS an Intl without timezones, which then says UTC. In winter the
	// present offset is that of UTC, but the clock is not
	test.each([
		['Europe/Istanbul', 0],
		['Europe/Istanbul', 6],
		['UTC', 0],
		['UTC', 6],
	])('Date has the clock of London, Intl calls it %s, and it is month %i', (intlName, month) => {
		const now = Date.UTC(2026, month, 15, 12);
		const summer = '2024-08-23 10:30';
		const result = runInZone(
			'Europe/London',
			`const shown = (text, options) => [new kk_date(text, options).toISOString(), new kk_date(text, options).format('YYYY-MM-DD HH:mm Z')];
			return [shown('${summer}'), shown('2024-01-23 10:30'), shown('${summer}', { timezone: 'UTC' }), new kk_date('${summer}Z').tz('Asia/Tokyo').format('HH:mm')];`,
			now,
			`const Original = Intl.DateTimeFormat;
			const create = (args) => new Original(args[0], { ...args[1], timeZone: args[1]?.timeZone ?? '${intlName}' });
			Intl.DateTimeFormat = new Proxy(Original, { construct: (target, args) => create(args), apply: (target, self, args) => create(args) });`,
		);
		expect(result).toEqual([
			['2024-08-23T09:30:00.000Z', `${summer} +01:00`],
			['2024-01-23T10:30:00.000Z', '2024-01-23 10:30 +00:00'],
			['2024-08-23T10:30:00.000Z', `${summer} +00:00`],
			'19:30',
		]);
	});

	test('europe/istanbul is no name to the engine: what Date makes of it is shown, and has a name', () => {
		// (three hours ahead or UTC, as the operating system decides)
		const result = runInZone('europe/istanbul', BODY);
		const offset = result.offset * 3600000;
		expect([0, 10800000]).toContain(offset);
		expect(['UTC', '+03:00', 'Europe/Istanbul']).toContain(result.timezone);
		expect(result.shown[0]).toBe(moment.utc(AT).utcOffset(result.offset).format(FULL));
		expect([result.read, result.set]).toEqual([result.readByDate, result.readByDate]);
		expect(result.info).toMatchObject({ timezone: result.timezone, offset, isDST: false, standardOffset: offset, daylightOffset: offset });
		expect(result.names).not.toMatch(/undefined|Unknown/);
	});

	// Engines that give no name, or take no offset for one
	const engine = (options) => `
		const Original = Intl.DateTimeFormat;
		const create = (args) => {
			if (${options.takesOffsets === false} && /^[+-]/.test(args[1]?.timeZone)) { throw new RangeError('Invalid time zone specified'); }
			const formatter = new Original(...args);
			if (${options.names === false} && args[1]?.timeZone === undefined) { formatter.resolvedOptions = () => ({ timeZone: undefined }); }
			return formatter;
		};
		Intl.DateTimeFormat = new Proxy(Original, { construct: (_, args) => create(args), apply: (_, self, args) => create(args) });`;

	test('half an hour', () => {
		const result = runInZone('Asia/Kolkata', BODY, undefined, engine({ names: false }));
		const shown = moment.tz(AT, 'Asia/Kolkata');
		expect(result).toMatchObject({ timezone: '+05:30', offset: 5.5, read: iso(moment.tz(TEXT, 'Asia/Kolkata')), set: result.read });
		expect(result.shown[0]).toBe(shown.format(FULL));
		expect(result.ofName).toEqual([19800000, shown.format('HH:mm Z'), true]);
	});

	test('an engine that takes no offset for a timezone', () => {
		// (on Windows a timezone with an offset always has a name)
		const before = engine({ takesOffsets: false, names: !isWindows });
		expect(runInZone(isWindows ? 'Etc/GMT-3' : 'UTC-3', BODY, undefined, before)).toMatchObject({
			timezone: 'Etc/GMT-3',
			ofName: [10800000, '12:45 +03:00', true],
			set: '2026-07-01T09:00:00.000Z',
		});
		expect(runInZone(isWindows ? 'Etc/GMT+3' : 'UTC+3', BODY, undefined, before)).toMatchObject({
			timezone: 'Etc/GMT+3',
			ofName: [-10800000, '06:45 -03:00', true],
			set: '2026-07-01T15:00:00.000Z',
		});
	});

	test('rules without a name: the dates are those of Date, summer and winter', () => {
		expect(
			runInZone(
				'Europe/Berlin',
				`return [${AT}, Date.UTC(2026, 11, 28, 22, 30)].map((ms) => [new kk_date(ms).format('${FULL}'), new kk_date(ms).startOf('days').toISOString()]).concat([[new kk_date('2026-01-15 12:00').toISOString(), new kk_date('${TEXT}').toISOString()]]);`,
				undefined,
				engine({ names: false }),
			),
		).toEqual([
			['2026-07-01 11:45 +02:00', '2026-06-30T22:00:00.000Z'],
			['2026-12-28 23:30 +01:00', '2026-12-27T23:00:00.000Z'],
			['2026-01-15T11:00:00.000Z', '2026-07-01T10:00:00.000Z'],
		]);
	});

	test('from such a timezone to another one', () => {
		expect(
			runInZone(
				'UTC-3',
				`const date = new kk_date(${AT});
				const out = [date.format('${FULL} z')];
				for (const zone of ['UTC+3', 'Europe/Berlin', 'Foo/Bar', 'UTC-3']) {
					process.env.TZ = zone;
					out.push(date.format('${FULL} z') + ' ' + kk_date.getTimezone());
				}
				return out;`,
			),
		).toEqual([
			isWindows ? '2026-07-01 09:45 +00:00 UTC' : '2026-07-01 12:45 +03:00 GMT+3',
			isWindows ? '2026-07-01 09:45 +00:00 UTC UTC' : '2026-07-01 06:45 -03:00 GMT-3 -03:00',
			'2026-07-01 11:45 +02:00 GMT+2 Europe/Berlin',
			'2026-07-01 09:45 +00:00 UTC UTC',
			isWindows ? '2026-07-01 09:45 +00:00 UTC UTC' : '2026-07-01 12:45 +03:00 GMT+3 +03:00',
		]);
	});
});

// Chrome since version 138: a Date that was read after the first change of the timezone of the computer counts as read after the second one, too,
// and one read after the third as read after the sixth. A laptop that is taken abroad and back showed the time of the country it came from.
describe('in Chrome, also the way back is noticed', () => {
	// (among them: UTC, one with a fixed offset, and two whose local mean time was the same: Belgrade and Kaliningrad)
	const WAY = [
		'America/New_York',
		'Europe/Istanbul',
		'Asia/Tokyo',
		'Europe/Istanbul',
		'Asia/Dubai',
		'UTC',
		'America/New_York',
		'Etc/GMT-3',
		'Europe/Istanbul',
		'Europe/Belgrade',
		'Europe/Kaliningrad',
		'America/Bogota',
		'America/New_York',
		'UTC',
		'Africa/Abidjan',
		'UTC',
	];
	const ELECTRON = "Object.defineProperty(process, 'versions', { value: { ...process.versions, electron: '40.0.0' } });";
	const chrome = (before, engine = ELECTRON) => `
		${engine}
		let changes = ${before};
		const kept = new WeakMap();
		const GETTERS = ['getFullYear', 'getMonth', 'getDate', 'getDay', 'getHours', 'getMinutes', 'getSeconds'].map((name) => [name, Date.prototype[name]]);
		for (const [name] of GETTERS) {
			Date.prototype[name] = function () {
				if (!kept.has(this) || changes !== 2 * kept.get(this).change) {
					kept.set(this, { change: changes, fields: Object.fromEntries(GETTERS.map(([getter, original]) => [getter, original.call(this)])) });
				}
				return kept.get(this).fields[name];
			};
		}
		for (const name of Object.getOwnPropertyNames(Date.prototype).filter((method) => method.startsWith('set'))) {
			const original = Date.prototype[name];
			Date.prototype[name] = function (...args) { kept.delete(this); return original.apply(this, args); };
		}
		const travel = (zone) => { process.env.TZ = zone; changes++; };`;
	const WINTER = Date.UTC(2024, 0, 15, 3, 7);

	// The changes the engine has seen before the page was loaded, and how many there are between two calls of kk-date
	test.each([
		[0, 1],
		[1, 1],
		[2, 1],
		[3, 1],
		[0, 2],
		[1, 2],
		[2, 2],
		[1, 3],
		[2, 3],
		[3, 3],
	])('%i changes before the page was loaded, then %i at a time', (before, step) => expectTheWay(step, chrome(before)));

	// NW.js has the pointers of Chrome, a processor of 32 bits has none that could be longer
	test.each([
		['NW.js', "Object.defineProperty(process, 'versions', { value: { ...process.versions, nw: '0.123.0' } });"],
		['Node.js for ia32', "Object.defineProperty(process, 'arch', { value: 'ia32' });"],
		['Node.js for arm', "Object.defineProperty(process, 'arch', { value: 'arm' });"],
		[
			'a Node.js that was built with short pointers',
			"Object.defineProperty(process, 'config', { value: { variables: { v8_enable_pointer_compression: 1 } } });",
		],
	])('the same in %s', (_name, engine) => expectTheWay(1, chrome(0, engine)));

	function expectTheWay(step, setup) {
		const stops = WAY.filter((_, index) => index % step === step - 1);
		const body = `
			const old = [${AT}, ${WINTER}].map((ms) => new kk_date(ms));
			const look = () => [kk_date.getTimezone(), ...old.map((date) => date.format('${FULL}')), old[0].toLocaleString('sv'), new kk_date(${AT}).format('${FULL}'),
				new kk_date('${TEXT}').toISOString(), new kk_date(${AT}).startOf('days').toISOString(), old[1].get('hours')];
			const seen = [look()];
			${JSON.stringify(WAY)}.forEach((zone, index) => { travel(zone); if (index % ${step} === ${step - 1}) { look(); seen.push(look()); } });
			return seen;`;
		const expected = ['Europe/Istanbul', ...stops].map((zone) => {
			const [first, second] = [AT, WINTER].map((ms) => moment.tz(ms, zone));
			const shown = [first.format(FULL), second.format(FULL), first.format('YYYY-MM-DD HH:mm:ss'), first.format(FULL)];
			return [zone, ...shown, iso(moment.tz(TEXT, zone)), iso(first.clone().startOf('day')), second.hour()];
		});
		expect(runInZone('Europe/Istanbul', body, undefined, setup)).toEqual(expected);
	}
});

// (the first call after the change has to be the one that reads the text: getTimezone() would notice the change for it)
test('a text that names the timezone the system had before is read with the clock of that timezone', () => {
	const read = (timezone, text) =>
		runInZone(
			'Europe/Istanbul',
			`process.env.TZ = 'UTC'; kk_date.setTimezone('${timezone}');
			try { return new kk_date('${text}').toISOString(); } catch (error) { return error.message; }`,
		);
	expect(read('Europe/London', '2024-01-15 10:30 (Europe/Istanbul)')).toBe('Invalid Date');
	expect(read('Asia/Riyadh', '2024-08-23 10:30 (Europe/Istanbul)')).toBe('2024-08-23T07:30:00.000Z'); // (both are UTC+3)
	expect(read('Asia/Riyadh', 'Europe/Istanbul 2024-08-23 10:30')).toBe('2024-08-23T07:30:00.000Z');
	expect(read('Europe/London', '2024-08-23 10:30 (UTC)')).toBe('2024-08-23T10:30:00.000Z');
	// (it was at +02:00 in the winter of 2014)
	expect(read('Europe/London', '2014-01-15T10:30[Europe/Istanbul]')).toBe('2014-01-15T08:30:00.000Z');
	expect(read('Europe/London', '2014-01-15T10:30+02:00[Europe/Istanbul]')).toBe('2014-01-15T08:30:00.000Z');
	expect(read('Europe/London', '2014-01-15T10:30+03:00[Europe/Istanbul]')).toBe('Invalid Date');
});

describe('a simulated engine', () => {
	// Everything above runs in processes of its own. Here Intl and Date answer for another timezone in this one.
	const { DateTimeFormat } = Intl;
	const device = { zone: undefined, now: AT };

	beforeEach(() => {
		const create = (args) => {
			const formatter = new DateTimeFormat(...args);
			if (args[1]?.timeZone === undefined) {
				const options = formatter.resolvedOptions();
				formatter.resolvedOptions = () => ({ ...options, timeZone: device.zone });
			}
			return formatter;
		};
		Intl.DateTimeFormat = new Proxy(DateTimeFormat, { construct: (_, args) => create(args), apply: (_, _self, args) => create(args) });
		device.now = AT;
		jest.spyOn(Date, 'now').mockImplementation(() => device.now);
	});

	afterEach(() => {
		Intl.DateTimeFormat = DateTimeFormat;
		delete globalThis.HermesInternal;
		delete globalThis.InternalError;
		jest.restoreAllMocks();
	});

	function load(zone) {
		device.zone = zone;
		let library;
		jest.isolateModules(() => {
			library = { kk_date: require('../index'), constants: require('../constants'), system: require('../src/timezone/system').system };
		});
		return library;
	}

	test.each([
		['HermesInternal', null],
		['InternalError', 'Pacific/Kiritimati'],
	])('with %s, Intl tells the new timezone', (engine, dateTimezone) => {
		globalThis[engine] = {};
		const { kk_date, constants } = load('Pacific/Kiritimati');
		const kept = new kk_date(AT);
		const read = () => [kept.format(FULL), kk_date.getTimezone(), kk_date.getUserTimezone(), constants.systemTimezone, constants.dateTimezone];
		// (Date is in the timezone of this process all the time, as in Firefox before the change is noticed: what is calculated now
		// must not be kept. It is 23:30 there, and a later day in Kiritimati, 14 hours ahead of UTC.)
		device.now = new Date(2026, 6, 1, 23, 30).getTime();
		new kk_date('14:30');
		expect(read().slice(1)).toEqual(['Pacific/Kiritimati', 'Pacific/Kiritimati', 'Pacific/Kiritimati', dateTimezone]);
		kk_date.setUserTimezone('Pacific/Kiritimati');
		device.zone = 'Asia/Kolkata';
		device.now += 10000;
		// (noticed in the middle of a parse that needs the wall clock of the text)
		expect(new kk_date(TEXT, { disambiguation: 'later' }).toISOString()).toBe(iso(moment.tz(TEXT, 'Asia/Kolkata')));
		expect(read()).toEqual([moment.tz(AT, 'Asia/Kolkata').format(FULL), 'Asia/Kolkata', 'Pacific/Kiritimati', 'Asia/Kolkata', null]);
		expect(new kk_date(TEXT).toISOString()).toBe(iso(moment.tz(TEXT, 'Asia/Kolkata')));
		kk_date.setTimezone('Pacific/Kiritimati');
		device.zone = 'America/New_York';
		device.now += 10000;
		expect(new kk_date('14:30').toISOString()).toBe(iso(moment.tz(device.now, 'Pacific/Kiritimati').startOf('day').hour(14).minute(30)));
		expect(read()).toEqual([moment.tz(AT, 'Pacific/Kiritimati').format(FULL), 'Pacific/Kiritimati', 'Pacific/Kiritimati', 'America/New_York', null]);
	});

	const mock = (name, method) => jest.spyOn(Date.prototype, name).mockImplementation(method);

	// The local time of Date with one offset for all dates, or one for each object
	function simulateOffset(offset) {
		const offsetOf = typeof offset === 'function' ? offset : () => offset;
		const local = (date) => new Date(date.getTime() + offsetOf(date));
		for (const field of ['FullYear', 'Month', 'Date', 'Hours', 'Minutes', 'Seconds']) {
			mock(`get${field}`, function () {
				return local(this)[`getUTC${field}`]();
			});
		}
		for (const field of ['FullYear', 'Hours']) {
			mock(`set${field}`, function (...values) {
				return this.setTime(local(this)[`setUTC${field}`](...values) - offsetOf(this));
			});
		}
		mock('getTimezoneOffset', function () {
			return -offsetOf(this) / 60000;
		});
	}

	// (with real timezones, in processes of their own: see "in Chrome, also the way back is noticed")
	describe('in Chrome, a Date that was read keeps its fields until it is set again', () => {
		const { versions } = process;
		const HOUR = 3600000;
		let offsetOf; // of the computer now

		beforeEach(() => {
			Object.defineProperty(process, 'versions', { value: { ...versions, electron: '40.0.0' }, configurable: true });
			const { setTime } = Date.prototype;
			const read = new WeakMap();
			mock('setTime', function (ms) {
				read.delete(this);
				return setTime.call(this, ms);
			});
			simulateOffset((date) => {
				read.set(date, read.get(date) ?? offsetOf(date));
				return read.get(date);
			});
			offsetOf = () => 3 * HOUR;
		});
		afterEach(() => Object.defineProperty(process, 'versions', { value: versions, configurable: true }));

		test('the other timezone is noticed', () => {
			const { kk_date } = load('Etc/GMT-3');
			const kept = new kk_date(AT);
			const hourOfDate = () => kept.getDate().getHours();
			expect(hourOfDate()).toBe(moment.utc(AT).utcOffset(180).hour());
			expect([kept.format(FULL), kk_date.getTimezone()]).toEqual([moment.utc(AT).utcOffset(180).format(FULL), 'Etc/GMT-3']);
			offsetOf = () => -5 * HOUR;
			device.zone = 'Etc/GMT+5';
			expect(hourOfDate()).toBe(moment.utc(AT).utcOffset(180).hour()); // (the Date itself still has the old hour)
			expect([kept.format(FULL), kk_date.getTimezone()]).toEqual([moment.utc(AT).utcOffset(-300).format(FULL), 'Etc/GMT+5']);
		});

		// What tells two timezones apart: their clocks on 23 July 1811, or those of the kept Dates that are looked at besides
		const before1900 = (offset) => (date) => (date.getTime() < Date.UTC(1900, 0, 1) ? offset : 3 * HOUR);
		test.each([
			['nothing', () => 3 * HOUR, 0],
			['an hour', () => 4 * HOUR, 1],
			['a minute', () => 3 * HOUR + 60000, 1],
			['an hour in 1811 only', before1900(2 * HOUR), 1],
			['a minute in 1811 only', before1900(3 * HOUR + 60000), 1],
			['a second in 1811 only', before1900(3 * HOUR + 1000), 1],
			['a second less in 1811 only', before1900(3 * HOUR - 1000), 1],
			['a day', () => -21 * HOUR, 1],
		])('a difference of %s', (_, next, changes) => {
			const { kk_date, system } = load('Etc/GMT-3');
			const look = () => [1, 2, 3].map(() => new kk_date(AT).format(FULL));
			look();
			expect(system.changes).toBe(0);
			offsetOf = next;
			look();
			expect(system.changes).toBe(changes); // (once, however often it is asked)
		});
	});

	// Node.js 22.0 without the files of the timezones, and a copy of Europe/Istanbul as /etc/localtime: Intl calls the timezone "EET", and has the clock
	// of the computer for this name, but only in the language of the process
	test('the name Intl has for the timezone is that of another one in all other languages', () => {
		const { locale } = new DateTimeFormat().resolvedOptions();
		const Simulated = Intl.DateTimeFormat;
		const create = ([language, options]) => {
			const isOfProcess = options?.timeZone === 'EET' && (language === undefined || language === locale);
			return new Simulated(language, isOfProcess ? { ...options, timeZone: 'Etc/GMT-3' } : options);
		};
		Intl.DateTimeFormat = new Proxy(Simulated, { construct: (_, args) => create(args), apply: (_, _self, args) => create(args) });
		Intl.DateTimeFormat.supportedLocalesOf = DateTimeFormat.supportedLocalesOf;
		simulateOffset(3 * 3600000);
		const { kk_date } = load('EET');
		expect(kk_date.getTimezone()).toBe('+03:00');
		const date = new kk_date(Date.UTC(2026, 0, 15, 10));
		expect([date.format('HH:mm'), date.toLocaleTimeString('de'), date.toLocaleTimeString(locale, { hour: '2-digit', hourCycle: 'h23' })]).toEqual([
			'13:00',
			'13:00:00',
			new DateTimeFormat(locale, { hour: '2-digit', hourCycle: 'h23', timeZone: 'Etc/GMT-3' }).format(Date.UTC(2026, 0, 15, 10)),
		]);
	});

	// The clock of a timezone, by moment
	const clockOf = (zone) => (date) => moment.tz.zone(zone).utcOffset(date.getTime()) * -60000;
	const IN_WINTER = Date.UTC(2026, 0, 15, 12);

	test.each([
		// a name Intl accepts, but not the clock Date has: that name stays, unless it is UTC
		['Europe/Istanbul', 'Europe/London', 'Europe/Istanbul'],
		['UTC', 'Europe/London', undefined],
		[undefined, 'Europe/London', undefined],
		['America/New_York', 'America/New_York', 'America/New_York'],
		['-05:00', 'America/New_York', undefined], // (an offset is no name of a timezone with daylight saving time)
		['-03:00', 'Etc/GMT+3', '-03:00'],
		['+03:00', 'Etc/GMT+3', '-03:00'], // (as Intl says for "GMT+3")
		['+00:00', 'UTC', '+00:00'], // (as Intl says for "GMT")
		['+00:00', 'Europe/London', undefined],
	])('Intl says %j, and Date has the clock of %s: getTimezone() is %j', (name, clock, expected) => {
		for (const now of [IN_WINTER, AT]) {
			device.now = now;
			simulateOffset(clockOf(clock));
			const { kk_date } = load(name);
			expect([now, kk_date.getTimezone()]).toEqual([now, expected]);
			for (const ms of [IN_WINTER, AT]) {
				expect(new kk_date(ms).format(FULL)).toBe(moment.tz(ms, clock).format(FULL));
			}
		}
	});

	// Nobody lived at Troll in 1811, and its data begins with the clock of UTC: only the later Dates tell them apart
	test('from a timezone that was on UTC in 1811 to UTC, and back', () => {
		const { system } = load('Antarctica/Troll');
		expect(moment.tz.zone('Antarctica/Troll').utcOffset(Date.UTC(1811, 6, 23)) === 0).toBe(true);
		const { kk_date, system: own } = (() => {
			simulateOffset(clockOf('Antarctica/Troll'));
			return load('Antarctica/Troll');
		})();
		expect(system).not.toBe(own);
		const show = () => [new kk_date(AT).format(FULL), kk_date.getTimezone(), own.changes];
		expect(show()).toEqual([moment.tz(AT, 'Antarctica/Troll').format(FULL), 'Antarctica/Troll', 0]);
		simulateOffset(0);
		device.zone = 'UTC';
		expect(show()).toEqual([moment.utc(AT).format(FULL), 'UTC', 1]);
		simulateOffset(clockOf('Antarctica/Troll'));
		device.zone = 'Antarctica/Troll';
		expect(show()).toEqual([moment.tz(AT, 'Antarctica/Troll').format(FULL), 'Antarctica/Troll', 2]);
	});

	test('a page whose process cannot be read is one without', () => {
		const own = globalThis.process;
		globalThis.process = {
			env: {},
			get versions() {
				throw new Error('no access');
			},
		};
		try {
			simulateOffset(clockOf('America/New_York'));
			const { kk_date } = load('America/New_York');
			expect([new kk_date(AT).format(FULL), kk_date.getTimezone()]).toEqual([moment.tz(AT, 'America/New_York').format(FULL), 'America/New_York']);
		} finally {
			globalThis.process = own;
		}
	});

	test('a day apart: from twelve hours ahead of UTC to twelve hours behind', () => {
		// Every date has the same hour in both
		simulateOffset(12 * 3600000);
		const { kk_date } = load('Etc/GMT-12');
		const kept = new kk_date(AT);
		expect([kept.format(FULL), kk_date.getTimezone()]).toEqual([moment.utc(AT).utcOffset(720).format(FULL), 'Etc/GMT-12']);
		simulateOffset(-12 * 3600000);
		device.zone = 'Etc/GMT+12';
		expect([kept.format(FULL), kk_date.getTimezone()]).toEqual([moment.utc(AT).utcOffset(-720).format(FULL), 'Etc/GMT+12']);
	});

	test.each([
		[undefined, 5.75, '+05:45'],
		[undefined, -9.5, '-09:30'],
		[undefined, 0, 'UTC'],
		['Etc/Unknown', 3, '+03:00'],
		['+03:00', -3, '-03:00'],
		['+03:00', 3, '+03:00'],
	])('Intl calls the timezone %j, Date is %s hours ahead of UTC', (name, hours, expected) => {
		simulateOffset(hours * 3600000);
		const { kk_date } = load(name);
		expect(kk_date.getTimezone()).toBe(expected);
		expect(kk_date.checkTimezone(expected)).toBe(true);
		expect(new kk_date(AT).format(FULL)).toBe(
			moment
				.utc(AT)
				.utcOffset(hours * 60)
				.format(FULL),
		);
	});
});

// The offset of Liberia was -00:44:30 until 7 January 1972, the last one with seconds. Date#getTimezoneOffset() has none.
test('the seconds of an old offset, in the timezone of the system', () => {
	const days = ['1960-06-01T12:00:00Z', '1971-06-01T12:00:00Z', '1972-01-06T12:00:00Z', '1972-06-01T12:00:00Z'];
	const body = `return ${JSON.stringify(days)}.map((day) => [new kk_date(day).format('YYYY-MM-DD HH:mm:ss'), new kk_date(day).startOf('days').toISOString()]);`;
	const expected = [
		['1960-06-01 11:15:30', '1960-06-01T00:44:30.000Z'],
		['1971-06-01 11:15:30', '1971-06-01T00:44:30.000Z'],
		['1972-01-06 11:15:30', '1972-01-06T00:44:30.000Z'],
		['1972-06-01 12:00:00', '1972-06-01T00:00:00.000Z'],
	];
	expect(runInZone('Africa/Monrovia', body)).toEqual(expected);
});

test('the timezone of the option is noticed to be that of the system no more', () => {
	const instant = iso(moment.tz(TEXT, 'Europe/Istanbul'));
	const result = runInZone(
		'Europe/Istanbul',
		`const read = (options) => new kk_date('${TEXT}', { timezone: 'Europe/Istanbul', ...options }).toISOString();
		const time = () => new kk_date('10:30', { timezone: 'Europe/Istanbul' }).format('HH:mm Z');
		kk_date.setTimezone('Asia/Tokyo'); // (so that the global timezone does not notice it first)
		const out = [read()];
		process.env.TZ = 'America/New_York';
		out.push(read(), read({ disambiguation: 'later' }));
		process.env.TZ = 'UTC';
		out.push(time());
		process.env.TZ = 'Asia/Kolkata';
		out.push(time());
		return out;`,
	);
	expect(result).toEqual([instant, instant, instant, '10:30 +03:00', '10:30 +03:00']);
});

// Chrome since version 138: a Date that was read after the first change of the timezone of the computer still has the fields of that timezone
// after the second one. The dates of a page that was open on a journey were a day short after add(1, 'days')
test('in Chrome, dates that were read abroad are calculated right after the way back', () => {
	const CHROME = `
		Object.defineProperty(process, 'versions', { value: { ...process.versions, electron: '40.0.0' } });
		let changes = 0;
		const kept = new WeakMap();
		const GETTERS = ['getFullYear', 'getMonth', 'getDate', 'getDay', 'getHours', 'getMinutes', 'getSeconds'].map((name) => [name, Date.prototype[name]]);
		for (const [name] of GETTERS) {
			Date.prototype[name] = function () {
				if (!kept.has(this) || changes !== 2 * kept.get(this).change) {
					kept.set(this, { change: changes, fields: Object.fromEntries(GETTERS.map(([getter, original]) => [getter, original.call(this)])) });
				}
				return kept.get(this).fields[name];
			};
		}
		for (const name of Object.getOwnPropertyNames(Date.prototype).filter((method) => method.startsWith('set'))) {
			const original = Date.prototype[name];
			Date.prototype[name] = function (...args) { kept.delete(this); return original.apply(this, args); };
		}
		const travel = (zone) => { process.env.TZ = zone; changes++; new kk_date(0).format('HH'); };`;
	const HOME = 'Europe/Istanbul'; // (without a change of the clocks in 2024)
	const days = Array.from({ length: 366 }, (_, day) => moment.tz([2024, 0, 1, 2], HOME).add(day, 'days').valueOf());
	const [stale, ...results] = runInZone(
		HOME,
		`const make = () => ${JSON.stringify(days)}.map((ms) => new kk_date(ms));
		const lists = [make(), make(), make()];
		travel('America/New_York');
		lists.flat().forEach((date) => date.getDate().getDate());
		travel('${HOME}');
		return [
			lists[0].filter((date) => date.getDate().getHours() !== 2).length,
			lists[0].map((date) => date.add(1, 'days').getTime()),
			lists[1].map((date) => date.add(1, 'months').getTime()),
			lists[2].map((date) => date.set('hours', 5).getTime()),
		];`,
		undefined,
		CHROME,
	);
	expect(stale).toBe(366); // (Date really is wrong)
	const expected = [(date) => date.add(1, 'days'), (date) => date.add(1, 'months'), (date) => date.set('hour', 5)];
	expect(results).toEqual(expected.map((change) => days.map((ms) => change(moment.tz(ms, HOME)).valueOf())));
});
