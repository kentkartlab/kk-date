// Validators compiled from any display-token template.

const { asString } = require('../core/digits');
const { ZERO } = require('../core/characters');
const { MAX_DATE_MS } = require('../core/numbers');
const { boundedSet } = require('../core/bounded-set');
const { getDayOfWeek, isRealDate, isoWeeksInYear, localeWeeksInYear } = require('../calendar/fields');
const { composed, foldName, irregularNamesIn, isNameOfForm, canBeWeekday, getMonthNumber, isMinWeekday } = require('../locale/names');
const { irregularMinWeekdays } = require('../locale/printed-names');
const { checkHour } = require('./numeric');
const { isAmbiguous, matchParts, ZONE_NAME_SRC } = require('./ambiguous');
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
	X: { src: '([+-]?\\d{1,13}(?:\\.\\d{1,3})?)', kind: 'unixSeconds' },
	x: { src: '([+-]?\\d{1,16})', kind: 'unixMs' },
	zzz: { src: ZONE_NAME_SRC, kind: '' },
	zz: { src: '([\\p{L}\\p{M}+\\-:\\d]+)', kind: '' },
	z: { src: '([\\p{L}\\p{M}+\\-:\\d]+)', kind: '' },
	// moment takes every notation for both tokens
	ZZ: { src: '([+-]\\d{2}(?::?\\d{2})?|Z)', kind: 'offset' },
	Z: { src: '([+-]\\d{2}(?::?\\d{2})?|Z)', kind: 'offset' },
};

const NAME_TOKENS = Object.keys(validatorTokenMap).filter((token) => validatorTokenMap[token].src === NAME_TOKEN_SRC);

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

const nameSource = (names) => (names.length === 0 ? NAME_TOKEN_SRC : `(${names.map(anyCase).join('|')}|[\\p{L}\\p{M}.]+)`);
// the same for dd, with its own names of other characters ("T2")
const minNameSource = (nameSrc) => `(${irregularMinWeekdays().map(anyCase).join('|')}|${nameSrc.slice(1)}`;

/**
 * Which group of a pattern holds the field of a token.
 *
 * @typedef {Object} Slot
 * @property {number} g - the group
 * @property {string} kind - the field
 * @property {boolean} zeroless - whether a zero in front is wrong
 * @property {number} ordinal - the group of the suffix ("st"), 0 when the token has none
 * @property {string} token
 */

/**
 * @param {{kind: string, zeroless?: boolean, ordinal?: boolean}} spec - see validatorTokenMap
 * @param {string} token
 * @param {number} g - its first group
 * @returns {Slot}
 */
function slotOfToken(spec, token, g) {
	return { g, kind: spec.kind, zeroless: spec.zeroless === true, ordinal: spec.ordinal === true ? g + 1 : 0, token };
}

const groupsOfToken = (spec) => (spec.ordinal === true ? 2 : 1);

/**
 * Compiles a display-token template into an anchored validation RegExp plus
 * the semantic slots (capture-group index -> field kind) needed for the
 * post-match range/calendar/strict checks. Throws 'Invalid template !' when
 * the template is not a string or contains no recognizable token, matching
 * the legacy isValid contract for unknown templates.
 *
 * @param {string} template
 * @param {string} [nameSrc=NAME_TOKEN_SRC] - pattern of the name tokens
 * @returns {{regex: {exec: (text: string) => Array<string|undefined>|null}, slots: Slot[], names: boolean, length: number}} length: of the patterns
 */
