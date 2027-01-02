// How dates are written in a language: the order of their parts and the words between them. They are read from the texts
// of Intl ("23 de agosto de 2024", "1 января 2026 г.", "2026. január 1., csütörtök"), when a text needs them.

const { late, LETTER_REGEX, WORD_REGEX } = require('../core/letters');
const { DAY_MS, HOUR_MS, MINUTE_MS } = require('../core/numbers');
const { latinDigits, withoutInvisible } = require('../core/signs');
const { weekdayOf } = require('../calendar/fields');
const { composed, foldName, languageTable, withFirstLetters } = require('./names');
const { nameFormatter } = require('./printed-names');
const { isSupported } = require('./resolve');
const { remembered } = require('../core/bounded-set');
const { mapOfAnswers } = require('../core/intl');

// The parts of a pattern; what is between them is text
const DAY = 1;
const MONTH = 2;
const YEAR = 3;
const WEEKDAY = 4;
const TIME = 5; // 14:30 or 14:30:15
const TIME_WITH_PERIODS = 6; // 14.30
const DAY_PERIOD = 7; // PM
const HOUR = 8; // (only until a pattern is finished)
const MINUTE = 9;
const SECOND = 10;
const SHORT_MINUTE = 11; // 9:5 (Yoruba)
const SHORT_TIME = 12;
const PARTS = { day: DAY, month: MONTH, year: YEAR, weekday: WEEKDAY, dayPeriod: DAY_PERIOD, hour: HOUR, minute: MINUTE, second: SECOND };

const SAMPLE_DAY = Date.UTC(2021, 0, 4);
const SAMPLE = SAMPLE_DAY + 15 * HOUR_MS + 4 * MINUTE_MS + 5000;
// The signs that say nothing: spaces, periods and commas, also those of Arabic, Chinese, Ethiopic and Adlam
const isGap = (item) => typeof item === 'string' && ' .,،、፣⹁'.includes(item[0]);
const isPart = (item) => typeof item === 'number';
const LETTER_IN_FRONT_REGEX = late(String.raw`^\p{L}`, 'u');
const isWord = (item) => typeof item === 'string' && LETTER_IN_FRONT_REGEX.test(item);
const GAP_OR_WORD_OR_SIGN_REGEX = late(String.raw`[ .,،、፣⹁]+|[\p{L}\p{M}']+|[\s\S]`, 'gu');
// (without characters that are changed, and with single spaces)
const ASCII_REGEX = /^(?:[!-~]| (?! ))*$/;

/**
 * The form texts and patterns are compared in: folded words (see foldName), one kind of space, of apostrophe, of period and of digits,
 * and no invisible marks of direction.
 *
 * @param {string} text
 * @returns {string}
 */
function plainText(text) {
	if (ASCII_REGEX.test(text)) {
		return text.toLowerCase();
	}
	return withFirstLetters(latinDigits(composed(withoutInvisible(text))))
		.replace(/\s+/g, ' ')
		.replace(WORD_REGEX, foldName);
}

/**
 * The parts Intl prints as a pattern: numbers for the parts, and what is between them split into gaps, words and signs.
 * "1 января 2026 г." is [DAY, ' ', MONTH, ' ', YEAR, ' ', 'г', '.'].
 *
 * @param {Array<{type: string, value: string}>} parts
 * @param {Map<string, number>} months - the names of the language
 * @returns {Array<number|string>|null} null when the month is a number
 */
function patternOf(parts, months) {
	const pattern = [];
	let text = '';
	const endText = () => {
		pattern.push(...(plainText(text).match(GAP_OR_WORD_OR_SIGN_REGEX) ?? []));
		text = '';
	};
	for (let i = 0; i < parts.length; i++) {
		const { type, value } = parts[i];
		const part = PARTS[type];
		if (part === undefined) {
			text += value;
			continue;
		}
		endText();
		pattern.push(part === MINUTE && value.length === 1 ? SHORT_MINUTE : part);
		if (part === MONTH && !LETTER_REGEX.test(value)) {
			// "1" and "月" are the name in Chinese and Japanese
			const behind = parts[i + 1]?.value ?? '';
			if (!months.has(foldName(value + behind))) {
				return null;
			}
			text = behind;
			endText();
			pattern.pop();
			parts[i + 1].value = '';
		}
	}
	endText();
	return pattern.includes(MONTH) ? pattern : null;
}

