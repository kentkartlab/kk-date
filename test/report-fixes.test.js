const { describe, test, expect, beforeAll, afterAll } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');
const { format_types_regex, common_languages } = require('../constants');
const { formatValidators } = require('../src/validate/numeric');
const { pinToOrdinaryDay } = require('./helpers/ordinary-day');

describe('validator parity with legacy regexes (default mode is bit-for-bit identical)', () => {
	// Every template that gained a hand-written validator must accept/reject exactly what its
	// legacy regex in format_types_regex does when is_strict is false — quirks included
	// (2-digit years via the empty year alternative, hours 20-29, HH:mm with an :ss tail).
	const corpus = [
		'2024-08-23',
		'2024-8-23',
		'05-12-31',
		'17-01-01',
		'22-12-31',
		'1600-01-01',
		'1699-12-31',
		'1700-01-01',
		'2199-12-31',
		'2200-01-01',
		'2021-02-30',
		'2024-02-29',
		'2023-02-29',
		'2021-04-31',
		'2024-00-10',
		'2024-13-01',
		'2024-01-00',
		'2024-01-32',
		'2024-31-01',
		'2024-15-13',
		'2024-01-15 14:30:45',
		'2024-01-15 25:30:45',
		'2024-01-15 29:59:59',
		'2024-01-15 30:00:00',
		'2024-01-15 12:60:00',
		'2024-01-15 12:30:60',
		'2024-01-15 14:30',
		'2024-01-15 24:00',
		'05-12-31 14:30:45',
		'05-12-31 14:30',
		'2024.01.15',
		'24.01.15',
		'2024.01.15 26:00:00',
		'2024.01.15 14:30',
		'15.01.2024',
		'15.01.24',
		'31.12.2024 23:59:59',
		'15.01.2024 26:30',
		'15-01-2024',
		'15-01-24',
		'15-01-2024 25:00:00',
		'15-01-2024 24:30',
		'15/01/2024',
		'01/15/2024',
		'13/01/2024',
		'31/04/2024',
		'2024/01/15',
		'2024-08',
		'2024-13',
		'1699-01',
		'20240823',
		'20240229',
		'20230229',
		'20241301',
		'20240132',
		'240823',
		'050101',
		'20240115143045',
		'20240115253045',
		'241301120000',
		'240115143045',
		'2024-01-15T14:30:45',
		'2024-01-15T24:00:00',
		'24:00:00',
		'25:00:00',
		'29:59:59',
		'30:00:00',
		'23:59:59',
		'12:60:00',
		'12:30:60',
		'13:45',
		'25:00',
		'13:45:30',
		'13:45:30.123',
		'13:45:30.1234',
		'03:45',
		'3:45',
		'60:00',
		'03:60',
		'12',
		'29',
		'30',
		'59',
		'60',
		'00',
		'1999',
		'2024',
		'2400',
		'invalid',
		'',
		' ',
		'2024-01-15 ',
		' 2024-01-15',
		20240115,
		240823,
		123,
		true,
		{},
	];

	test('every hand-written validator matches its legacy regex over the corpus', () => {
		const mismatches = [];
		for (const [template, validator] of formatValidators) {
			const regex = format_types_regex[template];
			expect(regex).toBeDefined();
			for (const input of corpus) {
				const expected = regex.test(input);
				const actual = validator(input, false);
				if (actual !== expected) {
					mismatches.push(`${template} × ${JSON.stringify(input)}: validator=${actual} regex=${expected}`);
				}
			}
		}
		expect(mismatches).toEqual([]);
	});

	test('strict mode only ever narrows the default mode (never widens)', () => {
		const widened = [];
		for (const [template, validator] of formatValidators) {
			for (const input of corpus) {
				if (validator(input, true) && !validator(input, false)) {
					widened.push(`${template} × ${JSON.stringify(input)}`);
				}
			}
		}
		expect(widened).toEqual([]);
	});
});

