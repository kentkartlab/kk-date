// Reads the texts no template of kk-date claims, the way V8's own Date parser does (Chrome, Node.js), but
// without asking the engine: the standard leaves these texts to each engine, and Hermes rejects most of them.

const { SPACE, OPENING, CLOSING, PLUS, DASH, DOT, ZERO, COLON, UPPER_A } = require('../core/characters');
const { isDigitCode } = require('../core/digits');
const { DAY_MS, HOUR_MS, MINUTE_MS } = require('../core/numbers');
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
const UTC_WORDS = new Set(['ut', 'utc', 'gmt'].map(wordKey));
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
const GAP = 4; // white space
const OTHER = 5; // a comment in parentheses, or any other character

// instead of the next token: the text is no date
const REJECTED = -1;

/**
 * @param {number} code
 * @returns {boolean} ECMAScript WhiteSpace or LineTerminator
 */
function isWhiteSpaceCode(code) {
	return (
		code === SPACE ||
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
const tokenKinds = new Int32Array(TOKEN_BUFFER_SIZE);
const tokenValues = new Int32Array(TOKEN_BUFFER_SIZE);
const tokenLengths = new Int32Array(TOKEN_BUFFER_SIZE);
const tokenStarts = new Int32Array(TOKEN_BUFFER_SIZE);

// (the parser takes the two line separators above ASCII for letters)
const isWordCode = (code) => code >= UPPER_A && (!isWhiteSpaceCode(code) || code === 0x2028 || code === 0x2029);

/**
 * The tokens of a text, by their index.
 *
 * @typedef {Object} Tokens
 * @property {Int32Array} kinds
 * @property {Int32Array} values
 * @property {Int32Array} lengths
 * @property {Int32Array} starts
 */

const sharedTokens = { kinds: tokenKinds, values: tokenValues, lengths: tokenLengths, starts: tokenStarts };
const ownTokens = (size) => ({
	kinds: new Int32Array(size),
	values: new Int32Array(size),
	lengths: new Int32Array(size),
	starts: new Int32Array(size),
});

function endOfWord(s, start, end) {
	let i = start;
	while (i < end && isWordCode(s.charCodeAt(i))) {
		i++;
	}
	return i;
}

// (comments can have others in them; one that does not end goes on to the end of the text)
function endOfComment(s, start, end) {
	let open = 0;
	let i = start;
	do {
		const code = s.charCodeAt(i++);
		open += code === OPENING ? 1 : code === CLOSING ? -1 : 0;
	} while (open > 0 && i < end);
	return i;
}

/**
 * wordKey() of a word in any case. No word of the parser has characters above ASCII, which do not fit into a key.
 *
 * @param {string} s
 * @param {number} start
 * @param {number} length
 * @returns {number} 0 for such a word
 */
function keyAt(s, start, length) {
	const first = s.charCodeAt(start);
	const second = length > 1 ? s.charCodeAt(start + 1) | 0x20 : 0;
	const third = length > 2 ? s.charCodeAt(start + 2) | 0x20 : 0;
	return (first | second | third) < 128 ? ((first | 0x20) << 16) | (second << 8) | third : 0;
}

/**
 * Splits a text into tokens, up to its first NUL character.
 *
 * @param {string} s
 * @returns {Tokens} valid until the next call
 */
function tokenize(s) {
	const tokens = s.length < TOKEN_BUFFER_SIZE ? sharedTokens : ownTokens(s.length + 1);
	const { kinds, values, lengths, starts } = tokens;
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
			while (i < n && s.charCodeAt(i) === ZERO) {
				i++;
			}
			for (let digits = 0; i < n && isDigitCode(s.charCodeAt(i)); digits++, i++) {
				if (digits < 9) {
					value = value * 10 + s.charCodeAt(i) - ZERO;
				}
			}
		} else if (c === COLON || c === DASH || c === PLUS || c === DOT || c === CLOSING) {
			kind = SYMBOL;
			value = c;
			i++;
		} else if (isWordCode(c)) {
			kind = WORD;
			i = endOfWord(s, i, n);
			value = keyAt(s, start, i - start);
		} else if (c === OPENING) {
			i = endOfComment(s, i, n);
		} else {
			kind = isWhiteSpaceCode(c) ? GAP : OTHER;
			i++;
		}
		kinds[count] = kind;
		values[count] = value;
		starts[count] = start;
		lengths[count++] = i - start;
	}
	kinds[count] = END;
	return tokens;
}

/**
 * The first three digits behind the point. (Not from the value of the token, which leaves out the zeros in front, like that of V8: Date makes
 * 0.123 seconds of ".012345678901".)
 *
 * @param {string} text
 * @param {number} start - of the digits
 * @param {number} length - of all digits
 * @returns {number}
 */
