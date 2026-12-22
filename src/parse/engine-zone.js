// How the engine's own Date parser reads the zone of a string (mirrors V8's DateParser).

const { isDigitCode } = require('../core/digits');

// How the engine's Date parser reads the zone of a string it accepts (see nativeZoneKind).
const ZONE_NONE = 0; // no zone: read as local time (a naive wall clock)
const ZONE_EXPLICIT = 1; // own offset or zone name: an absolute instant
const ZONE_UTC_DATE = 2; // ES5 date-only form ('2024', '2024-01'): read as UTC midnight by ECMA-262

// ES5 Date Time String Format as the engine accepts it, plus its ±hhmm extension:
// (YYYY|±YYYYYY)[-MM[-DD]][THH:mm[:ss[.s+]][Z|±hh:mm|±hhmm]]
const ES5_DATE_TIME_REGEX = /^(?:[+-]\d{6}|\d{4})(?:-(\d{2})(?:-(\d{2}))?)?(?:([Tt])\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?([Zz]|[+-]\d{2}:?\d{2})?)?$/;

// Words of the engine's legacy date parser, keyed by their first three characters with the ASCII
// case bit set (c0 << 16 | c1 << 8 | c2, 0 for a shorter word): time zone names with their offset
// in hours, and month names (longer words allowed).
const wordKey = (word) => (word.charCodeAt(0) << 16) | ((word.charCodeAt(1) || 0) << 8) | (word.charCodeAt(2) || 0);
const LEGACY_ZONE_WORDS = new Map(
	[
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
	].map(([word, offset]) => [wordKey(word), offset]),
);
const LEGACY_MONTH_WORDS = new Set(['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].map(wordKey));
const TOKEN_END = 0;
const TOKEN_NUMBER = 1;
const TOKEN_SYMBOL = 2;
const TOKEN_ZONE = 3;
const TOKEN_MONTH = 4;
const TOKEN_OTHER = 5;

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

/**
 * Tokens of the engine's legacy date parser (V8 DateStringTokenizer) into the given buffers:
 * numbers (value of the first nine significant digits — leading zeros are skipped — and the
 * length), the symbols : - + . ), words (characters from 'A' up; zone names carry their offset in
 * hours), and everything else (whitespace, parenthesised comments, other characters) as ignorable
 * tokens. Ends with TOKEN_END.
 *
 * @param {string} s - text up to (not including) any NUL character
 * @param {Int32Array} kinds
 * @param {Int32Array} values
 * @param {Int32Array} lengths
 */
function tokenizeLegacyDate(s, kinds, values, lengths) {
	const n = s.length;
	const token_kinds = kinds;
	const token_values = values;
	const token_lengths = lengths;
	let count = 0;
	let i = 0;
	while (i < n) {
		const c = s.charCodeAt(i);
		let kind = TOKEN_OTHER;
		let value = 0;
		const start = i;
		if (c >= 48 && c <= 57) {
			while (i < n && s.charCodeAt(i) === 48) {
				i++;
			}
			let digits = 0;
			while (i < n && isDigitCode(s.charCodeAt(i))) {
				if (digits < 9) {
					value = value * 10 + s.charCodeAt(i) - 48;
				}
				digits++;
				i++;
			}
			kind = TOKEN_NUMBER;
		} else if (c === 58 || c === 45 || c === 43 || c === 46 || c === 41) {
			kind = TOKEN_SYMBOL;
			value = c;
			i++;
		} else if (c >= 65 && !isWhiteSpaceCode(c)) {
			while (i < n && s.charCodeAt(i) >= 65 && !isWhiteSpaceCode(s.charCodeAt(i))) {
				i++;
			}
			// the engine compares the first three characters with the ASCII case bit set
			const length = i - start;
			const key = ((c | 0x20) << 16) | (length > 1 ? (s.charCodeAt(start + 1) | 0x20) << 8 : 0) | (length > 2 ? s.charCodeAt(start + 2) | 0x20 : 0);
			if (length <= 3 && LEGACY_ZONE_WORDS.has(key)) {
				kind = TOKEN_ZONE;
				value = LEGACY_ZONE_WORDS.get(key);
			} else if (length >= 3 && LEGACY_MONTH_WORDS.has(key)) {
				kind = TOKEN_MONTH;
			}
		} else if (c === 40) {
			// parenthesised comment, skipped as a whole
			let balance = 0;
			do {
				const d = s.charCodeAt(i);
				if (d === 41) {
					balance--;
				} else if (d === 40) {
					balance++;
				}
				i++;
			} while (balance > 0 && i < n);
		} else {
			i++;
		}
		token_kinds[count] = kind;
		token_values[count] = value;
		token_lengths[count] = i - start;
		count++;
	}
	token_kinds[count] = TOKEN_END;
}

/**
 * Whether the engine's legacy date parser (V8 DateParser, non-ES5 strings) reads a zone from a
 * string it accepts: a zone name after a number, or a sign after a time or after a UTC name
 * ("GMT+3", "10:00 PM -0500", "22:00 +3"). Mirrors the parser's state machine as far as the zone
 * depends on it (a '-' right after a date number or month name is a separator, not a sign).
 *
 * @param {string} s
 * @returns {number} ZONE_EXPLICIT or ZONE_NONE
 */
function legacyZoneKind(s) {
	const shared = s.length < TOKEN_BUFFER_SIZE;
	const kinds = shared ? token_kinds : new Int32Array(s.length + 1);
	const values = shared ? token_values : new Int32Array(s.length + 1);
	const lengths = shared ? token_lengths : new Int32Array(s.length + 1);
	tokenizeLegacyDate(s, kinds, values, lengths);
	let i = 0;
	let hasReadNumber = false;
	// The engine first reads an ES5 date prefix — (±YYYYYY|YYYY)[-MM[-DD]] — and hands the rest to
	// its legacy rules with the year already read; a part it rejects is read again by those rules.
	if (kinds[0] === TOKEN_SYMBOL && (values[0] === 43 || values[0] === 45)) {
		if (kinds[1] === TOKEN_NUMBER && lengths[1] === 6) {
			// the year -000000 is rejected after being read: it is dropped, not re-read
			i = 2;
			hasReadNumber = !(values[0] === 45 && values[1] === 0);
		}
	} else if (kinds[0] === TOKEN_NUMBER && lengths[0] === 4) {
		i = 1;
		hasReadNumber = true;
	}
	if (hasReadNumber && kinds[i] === TOKEN_SYMBOL && values[i] === 45) {
		i++;
		if (kinds[i] === TOKEN_NUMBER && lengths[i] === 2 && values[i] >= 1 && values[i] <= 12) {
			i++;
			if (kinds[i] === TOKEN_SYMBOL && values[i] === 45) {
				i++;
				if (kinds[i] === TOKEN_NUMBER && lengths[i] === 2 && values[i] >= 1 && values[i] <= 31) {
					i++;
				}
			}
		}
	}
	// time components read so far (4 once the time is final); zone hour/minute (-1: none)
	let timeIndex = 0;
	let zoneSet = false;
	let zoneHour = -1;
	let zoneMinute = -1;
	for (let kind = kinds[i++]; kind !== TOKEN_END; kind = kinds[i++]) {
		if (kind === TOKEN_NUMBER) {
			hasReadNumber = true;
			const n = values[i - 1];
			const timeExpecting = timeIndex === 1 || timeIndex === 2 ? n <= 59 : timeIndex === 3 && n <= 999;
			if (kinds[i] === TOKEN_SYMBOL && values[i] === 58) {
				i++;
				if (kinds[i] === TOKEN_SYMBOL && values[i] === 58) {
					i++;
					timeIndex += 2;
				} else {
					timeIndex++;
					if (kinds[i] === TOKEN_SYMBOL && values[i] === 46) {
						i++;
					}
				}
			} else {
				// a following '.' is consumed even when the time does not expect this number
				const dot = kinds[i] === TOKEN_SYMBOL && values[i] === 46;
				if (dot) {
					i++;
				}
				if (dot && timeExpecting) {
					timeIndex = 4; // seconds and milliseconds end the time
					i++;
				} else if (zoneHour !== -1 && zoneMinute === -1 && n <= 59) {
					zoneMinute = n;
				} else if (timeExpecting) {
					timeIndex = 4;
				} else if (kinds[i] === TOKEN_SYMBOL && values[i] === 45) {
					i++; // a '-' after a date number is a separator
				}
			}
		} else if (kind === TOKEN_ZONE && hasReadNumber) {
			zoneSet = true;
			zoneHour = Math.abs(values[i - 1]);
			zoneMinute = 0;
		} else if (kind === TOKEN_MONTH) {
			if (kinds[i] === TOKEN_SYMBOL && values[i] === 45) {
				i++;
			}
		} else if (kind === TOKEN_SYMBOL && (values[i - 1] === 43 || values[i - 1] === 45) && ((zoneHour === 0 && zoneMinute === 0) || timeIndex !== 0)) {
			zoneSet = true;
			let value = 0;
			let length = 0;
			if (kinds[i] === TOKEN_NUMBER) {
				value = values[i];
				length = lengths[i];
				i++;
			}
			hasReadNumber = true;
			if (kinds[i] === TOKEN_SYMBOL && values[i] === 58) {
				zoneHour = value;
				zoneMinute = -1;
			} else if (length === 1 || length === 2) {
				zoneHour = value;
				zoneMinute = 0;
			} else {
				zoneHour = Math.floor(value / 100);
				zoneMinute = value % 100;
			}
		}
	}
	return zoneSet ? ZONE_EXPLICIT : ZONE_NONE;
}

/**
 * How the engine's Date parser reads the zone of a string it parsed successfully: an ES5 date-time
 * with Z/offset or a legacy string with a zone name or offset is ZONE_EXPLICIT (absolute), an ES5
 * date-only form is ZONE_UTC_DATE (the engine reads it as UTC midnight), anything else ZONE_NONE
 * (local time).
 *
 * @param {string} input
 * @returns {number}
 */
function nativeZoneKind(text) {
	// the engine reads a string up to its first NUL character
	const nul = text.indexOf('\u0000');
	const input = nul === -1 ? text : text.slice(0, nul);
	// Cheap exact answers first. Without a letter (or other character from 'A' up) and without a
	// sign there is neither a zone name nor an offset: only a bare 4-digit year ("2024") is then an
	// ES5 date-only form. A zone name as the last word, after a number, always sets the zone —
	// unless a parenthesis opens a comment, which may run to the end and swallow it.
	let i = input.length - 1;
	let letters = false;
	let parenthesis = false;
	for (let k = 0; k <= i; k++) {
		const c = input.charCodeAt(k);
		if (c >= 65 || c === 43 || c === 45) {
			letters = true;
		} else if (c === 40) {
			parenthesis = true;
		}
	}
	if (!letters) {
		return input.length === 4 && ES5_DATE_TIME_REGEX.test(input) ? ZONE_UTC_DATE : ZONE_NONE;
	}
	while (!parenthesis && i >= 0 && isWhiteSpaceCode(input.charCodeAt(i))) {
		i--;
	}
	let wordStart = i;
	while (wordStart >= 0 && input.charCodeAt(wordStart) >= 65 && !isWhiteSpaceCode(input.charCodeAt(wordStart))) {
		wordStart--;
	}
	const wordLength = i - wordStart;
	if (!parenthesis && wordLength >= 1 && wordLength <= 3) {
		const c0 = input.charCodeAt(wordStart + 1) | 0x20;
		const key =
			(c0 << 16) |
			(wordLength > 1 ? (input.charCodeAt(wordStart + 2) | 0x20) << 8 : 0) |
			(wordLength > 2 ? input.charCodeAt(wordStart + 3) | 0x20 : 0);
		if (LEGACY_ZONE_WORDS.has(key)) {
			for (let k = wordStart; k >= 0; k--) {
				if (isDigitCode(input.charCodeAt(k))) {
					return ZONE_EXPLICIT;
				}
			}
		}
	}
	const es5 = input.startsWith('-000000') ? null : ES5_DATE_TIME_REGEX.exec(input);
	// an out-of-range month or day (or the year -000000) makes the engine continue with its legacy parser
	if (es5 !== null && (es5[1] === undefined || (+es5[1] >= 1 && +es5[1] <= 12)) && (es5[2] === undefined || (+es5[2] >= 1 && +es5[2] <= 31))) {
		if (es5[4] !== undefined) {
			return ZONE_EXPLICIT;
		}
		return es5[3] === undefined ? ZONE_UTC_DATE : ZONE_NONE;
	}
	return legacyZoneKind(input);
}

/**
 * The text of a naive date string as the engine's parser reads it, ready for a zone to be
 * appended: cut at the first NUL character (where the engine stops) and with a parenthesised
 * comment that is still open at the end closed (it would swallow anything appended).
 *
 * @param {string} text
 * @returns {string}
 */
function closedEngineText(text) {
	const nul = text.indexOf('\u0000');
	const s = nul === -1 ? text : text.slice(0, nul);
	const n = s.length;
	let open = 0;
	let i = 0;
	while (i < n) {
		if (s.charCodeAt(i) !== 40) {
			i++;
			continue;
		}
		// '(' always starts a comment (it is part of no other token); it runs to the matching ')'
		let balance = 0;
		do {
			const c = s.charCodeAt(i);
			if (c === 41) {
				balance--;
			} else if (c === 40) {
				balance++;
			}
			i++;
		} while (balance > 0 && i < n);
		open = balance;
	}
	return open > 0 ? s + ')'.repeat(open) : s;
}

/**
 * True when a date string carries its own UTC offset / zone, i.e. denotes an absolute instant
 * that must never be reinterpreted in the global timezone. Only meaningful for strings the
 * engine's Date parser accepts.
 *
 * @param {string} input
 * @returns {boolean}
 */
function hasExplicitZone(input) {
	// Fast path for the common ISO 8601 form "YYYY-MM-DDT…d:dd±hh:mm" (the engine reads a string of
	// this shape with its ES5 parser, so nothing but the trailing offset can be a zone).
	const len = input.length;
	const sign = input.charCodeAt(len - 6);
	if (
		input.charCodeAt(4) === 45 &&
		input.charCodeAt(7) === 45 &&
		(input.charCodeAt(10) | 0x20) === 116 &&
		(sign === 43 || sign === 45) &&
		input.charCodeAt(len - 3) === 58 &&
		input.charCodeAt(len - 9) === 58 &&
		isDigitCode(input.charCodeAt(len - 1)) &&
		isDigitCode(input.charCodeAt(len - 2)) &&
		isDigitCode(input.charCodeAt(len - 4)) &&
		isDigitCode(input.charCodeAt(len - 5)) &&
		isDigitCode(input.charCodeAt(len - 7)) &&
		isDigitCode(input.charCodeAt(len - 8)) &&
		isDigitCode(input.charCodeAt(len - 10))
	) {
		return true;
	}
	return nativeZoneKind(input) === ZONE_EXPLICIT;
}

module.exports = { ZONE_NONE, ZONE_EXPLICIT, ZONE_UTC_DATE, nativeZoneKind, closedEngineText, hasExplicitZone };
