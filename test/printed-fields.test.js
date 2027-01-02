const { describe, test, expect, afterEach } = require('@jest/globals');
const kk_date = require('../index');
const { formatTokenRegex } = require('../src/format/compile');
const { DAY, MAX_DATE, UNITS, Model, dateOf, dayOf, tokensAt, randomNumbers } = require('./helpers/calendar-model');
const { iso, comparisons, instantsOf } = require('./helpers/compare-with-model');
const { offsetInIntl } = require('./helpers/offset-in-intl');

// What format() prints for a number of the calendar or of the clock, against a second implementation of all tokens (test/helpers/calendar-model.js):
// in all years, for all seven week starts, in templates nobody has written before. And what it prints agrees with what is calculated.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const HOUR = 3600000;
const TOKENS = Object.keys(tokensAt(0, 0, 0));
const WEEK_STARTS = [0, 1, 2, 3, 4, 5, 6];

afterEach(() => {
	kk_date.config({ timezone: SYSTEM_TIMEZONE, weekStartDay: 0, locale: 'en' });
});

/** All years with something special about them, and some days around their first one */
function daysAroundNewYear() {
	const years = [
		-271820, -10000, -9999, -1001, -1000, -401, -400, -101, -100, -99, -5, -4, -1, 0, 1, 4, 5, 9, 10, 99, 100, 101, 400, 999, 1000, 1582,
	];
	years.push(1899, 1900, 1969, 1970, 1999, 2000, 2001, 2015, 2016, 2020, 2021, 2024, 2025, 2026, 2027, 9998, 9999, 10000, 10001, 99999, 275759);
	return years.flatMap((year) => [-4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6].map((day) => dayOf(year, 0, 1) + day));
}

/** hh and h add AM or PM at the end of a template without A and a */
const meridiemOf = (ms, offset) => ((((ms + offset) % DAY) + DAY) % DAY < DAY / 2 ? ' AM' : ' PM');

/** What format() writes without a template: the year of ISO 8601 has a sign and six digits outside of 0 to 9999 */
function isoText(ms, offset) {
	const { MM, DD, HH, mm, ss, Z } = tokensAt(ms, offset, 0);
	const { year } = dateOf(Math.floor((ms + offset) / DAY));
	const digits = year >= 0 && year <= 9999 ? String(year).padStart(4, '0') : (year < 0 ? '-' : '+') + String(Math.abs(year)).padStart(6, '0');
	return `${digits}-${MM}-${DD}T${HH}:${mm}:${ss}${Z}`;
}

test('every token, on days of every kind, for all seven week starts', () => {
	const { next, pick } = randomNumbers(1);
	const checks = comparisons();
	const instants = daysAroundNewYear().map((day) => day * DAY + Math.floor(next() * DAY));
	for (let i = 0; i < 400; i++) {
		// the whole range of Date, and the first and the last instant of a day, a second, a half of the day
		instants.push(
			Math.floor((next() - 0.5) * 2 * MAX_DATE),
			Math.floor(next() * 40000 - 10000) * DAY + pick([0, -1, 1, 1000, DAY / 2, DAY / 2 - 1, HOUR]),
		);
	}
	const all = `${TOKENS.join('[|]')}[|]`;
	for (const [i, ms] of instants.entries()) {
		for (const weekStartDay of WEEK_STARTS) {
			const expected = tokensAt(ms, 0, weekStartDay);
			const date = new kk_date(new Date(ms)).config({ timezone: 'UTC', weekStartDay });
			const text = `${iso(ms)}, week start ${weekStartDay}`;
			checks.same(text, date.format(all), `${Object.values(expected).join('|')}|`);
			// (each one alone, which has a code of its own for X and x)
			const token = TOKENS[(i + weekStartDay * 7) % TOKENS.length];
			const isNumber = token === 'X' || token === 'x';
			const alone = expected[token] + (token[0] === 'h' ? meridiemOf(ms, 0) : '');
			checks.same(`${text}: ${token}`, date.format(token), isNumber ? Number(alone) : alone);
			checks.same(`${text}, without a template`, date.format(), isoText(ms, 0));
		}
	}
	expect(checks.wrong).toEqual([]);
	expect(checks.count).toBe((47 * 11 + 800) * 7 * 3);
});

test('no token is left out', () => {
	// (the first alternative is the text in brackets)
	const known = formatTokenRegex.source.split('|').slice(1);
	const names = ['MMMM', 'MMM', 'dddd', 'ddd', 'dd', 'zzz', 'zz', 'z'];
	expect([...TOKENS.filter((token) => token[0] !== 'S'), ...names, 'S{1,9}'].sort()).toEqual(known.sort());
	expect(TOKENS.filter((token) => /^S{1,9}$/.test(token))).toHaveLength(6);
});