/**
 * Where a language has the time of a date, and the words around it: [' ', 'в', ' ', TIME] behind the date in Russian,
 * ['lúc', ' ', TIME, ' '] in front of it in Vietnamese.
 *
 * @param {Array<number|string>} pattern - of a date with a time
 * @param {Array<number|string>} date - the same without the time
 * @returns {{isFront: boolean, items: Array<number|string>}|null} null when there are words between hours and minutes
 */
function timeOf(pattern, date) {
	const isTime = (item) => isPart(item) && item > WEEKDAY;
	const first = pattern.findIndex(isTime);
	const last = pattern.length - 1 - [...pattern].reverse().findIndex(isTime);
	const isFront = pattern.slice(last).some((item) => isPart(item) && item <= WEEKDAY);
	let start = 0;
	let end = pattern.length;
	let gap = '';
	if (isFront) {
		end = pattern.findIndex((item) => isPart(item) && item <= WEEKDAY);
	} else {
		// what follows the date without a time as well belongs to it: "г." of "г. в"
		while (start < first && pattern[start] === date[start]) {
			start++;
		}
		if (start === date.length - 1 && isGap(pattern[start]) && pattern[start].startsWith(date[start])) {
			gap = pattern[start].slice(date[start].length);
			start++;
		}
	}
	const hour = pattern.indexOf(HOUR);
	const separator = pattern[hour + 1];
	const isShort = pattern[hour + 2] === SHORT_MINUTE;
	if ((separator !== ':' && separator !== '.') || !(isShort || pattern[hour + 2] === MINUTE)) {
		return null;
	}
	const hasSeconds = pattern[hour + 3] === separator && pattern[hour + 4] === SECOND;
	const items = [
		...(gap === '' ? [] : [gap]),
		...pattern.slice(start, hour),
		isShort ? SHORT_TIME : separator === ':' ? TIME : TIME_WITH_PERIODS,
		...pattern.slice(hour + (hasSeconds ? 5 : 3), Math.max(end, last + 1)),
	];
	return { isFront, items };
}

/**
 * A time without the part of the day when it has one, and with one when it has none: many write 14:30 where Intl prints 2:30 PM, and
 * Spanish has the hours of 12 in America.
 *
 * @param {Array<number|string>} items - see timeOf()
 * @param {boolean} isInFront - whether the language has the part of the day in front of the time
 * @returns {Array<number|string>}
 */
function inOtherHours(items, isInFront) {
	const period = items.indexOf(DAY_PERIOD);
	if (period === -1) {
		return items.flatMap((item) => {
			const isTime = item === TIME || item === TIME_WITH_PERIODS || item === SHORT_TIME;
			return !isTime ? [item] : isInFront ? [DAY_PERIOD, ' ', item] : [item, ' ', DAY_PERIOD];
		});
	}
	const gap = isGap(items[period - 1]) ? period - 1 : period + 1;
	return items.filter((item, i) => i !== period && !(i === gap && isGap(item)));
}

// locale -> what is known of it (bounded)
const knownDates = mapOfAnswers();
const knownTimes = mapOfAnswers();
const knownPeriods = mapOfAnswers();

// What an application asks Intl for. (Never for a short month with a year alone: V8 ends the process for Scottish Gaelic)
const LONG_DATE = { day: 'numeric', month: 'long', year: 'numeric' };
const SHORT_DATE = { day: 'numeric', month: 'short', year: 'numeric' };
const DATES = [
	{ dateStyle: 'full' },
	{ dateStyle: 'long' },
	{ dateStyle: 'medium' },
	SHORT_DATE,
	{ weekday: 'long', ...LONG_DATE },
	{ weekday: 'short', ...SHORT_DATE },
	{ weekday: 'long', day: 'numeric', month: 'long' },
	{ weekday: 'short', day: 'numeric', month: 'short' },
	{ day: 'numeric', month: 'long' },
	{ day: 'numeric', month: 'short' },
	{ month: 'long', year: 'numeric' },
];

