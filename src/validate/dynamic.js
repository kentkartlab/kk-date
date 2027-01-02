// Validators compiled from any display-token template.

const { asString } = require('../core/digits');
const { ORDINAL_SUFFIX_ALTS } = require('../core/ordinals');
const { late } = require('../core/letters');
const { MAX_DATE_MS } = require('../core/numbers');
const { boundedSet, remembered } = require('../core/bounded-set');
const { getDayOfWeek, isRealDate, isoWeeksInYear, localeWeeksInYear } = require('../calendar/fields');
const {
	composed,
	lettersLike,
	foldName,
	irregularNamesIn,
	isNameOfForm,
	isPartOfName,
	getMonthNumber,
	monthOfDate,
	weekdaysInTemplate,
} = require('../locale/names');
const { irregularMinWeekdays } = require('../locale/printed-names');
const { sharingOf, matchParts, hasDivision, ZONE_NAME_SRC } = require('./ambiguous');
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

const ORDINAL_SUFFIX_SRC = `(?:${ORDINAL_SUFFIX_ALTS})?`;
const NAME_TOKEN_SRC = '([\\p{L}\\p{M}.]+)';
const DAY_OF_YEAR_SRC = '([1-9]\\d?|[12]\\d{2}|3[0-5]\\d|36[0-6])';
const OFFSET_SRC = '([+-]\\d{2}(?::?\\d{2})?|Z)';
const SHORT_ZONE_SRC = '([\\p{L}\\p{M}+\\-:\\d]+?)';
// moment parses the meridiem case-insensitively for both tokens, with optional dots and an
// optional "m": "10:00 pm", "10:00 P", "10:00 p.m." all match "hh:mm A". ("p. m.", as in Spanish, only when it is not strict)
const MERIDIEM = { src: '([AaPp](?:\\.?[Mm]?\\.?|\\.\\s[Mm]\\.?))', strict: '([AaPp]\\.?[Mm]?\\.?)', kind: 'half' };
// (at most 14 hours, with minutes up to 59)
const STRICT_OFFSET_SRC = '([+-](?:(?:0\\d|1[0-3])(?::?[0-5]\\d)?|14(?::?00)?)|Z)';

