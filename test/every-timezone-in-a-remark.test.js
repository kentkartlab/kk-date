const { describe, test, expect, beforeAll, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { comparisons } = require('./helpers/compare-with-model');
const { engineWithLanguages } = require('./helpers/engine-with-languages');

// What stands between parentheses behind a time, or in front of the date, can say in which timezone it is. Every abbreviation, every word that
// can be around it and every word that makes it something else is asked for here, in the timezone it names and in another one. The offsets are
// those of the IANA database at that time, from the comments in its files; "+0200 CAT" is how Go prints both.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const restore = (timezone) => kk_date.config({ timezone, locale: 'en', strict: false });
beforeAll(() => restore('UTC'));
afterAll(() => restore(SYSTEM_TIMEZONE));

const INVALID = 'Invalid Date';
/** The instant, or the message of the error */
function read(text, options) {
	try {
		return new kk_date(text, options).toISOString();
	} catch ({ message }) {
		return message;
	}
}
/** 10:30 on the clocks with an offset in minutes */
const at = (date, offset) => new Date(Date.parse(`${date}T10:30:00Z`) - offset * 60000).toISOString();
/** "+0930" */
const signed = (offset) => {
	const minutes = Math.abs(offset);
	return `${offset < 0 ? '-' : '+'}${String(Math.floor(minutes / 60)).padStart(2, '0')}${String(minutes % 60).padStart(2, '0')}`;
};
/** Rows of [text, timezone, expected], with strict as well */
function expectRows(rows) {
	const checks = comparisons();
	for (const [text, timezone, expected] of rows) {
		checks.same(`${text}, ${timezone}`, read(text, { timezone }), expected);
		checks.same(`${text}, ${timezone} (strict)`, read(text, { timezone, strict: true }), expected);
	}
	expect(checks.wrong).toEqual([]);
	expect(checks.count).toBe(rows.length * 2);
	expect(rows.length).toBeGreaterThan(0);
}

// [abbreviation, minutes from UTC, a timezone that has it, a day on which it does]
const ABBREVIATIONS = [
	['ACDT', 630, 'Australia/Adelaide', '2024-01-15'],
	['ACST', 570, 'Australia/Darwin', '2024-07-15'],
	['ADT', -180, 'America/Halifax', '2024-07-15'],
	['AEDT', 660, 'Australia/Sydney', '2024-01-15'],
	['AEST', 600, 'Australia/Brisbane', '2024-01-15'],
	['AKDT', -480, 'America/Anchorage', '2024-07-15'],
	['AKST', -540, 'America/Anchorage', '2024-01-15'],
	['AST', -240, 'America/Puerto_Rico', '2024-07-15'],
	['AWDT', 540, 'Australia/Perth', '2008-01-15'],
	['AWST', 480, 'Australia/Perth', '2024-07-15'],
	['BST', 60, 'Europe/London', '2024-07-15'],
	['CDT', -300, 'America/Chicago', '2024-07-15'],
	['CEST', 120, 'Europe/Berlin', '2024-07-15'],
	['CET', 60, 'Europe/Berlin', '2024-01-15'],
	['CST', -360, 'America/Chicago', '2024-01-15'],
	['ChST', 600, 'Pacific/Guam', '2024-01-15'],
	['EDT', -240, 'America/New_York', '2024-07-15'],
	['EEST', 180, 'Europe/Athens', '2024-07-15'],
	['EET', 120, 'Europe/Athens', '2024-01-15'],
	['EST', -300, 'America/New_York', '2024-01-15'],
	['GST', 240, 'Asia/Dubai', '2024-01-15'],
	['HADT', -540, 'America/Adak', '2024-07-15'],
	['HAST', -600, 'America/Adak', '2024-01-15'],
	['HDT', -540, 'America/Adak', '2024-07-15'],
	['HKT', 480, 'Asia/Hong_Kong', '2024-01-15'],
	['HST', -600, 'Pacific/Honolulu', '2024-07-15'],
	['IDT', 180, 'Asia/Jerusalem', '2024-07-15'],
	['JST', 540, 'Asia/Tokyo', '2024-01-15'],
	['KST', 540, 'Asia/Seoul', '2024-01-15'],
	['MDT', -360, 'America/Denver', '2024-07-15'],
	['MESZ', 120, 'Europe/Vienna', '2024-07-15'],
	['MEZ', 60, 'Europe/Vienna', '2024-01-15'],
	['MSD', 240, 'Europe/Moscow', '2010-07-15'],
	['MSK', 180, 'Europe/Moscow', '2024-01-15'],
	['MST', -420, 'America/Phoenix', '2024-07-15'],
	['NDT', -150, 'America/St_Johns', '2024-07-15'],
	['NST', -210, 'America/St_Johns', '2024-01-15'],
	['NZDT', 780, 'Pacific/Auckland', '2024-01-15'],
	['NZST', 720, 'Pacific/Auckland', '2024-07-15'],
	['PDT', -420, 'America/Los_Angeles', '2024-07-15'],
	['PKST', 360, 'Asia/Karachi', '2009-07-15'],
	['PKT', 300, 'Asia/Karachi', '2024-07-15'],
	['PST', -480, 'America/Los_Angeles', '2024-01-15'],
	['SAST', 120, 'Africa/Johannesburg', '2024-07-15'],
	['SGT', 480, 'Asia/Singapore', '2024-07-15'],
	['SST', -660, 'Pacific/Pago_Pago', '2024-07-15'],
	['TRT', 180, 'Europe/Istanbul', '2024-07-15'],
	['UT', 0, 'Atlantic/Reykjavik', '2024-07-15'],
	['WIB', 420, 'Asia/Jakarta', '2024-07-15'],
	['WITA', 480, 'Asia/Makassar', '2024-07-15'],
	// in other letters
	['TSİ', 180, 'Europe/Istanbul', '2024-01-15'],
	['МСК', 180, 'Europe/Moscow', '2024-07-15'],
	// where another clock has the name
	['CST', 480, 'Asia/Shanghai', '2024-01-15'],
	['CST', 480, 'Asia/Chongqing', '2024-01-15'],
	['CST', 480, 'Asia/Chungking', '2024-01-15'],
	['CST', 480, 'Asia/Harbin', '2024-01-15'],
	['CST', 480, 'Asia/Macau', '2024-01-15'],
	['CST', 480, 'Asia/Macao', '2024-01-15'],
	['CST', 480, 'Asia/Taipei', '2024-01-15'],
	['CST', 480, 'PRC', '2024-01-15'],
	['CST', 480, 'ROC', '2024-01-15'],
	['CDT', 540, 'Asia/Shanghai', '1990-07-15'],
	['CST', -300, 'America/Havana', '2024-01-15'],
	['CDT', -240, 'America/Havana', '2024-07-15'],
	['CST', -300, 'Cuba', '2024-01-15'],
	['PST', 480, 'Asia/Manila', '2024-01-15'],
	['PDT', 540, 'Asia/Manila', '1954-05-15'],
	['AST', 180, 'Asia/Riyadh', '2024-01-15'],
	['AST', 180, 'Asia/Baghdad', '2024-01-15'],
	['AST', 180, 'Asia/Kuwait', '2024-01-15'],
	['AST', 180, 'Asia/Bahrain', '2024-01-15'],
	['AST', 180, 'Asia/Qatar', '2024-01-15'],
	['AST', 180, 'Asia/Aden', '2024-01-15'],
	['GST', 600, 'Pacific/Guam', '2000-01-15'],
	['GST', 600, 'Pacific/Saipan', '2000-01-15'],
	['KST', 510, 'Asia/Pyongyang', '2016-01-15'],
	['MSK', 240, 'Europe/Moscow', '2012-01-15'],
	['MSK', 240, 'Europe/Simferopol', '2014-07-15'],
	['MSK', 240, 'Europe/Kirov', '2012-01-15'],
	['MSK', 240, 'Europe/Volgograd', '2012-01-15'],
	['MSK', 240, 'W-SU', '2012-01-15'],
];
// Those readDateText() knows wherever they are, like in RFC 822: such a text is an instant, whatever timezone it is read in. In a country that has
// another time with this name, it is this one
const US_ZONES = ['EST', 'EDT', 'CST', 'CDT', 'MST', 'MDT', 'PST', 'PDT', 'UT'];

describe('abbreviations', () => {
	const others = ABBREVIATIONS.filter(([name]) => !US_ZONES.includes(name));

	test('each of them is the time of the timezones that have it', () => {
		expectRows(ABBREVIATIONS.map(([name, offset, timezone, day]) => [`${day} 10:30 (${name})`, timezone, at(day, offset)]));
		// in small letters as well, except for "ast", which is a word
		const small = others.filter(([name]) => name !== 'AST' && /^[A-Z]+$/.test(name));
		expectRows(small.map(([name, offset, timezone, day]) => [`${day} 10:30 (${name.toLowerCase()})`, timezone, at(day, offset)]));
	});

	test('and none anywhere else: not in a timezone whose clocks show an hour more or less', () => {
		// (Etc/GMT-3 is three hours ahead of UTC. Moscow had MSK for another time from 2011 to 2014, as Pyongyang had KST)
		const isAlsoOf = (name, hours) => ABBREVIATIONS.some(([other, offset]) => other === name && offset === hours * 60);
		// (Intl writes "TSİ" behind a time like "GMT+3": it is an offset in every timezone, see timezone-next-to-a-time.test.js)
		const names = others.filter(([name]) => name !== 'TSİ');
		const rows = names.flatMap(([name, offset, , day]) =>
			[-1, 1].map((hours) => {
				const other = Math.floor(offset / 60) + hours;
				const zone = `Etc/GMT${other > 0 ? '-' : '+'}${Math.abs(other)}`;
				return Math.abs(other) > 12 || isAlsoOf(name, other) ? [] : [`${day} 10:30 (${name})`, other === 0 ? 'UTC' : zone, INVALID];
			}),
		);
		expectRows(rows.filter((row) => row.length > 0));
	});

	test('those of the United States are an offset in every timezone', () => {
		const rows = ABBREVIATIONS.filter(([name, , timezone]) => US_ZONES.includes(name) && /^A(?:merica\/(?!Havana)|tlantic)/.test(timezone));
		expect(rows.length).toBe(US_ZONES.length);
		expectRows(
			rows.flatMap(([name, offset, timezone, day]) =>
				[timezone, 'Asia/Kathmandu', 'UTC'].map((zone) => [`${day} 10:30 (${name})`, zone, at(day, offset)]),
			),
		);
	});

	test('two of them, of which one is that of the day', () => {
		const PAIRS = [
			['CET/CEST', 'Europe/Berlin', 60, 120],
			['MEZ/MESZ', 'Europe/Vienna', 60, 120],
			['EET/EEST', 'Europe/Athens', 120, 180],
			['CST/CDT', 'America/Havana', -300, -240],
			['NST/NDT', 'America/St_Johns', -210, -150],
			['HAST/HADT', 'America/Adak', -600, -540],
		];
		expectRows(
			PAIRS.flatMap(([names, timezone, winter, summer]) => [
				[`2024-01-15 10:30 (${names})`, timezone, at('2024-01-15', winter)],
				[`2024-07-15 10:30 (${names})`, timezone, at('2024-07-15', summer)],
				[`2024-07-15 10:30 (${names})`, 'Asia/Tokyo', INVALID],
			]),
		);
	});

	test('behind an offset, each of them has to be that of a timezone with this offset', () => {
		const LETTERS = /^[A-Z][A-Zh]{2,4}$/;
		// (these are something else as well, and only count next to an offset)
		const MORE = [
			['CAT', 120],
			['EAT', 180],
			['GMT', 0],
			['IST', 330],
			['IST', 60],
			['IST', 120],
			['UTC', 0],
			['WAT', 60],
			['WEST', 60],
			['WET', 0],
			['WIT', 540],
		];
		const all = [...ABBREVIATIONS.filter(([name]) => LETTERS.test(name)).map(([name, offset]) => [name, offset]), ...MORE];
		expectRows(all.map(([name, offset]) => [`2024-07-15 10:30:00 ${signed(offset)} ${name}`, 'Asia/Kathmandu', at('2024-07-15', offset)]));
		// (a quarter of an hour that no timezone has with this name)
		const wrong = all.filter(([name]) => !US_ZONES.includes(name));
		expectRows(wrong.map(([name, offset]) => [`2024-07-15 10:30:00 ${signed(offset + 15)} ${name}`, 'Asia/Kathmandu', INVALID]));
	});

	test('in front of the date, only those of the middle and the east of Europe are no label', () => {
		const FRONT = ['CET', 'CEST', 'EET', 'EEST', 'MEZ', 'MESZ'];
		const rows = others.filter(([name], i) => others.findIndex(([other]) => other === name) === i);
		expect(rows.filter(([name]) => FRONT.includes(name)).length).toBe(FRONT.length);
		expectRows(
			rows.flatMap(([name, offset, timezone, day]) => [
				[`${name}: ${day} 10:30`, timezone, at(day, offset)],
				[`${name}: ${day} 10:30`, 'Asia/Kathmandu', FRONT.includes(name) ? INVALID : at(day, 345)],
			]),
		);
	});
});

test('UTC and GMT in front of the date, in every spelling and with the words that go with them', () => {
	const FRONT = [
		'UTC',
		'utc',
		'Utc',
		'GMT',
		'gmt',
		'Gmt',
		'UTC:',
		'Gmt:',
		'TZ UTC',
		'tz: utc',
		'Timezone UTC',
		'time zone: GMT',
		'Timestamp UTC',
		'UTC time:',
	];
	expectRows(
		[...FRONT, 'TZ: UTC', 'TZ=UTC'].flatMap((front) => [
			[`${front} 2024-01-15 10:30`, 'UTC', at('2024-01-15', 0)],
			[`${front} 2024-01-15 10:30`, 'Asia/Kathmandu', INVALID],
			[`${front} 15 January 2024 10:30`, 'Asia/Kathmandu', INVALID],
		]),
	);
	// (words that begin or end like them)
	expectRows(['Utca', 'Gmtx', 'Autc', 'Sgmt', 'Note', 'Due:'].map((front) => [`${front} 2024-01-15 10:30`, 'Asia/Kathmandu', at('2024-01-15', 345)]));
});

describe('the words around a timezone', () => {
	const FRAMES = [
		'tz CET',
		'TZ: CET',
		'tz=CET',
		'TZ = CET',
		'timezone CET',
		'Timezone: CET',
		'time zone CET',
		'Time zone: CET',
		'all times CET',
		'All times: CET',
		'all times in CET',
		'all times are CET',
		'times CET',
		'times in CET',
		'time CET',
		'time: CET',
		'time in CET',
		'in CET',
		'date CET',
		'timestamp CET',
		'Timestamp CET',
		'datetime CET',
		'date/time CET',
		'hora CET',
		'CET time',
		'CET timezone',
		'CET time zone',
	];
	// (a sentence is none)
	const NONE = ['all times are CET'];

	test('each of them is one next to an abbreviation, an offset and an id', () => {
		const names = FRAMES.filter((name) => !NONE.includes(name));
		for (const zone of ['CET', 'UTC+1', 'Europe/Berlin']) {
			const remarks = names.map((name) => name.replace('CET', zone));
			expectRows(
				remarks.flatMap((name) => [
					[`2024-01-15 10:30 (${name})`, 'Europe/Berlin', at('2024-01-15', 60)],
					[`2024-01-15 10:30 (${name})`, 'Asia/Kathmandu', INVALID],
				]),
			);
		}
	});

	test('other words are a remark, in which a timezone can be anything', () => {
		const remarks = [...NONE, 'on CET', 'near CET', 'timetable CET', 'atz CET', 'dates CET', 'horas CET', 'CET times', 'CET timer', 'xin CET'];
		expectRows(remarks.map((name) => [`2024-01-15 10:30 (${name})`, 'Asia/Kathmandu', at('2024-01-15', 345)]));
	});

	test('an offset with hours, and with a place on both sides', () => {
		const remarks = [
			...['UTC+3h', 'UTC+3 h', 'UTC+3 hrs', 'UTC+3hrs', 'GMT+3 hours', 'GMT +3h', 'UTC + 3h', 'UTC+03:00h', 'UTC+0300 h', 'utc+3H'],
			...['Istanbul, UTC+3', 'UTC+3 Istanbul', 'UTC+3, Istanbul', 'GMT+03:00 Istanbul', 'Istanbul, GMT+0300', 'UTC +3, Istanbul'],
			...['+3', '+03', '+0300', '+03:00', '+3:00', 'UTC+3', 'UTC +3', 'UTC + 3', 'UTC+03', 'UTC+0300', 'UTC+03:00', 'utc+3', 'gmt+3', 'Z+3'],
			...['+۳ گرینویچ', '+3 گرینویچ', 'گرینویچ +3', 'گرینویچ+3'],
		];
		expectRows(
			remarks.flatMap((name) => [
				[`2024-01-15 10:30 (${name})`, 'Europe/Istanbul', at('2024-01-15', 180)],
				// (an offset alone behind the time is that of the text, in every timezone)
				[
					`2024-01-15 10:30 (${name})`,
					'Asia/Kathmandu',
					name.includes('+') && /^(?:(?:UTC|GMT|utc|gmt) ?\+(?:3|03)(?::?00)?|\+03:?00)$/.test(name) ? at('2024-01-15', 180) : INVALID,
				],
			]),
		);
		const behind = ['UTC-3h', 'GMT-3 hours', 'Montevideo, UTC-3', 'UTC-3 Montevideo', '-3', 'UTC - 3'];
		expectRows(behind.map((name) => [`2024-01-15 10:30 (${name})`, 'America/Montevideo', at('2024-01-15', -180)]));
		expectRows(behind.map((name) => [`2024-01-15 10:30 (${name})`, 'Asia/Kathmandu', INVALID]));
		// a delay, a number, another unit
		const others = ['+3h', '+3 hours', '+30', '+3 min', 'UTC+3d', 'gate 3', '3'];
		expectRows(others.map((name) => [`2024-01-15 10:30 (${name})`, 'Asia/Kathmandu', at('2024-01-15', 345)]));
	});
});

// "(Istanbul, UTC+3)" and "(UTC+3 Istanbul)" were taken for a timezone, and "(Istanbul UTC+3)", "(Istanbul (UTC+3))" and "(UTC-5 Port-au-Prince)"
// were skipped
describe('a place and an offset', () => {
	const ORDERS = [
		...['P, O', 'P,O', 'P O', 'P  O', 'P: O', 'P - O', 'P \u2013 O', 'P / O', 'P/O', 'P (O)', 'P [O]', 'P; O', 'P = O'],
		...['O, P', 'O,P', 'O P', 'O - P', 'O / P', 'O/P', 'O (P)', '(O) P', '[O] P', 'O: P', 'O = P'],
	];
	const remarkOf = (order, place, offset) => order.replace(/[PO]/g, (letter) => (letter === 'P' ? place : offset));
	/** "+3", "+5:30" */
	const short = (offset) => `${offset < 0 ? '-' : '+'}${Math.floor(Math.abs(offset) / 60)}${offset % 60 === 0 ? '' : `:${Math.abs(offset) % 60}`}`;

	test('in every order, with every sign between them or none', () => {
		const places = [
			...[
				'Istanbul',
				'istanbul',
				'ISTANBUL',
				'İstanbul',
				'Ankara',
				'ankara',
				'Türkiye',
				'Addis-Abeba',
				'Dar es Salaam',
				'Turkey time',
				'Turkey Time',
			],
			...['Türkiye saati', 'heure de Moscou', 'Москва', 'الرياض', '伊斯坦布尔', 'Ankara, Turkey', 'local time'],
		];
		const offsets = ['UTC+3', 'GMT+3', 'UTC +3', 'UTC + 3', 'UTC+03:00', 'GMT+0300', 'utc+3'];
		const remarks = places.flatMap((place) => ORDERS.flatMap((order) => offsets.map((offset) => remarkOf(order, place, offset))));
		expectRows(
			remarks.flatMap((name) => [
				[`2024-01-15 10:30 (${name})`, 'Europe/Istanbul', at('2024-01-15', 180)],
				[`2024-01-15 10:30 (${name})`, 'Asia/Kathmandu', INVALID],
			]),
		);
	});

	test('the cities of all timezones', () => {
		const day = '2024-01-15';
		// (Node.js 22.0.0 does not know Coyhaique yet)
		const isKnown = (timeZone) => {
			try {
				return new Intl.DateTimeFormat('en', { timeZone }) !== null;
			} catch {
				return false;
			}
		};
		const ids = moment.tz.names().filter((id) => /^(?:Africa|America|Asia|Atlantic|Australia|Europe|Indian|Pacific)\//.test(id) && isKnown(id));
		const rows = ids.flatMap((id, i) => {
			const place = id.slice(id.lastIndexOf('/') + 1).replace(/_/g, ' ');
			const offset = moment.tz(`${day} 10:30`, id).utcOffset();
			const name = (by) => remarkOf(ORDERS[(i + by) % ORDERS.length], place, `UTC${short(offset)}`);
			return [
				[`${day} 10:30 (${place} UTC${short(offset)})`, id, at(day, offset)],
				[`${day} 10:30 (${name(0)})`, id, at(day, offset)],
				[`${day} 10:30 (${place} UTC${short(offset)})`, 'Pacific/Marquesas', offset === -570 ? at(day, offset) : INVALID],
				[`${day} 10:30 (${name(1)})`, 'Pacific/Marquesas', offset === -570 ? at(day, offset) : INVALID],
			];
		});
		expectRows(rows);
		expect(ids.length).toBeGreaterThan(400);
	});

	test('in front of the date, and behind one in the words of a language', () => {
		const texts = ['(Istanbul UTC+3) 2024-01-15 10:30', '(Istanbul (UTC+3)) 15 January 2024 10:30', '15 Ocak 2024 10:30 (İstanbul UTC+3)'];
		texts.push('15 de enero de 2024 10:30 (Estambul UTC+3)', 'Mon, 15 Jan 2024 10:30 (Istanbul UTC+3)', '10:30, 15 January 2024 (Istanbul UTC+3)');
		expectRows(
			texts.flatMap((text) => [
				[text, 'Europe/Istanbul', at('2024-01-15', 180)],
				[text, 'Asia/Kathmandu', INVALID],
			]),
		);
	});

	// (as with the comma: in the names of Windows, the offset is that of the winter)
	test('next to an offset outside, they are a remark like every other', () => {
		const names = ['Istanbul, UTC+2', 'Istanbul UTC+2', 'UTC+2 Istanbul', 'Istanbul (UTC+2)', 'UTC-5 Port-au-Prince'];
		expectRows(names.map((name) => [`2024-01-15 10:30 +03:00 (${name})`, 'Asia/Kathmandu', at('2024-01-15', 180)]));
	});

	test('words that say it is another one, and numbers that are no offset, are a remark', () => {
		const NO_PLACES = [
			'not UTC+3',
			'Not UTC+3',
			'not in UTC+3',
			'converted from UTC+3',
			'Converted from GMT+3',
			'it was UTC+3',
			'nicht UTC+3',
			'pas UTC+3',
			'no UTC+3',
			'non UTC+3',
		];
		const others = ['Istanbul UTC+3 10', 'Istanbul 2 UTC+3', 'Istanbul +3', 'IstanbulUTC+3', 'UTC+3Istanbul', 'Istanbul UTC+3 or UTC+2', 'Gate UTC'];
		expectRows([...NO_PLACES, ...others].map((name) => [`2024-01-15 10:30 (${name})`, 'Asia/Kathmandu', at('2024-01-15', 345)]));
		// (the sign of these ids is the other one)
		for (const name of ['Etc/GMT-3', 'Istanbul, Etc/GMT-3', 'Etc/GMT-3, Istanbul']) {
			expectRows([
				[`2024-01-15 10:30 (${name})`, 'Europe/Istanbul', at('2024-01-15', 180)],
				[`2024-01-15 10:30 (${name})`, 'America/Montevideo', INVALID],
			]);
		}
	});

	test('without a space next to a sign of Chinese, and with an abbreviation, which has to be right as well', () => {
		expectRows([
			['2024-01-15 10:30 (北京UTC+8)', 'Asia/Shanghai', at('2024-01-15', 480)],
			['2024-01-15 10:30 (UTC+8北京)', 'Asia/Shanghai', at('2024-01-15', 480)],
			['2024-01-15 10:30 (北京UTC+8)', 'Asia/Kathmandu', INVALID],
			['2024-01-15 10:30 (UTC+8北京)', 'Asia/Kathmandu', INVALID],
			['2024-01-15 10:30 (EET (UTC+2))', 'Europe/Athens', at('2024-01-15', 120)],
			['2024-01-15 10:30 (EET (UTC+3))', 'Europe/Istanbul', INVALID],
			['2024-01-15 10:30 (EET (UTC+2))', 'Asia/Kathmandu', INVALID],
		]);
	});

	test('an offset that no timezone has is that of no place', () => {
		const names = ['Istanbul UTC+15', 'Istanbul UTC+3:60', 'Istanbul UTC+5.5', 'Istanbul (UTC+15)'];
		expectRows(names.flatMap((name) => ['Europe/Istanbul', 'Asia/Kathmandu'].map((zone) => [`2024-01-15 10:30 (${name})`, zone, INVALID])));
	});
});

describe('the signs in a timezone', () => {
	const DAY = '2024-01-15';
	/** The timezone at this offset has the time, and another one has none */
	const both = (names, timezone, offset) =>
		names.flatMap((name) => [
			[`${DAY} 10:30 (${name})`, timezone, at(DAY, offset)],
			[`${DAY} 10:30 (${name})`, 'Asia/Kathmandu', INVALID],
		]);

	test('dashes and the minus sign in front of a number', () => {
		const MINUS = ['-', '\u2010', '\u2011', '\u2012', '\u2013', '\u2212'];
		// (behind the name alone, readDateText() knows "GMT-3" itself)
		expectRows(
			both(
				MINUS.flatMap((sign) => [`Rio, UTC${sign}3`, `UTC ${sign} 3 Rio`, `TZ: ${sign}03:00`]),
				'America/Sao_Paulo',
				-180,
			),
		);
		// a dash behind a word is none
		expectRows([`${DAY} 10:30 (CET \u2013 gate 3)`, `${DAY} 10:30 (CET \u2014 3)`].map((text) => [text, 'Asia/Kathmandu', at(DAY, 345)]));
	});

	test('plus and minus together, for UTC', () => {
		const ZERO = [
			'UTC\u00b10',
			'UTC\u00b10:00',
			'UTC\u00b100',
			'UTC\u00b100:00',
			'UTC\u00b10000',
			'GMT \u00b10',
			'\u00b100:00',
			'Reykjavik, UTC\u00b10',
		];
		expectRows(both(ZERO, 'Atlantic/Reykjavik', 0));
		// (with another number it says nothing)
		expectRows(['UTC\u00b13', 'UTC\u00b103:00', '\u00b105'].map((name) => [`${DAY} 10:30 (${name})`, 'Asia/Kathmandu', at(DAY, 345)]));
	});

	test('what joins or divides letters without being seen, and white space', () => {
		const SIGNS = ['\u200b', '\u200c', '\u200d', '\u200e', '\u2060'];
		expectRows(
			both(
				SIGNS.flatMap((sign) => [`C${sign}ET`, `${sign}CET`, `Europe${sign}/Berlin`]),
				'Europe/Berlin',
				60,
			),
		);
		expectRows(
			both(
				['\u00a0', '\u202f', '\t', '  '].flatMap((space) => [`${space}CET${space}`, `TZ:${space}CET`]),
				'Europe/Berlin',
				60,
			),
		);
	});

	test('in the ids of the IANA database', () => {
		expectRows(both(['Europe/Berlin', 'europe/berlin', 'Europe / Berlin', 'Europe/ Berlin', 'EUROPE/BERLIN'], 'Europe/Berlin', 60));
		const PRINCE = ['America/Port-au-Prince', 'America/Port au Prince', 'america/port-au-prince'];
		expectRows(both(PRINCE, 'America/Port-au-Prince', -300));
		expectRows(both(['America/New_York', 'America/New York', 'America/New-York'], 'America/New_York', -300));
		expectRows(both(['Etc/GMT+3', 'Etc/GMT + 3', 'Etc/GMT +3', 'Etc/GMT+ 3', 'etc/gmt+3'], 'America/Sao_Paulo', -180));
		expectRows(both(['Etc/GMT-3', 'Etc/GMT - 3', 'Etc/GMT -3', 'Etc/GMT- 3', 'Etc/GMT\u22123'], 'Europe/Istanbul', 180));
		// one of every continent and country in front of a slash (their clocks on 15 January)
		const IDS = {
			'Africa/Lagos': 60,
			'America/Lima': -300,
			'Antarctica/Vostok': 300,
			'Arctic/Longyearbyen': 60,
			'Asia/Tokyo': 540,
			'Atlantic/Azores': -60,
			'Australia/Sydney': 660,
			'Brazil/East': -180,
			'Canada/Pacific': -480,
			'Chile/Continental': -180,
			'Etc/UTC': 0,
			'Europe/Paris': 60,
			'Indian/Maldives': 300,
			'Mexico/General': -360,
			'Pacific/Auckland': 780,
			'US/Eastern': -300,
			GMT0: 0,
			EST5EDT: -300,
			CST6CDT: -360,
			MST7MDT: -420,
			PST8PDT: -480,
		};
		expectRows(Object.entries(IDS).flatMap(([id, offset]) => both([id, id.toLowerCase()], id, offset)));
		// (and no other word with a slash)
		expectRows(['Gate/Berlin', 'Room/7', 'Asien/Tokyo', 'EST5'].map((name) => [`${DAY} 10:30 (${name})`, 'Asia/Kathmandu', at(DAY, 345)]));
	});

	test('ids with a number in front of the date, where it is none of the date', () => {
		const DATES = { 'Etc/GMT0': 0, GMT0: 0, EST5EDT: -300, CST6CDT: -360, MST7MDT: -420, PST8PDT: -480 };
		for (let hours = 0; hours <= 14; hours++) {
			DATES[`Etc/GMT-${hours}`] = hours * 60;
			if (hours <= 12) {
				DATES[`Etc/GMT+${hours}`] = -hours * 60;
			}
		}
		expect(Object.keys(DATES).length).toBe(6 + 15 + 13);
		const WRITTEN = [
			(id) => `[${id}] 15 January 2024 10:30`,
			(id) => `${id}: 2024-01-15 10:30`,
			(id) => `[${id}]: 15.01.2024 10:30`,
			(id) => `${id.toLowerCase()} 10:30 15 Ocak 2024`,
		];
		expectRows(
			Object.entries(DATES).flatMap(([id, offset]) => [
				...WRITTEN.map((write) => [write(id), id, at(DAY, offset)]),
				// (Nepal has a time of its own)
				...WRITTEN.map((write) => [write(id), 'Asia/Kathmandu', INVALID]),
				// a date is the same in every timezone
				[`[${id}] 15 January 2024`, 'UTC', `${DAY}T00:00:00.000Z`],
			]),
		);
		const NONE = ['Etc/GMT+13', 'Etc/GMT-15', 'GMT1', 'EST5', 'EST6EDT', 'PST8PDT9', 'x EST5EDT'];
		expectRows(NONE.map((id) => [`[${id}] 15 January 2024 10:30`, 'UTC', INVALID]));
	});

	test('apostrophes in the names of Intl', () => {
		// "hora d’estiu d’Europa central", in Catalan (or "d’estiu del Centre d’Europa")
		const name = new Intl.DateTimeFormat('ca', { timeZone: 'Europe/Madrid', timeZoneName: 'long' })
			.formatToParts(Date.UTC(2024, 6, 15))
			.find(({ type }) => type === 'timeZoneName').value;
		expect(name).toMatch(/d[’']estiu /);
		const summer = ["'", '\u2018', '\u2019', '\u02bb', '\u02bc'].map((sign) => name.replace(/[’']/g, sign));
		expectRows(
			summer.flatMap((text) => [
				[`2024-07-15 10:30 (${text})`, 'Europe/Madrid', at('2024-07-15', 120)],
				[`2024-07-15 10:30 (${text})`, 'Asia/Kathmandu', INVALID],
			]),
		);
	});
});

describe('words in front of "time"', () => {
	test('what is a city or an island for the IANA database as well, but hardly meant as one', () => {
		const WORDS =
			'local start end arrival departure boarding opening closing meeting estimated exact server system center christmas easter oral reunion wake';
		const rows = WORDS.split(' ').flatMap((word) => [word, word[0].toUpperCase() + word.slice(1)]);
		expectRows(rows.map((word) => [`2024-01-15 10:30 (${word} time)`, 'Asia/Kathmandu', at('2024-01-15', 345)]));
		// (the others are: Pacific/Easter and Pacific/Wake have a city next to them)
		expectRows(['Tahiti', 'Hobart', 'Honolulu'].map((place) => [`2024-01-15 10:30 (${place} time)`, 'Asia/Kathmandu', INVALID]));
	});

	test('the names of Windows, Rails and people in the United States', () => {
		const NAMES = {
			'America/New_York': [
				'Eastern Time (US & Canada)',
				'US Eastern Time',
				'Eastern Time',
				'Eastern Time Zone',
				'Eastern Standard Time',
				'eastern time',
			],
			'America/Denver': ['Mountain Time (US & Canada)', 'US Mountain Time', 'Mountain Time Zone', 'Denver local time', 'Denver time'],
			UTC: ['Coordinated Universal Time', 'Universal Time', 'Greenwich Mean Time', 'universal time'],
		};
		const OFFSETS = { 'America/New_York': -300, 'America/Denver': -420, UTC: 0 };
		expectRows(
			Object.entries(NAMES).flatMap(([timezone, names]) =>
				names.flatMap((name) => [
					[`2024-01-15 10:30 (${name})`, timezone, at('2024-01-15', OFFSETS[timezone])],
					[`2024-01-15 10:30 (${name})`, 'Asia/Kathmandu', INVALID],
				]),
			),
		);
	});

	test('cities and countries that Intl or its list of timezones calls otherwise', () => {
		const PLACES = [
			['Beijing time', 'Asia/Shanghai', 480],
			['Ho Chi Minh City time', 'Asia/Bangkok', 420],
			['Kathmandu time', 'Asia/Kathmandu', 345],
			['Kolkata time', 'Asia/Kolkata', 330],
			['Kyiv time', 'Europe/Kyiv', 120],
			['Yangon time', 'Asia/Yangon', 390],
			['Korea time', 'Asia/Seoul', 540],
			['Turkey time', 'Europe/Istanbul', 180],
			['UK time', 'Europe/London', 0],
		];
		expectRows(
			PLACES.flatMap(([name, timezone, offset]) => [
				[`2024-01-15 10:30 (${name})`, timezone, at('2024-01-15', offset)],
				[`2024-01-15 10:30 (${name.toLowerCase()})`, timezone, at('2024-01-15', offset)],
				[`2024-01-15 10:30 (${name})`, 'America/Lima', INVALID],
			]),
		);
	});

	test('certainly a timezone, though nobody can say which one', () => {
		const NAMES = [
			'W. Europe Standard Time',
			'Xyz Standard Time',
			'Xyz Daylight Time',
			'Xyz Summer Time',
			'XYZ STANDARD TIME',
			'XYZ DAYLIGHT TIME',
			'XYZ SUMMER TIME',
			'hora estándar de Xyz',
			'Hora estàndard de Xyz',
			"hora estàndard d'Xyz",
			'hora estàndard del centre de Xyz',
			'hora de verano de Xyz',
			"hora d'estiu de Xyz",
			"hora d'estiu d'Xyz",
			'Xyz ordu estandarra',
			'Xyz udako ordua',
			'Xyz standart vaqti',
			'Xyz yozgi vaqti',
			'Xyz kunduzgi vaqti',
			'Хйз стандарт вақти',
			'Хйз ёзги вақти',
			'Хйз кундузги вақти',
			'Хйз стандарт цаг',
			'Хйз зуны цаг',
			'Хйз стандартлӑ вӑхӑчӗ',
			'Хйз ҫуллахи вӑхӑчӗ',
		];
		expectRows(NAMES.map((name) => [`2024-01-15 10:30 (${name})`, 'Asia/Kathmandu', INVALID]));
		// a sentence with these words is a remark
		const REMARKS = [
			'Local Standard Time',
			'in Summer Time',
			'standard time',
			'hora de llegada',
			'hora estimada',
			'xyz ordu estandarra',
			'Xyz vaqti',
		];
		expectRows(REMARKS.map((name) => [`2024-01-15 10:30 (${name})`, 'Asia/Kathmandu', at('2024-01-15', 345)]));
	});
});

// ("Hora d’estiu britànica" is "Hora d’estiu del Regne Unit" since CLDR 49. An engine without the names of both languages knows as little of the old one)
test('a name of another version of Intl with an adjective is certainly a timezone, too', () => {
	const giveBack = engineWithLanguages((tag) => (/^(?:ca|es)\b/.test(tag) ? undefined : tag), 'en');
	try {
		const names = [
			'Hora d’estiu britànica',
			"hora d'estiu britànica",
			'Hora estàndard britànica',
			'hora de verano británica',
			'hora estándar británica',
		];
		expectRows(names.map((name) => [`2024-01-15 10:30 (${name})`, 'Asia/Kathmandu', INVALID]));
		// (who or what is British is none)
		const remarks = ['hora del te britànica', 'hora británica', 'hora de verano'];
		expectRows(remarks.map((name) => [`2024-01-15 10:30 (${name})`, 'Asia/Kathmandu', at('2024-01-15', 345)]));
	} finally {
		giveBack();
	}
});

test('more than eight different remarks are no date, the same one can be there as often as it wants', () => {
	const remarks = Array.from({ length: 9 }, (_, i) => `(${'abcdefghi'[i]}x)`);
	expectRows([
		[`2024-01-15 10:30 ${remarks.slice(0, 8).join(' ')}`, 'UTC', at('2024-01-15', 0)],
		[`2024-01-15 10:30 ${remarks.join(' ')}`, 'UTC', INVALID],
		[`2024-01-15 10:30 ${remarks.slice(0, 8).join(' ')} (hx)`, 'UTC', at('2024-01-15', 0)],
	]);
});
