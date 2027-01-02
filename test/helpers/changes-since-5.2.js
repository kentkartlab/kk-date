// What docs/UPGRADING-TO-6.md says about its examples. Each list is a table of the guide, and each list in it a row:
//
//   [[example, what 5.2.0 gave, what it gives now, global settings], …]
//
// What 5.2.0 gave was copied from a run of the published version, which is not here any more. An example is a text, or code with `date`,
// Monday, 19 August 2024, 10:30. Today is Wednesday, 19 August 2026. What ends with "…" is the beginning of a message.

const fs = require('node:fs');
const path = require('node:path');
const moment = require('moment-timezone');

const NOW = Date.UTC(2026, 7, 19, 10);
const INVALID = 'Invalid Date';
const inIstanbul = { timezone: 'Europe/Istanbul' };
const inTheAzores = { timezone: 'Atlantic/Azores' };
const inStJohns = { timezone: 'America/St_Johns' };

const OTHER_RESULTS = [
	[['new kk_date(-1262304000)', '1969-12-17 09:21:36', '1930-01-01']],
	[
		["'2024-08-23 10:30 (UTC)'", '2024-08-23 10:30', '2024-08-23 13:30', inIstanbul],
		["'2024-08-23 10:30 (GMT+2)'", '2024-08-23 10:30', '2024-08-23 11:30', inIstanbul],
		["'2024-08-23 10:30 (EST)'", '2024-08-23 10:30', '2024-08-23 18:30', inIstanbul],
		["'23 Aug UTC'", '2026-08-23', '2026-08-23 03:00', inIstanbul],
	],
	[
		["'PM 2:30 23.08.2024'", '2024-08-23 02:30', '2024-08-23 14:30'],
		["'오후 2:30 2024-08-23'", '2024-08-23 02:30', '2024-08-23 14:30'],
	],
	[
		["'mardi, mai 14, 2024'", '2024-03-14', '2024-05-14'],
		["'mar ene 9 2024'", '2024-03-09', '2024-01-09', { locale: 'es' }],
		["'31 listopada 2024'", '2024-12-01', '2024-10-31'],
		["'Tháng 1 5 2024'", '2024-05-01', '2024-01-05'],
		["'15 févr. 60'", '2060-02-15', '1960-02-15'],
		["'٢٣ August 2024'", '2024-08-01', '2024-08-23'],
	],
	[
		["'24. 1. 13.'", '2013-01-24', '2024-01-13', { locale: 'ko' }],
		["'24.01.13'", '2013-01-24', '2024-01-13', { locale: 'ko' }],
	],
	[
		['"Aug \'24"', '2026-08-24', '2024-08-01'],
		["'10:30 08-Nov.-14'", '2026-11-09 00:30', '2014-11-08 10:30'],
	],
	[
		["'10NOV05:03:49:19'", '2026-11-10 05:03:49.019', '2005-11-10 03:49:19'],
		["'23/Aug/21:10:30:00'", '2026-08-23 21:10:30', '2021-08-23 10:30'],
		["'2024-08-23 15:30:45 +0800 CST'", '2024-08-23 21:30:45', '2024-08-23 07:30:45'],
	],
	[
		["'9:30'", INVALID, '2026-08-19 09:30'],
		["'2:30 pm'", INVALID, '2026-08-19 14:30'],
		["'2024-W34'", INVALID, '2024-08-19'],
		["'23 Ağustos 2024 2:30 ÖS'", INVALID, '2024-08-23 14:30'],
	],
	[["new kk_date('03/08/2024 10:30', 'DD/MM/YYYY HH:mm')", 'Unsupported Format! DD/MM/YYYY HH:mm !', '2024-08-03 10:30']],
	[
		["kk_date.isValid('0202-08-23', 'YYYY-MM-DD')", 'false', 'true'],
		["kk_date.isValid('9999/12/31', 'YYYY/MM/DD', true)", 'false', 'true'],
		["new kk_date('9999-12-31', 'YYYY-MM-DD')", 'Invalid format ! YYYY-MM-DD !', '9999-12-31'],
	],
	[["kk_date.duration(5, 'days') > kk_date.duration(1, 'days')", 'false', 'true']],
	[
		["new kk_date('2024-02-10').add(kk_date.duration(1, 'months'))", '2024-03-12', '2024-03-10'],
		["new kk_date('2024-02-10').add(kk_date.duration(1, 'years'))", '2025-02-09', '2025-02-10'],
	],
	[
		["date.isSame('2024-08-19', 'days')", 'false', 'true'],
		["date.isBefore('2024-08-19 17:00', 'days')", 'true', 'false'],
	],
	[
		['new kk_date(1724457599.999999)', '2024-08-24', '2024-08-23 23:59:59.999'],
		["new kk_date(moment('2024-08-23T10:30:45.123Z'))", '2024-08-23 10:30:45', '2024-08-23 10:30:45.123'],
	],
	[
		["kk_date.isValid('2024-08-23 1', 'YYYY-MM-DD E', true)", 'true', 'false'],
		["kk_date.isValid('30 August 2024 (02)', 'DD MMMM YYYY (MM)', true)", 'true', 'false'],
		["kk_date.isValid('29 10', 'HH HH', true)", 'true', 'false'],
	],
	[
		["kk_date.isValid('01.01.2027 KW 53', 'DD.MM.YYYY [KW] W', true)", 'false', 'true'],
		["kk_date.isValid('2024101', 'YYYYMD', true)", 'false', 'true'],
		["kk_date.isValid('2024-08-23 FridayUTC', 'YYYY-MM-DD ddddz', true)", 'false', 'true'],
	],
	[
		["kk_date.isDST('Europe/Istanbul', '2016-12-15')", 'true', 'false'],
		["kk_date.isDST('Europe/Moscow', '2011-12-15')", 'true', 'false'],
		["kk_date.isDST('America/Santiago', '2015-07-15')", 'false', 'true'],
	],
	[["kk_date.convertToTimezone('2024-03-10T04:00:00Z', 'UTC', 'America/New_York')", '2024-03-10 09:00', '2024-03-10 08:00']],
	[["new kk_date('2024-04-30 12:00').diff('2024-08-31 11:00', 'months')", '3', '4']],
	[["new kk_date('2027-02-27 23:30').diff('2027-03-28 00:15', 'months')", '1', '0', { timezone: 'America/Nuuk' }]],
	[["new kk_date('2026-01-25').diff('2026-10-25', 'months')", '8', '9', inTheAzores]],
	[["new kk_date('2010-11-07 12:00').startOf('days').toISOString()", '2010-11-07T02:30:00.000Z', '2010-11-07T03:30:00.000Z', inStJohns]],
	[["'20.08.2024 10:30 ut'", '2024-08-20 12:30', '2024-08-20 10:30', { locale: 'sk', timezone: 'Europe/Bratislava' }]],
	[["new kk_date('Sa', 'ddd')", '2026-08-22', '2026-08-18', { locale: 'tr' }]],
];

