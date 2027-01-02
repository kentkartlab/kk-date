// Type definitions for kk-date
// Project: https://github.com/kentkartlab/kk-date
// Definitions by: Kentkart Lab

export = KkDate;

declare class KkDate {
	/**
	 * The underlying Date object
	 */
	date: Date;

	/**
	 * Detected format of the input: the template that was given, or the predefined one it has (e.g.
	 * 'YYYY-MM-DD'), 'ISO8601' / 'RFC2822' for strings carrying their own UTC offset or zone (absolute
	 * instants, never reinterpreted in the global timezone), 'Xx' for numeric timestamps, 'now' for
	 * Date objects, Temporal.Instant, Temporal.ZonedDateTime, dates of other libraries and the no-argument constructor, 'kkDate'
	 * for new kk_date(instance), or null for other texts and the other types of Temporal.
	 */
	detected_format: string | null;

	/**
	 * The settings of this instance (a frozen object); change them with config() and tz()
	 */
	temp_config: Readonly<Partial<KkDate.TempConfig>>;

	/**
	 * The current time
	 */
	constructor();
	/**
	 * Creates a new KkDate instance
	 * @param date - Date input (string, Date, KkDate, Temporal object, date of another library, or timestamp). For
	 * now, leave it out: undefined and null throw. Numbers with up to 10 digits, the minus not counted, are Unix
	 * seconds, longer ones milliseconds; fractional values follow the same rule on their integer part. Numeric
	 * texts are day first ('4.1.2024', '04-01-24'), with slashes month first ('1/4/2024'), and '24. 1. 13.' begins
	 * with the year when the global language is Korean; a text that names no date ('5', 'Foo 2024', '2026-02-30') is
	 * invalid.
	 * @param format - Optional template the input must match, any combination of tokens ('DD/MM/YYYY HH:mm',
	 * 'D MMMM YYYY h:mm A', 'GGGG-[W]WW-E'); its fields then define the date. Missing ones are those of moment: the
	 * current year and month (January when the day is missing, too), the first of the month, midnight; a time alone is
	 * today, a weekday alone that day of the current week. Fields that contradict each other are no date. Ignored
	 * for a Date, a KkDate, an object of Temporal and a date of another library, which have no text. A number is
	 * converted to one: new KkDate(20240823, 'YYYYMMDD').
	 * @param options - How a text is read; true is short for { strict: true }
	 * @throws Error if date is invalid, the template names no date, the input does not match it or an option is wrong
	 */
	constructor(
		date: KkDate.DateInput,
		format?: KkDate.ParseFormatType | (string & {}) | null,
		options?: boolean | KkDate.OrNull<KkDate.ConstructorOptions> | null,
	);
	/**
	 * Only for `new KkDate(...args)` with a list of any: no other argument has this type, whose name is there for the
	 * messages of TypeScript
	 */
	constructor(...args: { 'new KkDate(date, format, options)': never }[]);
	/**
	 * Creates a new KkDate instance, with options but without a format
	 * @param date - Date input, see above
	 * @param options - How a text is read; true is short for { strict: true }
	 * @throws Error if date is invalid or an option is wrong
	 */
	constructor(date: KkDate.DateInput, options: boolean | KkDate.OrNull<KkDate.ConstructorOptions> | null | undefined);

	/**
	 * An independent instance of the same class with the same date and settings (timezone, locale, week start day)
	 */
	clone(): KkDate;

	/**
	 * The date as a Temporal.Instant
	 * @throws Error in engines without Temporal
	 */
	toTemporalInstant(): KkDate.TemporalInstant;

	/**
	 * Returns the timestamp in milliseconds
	 */
	getTime(): number;

	/**
	 * Checks if this date is before another date. With a unit other than 'milliseconds', the calendar periods in this instance's
	 * timezone are compared that the two dates are in, as in all of these methods: of two times of one day, none is before the other.
	 * @param date - The other date
	 * @param unit - Unit for comparison (default: 'milliseconds')
	 */
	isBefore(date: KkDate.DateInput, unit?: KkDate.PeriodUnit): boolean;

	/**
	 * Checks if this date is same or before another date, or its calendar period with a unit: see isBefore()
	 */
	isSameOrBefore(date: KkDate.DateInput, unit?: KkDate.PeriodUnit): boolean;

	/**
	 * Checks if this date is after another date, or its calendar period with a unit: see isBefore()
	 */
	isAfter(date: KkDate.DateInput, unit?: KkDate.PeriodUnit): boolean;

	/**
	 * Checks if this date is same or after another date, or its calendar period with a unit: see isBefore()
	 */
	isSameOrAfter(date: KkDate.DateInput, unit?: KkDate.PeriodUnit): boolean;