function milliseconds(text, start, length) {
	const value = +text.slice(start, start + Math.min(length, 3));
	return length === 1 ? value * 100 : length === 2 ? value * 10 : value;
}

/**
 * What a text says, before anything is made of it.
 *
 * @typedef {Object} DateText
 * @property {boolean} iso - the date time string format of ECMAScript
 * @property {number} year - with the century of a 2-digit year
 * @property {number} month - 1-12
 * @property {number} day - 1-31, also when the month does not have it
 * @property {boolean} hasTime
 * @property {number} hour - 0-24
 * @property {number} minute
 * @property {number} second
 * @property {number} ms
 * @property {number|null} offset - of its timezone, in seconds; null when it has none, and for a date alone
 * (which is UTC for ECMAScript when it is written like 2024-08-23)
 * @property {number} offsetMinutes - the minutes of the offset as they are written, 0-99; the most of them when it is written twice
 * @property {boolean} hasWrongTime - whether one of the numbers is behind a colon, too high for minutes or seconds ("10:15:2024"),
 * a part of the time or the offset is missing ("10::15", "10:") or has too many digits ("10:15:001"), a fraction is not one of seconds
 * ("10:15.5"), AM or PM is behind an offset ("2:30PM-4:30PM", a range), or something is said twice and differently ("AM PM",
 * "+03:00 -07:00")
 * @property {boolean} isYearBehindTime - whether the last number of the date is behind the time, and another one in front of it
 * @property {number} start - where the first number or month name of the text is
 * @property {number} months - how many month names the text has: the last one counts
 * @property {number} monthIndex - how many of the numbers are in front of it
 * @property {number} monthStart - where it is; -1 when the month is a number
 * @property {number} monthLength - the length of the word the month was read from; 0 when it is a number
 * @property {boolean} hasTwoMonths - whether nothing says which of two months its name is (see monthOfTwo() in text-rules.js)
 * @property {number[]} numbers - those the date was made of, in their order. Missing ones are filled in: a
 * lone "5" is May 1, 2001
 * @property {number[]} lengths - how many digits they have
 * @property {number[]} positions - where they are in the text
 */

/**
 * @returns {DateText} one that says nothing yet
 */
function emptyRead() {
	return {
		iso: false,
		year: 0,
		month: 0,
		day: 0,
		hasTime: false,
		hour: 0,
		minute: 0,
		second: 0,
		ms: 0,
		offset: null,
		offsetMinutes: 0,
		hasWrongTime: false,
		isYearBehindTime: false,
		start: 0,
		months: 0,
		monthIndex: 0,
		monthStart: -1,
		monthLength: 0,
		hasTwoMonths: false,
		numbers: [],
		lengths: [],
		positions: [],
	};
}

const isSymbolAt = ({ kinds, values }, index, symbol) => kinds[index] === SYMBOL && values[index] === symbol;
const isSignAt = ({ kinds, values }, index) => kinds[index] === SYMBOL && (values[index] === PLUS || values[index] === DASH);
const isZuluAt = ({ kinds, values, lengths }, index) => kinds[index] === WORD && values[index] === Z && lengths[index] === 1;

function addNumber(read, tokens, index, value) {
	read.numbers.push(value);
	read.lengths.push(tokens.lengths[index]);
	read.positions.push(tokens.starts[index]);
}

/**
 * The date of the format of ECMAScript, (YYYY|±YYYYYY)[-MM[-DD]], at the start of a text. When a text only starts like
 * it, the numbers read so far stay.
 *
 * @param {DateText} read
 * @param {Tokens} tokens
 * @returns {number} the token behind it, as -1 - token when the text is not in this format
 */
function readIsoDate(read, tokens) {
	const { kinds, values, lengths } = tokens;
	let i = 0;
	if (isSignAt(tokens, 0) && kinds[1] === NUMBER && lengths[1] === 6) {
		// (the year -000000 does not exist: it is dropped)
		if (values[0] === DASH && values[1] === 0) {
			return -1 - 2;
		}
		addNumber(read, tokens, 1, values[0] === DASH ? -values[1] : values[1]);
		i = 2;
	} else if (kinds[0] === NUMBER && lengths[0] === 4) {
		addNumber(read, tokens, 0, values[0]);
		i = 1;
	} else {
		return -1;
	}
	while (read.numbers.length < 3 && isSymbolAt(tokens, i, DASH)) {
		i++;
		const highest = read.numbers.length === 1 ? 12 : 31;
		if (kinds[i] !== NUMBER || lengths[i] !== 2 || values[i] < 1 || values[i] > highest) {
			return -1 - i;
		}
		addNumber(read, tokens, i, values[i]);
		i++;
	}
	return i;
}

