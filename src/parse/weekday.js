// The weekday in a text: whether it is that of the date.

const { getDayOfWeek } = require('../calendar/fields');
const { late } = require('../core/letters');
const { hasOtherDigits } = require('../core/signs');
const {
	REGULAR_NAME_REGEX,
	TIME_WORDS,
	foldName,
	getMonthNumber,
	irregularNamesIn,
	isCommonName,
	isMinWeekday,
	isNameOfForm,
	isOwnMinWeekday,
	isOwnWeekday,
	languageOfParse,
	languageTable,
	languagesOfMonths,
	weekdaysOfName,
} = require('../locale/names');
const { datesOf } = require('../locale/date-patterns');
const { withOwnWords, withoutDayPeriod } = require('./word-order');
const { plainName, timezoneOfCity, withoutTimezoneIds } = require('../timezone/names');

// Words, with the digit in front of an ordinal suffix ("1st", "st" being Wednesday in Czech) or of a weekday ("۲ش": Monday in Persian)
// and the periods of an abbreviation ("Mon.", "B.E.": Monday in Azeri), which is another sign in Hebrew ("א׳").
// (U+200C and U+200D are inside of words, in Persian and Sinhala)
const WORD_REGEX = late(String.raw`\p{Nd}?[\p{L}\p{M}\u200c\u200d]+(?:\.[\p{L}\p{M}\u200c\u200d]+)*[.\u05f3]?`, 'gu');
const DIGIT_REGEX = /^\d/;
const INNER_PERIOD_REGEX = /\.(?!$)/;
const TWO_DIGITS_REGEX = /^\d\d$/;
// What is in front of the first number: "Due: ", "Monday, "
const FRONT_REGEX = /^\D+/;
// No label with the name of a city or a timezone is longer, and no date without a space between its words
const MAX_NAME_LENGTH = 100;
// "Son", "to", "Paz", "St": as short as the abbreviations that are everyday words elsewhere. In other letters, there are hardly any: "да" is yes in
// Russian and Monday in Mongolian, "нед" stands for weeks, "vás" is you in Czech, and "sát" close to in Vietnamese. "Gwen" is Friday in Welsh, and
// "Dominica" Sunday in Interlingua
const EVERYDAY_WORD_REGEX = /^[a-z]{1,3}$/i;
const EVERYDAY_WORDS = new Set(['да', 'нед', 'vás', 'sát', 'gwen', 'dominica']);
const isEverydayWord = (plain) => EVERYDAY_WORD_REGEX.test(plain) || EVERYDAY_WORDS.has(plain.toLowerCase());
// "Anna" is Friday in Turkmen, "China" Thursday in Shona
const SHORT_NAME_REGEX = /^[a-z]{4,5}$/i;
const COLON_AT_END_REGEX = /: ?$/;
const COMMENT_REGEX = /\(([^()]{1,64})(?:\)|$)/g;
// "(GMT+03:00)" and "(Central European Summer Time)" of Date#toString(), and "(5)": no need to look for them in all languages
const NO_WEEKDAY_REGEX = /\d:|[+/]|\btime$|^\d+$/i;
// "(一)" and "(週一)" are short for 星期一, Monday in Chinese. In Japanese, they are the first part of something, and "once a week"
const CHINESE_SIGN_REGEX = /^週?([日一二三四五六])$/;

// What a word says about a weekday
const UNKNOWN = 0;
const FITS = 1;
const DIFFERS = 2;

/**
 * @param {string} word - can end with a period
 * @returns {number} 1-12, or 0 when it is no name of a month
 */
const monthNamed = (word) => getMonthNumber(word) || (word.endsWith('.') ? getMonthNumber(word.slice(0, -1)) : 0);

const withoutDot = (word) => (word.endsWith('.') ? word.slice(0, -1) : word);

// (in an English text, "Mar" is March also in Teso, where it is May)
const isNameOf = (month, word) => monthNamed(word) === month || languageTable('en').months.get(foldName(word)) === month;

/**
 * Whether a word is a weekday name that does not stand for the weekday of a date. The name of its month ("mar"), and one that is the
 * right day in another language, do not count.
 *
 * @param {string} word
 * @param {number} weekday - 0-6, Sunday = 0
 * @param {number} month - 1-12, that of the date
 * @returns {number} UNKNOWN for a word that is no name at all
 */
