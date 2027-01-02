// The constructor's format argument when it is none of the predefined ones: any combination of tokens. How a text is divided among them is decided
// where isValid() does it (validate/dynamic.js), which is asked here with another question: not whether there is a date, but which one.

const { DAY_MS, HOUR_MS, MINUTE_MS } = require('../core/numbers');
const { boundedSet } = require('../core/bounded-set');
const { shown } = require('../core/errors');
const { presentMs } = require('../core/now');
const {
	daysFromCivil,
	civilFromDays,
	startOfWeek,
	weekdayOf,
	isRealDate,
	isUsualYear,
	getDayOfYear,
	getIsoWeekInfo,
	getLocaleWeekInfo,
} = require('../calendar/fields');
const { EVERY_DAY, getMonthNumber, monthOfDate, weekdaysInTemplate } = require('../locale/names');
const { tokensOf } = require('../format/compile');
const { offsetAt } = require('../timezone/offset');
const { validateDynamicTemplate, validatorOf, fieldsOfMatch, someDivision, yearOf, isInCalendar } = require('../validate/dynamic');
const { localFromFields, localFromDay, parseToday, isStrictParse, timezoneOfParse, noteTimezoneUsed } = require('./capture');
const { offsetOf } = require('./zone-remark');
const { global_config } = require('../../constants');

// What a token is about, by its kind (see validatorTokenMap). Those with the same letter say the same thing
const LETTERS = {
	year: 'Y',
	shortYear: 'Y',
	quarter: 'Q',
	month: 'M',
	monthName: 'M',
	day: 'D',
	doy: 'J',
	week: 'w',
	weekYear: 'g',
	shortWeekYear: 'g',
	isoWeek: 'W',
	isoWeekYear: 'G',
	shortIsoWeekYear: 'G',
	weekdayNumber: 'd',
	isoWeekday: 'E',
	localeWeekday: 'e',
	weekdayName: 'n',
	hour: 'H',
	hour24: 'H',
	hour12: 'H',
	half: 'a',
	minute: 'm',
	second: 's',
	ms: 'S',
	zone: 'z',
	unixSeconds: 'X',
	unixMs: 'X',
};

// template -> see planOf(), null for one that names no date
const plans = new Map();
const MAX_KEPT_LENGTH = 128;
const YEARS = ['YYYY', 'GGGG', 'gggg'];

/**
 * Which tokens of a template tell the date. Either it has a complete one (YYYY-MM-DD, YYYY-DDDD, GGGG-WW-E, a timestamp), and everything else is
 * compared with it. Or what it has belongs together, and the rest is that of today: a part of year, quarter, month and day; a day of the year; a week
 * with its own year; a weekday. The others are not read, whatever the text is: with "YYYY-[W]WW", the first week of January would be that of another
 * year, "MMMM dddd" has four or five days, and "YYYY DD" twelve.
 *
 * @param {string} template
 * @returns {{way: string, isIso: boolean, isDayGiven: boolean, hasTime: boolean, isChecked: boolean, isCacheable: boolean}|null} way: what the day is
 * found with: 'D' (a date), 'J' (a day of the year), 'W' (a week) or 'n' (a weekday); isIso: of the week; isDayGiven: whether a weekday is only a
 * remark; isChecked: whether tokens can contradict each other; isCacheable: whether the same text is the same date with another weekStartDay, and
 * with an offset on another day
 */
function planOf(template) {
	let plan = plans.get(template);
	if (plan === undefined) {
		const tokens = tokensOf(template);
		const isLiteral = ([, literal]) => literal !== undefined;
		// (there is no token for more digits: YYYYYY would be YYYY and YY, and "002020" the year 20)
		const isLongYear = ({ 0: token, index }) => YEARS.includes(token) && template[index + 4] === token[0];
		plan = tokens.every(isLiteral) || tokens.some(isLongYear) ? null : makePlan(validatorOf(template, false).slots.map(({ kind }) => LETTERS[kind]));
		if (template.length <= MAX_KEPT_LENGTH) {
			boundedSet(plans, template, plan);
		}
	}
	return plan;
}

