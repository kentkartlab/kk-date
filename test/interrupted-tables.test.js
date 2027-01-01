const { describe, test, expect } = require('@jest/globals');
const { spawnSync } = require('node:child_process');

// The names of the languages are collected from thousands of answers of Intl. One that fails (Intl replaced by a test,
// a stack that is full) must not leave a table behind that lacks names, nor none at all: the next call starts again.
//
// Every use of Intl fails once, each in a kk-date that was loaded anew, with three languages so that this takes a few
// seconds: German and Turkish of the common ones, Irish of the others.
const EVERY_POSITION = `
	// (the files are only compiled once: loading takes a millisecond instead of ten)
	const { dirname } = require('node:path');
	const compiled = new Map();
	require('node:module')._extensions['.js'] = (module, file) => {
		if (!compiled.has(file)) {
			const code = require('node:fs').readFileSync(file, 'utf8');
			compiled.set(file, require('node:vm').compileFunction(code, ['exports', 'require', 'module', '__filename', '__dirname'], { filename: file }));
		}
		compiled.get(file)(module.exports, (id) => module.require(id), module, file, dirname(file));
	};
	const { DateTimeFormat, RelativeTimeFormat, Locale } = Intl;
	const format = Object.getOwnPropertyDescriptor(DateTimeFormat.prototype, 'format');
	const { formatToParts } = DateTimeFormat.prototype;
	let uses = 0;
	let failing = -1;
	const use = () => { if (uses++ === failing) { throw new RangeError('Internal error. Icu error.'); } };
	// (two formatters with the same options answer the same, and to make them is most of the time this takes)
	const made = new Map();
	const counted = (Original) => {
		// (one function, not a new one each time somebody looks: kk-date would take that for another Intl, forget everything, and hide what is wrong)
		const supportedLocalesOf = (...args) => { use(); return Original.supportedLocalesOf(...args); };
		return new Proxy(Original, {
			construct: (_, [locale, options]) => {
				use();
				const key = [Original.name, locale, JSON.stringify(options)].join(' ');
				if (!made.has(key)) { made.set(key, new Original(locale, options)); }
				return made.get(key);
			},
			get: (_, name) => name === 'supportedLocalesOf' ? supportedLocalesOf : Original[name],
		});
	};
	const start = () => {
		Intl.DateTimeFormat = counted(DateTimeFormat);
		Intl.RelativeTimeFormat = counted(RelativeTimeFormat);
		Intl.Locale = counted(Locale);
		Object.defineProperty(DateTimeFormat.prototype, 'format', { configurable: true, get() { use(); return format.get.call(this); } });
		DateTimeFormat.prototype.formatToParts = function (date) { use(); return formatToParts.call(this, date); };
		uses = 0;
	};
	const stop = () => {
		Object.assign(Intl, { DateTimeFormat, RelativeTimeFormat, Locale });
		Object.defineProperty(DateTimeFormat.prototype, 'format', format);
		DateTimeFormat.prototype.formatToParts = formatToParts;
	};
	const load = () => {
		for (const file of Object.keys(require.cache)) {
			delete require.cache[file];
		}
		const constants = require(CONSTANTS);
		for (const language of Object.keys(constants.iso6391_languages)) {
			if (!['de', 'tr'].includes(language)) {
				delete constants.iso6391_languages[language];
			}
		}
		constants.other_languages.splice(0, Infinity, 'ga');
		const setTimeout = globalThis.setTimeout;
		globalThis.setTimeout = undefined; // (nothing in the background)
		const kk_date = require(INDEX);
		globalThis.setTimeout = setTimeout;
		return kk_date;
	};
	const attempt = (call) => { try { return call(); } catch (error) { return error.name + ': ' + error.message; } };
	const day = (kk_date, text) => attempt(() => new kk_date(text).format('YYYY-MM-DD'));
	const calls = {
		'an unknown word': (kk_date) => day(kk_date, '15 Fooak 2024'),
		'isValid() with a name of two words': (kk_date) => attempt(() => kk_date.isValid('05 Meán Fómhair 2024', 'DD MMMM YYYY')),
		'prepare()': (kk_date) => attempt(() => kk_date.prepare()),
	};
	// names of each language, one with a time, and what is no name
	const TEXTS = ['1 März 2024', '15 Ağustos 2024 10:30', '15 Bealtaine 2024', '15 Fooak 2024', '15 Ocak 2024 Pazartesi', '15 Ocak 2024 Foo', '15 январь 2024'];
	const valid = (kk_date, text, template) => attempt(() => kk_date.isValid(text, template, true));
	const all = (kk_date) => JSON.stringify([
		call(kk_date),
		...TEXTS.map((text) => day(kk_date, text)),
		valid(kk_date, '05 Meán Fómhair 2024', 'DD MMMM YYYY'),
		valid(kk_date, '05 Meán Fómhir 2024', 'DD MMMM YYYY'),
		valid(kk_date, 'Montag 15 Januar 2024', 'dddd DD MMMM YYYY'),
	]);
	const call = calls[CALL];
	const expected = all(load());
	const counter = load();
	start();
	const right = call(counter);
	stop();
	const total = uses;
	const failed = [];
	const wrong = [];
	for (let position = 0; position < total; position++) {
		const kk_date = load();
		failing = position;
		start();
		if (call(kk_date) !== right) { failed.push(position); }
		failing = -1;
		// (Intl stays as it is: what another one has said would be forgotten when it is taken away)
		const after = all(kk_date);
		stop();
		if (after !== expected) { wrong.push([position, after]); }
	}
	process.stdout.write(JSON.stringify({ expected: JSON.parse(expected), right, total, failed: failed.length, wrong: wrong.length, first: wrong.slice(0, 1) }));
	process.exit();`;

