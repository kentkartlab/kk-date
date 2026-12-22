const { describe, test, expect, beforeEach, afterEach } = require('@jest/globals');
const moment = require('moment-timezone');
const kk_date = require('../index');

const NOW = Date.UTC(2026, 5, 15, 12);

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
	kk_date.config({ locale: 'en' });
});
afterEach(() => {
	jest.useRealTimers();
	kk_date.config({ locale: 'en' });
});

describe('fromNow()', () => {
	// the texts of Intl.RelativeTimeFormat with numeric: 'auto', the units and amounts by hand
	test.each([
		[-15, 'seconds', '15 seconds ago'],
		[-5, 'minutes', '5 minutes ago'],
		[-1, 'hours', '1 hour ago'],
		[-5, 'hours', '5 hours ago'],
		[-1, 'days', 'yesterday'],
		[-5, 'days', '5 days ago'],
		[-1, 'months', 'last month'],
		[-5, 'months', '5 months ago'],
		[-1, 'years', 'last year'],
		[-5, 'years', '5 years ago'],
		[0, 'seconds', 'now'],
		[15, 'seconds', 'in 15 seconds'],
		[5, 'minutes', 'in 5 minutes'],
		[1, 'hours', 'in 1 hour'],
		[5, 'hours', 'in 5 hours'],
		[1, 'days', 'tomorrow'],
		[5, 'days', 'in 5 days'],
		[1, 'months', 'next month'],
		[5, 'months', 'in 5 months'],
		[1, 'years', 'next year'],
		[5, 'years', 'in 5 years'],
	])('%d %s: %s', (amount, unit, expected) => {
		expect(new kk_date().add(amount, unit).fromNow()).toBe(expected);
	});

	test('changes the unit where moment does', () => {
		// moment's text names the unit: "a minute", "5 minutes", "a few seconds"
		const second = 1000;
		const minute = 60 * second;
		const hour = 60 * minute;
		const day = 24 * hour;
		const wrong = [];
		const units = new Set();
		for (const around of [45 * second, 90 * second, 45 * minute, 90 * minute, 22 * hour, 36 * hour, 26 * day, 45 * day, 320 * day, 548 * day]) {
			for (const difference of [-hour, -minute, -second, 0, second, minute, hour]) {
				const ago = around + difference;
				if (ago < 0) {
					continue;
				}
				const [, unit] = /(second|minute|hour|day|month|year)s?$/.exec(moment.duration(ago).humanize());
				const text = new kk_date(new Date(NOW - ago)).fromNow();
				const own =
					{ now: 'second', yesterday: 'day', 'last month': 'month', 'last year': 'year' }[text] ??
					/(second|minute|hour|day|month|year)/.exec(text)[1];
				units.add(unit);
				if (own !== unit) {
					wrong.push(`${ago} ms ago: "${text}", moment "${moment.duration(ago).humanize()}"`);
				}
			}
		}
		expect(wrong).toEqual([]);
		expect(units.size).toBe(6);
	});

	test('the global language', () => {
		kk_date.config({ locale: 'tr-TR' });
		expect(new kk_date().add(-3, 'days').fromNow()).toBe('3 gün önce');
		expect(new kk_date().add(3, 'hours').fromNow()).toBe('3 saat sonra');
		expect(new kk_date().add(-1, 'days').fromNow()).toBe('dün');
	});

	test('the language of the instance', () => {
		expect(new kk_date().add(-5, 'minutes').config({ locale: 'de-DE' }).fromNow()).toBe('vor 5 Minuten');
		expect(new kk_date().add(1, 'months').config({ locale: 'de-DE' }).fromNow()).toBe('nächsten Monat');
		expect(new kk_date().add(1, 'months').fromNow()).toBe('next month');
	});

	test('a language that does not exist is an error and changes nothing', () => {
		expect(() => kk_date.config({ locale: 'absolutely-invalid-locale' })).toThrow('locale');
		expect(new kk_date().add(-10, 'seconds').fromNow()).toBe('10 seconds ago');
	});
});
