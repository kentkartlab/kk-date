// Reads the texts no template of kk-date claims, the way V8's own Date parser does (Chrome, Node.js), but
// without asking the engine: the standard leaves these texts to each engine, and Hermes rejects most of them.

const { isDigitCode } = require('../core/digits');
const { daysFromCivil } = require('../calendar/fields');

// Words of the parser, keyed by their first three characters with the ASCII case bit set
// (c0 << 16 | c1 << 8 | c2, 0 for a shorter word). Only months may be longer than that.
const wordKey = (word) => (word.charCodeAt(0) << 16) | ((word.charCodeAt(1) || 0) << 8) | (word.charCodeAt(2) || 0);
const keyed = (entries) => new Map(entries.map(([word, value]) => [wordKey(word), value]));
// time zones with their offset in hours
const ZONE_WORDS = keyed([
	['ut', 0],
	['utc', 0],
	['z', 0],
	['gmt', 0],
	['cdt', -5],
	['cst', -6],
	['edt', -4],
	['est', -5],
	['mdt', -6],
	['mst', -7],
	['pdt', -7],
	['pst', -8],
]);
const MONTH_WORDS = keyed(
	['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].map((word, index) => [word, index + 1]),
);
const AM = wordKey('am');
const PM = wordKey('pm');
const T = wordKey('t');
const Z = wordKey('z');

const END = 0;
const NUMBER = 1; // value: the first nine significant digits; length: with leading zeros
const SYMBOL = 2; // value: the character, one of : - + . )
const WORD = 3; // value: its key; length
const SPACE = 4;
const OTHER = 5; // a comment in parentheses, or any other character

const COLON = 58;
const MINUS = 45;
const PLUS = 43;
const DOT = 46;
const CLOSING = 41;

/**
 * @param {number} code
 * @returns {boolean} ECMAScript WhiteSpace or LineTerminator
 */
function isWhiteSpaceCode(code) {
	return (
		code === 32 ||
		(code >= 9 && code <= 13) ||
		code === 160 ||
		code === 0x1680 ||
		(code >= 0x2000 && code <= 0x200a) ||
		code === 0x2028 ||
		code === 0x2029 ||
		code === 0x202f ||
		code === 0x205f ||
		code === 0x3000 ||
		code === 0xfeff
	);
}

// Token buffers shared by the calls on short strings (a string has at most one token per character,
// plus the end marker); a longer string gets buffers of its own, so memory never stays proportional
// to the longest input seen.
const TOKEN_BUFFER_SIZE = 128;
const token_kinds = new Int32Array(TOKEN_BUFFER_SIZE);
const token_values = new Int32Array(TOKEN_BUFFER_SIZE);
const token_lengths = new Int32Array(TOKEN_BUFFER_SIZE);
const token_starts = new Int32Array(TOKEN_BUFFER_SIZE);

// (the parser takes the two line separators above ASCII for letters)
const isWordCode = (code) => code >= 65 && (!isWhiteSpaceCode(code) || code === 0x2028 || code === 0x2029);

/**
 * Splits a text into tokens, up to its first NUL character.
 *
 * @param {string} s
 * @param {Int32Array} kinds
 * @param {Int32Array} values
 * @param {Int32Array} lengths
 * @param {Int32Array} starts
 */
function tokenize(s, kinds, values, lengths, starts) {
	const nul = s.indexOf('\u0000');
	const n = nul === -1 ? s.length : nul;
	let count = 0;
	let i = 0;
	while (i < n) {
		const c = s.charCodeAt(i);
		const start = i;
		let kind = OTHER;
		let value = 0;
		if (isDigitCode(c)) {
			kind = NUMBER;
			while (i < n && s.charCodeAt(i) === 48) {
				i++;
			}
			for (let digits = 0; i < n && isDigitCode(s.charCodeAt(i)); digits++, i++) {
				if (digits < 9) {
					value = value * 10 + s.charCodeAt(i) - 48;
				}
			}
		} else if (c === COLON || c === MINUS || c === PLUS || c === DOT || c === CLOSING) {
			kind = SYMBOL;
			value = c;
			i++;
		} else if (isWordCode(c)) {
			kind = WORD;
			while (i < n && isWordCode(s.charCodeAt(i))) {
				i++;
			}
			const second = i - start > 1 ? s.charCodeAt(start + 1) | 0x20 : 0;
			const third = i - start > 2 ? s.charCodeAt(start + 2) | 0x20 : 0;
			// (no word of the parser has characters above ASCII, which do not fit into the key)
			value = (c | second | third) < 128 ? ((c | 0x20) << 16) | (second << 8) | third : 0;
		} else if (c === 40) {
			let open = 0;
			do {
				const d = s.charCodeAt(i++);
				open += d === 40 ? 1 : d === CLOSING ? -1 : 0;
			} while (open > 0 && i < n);
		} else {
			kind = isWhiteSpaceCode(c) ? SPACE : OTHER;
			i++;
		}
		kinds[count] = kind;
		values[count] = value;
		starts[count] = start;
		lengths[count++] = i - start;
	}
	kinds[count] = END;
}

/**
 * @param {number} value - the first nine significant digits after the point
 * @param {number} length - of all digits
 * @returns {number}
 */
function milliseconds(value, length) {
	if (length <= 3) {
		return length === 1 ? value * 100 : length === 2 ? value * 10 : value;
	}
	return Math.floor(value / 10 ** (Math.min(length, 9) - 3));
}

/**
 * What a text says, before anything is made of it.
 *
 * @typedef {Object} DateText
 * @property {boolean} iso - the date time string format of ECMAScript
 * @property {number} year - with the century of a 2-digit year
 * @property {number} month - 1-12
 * @property {number} day - 1-31, also when the month does not have it
 * @property {number} hour - 0-24
 * @property {number} minute
 * @property {number} second
 * @property {number} ms
 * @property {number|null} offset - of its timezone, in seconds; null when it has none, and for a date alone
 * (which is UTC for ECMAScript when it is written like 2024-08-23)
 * @property {number} offsetMinutes - the minutes of the offset as they are written, 0-99
 * @property {boolean} hasWrongTime - whether one of the numbers is behind a colon, too high for minutes or seconds ("10:15:2024"), or
 * AM or PM behind an offset ("2:30PM-4:30PM", a range)
 * @property {number} start - where the first number or month name of the text is
 * @property {number} months - how many month names the text has: the last one counts
 * @property {number} monthIndex - how many of the numbers are in front of it
 * @property {number} monthStart - where it is; -1 when the month is a number
 * @property {number} monthLength - the length of the word the month was read from; 0 when it is a number
 * @property {number[]} numbers - those the date was made of, in their order. Missing ones are filled in: a
 * lone "5" is May 1, 2001
 * @property {number[]} lengths - how many digits they have
 */

/**
 * @param {string} text
 * @param {(word: string, month: number) => number} [monthOfWord] - decides about the words V8 takes for a month
 * because of their first three letters ("Marketing"): it gets such a word and that month, and returns the month
 * the word names, or 0 for one that is like any other word. Not asked about words of three letters
 * @returns {DateText|null} null for a text V8 rejects
 */
function readDateText(text, monthOfWord) {
	const shared = text.length < TOKEN_BUFFER_SIZE;
	const kinds = shared ? token_kinds : new Int32Array(text.length + 1);
	const values = shared ? token_values : new Int32Array(text.length + 1);
	const lengths = shared ? token_lengths : new Int32Array(text.length + 1);
	const starts = shared ? token_starts : new Int32Array(text.length + 1);
	tokenize(text, kinds, values, lengths, starts);

	const read = {
		iso: false,
		year: 0,
		month: 0,
		day: 0,
		hour: 0,
		minute: 0,
		second: 0,
		ms: 0,
		offset: null,
		offsetMinutes: 0,
		hasWrongTime: false,
		start: 0,
		months: 0,
		monthIndex: 0,
		monthStart: -1,
		monthLength: 0,
		numbers: [],
		lengths: [],
	};
	const isSymbol = (index, symbol) => kinds[index] === SYMBOL && values[index] === symbol;
	const isSign = (index) => kinds[index] === SYMBOL && (values[index] === PLUS || values[index] === MINUS);
	const isNumber = (index, length, from, to) => kinds[index] === NUMBER && lengths[index] === length && values[index] >= from && values[index] <= to;
	const addNumber = (index, value) => {
		read.numbers.push(value);
		read.lengths.push(lengths[index]);
	};

	// The format of ECMAScript first: (YYYY|±YYYYYY)[-MM[-DD]][THH:mm[:ss[.s+]][Z|±hh:mm|±hhmm]]. When a text
	// only starts like it, the rest is read by the rules below, with the numbers read so far.
	let i = 0;
	let iso = false;
	if (isSign(0) && kinds[1] === NUMBER && lengths[1] === 6) {
		// (the year -000000 does not exist: it is dropped)
		iso = values[0] === PLUS || values[1] !== 0;
		if (iso) {
			addNumber(1, values[0] === MINUS ? -values[1] : values[1]);
		}
		i = 2;
	} else if (kinds[0] === NUMBER && lengths[0] === 4) {
		iso = true;
		addNumber(0, values[0]);
		i = 1;
	}
	while (iso && read.numbers.length < 3 && isSymbol(i, MINUS)) {
		i++;
		iso = isNumber(i, 2, 1, read.numbers.length === 1 ? 12 : 31);
		if (iso) {
			addNumber(i, values[i]);
			i++;
		}
	}
	if (iso && kinds[i] === WORD && values[i] === T) {
		return readIsoTime(read, i + 1, kinds, values, lengths);
	}
	if (iso && kinds[i] === END) {
		return withIsoDate(read);
	}

	// Everything else: numbers and words in almost any order
	let hasNumber = read.numbers.length > 0;
	let named = 0; // the month, from its name
	let halfDay = -1; // 0: AM, 12: PM
	const time = [];
	let sign = 0;
	let zoneHour = -1;
	let zoneMinute = -1;
	const isExpected = (n) => (time.length === 1 || time.length === 2 ? n <= 59 : time.length === 3 && n <= 999);
	const endTime = (n) => {
		if (time.length < 4) {
			time.push(n); // (what follows milliseconds is dropped)
		}
		while (time.length < 4) {
			time.push(0);
		}
	};
	while (kinds[i] !== END) {
		const at = i++;
		const kind = kinds[at];
		const n = values[at];
		if (kind === NUMBER) {
			if (!hasNumber && named === 0) {
				read.start = starts[at];
			}
			hasNumber = true;
			if (isSymbol(i, COLON)) {
				i++;
				if (isSymbol(i, COLON)) {
					i++;
					if (time.length > 0) {
						return null;
					}
					time.push(n, 0);
				} else {
					if (time.length === 4) {
						return null;
					}
					time.push(n);
					if (isSymbol(i, DOT)) {
						i++;
					}
				}
			} else {
				// a point after a number is skipped, unless it is the one in front of milliseconds
				if (isSymbol(i, DOT)) {
					i++;
					if (isExpected(n)) {
						time.push(n);
						if (kinds[i] !== NUMBER) {
							return null;
						}
						endTime(milliseconds(values[i], lengths[i]));
						i++;
						continue;
					}
				}
				if (zoneHour !== -1 && zoneMinute === -1 && n <= 59) {
					zoneMinute = n;
				} else if (isExpected(n)) {
					endTime(n);
					if (kinds[i] !== END && kinds[i] !== SPACE && !isSign(i) && !(kinds[i] === WORD && values[i] === Z && lengths[i] === 1)) {
						return null;
					}
				} else {
					if (read.numbers.length === 3) {
						return null;
					}
					addNumber(at, n);
					if (n > 59 && at > 1 && isSymbol(at - 1, COLON) && kinds[at - 2] === NUMBER) {
						read.hasWrongTime = true;
					}
					if (isSymbol(i, MINUS)) {
						i++;
					}
				}
			}
		} else if (kind === WORD) {
			const length = lengths[at];
			const short = length <= 3;
			let month = length >= 3 ? (MONTH_WORDS.get(n) ?? 0) : 0;
			if (month !== 0 && !short && monthOfWord !== undefined) {
				month = monthOfWord(text.slice(starts[at], starts[at] + length), month);
			}
			if (short && (n === AM || n === PM) && time.length > 0) {
				halfDay = n === PM ? 12 : 0;
				read.hasWrongTime = read.hasWrongTime || sign !== 0; // "2:30PM-4:30PM"
			} else if (month !== 0) {
				if (!hasNumber && named === 0) {
					read.start = starts[at];
				}
				named = month;
				read.months++;
				read.monthIndex = read.numbers.length;
				read.monthStart = starts[at];
				read.monthLength = length;
				if (isSymbol(i, MINUS)) {
					i++;
				}
			} else if (short && hasNumber && ZONE_WORDS.has(n)) {
				const offset = ZONE_WORDS.get(n);
				sign = offset < 0 ? -1 : 1;
				zoneHour = Math.abs(offset);
				zoneMinute = 0;
			} else if (hasNumber || kinds[i] === NUMBER) {
				return null; // unknown words are only skipped in front of the first number, and not next to it
			}
		} else if (isSign(at) && ((zoneHour === 0 && zoneMinute === 0) || time.length > 0)) {
			sign = n === PLUS ? 1 : -1;
			let value = 0;
			let length = 0;
			if (kinds[i] === NUMBER) {
				value = values[i];
				length = lengths[i];
				i++;
			}
			hasNumber = true;
			if (isSymbol(i, COLON)) {
				if (value > 99) {
					return null; // (the only case V8 accepts, with an offset that has overflown)
				}
				zoneHour = value;
				zoneMinute = -1;
			} else if (length === 1 || length === 2) {
				zoneHour = value;
				zoneMinute = 0;
			} else if (length === 3 || length === 4) {
				zoneHour = Math.floor(value / 100);
				zoneMinute = value % 100;
			} else {
				return null;
			}
		} else if ((isSign(at) || isSymbol(at, CLOSING)) && hasNumber) {
			return null;
		}
	}
	if (sign !== 0) {
		read.offset = sign * (Math.max(zoneHour, 0) * 3600 + Math.max(zoneMinute, 0) * 60);
		read.offsetMinutes = Math.max(zoneMinute, 0);
	}
	return setDate(read, named) && setTime(read, time, halfDay) ? read : null;
}

function withIsoDate(read) {
	const { numbers } = read;
	read.iso = true;
	read.year = numbers[0];
	read.month = numbers.length > 1 ? numbers[1] : 1;
	read.day = numbers.length > 2 ? numbers[2] : 1;
	return read;
}

/**
 * The time of the format of ECMAScript, which has to be complete and the end of the text.
 *
 * @param {DateText} read
 * @param {number} i - the token after the T
 * @param {Int32Array} kinds
 * @param {Int32Array} values
 * @param {Int32Array} lengths
 * @returns {DateText|null}
 */
function readIsoTime(read, i, kinds, values, lengths) {
	const isPair = (index, highest) => kinds[index] === NUMBER && lengths[index] === 2 && values[index] <= highest;
	const isSymbol = (index, symbol) => kinds[index] === SYMBOL && values[index] === symbol;
	if (!isPair(i, 24) || !isSymbol(i + 1, COLON) || !isPair(i + 2, 59)) {
		return null;
	}
	read.hour = values[i];
	read.minute = values[i + 2];
	let next = i + 3;
	if (isSymbol(next, COLON)) {
		if (!isPair(next + 1, 59)) {
			return null;
		}
		read.second = values[next + 1];
		next += 2;
		if (isSymbol(next, DOT)) {
			if (kinds[next + 1] !== NUMBER || (read.hour === 24 && values[next + 1] > 0)) {
				return null;
			}
			read.ms = milliseconds(values[next + 1], lengths[next + 1]);
			next += 2;
		}
	}
	if (read.hour === 24 && (read.minute > 0 || read.second > 0)) {
		return null;
	}
	if (kinds[next] === WORD && values[next] === Z && lengths[next] === 1) {
		read.offset = 0;
		next++;
	} else if (isSymbol(next, PLUS) || isSymbol(next, MINUS)) {
		const sign = values[next] === PLUS ? 1 : -1;
		let hour = values[next + 1];
		let minute;
		if (kinds[next + 1] === NUMBER && lengths[next + 1] === 4) {
			minute = hour % 100;
			hour = Math.floor(hour / 100);
			next += 2;
		} else if (isPair(next + 1, 23) && isSymbol(next + 2, COLON) && isPair(next + 3, 59)) {
			minute = values[next + 3];
			next += 4;
		} else {
			return null;
		}
		if (hour > 23 || minute > 59) {
			return null;
		}
		read.offset = sign * (hour * 3600 + minute * 60);
		read.offsetMinutes = minute;
	}
	return kinds[next] === END ? withIsoDate(read) : null;
}

/**
 * Which number is the year, the month and the day.
 *
 * @param {DateText} read
 * @param {number} named - the month when it has a name, else 0
 * @returns {boolean} false when there is no such date
 */
function setDate(read, named) {
	const { numbers } = read;
	const count = numbers.length;
	if (count === 0) {
		return false;
	}
	const first = numbers[0];
	const second = count > 1 ? numbers[1] : 1;
	const third = count > 2 ? numbers[2] : 1;
	const isDay = first >= 1 && first <= 31;
	let year = isDay ? third : first;
	if (named !== 0) {
		read.month = named;
		read.day = isDay ? first : second;
		year = isDay ? second : first;
	} else {
		read.month = isDay ? first : second;
		read.day = isDay ? second : third;
	}
	if (year >= 0 && year <= 99) {
		year += year <= 49 ? 2000 : 1900;
	}
	read.year = year;
	return read.month >= 1 && read.month <= 12 && read.day >= 1 && read.day <= 31;
}

/**
 * @param {DateText} read
 * @param {number[]} time - up to four numbers
 * @param {number} halfDay - 0: AM, 12: PM, -1: neither
 * @returns {boolean} false when there is no such time
 */
function setTime(read, time, halfDay) {
	const count = time.length;
	let hour = count > 0 ? time[0] : 0;
	const minute = count > 1 ? time[1] : 0;
	const second = count > 2 ? time[2] : 0;
	const ms = count > 3 ? time[3] : 0;
	if (halfDay !== -1) {
		if (hour > 12) {
			return false;
		}
		hour = (hour % 12) + halfDay;
	}
	if (minute > 59 || second > 59 || ms > 999 || hour > 24 || (hour === 24 && (minute > 0 || second > 0 || ms > 0))) {
		return false;
	}
	read.hour = hour;
	read.minute = minute;
	read.second = second;
	read.ms = ms;
	return true;
}

/**
 * The fields of a text as if it were UTC, in milliseconds. A day the month does not have rolls over.
 *
 * @param {DateText} read
 * @returns {number}
 */
function wallClockOfText(read) {
	const days = daysFromCivil(read.year, read.month - 1, read.day);
	return days * 86400000 + read.hour * 3600000 + read.minute * 60000 + read.second * 1000 + read.ms;
}

module.exports = { isWhiteSpaceCode, readDateText, wallClockOfText };