function compareWeekday(word, weekday, month) {
	const plain = withoutDot(word);
	// (format('dd') prints it in the global language: "жш.", "1kh.". Only looked up where it matters: nearly all words are known before)
	const isOwnShort = () => isOwnMinWeekday(word) || (plain !== word && isOwnMinWeekday(plain));
	if ((DIGIT_REGEX.test(word) && !isOwnShort()) || TIME_WORDS.has(word.toLowerCase())) {
		return FITS;
	}
	const bit = 1 << weekday;
	const isOther = (days) => days !== 0 && (days & bit) === 0;
	const days = weekdaysOfName(word);
	const plainDays = plain === word ? days : weekdaysOfName(plain);
	const differs = isOther(days) || isOther(plainDays);
	if (!differs && (days !== 0 || plainDays !== 0)) {
		return FITS;
	}
	// (first the month: the short names are looked up in 250 languages, which takes a fifth of a second once)
	if (isNameOf(month, word) || (monthNamed(word) !== 0 && !differs && !isOwnShort())) {
		return FITS; // (but "mar" is a Tuesday next to another month)
	}
	if (isMinWeekday(plain, weekday) || isMinWeekday(word, weekday)) {
		return FITS; // "Pe" is Thursday for format('dd') in Turkish, and Friday in Finnish
	}
	if (!differs && plain.length <= MAX_NAME_LENGTH && INNER_PERIOD_REGEX.test(plain)) {
		// "Mon.23.Aug." has no space between its words
		return plain.split('.').some((part) => compareWeekday(part, weekday, month) === DIFFERS) ? DIFFERS : UNKNOWN;
	}
	// (a name with a digit of another script is no everyday word: "۳ش")
	return differs || isOwnShort() || (hasOtherDigits(plain) && isNameOfForm(plain, 'dd')) ? DIFFERS : UNKNOWN;
}

/**
 * A text without what cannot be a weekday in front of its date: the id of a timezone, a city ("La Paz"), and next to ordinary words or a
 * whole name the everyday words that are the abbreviation of a weekday in some language ("Son tarih", "Due to", "St. Moritz"). They still
 * count in front of a comma ("Mo, den 5. Januar"), right in front of the date when they are those of the global language or of English
 * ("Meeting Mon 5 January"; with one or two letters only behind a colon, as "po" is Monday and "after" in Czech), and there also when they
 * are the whole name of a day ("Data: joi 5.8.2024").
 *
 * @param {string} text
 * @param {number} month - 1-12
 * @param {(word: string) => number} compare - see compareWeekday()
 * @returns {string}
 */
function withoutLabel(text, month, compare) {
	const front = FRONT_REGEX.exec(text)?.[0];
	if (front === undefined) {
		return text;
	}
	const rest = text.slice(front.length);
	// (the patterns are not made for long texts)
	const isShort = front.length <= MAX_NAME_LENGTH;
	const label = isShort ? withoutTimezoneIds(front) : front;
	if (isShort && timezoneOfCity(plainName(label)) !== undefined && !isOwnWeekday(plainName(label))) {
		return rest;
	}
	const words = label.match(WORD_REGEX) ?? [];
	const isLong = (word) => word.replace('.', '').length > 3;
	const isOrdinary = (word) => compare(word) === UNKNOWN || (words.length > 1 && isLong(word) && weekdaysOfName(word) !== 0);
	if (!words.some(isOrdinary)) {
		return `${label}${rest}`;
	}
	// (the month can be between it and the day: "Meeting Mon January 5")
	let last = words.length - 1;
	while (last > 0 && monthNamed(words[last]) === month) {
		last--;
	}
	let index = -1;
	const isWeekday = (word, at) => {
		index++;
		const plain = withoutDot(word);
		if (isLong(word) || label[at + word.length] === ',') {
			return true;
		}
		if (!isEverydayWord(plain)) {
			return index === last || isNameOfForm(word, 'dddd'); // "金曜日", "Çar"
		}
		if (index !== last) {
			return false; // (before the text in front of it is looked at: it can be long)
		}
		const isBehindColon = COLON_AT_END_REGEX.test(label.slice(0, at));
		return isOwnWeekday(plain) ? isBehindColon || plain.length > 2 : isBehindColon && (isOwnMinWeekday(plain) || isNameOfForm(plain, 'dddd'));
	};
	return `${label.replace(WORD_REGEX, (word, at) => (isWeekday(word, at) ? word : ' '))}${rest}`;
}

