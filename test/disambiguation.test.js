const { describe, test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { implementations } = require('./helpers/temporal');
const { runInZone } = require('./helpers/run-in-zone');

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const MODES = ['compatible', 'earlier', 'later', 'reject'];
const [, Temporal] = implementations.at(-1);

function reset() {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, disambiguation: 'compatible' });
	kk_date.caching({ status: false });
}
beforeEach(reset);
afterAll(reset);

// Reference: Temporal, which has the same four choices
function temporalInstant(text, timezone, disambiguation) {
	try {
		return Temporal.PlainDateTime.from(text.replace(' ', 'T')).toZonedDateTime(timezone, { disambiguation }).epochMilliseconds;
	} catch (error) {
		expect(error.name).toBe('RangeError'); // (the engine's class is of another realm than that of Jest)
		return null;
	}
}
function kkInstant(...args) {
	try {
		return new kk_date(...args).getTime();
	} catch (error) {
		expect(error.message).toMatch(/^Invalid Date/);
		return null;
	}
}

// [timezone, day of a change]: one hour, 30 minutes, at midnight, and a day that is skipped
const CHANGES = [
	['Europe/London', '2026-03-29'],
	['Europe/London', '2026-10-25'],
	['America/New_York', '2026-03-08'],
	['America/New_York', '2026-11-01'],
	['Australia/Lord_Howe', '2026-10-04'],
	['Australia/Lord_Howe', '2026-04-05'],
	['America/Santiago', '2026-09-06'],
	['America/Santiago', '2026-04-04'],
	['Asia/Beirut', '2026-03-29'],
	['Pacific/Apia', '2011-12-30'],
];

describe('a wall clock that occurs twice or never is read as in Temporal', () => {
	test.each(CHANGES)('%s, %s', (timezone, day) => {
		kk_date.config({ timezone });
		const wrong = [];
		const answers = new Set();
		for (let minute = 0; minute < 24 * 60; minute += 15) {
			const text = `${day} ${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}:00`;
			const perMode = MODES.map((disambiguation) => {
				const expected = temporalInstant(text, timezone, disambiguation);
				const actual = kkInstant(text, undefined, { disambiguation });
				if (actual !== expected) {
					wrong.push(`${text} ${disambiguation}: ${actual}, Temporal ${expected}`);
				}
				return expected;
			});
			answers.add(new Set(perMode).size);
		}
		expect(wrong).toEqual([]);
		// the day has ambiguous times, and plain ones unless it is skipped as a whole
		expect([answers.has(3), answers.has(1)]).toEqual([true, day !== '2011-12-30']);
	});

	test.each([
		['America/New_York', '2026-03-08'],
		['America/New_York', '2026-11-01'],
		['Australia/Lord_Howe', '2026-04-05'],
	])('the same for the system timezone %s, %s', (timezone, day) => {
		const texts = Array.from({ length: 16 }, (_, i) => `${day} 0${Math.floor(i / 4)}:${String((i % 4) * 15).padStart(2, '0')}:00`);
		const actual = runInZone(
			timezone,
			`return ${JSON.stringify(texts)}.map((text) => ${JSON.stringify(MODES)}.map((disambiguation) => {
				try { return new kk_date(text, undefined, { disambiguation }).getTime(); } catch { return null; }
			}));`,
		);
		expect(actual).toEqual(texts.map((text) => MODES.map((mode) => temporalInstant(text, timezone, mode))));
	});
});

