// Compiles a format template into token and literal parts.

const { format_derived_flags, format_part_types, compiled_templates } = require('../../constants');

// Longest-first alternation within every shared-prefix family so multi-char
// tokens win over their prefixes (MMMM > MMM > MM > Mo > M, DDDD > DDDo >
// DDD > Do > DD > D, ...). The leading group captures [bracketed] literals,
// dayjs/moment style. S{1,9} greedily matches fractional-second runs.
// Single g, G, Y, o, q, T are deliberately not tokens and stay literal.
const formatTokenRegex =
	/(\[[^\]]*\])|YYYY|YY|MMMM|MMM|MM|Mo|M|Qo|Q|DDDD|DDDo|DDD|Do|DD|D|dddd|ddd|dd|do|d|E|e|wo|ww|w|Wo|WW|W|gggg|gg|GGGG|GG|HH|H|hh|h|kk|k|mm|m|ss|s|S{1,9}|A|a|X|x|zzz|zz|z|ZZ|Z/g;
// The same without brackets
const unbracketedTokenRegex = new RegExp(formatTokenRegex.source.replace(/^\(.*?\)\|/, ''), 'g');

// Token compile table: part kind + the derived-value bits the formatter core
// must precompute. name: locale-aware name token (the NAME part keeps the
// token itself in v); hour12/meridiem decide appendMeridiem. S{1,9} runs
// other than SSS are handled in compileFormat (MS_FRACTION keeps the run in v).
const tokenParts = {
	YYYY: { t: format_part_types.YEAR },
	YY: { t: format_part_types.YEAR2 },
	MMMM: { t: format_part_types.NAME, name: true },
	MMM: { t: format_part_types.NAME, name: true },
	MM: { t: format_part_types.MONTH },
	Mo: { t: format_part_types.MONTH_ORDINAL },
	M: { t: format_part_types.MONTH_UNPADDED },
	Qo: { t: format_part_types.QUARTER_ORDINAL },
	Q: { t: format_part_types.QUARTER },
	DDDD: { t: format_part_types.DAY_OF_YEAR_PADDED, derived: format_derived_flags.DOY },
	DDDo: { t: format_part_types.DAY_OF_YEAR_ORDINAL, derived: format_derived_flags.DOY },
	DDD: { t: format_part_types.DAY_OF_YEAR, derived: format_derived_flags.DOY },
	Do: { t: format_part_types.DAY_ORDINAL },
	DD: { t: format_part_types.DAY },
	D: { t: format_part_types.DAY_UNPADDED },
	dddd: { t: format_part_types.NAME, name: true },
	ddd: { t: format_part_types.NAME, name: true },
	dd: { t: format_part_types.NAME, name: true },
	do: { t: format_part_types.WEEKDAY_ORDINAL },
	d: { t: format_part_types.WEEKDAY },
	E: { t: format_part_types.WEEKDAY_ISO },
	e: { t: format_part_types.WEEKDAY_LOCALE },
	wo: { t: format_part_types.WEEK_ORDINAL, derived: format_derived_flags.LOCALE_WEEK },
	ww: { t: format_part_types.WEEK_PADDED, derived: format_derived_flags.LOCALE_WEEK },
	w: { t: format_part_types.WEEK, derived: format_derived_flags.LOCALE_WEEK },
	gggg: { t: format_part_types.WEEK_YEAR, derived: format_derived_flags.LOCALE_WEEK },
	gg: { t: format_part_types.WEEK_YEAR2, derived: format_derived_flags.LOCALE_WEEK },
	Wo: { t: format_part_types.ISO_WEEK_ORDINAL, derived: format_derived_flags.ISO_WEEK },
	WW: { t: format_part_types.ISO_WEEK_PADDED, derived: format_derived_flags.ISO_WEEK },
	W: { t: format_part_types.ISO_WEEK, derived: format_derived_flags.ISO_WEEK },
	GGGG: { t: format_part_types.ISO_WEEK_YEAR, derived: format_derived_flags.ISO_WEEK },
	GG: { t: format_part_types.ISO_WEEK_YEAR2, derived: format_derived_flags.ISO_WEEK },
	HH: { t: format_part_types.HOURS },
	H: { t: format_part_types.HOURS_UNPADDED },
	hh: { t: format_part_types.HOUR12, hour12: true },
	h: { t: format_part_types.HOUR12_UNPADDED, hour12: true },
	kk: { t: format_part_types.HOUR24_PADDED },
	k: { t: format_part_types.HOUR24 },
	mm: { t: format_part_types.MINUTES },
	m: { t: format_part_types.MINUTES_UNPADDED },
	ss: { t: format_part_types.SECONDS },
	s: { t: format_part_types.SECONDS_UNPADDED },
	SSS: { t: format_part_types.MILLISECONDS },
	A: { t: format_part_types.MERIDIEM_UPPER, meridiem: true },
	a: { t: format_part_types.MERIDIEM_LOWER, meridiem: true },
	X: { t: format_part_types.UNIX_SECONDS },
	x: { t: format_part_types.UNIX_MS },
	zzz: { t: format_part_types.TZ_LONG },
	zz: { t: format_part_types.TZ_ABBR },
	z: { t: format_part_types.TZ_ABBR },
	ZZ: { t: format_part_types.OFFSET_BASIC },
	Z: { t: format_part_types.OFFSET_COLON },
};

