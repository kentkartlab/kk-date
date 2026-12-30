// Strict checks on top of the predefined text templates (moment strict).

const { ZERO } = require('../core/characters');
const { isRealDate } = require('../calendar/fields');
const { isNameOfForm, getMonthNumber } = require('../locale/names');
const { checkHour } = require('./numeric');
const { isWeekdayConsistent } = require('./dynamic');
const { parseTemplateFields } = require('./template-fields');

const SINGLE_SPACES_REGEX = /^[^\s]+(?: [^\s]+)*$/;

/**
 * Strict (moment-strict) semantics for a predefined template validated by its legacy regex:
 * 4-digit years 1700-2199, known month and weekday names, real calendar days (leap years
 * included; year-less templates assume a leap year), wall-clock hours with 24 allowed only as
 * 24:00[:00], and the ordinal suffix that 'Do' requires.
 *
 * @param {string} template
 * @param {string} input
 * @returns {boolean}
 */
function strictTemplateCheck(template, input) {
	const f = parseTemplateFields(template, input);
	if (f.year !== -1 && (f.yearDigits !== 4 || f.year < 1700 || f.year > 2199)) {
		return false;
	}
	let month = f.month;
	if (f.monthName !== null) {
		// a real month name of the token's form (MMMM long, MMM short), in any supported language
		if (!isNameOfForm(f.monthName, f.monthToken)) {
			return false;
		}
		month = getMonthNumber(f.monthName);
		if (month === 0) {
			return false; // ("Nyakanga" is July in Kinyarwanda and September in Rundi)
		}
	}
	if (f.day !== -1) {
		// (without a month, which isValid() has no such template for: only for kk-date/functions)
		if (f.day < 1 || f.day > 31) {
			return false;
		}
		// DD needs two digits; D and Do take none-padded values (moment 2.30 strict)
		if (f.dayToken === 'DD' ? f.dayRaw.length !== 2 : f.dayRaw.length === 2 && f.dayRaw.charCodeAt(0) === ZERO) {
			return false;
		}
		if (month !== -1 && !isRealDate(f.year !== -1 ? f.year : 2000, month, f.day)) {
			return false;
		}
		// (the patterns with Do take tabs and several spaces)
		if (f.dayToken === 'Do' && (!f.ordinal || !SINGLE_SPACES_REGEX.test(input))) {
			return false;
		}
	}
	if (f.weekday !== null && !isWeekdayConsistent(f.weekday, f.weekdayToken, f.year, month, f.day)) {
		return false;
	}
	if (f.hour !== -1 && !checkHour(f.hour, f.minute, f.second, f.ms, true, 29)) {
		return false;
	}
	return true;
}

module.exports = { strictTemplateCheck };
