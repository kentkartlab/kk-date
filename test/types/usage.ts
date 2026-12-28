// Compiled by types.test.js: what has to be accepted, and, behind "@ts-expect-error", what has to be rejected.
import { Temporal } from '@js-temporal/polyfill';

import dayjs = require('dayjs');
import moment = require('moment-timezone');

import kk_date = require('../../index');

// The constructor
new kk_date();
new kk_date('2024-08-23');
new kk_date(1724407200);
new kk_date(new Date());
new kk_date(new kk_date());
new kk_date('23.08.2024', 'DD.MM.YYYY');
new kk_date('23.08.2024', 'DD.MM.YYYY', true);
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
const between: boolean = date.isBetween('2024-08-20', Temporal.PlainDate.from('2024-08-25'), 'weeks');
const milliseconds: number = date.toTemporalInstant().epochMilliseconds;
const info: kk_date.TimezoneInfo = date.getTimezoneInfo('Europe/Istanbul');
const localized: string = date.toLocaleDateString({ dateStyle: 'long' });
date.toLocaleString('de-DE');
date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
date.toLocaleTimeString([], { timeStyle: 'short' });
date.toLocaleDateString(['tr', 'en'] as const, { dateStyle: 'long' });
date.toLocaleDateString(undefined, { dateStyle: 'long' });
// @ts-expect-error (the language is first)
date.toLocaleDateString({ dateStyle: 'long' }, 'de-DE');
date.config({ timezone: null, locale: null, weekStartDay: null });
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

// Static functions
const immutable: kk_date = new kk_date.immutable('2024-08-23').add(1, 'days').clone();
kk_date.config({ timezone: 'UTC', locale: 'tr', weekStartDay: 1, strict: true, disambiguation: 'later' });
kk_date.config({ timezone: null, locale: undefined, weekStartDay: null, strict: null, disambiguation: null });
// @ts-expect-error (the spelling of Intl)
kk_date.config({ timeZone: 'UTC' });
kk_date.isValid('2024-08-23', 'YYYY-MM-DD', true);
kk_date.isValid(2024, 'YYYY');
kk_date.caching({ status: true, defaultTtl: 60 });
kk_date.caching({ status: null, defaultTtl: Number.POSITIVE_INFINITY });
kk_date.caching();
const hits: number = kk_date.caching_status().totalHits;
const offset: number = kk_date.getTimezoneOffset('UTC', '2024-08-23');
const converted: Date = kk_date.convertToTimezone('2024-08-23', 'Asia/Tokyo', 'UTC');
kk_date.convertToTimezone(undefined, 'Asia/Tokyo');
kk_date.prepare();
kk_date.prepare({ timezones: ['Asia/Tokyo'], locales: ['de'] });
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
	quarter,
	everyQuarter,
	period,
	text,
	seconds,
	chained,
	difference,
	range,
	between,
	milliseconds,
	info,
	localized,
	notANumber,
	immutable,
	hits,
	offset,
	converted,
};
