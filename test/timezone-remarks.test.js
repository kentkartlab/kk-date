const { describe, test, expect, beforeEach, afterEach, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { hasChuvashNameNotRead } = require('./helpers/names-not-read');
const { runInZone } = require('./helpers/run-in-zone');

// "09:05 (CET)", "9:05:07 (hora estándar de Europa central)", "UTC 2024-01-05 09:05": Date skips these timezones and reads 09:05 in
// the one of the system. kk-date reads such a text only where it is right anyway. The expected instants are those Intl has printed,
// or those of the data of moment-timezone.
const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

beforeEach(() => {
	kk_date.config({ timezone: 'UTC', locale: 'en', strict: false });
});
afterAll(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en', strict: false });
	kk_date.caching({ status: false });
});

// In these languages Intl writes the timezone between parentheses. (And English, because of Date#toString().)
const LANGUAGES = ['ca', 'cv', 'es', 'eu', 'fa', 'hr', 'mn', 'ps', 'uz', 'uz-Cyrl'];
const ALL = [...LANGUAGES, 'en'];
const ZONES = Intl.supportedValuesOf('timeZone').concat('UTC');
const WINTER = Date.UTC(2024, 0, 5, 9, 5, 7);
const SUMMER = Date.UTC(2024, 6, 18, 14, 15, 16);
// Abbreviations that are something else as well: IST is also the airport of Istanbul, and the actual time in German
const NOT_CERTAIN = ['IST', 'CAT', 'EAT', 'WAT', 'WEST', 'WET', 'WIT'];

function read(text, options) {
	try {
		return new kk_date(text, options).getTime();
	} catch (error) {
		return error.message;
	}
}

const nameOf = (language, timeZone, date) =>
	new Intl.DateTimeFormat(language, { timeZone, timeZoneName: 'long', calendar: 'gregory' })
		.formatToParts(date)
		.find((part) => part.type === 'timeZoneName').value;
const clockOf = (timeZone, date) => new Intl.DateTimeFormat('sv', { dateStyle: 'short', timeStyle: 'medium', timeZone }).format(date);

// what "2024-01-05 09:05 (…)" is in Kathmandu (+05:45), when the remark is skipped
const SKIPPED = Date.UTC(2024, 0, 5, 3, 20);
const inKathmandu = (remarks) => {
	kk_date.config({ timezone: 'Asia/Kathmandu' });
	return remarks.map((remark) => `${remark}: ${read(`2024-01-05 09:05 (${remark})`)}`);
};
const all = (remarks, result) => remarks.map((remark) => `${remark}: ${result}`);