	/**
	 * Checks if this date is the same as another date. With a unit other than 'milliseconds', both have to be in the same
	 * calendar period in this instance's timezone: `a.isSame(b, unit)` is `a.isBetween(b, b, unit)`.
	 * @param date - The other date
	 * @param unit - Unit for comparison (default: 'milliseconds')
	 */
	isSame(date: KkDate.DateInput, unit?: KkDate.PeriodUnit): boolean;

	/**
	 * Checks if this date is between two dates, inclusive. With a unit other than 'milliseconds',
	 * calendar periods in this instance's timezone are compared (moment's isBetween with '[]'): the
	 * period containing this date must lie between the periods containing start and end.
	 * @param start - Start date
	 * @param end - End date
	 * @param unit - Unit for comparison (default: 'milliseconds')
	 * @throws Error('Invalid Date') on an invalid instance
	 */
	isBetween(start: KkDate.DateInput, end: KkDate.DateInput, unit?: KkDate.PeriodUnit): boolean;

	/**
	 * Returns the text of Date#toString(), in the timezone of the system whatever is configured
	 */
	toString(): string;

	/**
	 * Returns the date portion of toString(), in the timezone of the system
	 */
	toDateString(): string;

	/**
	 * Returns ISO 8601 string (UTC)
	 */
	toISOString(): string;

	/**
	 * Returns JSON representation (same as toISOString)
	 */
	toJSON(): string;

	/**
	 * Returns UTC string in RFC 7231 format
	 */
	toUTCString(): string;

	/**
	 * Returns locale-specific date string, like the method of Date. Locale without `locales`: the instance's
	 * `.config({ locale })`, else the global `KkDate.config({ locale })` once set, else the runtime default.
	 * Time zone: the instance's `.tz()`/`.config({ timezone })`, else the global timezone, unless
	 * `options.timeZone` is given.
	 * @throws the error of Intl for an invalid locale or option
	 */
	toLocaleDateString(locales: KkDate.Locales | null | undefined, options?: Intl.DateTimeFormatOptions | null): string;
	toLocaleDateString(options?: Intl.DateTimeFormatOptions): string;

	/**
	 * Returns locale-specific date and time string (locale and time zone as for toLocaleDateString).
	 */
	toLocaleString(locales: KkDate.Locales | null | undefined, options?: Intl.DateTimeFormatOptions | null): string;
	toLocaleString(options?: Intl.DateTimeFormatOptions): string;

	/**
	 * Returns locale-specific time string (locale and time zone as for toLocaleDateString).
	 */
	toLocaleTimeString(locales: KkDate.Locales | null | undefined, options?: Intl.DateTimeFormatOptions | null): string;
	toLocaleTimeString(options?: Intl.DateTimeFormatOptions): string;

	/**
	 * Returns the time portion of toString(), in the timezone of the system
	 */
	toTimeString(): string;

	/**
	 * Returns timestamp in milliseconds
	 */
	valueOf(): number;

	/**
	 * The instant at which the clocks of the global timezone show what those of the system show at this date.
	 * Equals `valueOf()` while both timezones are the same.
	 * @param check_error - If `false`, skips the invalid-date check (default: `true`)
	 */
	valueOfLocal(check_error?: boolean): number;

	/**
	 * Adds time to the date (mutates and returns this instance). Milliseconds/seconds/minutes/hours are absolute
	 * durations (fractions exact, DST-independent); days/weeks/months/quarters/years move the wall clock in this
	 * instance's timezone (fractions rounded to whole days or months, half away from zero; month ends clamped). A
	 * wall-clock result skipped by a DST gap moves forward; a repeated one stays on the side of the change this
	 * date was on (moment-timezone, Luxon) when that reading exists, else it is the earlier instant.
	 * Throws `'Invalid Date'`, leaving the instance unchanged, when the result is outside the range of
	 * `Date`.
	 * @param amount - Amount to add (can be negative to subtract)
	 * @param type - Unit of time
	 * @returns This instance for chaining (KkDate.immutable: a new one, and this one stays as it is)
	 */
	add(amount: number, type: KkDate.PeriodUnit): this;
	/**
	 * Adds a duration created with `KkDate.duration()`: one of days, weeks, months, quarters or years like `add(amount, type)`
	 * with what it was made of, every other one as elapsed time.
	 * @returns This instance for chaining (KkDate.immutable: a new one, and this one stays as it is)
	 */
	add(duration: KkDate.DurationObject): this;