test('every token in timezones, next to the changes of their clocks', () => {
	const checks = comparisons();
	const template = TOKENS.join('[|]');
	for (const timezone of [
		'Europe/Istanbul',
		'America/St_Johns',
		'Australia/Lord_Howe',
		'Pacific/Apia',
		'Africa/Monrovia',
		'Asia/Kathmandu',
		'-00:30',
		'+14:00',
	]) {
		const model = new Model(timezone);
		for (const [i, ms] of instantsOf(model, randomNumbers(2), 150, [1903, 2056]).entries()) {
			const weekStartDay = i % 7;
			const date = new kk_date(new Date(ms)).config({ timezone, weekStartDay });
			checks.same(
				`${timezone} ${iso(ms)}, week start ${weekStartDay}`,
				date.format(`${template}[|]`),
				`${Object.values(tokensAt(ms, model.offsetAt(ms), weekStartDay)).join('|')}|`,
			);
		}
	}
	expect(checks.wrong).toEqual([]);
	expect(checks.count).toBe(8 * 150);
});

test('the names are those of the month and the weekday, in all years', () => {
	const { next } = randomNumbers(3);
	const checks = comparisons();
	const days = [...daysAroundNewYear(), ...Array.from({ length: 1500 }, () => Math.floor((next() - 0.5) * 2 * (MAX_DATE / DAY)))];
	for (const locale of ['en', 'tr', 'ja']) {
		const names = (options, date) => new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(date);
		const widths = ['long', 'short'];
		// (2023 starts on a Sunday)
		const months = Array.from({ length: 12 }, (_, month) => widths.map((width) => names({ month: width }, Date.UTC(2023, month, 1))));
		const weekdays = WEEK_STARTS.map((day) => widths.map((width) => names({ weekday: width }, Date.UTC(2023, 0, 1 + day))));
		for (const day of days) {
			const { month, weekday } = dateOf(day);
			const text = new kk_date(new Date(day * DAY)).config({ timezone: 'UTC', locale }).format('MMMM[|]MMM[|]dddd[|]ddd');
			checks.same(`${locale} ${iso(day * DAY)}`, text, [...months[month], ...weekdays[weekday]].join('|'));
			if (locale === 'en') {
				// (Su, Mo, Tu: in other languages two letters are not enough)
				checks.same(
					`dd ${iso(day * DAY)}`,
					new kk_date(new Date(day * DAY)).tz('UTC').config({ locale }).format('dd'),
					weekdays[weekday][0].slice(0, 2),
				);
			}
		}
	}
	expect(checks.wrong).toEqual([]);
	expect(checks.count).toBe(4 * (47 * 11 + 1500));
});

test('a template is what its parts are, one after the other, whatever was formatted before it with whatever settings', () => {
	const random = randomNumbers(4);
	const { next, pick } = random;
	const checks = comparisons();
	const ZONES = ['UTC', 'Asia/Kolkata', 'America/St_Johns', 'Europe/Istanbul', 'Africa/Monrovia', '+05:45'];
	const models = Object.fromEntries(ZONES.map((timezone) => [timezone, new Model(timezone, 1960, 2040)]));
	// [in the template, printed]: something has to be between two tokens, or they can be another one
	const TEXTS = [
		...['-', '/', '.', ' ', ', ', ':', '年', '|', '(', ')', '_', 'é', '—'].map((text) => [text, text]),
		...['', 'x', 'de ', 'T', 'YYYY', 'D', 'A', '[', ' h ', '\n'].map((text) => [`[${text}]`, text]),
		['[]]', ']'],
		['[a][b]', 'ab'],
	];
	const templates = Array.from({ length: 300 }, () => {
		const parts = next() < 0.4 ? [pick(TEXTS)] : [];
		for (let i = Math.floor(next() * 9); i >= 0; i--) {
			parts.push([pick(TOKENS)], pick(TEXTS));
		}
		return parts;
	});
	// (few enough to meet the same ones again with other settings, when their texts are kept)
	const instants = instantsOf(models['America/St_Johns'], random, 25, [1963, 2037]);
	for (let i = 0; i < 12000; i++) {
		const [ms, parts, timezone, weekStartDay] = [pick(instants), pick(templates), pick(ZONES), Math.floor(next() * 7)];
		const other = { timezone: pick(ZONES), weekStartDay: Math.floor(next() * 7) };
		const date = new kk_date(new Date(ms));
		// all settings of the instance, all global ones, or one of each
		const [own, shared] = pick([
			[{ timezone, weekStartDay }, other],
			[{}, { timezone, weekStartDay }],
			[{ timezone }, { ...other, weekStartDay }],
			[{ weekStartDay }, { ...other, timezone }],
		]);
		date.config(own);
		kk_date.config(shared);
		const offset = models[timezone].offsetAt(ms);
		const printed = tokensAt(ms, offset, weekStartDay);
		const has = (...tokens) => parts.some(([token, text]) => text === undefined && tokens.includes(token));
		const template = parts.map(([part]) => part).join('');
		const expected = parts.map(([part, text]) => text ?? printed[part]).join('') + (has('h', 'hh') && !has('A', 'a') ? meridiemOf(ms, offset) : '');
		checks.same(`${iso(ms)} ${JSON.stringify({ template, own, shared })}`, date.format(template), expected);
	}
	expect(checks.wrong).toEqual([]);
	expect(checks.count).toBe(12000);
});