function makePlan(letters) {
	const has = (some) => letters.some((letter) => some.includes(letter));
	const hasAll = (all) => [...all].every(has);
	const isDate = hasAll('YMD');
	const isIsoWeek = hasAll('GW');
	const isWeekDate = has('dEen') && (isIsoWeek || hasAll('gw'));
	const ways = ['YQMD', 'J', 'WG', 'wg'].filter(has).length;
	const isComplete = has('X') || isDate || isWeekDate || hasAll('YJ');
	const isOpen = ways > 1 || (ways === 1 && has('dEen') && !has('DJWw')) || (has('D') && !has('M') && has('YQ'));
	const isNoDate = letters.length > 0 && letters.every((letter) => letter === 'a' || letter === 'z'); // (a template that is too long has none)
	// (AM and PM of a day are its midnight and noon, as in moment: half a day of leave)
	const isHalfOfNone = has('a') && !has('HX') && (!isComplete || has('msS'));
	if (isNoDate || isHalfOfNone || (isOpen && !isComplete)) {
		return null;
	}
	let way = 'D';
	if (!isDate && has('J') && !(isWeekDate && !has('Y'))) {
		way = 'J';
	} else if (!isDate && (isWeekDate || (!has('YQMD') && has('WGwg')))) {
		way = 'W';
	} else if (ways === 0 && has('dEen')) {
		way = 'n';
	}
	return {
		way,
		isIso: isIsoWeek || (has('WG') && !hasAll('gw')),
		isDayGiven: has('DJX'),
		hasTime: has('HmsSa'),
		isChecked: has('X') ? letters.length > 1 : new Set(letters).size < letters.length || has('QJWGwgdEe'),
		isCacheable: way !== 'n' && !has('wge') && (isComplete || !has('z')),
	};
}

/**
 * The days a weekday name stands for, with dd also a longer one: "Fri". (A strict parse has looked at the form before. The other way round, "Alh" for
 * "ddd" is Sunday for format('dd') in Anii, and the short name of Thursday in ten languages)
 *
 * @param {string} name
 * @param {string} token
 * @returns {number} as bits, see weekdaysInTemplate()
 */
const weekdaysNamed = (name, token) => weekdaysInTemplate(name, token) || weekdaysInTemplate(name, 'ddd');

/**
 * @param {number} days - as bits
 * @returns {number} the only one of them, or else -1
 */
const onlyWeekdayOf = (days) => (days !== 0 && (days & (days - 1)) === 0 ? 31 - Math.clz32(days) : -1);

// The days from the start of a week to a weekday
const daysBehind = (weekday, start) => (weekday - start + 7) % 7;

function todayAt(offset) {
	if (offset === null) {
		return parseToday();
	}
	const { year, month, day } = dateOf(Math.floor((presentMs() + offset) / DAY_MS));
	return { year, month: month - 1, day };
}

function dateOf(days) {
	const civil = civilFromDays(days);
	return { year: civil >> 9, month: (civil >> 5) & 15, day: civil & 31 };
}

/**
 * The month of a template with its name.
 *
 * @param {string} name
 * @param {string|null} weekday - its name
 * @param {number} year - -1 when there is none
 * @param {number} day - the same
 * @param {() => {year: number}} [ofToday] - not needed with a year
 * @returns {number} 1-12, or 0
 */
const monthOfTemplate = (name, weekday, year, day, ofToday) =>
	monthOfDate(getMonthNumber(name, true), name, weekday, year === -1 && weekday !== null ? ofToday().year : year, day);

/**
 * A date, with what is missing (-1) as in moment: without any field it is today; otherwise the year is the present one, the month, too, when there is
 * a day, and January without one, and the day is the 1st.
 *
 * @param {number} year
 * @param {number} month - 1-12
 * @param {number} day
 * @param {() => {year: number, month: number, day: number}} ofToday - month is 0-based
 * @returns {{year: number, month: number, day: number}}
 */
function completeDate(year, month, day, ofToday) {
	if (year !== -1 && month !== -1 && day !== -1) {
		return { year, month, day };
	}
	const today = ofToday();
	const isToday = year === -1 && month === -1 && day === -1;
	return {
		year: year !== -1 ? year : today.year,
		month: month !== -1 ? month : day !== -1 || isToday ? today.month + 1 : 1,
		day: day !== -1 ? day : isToday ? today.day : 1,
	};
}

/**
 * That day of the current week (moment), the week starting on the global weekStartDay.
 *
 * @param {{year: number, month: number, day: number}} today - month is 0-based
 * @param {number} weekday
 * @returns {number} the day from 1970-01-01
 */