function compileValidator(template, nameSrc = NAME_TOKEN_SRC) {
	if (typeof template !== 'string') {
		throw new Error('Invalid template !');
	}
	const slots = [];
	// the pattern, cut behind every token
	const parts = [];
	const tokens = new Set();
	let src = '';
	let groups = 0;
	let literals = 0;
	let lastIndex = 0;
	let minNameSrc = null; // (made once: it has the names of all languages)
	const addLiteral = (text) => {
		src += escapeForRegex(text);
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
		if (spec.kind !== '' || spec.zeroless === true) {
			slots.push(slotOfToken(spec, token, groups + 1));
		}
		if (parts.length === MAX_VALIDATION_INPUT_LENGTH) {
			return { regex: NEVER_REGEX, slots, names: false, length: 0 }; // (every token takes at least one character)
		}
		groups += groupsOfToken(spec);
		if (token === 'dd') {
			minNameSrc = minNameSrc ?? minNameSource(nameSrc);
			src += minNameSrc;
		} else {
			src += spec.src === NAME_TOKEN_SRC ? nameSrc : spec.src;
		}
		parts.push(src);
		src = '';
		tokens.add(token);
	}
	addLiteral(template.slice(lastIndex));
	if (parts.length === 0) {
		throw new Error('Invalid template !');
	}
	if (parts.length + literals > MAX_VALIDATION_INPUT_LENGTH) {
		return { regex: NEVER_REGEX, slots, names: false, length: 0 };
	}
	if ((tokens.has('h') || tokens.has('hh')) && !tokens.has('A') && !tokens.has('a')) {
		src += '(?: [AP]M)?'; // format() adds it
	}
	parts.push(src);
	const regex = isAmbiguous(template) ? { exec: (text) => matchParts(parts, text) } : new RegExp(`^${parts.join('')}$`, 'u');
	const length = parts.reduce((sum, part) => sum + part.length, 0);
	return { regex, slots, names: NAME_TOKENS.some((token) => tokens.has(token)), length };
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
// Those with the names of a text have all of them in each token: up to a megabyte. (Of a usual template and a date they have 1,000 characters)
const MAX_KEPT_PATTERN_LENGTH = 10000;
// for a template that is longer
const NEVER_REGEX = /(?!)/;

/**
 * @param {string} template
 * @returns {Object} see compileValidator()
 */
function validatorOf(template) {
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
	return compiled;
}

/**
 * Matches a text whose names have more than one word, see knownNameSources().
 *
 * @param {string} template
 * @param {string} text
 * @returns {Array<string|undefined>|null}
 */
function matchWithKnownNames(template, text) {
	for (const names of knownNameSources(text)) {
		const key = `${names}\u0001${template}`;
		let extended = compiledNameValidators.get(key);
		if (extended === undefined) {
			extended = compileValidator(template, names);
			if (extended.length <= MAX_KEPT_PATTERN_LENGTH) {
				boundedSet(compiledNameValidators, key, extended);
			}
		}
		const match = extended.regex.exec(text);
		if (match !== null) {
			return match;
		}
	}
	return null;
}

const noFields = () => ({
	year: -1,
	shortYear: -1,
	month: -1,
	monthName: null,
	monthToken: '',
	day: -1,
	doy: -1,
	weekdayNumber: -1,
	weekdayName: null,
	weekdayToken: '',
	week: -1,
	weekYear: -1,
	isoWeek: -1,
	isoWeekYear: -1,
	hour: -1,
	minute: -1,
	second: -1,
	ms: -1,
	offset: null,
});

// Whether a template had a name before that is none, as "Foo" for "MMMM MMM": of two months the last one counts, as in moment
const isNoName = (name, token) => name !== null && !isNameOfForm(name, token);

/**
 * The fields of a text that matches a template, by the kinds of validatorTokenMap. What the template does not have is -1,
 * or null for a name and the offset.
 *
 * @param {Slot[]} slots
 * @param {Array<string|undefined>} match
 * @param {boolean} isStrict
 * @returns {Object<string, number|string|null>|null} null when one of them is written in a way strict mode does not take
 */
function fieldsOfMatch(slots, match, isStrict) {
	const fields = noFields();
	for (let i = 0; i < slots.length; i++) {
		const slot = slots[i];
		const raw = match[slot.g];
		if (
			isStrict &&
			((slot.zeroless && raw.length === 2 && raw.charCodeAt(0) === ZERO) || (slot.ordinal !== 0 && match[slot.ordinal] === undefined))
		) {
			return null;
		}
		// (a property by its name in a variable would take longer)
		switch (slot.kind) {
			case 'year':
				fields.year = +raw;
				break;
			case 'shortYear':
				fields.shortYear = +raw;
				break;
			case 'month':
				fields.month = +raw;
				break;
			case 'day':
				fields.day = +raw;
				break;
			case 'hour':
				fields.hour = +raw;
				break;
			case 'minute':
				fields.minute = +raw;
				break;
			case 'second':
				fields.second = +raw;
				break;
			case 'doy':
				fields.doy = +raw;
				break;
			case 'weekdayNumber':
				fields.weekdayNumber = +raw;
				break;
			case 'week':
				fields.week = +raw;
				break;
			case 'weekYear':
				fields.weekYear = +raw;
				break;
			case 'isoWeek':
				fields.isoWeek = +raw;
				break;
			case 'isoWeekYear':
				fields.isoWeekYear = +raw;
				break;
			case 'monthName':
				if (isStrict && isNoName(fields.monthName, fields.monthToken)) {
					return null;
				}
				fields.monthName = raw;
				fields.monthToken = slot.token;
				break;
			case 'weekdayName':
				if (isStrict && isNoName(fields.weekdayName, fields.weekdayToken)) {
					return null;
				}
				fields.weekdayName = raw;
				fields.weekdayToken = slot.token;
				break;
			case 'offset':
				fields.offset = raw;
				break;
			case 'ms':
				fields.ms = Math.max(fields.ms, +raw);
				break;
			case 'unixSeconds':
			case 'unixMs':
				if (isStrict && Math.abs(+raw) * (slot.kind === 'unixMs' ? 1 : 1000) > MAX_DATE_MS) {
					return null;
				}
				break;
		}
	}
	return fields;
}

/**
 * Whether the fields of a text are those of a date that exists. A field the template does not have is not looked at.
 *
 * @param {Object} fields - see fieldsOfMatch()
 * @returns {boolean}
 */
function isInCalendar(fields) {
	const { shortYear, day, monthName, offset } = fields;
	const year = fields.year === -1 && shortYear !== -1 ? shortYear + (shortYear > 68 ? 1900 : 2000) : fields.year;
	if (year !== -1 && (year < 1700 || year > 2199)) {
		return false;
	}
	// Month names must be real names of the token's form (MMMM long, MMM short; any language).
	if (monthName !== null && !isNameOfForm(monthName, fields.monthToken)) {
		return false;
	}
	const month = monthName !== null ? getMonthNumber(monthName) : fields.month;
	if (month === 0 && monthName !== null) {
		return false; // ("Nyakanga" is July in Kinyarwanda and September in Rundi)
	}
	// Year-less templates use a leap year so "29 Feb" stays acceptable without a year context.
	if (month !== -1 && day !== -1 && !isRealDate(year !== -1 ? year : 2000, month, day)) {
		return false;
	}
	return hasRightWeekday(fields, year, month) && isInYear(fields, year) && (offset === null || isValidUtcOffset(offset));
}

/**
 * @param {Object} fields - see fieldsOfMatch()
 * @param {number} year - with its century, -1 when absent
 * @param {number} month - 1-12, -1 when absent
 * @returns {boolean} false when its number or its name is not that of the date
 */
function hasRightWeekday(fields, year, month) {
	const { day, weekdayNumber, weekdayName } = fields;
	if (weekdayNumber !== -1 && year !== -1 && month !== -1 && day !== -1 && weekdayNumber !== getDayOfWeek(year, month, day)) {
		return false;
	}
	return weekdayName === null || isWeekdayConsistent(weekdayName, fields.weekdayToken, year, month, day);
}

/**
 * Whether a year has the day 366 and the weeks 53 of a text. Without an explicit week-year the calendar year is the week-year (moment).
 *
 * @param {Object} fields - see fieldsOfMatch()
 * @param {number} year - with its century, -1 when absent
 * @returns {boolean}
 */
function isInYear({ doy, week, weekYear, isoWeek, isoWeekYear }, year) {
	if (doy === 366 && year !== -1 && !isRealDate(year, 2, 29)) {
		return false;
	}
	const isoYear = isoWeekYear !== -1 ? isoWeekYear : year;
	if (isoWeek === 53 && isoYear !== -1 && isoWeeksInYear(isoYear) < 53) {
		return false;
	}
	const localeYear = weekYear !== -1 ? weekYear : year;
	return week === -1 || localeYear === -1 || week <= localeWeeksInYear(localeYear, global_config.weekStartDay);
}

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
	const compiled = validatorOf(template);
	const text = asString(input);
	if (text.length > MAX_VALIDATION_INPUT_LENGTH) {
		return false;
	}
	const match = compiled.regex.exec(text) ?? (compiled.names ? matchWithKnownNames(template, text) : null);
	if (match === null) {
		const other = composed(text);
		return other !== text && validateDynamicTemplate(template, other, isStrict);
	}
	const fields = fieldsOfMatch(compiled.slots, match, isStrict);
	if (fields === null) {
		return false;
	}
	const { doy, hour, minute, second, ms } = fields;
	if ((doy !== -1 && (doy < 1 || doy > 366)) || (hour !== -1 && !checkHour(hour, minute, second, ms, isStrict, 29))) {
		return false;
	}
	return !isStrict || isInCalendar(fields);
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
	slotOfToken,
	groupsOfToken,
	knownNameSources,
	compileValidator,
	validateDynamicTemplate,
	isWeekdayConsistent,
};
