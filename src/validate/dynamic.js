// Validators compiled from any display-token template.

const { asString } = require('../core/digits');
const { ZERO } = require('../core/characters');
const { boundedSet } = require('../core/bounded-set');
const { getDayOfWeek, isRealDate, isoWeeksInYear, localeWeeksInYear } = require('../calendar/fields');
const { composed, foldName, irregularNamesIn, isNameOfForm, canBeWeekday, getMonthNumber, isMinWeekday } = require('../locale/names');
const { irregularMinWeekdays } = require('../locale/printed-names');
const { checkHour } = require('./numeric');
const { isAmbiguous, matchParts } = require('./ambiguous');
const { tokensOf } = require('../format/compile');
const { global_config } = require('../../constants');

/*
 * ---------------------------------------------------------------------------
 * Dynamic template validation: compiles any display-token template (the same
 * moment/dayjs vocabulary the formatter accepts, see formatTokenRegex) into
 * an anchored RegExp plus semantic slots for the post-match checks. This is
 * what lets the static isValid accept arbitrary templates beyond the
 * predefined format_types_regex table. Templates with no recognizable token
 * keep throwing 'Invalid template !'.
 * ---------------------------------------------------------------------------
 */

const ORDINAL_SUFFIX_ALTS = 'st|nd|rd|th|\\.|er|ème|te|º|ª|-й|वां|日|일|z|день';
const ORDINAL_SUFFIX_SRC = `(?:${ORDINAL_SUFFIX_ALTS})?`;
// Captures the (possibly empty) suffix so strict mode can require it on Do, like moment.
const ORDINAL_SUFFIX_CAPTURE = `(${ORDINAL_SUFFIX_ALTS})?`;
const NAME_TOKEN_SRC = '([\\p{L}\\p{M}.]+)';

