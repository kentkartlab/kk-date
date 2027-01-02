const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { common_languages, other_languages } = require('../constants');

// Some words are the name of a weekday in one language and something else in another: a timezone ("ut" is Tuesday in Slovak), a part of the day ("Du."
// is Thursday in Swiss German, and "du." the afternoon in Hungarian, "Sa" Saturday in German and "SA" the morning in Vietnamese), or a month
// ("mar"). The global language decides, or the text is invalid: never is it another time without a word.
//
// In UTC nobody can see that a word was taken for Universal Time, and at 10:30 nobody that it was taken for AM.
const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const DAYS = [18, 19, 20, 21, 22, 23, 24]; // (of August 2024, from a Sunday on)
const TIMES = ['00:30', '2:30', '10:30', '12:30', '14:30'];

beforeEach(() => {
	kk_date.config({ timezone: 'Asia/Tokyo', locale: 'en', strict: false });
});
afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', strict: false });
	kk_date.caching({ status: false });
});

// (every second of the rare ones, and all whose words are known to be something else)
const OTHERS = ['es-MX', 'zh-TW', 'sr-Latn', 'uz-Cyrl', 'gsw', 'ksh', 'guz', 'ln', 'naq', 'rm', 'se-FI', 'nds', 'kab'];
const LANGUAGES = Intl.DateTimeFormat.supportedLocalesOf([
	...new Set([...common_languages, ...OTHERS, ...other_languages.filter((_, i) => i % 2 === 0)]),
]);
const read = (text, options) => {
	try {
		return new kk_date(text, options).format('YYYY-MM-DD HH:mm');
	} catch (error) {
		return error.message;
	}
};
const results = (texts) => texts.map(([text]) => [text, read(text), read(text, { strict: true })]);
const expected = (texts) => texts.map(([text, loose, strict = loose]) => [text, loose, strict]);

const PLACES = [
	(name, date, time) => `${name} ${date} ${time}`,
	(name, date, time) => `${name}, ${date} ${time}`,
	(name, date, time) => `${name} ${time} ${date}`,
	(name, date, time) => `${date} ${name} ${time}`,
	(name, date, time) => `${date} ${time} ${name}`,
	(name, date, time) => `${date}, ${time} ${name}`,
	(name, date, time) => `${time} ${name} ${date}`,
	(name, date, time) => `${date} (${name}) ${time}`,
	(name, date, time) => `${date} ${time} (${name})`,
];
const NOTATIONS = [(day) => `${day}.08.2024`, (day) => `2024-08-${day}`, (day) => `${day} August 2024`];

describe('a weekday next to a date and a time never changes the time', () => {
	test.each([
		['in its own language', true],
		['in English', false],
	])('the names of all languages %s', (_, isOwn) => {
		const wrong = [];
		let [count, right] = [0, 0];
		LANGUAGES.forEach((language, index) => {
			kk_date.config({ locale: isOwn ? language : 'en' });
			for (const width of ['long', 'short']) {
				const format = new Intl.DateTimeFormat(language, { weekday: width, timeZone: 'UTC', calendar: 'gregory' });
				DAYS.forEach((day, weekday) => {
					const name = format.format(Date.UTC(2024, 7, day));
					// (for English, these three are a timezone: Tuesday in Slovak, Wednesday in Lingala, Saturday in Gusii)
					if (!isOwn && ['ut', 'mst', 'Est'].includes(name)) {
						return;
					}
					PLACES.forEach((textOf, place) => {
						if ((index + weekday + place) % 3 !== 0) {
							return; // (every third one: the others with another day or in another language)
						}
						const time = TIMES[(index + weekday + place) % TIMES.length];
						const text = textOf(name, NOTATIONS[(index + place) % NOTATIONS.length](day), time);
						const result = read(text);
						count++;
						right += result === `2024-08-${day} ${time.padStart(5, '0')}` ? 1 : 0;
						if (result !== 'Invalid Date' && result !== `2024-08-${day} ${time.padStart(5, '0')}`) {
							wrong.push(`${language}: ${text}: ${result}`);
						}
					});
				});
			}
		});
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(7000);
		expect(right).toBeGreaterThan(count / 3);
	});
});