describe('every character and every field of every hand-written validator', () => {
	// Starts from accepted inputs of the template (4-digit year and, where the legacy regex allows it,
	// 2-digit year) and changes one thing at a time: each character to every other relevant character,
	// each 2-digit field to 00-99, each 4-digit year to the edges of the range, one character more or
	// less. A single wrong comparison in a validator (a separator, a boundary) shows up here.
	const SAMPLE = { YYYY: '2023', MM: '10', DD: '11', HH: '12', mm: '13', ss: '14', SSS: '156' };
	const CHARACTERS = '0123456789-./: TxZ,'.split('');
	const YEARS = ['0000', '1000', '1699', '1700', '1899', '1900', '2000', '2024', '2199', '2200', '9999'];

	function variants(template) {
		const inputs = new Set();
		const tokens = template.match(/YYYY|MM|DD|HH|mm|SSS|ss|[^A-Za-z]|T/g);
		const build = (index, value) => tokens.map((token, i) => (i === index ? value : (SAMPLE[token] ?? token))).join('');
		const bases = [build(-1, '')];
		if (template.includes('YYYY')) {
			bases.push(build(tokens.indexOf('YYYY'), '23'));
		}
		for (const base of bases) {
			inputs.add(base);
			for (let i = 0; i <= base.length; i++) {
				inputs.add(base.slice(0, i) + base.slice(i + 1));
				for (const character of CHARACTERS) {
					inputs.add(base.slice(0, i) + character + base.slice(i + 1));
					inputs.add(base.slice(0, i) + character + base.slice(i));
				}
			}
		}
		tokens.forEach((token, index) => {
			if (token === 'YYYY') {
				for (const year of YEARS) {
					inputs.add(build(index, year));
					inputs.add(build(index, year).replace('10', '02').replace('11', '29'));
				}
				for (const year of ['00', '01', '68', '69', '99']) {
					inputs.add(build(index, year));
				}
			} else if (SAMPLE[token] !== undefined && token !== 'SSS') {
				for (let value = 0; value < 100; value++) {
					inputs.add(build(index, String(value).padStart(2, '0')));
				}
			}
		});
		// month lengths and the 24:00 special case need two fields at once
		if (template.includes('MM') && template.includes('DD')) {
			for (let month = 1; month <= 12; month++) {
				for (const day of ['28', '29', '30', '31']) {
					inputs.add(tokens.map((t) => (t === 'MM' ? String(month).padStart(2, '0') : t === 'DD' ? day : (SAMPLE[t] ?? t))).join(''));
				}
			}
		}
		if (template.includes('HH')) {
			for (const [mm, ss, SSS] of [
				['00', '00', '000'],
				['01', '00', '000'],
				['00', '01', '000'],
				['00', '00', '001'],
			]) {
				inputs.add(tokens.map((t) => ({ ...SAMPLE, HH: '24', mm, ss, SSS })[t] ?? t).join(''));
			}
		}
		return [...inputs];
	}

	const templates = [...formatValidators.keys()];

	// moment reads a bare 'DD' in the CURRENT month, so it rejects '30' in February and '31' in April;
	// kk-date validates the day on its own (1-31). Pin moment to a 31-day month.
	const momentNow = moment.now;
	beforeAll(() => {
		moment.now = () => Date.UTC(2024, 0, 15, 12);
	});
	afterAll(() => {
		moment.now = momentNow;
	});

	test.each(templates)('%s: default mode equals the legacy regex', (template) => {
		const inputs = variants(template);
		const accepted = inputs.filter((input) => format_types_regex[template].test(input));
		// the corpus has to contain both answers, otherwise the comparison below proves nothing
		expect(accepted.length).toBeGreaterThan(1);
		expect(accepted.length).toBeLessThan(inputs.length);
		expect(inputs.filter((input) => kk_date.isValid(input, template))).toEqual(accepted);
	});

	test.each(templates)('%s: strict mode accepts what the default mode and moment strict both accept', (template) => {
		const inputs = variants(template);
		const accepted = inputs.filter((input) => format_types_regex[template].test(input) && moment(input, template, true).isValid());
		expect(accepted.length).toBeGreaterThan(0);
		expect(inputs.filter((input) => kk_date.isValid(input, template, true))).toEqual(accepted);
	});
});