const ERRORS = [
	[
		["'2026-02-30'", '2026-03-02', INVALID],
		["'31.04.2026'", '2026-05-01', INVALID],
		["'30 February 2026'", '2026-03-02', INVALID],
		["'29 Feb'", '2026-03-01', INVALID],
		["new kk_date('30.02.2026', 'DD.MM.YYYY')", '2026-03-02', INVALID],
	],
	[
		["'32 Jan 23 10:30'", '2032-01-23 10:30', INVALID],
		["'99-Jan-23'", '1999-01-23', INVALID],
	],
	[
		["'Marketing 2024'", '2024-03-01', INVALID],
		["'15 May meeting'", '2026-05-15', INVALID],
		["'Version 1.2.10'", '2010-02-01', INVALID],
		["'1250.10'", '1250-10-01', INVALID],
		["'10,20,30'", '2030-10-20', INVALID],
		["'Due May 5'", '2026-05-05', INVALID],
	],
	[
		["'5 now'", '2026-11-05', INVALID],
		["'5 set'", '2026-09-05', INVALID],
	],
	[
		["'23.08.2024 19:00-21:00'", '2024-08-24 16:00', INVALID],
		["'May 5-10'", '2010-05-05', INVALID],
		["'Jan - Mar 2024'", '2024-03-01', INVALID],
	],
	[
		["'2024-08-23 10:30 (CEST)'", '2024-08-23 10:30', INVALID, inIstanbul],
		["'10 August (1955)'", '2026-08-10', INVALID],
		["'23 August 2024 10:30 (PM)'", '2024-08-23 10:30', INVALID],
	],
	[
		["'2024 10:30'", '2024-01-01 10:30', INVALID],
		["'August 2024 10:30'", '2024-08-01 10:30', INVALID],
		["'2024-08-23 10::30'", '2024-08-23 10:00:30', INVALID],
		["'5 Jan 3'", '2003-01-05', INVALID],
		["'2024 08'", '2024-08-01', INVALID],
	],
	[
		["'Tuesday, 06/08/2024'", '2024-06-08', INVALID],
		["'05/08/2024 (Monday)'", '2024-05-08', INVALID],
		["'ÖS 14:30 5/8/2024'", '2024-05-08 14:30', INVALID, { locale: 'tr' }],
	],
	[
		["'Last update Tháng 1 13, 2024'", '2024-01-13', INVALID],
		["'Tarih: 23 08 2024'", '2024-08-23', INVALID],
		["'23.08.2024 14:30:'", '2024-08-23 14:30', INVALID],
	],
	[["new kk_date('2024-08-23 (Monday)', { strict: true })", '2024-08-23', INVALID]],
	[
		["'-2020-01-01'", '2020-01-01', INVALID],
		["'BC 1200-08-23'", '1200-08-23', INVALID],
	],
	[["new kk_date('201011', 'YYYYMMDD')", '2020-10-11', 'Invalid format ! YYYYMMDD !']],
	[["new kk_date('2024-08-23 10:30', { timeZone: 'Asia/Tokyo' })", '2024-08-23 10:30', "Unknown option 'timeZone': did you mean 'timezone'?"]],
	[
		["new kk_date('2024-08-23', { locale: 'tr' })", '2024-08-23', "Option 'locale' belongs to config(), not to the constructor"],
		['date.config({ strict: true })', '2024-08-19 10:30', "Option 'strict' belongs to the constructor or kk_date.config(), not to an instance"],
	],
	[["kk_date.config({ timezone: '' })", 'true', 'Invalid timezone: …']],
	[
		["kk_date.caching({ status: 'true' })", 'true', 'status must be a boolean'],
		['kk_date.caching({ status: true, defaultTtl: 0 })', 'true', 'defaultTtl must be a number of seconds above 0'],
		["kk_date.prepare('tr')", 'true', 'prepare() takes an object of settings, …'],
	],
	[
		["new kk_date('2024-08-23', 'YYYY-MM-DD', 'tr', true)", '2024-08-23', 'Invalid arguments: the order is new kk_date(date, format, options), …'],
		['new kk_date(2024, 7)', '1970-01-01 00:33:44', 'Invalid arguments: the order is new kk_date(date, format, options), …'],
	],
	[['new kk_date([2024, 7, 23])', '2024-07-23', INVALID]],
	[
		["date.set('days', null)", '2024-07-31 10:30', INVALID],
		["date.set('days', '')", '2024-07-31 10:30', INVALID],
	],
	[["date.add(1, ['days'])", '2024-09-19 10:30', 'Invalid unit for add: days (object). …']],
	[
		["date.isSame('2024-08-19 10:30', 'day')", 'true', 'Invalid unit for isSame: day. …'],
		['[date].some(date.isSame, date)', 'true', 'Invalid unit for isSame: 0 (number). …'],
	],
	[["Object.freeze(date).add(1, 'days')", '2024-08-19 10:30', 'TypeError']],
	[["date.toLocaleDateString('en_US')", '8/19/2024', 'RangeError']],
	[
		["date.add(1, 'day')", 'type is wrong', 'Invalid unit for add: day. Must be one of: …'],
		["date.add('1', 'days')", 'amount is wrong', 'Invalid amount for add: 1 (string)'],
		["date.diff(date, 'day')", 'invalid type for diff', 'Invalid unit for diff: day. Must be one of: …'],
		["kk_date.duration(1.5, 'hours')", 'Invalid time', 'Invalid amount for duration: 1.5'],
	],
	[["require('kk-date/functions').isDST('Europe/Berlin', new Date(0))", 'false', "Cannot find module 'kk-date/functions'"]],
];