function dayOfThisWeek({ year, month, day }, weekday) {
	const start = global_config.weekStartDay;
	return startOfWeek(daysFromCivil(year, month, day), start) + daysBehind(weekday, start);
}

/**
 * The day the fields of a text name, with those of today for what is missing (see completeDate()).
 *
 * @param {Object} fields - see fieldsOfMatch()
 * @param {Object} plan
 * @param {number} named - the weekdays all its names stand for, as bits
 * @param {number|null} offset - of the text
 * @returns {number} from 1970-01-01; NaN when there is no such day
 */
function dayOf(fields, plan, named, offset) {
	const { day, quarter, monthName, weekdayName } = fields;
	const ofToday = () => todayAt(offset);
	const year = yearOf(fields.year, fields.shortYear, -1);
	if (plan.way === 'J') {
		return daysFromCivil(year === -1 ? ofToday().year : year, 0, fields.doy);
	}
	if (plan.way === 'D') {
		const month = monthName === null ? fields.month : monthOfTemplate(monthName, weekdayName, year, day, ofToday);
		const date = completeDate(year, month === -1 && quarter !== -1 ? quarter * 3 - 2 : month, day, ofToday);
		const isRight = month !== 0 && isRealDate(date.year, date.month, date.day);
		return isRight ? daysFromCivil(date.year, date.month - 1, date.day) : Number.NaN;
	}
	let weekday = Math.max(fields.weekdayNumber, fields.isoWeekday, fields.localeWeekday);
	if (weekday === -1 && weekdayName !== null) {
		weekday = onlyWeekdayOf(named);
		if (weekday === -1) {
			return Number.NaN; // ("so" is Sunday in German and Saturday in Czech)
		}
	}
	if (plan.way === 'n') {
		return dayOfThisWeek(ofToday(), weekday);
	}
	// 4 January is always in the first ISO week, which starts on Monday, and 1 January in the first one of the others
	const [january, start] = plan.isIso ? [4, 1] : [1, global_config.weekStartDay];
	const week = Math.max(plan.isIso ? fields.isoWeek : fields.week, 1);
	let weekYear = plan.isIso ? yearOf(fields.isoWeekYear, fields.shortIsoWeekYear, year) : yearOf(fields.weekYear, fields.shortWeekYear, year);
	if (weekYear === -1) {
		const today = ofToday();
		weekYear = weekOf({ ...today, month: today.month + 1 }, plan.isIso).year;
	}
	return startOfWeek(daysFromCivil(weekYear, 0, january), start) + (week - 1) * 7 + (weekday === -1 ? 0 : daysBehind(weekday, start));
}

const weekOf = ({ year, month, day }, isIso) =>
	isIso ? getIsoWeekInfo(year, month, day) : getLocaleWeekInfo(year, month, day, global_config.weekStartDay);

/**
 * The hour the fields of a text name.
 *
 * @param {Object} fields - see fieldsOfMatch()
 * @returns {number} NaN when it is not clear: for h without AM or PM (format() always writes them), "14:30 AM"
 */
function hourOf({ hour, hour24, hour12, half }) {
	const known = Math.max(hour, hour24);
	const isEvening = half === 'P';
	if (half === '') {
		return hour12 !== -1 && known === -1 ? Number.NaN : Math.max(known, 0);
	}
	if (hour12 === -1 && known === -1) {
		return isEvening ? 12 : 0;
	}
	// "2:30 PM" with "H:mm A" has only one meaning (and no other one in moment), but it is not what format() writes
	const isTwelve = hour12 !== -1 || (known >= 1 && known <= 12 && !isStrictParse());
	if (isTwelve) {
		return ((hour12 !== -1 ? hour12 : known) % 12) + (isEvening ? 12 : 0);
	}
	return known >= 12 === isEvening ? known : Number.NaN;
}

/**
 * What the fields of a text say together.
 *
 * @param {Object} fields - see fieldsOfMatch()
 * @param {Array<string|undefined>} match
 * @param {Slot[]} slots - see validate/dynamic.js
 * @param {Object} plan
 * @returns {{days: number, time: number, instant: number}|null} time: of the day, in milliseconds; instant: NaN for a wall clock; null when they
 * contradict each other
 */
