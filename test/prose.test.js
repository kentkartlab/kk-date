const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const fs = require('node:fs');
const path = require('node:path');
const kk_date = require('../index');
const { INVALID, OTHER, resultOf, shown, completed, readAs, compared } = require('./prose/values');

// The sentences of the documentation against the code. (The blocks of code are run by docs.test.js, and most tables by the tests named
// below.) An example is what stands between `ticks` and names a date or a value: '23.8 2024', 2024-W34, add(1, 'days'), see EXAMPLES.
//
// The tables in prose/ have a row for each part of a sentence with examples, and what it says about each of them:
//
//   ["`'10,20,30'` and `'1 3/16'` are invalid, `'23.8 2024'` is read.", INVALID, INVALID, '2024-08-23'],
//
// The value is what the SENTENCE says, not what kk-date gives. A sentence that is changed has to be changed there as well, and a new
// example needs a row.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const NOW = Date.UTC(2026, 7, 19, 10); // a Wednesday
const ROOT = path.join(__dirname, '..');

function reset(timezone) {
	kk_date.config({ timezone, locale: 'en', weekStartDay: 0, strict: false, disambiguation: 'compatible' });
	kk_date.setUserTimezone(timezone);
}

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
	reset('UTC');
});
afterEach(() => {
	jest.useRealTimers();
});
afterAll(() => reset(SYSTEM_TIMEZONE));

const TABLES = {
	'README.md': require('./prose/readme'),
	'CHANGELOG.md': require('./prose/changelog'),
	'docs/API-REFERENCE.md': require('./prose/api-reference'),
	...require('./prose/guides'),
};

// Tables whose rows are run elsewhere, by the start of their first line
const TESTED_TABLES = [
	'| Token | Meaning |', // docs.test.js, and the next two
	'| Kind | Formats |',
	'| Unit | Adding it |',
	'| Moment.js | kk-date |', // migration-guides.test.js
	'| Day.js | kk-date |',
	'| Luxon | kk-date |',
	'| Call |',
	'| Input |',
	'| Language | Template |',
	'| Token | Luxon |',
	'| You use |', // upgrading-to-6.test.js, and the next one
	'| Digits |',
	'| Code | What to do |', // types-of-the-documents.test.js
];

/** The sentences of a document: without code, benchmarks and the tables above, each run of white space as one space. */
function proseOf(file) {
	let text = fs.readFileSync(path.join(ROOT, file), 'utf8');
	if (file === 'CHANGELOG.md') {
		// (what older versions did is history: only the newest section is about the code that is here)
		text = text.split('\n## v')[1];
	}
	text = text.replace(/^[ \t]*```[\s\S]*?^[ \t]*```/gm, '').replace(/<!-- BENCH:[\s\S]*?<!-- \/BENCH:.*?-->/g, '');
	const lines = [];
	let isTested = false;
	for (const line of text.split('\n')) {
		isTested = line.startsWith('|') && (isTested || TESTED_TABLES.some((start) => line.startsWith(start)));
		lines.push(isTested ? '' : line.replace(/^> ?/, ''));
	}
	return lines.join('\n').replace(/\s+/g, ' ');
}