const PRINTED = [
	[
		["date.config({ locale: 'tr' }).format('dd')", 'Pz', 'Pt'],
		["date.config({ locale: 'ar' }).format('dd')", 'ال', 'إثنين'],
		["date.config({ locale: 'pt' }).format('dd')", 'se', 'seg.'],
	],
	[
		["date.config({ locale: 'bg' }).format('D MMM YYYY')", '19 08 2024', '19 авг 2024'],
		["date.config({ locale: 'el' }).format('MMMM YYYY')", 'Αυγούστου 2024', 'Αύγουστος 2024'],
		["date.config({ locale: 'lt' }).format('MMMM D')", 'rugpjūtis 19', 'rugpjūčio 19'],
		["date.config({ locale: 'lv' }).format('dddd, D. MMMM')", 'Pirmdiena, 19. augusts', 'pirmdiena, 19. augusts'],
	],
	[
		["date.config({ locale: 'de' }).format('D. MMM YYYY')", '19. Aug 2024', '19. Aug. 2024'],
		["date.add(-2, 'months').config({ locale: 'de' }).format('D. MMM YYYY')", '19. Jun 2024', '19. Juni 2024'],
		["date.config({ locale: 'nb' }).format('D MMM')", '19 aug', '19 aug.'],
		["date.config({ locale: 'uz' }).format('D-MMM')", '19-Avg', '19-avg'],
	],
	[
		["date.config({ locale: 'fr' }).format('ddd. D')", 'lun.. 19', 'lun. 19'],
		["date.config({ locale: 'pt' }).format('D MMM. YYYY')", '19 ago.. 2024', '19 ago. 2024'],
	],
	[
		["date.toLocaleDateString('en-GB')", '8/19/2024', '19/08/2024'],
		["date.toLocaleDateString('de-DE', { dateStyle: 'long' })", '8/19/2024', '19. August 2024'],
	],
	[
		["new kk_date('2026-08-17 23:00').fromNow()", 'yesterday', '1 day ago'],
		["new kk_date('2026-10-02').fromNow()", 'next month', 'in 1 month'],
		["new kk_date('2028-01-31').fromNow()", 'next year', 'in 1 year'],
	],
	[["new kk_date(new Date('+012024-05-06')).format()", '12024-05-06T00:00:00+00:00', '+012024-05-06T00:00:00+00:00']],
];