/**
 * The tokens and [bracketed] literals of a template, in order. A "[" without a "]" behind it is a character like any
 * other. To see that, the pattern reads up to the end of the template, for each of them: so it only gets the part up to
 * the last "]", and a long template takes no longer than its length.
 *
 * @param {string} template
 * @returns {Array<RegExpExecArray>} matches of formatTokenRegex
 */
function tokensOf(template) {
	const tokens = [];
	const end = template.lastIndexOf(']') + 1;
	const find = (regex, text, start) => {
		regex.lastIndex = 0;
		for (let match = regex.exec(text); match !== null; match = regex.exec(text)) {
			match.index += start;
			tokens.push(match);
		}
	};
	find(formatTokenRegex, template.slice(0, end), 0);
	find(unbracketedTokenRegex, template.slice(end), end);
	return tokens;
}

function pushLiteral(parts, text) {
	if (text === '') {
		return;
	}
	const last = parts.length > 0 ? parts[parts.length - 1] : null;
	if (last && last.t === format_part_types.LITERAL) {
		last.v += text;
	} else {
		parts.push({ t: format_part_types.LITERAL, v: text });
	}
}

const DAY_PARTS = new Set([format_part_types.DAY, format_part_types.DAY_UNPADDED, format_part_types.DAY_ORDINAL]);
const MONTH_NUMBER_PARTS = new Set([format_part_types.MONTH, format_part_types.MONTH_UNPADDED, format_part_types.MONTH_ORDINAL]);

/**
 * Whether the last token is the day of the month. A month behind it has another form in many languages:
 * "15 января", but "январь 2024" (moment decides it the same way).
 *
 * @param {Array<{t: number, v: string}>} parts - so far
 * @returns {boolean}
 */
function followsDay(parts) {
	let i = parts.length - 1;
	while (i >= 0 && parts[i].t === format_part_types.LITERAL) {
		i--;
	}
	return i >= 0 && DAY_PARTS.has(parts[i].t);
}

/**
 * Marks the months in front of a day: in some languages they have the form of a date there, too ("2024 m. sausio 15 d."). In front of a
 * day that has the number of its month behind it ("MMMM, DD.MM.YYYY"), the name is no part of the date.
 *
 * @param {Array<{t: number, v: string}>} parts
 */
function markMonthsBeforeDay(parts) {
	const tokens = parts.filter(({ t }) => t !== format_part_types.LITERAL);
	const months = tokens.filter(({ v }, i) => {
		const [day, behind] = [tokens[i + 1], tokens[i + 2]];
		return (v === 'MMMM' || v === 'MMM') && day !== undefined && DAY_PARTS.has(day.t) && !MONTH_NUMBER_PARTS.has(behind?.t);
	});
	for (const month of months) {
		month.v += ' before day';
	}
}

/**
 * Marks the weekdays next to any other token: a few languages write their full names in small letters there ("pirmdiena, 1. janvāris"
 * in Latvian, "Pirmdiena" alone).
 *
 * @param {Array<{t: number, v: string}>} parts
 */
function markWeekdaysInDate(parts) {
	const tokens = parts.filter(({ t }) => t !== format_part_types.LITERAL);
	const weekdays = tokens.filter(({ t, v }) => t === format_part_types.NAME && v[0] === 'd');
	if (weekdays.length < tokens.length) {
		for (const weekday of weekdays.filter(({ v }) => v === 'dddd')) {
			weekday.v = 'dddd in date';
		}
	}
}