function readingOf(fields, match, slots, plan) {
	const offset = fields.zone === null ? null : offsetOf(fields.zone) * MINUTE_MS;
	const names =
		fields.weekdayName === null ? [] : slots.filter(({ kind }) => kind === 'weekdayName').map(({ g, token }) => weekdaysNamed(match[g], token));
	const named = names.reduce((all, days) => all & days, EVERY_DAY);
	const milliseconds = +fields.fraction.slice(0, 3).padEnd(3, '0');
	let hour = hourOf(fields);
	let [days, time, instant] = [0, 0, Number.NaN];
	if (Number.isNaN(fields.unix)) {
		days = dayOf(fields, plan, named, offset);
		time = hour * HOUR_MS + Math.max(fields.minute, 0) * MINUTE_MS + Math.max(fields.second, 0) * 1000 + milliseconds;
		instant = offset === null ? instant : days * DAY_MS + time - offset;
	} else {
		instant = fields.unix + (fields.unix % 1000 === 0 ? milliseconds : 0); // ("X.SSS")
		if (plan.isChecked) {
			const wall = instant + (offset ?? offsetOfParse(instant));
			days = Math.floor(wall / DAY_MS);
			time = wall - days * DAY_MS;
			hour = Math.floor(time / HOUR_MS);
		}
	}
	if (Number.isNaN(days + time) || Number.isNaN(offset)) {
		return null;
	}
	const isWeekday = plan.isDayGiven && !isStrictParse() ? !names.includes(0) : (named & (1 << weekdayOf(days))) !== 0;
	if (!isWeekday || (plan.isChecked && !isSaidByAll(slots, match, fields, { days, hour, time, instant, offset }))) {
		return null;
	}
	return { days, time, instant };
}

function offsetOfParse(instant) {
	noteTimezoneUsed();
	return offsetAt(timezoneOfParse(), instant);
}

/**
 * Whether each token of a text, taken alone, says the same as all together: "2024-08-23 W34" does, "2024-08-23 W35" does not. (A weekday by its name
 * is compared before.)
 *
 * @param {Slot[]} slots
 * @param {Array<string|undefined>} match
 * @param {Object} fields - of all of them
 * @param {{days: number, hour: number, time: number, instant: number, offset: number|null}} reading
 * @returns {boolean}
 */
function isSaidByAll(slots, match, fields, { days, hour, time, instant, offset }) {
	const date = dateOf(days);
	const { year, month, day } = date;
	const [isoWeek, week, weekday] = [weekOf(date, true), weekOf(date, false), weekdayOf(days)];
	const milliseconds = time % 1000;
	// An hour of 1 to 12 with AM or PM can be one of 12, see hourOf()
	const isHalf = fields.half !== '' && fields.hour12 === -1 && !isStrictParse();
	const asTold = (told, other) => (isHalf && told >= 1 && told <= 12 && told % 12 === hour % 12 ? told : other);
	const actual = {
		year,
		shortYear: year % 100,
		quarter: Math.ceil(month / 3),
		month,
		day,
		doy: getDayOfYear(year, month, day),
		weekdayNumber: weekday,
		isoWeekday: weekday,
		localeWeekday: weekday,
		isoWeek: isoWeek.week,
		isoWeekYear: isoWeek.year,
		shortIsoWeekYear: isoWeek.year % 100,
		week: week.week,
		weekYear: week.year,
		shortWeekYear: week.year % 100,
		hour: asTold(fields.hour, hour),
		hour24: asTold(fields.hour24, hour % 24),
		hour12: hour % 12 || 12,
		minute: Math.floor(time / MINUTE_MS) % 60,
		second: Math.floor(time / 1000) % 60,
	};
	const numbers = Object.keys(actual);
	return slots.every((slot) => {
		const one = fieldsOfMatch([slot], match, isStrictParse());
		const { monthName, fraction, unix, zone, half } = one;
		return (
			numbers.every((field) => one[field] === -1 || one[field] === actual[field]) &&
			(monthName === null || monthOfTemplate(monthName, fields.weekdayName, year, day) === month) &&
			String(milliseconds).padStart(3, '0').startsWith(fraction.slice(0, 3)) &&
			fields.fraction.startsWith(fraction) &&
			(half === '' || (half === 'P') === hour % 24 >= 12) &&
			(Number.isNaN(unix) || unix === instant || (slot.token === 'X' && unix === instant - milliseconds)) &&
			(zone === null || offsetOf(zone) * MINUTE_MS === offset)
		);
	});
}