	/**
	 * Calculates the difference from this date to `end` (positive when `end` is later — the
	 * opposite sign of moment). Milliseconds/seconds/minutes/hours are elapsed time; days/weeks are whole days between
	 * the wall-clock times in this instance's timezone (a 23- or 25-hour DST day counts as one, like
	 * moment; for date-only values Math.round(diff(end, 'days', true)) counts calendar days);
	 * months/quarters/years are as many as `add()` can add to the earlier date without passing the later one (Luxon;
	 * moment says 3 months from 30 April 12:00 to 31 August 11:00, where it is 4). Backward, a month that ends at a time
	 * the clocks skip is counted from the later date, like in Temporal. Their fractional value `a.diff(b, unit, true)` is
	 * `-moment(a).diff(b, unit, true)`, except where that has another whole number, and in the hours next to a clock change.
	 * @param end - End date
	 * @param type - Unit for the result
	 * @param is_decimal - Whether to return the fractional value (default: truncated toward zero)
	 */
	diff(end: KkDate.DateInput, type: KkDate.PeriodUnit, is_decimal?: boolean): number;

	/**
	 * Returns this date and every date `n` units after it (anchored on this date, so month ends clamp
	 * like add()), formatted with `template`. Days/weeks/months/quarters/years: every step whose date is on or
	 * before `end`'s date in this instance's timezone; the time of day does not matter and each step
	 * stays on its own date (a time a DST gap would carry into the next date moves back by the gap; a
	 * date the timezone skipped is not listed by days). Hours/minutes/seconds/milliseconds: every step up to `end`.
	 * @param end - End date
	 * @param type - Unit for stepping
	 * @param template - Format template for output (default 'YYYY-MM-DD'), with the results of format(): numbers for 'X'
	 * and 'x', ISO 8601 with timezone offset for null
	 */
	diff_range(end: KkDate.DateInput, type: KkDate.PeriodUnit, template?: null): string[];
	diff_range<Template extends KkDate.FormatType | null | undefined>(
		end: KkDate.DateInput,
		type: KkDate.PeriodUnit,
		template: Template,
	): KkDate.PrintedList<Template>;

	/**
	 * Sets a unit of the date on the wall clock of this instance's timezone (mutates and returns this
	 * instance). Months are 0-based, quarters 1-based (the month moves by the difference of the quarters);
	 * setting months, quarters or years clamps the day to the target month like moment (Jan 31 → set
	 * February → Feb 28/29); other units overflow like Date. Throws `'Invalid Date'`, leaving the instance
	 * unchanged, when the value is not a finite number or the result is outside the range of `Date`.
	 * @param type - Unit to set
	 * @param value - Value to set, of which the integer part counts. A string has to be a number ('5')
	 * @returns This instance for chaining (KkDate.immutable: a new one, and this one stays as it is)
	 */
	set(type: KkDate.TimeUnit, value: number | string): this;

	/**
	 * Gets a specific unit of the date (months 0-11, quarters 1-4, days: day of the month)
	 * @param type - Unit to get
	 */
	get(type: KkDate.TimeUnit): number;

	/**
	 * Formats the date according to template.
	 * Templates are compiled dynamically: any combination of the supported tokens
	 * works, with [bracketed] literal text. The display tokens of moment, except Y, YYYYYY, eras and localized formats:
	 * - year: `YYYY` `YY` — month: `MMMM` `MMM` `MM` `Mo` `M` — quarter: `Q` `Qo`
	 * - day: `DD` `Do` `D` — day of year: `DDDD` `DDDo` `DDD`
	 * - weekday: `dddd` `ddd` `dd` `do` `d` `e` `E`
	 * - week of year: `ww` `wo` `w` + week-year `gggg` `gg` (weekStartDay-based, week 1 contains Jan 1)
	 * - ISO week: `WW` `Wo` `W` + ISO week-year `GGGG` `GG`
	 * - hour: `HH` `H` `hh` `h` `kk` `k` — minute: `mm` `m` — second: `ss` `s`
	 * - fractional seconds: `S`..`SSSSSSSSS` — meridiem: `A` `a`
	 * - timezone: `Z` `ZZ` `z` `zz` `zzz` — unix: `X` `x`
	 *
	 * A template without any token throws. Unbracketed token letters are
	 * interpreted — always bracket literal words. `hh` and `h` add AM or PM at the end when there is no `A` or `a`.
	 *
	 * The result is a text, except for the templates 'X' and 'x' alone: they give numbers. When TypeScript only knows that
	 * the template is some string, it is `string | number`: `String(date.format(template))` is a text in any case.
	 * @param template - Format template (null returns ISO 8601 with timezone offset; the constructor reads it)
	 * @example
	 * date.format('YYYY-MM-DD')       // → "2024-01-15"
	 * date.format('[Week] w [of] gggg') // → "Week 3 of 2024"
	 * date.format('GGGG-[W]WW-E')     // → "2024-W03-1"
	 * date.format('DD.MM.YYYY HH:mm Z') // → "15.01.2024 10:30 +03:00"
	 * date.format('X')                // → 1705303800  (Unix seconds, number)
	 * date.format('x')                // → 1705303800000  (Unix ms, number)
	 * date.format('[ts] X')           // → "ts 1705303800"  (in-template: string)
	 * date.format()                   // → "2024-01-15T10:30:00+03:00"
	 */
	format(template?: null): string;
	format<Template extends KkDate.FormatType | null | undefined>(template: Template): KkDate.Printed<Template>;