/**
 * Marks the names with a period of the template directly behind them: "D. MMM. YYYY" has one period in every language, also where the abbreviation
 * has one itself ("3. Okt. 2024" and "3. Mai. 2024" in German), as no language writes two.
 *
 * @param {Array<{t: number, v: string}>} parts
 */
function markNamesWithPeriod(parts) {
	parts.forEach((part, i) => {
		const behind = parts[i + 1];
		if (part.t === format_part_types.NAME && behind?.t === format_part_types.LITERAL && behind.v[0] === '.') {
			part.v += '.';
		}
	});
}

// Longer templates, and longer texts of short ones, are not kept: 8,000 texts of 10 KB would take 80 MB
const MAX_KEPT_LENGTH = 256;
// Every compiled template has a number of its own, also one that is compiled again
let nextTemplateId = 0;

/**
 * Compiles a format template into parts consumable by the formatter core.
 * Supports the full moment/dayjs display-token vocabulary (except era tokens
 * and the localized LT/L/LL macros): year (YYYY YY), month (MMMM MMM MM Mo M),
 * quarter (Q Qo), day (DD Do D), day of year (DDDD DDDo DDD), weekday
 * (dddd ddd dd do d e E), week + week-year (ww wo w gggg gg), ISO week +
 * week-year (WW Wo W GGGG GG), hour (HH H hh h kk k), minute (mm m),
 * second (ss s), fractional seconds (S..SSSSSSSSS), meridiem (A a),
 * timezone (Z ZZ z zz zzz) and unix (X x). [Bracketed] text is emitted
 * literally; any other character passes through as-is. When hh/h is used
 * without an explicit A/a, ' AM'/' PM' is appended to the end of the output
 * (legacy hh:mm behavior).
 *
 * @param {string} template
 * @returns {{id: number, parts: Array<{t: number, v: string}>, appendMeridiem: boolean, derived: number}}
 */
function compileFormat(template) {
	if (typeof template !== 'string') {
		throw new Error('template is not right');
	}
	const parts = [];
	let tokenCount = 0;
	let usedHour12 = false;
	let explicitMeridiem = false;
	let derived = 0;
	let lastIndex = 0;
	for (const match of tokensOf(template)) {
		if (match.index > lastIndex) {
			pushLiteral(parts, template.slice(lastIndex, match.index));
		}
		const token = match[0];
		if (match[1] !== undefined) {
			pushLiteral(parts, token.slice(1, -1));
		} else {
			tokenCount++;
			const tokenPart = tokenParts[token];
			if (tokenPart !== undefined) {
				let name = tokenPart.name === true ? token : '';
				if ((token === 'MMMM' || token === 'MMM') && followsDay(parts)) {
					name += ' in date';
				}
				parts.push({ t: tokenPart.t, v: name });
				if (tokenPart.hour12 === true) {
					usedHour12 = true;
				}
				if (tokenPart.meridiem === true) {
					explicitMeridiem = true;
				}
				if (tokenPart.derived !== undefined) {
					derived |= tokenPart.derived;
				}
			} else {
				// Only S{1,9} runs of length 1, 2, 4..9 reach here (SSS is in the map).
				parts.push({ t: format_part_types.MS_FRACTION, v: token });
			}
		}
		lastIndex = match.index + token.length;
	}
	if (lastIndex < template.length) {
		pushLiteral(parts, template.slice(lastIndex));
	}
	if (tokenCount === 0) {
		throw new Error('template is not right');
	}
	markMonthsBeforeDay(parts);
	markWeekdaysInDate(parts);
	markNamesWithPeriod(parts);
	return Object.freeze({
		id: nextTemplateId++,
		parts,
		appendMeridiem: usedHour12 && !explicitMeridiem,
		derived,
	});
}

/**
 * Returns the cached compiled template, compiling it on first use.
 *
 * @param {string} template
 * @returns {{id: number, parts: Array<{t: number, v: string}>, appendMeridiem: boolean, derived: number}}
 */
function getCompiledTemplate(template) {
	let compiled = compiled_templates.get(template);
	if (compiled === undefined) {
		compiled = compileFormat(template);
		if (compiled_templates.size > 1000) {
			compiled_templates.clear();
		}
		if (template.length <= MAX_KEPT_LENGTH) {
			compiled_templates.set(template, compiled);
		}
	}
	return compiled;
}

module.exports = { MAX_KEPT_LENGTH, formatTokenRegex, tokensOf, compileFormat, getCompiledTemplate };