// What makes an example of a text between `ticks`: quotation marks, numbers with something around them, a call with a number, or a message
const EXAMPLES = [/['"]/, /^[^({=_]*\d[^({=_]*\d[^({=_]*$/, /^\d+\.? \p{L}{3}|\p{L}{3}\S* \d/u, /\w\([^)]*\d/, /^Invalid \w+ for \w+: \w/];

/** The examples in a part of the documentation, with their places. */
function examplesIn(prose) {
	// (as many ticks at the end as at the beginning, and others can be between them: "` ```javascript `")
	return [...prose.matchAll(/(?<!`)(`+)(?!`) ?(.+?) ?(?<!`)\1(?!`)/g)]
		.map((match) => ({ code: match[2], start: match.index, end: match.index + match[0].length }))
		.filter(({ code }) => EXAMPLES.some((pattern) => pattern.test(code)));
}

/** The text an example stands for: that of a literal, or the example itself where it is written without quotation marks. */
const literalOf = (code) => (/^(['"])(?:(?!\1).)*\1$/.test(code) ? code.slice(1, -1).replaceAll('\\0', '\0') : code);

/** What a call in a sentence gives: add() and the like are methods of a date. */
function resultOfCode(code) {
	const names = { kk_date, isValid: kk_date.isValid, duration: kk_date.duration, prepare: kk_date.prepare, config: kk_date.config };
	const date = new kk_date();
	for (const method of ['add', 'format', 'startOf', 'endOf']) {
		names[method] = (...args) => date[method](...args);
	}
	return new Function(...Object.keys(names), 'date', `return (${code})`)(...Object.values(names), date);
}

// Names and messages, wherever they stand
const isUnit = (unit) => resultOf(() => new kk_date(0).add(1, unit).getTime()) > 0;
const isTimezone = (timezone) => kk_date.checkTimezone(timezone);
const isLanguage = (locale) => Intl.DateTimeFormat.supportedLocalesOf(locale).length === 1;
const isChoice = (disambiguation) => new kk_date('2024-08-23', { disambiguation }).isValid();
const isMessageOf = (call) => (message) => resultOf(call).startsWith(message.split(' …')[0]);
const isFormatOf = (call) => (format) => call().detected_format === format;
const NAMES = {
	...Object.fromEntries(['milliseconds', 'days', 'weeks', 'quarters'].map((unit) => [unit, isUnit])),
	day: (unit) => resultOf(() => new kk_date(0).add(1, unit)).startsWith('Invalid unit for add: day. Must be one of: milliseconds, '),
	d: (unit) => resultOf(() => new kk_date(0).add(1, unit)).startsWith('Invalid unit for add: d. '),
	...Object.fromEntries(['UTC', 'Europe/Istanbul', 'America/New_York', '+03:00'].map((timezone) => [timezone, isTimezone])),
	...Object.fromEntries(['tr', 'pt-BR', 'en', 'ja'].map((locale) => [locale, isLanguage])),
	...Object.fromEntries(['compatible', 'earlier', 'later', 'reject'].map((choice) => [choice, isChoice])),
	X: (template) => new kk_date(5000).format(template) === 5000,
	x: (template) => new kk_date(5000).format(template) === 5000000,
	'YYYY-MM-DD': (template) => new kk_date('2024-08-23').format(template) === '2024-08-23',
	'Invalid Date': isMessageOf(() => new kk_date('foo')),
	'Invalid template !': isMessageOf(() => kk_date.isValid('2024', '---')),
	'template is not right': isMessageOf(() => new kk_date().format('---')),
	'Unsupported Format!': isMessageOf(() => new kk_date('2024-W34', 'YYYY-[W]WW')),
	'Invalid format ! … !': isMessageOf(() => new kk_date('2024-08-23', 'DD.MM.YYYY')),
	"Unknown option '…': did you mean '…'?": () =>
		resultOf(() => kk_date.config({ timeZone: 'UTC' })) === "Unknown option 'timeZone': did you mean 'timezone'?",
	"Option '…' belongs to …": () => resultOf(() => new kk_date('2024', { locale: 'de' })).startsWith("Option 'locale' belongs to "),
	"kk_date.setTimezone('UTC')": () => kk_date.setTimezone('UTC') !== false && kk_date.getTimezone() === 'UTC',
	ISO8601: isFormatOf(() => new kk_date('2024-08-23T10:30:00Z')),
	RFC2822: isFormatOf(() => new kk_date('Fri, 23 Aug 2024 10:30:00 GMT')),
	Xx: isFormatOf(() => new kk_date(1724407200)),
	now: isFormatOf(() => new kk_date()),
	kkDate: isFormatOf(() => new kk_date(new kk_date())),
};

/** What is wrong with an example: null when it is what the sentence says. */
function problemOf(code, value, start = '') {
	if (value === OTHER) {
		return null;
	}
	if (Array.isArray(value)) {
		return value.map((one) => problemOf(code, one, start)).find((problem) => problem !== null) ?? null;
	}
	if (typeof value === 'object') {
		if (value.start !== undefined) {
			return problemOf(code, value.value, value.start);
		}
		kk_date.config(value.settings);
		const problem = problemOf(code, value.value, start);
		reset('UTC');
		return problem === null ? null : `${JSON.stringify(value.settings)} ${problem}`;
	}
	const text = start + literalOf(code);
	let answer;
	if (typeof value === 'function') {
		answer = resultOf(() => value(text));
	} else if (text === code && /[\w)]\(/.test(code)) {
		const result = resultOf(() => resultOfCode(code));
		answer = result instanceof kk_date ? compared(shown(result), value) : result === value || JSON.stringify(result);
	} else {
		answer = compared(readAs(text), value);
	}
	reset('UTC');
	return answer === true ? null : `${text}: ${answer}, not ${typeof value === 'function' ? 'as it says' : completed(value)}`;
}

describe.each(Object.entries(TABLES))('%s', (file, rows) => {
	const prose = proseOf(file);

	test('every example is what its sentence says', () => {
		const problems = [];
		let count = 0;
		for (const [sentence, ...values] of rows) {
			const examples = examplesIn(sentence);
			if (!prose.includes(sentence)) {
				problems.push(`no sentence of the document: ${sentence}`);
			}
			if (examples.length !== values.length) {
				problems.push(`${values.length} values for ${examples.length} examples: ${sentence}`);
			}
			examples.forEach(({ code }, i) => {
				count++;
				const problem = problemOf(code, values[i]);
				if (problem !== null) {
					problems.push(problem);
				}
			});
		}
		expect(problems).toEqual([]);
		expect(count).toBeGreaterThanOrEqual(rows.length);
	});

	test('no example is missing in the table', () => {
		const known = rows.flatMap(([sentence]) => {
			const places = [];
			for (let i = prose.indexOf(sentence); i !== -1; i = prose.indexOf(sentence, i + 1)) {
				places.push([i, i + sentence.length]);
			}
			return places;
		});
		const missing = examplesIn(prose)
			.filter(({ code }) => !Object.hasOwn(NAMES, literalOf(code)))
			.filter(({ start, end }) => !known.some(([from, to]) => from <= start && end <= to))
			.map(({ start, end }) => prose.slice(Math.max(0, start - 60), end + 40));
		expect(missing).toEqual([]);
	});
});

// (in the comments of index.d.ts, examples stand between apostrophes only; types-of-calls.test.js runs those behind @example)
test('the examples in the comments of the types', () => {
	const comments = fs.readFileSync(path.join(ROOT, 'index.d.ts'), 'utf8').replace(/\s+\* /g, ' ');
	const SENTENCES = [
		["Numeric texts are day first ('4.1.2024', '04-01-24'), with slashes month first ('1/4/2024')", '2024-01-04', '2024-01-04', '2024-01-04'],
		["a text that names no date ('5', 'Foo 2024', '2026-02-30') is invalid", INVALID, INVALID, INVALID],
	];
	const wrong = SENTENCES.flatMap(([sentence, ...values]) => {
		const texts = [...sentence.matchAll(/'([^']+)'/g)].map(([, text]) => text);
		return comments.includes(sentence) ? texts.filter((text, i) => readAs(text) !== completed(values[i])) : [sentence];
	});
	expect(wrong).toEqual([]);
	expect(SENTENCES.flat()).toHaveLength(8);
});

test('names and messages exist, wherever they are named', () => {
	const wrong = Object.entries(NAMES).filter(([name, check]) => {
		const answer = resultOf(() => check(name));
		reset('UTC');
		return answer !== true;
	});
	expect(wrong.map(([name]) => name)).toEqual([]);
});

test('every document has a table, unless it has no example', () => {
	const files = ['README.md', 'CHANGELOG.md', ...fs.readdirSync(path.join(ROOT, 'docs')).map((name) => `docs/${name}`)];
	expect(files.filter((file) => TABLES[file] === undefined && examplesIn(proseOf(file)).length > 0)).toEqual([]);
	expect(Object.keys(TABLES).filter((file) => !files.includes(file))).toEqual([]);
	expect(INVALID).toBe('Invalid Date');
});
