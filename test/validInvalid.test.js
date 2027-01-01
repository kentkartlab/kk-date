const { describe, test, expect } = require('@jest/globals');
const kk_date = require('../index');
const { pinToOrdinaryDay } = require('./helpers/ordinary-day');
const test_date = '2024-08-19';
const test_time = '23:50:59';

describe('kk_date valid / invalid', () => {
	pinToOrdinaryDay(); // (one of the texts is in the current year)

	test('invalid date', () => {
		expect(() => {
			new kk_date('asfasf1231231231asdasd').getDate();
		}).toThrow('Invalid Date');
		expect(() => {
			new kk_date(new Date('123123asdsad21231')).getDate();
		}).toThrow('Invalid Date');
		expect(() => {
			new kk_date(`${test_date} ${test_time}`).isSame('123123assadfa21312s');
		}).toThrow('Invalid Date');
		expect(() => {
			new kk_date(`${test_date} asdasd`);
		}).toThrow('Invalid Date');
		expect(() => {
			new kk_date(`${test_date}a 23:25:00`);
		}).toThrow('Invalid Date');
		expect(() => {
			new kk_date(null);
		}).toThrow('Invalid Date');
		expect(() => {
			new kk_date(undefined);
		}).toThrow('Invalid Date');
		expect(() => new kk_date('32 Aug 2024').getDate()).toThrow('Invalid Date');
		expect(() => new kk_date('19 Invalid 2024').getDate()).toThrow('Invalid Date');
	});

	test('is valid', () => {
		const parsed = (input) => {
			const date = new kk_date(input);
			expect(date.isValid()).toBe(true);
			return date.format('YYYY-MM-DD HH:mm:ss');
		};
		expect(parsed(`${test_date} ${test_time}`)).toBe('2024-08-19 23:50:59');
		expect(parsed('Jan 2024')).toBe('2024-01-01 00:00:00');
		expect(parsed('19 Aug 2024')).toBe('2024-08-19 00:00:00');
		expect(parsed('19 Aug')).toBe('2024-08-19 00:00:00');
		expect(parsed('19 Aug 2024 14:30')).toBe('2024-08-19 14:30:00');
	});

	test('duration invalid time', () => {
		expect(() => kk_date.duration('')).toThrow('Invalid amount for duration: (string)');
		expect(() => kk_date.duration(0.5)).toThrow('Invalid amount for duration: 0.5');
		expect(() => kk_date.duration(Number.NaN)).toThrow('Invalid amount for duration: NaN');
	});

	test('duration invalid type', () => {
		expect(() => kk_date.duration(10, 'day')).toThrow('Invalid unit for duration: day. Must be');
		expect(() => kk_date.duration(10, '')).toThrow('Invalid unit for duration: . Must be');
		expect(() => kk_date.duration(10)).toThrow('Invalid unit for duration: undefined. Must be');
		expect(() => kk_date.duration(0)).toThrow('Invalid unit for duration: undefined. Must be');
		expect(() => kk_date.duration(-3)).toThrow('Invalid unit for duration: undefined. Must be');
	});

	test('duration with invalid inputs', () => {
		const date = new kk_date();
		expect(() => date.duration(null)).toThrow('Invalid amount for duration: null');
		expect(() => date.duration(undefined)).toThrow('Invalid amount for duration: undefined');
		expect(() => date.duration('not a number')).toThrow('Invalid amount for duration: not a number (string)');
	});

	test('a value that does not match the given template is rejected', () => {
		expect(() => new kk_date('2025-01-31', 'HH:mm:ss')).toThrow('Invalid format ! HH:mm:ss !');
		expect(() => new kk_date('2025-01-31', 'HH:mm')).toThrow('Invalid format ! HH:mm !');
		expect(() => new kk_date('2025-01-31', 'DD.MM.YYYY')).toThrow('Invalid format ! DD.MM.YYYY !');
	});

	// (up to 5.2.0 both threw 'Unsupported Format!')
	test('a value has to match a template that is not one of the predefined formats as well', () => {
		expect(new kk_date('2025/01/31', 'YYYY/MM/DD').format('YYYY-MM-DD')).toBe('2025-01-31');
		expect(() => new kk_date('2025-01-31', 'YYYY/MM/DD')).toThrow('Invalid format ! YYYY/MM/DD !');
	});
});