// token -> { src: pattern with one group, strict: the one of strict mode when it is another one, kind: the field }.
// What strict mode asks of a single token is in its pattern as far as possible (as in moment: no zero in front of a token of one letter, the suffix
// of Do). So a text without separators is divided in the right way: "2024101" with YYYYMD is 1 October, as "01" is no D.
// (One digit is tried before two: "241" with Hm is 2:41, not one minute behind 24:00)
const validatorTokenMap = {
	YYYY: { src: '(\\d{4})', kind: 'year' },
	YY: { src: '(\\d{2})', kind: 'shortYear' },
	MMMM: { src: NAME_TOKEN_SRC, kind: 'monthName' },
	MMM: { src: NAME_TOKEN_SRC, kind: 'monthName' },
	MM: { src: '(0[1-9]|1[0-2])', kind: 'month' },
	Mo: { src: `(0?[1-9]|1[0-2])${ORDINAL_SUFFIX_SRC}`, kind: 'month' },
	M: { src: '(0?[1-9]|1[0-2])', strict: '([1-9]|1[0-2])', kind: 'month' },
	Qo: { src: `([1-4])${ORDINAL_SUFFIX_SRC}`, kind: 'quarter' },
	Q: { src: '([1-4])', kind: 'quarter' },
	DDDD: { src: '(00[1-9]|0[1-9]\\d|[12]\\d{2}|3[0-5]\\d|36[0-6])', kind: 'doy' },
	DDDo: { src: `${DAY_OF_YEAR_SRC}${ORDINAL_SUFFIX_SRC}`, kind: 'doy' },
	DDD: { src: DAY_OF_YEAR_SRC, kind: 'doy' },
	Do: { src: `(0?[1-9]|[12]\\d|3[01])${ORDINAL_SUFFIX_SRC}`, strict: `([1-9]|[12]\\d|3[01])(?:${ORDINAL_SUFFIX_ALTS})`, kind: 'day' },
	DD: { src: '(0[1-9]|[12]\\d|3[01])', kind: 'day' },
	D: { src: '(0?[1-9]|[12]\\d|3[01])', strict: '([1-9]|[12]\\d|3[01])', kind: 'day' },
	dddd: { src: NAME_TOKEN_SRC, kind: 'weekdayName' },
	ddd: { src: NAME_TOKEN_SRC, kind: 'weekdayName' },
	dd: { src: NAME_TOKEN_SRC, kind: 'weekdayName' },
	do: { src: `([0-6])${ORDINAL_SUFFIX_SRC}`, kind: 'weekdayNumber' },
	d: { src: '([0-6])', kind: 'weekdayNumber' },
	E: { src: '([1-7])', kind: 'isoWeekday' },
	e: { src: '([0-6])', kind: 'localeWeekday' },
	wo: { src: `([1-9]|[1-4]\\d|5[0-3])${ORDINAL_SUFFIX_SRC}`, kind: 'week' },
	ww: { src: '(0[1-9]|[1-4]\\d|5[0-3])', kind: 'week' },
	w: { src: '([1-9]|[1-4]\\d|5[0-3])', kind: 'week' },
	Wo: { src: `([1-9]|[1-4]\\d|5[0-3])${ORDINAL_SUFFIX_SRC}`, kind: 'isoWeek' },
	WW: { src: '(0[1-9]|[1-4]\\d|5[0-3])', kind: 'isoWeek' },
	W: { src: '([1-9]|[1-4]\\d|5[0-3])', kind: 'isoWeek' },
	gggg: { src: '(\\d{4})', kind: 'weekYear' },
	gg: { src: '(\\d{2})', kind: 'shortWeekYear' },
	GGGG: { src: '(\\d{4})', kind: 'isoWeekYear' },
	GG: { src: '(\\d{2})', kind: 'shortIsoWeekYear' },
	HH: { src: '([0-2]\\d)', strict: '([01]\\d|2[0-4])', kind: 'hour' },
	H: { src: '([0-2]?\\d)', strict: '(\\d|1\\d|2[0-4])', kind: 'hour' },
	hh: { src: '(0[1-9]|1[0-2])', kind: 'hour12' },
	h: { src: '(0?[1-9]|1[0-2])', strict: '([1-9]|1[0-2])', kind: 'hour12' },
	kk: { src: '(0[1-9]|1\\d|2[0-4])', kind: 'hour24' },
	k: { src: '([1-9]|1\\d|2[0-4])', kind: 'hour24' },
	mm: { src: '([0-5]\\d)', kind: 'minute' },
	m: { src: '([0-5]?\\d)', strict: '(\\d|[1-5]\\d)', kind: 'minute' },
	ss: { src: '([0-5]\\d)', kind: 'second' },
	s: { src: '([0-5]?\\d)', strict: '(\\d|[1-5]\\d)', kind: 'second' },
	SSS: { src: '(\\d{3})', kind: 'ms' },
	A: MERIDIEM,
	a: MERIDIEM,
	// (Python and JavaScript write a number of seconds with up to 16 digits behind the point)
	X: { src: '([+-]?\\d{1,13}(?:\\.\\d{1,16})?)', strict: '([+-]?\\d{1,13}(?:\\.\\d{1,3})?)', kind: 'unixSeconds' },
	x: { src: '([+-]?\\d{1,16})', kind: 'unixMs' },
	// (no name of a timezone begins with a digit: "2024-2-30UTC" is not the 3rd in "0UTC")
	zzz: { src: ZONE_NAME_SRC, strict: `(?!\\p{Nd})${ZONE_NAME_SRC}`, kind: 'zone' },
	zz: { src: SHORT_ZONE_SRC, strict: `(?!\\d)${SHORT_ZONE_SRC}`, kind: 'zone' },
	z: { src: SHORT_ZONE_SRC, strict: `(?!\\d)${SHORT_ZONE_SRC}`, kind: 'zone' },
	// moment takes every notation for both tokens
	ZZ: { src: OFFSET_SRC, strict: STRICT_OFFSET_SRC, kind: 'zone' },
	Z: { src: OFFSET_SRC, strict: STRICT_OFFSET_SRC, kind: 'zone' },
};

const NAME_TOKENS = Object.keys(validatorTokenMap).filter((token) => validatorTokenMap[token].src === NAME_TOKEN_SRC);
const ZONE_NAME_TOKENS = ['zzz', 'zz', 'z'];
const NO_GAP_OR_DIGIT = /^(?:$|\d)/;