	/**
	 * Configures this instance: how it is displayed and calculates. The instant stays the same
	 * @param options - Configuration options
	 * @returns This instance for chaining (KkDate.immutable: a new one, and this one stays as it is)
	 * @throws Error if a setting is wrong or its name is spelt otherwise (timeZone); nothing changes then
	 */
	config(options?: KkDate.OrNull<KkDate.InstanceConfigOptions>): this;

	/**
	 * Checks if the date is valid. It is, unless its Date was changed from outside: the constructor throws for an
	 * invalid input. To check a text, use KkDate.isValid()
	 */
	isValid(): boolean;

	/**
	 * Returns the underlying Date object itself (KkDate.immutable: a copy)
	 */
	getDate(): Date;

	/**
	 * Creates a duration object from time value (in seconds)
	 * @param time - Time value in seconds: a whole number, also zero or negative
	 * @throws Error('Invalid amount for duration: …') for a fraction or what is no number
	 */
	duration(time: number): KkDate.DurationResult;

	/**
	 * Sets the timezone this instance is displayed and calculates in. The instant stays the same
	 * @param timezone - IANA timezone identifier, or an offset such as '+03:00' where the engine accepts it
	 * @returns This instance for chaining (KkDate.immutable: a new one, and this one stays as it is)
	 * @throws Error('Invalid timezone: …') for a timezone the engine does not know
	 */
	tz(timezone: string): this;

	/**
	 * Gets timezone information for this instant
	 * @param timezone - IANA timezone identifier, or an offset such as '+03:00' (optional; defaults to the instance/global timezone)
	 * @throws Error('Failed to get timezone info for …') for a timezone the engine does not know
	 */
	getTimezoneInfo(timezone?: string | null): KkDate.TimezoneInfo;

	/**
	 * Checks if date is in DST for given timezone
	 * @param timezone - IANA timezone identifier (optional; defaults to the instance/global timezone). For one the
	 * engine does not know, the result is false
	 */
	isDST(timezone?: string | null): boolean;

	/**
	 * Gets timezone abbreviation ('EDT'), for many timezones an offset ('GMT+3')
	 * @param timezone - IANA timezone identifier (optional; defaults to the instance/global timezone). One the engine
	 * does not know is returned as it is
	 */
	getTimezoneAbbreviation(timezone?: string | null): string;

	/**
	 * Sets the date to the start of the given unit in this instance's timezone. A day starts at its
	 * first instant (a midnight skipped by DST resolves forward), and not before the day before is over
	 * (clocks can go back from 00:01 to 23:01); seconds/minutes/hours periods never straddle an offset
	 * change, and a millisecond is a period of its own.
	 * @param unit - Time unit
	 * @returns This instance for chaining (KkDate.immutable: a new one, and this one stays as it is)
	 */
	startOf(unit: KkDate.PeriodUnit): this;

	/**
	 * Sets the date to the end of the given unit: the last millisecond before the next period starts.
	 * @param unit - Time unit
	 * @returns This instance for chaining (KkDate.immutable: a new one, and this one stays as it is)
	 */
	endOf(unit: KkDate.PeriodUnit): this;

	/**
	 * Returns a human-readable relative time string from now.
	 * Output language follows the active locale (set via `.config({ locale })` or `KkDate.config({ locale })`).
	 * A word such as "yesterday" or "next month" is only used when it is true in the calendar of the instance's
	 * timezone; otherwise the text counts: "1 day ago" for 35 hours that reach back two days.
	 * @throws Error in engines without Intl.RelativeTimeFormat
	 * @example
	 * // date = 5 minutes ago
	 * date.fromNow()                        // → "5 minutes ago"
	 * date.config({ locale: 'tr' }).fromNow() // → "5 dakika önce"
	 */
	fromNow(): string;
}

