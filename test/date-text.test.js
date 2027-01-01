const { describe, test, expect } = require('@jest/globals');
const { runInZone } = require('./helpers/run-in-zone');

// kk-date reads loosely written texts ("Fri, 23 Aug 2024 10:30:00 GMT", "Aug 23, 2024 2:30 PM") itself,
// following the Date parser of V8, so that they mean the same in every engine. The reference is the
// original: Date.parse() of Node.js. Everything runs in processes of their own with a known system timezone.
const READER = JSON.stringify(require.resolve('../src/parse/date-text'));

const GENERATOR = `
	let seed = 20261222;
	const random = () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	const pick = (list) => list[Math.floor(random() * list.length)];
	const NUMBERS = ['0', '1', '01', '7', '12', '13', '15', '24', '31', '32', '46', '58', '59', '60', '99', '123', '0530', '2024', '1999', '002024', '000000', '20240115', '000000000060', '1234567890'];
	const WORDS = ['Jan', 'January', 'sept', 'MAY', 'Marraskuu', 'Mon', 'Monday', 'GMT', 'gmt', 'UTC', 'UT', 'Z', 'z', 'EST', 'pdt', 'CET', 'AM', 'pm', 'T', 't', 'foo', 'ağu', '年', '_', 'J\u6a61\u616e', '\u6d61\u7279'];
	const SYMBOLS = ['-', '-', '+', ':', ':', '.', '/', ',', ' ', ' ', ' ', '\\t', '\\n', '\\v', '\\f', '\\r', '\\u00a0', '\\u2028', '\\ufeff', '\\u0000', '(', ')', '(x)', '(a (b) 5)', '::', '#'];
	const SHAPES = [
		'2024-01-15', '2024-01-15T10:30', '2024-01-15T10:30:00.123Z', '2024-01-15T10:30:00+03:00', '2024-01-15T10:30-0530', '2024-01-15T24:00:00', '2024-01-15 10:30:15',
		'2024', '2024-01', '+002024-01-15', '-000001-01-01T00:00Z', '-000000-01-01', '0050-01-15',
		'15 Jan 2024', 'Jan 15 2024 10:30', 'Mon, 15 Jan 2024 10:30:00 GMT', 'Mon Jan 15 2024 10:30:00 GMT+0300 (GMT+03:00)', 'Jan 15, 2024 10:30 PM',
		'1/15/2024', '1/4/24', '99/05', '10:30', '12:60', '10::15 1/2/2024', '1:2:3.4567 1/2/2024 EST',
	];
	const text = () => {
		let out = random() < 0.75 ? pick(SHAPES) : '';
		for (let k = Math.floor(random() * 5) + (out === '' ? 2 : 0); k > 0; k--) {
			const at = Math.floor(random() * (out.length + 1));
			out = out.slice(0, at) + pick(pick([NUMBERS, WORDS, SYMBOLS, SYMBOLS])) + out.slice(at + (random() < 0.3 ? 1 : 0));
		}
		return out;
	};`;

// The instant of what the reader says, calculated by Date alone
const INSTANT = `
	const { readDateText } = require(${READER});
	const instant = (text) => {
		const read = readDateText(text);
		if (read === null) {
			return Number.NaN;
		}
		const fields = [read.hour, read.minute, read.second, read.ms];
		// (a date alone in the format of ECMAScript is UTC for Date, and a date of the calendar for kk-date)
		const utc = read.offset !== null || (read.iso && /^([+-]\\d{6}|\\d{4})(-\\d\\d){0,2}$/.test(text.split('\\0')[0]));
		const date = new Date(0);
		if (utc) {
			date.setUTCFullYear(read.year, read.month - 1, read.day);
			date.setUTCHours(...fields);
			return date.getTime() - (read.offset ?? 0) * 1000;
		}
		date.setFullYear(read.year, read.month - 1, read.day);
		return date.setHours(...fields);
	};`;

