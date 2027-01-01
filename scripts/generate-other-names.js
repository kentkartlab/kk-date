/**
 * Generates src/locale/other-names.js: the names of months and weekdays Moment.js and Day.js write in a language and Intl does not, for texts
 * that were written with them ("Cts 17 Ağu 2024" in Turkish). And the German "Mrz" of Windows and Excel.
 *
 *   node scripts/generate-other-names.js
 *
 * A name is only in the table when neither this language nor English has it for anything, it is one word of at least two letters, and it is always
 * the same month or day. That of a month must not be one in any other language, either. (A weekday is only compared with the date: "tor" is Thursday in
 * Danish, and another day in others.) Only the common languages are in it.
 *
 * With dd, a name can be that of another day in this language: in Turkish, "Pz" was Monday up to 5.2.0, and is Sunday for everybody else. Then it is read as
 * both of them next to a date, and as none without one.
 */
const fs = require('node:fs');
const path = require('node:path');
const moment = require('moment/min/moment-with-locales');
const { otherNames } = require('../src/locale/other-names');
const { common_languages, global_config } = require('../constants');

for (const language of Object.keys(otherNames)) {
	delete otherNames[language]; // (what kk-date knows without the table)
}
const { getMonthNumber, foldName, languageTable, TIME_WORDS } = require('../src/locale/names');

const ONE_WORD_REGEX = /^[\p{L}\p{M}\u200c\u200d]{2,}\.?$/u;
const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];

// language -> token -> name -> the numbers it stands for (weekdays: 1 is Monday)
const found = new Map();
function add(locale, token, name, number) {
	const [language] = locale.split('-');
	const isCommon = common_languages.includes(language) && Intl.DateTimeFormat.supportedLocalesOf([language]).length > 0;
	if (typeof name !== 'string' || !ONE_WORD_REGEX.test(name) || !isCommon) {
		return;
	}
	const tokens = found.get(language) ?? { MMMM: new Map(), MMM: new Map(), dddd: new Map(), ddd: new Map(), dd: new Map() };
	found.set(language, tokens);
	const plain = name.normalize('NFC').replace(/\.$/, '');
	tokens[token].set(plain, (tokens[token].get(plain) ?? new Set()).add(number));
}

for (const locale of moment.locales()) {
	for (const month of MONTHS) {
		const date = moment.utc([2024, month - 1, 15]).locale(locale);
		for (const token of ['MMMM', 'MMM']) {
			add(locale, token, date.format(token), month);
			add(locale, token, date.format(`D ${token}`).slice(date.format('D ').length), month); // ("15 траўня")
		}
	}
	for (const weekday of WEEKDAYS) {
		const date = moment.utc([2024, 6, weekday]).locale(locale); // 1 July 2024 was a Monday
		for (const token of ['dddd', 'ddd', 'dd']) {
			add(locale, token, date.format(token), weekday);
		}
	}
}
const ofDayjs = path.join(path.dirname(require.resolve('dayjs/package.json')), 'locale');
for (const file of fs.readdirSync(ofDayjs).filter((name) => name.endsWith('.js'))) {
	const { months, monthsShort, weekdays, weekdaysShort, weekdaysMin } = require(path.join(ofDayjs, file));
	// (months can be a function with two lists: "студзень" alone, "студзеня" in a date)
	for (const [token, names] of Object.entries({ MMMM: months, MMM: monthsShort })) {
		for (const list of [names, names?.s, names?.f].filter(Array.isArray)) {
			for (const [i, name] of list.entries()) {
				add(file.slice(0, -3), token, name, i + 1);
			}
		}
	}
	for (const [token, names] of Object.entries({ dddd: weekdays, ddd: weekdaysShort, dd: weekdaysMin })) {
		for (const [i, name] of (names ?? []).entries()) {
			add(file.slice(0, -3), token, name, i || 7);
		}
	}
}
// Windows and Excel, Java up to version 8, SAP
add('de', 'MMM', 'Mrz', 3);

const spellings = (folded) => [folded, `${folded}.`];

/**
 * @param {string} name
 * @param {string} token
 * @param {string} language - the global one
 * @param {number} number - of the month or the day
 * @returns {boolean} whether it does not mean this yet, nor anything it cannot be next to it
 */
function isNew(name, token, language, number) {
	const folded = foldName(name);
	const isKnownIn = ({ months, weekdaySets }) => spellings(folded).some((spelling) => months.has(spelling) || weekdaySets.has(spelling));
	if (TIME_WORDS.has(folded) || [language, 'en'].some((each) => isKnownIn(languageTable(each)))) {
		return false;
	}
	if (token[0] === 'M') {
		return getMonthNumber(name) === 0; // (in a text: "трав" is May in Belarusian for them, and with a format also in Ukrainian)
	}
	const days = languageTable(language).minWeekdaySets.get(folded) ?? 0;
	const isSame = (days & (1 << (number % 7))) !== 0;
	// ("ကြာ" is Thursday for Moment.js in Burmese, and Friday for format('dd'))
	return token === 'dd' ? !isSame : days === 0 || isSame;
}

const lines = [];
for (const [language, tokens] of [...found].sort(([a], [b]) => (a < b ? -1 : 1))) {
	global_config.locale = language;
	global_config.language = null;
	const numbers = new Map(); // of all tokens: "Sep" could be a month and a day
	const weekdays = new Set();
	for (const [token, names] of Object.entries(tokens)) {
		for (const [name, values] of names) {
			const all = [...(numbers.get(foldName(name)) ?? []), ...[...values].map((value) => token[0] + value)];
			numbers.set(foldName(name), new Set(all));
		}
	}
	const entries = Object.entries(tokens).map(([token, names]) => {
		const known = token === 'dd' ? weekdays : new Set(); // ("Sek" and "sek", and what is short and shortest)
		const isToAdd = ([name, [number]]) =>
			isNew(name, token, language, number) &&
			numbers.get(foldName(name)).size === 1 &&
			!known.has(foldName(name)) &&
			known.add(foldName(name)) &&
			weekdays.add(foldName(name));
		return [token, [...names].filter(isToAdd).map(([name, [number]]) => `${name}${number}`)];
	});
	const text = entries.filter(([, names]) => names.length > 0).map(([token, names]) => `${token}: '${names.join(' ')}'`);
	if (text.length > 0) {
		const line = `\t${language}: { ${text.join(', ')} },`;
		lines.push(line.length < 148 ? line : `\t${language}: {\n${text.map((entry) => `\t\t${entry},\n`).join('')}\t},`);
	}
}

const file = path.join(__dirname, '../src/locale/other-names.js');
fs.writeFileSync(
	file,
	`// Generated by scripts/generate-other-names.js. The names of months and weekdays that Moment.js and Day.js write in a language, and Intl does not,
// each with the number of the month or the day (1 is Monday) behind it. They are read when the language is the global one.
const otherNames = {
	__proto__: null,
${lines.join('\n')}
};

module.exports = { otherNames };
`,
);
