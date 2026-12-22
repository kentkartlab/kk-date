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
	 * Detected format of the input: a predefined template name (e.g. 'YYYY-MM-DD', or the forced
	 * template), 'ISO8601' / 'RFC2822' for strings carrying their own UTC offset or zone (absolute
	 * instants, never reinterpreted in the global timezone), 'Xx' for numeric timestamps, 'now' for
	 * Date objects and the no-argument constructor, 'kkDate' for clones, or null for other
	 * native-parsed strings.
	 */
	detected_format: string | null;

	/**
	 * Temporary configuration for this instance
	 */
	temp_config: Partial<KkDate.TempConfig>;

	/**
	 * Creates a new KkDate instance
	 * @param date - Date input (string, Date, KkDate, or timestamp). Numbers with up to 10 digits
	 * (sign included) are Unix seconds, longer ones milliseconds; fractional values follow the same
	 * rule on their integer part.
	 * @param format - Optional predefined template the input must match; its fields then define the
	 * date (missing date fields: today / the current year or month; a bare weekday name: that day of
	 * the current week; missing time fields: 0).
	 * @throws Error if date is invalid, the template is unsupported or the input does not match it
	 */
	constructor(date?: string | Date | KkDate | number, format?: KkDate.ParseFormatType | (string & {}));

	/**
	 * Returns the timestamp in milliseconds
	 */
	getTime(): number;

	/**
	 * Internal helper to get timestamp from various input types
	 * @internal
	 */
	private _getTimestamp(date: string | Date | KkDate | number): number;

	/**
	 * Checks if this date is before another date
	 */
	isBefore(date: string | Date | KkDate | number): boolean;

	/**
	 * Checks if this date is same or before another date
	 */
	isSameOrBefore(date: string | Date | KkDate | number): boolean;

	/**
	 * Checks if this date is after another date
	 */
	isAfter(date: string | Date | KkDate | number): boolean;

	/**
	 * Checks if this date is same or after another date
	 */
	isSameOrAfter(date: string | Date | KkDate | number): boolean;

	/**
	 * Checks if this date is the same as another date
	 */
	isSame(date: string | Date | KkDate | number): boolean;

	/**
	 * Checks if this date is between two dates, inclusive. With a unit other than 'milliseconds',
	 * calendar periods in this instance's timezone are compared (moment's isBetween with '[]'): the
	 * period containing this date must lie between the periods containing start and end.
	 * @param start - Start date
	 * @param end - End date
	 * @param unit - Unit for comparison (default: 'milliseconds')
	 * @throws Error('Invalid Date') on an invalid instance
	 */
	isBetween(start: string | Date | KkDate | number, end: string | Date | KkDate | number, unit?: KkDate.TimeUnit | 'weeks' | 'milliseconds'): boolean;

	/**
	 * Returns string representation of the date
	 */
	toString(): string;

	/**
	 * Returns date string (date portion only)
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
	 * Returns locale-specific date string. Locale: the instance's `.config({ locale })`, else the
	 * global `KkDate.config({ locale })` once set, else the runtime default. Time zone: the
	 * instance's `.tz()`/`.config({ timezone })`, else the global timezone, unless `options.timeZone` is given.
	 */
	toLocaleDateString(options?: Intl.DateTimeFormatOptions): string;

	/**
	 * Returns locale-specific date and time string (locale and time zone as for toLocaleDateString).
	 */
	toLocaleString(options?: Intl.DateTimeFormatOptions): string;

	/**
	 * Returns locale-specific time string (locale and time zone as for toLocaleDateString).
	 */
	toLocaleTimeString(options?: Intl.DateTimeFormatOptions): string;

	/**
	 * Returns time string (time portion only)
	 */
	toTimeString(): string;

	/**
	 * Returns timestamp in milliseconds
	 */
	valueOf(): number;

	/**
	 * Returns `valueOf()` shifted by (system offset − global timezone offset), both taken at this
	 * instant: the instant whose global-timezone wall clock reads what the system clock reads at this
	 * instant. Equals `valueOf()` while the global timezone is the system timezone.
	 * @param check_error - If `false`, skips the invalid-date check (default: `true`)
	 */
	valueOfLocal(check_error?: boolean): number;

	/**
	 * Adds time to the date (mutates and returns this instance). Seconds/minutes/hours are absolute
	 * durations (fractions exact, DST-independent); days/weeks/months/years move the wall clock in this
	 * instance's timezone (fractions rounded half away from zero, month ends clamped). A wall-clock
	 * result skipped by a DST gap moves forward; a repeated one stays on the side of the change this
	 * date was on (moment-timezone, Luxon) when that reading exists, else it is the earlier instant.
	 * Throws `'Invalid Date'`, leaving the instance unchanged, when the result is outside the range of
	 * `Date`.
	 * @param amount - Amount to add (can be negative to subtract)
	 * @param type - Unit of time
	 * @returns This instance for chaining
	 */
	add(amount: number, type: KkDate.TimeUnit | 'weeks'): this;
	/**
	 * Adds a duration created with `KkDate.duration()` (its exact length in milliseconds).
	 */
	add(duration: KkDate.DurationObject): this;

	/**
	 * Calculates the difference from this date to `end` (positive when `end` is later — the
	 * opposite sign of moment). Seconds/minutes/hours are elapsed time; days/weeks are whole days between
	 * the wall-clock times in this instance's timezone (a 23- or 25-hour DST day counts as one, like
	 * moment; for date-only values Math.round(diff(end, 'days', true)) counts calendar days);
	 * months/years are calendar-aware (moment's anchor arithmetic:
	 * `a.diff(b, unit, true) === -moment(a).diff(b, unit, true)`).
	 * @param end - End date
	 * @param type - Unit for the result
	 * @param is_decimal - Whether to return the fractional value (default: truncated toward zero)
	 */
	diff(end: string | Date | KkDate | number, type: KkDate.TimeUnit | 'weeks', is_decimal?: boolean): number;

	/**
	 * Returns this date and every date `n` units after it (anchored on this date, so month ends clamp
	 * like add()), formatted with `template`. Days/weeks/months/years: every step whose date is on or
	 * before `end`'s date in this instance's timezone; the time of day does not matter and each step
	 * stays on its own date (a time a DST gap would carry into the next date moves back by the gap; a
	 * date the timezone skipped is not listed by days). Hours/minutes/seconds: every step up to `end`.
	 * @param end - End date
	 * @param type - Unit for stepping
	 * @param template - Format template for output (default 'YYYY-MM-DD')
	 */
	diff_range(end: string | Date | KkDate | number, type: KkDate.TimeUnit | 'weeks', template?: KkDate.FormatType): string[];

	/**
	 * Sets a unit of the date on the wall clock of this instance's timezone (mutates and returns this
	 * instance). Months are 0-based; setting months or years clamps the day to the target month like
	 * moment (Jan 31 → set February → Feb 28/29); other units overflow like Date. Throws
	 * `'Invalid Date'`, leaving the instance unchanged, when the value is not a number or the result is
	 * outside the range of `Date`.
	 * @param type - Unit to set
	 * @param value - Value to set
	 * @returns This instance for chaining
	 */
	set(type: KkDate.TimeUnit, value: number): this;

	/**
	 * Gets a specific unit of the date
	 * @param type - Unit to get
	 */
	get(type: KkDate.TimeUnit): number;

	/**
	 * Formats the date according to template.
	 * Templates are compiled dynamically: any combination of the supported tokens
	 * works, with [bracketed] literal text. Full moment/dayjs display-token set:
	 * - year: `YYYY` `YY` — month: `MMMM` `MMM` `MM` `Mo` `M` — quarter: `Q` `Qo`
	 * - day: `DD` `Do` `D` — day of year: `DDDD` `DDDo` `DDD`
	 * - weekday: `dddd` `ddd` `dd` `do` `d` `e` `E`
	 * - week of year: `ww` `wo` `w` + week-year `gggg` `gg` (weekStartDay-based, week 1 contains Jan 1)
	 * - ISO week: `WW` `Wo` `W` + ISO week-year `GGGG` `GG`
	 * - hour: `HH` `H` `hh` `h` `kk` `k` — minute: `mm` `m` — second: `ss` `s`
	 * - fractional seconds: `S`..`SSSSSSSSS` — meridiem: `A` `a`
	 * - timezone: `Z` `ZZ` `z` `zz` `zzz` — unix: `X` `x`
	 * A template without any token throws. Unbracketed token letters are
	 * interpreted — always bracket literal words.
	 * @param template - Format template (null returns ISO format with timezone offset)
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
	format(template: 'X'): number;
	format(template: 'x'): number;
	format(template?: KkDate.FormatType | null): string;

	/**
	 * Configures this instance
	 * @param options - Configuration options
	 * @returns This instance for chaining
	 */
	config(options: KkDate.InstanceConfigOptions): this;

	/**
	 * Checks if the date is valid
	 */
	isValid(): boolean;

	/**
	 * Returns the underlying Date object
	 */
	getDate(): Date;

	/**
	 * Creates a duration object from time value (in seconds)
	 * @param time - Time value in seconds
	 */
	duration(time: number): KkDate.DurationResult;

	/**
	 * Sets display timezone for this instance
	 * @param timezone - IANA timezone identifier
	 * @returns This instance for chaining
	 */
	tz(timezone: string): this;

	/**
	 * Gets timezone information for this instant
	 * @param timezone - IANA timezone identifier (optional; defaults to the instance/global timezone)
	 */
	getTimezoneInfo(timezone?: string | null): KkDate.TimezoneInfo;

	/**
	 * Checks if date is in DST for given timezone
	 * @param timezone - IANA timezone identifier (optional)
	 */
	isDST(timezone?: string | null): boolean;

	/**
	 * Gets timezone abbreviation
	 * @param timezone - IANA timezone identifier (optional)
	 */
	getTimezoneAbbreviation(timezone?: string | null): string;

	/**
	 * Sets the date to the start of the given unit in this instance's timezone. A day starts at its
	 * first instant (a midnight skipped by DST resolves forward); seconds/minutes/hours periods never
	 * straddle an offset change.
	 * @param unit - Time unit
	 * @returns This instance for chaining
	 */
	startOf(unit: KkDate.PeriodUnit): this;

	/**
	 * Sets the date to the end of the given unit: the last millisecond before the next period starts.
	 * @param unit - Time unit
	 * @returns This instance for chaining
	 */
	endOf(unit: KkDate.PeriodUnit): this;

	/**
	 * Returns a human-readable relative time string from now.
	 * Output language follows the active locale (set via `.config({ locale })` or `KkDate.config({ locale })`).
	 * @example
	 * // date = 5 minutes ago
	 * date.fromNow()                        // → "5 minutes ago"
	 * date.config({ locale: 'tr' }).fromNow() // → "5 dakika önce"
	 */
	fromNow(): string;
}

