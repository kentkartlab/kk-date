// Compiles a format template into token and literal parts.

const { format_derived_flags, format_part_types, compiled_templates } = require('../../constants');

// Longest-first alternation within every shared-prefix family so multi-char
// tokens win over their prefixes (MMMM > MMM > MM > Mo > M, DDDD > DDDo >
// DDD > Do > DD > D, ...). The leading group captures [bracketed] literals,
// dayjs/moment style. S{1,9} greedily matches fractional-second runs.
// Single g, G, Y, o, q, T are deliberately not tokens and stay literal.
const format_token_regex =
	/(\[[^\]]*\])|YYYY|YY|MMMM|MMM|MM|Mo|M|Qo|Q|DDDD|DDDo|DDD|Do|DD|D|dddd|ddd|dd|do|d|E|e|wo|ww|w|Wo|WW|W|gggg|gg|GGGG|GG|HH|H|hh|h|kk|k|mm|m|ss|s|S{1,9}|A|a|X|x|zzz|zz|z|ZZ|Z/g;

const ymd_fields = ['year', 'month', 'day'];
const derived_dow = format_derived_flags.YMD | format_derived_flags.DOW;
const derived_doy = format_derived_flags.YMD | format_derived_flags.DOY;
const derived_iso_week = format_derived_flags.YMD | format_derived_flags.ISO_WEEK;
const derived_locale_week = format_derived_flags.YMD | format_derived_flags.LOCALE_WEEK;

// Token compile table: part kind + the converter fields it needs + the
// derived-value bits the formatter core must precompute. name: locale-aware
// name token (the NAME part keeps the token itself in v); hour12/meridiem
// feed has12h/appendMeridiem. S{1,9} runs other than SSS are handled in
// compileFormat (MS_FRACTION keeps the run in v).
const token_parts = {
	YYYY: { t: format_part_types.YEAR, fields: ['year'] },
	YY: { t: format_part_types.YEAR2, fields: ['year'] },
	MMMM: { t: format_part_types.NAME, name: true },
	MMM: { t: format_part_types.NAME, name: true },
	MM: { t: format_part_types.MONTH, fields: ['month'] },
	Mo: { t: format_part_types.MONTH_ORDINAL, fields: ['month'] },
	M: { t: format_part_types.MONTH_UNPADDED, fields: ['month'] },
	Qo: { t: format_part_types.QUARTER_ORDINAL, fields: ['month'] },
	Q: { t: format_part_types.QUARTER, fields: ['month'] },
	DDDD: { t: format_part_types.DAY_OF_YEAR_PADDED, fields: ymd_fields, derived: derived_doy },
	DDDo: { t: format_part_types.DAY_OF_YEAR_ORDINAL, fields: ymd_fields, derived: derived_doy },
	DDD: { t: format_part_types.DAY_OF_YEAR, fields: ymd_fields, derived: derived_doy },
	Do: { t: format_part_types.DAY_ORDINAL, fields: ['day'] },
	DD: { t: format_part_types.DAY, fields: ['day'] },
	D: { t: format_part_types.DAY_UNPADDED, fields: ['day'] },
	dddd: { t: format_part_types.NAME, name: true },
	ddd: { t: format_part_types.NAME, name: true },
	dd: { t: format_part_types.NAME, name: true },
	do: { t: format_part_types.WEEKDAY_ORDINAL, fields: ymd_fields, derived: derived_dow },
	d: { t: format_part_types.WEEKDAY, fields: ymd_fields, derived: derived_dow },
	E: { t: format_part_types.WEEKDAY_ISO, fields: ymd_fields, derived: derived_dow },
	e: { t: format_part_types.WEEKDAY_LOCALE, fields: ymd_fields, derived: derived_dow },
	wo: { t: format_part_types.WEEK_ORDINAL, fields: ymd_fields, derived: derived_locale_week },
	ww: { t: format_part_types.WEEK_PADDED, fields: ymd_fields, derived: derived_locale_week },
	w: { t: format_part_types.WEEK, fields: ymd_fields, derived: derived_locale_week },
	gggg: { t: format_part_types.WEEK_YEAR, fields: ymd_fields, derived: derived_locale_week },
	gg: { t: format_part_types.WEEK_YEAR2, fields: ymd_fields, derived: derived_locale_week },
	Wo: { t: format_part_types.ISO_WEEK_ORDINAL, fields: ymd_fields, derived: derived_iso_week },
	WW: { t: format_part_types.ISO_WEEK_PADDED, fields: ymd_fields, derived: derived_iso_week },
	W: { t: format_part_types.ISO_WEEK, fields: ymd_fields, derived: derived_iso_week },
	GGGG: { t: format_part_types.ISO_WEEK_YEAR, fields: ymd_fields, derived: derived_iso_week },
	GG: { t: format_part_types.ISO_WEEK_YEAR2, fields: ymd_fields, derived: derived_iso_week },
	HH: { t: format_part_types.HOURS, fields: ['hours'] },
	H: { t: format_part_types.HOURS_UNPADDED, fields: ['hours'] },
	hh: { t: format_part_types.HOUR12, fields: ['hours'], hour12: true },
	h: { t: format_part_types.HOUR12_UNPADDED, fields: ['hours'], hour12: true },
	kk: { t: format_part_types.HOUR24_PADDED, fields: ['hours'] },
	k: { t: format_part_types.HOUR24, fields: ['hours'] },
	mm: { t: format_part_types.MINUTES, fields: ['minutes'] },
	m: { t: format_part_types.MINUTES_UNPADDED, fields: ['minutes'] },
	ss: { t: format_part_types.SECONDS, fields: ['seconds'] },
	s: { t: format_part_types.SECONDS_UNPADDED, fields: ['seconds'] },
	SSS: { t: format_part_types.MILLISECONDS, fields: ['milliseconds'] },
	A: { t: format_part_types.MERIDIEM_UPPER, fields: ['hours'], meridiem: true },
	a: { t: format_part_types.MERIDIEM_LOWER, fields: ['hours'], meridiem: true },
	X: { t: format_part_types.UNIX_SECONDS },
	x: { t: format_part_types.UNIX_MS },
	zzz: { t: format_part_types.TZ_LONG },
	zz: { t: format_part_types.TZ_ABBR },
	z: { t: format_part_types.TZ_ABBR },
	ZZ: { t: format_part_types.OFFSET_BASIC, derived: format_derived_flags.OFFSET },
	Z: { t: format_part_types.OFFSET_COLON, derived: format_derived_flags.OFFSET },
};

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

