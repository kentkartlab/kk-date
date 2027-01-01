// Parsing with the constructor's format argument.

const { cc2, cc4 } = require('../core/digits');
const { shown } = require('../core/errors');
const { daysFromCivil, civilFromDays, weekdayOf } = require('../calendar/fields');
const { getWeekdayIndex, getMonthNumber, monthOfDate, isMinWeekday, weekdaysOfName } = require('../locale/names');
const { parseTemplateFields, matchingInput } = require('../validate/template-fields');
const { localFromFields, localFromDay, parseToday, isStrictParse, noteMismatch } = require('./capture');
const { MERIDIEM_SRC } = require('./numeric');
const { format_types, global_config, format_types_regex_cache } = require('../../constants');

// Forced templates whose weekday word is validated (see parseForcedTemplate).
const WEEKDAY_CHECKED_TEMPLATES = new Set(['ddd', 'dddd', 'DD MMMM YYYY dddd', 'DD MMMM dddd YYYY']);

// The first number of a time alone, the others, and AM or PM
const TIME_PARTS_REGEX = new RegExp(`^(\\d\\d?)(:[\\d:.]+)(?:${MERIDIEM_SRC})?$`, 'i');

/**
 * matchingInput() for a time that is written shorter than its template says: "2:30 pm" is "02:30 PM" for 'hh:mm', and "9:30" is
 * "09:30". moment takes them, too, unless it is strict.
 *
 * @param {string} template
 * @param {string} text
 * @returns {string|null}
 */
function matchingTime(template, text) {
	const match = TIME_PARTS_REGEX.exec(text);
	if (match === null) {
		return null;
	}
	const [, first, rest, half] = match;
	return matchingInput(template, `${first.padStart(2, '0')}${rest}${half === undefined ? '' : ` ${half.toUpperCase()}M`}`);
}

// A field, or what stands for one the template does not have (-1)
const given = (field, missing) => (field !== -1 ? field : missing);

/**
 * The date of the fields of a template, with what is missing, see parseForcedTemplate().
 *
 * @param {Object} fields - see parseTemplateFields()
 * @returns {{year: number, month: number, day: number}} month is 1-12
 */
function fullDate(fields) {
	const { year, day, monthName, weekday } = fields;
	let { month } = fields;
	if (monthName !== null) {
		const isYearless = year === -1 && weekday !== null;
		month = monthOfDate(getMonthNumber(monthName, true), monthName, weekday, isYearless ? parseToday().year : year, day);
		if (month === 0) {
			throw new Error('Invalid Date');
		}
	}
	if (year !== -1 && month !== -1 && day !== -1) {
		return { year, month, day };
	}
	const today = parseToday();
	if (year === -1 && month === -1 && day === -1) {
		return weekday === null ? { year: today.year, month: today.month + 1, day: today.day } : dayOfThisWeek(today, weekday);
	}
	return { year: given(year, today.year), month: given(month, day !== -1 ? today.month + 1 : 1), day: given(day, 1) };
}

/**
 * That day of the current week (moment), the week starting on the global weekStartDay.
 *
 * @param {{year: number, month: number, day: number}} today - month is 0-based
 * @param {string} weekday - its name
 * @returns {{year: number, month: number, day: number}} month is 1-12
 */
function dayOfThisWeek(today, weekday) {
	const weekStart = global_config.weekStartDay;
	const days = daysFromCivil(today.year, today.month, today.day);
	const known = getWeekdayIndex(weekday);
	// ("ut" is a word of a time elsewhere, but Tuesday in Slovak: here it can only be a weekday)
	const index = known !== -1 ? known : 31 - Math.clz32(weekdaysOfName(weekday, true));
	const date = civilFromDays(days + ((index - weekStart + 7) % 7) - ((weekdayOf(days) - weekStart + 7) % 7));
	return { year: date >> 9, month: (date >> 5) & 15, day: date & 31 };
}

/**
 * Constructor forced-format parsing: the input must match the template (the default-mode isValid
 * semantics; for a time see matchingTime), and the template's fields then define the date. Missing fields
 * follow moment: no date field at all -> today; otherwise a missing year/month defaults to the
 * current one (month: only when a day is given, else January) and a missing day to the 1st;
 * missing time fields are 0. "Today" is the global timezone's date. A 2-digit year in a YYYY field
 * reads like moment (00-68 -> 2000-2068, 69-99 -> 1969-1999). Hours 24-29 and day overflow roll
 * over like the auto-detected inputs. Weekday names are not cross-checked against the date.
 *
 * @param {KkDate} kk
 * @param {string|number} date
 * @param {string} template
 * @param {(year: number) => number} [withCentury] - the year two digits stand for, moment's way without it
 */
function parseForcedTemplate(kk, date, template, withCentury = (year) => year + (year > 68 ? 1900 : 2000)) {
	if (!format_types_regex_cache.has(template)) {
		throw new Error(`Unsupported Format! ${shown(template)} !`);
	}
	const text = String(date);
	const input = matchingInput(template, text) ?? (isStrictParse() ? null : matchingTime(template, text));
	if (input === null) {
		throw new Error(`Invalid format ! ${format_types[template]} !`);
	}
	// Hot shapes keep their charCode fast paths.
	if (input.length === 10 && template === 'YYYY-MM-DD') {
		kk.date = localFromDay(cc4(input, 0), cc2(input, 5) - 1, cc2(input, 8));
		kk.detected_format = 'YYYY-MM-DD';
		return;
	}
	if (template === 'YYYY-DD-MM') {
		kk.date = localFromDay(cc4(input, 0), cc2(input, 8) - 1, cc2(input, 5));
		kk.detected_format = 'YYYY-DD-MM';
		return;
	}
	const fields = parseTemplateFields(template, input);
	if (fields.yearDigits === 2) {
		fields.year = withCentury(fields.year);
	}
	// Templates no parser ever accepted before must carry a real weekday name (junk words keep
	// failing); the legacy text templates keep their unchecked weekday word.
	if (fields.weekday !== null && WEEKDAY_CHECKED_TEMPLATES.has(template) && weekdaysOfName(fields.weekday, true) === 0) {
		throw new Error(`Invalid format ! ${format_types[template]} !`);
	}
	const { year, month, day } = fullDate(fields);
	if (fields.weekday !== null && isStrictParse()) {
		const weekday = weekdayOf(daysFromCivil(year, month - 1, day));
		// ("to" is Tuesday for format('dd') in Slovenian, and Thursday in Finnish. A template that is given is checked by isValid() as well)
		if ((weekdaysOfName(fields.weekday, true) & (1 << weekday)) === 0 && !isMinWeekday(fields.weekday, weekday)) {
			noteMismatch();
		}
	}
	const hour = fields.hour12 === -1 ? given(fields.hour, 0) : (fields.hour12 % 12) + (fields.meridiem === 'PM' ? 12 : 0);
	const hasTime = fields.hour !== -1 || fields.minute !== -1 || fields.second !== -1; // (with "hh", a template always has the minutes)
	kk.date = hasTime
		? localFromFields(year, month - 1, day, hour, given(fields.minute, 0), given(fields.second, 0), given(fields.ms, 0))
		: localFromDay(year, month - 1, day);
	kk.detected_format = format_types[template];
}

module.exports = { parseForcedTemplate };
