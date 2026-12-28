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
const offsets = require('./src/timezone/offset');
const wall_clock = require('./src/timezone/wall-clock');
const info = require('./src/timezone/info');
const { duration } = require('./src/math/duration');
const { format_validators } = require('./src/validate/numeric');
const { validateDynamicTemplate, compileValidator } = require('./src/validate/dynamic');
const { parseTemplateFields } = require('./src/validate/template-fields');
const { strictTemplateCheck } = require('./src/validate/strict');
const fields = require('./src/format/converter');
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
const global_timezone = require('./src/parse/global-timezone');

// These rely on the timezone of the system. The class notices that it has changed before it uses them; here they do it.
const following =
	(call) =>
	(...args) => {
		followSystemTimezone();
		return call(...args);
	};
const { getTimezoneOffset, checkTimezone, systemOffsetAt } = offsets;
const offsetAt = following(offsets.offsetAt);
const isUtcZone = following(offsets.isUtcZone);
const toWallClock = following(wall_clock.toWallClock);
const wallClockToInstant = following(wall_clock.wallClockToInstant);
const keepSystemOffset = following(wall_clock.keepSystemOffset);
const { getAvailableTimezones, getTimezoneAbbreviation, getTimezoneLongName } = info;
const getTimezoneInfo = following(info.getTimezoneInfo);
const convertToTimezone = following(info.convertToTimezone);
const isDST = following(info.isDST);
const converter = following(fields.converter);
const { ABSOLUTE_FORMATS } = global_timezone;
const parseWithTimezone = following(global_timezone.parseWithTimezone);

// Only names here, no calls: Node.js looks for them without running the file, for `import { duration } from 'kk-date/functions.js'`,
// and stops at the first value that is anything else.

module.exports = {
	getTimezoneOffset,
	parseWithTimezone,
	checkTimezone,
	getTimezoneInfo,
	convertToTimezone,
	getAvailableTimezones,
	isDST,
	getTimezoneAbbreviation,
	padZero,
	absFloor,
	duration,
	dateTimeFormat,
	converter,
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
	offsetAt,
	isUtcZone,
	toWallClock,
	wallClockToInstant,
	keepSystemOffset,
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
