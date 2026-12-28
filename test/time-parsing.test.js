const { describe, test, expect, beforeEach, afterEach } = require('@jest/globals');
const kk_date = require('../index');
const { pinToOrdinaryDay } = require('./helpers/ordinary-day');

kk_date.config({ timezone: 'UTC' });

describe('Time Parsing Tests', () => {
	describe('Basic Time Parsing', () => {
		test('parse HH:mm:ss format', () => {
			const time1 = new kk_date('12:30:45');
			const time2 = new kk_date('00:00:00');
			const time3 = new kk_date('23:59:59');

			expect(time1.format('HH:mm:ss')).toBe('12:30:45');
			expect(time2.format('HH:mm:ss')).toBe('00:00:00');
			expect(time3.format('HH:mm:ss')).toBe('23:59:59');
		});

		test('parse HH:mm format', () => {
			const time1 = new kk_date('12:30');
			const time2 = new kk_date('00:00');
			const time3 = new kk_date('23:59');

			expect(time1.format('HH:mm')).toBe('12:30');
			expect(time2.format('HH:mm')).toBe('00:00');
			expect(time3.format('HH:mm')).toBe('23:59');
		});

		test('parse HH:mm:ss.SSS format', () => {
			const time1 = new kk_date('12:30:45.123');
			const time2 = new kk_date('00:00:00.000');
			const time3 = new kk_date('23:59:59.999');

			// kk_date milliseconds'ı .000 olarak formatlar
			expect(time1.format('HH:mm:ss.SSS')).toBe('12:30:45.123');
			expect(time2.format('HH:mm:ss.SSS')).toBe('00:00:00.000');
			expect(time3.format('HH:mm:ss.SSS')).toBe('23:59:59.999');
		});
	});

	describe('Time Parsing with Explicit Format', () => {
		test('parse with HH:mm:ss format', () => {
			const time1 = new kk_date('12:30:45', 'HH:mm:ss');
			const time2 = new kk_date('00:00:00', 'HH:mm:ss');
			const time3 = new kk_date('23:59:59', 'HH:mm:ss');

			expect(time1.format('HH:mm:ss')).toBe('12:30:45');
			expect(time2.format('HH:mm:ss')).toBe('00:00:00');
			expect(time3.format('HH:mm:ss')).toBe('23:59:59');
		});

		test('parse with HH:mm format', () => {
			const time1 = new kk_date('12:30', 'HH:mm');
			const time2 = new kk_date('00:00', 'HH:mm');
			const time3 = new kk_date('23:59', 'HH:mm');

			expect(time1.format('HH:mm')).toBe('12:30');
			expect(time2.format('HH:mm')).toBe('00:00');
			expect(time3.format('HH:mm')).toBe('23:59');
		});

		test('parse with HH:mm:ss.SSS format', () => {
			const time1 = new kk_date('12:30:45.123', 'HH:mm:ss.SSS');
			const time2 = new kk_date('00:00:00.000', 'HH:mm:ss.SSS');
			const time3 = new kk_date('23:59:59.999', 'HH:mm:ss.SSS');

			// kk_date milliseconds'ı .000 olarak formatlar
			expect(time1.format('HH:mm:ss.SSS')).toBe('12:30:45.123');
			expect(time2.format('HH:mm:ss.SSS')).toBe('00:00:00.000');
			expect(time3.format('HH:mm:ss.SSS')).toBe('23:59:59.999');
		});
	});

	describe('12-Hour Time Parsing', () => {
		test('parse 12-hour format with AM/PM', () => {
			// Test parsing of 12-hour format and output formatting
			expect(new kk_date('12:00:00 AM').format('hh:mm:ss')).toBe('12:00:00 AM');
			expect(new kk_date('12:00:00 PM').format('hh:mm:ss')).toBe('12:00:00 PM');
			expect(new kk_date('01:30:45 AM').format('hh:mm:ss')).toBe('01:30:45 AM');
			expect(new kk_date('01:30:45 PM').format('hh:mm:ss')).toBe('01:30:45 PM');
			expect(new kk_date('11:59:59 PM').format('hh:mm:ss')).toBe('11:59:59 PM');

			// Test conversion to 24-hour format
			expect(new kk_date('12:00:00 AM').format('HH:mm:ss')).toBe('00:00:00');
			expect(new kk_date('12:00:00 PM').format('HH:mm:ss')).toBe('12:00:00');
			expect(new kk_date('01:30:45 AM').format('HH:mm:ss')).toBe('01:30:45');
			expect(new kk_date('01:30:45 PM').format('HH:mm:ss')).toBe('13:30:45');
			expect(new kk_date('11:59:59 PM').format('HH:mm:ss')).toBe('23:59:59');
		});

		test('parse 12-hour format with milliseconds', () => {
			// Test parsing of 12-hour format with milliseconds
			expect(new kk_date('12:30:45.123 AM').format('hh:mm:ss.SSS')).toBe('12:30:45.123 AM');
			expect(new kk_date('12:30:45.123 PM').format('hh:mm:ss.SSS')).toBe('12:30:45.123 PM');
			expect(new kk_date('01:30:45.999 AM').format('hh:mm:ss.SSS')).toBe('01:30:45.999 AM');
			expect(new kk_date('01:30:45.999 PM').format('hh:mm:ss.SSS')).toBe('01:30:45.999 PM');
		});
	});

	describe('DateTime Parsing', () => {
		test('parse date with time', () => {
			const dateTime1 = new kk_date('2024-08-19 12:30:45');
			const dateTime2 = new kk_date('2024-08-19 00:00:00');
			const dateTime3 = new kk_date('2024-08-19 23:59:59');

			expect(dateTime1.format('YYYY-MM-DD HH:mm:ss')).toBe('2024-08-19 12:30:45');
			expect(dateTime2.format('YYYY-MM-DD HH:mm:ss')).toBe('2024-08-19 00:00:00');
			expect(dateTime3.format('YYYY-MM-DD HH:mm:ss')).toBe('2024-08-19 23:59:59');
		});

		test('parse date with time using explicit format', () => {
			const dateTime1 = new kk_date('2024-08-19 12:30:45', 'YYYY-MM-DD HH:mm:ss');
			const dateTime2 = new kk_date('19.08.2024 12:30:45', 'DD.MM.YYYY HH:mm:ss');
			const dateTime3 = new kk_date('19-08-2024 12:30:45', 'DD-MM-YYYY HH:mm:ss');

			expect(dateTime1.format('YYYY-MM-DD HH:mm:ss')).toBe('2024-08-19 12:30:45');
			expect(dateTime2.format('DD.MM.YYYY HH:mm:ss')).toBe('19.08.2024 12:30:45');
			expect(dateTime3.format('DD-MM-YYYY HH:mm:ss')).toBe('19-08-2024 12:30:45');
		});

		test('parse ISO format with time', () => {
			const dateTime1 = new kk_date('2024-08-19T12:30:45');
			const dateTime2 = new kk_date('2024-08-19T00:00:00');
			const dateTime3 = new kk_date('2024-08-19T23:59:59');

			// without a zone they are wall clocks: the same in every timezone
			expect(dateTime1.format('YYYY-MM-DDTHH:mm:ss')).toBe('2024-08-19T12:30:45');
			expect(dateTime2.format('YYYY-MM-DDTHH:mm:ss')).toBe('2024-08-19T00:00:00');
			expect(dateTime3.format('YYYY-MM-DDTHH:mm:ss')).toBe('2024-08-19T23:59:59');
		});
	});

	// In the timezone of the system, which has parsers of its own: today has to have a midnight there
	describe('Time Overflow Parsing', () => {
		pinToOrdinaryDay();
		beforeEach(() => {
			kk_date.config({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
		});
		afterEach(() => {
			kk_date.config({ timezone: 'UTC' });
		});

		test('parse hours overflow', () => {
			// 24 to 29 are the hours after midnight; "today" is the day of the timezone
			const today = new kk_date().format('YYYY-MM-DD');
			const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
			expect(new kk_date('23:00:00').format('YYYY-MM-DD HH:mm:ss')).toBe(`${today} 23:00:00`);
			expect(new kk_date('24:00:00').format('YYYY-MM-DD HH:mm:ss')).toBe(`${tomorrow} 00:00:00`);
			expect(new kk_date('25:00:00').format('YYYY-MM-DD HH:mm:ss')).toBe(`${tomorrow} 01:00:00`);
			expect(new kk_date('29:59:59').format('YYYY-MM-DD HH:mm:ss')).toBe(`${tomorrow} 05:59:59`);
			for (const text of ['30:00:00', '48:00:00', '49:00:00']) {
				expect(() => new kk_date(text)).toThrow('Invalid Date');
			}
		});

		test('parse minutes overflow', () => {
			for (const text of ['12:60:00', '12:120:00', '23:60:00', '12:90:00']) {
				expect(() => new kk_date(text)).toThrow('Invalid Date');
			}
		});

		test('parse seconds overflow', () => {
			// These times do not exist. Up to 5.1.1 the engine took the seconds for a year: '12:30:60' was
			// 12:30 on 1 January 1960, which these lines locked by looking at the time of day only.
			for (const text of ['12:30:60', '12:30:120', '23:59:60', '12:30:90']) {
				expect(() => new kk_date(text)).toThrow('Invalid Date');
			}
		});

		test('parse complex overflow scenarios', () => {
			expect(() => new kk_date('25:60:60')).toThrow('Invalid Date');
			expect(() => new kk_date('48:120:3600')).toThrow('Invalid Date');
			expect(() => new kk_date('23:59:60')).toThrow('Invalid Date');
		});
	});

	describe('Partial Time Parsing', () => {
		test('parse partial time inputs', () => {
			// '12' alone was December 1, 2001 (the engine reads a month)
			expect(() => new kk_date('12')).toThrow('Invalid Date');
			const time2 = new kk_date('12:30');
			const time3 = new kk_date('12:30:45');
			const time4 = new kk_date('12:30:45.123');

			expect(time2.format('HH:mm:ss')).toBe('12:30:00');
			expect(time3.format('HH:mm:ss')).toBe('12:30:45');
			expect(time4.format('HH:mm:ss.SSS')).toBe('12:30:45.123');
		});

		test('parse time with leading zeros', () => {
			const time1 = new kk_date('01:02:03');
			const time2 = new kk_date('09:08:07');
			const time3 = new kk_date('00:00:00');

			expect(time1.format('HH:mm:ss')).toBe('01:02:03');
			expect(time2.format('HH:mm:ss')).toBe('09:08:07');
			expect(time3.format('HH:mm:ss')).toBe('00:00:00');
		});
	});

	describe('Time Parsing Edge Cases', () => {
		test('parse boundary times', () => {
			const time1 = new kk_date('00:00:00');
			const time2 = new kk_date('23:59:59');
			const time3 = new kk_date('12:00:00');

			expect(time1.format('HH:mm:ss')).toBe('00:00:00');
			expect(time2.format('HH:mm:ss')).toBe('23:59:59');
			expect(time3.format('HH:mm:ss')).toBe('12:00:00');
		});

		test('parse large time values', () => {
			expect(() => new kk_date('100:00:00')).toThrow('Invalid Date');
			expect(() => new kk_date('12:120:00')).toThrow('Invalid Date');
		});

		test('parse zero and minimal values', () => {
			const time1 = new kk_date('00:00:00');
			const time2 = new kk_date('00:00:01');
			const time3 = new kk_date('00:01:00');
			const time4 = new kk_date('01:00:00');

			expect(time1.format('HH:mm:ss')).toBe('00:00:00');
			expect(time2.format('HH:mm:ss')).toBe('00:00:01');
			expect(time3.format('HH:mm:ss')).toBe('00:01:00');
			expect(time4.format('HH:mm:ss')).toBe('01:00:00');
		});
	});

	describe('Time Parsing with Different Locales', () => {
		test('parse time with Turkish locale', () => {
			const time = new kk_date('12:30:45').config({ locale: 'tr-TR' });
			expect(time.format('HH:mm:ss')).toBe('12:30:45');
		});

		test('parse time with English locale', () => {
			const time = new kk_date('12:30:45').config({ locale: 'en-US' });
			expect(time.format('HH:mm:ss')).toBe('12:30:45');
		});

		test('parse time with French locale', () => {
			const time = new kk_date('12:30:45').config({ locale: 'fr-FR' });
			expect(time.format('HH:mm:ss')).toBe('12:30:45');
		});
	});

	describe('Time Parsing Validation', () => {
		test('validate detected formats', () => {
			const time1 = new kk_date('12:30:45');
			const time2 = new kk_date('12:30:45.123');
			const time3 = new kk_date('12:30');

			expect(time1.detected_format).toBe('HH:mm:ss');
			expect(time2.detected_format).toBe('HH:mm:ss.SSS'); // kk_date milliseconds'ı ayrı format olarak algılamıyor
			expect(time3.detected_format).toBe('HH:mm');
		});
	});

	describe('Time Parsing Performance', () => {
		test('parse multiple time formats consistently', () => {
			const times = {
				'00:00:00': '00:00:00.000',
				'12:00:00': '12:00:00.000',
				'23:59:59': '23:59:59.000',
				'12:30:45': '12:30:45.000',
				'12:30:45.123': '12:30:45.123',
				'12:30': '12:30:00.000',
			};

			for (const [input, expected] of Object.entries(times)) {
				expect(new kk_date(input).format('HH:mm:ss.SSS')).toBe(expected);
			}
		});

		test('parse time with arithmetic operations', () => {
			// add() changes the instance: 1, 1 + 2, 1 + 2 + 3, … minutes after twelve
			const time = new kk_date('12:00:00');
			const shown = [];
			for (let i = 1; i <= 10; i++) {
				shown.push(new kk_date(time.add(i, 'minutes').format('HH:mm:ss')).format('HH:mm:ss'));
			}
			expect(shown).toEqual([1, 3, 6, 10, 15, 21, 28, 36, 45, 55].map((minutes) => `12:${String(minutes).padStart(2, '0')}:00`));
		});
	});

	describe('Time Parsing Error Handling', () => {
		test('handle invalid time formats gracefully', () => {
			expect(() => new kk_date('25:60:60')).toThrow('Invalid Date');
			expect(() => new kk_date('12:30:45:67')).toThrow('Invalid Date');
		});

		test('handle empty and null inputs', () => {
			expect(() => new kk_date('')).toThrow('Invalid Date');
			expect(() => new kk_date(null)).toThrow('Invalid Date');
			expect(() => new kk_date(undefined)).toThrow('Invalid Date');
		});
	});
});