describe('the names Intl gives the timezones', () => {
	test('in the timezone they name, the text is that instant', () => {
		const wrong = [];
		ZONES.forEach((timezone, index) => {
			kk_date.config({ timezone });
			for (const language of [ALL[index % ALL.length], ALL[(index + 4) % ALL.length], 'es']) {
				for (const instant of [WINTER, SUMMER]) {
					const text = `${clockOf(timezone, instant)} (${nameOf(language, timezone, instant)})`;
					if (read(text, { strict: true }) !== instant) {
						wrong.push(`${timezone}: ${text}`);
					}
				}
			}
		});
		expect(wrong).toEqual([]);
	});

	test('in another one it is no date, in no language', () => {
		kk_date.config({ timezone: 'Pacific/Marquesas' }); // (it shares its offset with no other timezone)
		const skipped = [];
		let count = 0;
		for (const language of ALL) {
			const names = new Set(
				ZONES.filter((zone) => zone !== 'Pacific/Marquesas').flatMap((zone) => [nameOf(language, zone, WINTER), nameOf(language, zone, SUMMER)]),
			);
			for (const name of names) {
				// (some have no name but an offset, which can be read)
				if (/^\W?(?:GMT|UTC|[+-])/.test(name)) {
					continue;
				}
				count++;
				const result = read(`2024-01-05 09:05 (${name})`);
				if (result !== 'Invalid Date') {
					skipped.push(`${language} ${name}: ${result}`);
				}
			}
		}
		expect(skipped).toEqual([]);
		expect(count).toBeGreaterThan(1500);
	});

	test.each(['full', 'long'])('whole texts of Intl are never another instant (%s)', (timeStyle) => {
		const wrong = [];
		let right = 0;
		for (const language of LANGUAGES) {
			kk_date.config({ locale: language });
			for (const timeZone of ZONES) {
				const formatter = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle, timeZone, calendar: 'gregory' });
				for (const instant of [WINTER, SUMMER]) {
					const text = formatter.format(instant);
					const result = read(text);
					right += result === instant ? 1 : 0;
					if (typeof result === 'number' && result !== instant && !(language === 'cv' && hasChuvashNameNotRead(text))) {
						wrong.push(`${language} ${timeZone} ${text}: ${new Date(result).toISOString()}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(right).toBeGreaterThan(100);
	});

	// "hora de la montaña" and "hora de Europa del Este" are only names in America, and only for a timezone at any time of the year
	test('the names in the Spanish of America', () => {
		const names = new Map();
		for (const zone of ZONES) {
			const parts = new Intl.DateTimeFormat('es-419', { timeZone: zone, timeZoneName: 'longGeneric' }).formatToParts(WINTER);
			const name = parts.find(({ type }) => type === 'timeZoneName').value;
			names.set(name, [...(names.get(name) ?? []), zone]);
		}
		const inSpain = new Set(ZONES.map((zone) => nameOf('es', zone, WINTER)));
		const own = [...names].filter(([name]) => name.startsWith('hora ') && !inSpain.has(name));
		expect(own.map(([name]) => name)).toEqual(expect.arrayContaining(['hora de la montaña', 'hora de Europa del Este']));
		const wrong = [];
		for (const [name, zones] of own) {
			for (const [timezone, expected] of [
				['Pacific/Marquesas', zones.includes('Pacific/Marquesas') ? Date.UTC(2024, 0, 5, 18, 35) : 'Invalid Date'],
				[zones[0], new kk_date('2024-01-05 09:05', { timezone: zones[0] }).getTime()],
			]) {
				const result = read(`2024-01-05 09:05 (${name})`, { timezone });
				if (result !== expected) {
					wrong.push(`${name} in ${timezone}: ${result}, not ${expected}`);
				}
			}
		}
		expect(wrong).toEqual([]);
	});

	test('a program reads what it has printed in its own timezone', () => {
		for (const [language, timezone] of [
			['es', 'Europe/Madrid'],
			['es', 'America/Bogota'],
			['hr', 'Europe/Zagreb'],
			['mn', 'Asia/Ulaanbaatar'],
			['uz', 'Asia/Tashkent'],
			['uz-Cyrl', 'Asia/Tashkent'],
		]) {
			kk_date.config({ locale: language, timezone });
			for (const instant of [WINTER, SUMMER]) {
				const text = new Date(instant).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'full', timeZone: timezone });
				expect(`${text}: ${read(text)}`).toBe(`${text}: ${instant}`);
			}
		}
		kk_date.config({ locale: 'es', timezone: 'Europe/Madrid' });
		expect(read('5 ene 2024, 10:05:07 (hora estándar de Europa central)')).toBe(WINTER);
	});

	test('the summer time is not the standard time', () => {
		kk_date.config({ timezone: 'Europe/Madrid' });
		expect(read('2024-01-05 10:05 (hora de verano de Europa central)')).toBe('Invalid Date');
		expect(read('2024-07-18 10:05 (hora de verano de Europa central)')).toBe(Date.UTC(2024, 6, 18, 8, 5));
		expect(read('2024-07-18 10:05 (hora de Europa central)')).toBe(Date.UTC(2024, 6, 18, 8, 5)); // (both of them)
		expect(read('2024-07-18 10:05 (Central European Standard Time)')).toBe('Invalid Date');
	});

	test('spaces, apostrophes, small letters and signs that cannot be seen make no difference', () => {
		kk_date.config({ timezone: 'Europe/Madrid' });
		const name = nameOf('ca', 'Europe/Madrid', WINTER); // ("Hora estàndard d’Europa central" in most versions)
		expect(name).toMatch(/^\S+ \S+ .*’/);
		const spellings = [name, name.replace('’', "'"), name.replace(/ /g, '  '), ` ${name.toLowerCase()} `, `\u200e${name.replace(/ /g, '\u00a0')}`];
		expect(new Set(spellings).size).toBe(5);
		for (const spelling of spellings) {
			expect(`${spelling}: ${read(`2024-01-05 10:05 (${spelling})`)}`).toBe(`${spelling}: ${Date.UTC(2024, 0, 5, 9, 5)}`);
		}
	});

	test('a name Intl does not have, of a country with the same time all year', () => {
		const text = '2024-08-23 10:30 (Turkey Standard Time)';
		expect(read(text, { timezone: 'Europe/Istanbul' })).toBe(Date.UTC(2024, 7, 23, 7, 30));
		expect(read(text)).toBe('Invalid Date');
		// ("standard" excludes the summer where there is one)
		expect(read('2024-08-23 10:30 (Greece Standard Time)', { timezone: 'Europe/Athens' })).toBe('Invalid Date');
	});

	test('as Ruby on Rails, Windows and people write it', () => {
		for (const [name, timezone] of [
			['Eastern Time (US & Canada)', 'America/New_York'],
			['Eastern Time Zone', 'America/New_York'],
			['US Eastern Time', 'America/New_York'],
			['Pacific Time (US & Canada)', 'America/Los_Angeles'],
			['Atlantic Time (Canada)', 'America/Halifax'],
			['Brasilia Time', 'America/Sao_Paulo'],
			['Argentina Time', 'America/Argentina/Buenos_Aires'],
			['Korea Standard Time', 'Asia/Seoul'],
			['Tokyo Standard Time', 'Asia/Tokyo'],
			['hora local de Colombia', 'America/Bogota'],
			['Coordinated Universal Time', 'UTC'],
			['Universal Time', 'UTC'],
			['Coordinated Universal Time', 'Atlantic/Reykjavik'],
		]) {
			for (const day of ['2024-01-05', '2024-07-05']) {
				const text = `${day} 09:05 (${name})`;
				expect(`${text}: ${read(text, { timezone })}`).toBe(`${text}: ${moment.tz(`${day} 09:05`, timezone).valueOf()}`);
				expect(`${text}: ${read(text, { timezone: 'Asia/Kathmandu' })}`).toBe(`${text}: Invalid Date`);
			}
		}
	});

	test('one that several timezones have, but not at every time', () => {
		// Panama has no summer time, Moscow and Samara had other times for some years
		expect(read('2020-10-12 02:30 (Eastern Daylight Time)', { timezone: 'America/Rio_Branco' })).toBe('Invalid Date');
		expect(read('1990-06-05 15:30 (Western European Summer Time)', { timezone: 'Africa/Accra' })).toBe('Invalid Date');
		expect(read('2023-08-23 10:30 (East Kazakhstan Time)', { timezone: 'UTC' })).toBe('Invalid Date'); // (its name until 2024)
		expect(read('2024-01-05 09:05 (hora de Moscú)', { timezone: 'Europe/Samara' })).toBe('Invalid Date');
		expect(read('2024-01-05 09:05 (hora de Moscú)', { timezone: 'Europe/Moscow' })).toBe(Date.UTC(2024, 0, 5, 6, 5));
		// a name of London in the summer, which has "GMT" in it on Windows
		expect(read('2024-07-05 09:05 (GMT Daylight Time)')).toBe('Invalid Date');
		// Santarém has had the time of Brasilia since 2008, Fort Nelson that of the mountains since 2015
		expect(read('1990-02-14 14:05 (Brasilia Standard Time)', { timezone: 'America/Santarem' })).toBe('Invalid Date');
		expect(read('2009-11-07 03:00 (Mountain Standard Time)', { timezone: 'America/Fort_Nelson' })).toBe('Invalid Date');
	});

	test('one that more timezones had in the past: those that have it today count', () => {
		for (const [name, timezone] of [
			['Central Time', 'America/Mexico_City'],
			['Central Time', 'Pacific/Galapagos'], // (at -06:00. Cancún had this name as well, and is at -05:00 now)
			['hora central', 'America/Mexico_City'],
			['Moskva vaqti', 'Europe/Moscow'],
			['moskovsko vrijeme', 'Europe/Moscow'],
			['hora de Moscú', 'Europe/Moscow'],
		]) {
			expect(`${name}: ${read(`2024-01-05 09:05 (${name})`, { timezone })}`).toBe(`${name}: ${moment.tz('2024-01-05 09:05', timezone).valueOf()}`);
			expect(`${name}: ${read(`2024-01-05 09:05 (${name})`)}`).toBe(`${name}: Invalid Date`);
		}
	});

	test('certainly a timezone, but Intl does not say which', () => {
		const windows = ['W. Europe Standard Time', 'Russian Standard Time', 'Romance Daylight Time'];
		// (one version of Intl writes the first, another one the second: a text can come from both)
		const versions = [
			'Hora estàndard del Centre d’Europa',
			'Hora estàndard d’Europa central',
			'hora estándar de África occidental',
			'Gʻarbiy Afrika standart vaqti',
		];
		const names = [...windows, ...versions];
		expect(inKathmandu(names)).toEqual(all(names, 'Invalid Date'));
	});

	test('the names of the countries of Latin America', () => {
		kk_date.config({ timezone: 'America/Denver', locale: 'es-MX' });
		const name = nameOf('es-MX', 'America/Denver', WINTER);
		expect(name).not.toBe(nameOf('es', 'America/Denver', WINTER));
		expect(read(`2024-01-05 02:05:07 (${name})`)).toBe(WINTER);
	});

	test('a name with parentheses of its own', () => {
		expect(inKathmandu(['Tog‘ standart vaqti (AQSH)', 'hora de Europa oriental (Egipto)', 'CET (Argel)', 'Central European Time (Spain)'])).toEqual(
			all(['Tog‘ standart vaqti (AQSH)', 'hora de Europa oriental (Egipto)', 'CET (Argel)', 'Central European Time (Spain)'], 'Invalid Date'),
		);
	});
});

describe('remarks that name no timezone', () => {
	test('they are skipped', () => {
		const remarks =
			'local time|Local Time|start time|Start Time|Arrival Time|Boarding Time|estimated time|time to be confirmed|last time|summer time|on time|Friday|Room 5|Istanbul|TBD|VIP|DRAFT|START|WESTERN|est.|hora local|hora estimada|Hora estimada|hora aproximada|hora de llegada|hora de llegada a Madrid|Hora de Llegada|hora de inicio|hora por confirmar|hora límite|horario de apertura|lokalno vrijeme|mjesno vrijeme|procijenjeno vrijeme|vrijeme dolaska|vrijeme nije potvrđeno|lokalno vreme|mahalliy vaqt|орон нутгийн цаг|Орон нутгийн цаг|yerel saat|tahmini|Ortszeit|heure locale|ora locale|1 hora|2 цаг|Tokiko ordua|به وقت محلی|سیمه ځايي وخت|Hora de Embarque|Hora del Evento|Hora de Registro|الوقت المحلي|مقامی وقت|سر وقت|موقت|وقت شروع|Boshlanish vaqti|Hasiera ordua|sistemsko vrijeme|zimsko vrijeme|ljetno vrijeme|local summer time|local standard time|in summer time|not daylight time|West African Time|East Coast time|Yes/No|Europe/Nowhere|West Ham, time tbc|East wing|Easter Time|Center time|prayer time|Christmas time|Wake time|End of summer time|Back to standard time|+10 MIN|+5 min|+1 DAY|DAY +1|ETA +5|+100 EUR|GATE +2|SGT Miller|IST-HKT|Gate 5, Berlin, CET|Berlin, gate, CET|Tor, WEST|Go, WEST|SOLL (IST)|EST +1|Horario de verano 2024|Horario de verano del museo|horario estándar de oficina|Horari d’estiu 2024|Hora de reunión|Hora de Reunión|hora de reunió|hora de verano local|ljetno radno vrijeme|letnje računanje vremena|lokalno ljetno vrijeme|Шинэ зуны цагийн хуваарь|bertako udako ordua|وقت عادی مسابقه|د ورځې وخت|not UTC|universal|ut|Ut|TZZ|local time, not UTC|UTC offset unknown|converted from UTC|04:20 Europe/Berlin|Berlin CET|New York (EST)|+0530 IST|+15|+30|-45|est|EST. DEPARTURE|EST ARRIVAL|07:05 UTC|10:05 CET|03:20 GMT+0'.split(
				'|',
			);
		expect(inKathmandu(remarks)).toEqual(all(remarks, SKIPPED));
	});

	test('ordinary words never are, except cities and countries in front of "time"', () => {
		kk_date.config({ timezone: 'Pacific/Marquesas' });
		const local = Date.UTC(2024, 0, 5, 18, 35);
		const isTaken = (text) => read(text) !== local;
		const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
		// (a second month in front of a date makes it none)
		const months = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
		const all3 = letters.flatMap((a) => letters.flatMap((b) => letters.map((c) => `${a}${b}${c}`)));
		const codes = all3.filter((code) => !months.includes(code));
		expect(codes.filter((code) => isTaken(`${code}: 2024-01-05 09:05`))).toEqual(['CET', 'EET', 'GMT', 'MEZ', 'UTC']);
		expect(codes.filter((code) => isTaken(`2024-01-05 09:05 (${code})`)).join(' ')).toBe(
			'ADT AST BST CDT CET CST EDT EET EST GMT GST HDT HKT HST IDT JST KST MDT MEZ MSD MSK MST NDT NST PDT PKT PST SGT SST TRT UTC WIB',
		);
		expect(codes.filter((code) => isTaken(`2024-01-05 09:05 (+5 ${code})`))).toEqual([]);
	});

	test('nor does a very long one', () => {
		expect(read(`2024-01-05 09:05 (${'hora de '.repeat(20)}Madrid)`)).toBe(Date.UTC(2024, 0, 5, 9, 5));
	});
});

describe('abbreviations', () => {
	// all of the IANA database since 1990, with the offsets they had
	const known = new Map();
	for (const zone of moment.tz.names()) {
		for (let year = 1990; year < 2024; year++) {
			for (const month of [0, 6]) {
				const date = moment.tz(Date.UTC(year, month, 5, 9, 5), zone);
				// (the data of the engine can be older or newer: Manila had no summer time in 1990 until 2024b)
				if (/^[A-Z]/i.test(date.zoneAbbr()) && clockOf(zone, date.valueOf()) === date.format('YYYY-MM-DD HH:mm:ss')) {
					known.set(`${zone} ${date.zoneAbbr()} ${date.utcOffset()}`, date);
				}
			}
		}
	}

	test('in the timezone that has them, the text is that instant', () => {
		const wrong = [];
		for (const [key, date] of known) {
			kk_date.config({ timezone: key.split(' ')[0] });
			const text = date.format('YYYY-MM-DD HH:mm (z)');
			if (read(text) !== date.valueOf()) {
				wrong.push(`${key} ${text}: ${read(text)}`);
			}
		}
		expect(wrong).toEqual([]);
		expect(known.size).toBeGreaterThan(500);
	});

	test('in another one it is no date, or it is read as the timezone it names', () => {
		const every = new Set([...known.values()].map((date) => date.zoneAbbr()));
		expect([...every]).toEqual(expect.arrayContaining(NOT_CERTAIN));
		const names = [...every].filter((name) => !/^(?:UTC|GMT|[ECMP][SD]T)$/.test(name) && !NOT_CERTAIN.includes(name));
		expect(names.length).toBeGreaterThan(30);
		expect(names).toEqual(expect.arrayContaining(['CET', 'CEST', 'BST', 'JST', 'MSK', 'ChST']));
		const others = ['MEZ', 'MESZ', 'TRT', 'МСК', 'SGT', 'Berlin, CET', 'CET, Berlin', 'CET/MEZ', 'CET time'];
		expect(inKathmandu([...names, ...others])).toEqual(all([...names, ...others], 'Invalid Date'));
		// ("TSİ" is what Intl writes for "GMT+3" in Turkish)
		const certain = { EST: 5, EDT: 4, CST: 6, CDT: 5, MST: 7, MDT: 6, PST: 8, PDT: 7, TSİ: -3 };
		expect(inKathmandu(Object.keys(certain))).toEqual(
			Object.entries(certain).map(([name, hours]) => `${name}: ${Date.UTC(2024, 0, 5, 9 + hours, 5)}`),
		);
	});

	// (Intl in German, Russian and Basque, Java, and what people write in Turkey and in Singapore)
	test('those of others than the IANA database', () => {
		for (const [name, timezone, text, offset] of [
			['MEZ', 'Europe/Berlin', '2024-01-05', 60],
			['MESZ', 'Europe/Berlin', '2024-07-05', 120],
			['МСК', 'Europe/Moscow', '2024-01-05', 180],
			['TRT', 'Europe/Istanbul', '2024-01-05', 180],
			['TSİ', 'Europe/Istanbul', '2024-01-05', 180],
			['SGT', 'Asia/Singapore', '2024-01-05', 480],
			['GST', 'Asia/Dubai', '2024-01-05', 240],
			['HAST', 'Pacific/Honolulu', '2024-01-05', -600],
			['HADT', 'America/Adak', '2024-07-05', -540],
			['AST', 'Asia/Riyadh', '2024-01-05', 180],
			['PST', 'Asia/Manila', '2024-01-05', 480],
		]) {
			const result = read(`${text} 09:05 (${name})`, { timezone });
			expect(`${name}: ${result}`).toBe(`${name}: ${Date.parse(`${text}T09:05Z`) - offset * 60000}`);
		}
	});

	test('one with several meanings has the others only where they are used', () => {
		const at = (timezone, text) => read(text, { timezone });
		const day = (hour) => Date.UTC(2024, 0, 5, hour, 5);
		expect(at('Asia/Shanghai', '2024-01-05 09:05 (CST)')).toBe(day(1));
		expect(at('America/Havana', '2024-01-05 09:05 (CST)')).toBe(day(14));
		expect(at('America/Chicago', '2024-01-05 09:05 (CST)')).toBe(day(15));
		expect(at('Asia/Singapore', '2024-01-05 09:05 (CST)')).toBe(day(15)); // (the offset of China, but not China)
		expect(at('Asia/Riyadh', '2024-01-05 09:05 (AST)')).toBe(day(6));
		expect(at('America/Halifax', '2024-01-05 09:05 (AST)')).toBe(day(13));
		expect(at('Africa/Nairobi', '2024-01-05 09:05 (AST)')).toBe('Invalid Date');
	});

	// The first timezone that asked decided for all others: "(CST)" was the time of Chicago in Shanghai then
	test('nor does the cache keep its meaning for another timezone', () => {
		const ZONES = [
			'UTC',
			'America/Chicago',
			'Asia/Shanghai',
			'America/Havana',
			'Asia/Manila',
			'Asia/Riyadh',
			'America/Halifax',
			'America/Los_Angeles',
		];
		const texts = ['CST', 'PST', 'AST', 'CST/CDT'].flatMap((name) => [
			`2024-01-05 09:05 (${name})`,
			`(${name}) 2024-01-05 09:05`,
			`5 January 2024 09:05 (${name})`,
		]);
		const expected = new Map(texts.map((text) => [text, ZONES.map((timezone) => read(text, { timezone }))]));
		expect(new Set(expected.get('2024-01-05 09:05 (CST)')).size).toBeGreaterThan(2);
		kk_date.caching({ status: true });
		try {
			for (const first of ZONES) {
				for (const text of texts) {
					kk_date.caching_flush();
					read(text, { timezone: first });
					expect([first, text, ...ZONES.map((timezone) => read(text, { timezone }))]).toEqual([first, text, ...expected.get(text)]);
				}
			}
		} finally {
			kk_date.caching({ status: false });
		}
	});

	test('those that are something else as well are remarks: "(IST)" is also the airport of Istanbul', () => {
		expect(inKathmandu(NOT_CERTAIN)).toEqual(all(NOT_CERTAIN, SKIPPED));
		expect(read('2024-01-05 09:05 (IST)', { timezone: 'Europe/Istanbul' })).toBe(Date.UTC(2024, 0, 5, 6, 5));
		expect(read('2024-01-05 09:05 (IST)', { timezone: 'Asia/Kolkata' })).toBe(Date.UTC(2024, 0, 5, 3, 35));
	});

	test('with the words that are used for a timezone', () => {
		const remarks = [
			'hora CET',
			'in CET',
			'all times CET',
			'Berlin, CET',
			'CET, Berlin',
			'CET timezone',
			'TZ: CET',
			'hora EST',
			'CET/CEST',
			'EST/EDT',
		];
		expect(inKathmandu(remarks)).toEqual(all(remarks, 'Invalid Date'));
		// (both of a timezone: one of them is that of the date)
		for (const [name, timezone] of [
			['CET/CEST', 'Europe/Berlin'],
			['CEST/CET', 'Europe/Berlin'],
			['MEZ/MESZ', 'Europe/Berlin'],
			['EST/EDT', 'America/New_York'],
			['GMT/BST', 'Europe/London'],
		]) {
			for (const day of ['2024-01-05', '2024-07-05']) {
				expect(`${name} ${day}: ${read(`${day} 09:05 (${name})`, { timezone })}`).toBe(
					`${name} ${day}: ${moment.tz(`${day} 09:05`, timezone).valueOf()}`,
				);
			}
		}
	});

	test('in small letters, but "est" can be an estimate', () => {
		expect(inKathmandu(['cet', 'cet/cest', 'berlin, cet'])).toEqual(all(['cet', 'cet/cest', 'berlin, cet'], 'Invalid Date'));
		expect(inKathmandu(['pst', 'edt', 'est'])).toEqual([
			`pst: ${Date.UTC(2024, 0, 5, 17, 5)}`,
			`edt: ${Date.UTC(2024, 0, 5, 13, 5)}`,
			`est: ${SKIPPED}`,
		]);
	});
});

describe('offsets, ids and places', () => {
	test('an offset with other words, digits and signs', () => {
		const remarks = [
			'Istanbul, UTC+3',
			'UTC+3, Istanbul',
			'GMT+03:00 Istanbul',
			'all times UTC',
			'UTC time',
			'UTC + 3',
			'TZ: UTC',
			'Coordinated Universal Time',
			'Greenwich Mean Time',
			'GMT–5',
			'GMT+۳',
			'\u200e+۳ گرینویچ',
			'گرینویچ',
			'+3',
		];
		expect(inKathmandu(remarks)).toEqual(all(remarks, 'Invalid Date'));
		// other signs of ASCII than the keyboard has: a minus, a hyphen without a break, and the full width of Chinese and Japanese
		const signs = ['GMT-5', 'GMT−5', 'GMT‑5', 'GMT－５', 'ＧＭＴ－５'];
		expect(inKathmandu(signs)).toEqual(all(signs, Date.UTC(2024, 0, 5, 14, 5)));
		const here = ['UTC+5:45', 'UTC+05:45', '+0545', 'Nepal, GMT+5:45', 'GMT+۵:۴۵', '\u200e+۵:۴۵ گرینویچ'];
		expect(inKathmandu(here)).toEqual(all(here, SKIPPED));
	});

	test('ids of the IANA database, in capital and small letters, with a space as well', () => {
		const spellings = (id) => [id, id.toLowerCase(), id.toUpperCase(), id.replace(/_/g, ' ')];
		const wrong = [];
		ZONES.filter((id) => id.includes('/')).forEach((id, index) => {
			for (const spelling of [...new Set(spellings(id))]) {
				const text = index % 2 === 0 ? `2024-01-05 09:05 (${spelling})` : `${spelling} 2024-01-05 09:05`;
				const here = read(text, { timezone: id, strict: true });
				const elsewhere = read(text, { timezone: 'Pacific/Marquesas', strict: true });
				const expected = id === 'Pacific/Marquesas' ? here : 'Invalid Date';
				if (here !== moment.tz('2024-01-05 09:05', id).valueOf() || elsewhere !== expected) {
					wrong.push(`${text}: ${here}, ${elsewhere}`);
				}
			}
		});
		expect(wrong).toEqual([]);
	});

	test('an offset that does not exist is that of no place, in every spelling', () => {
		const offsets = ['UTC+00:60', 'UTC +00:60', 'UTC + 00:60', 'GMT +0060', 'gmt+0060', '+00:60', '+0060', 'Berlin, UTC+00:60', 'UTC+00:60 Berlin'];
		for (const strict of [false, true]) {
			expect(offsets.map((offset) => `${offset}: ${read(`2024-01-05 09:05 (${offset})`, { timezone: 'Europe/Berlin', strict })}`)).toEqual(
				all(offsets, 'Invalid Date'),
			);
		}
		const right = ['UTC+01:00', 'UTC +01:00', 'UTC + 01:00', 'GMT +0100', '+01:00', 'Berlin, UTC+1'];
		expect(right.map((offset) => read(`2024-01-05 09:05 (${offset})`, { timezone: 'Europe/Berlin', strict: true }))).toEqual(
			right.map(() => Date.UTC(2024, 0, 5, 8, 5)),
		);
		expect(read('2024-01-05 09:05 (UTC +3)', { timezone: 'Europe/Berlin' })).toBe(Date.UTC(2024, 0, 5, 6, 5));
	});

	// Until 24 August 2024 no timezone was further from UTC than 14 hours, and none is today. "+15:00" was a remark, though "GMT+15" was none
	test('nor is one of more than 14 hours, in every spelling', () => {
		const offsets = [
			'+15:00',
			'-15:00',
			'+14:01',
			'+14:59',
			'+24:00',
			'+99:59',
			'UTC+15:00',
			'UTC+15',
			'GMT-15:30',
			'Z+15:00',
			'Berlin, +15:00',
			'+15:00, Berlin',
		];
		const others = ['−15:00', '＋15:00', ' +15:00 ', 'TZ: +15:00'];
		const all14 = [...offsets, ...others];
		for (const strict of [false, true]) {
			for (const textOf of [
				(remark) => `2024-01-05 09:05 (${remark})`,
				(remark) => `(${remark}) 2024-01-05 09:05`,
				(remark) => `5 January 2024 (${remark}) 09:05`,
			]) {
				const texts = all14.map(textOf);
				expect(texts.map((text) => `${text}: ${read(text, { timezone: 'Europe/Berlin', strict })}`)).toEqual(
					texts.map((text) => `${text}: Invalid Date`),
				);
			}
		}
		expect(read('2024-01-05 09:05 (+14:00)')).toBe(Date.UTC(2024, 0, 4, 19, 5));
		expect(read('2024-01-05 09:05 (-12:00)')).toBe(Date.UTC(2024, 0, 5, 21, 5));
		// without a colon it is a number like any other, and without a time there is nothing to read in another timezone
		const remarks = ['+15', '+25', '-30', '+1500', '+150:00', '+15:00 h delay'];
		expect(remarks.map((remark) => `${remark}: ${read(`2024-01-05 09:05 (${remark})`)}`)).toEqual(
			remarks.map((remark) => `${remark}: ${Date.UTC(2024, 0, 5, 9, 5)}`),
		);
		expect(read('2024-01-05 (+15:00)')).toBe(Date.UTC(2024, 0, 5));
	});

	test('in every spelling, with the signs that can be around them', () => {
		const names = [
			...[
				'Europe/Berlin',
				'America/New_York',
				'America/St_Johns',
				'UTC',
				'GMT',
				'UTC+3',
				'UTC+03:00',
				'GMT-0530',
				'CET',
				'JST',
				'CET/CEST',
				'Berlin, CET',
			],
			...['London time', 'India Time', 'Central European Standard Time', 'Eastern Time (US & Canada)', 'British Summer Time', 'Greenwich Mean Time'],
			...[
				'hora estándar de Europa central',
				'hora de Madrid',
				'srednjoeuropsko standardno vrijeme',
				'Markaziy Yevropa standart vaqti',
				'all times UTC',
				'UTC time',
			],
		];
		const spellings = {
			'small letters': (name) => name.toLowerCase(),
			'capital letters': (name) => name.toUpperCase(),
			'other white space': (name) => name.replace(/ /g, '\u00a0 '),
			'white space around': (name) => ` ${name} `,
			'a sign behind it': (name) => ['.', ',', ';', ':', '!'].map((sign) => name + sign),
			'signs around it': (name) => [`"${name}"`, `[${name}]`, `(${name})`, `= ${name}`, `- ${name} -`.slice(2)],
			'typographic signs': (name) => [name.replace(/-/g, '\u2212'), name.replace(/-/g, '–')],
			'white space around signs': (name) => [name.replace(/([+-])/g, ' $1 '), name.replace(/\//g, ' / ')],
			'white space instead of _': (name) => [name.replace(/_/g, ' '), name.replace(/_/g, '-')],
			'marks that cannot be seen': (name) => [`\u200e${name}`, `${name}\u200b`, `\ufeff${name}`],
			'the word for it': (name) => (/time/i.test(name) ? [] : [`TZ=${name}`, `tz: ${name}`, `Time zone: ${name}`]),
		};
		kk_date.config({ timezone: 'Pacific/Marquesas' });
		const local = Date.UTC(2024, 0, 5, 18, 35);
		const skipped = [];
		for (const name of names) {
			for (const [kind, spell] of Object.entries(spellings)) {
				for (const text of [spell(name)].flat()) {
					for (const strict of [false, true]) {
						if (read(`2024-01-05 09:05 (${text})`, { strict }) === local) {
							skipped.push(`${kind}: ${text}`);
						}
					}
				}
			}
		}
		expect(skipped).toEqual([]);
	});

	test('ids that do not exist, and those of links', () => {
		const remarks = ['Europe/Istanbul', 'America/Argentina/Buenos_Aires', 'US/Eastern', 'Etc/UTC', 'Etc/GMT+5'];
		expect(inKathmandu(remarks)).toEqual(all(remarks, 'Invalid Date'));
		expect(inKathmandu(['Asia/Kathmandu', 'Asia/Katmandu'])).toEqual(all(['Asia/Kathmandu', 'Asia/Katmandu'], SKIPPED));
		expect(read('2024-01-05 09:05 (Europe/Paris)', { timezone: 'Europe/Berlin' })).toBe(Date.UTC(2024, 0, 5, 8, 5));
		// next to a place, on both sides
		const places = ['Germany, Europe/Berlin', 'Europe/Berlin, Germany'];
		expect(inKathmandu(places)).toEqual(all(places, 'Invalid Date'));
		expect(places.map((place) => read(`2024-01-05 09:05 (${place})`, { timezone: 'Europe/Berlin' }))).toEqual(
			places.map(() => Date.UTC(2024, 0, 5, 8, 5)),
		);
	});

	test('cities and countries with the word "time", and cities in the names of other languages', () => {
		const remarks = [
			'London time',
			'New York Time',
			'São Paulo time',
			'India Time',
			'Egypt Time',
			'Alaska Time',
			'UK time',
			'Turkey time',
			'hora de Madrid',
			'hora local de Madrid',
			'Hora de Bogotá',
		];
		expect(inKathmandu(remarks)).toEqual(all(remarks, 'Invalid Date'));
		expect(inKathmandu(['Nepal Time', 'Kathmandu time', 'Kathmandu local time'])).toEqual(
			all(['Nepal Time', 'Kathmandu time', 'Kathmandu local time'], SKIPPED),
		);
		// (engines list the old ids of these cities; and the capital of China is none of the ids)
		const cities = ['Kathmandu time', 'Kolkata time', 'Kyiv time', 'Yangon time', 'Ho Chi Minh City time', 'Beijing time', 'Berlin local time'];
		expect(cities.map((city) => read(`2024-01-05 09:05 (${city})`, { timezone: 'America/Lima' }))).toEqual(cities.map(() => 'Invalid Date'));
		expect(read('2024-01-05 09:05 (London time)', { timezone: 'Europe/London' })).toBe(Date.UTC(2024, 0, 5, 9, 5));
		expect(read('2024-01-05 09:05 (UK time)', { timezone: 'Europe/London' })).toBe(Date.UTC(2024, 0, 5, 9, 5));
		expect(read('2024-01-05 09:05 (Turkey time)', { timezone: 'Europe/Istanbul' })).toBe(Date.UTC(2024, 0, 5, 6, 5));
		expect(read('2024-01-05 09:05 (hora de Madrid)', { timezone: 'Europe/Berlin' })).toBe(Date.UTC(2024, 0, 5, 8, 5));
	});
});

describe('where they are', () => {
	const PLACES = [
		'2024-01-05 (…) 09:05',
		'(…) 2024-01-05 09:05',
		'5 January 2024 (…) 09:05',
		'5 January 2024 09:05 (…)',
		'09:05 (…) 5 January 2024',
		'09:05 5 January 2024 (…)',
		'Time (…): 5 January 2024 09:05',
		'5 January 2024 09:05 (… ',
		'5 January 2024 09:05 (x) (…)',
		'5 January 2024 09:05 AM (…)',
		'5 Ocak 2024 09:05 (…)',
		'Friday, 5 January 2024 09:05 (…)',
	];
	const texts = (zone) => PLACES.map((place) => place.replace('…', zone));

	test('everywhere in a text with a time', () => {
		kk_date.config({ timezone: 'Asia/Tokyo' });
		for (const zone of ['CET', 'hora de Europa central', 'London time', 'Europe/Berlin', 'GMT+3 Istanbul']) {
			expect(texts(zone).filter((text) => read(text) !== 'Invalid Date')).toEqual([]);
		}
		kk_date.config({ timezone: 'Europe/Berlin' });
		for (const zone of ['CET', 'hora de Europa central', 'Europe/Berlin', 'UTC+1', 'x']) {
			expect(texts(zone).filter((text) => read(text) !== Date.UTC(2024, 0, 5, 8, 5))).toEqual([]);
		}
	});

	test('in front of the date without parentheses, as in the files of a server', () => {
		const lines = [
			'UTC 2024-01-05 09:05',
			'UTC: 2024-01-05 09:05:00',
			'Timestamp UTC 2024-01-05 09:05:00',
			'utc 5 Jan 2024 09:05',
			'GMT January 5, 2024 09:05',
			'UTC Time: 01/05/2024 09:05',
		];
		expect(lines.map((line) => read(line, { timezone: 'Europe/Istanbul' }))).toEqual(lines.map(() => 'Invalid Date'));
		expect(lines.map((line) => read(line))).toEqual(lines.map(() => Date.UTC(2024, 0, 5, 9, 5)));
		const others = [
			'CET 2024-01-05 09:05',
			'[CET] 2024-01-05 09:05',
			'UTC+3: 5 January 2024 09:05 (x)',
			'Europe/Istanbul 2024-01-05 09:05',
			'[Europe/Istanbul] 2024-01-05 09:05',
			'Utc 2024-01-05 09:05',
			'Gmt 2024-01-05 09:05',
			'gmt 2024-01-05 09:05',
			'UTC 2024-01-05 09:05 (gate 5)',
		];
		expect(others.map((line) => `${line}: ${read(line, { timezone: 'Asia/Tokyo' })}`)).toEqual(all(others, 'Invalid Date'));
	});

	test('in front of a comma, where a weekday can be', () => {
		for (const text of ['UTC, 5 January 2024 09:05', 'UTC, 5 Ocak 2024 09:05', 'Utc, 5 January 2024 09:05', 'UTC, January 5, 2024 09:05']) {
			for (const strict of [false, true]) {
				expect(`${text}: ${read(text, { timezone: 'Asia/Tokyo', strict })}`).toBe(`${text}: Invalid Date`);
			}
			expect(`${text}: ${read(text)}`).toBe(`${text}: ${Date.UTC(2024, 0, 5, 9, 5)}`);
		}
		expect(read('CET, 5 January 2024 09:05', { timezone: 'Asia/Tokyo' })).toBe('Invalid Date');
		// (next to a weekday, which a strict parse still checks: 5 January 2024 was a Friday)
		for (const front of ['UTC Friday,', 'Friday UTC', 'Europe/Berlin Friday', 'Fri, America/La Paz,']) {
			expect(`${front}: ${read(`${front} 5 January 2024 09:05`, { timezone: 'Asia/Tokyo' })}`).toBe(`${front}: Invalid Date`);
		}
		expect(read('UTC Friday, 5 January 2024 09:05', { strict: true })).toBe(Date.UTC(2024, 0, 5, 9, 5));
		expect(read('UTC Monday, 5 January 2024 09:05', { strict: true })).toBe('Invalid Date');
		expect(read('Europe/London Monday 5 January 2024 09:05', { strict: true })).toBe('Invalid Date');
		// (the month before the clocks change, and that after it)
		expect(read('CEST, 5 October 2024 09:05', { timezone: 'Europe/Berlin' })).toBe(Date.UTC(2024, 9, 5, 7, 5));
		expect(read('CET, 5 October 2024 09:05', { timezone: 'Europe/Berlin' })).toBe('Invalid Date');
		expect(read('CET, 5 November 2024 09:05', { timezone: 'Europe/Berlin' })).toBe(Date.UTC(2024, 10, 5, 8, 5));
		expect(read('Friday, 5 January 2024 09:05', { timezone: 'Asia/Tokyo' })).toBe(Date.UTC(2024, 0, 5, 0, 5));
	});

	test('labels are none, also those that look like a name or an abbreviation', () => {
		const labels =
			'Istanbul|Due|Friday|Arrival Time|Event Time|Last login|Report time|Kalkış|Hora de Registro|Hora de Emisión|Hora de Salida|Hora del Servidor|Horario de Atención|Fecha y Hora de Registro|Hora de Início|التاريخ والوقت|وقت الوصول|تاریخ اور وقت|وقت شروع|Boshlanish vaqti|Joriy vaqt|Эхлэх цаг|Hasiera ordua|Sistemsko vrijeme|IST|SOLL/IST|CAT|Z|EST|Est|EST. DEPARTURE|WEST|WET|GST|EDT|KST|SGT Smith|MSD Sharp|TRT Haber|BKK-HKT|Wake time|Christmas time|London time|Rolex GMT|Local time (not UTC)|Gate, CET|UTC, gate'.split(
				'|',
			);
		kk_date.config({ timezone: 'Asia/Kathmandu' });
		for (const strict of [false, true]) {
			expect(labels.map((label) => `${label}: ${read(`${label}: 2024-01-05 09:05`, { strict })}`)).toEqual(all(labels, SKIPPED));
		}
		expect(read('Est: 2024-01-05 09:05 (gate 5)')).toBe(SKIPPED);
	});

	test('without a time there is nothing to read in another timezone', () => {
		for (const text of ['2024-01-05 (CET)', '5 January 2024 (London time)', 'UTC 5 January 2024']) {
			expect(`${text}: ${read(text)}`).toBe(`${text}: ${Date.UTC(2024, 0, 5)}`);
		}
	});

	test('a timezone outside of the parentheses counts', () => {
		for (const text of [
			'2024-01-05 09:05 +03:00 (CET)',
			'5 January 2024 09:05 GMT+3 (London time)',
			'Fri Jan 05 2024 09:05:00 GMT+0300 (Central European Standard Time)',
		]) {
			expect(`${text}: ${read(text)}`).toBe(`${text}: ${Date.UTC(2024, 0, 5, 6, 5)}`);
		}
	});
});

describe('with the settings of kk-date', () => {
	test('a time that occurs twice: the abbreviation has to be that of the one that is chosen', () => {
		const berlin = (text, disambiguation) => read(text, { timezone: 'Europe/Berlin', ...(disambiguation && { disambiguation }) });
		expect(berlin('2024-10-27 02:30 (CEST)')).toBe(Date.UTC(2024, 9, 27, 0, 30));
		expect(berlin('2024-10-27 02:30 (CET)')).toBe('Invalid Date');
		expect(berlin('2024-10-27 02:30 (CET)', 'later')).toBe(Date.UTC(2024, 9, 27, 1, 30));
		expect(berlin('2024-10-27 02:30 (CEST)', 'later')).toBe('Invalid Date');
		expect(berlin('2024-10-27 02:30 (CET)', 'reject')).toMatch(/^Invalid Date/);
		// (UTC has neither such times nor skipped ones)
		expect(berlin('2024-10-27 02:30 (UTC)', 'reject')).toBe(Date.UTC(2024, 9, 27, 2, 30));
		expect(berlin('2024-03-31 02:30 (GMT+5)', 'reject')).toBe(Date.UTC(2024, 2, 30, 21, 30));
	});

	test('the cache does not keep a text for another timezone', () => {
		kk_date.caching({ status: true });
		const text = '2024-01-05 09:05 (CET)';
		kk_date.config({ timezone: 'Europe/Berlin' });
		expect([read(text), read(text)]).toEqual([Date.UTC(2024, 0, 5, 8, 5), Date.UTC(2024, 0, 5, 8, 5)]);
		kk_date.config({ timezone: 'Asia/Tokyo' });
		expect([read(text), read(text)]).toEqual(['Invalid Date', 'Invalid Date']);
		kk_date.config({ timezone: 'Europe/Paris' });
		expect(read(text)).toBe(Date.UTC(2024, 0, 5, 8, 5));
		// (a remark about something else is no reason not to keep it)
		const before = kk_date.caching_status().totalHits;
		expect([read('2024-01-05 09:05 (gate 5)'), read('2024-01-05 09:05 (gate 5)')]).toEqual([Date.UTC(2024, 0, 5, 8, 5), Date.UTC(2024, 0, 5, 8, 5)]);
		expect(kk_date.caching_status().totalHits).toBe(before + 1);
		// (nor is one that is the same in every timezone)
		for (const timezone of ['Europe/Paris', 'UTC', 'Asia/Tokyo']) {
			kk_date.config({ timezone });
			expect(read('2024-01-05 09:05 (UTC)')).toBe(Date.UTC(2024, 0, 5, 9, 5));
		}
		expect(kk_date.caching_status().totalHits).toBe(before + 3);
		// (nor one in front of the date)
		const line = 'UTC 2024-01-05 09:05';
		kk_date.config({ timezone: 'UTC' });
		expect([read(line), read(line)]).toEqual([Date.UTC(2024, 0, 5, 9, 5), Date.UTC(2024, 0, 5, 9, 5)]);
		kk_date.config({ timezone: 'Asia/Tokyo' });
		expect(read(line)).toBe('Invalid Date');
		kk_date.caching({ status: false });
	});

	test('the timezone of the system, also when it changes', () => {
		const result = runInZone(
			'Europe/Berlin',
			`const read = () => { try { return new kk_date('2024-01-05 09:05 (CET)').getTime(); } catch (error) { return error.message; } };
			const first = read(); process.env.TZ = 'Asia/Tokyo'; const second = read(); process.env.TZ = 'Europe/Paris'; return [first, second, read()];`,
		);
		expect(result).toEqual([Date.UTC(2024, 0, 5, 8, 5), 'Invalid Date', Date.UTC(2024, 0, 5, 8, 5)]);
	});

	test('an engine that knows no names: only what needs none is read', () => {
		const result = runInZone(
			'Europe/Madrid',
			`const read = (remark) => { try { return new kk_date('2024-01-05 09:05 (' + remark + ')').getTime(); } catch (error) { return error.message; } };
			return ['CET', 'hora de Madrid', 'hora estándar de Europa central', 'London time', 'Nepal Time', 'hora estimada'].map(read);`,
			undefined,
			`delete Intl.supportedValuesOf; const Original = Intl.DateTimeFormat; Intl.DateTimeFormat = new Proxy(Original, { construct(target, args) {
				if (args[1]?.timeZoneName && args[1].timeZoneName !== 'longOffset') { throw new RangeError('Value ' + args[1].timeZoneName + ' out of range'); } return new target(...args); } });`,
		);
		const local = Date.UTC(2024, 0, 5, 8, 5);
		expect(result).toEqual([local, local, 'Invalid Date', 'Invalid Date', local, local]);
	});

	// Hermes: it has the names of a timezone, but no list of the timezones
	test.each([
		['es', 'Europe/Madrid'],
		['es', 'America/Bogota'],
		['ca', 'Europe/Andorra'],
		['hr', 'Europe/Zagreb'],
		['eu', 'Europe/Madrid'],
		['mn', 'Asia/Ulaanbaatar'],
		['uz', 'Asia/Tashkent'],
		['fa', 'Asia/Tehran'],
		['en', 'America/New_York'],
	])('an engine without a list of the timezones: the name of its own is known in %s, %s', (language, timezone) => {
		const names = [WINTER, SUMMER].map((instant) => nameOf(language, timezone, instant));
		const body = `const read = (text) => { try { return new kk_date(text).getTime(); } catch (error) { return error.message; } };
			const texts = ${JSON.stringify(names)}.map((name, index) => ['2024-01-05 09:05:07', '2024-07-18 14:15:16'][index] + ' (' + name + ')');
			return [typeof Intl.supportedValuesOf, ...texts.map(read)];`;
		const engine = `delete Intl.supportedValuesOf; const Original = Intl.DateTimeFormat; Intl.DateTimeFormat = new Proxy(Original, { construct(target, args) {
			if (/Generic|Offset/.test(args[1]?.timeZoneName)) { throw new RangeError('Invalid timeZoneName option'); } return new target(...args); } });`;
		const wall = [Date.UTC(2024, 0, 5, 9, 5, 7), Date.UTC(2024, 6, 18, 14, 15, 16)];
		const local = wall.map((ms) => ms - moment.tz(moment.utc(ms).format('YYYY-MM-DDTHH:mm:ss'), timezone).utcOffset() * 60000);
		expect(runInZone(timezone, body, undefined, engine)).toEqual(['undefined', ...local]);
		// (in another timezone they are refused, or skipped like every other remark)
		const elsewhere = runInZone('Pacific/Kiritimati', body, undefined, engine).slice(1);
		const there = wall.map((ms) => ms - 14 * 3600000);
		for (const [index, result] of elsewhere.entries()) {
			expect(['Invalid Date', there[index]]).toContain(result);
		}
	});
});

test('the clock of a device can be wrong when a name is asked for the first time', () => {
	// (in newer versions of Intl, Greenland has had its name for the summer time since 2023 only, and East Kazakhstan has none any more)
	const cases = [
		'2024-07-18 13:15:16 (Greenland Summer Time)',
		'2024-07-18 19:15 (Kazakhstan Time)',
		'2024-07-18 10:15 (Central European Summer Time)',
	];
	const body = (clock) => `
		const real = Date.now; const RealDate = Date;
		const read = () => ${JSON.stringify(cases)}.map((text, index) => {
			try { return new kk_date(text, { timezone: ['America/Godthab', 'UTC', 'Europe/Berlin'][index] }).toISOString(); } catch (error) { return error.message; }
		});
		globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length === 0 ? [${clock}] : args)); } static now() { return ${clock}; } };
		read();
		globalThis.Date = RealDate;
		return read();`;
	const right = runInZone('UTC', body('real()'));
	expect(right[2]).toBe('2024-07-18T08:15:00.000Z');
	for (const clock of [0, Date.UTC(2000, 1, 29), Date.UTC(2060, 5, 1)]) {
		expect([clock, runInZone('UTC', body(clock))]).toEqual([clock, right]);
	}
});

test('ids with a number in front of a date count like behind it', () => {
	// (Intl.supportedValuesOf() has them in Safari and Firefox, but not in Node.js)
	const clocks = Array.from({ length: 27 }, (_, i) => i - 12).filter((hours) => hours !== 0);
	const ids = clocks.map((hours) => [`Etc/GMT${hours < 0 ? '+' : '-'}${Math.abs(hours)}`, hours]);
	const wall = Date.UTC(2024, 0, 5, 9, 5);
	for (const [id, hours] of [...ids, ['Etc/GMT0', 0], ['GMT0', 0], ['EST5EDT', -5], ['CST6CDT', -6], ['MST7MDT', -7], ['PST8PDT', -8]]) {
		for (const text of [`${id} 2024-01-05 09:05`, `[${id}] 2024-01-05 09:05`, `${id}: 5 January 2024 09:05`, `2024-01-05 09:05 (${id})`]) {
			expect([text, read(text, { timezone: id })]).toEqual([text, wall - hours * 3600000]);
			expect([text, read(text, { timezone: 'Asia/Kathmandu' })]).toEqual([text, 'Invalid Date']);
		}
	}
	// in front of every notation of a date
	const day = Date.UTC(2024, 0, 5);
	for (const [date, time] of [
		['05.01.2024 09:05', wall],
		['05-01-2024 09:05', wall],
		['1/5/2024 09:05', wall],
		['January 5, 2024 09:05', wall],
		['Fri, 05 Jan 2024 09:05', wall],
		['5 Ocak 2024 09:05', wall],
		['Cuma, 5 Ocak 2024 09:05', wall],
		['5 January 2024 at 9:05 AM', wall],
		['2024-01-05', day],
		['05.01.2024', day],
		['5 January 2024', day],
	]) {
		for (const id of ['Etc/GMT+3', '[Etc/GMT+3]', 'Etc/GMT+3:']) {
			const text = `${id} ${date}`;
			expect([text, read(text, { timezone: 'Etc/GMT+3' })]).toEqual([text, time + 3 * 3600000]);
			// (a date alone is the same everywhere)
			expect([text, read(text, { timezone: 'UTC' })]).toEqual([text, time === day ? day : 'Invalid Date']);
		}
	}
	expect(read('Etc/GMT+3 2024-01-05 09:05', { timezone: 'Etc/GMT-3' })).toBe('Invalid Date');
	// (without a colon of ASCII, the id was dropped as if there was no time)
	for (const id of ['EST5EDT', 'Etc/GMT+3', '[Etc/GMT+3]', 'GMT0', 'Asia/Tokyo']) {
		for (const text of ['2024-08-23 １０：３０', '２０２４-０８-２３ １０:３０', '23. august 2024 kl. 10.30', '23.08.2024 10٫30']) {
			expect([id, text, read(`${id} ${text}`, { timezone: 'Europe/Berlin' })]).toEqual([id, text, 'Invalid Date']);
		}
	}
	expect(read('EST5EDT 2024-08-23 １０：３０', { timezone: 'EST5EDT' })).toBe(Date.UTC(2024, 7, 23, 14, 30));
	expect(read('EST5EDT 2024-08-23', { timezone: 'Europe/Berlin' })).toBe(Date.UTC(2024, 7, 22, 22)); // (a day is one everywhere)
	expect(read('Etc/GMT+99 2024-01-05 09:05')).toBe('Invalid Date');
	expect(read('ABC5DEF 2024-01-05 09:05')).toBe('Invalid Date');
});

// "(UK time)" was only London's on the days of a winter: the name is none of Intl, and was compared with what Intl calls it today
describe('the names of places do not depend on the day a text is read', () => {
	const NAMES = [
		['UK time', 'Europe/London'],
		['United Kingdom time', 'Europe/London'],
		['London time', 'Europe/London'],
		['Turkey time', 'Europe/Istanbul'],
		['Korea time', 'Asia/Seoul'],
		['Egypt time', 'Africa/Cairo'],
		['Chile time', 'America/Santiago'],
		['New Zealand time', 'Pacific/Auckland'],
		['Central European Time', 'Europe/Berlin'],
		['Eastern Time', 'America/New_York'],
		['hora de Madrid', 'Europe/Madrid'],
	];
	afterEach(() => jest.useRealTimers());

	test.each(['2027-01-15', '2027-04-15', '2027-07-15', '2027-10-15', '2031-08-01'])('read on %s', (today) => {
		jest.useFakeTimers({ now: Date.parse(`${today}T12:00:00Z`) });
		let own;
		jest.isolateModules(() => {
			own = require('../index');
		});
		const readOwn = (text, timezone) => {
			try {
				return new own(text, { timezone }).toISOString();
			} catch (error) {
				return error.message;
			}
		};
		for (const day of ['2024-01-05', '2024-07-05']) {
			const texts = NAMES.map(([name, timezone]) => [`${day} 09:05 (${name})`, timezone]);
			const expected = texts.map(([text, timezone]) => [text, moment.tz(`${day} 09:05`, timezone).toISOString()]);
			expect(texts.map(([text, timezone]) => [text, readOwn(text, timezone)])).toEqual(expected);
			// (Nepal has a time of its own)
			expect(texts.map(([text]) => [text, readOwn(text, 'Asia/Kathmandu')])).toEqual(texts.map(([text]) => [text, 'Invalid Date']));
		}
	});
});

// Chuvash is the only language in which Intl writes abbreviations between parentheses: "2024, утӑ, 18, 17:15:16 (IST Indian)". They were skipped
// like the words many of them are in others, and the time was one of the reader
describe('the abbreviations Intl has in Chuvash', () => {
	test.each(['en', 'cv'])('in its own dates every one of them counts (%s)', (locale) => {
		kk_date.config({ locale });
		const wrong = [];
		let right = 0;
		for (const zone of Intl.supportedValuesOf('timeZone')) {
			for (const month of [0, 2, 3, 6, 9, 11]) {
				const instant = Date.UTC(2024, month, 18, 9, 5, 16);
				const options = { dateStyle: 'long', timeStyle: 'long', timeZone: zone, calendar: 'gregory' };
				const date = new Intl.DateTimeFormat('cv', options).format(instant);
				for (const timezone of [zone, 'Pacific/Marquesas', 'Asia/Katmandu']) {
					const result = read(date, { timezone });
					right += result === instant ? 1 : 0;
					if (result !== instant && result !== 'Invalid Date' && !hasChuvashNameNotRead(date)) {
						wrong.push(`${date} in ${timezone}: ${new Date(result).toISOString()}`);
					}
				}
			}
		}
		expect(wrong.slice(0, 20)).toEqual([]);
		// (nearly all of them are read in their own timezone)
		expect(right).toBeGreaterThan(Intl.supportedValuesOf('timeZone').length * 5);
	});

	// (the versions of Intl have other names: that of Kathmandu is "GMT+5:45" in Node.js 22.0)
	test('what is no abbreviation stays a remark', () => {
		const names = new Intl.DateTimeFormat('cv', { timeZone: 'Asia/Katmandu', timeZoneName: 'short' }).formatToParts(Date.UTC(2024, 6, 18));
		const own = names.find(({ type }) => type === 'timeZoneName').value;
		const local = Date.UTC(2024, 6, 18, 11, 30, 16);
		const readIn = (remark, change = (text) => text) => read(change(`2024, утӑ, 18, 17:15:16 (${remark})`), { timezone: 'Asia/Katmandu' });
		expect(['Zoom', 'тунтикун', 'Berlin', own].map((remark) => [remark, readIn(remark)])).toEqual(
			['Zoom', 'тунтикун', 'Berlin', own].map((remark) => [remark, local]),
		);
		for (const change of [String, (text) => text.toUpperCase(), (text) => text.normalize('NFD')]) {
			const others = ['IST Indian', 'BRT', 'ACT Acre', 'Казахстан вхч'].map((remark) => readIn(remark, change));
			expect(others).toEqual(others.map(() => 'Invalid Date'));
			expect(readIn(own, change)).toBe(local);
		}
	});

	// ("раш." and "нар." are December and February: the short names have no letter that only Chuvash has)
	test.each(['en', 'cv'])('in every month, in the long and in the short form of the date (%s)', (locale) => {
		kk_date.config({ locale });
		const wrong = [];
		let count = 0;
		for (let month = 0; month < 12; month++) {
			const instant = Date.UTC(2026, month, 8, 7, 49, 9);
			for (const dateStyle of ['full', 'long', 'medium', ...(locale === 'cv' ? ['short'] : [])]) {
				for (const [timeZone, abbreviation] of [
					['Asia/Kolkata', 'IST Indian'],
					['America/Sao_Paulo', 'BRT'],
					['America/Rio_Branco', 'ACT Acre'],
				]) {
					const clock = new Intl.DateTimeFormat('cv', { dateStyle, timeStyle: 'medium', timeZone, calendar: 'gregory' }).format(instant);
					const text = `${clock} (${abbreviation})`;
					count++;
					const outcomes = [read(text), read(text, { timezone: 'Asia/Katmandu', strict: true })];
					if (outcomes.join() !== 'Invalid Date,Invalid Date') {
						wrong.push(`${text}: ${outcomes}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBe(12 * 3 * (locale === 'cv' ? 4 : 3));
	});

	test('in the dates of other languages they can be anything, as before', () => {
		const local = Date.UTC(2024, 0, 5, 3, 20);
		for (const name of ['ART', 'PET', 'CAT', 'BRT', 'IST Indian']) {
			expect([name, read(`2024-01-05 09:05 (${name})`, { timezone: 'Asia/Katmandu' })]).toEqual([name, local]);
		}
	});
});