/**
 * The ways a language writes a date with the name of the month, the weekday also in front of it or behind it. And the names of the
 * weekdays in such a date, which can have another form than alone ("ច័ន្ទ" for "ចន្ទ" in Khmer).
 *
 * @param {string} locale
 * @returns {{patterns: Array<Array<number|string>>, weekdays: Map<string, number>, words: Set<string>}} weekdays: as bits (Sunday =
 * 1 << 0); words: those between the parts. Nothing for an engine without formatToParts()
 */
const datesOf = remembered(knownDates, (locale) => {
	const patterns = new Map();
	const add = (pattern) => patterns.set(pattern.join('\u0001'), pattern);
	const weekdays = new Map();
	const { months } = languageTable(locale);
	for (const options of DATES) {
		const format = nameFormatter(locale, options);
		if (typeof format.formatToParts !== 'function') {
			break;
		}
		const pattern = patternOf(format.formatToParts(SAMPLE), months);
		if (pattern !== null) {
			add(pattern);
			for (let day = 0; day < 7 && pattern.includes(WEEKDAY); day++) {
				const date = SAMPLE + day * DAY_MS;
				const { value } = format.formatToParts(date).find(({ type }) => type === 'weekday');
				weekdays.set(foldName(value), 1 << weekdayOf(Math.floor(date / DAY_MS)));
			}
		}
	}
	for (const pattern of [...patterns.values()]) {
		if (!pattern.includes(WEEKDAY) && pattern.includes(DAY) && pattern.includes(YEAR)) {
			add([WEEKDAY, ', ', ...pattern]);
			add([...pattern, ', ', WEEKDAY]);
		}
	}
	return { patterns: [...patterns.values()], weekdays, words: new Set([...patterns.values()].flat().filter(isWord)) };
});

// Morning and afternoon in front of a time, in the languages that do not have them in every version of Intl: Node.js 22.22 writes "PM 2:30" in Korean,
// and all but the oldest "2:30 PM" in Tamil. (Names behind a time are no problem: a text with one that is not known is invalid)
// Japanese counts from 0: "午後0:30" is half past twelve.
// Taiwan has two sets of names: "上午1:30" is what toLocaleString() prints, and "凌晨1:30" the same time with { timeStyle: 'short' }.
const HALF_DAYS = { ko: ['오전', '오후'], ta: ['முற்பகல்', 'பிற்பகல்'], ja: ['午前', '午後'], zh: ['上午', '下午'] };
const TAIWAN = 'zh-Hant';

/**
 * The hours a language names with a part of the day: "3 م" is 15 in Arabic.
 *
 * @param {string} locale
 * @returns {{names: Map<string, Map<number, number>>, isInFront: boolean}} names: the hours by the name and their number, -1 for two
 * hours of the same name; isInFront: whether the name is in front of the time
 */
const dayPeriods = remembered(knownPeriods, (locale) => {
	const names = new Map();
	let isInFront = false;
	// (for a language it does not have, Intl answers in that of the system: "午後 12:30" was noon in England, and no time in Japan)
	const format = isSupported(locale) ? nameFormatter(locale, { timeStyle: 'short', hour12: true }) : {};
	const hasParts = typeof format.formatToParts === 'function';
	for (let hour = 0; hour < 24 && hasParts; hour++) {
		const parts = format.formatToParts(SAMPLE_DAY + hour * HOUR_MS);
		const [period, number] = ['dayPeriod', 'hour'].map((wanted) => parts.findIndex(({ type }) => type === wanted));
		if (period !== -1 && number !== -1) {
			const name = plainText(parts[period].value);
			const hours = names.get(name) ?? new Map();
			const shown = +plainText(parts[number].value);
			hours.set(shown, hours.has(shown) ? -1 : hour);
			names.set(name, hours);
			isInFront = period < number;
		}
	}
	const language = locale.split('-')[0];
	const [morning, afternoon] = HALF_DAYS[language] ?? [];
	for (let hour = 0; hour < 24 && morning !== undefined; hour++) {
		const name = plainText(hour < 12 ? morning : afternoon);
		const hours = names.get(name) ?? new Map();
		hours.set(hour % 12 || 12, hour);
		if (language === 'ja') {
			hours.set(hour % 12, hour);
		}
		names.set(name, hours);
	}
	if (language === 'zh' && locale !== TAIWAN) {
		for (const [name, hours] of dayPeriods(TAIWAN).names) {
			names.set(name, names.get(name) ?? hours);
		}
	}
	return { names, isInFront };
});

