// The timezone of the system, which can change while a program runs: process.env.TZ is assigned (by dotenv, in a test), or
// the computer is in another country and the browser or the app stayed open. Date follows at once; so does everything here.

const { intl, askIntl, dateTimeFormat, noteIntl, followIntl } = require('../core/intl');
const { NativeDate, isOfEngine, presentDate } = require('../core/now');

// The timezones whose offset has changed twice in less than 19 days: V8 (Node.js 24 and later, Chrome 136) assumes that
// this does not happen, and its Date is wrong between two such changes.
const zonesWithShortPeriods = new Set([
	'Africa/El_Aaiun',
	'Africa/Tunis',
	'America/Argentina/Tucuman',
	'America/Boa_Vista',
	'America/Cambridge_Bay',
	'America/Fortaleza',
	'America/Maceio',
	'America/Noronha',
	'America/Recife',
	'Asia/Gaza',
	'Asia/Hebron',
	'Brazil/DeNoronha',
	'Europe/Kaliningrad',
	'Europe/Riga',
	'Europe/Simferopol',
	'Europe/Tirane',
	'Europe/Vienna',
]);

// The same for Firefox and Safari (14 and 15, not 27), whose Date misses a change that is taken back within 30 days: in Fiji, the summer time
// from 20 December 2020 to 17 January 2021. (test/short-dst-periods.test.js calculates both lists.)
const zonesWithBriefChanges = new Set([
	'Africa/Cairo',
	'America/Argentina/Catamarca',
	'America/Argentina/ComodRivadavia',
	'America/Argentina/La_Rioja',
	'America/Argentina/Rio_Gallegos',
	'America/Argentina/San_Luis',
	'America/Argentina/Ushuaia',
	'America/Catamarca',
	'Asia/Chongqing',
	'Asia/Chungking',
	'Asia/Harbin',
	'Asia/Shanghai',
	'EET',
	'Egypt',
	'Europe/Athens',
	'HST',
	'PRC',
	'Pacific/Fiji',
	'Pacific/Honolulu',
	'Pacific/Johnston',
	'US/Hawaii',
]);

// Names of the zero-offset zone; when the system zone is one of them, local time is UTC.
const UTC_ZONE_NAMES = new Set([
	'UTC',
	'Etc/UTC',
	'Etc/UCT',
	'UCT',
	'Etc/Universal',
	'Universal',
	'Etc/Zulu',
	'Zulu',
	'Etc/GMT',
	'GMT',
	'Etc/GMT0',
	'GMT0',
	'Etc/GMT+0',
	'GMT+0',
	'Etc/GMT-0',
	'GMT-0',
	'Etc/Greenwich',
	'Greenwich',
]);

const IS_HERMES = typeof globalThis.HermesInternal !== 'undefined';
// The engine of Firefox: no other browser has this class
const IS_FIREFOX = typeof globalThis.InternalError !== 'undefined';
// The engine of Safari and of all browsers on iOS: only its errors have a property with this name
const IS_SAFARI = Object.getOwnPropertyDescriptor(new Error(), 'line') !== undefined;
// Chrome, Edge, Electron and NW.js, whose V8 has "compressed pointers" of 32 bits. Node.js and Deno have the same engine with pointers of 64 bits,
// unless they were built otherwise or for another processor.
const IS_CHROME = !(IS_HERMES || IS_FIREFOX || IS_SAFARI || hasLongPointers());

function hasLongPointers() {
	try {
		const { versions, config, arch } = process;
		const isNodeOrDeno = versions.node !== undefined && versions.electron === undefined && versions.nw === undefined;
		return isNodeOrDeno && /64|s390x/.test(arch) && !config?.variables?.v8_enable_pointer_compression;
	} catch {
		return false; // (no process, or something else of this name)
	}
}

// Read from it, never from a copy: only followSystemTimezone() changes it.
const system = {
	// the name of the timezone, which Intl accepts (undefined: see fixedOffsetName)
	timezone: undefined,
	// The timezone whose wall clock the local-time methods of Date can be asked for, which is faster than Intl: that of
	// the system, or null. Null in Hermes (React Native): it applies the present standard offset to every date, so that in
	// Istanbul all dates before 2016 are an hour off. Null in the timezones with short periods. And in browsers after a
	// change, where the Dates of all instances can still have the fields of the old timezone (see isTimezoneKept).
	dateTimezone: null,
	// whether the wall clock of the system is UTC
	isUtc: false,
	// how often the timezone has changed
	changes: 0,
};