// Intl writes a date otherwise in every month and at every hour of the day: the timezone between the parentheses counts in all of them
describe('in every month of the year and at every hour', () => {
	const PLACES = ['Asia/Kolkata', 'America/New_York', 'Europe/Berlin', 'Asia/Shanghai', 'America/Sao_Paulo', 'Australia/Lord_Howe', 'Africa/Cairo'];
	const NAMES = ['long', 'short', 'longGeneric', 'shortGeneric'];
	// (Chuvash has them in the data of Node.js 22.0, and abbreviations today)
	const PLACE_NAMES = { hr: /^(?!.*vrijeme)/, uz: /^(?!.*vaqti)/, cv: /^(?!.*вӑхӑчӗ)\p{Script=Cyrillic}/u };

	test.each(LANGUAGES)('a text of Intl is its instant or invalid, and never the clock of another timezone (%s)', (language) => {
		const wrong = [];
		let [count, right] = [0, 0];
		kk_date.config({ locale: language });
		for (let i = 0; i < 84; i++) {
			const instant = Date.UTC(2026, i % 12, 3 + (i % 25), (i * 5) % 24, 49, 9);
			const timeZone = PLACES[i % PLACES.length];
			const options = {
				year: 'numeric',
				month: ['long', 'short', 'numeric'][i % 3],
				day: 'numeric',
				hour: 'numeric',
				minute: '2-digit',
				second: '2-digit',
			};
			const format = new Intl.DateTimeFormat(language, {
				...options,
				timeZoneName: NAMES[i % 4],
				timeZone,
				calendar: 'gregory',
				numberingSystem: 'latn',
			});
			// (Basque writes the timezone in front of the time as well: the name is put behind both)
			const name = format.formatToParts(instant).find(({ type }) => type === 'timeZoneName').value;
			const clock = new Intl.DateTimeFormat('sv', { dateStyle: 'short', timeStyle: 'medium', timeZone }).format(instant);
			const texts = [format.format(instant), `${clock} (${name})`];
			for (const text of texts) {
				// (a date with slashes is read month first; and without a word for "time", the name of a country or a city is a remark)
				if (!text.includes('(') || /\d\/\d+\/\d/.test(text) || PLACE_NAMES[language]?.test(name)) {
					continue;
				}
				for (const timezone of ['Pacific/Marquesas', timeZone]) {
					const result = read(text, { timezone });
					count++;
					right += result === instant ? 1 : 0;
					if (result !== instant && result !== 'Invalid Date' && !/\((?:[ECM]T|LHST|HKT)\)$/.test(text)) {
						wrong.push(`${text} in ${timezone}: ${new Date(result).toISOString()}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(110);
		expect(right).toBeGreaterThan(56);
	});
});

// (the names of today count first. jest.spyOn(Date, 'now') leaves new Date() with the real time)
test('the names of all timezones are asked for once a year, also when a test has replaced only Date.now()', () => {
	const { DateTimeFormat } = Intl;
	const clock = jest.spyOn(Date, 'now');
	let created = 0;
	Intl.DateTimeFormat = new Proxy(DateTimeFormat, {
		construct(target, [locale, options]) {
			created++;
			return new target(locale, options);
		},
	});
	try {
		let own;
		jest.isolateModules(() => {
			own = require('../index');
		});
		const counts = ['2026-03-01', '2026-12-01', '2031-03-01'].map((day) => {
			clock.mockReturnValue(Date.parse(day));
			created = 0;
			expect(() => new own('2024-01-05 09:05 (Brasilia Standard Time)', { timezone: 'Asia/Tokyo' })).toThrow('Invalid Date');
			return created > 300;
		});
		expect(counts).toEqual([true, false, true]);
	} finally {
		Intl.DateTimeFormat = DateTimeFormat;
		clock.mockRestore();
	}
});
