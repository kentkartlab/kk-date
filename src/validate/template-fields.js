// Reads the fields of a predefined template from a text (forced templates, strict validation).

const { ORDINAL_SUFFIX_ALTS, NAME_TOKEN_SRC, escapeForRegex, knownNameSources } = require('./dynamic');
const { composed, getMonthNumber, isValidDayName } = require('../locale/names');
const { boundedSet } = require('../core/bounded-set');
const { MAX_TEXT_LENGTH } = require('../core/numbers');
const { tokensOf } = require('../format/compile');
const { format_types_regex_cache } = require('../../constants');

/*
 * ---------------------------------------------------------------------------
 * Predefined-template field extraction: the constructor's forced-format parser
 * and strict isValid for the predefined templates that have no charCode
 * validator (name templates, 12-hour times, 'YYYY-MM-DD HH' family). Inputs
 * reach it only after matchesTemplate() accepted them, so the patterns here
 * only need to split already-validated shapes into fields.
 * ---------------------------------------------------------------------------
 */

// kind: the field of the group. (Do has a second one, with its suffix)
const forcedParseTokens = {
	YYYY: { src: '(\\d{4}|\\d{2})', kind: 'year' },
	MMMM: { src: NAME_TOKEN_SRC, kind: 'monthName' },
	MMM: { src: NAME_TOKEN_SRC, kind: 'monthName' },
	MM: { src: '(\\d{2})', kind: 'month' },
	Do: { src: `(\\d{1,2})(${ORDINAL_SUFFIX_ALTS})?`, kind: 'day' },
	DD: { src: '(\\d{1,2})', kind: 'day' },
	D: { src: '(\\d{1,2})', kind: 'day' },
	dddd: { src: NAME_TOKEN_SRC, kind: 'weekday' },
	ddd: { src: NAME_TOKEN_SRC, kind: 'weekday' },
	HH: { src: '(\\d{2})', kind: 'hour' },
	hh: { src: '(\\d{2})', kind: 'hour12' },
	mm: { src: '(\\d{2})', kind: 'minute' },
	ss: { src: '(\\d{2})', kind: 'second' },
	SSS: { src: '(\\d{3})', kind: 'ms' },
};

/**
 * Compiles a predefined template into a field-extraction RegExp. Spaces match any whitespace run
 * (the ordinal templates' legacy regexes use \s+). Two legacy shape quirks are mirrored: 'HH:mm'
 * accepts an optional ':ss' tail, and the 12-hour templates carry a trailing ' AM'/' PM'.
 *
 * @param {string} template
 * @param {string} nameSrc - pattern of the name tokens
 * @returns {{regex: RegExp, slots: Slot[]}} see dynamic.js
 */
function compileFieldParser(template, nameSrc) {
	let src = '';
	let groups = 0;
	const slots = [];
	let lastIndex = 0;
	const literal = (text) => escapeForRegex(text).replace(/ /g, '\\s+');
	for (const match of tokensOf(template)) {
		if (match.index > lastIndex) {
			src += literal(template.slice(lastIndex, match.index));
		}
		const token = match[0];
		const spec = forcedParseTokens[token];
		src += spec.src === NAME_TOKEN_SRC ? nameSrc : spec.src;
		slots.push({ g: groups + 1, kind: spec.kind, token });
		groups += token === 'Do' ? 2 : 1;
		lastIndex = match.index + token.length;
	}
	if (template === 'HH:mm') {
		src += '(?::(\\d{2}))?';
		slots.push({ g: groups + 1, kind: 'second', token: 'ss' });
	} else if (template.startsWith('hh:')) {
		src += '\\s+(AM|PM)';
		slots.push({ g: groups + 1, kind: 'meridiem', token: 'A' });
	}
	return { regex: new RegExp(`^${src}$`, 'u'), slots };
}

const compiledFieldParsers = new Map();
// the same templates with a pattern of knownNameSources(), by both (bounded)
const compiledNameParsers = new Map();
// No text date comes close to this length (bounds the regular expressions with free-form names).
const MAX_TEXT_DATE_LENGTH = 128;

/**
 * Splits an input that matches a predefined template into its fields.
 *
 * @param {string} template - a key of format_types
 * @param {string} input
 * @returns {{year: number, yearDigits: number, month: number, monthName: string|null, day: number,
 * ordinal: boolean, weekday: string|null, hour: number, hour12: number, meridiem: string|null,
 * minute: number, second: number, ms: number}|null} null when the input does not fit the template
 */
function parseTemplateFields(template, input) {
	let parser = compiledFieldParsers.get(template);
	if (parser === undefined) {
		parser = compileFieldParser(template, NAME_TOKEN_SRC);
		compiledFieldParsers.set(template, parser);
	}
	return readFields(parser, input) ?? fieldsWithKnownNames(template, input);
}