/**
 * Whether two characters belong to the same word or number. (With the pattern of names, as each one with all letters of
 * Unicode takes time when the library is loaded.)
 *
 * @param {string} pair - one character only at an end of the text
 * @returns {boolean}
 */
function isInsideWord(pair) {
	return TWO_DIGITS_REGEX.test(pair) || (pair.length === 2 && REGULAR_NAME_REGEX.test(pair) && !pair.includes('.'));
}

/**
 * A text without a name, wherever it is not a part of something longer ("tháng 1" in "tháng 10").
 *
 * @param {string} text
 * @param {string} name - both folded
 * @returns {string} with a semicolon for each
 */
function withoutName(text, name) {
	let rest = '';
	let from = 0;
	for (let start = text.indexOf(name); start !== -1; start = text.indexOf(name, start + name.length)) {
		const end = start + name.length;
		if (!isInsideWord(text.slice(Math.max(start - 1, 0), start + 1)) && !isInsideWord(text.slice(end - 1, end + 1))) {
			rest += `${text.slice(from, start)};`;
			from = end;
		}
	}
	return rest + text.slice(from);
}

/**
 * Whether a text names a weekday other than that of its date ("Monday, 23 August 2024" was a Friday).
 *
 * @param {string} text - without comments in parentheses
 * @param {number} year
 * @param {number} month - 1-12
 * @param {number} day
 * @returns {boolean}
 */
function namesWrongWeekday(text, year, month, day) {
	const weekday = getDayOfWeek(year, month, day);
	const source = withOwnWords(text);
	if (!hasWrongWeekday(source, weekday, month)) {
		return false;
	}
	// ("SA 2:30" is in the night in Vietnamese, and "Sa" Saturday in German)
	const other = withoutWordsOfMonth(withoutDayPeriod(source), weekday);
	return other === source || hasWrongWeekday(other, weekday, month);
}

/**
 * A text without the words that belong to its date in a language that has the name of its month, when this is neither the global language nor
 * English: "su" is Saturday in Croatian ("su, 14 prosinca 2024") and Sunday in English, "di" stands between month and year in Kabuverdianu.
 *
 * @param {string} text
 * @param {number} weekday - 0-6
 * @returns {string}
 */
function withoutWordsOfMonth(text, weekday) {
	const languages = [...languagesOfMonths(text, true), ...languagesOfMonths(text, false)];
	const own = languageOfParse();
	const others = languages.includes(own) ? [own] : languages.includes('en') ? [] : languages;
	const isOfDate = (language, name) => {
		const { weekdaySets, minWeekdaySets } = languageTable(language);
		return (((weekdaySets.get(name) ?? 0) | (minWeekdaySets.get(name) ?? 0)) & (1 << weekday)) !== 0 || datesOf(language).words.has(name);
	};
	return text.replace(WORD_REGEX, (word) => {
		const names = [foldName(word), foldName(withoutDot(word))];
		return others.some((language) => names.some((name) => isOfDate(language, name))) ? ' ' : word;
	});
}

function hasWrongWeekday(source, weekday, month) {
	const words = source.match(WORD_REGEX);
	if (words === null) {
		return false;
	}
	// (each word once: a text of 100,000 characters can have the same one 30,000 times)
	const answers = new Map();
	const compare = (word) => {
		let answer = answers.get(word);
		if (answer === undefined) {
			answer = compareWeekday(word, weekday, month);
			answers.set(word, answer);
		}
		return answer;
	};
	const isWrong = (word) => compare(word) === DIFFERS;
	if (words.every((word) => compare(word) === FITS)) {
		// ("mar 14 mar 2024" was a Thursday: only one of them is the month)
		const months = words.filter((word) => isNameOf(month, word));
		return months.length > 1 && months.some((word) => compareWeekday(word, weekday, 0) === DIFFERS);
	}
	const names = irregularNamesIn(source, true);
	if (names.length === 0) {
		return (withoutLabel(source, month, compare).match(WORD_REGEX) ?? []).some(isWrong);
	}
	// The unknown word can be part of a name of several ("segunda-feira"), and so can the wrong one: "çərşənbə" is
	// Wednesday in Azeri, "çərşənbə axşamı" Tuesday.
	let rest = foldName(source);
	for (const name of names) {
		const others = withoutName(rest, foldName(name));
		if (others !== rest && isWrong(name)) {
			return true;
		}
		rest = others;
	}
	return (rest.match(WORD_REGEX) ?? []).some(isWrong);
}