function escapeForRegex(text) {
	return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const WHITE_SPACE_REGEX = /^\s$/;
const JOINER_REGEX = /^[\u200c\u200d]$/;

// name -> its pattern: a text asks for those of its names once for every template it is compared with. (As many as Intl has: about 1,200 names are
// not a single word of letters, in all languages together)
const namePatterns = new Map();
const MAX_NAME_PATTERNS = 2000;

const patternOfName = remembered(namePatterns, anyCase, MAX_NAME_PATTERNS);

/**
 * A pattern for a name in any case and with any of the characters a letter is written with (see lettersLike), with any white space between
 * its words. (The i flag would also ignore the case of the literal text and of the other tokens of a template.)
 *
 * @param {string} name
 * @returns {string}
 */
function anyCase(name) {
	let src = '';
	for (const character of name) {
		if (WHITE_SPACE_REGEX.test(character)) {
			src += '\\s';
		} else if (JOINER_REGEX.test(character)) {
			src += `${character}?`;
		} else if (foldName(character) === 'i') {
			src += '[iıIİ]\u0307?'; // (see foldName: "BAZAR ERTƏSİ" is Azeri for "bazar ertəsi")
		} else {
			const lower = character.toLowerCase();
			const letters = new Set([...(lettersLike.get(lower) ?? [lower])].flatMap((letter) => [letter, letter.toUpperCase()]));
			src += letters.size === 1 ? escapeForRegex(character) : `(?:${[...letters].map(escapeForRegex).join('|')})`;
		}
	}
	return src;
}

// Each text with other names needs patterns of its own, for each template. Two dates, or one with a long and a short month and weekday, have ten
// at most ("tháng 1" is in "tháng 10"; Tibetan and Dzongkha have three in one another).
const MAX_NAMES = 12;

/**
 * Patterns for the names of a text NAME_TOKEN_SRC does not match, in the order to try them: they also take
 * the names of more than one word kk-date prints ("tháng 1", "segunda-feira", "1月"). Only the names the text
 * has are in them, so they stay small. The second one, with the names of the rarer languages, is asked for
 * when the first one did not match.
 *
 * @param {string} text
 * @param {boolean} [isCommonOnly] - without the second one
 * @yields {string}
 */
function* knownNameSources(text, isCommonOnly = false) {
	const common = irregularNamesIn(text, false);
	if (common.length > MAX_NAMES) {
		return; // (no date)
	}
	yield nameSource(common);
	if (isCommonOnly) {
		return;
	}
	const all = irregularNamesIn(text, true);
	if (all.length > common.length && all.length <= MAX_NAMES) {
		yield nameSource(all);
	}
}

const nameSource = (names) => (names.length === 0 ? NAME_TOKEN_SRC : `(${names.map(patternOfName).join('|')}|[\\p{L}\\p{M}.]+)`);
// the same for dd, with its own names of other characters ("T2")
const minNameSource = (nameSrc) => `(${irregularMinWeekdays().map(patternOfName).join('|')}|${nameSrc.slice(1)}`;

/**
 * Which group of a pattern holds the field of a token.
 *
 * @typedef {Object} Slot
 * @property {number} g - the group
 * @property {string} kind - the field
 * @property {string} token
 * @property {string|null} inFront - for the name of a month or a weekday behind that of a timezone: the text between them
 * @property {string|null} behind - for one in front of it
 */

/**
 * Compiles a display-token template into an anchored validation RegExp plus
 * the semantic slots (capture-group index -> field kind) needed for the
 * post-match range/calendar/strict checks. Throws 'Invalid template !' when
 * the template is not a string or contains no recognizable token, matching
 * the legacy isValid contract for unknown templates.
 *
 * @param {string} template
 * @param {string} nameSrc - pattern of the name tokens
 * @param {boolean} isStrict
 * @returns {{regex: {exec: (text: string) => Array<string|undefined>|null}, parts: string[], gaps: string[], slots: Slot[],
 * canShare: boolean, names: boolean, length: number, patterns?: RegExp[]}} parts: see matchParts(); gaps: the text in front of each token, and at the
 * end; canShare: whether a text can have several divisions; names: whether there is a token for one; length: of the patterns; patterns: those of the
 * parts, once someDivision() has needed them
 */
function compileValidator(template, nameSrc, isStrict) {
	if (typeof template !== 'string') {
		throw new Error('Invalid template !');
	}
	const slots = [];
	// the pattern, cut behind every token
	const parts = [];
	// the text of the template in front of each token, and at the end
	const gaps = [];
	const tokens = new Set();
	let src = '';
	let literals = 0;
	let lastIndex = 0;
	let minNameSrc = null; // (made once: it has the names of all languages)
	let previous = '';
	let gap = ''; // (the text between two tokens)
	let isNumberBehindName = false; // (names can end in a digit: "Tháng 11" and "Tháng 1", "T2")
	const addLiteral = (text) => {
		src += escapeForRegex(text);
		gap += text;
		literals += text.length;
	};
	for (const match of tokensOf(template)) {
		const token = match[0];
		addLiteral(template.slice(lastIndex, match.index));
		lastIndex = match.index + token.length;
		if (match[1] !== undefined) {
			addLiteral(token.slice(1, -1));
			continue;
		}
		// S-runs other than SSS (S, SS, SSSS..SSSSSSSSS) are the only tokens missing from the map.
		const spec = validatorTokenMap[token] || { src: `(\\d{${token.length}})`, kind: 'ms' };
		isNumberBehindName = isNumberBehindName || (NAME_TOKENS.includes(previous) && NO_GAP_OR_DIGIT.test(gap));
		const isBehindName = NAME_TOKENS.includes(previous) && ZONE_NAME_TOKENS.includes(token);
		if (isBehindName) {
			slots[slots.length - 1].behind = gap;
		}
		// (with the strict pattern of a timezone, a name directly in front of it would give letters back: "Lw2UTC", Tuesday in Luganda, is
		// not "L", Saturday in Estonian. See isCutOff())
		const hasStrictPattern = isStrict && spec.strict !== undefined && !(isBehindName && gap === '');
		const inFront = NAME_TOKENS.includes(token) && ZONE_NAME_TOKENS.includes(previous) ? gap : null;
		slots.push({ g: parts.length + 1, kind: spec.kind, token, inFront, behind: null });
		previous = token;
		gaps.push(gap);
		gap = '';
		if (parts.length === MAX_VALIDATION_INPUT_LENGTH) {
			return NEVER_VALID; // (every token takes at least one character)
		}
		if (token === 'dd') {
			minNameSrc = minNameSrc ?? minNameSource(nameSrc);
			src += minNameSrc;
		} else {
			const pattern = hasStrictPattern ? spec.strict : spec.src;
			src += pattern === NAME_TOKEN_SRC ? nameSrc : pattern;
		}
		parts.push(src);
		src = '';
		tokens.add(token);
	}
	addLiteral(template.slice(lastIndex));
	gaps.push(gap);
	if (parts.length === 0) {
		throw new Error('Invalid template !');
	}
	if (parts.length + literals > MAX_VALIDATION_INPUT_LENGTH) {
		return NEVER_VALID;
	}
	if ((tokens.has('h') || tokens.has('hh')) && !tokens.has('A') && !tokens.has('a')) {
		src += '(?: ([AP]M))?'; // format() adds it
		slots.push({ g: parts.length + 1, kind: 'half', token: 'A', inFront: null, behind: null });
	}
	parts.push(src);
	const { canShare, isAmbiguous } = sharingOf(template);
	const regex = isAmbiguous ? { exec: (text) => matchParts(parts, text) } : new RegExp(`^${parts.join('')}$`, 'u');
	const length = parts.reduce((sum, part) => sum + part.length, 0);
	const names = NAME_TOKENS.some((token) => tokens.has(token));
	return { regex, parts, gaps, slots, canShare: canShare || isNumberBehindName || nameSrc !== NAME_TOKEN_SRC, names, length };
}

const compiledValidators = new Map();
const strictValidators = new Map();
// the same templates with a pattern of knownNameSources(), by both and the mode
const compiledNameValidators = new Map();

// No date string any template describes comes close to this length; longer inputs are rejected
// before the regex runs, so templates with adjacent free-form tokens (e.g. two name tokens
// without a separator) cannot be driven into super-linear backtracking by long inputs. (For more of them see
// ambiguous.js.)
const MAX_VALIDATION_INPUT_LENGTH = 256;
// The pattern of a long template takes 40 KB: a thousand of them, from somebody who writes templates to do harm, are not kept
const MAX_KEPT_TEMPLATE_LENGTH = 128;
// Those with the names of a text have all of them in each token: up to a megabyte. (Of a usual template and a date they have 1,000 characters)
const MAX_KEPT_PATTERN_LENGTH = 10000;
// for a template that is longer
const NEVER_VALID = { regex: /(?!)/, parts: [], gaps: [], slots: [], canShare: false, names: false, length: 0 };

/**
 * @param {string} template
 * @param {boolean} isStrict
 * @returns {Object} see compileValidator()
 */
function validatorOf(template, isStrict) {
	const validators = isStrict ? strictValidators : compiledValidators;
	let compiled = validators.get(template);
	if (compiled === undefined) {
		compiled = compileValidator(template, NAME_TOKEN_SRC, isStrict);
		if (validators.size > 1000) {
			validators.clear();
		}
		if (template.length <= MAX_KEPT_TEMPLATE_LENGTH) {
			validators.set(template, compiled);
		}
	}
	return compiled;
}

/**
 * answerOf() with the names of more than one word, see knownNameSources().
 *
 * @param {string} template
 * @param {string} text
 * @param {boolean} isStrict
 * @param {typeof answerOf} answer - see validateDynamicTemplate()
 * @returns {boolean|null} see answerOf()
 */
function answerWithKnownNames(template, text, isStrict, answer) {
	for (const names of knownNameSources(text)) {
		const key = `${names}\u0001${isStrict}\u0001${template}`;
		let extended = compiledNameValidators.get(key);
		if (extended === undefined) {
			extended = compileValidator(template, names, isStrict);
			if (extended.length <= MAX_KEPT_PATTERN_LENGTH) {
				boundedSet(compiledNameValidators, key, extended);
			}
		}
		const found = answer(extended, text, isStrict);
		if (found !== null) {
			return found;
		}
	}
	return null;
}

/**
 * @param {Object} validator - see compileValidator()
 * @param {string} text
 * @param {boolean} isStrict
 * @returns {boolean|null} null when the text is not right with the names of this validator, but could be with others
 */
function answerOf(validator, text, isStrict) {
	const match = validator.regex.exec(text);
	if (match === null) {
		return null;
	}
	if (!isStrict) {
		return true;
	}
	const fields = fieldsOfMatch(validator.slots, match, true);
	if (fields !== null && isInCalendar(fields)) {
		return true;
	}
	if (validator.canShare) {
		return someDivision(validator, text, true, isInCalendar) || null;
	}
	return fields === null ? null : false;
}

const noFields = () => ({
	year: -1,
	shortYear: -1,
	quarter: -1,
	month: -1,
	monthName: null,
	day: -1,
	doy: -1,
	weekdayNumber: -1,
	isoWeekday: -1,
	localeWeekday: -1,
	weekdayName: null,
	weekdayToken: '',
	week: -1,
	weekYear: -1,
	shortWeekYear: -1,
	isoWeek: -1,
	isoWeekYear: -1,
	shortIsoWeekYear: -1,
	hour: -1,
	// k as an hour of the day: 24 is midnight, the first moment of it
	hour24: -1,
	hour12: -1,
	// 'A' or 'P', '' when the text has none
	half: '',
	minute: -1,
	second: -1,
	ms: -1,
	// its digits
	fraction: '',
	// in milliseconds
	unix: Number.NaN,
	// the offset or the name of a timezone
	zone: null,
	// the largest of the minutes, seconds and milliseconds behind the hour
	behindHour: 0,
});

/**
 * Milliseconds of a text with a number of seconds. What is behind them is cut off, towards the past. Not by way of a number, which has 16 digits: the
 * last nanosecond of a day would be the next one ("1724457599.999999999").
 *
 * @param {string} text
 * @returns {number}
 */
function millisecondsOfText(text) {
	const point = text.indexOf('.');
	if (point === -1) {
		return +text * 1000;
	}
	const ms = Math.abs(+text.slice(0, point)) * 1000 + +`${text.slice(point + 1, point + 4)}00`.slice(0, 3);
	return text[0] === '-' ? 0 - ms - (+text.slice(point + 4) > 0 ? 1 : 0) : ms;
}

/**
 * The fields of a text that matches a template, by the kinds of validatorTokenMap. What the template does not have is -1,
 * or null for a name. When a template has a field twice, the last one counts, as in moment, also in another notation ("MMMM (MM)"). But each
 * value has to be possible: the last one must not hide that the first one is none ("Foo Aug" for "MMMM MMM", "24:30 10:00").
 *
 * @param {Slot[]} slots
 * @param {Array<string|undefined>} match
 * @param {boolean} isStrict - by default, any word is a name here, and 24:30 a time
 * @returns {Object<string, number|string|null>|null} null when a value is none
 */
function fieldsOfMatch(slots, match, isStrict) {
	const fields = noFields();
	for (let i = 0; i < slots.length; i++) {
		const { kind, g, token } = slots[i];
		const raw = match[g];
		if (kind === 'monthName' || kind === 'weekdayName') {
			if (isStrict && (!isNameOfForm(raw, token) || isCutOff(slots[i], raw, match[g - 1], match[g + 1]))) {
				return null;
			}
			if (kind === 'monthName') {
				fields.monthName = raw;
			} else {
				fields.weekdayName = raw;
				fields.weekdayToken = token;
			}
			continue;
		}
		const value = +raw; // (once: it takes a while)
		// (a property by its name in a variable would take longer)
		switch (kind) {
			case 'year':
				fields.year = value;
				fields.shortYear = -1;
				break;
			case 'shortYear':
				fields.shortYear = value;
				break;
			case 'quarter':
				fields.quarter = value;
				break;
			case 'month':
				fields.month = value;
				fields.monthName = null;
				break;
			case 'day':
				fields.day = value;
				break;
			case 'hour':
				if (isStrict && !isHourOfDay(fields)) {
					return null; // (the one in front)
				}
				fields.hour = value;
				fields.behindHour = 0;
				break;
			case 'hour24':
				fields.hour24 = value % 24;
				break;
			case 'hour12':
				fields.hour12 = value;
				break;
			case 'half':
				fields.half = raw === undefined ? '' : raw[0].toUpperCase();
				break;
			case 'minute':
				fields.minute = value;
				fields.behindHour = Math.max(fields.behindHour, value);
				break;
			case 'second':
				fields.second = value;
				fields.behindHour = Math.max(fields.behindHour, value);
				break;
			case 'ms':
				fields.ms = value;
				if (!fields.fraction.startsWith(raw)) {
					fields.fraction = raw; // (".234 2" has three digits)
				}
				fields.behindHour = Math.max(fields.behindHour, value);
				break;
			case 'doy':
				fields.doy = value;
				break;
			case 'weekdayNumber':
				fields.weekdayNumber = value;
				break;
			case 'isoWeekday':
				fields.isoWeekday = value % 7;
				break;
			case 'localeWeekday':
				fields.localeWeekday = (value + global_config.weekStartDay) % 7;
				break;
			case 'week':
				fields.week = value;
				break;
			case 'weekYear':
				fields.weekYear = value;
				fields.shortWeekYear = -1;
				break;
			case 'shortWeekYear':
				fields.shortWeekYear = value;
				break;
			case 'isoWeek':
				fields.isoWeek = value;
				break;
			case 'isoWeekYear':
				fields.isoWeekYear = value;
				fields.shortIsoWeekYear = -1;
				break;
			case 'shortIsoWeekYear':
				fields.shortIsoWeekYear = value;
				break;
			case 'unixSeconds': {
				const ms = millisecondsOfText(raw);
				if (Math.abs(ms) > MAX_DATE_MS) {
					return null;
				}
				if (Number.isNaN(fields.unix)) {
					fields.unix = ms; // (next to x, that one is more exact)
				}
				break;
			}
			case 'unixMs':
				if (Math.abs(value) > MAX_DATE_MS) {
					return null;
				}
				fields.unix = value;
				break;
			case 'zone':
				fields.zone = raw;
				break;
		}
	}
	const isTime = isHourOfDay(fields) && (fields.hour !== 24 || (fields.minute <= 0 && fields.second <= 0 && fields.ms <= 0));
	return isTime || !isStrict ? fields : null;
}

const STARTS_WITH_DIGIT = late(String.raw`^\p{Nd}`, 'u');

/**
 * Whether the text of a timezone next to a name has the rest of it: the pattern of zzz takes every text, also "ertəsi Türkiya standart vaxtı" behind
 * "bazar", and "2UTC" behind "Lw".
 *
 * @param {Slot} slot - of the name
 * @param {string} name
 * @param {string} before - what the token in front of it has
 * @param {string} after - what the one behind it has
 * @returns {boolean}
 */
function isCutOff({ token, inFront, behind }, name, before, after) {
	return (
		(inFront !== null && isPartOfName(name, token, inFront, before, false)) ||
		(behind !== null && (STARTS_WITH_DIGIT.test(after) || isPartOfName(name, token, behind, after, true)))
	);
}

// 24 is only the end of a day
const isHourOfDay = ({ hour, behindHour }) => hour !== 24 || behindHour === 0;

/**
 * @param {number} year - with four digits, -1 when absent
 * @param {number} shortYear - with two digits, -1 when absent or in front of the one with four
 * @param {number} other - the year a text without both means, -1 when unknown
 * @returns {number} -1 when unknown
 */
function yearOf(year, shortYear, other) {
	const known = year !== -1 ? year : other;
	if (shortYear === -1) {
		return known;
	}
	return known === -1
		? shortYear + (shortYear > 68 ? 1900 : 2000) // (as for the constructor with a template)
		: known - 50 + ((shortYear - (known % 100) + 150) % 100); // (the one next to it: "64" is 1964 in "1965-01-01 64-W53")
}

/**
 * Whether the fields of a text are those of a date that exists. A field the template does not have is not looked at.
 *
 * @param {Object} fields - see fieldsOfMatch()
 * @returns {boolean}
 */
function isInCalendar(fields) {
	const { day, monthName, weekdayName } = fields;
	const year = yearOf(fields.year, fields.shortYear, -1);
	const month = monthName !== null ? monthOfDate(getMonthNumber(monthName, true), monthName, weekdayName, year, day) : fields.month;
	if (month === 0) {
		return false; // ("Nyakanga" is July in Kinyarwanda and September in Rundi)
	}
	// Year-less templates use a leap year so "29 Feb" stays acceptable without a year context.
	if (month !== -1 && day !== -1 && !isRealDate(year !== -1 ? year : 2000, month, day)) {
		return false;
	}
	return hasRightWeekday(fields, year, month) && isInYear(fields, year, month);
}

/**
 * Whether all weekdays of a text are the same one, and that of the date when the text has a complete one.
 *
 * @param {Object} fields - see fieldsOfMatch()
 * @param {number} year - with its century, -1 when absent
 * @param {number} month - 1-12, -1 when absent
 * @returns {boolean}
 */
function hasRightWeekday({ day, isoWeekday, localeWeekday, weekdayNumber, weekdayName, weekdayToken }, year, month) {
	let weekday = year !== -1 && month !== -1 && day !== -1 ? getDayOfWeek(year, month, day) : -1;
	for (const other of [isoWeekday, localeWeekday, weekdayNumber]) {
		if (other !== -1) {
			if (weekday !== -1 && other !== weekday) {
				return false;
			}
			weekday = other;
		}
	}
	return weekdayName === null || weekday === -1 || isNameOfWeekday(weekdayName, weekdayToken, weekday);
}

/**
 * Whether a year has the day 366 and the weeks 53 of a text. A week is counted in the calendar year when it has no year of its own.
 *
 * @param {Object} fields - see fieldsOfMatch()
 * @param {number} year - with its century, -1 when absent
 * @param {number} month - 1-12, -1 when absent
 * @returns {boolean}
 */
function isInYear(fields, year, month) {
	const { doy, week, isoWeek } = fields;
	if (doy === 366 && year !== -1 && !isRealDate(year, 2, 29)) {
		return false;
	}
	if (isoWeek === 53) {
		const isoYear = yearOf(fields.isoWeekYear, fields.shortIsoWeekYear, year);
		const isCalendarYear = fields.isoWeekYear === -1 && fields.shortIsoWeekYear === -1;
		if (isoYear !== -1 && isoWeeksInYear(isoYear) < 53 && !(isCalendarYear && canBeNewYear(fields, month) && isoWeeksInYear(year - 1) === 53)) {
			return false;
		}
	}
	const localeYear = yearOf(fields.weekYear, fields.shortWeekYear, year);
	return week === -1 || localeYear === -1 || week <= localeWeeksInYear(localeYear, global_config.weekStartDay);
}

/**
 * Whether a date can be one of the first three days of a year, which can be in week 53 of the year before: 1 January 2027. (moment only looks
 * at the week when there is neither a month nor a day.)
 *
 * @param {Object} fields - see fieldsOfMatch()
 * @param {number} month - 1-12, -1 when absent
 * @returns {boolean} false when the text has nothing but the year
 */
function canBeNewYear({ quarter, day, doy }, month) {
	return quarter <= 1 && month <= 1 && day <= 3 && doy <= 3 && Math.max(quarter, month, day, doy) !== -1;
}

const STARTS_WITH_LETTER = late(String.raw`^[\p{L}\p{M}]`, 'u');
const ORDINAL_TOKEN = /o$/; // (Mo, Qo, Do, DDDo, do, wo and Wo: they end in the letters of their suffix)
// To look at a name takes as long as this many numbers
const NAME_WORK = 40;

/**
 * Whether a text is right in any of its divisions among the tokens, in strict mode one that names a date that exists: "20240112401" with YYYYMMDHmm
 * is 12 January, 4:01, as there is no 24:01 on the 1st. (The pattern of a template only gives the first one.) A name has to be a word of its own in
 * them: with 170 languages, some name is in nearly every word. Where the template has a text next to it, the name ends there, also at a letter:
 * "Cumadır" with dddd[dır]; and it begins behind an ordinal: "1stFriday", "44thFriday". (Not next to AM, PM and Z: "KamAMUTC", Thursday in
 * Indonesian, would be "K", Tuesday in Hungarian)
 *
 * @param {Object} validator - see compileValidator()
 * @param {string} text
 * @param {boolean} isStrict
 * @param {(fields: Object, match: Array<string|undefined>) => boolean} isRight - is given the fields of each division, see fieldsOfMatch()
 * @param {() => boolean} [giveUp] - see hasDivision()
 * @param {(year: number) => boolean} [isYear] - which numbers of four digits are one for YYYY
 * @returns {boolean}
 */
function someDivision(validator, text, isStrict, isRight, giveUp, isYear = () => true) {
	const { parts, gaps, slots } = validator;
	const names = slots.filter(({ token }) => NAME_TOKENS.includes(token)).map(({ g }) => g - 1);
	const isPossible = (part, group, end) => {
		if (!names.includes(part)) {
			return slots[part].kind !== 'year' || isYear(+group);
		}
		const start = end - group.length;
		// (what is in front of the name has matched already)
		const isBeginning = gaps[part] !== '' || (part > 0 && ORDINAL_TOKEN.test(slots[part - 1].token));
		// (not with a pattern for the end: that of V8 14 does not find a letter of two units there)
		if (!isBeginning && STARTS_WITH_LETTER.test([...text.slice(Math.max(0, start - 2), start)].pop() ?? '')) {
			return false;
		}
		const gap = gaps[part + 1];
		const behind = text.slice(end);
		return gap === '' ? !STARTS_WITH_LETTER.test(behind) : behind.startsWith(gap);
	};
	validator.patterns = validator.patterns ?? parts.map((part) => new RegExp(`^(?:${part})$`, 'u'));
	const look = (match) => {
		const fields = fieldsOfMatch(slots, match, isStrict);
		return fields !== null && isRight(fields, match);
	};
	return hasDivision(validator.patterns, text, slots.length + NAME_WORK * names.length, isPossible, look, giveUp);
}

/**
 * Validates an input against an arbitrary display-token template (compiled and
 * memoized on first use). Default mode is shape-only, mirroring the predefined
 * templates' philosophy (hours up to 29 for day overflow); strict mode adds
 * moment-strict semantics: wall-clock hours (24 only as exactly 24:00[:00]),
 * real-calendar day checks when year+month+day are present (YY: 1969-2068),
 * weekdays that match them and one another, no zero-padded values on single-letter tokens (D M H h m s), a
 * required ordinal suffix on Do, and week numbers that exist in their week-year. A text that can be divided in
 * several ways is right when one of them is.
 *
 * @param {string} template
 * @param {*} input
 * @param {boolean} isStrict
 * @param {typeof answerOf} [answer] - what to do with a validator and the text: the constructor reads its fields with it (see
 * parse/template-date.js), so that both divide a text in the same way, with the same names
 * @returns {boolean}
 */
function validateDynamicTemplate(template, input, isStrict, answer = answerOf) {
	const compiled = validatorOf(template, isStrict);
	const text = asString(input);
	if (text.length > MAX_VALIDATION_INPUT_LENGTH) {
		return false;
	}
	const found = answer(compiled, text, isStrict) ?? (compiled.names ? answerWithKnownNames(template, text, isStrict, answer) : null);
	if (found === null) {
		const other = composed(text);
		return other !== text && validateDynamicTemplate(template, other, isStrict, answer);
	}
	return found;
}

/**
 * @param {string} name - of the form of the token (dddd long, ddd short, dd shorter still), in any language
 * @param {string} token
 * @param {number} weekday - 0 (Sunday) to 6
 * @returns {boolean}
 */
const isNameOfWeekday = (name, token, weekday) => (weekdaysInTemplate(name, token) & (1 << weekday)) !== 0;

module.exports = {
	ORDINAL_SUFFIX_ALTS,
	NAME_TOKEN_SRC,
	escapeForRegex,
	knownNameSources,
	compileValidator,
	validateDynamicTemplate,
	validatorOf,
	fieldsOfMatch,
	someDivision,
	yearOf,
	isInCalendar,
	isNameOfWeekday,
};
