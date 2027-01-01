const { describe, test, expect } = require('@jest/globals');
const { loadWith } = require('./helpers/fresh-copies');
const { TEXTS, LANGUAGES_OF_TEXTS, TEMPLATES, TIMEZONES, LANGUAGES, randomOf } = require('./helpers/mixed-questions');
const { runInZone } = require('./helpers/run-in-zone');
const { implementations } = require('./helpers/temporal');

// One setting can be given in several ways: globally, as an option of the constructor, for an instance, by TZ. Whichever is used, the answer is the same.
// (What it is, is tested elsewhere; these are relations between two answers, which the documents promise.)
const [[, Temporal]] = implementations;
const NOW = Date.UTC(2024, 7, 23, 9);

const COMMON = `
	const [TEXTS, TEMPLATES, TIMEZONES, LANGUAGES] = ${JSON.stringify([TEXTS, TEMPLATES, TIMEZONES, LANGUAGES])};
	${randomOf}
	${loadWith(...LANGUAGES_OF_TEXTS)}
	const kk = load();
	const attempt = (call) => { try { return call(); } catch (error) { return 'Error: ' + error.message; } };
	const shown = (date) => [date.getTime(), date.detected_format, date.format('YYYY-MM-DD HH:mm Z')].join();`;

describe('an option, the global setting, and both', () => {
	// (the texts as they are, and with an hour that a clock change repeats or skips)
	const ways = (seed, rounds) =>
		runInZone(
			'Asia/Tokyo',
			`${COMMON}
			const { below, pick } = randomOf(${seed});
			const DEFAULTS = { timezone: 'Asia/Tokyo', locale: 'en', weekStartDay: 0, strict: false, disambiguation: 'compatible' };
			const FORMATS = [...Array(9), 'YYYY-MM-DD HH:mm', 'DD.MM.YYYY', 'DD MMMM YYYY', 'MM', 'HH:mm', 'dddd'];
			const DATES = ['2024-03-10', '2024-11-03', '2024-03-31', '2024-10-27', '2024-04-07', '2024-09-08'];
			const wrong = [];
			const counts = {};
			const compare = (title, about, answers) => {
				counts[title] = (counts[title] ?? 0) + 1;
				if (new Set(answers).size !== 1) { wrong.push([title, ...about, ...answers].join(' | ')); }
			};
			let valid = 0;
			for (let i = 0; i < ${rounds}; i++) {
				const text = below(4) === 0 ? pick(DATES) + ' 0' + below(4) + ':30' : pick(TEXTS) + pick(['', '', ' 02:30']);
				const [timezone, locale, weekStartDay, disambiguation] = [pick(TIMEZONES), pick(LANGUAGES), below(7), pick(['compatible', 'earlier', 'later', 'reject'])];
				const format = pick(FORMATS);
				const about = [text, format, timezone, locale];
				// the constructor, with the format or without it
				const read = (options) => attempt(() => shown(format === undefined ? (options === undefined ? new kk(text) : new kk(text, options))
					: options === undefined ? new kk(text, format) : new kk(text, format, options)));
				const globally = (settings, call) => { kk.config({ ...DEFAULTS, locale, ...settings }); return call(); };

				const plain = globally({ timezone }, () => read());
				valid += plain.startsWith('Error') ? 0 : 1;
				compare('timezone', about, [plain, globally({}, () => read({ timezone })), globally({ timezone }, () => read({ timezone })),
					globally({ timezone: 'America/New_York' }, () => read({ timezone, strict: false })),
					globally({}, () => { kk.setTimezone(timezone); return read({}); })]);

				const strict = globally({ timezone, strict: true }, () => read());
				compare('strict', about, [strict, globally({ timezone }, () => read(true)), globally({ timezone }, () => read({ strict: true })), globally({}, () => read({ timezone, strict: true }))]);
				compare('not strict', about, [plain, globally({ timezone, strict: true }, () => read({ strict: false })), globally({ timezone, strict: true }, () => read(false))]);
				// it only refuses
				if (!strict.startsWith('Error')) { compare('strict and not strict', about, [plain, strict]); }

				const chosen = globally({ timezone, disambiguation }, () => read());
				compare('disambiguation', [...about, disambiguation], [chosen, globally({ timezone }, () => read({ disambiguation })), globally({}, () => read({ timezone, disambiguation })),
					globally({ timezone, disambiguation: 'later' }, () => read({ disambiguation }))]);
				if (disambiguation === 'compatible') { compare('compatible is the default', about, [plain, chosen]); }
				const [earlier, later, reject] = ['earlier', 'later', 'reject'].map((value) => globally({ timezone }, () => read({ disambiguation: value })));
				if (earlier === later) { compare('nothing to choose', about, [plain, earlier, reject]); }

				// what a date displays (for a language the engine does not have, it is the global one)
				const [ms, template] = [Date.UTC(1950 + below(120), below(12), 1 + below(28), below(24), below(60)), pick(TEMPLATES)];
				const show = (date) => attempt(() => [date.format(template), date.format('dddd w e'), date.toLocaleString(), date.clone().startOf('weeks').getTime()].join());
				compare('display', [ms, template, timezone, locale, weekStartDay], [
					globally({}, () => show(new kk(ms).config({ timezone, locale, weekStartDay }))),
					globally({}, () => show(new kk(ms).config({ weekStartDay }).tz(timezone).config({ locale }))),
					globally({}, () => show(new kk(ms, { timezone }).config({ locale }).config({ weekStartDay }).clone())),
					globally({}, () => show(new kk.immutable(ms).tz(timezone).config({ locale, weekStartDay }))),
					globally({ timezone, locale, weekStartDay }, () => show(new kk(ms))),
					globally({ timezone, locale, weekStartDay }, () => show(new kk(ms).config({ timezone: null, locale: undefined, weekStartDay: null }))),
					globally({ timezone: 'America/Santiago', locale: locale === 'xx' ? 'en' : 'ja', weekStartDay: 3 }, () => show(new kk(ms).config({ timezone, locale, weekStartDay }))),
				]);
			}
			return { wrong: wrong.slice(0, 10), counts, valid };`,
			NOW,
		);

	test('for random texts, formats and settings', () => {
		const ROUNDS = 600;
		const { wrong, counts, valid } = ways(20261231, ROUNDS);
		expect(wrong).toEqual([]);
		expect(valid).toBeGreaterThan(ROUNDS / 3);
		expect(valid).toBeLessThan(ROUNDS);
		expect(counts).toMatchObject({ timezone: ROUNDS, strict: ROUNDS, 'not strict': ROUNDS, disambiguation: ROUNDS, display: ROUNDS });
		for (const title of ['strict and not strict', 'compatible is the default', 'nothing to choose']) {
			expect([title, counts[title] > ROUNDS / 10]).toEqual([title, true]);
		}
	});
});

