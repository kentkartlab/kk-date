// Compiled by types.test.js: what has to be accepted, and, behind "@ts-expect-error", what has to be rejected.
import { Temporal } from '@js-temporal/polyfill';

import dayjs = require('dayjs');
import moment = require('moment-timezone');

import kk_date = require('../../index');

// The type itself, not only one it can be assigned to
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
declare function isExactly<Expected>(): <Actual>(value: Actual, equal: Equal<Actual, Expected>) => void;
declare const maybeText: string | undefined;
declare const anyText: string;
declare const anyList: any[];
declare const fixedList: readonly string[];
declare const anyLocale: string | Intl.Locale;

// The constructor
new kk_date();
new kk_date('2024-08-23');
new kk_date(1724407200);
new kk_date(new Date());
new kk_date(new kk_date());
new kk_date('23.08.2024', 'DD.MM.YYYY');
new kk_date('23.08.2024', 'DD.MM.YYYY', true);
new kk_date('23/08/2024 2:30 PM', 'DD/MM/YYYY h:mm A');
new kk_date('23.08.2024', 'DD.MM.YYYY', { strict: true });
new kk_date('2024-08-23', true);
new kk_date('2024-08-23 14:00', { timezone: 'America/New_York', strict: false, disambiguation: 'reject' });
new kk_date(Temporal.Now.instant());
new kk_date(Temporal.Now.zonedDateTimeISO());
new kk_date(Temporal.PlainDateTime.from('2024-08-23T10:00'));
new kk_date(Temporal.PlainDate.from('2024-08-23'));
new kk_date(Temporal.PlainYearMonth.from('2024-08'));
new kk_date(Temporal.PlainTime.from('10:00'));
new kk_date(moment());
new kk_date(dayjs());
new kk_date(new Date(), 'DD.MM.YYYY');
declare const luxon: { toJSDate(): Date; valueOf(): number };
new kk_date(luxon);
new kk_date({ toDate: () => new Date(0) });
// @ts-expect-error (it always throws; without an argument it is now)
new kk_date(undefined);
// @ts-expect-error
new kk_date(null);
// @ts-expect-error
new kk_date(maybeText);
// @ts-expect-error
new kk_date(undefined, 'YYYY-MM-DD');
// @ts-expect-error
new kk_date(maybeText, { strict: true });
new kk_date(maybeText ?? new Date());
new kk_date(...anyList);
new kk_date('2024-08-23', maybeText);
new kk_date('2024-08-23', null, null);
new kk_date('2024-08-23', undefined, undefined);
new kk_date('2024-08-23', 'YYYY-MM-DD', null);
// @ts-expect-error (its valueOf() is a number like that of a length)
new kk_date({ valueOf: () => 1724407200000 });
// @ts-expect-error
new kk_date(Temporal.Duration.from({ days: 5 }));
// @ts-expect-error
new kk_date(kk_date.duration(5, 'days'));
// @ts-expect-error (its elements are the fields of a date for moment, and a text for nobody)
new kk_date([2024, 7, 23]);
// @ts-expect-error
new kk_date(() => new Date());
// @ts-expect-error (a length of time)
new kk_date(moment.duration(5, 'days'));
// @ts-expect-error
new kk_date({});
// @ts-expect-error
new kk_date('2024-08-23', 5);
// @ts-expect-error
new kk_date('2024-08-23', { disambiguation: 'first' });
// @ts-expect-error
new kk_date('2024-08-23', { timezone: 5 });
new kk_date('2024-08-23', { timezone: null, strict: null, disambiguation: null });
new kk_date('2024-08-23', { timezone: maybeText, strict: undefined, disambiguation: undefined });
// @ts-expect-error (the spelling of Intl)
new kk_date('2024-08-23', { timeZone: 'UTC' });
// @ts-expect-error (no option of a parse)
new kk_date('2024-08-23', { locale: 'tr' });
// @ts-expect-error (the order of moment)
new kk_date('2024-08-23', 'YYYY-MM-DD', 'tr', true);
// @ts-expect-error (a day of a month has no year)
new kk_date(Temporal.PlainMonthDay.from('08-23'));

