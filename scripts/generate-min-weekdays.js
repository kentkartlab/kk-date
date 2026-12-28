/**
 * Generates src/locale/min-weekdays.js: what `dd` prints in the languages in which the first two letters of the
 * short weekday name will not do. Intl has no option for the names of two letters ("short" of CLDR, EEEEEE), so
 * they are taken from the data of CLDR:
 *
 *   npm pack cldr-dates-full@48.0.0 && tar -xzf cldr-dates-full-48.0.0.tgz   (in a folder of its own)
 *   node scripts/generate-min-weekdays.js <that folder>/package
 *
 * A language is only in the table when it has to be:
 * - Two days are cut to the same letters, a letter is cut apart, or the letters are what CLDR has for another day.
 *   (When the names of CLDR are the short names themselves, printed-names.js finds them without the table.)
 * - The letters are neither the beginning of the name in CLDR, nor what moment prints, nor the whole short name:
 *   nobody would write them.
 * All others keep the first two letters.
 */
const fs = require('node:fs');
const path = require('node:path');
const moment = require('moment-timezone');
const { firstLetters } = require('../src/locale/printed-names');

const folder = process.argv[2];
if (folder === undefined || !fs.existsSync(path.join(folder, 'main'))) {
	throw new Error('usage: node scripts/generate-min-weekdays.js <folder of the npm package cldr-dates-full>');
}
const { version } = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8'));
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

// without what does not matter in a comparison: capitals, accents of Latin letters, the point of an abbreviation
const plain = (name) =>
	name
		.toLowerCase()
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/\.$/, '');
const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
// ("ब्" of "ब्रे" ends inside a letter, though no mark follows)
const isCutApart = (name) => name.length > 2 && ![...segmenter.segment(name)].some(({ index }) => index === 2);
const startsLike = (a, b) => plain(a).startsWith(plain(b)) || plain(b).startsWith(plain(a));

/**
 * @param {string} locale
 * @returns {string[]|null} what moment prints for dd, null when it does not have the language
 */
function ofMoment(locale) {
	const name = [locale, locale.split('-')[0]]
		.map((tag) => tag.toLowerCase())
		.find((tag) => fs.existsSync(require.resolve('moment').replace(/moment\.js$/, `locale/${tag}.js`)));
	return name === undefined
		? null
		: DAYS.map((_, day) =>
				moment
					.utc(Date.UTC(2024, 0, 7 + day))
					.locale(name)
					.format('dd'),
			);
}

/**
 * @param {string} locale
 * @returns {{printed: string[], wanted: string[]}} dd without the table, and as it should be
 */
function weekdaysOf(locale) {
	const calendar = JSON.parse(fs.readFileSync(path.join(folder, 'main', locale, 'ca-gregorian.json'), 'utf8')).main[locale].dates.calendars.gregorian;
	const names = (context, width) => DAYS.map((day) => calendar.days[context][width][day]);
	const short = names('stand-alone', 'abbreviated');
	const min = names('format', 'short');
	const printed = firstLetters(short);
	const cut = short.map((name) => name.slice(0, 2));
	const isOfOtherDay = cut.some((name, day) => min.some((other, i) => i !== day && plain(other) === plain(name) && plain(min[day]) !== plain(name)));
	const others = ofMoment(locale);
	const isKnown = (name, day) => name === short[day] || startsLike(name, min[day]) || (others !== null && plain(others[day]) === plain(name));
	const isUnknown = !cut.every(isKnown);
	return { printed, wanted: printed.join() !== cut.join() || short.some(isCutApart) || isOfOtherDay || isUnknown ? min : cut };
}

const table = new Map();
// what the table and printed-names.js give for a locale: its own entry, else that of the tag without its last part
function found(locale) {
	for (let tag = locale; tag !== ''; tag = tag.slice(0, Math.max(tag.lastIndexOf('-'), 0))) {
		if (table.has(tag)) {
			return table.get(tag);
		}
	}
	return undefined;
}

const hasNames = (locale) => new Intl.DateTimeFormat(locale).resolvedOptions().locale === locale;
const locales = Intl.DateTimeFormat.supportedLocalesOf(fs.readdirSync(path.join(folder, 'main'))).filter(hasNames);
for (const locale of locales.sort((a, b) => a.split('-').length - b.split('-').length || (a < b ? -1 : 1))) {
	const { printed, wanted } = weekdaysOf(locale);
	const known = found(locale);
	if ((known ?? printed).join() !== wanted.join()) {
		// (one entry for Portuguese instead of eleven for its variants)
		const [language] = locale.split('-');
		table.set(weekdaysOf(language).wanted.join() === wanted.join() ? language : locale, wanted);
		console.log(`${locale}: ${printed.join(' ')} -> ${wanted.join(' ')}`);
	}
}
// "kk-CN" is written in Arabic letters like "kk-Arab", which its tag does not say
const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
for (const [tag, names] of [...table]) {
	const [language, script] = tag.split('-');
	if (script?.length === 4) {
		for (const region of LETTERS.flatMap((a) => LETTERS.map((b) => a + b))) {
			const locale = `${language}-${region}`;
			if (hasNames(locale) && new Intl.Locale(locale).maximize().script === script) {
				table.set(locale, names);
			}
		}
	}
}

const lines = [...table]
	.sort(([a], [b]) => (a < b ? -1 : 1))
	.map(([tag, names]) => {
		if (names.some((name) => name.includes(' '))) {
			throw new Error(`a name with a space in ${tag}`);
		}
		return `\t${/^\w+$/.test(tag) ? tag : `'${tag}'`}: '${names.join(' ')}',`;
	});
const file = path.join(__dirname, '..', 'src', 'locale', 'min-weekdays.js');
fs.writeFileSync(
	file,
	`// The weekday names of dd, Sunday first, in the languages in which the first two letters of the short names will not do.
// Generated by scripts/generate-min-weekdays.js from CLDR ${version}: do not edit.
// (© Unicode, Inc., Unicode License v3, see THIRD-PARTY-LICENSES.txt)
const min_weekdays = {
${lines.join('\n')}
};

module.exports = { min_weekdays };
`,
);
console.log(`${table.size} entries, ${fs.statSync(file).size} bytes`);