describe('a weekday that is a timezone elsewhere', () => {
	const LOCALES = ['sk', 'hr', 'bs', 'sr-Latn'];

	// 20 August 2024 was a Tuesday. In Tokyo, 10:30 in Universal Time is 19:30, and in New York midnight there is the day before
	test.each(['Asia/Tokyo', 'America/New_York'])('"ut" is never Universal Time in Slovak, Croatian, Bosnian and Serbian (%s)', (timezone) => {
		const texts = [
			'20.08.2024 10:30 ut',
			'20.08.2024 ut 10:30',
			'20.08.2024 ut',
			'20. 8. 2024 ut',
			'2024-08-20 10:30 ut',
			'2024.08.20 ut',
			'10:30 ut 20.08.2024',
			'20.08.2024 10:30 Ut.',
			'20.08.2024 10:30 (ut)',
			'20 August 2024 10:30 ut',
			'20 August 2024 ut (poznámka)',
			'ut 20.08.2024 10:30',
			'ut, 20. 8. 2024',
			'UT 20.08.2024 10:30',
		];
		const wrong = [];
		for (const locale of LOCALES) {
			kk_date.config({ locale, timezone });
			for (const text of texts) {
				const outcomes = [read(text), read(text, { strict: true })];
				const right = `2024-08-20 ${text.includes(':') ? '10:30' : '00:00'}`;
				if (outcomes.some((outcome) => outcome !== right && outcome !== 'Invalid Date')) {
					wrong.push(`${locale} ${text}: ${outcomes}`);
				}
			}
		}
		expect(wrong).toEqual([]);
	});

	test('where the other days of the week are read, Tuesday is, too, and a strict parse compares it', () => {
		const months = { sk: 'augusta', hr: 'kolovoza', bs: 'august', 'sr-Latn': 'avgust' };
		for (const [locale, month] of Object.entries(months)) {
			kk_date.config({ locale, timezone: 'America/New_York' });
			const texts = [
				['ut 20.08.2024 10:30', '2024-08-20 10:30'],
				['ut, 20.08.2024', '2024-08-20 00:00'],
				['ut 21.08.2024 10:30', '2024-08-21 10:30', 'Invalid Date'],
				['UT 21.08.2024 10:30', '2024-08-21 10:30', 'Invalid Date'],
				['20.08.2024 10:30 (ut)', '2024-08-20 10:30'],
				['21.08.2024 10:30 (ut)', '2024-08-21 10:30', 'Invalid Date'],
				[`20 ${month} 2024 ut`, '2024-08-20 00:00'],
				[`20 ${month} 2024 ut.`, '2024-08-20 00:00'],
				[`21 ${month} 2024 ut`, '2024-08-21 00:00', 'Invalid Date'],
				[`ut, 20 ${month} 2024 10:30`, '2024-08-20 10:30'],
				[`ut, 21 ${month} 2024 10:30`, '2024-08-21 10:30', 'Invalid Date'],
			];
			expect([locale, ...results(texts)]).toEqual([locale, ...expected(texts)]);
		}
	});

	test('in capitals it stays a timezone when there is a time, and in other languages it always was one', () => {
		for (const locale of [...LOCALES, 'en', 'tr', 'cs']) {
			kk_date.config({ locale });
			const texts = [
				['Tue, 20 Aug 2024 10:30:00 UT', '2024-08-20 19:30'],
				['Wed, 21 Aug 2024 10:30:00 UT', '2024-08-21 19:30'],
				['Wed, 21 Aug 2024 10:30:00 UTC', '2024-08-21 19:30'],
				['21 August 2024 10:30 UT', '2024-08-21 19:30'],
				['2024-08-21 10:30 UT', '2024-08-21 19:30'],
				['2024-08-21 10:30 (UT)', '2024-08-21 19:30'],
				['2024-08-21 10:30 utc', '2024-08-21 19:30'],
				// behind the date, when the time is in front of it
				['10:30 20 August 2024 UT', '2024-08-20 19:30'],
				['10:30 21.08.2024 UT', '2024-08-21 19:30'],
				['10:30 AM, 21 August 2024 (UT)', '2024-08-21 19:30'],
				['10:30 AM Wednesday, August 21, 2024 UT', '2024-08-21 19:30'],
				['10:30 20 August 2024 UT', '2024-08-20 19:30'],
				['20 August 2024 UT 10:30', '2024-08-20 19:30'],
				['21.08.2024 UT, 10:30', '2024-08-21 19:30'],
				['21 August 2024 (UT) 10:30 AM', '2024-08-21 19:30'],
				['10:30, UT 20.08.2024', '2024-08-20 19:30'],
			];
			expect([locale, ...results(texts)]).toEqual([locale, ...expected(texts)]);
		}
		kk_date.config({ locale: 'en' });
		expect(read('20.08.2024 10:30 ut')).toBe('2024-08-20 19:30');
	});

	// "T" is Tuesday in Estonian, and between a date and a time the sign of ISO 8601
	test('"T" in Estonian, "Est" in Gusii and "mst" in Lingala', () => {
		for (const [locale, ...texts] of [
			[
				'et',
				['T 20.08.2024', '2024-08-20 00:00'],
				['T, 23.08.2024', '2024-08-23 00:00', 'Invalid Date'],
				['T 23.08.2024 10:30', '2024-08-23 10:30', 'Invalid Date'],
				['2024-08-23T10:30', '2024-08-23 10:30'],
				['2024-08-23T10:30:00Z', '2024-08-23 19:30'],
				['23. august 2024 T', '2024-08-23 00:00', 'Invalid Date'],
			],
			[
				'guz',
				['Est 24.08.2024', '2024-08-24 00:00'],
				['Est 23.08.2024', '2024-08-23 00:00', 'Invalid Date'],
				['24.08.2024 10:30 (Est)', '2024-08-24 10:30'],
				['24 August 2024 10:30 EST', '2024-08-25 00:30'],
				['10:30 AM Saturday, August 24, 2024 (EST)', '2024-08-25 00:30'],
			],
			[
				'ln',
				['mst 21.08.2024', '2024-08-21 00:00'],
				['mst 22.08.2024', '2024-08-22 00:00', 'Invalid Date'],
				['21.08.2024 10:30 (mst)', '2024-08-21 10:30'],
				['21 August 2024 10:30 MST', '2024-08-22 02:30'],
				// (and behind the part of the day of the language. 21 August 2024 was a Wednesday)
				['21.08.2024 10:30 ntɔ́ngɔ́ MST', '2024-08-22 02:30'],
				['2024-08-22 10:30 ntɔ́ngɔ́ (MST)', '2024-08-23 02:30'],
				['22 August 2024 2:30 mpókwa MST', '2024-08-23 06:30'],
				['2:30 mpókwa, 21 August 2024 MST', '2024-08-22 06:30'],
			],
		]) {
			kk_date.config({ locale });
			expect([locale, ...results(texts)]).toEqual([locale, ...expected(texts)]);
		}
		// a remark that is the timezone the text is read in anyway. (23 August 2024 was a Friday, and no day of this name)
		for (const [locale, zone, timezone] of [
			['guz', 'EST', 'America/Panama'],
			['ln', 'MST', 'America/Phoenix'],
			['sk', 'UT', 'UTC'],
		]) {
			kk_date.config({ locale, timezone });
			const texts = ['2024-08-23 10:30', '2024/08/23, 10:30', '23 August 2024, 10:30'].map((text) => [`${text} (${zone})`, '2024-08-23 10:30']);
			expect([locale, ...results(texts)]).toEqual([locale, ...expected(texts)]);
		}
	});

	test('the cache does not keep the meaning for another language', () => {
		kk_date.caching({ status: true });
		const text = '20 August 2024 10:30 ut';
		const outcomes = ['en', 'sk', 'en', 'sk', 'tr'].map((locale) => {
			kk_date.config({ locale });
			return read(text);
		});
		expect(outcomes.filter((_, i) => i % 2 === 0)).toEqual(['2024-08-20 19:30', '2024-08-20 19:30', '2024-08-20 19:30']);
		expect(outcomes[1]).toBe(outcomes[3]);
		expect(outcomes[1]).not.toBe('2024-08-20 19:30');
	});
});