// token -> { src: pattern, kind: semantic slot ('' = shape-only), ordinal: src carries a second
// group capturing the ordinal suffix, zeroless: strict mode rejects a zero-padded two-digit value
// (moment 2.30 strict: match1to2NoLeadingZero / match1to2HasZero) }
const validatorTokenMap = {
	YYYY: { src: '(\\d{4})', kind: 'year' },
	YY: { src: '(\\d{2})', kind: 'shortYear' },
	MMMM: { src: NAME_TOKEN_SRC, kind: 'monthName' },
	MMM: { src: NAME_TOKEN_SRC, kind: 'monthName' },
	MM: { src: '(0[1-9]|1[0-2])', kind: 'month' },
	Mo: { src: `(0?[1-9]|1[0-2])${ORDINAL_SUFFIX_SRC}`, kind: 'month' },
	M: { src: '(0?[1-9]|1[0-2])', kind: 'month', zeroless: true },
	Qo: { src: `([1-4])${ORDINAL_SUFFIX_SRC}`, kind: '' },
	Q: { src: '([1-4])', kind: '' },
	DDDD: { src: '(\\d{3})', kind: 'doy' },
	DDDo: { src: `([1-9]\\d{0,2})${ORDINAL_SUFFIX_SRC}`, kind: 'doy' },
	DDD: { src: '([1-9]\\d{0,2})', kind: 'doy' },
	Do: { src: `(0?[1-9]|[12]\\d|3[01])${ORDINAL_SUFFIX_CAPTURE}`, kind: 'day', ordinal: true, zeroless: true },
	DD: { src: '(0[1-9]|[12]\\d|3[01])', kind: 'day' },
	D: { src: '(0?[1-9]|[12]\\d|3[01])', kind: 'day', zeroless: true },
	dddd: { src: NAME_TOKEN_SRC, kind: 'weekdayName' },
	ddd: { src: NAME_TOKEN_SRC, kind: 'weekdayName' },
	dd: { src: NAME_TOKEN_SRC, kind: 'weekdayName' },
	do: { src: `([0-6])${ORDINAL_SUFFIX_SRC}`, kind: '' },
	d: { src: '([0-6])', kind: 'weekdayNumber' },
	E: { src: '([1-7])', kind: '' },
	e: { src: '([0-6])', kind: '' },
	wo: { src: `([1-9]|[1-4]\\d|5[0-3])${ORDINAL_SUFFIX_SRC}`, kind: 'week' },
	ww: { src: '(0[1-9]|[1-4]\\d|5[0-3])', kind: 'week' },
	w: { src: '([1-9]|[1-4]\\d|5[0-3])', kind: 'week' },
	Wo: { src: `([1-9]|[1-4]\\d|5[0-3])${ORDINAL_SUFFIX_SRC}`, kind: 'isoWeek' },
	WW: { src: '(0[1-9]|[1-4]\\d|5[0-3])', kind: 'isoWeek' },
	W: { src: '([1-9]|[1-4]\\d|5[0-3])', kind: 'isoWeek' },
	gggg: { src: '(\\d{4})', kind: 'weekYear' },
	gg: { src: '(\\d{2})', kind: '' },
	GGGG: { src: '(\\d{4})', kind: 'isoWeekYear' },
	GG: { src: '(\\d{2})', kind: '' },
	HH: { src: '(\\d{2})', kind: 'hour' },
	H: { src: '(\\d{1,2})', kind: 'hour', zeroless: true },
	hh: { src: '(0[1-9]|1[0-2])', kind: '' },
	h: { src: '(0?[1-9]|1[0-2])', kind: '', zeroless: true },
	kk: { src: '(0[1-9]|1\\d|2[0-4])', kind: '' },
	k: { src: '([1-9]|1\\d|2[0-4])', kind: '' },
	mm: { src: '([0-5]\\d)', kind: 'minute' },
	m: { src: '([0-5]?\\d)', kind: 'minute', zeroless: true },
	ss: { src: '([0-5]\\d)', kind: 'second' },
	s: { src: '([0-5]?\\d)', kind: 'second', zeroless: true },
	SSS: { src: '(\\d{3})', kind: 'ms' },
	// moment parses the meridiem case-insensitively for both tokens, with optional dots and an
	// optional "m": "10:00 pm", "10:00 P", "10:00 p.m." all match "hh:mm A"
	A: { src: '([AaPp]\\.?[Mm]?\\.?)', kind: '' },
	a: { src: '([AaPp]\\.?[Mm]?\\.?)', kind: '' },
	X: { src: '([+-]?\\d{1,13}(?:\\.\\d{1,3})?)', kind: '' },
	x: { src: '([+-]?\\d{1,16})', kind: '' },
	zzz: { src: '([\\p{L}\\p{M} ]+)', kind: '' },
	zz: { src: '([\\p{L}\\p{M}+\\-:\\d]+)', kind: '' },
	z: { src: '([\\p{L}\\p{M}+\\-:\\d]+)', kind: '' },
	// moment takes every notation for both tokens
	ZZ: { src: '([+-]\\d{2}(?::?\\d{2})?|Z)', kind: 'offset' },
	Z: { src: '([+-]\\d{2}(?::?\\d{2})?|Z)', kind: 'offset' },
};

