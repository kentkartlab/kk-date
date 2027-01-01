const { describe, test, expect } = require('@jest/globals');
const { loadWith } = require('./helpers/fresh-copies');
const { TEXTS, LANGUAGES_OF_TEXTS, TEMPLATES, TIMEZONES, LANGUAGES, randomOf } = require('./helpers/mixed-questions');
const { runInZone } = require('./helpers/run-in-zone');

// The size of a cache changes no answer. In a copy whose caches have room for one to three entries, nearly every call throws something away, also in the
// middle of what it does and what another cache still needs. It answers like the original. (In a real process that happens after days.)

// Every limit: the file, and what is replaced in it, which has to be there once: a limit that is another one now is noticed
const LIMITS = {
	languages: ['src/core/bounded-set.js', 'const INTL_CACHE_LIMIT = 500;', (n) => `const INTL_CACHE_LIMIT = ${n};`],
	timezones: ['src/core/bounded-set.js', 'const TIMEZONE_CACHE_LIMIT = 700;', (n) => `const TIMEZONE_CACHE_LIMIT = ${n};`],
	settings: ['src/core/instance.js', 'const MAX_SETTINGS = 1024;', (n) => `const MAX_SETTINGS = ${n === 1 ? 1 : 2};`], // (a power of two)
	signatures: ['src/format/formatter.js', 'const MAX_SIGNATURES = 1024;', (n) => `const MAX_SIGNATURES = ${n};`],
	texts: ['src/format/result-cache.js', 'const SLOT_BITS = 13;', () => 'const SLOT_BITS = 1;'],
	templates: ['src/format/compile.js', 'compiled_templates.size > 1000', (n) => `compiled_templates.size > ${n}`],
	validators: ['src/validate/dynamic.js', 'validators.size > 1000', (n) => `validators.size > ${n}`],
	offsets: ['src/timezone/offset.js', 'const ZONE_OFFSET_ENTRY_LIMIT = 120000;', (n) => `const ZONE_OFFSET_ENTRY_LIMIT = ${2 * n};`],
	'timezones with offsets': ['src/timezone/offset.js', 'timezone_cache.size > 10000', (n) => `timezone_cache.size > ${n}`],
	'refused texts': ['src/parse/word-order.js', 'const MAX_REFUSED = 32;', (n) => `const MAX_REFUSED = ${n};`],
	'parsed texts': ['nope-redis.js', 'const MAX_CACHE_SIZE = 10000;', (n) => `const MAX_CACHE_SIZE = ${n + 1};`],
};

const changesOf = (names, n) =>
	names.map((name) => {
		const [file, before, after] = LIMITS[name];
		return [file, before, after(n)];
	});

/**
 * Asks the original and changed copies the same random questions.
 *
 * @param {Object<string, Array<[string, string, string]>>} variants - for each copy: file, what is replaced, by what
 * @param {number} seed
 * @param {number} questions
 * @returns {{wrong: string[], invalid: number, replaced: Object<string, number>}} invalid: how many answers were an error
 */