describe('which inputs it applies to', () => {
	// 01:30 occurs twice in London on 25 October 2026: 00:30Z and 01:30Z
	const FIRST = Date.UTC(2026, 9, 25, 0, 30);
	const SECOND = Date.UTC(2026, 9, 25, 1, 30);
	beforeEach(() => kk_date.config({ timezone: 'Europe/London' }));

	test('every naive text, with and without a format', () => {
		for (const args of [
			['2026-10-25 01:30'],
			['25.10.2026 01:30:00'],
			['2026-10-25T01:30:00'],
			['2026-10-25T01:30'],
			['25 October 2026 01:30'],
			['10/25/2026 01:30'],
			['25.10.2026 01:30', 'DD.MM.YYYY HH:mm'],
		]) {
			const [text, format] = args;
			expect(`${text} ${kkInstant(text, format)}`).toBe(`${text} ${FIRST}`);
			expect(`${text} ${kkInstant(text, format, { disambiguation: 'later' })}`).toBe(`${text} ${SECOND}`);
			expect(() => new kk_date(text, format, { disambiguation: 'reject' })).toThrow(
				'Invalid Date: 2026-10-25 01:30:00 occurs twice in Europe/London',
			);
		}
		expect(() => new kk_date('2026-03-29 01:30', { disambiguation: 'reject' })).toThrow(
			'Invalid Date: 2026-03-29 01:30:00 does not exist in Europe/London',
		);
	});

	test('no input that is an instant already', () => {
		for (const input of [
			'2026-10-25T01:30:00Z',
			'2026-10-25T02:30:00+01:00',
			'Sun, 25 Oct 2026 01:30:00 GMT',
			SECOND,
			new Date(SECOND),
			new kk_date(SECOND),
		]) {
			for (const disambiguation of MODES) {
				expect(new kk_date(input, undefined, { disambiguation }).getTime()).toBe(SECOND);
			}
		}
	});

	test('config({ disambiguation }) is the default of every text, and an option overrides it', () => {
		kk_date.config({ disambiguation: 'later' });
		expect(kkInstant('2026-10-25 01:30')).toBe(SECOND);
		expect(kkInstant('2026-10-25 01:30', undefined, { disambiguation: 'earlier' })).toBe(FIRST);
		expect(new kk_date(SECOND).isSame('2026-10-25 01:30')).toBe(true);
		kk_date.config({ timezone: 'Europe/London' }); // says nothing about it
		expect(kkInstant('2026-10-25 01:30')).toBe(SECOND);
		kk_date.config({ disambiguation: 'compatible' });
		expect(kkInstant('2026-10-25 01:30')).toBe(FIRST);
	});

	test('an unknown choice is an error and changes nothing', () => {
		for (const disambiguation of ['first', '', 0, false, 1, 'toString']) {
			expect(() => kk_date.config({ disambiguation, timezone: 'Asia/Tokyo' })).toThrow('disambiguation must be');
			expect(() => new kk_date('2026-10-25 01:30', undefined, { disambiguation })).toThrow('disambiguation must be');
		}
		expect(kk_date.getTimezone()).toBe('Europe/London');
	});

	test('with the parse cache', () => {
		kk_date.caching({ status: true });
		for (let i = 0; i < 3; i++) {
			expect(kkInstant('25.10.2026 01:30')).toBe(FIRST);
			expect(kkInstant('25.10.2026 01:30', undefined, { disambiguation: 'later' })).toBe(SECOND);
			expect(kkInstant('25.10.2026 01:30', undefined, { disambiguation: 'reject' })).toBe(null);
		}
	});

	test('together with strict', () => {
		expect(kkInstant('2026-10-25 01:30', { strict: true, disambiguation: 'later' })).toBe(SECOND);
		expect(() => new kk_date('2026-02-30 01:30', { strict: true, disambiguation: 'later' })).toThrow('Invalid Date');
	});
});

// Santiago went from 23:59 on 7 September 2024 to 01:00. (With its timezone in the text, '2024-09-08[America/Santiago]', a date is its
// first moment instead, whatever the option says)
test('a date without a time is its midnight for the option disambiguation, also when there is none', () => {
	kk_date.config({ timezone: 'America/Santiago' });
	for (const [text, format] of [['2024-09-08'], ['08.09.2024'], ['8 September 2024'], ['2024-09-08', 'YYYY-MM-DD']]) {
		for (const disambiguation of ['compatible', 'earlier', 'later']) {
			const expected = Temporal.PlainDateTime.from('2024-09-08T00:00').toZonedDateTime('America/Santiago', { disambiguation });
			expect([text, disambiguation, new kk_date(text, format, { disambiguation }).getTime()]).toEqual([
				text,
				disambiguation,
				expected.epochMilliseconds,
			]);
		}
		expect(new kk_date(text, format, { disambiguation: 'earlier' }).format('YYYY-MM-DD HH:mm')).toBe('2024-09-07 23:00');
		expect(() => new kk_date(text, format, { disambiguation: 'reject' })).toThrow(
			'Invalid Date: 2024-09-08 00:00:00 does not exist in America/Santiago',
		);
	}
});

// Samoa had no 30 December 2011. The day of the text went through a Date of the system, which made 31 December of it: a day without a choice.
// (In other timezones, and for texts without the name of a month: disambiguation.test.js)
test('disambiguation also counts for a month name with a time, on a day the timezone of the system skipped', () => {
	const TEXTS = ['30 December 2011 10:00', '30 Aralık 2011 10:00', 'Friday, 30 December 2011 10:00', '30 décembre 2011 10:00'];
	const expected = MODES.map((disambiguation) => {
		try {
			return Temporal.PlainDateTime.from('2011-12-30T10:00').toZonedDateTime('Pacific/Apia', { disambiguation }).epochMilliseconds;
		} catch {
			return 'Invalid Date: 2011-12-30 10:00:00 does not exist in Pacific/Apia';
		}
	});
	expect(new Set(expected).size).toBe(3); // ('compatible' is the later one)
	const read = runInZone(
		'Pacific/Apia',
		`return ${JSON.stringify(TEXTS)}.map((text) => ${JSON.stringify(MODES)}.map((disambiguation) => {
			try { return new kk_date(text, { disambiguation }).getTime(); } catch (error) { return error.message; }
		}));`,
	);
	expect(read.map((instants, i) => [TEXTS[i], ...instants])).toEqual(TEXTS.map((text) => [text, ...expected]));
});