// Methods, and what they return
const date = new kk_date('2024-08-23');
const text: string = date.format('DD.MM.YYYY');
const seconds: number = date.format('X');
isExactly<number>()(date.format('x'), true);
isExactly<number>()(date.format('X' as 'X' | 'x'), true);
isExactly<string>()(date.format(), true);
isExactly<string>()(date.format(null), true);
isExactly<string>()(date.format('X x'), true);
// (a string can be 'X': what takes a text for granted would fail when it runs)
isExactly<string | number>()(date.format(anyText), true);
isExactly<string | number>()(date.format(anyText as string | null), true);
isExactly<string | number>()(date.format('YYYY' as kk_date.FormatType), true);
isExactly<string | number>()(date.format('YYYY' as 'YYYY' | 'X'), true);
isExactly<string | number>()(date.format('1X' as `${string}X`), true);
isExactly<string>()(date.format('YYYY' as 'YYYY' | 'DD.MM.YYYY'), true);
isExactly<string>()(date.format('YYYY' as 'YYYY' | undefined), true);
isExactly<string>()(date.format('YYYY 1' as `YYYY ${number}`), true);
isExactly<number>()(new kk_date.immutable('2024-08-23').format('X'), true);
// (without a template it is a text: with one that may be left out, a number is not certain)
declare const maybeSeconds: 'X' | null, maybeMilliseconds: 'x' | undefined, nothing: null | undefined;
isExactly<string | number>()(date.format(maybeSeconds), true);
isExactly<string | number>()(date.format(maybeMilliseconds), true);
isExactly<string | number>()(date.format(anyText as string | undefined), true);
isExactly<string>()(date.format(nothing), true);
isExactly<string>()(date.format('YYYY' as 'YYYY' | null | undefined), true);
isExactly<string | number>()(date.format('YYYY' as 'YYYY' | 'X' | null), true);
// @ts-expect-error a text has no toFixed()
date.format(maybeSeconds).toFixed(0);
function secondsOf(template?: 'X'): number {
	// @ts-expect-error
	return date.format(template);
}
secondsOf('X');
// @ts-expect-error a number has no trim()
date.format('YYYY' as 'YYYY' | 'X').trim();
const _printed: string = String(date.format(anyText));
const chained: kk_date = date
	.add(1, 'weeks')
	.add(5, 'milliseconds')
	.set('hours', 0)
	.set('quarters', 4)
	.set('milliseconds', '5')
	.startOf('weeks')
	.startOf('quarters')
	.endOf('days')
	.tz('UTC')
	.config({ locale: 'tr' });
date.add(kk_date.duration(90, 'minutes'));
date.add(kk_date.duration(-1500, 'milliseconds'));
const quarter: number = date.get('quarters') + kk_date.duration(2, 'quarters').asQuarters();
const everyQuarter: string[] = date.diff_range('2025-08-23', 'quarters');
const unit: kk_date.TimeUnit = 'milliseconds';
const period: kk_date.PeriodUnit = unit;
const difference: number = date.diff('2024-08-25', 'days', true);
const range: string[] = date.diff_range(new Date(), 'weeks', 'DD.MM.');
isExactly<number[]>()(date.diff_range('2024-08-25', 'days', 'X'), true);
isExactly<number[]>()(date.diff_range('2024-08-25', 'days', 'x'), true);
isExactly<string[]>()(date.diff_range('2024-08-25', 'days'), true);
isExactly<string[]>()(date.diff_range('2024-08-25', 'days', undefined), true);
isExactly<string[]>()(date.diff_range('2024-08-25', 'days', null), true);
isExactly<string[]>()(date.diff_range('2024-08-25', 'days', 'X x'), true);
isExactly<string[] | number[]>()(date.diff_range('2024-08-25', 'days', anyText), true);
isExactly<string[] | number[]>()(date.diff_range('2024-08-25', 'days', maybeSeconds), true);
isExactly<string[] | number[]>()(date.diff_range('2024-08-25', 'days', maybeMilliseconds), true);
isExactly<string[]>()(date.diff_range('2024-08-25', 'days', nothing), true);
isExactly<string[]>()(date.diff_range('2024-08-25', 'days', 'YYYY' as 'YYYY' | undefined), true);
// @ts-expect-error a text has no toFixed()
date.diff_range('2024-08-25', 'days', maybeMilliseconds)[0].toFixed(0);
isExactly<string[] | number[]>()(date.diff_range('2024-08-25', 'days', 'YYYY' as 'YYYY' | 'x'), true);
isExactly<string[]>()(date.diff_range('2024-08-25', 'days', 'YYYY' as 'YYYY' | 'MM'), true);
// @ts-expect-error a number has no trim()
date.diff_range('2024-08-25', 'days', 'YYYY' as 'YYYY' | 'x').map((value) => value.trim());
// @ts-expect-error (numbers)
const timestamps: string[] = date.diff_range('2024-08-25', 'days', 'X');
const between: boolean = date.isBetween('2024-08-20', Temporal.PlainDate.from('2024-08-25'), 'weeks');
type Comparison = 'isBefore' | 'isSameOrBefore' | 'isAfter' | 'isSameOrAfter' | 'isSame';
declare const comparison: Comparison;
const compared: boolean[] = [date[comparison](moment()), date[comparison]('2024-08-20', 'days'), date[comparison]('2024-08-20', undefined)];
const milliseconds: number = date.toTemporalInstant().epochMilliseconds;
const info: kk_date.TimezoneInfo = date.getTimezoneInfo('Europe/Istanbul');
const localized: string = date.toLocaleDateString({ dateStyle: 'long' });
date.toLocaleString('de-DE');
date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
date.toLocaleTimeString([], { timeStyle: 'short' });
date.toLocaleDateString(['tr', 'en'] as const, { dateStyle: 'long' });
date.toLocaleDateString(undefined, { dateStyle: 'long' });
date.toLocaleDateString(new Intl.Locale('tr'), { dateStyle: 'long' });
date.toLocaleString([new Intl.Locale('tr'), 'en']);
date.toLocaleTimeString(anyLocale);
date.toLocaleString(null, null);
date.toLocaleString(null);
date.toLocaleDateString('tr', undefined);
// @ts-expect-error
date.toLocaleString(5);
// @ts-expect-error (the language is first)
date.toLocaleDateString({ dateStyle: 'long' }, 'de-DE');
date.config({ timezone: null, locale: null, weekStartDay: null });
date.config({ timezone: maybeText, locale: undefined, weekStartDay: undefined });
date.config();
// @ts-expect-error
date.config(null);
// @ts-expect-error (the settings are frozen)
date.temp_config.timezone = 'UTC';
isExactly<string | undefined>()(new kk_date().temp_config.timezone, true);
isExactly<string | undefined>()(date.temp_config.locale, true);
// @ts-expect-error
date.config({ timeZone: 'UTC' });
// @ts-expect-error (units are plural)
date.add(1, 'day');
// @ts-expect-error
date.set('weeks', 1);
// @ts-expect-error
date.set('hours', null);
// @ts-expect-error
date.set('hours', true);
// @ts-expect-error
date.get('weeks');
// @ts-expect-error
date.add('1', 'days');
// @ts-expect-error
date.config({ strict: true });
// @ts-expect-error
const notANumber: number = date.format('DD');