/**
 * Whether an input has the shape of a predefined template: its legacy regex, which takes any single
 * word of letters for a name, or the same numbers and separators around names kk-date itself prints
 * ("15 févr. 2024", "segunda-feira, 15 janeiro 2024", "15 1月 2024").
 *
 * @param {string} template - a key of format_types_regex
 * @param {string} input
 * @returns {boolean}
 */
function matchesTemplate(template, input) {
	return format_types_regex_cache.get(template).test(input) || fieldsWithKnownNames(template, input) !== null;
}

/**
 * An input as it matches a predefined template: as it is, or else with composed accents (see composed()).
 *
 * @param {string} template - a key of format_types_regex
 * @param {string} input
 * @returns {string|null} null when it does not match
 */
function matchingInput(template, input) {
	if (input.length > MAX_TEXT_LENGTH) {
		return null;
	}
	if (matchesTemplate(template, input)) {
		return input;
	}
	const text = composed(input);
	return text !== input && matchesTemplate(template, text) ? text : null;
}

/**
 * The second case of matchesTemplate(), every name in the input being one kk-date prints, for a text nobody has given a template for.
 *
 * @param {string} template
 * @param {string} input
 * @param {boolean} isCommonOnly - see knownNameSources()
 * @returns {boolean}
 */
function matchesWithKnownNames(template, input, isCommonOnly) {
	return fieldsWithKnownNames(template, input, isCommonOnly, false) !== null;
}

/**
 * The fields of an input in which every name is one kk-date prints.
 *
 * @param {string} template
 * @param {string} input
 * @param {boolean} [isCommonOnly] - see knownNameSources()
 * @param {boolean} [isInTemplate] - false: the template is only tried (see hasTwoSpellings() in locale/names.js)
 * @returns {Object|null} see parseTemplateFields()
 */
function fieldsWithKnownNames(template, input, isCommonOnly, isInTemplate = true) {
	if (!hasNames(template) || input.length > MAX_TEXT_DATE_LENGTH) {
		return null;
	}
	for (const names of knownNameSources(input, isCommonOnly)) {
		const key = `${names}\u0001${template}`;
		let parser = compiledNameParsers.get(key);
		if (parser === undefined) {
			parser = compileFieldParser(template, names);
			boundedSet(compiledNameParsers, key, parser);
		}
		const fields = readFields(parser, input);
		if (
			fields !== null &&
			(fields.monthName === null || getMonthNumber(fields.monthName, isInTemplate) !== 0) &&
			(fields.weekday === null || isValidDayName(fields.weekday, isInTemplate)) &&
			format_types_regex_cache.get(template).test(fields.plain)
		) {
			return fields;
		}
	}
	return null;
}

function hasNames(template) {
	return template.includes('MMM') || template.includes('ddd');
}

const emptyFields = () => ({
	year: -1,
	yearDigits: 0,
	month: -1,
	monthName: null,
	monthToken: '',
	day: -1,
	dayRaw: '',
	dayToken: '',
	ordinal: false,
	weekday: null,
	weekdayToken: '',
	hour: -1,
	hour12: -1,
	meridiem: null,
	minute: -1,
	second: -1,
	ms: -1,
	// the input with a plain word for every name
	plain: '',
});

function readFields(parser, input) {
	const m = parser.regex.exec(input);
	if (m === null) {
		return null;
	}
	const fields = emptyFields();
	const slots = parser.slots;
	let end = 0;
	for (let i = 0; i < slots.length; i++) {
		const slot = slots[i];
		const raw = m[slot.g];
		if (raw === undefined) {
			continue;
		}
		const start = input.indexOf(raw, end);
		fields.plain += input.slice(end, start) + (slot.kind === 'monthName' || slot.kind === 'weekday' ? 'x' : raw);
		end = start + raw.length;
		switch (slot.kind) {
			case 'year':
				fields.year = +raw;
				fields.yearDigits = raw.length;
				break;
			case 'monthName':
				fields.monthName = raw;
				fields.monthToken = slot.token;
				break;
			case 'day':
				fields.day = +raw;
				fields.dayRaw = raw;
				fields.dayToken = slot.token;
				fields.ordinal = slot.token === 'Do' && m[slot.g + 1] !== undefined;
				break;
			case 'weekday':
				fields.weekday = raw;
				fields.weekdayToken = slot.token;
				break;
			case 'meridiem':
				fields.meridiem = raw;
				break;
			case 'month':
				fields.month = +raw;
				break;
			case 'hour':
				fields.hour = +raw;
				break;
			case 'hour12':
				fields.hour12 = +raw;
				break;
			case 'minute':
				fields.minute = +raw;
				break;
			case 'second':
				fields.second = +raw;
				break;
			case 'ms':
				fields.ms = +raw;
				break;
		}
	}
	fields.plain += input.slice(end);
	return fields;
}

module.exports = { parseTemplateFields, matchingInput, matchesWithKnownNames };