const everyPosition = (call) => {
	const values = {
		CALL: call,
		INDEX: require.resolve('../index'),
		CONSTANTS: require.resolve('../constants'),
		PREPARE: require.resolve('../src/prepare'),
	};
	const script = Object.entries(values)
		.map(([name, value]) => `const ${name} = ${JSON.stringify(value)};`)
		.join('\n');
	// (UTC: offsets of timezones are not what is tested)
	const { status, stdout, stderr } = spawnSync(process.execPath, ['-e', `${script}${EVERY_POSITION}`], {
		encoding: 'utf8',
		timeout: 600000, // (for one that never ends: these four seconds are two minutes on a busy computer)
		env: { ...process.env, TZ: 'UTC' },
	});
	expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
	return JSON.parse(stdout);
};

describe('one failing answer of Intl, at every position, does not last', () => {
	// call, its result, at least how many uses of Intl it has, and how many of them end the call when they fail
	test.each([
		['an unknown word', 'Error: Invalid Date', 200, 200],
		['isValid() with a name of two words', true, 200, 200],
		['prepare()', true, 300, 200],
	])('%s', (call, right, uses, ending) => {
		const result = everyPosition(call);
		expect(result.expected).toEqual([
			right,
			'2024-03-01',
			'2024-08-15',
			'2024-05-15',
			'Error: Invalid Date',
			'2024-01-15',
			'Error: Invalid Date',
			'Error: Invalid Date', // (Russian is not among the three)
			true,
			false,
			true,
		]);
		expect(result.right).toBe(right);
		expect(result.total).toBeGreaterThan(uses);
		expect(result.failed).toBeGreaterThanOrEqual(ending);
		expect({ wrong: result.wrong, first: result.first }).toEqual({ wrong: 0, first: [] });
	});
});

test('the names found in one text are not taken for those of another when Intl fails in between', () => {
	let names;
	let kk_date;
	jest.isolateModules(() => {
		kk_date = require('../index');
		names = require('../src/locale/names');
	});
	expect(names.irregularNamesIn('05 tháng 1 2024', false)).toContain('tháng 1');
	kk_date.config({ locale: 'pt-BR' });
	expect(new kk_date('2024-01-15').format('MMMM')).toBe('janeiro'); // (this name is known, those a text is read with are not: Intl is asked)
	const broken = jest.spyOn(Intl, 'DateTimeFormat').mockImplementation(() => {
		throw new RangeError('Internal error. Icu error.');
	});
	try {
		expect(() => names.irregularNamesIn('segunda-feira', false)).toThrow('Icu error');
	} finally {
		broken.mockRestore();
	}
	expect(names.irregularNamesIn('segunda-feira', false)).toEqual(['segunda-feira']);
});