function addField(fields, field) {
	if (fields.indexOf(field) === -1) {
		fields.push(field);
	}
}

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
 * @returns {{parts: Array<{t: number, v: string}>, fields: string[], has12h: boolean, appendMeridiem: boolean, derived: number}}
 */
function compileFormat(template) {
	if (typeof template !== 'string') {
		throw new Error('template is not right');
	}
	const parts = [];
	const fields = [];
	let tokenCount = 0;
	let usedHour12 = false;
	let explicitMeridiem = false;
	let derived = 0;
	let lastIndex = 0;
	format_token_regex.lastIndex = 0;
	let match = format_token_regex.exec(template);
	while (match !== null) {
		if (match.index > lastIndex) {
			pushLiteral(parts, template.slice(lastIndex, match.index));
		}
		const token = match[0];
		if (match[1] !== undefined) {
			pushLiteral(parts, token.slice(1, -1));
		} else {
			tokenCount++;
			const token_part = token_parts[token];
			if (token_part !== undefined) {
				parts.push({ t: token_part.t, v: token_part.name === true ? token : '' });
				const token_fields = token_part.fields;
				if (token_fields !== undefined) {
					for (let i = 0; i < token_fields.length; i++) {
						addField(fields, token_fields[i]);
					}
				}
				if (token_part.hour12 === true) {
					usedHour12 = true;
				}
				if (token_part.meridiem === true) {
					explicitMeridiem = true;
				}
				if (token_part.derived !== undefined) {
					derived |= token_part.derived;
				}
			} else {
				// Only S{1,9} runs of length 1, 2, 4..9 reach here (SSS is in the map).
				parts.push({ t: format_part_types.MS_FRACTION, v: token });
				addField(fields, 'milliseconds');
			}
		}
		lastIndex = format_token_regex.lastIndex;
		match = format_token_regex.exec(template);
	}
	if (lastIndex < template.length) {
		pushLiteral(parts, template.slice(lastIndex));
	}
	if (tokenCount === 0) {
		throw new Error('template is not right');
	}
	return Object.freeze({
		parts,
		fields,
		has12h: usedHour12 || explicitMeridiem,
		appendMeridiem: usedHour12 && !explicitMeridiem,
		derived,
	});
}

/**
 * Returns the cached compiled template, compiling it on first use.
 *
 * @param {string} template
 * @returns {{parts: Array<{t: number, v: string}>, fields: string[], has12h: boolean, appendMeridiem: boolean, derived: number}}
 */
function getCompiledTemplate(template) {
	let compiled = compiled_templates.get(template);
	if (compiled === undefined) {
		compiled = compileFormat(template);
		if (compiled_templates.size > 1000) {
			compiled_templates.clear();
		}
		compiled_templates.set(template, compiled);
	}
	return compiled;
}

module.exports = { format_token_regex, compileFormat, getCompiledTemplate };