// In the system timezone, Date does what Intl does in all others: two ways through the code
describe('TZ, the global timezone and the option', () => {
	const DAYS = ['2024-03-10', '2024-11-03', '2024-03-31', '2024-10-27', '2024-09-08', '2024-04-07', '1975-06-15', '2019-01-01'];
	const WALLS = DAYS.flatMap((day) => ['00:00', '00:30', '01:30', '02:30', '12:00'].map((time) => `${day} ${time}`));
	const answers = `
		const { below, pick } = randomOf(4711);
		const texts = [...TEXTS, ...TEXTS.map((text) => text + ' 00:30'), ...${JSON.stringify(WALLS)}];
		const read = texts.map((text) => attempt(() => shown(make(text))));
		const UNITS = ['years', 'quarters', 'months', 'weeks', 'days', 'hours', 'minutes'];
		const calculated = Array.from({ length: 700 }, () => {
			const [ms, unit, amount] = [Date.UTC(1930 + below(140), below(12), 1 + below(28), below(24), below(60), below(60)), pick(UNITS), below(80) - 40];
			const [change, other] = [pick(['add', 'startOf', 'endOf', 'set']), Date.UTC(1930 + below(140), below(12), 1 + below(28), below(24))];
			return [ms, change, unit, amount, attempt(() => {
				const date = make(new Date(ms));
				if (change === 'add') { date.add(amount, unit); } else if (change === 'set') { date.set(pick(['hours', 'days', 'months']), below(12)); } else { date[change](unit); }
				return [shown(date), date.format('dddd w DDD'), date.diff(other, 'months', true), date.diff(other, 'days'), date.isDST(), JSON.stringify(date.getTimezoneInfo()),
					date.toLocaleString('de'), date.get('hours')].join();
			})].join(' ');
		});
		return [...read, ...calculated];`;

	test.each(['Europe/Berlin', 'America/Santiago', 'Australia/Lord_Howe'])('%s', (zone) => {
		const byProcess = runInZone(zone, `${COMMON} const make = (input) => new kk(input); ${answers}`, NOW);
		const globally = runInZone('UTC', `${COMMON} kk.config({ timezone: '${zone}' }); const make = (input) => new kk(input); ${answers}`, NOW);
		const byOption = runInZone('America/New_York', `${COMMON} const make = (input) => new kk(input, { timezone: '${zone}' }); ${answers}`, NOW);
		expect(byProcess).toHaveLength(2 * TEXTS.length + WALLS.length + 700);
		const different = byProcess.flatMap((answer, i) =>
			answer === globally[i] && answer === byOption[i] ? [] : [[answer, globally[i], byOption[i]]],
		);
		expect(different.slice(0, 5)).toEqual([]);
		// (the clock is that of Temporal)
		const instants = byProcess.slice(2 * TEXTS.length, 2 * TEXTS.length + WALLS.length).map((answer) => Number(answer.split(',')[0]));
		expect(instants).toEqual(WALLS.map((text) => Temporal.PlainDateTime.from(text).toZonedDateTime(zone).epochMilliseconds));
	});
});