function escapeForRegex(text) {
	return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const WHITE_SPACE_REGEX = /^\s$/;

/**
 * A pattern for a name in any case, with any white space between its words. (The i flag would also ignore the case of the
 * literal text and of the other tokens of a template.)
 *
 * @param {string} name
 * @returns {string}
 */
function anyCase(name) {
	let src = '';
	for (const character of name) {
		const lower = character.toLowerCase();
		const upper = character.toUpperCase();
		if (WHITE_SPACE_REGEX.test(character)) {
			src += '\\s';
		} else if (foldName(character) === 'i') {
			src += '[iıIİ]\u0307?'; // (see foldName: "BAZAR ERTƏSİ" is Azeri for "bazar ertəsi")
		} else {
			src += lower === upper ? escapeForRegex(character) : `(?:${lower}|${upper})`;
		}
	}
	return src;
}

// Each text with other names needs patterns of its own, for each template. A date with a long and a short month and weekday has nine at
// most ("tháng 1" is in "tháng 10").
const MAX_NAMES = 9;

/**
 * Patterns for the names of a text NAME_TOKEN_SRC does not match, in the order to try them: they also take
 * the names of more than one word kk-date prints ("tháng 1", "segunda-feira", "1月"). Only the names the text
 * has are in them, so they stay small. The second one, with the names of the rarer languages, is asked for
 * when the first one did not match.
 *
 * @param {string} text
 * @yields {string}
 */
function* knownNameSources(text) {
	const common = irregularNamesIn(text, false);
	if (common.length > MAX_NAMES) {
		return; // (no date)
	}
	yield nameSource(common);
	const all = irregularNamesIn(text, true);
	if (all.length > common.length && all.length <= MAX_NAMES) {
		yield nameSource(all);
	}
}

const nameSource = (names) => (names.length === 0 ? NAME_TOKEN_SRC : `(${names.map(anyCase).join('|')}|[\\p{L}\\p{M}.]+)`);
// the same for dd, with its own names of other characters ("T2")
const minNameSource = (nameSrc) => `(${irregularMinWeekdays().map(anyCase).join('|')}|${nameSrc.slice(1)}`;

/**
 * Compiles a display-token template into an anchored validation RegExp plus
 * the semantic slots (capture-group index -> field kind) needed for the
 * post-match range/calendar/strict checks. Throws 'Invalid template !' when
 * the template is not a string or contains no recognizable token, matching
 * the legacy isValid contract for unknown templates.
 *
 * @param {string} template
 * @param {string} [nameSrc=NAME_TOKEN_SRC] - pattern of the name tokens
 * @returns {{regex: {exec: (text: string) => Array<string|undefined>|null}, slots: Array<{g: number, kind: string, zeroless: boolean,
 * ordinal: number}>, names: boolean}}
 */
function compileValidator(template, nameSrc = NAME_TOKEN_SRC) {
	if (typeof template !== 'string') {
		throw new Error('Invalid template !');
	}
	let src = '';
	let tokenCount = 0;
	let groupIndex = 0;
	const slots = [];
	// src, cut behind every token
	const parts = [];
	let literals = 0;
	let names = false;
	let hour12 = false;
	let meridiem = false;
	let lastIndex = 0;
	for (const match of tokensOf(template)) {
		if (match.index > lastIndex) {
			src += escapeForRegex(template.slice(lastIndex, match.index));
			literals += match.index - lastIndex;
		}
		const token = match[0];
		if (match[1] !== undefined) {
			src += escapeForRegex(token.slice(1, -1));
			literals += token.length - 2;
		} else {
			tokenCount++;
			hour12 = hour12 || token === 'h' || token === 'hh';
			meridiem = meridiem || token === 'A' || token === 'a';
			// S-runs other than SSS (S, SS, SSSS..SSSSSSSSS) are the only tokens missing from the map.
			const spec = validatorTokenMap[token] || { src: `(\\d{${token.length}})`, kind: 'ms' };
			if (spec.src === NAME_TOKEN_SRC) {
				names = true;
				src += token === 'dd' ? minNameSource(nameSrc) : nameSrc;
			} else {
				src += spec.src;
			}
			groupIndex++;
			const group = groupIndex;
			let ordinal = 0;
			if (spec.ordinal === true) {
				groupIndex++;
				ordinal = groupIndex;
			}
			if (spec.kind !== '' || spec.zeroless === true) {
				slots.push({ g: group, kind: spec.kind, zeroless: spec.zeroless === true, ordinal, token });
			}
			parts.push(src);
			src = '';
		}
		lastIndex = match.index + token.length;
	}
	if (lastIndex < template.length) {
		src += escapeForRegex(template.slice(lastIndex));
		literals += template.length - lastIndex;
	}
	if (tokenCount === 0) {
		throw new Error('Invalid template !');
	}
	if (tokenCount + literals > MAX_VALIDATION_INPUT_LENGTH) {
		return { regex: NEVER_REGEX, slots, names: false }; // (every token takes at least one character)
	}
	if (hour12 && !meridiem) {
		src += '(?: [AP]M)?'; // format() adds it
	}
	parts.push(src);
	const regex = isAmbiguous(template) ? { exec: (text) => matchParts(parts, text) } : new RegExp(`^${parts.join('')}$`, 'u');
	return { regex, slots, names };
}

const compiledValidators = new Map();
// the same templates with a pattern of knownNameSources(), by both
const compiledNameValidators = new Map();

// No date string any template describes comes close to this length; longer inputs are rejected
// before the regex runs, so templates with adjacent free-form tokens (e.g. two name tokens
// without a separator) cannot be driven into super-linear backtracking by long inputs. (For more of them see
// ambiguous.js.)
const MAX_VALIDATION_INPUT_LENGTH = 256;
// The pattern of a long template takes 40 KB: a thousand of them, from somebody who writes templates to do harm, are not kept
const MAX_KEPT_TEMPLATE_LENGTH = 128;
// for a template that is longer
const NEVER_REGEX = /(?!)/;

/**
 * Validates an input against an arbitrary display-token template (compiled and
 * memoized on first use). Default mode is shape-only, mirroring the predefined
 * templates' philosophy (hours up to 29 for day overflow); strict mode adds
 * moment-strict semantics: wall-clock hours (24 only as exactly 24:00[:00]),
 * 4-digit years 1700-2199 (YY: 1969-2068), real-calendar day checks when year+month+day
 * are present, a weekday that matches them, no zero-padded values on single-letter tokens (D M H h m s), a
 * required ordinal suffix on Do, and week numbers that exist in their week-year.
 *
 * @param {string} template
 * @param {*} input
 * @param {boolean} isStrict
 * @returns {boolean}
 */
function validateDynamicTemplate(template, input, isStrict) {
	let compiled = compiledValidators.get(template);
	if (compiled === undefined) {
		compiled = compileValidator(template);
		if (compiledValidators.size > 1000) {
			compiledValidators.clear();
		}
		if (template.length <= MAX_KEPT_TEMPLATE_LENGTH) {
			compiledValidators.set(template, compiled);
		}
	}
	const s = asString(input);
	if (s.length > MAX_VALIDATION_INPUT_LENGTH) {
		return false;
	}
	let m = compiled.regex.exec(s);
	if (m === null && compiled.names) {
		for (const names of knownNameSources(s)) {
			const key = `${names}\u0001${template}`;
			let extended = compiledNameValidators.get(key);
			if (extended === undefined) {
				extended = compileValidator(template, names);
				boundedSet(compiledNameValidators, key, extended);
			}
			m = extended.regex.exec(s);
			if (m !== null) {
				break;
			}
		}
	}
	if (m === null) {
		const text = composed(s);
		return text !== s && validateDynamicTemplate(template, text, isStrict);
	}
	const slots = compiled.slots;
	let year = -1;
	let shortYear = -1;
	let weekdayNumber = -1;
	let month = -1;
	let day = -1;
	let hour = -1;
	let minute = -1;
	let second = -1;
	let ms = -1;
	let doy = -1;
	let week = -1;
	let isoWeek = -1;
	let weekYear = -1;
	let isoWeekYear = -1;
	let monthName = null;
	let monthToken = '';
	let weekdayName = null;
	let weekdayToken = '';
	let offset = null;
	for (let i = 0; i < slots.length; i++) {
		const slot = slots[i];
		const raw = m[slot.g];
		if (isStrict) {
			if (slot.zeroless && raw.length === 2 && raw.charCodeAt(0) === ZERO) {
				return false;
			}
			if (slot.ordinal !== 0 && m[slot.ordinal] === undefined) {
				return false;
			}
		}
		const v = +raw;
		switch (slot.kind) {
			case 'year':
				year = v;
				break;
			case 'shortYear':
				shortYear = v;
				break;
			case 'weekdayNumber':
				weekdayNumber = v;
				break;
			case 'month':
				month = v;
				break;
			case 'day':
				day = v;
				break;
			case 'hour':
				hour = v;
				break;
			case 'minute':
				minute = v;
				break;
			case 'second':
				second = v;
				break;
			case 'ms':
				if (v > ms) {
					ms = v;
				}
				break;
			case 'doy':
				doy = v;
				break;
			case 'week':
				week = v;
				break;
			case 'isoWeek':
				isoWeek = v;
				break;
			case 'weekYear':
				weekYear = v;
				break;
			case 'isoWeekYear':
				isoWeekYear = v;
				break;
			case 'monthName':
				monthName = raw;
				monthToken = slot.token;
				break;
			case 'weekdayName':
				weekdayName = raw;
				weekdayToken = slot.token;
				break;
			case 'offset':
				offset = raw;
				break;
			default:
				break;
		}
	}
	if (doy !== -1 && (doy < 1 || doy > 366)) {
		return false;
	}
	if (hour !== -1 && !checkHour(hour, minute, second, ms, isStrict, 29)) {
		return false;
	}
	if (isStrict) {
		if (year === -1 && shortYear !== -1) {
			year = shortYear + (shortYear > 68 ? 1900 : 2000);
		}
		if (year !== -1 && (year < 1700 || year > 2199)) {
			return false;
		}
		// Month names must be real names of the token's form (MMMM long, MMM short; any language).
		if (monthName !== null) {
			if (!isNameOfForm(monthName, monthToken)) {
				return false;
			}
			month = getMonthNumber(monthName);
		}
		// Year-less templates use a leap year so "29 Feb" stays acceptable without a year context.
		if (month !== -1 && day !== -1 && !isRealDate(year !== -1 ? year : 2000, month, day)) {
			return false;
		}
		if (weekdayNumber !== -1 && year !== -1 && month !== -1 && day !== -1 && weekdayNumber !== getDayOfWeek(year, month, day)) {
			return false;
		}
		if (weekdayName !== null && !isWeekdayConsistent(weekdayName, weekdayToken, year, month, day)) {
			return false;
		}
		if (doy === 366 && year !== -1 && !isRealDate(year, 2, 29)) {
			return false;
		}
		// Without an explicit week-year the calendar year is the week-year (moment).
		const isoYear = isoWeekYear !== -1 ? isoWeekYear : year;
		if (isoWeek === 53 && isoYear !== -1 && isoWeeksInYear(isoYear) < 53) {
			return false;
		}
		const localeYear = weekYear !== -1 ? weekYear : year;
		if (week !== -1 && localeYear !== -1 && week > localeWeeksInYear(localeYear, global_config.weekStartDay)) {
			return false;
		}
		if (offset !== null && !isValidUtcOffset(offset)) {
			return false;
		}
	}
	return true;
}

/**
 * Strict weekday check: a real weekday name of the token's form (dddd long, ddd short, dd
 * shorter still; any language) that, when the full date is known, names that date's weekday
 * (moment rejects "Thursday, 09 February 2024").
 *
 * @param {string} name
 * @param {string} token
 * @param {number} year - -1 when absent
 * @param {number} month - 1-12, -1 when absent
 * @param {number} day - -1 when absent
 * @returns {boolean}
 */
function isWeekdayConsistent(name, token, year, month, day) {
	if (!isNameOfForm(name, token)) {
		return false;
	}
	if (year === -1 || month === -1 || day === -1) {
		return true;
	}
	const weekday = getDayOfWeek(year, month, day);
	return token === 'dd' ? isMinWeekday(name, weekday) : canBeWeekday(name, weekday);
}

/**
 * UTC offset designator range check (moment): Z, or ±hh:mm / ±hhmm / ±hh with minutes 00-59 and at
 * most 14:00 away from UTC.
 *
 * @param {string} offset
 * @returns {boolean}
 */
function isValidUtcOffset(offset) {
	if (offset === 'Z') {
		return true;
	}
	const digits = offset.replace(':', '');
	const hours = +digits.slice(1, 3);
	const minutes = +digits.slice(3, 5);
	return minutes <= 59 && hours * 60 + minutes <= 14 * 60;
}

module.exports = {
	ORDINAL_SUFFIX_CAPTURE,
	NAME_TOKEN_SRC,
	escapeForRegex,
	knownNameSources,
	compileValidator,
	validateDynamicTemplate,
	isWeekdayConsistent,
};
