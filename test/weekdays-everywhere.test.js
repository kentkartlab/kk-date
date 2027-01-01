const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { common_languages, other_languages } = require('../constants');

// A weekday says nothing a date does not say already. So wherever it stands, the right one changes nothing, and a strict parse refuses a wrong
// one. The names are those of Intl, and which day a date is comes from the calendar: 18 August 2024 was a Sunday.
const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const DAYS = [18, 19, 20, 21, 22, 23, 24];
const pad = (value) => String(value).padStart(2, '0');

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en', strict: false });
});
afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', strict: false });
	kk_date.caching({ status: false });
});

const COMMON = Intl.DateTimeFormat.supportedLocalesOf(common_languages);
const RARE = Intl.DateTimeFormat.supportedLocalesOf(other_languages);
// (their names are not those of the language)
const VARIANTS = Intl.DateTimeFormat.supportedLocalesOf(['de-AT', 'es-MX', 'zh-TW', 'sr-Latn', 'az-Cyrl', 'uz-Cyrl', 'pa-Arab']);
const namesOf = (language, weekday) => {
	const format = new Intl.DateTimeFormat(language, { weekday, timeZone: 'UTC', calendar: 'gregory' });
	return DAYS.map((day) => format.format(Date.UTC(2024, 7, day)));
};

const read = (text, strict) => {
	try {
		return new kk_date(text, { strict }).format('YYYY-MM-DD HH:mm');
	} catch (error) {
		return error.message;
	}
};

const NOTATIONS = {
	'YYYY-MM-DD': (day) => `2024-08-${pad(day)}`,
	'D.M.YYYY': (day) => `${day}.8.2024`,
	'YYYY/MM/DD': (day) => `2024/08/${pad(day)}`,
	'M/D/YYYY': (day) => `8/${day}/2024`,
	'D MMMM YYYY': (day) => `${day} August 2024`,
};
const PLACES = {
	'W D': (name, date) => `${name} ${date}`,
	'W, D': (name, date) => `${name}, ${date}`,
	'W D time': (name, date) => `${name} ${date} 10:30`,
	'(W) D': (name, date) => `(${name}) ${date}`,
	'D (W)': (name, date) => `${date} (${name})`,
	'D(W)': (name, date) => `${date}(${name})`,
	'D time (W)': (name, date) => `${date} 10:30 (${name})`,
	'D (W) time': (name, date) => `${date} (${name}) 10:30`,
	'Date: W D': (name, date) => `Date: ${name} ${date}`,
	'日付: W, D': (name, date) => `日付: ${name}, ${date}`,
};

// "so" is Sunday in German and Saturday in Czech: a name that is the right day somewhere is no contradiction. This is what the names of Intl say,
// without their capital letters and the period of an abbreviation
const plain = (name) => name.toLowerCase().normalize('NFC').replace(/\.$/, '');
function daysOfNames(languages) {
	const days = new Map();
	for (const language of languages) {
		for (const width of ['long', 'short']) {
			namesOf(language, width).forEach((name, day) => {
				days.set(plain(name), (days.get(plain(name)) ?? new Set()).add(day));
			});
		}
	}
	return days;
}
const DAYS_IN_ALL = daysOfNames([...COMMON, ...RARE, ...VARIANTS]);
const DAYS_IN_COMMON = daysOfNames(COMMON);

/**
 * Reads the names of a language with every day of the week, in all places, each in another notation.
 *
 * @param {string[]} names - from Sunday on
 * @param {number} offset - which notations
 * @param {(name: string, place: string) => boolean} isKnown - whether a strict parse has to know the name there
 * @returns {{wrong: string[], count: number}} what is not as it should be, and the number of texts
 */
function readWeek(names, offset, isKnown) {
	const result = { wrong: [], count: 0 };
	const notations = Object.values(NOTATIONS);
	Object.entries(PLACES).forEach(([place, textOf], index) => {
		const time = place.includes('time') ? '10:30' : '00:00';
		DAYS.forEach((day, weekday) => {
			if ((index + offset + weekday) % 2 !== 0) {
				return; // (every second one: the others in the next place)
			}
			const date = notations[(index + offset + weekday) % notations.length](day);
			const expected = `2024-08-${day} ${time}`;
			const right = textOf(names[weekday], date);
			const other = names[(weekday + 1 + ((offset + index) % 6)) % 7];
			const mistaken = textOf(other, date);
			const outcomes = [read(right, false), isKnown(names[weekday], place) ? read(right, true) : expected, read(mistaken, false)];
			if (outcomes.some((outcome) => outcome !== expected)) {
				result.wrong.push(`${right}: ${outcomes}`);
			}
			if (isKnown(other, place) && !DAYS_IN_ALL.get(plain(other)).has(weekday) && read(mistaken, true) !== 'Invalid Date') {
				result.wrong.push(`${mistaken} is no contradiction`);
			}
			result.count++;
		});
	});
	return result;
}