declare namespace KkDate {
	/** An object of Temporal that names a date, the engine's or a polyfill's */
	interface TemporalInput {
		readonly [Symbol.toStringTag]:
			| 'Temporal.Instant'
			| 'Temporal.ZonedDateTime'
			| 'Temporal.PlainDateTime'
			| 'Temporal.PlainDate'
			| 'Temporal.PlainYearMonth'
			| 'Temporal.PlainTime';
	}

	/** Temporal.Instant where the types of the engine have it */
	type TemporalInstant = typeof globalThis extends { Temporal: { Instant: { prototype: infer Instant } } }
		? Instant
		: { readonly epochMilliseconds: number; readonly epochNanoseconds: bigint; toString(): string };

	/** A date of moment or Day.js, a timestamp of Firestore or Protocol Buffers, …: it gives its instant as a Date */
	interface DateConvertible {
		toDate(): Date;
	}

	/** A date of Luxon */
	interface JSDateConvertible {
		toJSDate(): Date;
		valueOf(): number;
	}

	/**
	 * What the constructor and every function with a date argument take. undefined and null are no dates (only in the
	 * static functions, undefined is now). An object that has nothing but the text of a date, such as a LocalDate, has
	 * to be given as this text: String(localDate)
	 */
	type DateInput = string | Date | KkDate | number | TemporalInput | DateConvertible | JSDateConvertible;

	/** Intl.Locale: a language tag as an object */
	interface LocaleObject {
		maximize(): LocaleObject;
		minimize(): LocaleObject;
		toString(): string;
	}

	/** One or more languages for toLocaleString() and the like, as for the methods of Date */
	type Locales = string | LocaleObject | readonly (string | LocaleObject)[];

	/** Settings as the functions take them: null stands for "not given", like undefined */
	type OrNull<Options> = { [Name in keyof Options]: Options[Name] | null };

	/** The options of the constructor. undefined and null stand for the global setting */
	interface ConstructorOptions extends ParseOptions {
		/**
		 * The timezone the text is read in, instead of the global one, and the instance is displayed in
		 */
		timezone?: string | undefined;
	}

	/** How texts are read, for one text or (config()) for all */
	interface ParseOptions {
		/**
		 * A text that contradicts itself throws: a weekday has to be that of the date, an offset in parentheses
		 * the one of the text. The times after 24:00 are not those of the next day, and a format is matched
		 * like isValid(text, format, true) does. (30 February always throws.) Default: false.
		 */
		strict?: boolean | undefined;
		/**
		 * Which instant a wall clock stands for that occurs twice or never because the clocks change, as in
		 * Temporal. Default: 'compatible' (the first one; moved forward by the gap; a date without a time is the
		 * first moment of its day).
		 */
		disambiguation?: 'compatible' | 'earlier' | 'later' | 'reject' | undefined;
	}

	/**
	 * The same class, whose add(), set(), startOf(), endOf(), tz() and config() return a new instance
	 * instead of changing theirs, and whose getDate() returns a copy. The static functions and the global
	 * configuration are shared.
	 */
	const immutable: typeof KkDate;
	/** An instance of KkDate.immutable. For TypeScript it is the same type as KkDate */
	type immutable = KkDate;

	/**
	 * The units set() and get() take: the fields of a date
	 */
	type TimeUnit = 'milliseconds' | 'seconds' | 'minutes' | 'hours' | 'days' | 'months' | 'quarters' | 'years';

	/**
	 * Every unit: those that add(), diff(), diff_range(), startOf(), endOf(), duration() and the comparisons take
	 */
	type PeriodUnit = TimeUnit | 'weeks';

	/**
	 * The predefined formats, which an editor suggests. The constructor takes every other combination of tokens as well
	 */
	type ParseFormatType =
		| 'dddd'
		| 'ddd'
		| 'YYYY'
		| 'MM'
		| 'DD'
		| 'MMM'
		| 'MMMM'
		| 'HH'
		| 'mm'
		| 'ss'
		| 'YYYY-MM'
		| 'YYYY-MM-DD'
		| 'YYYY-DD-MM'
		| 'YYYY-MM-DD HH'
		| 'YYYY-MM-DD HH:mm'
		| 'YYYY-MM-DD HH:mm:ss'
		| 'YYYY-MM-DDTHH:mm:ss'
		| 'YYYYMMDD'
		| 'YYYYMMDDHHmmss'
		| 'YYYY.MM.DD'
		| 'YYYY.MM.DD HH'
		| 'YYYY.MM.DD HH:mm'
		| 'YYYY.MM.DD HH:mm:ss'
		| 'DD.MM.YYYY'
		| 'DD.MM.YYYY HH:mm'
		| 'DD.MM.YYYY HH:mm:ss'
		| 'DD-MM-YYYY'
		| 'DD-MM-YYYY HH'
		| 'DD-MM-YYYY HH:mm'
		| 'DD-MM-YYYY HH:mm:ss'
		| 'DD/MM/YYYY'
		| 'MM/DD/YYYY'
		| 'HH:mm'
		| 'HH:mm:ss'
		| 'HH:mm:ss.SSS'
		| 'mm:ss'
		| 'hh:mm'
		| 'hh:mm:ss'
		| 'hh:mm:ss.SSS'
		| 'MMMM YYYY'
		| 'MMM YYYY'
		| 'DD MMMM'
		| 'DD MMM'
		| 'DD MMMM YYYY'
		| 'DD MMM YYYY'
		| 'DD MMM YYYY HH:mm'
		| 'D MMMM YYYY'
		| 'Do MMMM YYYY'
		| 'Do MMM YYYY'
		| 'DD MMMM dddd'
		| 'DD MMMM YYYY dddd'
		| 'DD MMMM dddd YYYY'
		| 'DD MMMM dddd, YYYY'
		| 'dddd, DD MMMM YYYY'
		| 'YYYY MMM DD'
		| 'YYYY MMMM DD';