// What a text in no format has said so far, next to the numbers of the date
class LooseText {
	constructor(text, tokens, read, monthOfWord) {
		this.text = text;
		this.tokens = tokens;
		this.kinds = tokens.kinds;
		this.values = tokens.values;
		this.lengths = tokens.lengths;
		this.starts = tokens.starts;
		this.read = read;
		this.monthOfWord = monthOfWord;
		this.hasNumber = read.numbers.length > 0;
		this.named = 0; // the month, from its name
		this.halfDay = -1; // 0: AM, 12: PM
		this.time = [0, 0, 0, 0]; // hour, minute, second, millisecond
		this.timeLength = 0; // how many of them the text has
		this.numbersInFront = 0; // of the date, in front of the time
		this.sign = 0;
		this.zoneHour = -1;
		this.zoneMinute = -1;
		this.isZoneBehindTime = false; // whether a timezone or an offset is behind a part of the time
		this.saidOffset = null; // of the timezone in front of this one, in seconds
	}

	// Whether a number can be the next one of the time
	isExpected(n) {
		const count = this.timeLength;
		return count === 1 || count === 2 ? n <= 59 : count === 3 && n <= 999;
	}

	addTime(n) {
		if (this.timeLength === 0) {
			this.numbersInFront = this.read.numbers.length;
		}
		this.time[this.timeLength++] = n;
	}

	endTime(n) {
		if (this.timeLength < 4) {
			this.addTime(n); // (what follows milliseconds is dropped)
		}
		this.timeLength = 4;
	}

	// The number `at` is a part of the time or the offset: it has up to so many digits, and another number behind its colon
	notePart(at, digits) {
		if (this.lengths[at] > digits || (isSymbolAt(this.tokens, at + 1, COLON) && !this.isNumberNext(at + 2))) {
			this.read.hasWrongTime = true;
		}
	}

	// Whether the next token is a number, apart from white space and comments
	isNumberNext(at) {
		const { kinds, starts, text } = this;
		let next = at;
		while (kinds[next] === GAP || (kinds[next] === OTHER && text.charCodeAt(starts[next]) === OPENING)) {
			next++;
		}
		return kinds[next] === NUMBER;
	}

	// The timezone read so far is complete. A second one has to be the same, as in "-0500 EST", which Go prints
	noteZone() {
		const offset = this.sign * (Math.max(this.zoneHour, 0) * 3600 + Math.max(this.zoneMinute, 0) * 60);
		if (this.saidOffset !== null && this.saidOffset !== offset) {
			this.read.hasWrongTime = true;
		}
		this.read.offsetMinutes = Math.max(this.read.offsetMinutes, this.zoneMinute); // ("+0060 +01:00")
		this.saidOffset = offset;
	}

	// Whether the sign `at` belongs to the word in front of it: "GMT+3", "UTC +03:00"
	isBehindUtc(at) {
		const { kinds, values } = this;
		let before = at - 1;
		while (kinds[before] === GAP) {
			before--;
		}
		return kinds[before] === WORD && UTC_WORDS.has(values[before]);
	}

	// The first number or month name of the text begins here
	noteStart(at) {
		if (!this.hasNumber && this.named === 0) {
			this.read.start = this.starts[at];
		}
	}

	/*
	 * Each of these reads the token `at`, and those behind it that belong to it. They return the next one, or REJECTED.
	 */

	readNumber(at) {
		const { tokens } = this;
		this.noteStart(at);
		this.hasNumber = true;
		if (isSymbolAt(tokens, at + 1, COLON)) {
			return this.readHourOrMinute(at);
		}
		// a point after a number is skipped, unless it is the one in front of milliseconds
		const hasPoint = isSymbolAt(tokens, at + 1, DOT);
		if (hasPoint && this.isExpected(this.values[at])) {
			this.notePart(at, 2);
			this.read.hasWrongTime = this.read.hasWrongTime || this.timeLength !== 2; // "10:15.5", "10:15:20:12.9"
			this.addTime(this.values[at]);
			if (this.kinds[at + 2] !== NUMBER) {
				return REJECTED;
			}
			this.endTime(milliseconds(this.text, this.starts[at + 2], this.lengths[at + 2]));
			return at + 3;
		}
		return this.readLastNumber(at, hasPoint ? at + 2 : at + 1);
	}

