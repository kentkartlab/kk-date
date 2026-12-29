const kk_date = require('../index');
const { runInZone } = require('./helpers/run-in-zone');
const { isWindows, SYSTEM_LANGUAGE, longName } = require('./helpers/system');
const { pinToOrdinaryDay } = require('./helpers/ordinary-day');

describe('Index.js Coverage Tests', () => {
	describe('Unix Timestamp handling (lines 88-89)', () => {
		test('should handle Unix timestamp (seconds)', () => {
			// Unix timestamp for 2024-01-15 00:00:00 UTC
			const unixTimestamp = 1705276800;
			const date = new kk_date(unixTimestamp);
			// Timestamp sonucu sistem timezone'una göre değişir, bu yüzden UTC'de kontrol ediyoruz
			expect(date.isValid()).toBe(true);
			expect(date.toISOString()).toBe('2024-01-15T00:00:00.000Z');
		});

		test('should handle short Unix timestamp', () => {
			expect(new kk_date(1000000000).toISOString()).toBe('2001-09-09T01:46:40.000Z');
		});
	});

	describe('the hours 24 to 29 are those of the next day', () => {
		test.each([
			['15.01.2024 26:30:45', '2024-01-16 02:30:45'],
			['15.01.2024 25:30', '2024-01-16 01:30:00'],
			['2024-01-15 27:15:30', '2024-01-16 03:15:30'],
			['2024-01-15 28:45', '2024-01-16 04:45:00'],
			['2024.01.15 26:00:00', '2024-01-16 02:00:00'],
			['2024-01-15 25:30', '2024-01-16 01:30:00'],
			['15-01-2024 25:00:00', '2024-01-16 01:00:00'],
			['15-01-2024 24:30', '2024-01-16 00:30:00'],
			['2024.01.31 29:59', '2024-02-01 05:59:00'],
		])('%s', (text, expected) => {
			const date = new kk_date(text);
			expect(date.isValid()).toBe(true);
			expect(date.format('YYYY-MM-DD HH:mm:ss')).toBe(expected);
		});
	});

	describe('Native Date methods (lines 556-655)', () => {
		test('toDateString should return date string', () => {
			const date = new kk_date('2024-01-15');
			expect(date.toDateString()).toBe('Mon Jan 15 2024');
		});

		test('toISOString should return ISO format', () => {
			const date = new kk_date('2024-01-15T12:30:45Z');
			const result = date.toISOString();
			expect(result).toBe('2024-01-15T12:30:45.000Z');
		});

		test('toJSON should return JSON representation', () => {
			const date = new kk_date('2024-01-15T12:30:45Z');
			const result = date.toJSON();
			expect(result).toBe('2024-01-15T12:30:45.000Z');
		});

		test('toUTCString should return UTC string', () => {
			const date = new kk_date('2024-01-15T12:30:45Z');
			expect(date.toUTCString()).toBe('Mon, 15 Jan 2024 12:30:45 GMT');
		});

		// The output is Intl's in the timezone of the system. The language is that of the system, too, until one is
		// configured: these tests need a copy of the library nobody has configured (see also display-details.test.js).
		const instant = Date.UTC(2024, 0, 15, 12, 30, 45);
		const native = new Date(instant);
		let unconfigured;
		beforeAll(() => {
			jest.isolateModules(() => {
				unconfigured = require('../index');
			});
		});
		const english = (text) => new unconfigured(text).config({ locale: 'en' });

		test('toLocaleDateString', () => {
			expect(new unconfigured(instant).toLocaleDateString()).toBe(native.toLocaleDateString());
			expect(english('2024-01-15').toLocaleDateString()).toBe('1/15/2024');
			expect(english('2024-01-15').toLocaleDateString({ weekday: 'long' })).toBe('Monday');
		});

		test('toLocaleString', () => {
			expect(new unconfigured(instant).toLocaleString()).toBe(native.toLocaleString());
			expect(english('2024-01-15T12:30:45').toLocaleString()).toMatch(/^1\/15\/2024, 12:30:45\sPM$/);
			expect(english('2024-01-15T15:30:45').toLocaleString({ hour12: false })).toBe('1/15/2024, 15:30:45');
		});

		test('toLocaleTimeString', () => {
			expect(new unconfigured(instant).toLocaleTimeString()).toBe(native.toLocaleTimeString());
			expect(english('2024-01-15T15:30:45').toLocaleTimeString({ hour12: false })).toBe('15:30:45');
			expect(english('2024-01-15T15:30:45').toLocaleTimeString({ hour12: true })).toMatch(/^3:30:45\sPM$/);
		});

		test('toTimeString should return time string', () => {
			expect(new kk_date(instant).toTimeString()).toBe(native.toTimeString());
			expect(new kk_date('2024-01-15T12:30:45').toTimeString()).toMatch(/^12:30:45 GMT[+-]\d{4} \(.+\)$/);
		});

		test('toString is the native Date text of the same instant', () => {
			expect(new kk_date(instant).toString()).toBe(native.toString());
			// not the UTC text, and with the offset of the system timezone in January (its name is in the language of the system)
			const shown = runInZone('America/New_York', `return new kk_date(${instant}).toString();`, undefined, '', { LC_ALL: 'en_US.UTF-8' });
			const name = isWindows ? longName(SYSTEM_LANGUAGE, 'America/New_York', instant) : 'Eastern Standard Time';
			expect(shown).toBe(`Mon Jan 15 2024 07:30:45 GMT-0500 (${name})`);
		});
	});

	describe('Time-only formats (line 161)', () => {
		pinToOrdinaryDay(); // (a day that has a midnight in the timezone of the system)

		test('should handle hh:mm AM format', () => {
			const date = new kk_date('10:30 AM');
			expect(date.isValid()).toBe(true);
			expect(date.format('HH:mm')).toBe('10:30');
		});

		test('should handle hh:mm PM format', () => {
			const date = new kk_date('02:30 PM');
			expect(date.isValid()).toBe(true);
			expect(date.format('HH:mm')).toBe('14:30');
		});

		test('should handle 12:00 AM (midnight)', () => {
			const date = new kk_date('12:00 AM');
			expect(date.isValid()).toBe(true);
			expect(date.format('HH:mm')).toBe('00:00');
		});

		test('should handle 12:00 PM (noon)', () => {
			const date = new kk_date('12:00 PM');
			expect(date.isValid()).toBe(true);
			expect(date.format('HH:mm')).toBe('12:00');
		});
	});

	describe('Format cases (lines 1559-1886)', () => {
		test('should format D MMMM YYYY (no leading zero)', () => {
			const date = new kk_date('2024-01-05');
			const result = date.format('D MMMM YYYY');
			expect(result).toBe('5 January 2024');
		});

		test('should format Do MMMM YYYY (ordinal)', () => {
			expect(new kk_date('2024-01-01').format('Do MMMM YYYY')).toBe('1st January 2024');
			expect(new kk_date('2024-01-02').format('Do MMMM YYYY')).toBe('2nd January 2024');
			expect(new kk_date('2024-01-03').format('Do MMMM YYYY')).toBe('3rd January 2024');
			expect(new kk_date('2024-01-04').format('Do MMMM YYYY')).toBe('4th January 2024');
			expect(new kk_date('2024-01-11').format('Do MMMM YYYY')).toBe('11th January 2024');
			expect(new kk_date('2024-01-21').format('Do MMMM YYYY')).toBe('21st January 2024');
			expect(new kk_date('2024-01-22').format('Do MMMM YYYY')).toBe('22nd January 2024');
		});

		test('should format Do MMM YYYY (ordinal short month)', () => {
			expect(new kk_date('2024-03-01').format('Do MMM YYYY')).toBe('1st Mar 2024');
			expect(new kk_date('2024-03-15').format('Do MMM YYYY')).toBe('15th Mar 2024');
			expect(new kk_date('2024-03-23').format('Do MMM YYYY')).toBe('23rd Mar 2024');
		});

		test('should format DD MMMM dddd YYYY', () => {
			const date = new kk_date('2024-01-15'); // Monday
			const result = date.format('DD MMMM dddd YYYY');
			expect(result).toBe('15 January Monday 2024');
		});

		test('should format DD MMMM dddd, YYYY', () => {
			const date = new kk_date('2024-01-15');
			const result = date.format('DD MMMM dddd, YYYY');
			expect(result).toBe('15 January Monday, 2024');
		});

		test('should format dddd, DD MMMM YYYY', () => {
			const date = new kk_date('2024-01-15');
			const result = date.format('dddd, DD MMMM YYYY');
			expect(result).toBe('Monday, 15 January 2024');
		});

		test('should format DD MMMM dddd', () => {
			const date = new kk_date('2024-01-15');
			const result = date.format('DD MMMM dddd');
			expect(result).toBe('15 January Monday');
		});

		test('should format DD MMMM', () => {
			const date = new kk_date('2024-08-19');
			const result = date.format('DD MMMM');
			expect(result).toBe('19 August');
		});

		test('should format MMMM YYYY', () => {
			const date = new kk_date('2024-01-15');
			const result = date.format('MMMM YYYY');
			expect(result).toBe('January 2024');
		});

		test('should format MMM YYYY', () => {
			const date = new kk_date('2024-01-15');
			const result = date.format('MMM YYYY');
			expect(result).toBe('Jan 2024');
		});

		test('should format DD MMM YYYY', () => {
			const date = new kk_date('2024-01-15');
			const result = date.format('DD MMM YYYY');
			expect(result).toBe('15 Jan 2024');
		});

		test('should format DD MMM', () => {
			const date = new kk_date('2024-01-15');
			const result = date.format('DD MMM');
			expect(result).toBe('15 Jan');
		});

		test('should format DD MMM YYYY HH:mm', () => {
			const date = new kk_date('2024-01-15T14:30:00');
			const result = date.format('DD MMM YYYY HH:mm');
			expect(result).toBe('15 Jan 2024 14:30');
		});

		test('should format YYYY MMM DD', () => {
			const date = new kk_date('2024-01-15');
			const result = date.format('YYYY MMM DD');
			expect(result).toBe('2024 Jan 15');
		});

		test('should format YYYY MMMM DD', () => {
			const date = new kk_date('2024-01-15');
			const result = date.format('YYYY MMMM DD');
			expect(result).toBe('2024 January 15');
		});

		test('should format YYYYMMDD', () => {
			const date = new kk_date('2024-01-15');
			const result = date.format('YYYYMMDD');
			expect(result).toBe('20240115');
		});

		test('should format YYYY-MM', () => {
			const date = new kk_date('2024-01-15');
			const result = date.format('YYYY-MM');
			expect(result).toBe('2024-01');
		});
	});

	describe('add() with timezone-aware operations', () => {
		test('should add months with timezone', () => {
			const date = new kk_date('2024-01-31T12:00:00Z');
			date.config({ timezone: 'America/New_York' });
			date.add(1, 'months');
			// 07:00 in New York on Jan 31, plus 1 month: Feb 29 (2024 is leap year), at the same time of day
			expect(date.format('YYYY-MM-DD HH:mm Z')).toBe('2024-02-29 07:00 -05:00');
			expect(date.toISOString()).toBe('2024-02-29T12:00:00.000Z');
		});

		test('should add days with timezone', () => {
			const date = new kk_date('2024-01-15T12:00:00Z');
			date.config({ timezone: 'Asia/Tokyo' });
			date.add(5, 'days');
			expect(date.format('YYYY-MM-DD HH:mm Z')).toBe('2024-01-20 21:00 +09:00');
		});
	});

	describe('set() changes one field and leaves the others', () => {
		test.each([
			['years', 2025, '2025-01-15 10:20:30'],
			['months', 6, '2024-07-15 10:20:30'], // months are 0-based in set()/get(), like moment and Date: 6 is July
			['days', 20, '2024-01-20 10:20:30'],
			['hours', 15, '2024-01-15 15:20:30'],
			['minutes', 45, '2024-01-15 10:45:30'],
			['seconds', 5, '2024-01-15 10:20:05'],
		])('%s', (unit, value, expected) => {
			const date = new kk_date('2024-01-15T10:20:30');
			expect(date.set(unit, value)).toBe(date);
			expect(date.format('YYYY-MM-DD HH:mm:ss')).toBe(expected);
			expect(date.get(unit)).toBe(value);
		});
	});

	describe('get() operations', () => {
		test('should get year', () => {
			const date = new kk_date('2024-06-15');
			expect(date.get('years')).toBe(2024);
		});

		test('should get month', () => {
			const date = new kk_date('2024-06-15');
			expect(date.get('months')).toBe(5); // 0-based: June
		});

		test('should get day', () => {
			const date = new kk_date('2024-06-15');
			expect(date.get('days')).toBe(15);
		});

		test('should get hours', () => {
			const date = new kk_date('2024-06-15T14:30:45');
			expect(date.get('hours')).toBe(14);
		});

		test('should get minutes', () => {
			const date = new kk_date('2024-06-15T14:30:45');
			expect(date.get('minutes')).toBe(30);
		});

		test('should get seconds', () => {
			const date = new kk_date('2024-06-15T14:30:45');
			expect(date.get('seconds')).toBe(45);
		});
	});

	describe('startOf/endOf operations', () => {
		test.each([
			['years', '2024-01-01 00:00:00.000', '2024-12-31 23:59:59.999'],
			['months', '2024-06-01 00:00:00.000', '2024-06-30 23:59:59.999'],
			['weeks', '2024-06-09 00:00:00.000', '2024-06-15 23:59:59.999'],
			['days', '2024-06-15 00:00:00.000', '2024-06-15 23:59:59.999'],
			['hours', '2024-06-15 14:00:00.000', '2024-06-15 14:59:59.999'],
			['minutes', '2024-06-15 14:30:00.000', '2024-06-15 14:30:59.999'],
			['seconds', '2024-06-15 14:30:45.000', '2024-06-15 14:30:45.999'],
		])('%s', (unit, start, end) => {
			for (const text of ['2024-06-15 14:30:45', '2024-06-15T14:30:45']) {
				expect(new kk_date(text).startOf(unit).format('YYYY-MM-DD HH:mm:ss.SSS')).toBe(start);
				expect(new kk_date(text).endOf(unit).format('YYYY-MM-DD HH:mm:ss.SSS')).toBe(end);
			}
		});
	});

	describe('config error handling (lines 1975-1981)', () => {
		test('should throw for invalid locale', () => {
			// (the error is that of the engine)
			expect(() => kk_date.config({ locale: 'invalid-locale-xyz' })).toThrow(/locale/i);
			expect(new kk_date('2024-01-15').format('dddd')).toBe('Monday');
		});

		test('should accept valid locale', () => {
			try {
				kk_date.config({ locale: 'tr' });
				expect(new kk_date('2024-01-15').format('dddd')).toBe('Pazartesi');
			} finally {
				kk_date.config({ locale: 'en' });
			}
			expect(new kk_date('2024-01-15').format('dddd')).toBe('Monday');
		});
	});

	describe('valueOf and valueOfLocal', () => {
		test('valueOf should return timestamp', () => {
			const date = new kk_date('2024-01-15T12:00:00Z');
			const value = date.valueOf();
			expect(value).toBe(Date.UTC(2024, 0, 15, 12));
		});

		test('valueOfLocal equals valueOf while the global timezone is the system timezone', () => {
			const date = new kk_date('2024-01-15T12:00:00');
			expect(date.valueOfLocal()).toBe(new Date(2024, 0, 15, 12).getTime());
		});
	});

	describe('format with null template', () => {
		test('should return ISO format with timezone offset when template is null', () => {
			const date = new kk_date('2024-01-15T12:30:45');
			const result = date.format(null);
			expect(result).toMatch(/^2024-01-15T12:30:45[+-]\d{2}:\d{2}$/);
			expect(new Date(result).getTime()).toBe(new Date(2024, 0, 15, 12, 30, 45).getTime()); // the offset is the right one
		});
	});

	describe('X and x format (timestamp)', () => {
		test('should format as Unix timestamp (X)', () => {
			const date = new kk_date('2024-01-15T00:00:00Z');
			const result = date.format('X');
			// Unix timestamp for 2024-01-15T00:00:00Z is exactly 1705276800
			expect(result).toBe(1705276800);
		});

		test('should format as millisecond timestamp (x)', () => {
			const date = new kk_date('2024-01-15T00:00:00Z');
			const result = date.format('x');
			// Millisecond timestamp for 2024-01-15T00:00:00Z is exactly 1705276800000
			expect(result).toBe(1705276800000);
		});
	});

	describe('Various date formats parsing', () => {
		test('should parse MM/DD/YYYY format', () => {
			const date = new kk_date('01/15/2024');
			expect(date.isValid()).toBe(true);
			expect(date.format('YYYY-MM-DD')).toBe('2024-01-15');
		});

		test('should parse YYYYMMDD format', () => {
			const date = new kk_date('20240115');
			expect(date.isValid()).toBe(true);
			expect(date.format('YYYY-MM-DD')).toBe('2024-01-15');
		});

		test('should parse YYYY-MM format', () => {
			expect(new kk_date('2024-03').format('YYYY-MM-DD HH:mm:ss')).toBe('2024-03-01 00:00:00');
		});
	});
});