// ("Aneg 2" in Meta: a number in front of a date is one of the date)
const hasNumber = (names) => names.some((name) => /\d/.test(name));

describe('the whole name of a weekday, in every language and in every place', () => {
	test('in the global language', () => {
		const wrong = [];
		let count = 0;
		[...COMMON, ...RARE, ...VARIANTS].forEach((language, index) => {
			const names = namesOf(language, 'long');
			if (!hasNumber(names)) {
				kk_date.config({ locale: language });
				const week = readWeek(names, index, () => true);
				wrong.push(...week.wrong.map((text) => `${language}: ${text}`));
				count += week.count;
			}
		});
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(7500);
	});

	test('in any other language', () => {
		const wrong = [];
		let count = 0;
		// A name keeps the meaning it has in the common languages ("Ahad" is Sunday in Malay, and Wednesday in Kabyle). In plain letters, one with up
		// to three is only looked for in these, and in parentheses one with up to five: "(Anna)" and "(China)" are remarks. And Dominica is an island
		const isKnownOf = (language) => (name, place) =>
			COMMON.includes(language) ||
			!(DAYS_IN_COMMON.has(plain(name)) || (place.includes('(') ? /^[a-z]{1,5}$/i : /^[a-z]{1,3}$/i).test(name) || name === 'dominica');
		[...COMMON, ...RARE].forEach((language, index) => {
			const names = namesOf(language, 'long');
			if (!hasNumber(names)) {
				const week = readWeek(names, index + 1, isKnownOf(language));
				wrong.push(...week.wrong.map((text) => `${language}: ${text}`));
				count += week.count;
			}
		});
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(7500);
	});
});

// (kk-date prints the name of dd, which Intl does not have: only the names that tell the days apart are of interest here)
const minNamesOf = (language) => DAYS.map((day) => new kk_date(`2024-08-${day}`).config({ locale: language }).format('dd'));

describe('the short names of the weekdays, in their own language', () => {
	// What is another day in a second language is no contradiction, nor is the name of the month: "Kan." is August in Kinyarwanda, and Wednesday. (Up
	// to 5.2.0, dd was the first two letters, which are still read)
	const daysInAll = new Map(DAYS_IN_ALL);
	for (const language of [...COMMON, ...RARE, ...VARIANTS]) {
		minNamesOf(language).forEach((name, day) => {
			for (const spelling of [plain(name), plain(namesOf(language, 'short')[day].slice(0, 2))]) {
				daysInAll.set(spelling, new Set([...(daysInAll.get(spelling) ?? []), day]));
			}
		});
	}
	for (const language of [...COMMON, ...RARE]) {
		const august = new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC', calendar: 'gregory' });
		const { value } = august.formatToParts(Date.UTC(2024, 7, 18)).find(({ type }) => type === 'month');
		daysInAll.set(plain(value), new Set([0, 1, 2, 3, 4, 5, 6]));
	}
	// (the short name of Thursday for Moment.js and Day.js, see weekdays-of-other-libraries.test.js)
	daysInAll.get(plain('ကြာ')).add(4);

	test.each(['ddd', 'dd'])('all seven days are read, and a wrong one is refused in strict (%s)', (token) => {
		const wrong = [];
		const unread = new Set();
		let count = 0;
		[...COMMON, ...RARE, ...VARIANTS].forEach((language, index) => {
			const names = token === 'ddd' ? namesOf(language, 'short') : minNamesOf(language);
			if (hasNumber(namesOf(language, 'long'))) {
				return;
			}
			kk_date.config({ locale: language });
			// (a name with a number, "T2" in Vietnamese, is known in front of the date, but not behind another word)
			const places = ['W D', 'W, D', 'W D time', 'D (W)', 'D time (W)', 'Date: W D'].filter((place) => place !== 'Date: W D' || !hasNumber(names));
			places.forEach((place, placeIndex) => {
				const textOf = PLACES[place];
				const time = place.includes('time') ? '10:30' : '00:00';
				let notation = Object.values(NOTATIONS)[(index + placeIndex) % (place.startsWith('Date') ? 4 : 5)];
				if (hasNumber(names) && notation === NOTATIONS['M/D/YYYY']) {
					notation = NOTATIONS['D.M.YYYY']; // (Vietnamese has the day first: "Thứ 3, 06/08/2024" stays invalid, as it would be 8 June)
				}
				const outcomes = DAYS.map((day, weekday) => {
					const expected = `2024-08-${day} ${time}`;
					const other = names[(weekday + 1 + ((index + placeIndex) % 6)) % 7];
					const mistaken = textOf(other, notation(day));
					// (with one or two letters, dd counts behind another word only in front of a comma)
					const isKnown = token === 'ddd' || place !== 'Date: W D';
					if (isKnown && !daysInAll.get(plain(other)).has(weekday) && read(mistaken, true) !== 'Invalid Date') {
						wrong.push(`${language}: ${mistaken} is no contradiction`);
					}
					count++;
					const right = textOf(names[weekday], notation(day));
					const [loose, strict] = [read(right, false), read(right, true)];
					return loose === strict && (loose === expected || loose === 'Invalid Date') ? loose === expected : `${right}: ${loose}, ${strict}`;
				});
				if (outcomes.some((outcome) => outcome !== true)) {
					unread.add(`${language}: ${outcomes}`);
				}
			});
		});
		expect(wrong).toEqual([]);
		expect([...unread]).toEqual([]);
		expect(count).toBeGreaterThan(8000);
	});
});