// To ask Intl for the timezone takes as long as hundreds of calls of format(). But a Date object keeps its local fields until
// the engine learns of another timezone, and reading a kept field costs next to nothing. So a few Dates are kept, of
// instants at which every other timezone has other fields.
//
// Two are enough for most: 12:00:00.000 and 12:59:59.999 of the timezone on 23 July 1811. When the offset is another one there, be
// it by a second, one of them is in another hour. At that time every place had its own local mean time, so this tells
// all timezones apart that ever had one of their own.
const first = new Date(0);
const second = new Date(0);
// UTC has none. Noon in October 2005 tells it from all others but those that are on UTC today, and noon in January 1900
// from these: they all were behind.
const NOON_IN_2005 = Date.UTC(2005, 9, 15, 12);
const NOON_IN_1900 = Date.UTC(1900, 0, 1, 12);
// Neither have the other fixed offsets and the stations of Antarctica (their data begins with a full hour), and two pairs
// share theirs: Belgrade and Kaliningrad, Baghdad and Volgograd. Day and hour at later instants are compared as well: the first
// tells the pairs apart and all from the fixed offsets, the three of them each of the rest from each other.
// (test/system-timezone.test.js tries all timezones of the engine.)
const SHARED_LOCAL_MEAN_TIMES = new Set([4920, 10660]);
const LATER_NOONS = [NOON_IN_2005, Date.UTC(1965, 0, 15, 12), Date.UTC(1955, 0, 15, 12)];
const later = LATER_NOONS.map((ms) => new Date(ms));
const laterFields = [0, 0, 0];
let laterCount = 0;
// The kept Dates the present timezone needs besides the first one
let others = [];
// The instants of the first one and of these (areFieldsKeptWhenMoved() changes the Dates)
let instants = [];

const dayAndHour = (date) => date.getDate() * 24 + date.getHours();

function keepFields() {
	chooseDates();
	instants = [first, ...others].map((date) => date.getTime());
}

function chooseDates() {
	// (with the setters of these objects: a test can have replaced the class by another one, and the engines calculate the
	// fields again after a setter, see areFieldsKeptWhenMoved)
	for (let i = 0; i < later.length; i++) {
		later[i].setTime(LATER_NOONS[i]);
	}
	first.setFullYear(1811, 6, 23);
	first.setHours(12, 0, 0, 0);
	const offset = (Date.UTC(1811, 6, 23, 12) - first.getTime()) / 1000;
	laterCount = 0;
	if (offset === 0 && later[0].getHours() === 12) {
		first.setTime(NOON_IN_2005);
		second.setTime(NOON_IN_1900);
		others = [second];
		return;
	}
	second.setTime(first.getTime() + 3599999);
	others = [];
	if (offset % 3600 === 0 || SHARED_LOCAL_MEAN_TIMES.has(offset)) {
		laterCount = offset === 0 ? later.length : 1;
		others = later.slice(0, laterCount);
		for (let i = 0; i < laterCount; i++) {
			laterFields[i] = dayAndHour(later[i]);
		}
	}
}

function areLaterFieldsKept() {
	for (let i = 0; i < laterCount; i++) {
		if (dayAndHour(later[i]) !== laterFields[i]) {
			return false;
		}
	}
	return true;
}

/**
 * @returns {boolean} whether Date still is in the timezone keepFields() has seen
 */
function areFieldsKept() {
	return first.getHours() === 12 && second.getHours() === 12 && (laterCount === 0 || areLaterFieldsKept());
}

const acceptsTimezone = (timezone) => askIntl((timeZone) => dateTimeFormat('en-US', { timeZone }), timezone, undefined) !== null;

// In Node.js 22.0, the language of the process has the clock of the computer for the name Intl gives its timezone, whatever timezone has this name (a
// container without tzdata, see readTimezone); and in the language that is asked, Date has that of the real one from then on. So it is Esperanto.
const LANGUAGES_TO_ASK = ['eo', 'en-US'];

/**
 * Whether Date has the clock of a timezone in January and in July of this year. In Node.js, 'JST' in TZ gives Date the clock of UTC, unless the
 * system has a timezone of this name, but Intl reads it as Asia/Tokyo; the same with 'PST', 'CST', 'CET' and others, and where /etc/localtime
 * is that of Shanghai (CST) and the system has no other timezones. The name is believed in the other engines: there is no TZ, and their Dates
 * have reasons of their own to differ (see below).
 *
 * @param {string} timezone - one that Intl accepts
 * @returns {boolean} also true when Intl does not print the numbers to compare
 */
function hasClockOfDate(timezone) {
	if (IS_HERMES || IS_FIREFOX || IS_SAFARI) {
		return true;
	}
	const compare = () => {
		const year = presentDate().getUTCFullYear();
		const formatter = dateTimeFormat(LANGUAGES_TO_ASK, {
			timeZone: timezone,
			day: 'numeric',
			hour: 'numeric',
			minute: 'numeric',
			hourCycle: 'h23',
		});
		return [Date.UTC(year, 0, 1, 12), Date.UTC(year, 6, 1, 12)].every((ms) => {
			const date = new Date(ms);
			const numbers = formatter.format(date).match(/\d+/g).map(Number);
			const [day, hour, minute] = numbers;
			return numbers.length !== 3 || (day === date.getDate() && hour % 24 === date.getHours() && minute === date.getMinutes());
		});
	};
	try {
		return compare();
	} catch {
		try {
			return compare(); // (an error of Intl can have passed)
		} catch {
			return true;
		}
	}
}