declare namespace KkDate {
	/**
	 * Time units for manipulation and comparison
	 */
	type TimeUnit = 'seconds' | 'minutes' | 'hours' | 'days' | 'months' | 'years';

	/**
	 * Period units for startOf/endOf
	 */
	type PeriodUnit = 'seconds' | 'minutes' | 'hours' | 'days' | 'weeks' | 'months' | 'years';

	/**
	 * Predefined templates the constructor's format argument and the legacy isValid patterns accept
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
		// Year formats
		| 'YYYY'
		| 'YYYY-MM'
		| 'YYYY-MM-DD'
		| 'YYYY-DD-MM'
		| 'YYYY-MM-DD HH'
		| 'YYYY-MM-DD HH:mm'
		| 'YYYY-MM-DD HH:mm:ss'
		| 'YYYY-MM-DDTHH:mm:ss'
		| 'YYYYMMDD'
		| 'YYYYMMDDHHmmss'
		// Year with dot separator
		| 'YYYY.MM.DD'
		| 'YYYY.MM.DD HH'
		| 'YYYY.MM.DD HH:mm'
		| 'YYYY.MM.DD HH:mm:ss'
		// Day first with dot separator
		| 'DD.MM.YYYY'
		| 'DD.MM.YYYY HH:mm'
		| 'DD.MM.YYYY HH:mm:ss'
		// Day first with dash separator
		| 'DD-MM-YYYY'
		| 'DD-MM-YYYY HH'
		| 'DD-MM-YYYY HH:mm'
		| 'DD-MM-YYYY HH:mm:ss'
		// Slash formats
		| 'DD/MM/YYYY'
		| 'MM/DD/YYYY'
		// Month/Day only
		| 'MM'
		| 'DD'
		// Time formats
		| 'HH'
		| 'mm'
		| 'ss'
		| 'mm:ss'
		| 'HH:mm'
		| 'HH:mm:ss'
		| 'HH:mm:ss.SSS'
		| 'hh:mm'
		| 'hh:mm:ss'
		| 'hh:mm:ss.SSS'
		// Named month/day formats
		| 'dddd'
		| 'ddd'
		| 'MMMM'
		| 'MMM'
		| 'MMMM YYYY'
		| 'MMM YYYY'
		// Full date with named month
		| 'DD MMMM'
		| 'DD MMM'
		| 'DD MMMM YYYY'
		| 'DD MMM YYYY'
		| 'DD MMM YYYY HH:mm'
		| 'D MMMM YYYY'
		| 'Do MMMM YYYY'
		| 'Do MMM YYYY'
		// With weekday
		| 'DD MMMM dddd'
		| 'DD MMMM YYYY dddd'
		| 'DD MMMM dddd YYYY'
		| 'DD MMMM dddd, YYYY'
		| 'dddd, DD MMMM YYYY'
		// Year first with named month
		| 'YYYY MMM DD'
		| 'YYYY MMMM DD'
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
		// Common combined templates with new tokens
		| 'YYYY-MM-DD HH:mm:ss.SSS'
		| 'YYYY-MM-DDTHH:mm:ssZ'
		| (string & {});

	/**
	 * Week start day (0 = Sunday, 1 = Monday, etc.)
	 */
	type WeekStartDay = 0 | 1 | 2 | 3 | 4 | 5 | 6;