describe('what is printed agrees with what is calculated', () => {
	// What names the period of a unit: all of its instants print the same, and no other period does
	const KEYS = {
		years: 'YYYY',
		quarters: 'YYYY Q',
		months: 'YYYY M',
		weeks: 'gggg w',
		days: 'YYYY DDD',
		hours: 'YYYY-MM-DD H Z',
		minutes: 'YYYY-MM-DD H:m Z',
		seconds: 'YYYY-MM-DD H:m:s Z',
		milliseconds: 'x',
	};
	const FIELDS = { years: 'YYYY', quarters: 'Q', months: 'M', days: 'D', hours: 'H', minutes: 'm', seconds: 's', milliseconds: 'SSS' };

	test.each([
		'UTC',
		'Europe/Istanbul',
		'America/Santiago',
		'Australia/Lord_Howe',
		'America/St_Johns',
		'Pacific/Apia',
		'Africa/Casablanca',
		'Asia/Beirut',
	])('%s', (timezone) => {
		const { next, pick } = randomNumbers(5);
		const model = new Model(timezone, 1960, 2060);
		const checks = comparisons();
		let otherDates = 0;
		const instants = instantsOf(model, randomNumbers(6), 60, [1973, 2056]);
		for (const day of [-4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6]) {
			instants.push(...[2009, 2015, 2020, 2021, 2024, 2026].map((year) => (dayOf(year, 0, 1) + day) * DAY + Math.floor(next() * DAY)));
		}
		for (const ms of instants) {
			const weekStartDay = Math.floor(next() * 7);
			const at = (time = ms, start = weekStartDay) => new kk_date(new Date(time)).config({ timezone, weekStartDay: start });
			const same = (what, answer, expected) => checks.same(() => `${timezone} ${iso(ms)}, week start ${weekStartDay}: ${what}`, answer, expected);
			// Next to a change from after midnight to the evening before, the clock shows the date of the next day while this one is not over
			const isOtherDate = model.dayAt(ms) !== Math.floor(model.wallAt(ms) / DAY);
			otherDates += isOtherDate ? 1 : 0;
			for (const unit of UNITS) {
				const [start, end] = [at().startOf(unit).getTime(), at().endOf(unit).getTime()];
				const keyAt = (time) => at(time).format(KEYS[unit]);
				same(`${unit}, the last instant`, keyAt(end), keyAt(start));
				same(`${unit}, this one`, isOtherDate || keyAt(ms) === keyAt(start), true);
				same(`${unit}, the next one`, keyAt(end + 1) !== keyAt(end), true);
				same(`${unit}, the one before`, keyAt(start - 1) !== keyAt(start), true);
				if (unit !== 'weeks') {
					same(`get(${unit})`, at().get(unit) + (unit === 'months' ? 1 : 0), Number(at().format(FIELDS[unit])));
				}
			}
			const [monday, sunday] = [at(ms, 1).startOf('weeks'), at(ms, 1).endOf('weeks')];
			same('the week of ISO 8601', sunday.format('GGGG W'), monday.format('GGGG W'));
			same('its next week', at(sunday.getTime() + 1).format('GGGG W') === sunday.format('GGGG W'), false);
			if (!isOtherDate) {
				const daysSince = (unit) => Math.round(at().startOf(unit).diff(at().startOf('days'), 'days', true));
				// (Samoa had no Friday, 30 December 2011: a week that starts on Fridays began on Saturday)
				if (dateOf(model.dayAt(model.startOf(ms, 'weeks', weekStartDay))).weekday === weekStartDay) {
					same('the day of the week', Number(at().format('e')), daysSince('weeks'));
				}
				same('the day of the year', Number(at().format('DDD')), daysSince('years') + 1);
			}
			const offset = offsetInIntl(timezone, ms);
			const sign = offset < 0 ? '-' : '+';
			const [hours, minutes] = [Math.floor(Math.abs(offset) / HOUR), (Math.abs(offset) / 60000) % 60].map((number) =>
				String(number).padStart(2, '0'),
			);
			same('Z', at().format('Z ZZ'), `${sign}${hours}:${minutes} ${sign}${hours}${minutes}`);
			same('getTimezoneOffset()', kk_date.getTimezoneOffset(timezone, new Date(ms)), offset);
			same('getTimezoneInfo()', at().getTimezoneInfo().offset, offset);
			same('getTimezoneAbbreviation()', at().getTimezoneAbbreviation(), at().format('z'));
			const back = new kk_date(at().format(`YYYY-MM-DD HH:mm:ss.SSS${pick(['Z', ' ZZ'])}`));
			same('read again', back.getTime(), ms);
		}
		expect(checks.wrong).toEqual([]);
		expect(checks.count).toBeGreaterThan(instants.length * 45);
		expect(otherDates > 0).toBe(timezone === 'America/St_Johns');
	});
});