	/**
	 * Supported format types
	 */
	type FormatType =
		| ParseFormatType
		// Timestamp formats
		| 'X'
		| 'x'
		// Standalone display tokens (moment/dayjs vocabulary)
		| 'YY'
		| 'M'
		| 'Mo'
		| 'Q'
		| 'Qo'
		| 'D'
		| 'Do'
		| 'DDD'
		| 'DDDo'
		| 'DDDD'
		| 'd'
		| 'dd'
		| 'do'
		| 'e'
		| 'E'
		| 'w'
		| 'wo'
		| 'ww'
		| 'W'
		| 'Wo'
		| 'WW'
		| 'gg'
		| 'gggg'
		| 'GG'
		| 'GGGG'
		| 'H'
		| 'h'
		| 'hh'
		| 'k'
		| 'kk'
		| 'm'
		| 's'
		| 'S'
		| 'SS'
		| 'SSS'
		| 'A'
		| 'a'
		| 'Z'
		| 'ZZ'
		| 'z'
		| 'zz'
		| 'zzz'
		// Common combined templates
		| 'YYYY-MM-DD HH:mm:ss.SSS'
		| 'YYYY-MM-DDTHH:mm:ssZ'
		| (string & {});

	/**
	 * What format() returns for a template: a number for 'X' and 'x' alone, either for a string that can be one of them,
	 * and a text for all others
	 */
	type Printed<Template> = Template extends 'X' | 'x'
		? number
		: 'X' extends Template
			? string | number
			: 'x' extends Template
				? string | number
				: string;

	/**
	 * What diff_range() returns for a template: a list of what format() gives, all of one type
	 */
	type PrintedList<Template> = Template extends 'X' | 'x'
		? number[]
		: 'X' extends Template
			? string[] | number[]
			: 'x' extends Template
				? string[] | number[]
				: string[];

	/**
	 * Week start day (0 = Sunday, 1 = Monday, etc.)
	 */
	type WeekStartDay = 0 | 1 | 2 | 3 | 4 | 5 | 6;

	/**
	 * Global configuration options. undefined and null leave a setting as it is
	 */
	interface GlobalConfigOptions extends ParseOptions {
		/**
		 * BCP 47 language tag for locale. Without the data of a language in the engine: English
		 */
		locale?: string | undefined;
		/**
		 * IANA timezone identifier
		 */
		timezone?: string | undefined;
		/**
		 * Day of the week to start from (0 = Sunday)
		 */
		weekStartDay?: WeekStartDay | undefined;
	}

	/**
	 * Instance configuration options. undefined and null leave a setting as it is
	 */
	interface InstanceConfigOptions {
		/**
		 * BCP 47 language tag for locale. Without the data of a language in the engine: the global one, else English
		 */
		locale?: string | undefined;
		/**
		 * IANA timezone identifier
		 */
		timezone?: string | undefined;
		/**
		 * Day of the week to start from (0 = Sunday)
		 */
		weekStartDay?: WeekStartDay | undefined;
	}

	/**
	 * The settings of an instance. undefined stands for the global one
	 */
	interface TempConfig {
		locale?: string | undefined;
		timezone?: string | undefined;
		weekStartDay?: WeekStartDay | undefined;
	}

	/**
	 * Caching configuration options
	 */
	interface CachingOptions {
		/**
		 * Enable or disable caching. Left out (or null), it stays as it is
		 */
		status?: boolean | undefined;
		/**
		 * Time to live in seconds, above 0: whole ones, at least 1 (Infinity: entries never expire). Left out
		 * (or null), it stays as it is
		 */
		defaultTtl?: number | null | undefined;
	}