describe('strict mode of text, unpadded and 12-hour templates equals moment strict', () => {
	const pad = (n) => String(n).padStart(2, '0');
	const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
	const MONTHS = ['January', 'Jan', 'February', 'Feb', 'May', 'September', 'Sep', 'Foo'];
	const days = [...range(0, 32).map(String), ...range(0, 9).map(pad)];
	const ordinals = range(0, 32).map((day) => moment.localeData('en').ordinal(day));
	const clock = range(0, 14).flatMap((hour) => [String(hour), pad(hour)]);

	const CASES = {
		'D MMMM YYYY': days.flatMap((day) => MONTHS.map((month) => `${day} ${month} 2023`)),
		'DD MMMM YYYY': days.flatMap((day) => MONTHS.map((month) => `${day} ${month} 2024`)),
		'DD MMM YYYY': days.flatMap((day) => MONTHS.map((month) => `${day} ${month} 2024`)),
		'Do MMMM YYYY': [...ordinals, ...days].flatMap((day) => MONTHS.map((month) => `${day} ${month} 2024`)),
		'D/M/YYYY': days.flatMap((day) => ['0', '1', '2', '02', '4', '12', '13'].map((month) => `${day}/${month}/2023`)),
		'dddd, DD MMMM YYYY': range(1, 31).flatMap((day) => ['Monday', 'Mon', 'Friday'].map((name) => `${name}, ${pad(day)} January 2024`)),
		'h:mm A': clock.flatMap((hour) => ['AM', 'pm', 'XM', ''].map((meridiem) => `${hour}:30 ${meridiem}`)),
		'hh:mm:ss A': clock.flatMap((hour) => ['30:15', '60:15', '30:60'].map((rest) => `${hour}:${rest} PM`)),
		'H:mm': range(0, 30).flatMap((hour) => ['00', '01', '60'].flatMap((minute) => [`${hour}:${minute}`, `${pad(hour)}:${minute}`])),
		'YYYY/MM/DD HH:mm:ss.SSS': ['23:59:59.999', '24:00:00.000', '24:00:00.001', '25:00:00.000', '12:60:00.000', '12:00:60.000', '12:00:00.00'].map(
			(time) => `2024/02/29 ${time}`,
		),
	};

	// kk-date knows the names of all languages of the engine, and those are not the same in every version: up to CLDR 46 (Node.js
	// before 22.16) the short name of September in Estonian is "september", so that MMM takes it there.
	const isShortNameSomewhere = (name, month) =>
		common_languages.some((language) =>
			[{ month: 'short' }, { month: 'short', day: 'numeric', year: 'numeric' }].some((options) =>
				new Intl.DateTimeFormat(language, { ...options, calendar: 'gregory' })
					.formatToParts(new Date(2024, month, 15))
					.some(({ type, value }) => type === 'month' && value.toLowerCase() === name.toLowerCase()),
			),
		);
	const takesNameOfAnotherLanguage = (input, template) => {
		const [name] = /[A-Z][a-z]+/.exec(input) ?? [''];
		const month = moment.months().indexOf(name);
		const inEnglish = input.replace(name, name.slice(0, 3));
		return template.includes(' MMM ') && month !== -1 && moment(inEnglish, template, true).isValid() && isShortNameSomewhere(name, month);
	};

	test.each(Object.keys(CASES))('%s', (template) => {
		const inputs = CASES[template];
		const accepted = inputs.filter((input) => moment(input, template, true).isValid());
		expect(accepted.length).toBeGreaterThan(0);
		expect(accepted.length).toBeLessThan(inputs.length);
		const actual = inputs.filter((input) => kk_date.isValid(input, template, true));
		const names = new Set(actual.filter((input) => !accepted.includes(input) && takesNameOfAnotherLanguage(input, template)));
		expect(actual.filter((input) => !names.has(input))).toEqual(accepted);
	});
});