const INTERNALS = [
	[["(date.tz('UTC').temp_config.timezone = 'Asia/Tokyo', date.format('HH:mm'))", '19:30', '10:30']],
	[['Object.keys(date).join()', 'detected_format,temp_config,_fmt_sig,_fmt_sig_v,date', 'detected_format,temp_config,date']],
];

// What a number is: [number, what 5.2.0 gave, what it gives now]. All of 10 digits with a minus are another date now, and no others
const NUMBERS = [
	[-999999999, '1938-04-24 22:13:21', '1938-04-24 22:13:21'],
	[-1000000000, '1969-12-20 10:13:20', '1938-04-24 22:13:20'],
	[-9999999999, '1969-09-07 06:13:20.001', '1653-02-10 06:13:21'],
	[-10000000000, '1969-09-07 06:13:20', '1969-09-07 06:13:20'],
	[1000000000, '2001-09-09 01:46:40', '2001-09-09 01:46:40'],
];

/** Whether a result is what a table says. */
const isResult = (result, value) => (value.endsWith('…') ? result.startsWith(value.slice(0, -1)) : result === value);

/** A date as the guide writes it: its clock in the global timezone, without the zeros at the end. */
const shown = (kk_date, date) =>
	new kk_date(date)
		.format('YYYY-MM-DD HH:mm:ss.SSS')
		.replace(/\.000$/, '')
		.replace(/:00$/, '')
		.replace(/ 00:00$/, '');

/** require() of an application, for a file of the package (package-contents.test.js asks the package itself) */
function requireOfUser(id) {
	const file = path.join(__dirname, '..', id.replace(/^kk-date/, '..'));
	if (!fs.existsSync(`${file}.js`)) {
		throw new Error(`Cannot find module '${id}'`);
	}
	return require(file);
}

/** What an example gives, as the guide writes it: a date, a value as a text, or the message of an error (the name of one that the engine words). */
function resultOf(kk_date, code, names = { require: requireOfUser }) {
	try {
		const scope = { kk_date, moment, date: new kk_date('2024-08-19 10:30'), ...names };
		const value = new Function(...Object.keys(scope), `return (${code});`)(...Object.values(scope));
		const isText = /^(['"]).*\1$/.test(code) && !code.slice(1, -1).includes(code[0]);
		const result = isText ? new kk_date(value) : value;
		return result instanceof kk_date || result instanceof Date ? shown(kk_date, result) : String(result);
	} catch (error) {
		return error.name === 'Error' ? error.message : error.name;
	}
}

module.exports = { NOW, TABLES: { OTHER_RESULTS, ERRORS, PRINTED, INTERNALS }, NUMBERS, shown, resultOf, isResult };
