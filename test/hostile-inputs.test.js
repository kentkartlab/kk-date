const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { compiled_templates, format_types } = require('../constants');
const { countIntlCalls } = require('./helpers/count-intl-calls');
const { growthOf } = require('./helpers/growth');
const { runInZone } = require('./helpers/run-in-zone');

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
// where 20 milliseconds are usual. What takes longer than any of them does today is compared with four texts of a quarter of its length: they
// take as long, or a quarter of the time if it grows with the square (test/helpers/growth.js). So a fast computer hides nothing. And no text
// may take longer than a second, or than the work of a second where the computer is slow: 1,090 ms were measured on one that needed 19 times the usual time.
describe('the time grows with the length of a text, not with its square', () => {
	const LENGTH = 60000;
	const USUAL_MS = 200;
	const LIMIT_MS = 1000;
	const PARTS = [
		'1|a|ğ| |(|"|\'|-|+1|?|Z|\0|\u00a0|\u200e|\u200e1|１|１：|٣|年月|２０２４年|1 年 |오후 |1 |1:|1.|1/|1-|1,|1a|a1|x:|:1|:10|1 : |1 - |5% |()|(a |(a) |1st ',
		'10:30 |10:30 Uhr |5 at |at |pm |mar |mar 1 |GMT |foo, |2024 |2024-08-23 |2024-08-23T|Europe/|Europe/Berlin |GMT0 |EST5EDT |[Etc/GMT+5] |a:|۲ش |mon, ',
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
		['10:30, ', ' 23 Aug 2024'], // (is the time that of a date with a name?)
		['', ' 1200-08-23'], // (a year for which the words in front of the date can be another era)
	];

	/**
	 * @param {(length: number) => () => *} runFor - what is measured, for a text of about this length
	 * @param {number} length
	 * @returns {{ growth: number, whole: number }|null} what growthOf() has measured, when that is too much; else null
	 */
	const tooSlow = (runFor, length) => {
		if (cpuTime(runFor(length)) <= USUAL_MS) {
			return null;
		}
		// (another text than the one above; what takes minutes is measured once)
		const measured = growthOf((n) => cpuTime(runFor(n)), length - 100, { step: 12, isEnough: (ms) => ms >= 100 * USUAL_MS });
		// (Windows counts in steps of 16 ms: what is short when it is measured again has nothing to be compared with)
		const isTooMuch = measured.whole > LIMIT_MS && measured.whole > TIMES_THE_WORK * bestTimeOfWork();
		return isTooMuch || (measured.whole > USUAL_MS && measured.growth > 2) ? measured : null;
	};
	// Something that takes 33 ms where a second is the limit, and no text longer than twice as much
	const TIMES_THE_WORK = 30;
	const WORK = '10:30 a1 '.repeat(20000);
	const work = () => {
		let count = 0;
		for (let i = 0; i < 10; i++) {
			count += WORK.replace(/(\d+):(\d+)/g, (_, hour, minute) => hour + minute).split(' ').length;
		}
		return count;
	};
	const bestTimeOfWork = () => Math.min(...[1, 2, 3].map(() => cpuTime(work)));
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
			for (const read of [
				(text) => new kk_date(text),
				(text) => new kk_date(text, { strict: true }),
				(text) => kk_date.isValid(text, 'dddd D MMMM YYYY', true),
			]) {
				const runFor = (length) => {
					const text = before + part.repeat(Math.ceil(length / part.length)) + behind;
					return () => read(text);
				};
				// (three are enough to know, as each of them can take minutes)
				const times = slow.length < 3 ? tooSlow(runFor, LENGTH) : null;
				if (times !== null) {
					slow.push([part, times]);
				}
			}
		}
		expect(slow).toEqual([]);
	});

	test('nor does that of a template', () => {
		kk_date.isValid('Mo', 'dd'); // (the names of all languages, once)
		for (const token of ['dd ', 'dddd ', 'MMMM ', 'D ', 'zzz ', '[a]', 'YYYY-MM-DD ', 'a', '[']) {
			for (const isStrict of [false, true]) {
				const runFor = (length) => {
					const template = `YYYY ${token.repeat(length / token.length)}`;
					return () => kk_date.isValid('2024 5', template, isStrict);
				};
				expect([token, isStrict, tooSlow(runFor, 100000)]).toEqual([token, isStrict, null]);
			}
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

	// (262 characters took 0.17 s: each of 32,640 parts of the text was looked through for a letter)
	test('no part of a text without a letter is taken for the name of a timezone', () => {
		const patterns = jest.spyOn(RegExp.prototype, 'test');
		const answers = [`${'+1'.repeat(127)}年`, `年${'+1'.repeat(127)}`, '+1'.repeat(128)].map((text) => [
			kk_date.isValid(text, 'zzzzzzz'),
			text.length,
		]);
		const count = patterns.mock.calls.length;
		patterns.mockRestore();
		expect(answers.map(([isValid]) => isValid)).toEqual([false, false, false]);
		expect(count).toBeGreaterThan(500); // (the counter works)
		expect(count).toBeLessThan(5000);
		expect(kk_date.isValid('+1年+1年+1', 'zzzzzzz')).toBe(true);
	});

	// (each token needs a pattern of its own, which takes 0.2 ms)
	test('no template with more tokens than any date has is matched part by part', () => {
		const Original = globalThis.RegExp;
		const madeFor = (tokens) => {
			const template = 'dddd'.repeat(tokens);
			kk_date.isValid('a', template);
			let made = 0;
			globalThis.RegExp = new Proxy(Original, {
				construct(target, args) {
					made += String(args[0]).includes('[^]') ? 1 : 0;
					return new target(...args);
				},
			});
			try {
				return [kk_date.isValid('a'.repeat(tokens + 10), template), made];
			} finally {
				globalThis.RegExp = Original;
			}
		};
		expect(madeFor(128)).toEqual([true, 129]); // (and one for the end)
		expect(madeFor(129)).toEqual([false, 0]);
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
			new kk_date('2024-08-23 10:30').format('HH:mm Z'); // (what the counter of the last test has said is forgotten first)
			count = 0;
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

// "tháng 1" and "segunda-feira" are looked for at every place of a text. A text of 1 MB kept the process busy for 2.8 seconds, 5 with
// strict. (Counted, as the time grows with the length only, and depends on the machine)
describe('the names of several words are only looked for in texts that can be a date', () => {
	const { startsWith } = String.prototype;
	afterEach(() => {
		String.prototype.startsWith = startsWith;
	});

	// how often a place of the text is compared with a name
	const comparisonsFor = (text, options) => {
		let count = 0;
		errorOf(() => new kk_date('05 foo bbb', options)); // (the names of all languages, once)
		String.prototype.startsWith = function (...args) {
			count++;
			return startsWith.apply(this, args);
		};
		errorOf(() => new kk_date(text, options));
		String.prototype.startsWith = startsWith;
		return count;
	};

	// ("th" starts dozens of these names in Vietnamese alone)
	test.each([
		['', (words) => `05 ${words} bbb`, undefined],
		['strict: ', (words) => `${words}, 23 January 2024`, { strict: true }],
	])('%s"th" from the beginning to the end', (_, textWith, options) => {
		const short = comparisonsFor(textWith('th'.repeat(100)), options);
		expect(short).toBeGreaterThan(1000); // (the counter works)
		expect(comparisonsFor(textWith('th'.repeat(5000)), options)).toBeLessThan(short);
	});
});

// The pattern of a long template takes 40 KB: a thousand of them, of somebody who can write templates, were 40 MB
test('isValid() keeps the pattern of a template of up to 128 characters, and of no longer one', () => {
	const Original = globalThis.RegExp;
	const madeFor = (template, text) => {
		let made = 0;
		globalThis.RegExp = new Proxy(Original, {
			construct(target, args) {
				made++;
				return new target(...args);
			},
		});
		try {
			expect(kk_date.isValid(text, template)).toBe(true);
		} finally {
			globalThis.RegExp = Original;
		}
		return made;
	};
	for (const [length, isKept] of [
		[128, true],
		[129, false],
		[250, false],
	]) {
		const word = 'a'.repeat(length - '[] YYYY'.length);
		const template = `[${word}] YYYY`;
		expect(template).toHaveLength(length);
		const first = madeFor(template, `${word} 2024`);
		expect(first).toBeGreaterThan(0); // (the counter works)
		expect([length, madeFor(template, `${word} 2025`)]).toEqual([length, isKept ? 0 : first]);
	}
});

// A text of 130 characters took up to 50 ms until it was refused, and a request with a hundred of them half a second
describe('a text with the name of a month that is no date is refused with little work', () => {
	const read = (text, library = kk_date) => errorOf(() => new library(text).getTime());
	// How often a regular expression is used (test(), match() and replace() call exec(), too)
	const patternsOf = (text, library = kk_date) => {
		const exec = jest.spyOn(RegExp.prototype, 'exec');
		try {
			expect(read(text, library)).toBe('Error: Invalid Date');
			return exec.mock.calls.length;
		} finally {
			exec.mockRestore();
		}
	};
	const newCopy = () => {
		let copy;
		jest.isolateModules(() => {
			copy = require('../index');
		});
		copy.config({ timezone: 'UTC' });
		copy.prepare();
		return copy;
	};

	test('the date is looked for once, and not again for every way to write a time behind it', () => {
		read('5 agosto agosto 2024 9:15'); // (the names and patterns, once)
		const without = patternsOf('23 agosto 2024 agosto');
		const withTime = patternsOf('23 agosto 2024 agosto 10:30');
		expect(without).toBeGreaterThan(200); // (the counter works)
		expect(withTime).toBeLessThan(3 * without);
	});

	// (up to a million for 119 characters: 0.3 s)
	test('the words in front of a time are not taken away one after the other', () => {
		for (const [front, word] of [
			['mar 5 mar PM', 'o 1:00 PM'],
			['5 mar', 'v 1:00'],
			['mar 5', '@ 1:00'],
			['5. mars', 'kl. 1:00'],
			['mar 5 mar PM', 'h 1:00'],
			// (and those behind it)
			['sa', '1:00h'],
			['5 mar', '1:00 Uhr'],
		]) {
			read(`${front} ${word} ${word}`); // (the names and patterns, once)
			const [few, many] = [3, 11].map((times) => patternsOf(`${front}${` ${word}`.repeat(times)}`.replace(/ PM$/, '')));
			expect([word, few > 100, many < 3 * few]).toEqual([word, true, true]);
			expect([word, many < 20000]).toEqual([word, true]);
		}
		// (with one of them, it is a date)
		for (const text of [
			'5 mar 2024 v 1:00',
			'5 mar 2024 1:00 Uhr',
			'5 mar 2024 um 1:00 Uhr',
			'5 mar 2024 v 4:00 +03:00',
			'5 mar 2024 v 4:00 GMT+3',
		]) {
			expect([text, errorOf(() => new kk_date(text).toISOString())]).toEqual([text, '2024-03-05T01:00:00.000Z']);
		}
	});

	// (a column of "10:30 - 12:30" behind its dates took 0.6 ms for each)
	test('a range of times behind a date is no date in any language', () => {
		read('Mar 7, 2024 10:30 - 12:30'); // (the names and patterns, once)
		for (const text of ['Mar 5, 2024 10:30 - 12:30', '5. März 2024 10:30 - 12:30', '5 Mart 2024 10:30 – 12:30', '5 mars 2024 10:30 -']) {
			expect([text, patternsOf(text) < 1500]).toEqual([text, true]);
		}
	});

	test('one that comes back is not looked at again', () => {
		const copy = newCopy(); // (the other tests have looked at parts of these texts already)
		for (const text of ['23 agosto agosto 2024 10:30', '15 mai 2024 mai 10:30', 'lunes 23 de agosto de 2024 de 10:30']) {
			read(text, copy); // (the names and patterns, once)
			const another = text.replace('2024', '2021');
			const [first, ...again] = [1, 2, 3].map(() => patternsOf(another, copy));
			expect(first).toBeGreaterThan(400); // (the counter works)
			expect([text, Math.min(...again) < first / 3]).toEqual([text, true]); // (what is kept has a limit, too)
		}
	});

	test('no language is asked for its words when there are more numbers than a date has', () => {
		for (const [unit, year] of [
			['월', '년'],
			['月', '年'],
		]) {
			const months = (count) => Array.from({ length: count }, (_, i) => `${i + 1}${unit}`).join(' ');
			const asked = (text) => {
				const copy = newCopy();
				const intl = countIntlCalls();
				try {
					expect(() => new copy(text)).toThrow('Invalid Date');
					return intl.count();
				} finally {
					intl.restore();
				}
			};
			expect(asked(`${months(7)} 2024${year}`)).toBe(0);
			expect(asked(`${months(2)} 2024${year}`)).toBeGreaterThan(50); // (the counter works)
		}
	});
});

// The names of the rarer languages are only looked for when those of the common ones did not match, and have a limit of their own
test('no regular expressions are made for a text full of names of a rare language', () => {
	// "1-Kysã" to "12-Kysã" are the months in Kaingang, "יום שני" is Monday in Hebrew
	const month = new Intl.DateTimeFormat('kgp', { month: 'long', timeZone: 'UTC' });
	const names = Array.from({ length: 12 }, (_, i) => month.format(Date.UTC(2024, i, 15)));
	names.push(new Intl.DateTimeFormat('he', { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2024, 0, 1)));
	expect([names[0], names[11], names[12]]).toEqual(['1-Kysã', '12-Kysã', 'יום שני']);
	const Original = RegExp;
	const patternsOf = (some) => {
		const text = `5 ${some.join(' ')} 2024`;
		expect(text.length).toBeLessThan(128); // (a longer one is not looked at)
		let made = 0;
		globalThis.RegExp = new Proxy(Original, {
			construct(target, args) {
				made++;
				return new target(...args);
			},
		});
		try {
			expect(kk_date.isValid(text, 'D MMMM YYYY')).toBe(false);
			expect(() => new kk_date(text)).toThrow(new Error('Invalid Date'));
			return made;
		} finally {
			globalThis.RegExp = Original;
		}
	};
	patternsOf(names.slice(0, 2)); // (the templates and tables first)
	expect(patternsOf(names.slice(0, 12))).toBeGreaterThan(0); // (twelve names, more than any date has: the counter works)
	expect(patternsOf(names)).toBe(0);
	expect(kk_date.isValid(`5 ${names[11]} 2024`, 'D MMMM YYYY')).toBe(true);
});

// "([1-9]|[12][0-9]|3[01])+" was the day of 'dddd, DD MMMM YYYY' and 'DD MMMM dddd, YYYY': "1111" is 1 1 1 1, 11 1 1, 1 11 1, and so on, and a
// pattern that does not match tries them all. In a process of its own, which is stopped after two minutes: with such a pattern it would take years on
// any machine
test('no predefined format tries every way to split a run of digits', () => {
	const formats = Object.keys(format_types);
	const digits = '1'.repeat(90);
	const texts = [`${digits} x`, `${digits} x y`, `Monday, ${digits} x`, `x ${digits} y`, `${digits}.${digits}`, `${digits}:${digits}`];
	const answers = runInZone(
		'UTC',
		`const texts = ${JSON.stringify(texts)};
		const read = (text) => { try { return new kk_date(text).toISOString(); } catch (error) { return error.message; } };
		return [texts.map(read), ${JSON.stringify(formats)}.map((format) => [false, true].map((strict) => texts.filter((text) => kk_date.isValid(text, format, strict))))];`,
	);
	expect(answers).toEqual([texts.map(() => 'Invalid Date'), formats.map(() => [[], []])]);
	expect(formats.length).toBeGreaterThan(50);
});

// Twelve names of a text in each of twelve tokens are a pattern of megabytes: 200 texts filled a container of 256 MB
test('isValid() keeps a pattern with the names of a text, unless it is a long one', () => {
	const twelve = ['az', 'pt', 'vi']
		.flatMap((locale) => {
			const formatter = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' });
			return Array.from({ length: 7 }, (_, i) => formatter.format(Date.UTC(2024, 0, 1 + i)));
		})
		.filter((name) => /[ -]/.test(name))
		.slice(0, 12);
	expect(twelve).toHaveLength(12);
	expect(twelve.map((name) => name.toLowerCase())).toEqual(expect.arrayContaining(['çərşənbə axşamı', 'segunda-feira', 'thứ hai']));
	const Original = globalThis.RegExp;
	const madeFor = (template, text) => {
		let made = 0;
		globalThis.RegExp = new Proxy(Original, {
			construct(target, args) {
				made++;
				return new target(...args);
			},
		});
		try {
			expect([template, kk_date.isValid(text, template)]).toEqual([template, true]);
		} finally {
			globalThis.RegExp = Original;
		}
		return made;
	};
	for (const [template, text, isKept] of [
		['[zz]dddd, D', `zz${twelve[0]}, 5`, true],
		[`[zy]${'dddd '.repeat(twelve.length)}`, `zy${twelve.join(' ')} `, false],
	]) {
		const first = madeFor(template, text);
		expect(first).toBeGreaterThan(0); // (the counter works)
		expect([template, madeFor(template, text) === 0]).toEqual([template, isKept]);
	}
});