	// a number in front of a colon
	readHourOrMinute(at) {
		const { tokens } = this;
		this.notePart(at, 2);
		if (isSymbolAt(tokens, at + 2, COLON)) {
			if (this.timeLength > 0) {
				return REJECTED;
			}
			this.addTime(this.values[at]);
			this.addTime(0);
			return at + 3;
		}
		if (this.timeLength === 4) {
			return REJECTED;
		}
		this.addTime(this.values[at]);
		return isSymbolAt(tokens, at + 2, DOT) ? at + 3 : at + 2;
	}

	// a number with no colon behind it: the minutes of an offset, the end of the time, or a part of the date
	readLastNumber(at, next) {
		const { tokens, read } = this;
		const { kinds, values } = this;
		const n = values[at];
		if (this.zoneHour !== -1 && this.zoneMinute === -1 && n <= 59) {
			this.notePart(at, 2);
			this.zoneMinute = n;
			return next;
		}
		if (this.isExpected(n)) {
			this.notePart(at, this.timeLength === 3 ? 3 : 2);
			this.endTime(n);
			return kinds[next] === END || kinds[next] === GAP || isSignAt(tokens, next) || isZuluAt(tokens, next) ? next : REJECTED;
		}
		if (read.numbers.length === 3) {
			return REJECTED;
		}
		read.isYearBehindTime = this.timeLength > 0 && this.numbersInFront > 0;
		addNumber(read, tokens, at, n);
		if (n > 59 && at > 1 && isSymbolAt(tokens, at - 1, COLON) && kinds[at - 2] === NUMBER) {
			read.hasWrongTime = true;
		}
		return isSymbolAt(tokens, next, DASH) ? next + 1 : next;
	}

	readWord(at) {
		const { read } = this;
		const n = this.values[at];
		const isShort = this.lengths[at] <= 3;
		if (isShort && (n === AM || n === PM) && this.timeLength > 0) {
			const halfDay = n === PM ? 12 : 0;
			// "2:30PM-4:30PM", "2:30 AM PM" (but "UTC 2:30 PM" is a time)
			read.hasWrongTime = read.hasWrongTime || this.isZoneBehindTime || (this.halfDay !== -1 && this.halfDay !== halfDay);
			this.halfDay = halfDay;
			return at + 1;
		}
		const month = this.monthAt(at);
		if (month !== 0) {
			return this.readMonth(at, month);
		}
		const offset = isShort && this.hasNumber ? ZONE_WORDS.get(n) : undefined;
		if (offset !== undefined) {
			if (this.sign !== 0) {
				this.noteZone();
			}
			this.sign = offset < 0 ? -1 : 1;
			this.isZoneBehindTime = this.isZoneBehindTime || this.timeLength > 0;
			this.zoneHour = Math.abs(offset);
			this.zoneMinute = 0;
			return at + 1;
		}
		// unknown words are only skipped in front of the first number, and not next to it
		return this.hasNumber || this.kinds[at + 1] === NUMBER ? REJECTED : at + 1;
	}

	monthAt(at) {
		const { lengths, values, starts } = this;
		const length = lengths[at];
		const month = length >= 3 ? (MONTH_WORDS.get(values[at]) ?? 0) : 0;
		if (month === 0 || length === 3 || this.monthOfWord === undefined) {
			return month;
		}
		return this.monthOfWord(this.text.slice(starts[at], starts[at] + length), month);
	}

	readMonth(at, month) {
		const { tokens, read } = this;
		this.noteStart(at);
		this.named = month;
		read.months++;
		read.monthIndex = read.numbers.length;
		read.monthStart = this.starts[at];
		read.monthLength = this.lengths[at];
		return isSymbolAt(tokens, at + 1, DASH) ? at + 2 : at + 1;
	}

	readSymbol(at) {
		const { tokens } = this;
		const isSign = isSignAt(tokens, at);
		if (isSign && ((this.zoneHour === 0 && this.zoneMinute === 0) || this.timeLength > 0)) {
			return this.readOffset(at);
		}
		if (this.values[at] === COLON && this.timeLength > 0) {
			this.read.hasWrongTime = true; // "10:15:20.5:"
		}
		return (isSign || this.values[at] === CLOSING) && this.hasNumber ? REJECTED : at + 1;
	}