	/**
	 * What prepare() prepares besides the global settings
	 */
	interface PrepareOptions {
		/**
		 * IANA timezone identifiers
		 */
		timezones?: readonly string[] | undefined;
		/**
		 * BCP 47 language tags
		 */
		locales?: readonly string[] | undefined;
	}

	/**
	 * Cache status information
	 */
	interface CacheStatus {
		status: boolean;
		killerIsFinished: boolean;
		/** when expired entries were last removed, in Unix seconds (0: not yet) */
		lastKiller: number;
		/** when the timer removes them the next time, in Unix seconds (0: it has not run yet, or there is no timer) */
		nextKiller: number;
		criticalError: number;
		defaultTtl: number;
		/** parses that used a cached result */
		totalHits: number;
		/** lookups that found no result to use; hit rate = totalHits / (totalHits + totalMisses) */
		totalMisses: number;
		cacheSize: number;
		maxCacheSize: number;
		total: number;
		/** the texts and numbers in the cache, e.g. '1.03 MB' */
		size: string;
	}

	/**
	 * Duration result object. Every part, and the result of every method, has the sign of the whole
	 */
	interface DurationResult {
		years: number;
		months: number;
		weeks: number;
		days: number;
		hours: number;
		minutes: number;
		seconds: number;
		milliseconds: number;
		$kk_date: DurationObject['$kk_date'];
		asMilliseconds(): number;
		asSeconds(): number;
		asMinutes(): number;
		asHours(): number;
		asDays(): number;
		asWeeks(): number;
		asMonths(): number;
		asQuarters(): number;
		asYears(): number;
		/** The milliseconds, so that durations can be compared: `a > b`, `a <= b`, `a - b` */
		valueOf(): number;
	}

	/**
	 * Duration object for add() method
	 */
	interface DurationObject {
		/** Its length, and the amount and the unit of one of days and longer: these are what is added then, on the calendar */
		$kk_date: { milliseconds: number } | { milliseconds: number; amount: number; unit: 'days' | 'weeks' | 'months' | 'quarters' | 'years' };
	}

	/**
	 * Timezone information (offsets from UTC in milliseconds)
	 */
	interface TimezoneInfo {
		timezone: string;
		/** The offset at the date: standardOffset or, when isDST is true, daylightOffset */
		offset: number;
		isDST: boolean;
		abbreviation: string;
		/** The offset without daylight saving time */
		standardOffset: number;
		/** The offset with daylight saving time; the same as standardOffset in a year without it */
		daylightOffset: number;
	}

	/**
	 * Configure global settings
	 * @param options - Configuration options
	 * @returns true
	 * @throws Error if a setting is wrong or its name is spelt otherwise (timeZone); nothing changes then
	 */
	function config(options?: OrNull<GlobalConfigOptions>): boolean;

	/**
	 * Creates a duration object: a length of time, with 31 days for a month, 93 for a quarter and 365 for a year. `add()`
	 * counts one of days, weeks, months, quarters or years on the calendar
	 * @param time - A whole number, also zero or negative
	 * @param type - Time unit
	 * @throws Error('Invalid amount for duration: …') for a fraction or what is no number, Error('Invalid unit for duration: …') for an unknown unit
	 */
	function duration(time: number, type: PeriodUnit): DurationResult;

	/**
	 * Asks Intl at once for what the first calls would ask for: the names of months and weekdays in every
	 * language, and the offsets of timezones from a year ago to a year ahead. In Node.js most of this happens on
	 * its own for the global settings after the application has started
	 * @param options - Timezones and locales that will be displayed, besides the global ones
	 * @returns true
	 * @throws Error if a timezone does not exist, a locale is not a language tag or a name is spelt otherwise (timeZones)
	 */
	function prepare(options?: OrNull<PrepareOptions> | null): boolean;

	/**
	 * Turns the cache of parsed texts on or off, and sets its time to live. Without options it turns it off
	 * @param options - Caching options
	 * @returns true
	 * @throws Error if an option is wrong or its name is spelt otherwise (defaultTTL); nothing changes then
	 */
	function caching(options?: OrNull<CachingOptions>): boolean;

	/**
	 * Get cache status
	 */
	function caching_status(): CacheStatus;

	/**
	 * Empties the cache of parsed texts; false when it is off
	 */
	function caching_flush(): boolean;