const compare = (variants, seed, questions) =>
	runInZone(
		'Europe/Istanbul',
		`${loadWith(...LANGUAGES_OF_TEXTS)}
		const original = load();
		const replaced = {};
		const { readFileSync } = require('node:fs');
		const small = Object.entries(${JSON.stringify(variants)}).map(([title, changes]) => {
			replaced[title] = 0;
			compiled.clear();
			require('node:fs').readFileSync = (file, ...rest) => {
				let code = readFileSync(file, ...rest);
				for (const [name, before, after] of changes) {
					if (typeof code === 'string' && String(file).split(require('node:path').sep).join('/').endsWith('/' + name)) {
						replaced[title] += code.split(before).length - 1;
						code = code.replace(before, after);
					}
				}
				return code;
			};
			return [title, load()];
		});
		require('node:fs').readFileSync = readFileSync;
		const all = [original, ...small.map(([, kk]) => kk)];
		const [TEXTS, TEMPLATES, TIMEZONES, LANGUAGES] = ${JSON.stringify([TEXTS, TEMPLATES, TIMEZONES, LANGUAGES])};
		${randomOf}
		const { below, pick } = randomOf(${seed});
		const some = (list) => (below(2) === 0 ? pick(list) : undefined);
		// (often one of a few, which other settings have shown before)
		const anyInstant = () => Date.UTC(1890 + below(200), below(12), 1 + below(28), below(24), below(60), below(60), below(1000));
		const INSTANTS = [anyInstant(), anyInstant()];
		const instant = () => (below(3) === 0 ? anyInstant() : pick(INSTANTS));
		const UNITS = ['years', 'quarters', 'months', 'weeks', 'days', 'hours'];
		const optionsOf = () => ({ timezone: some(TIMEZONES), strict: below(3) === 0, disambiguation: pick(['compatible', 'earlier', 'later']) });
		const read = (date) => [date.getTime(), date.detected_format, date.format('YYYY-MM-DD HH:mm Z')].join();
		const QUESTIONS = [
			() => { const [text, options] = [pick(TEXTS), optionsOf()]; return [text, (kk) => read(new kk(text, options))]; },
			() => { const text = pick(TEXTS); return [text, (kk) => read(new kk(text)) + read(new kk(text))]; },
			() => { const [text, template] = [pick(TEXTS), pick(['DD.MM.YYYY', 'YYYY-MM-DD HH:mm', 'DD MMMM YYYY', 'MM', 'dddd', 'DD MMM YYYY HH:mm', 'HH:mm'])]; return [text + ' ' + template, (kk) => read(new kk(text, template))]; },
			() => {
				const [ms, template, timezone, locale, weekStartDay] = [instant(), pick(below(2) === 0 ? TEMPLATES : TEMPLATES.slice(0, 2)), some(TIMEZONES), some(LANGUAGES), some([0, 1, 6])];
				return [[ms, template, timezone, locale, weekStartDay].join(), (kk) => {
					const date = new kk(ms).config({ timezone, locale, weekStartDay });
					const text = String(date.format(template));
					return [text, date.format(template), kk.isValid(text, template, true), kk.isValid(text, template)].join();
				}];
			},
			() => { const [ms, locale, options] = [instant(), pick(LANGUAGES), pick([undefined, { dateStyle: 'full' }, { timeStyle: 'full' }, { month: 'long' }])]; const timezone = pick(TIMEZONES);
				return [[ms, locale, timezone].join(), (kk) => new kk(ms).config({ timezone, locale }).toLocaleString(options)]; },
			() => { const [days, locale] = [below(900) - 450, pick(LANGUAGES)]; return [days + locale, (kk) => new kk(Date.now() + days * 86400000).config({ locale }).fromNow()]; },
			() => { const [ms, timezone] = [instant(), pick(TIMEZONES)]; return [ms + timezone, (kk) => JSON.stringify([kk.getTimezoneInfo(timezone, new Date(ms)), kk.convertToTimezone(new Date(ms), timezone, 'Asia/Tokyo')])]; },
			() => {
				const [ms, timezone, steps] = [instant(), some(TIMEZONES), Array.from({ length: 3 }, () => [pick(['add', 'startOf', 'endOf']), pick(UNITS), below(60) - 30])];
				return [JSON.stringify([ms, timezone, steps]), (kk) => {
					const date = new kk(ms).config({ timezone });
					const other = new kk(ms + 86400000 * 400);
					for (const [method, unit, amount] of steps) { if (method === 'add') { date.add(amount, unit); } else { date[method](unit); } }
					return [read(date), date.diff(other, 'months', true), date.diff(other, 'days'), date.diff_range(date.clone().add(3, 'days'), 'days')].join();
				}];
			},
		];
		const ask = (kk, question) => { try { return question(kk); } catch (error) { return 'Error: ' + error.message; } };
		const wrong = [];
		let invalid = 0;
		for (const kk of all) { kk.caching({ status: true }); }
		for (let i = 0; i < ${questions}; i++) {
			if (i % 20 === 0) {
				const settings = { timezone: pick(TIMEZONES), locale: pick(LANGUAGES), weekStartDay: below(7) };
				for (const kk of all) { kk.config(settings); }
			}
			const [title, question] = pick(QUESTIONS)();
			const expected = ask(original, question);
			invalid += expected.startsWith('Error') ? 1 : 0;
			for (const [name, kk] of small) {
				const answer = ask(kk, question);
				if (answer !== expected) { wrong.push([name, title, answer, expected].join(' | ')); }
			}
		}
		return { wrong: wrong.slice(0, 10), invalid, replaced };`,
		Date.UTC(2024, 7, 23, 9),
	);

describe('a cache with hardly any room changes no answer', () => {
	const all = Object.keys(LIMITS);

	test('all of them with room for one, two or three', () => {
		const questions = 1000;
		const { wrong, invalid, replaced } = compare(Object.fromEntries([1, 2, 3].map((n) => [`room for ${n}`, changesOf(all, n)])), 20261231, questions);
		expect(wrong).toEqual([]);
		expect(replaced).toEqual({ 'room for 1': all.length, 'room for 2': all.length, 'room for 3': all.length });
		// (dates and texts that are none)
		expect(invalid).toBeGreaterThan(questions / 50);
		expect(invalid).toBeLessThan(questions / 2);
	});

	test('one of them alone', () => {
		const { wrong, replaced } = compare(Object.fromEntries(all.map((name) => [name, changesOf([name], 1)])), 7919, 250);
		expect(wrong).toEqual([]);
		expect(replaced).toEqual(Object.fromEntries(all.map((name) => [name, 1])));
	});
});