describe('a weekday that is a part of the day elsewhere', () => {
	// 22 August 2024 was a Thursday ("Dunnschtig")
	test('"Du." is Thursday in Swiss German and Colognian', () => {
		for (const locale of ['gsw', 'ksh']) {
			kk_date.config({ locale });
			const texts = [
				['Mi. 10:30 21.08.2024', '2024-08-21 10:30'],
				['Du. 10:30 22.08.2024', '2024-08-22 10:30'],
				['Du. 10:30 2024-08-22', '2024-08-22 10:30'],
				['du. 10:30 22 August 2024', '2024-08-22 10:30'],
				['Du. 22.08.2024 10:30', '2024-08-22 10:30'],
				['2024-08-22 10:30 (Du.)', '2024-08-22 10:30'],
				['Du. 10:30 23.08.2024', '2024-08-23 10:30', 'Invalid Date'],
			];
			expect([locale, ...results(texts)]).toEqual([locale, ...expected(texts)]);
			expect([null, '2024-08-22 10:30', 'Invalid Date']).toContain(read('22.08.2024 Du. 10:30'));
		}
	});

	test('and the afternoon in Hungarian, which writes it small', () => {
		kk_date.config({ locale: 'hu' });
		const texts = ['du. 10:30 22.08.2024', 'Du. 10:30 22.08.2024', '22.08.2024 du. 10:30', '2024. 08. 22. du. 10:30', 'du. 10:30 2024-08-22'];
		expect(results(texts.map((text) => [text]))).toEqual(expected(texts.map((text) => [text, '2024-08-22 22:30'])));
		expect(read('de. 10:30 22.08.2024')).toBe('2024-08-22 10:30');
		// in other languages it is the one it is written like
		for (const locale of ['en', 'de', 'ro', 'tr']) {
			kk_date.config({ locale });
			const both = [
				['Du. 10:30 22.08.2024', '2024-08-22 10:30'],
				['du. 10:30 22.08.2024', '2024-08-22 22:30'],
				['2024. 08. 22. du. 10:30', '2024-08-22 22:30'],
			];
			// (in Romanian, "Du" is Sunday for format('dd'))
			expect([locale, ...results(both.slice(locale === 'ro' ? 1 : 0))]).toEqual([locale, ...expected(both.slice(locale === 'ro' ? 1 : 0))]);
			expect(read('Du. 10:30 22.08.2024')).toBe('2024-08-22 10:30');
		}
	});

	// Nothing but the global language can tell whether "Du." or "du." are the one or the other: there is no second word like these two
	test('no other weekday is a part of the day in a language that is not the global one', () => {
		const periods = new Set();
		for (const language of Intl.DateTimeFormat.supportedLocalesOf(common_languages)) {
			const format = new Intl.DateTimeFormat(language, { hour: 'numeric', hour12: true, timeZone: 'UTC' });
			for (const hour of [2, 14]) {
				const name = format
					.formatToParts(Date.UTC(2024, 7, 18, hour))
					.find(({ type }) => type === 'dayPeriod')
					?.value.toLowerCase();
				// (words in plain letters are none in other languages, except AM and PM)
				if (name !== undefined && (/[^ -~]/.test(name) || name.includes('.'))) {
					periods.add(name);
				}
			}
		}
		const found = new Set();
		for (const language of LANGUAGES) {
			const format = new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC', calendar: 'gregory' });
			for (const day of DAYS) {
				const name = format.format(Date.UTC(2024, 7, day)).toLowerCase();
				if (periods.has(name)) {
					found.add(name);
				}
			}
		}
		expect(periods.size).toBeGreaterThan(40);
		expect([...found]).toEqual(['du.']);
	});
});