	/**
	 * Global configuration options
	 */
	interface GlobalConfigOptions {
		/**
		 * BCP 47 language tag for locale
		 */
		locale?: string;
		/**
		 * IANA timezone identifier
		 */
		timezone?: string;
		/**
		 * Day of the week to start from (0 = Sunday)
		 */
		weekStartDay?: WeekStartDay;
	}

	/**
	 * Instance configuration options
	 */
	interface InstanceConfigOptions {
		/**
		 * BCP 47 language tag for locale
		 */
		locale?: string;
		/**
		 * IANA timezone identifier
		 */
		timezone?: string;
		/**
		 * Day of the week to start from (0 = Sunday)
		 */
		weekStartDay?: WeekStartDay;
	}

	/**
	 * Temporary configuration state
	 */
	interface TempConfig {
		locale?: string;
		timezone?: string;
		weekStartDay?: WeekStartDay;
		rtf?: Record<string, Intl.RelativeTimeFormat>;
	}

	/**
	 * Caching configuration options
	 */
	interface CachingOptions {
		/**
		 * Enable or disable caching
		 */
		status?: boolean;
		/**
		 * Default TTL in seconds for cached items
		 */
		defaultTtl?: number | null;
	}

	/**
	 * Cache status information
	 */
	interface CacheStatus {
		status: boolean;
		killerIsFinished: boolean;
		lastKiller: number;
		nextKiller: number;
		criticalError: number;
		defaultTtl: number;
		totalHits: number;
		/** lookups that found no (unexpired) entry; hit rate = totalHits / (totalHits + totalMisses) */
		totalMisses: number;
		cacheSize: number;
		maxCacheSize: number;
		total: number;
		size: string;
	}

