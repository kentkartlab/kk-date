// Intl.DateTimeFormat.formatToParts() ends the whole process in V8 (Node.js 22, 24 and 26: "unreachable code") when Burmese
// is combined with another calendar. A locale can come from outside, so zzz must not ask for the name of a timezone that
// way. In processes of their own, because nothing can catch it.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const kk_date = require('../index');

const INDEX = JSON.stringify(path.join(__dirname, '..', 'index.js'));

describe('zzz in a locale with a calendar', () => {
	test('does not end the process, and is the name without the calendar', () => {
		const code = `
			const kk_date = require(${INDEX});
			const name = (locale) => new kk_date('2024-08-23T10:00:00Z').tz('America/New_York').config({ locale }).format('zzz');
			const calendars = ['buddhist', 'islamic', 'hebrew', 'japanese', 'persian', 'roc', 'coptic', 'indian'];
			const languages = ['my', 'en', 'tr', 'th'];
			console.log(JSON.stringify(languages.map((l) => [name(l), ...calendars.map((c) => name(l + '-u-ca-' + c))])));
		`;
		const { status, stdout } = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8', timeout: 120000 }); // (a crash can hang)
		expect(status).toBe(0);
		const names = JSON.parse(stdout);
		expect(names[1]).toEqual(Array(9).fill('Eastern Daylight Time'));
		for (const [alone, ...withCalendar] of names) {
			expect(alone).toMatch(/\p{L}/u);
			expect(withCalendar).toEqual(Array(8).fill(alone));
		}
	});
});

// V8 ends the whole process when it prints the name of a timezone in Burmese with another calendar. What Intl is asked for can be looked at
// without that. (That a process goes on: timezone-name-calendar.test.js. Where the system takes long to report a crash, that test takes as long)
test('zzz asks for the name of a timezone in the Gregorian calendar, whatever the calendar of the language is', () => {
	const Original = Intl.DateTimeFormat;
	const asked = [];
	const nameIn = (locale) => new kk_date('2024-08-23T10:00:00Z').tz('America/New_York').config({ locale }).format('zzz');
	Intl.DateTimeFormat = new Proxy(Original, {
		construct(target, [locale, options]) {
			if (options?.timeZoneName === 'long') {
				asked.push([locale, new target(locale, options).resolvedOptions().calendar]);
			}
			return new target(locale, { ...options, calendar: 'gregory' });
		},
	});
	const names = {};
	try {
		for (const language of ['my', 'en', 'th']) {
			names[language] = [language, `${language}-u-ca-buddhist`, `${language}-u-ca-islamic-umalqura`].map(nameIn);
		}
	} finally {
		Intl.DateTimeFormat = Original;
	}
	expect(asked.map(([locale]) => locale)).toEqual(expect.arrayContaining(['my-u-ca-buddhist', 'en-u-ca-islamic-umalqura', 'th']));
	expect(asked.filter(([, calendar]) => calendar !== 'gregory')).toEqual([]);
	expect(names.en).toEqual(Array(3).fill('Eastern Daylight Time'));
	expect([new Set(names.my).size, new Set(names.th).size]).toEqual([1, 1]);
});