/**
 * Reads a text with a template. When it can be divided among the tokens in two ways that are different dates ("111" with "Hm"), it is refused. What
 * a strict parse reads is the same date for every parse: "2024101" with "YYYYMD" is 1 October, as 01 is no D. And four digits from 1700 to 2199 are
 * rather a year than others: "1120211" with "DYYYYM" is 11 January 2021, and not 1 November 1202. Unless it is strict, "1202405" is refused: it would
 * be 12 May 240, as 05 is no M, but can be meant to be 1 May 2024.
 *
 * @param {string} template
 * @param {string} text
 * @param {Object} plan
 * @param {boolean} isStrict
 * @returns {{days: number, time: number, instant: number}|null} see readingOf()
 */
function readText(template, text, plan, isStrict) {
	let reading = null;
	const refuse = () => {
		throw new Error(`Invalid format ! ${shown(template)} ! (${shown(text)} can be read in more than one way)`);
	};
	validateDynamicTemplate(template, text, isStrict, (validator, written) => {
		const { slots, canShare } = validator;
		const read = (fields, match) => {
			const next = isStrict && !isInCalendar(fields) ? null : readingOf(fields, match, slots, plan);
			if (next !== null && reading !== null && !['days', 'time', 'instant'].every((field) => Object.is(next[field], reading[field]))) {
				refuse();
			}
			reading = next ?? reading;
			return false;
		};
		const match = validator.regex.exec(written);
		if (match === null) {
			return null; // (before its divisions are looked for: for a text made to be slow, that can take seconds)
		}
		if (canShare) {
			reading = isStrict ? null : readText(template, text, plan, true);
			const isFar = reading !== null && !isUsualYear(dateOf(reading.days).year);
			if ((isStrict || isFar) && slots.some(({ kind }) => kind === 'year')) {
				someDivision(validator, written, isStrict, read, refuse, isUsualYear);
			}
			if (reading === null) {
				someDivision(validator, written, isStrict, read, refuse);
			}
		} else {
			const fields = fieldsOfMatch(slots, match, isStrict);
			if (fields !== null) {
				read(fields, match);
			}
		}
		return reading !== null || null;
	});
	return reading;
}

/**
 * @param {string} template
 * @param {string} text - one that could not be read with it
 * @returns {string} why: it has another form, the name of a timezone is none of UTC, GMT and an offset, or there is no such date
 */
function reasonOf(template, text) {
	let zone = null;
	const hasForm = validateDynamicTemplate(template, text, false, ({ regex, slots }, written) => {
		const match = regex.exec(written);
		zone = match === null ? null : (fieldsOfMatch(slots, match, false)?.zone ?? null);
		return match !== null || null;
	});
	if (!hasForm) {
		return `Invalid format ! ${shown(template)} !`;
	}
	return zone !== null && Number.isNaN(offsetOf(zone) ?? Number.NaN) ? `Invalid timezone: ${shown(zone)}` : 'Invalid Date';
}

/**
 * Gives an instance the date of a text with any template, see parseForcedTemplate(). With an offset or a timestamp it is an instant, and no wall
 * clock is noted.
 *
 * @param {KkDate} kk
 * @param {string} text
 * @param {string} template
 * @returns {boolean} whether the parse may be cached
 */
function parseTemplate(kk, text, template) {
	const plan = planOf(template);
	if (plan === null) {
		throw new Error(`Unsupported Format! ${shown(template)} !`);
	}
	const reading = readText(template, text, plan, isStrictParse());
	if (reading === null) {
		throw new Error(reasonOf(template, text));
	}
	const { days, time, instant } = reading;
	if (Number.isNaN(instant)) {
		const { year, month, day } = dateOf(days);
		kk.date = plan.hasTime ? localFromFields(year, month - 1, day, 0, 0, 0, time) : localFromDay(year, month - 1, day);
	} else {
		kk.date = new Date(instant);
	}
	kk.detected_format = template;
	return plan.isCacheable;
}

module.exports = { monthOfTemplate, completeDate, onlyWeekdayOf, dayOfThisWeek, dateOf, parseTemplate };