	readOffset(at) {
		const { tokens } = this;
		const hasDigits = this.kinds[at + 1] === NUMBER;
		const value = hasDigits ? this.values[at + 1] : 0;
		const length = hasDigits ? this.lengths[at + 1] : 0;
		const next = hasDigits ? at + 2 : at + 1;
		if (this.sign !== 0 && !this.isBehindUtc(at)) {
			this.noteZone();
		}
		this.sign = this.values[at] === PLUS ? 1 : -1;
		this.isZoneBehindTime = this.isZoneBehindTime || this.timeLength > 0;
		if (isSymbolAt(tokens, next, COLON)) {
			if (value > 99) {
				return REJECTED; // (the only case V8 accepts, with an offset that has overflown)
			}
			this.notePart(at + 1, hasDigits ? 2 : 0); // ("+:30" has no hours)
			this.zoneHour = value;
			this.zoneMinute = -1;
			return next + 1;
		}
		if (length === 1 || length === 2) {
			this.zoneHour = value;
			this.zoneMinute = 0;
		} else if (length === 3 || length === 4) {
			this.zoneHour = Math.floor(value / 100);
			this.zoneMinute = value % 100;
		} else {
			return REJECTED;
		}
		return next;
	}

	// The date, the time and the offset of all that was read
	finish() {
		const { read } = this;
		if (this.sign !== 0) {
			this.noteZone();
			read.offset = this.saidOffset;
		}
		read.hasTime = this.timeLength > 0;
		return setDate(read, this.named) && setTime(read, this.time, this.halfDay) ? read : null;
	}
}

/**
 * Reads the date time string format of ECMAScript first, (YYYY|±YYYYYY)[-MM[-DD]][THH:mm[:ss[.s+]][Z|±hh:mm|±hhmm]], and
 * everything else as numbers and words in almost any order.
 *
 * @param {string} text
 * @param {(word: string, month: number) => number} [monthOfWord] - decides about the words V8 takes for a month
 * because of their first three letters ("Marketing"): it gets such a word and that month, and returns the month
 * the word names, or 0 for one that is like any other word. Not asked about words of three letters. It must not read a text itself (see
 * tokenize)
 * @returns {DateText|null} null for a text V8 rejects
 */
function readDateText(text, monthOfWord) {
	const tokens = tokenize(text);
	const { kinds, values } = tokens;
	const read = emptyRead();
	const behindDate = readIsoDate(read, tokens);
	if (behindDate >= 0 && kinds[behindDate] === WORD && values[behindDate] === T) {
		return readIsoTime(read, behindDate + 1, tokens, text);
	}
	if (behindDate >= 0 && kinds[behindDate] === END) {
		return withIsoDate(read);
	}
	const loose = new LooseText(text, tokens, read, monthOfWord);
	let at = behindDate >= 0 ? behindDate : -1 - behindDate;
	while (kinds[at] !== END) {
		switch (kinds[at]) {
			case NUMBER:
				at = loose.readNumber(at);
				break;
			case WORD:
				at = loose.readWord(at);
				break;
			case SYMBOL:
				at = loose.readSymbol(at);
				break;
			default:
				at++;
		}
		if (at === REJECTED) {
			return null;
		}
	}
	return loose.finish();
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
 * @param {Tokens} tokens
 * @param {string} text
 * @returns {DateText|null}
 */
function readIsoTime(read, i, tokens, text) {
	const { kinds, values, lengths } = tokens;
	const isPair = (index, highest) => kinds[index] === NUMBER && lengths[index] === 2 && values[index] <= highest;
	const isSymbol = (index, symbol) => isSymbolAt(tokens, index, symbol);
	if (!isPair(i, 24) || !isSymbol(i + 1, COLON) || !isPair(i + 2, 59)) {
		return null;
	}
	read.hasTime = true;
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
			read.ms = milliseconds(text, tokens.starts[next + 1], lengths[next + 1]);
			next += 2;
		}
	}
	if (read.hour === 24 && (read.minute > 0 || read.second > 0)) {
		return null;
	}
	if (isZuluAt(tokens, next)) {
		read.offset = 0;
		next++;
	} else if (isSymbol(next, PLUS) || isSymbol(next, DASH)) {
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
 * @param {number[]} time - hour, minute, second and millisecond; 0 for one the text does not have
 * @param {number} halfDay - 0: AM, 12: PM, -1: neither
 * @returns {boolean} false when there is no such time
 */
function setTime(read, time, halfDay) {
	let hour = time[0];
	const minute = time[1];
	const second = time[2];
	const ms = time[3];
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
 * The fields of a text as if it were UTC, in milliseconds. (Whether its month has the day is asked by checkDay() in capture.js.)
 *
 * @param {DateText} read
 * @returns {number}
 */
function wallClockOfText(read) {
	const days = daysFromCivil(read.year, read.month - 1, read.day);
	return days * DAY_MS + read.hour * HOUR_MS + read.minute * MINUTE_MS + read.second * 1000 + read.ms;
}

module.exports = { isWhiteSpaceCode, readDateText, wallClockOfText };