describe('day-of-year and week tokens in isValid templates', () => {
	test.each([
		['2024-000', false],
		['2024-001', true],
		['2024-060', true],
		['2024-366', true],
		['2024-367', false],
		['2024-1', false],
		['2024-01', false],
	])('YYYY-DDDD: %s -> %s (moment strict agrees)', (input, expected) => {
		expect(moment(input, 'YYYY-DDDD', true).isValid()).toBe(expected);
		expect(kk_date.isValid(input, 'YYYY-DDDD')).toBe(expected);
	});
});

describe('mm:ss template', () => {
	pinToOrdinaryDay(); // (minutes after the midnight of today, which not every day has)

	test('isValid accepts moment-strict mm:ss values', () => {
		expect(kk_date.isValid('03:45', 'mm:ss')).toBe(true);
		expect(kk_date.isValid('00:00', 'mm:ss')).toBe(true);
		expect(kk_date.isValid('59:59', 'mm:ss')).toBe(true);
	});

	test('isValid rejects malformed mm:ss values', () => {
		expect(kk_date.isValid('3:45', 'mm:ss')).toBe(false);
		expect(kk_date.isValid('60:00', 'mm:ss')).toBe(false);
		expect(kk_date.isValid('03:60', 'mm:ss')).toBe(false);
		expect(kk_date.isValid('03:45:00', 'mm:ss')).toBe(false);
		expect(kk_date.isValid('invalid', 'mm:ss')).toBe(false);
		expect(kk_date.isValid('', 'mm:ss')).toBe(false);
	});

	test('forced-format constructor parses minutes:seconds on today', () => {
		expect(new kk_date('03:45', 'mm:ss').format('HH:mm:ss')).toBe('00:03:45');
		expect(new kk_date('59:01', 'mm:ss').format('mm:ss')).toBe('59:01');
		expect(() => new kk_date('60:00', 'mm:ss')).toThrow('Invalid format ! mm:ss !');
	});

	test('bare auto-detection is unchanged (03:45 still parses as HH:mm)', () => {
		expect(new kk_date('03:45').format('HH:mm:ss')).toBe('03:45:00');
	});

	test('format output supports mm:ss', () => {
		expect(new kk_date('2024-08-19 13:45:30').format('mm:ss')).toBe('45:30');
	});
});

