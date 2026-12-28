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
