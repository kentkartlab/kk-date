/**
 * Every limit for the size of a table: the file, the text that has it, and the same text with another limit. It has to be there once: a limit that is
 * another one now is noticed by the tests that replace it.
 *
 * @type {Object<string, [string, string, (n: number) => string]>}
 */
const LIMITS = {
	languages: ['src/core/bounded-set.js', 'const INTL_CACHE_LIMIT = 500;', (n) => `const INTL_CACHE_LIMIT = ${n};`],
	timezones: ['src/core/bounded-set.js', 'const TIMEZONE_CACHE_LIMIT = 700;', (n) => `const TIMEZONE_CACHE_LIMIT = ${n};`],
	settings: ['src/core/instance.js', 'const MAX_SETTINGS = 1024;', (n) => `const MAX_SETTINGS = ${2 ** Math.floor(Math.log2(n))};`], // (a power of two)
	signatures: ['src/format/formatter.js', 'const MAX_SIGNATURES = 1024;', (n) => `const MAX_SIGNATURES = ${n};`],
	texts: ['src/format/result-cache.js', 'const SLOT_BITS = 13;', () => 'const SLOT_BITS = 1;'],
	templates: ['src/format/compile.js', 'compiled_templates.size > 1000', (n) => `compiled_templates.size > ${n}`],
	validators: ['src/validate/dynamic.js', 'validators.size > 1000', (n) => `validators.size > ${n}`],
	'patterns of names': ['src/validate/dynamic.js', 'const MAX_NAME_PATTERNS = 2000;', (n) => `const MAX_NAME_PATTERNS = ${n};`],
	offsets: ['src/timezone/offset.js', 'const ZONE_OFFSET_ENTRY_LIMIT = 120000;', (n) => `const ZONE_OFFSET_ENTRY_LIMIT = ${2 * n};`],
	'timezones with offsets': ['src/timezone/offset.js', 'timezone_cache.size > 10000', (n) => `timezone_cache.size > ${n}`],
	'refused texts': ['src/parse/word-order.js', 'const MAX_REFUSED = 32;', (n) => `const MAX_REFUSED = ${n};`],
	'parsed texts': ['nope-redis.js', 'const MAX_CACHE_SIZE = 10000;', (n) => `const MAX_CACHE_SIZE = ${n + 1};`],
};

/**
 * @param {string} name - of a limit
 * @param {number} n
 * @returns {[string, string, string]} the file, what is replaced in it, and by what
 */
function withLimit(name, n) {
	const [file, before, after] = LIMITS[name];
	return [file, before, after(n)];
}

module.exports = { LIMITS, withLimit };