describe('default behavior locks (zero breaking change)', () => {
	pinToOrdinaryDay();

	test('deliberate leniencies stay accepted by default', () => {
		expect(kk_date.isValid('25:00:00', 'HH:mm:ss')).toBe(true);
		expect(kk_date.isValid('29:59:59', 'HH:mm:ss')).toBe(true);
		expect(kk_date.isValid('25:00', 'HH:mm')).toBe(true);
		expect(kk_date.isValid('13:45:30', 'HH:mm')).toBe(true);
		expect(kk_date.isValid('05-12-31', 'YYYY-MM-DD')).toBe(true);
		expect(kk_date.isValid('050101', 'YYYYMMDD')).toBe(true);
		expect(kk_date.isValid('2021-02-30', 'YYYY-MM-DD')).toBe(true);
		expect(kk_date.isValid('2024-01-15 25:30', 'YYYY-MM-DD HH:mm')).toBe(true);
		expect(kk_date.isValid(20240115, 'YYYYMMDD')).toBe(true);
	});

	test('default rejections stay rejected', () => {
		expect(kk_date.isValid('160-01-01', 'YYYY-MM-DD')).toBe(false); // (1600-01-01 is a date since 6.0.0)
		expect(kk_date.isValid('2021-13-01', 'YYYY-MM-DD')).toBe(false);
		expect(kk_date.isValid('2024-8-23', 'YYYY-MM-DD')).toBe(false);
		expect(kk_date.isValid('12:60:00', 'HH:mm:ss')).toBe(false);
		expect(kk_date.isValid('12:30:60', 'HH:mm:ss')).toBe(false);
		expect(kk_date.isValid('invalid', 'HH:mm:ss')).toBe(false);
	});

	test('hour-overflow parsing feature is intact', () => {
		expect(new kk_date('25:00:00').format('HH:mm:ss')).toBe('01:00:00');
		expect(new kk_date('2024-08-19 25:00:00').format('YYYY-MM-DD HH:mm:ss')).toBe('2024-08-20 01:00:00');
		expect(new kk_date('2024-08-19 23:30:45').format('YYYY-MM-DD HH:mm:ss')).toBe('2024-08-19 23:30:45');
	});

	test('unknown templates with tokens now validate instead of throwing; tokenless still throw', () => {
		expect(() => kk_date.isValid('2025-01-31')).toThrow('Invalid template !');
		expect(() => kk_date.isValid('2025-01-31', '####')).toThrow('Invalid template !');
		expect(() => kk_date.isValid('2025-01-31', '')).toThrow('Invalid template !');
	});
});

describe('strict mode (moment strict parity)', () => {
	test('wall-clock hours with the 24:00 special case', () => {
		expect(kk_date.isValid('25:00:00', 'HH:mm:ss', true)).toBe(false);
		expect(kk_date.isValid('29:59:59', 'HH:mm:ss', true)).toBe(false);
		expect(kk_date.isValid('24:00:00', 'HH:mm:ss', true)).toBe(true);
		expect(kk_date.isValid('24:30:00', 'HH:mm:ss', true)).toBe(false);
		expect(kk_date.isValid('24:00:01', 'HH:mm:ss', true)).toBe(false);
		expect(kk_date.isValid('23:59:59', 'HH:mm:ss', true)).toBe(true);
		expect(kk_date.isValid('24:00', 'HH:mm', true)).toBe(true);
		expect(kk_date.isValid('25:00', 'HH:mm', true)).toBe(false);
		expect(kk_date.isValid('24:00:00.000', 'HH:mm:ss.SSS', true)).toBe(true);
		expect(kk_date.isValid('24:00:00.001', 'HH:mm:ss.SSS', true)).toBe(false);
		expect(kk_date.isValid('2024-01-15 25:30', 'YYYY-MM-DD HH:mm', true)).toBe(false);
		expect(kk_date.isValid('2024-01-15 24:00', 'YYYY-MM-DD HH:mm', true)).toBe(true);
		expect(kk_date.isValid('2024-01-15 14:30:45', 'YYYY-MM-DD HH:mm:ss', true)).toBe(true);
	});

	test('HH:mm rejects the legacy optional :ss tail', () => {
		expect(kk_date.isValid('13:45:30', 'HH:mm', true)).toBe(false);
		expect(kk_date.isValid('13:45', 'HH:mm', true)).toBe(true);
	});

	test('4-digit years only', () => {
		expect(kk_date.isValid('05-12-31', 'YYYY-MM-DD', true)).toBe(false);
		expect(kk_date.isValid('050101', 'YYYYMMDD', true)).toBe(false);
		expect(kk_date.isValid('15-01-24', 'DD-MM-YYYY', true)).toBe(false);
		expect(kk_date.isValid('2024-08-23', 'YYYY-MM-DD', true)).toBe(true);
	});

	test('real calendar days with leap years', () => {
		expect(kk_date.isValid('2021-02-30', 'YYYY-MM-DD', true)).toBe(false);
		expect(kk_date.isValid('2021-04-31', 'YYYY-MM-DD', true)).toBe(false);
		expect(kk_date.isValid('2024-02-29', 'YYYY-MM-DD', true)).toBe(true);
		expect(kk_date.isValid('2023-02-29', 'YYYY-MM-DD', true)).toBe(false);
		expect(kk_date.isValid('1900-02-29', 'YYYY-MM-DD', true)).toBe(false);
		expect(kk_date.isValid('2000-02-29', 'YYYY-MM-DD', true)).toBe(true);
		expect(kk_date.isValid('30.02.2021', 'DD.MM.YYYY', true)).toBe(false);
		expect(kk_date.isValid('31-04-2021', 'DD-MM-YYYY', true)).toBe(false);
		expect(kk_date.isValid('04/31/2021', 'MM/DD/YYYY', true)).toBe(false);
		expect(kk_date.isValid('31/04/2021', 'DD/MM/YYYY', true)).toBe(false);
		expect(kk_date.isValid('2021-31-04', 'YYYY-DD-MM', true)).toBe(false);
		expect(kk_date.isValid('2021-30-04', 'YYYY-DD-MM', true)).toBe(true);
		expect(kk_date.isValid('20210230', 'YYYYMMDD', true)).toBe(false);
		expect(kk_date.isValid('20210230120000', 'YYYYMMDDHHmmss', true)).toBe(false);
		expect(kk_date.isValid('2021-02-30 12:00:00', 'YYYY-MM-DD HH:mm:ss', true)).toBe(false);
		expect(kk_date.isValid('2021-02-28 12:00:00', 'YYYY-MM-DD HH:mm:ss', true)).toBe(true);
	});
});

