// The internal helpers live in src/. This file keeps require('kk-date/functions') working.
const { padZero, absFloor } = require('./src/core/numbers');
const { num2, num4 } = require('./src/core/digits');
const { boundedSet } = require('./src/core/bounded-set');
const { getOrdinal, getDayOfWeek, getDayOfYear, getIsoWeekInfo, getLocaleWeekInfo, isRealDate, daysInMonth } = require('./src/calendar/fields');
const {
	isValidMonth,
	isValidDayName,
	getMonthNumber,
	takeLocaleNamesUsed,
	configuredLanguage,
	isNameOfForm,
	getWeekdayIndex,
} = require('./src/locale/names');
const { dateTimeFormat } = require('./src/locale/formatters');
const { followSystemTimezone } = require('./src/timezone/system');
const { getTimezoneOffset, checkTimezone, offsetAt, isUtcZone, systemOffsetAt } = require('./src/timezone/offset');
const { toWallClock, wallClockToInstant, keepSystemOffset } = require('./src/timezone/wall-clock');
const {
	getTimezoneInfo,
	convertToTimezone,
	getAvailableTimezones,
	isDST,
	getTimezoneAbbreviation,
	getTimezoneLongName,
} = require('./src/timezone/info');
const { duration } = require('./src/math/duration');
const { format_validators } = require('./src/validate/numeric');
const { validateDynamicTemplate, compileValidator } = require('./src/validate/dynamic');
const { parseTemplateFields } = require('./src/validate/template-fields');
const { strictTemplateCheck } = require('./src/validate/strict');
const { converter } = require('./src/format/converter');
const { compileFormat, getCompiledTemplate } = require('./src/format/compile');
const {
	ensureToday,
	parseToday,
	localFromFields,
	takeParsedWall,
	takeParsedToday,
	resetParseCapture,
	setWallCapture,
	captureWallForParse,
} = require('./src/parse/capture');
const { tryParseTextDate } = require('./src/parse/text-date');
const { parseWithTimezone, ABSOLUTE_FORMATS } = require('./src/parse/global-timezone');

// These rely on the timezone of the system. The class notices that it has changed before it uses them; here they do it.
const following =
	(call) =>
	(...args) => {
		followSystemTimezone();
		return call(...args);
	};

module.exports = {
	getTimezoneOffset,
	parseWithTimezone: following(parseWithTimezone),
	checkTimezone,
	getTimezoneInfo: following(getTimezoneInfo),
	convertToTimezone: following(convertToTimezone),
	getAvailableTimezones,
	isDST: following(isDST),
	getTimezoneAbbreviation,
	padZero,
	absFloor,
	duration,
	dateTimeFormat,
	converter: following(converter),
	compileFormat,
	getCompiledTemplate,
	isValidMonth,
	isValidDayName,
	getMonthNumber,
	tryParseTextDate,
	num2,
	num4,
	getOrdinal,
	getDayOfWeek,
	getDayOfYear,
	getIsoWeekInfo,
	getLocaleWeekInfo,
	getTimezoneLongName,
	format_validators,
	validateDynamicTemplate,
	compileValidator,
	isRealDate,
	offsetAt: following(offsetAt),
	isUtcZone: following(isUtcZone),
	toWallClock: following(toWallClock),
	wallClockToInstant: following(wallClockToInstant),
	keepSystemOffset: following(keepSystemOffset),
	systemOffsetAt,
	daysInMonth,
	ensureToday,
	parseToday,
	localFromFields,
	takeParsedWall,
	takeLocaleNamesUsed,
	takeParsedToday,
	resetParseCapture,
	configuredLanguage,
	setWallCapture,
	captureWallForParse,
	parseTemplateFields,
	strictTemplateCheck,
	boundedSet,
	isNameOfForm,
	getWeekdayIndex,
	ABSOLUTE_FORMATS,
};