describe('texts are read like V8 reads them', () => {
	// two system timezones: a text with a timezone of its own must not depend on it, every other one must
	test.each(['UTC', 'Asia/Kolkata', 'America/New_York'])('40000 generated texts in %s', (zone) => {
		const { wrong, valid, invalid } = runInZone(
			zone,
			`${GENERATOR} ${INSTANT}
			const wrong = [];
			let valid = 0;
			let invalid = 0;
			for (let i = 0; i < 40000; i++) {
				const s = text();
				const expected = Date.parse(s);
				// V8 takes "+123:00" for an offset of 123 hours: that is no timezone
				if (/[+-]\\s*0*[1-9]\\d\\d+:/.test(s)) {
					continue;
				}
				Number.isNaN(expected) ? invalid++ : valid++;
				const actual = instant(s);
				if (!Object.is(actual, expected)) {
					wrong.push([s, actual, expected]);
				}
			}
			return { wrong: wrong.slice(0, 10), valid, invalid };`,
		);
		expect(wrong).toEqual([]);
		// both answers have to occur often, otherwise the comparison proves nothing
		expect(valid).toBeGreaterThan(11000);
		expect(invalid).toBeGreaterThan(26000);
	});

	// (a text of 128 characters and more is read with buffers of its own)
	test('long texts, up to the last character', () => {
		const { wrong, valid } = runInZone(
			'Asia/Kolkata',
			`${INSTANT}
			const wrong = [];
			let valid = 0;
			for (const start of ['15 Jan 2024', 'Jan 15 2024 10:30', '2024-01-15 10:30:15', '1/15/2024', '10:30 15 Jan']) {
				for (const end of ['', ' GMT', ' 10:45', ' 2023', ' +0530', ' PM', ' 7', ' foo', ':', '5']) {
					for (const length of [126, 127, 128, 129, 130, 200, 5000]) {
						const padded = [
							start + ' '.repeat(length - start.length - end.length) + end,
							start + '(' + 'x'.repeat(length - start.length - end.length - 2) + ')' + end,
							// as many tokens as characters
							start + '/'.repeat(length - start.length - end.length) + end,
						];
						for (const s of padded) {
							const expected = Date.parse(s);
							const actual = instant(s);
							valid += Number.isNaN(expected) ? 0 : 1;
							if (s.length !== length || !Object.is(actual, expected)) {
								wrong.push([s.length, s.slice(0, 20), end, actual, expected]);
							}
						}
					}
				}
			}
			// one token for every character, the last one a number
			for (const length of [127, 128, 129, 300]) {
				const s = '/'.repeat(length - 11) + '1/5/2024/' + '/7';
				const t = ' '.repeat(length - 5) + '1 5 7';
				for (const text of [s, t]) {
					if (!Object.is(instant(text), Date.parse(text))) {
						wrong.push([text.length, text.slice(-12), instant(text), Date.parse(text)]);
					}
				}
			}
			return { wrong: wrong.slice(0, 10), valid };`,
		);
		expect(wrong).toEqual([]);
		expect(valid).toBeGreaterThan(400);
	});

	test('times at the limits of their fields: 24:00 is the end of a day, 24:01 is none', () => {
		const texts = [];
		for (const hour of ['00', '23', '24', '25']) {
			for (const minute of ['00', '01', '59']) {
				for (const rest of ['', ':00', ':01', ':59', ':00.000', ':00.001', ':00.999', ':59.999']) {
					for (const date of ['23 Aug 2024 ', '8/23/2024 ', '2024-08-23T']) {
						texts.push(`${date}${hour}:${minute}${rest}`, `${date}${hour}:${minute}${rest}Z`);
					}
				}
			}
		}
		const out = runInZone('Asia/Kolkata', `${INSTANT} return ${JSON.stringify(texts)}.map((text) => [text, instant(text), Date.parse(text)]);`);
		expect(out.filter(([, actual, expected]) => actual !== expected)).toEqual([]);
		// the hours 0 and 23 with three minutes and eight seconds each, and 24:00 with three ways to write no seconds, in six notations
		expect(out.filter(([, , expected]) => expected !== null).length).toBe((2 * 3 * 8 + 3) * 6);
	});

	// V8 takes the 60 for a year behind "23 Aug 2024": the reader does, too, and kk-date rejects such a date
	test('minutes and seconds end at 59', () => {
		const kk_date = require('../index');
		for (const date of ['23 Aug 2024 ', 'Aug 23, 2024 ', '8/23/2024 ', '2024-08-23T', '2024-08-23 ', '23.08.2024 ']) {
			for (const time of ['00:60', '23:60', '24:60', '00:00:60', '23:59:60', '24:00:60', '00:60Z', '10:30:60 GMT']) {
				expect(() => new kk_date(date + time)).toThrow('Invalid Date');
			}
			expect(new kk_date(`${date}23:59:59Z`).toISOString()).toBe('2024-08-23T23:59:59.000Z');
		}
	});

	test('characters above ASCII are not mistaken for the letters of a month, a zone or PM', () => {
		// (the last eight bits of the second and the third one are those of "an" in "Jan", of "tc" in "UTC")
		const texts = ['J\u6a61\u616e 5 2024', '5 J\u6a61\u616e 2024', '1/5/2024 10:30 U\u6074\u6063', '1/5/2024 10:30 P\u606d'];
		// and what is behind milliseconds is no time
		texts.push('1/2 10:30:45:0.10:30:2024', '1/2/2024 10:30:45:0.10');
		const out = runInZone('UTC', `${INSTANT} return ${JSON.stringify(texts)}.map((text) => [instant(text), Date.parse(text)]);`);
		const time = Date.UTC(2024, 0, 2, 10, 30, 45);
		expect(out).toEqual([...Array(5).fill([null, null]), [time, time]]); // (null: NaN in JSON)
	});

	// (V8 leaves the 60 out: it reads this one as 10:30 +03:00)
	test('an offset ends at 59 minutes', () => {
		const kk_date = require('../index');
		for (const offset of ['+03:60', '-03:60', '+03:99', 'GMT+3:60']) {
			expect(() => new kk_date(`5 Aug 2024 10:30 ${offset}`)).toThrow(new Error('Invalid Date'));
		}
		expect(new kk_date('5 Aug 2024 10:30 +03:59').toISOString()).toBe('2024-08-05T06:31:00.000Z');
	});

	// "10:15:2024" and the like. A number behind a colon is the minute or the second, and no year
	test.each([
		'10:99 5 5 GMT 5',
		'2:2024 August 24 23',
		'15:99(x) 10:30 23 Aug',
		'12:1990 23 am 5 August',
		' 11:99, 24 24 May',
	])('a text that begins with a time that does not exist is no date: %j', (text) => {
		const kk_date = require('../index');
		const { readDateText } = require('../src/parse/date-text');
		expect(readDateText(text)).toMatchObject({ hasWrongTime: true });
		expect(() => new kk_date(text)).toThrow(new Error('Invalid Date'));
	});

	test('an offset of more than 99 hours is none', () => {
		const kk_date = require('../index');
		expect(() => new kk_date('15 Jan 2024 10:00 +100:00')).toThrow('Invalid Date');
		expect(() => new kk_date('15 Jan 2024 10:00 +123:00')).toThrow('Invalid Date');
		expect(() => new kk_date('15 Jan 2024 10:00 +0300:00')).toThrow('Invalid Date');
		expect(new kk_date('15 Jan 2024 10:00 +03:00').toISOString()).toBe('2024-01-15T07:00:00.000Z');
	});
});