// What Intl says for 'GMT'. All other names of offsets are made here (their sign can be wrong).
const GMT_NAME = '+00:00';
// The answer of Intl, which is not always system.timezone
let intlName;

/**
 * The timezone of the system as Intl calls it. For some values of TZ it has no name that it accepts itself ('Etc/Unknown'
 * for '', undefined for 'UTC-3' or 'europe/istanbul'), or one with the wrong sign ('+03:00' for 'GMT+3', which is three hours
 * behind UTC), or that of another timezone ('Asia/Tokyo' for 'JST'); Date then has one fixed offset, whose name is used.
 *
 * When Date has the clock of a timezone Intl does not name, a test has replaced it, or a polyfill Intl: its name stays, but UTC
 * cannot be that of London, nor "-05:00" that of New York.
 *
 * @returns {string|undefined} undefined: the system only is what Date says it is
 */
function readTimezone() {
	noteIntl();
	intlName = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const name = typeof intlName === 'string' && (intlName === GMT_NAME || !/^[+-]/.test(intlName)) && acceptsTimezone(intlName) ? intlName : undefined;
	if (name !== undefined && hasClockOfDate(name)) {
		return name;
	}
	const fixed = fixedOffsetName();
	if (fixed !== undefined && hasClockOfDate(fixed)) {
		return fixed;
	}
	return UTC_ZONE_NAMES.has(name) || name === GMT_NAME ? undefined : name;
}

/**
 * The name of a timezone that always has the present offset of Date.
 *
 * @returns {string|undefined} undefined when the engine accepts none
 */
function fixedOffsetName() {
	const minutes = -presentDate().getTimezoneOffset();
	if (minutes === 0) {
		return 'UTC';
	}
	const abs = Math.abs(minutes);
	const hours = Math.floor(abs / 60);
	const two = (value) => String(value).padStart(2, '0');
	// (in the names of the database, the sign is that of POSIX: Etc/GMT-3 is three hours ahead)
	return [`${minutes < 0 ? '-' : '+'}${two(hours)}:${two(abs % 60)}`, `Etc/GMT${minutes < 0 ? '+' : '-'}${abs / 60}`].find(acceptsTimezone);
}

// What a test replaces to have another timezone or another time: the class, and the methods whose results are kept
const { getTimezoneOffset, getTime, getFullYear, getMonth, getDate, getMinutes } = first;
const { UTC } = Date;
const partsOfDate = () => [
	Date,
	Date.UTC,
	first.getTimezoneOffset,
	first.getTime,
	first.getFullYear,
	first.getMonth,
	first.getDate,
	first.getMinutes,
];
const wasOfEngine = NativeDate !== null && partsOfDate().every(isOfEngine);

// (written out, as it costs nothing so: for the engine, these are constants)
const isDateOfEngine = () =>
	Date === NativeDate &&
	Date.UTC === UTC &&
	first.getTimezoneOffset === getTimezoneOffset &&
	first.getTime === getTime &&
	first.getFullYear === getFullYear &&
	first.getMonth === getMonth &&
	first.getDate === getDate &&
	first.getMinutes === getMinutes &&
	wasOfEngine;

// Those that were asked last, whether they are others, and whether they were when the timezone was read
const asked = { parts: partsOfDate(), isMock: !isDateOfEngine(), wasMock: false };

/**
 * Notes which Date is asked, like noteIntl(): whoever keeps an answer calls it. Only when it was another one than that of the engine, somebody has to
 * look whether it still is there.
 */
function noteDate() {
	if (!isDateOfEngine()) {
		asked.parts = partsOfDate();
		asked.isMock = true;
	}
}

function readSystemTimezone() {
	noteDate();
	asked.wasMock = !isDateOfEngine();
	// (keepFields() at last, as it says that the change was seen: when Intl fails, the next call has to notice it again)
	const timezone = readTimezone();
	keepFields();
	// (the name of a property is a string the engine compares by its address: Intl gives another one)
	system.timezone = timezone === undefined ? undefined : Object.keys({ [timezone]: 0 })[0];
	const hasShortPeriods = zonesWithShortPeriods.has(system.timezone) || ((IS_FIREFOX || IS_SAFARI) && zonesWithBriefChanges.has(system.timezone));
	const isDateWrong = IS_HERMES || ((IS_FIREFOX || IS_SAFARI || IS_CHROME) && system.changes > 0) || hasShortPeriods;
	system.dateTimezone = isDateWrong ? null : system.timezone;
	system.isUtc = UTC_ZONE_NAMES.has(system.timezone);
}
readSystemTimezone();