/**
 * @param {string} locale
 * @returns {boolean} whether the month of a date in numbers comes first there
 */
const isMonthFirst = remembered(mapOfAnswers(), (locale) => {
	const format = nameFormatter(locale, { day: 'numeric', month: 'numeric', year: 'numeric' });
	return format.formatToParts(SAMPLE).find(({ type }) => type !== 'literal').type === 'month';
});

/**
 * @param {string} locale
 * @returns {boolean} whether its short date begins with two digits of the year and a period: "24. 1. 13." is 13 January 2024 in Korean
 */
const hasShortYearFirst = remembered(mapOfAnswers(), (locale) => {
	const [first, sign] = nameFormatter(locale, { dateStyle: 'short' }).formatToParts(SAMPLE);
	return first.type === 'year' && first.value.length === 2 && sign.value.startsWith('.');
});

const MINUTES = { hour: 'numeric', minute: 'numeric' };

/**
 * @param {string} locale
 * @returns {boolean} whether a time has a dot there: "14.05" in Danish, Finnish and Indonesian
 */
const hasTimesWithDots = remembered(mapOfAnswers(), (locale) => {
	const parts = nameFormatter(locale, MINUTES).formatToParts(SAMPLE);
	return parts[parts.findIndex(({ type }) => type === 'hour') + 1]?.value === '.';
});

const DATES_WITH_TIME = [
	[{ dateStyle: 'full' }, { timeStyle: 'short' }],
	[{ dateStyle: 'long' }, { timeStyle: 'short' }],
	[LONG_DATE, MINUTES],
	[SHORT_DATE, MINUTES, { ...MINUTES, second: 'numeric' }],
];

/**
 * The ways a language writes a time next to such a date (see timeOf()).
 *
 * @param {string} locale
 * @returns {{patterns: Array<{isFront: boolean, items: Array<number|string>}>, words: Set<string>}}
 */
const timePatterns = remembered(knownTimes, (locale) => {
	const times = new Map();
	const add = (isFront, items) => {
		for (const either of [items, inOtherHours(items, dayPeriods(locale).isInFront)]) {
			times.set(either.join('\u0001'), { isFront, items: either });
		}
	};
	const { months } = languageTable(locale);
	const read = (options) => {
		const format = nameFormatter(locale, options);
		return typeof format.formatToParts === 'function' ? patternOf(format.formatToParts(SAMPLE), months) : null;
	};
	for (const [dateOptions, ...timeOptions] of DATES_WITH_TIME) {
		const date = read(dateOptions);
		for (const options of timeOptions) {
			const pattern = read({ ...dateOptions, ...options });
			const time = pattern === null || date === null ? null : timeOf(pattern, date);
			if (time !== null) {
				add(time.isFront, time.items);
			}
		}
	}
	add(false, [', ', TIME]); // (nearly all languages have it, but not all engines: Safari always writes "at" in English)
	const patterns = [...times.values()];
	return { patterns, words: new Set(patterns.flatMap(({ items }) => items.filter(isWord))) };
});

module.exports = {
	DAY,
	MONTH,
	YEAR,
	WEEKDAY,
	TIME,
	SHORT_TIME,
	DAY_PERIOD,
	isGap,
	plainText,
	datesOf,
	timePatterns,
	dayPeriods,
	isMonthFirst,
	hasShortYearFirst,
	hasTimesWithDots,
};
