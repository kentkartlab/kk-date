const path = require('node:path');
const { randomOf } = require('./mixed-questions');
const { open, sizes } = require('./tables-of-the-library');

// For limits-of-all-tables.test.js, in a process of its own

const DAY = 86400000;
const LANGUAGES = ['en', 'tr', 'de', 'fr', 'ru', 'ja', 'ko', 'pl', 'vi', 'hu', 'el', 'pt-BR', 'zh-TW', 'sr-Latn', 'lb', 'ga'];
const TEMPLATES = ['DD MMMM YYYY', 'D MMM YYYY HH:mm', 'dddd, D MMMM YYYY', 'YYYY-MM-DD HH:mm:ss', 'DD.MM.YYYY', 'HH:mm'];
const UNITS = ['years', 'quarters', 'months', 'weeks', 'days', 'hours', 'minutes', 'seconds'];

/**
 * A program that never asks for the same thing twice: every call has another date, text and template than all before it, and another language and
 * timezone as well, or always the same two. Other languages are tags for private use ("tr-x-k3a9"), and other timezones are spelt in another way each
 * time ("eUrope/IStanbul"), as an application gets them from its users.
 *
 * @param {Array<[string, string, string]>} changes - what is replaced in the library: file, text, by what
 * @param {{rounds: number, calls: number, isOnePlace: boolean}} options - calls: of every kind in a round; isOnePlace: one language and one timezone
 * @returns {{found: number[], rounds: Array<Object<string, {size: number, all: number}>>}} how often each text was found, and after every round how large
 *   the tables are
 */
function runLoad(changes, { rounds, calls, isOnePlace }) {
	const found = open(changes);
	const kk_date = require(path.join(__dirname, '..', '..', 'index.js'));
	const { timezone_cache } = require(path.join(__dirname, '..', '..', 'constants.js'));
	const { below, pick } = randomOf(20270101);
	const timezones = Intl.supportedValuesOf('timeZone').filter((name) => name.length > 12);
	let number = 0;
	const language = () => (isOnePlace ? 'tr' : `${pick(LANGUAGES)}-x-${(number++).toString(36)}`);
	const otherCase = (letter) => (below(2) === 0 ? letter.toUpperCase() : letter.toLowerCase());
	const timezone = () => (isOnePlace ? 'Europe/Istanbul' : [...pick(timezones)].map(otherCase).join(''));
	const date = () => new kk_date(new Date(Date.UTC(1900 + below(200), below(12), 1 + below(28), below(24), below(60), below(60), number++ % 1000)));
	const settings = () => ({ locale: language(), timezone: timezone(), weekStartDay: below(7) });
	const ask = (call) => {
		try {
			return call();
		} catch {
			return undefined; // (a text that is no date)
		}
	};
	const offsets = () => [...timezone_cache.values()].reduce((sum, { blocks, edges }) => sum + blocks.size + edges.size, 0);
	const results = [];
	kk_date.caching({ status: true });
	for (let round = 0; round < rounds; round++) {
		for (let i = 0; i < calls; i++) {
			const own = settings();
			const shown = date().config(own);
			const text = ask(() => shown.format(pick(TEMPLATES)));
			ask(() => shown.format(`${pick(TEMPLATES)} [${number++}] zzz z`));
			ask(() => shown.toLocaleString({ dateStyle: pick(['full', 'long', 'medium', 'short']) }));
			ask(() => new kk_date(new Date(Date.now() - below(90000) * DAY)).config(own).fromNow());
			for (const call of ['getTimezoneInfo', 'isDST', 'getTimezoneAbbreviation']) {
				ask(() => kk_date[call](own.timezone, new Date(shown.getTime())));
			}
			ask(() =>
				shown
					.add(below(100) - 50, pick(UNITS))
					.startOf(pick(UNITS))
					.diff(date(), pick(UNITS), true),
			);
			ask(() => kk_date.isValid(text, `${pick(TEMPLATES)} [${number++}]`, below(2) === 0));
			ask(() => kk_date.isValid(text, pick(TEMPLATES), true));
			ask(() => new kk_date(text, { timezone: own.timezone, strict: below(2) === 0 }));
			for (let j = 0; j < 12; j++) {
				ask(() => new kk_date(`${1 + below(28)}.${1 + below(12)}.${1900 + below(200)} ${below(24)}:${10 + below(50)}:${10 + below(50)}`));
			}
			ask(() => new kk_date(`${date().format('YYYY-MM-DD HH:mm')} (remark ${number++})`));
			ask(() => new kk_date(`word${number++} ${below(40)} 2024`));
			ask(() => date().config(settings()).format('ddd'));
			// what depends on the global language
			kk_date.config(settings());
			ask(() => new kk_date(text));
			ask(() => new kk_date(text, 'DD MMMM YYYY'));
			ask(() => new kk_date(date().format('D MMMM YYYY HH:mm')));
			ask(() => new kk_date(`Jan ${1 + below(28)} 2025 ${below(24)}:10`));
			ask(() => new kk_date('Foo 23.08.1200'));
			ask(() => new kk_date(`23 August 2024 25:${60 + (number++ % 40)}`));
			ask(() => new kk_date(`2024-08-23 10:30 (Europe/City${number++})`));
			ask(() => new kk_date(`${1 + below(28)} August 2024 word${number++}`));
			ask(() => kk_date.isValid(`${[...date().format('MMMM')].map(otherCase).join('')} UTC`, 'MMMM zzz', true));
		}
		for (let i = 0; i < 8 * calls; i++) {
			const { timezone: other } = date().config(settings()).temp_config;
			ask(() => i % 4 === 0 && kk_date.getTimezoneInfo(other, new Date(Date.UTC(1950 + below(70), 6, 15))));
		}
		// (a timezone in every week of many years, for the table of the offsets)
		const far = pick(timezones);
		for (let week = 0; week < 500; week++) {
			kk_date.getTimezoneOffset(isOnePlace ? 'Europe/Istanbul' : far, new Date(Date.UTC(1000 + 10 * round, 0, 1) + 7 * DAY * week));
		}
		results.push({ ...sizes(), 'offsets of all timezones': { size: offsets() }, 'parsed texts': { size: kk_date.caching_status().total } });
	}
	return { found, rounds: results };
}

module.exports = { runLoad };