// The standard leaves most of these texts to each engine, and Hermes (React Native) rejects them. Here Date
// refuses every text: the results have to be the same.
test('the parser of the engine is never asked', () => {
	const TEXTS = [
		'Fri, 23 Aug 2024 10:30:00 GMT',
		'Fri Aug 23 2024 10:30:00 GMT+0300 (GMT+03:00)',
		'Aug 23, 2024 2:30 PM',
		'August 23, 2024',
		'15th May 2024 08:00',
		'23 August 2024 14:30 +03:00',
		'18 Temmuz 1971 02:38 GMT',
		'Cuma 23 Ağustos 2024 14:30:15.250',
		'marraskuu 15, 2024',
		'4.1.2024 10:30',
		'4/1/2024 10:30 PM',
		'04-01-24',
		'12-25-2024',
		'2024',
		'2024-05',
		'2024/05/17',
		'2024-08-23',
		'2024-08-23 10:30:15',
		'2024-08-23T10:30',
		'2024-08-23T10:30:00.5',
		'2024-08-23T10:30:00.123456Z',
		'2024-08-23T10:30:00-0530',
		'+002024-08-23T10:30:00Z',
		'20240823103000',
		'15 févr. 2024 10:30 GMT',
		'January 15',
		'14:30',
		'5',
		'Foo 2024',
		'12.30.45',
		'32 January 2024',
	];
	const body = `
		return [{}, { strict: true }].flatMap((options) => ${JSON.stringify(TEXTS)}.flatMap((text) => ['Europe/Istanbul', 'Asia/Tokyo'].map((timezone) => {
			kk_date.config({ timezone });
			try {
				const date = new kk_date(text, options);
				return [text, date.toISOString(), date.format(), date.detected_format];
			} catch (error) {
				return [text, error.message];
			}
		})));`;
	const withoutParser = `
		const Original = Date;
		let refused = 0;
		const refuse = (value) => { if (typeof value === 'string') { refused++; throw new Error('Date was asked: ' + value); } };
		globalThis.Date = new Proxy(Original, { construct(target, args) { refuse(args[0]); return new target(...args); } });
		Original.parse = refuse;
		try { new Date('2024'); } catch {}
		try { Date.parse('2024'); } catch {}
		if (refused !== 2) { throw new Error('Date is not replaced'); }
		${body}`;
	const now = Date.UTC(2026, 11, 22, 12);
	const expected = runInZone('Europe/Istanbul', body, now);
	expect(runInZone('Europe/Istanbul', withoutParser, now)).toEqual(expected);
	expect(expected.filter(([, result]) => result === 'Invalid Date').length).toBeLessThan(40);
	expect(expected).toContainEqual(['Fri, 23 Aug 2024 10:30:00 GMT', '2024-08-23T10:30:00.000Z', '2024-08-23T13:30:00+03:00', 'RFC2822']);
});