	/**
	 * Validate a date string against a format.
	 *
	 * Accepts every predefined template plus any display-token template the formatter
	 * understands (e.g. 'DD/MM/YYYY HH:mm'); templates with no recognizable token throw.
	 *
	 * @param date_string - Date string to validate. A number is converted to one; undefined and null are not valid
	 * @param template - Format template
	 * @param is_strict - Adds moment-strict semantics on top of the shape check: years of four
	 * digits, real calendar days incl. leap years, hours 00-23 plus exactly 24:00[:00], no :ss tail
	 * on HH:mm, month/weekday names of the token's form (any supported language), a weekday that matches the
	 * date, as a name and as a number (d or do, E, and e, which counts from the global weekStartDay; of two
	 * names, or of the same number twice, the last one counts), two-digit DD, no leading zero on
	 * D/Do/M/H/h/m/s, the ordinal suffix on Do (the other ordinals can be without it), week numbers that exist
	 * in their week-year and UTC offsets within ±14:00. Other fields that contradict each other are taken, as in
	 * moment ('14:30 2:30 AM'); the constructor refuses them. Numbers without anything between them are valid when one way to divide them is
	 * such a date. Defaults to false.
	 */
	function isValid(date_string: string | number | null | undefined, template: FormatType | (string & {}), is_strict?: boolean): boolean;

	/**
	 * Get timezone information
	 * @param timezone - IANA timezone identifier, or an offset such as '+03:00' where the engine accepts it
	 * @param date - Date for which to get info (optional; defaults to now)
	 * @throws Error('Failed to get timezone info for …') for a timezone the engine does not know
	 */
	function getTimezoneInfo(timezone: string, date?: DateInput): TimezoneInfo;

	/**
	 * A Date whose UTC fields show the clock of the target when those of `date` show the clock of the
	 * source. A time the source shows twice is the first one; one it skips moves forward by the gap
	 * @param date - Date to convert; undefined for now, which gives the present clock of the target
	 * @param targetTimezone - Target timezone
	 * @param sourceTimezone - Source timezone (optional; defaults to the user timezone)
	 * @throws Error('Failed to convert timezone: …') for an unknown timezone, or a result outside the range of Date
	 */
	function convertToTimezone(date: DateInput | undefined, targetTimezone: string, sourceTimezone?: string): Date;

	/**
	 * Every IANA timezone the engine supports (Intl.supportedValuesOf('timeZone'), plus 'UTC'); a list
	 * of common zones on engines without Intl.supportedValuesOf. Returns a new array on each call.
	 */
	function getAvailableTimezones(): string[];

	/**
	 * Check if date is in DST for timezone: the offset is larger than the standard one, and the clocks go
	 * back again (a change that stays is a new standard time)
	 * @param timezone - IANA timezone identifier. For one the engine does not know, the result is false
	 * @param date - Date to check (optional; defaults to now)
	 */
	function isDST(timezone: string, date?: DateInput): boolean;

	/**
	 * Get timezone abbreviation ('EDT'), for many timezones an offset ('GMT+3')
	 * @param timezone - IANA timezone identifier. One the engine does not know is returned as it is
	 * @param date - Date for abbreviation (optional; defaults to now)
	 */
	function getTimezoneAbbreviation(timezone: string, date?: DateInput): string;

	/**
	 * Check if timezone is valid
	 * @param timezone - IANA timezone identifier, or an offset such as '+03:00' where the engine accepts it
	 * @returns true
	 * @throws Error('Invalid timezone: …') for a timezone the engine does not know
	 */
	function checkTimezone(timezone: string): boolean;

	/**
	 * Get timezone offset in milliseconds
	 * @param timezone - IANA timezone identifier, or an offset such as '+03:00' where the engine accepts it
	 * @param date - Date for which to get offset (optional; defaults to now)
	 * @throws Error('Invalid timezone: …') for a timezone the engine does not know
	 */
	function getTimezoneOffset(timezone: string, date?: DateInput): number;

	/**
	 * Get current global timezone: the one that was set, else that of the system, also when it has changed
	 */
	function getTimezone(): string;

	/**
	 * Set global timezone: the zone naive input strings are read in and dates are displayed in
	 * @param timezone - IANA timezone identifier, or an offset such as '+03:00' where the engine accepts it
	 * @throws Error('Invalid timezone: …') for a timezone the engine does not know
	 */
	function setTimezone(timezone: string): void;

	/**
	 * Get user timezone: the one that was set, else that of the system
	 */
	function getUserTimezone(): string;

	/**
	 * Set the user timezone: the default source zone of convertToTimezone() (nothing else uses it)
	 * @param timezone - IANA timezone identifier, or an offset such as '+03:00' where the engine accepts it
	 * @throws Error('Invalid timezone: …') for a timezone the engine does not know
	 */
	function setUserTimezone(timezone: string): void;
}