const listeners = [];

/**
 * @param {() => void} listener - called after each change of the timezone, in the order they were given
 */
function onSystemTimezoneChange(listener) {
	listeners.push(listener);
}

function changeSystemTimezone() {
	system.changes++;
	readSystemTimezone();
}

function tellListeners() {
	for (const listener of listeners) {
		listener();
	}
}

// The kept Dates do not tell in Hermes, which keeps the offsets it has once looked up. Intl knows the timezone; it is asked again when it was not for
// ten seconds. (There is no TZ to assign: the device has to travel.) In Firefox and Safari as well, for the name of a timezone with the same rules.
const INTL_INTERVAL_MS = 10000;
// (a Compartment of SES can be without a clock)
const clock = () => {
	try {
		return Date.now();
	} catch {
		return Number.NaN;
	}
};
let intlAskedAt = clock();

function hasIntlNameChanged() {
	const now = clock();
	if (!(Math.abs(now - intlAskedAt) >= INTL_INTERVAL_MS)) {
		return false; // (nor can it be known without a clock)
	}
	intlAskedAt = now;
	return Intl.DateTimeFormat().resolvedOptions().timeZone !== intlName;
}

// In Chrome (since version 138), a Date that was read after the first change of the timezone counts as read after the second one, too, and one
// that was read after the third as read after the sixth: V8 compares the number of the change with twice the number the Date has. It then
// still has the fields of the timezone in between. The changes before the page was loaded count as well, so that nobody knows the number.
// A Date that was set again always calculates its fields. For the first one, noon to the second is as exact as both hours.
function areFieldsKeptInChrome() {
	first.setTime(first.getTime());
	for (const date of others) {
		date.setTime(date.getTime());
	}
	return areFieldsKept() && first.getMinutes() === 0 && first.getSeconds() === 0;
}

// Firefox calculates the fields of a kept Date again when the standard offset is another one (not from Berlin to Lagos) or the Date is set; Safari only
// when it is set to another instant (up to 2026), and it can still know the fields of an instant that was asked for a while ago. So the Dates are set
// to another millisecond of the same minute each time.
const MOVES = 59999;
let move = IS_FIREFOX || IS_SAFARI ? firstMove() : 0;
// (another one for each copy of kk-date on a page, which would ask for the same instants. A Compartment of SES has no random numbers)
function firstMove() {
	try {
		return Math.floor(Math.random() * MOVES);
	} catch {
		return 0;
	}
}
function areFieldsKeptWhenMoved() {
	move = (move % MOVES) + 1;
	first.setTime(instants[0] + move);
	for (let i = 0; i < others.length; i++) {
		others[i].setTime(instants[i + 1] + move);
	}
	return areFieldsKept() && first.getMinutes() === 0 && first.getSeconds() === Math.floor(move / 1000);
}

const isTimezoneKept =
	IS_HERMES || IS_FIREFOX || IS_SAFARI
		? () => (IS_HERMES || areFieldsKeptWhenMoved()) && !hasIntlNameChanged()
		: IS_CHROME
			? areFieldsKeptInChrome
			: areFieldsKept;

/**
 * Notices that the timezone of the system has changed. Everything that depends on it has to call this first: the public
 * functions do (see effectiveTimezone), those they use rely on it. Those that only depend on Intl do it when that is another one (see intl.js).
 *
 * What stays unnoticed is a change between two names of the same rules (Asia/Calcutta, Asia/Kolkata): only the name is the old one.
 *
 * @returns {boolean} whether it had changed, or something else that has an effect on what was calculated for it
 */
function followSystemTimezone() {
	const isKept = isTimezoneKept(); // (asked once: it can be true again for the next ten seconds)
	return (!isKept || asked.isMock || intl.isReplaced) && followChanges(isKept);
}

function followChanges(isKept) {
	const isIntlForgotten = followIntl();
	const isSameDate = !asked.isMock || partsOfDate().every((part, i) => part === asked.parts[i]);
	if (!isIntlForgotten && isKept && (isSameDate || !asked.wasMock)) {
		if (isSameDate) {
			return false;
		}
		// (its name is not asked for again: the Date of a test can have the clock of no timezone)
		system.changes++;
	} else {
		changeSystemTimezone();
	}
	asked.isMock = false;
	noteDate();
	tellListeners();
	return true;
}

module.exports = { system, zonesWithShortPeriods, zonesWithBriefChanges, UTC_ZONE_NAMES, noteDate, followSystemTimezone, onSystemTimezoneChange };