	/**
	 * Duration result object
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
		$kk_date: { milliseconds: number };
		asMilliseconds(): number;
		asSeconds(): number;
		asMinutes(): number;
		asHours(): number;
		asDays(): number;
		asWeeks(): number;
		asMonths(): number;
		asYears(): number;
	}

	/**
	 * Duration object for add() method
	 */
	interface DurationObject {
		$kk_date: { milliseconds: number };
	}

	/**
	 * Timezone information
	 */
	interface TimezoneInfo {
		timezone: string;
		offset: number;
		isDST: boolean;
		abbreviation: string;
		standardOffset: number;
		daylightOffset: number;
	}

	/**
	 * Configure global settings
	 * @param options - Configuration options
	 */
	function config(options: GlobalConfigOptions): boolean;

	/**
	 * Creates a duration object
	 * @param time - Time value
	 * @param type - Time unit (includes 'weeks')
	 */
	function duration(time: number, type: TimeUnit | 'weeks'): DurationResult;

	/**
	 * Configure caching
	 * @param options - Caching options
	 */
	function caching(options?: CachingOptions): boolean;

	/**
	 * Get cache status
	 */
	function caching_status(): CacheStatus;

	/**
	 * Flush all cached data
	 */
	function caching_flush(): boolean;

	/**
	 * Validate a date string against a format.
	 *
	 * Accepts every predefined template plus any display-token template the formatter
	 * understands (e.g. 'DD/MM/YYYY HH:mm'); templates with no recognizable token throw.
	 *
	 * @param date_string - Date string to validate
	 * @param template - Format template
	 * @param is_strict - Adds moment-strict semantics on top of the shape check: 4-digit years
	 * 1700-2199, real calendar days incl. leap years, hours 00-23 plus exactly 24:00[:00], no :ss tail
	 * on HH:mm, month/weekday names of the token's form (any supported language) and a weekday that
	 * matches the date, two-digit DD, no leading zero on D/M/H/h/m/s, the ordinal suffix on Do, week
	 * numbers that exist in their week-year and UTC offsets within ±14:00. Defaults to false.
	 */
	function isValid(date_string: string, template: FormatType | (string & {}), is_strict?: boolean): boolean;

