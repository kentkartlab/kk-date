const { describe, test, expect, beforeAll, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { comparisons } = require('./helpers/compare-with-model');

// Lists and patterns with many words: a test with one of them says nothing about the others. Here every word, sign and digit such a list takes
// has a text that is read only because of it, and one next to it that is no such word is refused. The words are those of dictionaries and of the
// programs that write them, the offsets those of RFC 822 and of the calendar.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const restore = (timezone) => kk_date.config({ timezone, locale: 'en', strict: false });
beforeAll(() => restore('UTC'));
afterAll(() => restore(SYSTEM_TIMEZONE));

/** The instant, or the message of the error */
function read(text, options) {
	try {
		return new kk_date(text, options).toISOString();
	} catch ({ message }) {
		return message;
	}
}
const at = (...fields) => new Date(Date.UTC(2024, 7, 23, ...fields)).toISOString();
const INVALID = 'Invalid Date';

/** Reads every text, with strict as well, and compares it with what stands next to it */
function expectRows(rows, options) {
	const checks = comparisons();
	for (const [text, expected] of rows) {
		checks.same(text, read(text, options), expected);
		checks.same(`${text} (strict)`, read(text, { ...options, strict: true }), expected);
	}
	expect(checks.wrong).toEqual([]);
	expect(checks.count).toBe(rows.length * 2);
	expect(rows.length).toBeGreaterThan(0);
}

describe('the word for "at" in front of a time', () => {
	const WORDS = {
		English: ['at', '@'],
		German: ['um'],
		Dutch: ['om'],
		'French and Portuguese': ['à', 'às', 'ás'],
		Italian: ['alle ore', 'alle', 'ore'],
		'Spanish and Catalan': ['a la', 'a las', 'a les', 'la'],
		Turkish: ['saat'],
		Finnish: ['klo'],
		Estonian: ['kell'],
		'the languages of Scandinavia': ['kl', 'kl.', 'klockan', 'klokken', 'klukkan'],
		Polish: ['o godz.', 'o godz', 'godz.', 'godz', 'o'],
		'Slovenian and Czech': ['ob', 'v', 've', 'o'],
		'Serbian and Croatian': ['u', 'у'],
		Russian: ['в', 'во'],
		Bulgarian: ['в', 'във'],
		Ukrainian: ['о', 'об'],
		Greek: ['στις', 'στη'],
		Indonesian: ['pukul', 'jam'],
		Vietnamese: ['lúc'],
		Latvian: ['plkst.', 'plkst'],
		Albanian: ['në'],
		Slovak: ['o', 'vo'],
	};
	const ALL = [...new Set(Object.values(WORDS).flat())];
	// (a sign can be anywhere)
	const NAMES = ALL.filter((word) => word !== '@');
	// (behind the name of a month a word can be one of the date, as "la" of Saturday in Finnish: there it is the word of its own language)
	const DATES = ['23.08.2024', '2024-08-23', '23/Aug/2024', '23.8.2024,'];

	test.each(DATES)('every one of them is skipped behind %s', (date) => {
		expectRows(
			ALL.flatMap((word) =>
				[`${date} ${word} 10:30`, `${date} ${word.toUpperCase()} 9:05:07`].map((text, i) => [text, i === 0 ? at(10, 30) : at(9, 5, 7)]),
			),
		);
	});

	test('twice, or two of them, are none', () => {
		const twice = NAMES.map((word) => `23.08.2024 ${word} ${word} 10:30`);
		const two = NAMES.map((word, i) => `23.08.2024 ${word} ${NAMES[(i + 9) % NAMES.length]} 10:30`);
		// ("o" and "godz.", "a" and "la", "alle" and "ore" are one in their languages)
		const ONE = /\b(?:o godz|alle ore)\b/;
		const texts = [...twice, ...two].filter((text) => !ONE.test(text));
		expect(texts.length).toBeGreaterThan(70);
		expectRows(texts.map((text) => [text, INVALID]));
	});

	test('another word there is not skipped, nor is one of them where no time is', () => {
		const OTHERS = ['bis', 'near', 'vor', 'sala', 'peron', 'x', 'ab', 'un', 'umm', 'klok', 'at5', 'fino alle'];
		expectRows(OTHERS.map((word) => [`23.08.2024 ${word} 10:30`, INVALID]));
		expectRows(NAMES.map((word) => [`23.08.2024 ${word}`, INVALID]));
		expectRows(ALL.map((word) => [`23.08.2024 ${word} 10`, INVALID]));
		expectRows(['um10:30', 'um 10:3', 'um 10:60', 'um 100:30', 'um  at 10:30'].map((end) => [`23.08.2024 ${end}`, INVALID]));
	});
});

describe('the word for "hour" behind a time', () => {
	const WORDS = ['Uhr', 'uhr', 'UHR', 'Uur', 'uur', 'UUR', 'Hr', 'hr', 'Hrs', 'hrs', 'HR', 'HRS', 'Hs', 'hs', 'HS', 'h'];

	test('every one of them, with a period and without a space as well', () => {
		expectRows(
			WORDS.flatMap((word) => [
				[`23.08.2024 10:30 ${word}`, at(10, 30)],
				[`2024-08-23 10:30:15 ${word}.`, at(10, 30, 15)],
				[`23 August 2024 9:05${word}`, at(9, 5)],
				[`23.08.2024 um 10:30 ${word}`, at(10, 30)],
			]),
		);
	});

	test('"H" with a space is a timezone of RFC 822, and other words are none', () => {
		expectRows([
			['23.08.2024 10:30H', at(10, 30)],
			['23.08.2024 10:30:15H.', at(10, 30, 15)],
			['23.08.2024 10:30 H', INVALID],
			...['uHr', 'uhrs', 'hRs', 'hS', 'hrz', 'hour', 'ur', 'hh', 'Uh', 'h h'].map((word) => [`23.08.2024 10:30 ${word}`, INVALID]),
			// a time alone and an hour without minutes are none of these texts
			['10:30 Uhr', INVALID],
			['23.08.2024 10 Uhr', INVALID],
			['23.08.2024 10:3 Uhr', INVALID],
		]);
	});
});

describe('timezones behind a time', () => {
	// RFC 822, section 5
	const US_ZONES = { EST: 5, EDT: 4, CST: 6, CDT: 5, MST: 7, MDT: 6, PST: 8, PDT: 7 };
	const NOTATIONS = [
		(zone) => `23 August 2024 10:30 (${zone})`,
		(zone) => `23.08.2024 10:30:00 (${zone})`,
		(zone) => `23.08.2024 10:30(${zone})`,
		(zone) => `2024-08-23 10:30 ( ${zone} )`,
		(zone) => `23 Aug 2024 10:30 AM (${zone})`,
		(zone) => `2024-08-23T10:30 ${zone}`,
		(zone) => `2024-08-23T10:30:00.0 (${zone})`,
		(zone) => `10:30 ${zone}, 23 August 2024`,
		(zone) => `10:30 ${zone} 23 Ağustos 2024`,
	];

	test('those of the United States, in every notation', () => {
		const rows = Object.entries(US_ZONES).flatMap(([zone, hours]) => NOTATIONS.map((write) => [write(zone), at(10 + hours, 30)]));
		expectRows(rows);
		// in small letters, all but "est", which can be an estimate
		const small = Object.entries(US_ZONES).filter(([zone]) => zone !== 'EST');
		expectRows(small.flatMap(([zone, hours]) => NOTATIONS.map((write) => [write(zone.toLowerCase()), at(10 + hours, 30)])));
		expectRows(NOTATIONS.slice(0, 5).map((write) => [write('est'), at(10, 30)]));
	});

	test('offsets, in every spelling', () => {
		// [offset, minutes]
		const OFFSETS = [
			...['UTC', 'utc', 'Utc', 'UT', 'GMT', 'gmt', 'Gmt', 'Z', 'z'].map((name) => [name, 0]),
			...['UTC+3', 'UTC +3', 'GMT+3', 'GMT+03', 'UTC+0300', 'UTC+03:00', 'gmt+3', 'UT+3', '+0300', '+03:00'].map((name) => [name, 180]),
			...['UTC-3', 'GMT-03:00', '-0300', '-03:00'].map((name) => [name, -180]),
			['GMT+5:30', 330],
			['GMT+9', 540],
			['GMT+10', 600],
			['GMT+14', 840],
			['+1400', 840],
			['+0959', 599],
			['+0900', 540],
			['+0000', 0],
			['-1200', -720],
		];
		const HAS_SPACE = /[TA-Za-z]/;
		const rows = OFFSETS.flatMap(([offset, minutes]) =>
			NOTATIONS.filter((_, i) => i < 7 || HAS_SPACE.test(offset)).map((write) => [write(offset), at(10, 30 - minutes)]),
		);
		expectRows(rows);
	});

	test('what is no offset of a timezone is none', () => {
		const NONE = ['GMT+15', 'UTC+14:60', 'UTC+14:01', '+03:60', '+15:00', '-14:01'];
		expectRows(NONE.flatMap((offset) => [`23 August 2024 10:30 (${offset})`, `2024-08-23T10:30 ${offset}`].map((text) => [text, INVALID])));
		expectRows(['+1500', '+0360', 'UTC+3:5', 'UTC++3', 'XTC', 'EET+3', 'ES', 'ESTT', 'GMT 3'].map((zone) => [`2024-08-23T10:30 ${zone}`, INVALID]));
		// (without a colon it can be a number of days, or anything)
		expectRows([
			['23 August 2024 10:30 (+3)', INVALID],
			['23 August 2024 10:30 (+30)', at(10, 30)],
			['23 August 2024 10:30 (3)', at(10, 30)],
		]);
	});
});

describe('"am" and "pm" in front of a time', () => {
	test('"am" behind a word is a verb, and behind a weekday the morning', () => {
		expectRows([
			['am 12:15 23.08.2024', at(0, 15)],
			['Fri am 12:15 23.08.2024', at(0, 15)],
			['Fri. am 12:15 23.08.2024', at(0, 15)],
			['Fri, am 12:15 23.08.2024', at(0, 15)],
			['Fri: am 12:15 23.08.2024', at(0, 15)],
			['I am 12:15 23.08.2024', at(12, 15)],
			['I. am 12:15 23.08.2024', at(12, 15)],
			['I: am 12:15 23.08.2024', at(12, 15)],
			['I, am 12:15 23.08.2024', at(12, 15)],
			// ("AM" in capitals is none)
			['I AM 12:15 23.08.2024', at(0, 15)],
		]);
	});

	test('"Du." is Thursday in Swiss German, and "du." the afternoon in Hungarian', () => {
		// (22 August 2024 was a Thursday)
		const thursday = (hour) => `2024-08-22T${hour}:30:00.000Z`;
		expectRows([
			['Du. 10:30 22.08.2024', thursday('10')],
			['DU. 10:30 22.08.2024', thursday('10')],
			['am Du. 10:30 22.08.2024', thursday('10')],
			['du. 10:30 22.08.2024', thursday('22')],
			['2024. 08. 22. du. 10:30', thursday('22')],
		]);
	});

	test('both of them are a label', () => {
		expectRows([
			['AM/PM: 2:30 23.08.2024', at(2, 30)],
			['AM / PM: 2:30 23.08.2024', at(2, 30)],
			['a.m./p.m.: 2:30 23.08.2024', at(2, 30)],
			['a.m. /p.m. 2:30 23.08.2024', at(2, 30)],
			['PM: 2:30 23.08.2024', at(14, 30)],
		]);
	});
});

describe('notations of programs, with what can be left out of them', () => {
	test('a date in the next column of a file is no fraction of a second', () => {
		expectRows([
			['23 Aug 2024 10:30:15,2', at(10, 30, 15, 200)],
			['23 Aug 2024 10:30:15,2 UTC', at(10, 30, 15, 200)],
			...['23.08.2024', '23-08-2024', '8/23/2024', '2024-08-23', '23 August 2024'].flatMap((date) => [
				[`10:30:15,${date}`, INVALID],
				[`10:30:15, ${date}`, at(10, 30, 15)],
			]),
		]);
	});

	test('certificates and LDAP: a fraction with a point or a comma, with and without a timezone', () => {
		expectRows([
			['20240823103015Z', at(10, 30, 15)],
			['20240823103015.5Z', at(10, 30, 15, 500)],
			['20240823103015,5Z', at(10, 30, 15, 500)],
			['20240823103015.25', at(10, 30, 15, 250)],
			['20240823103015,25', at(10, 30, 15, 250)],
			['20240823103015.5+0300', at(7, 30, 15, 500)],
			['20240823103015,5-0300', at(13, 30, 15, 500)],
			['20240823103015-0300', at(13, 30, 15)],
			['202408231030Z', at(10, 30)],
			...['20240823103015.Z', '20240823103015;5Z', '2024082310301Z', '20240823103015.5+03', '20240823103015.5+03000'].map((text) => [text, INVALID]),
		]);
	});

	test('twelve digits and a Z are a time of certificates as well, with a year of two digits: only one that can be nothing else is read', () => {
		// YYYYMMDDHHmmZ, or YYMMDDHHmmssZ
		const pad = (number) => String(number).padStart(2, '0');
		const rows = [];
		for (let year = 1998; year <= 2033; year++) {
			for (const [month, day, hour, minute] of [
				[1, 1, 0, 0],
				[2, 12, 10, 30],
				[8, 23, 9, 5],
				[12, 31, 23, 59],
				[10, 10, 10, 10],
				[11, 30, 19, 0],
			]) {
				const digits = `${year}${pad(month)}${pad(day)}${pad(hour)}${pad(minute)}`;
				const [, , otherMonth, otherDay, otherHour, otherMinute, otherSecond] = [0, 0, ...digits.match(/\d\d/g).slice(1).map(Number)];
				const isOther =
					otherMonth >= 1 && otherMonth <= 12 && otherDay >= 1 && otherDay <= 31 && otherHour < 24 && otherMinute < 60 && otherSecond < 60;
				rows.push([`${digits}Z`, isOther ? INVALID : new Date(Date.UTC(year, month - 1, day, hour, minute)).toISOString()]);
			}
		}
		expect(new Set(rows.map(([, expected]) => expected === INVALID)).size).toBe(2);
		expectRows(rows);
	});

	test('the year behind the time, with a timezone and without one', () => {
		expectRows([
			['Fri Aug 23 10:30:15 2024', at(10, 30, 15)],
			['Fri 23 Aug 10:30 2024', at(10, 30)],
			['23. Aug 10:30:15 2024', at(10, 30, 15)],
			['Aug 23 10:30:15 2024', at(10, 30, 15)],
			['Cuma Ağustos 23 10:30:15 2024', at(10, 30, 15)],
			['23 Ağu 10:30 UTC 2024', at(10, 30)],
			['23 Ağu 10:30 GMT 2024', at(10, 30)],
			['23 Ağu 10:30 GMT+3 2024', at(7, 30)],
			['23 Ağu 10:30 UTC-3 2024', at(13, 30)],
			['23 Ağu 10:30 UTC+10 2024', at(0, 30)],
			...['23 Ağu 10:30 BST 2024', '23 Ağu 10:3 2024', '23 Ağu: 10:30 2024', '23 Ağu 10:30 20245'].map((text) => [text, INVALID]),
		]);
	});
});