// What takes a date takes neither undefined nor null: the code would throw
// @ts-expect-error
date[comparison](undefined);
// @ts-expect-error
date[comparison](null);
// @ts-expect-error
date.isBetween(undefined, '2024-08-25');
// @ts-expect-error
date.isBetween('2024-08-25', null);
// @ts-expect-error
date[comparison]('2024-08-25', 'day');
// @ts-expect-error
date[comparison]('2024-08-25', null);
// @ts-expect-error
date.diff(undefined, 'days');
// @ts-expect-error
date.diff(null, 'days');
// @ts-expect-error
date.diff_range(undefined, 'days');
// @ts-expect-error
date.diff_range(null, 'days');

// Classes of one's own
class Trip extends kk_date {
	constructor(
		departure: kk_date.DateInput,
		readonly line: number,
	) {
		super(departure);
	}
	clone(): Trip {
		return new Trip(this, this.line);
	}
}
const trip = new Trip('2024-08-23', 5);
isExactly<Trip>()(trip.add(1, 'days').set('hours', 5).startOf('days').endOf('days').tz('UTC').config({ locale: 'tr' }), true);
isExactly<number>()(trip.clone().tz('UTC').line, true);
class Appointment extends kk_date {
	constructor(...args: any[]) {
		super(...args);
		this.tz('UTC');
	}
}
class Now extends kk_date {
	constructor() {
		super();
		this.startOf('minutes');
	}
}
class Flight extends kk_date.immutable {
	readonly gate = 'A1';
}
isExactly<Flight>()(new Flight('2024-08-23').add(1, 'days').tz('UTC').config({ locale: 'tr' }), true);
const immutables: (typeof kk_date)[] = [kk_date, kk_date.immutable, kk_date.immutable.immutable];
const nextDay = (day: kk_date.immutable): kk_date.immutable => day.add(1, 'days');
nextDay(new kk_date.immutable('2024-08-23'));
isExactly<kk_date>()(new kk_date.immutable('2024-08-23').clone(), true);