	/**
	 * Get timezone information
	 * @param timezone - IANA timezone identifier
	 * @param date - Date for which to get info
	 */
	function getTimezoneInfo(timezone: string, date?: Date): TimezoneInfo;

	/**
	 * Convert date between timezones
	 * @param date - Date to convert
	 * @param targetTimezone - Target timezone
	 * @param sourceTimezone - Source timezone (optional)
	 */
	function convertToTimezone(date: Date, targetTimezone: string, sourceTimezone?: string): Date;

	/**
	 * Every IANA timezone the engine supports (Intl.supportedValuesOf('timeZone'), plus 'UTC'); a list
	 * of common zones on engines without Intl.supportedValuesOf. Returns a new array on each call.
	 */
	function getAvailableTimezones(): string[];

	/**
	 * Check if date is in DST for timezone (moment's definition: the offset exceeds the one in force at
	 * the same wall-clock day and time in January or June of the same year)
	 * @param timezone - IANA timezone identifier
	 * @param date - Date to check
	 */
	function isDST(timezone: string, date?: Date): boolean;

	/**
	 * Get timezone abbreviation
	 * @param timezone - IANA timezone identifier
	 * @param date - Date for abbreviation
	 */
	function getTimezoneAbbreviation(timezone: string, date?: Date): string;

	/**
	 * Check if timezone is valid
	 * @param timezone - IANA timezone identifier
	 * @throws Error if timezone is invalid
	 */
	function checkTimezone(timezone: string): boolean;

	/**
	 * Get timezone offset in milliseconds
	 * @param timezone - IANA timezone identifier
	 * @param date - Date for which to get offset
	 */
	function getTimezoneOffset(timezone: string, date?: Date): number;

	/**
	 * Get current global timezone
	 */
	function getTimezone(): string;

	/**
	 * Set global timezone: the zone naive input strings are read in and dates are displayed in
	 * @param timezone - IANA timezone identifier
	 * @throws Error('Invalid timezone: …') for anything but a valid IANA zone name
	 */
	function setTimezone(timezone: string): void;

	/**
	 * Get user timezone
	 */
	function getUserTimezone(): string;

	/**
	 * Set the user timezone: the default source zone of convertToTimezone() (nothing else uses it)
	 * @param timezone - IANA timezone identifier
	 */
	function setUserTimezone(timezone: string): void;
}
