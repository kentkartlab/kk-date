// Intl name formatters (dddd, MMMM, ...) and the locale/options of the toLocale*() methods.

const { boundedSet } = require('../core/bounded-set');
const { effectiveTimezone } = require('../core/instance');
const { cached_dateTimeFormat, global_config, cached_dateTimeFormat_with_locale } = require('../../constants');

// Intl options per locale-aware name token. dd is a formatting-only token (never in
// format_types): the short weekday name, sliced to 2 chars by formatNameToken.
const name_token_options = {
	dddd: { weekday: 'long' },
	ddd: { weekday: 'short' },
	dd: { weekday: 'short' },
	MMMM: { month: 'long' },
	MMM: { month: 'short' },
};
const global_name_token_ids = { dddd: '1', ddd: '2', MMMM: '3', MMM: '4', dd: '5' };

/**
 * @description It formats the date with the locale and template.
 * @param {KkDate} orj_this
 * @param {string} template
 * @returns {{value: Intl.DateTimeFormat, id: string}}
 */
function dateTimeFormat(orj_this, template) {
	const options = name_token_options[template];
	if (options === undefined) {
		throw new Error('unkown template for dateTimeFormat !');
	}
	const tempLocale = orj_this.temp_config.locale;
	const timezone = orj_this.temp_config.timezone || global_config.timezone;
	if (timezone) {
		const locale = tempLocale || global_config.locale;
		const cache = cached_dateTimeFormat_with_locale[template];
		const key = `${locale}_${timezone}`;
		let entry = cache.get(key);
		if (entry === undefined) {
			entry = {
				value: new Intl.DateTimeFormat(locale, { ...options, timeZone: timezone }),
				id: `${key}_${template}`,
			};
			boundedSet(cache, key, entry);
		}
		return entry;
	}

	if (tempLocale) {
		const temp = cached_dateTimeFormat.temp[template];
		let value = temp.get(tempLocale);
		if (value === undefined) {
			value = new Intl.DateTimeFormat(tempLocale, options);
			boundedSet(temp, tempLocale, value);
		}
		return { value, id: `${tempLocale}_0` };
	}
	// The id carries the global locale so memoized names never outlive a locale change.
	return { value: cached_dateTimeFormat[template], id: `${global_config.locale}_${global_name_token_ids[template]}` };
}

/**
 * Locale for the toLocale*() methods: the instance locale, else the global locale once it was
 * configured, else undefined (the runtime default — the behavior before any configuration).
 *
 * @param {KkDate} kk
 * @returns {string|undefined}
 */
function displayLocale(kk) {
	return kk.temp_config.locale || (global_config.localeConfigured ? global_config.locale : undefined);
}

/**
 * Options for the toLocale*() methods: the caller's options, with the instance/global timezone as
 * the default timeZone (so they display in the same zone as format()).
 *
 * @param {KkDate} kk
 * @param {Intl.DateTimeFormatOptions|undefined} options
 * @returns {Intl.DateTimeFormatOptions|undefined}
 */
function displayOptions(kk, options) {
	const timeZone = effectiveTimezone(kk);
	if (!timeZone || (options && options.timeZone !== undefined)) {
		return options;
	}
	return options ? { ...options, timeZone } : { timeZone };
}

/**
 * Builds (bounded, memoized) the per-locale name formatters an instance .config({ locale }) uses.
 *
 * @param {string} locale
 */
function ensureInstanceLocaleFormatters(locale) {
	const temp = cached_dateTimeFormat.temp;
	if (temp.dddd.has(locale) && temp.MMM.has(locale)) {
		return;
	}
	const formatters = {
		dddd: new Intl.DateTimeFormat(locale, { weekday: 'long' }),
		ddd: new Intl.DateTimeFormat(locale, { weekday: 'short' }),
		dd: new Intl.DateTimeFormat(locale, { weekday: 'short' }),
		MMMM: new Intl.DateTimeFormat(locale, { month: 'long' }),
		MMM: new Intl.DateTimeFormat(locale, { month: 'short' }),
	};
	for (const token in formatters) {
		boundedSet(temp[token], locale, formatters[token]);
	}
}

module.exports = { dateTimeFormat, displayLocale, displayOptions, ensureInstanceLocaleFormatters };