// Static functions
const immutable: kk_date = new kk_date.immutable('2024-08-23').add(1, 'days').clone();
kk_date.config({ timezone: 'UTC', locale: 'tr', weekStartDay: 1, strict: true, disambiguation: 'later' });
kk_date.config({ timezone: null, locale: undefined, weekStartDay: null, strict: null, disambiguation: null });
kk_date.config({ timezone: maybeText, locale: null, weekStartDay: undefined, strict: undefined, disambiguation: undefined });
kk_date.config();
// @ts-expect-error
kk_date.config(null);
// @ts-expect-error (the spelling of Intl)
kk_date.config({ timeZone: 'UTC' });
kk_date.isValid('2024-08-23', 'YYYY-MM-DD', true);
kk_date.isValid(2024, 'YYYY');
kk_date.isValid(maybeText, 'YYYY-MM-DD');
kk_date.isValid(null, 'YYYY-MM-DD');
// @ts-expect-error (it has no text, so it is never valid)
kk_date.isValid(new Date(), 'YYYY-MM-DD');
// @ts-expect-error
kk_date.isValid('2024-08-23', maybeText);
kk_date.caching({ status: true, defaultTtl: 60 });
kk_date.caching({ status: null, defaultTtl: Number.POSITIVE_INFINITY });
kk_date.caching({ status: undefined, defaultTtl: undefined });
kk_date.caching();
// @ts-expect-error
kk_date.caching(null);
const hits: number = kk_date.caching_status().totalHits;
const offset: number = kk_date.getTimezoneOffset('UTC', '2024-08-23');
const converted: Date = kk_date.convertToTimezone('2024-08-23', 'Asia/Tokyo', 'UTC');
kk_date.convertToTimezone(undefined, 'Asia/Tokyo');
// @ts-expect-error
kk_date.convertToTimezone(null, 'Asia/Tokyo');
kk_date.getTimezoneInfo('Asia/Tokyo', undefined);
// @ts-expect-error
kk_date.getTimezoneInfo('Asia/Tokyo', null);
kk_date.prepare();
kk_date.prepare({ timezones: ['Asia/Tokyo'], locales: ['de'] });
kk_date.prepare({ timezones: fixedList, locales: fixedList });
kk_date.prepare({ timezones: null, locales: undefined });
kk_date.prepare(null);
// @ts-expect-error
kk_date.config({ weekStartDay: 7 });
// @ts-expect-error
kk_date.config({ weekStartDay: '1' });
// @ts-expect-error
kk_date.isValid('2024-08-23');
// @ts-expect-error
kk_date.prepare({ timezones: 'Asia/Tokyo' });
// @ts-expect-error
kk_date.duration(5, 'fortnights');

export {
	Appointment,
	Now,
	immutables,
	timestamps,
	quarter,
	everyQuarter,
	period,
	text,
	seconds,
	chained,
	difference,
	range,
	between,
	compared,
	milliseconds,
	info,
	localized,
	notANumber,
	immutable,
	hits,
	offset,
	converted,
};

// What applications wrote with the types of 5.2.0: settings that are read back have no null, and the last signature of
// toLocaleDateString(), the one Parameters<> looks at, is the one with the options alone
const zoneOf = (options: kk_date.GlobalConfigOptions): string | undefined => options.timezone;
const formatterOf = (options: kk_date.InstanceConfigOptions) => new Intl.DateTimeFormat(options.locale, { timeZone: options.timezone ?? 'UTC' });
const strictOf = (options: kk_date.ConstructorOptions): boolean | undefined => options.strict;
const show = (of: kk_date, ...options: Parameters<kk_date['toLocaleDateString']>) => of.toLocaleDateString(...options);
const showTime = (of: kk_date, ...options: Parameters<kk_date['toLocaleTimeString']>) => of.toLocaleTimeString(...options);
const showBoth = (of: kk_date, ...options: Parameters<kk_date['toLocaleString']>) => of.toLocaleString(...options);
show(new kk_date(), { dateStyle: 'long' });
showTime(new kk_date(), { timeStyle: 'short' });
showBoth(new kk_date(), { dateStyle: 'long' });
// options that are handed on and may be missing
const parse = (text: string, options?: kk_date.ConstructorOptions, strict?: boolean) => [new kk_date(text, options), new kk_date(text, strict)];
// null in place of a value is "not given" wherever options are taken
kk_date.config({ timezone: null, locale: null, weekStartDay: null, strict: null, disambiguation: null });
new kk_date('2024-08-23', { timezone: null, strict: null, disambiguation: null }).config({ timezone: null, locale: null, weekStartDay: null });
kk_date.caching({ status: null, defaultTtl: null });
kk_date.prepare({ timezones: null, locales: null });
export { formatterOf, parse, strictOf, zoneOf };
