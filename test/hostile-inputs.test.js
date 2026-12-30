const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { compiled_templates } = require('../constants');
const { countIntlCalls } = require('./helpers/count-intl-calls');

// Texts and templates of somebody who wants to keep a server busy or to fill its memory. What they cost is counted (calls of
// Intl, regular expressions, entries), as a time would depend on the machine.
const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
beforeEach(() => kk_date.config({ timezone: 'UTC', locale: 'en' }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' }));

const errorOf = (run) => {
	try {
		return run();
	} catch ({ name, message }) {
		return `${name}: ${message}`;
	}
};

describe('texts that are longer than any date', () => {
	// (with characters above U+00FF, a regular expression of V8 has no room for some million of them on its stack)
	test.each([
		['letters', `${'ğ'.repeat(5000000)} 5 2024`],
		['words', `${'ğü '.repeat(2000000)}5 May 2024`],
		['a comment', `5 May 2024 ${'(ğ)'.repeat(2000000)}`],
	])('%s: "Invalid Date", and no error of the engine', (_name, text) => {
		expect(errorOf(() => new kk_date(text))).toBe('Error: Invalid Date');
		expect(errorOf(() => new kk_date(text, { strict: true }))).toBe('Error: Invalid Date');
		expect(errorOf(() => new kk_date(text, 'DD MMMM YYYY'))).toBe('Error: Invalid format ! DD MMMM YYYY !');
		for (const template of ['DD MMMM YYYY', 'dddd', 'MMMM YYYY', 'YYYY-MM-DD', 'MMMM D, YYYY']) {
			expect(errorOf(() => kk_date.isValid(text, template))).toBe(false);
			expect(errorOf(() => kk_date.isValid(text, template, true))).toBe(false);
		}
	});

	test('up to 100,000 characters they are read, white space around them does not count', () => {
		const words = 'word '.repeat(30000);
		expect(new kk_date(`${words.slice(-99980)}23.08.2024`).format('YYYY-MM-DD')).toBe('2024-08-23');
		expect(errorOf(() => new kk_date(`${words}23.08.2024`))).toBe('Error: Invalid Date');
		expect(new kk_date(`${' '.repeat(80000)}23.08.2024${'\n'.repeat(80000)}`).format('YYYY-MM-DD')).toBe('2024-08-23');
	});
});

// A pattern that looks for its end from every place of a text takes 100 times as long for 10 times the length: 26 seconds for 100,000 digits,
// where 20 milliseconds are usual. (Time of the processor, and a limit far from both, so that a busy computer does not matter)
describe('the time grows with the length of a text, not with its square', () => {
	const LENGTH = 30000;
	const LIMIT_MS = 1000;
	const PARTS = [
		'1|a|ğ| |(|"|\'|-|+1|?|Z|\0|\u00a0|\u200e|\u200e1|１|１：|٣|年月|２０２４年|1 年 |오후 |1 |1:|1.|1/|1-|1,|1a|a1|x:|:1|:10|1 : |1 - |5% |()|(a |1st ',
		'10:30 |10:30 Uhr |5 at |at |pm |mar |mar 1 |GMT |foo, |2024 |2024-08-23 |2024-08-23T|Europe/|Europe/Berlin |GMT0 |EST5EDT |[Etc/GMT+5] ',
	].flatMap((parts) => parts.split('|'));
	const FRAMES = [
		['', ''],
		['', 'x'],
		['x', '1'],
		['', '10:30'],
		['"', '"'],
		['[', ']'],
		['10:30 (', ' time)'],
		['10NOV05:', ''],
		['20240823T', ''],
		['2024-08-23 10:30:15.', ' UTC'],
		['20240823103000.', ''],
		['', ' 10:30 Uhr'],
		['PM ', ' 2:30 23 August 2024'],
		['PM 2:30 23 August 2024 (', ')'],
		['', ' am 2:30 23 August 2024'],
		['5 jan 2024 (', ') mar'], // (a Tuesday or a month)
		// (a comment becomes as many spaces)
		['5 (', '); 5 2024'],
		['1724407200 (', '); 05 06'],
		['5 May (', ') 2024'],
		['5 May 24 (', ') 10:30'],
		['Fri (', ') 5 May 2024 10:30'],
	];
	const cpuTime = (run) => {
		const start = process.cpuUsage();
		const result = errorOf(run);
		const { user, system } = process.cpuUsage(start);
		// ("RangeError: Maximum call stack size exceeded" can come quickly)
		expect(typeof result === 'string' ? result : 'a result').toMatch(/^(?:a result|Error: Invalid Date)$/);
		return (user + system) / 1000;
	};

	test.each(FRAMES)('between %j and %j', (before, behind) => {
		errorOf(() => new kk_date('1 x')); // (the names of all languages, once)
		const slow = [];
		for (const part of PARTS) {
			const text = before + part.repeat(Math.ceil(LENGTH / part.length)) + behind;
			for (const read of [
				() => new kk_date(text),
				() => new kk_date(text, { strict: true }),
				() => kk_date.isValid(text, 'dddd D MMMM YYYY', true),
			]) {
				// (three are enough to know, as each of them can take minutes)
				const time = slow.length < 3 ? cpuTime(read) : 0;
				if (time > LIMIT_MS) {
					slow.push([part, Math.round(time)]);
				}
			}
		}
		expect(slow).toEqual([]);
	});

	test('nor does that of a template', () => {
		kk_date.isValid('Mo', 'dd'); // (the names of all languages, once)
		for (const token of ['dd ', 'dddd ', 'MMMM ', 'D ', 'zzz ', '[a]', 'YYYY-MM-DD ', 'a', '[']) {
			const template = `YYYY ${token.repeat(100000 / token.length)}`;
			expect([token, cpuTime(() => kk_date.isValid('2024 5', template)) < LIMIT_MS]).toEqual([token, true]);
			expect([token, cpuTime(() => kk_date.isValid('2024 5', template, true)) < LIMIT_MS]).toEqual([token, true]);
		}
	});

	test('many tokens side by side ask a pattern once for every part of the text', () => {
		const names = 'MMMM'.repeat(40);
		const text = `${'a'.repeat(127)}1${'a'.repeat(127)}`;
		const patterns = jest.spyOn(RegExp.prototype, 'test');
		const isValid = kk_date.isValid(text, `${names}D${names}D${names}`); // (two numbers, and the text has one)
		const count = patterns.mock.calls.length;
		patterns.mockRestore();
		expect(isValid).toBe(false);
		expect(count).toBeGreaterThan(1000); // (the counter works)
		expect(count).toBeLessThan(2 * 2 * 256 ** 2);
		expect(kk_date.isValid('AugustFridayAugust', 'MMMMddddMMMM')).toBe(true);
	});
});

describe('what is kept has a size', () => {
	test('a long template and a long text are calculated again', () => {
		const date = new kk_date('2024-08-23T10:30:00Z').tz('Europe/Berlin');
		// (zzz asks Intl for the name of the timezone, each time it is calculated)
		const askedTwice = (template) => {
			date.format(template);
			const intl = countIntlCalls();
			const text = date.format(template);
			const count = intl.count();
			intl.restore();
			return [text.length, compiled_templates.has(template), count];
		};
		expect(askedTwice(`[${'a'.repeat(200)}] zzz`)).toEqual([201 + 'Central European Summer Time'.length, true, 0]);
		expect(askedTwice(`[${'a'.repeat(300)}] zzz`)).toEqual([301 + 'Central European Summer Time'.length, false, 1]);
		// a short template can give a long text, too
		expect(askedTwice(`${'zzz '.repeat(20)}`)).toEqual([20 * ('Central European Summer Time'.length + 1), true, 20]);
	});
});

describe('remarks that look like the id of a timezone', () => {
	const word = (i) => [...i.toString(26).padStart(4, '0')].map((digit) => String.fromCharCode(97 + Number.parseInt(digit, 26))).join('');
	const asked = (texts) => {
		const Original = Intl.DateTimeFormat;
		let count = 0;
		Intl.DateTimeFormat = new Proxy(Original, {
			construct(target, args) {
				count++;
				return new target(...args);
			},
		});
		try {
			return [texts.map((text) => errorOf(() => new kk_date(text).toISOString())), count];
		} finally {
			Intl.DateTimeFormat = Original;
		}
	};

	test('Intl is not asked for thousands of them in one text', () => {
		new kk_date('2024-08-23 10:30 (Europe/London)', { timezone: 'Europe/London' });
		const remarks = Array.from({ length: 5000 }, (_, i) => `(Europe/${word(i)})`);
		expect(new Set(remarks).size).toBe(5000);
		const [results, count] = asked([`2024-08-23 10:30 ${remarks.join(' ')}`]);
		expect(results).toEqual(['Error: Invalid Date']);
		expect(count).toBeLessThan(10);
		// (as many as a date can have, and one more)
		const [[some, more], few] = asked([8, 9].map((length) => `2024-08-23 10:30 ${remarks.slice(0, length).join(' ')}`));
		expect([some, more]).toEqual(['2024-08-23T10:30:00.000Z', 'Error: Invalid Date']);
		expect(few).toBeGreaterThanOrEqual(8); // (the counter works)
	});

	test('nor again for the same one in every line of a list', () => {
		const lines = Array.from({ length: 100 }, (_, i) => `2024-08-23 ${10 + (i % 10)}:${10 + (i % 50)} (America/Nowhere at all)`);
		const [results, count] = asked(lines);
		expect(results[7]).toBe('2024-08-23T17:17:00.000Z');
		expect(count).toBeLessThan(5);
	});
});

describe('texts full of names', () => {
	const NAMES = ['tháng 1', 'thứ hai', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'thứ ba', 'thứ tư', 'tháng 12'];

	test('no regular expressions are made for them', () => {
		const Original = RegExp;
		let made = 0;
		const read = (text) => {
			made = 0;
			globalThis.RegExp = new Proxy(Original, {
				construct(target, args) {
					made++;
					return new target(...args);
				},
			});
			try {
				return [errorOf(() => new kk_date(text)), kk_date.isValid(text, 'dddd D MMMM YYYY')];
			} finally {
				globalThis.RegExp = Original;
			}
		};
		// (the templates and tables first)
		read('1 tháng 1 2024');
		read(`${NAMES.slice(0, 3).join(' ')} 5 2024`);
		expect(read(`1 ${NAMES.join(' ')} 11 tháng 11 2024`)).toEqual(['Error: Invalid Date', false]);
		expect(made).toBe(0);
	});

	test('the words of a language are only asked for when the text can be one of its dates', () => {
		kk_date.prepare();
		// names of months in many languages, short enough to be looked at (128 characters): no date has more than 24 words
		const names = 'jan feb mar abr mei jun jul ago sep okt nov dez ene fev mrt apr maj cze lip sie wrz lis gru sty kvi';
		const asked = (text) => {
			expect(text.length).toBeLessThan(128);
			const intl = countIntlCalls();
			try {
				expect(errorOf(() => new kk_date(text))).toBe('Error: Invalid Date');
				return intl.count();
			} finally {
				intl.restore();
			}
		};
		expect(names.split(' ')).toHaveLength(25);
		expect(asked(`5 ${names} 10:30`)).toBe(0);
		expect(asked(`5 ${names.slice(0, -4)} 10:30`)).toBeGreaterThan(100); // (the counter works)
	});
});