describe('dynamic templates (universal isValid)', () => {
	test('previously-unknown token templates validate', () => {
		expect(kk_date.isValid('31/12/2024 23:59', 'DD/MM/YYYY HH:mm')).toBe(true);
		expect(kk_date.isValid('31/12/2024 24:59', 'DD/MM/YYYY HH:mm')).toBe(true);
		expect(kk_date.isValid('31/12/2024 30:00', 'DD/MM/YYYY HH:mm')).toBe(false);
		expect(kk_date.isValid('2024/12/31', 'YYYY/MM/DD')).toBe(true);
		expect(kk_date.isValid('2024/13/01', 'YYYY/MM/DD')).toBe(false);
		expect(kk_date.isValid('2025-01-31', 'YYYY/MM/DD')).toBe(false);
		expect(kk_date.isValid('2024 } 12', 'YYYY [}] MM')).toBe(true);
		expect(kk_date.isValid('1st Jan 2024', 'Do MMM YYYY')).toBe(true);
		expect(kk_date.isValid('2024-01-15 14:30:45.123', 'YYYY-MM-DD HH:mm:ss.SSS')).toBe(true);
	});

	test('strict semantics apply to dynamic templates too', () => {
		expect(kk_date.isValid('2024/02/30', 'YYYY/MM/DD')).toBe(true);
		expect(kk_date.isValid('2024/02/30', 'YYYY/MM/DD', true)).toBe(false);
		expect(kk_date.isValid('2024/02/29', 'YYYY/MM/DD', true)).toBe(true);
		expect(kk_date.isValid('31/12/2024 25:00', 'DD/MM/YYYY HH:mm', true)).toBe(false);
		expect(kk_date.isValid('31/12/2024 24:00', 'DD/MM/YYYY HH:mm', true)).toBe(true);
		expect(kk_date.isValid('100/12/31', 'YYYY/MM/DD', true)).toBe(false);
	});

	test('dynamic compilation is memoized and repeatable', () => {
		for (let i = 0; i < 3; i++) {
			expect(kk_date.isValid('15|01|2024', 'DD|MM|YYYY')).toBe(true);
			expect(kk_date.isValid('15|13|2024', 'DD|MM|YYYY')).toBe(false);
		}
	});
});