// A date in numbers has its month: "mar" next to it can only be Tuesday, like "lun" is Monday
describe('a weekday that is a month as well, next to a date in numbers', () => {
	const NAMES = { fr: 'mar.', es: 'mar', it: 'mar', ro: 'mar.', gl: 'mar.', sq: 'mar' };

	test('is read in every notation in which the other days are', () => {
		const notations = [
			(name, day) => `${name} 2024-08-${day}`,
			(name, day) => `${name}, 2024-08-${day} 10:30`,
			(name, day) => `${name} 2024/08/${day}`,
			(name, day) => `${name} 2024.08.${day}`,
			(name, day) => `${name} 8/${day}/2024`,
			(name, day) => `${name} 8/${day}/24 10:30`,
			(name, day) => `${name} ${day}.08.2024`,
			(name, day) => `${name} ${day}-08-2024 10:30`,
			(name, day) => `${name} 10:30 2024-08-${day}`,
			(name, day) => `10:30 ${name} 2024-08-${day}`,
			(name, day) => `10:30 ${name} ${day}.08.2024`,
			(name, day) => `Date: ${name} ${day}.08.2024`,
			(name, day) => `Date: ${name} 2024-08-${day}`,
			(name, day) => `2024-08-${day} (${name})`,
		];
		const wrong = [];
		for (const [locale, name] of Object.entries(NAMES)) {
			for (const global of [locale, 'en']) {
				kk_date.config({ locale: global });
				for (const textOf of notations) {
					const text = textOf(name, 20);
					const right = `2024-08-20 ${text.includes(':30') ? '10:30' : '00:00'}`;
					// Wednesday the 21st. (With slashes it could be the day first: "mar 06/08/2024" was 6 August, and no 8 June)
					const outcomes = [read(text), read(text, { strict: true }), read(textOf(name, 21))];
					const mistaken = text.includes('8/20/') ? 'Invalid Date' : right.replace('20 ', '21 ');
					if (outcomes[0] !== right || outcomes[1] !== right || outcomes[2] !== mistaken) {
						wrong.push(`${global}: ${text}: ${outcomes}`);
					}
					if (global === locale && read(textOf(name, 21), { strict: true }) !== 'Invalid Date') {
						wrong.push(`${global}: ${textOf(name, 21)} is no contradiction`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
	});

	test('the names of months stay invalid there, and so do ranges of them', () => {
		for (const text of [
			'March 2024-08-20',
			'Jan 2024-08-20',
			'Apr 20.08.2024',
			'May 8/20/2024',
			'Report Apr 20.08.2024',
			'Mar-Apr 20.08.2024',
			'Mar Apr 2024-08-20',
			'mars 2024-08-20',
			'mar 06/08/2024',
			'mar 3/9/2024',
			'Mar 8/21/2024',
		]) {
			expect([text, read(text)]).toEqual([text, 'Invalid Date']);
		}
	});
});

// "5 now" was 5 November, as "now" is an abbreviation in Sorbian, "5 LED" 5 January (Czech) and "5 Set" 5 September (Italian)
describe('a month that is a word of English', () => {
	// (a text without a year is in the present one, which must not end in the middle of a test)
	const YEAR = 2026;
	beforeEach(() => jest.useFakeTimers({ now: Date.UTC(YEAR, 5, 15, 12) }));
	afterEach(() => jest.useRealTimers());

	// The most common ones, without the months of English
	const COMMON_WORDS =
		`a able about above accept across act add after again age ago ahead air all allow almost alone along also am an and animal answer any apple
		are area arm army around art as ask at away baby back bad bag ball bank bar base be bear beat bed bee been before began behind being bell
		best better between big bill bird bit black block blood blue board boat body bone book born both bottom bow box boy bread bring brown build
		burn bus busy but buy by cake call came camp can cap car card care carry case cat catch cause cell cent chair check child choose circle city
		class clean clear clock close cloud coat code cold come cook cool copy corn corner cost count country cover cow cross cry cup cut dance dark
		data day dead deal dear deep desk did die dinner do doctor dog done door double down draw dream dress drink drive drop dry each ear early
		earth east easy eat edge egg eight else end enough enter equal even ever every eye face fact fair fall family far farm fast fat father fear
		feed feel feet fell felt few field fight fill film final find fine finger fire first fish fit five floor flow flower fly follow food foot
		for force form found four free fresh friend from front fruit full fun game garden gas gave get girl give glad glass go goal god gold gone
		good got green grew ground group grow guess guest gun guy had hair half hall hand happy hard has hat have he head hear heart heat held help
		her here high hill him his hit hold hole home hope horse hot hour house how huge human hundred hurt ice idea if in inch into iron is it item
		job join joy jump just keep kept key kid kill kind king knew know lady lake land large last late laugh law lay lead leaf learn least leave
		led left leg length less let letter level lie life lift light like line lion lip list listen little live long look lose lost lot love low
		luck lunch machine mad made mail main make man many map mark market mass mat match matter me meal mean meat meet men met mid middle mile
		milk mind mine minute miss mix mom money month moon more most mother mountain mouth move much music must my name near neck need net never
		new news next nice night nine no none noon north nose not note nothing now nut of off offer office often oil old on once one only open or
		orange order other our out over own page paid pain pair pan paper parent park part party pass past pay pen people per person pick picture
		pie piece pig pink place plan plane plant play point poor pop post pot power press pretty price pro problem pull push put queen question
		quick quiet quite race radio rain ran rat raw reach read ready real red rest rice rich ride right ring rise river road rock roll room root
		rose round row rule run sad safe said sail salt same sand sat save saw say scale school sea seat second see seed seem seen sell send sense
		sent set seven several shape share sharp she sheet ship shoe shop short shot should show shut sick side sign silver sing single sir sister
		sit six size skin sky sleep slow small smell smile snow so soft soil sold some son song soon sorry sort sound soup south space speak speed
		spell spend spot spring square stand star start state stay step still stone stood stop store story street strong such sugar suit sum summer
		sun sure swim table tail take talk tall taste tax tea teach team tell ten tent test than thank that the their them then there these they
		thick thin thing think third this those though thousand three through throw tie till time tiny tip tire to today toe told tone too took tool
		top total touch toward town toy track train travel tree trip true try turn twelve twenty two type uncle under unit until up upon us use
		usual van very view visit voice vote wait walk wall want war warm was wash watch water wave way we wear weather week weight well went were
		west wet what wheel when where which while white who whole why wide wife wild will win wind window wine wing winter wish with woman wood
		word work world worry would write wrong yard year yellow yes yet you young your zero zoo`.match(/\S+/g);
	// "5 ago" says nothing in English, which would need "days" in between: it is the 5 August of Spanish and Italian
	const IS_A_DATE = ['ago'];
	const WITHOUT_YEAR = [
		...['5 …', '05 …', '5. …', '5 ….', '… 5', '…. 5', '5 …,', '5th …', '… 5th', '5-…', '5/…', '5…', '5 … Monday', '5 …, Monday', 'Monday 5 …'],
		...['Mon, 05 …', '5 … 10:30', '5 …, 10:30', '10:30 5 …', '10:30, 5 …', '5 … at 10:30', '5 … 2:30 PM', '5 … 10:30 UTC', '5 … UTC', '5 … (note)'],
		...['(note) 5 …', '"5 …"', 'Due: 5 …', '5  …'],
	];
	const WORDS = ['here', 'led', 'lip', 'mat', 'me', 'met', 'now', 'pro', 'set'];
	const textsOf = (words, forms) => words.flatMap((word) => forms.map((form) => form.replace('…', word)));
	const isRead = (text) => read(text) !== 'Invalid Date';

	test('makes no date without a year, whatever the global language is', () => {
		const words = COMMON_WORDS.filter((word) => !IS_A_DATE.includes(word));
		expect(new Set(words).size).toBeGreaterThan(750);
		// (Portuguese and Catalan print "set." and "out.", which are read like all abbreviations of Intl)
		const ofIntl = ['5 set.', '5 out.'];
		expect(textsOf(words, WITHOUT_YEAR).filter((text) => isRead(text) && !ofIntl.includes(text))).toEqual([]);
		// (a weekday of another language, and short ones: Saturday in Breton)
		const withWeekday = ['5 set Pazartesi', 'Pazartesi, 5 set', '5 now pondělí', '5 here Sad', 'Sad 5 here', 'lun 5 set', '5 set lun'];
		expect(withWeekday.filter(isRead)).toEqual([]);
		const capitals = [...WORDS.map((word) => word.toUpperCase()), ...WORDS.map((word) => word[0].toUpperCase() + word.slice(1))];
		for (const locale of ['en', 'en-GB', 'tr', 'de', 'ja']) {
			kk_date.config({ locale });
			expect([locale, ...textsOf([...WORDS, ...capitals], WITHOUT_YEAR).filter((text) => isRead(text) && !/^5 set\.$/i.test(text))]).toEqual([
				locale,
			]);
		}
	});

	test('is the month next to a year, and without one in a language that has it: the month is that of Intl', () => {
		const pad = (number) => String(number).padStart(2, '0');
		let count = 0;
		for (const language of LANGUAGES) {
			const months = new Map();
			for (const month of ['long', 'short']) {
				for (const options of [{ month }, { month, day: 'numeric' }]) {
					const format = new Intl.DateTimeFormat(language, { ...options, timeZone: 'UTC', numberingSystem: 'latn', calendar: 'gregory' });
					for (let i = 0; i < 12; i++) {
						const name = format.formatToParts(Date.UTC(2024, i, 5)).find(({ type }) => type === 'month').value;
						months.set(name.toLowerCase(), i + 1);
					}
				}
			}
			kk_date.config({ locale: language });
			for (const word of WORDS.filter((name) => months.has(name))) {
				const day = (ofYear) => `${ofYear}-${pad(months.get(word))}-05 00:00`;
				const texts = [`5 ${word}`, `5 ${word} Monday`, `5 ${word} 10:30`, `5 ${word} 2024`, `${word} 2024`];
				expect([language, word, ...texts.map((text) => read(text))]).toEqual([
					language,
					word,
					day(YEAR),
					day(YEAR),
					day(YEAR).replace('00:00', '10:30'),
					day(2024),
					day(2024).replace('-05 ', '-01 '),
				]);
				count++;
			}
		}
		expect(count).toBeGreaterThanOrEqual(8);
		kk_date.config({ locale: 'en' });
		const rows = [
			['5 now 2024', '2024-11-05 00:00'],
			['Now 2024', '2024-11-01 00:00'],
			['5 now 24', '2024-11-05 00:00'],
			['10:30, 5 now 2024', '2024-11-05 10:30'],
			['5 set 2024', '2024-09-05 00:00'],
			['5. led 2024', '2024-01-05 00:00'],
			['5 pro 2024 10:30', '2024-12-05 10:30'],
			['5 here 2024', '2024-10-05 00:00'],
			['5 here. 24', '2024-10-05 00:00'],
			['2024 here', '2024-10-01 00:00'],
			['5 now, 2024', '2024-11-05 00:00'],
			['set 5, 2024', '2024-09-05 00:00'],
		];
		expect(results(rows)).toEqual(expected(rows));
	});

	test('what is a date in English and elsewhere still is one', () => {
		const rows = [
			...['5 may', '5 May', 'May 5', '5 may.'].map((text) => [text, '05-05']),
			...['5 mar', 'mar 5', '5 march', '5 MAR', '5 mart', '5 Mart', '5 mars'].map((text) => [text, '03-05']),
			...['5 dec', 'Dec 5', '5 Dec.', '5 dic'].map((text) => [text, '12-05']),
			...['5 sept', '5 sep', '5 set.', '5 de set', '5 eyl'].map((text) => [text, '09-05']),
			...['5 ago', '5 ago.', '5 Ago', '5 de ago', '5 août', '5 aug'].map((text) => [text, '08-05']),
			...['5 jan', '5 gen', '5 sty', '5 oca'].map((text) => [text, '01-05']),
			...['5 lug', '5 juli', '5 tem'].map((text) => [text, '07-05']),
			...['5 out.', '5 okt', '5 eki', '5 ott'].map((text) => [text, '10-05']),
			...['5 lis', '5 nov', '5 kas'].map((text) => [text, '11-05']),
			// (the whole name of a weekday in the same language: no text in English has one)
			...['sabato 5 set', '5 set sabato', '5 SET SABATO'].map((text) => [text, '09-05']),
			...['Mercʼher 21 Here', "Merc'her 21 Here", '21 Here Mercʼher'].map((text) => [text, '10-21']),
		].map(([text, day]) => [text, `${YEAR}-${day} 00:00`]);
		expect(results(rows)).toEqual(expected(rows));
	});

	test('the cache does not keep the answer for another language', () => {
		kk_date.caching({ status: true });
		for (let i = 0; i < 2; i++) {
			for (const [locale, answer] of [
				['en', 'Invalid Date'],
				['it', `${YEAR}-09-05 00:00`],
				['tr', 'Invalid Date'],
			]) {
				kk_date.config({ locale });
				expect([locale, read('5 set')]).toEqual([locale, answer]);
			}
		}
		kk_date.caching({ status: false });
	});
});

// ("okt 12" in Hungarian, "mai. 12" in Basque: both write the month in front of the day. It can be October 2012 as well)
test('a short month with a number behind it needs its language, or something else of its date', () => {
	const day = (text, locale) => {
		kk_date.config({ locale, timezone: 'UTC' });
		try {
			return new kk_date(text).format('MM-DD');
		} catch ({ message }) {
			return message;
		}
	};
	const ROWS = [
		['Okt 12', 'hu', '10-12'],
		['okt 12', 'hu', '10-12'],
		['mai. 12', 'eu', '05-12'],
	];
	for (const [text, language, expected] of ROWS) {
		expect([text, day(text, language), day(text, 'en'), day(text, 'tr')]).toEqual([text, expected, 'Invalid Date', 'Invalid Date']);
	}
	// what Intl prints, with a sign only this language has behind the day, is read everywhere
	const basque = new Intl.DateTimeFormat('eu', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(Date.UTC(2024, 0, 12));
	expect(basque).toMatch(/^\p{L}+\. 12\(a\)$/u);
	expect([day(basque, 'eu'), day(basque, 'en'), day(basque, 'tr')]).toEqual(Array(3).fill('01-12'));
});