// "mar" is Tuesday in the languages that come from Latin, and March in English: with the name of a month behind it, a text has two of them
describe('a label, a weekday and a date with a name', () => {
	const LANGUAGES = ['fr', 'es', 'it', 'ro', 'ca', 'gl', 'pt', 'en', 'de', 'tr'];
	const LABELS = ['Date: ', 'Reçu le ', 'Meeting ', 'Data : ', 'le '];
	const monthOf = (language) => new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric', timeZone: 'UTC' });

	test('every day of the week is read alike', () => {
		const wrong = [];
		let count = 0;
		for (const language of LANGUAGES) {
			const format = new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC' });
			// (November begins with "nov" in all of these but Turkish, where it takes the English name)
			const own = monthOf(language)
				.formatToParts(Date.UTC(2024, 10, 5))
				.find(({ type }) => type === 'month').value;
			for (const month of new Set([/^nov/i.test(own) ? own : 'Nov', 'November'])) {
				for (let day = 4; day <= 10; day++) {
					const printed = format.format(Date.UTC(2024, 10, day));
					for (const name of new Set([printed, plain(printed)])) {
						for (const label of LABELS) {
							for (const [text, time] of [
								[`${label}${name} ${day} ${month} 2024`, '00:00'],
								[`${label}${name}, ${day} ${month} 2024 10:30`, '10:30'],
								[`${label}${name}, ${month} ${day}, 2024`, '00:00'],
							]) {
								for (const locale of [language, 'en']) {
									kk_date.config({ locale });
									const expected = `2024-11-${pad(day)} ${time}`;
									const [loose, strict] = [read(text, false), read(text, true)];
									count++;
									if (loose !== expected || strict !== expected) {
										wrong.push(`${text} (${locale}): ${loose}, ${strict}`);
									}
								}
							}
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(5000);
	});

	// ("Sen" is Monday in Indonesian and September in Azeri: with "Mar" behind it, it was taken for the month)
	test('with every English month and the weekdays of all common languages', () => {
		const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
		const wrong = [];
		let count = 0;
		for (const language of COMMON) {
			for (const weekday of ['short', 'long']) {
				const format = new Intl.DateTimeFormat(language, { weekday, timeZone: 'UTC', calendar: 'gregory' });
				for (let month = 0; month < 12; month++) {
					for (let day = 4; day < 11; day++) {
						const name = format.format(Date.UTC(2024, month, day));
						// (a name with a number is none of the date; and "Mawrth" is March in Welsh as well)
						if (/\d/.test(name) || (language === 'cy' && name === 'Dydd Mawrth' && month === 2)) {
							continue;
						}
						for (const text of [`Date: ${name} ${day} ${MONTHS[month]} 2024`, `Date: ${name}, ${day} ${MONTHS[month]} 2024`]) {
							count++;
							if (read(text, false) !== `2024-${pad(month + 1)}-${pad(day)} 00:00`) {
								wrong.push(`${language}: ${text}: ${read(text, false)}`);
							}
						}
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(25000);
	});

	test('a month there makes it two months, and those are no date', () => {
		for (const text of [
			'Date: mar. 6 nov. 2024', // a Wednesday
			'Meeting Mar - 5 Nov 2024',
			'Meeting Mar-5 Nov 2024',
			'Meeting Mar/5 Nov 2024',
			'Jan - Mar 5 Nov 2024',
			'Jan Mar 5 Nov 2024',
			'Jan, Mar 5 Nov 2024',
			'Meeting Jan 5 Nov 2024',
			'ene 2 mar 2024', // (2 January in Spanish, a Tuesday)
			'Date: Set 5 mar 2024', // (September in Italian and Portuguese)
			'Date: mar. 5 nov.', // (behind other words, a date has its year)
		]) {
			expect([text, read(text, false), read(text, true)]).toEqual([text, 'Invalid Date', 'Invalid Date']);
		}
	});
});
