// What stands behind the number of a day.

/**
 * The suffixes of an ordinal in the languages that have one ("1st", "3.", "1er", "3-й", "15日"), as a pattern that takes them in any case, like
 * the names: "23RD AUGUST". (Not with the i flag, which would count for the rest of a template as well. And not "Z", which is a timezone)
 */
const ORDINAL_SUFFIX_ALTS = ['st', 'nd', 'rd', 'th', '.', 'er', 'ème', 'te', 'º', 'ª', '-й', 'वां', '日', '일', 'день']
	.map((suffix) => [...suffix].map((letter) => `[${[...new Set([letter, letter.toUpperCase()])].join('')}]`).join(''))
	.concat('z')
	.join('|');

module.exports = { ORDINAL_SUFFIX_ALTS };