/**
 * Whether a word in parentheses is a weekday. An everyday word is one only when it is that in the global language, in English or in all languages
 * that have the month of the date ("23 août 2024 (lun)"), or has the period of an abbreviation: "(min)" and "(to)" are remarks, though Indonesian and
 * Danish have such days, and so are short names of the rare languages ("(Anna)", "(China)").
 *
 * @param {string} name
 * @param {() => string[]} languagesOfDate - those of the month of the date, which are only asked for when they are needed
 * @returns {boolean}
 */
function isWeekdayInComment(name, languagesOfDate) {
	const plain = withoutDot(name);
	if (NO_WEEKDAY_REGEX.test(name) || TIME_WORDS.has(plain.toLowerCase())) {
		return false;
	}
	if (isOwnWeekday(plain) || isOwnMinWeekday(plain) || isOwnMinWeekday(name)) {
		return true;
	}
	const isWord = EVERYDAY_WORDS.has(plain.toLowerCase());
	const isEveryday = EVERYDAY_WORD_REGEX.test(plain) ? !isNameOfForm(plain, 'dddd') : SHORT_NAME_REGEX.test(plain) && !isCommonName(plain);
	if (!isWord && (!isEveryday || name !== plain)) {
		return weekdaysOfName(name) !== 0 || (hasOtherDigits(plain) && isNameOfForm(plain, 'dd'));
	}
	const languages = languagesOfDate();
	const isDayIn = ({ weekdaySets, minWeekdaySets }) =>
		[foldName(plain), foldName(`${plain}.`)].some((day) => weekdaySets.has(day) || minWeekdaySets.has(day));
	return languages.length > 0 && languages.every((language) => isDayIn(languageTable(language)));
}

/**
 * The whole name of a weekday Chinese writes with one sign: "2024-08-23 (五)". Only where the global language is Chinese, or the date is written as in
 * Chinese ("2024年8月23日 (五)") and not as in the global language, which can be Japanese.
 *
 * @param {string} name
 * @param {() => string[]} languagesOfDate - see isWeekdayInComment()
 * @returns {string} every other name as it is
 */
function withWholeName(name, languagesOfDate) {
	const sign = CHINESE_SIGN_REGEX.exec(name)?.[1];
	if (sign === undefined) {
		return name;
	}
	const whole = `星期${sign}`;
	const isIn = (language) => languageTable(language).weekdaySets.has(whole);
	const own = languageOfParse();
	return isIn(own) || (!languagesOfDate().includes(own) && languagesOfDate().some(isIn)) ? whole : name;
}

/**
 * Whether a comment in parentheses is the name of a weekday other than that of the date: "2024-08-23 (Monday)", "2024. 1. 2. (수)". Something
 * else can be behind a comma ("(Monday, holiday)"), but two weekdays are a remark.
 *
 * @param {string} comments - see splitComments() in text-rules.js
 * @param {string} text - without them, in its language
 * @param {number} year
 * @param {number} month - 1-12
 * @param {number} day
 * @returns {boolean}
 */
function hasWrongWeekdayInComment(comments, text, year, month, day) {
	const weekday = getDayOfWeek(year, month, day);
	let languages = null;
	const languagesOfDate = () => {
		languages = languages ?? languagesOfMonths(text, true); // (once: a long text can have thousands of comments)
		return languages;
	};
	// ("10:30 (EST)" has a timezone, and no Saturday of Gusii)
	return [...withOwnWords(comments, /\d:\d\d/.test(text)).matchAll(COMMENT_REGEX)].some(([, comment]) => {
		const parts = comment.split(',').map((part) => withWholeName(part.trim(), languagesOfDate));
		const names = parts.filter((name) => isWeekdayInComment(name, languagesOfDate));
		if (names.length !== 1) {
			return false;
		}
		// (an everyday word that is a weekday here has to be compared with its period: "jeu" is only Thursday in a French date)
		const found = compareWeekday(names[0], weekday, month);
		return (found === UNKNOWN ? compareWeekday(`${names[0]}.`, weekday, month) : found) === DIFFERS;
	});
}

module.exports = { namesWrongWeekday, hasWrongWeekdayInComment, withWholeName };
