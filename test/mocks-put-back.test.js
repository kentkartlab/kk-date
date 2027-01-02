const { describe, test, expect } = require('@jest/globals');
const { loadWith } = require('./helpers/fresh-copies');
const { runInZone } = require('./helpers/run-in-zone');
const { implementations } = require('./helpers/temporal');

// Other tests replace the clock, Date and Intl for a moment: "my test passes alone, and fails with all the others". What kk-date answers while such a mock is
// there is its business (it may be wrong, or throw). But as soon as it is put back, everything has to be right again, whatever was asked meanwhile.
//
// The process is in Istanbul, which is at UTC+3 all year. (In UTC, getTimezoneOffset() is never asked for.)
const [[, Temporal]] = implementations;
const ZONE = 'Europe/Istanbul';
const NOW = Date.UTC(2024, 7, 23, 9);
const WINTER = Date.UTC(2024, 0, 15, 10, 30);
const SUMMER = Date.UTC(2024, 6, 15, 10, 30);
// (before 1973, the offset is calculated from the fields of Date)
const OLD = Date.UTC(1960, 5, 29, 18, 40);

/**
 * The mocks: each installs itself and returns the function that puts everything back. (Their code runs in processes of their own.)
 */
const MOCKS = {
	// jest.spyOn(Date, 'now').mockImplementation(), without a value
	'Date.now() without a value': () => replace(Date, 'now', () => undefined),
	'Date.now() is NaN': () => replace(Date, 'now', () => Number.NaN),
	'Date.now() is a text': () => replace(Date, 'now', () => 'x'),
	'Date.now() is beyond the range of Date': () => replace(Date, 'now', () => 9e15),
	'Date.now() throws': () =>
		replace(Date, 'now', () => {
			throw new Error('no clock');
		}),
	'Date.now() is another year': () => replace(Date, 'now', () => 1.5e12),
	// jest.spyOn(globalThis, 'Date').mockImplementation(() => fixed)
	'every Date is the same one': () => {
		const fixed = new Date(1719835200000);
		return replace(globalThis, 'Date', function Mock() {
			return fixed;
		});
	},
	'every Date is the same one, with now() and UTC()': () => {
		const RealDate = Date;
		const fixed = new RealDate(1719835200000);
		const Mock = () => fixed;
		return replace(
			globalThis,
			'Date',
			Object.assign(
				function Fixed() {
					return Mock();
				},
				{ now: () => fixed.getTime(), UTC: RealDate.UTC },
			),
		);
	},
	'a class with a fixed present': () => {
		const RealDate = Date;
		return replace(
			globalThis,
			'Date',
			class extends RealDate {
				constructor(...args) {
					super(...(args.length === 0 ? [1719835200000] : args));
				}
				static now() {
					return 1719835200000;
				}
			},
		);
	},
	// as timezone-mock does
	'a class in another timezone': () => {
		const RealDate = Date;
		return replace(
			globalThis,
			'Date',
			class extends RealDate {
				getTimezoneOffset() {
					return 480;
				}
				getHours() {
					return new RealDate(this.getTime() - 480 * 60000).getUTCHours();
				}
				getDate() {
					return new RealDate(this.getTime() - 480 * 60000).getUTCDate();
				}
			},
		);
	},
	// jest.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(300)
	'getTimezoneOffset() is 300': () => replace(Date.prototype, 'getTimezoneOffset', () => 300),
	'getTimezoneOffset() is 0': () => replace(Date.prototype, 'getTimezoneOffset', () => 0),
	'getHours() is 9': () => replace(Date.prototype, 'getHours', () => 9),
	'getFullYear() is 2020': () => replace(Date.prototype, 'getFullYear', () => 2020),
	'getDate() is 1': () => replace(Date.prototype, 'getDate', () => 1),
	'getTime() is always the same': () => replace(Date.prototype, 'getTime', () => 1719835200000),
	'valueOf() is always the same': () => replace(Date.prototype, 'valueOf', () => 1719835200000),
	'Date.UTC() is always the same': () => replace(Date, 'UTC', () => 1719835200000),
	// the usual way to have a user in another timezone
	'Intl.DateTimeFormat has only resolvedOptions()': () =>
		replace(Intl, 'DateTimeFormat', function Mock() {
			return { resolvedOptions: () => ({ timeZone: 'America/New_York', locale: 'en-US' }) };
		}),
	'Intl.DateTimeFormat has methods without a result (automock)': () =>
		replace(
			Intl,
			'DateTimeFormat',
			Object.assign(
				function Mock() {
					return { format() {}, formatToParts() {}, resolvedOptions() {} };
				},
				{ supportedLocalesOf() {} },
			),
		),
	'Intl.DateTimeFormat always prints the same': () =>
		replace(
			Intl,
			'DateTimeFormat',
			Object.assign(
				function Mock() {
					return { format: () => '1/1/2024', formatToParts: () => [], resolvedOptions: () => ({ timeZone: 'UTC', locale: 'en' }) };
				},
				{ supportedLocalesOf: () => ['en'] },
			),
		),
	// (locale, options) => new DateTimeFormat(locale, { ...options, timeZone: 'UTC' })
	'Intl.DateTimeFormat is always in one timezone': () => {
		const { DateTimeFormat } = Intl;
		const Mock = function Mock(locale, options) {
			return new DateTimeFormat(locale, { ...options, timeZone: 'America/New_York' });
		};
		return replace(Intl, 'DateTimeFormat', Object.assign(Mock, { supportedLocalesOf: (list) => DateTimeFormat.supportedLocalesOf(list) }));
	},
	'Intl.DateTimeFormat is always in one language': () => {
		const { DateTimeFormat } = Intl;
		const Mock = function Mock(_locale, options) {
			return new DateTimeFormat('fr', options);
		};
		return replace(Intl, 'DateTimeFormat', Object.assign(Mock, { supportedLocalesOf: (list) => DateTimeFormat.supportedLocalesOf(list) }));
	},
	// (its text is "function () { [native code] }")
	'a Proxy of Intl.DateTimeFormat in New York': () => {
		const { DateTimeFormat } = Intl;
		const make = ([locale, options]) => new DateTimeFormat(locale, { ...options, timeZone: 'America/New_York' });
		return replace(
			Intl,
			'DateTimeFormat',
			new Proxy(DateTimeFormat, { construct: (_target, args) => make(args), apply: (_target, _self, args) => make(args) }),
		);
	},
	'resolvedOptions() has only a timezone': () => replace(Intl.DateTimeFormat.prototype, 'resolvedOptions', () => ({ timeZone: 'America/New_York' })),
	'format() of all formatters gives a text': () => {
		const { prototype } = Intl.DateTimeFormat;
		const own = Object.getOwnPropertyDescriptor(prototype, 'format');
		Object.defineProperty(prototype, 'format', { configurable: true, get: () => () => 'Monday, 1/1/2024' });
		return () => Object.defineProperty(prototype, 'format', own);
	},
	'formatToParts() of all formatters gives nothing': () => replace(Intl.DateTimeFormat.prototype, 'formatToParts', () => []),
	'no language is supported': () => replace(Intl.DateTimeFormat, 'supportedLocalesOf', () => []),
	'Intl.supportedValuesOf() gives nothing': () => replace(Intl, 'supportedValuesOf', () => []),
	'Intl.RelativeTimeFormat gives a text': () =>
		replace(Intl, 'RelativeTimeFormat', function Mock() {
			return { format: () => 'x' };
		}),
	'format() of Intl.RelativeTimeFormat gives a text': () => replace(Intl.RelativeTimeFormat.prototype, 'format', () => 'x'),
};

function replace(object, name, value) {
	const own = Object.getOwnPropertyDescriptor(object, name);
	Object.defineProperty(object, name, { configurable: true, writable: true, value });
	return () => Object.defineProperty(object, name, own);
}

// What is asked during the mock and after it. (kk: a copy of the library; ms: what to add, as a cached answer hides what is wrong; kk.kept and kk.plain:
// two dates that were there before, as the constructor is not the only one that has to notice the change)
const CALLS = {
	'a kept date in the system timezone': (kk) => kk.plain.format('YYYY-MM-DD HH:mm Z'),
	'a kept date in New York': (kk) => kk.kept.tz('America/New_York').format('YYYY-MM-DD HH:mm Z'),
	'names of a kept date': (kk) => kk.kept.config({ timezone: 'UTC', locale: 'de' }).format('dddd D. MMMM, dd MMM'),
	'toLocaleString() of a kept date': (kk) => kk.kept.toLocaleString('de', { timeZone: 'Asia/Tokyo' }),
	'fromNow() of a kept date': (kk) => kk.kept.config({ locale: 'de' }).fromNow(),
	timezone: (kk) => kk.getTimezone(),
	'format in the system timezone': (kk, ms) => new kk(WINTER + ms).format('YYYY-MM-DD HH:mm Z'),
	'format a date of 1960': (kk, ms) => new kk(OLD + ms).format('YYYY-MM-DD HH:mm Z'),
	'format in New York, winter': (kk, ms) => new kk(WINTER + ms).tz('America/New_York').format('YYYY-MM-DD HH:mm Z'),
	'format in New York, summer': (kk, ms) => new kk(SUMMER + ms).tz('America/New_York').format('YYYY-MM-DD HH:mm Z'),
	'read in the system timezone': (kk) => new kk('2024-01-15 13:30').toISOString(),
	'read in New York': (kk) => new kk('2024-01-15 05:30', { timezone: 'America/New_York' }).toISOString(),
	'a time alone': (kk) => new kk('14:30').format('YYYY-MM-DD HH:mm'),
	'a day without a year': (kk) => new kk('15 March').format('YYYY-MM-DD'),
	'a month alone': (kk) => new kk('05', 'MM').format('YYYY-MM-DD'),
	'names in German': (kk, ms) => new kk(WINTER + ms).config({ locale: 'de' }).format('dddd D. MMMM, dd MMM'),
	'names of a timezone': (kk, ms) => new kk(WINTER + ms).tz('Europe/Berlin').format('z, zzz'),
	'startOf() in New York': (kk, ms) => new kk(SUMMER + ms).tz('America/New_York').startOf('months').toISOString(),
	'startOf() in the system timezone': (kk, ms) => new kk(SUMMER + ms).startOf('days').toISOString(),
	'add() across a clock change': (kk) => new kk(WINTER).tz('America/New_York').add(2, 'months').toISOString(),
	'isDST()': (kk, ms) => [WINTER, SUMMER].map((at) => kk.isDST('Europe/Berlin', new Date(at + ms))).join(),
	'getTimezoneInfo()': (kk, ms) => {
		const { offset, standardOffset, daylightOffset, abbreviation } = kk.getTimezoneInfo('America/New_York', new Date(WINTER + ms));
		return [offset, standardOffset, daylightOffset, abbreviation].join();
	},
	'convertToTimezone()': (kk) => kk.convertToTimezone(new Date(WINTER), 'Asia/Tokyo', 'America/New_York').toISOString(),
	'toLocaleString()': (kk, ms) => new kk(WINTER + ms).toLocaleString('de', { timeZone: 'Asia/Tokyo' }),
	'toLocaleTimeString() with a timezone': (kk, ms) => new kk(WINTER + ms).toLocaleTimeString('de', { timeZone: 'Asia/Tokyo', timeStyle: 'full' }),
	'fromNow()': (kk, ms) => new kk(NOW - 3 * 86400000 - ms).config({ locale: 'de' }).fromNow(),
	'isValid() with names': (kk) => ['Monday', 'Tuesday'].map((day) => kk.isValid(`${day}, 15 January 2024 EST`, 'dddd, D MMMM YYYY z', true)).join(),
	'a remark with the same timezone': (kk) => new kk('2024-08-23 10:30 (Asia/Tokyo)', { timezone: 'Asia/Tokyo' }).toISOString(),
	'a timezone nobody knows': (kk) => kk.checkTimezone('Mars/Olympus'),
	'all timezones': (kk) => kk.getAvailableTimezones().length,
};

// The same without kk-date
const wall = (ms, zone) => {
	const date = Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone);
	return `${date.toPlainDate()} ${date.toPlainTime().toString({ smallestUnit: 'minute' })} ${date.offset}`;
};
const iso = (text, zone) => new Date(Temporal.PlainDateTime.from(text).toZonedDateTime(zone).epochMilliseconds).toISOString();
const printed = (locale, options, ms = WINTER) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options }).format(ms);
const nameOfBerlin = (timeZoneName) =>
	new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Berlin', timeZoneName }).formatToParts(WINTER).find(({ type }) => type === 'timeZoneName')
		.value;
const german = (weekday, month) => [printed('de', { weekday }), printed('de', { month })];
const [[MONDAY, JANUARY], [MON, JAN]] = [german('long', 'long'), german('short', 'short')];
const HOUR = 3600000;
const EXPECTED = {
	'a kept date in the system timezone': wall(WINTER, ZONE),
	'a kept date in New York': wall(WINTER, 'America/New_York'),
	'names of a kept date': `${MONDAY} 15. ${JANUARY}, ${MON} ${JAN}`,
	'toLocaleString() of a kept date': new Date(WINTER).toLocaleString('de', { timeZone: 'Asia/Tokyo' }),
	'fromNow() of a kept date': new Intl.RelativeTimeFormat('de').format(-7, 'month'), // (from 15 January to 23 August)
	timezone: ZONE,
	'format in the system timezone': wall(WINTER, ZONE),
	'format a date of 1960': wall(OLD, ZONE),
	'format in New York, winter': wall(WINTER, 'America/New_York'),
	'format in New York, summer': wall(SUMMER, 'America/New_York'),
	'read in the system timezone': iso('2024-01-15T13:30', ZONE),
	'read in New York': iso('2024-01-15T05:30', 'America/New_York'),
	'a time alone': '2024-08-23 14:30',
	'a day without a year': '2024-03-15',
	'a month alone': '2024-05-01',
	'names in German': `${MONDAY} 15. ${JANUARY}, ${MON} ${JAN}`,
	'names of a timezone': `${nameOfBerlin('short')}, ${nameOfBerlin('long')}`,
	'startOf() in New York': iso('2024-07-01T00:00', 'America/New_York'),
	'startOf() in the system timezone': iso('2024-07-15T00:00', ZONE),
	'add() across a clock change': iso('2024-03-15T05:30', 'America/New_York'),
	'isDST()': 'false,true',
	'getTimezoneInfo()': `${-5 * HOUR},${-5 * HOUR},${-4 * HOUR},EST`,
	'convertToTimezone()': '2024-01-16T00:30:00.000Z', // (the clock of New York is given: 10:30, 14 hours behind that of Tokyo)
	'toLocaleString()': new Date(WINTER).toLocaleString('de', { timeZone: 'Asia/Tokyo' }),
	'toLocaleTimeString() with a timezone': new Date(WINTER).toLocaleTimeString('de', { timeZone: 'Asia/Tokyo', timeStyle: 'full' }),
	'fromNow()': new Intl.RelativeTimeFormat('de').format(-3, 'day'),
	'isValid() with names': 'true,false',
	'a remark with the same timezone': iso('2024-08-23T10:30', 'Asia/Tokyo'),
	'a timezone nobody knows': 'Error: Invalid timezone: Mars/Olympus',
	'all timezones': String(new Set([...Intl.supportedValuesOf('timeZone'), 'UTC']).size),
};

test('the expected values', () => {
	expect(Object.keys(EXPECTED)).toEqual(Object.keys(CALLS));
	expect(EXPECTED).toMatchObject({
		'format in the system timezone': '2024-01-15 13:30 +03:00',
		'format in New York, winter': '2024-01-15 05:30 -05:00',
		'format in New York, summer': '2024-07-15 06:30 -04:00',
		'read in New York': '2024-01-15T10:30:00.000Z',
		'names in German': 'Montag 15. Januar, Mo Jan',
		'startOf() in the system timezone': '2024-07-14T21:00:00.000Z',
		'add() across a clock change': '2024-03-15T09:30:00.000Z',
		'fromNow()': 'vor 3 Tagen',
	});
});

const functionsOf = (functions) => `{ ${Object.entries(functions).map(([name, call]) => `${JSON.stringify(name)}: ${call}`)} }`;

/**
 * Runs `body` in a process in Istanbul, with everything above in scope and `load()`, which gives a new copy of kk-date. `check(kk, first, title)`
 * asks all questions, beginning with the one of this number, and notes what is wrong; with `length`, only so many of them.
 *
 * @param {string} body
 * @returns {{wrong: string[], count: number}}
 */
function run(body) {
	return runInZone(
		ZONE,
		`${loadWith(['en', 'tr', 'de', 'pl', 'id', 'es', 'fr'], ['lb', 'ga'])}
		const [NOW, WINTER, SUMMER, OLD] = ${JSON.stringify([NOW, WINTER, SUMMER, OLD])};
		${replace}
		const MOCKS = ${functionsOf(MOCKS)};
		const CALLS = ${functionsOf(CALLS)};
		const EXPECTED = ${JSON.stringify(EXPECTED)};
		const names = Object.keys(CALLS);
		const ask = (name, kk, ms) => { try { return String(CALLS[name](kk, ms)); } catch (error) { return 'Error: ' + error.message; } };
		const wrong = [];
		let count = 0;
		const withDates = (kk) => Object.assign(kk, { kept: new kk(WINTER), plain: new kk(WINTER) });
		const check = (kk, first, title, length = names.length) => {
			for (let i = 0; i < length; i++) {
				const name = names[(first + i) % names.length];
				const answer = ask(name, kk, 0);
				count++;
				if (answer !== EXPECTED[name]) { wrong.push(title + ' > ' + name + ': ' + answer.slice(0, 80) + ', not ' + EXPECTED[name].slice(0, 80)); }
			}
		};
		${body}
		return { wrong: wrong.slice(0, 40), count };`,
		NOW,
	);
}

const MOCK_COUNT = Object.keys(MOCKS).length;
const CALL_COUNT = Object.keys(CALLS).length;

// (a clock that says nothing must not leave the date of the last text behind, either)
test('as long as a clock says nothing, there is no today', () => {
	const NAMES = Object.keys(MOCKS).filter((title) => /^Date.now\(\) (?:without a value|is NaN|is a text|is beyond)/.test(title));
	expect(NAMES).toHaveLength(4);
	const answers = runInZone(
		ZONE,
		`${replace}
		const MOCKS = [${NAMES.map((name) => MOCKS[name])}];
		const TEXTS = [['14:30'], ['15 March'], ['05', 'MM']];
		const read = (args) => { try { return new kk_date(...args).toISOString(); } catch (error) { return error.message; } };
		return MOCKS.map((mock) => {
			new kk_date('14:30');
			const putBack = mock();
			const during = TEXTS.map(read);
			putBack();
			return [...during, read(TEXTS[0])];
		});`,
		NOW,
	);
	expect(answers).toEqual(NAMES.map(() => ['Invalid Date', 'Invalid Date', 'Invalid Date', '2024-08-23T11:30:00.000Z']));
});

// Those of Jest 30 replace Date and Intl, by others for each test: every call can be the first one that sees them, also in the middle of what it does
test('from one test with fake timers to the next, every answer is right', () => {
	const inNewYork = { timezone: 'America/New_York' };
	const READ = [
		[['20240823 9:30', inNewYork], '2024-08-23T13:30:00.000Z'],
		[['23 Ağustos 2024 10:30', inNewYork], '2024-08-23T14:30:00.000Z'],
		[['Fri, 23 Aug 2024 9:30', inNewYork], '2024-08-23T13:30:00.000Z'],
		[['23.08.2024 9:30', inNewYork], '2024-08-23T13:30:00.000Z'],
		[['2024-08-23 10:30 (Eastern Time)', inNewYork], '2024-08-23T14:30:00.000Z'],
		[['14:30', inNewYork], '2024-08-23T18:30:00.000Z'],
		[['15 January', inNewYork], '2024-01-15T05:00:00.000Z'],
	];
	const wrong = [];
	let count = 0;
	try {
		for (const [args, expected] of READ) {
			for (const isInBetween of [false, true]) {
				let copy;
				jest.isolateModules(() => {
					copy = require('../index');
				});
				copy.checkTimezone('America/New_York');
				// (one test has asked for a text of the system timezone, the next one reads)
				jest.useFakeTimers({ now: NOW });
				new copy(WINTER).format('HH:mm');
				if (isInBetween) {
					jest.useRealTimers();
				}
				jest.useFakeTimers({ now: NOW });
				let answer;
				try {
					answer = new copy(...args).toISOString();
				} catch (error) {
					answer = error.message;
				}
				count++;
				if (answer !== expected) {
					wrong.push(`${args[0]}: ${answer}, not ${expected}`);
				}
				jest.useRealTimers();
			}
		}
	} finally {
		jest.useRealTimers();
	}
	expect(wrong).toEqual([]);
	expect(count).toBe(2 * READ.length);
});

// (they take 0 for no date at all, and print the present one)
test('with fake timers, 1970 begins when it does', () => {
	let copy;
	jest.isolateModules(() => {
		copy = require('../index');
	});
	const show = (ms) => {
		const date = () => new copy(new Date(ms));
		return [
			date().tz('America/New_York').format('YYYY-MM-DD HH:mm Z z zzz'),
			date().config({ timezone: 'Europe/Berlin', locale: 'de' }).format('dddd D MMMM YYYY HH:mm zzz'),
			...['UTC', 'Asia/Tokyo'].map((timeZone) => date().toLocaleString('en-US', { timeZone })),
			...['UTC', 'Asia/Tokyo'].map((timeZone) => date().toLocaleString('en-US', { timeZone, dateStyle: 'short', timeStyle: 'full' })),
			copy.isDST('America/New_York', new Date(ms)),
			copy.getTimezoneInfo('America/New_York', new Date(ms)).offset,
			copy.getTimezoneAbbreviation('Europe/London', new Date(ms)),
		];
	};
	const named = (locale, timeZone, timeZoneName) =>
		new Intl.DateTimeFormat(locale, { timeZone, timeZoneName }).formatToParts(1).find(({ type }) => type === 'timeZoneName').value;
	const EXPECTED = [
		`1969-12-31 19:00 -05:00 EST ${named('en', 'America/New_York', 'long')}`,
		`${new Intl.DateTimeFormat('de', { weekday: 'long', timeZone: 'UTC' }).format(1)} 1 Januar 1970 01:00 ${named('de', 'Europe/Berlin', 'long')}`,
		...['UTC', 'Asia/Tokyo'].map((timeZone) => new Date(0).toLocaleString('en-US', { timeZone })),
		...['UTC', 'Asia/Tokyo'].map((timeZone) => new Date(0).toLocaleString('en-US', { timeZone, dateStyle: 'short', timeStyle: 'full' })),
		false,
		-5 * HOUR,
		named('en-US', 'Europe/London', 'short'),
	];
	expect(EXPECTED[1]).toMatch(/^Donnerstag 1 Januar 1970 01:00 /);
	expect(show(0)).toEqual(EXPECTED);
	try {
		jest.useFakeTimers({ now: NOW });
		expect(show(0)).toEqual(EXPECTED);
		expect(show(-0)).toEqual(EXPECTED);
	} finally {
		jest.useRealTimers();
	}
	// (and with a copy that has asked nobody before)
	try {
		jest.useFakeTimers({ now: NOW });
		jest.isolateModules(() => {
			copy = require('../index');
		});
		expect(show(0)).toEqual(EXPECTED);
	} finally {
		jest.useRealTimers();
	}
});

// Otherwise, each test with a text that is no date would take a quarter of a second: the names of all languages would have to be asked for again
test('fake timers answer like the engine: nothing is forgotten for them', () => {
	let copy;
	let intl;
	let displayedNames;
	jest.isolateModules(() => {
		copy = require('../index');
		intl = require('../src/core/intl').intl;
		displayedNames = require('../constants').displayed_names;
	});
	const { DateTimeFormat } = Intl;
	const kept = [];
	try {
		for (const locale of ['de', 'fr', 'tr', 'pl']) {
			jest.useFakeTimers({ now: NOW });
			expect(Intl.DateTimeFormat).not.toBe(DateTimeFormat);
			new copy(WINTER).config({ locale, timezone: 'Asia/Tokyo' }).format('MMMM Z');
			kept.push([displayedNames.has('de'), displayedNames.has(locale), intl.isReplaced]);
			jest.useRealTimers();
			new copy(WINTER).config({ timezone: 'Asia/Tokyo' }).format('MMMM Z');
			kept.push([displayedNames.has('de'), displayedNames.has(locale), intl.isReplaced]);
		}
	} finally {
		jest.useRealTimers();
	}
	expect(kept).toEqual(Array(8).fill([true, true, false]));
	// one that lies is noticed
	const mock = jest
		.spyOn(Intl, 'DateTimeFormat')
		.mockImplementation((locale, options) => new DateTimeFormat(locale, { ...options, timeZone: 'UTC' }));
	try {
		new copy(WINTER).config({ locale: 'es' }).format('MMMM');
		expect(intl.isReplaced).toBe(true);
	} finally {
		mock.mockRestore();
	}
	new copy(WINTER).format('MMMM');
	expect([intl.isReplaced, displayedNames.has('es')]).toEqual([false, false]);
});

// React Native has all of Intl but this one, and fromNow() is documented to need the polyfill. Every other call would look for a change of Intl there, which
// took longer than most of them
test('a polyfill for fromNow() alone is no other Intl', () => {
	const OWN = Object.getOwnPropertyDescriptor(Intl, 'RelativeTimeFormat');
	const { RelativeTimeFormat } = Intl;
	class Polyfill {
		constructor(...args) {
			this.own = new RelativeTimeFormat(...args);
		}
		format(...args) {
			return `${this.own.format(...args)} (polyfill)`;
		}
	}
	const load = () => {
		let loaded;
		jest.isolateModules(() => {
			loaded = { kk: require('../index'), intl: require('../src/core/intl').intl };
		});
		return loaded;
	};
	const ago = (kk, locale) => new kk(Date.now() - 3 * 86400000).config({ locale }).fromNow();
	try {
		Object.defineProperty(Intl, 'RelativeTimeFormat', { configurable: true, writable: true, value: undefined });
		const without = load();
		expect(() => ago(without.kk, 'de')).toThrow('fromNow() requires Intl.RelativeTimeFormat');
		Object.defineProperty(Intl, 'RelativeTimeFormat', { configurable: true, writable: true, value: Polyfill });
		// (loaded before it or behind it)
		for (const { kk, intl } of [without, load()]) {
			expect([ago(kk, 'de'), ago(kk, 'tr'), intl.isReplaced]).toEqual(['vor 3 Tagen (polyfill)', '3 gün önce (polyfill)', false]);
			new kk(WINTER).tz('America/New_York').format('dddd HH:mm Z z');
			expect(intl.isReplaced).toBe(false);
			Object.defineProperty(Intl, 'RelativeTimeFormat', OWN);
			expect([ago(kk, 'de'), ago(kk, 'tr')]).toEqual(['vor 3 Tagen', '3 gün önce']);
			Object.defineProperty(Intl, 'RelativeTimeFormat', { configurable: true, writable: true, value: Polyfill });
		}
	} finally {
		Object.defineProperty(Intl, 'RelativeTimeFormat', OWN);
	}
});

// A Proxy that binds what it hands out, a getter that makes it: it is another function each time, and says nothing about a change
test('where each look at Intl gives other functions, nothing is asked twice', () => {
	const made = runInZone(
		ZONE,
		`${loadWith(['en', 'tr', 'de'])}
		const { DateTimeFormat } = Intl;
		const OWN = Intl;
		let count = 0;
		const install = () => {
			globalThis.Intl = new Proxy(OWN, {
				get: (target, key) => {
					if (key !== 'DateTimeFormat') { return target[key]; }
					const make = function (...args) { count++; return new DateTimeFormat(...args); };
					return Object.assign(make, { prototype: DateTimeFormat.prototype, supportedLocalesOf: (tags) => DateTimeFormat.supportedLocalesOf(tags) });
				},
			});
		};
		const ask = (kk, i) => {
			const date = new kk(${WINTER} + i * 60000);
			return [
				date.clone().tz('America/New_York').format('dddd D MMMM HH:mm Z z'),
				date.clone().config({ locale: 'de' }).format('dddd D MMMM'),
				date.add(1, 'days').startOf('days').toLocaleString('de'),
				new kk((1 + i) + ' Ağustos 2024').format('YYYY-MM-DD'),
				kk.isValid('15 Ocak 2024', 'D MMMM YYYY', true),
			];
		};
		return [true, false].map((isBefore) => {
			globalThis.Intl = OWN;
			if (isBefore) { install(); }
			const kk = load();
			if (!isBefore) { ask(kk, 0); install(); }
			ask(kk, 1);
			ask(kk, 2);
			count = 0;
			const answers = [3, 4, 5].map((i) => ask(kk, i));
			return [count, answers[0]];
		});`,
	);
	const answers = ['Monday 15 January 05:33 -05:00 EST', 'Montag 15 Januar', '16.1.2024, 00:00:00', '2024-08-04', true];
	expect(made).toEqual([
		[0, answers],
		[0, answers],
	]);
});

// ({ fakeTimers: { enableGlobally: true } } in the settings of Jest, or a setup file)
test('nor when kk-date is loaded with them', () => {
	const load = () => {
		let loaded;
		jest.isolateModules(() => {
			loaded = { kk: require('../index'), intl: require('../src/core/intl').intl, names: require('../constants').displayed_names };
		});
		return loaded;
	};
	try {
		jest.useFakeTimers({ now: NOW });
		const { kk, intl, names } = load();
		const kept = ['de', 'fr', 'tr', 'pl'].map((locale, i) => {
			new kk(WINTER).config({ locale, timezone: 'Asia/Tokyo' }).format('MMMM Z');
			const during = [names.has('de'), names.has(locale), intl.isReplaced];
			if (i % 2 === 1) {
				jest.useRealTimers();
				new kk(WINTER).config({ locale, timezone: 'America/New_York' }).format('dddd Z');
			}
			jest.useFakeTimers({ now: NOW + i });
			return during;
		});
		expect(kept).toEqual(Array(4).fill([true, true, false]));
		// one that lies is noticed
		const { DateTimeFormat } = Intl;
		const mock = jest.spyOn(Intl, 'DateTimeFormat').mockImplementation((_, options) => new DateTimeFormat('fr', options));
		const show = (locale) => new kk(WINTER).config({ locale, timezone: 'UTC' }).format('dddd');
		expect([show('es'), intl.isReplaced]).toEqual(['lundi', true]);
		mock.mockRestore();
		expect([show('es'), show('de')]).toEqual(['lunes', 'Montag']);
	} finally {
		jest.useRealTimers();
	}
});

describe('after a mock is put back, every answer is right', () => {
	test('without any mock', () => {
		expect(run("check(withDates(load()), 0, 'none')")).toEqual({ wrong: [], count: CALL_COUNT });
	});

	// Often it is the config() of the next test. It asks Intl for the language, and must not be the only one that sees that Intl is another one
	test('whatever is called first behind it', () => {
		const FIRST = {
			'config() with a language': (kk) => kk.config({ locale: 'fr' }),
			'config() with a language and a timezone': (kk) => kk.config({ locale: 'fr', timezone: 'Europe/Istanbul' }),
			'config() of an instance': (kk) => kk.plain.config({ locale: 'fr' }),
			'getAvailableTimezones()': (kk) => kk.getAvailableTimezones(),
			'checkTimezone()': (kk) => kk.checkTimezone('Asia/Seoul'),
			'prepare()': (kk) => kk.prepare({ locales: ['fr'], timezones: ['Asia/Seoul'] }),
			'isValid()': (kk) => kk.isValid('15 Ocak 2024', 'D MMMM YYYY', true),
			'toISOString()': (kk) => kk.plain.toISOString(),
			'isBefore()': (kk) => kk.plain.isBefore(kk.kept),
			'diff()': (kk) => kk.plain.diff(kk.kept, 'months'),
			'a text in another language': (kk) => new kk('15 Ocak 2024'),
		};
		const TITLES = [
			'Intl.DateTimeFormat is always in one timezone',
			'Intl.DateTimeFormat is always in one language',
			'Intl.DateTimeFormat has methods without a result (automock)',
		];
		const { wrong, count } = run(`
			for (const [name, first] of Object.entries(${functionsOf(FIRST)})) {
				${JSON.stringify(TITLES)}.forEach((title, i) => {
					const kk = withDates(load());
					const putBack = MOCKS[title]();
					for (const name of names) { ask(name, kk, 0); }
					putBack();
					first(kk);
					kk.config({ locale: 'en' });
					Object.assign(kk, { plain: new kk(WINTER) });
					check(kk, 7 * i, name + ' behind: ' + title);
				});
			}`);
		expect(wrong).toEqual([]);
		expect(count).toBe(Object.keys(FIRST).length * TITLES.length * CALL_COUNT);
	});

	// (it answers like the engine whenever it is asked for a language)
	test('when it was another object, with a language for those who ask for none', () => {
		const answers = runInZone(
			ZONE,
			`const OWN = Intl;
			const show = () => new kk_date(${WINTER}).toLocaleString();
			const { prototype, supportedLocalesOf } = OWN.DateTimeFormat;
			const make = function (locale = 'fr', options = undefined) { return new OWN.DateTimeFormat(locale, options); };
			const DateTimeFormat = Object.assign(make, { prototype, supportedLocalesOf });
			globalThis.Intl = Object.create(OWN, { DateTimeFormat: { value: DateTimeFormat, configurable: true, writable: true } });
			const during = show();
			globalThis.Intl = OWN;
			return [during, show(), new Date(${WINTER}).toLocaleString()];`,
		);
		expect(answers[0]).toBe(new Date(WINTER).toLocaleString('fr', { timeZone: ZONE }));
		expect(answers[1]).toBe(answers[2]);
		expect(answers[2]).not.toBe(answers[0]);
	});

	// Another question is the first one behind the mock each time: it has to notice by itself that this is gone. (All of them behind each mock would take too
	// long: each case has every sixth one, and the three take turns)
	test.each([
		['nothing was asked before', '() => {}', 0],
		['the timezones and languages were used before', '(kk) => names.forEach((name) => ask(name, kk, 30 * 86400000))', 1],
		['with the cache of texts', '(kk) => kk.caching({ status: true })', 2],
	])('%s', (_title, warmUp, turn) => {
		const { wrong, count } = run(`
			const warmUp = ${warmUp};
			Object.entries(MOCKS).forEach(([title, mock], i) => {
				for (let first = (i + 2 * ${turn}) % 6; first < names.length; first += 6) {
					const kk = withDates(load());
					warmUp(kk);
					const putBack = mock();
					for (const name of names) { ask(name, kk, 0); }
					putBack();
					check(kk, first, title, first < 6 ? names.length : 2);
				}
			});`);
		expect(wrong).toEqual([]);
		expect(CALL_COUNT).toBe(30);
		expect(count).toBeGreaterThanOrEqual(MOCK_COUNT * (CALL_COUNT + 4 * 2));
	});

	// (not with another Date.UTC(): the dates that are written in the files themselves are made with it)
	test('when kk-date was loaded while it was there', () => {
		const { wrong, count } = run(`
			let loaded = 0;
			const mocks = Object.entries(MOCKS).filter(([title]) => !title.startsWith('Date.UTC()'));
			mocks.forEach(([title, mock], i) => {
				for (const isAsked of [false, true]) {
					const putBack = mock();
					let kk;
					try {
						kk = load();
						loaded++;
						if (isAsked) { for (const name of names) { ask(name, kk, 0); } }
					} catch {
						// (without Date.UTC(), nothing can be loaded)
					}
					putBack();
					check(withDates(kk ?? load()), i, title);
				}
			});
			if (loaded < 2 * (mocks.length - 2)) { wrong.push('only ' + loaded + ' were loaded'); }`);
		expect(wrong).toEqual([]);
		expect(count).toBe((MOCK_COUNT - 1) * 2 * CALL_COUNT);
	});

	test('the names in other languages, and those of the timezones', () => {
		const READ = [
			['23 Ağustos 2024 10:30', '2024-08-23T07:30:00.000Z'],
			['5 sierpnia 2024', '2024-08-04T21:00:00.000Z'],
			// (Luxembourgish, which is none of the common languages)
			[`15 ${printed('lb', { month: 'long' }, Date.UTC(2024, 3, 15))} 2024`, '2024-04-14T21:00:00.000Z'],
			['2024-08-23 10:30 (Turkey Time)', '2024-08-23T07:30:00.000Z'],
			['2024-08-23 10:30 (Eastern Time)', 'Invalid Date'],
			['2024-08-23 10:30 (hora de Europa central)', 'Invalid Date'],
			['2024-08-23 10:30 (Europe/Paris)', 'Invalid Date'],
			['23 Agustus 2024 pukul 10.30', '2024-08-23T07:30:00.000Z'],
			['23 Foo 2024', 'Invalid Date'],
		];
		expect(READ[2][0]).toBe('15 Abrëll 2024');
		const { wrong, count } = run(`
			// (a few timezones instead of 418: there are five names of each)
			Intl.supportedValuesOf = () => ['America/New_York', 'Asia/Tokyo', 'Europe/Berlin', 'Europe/Istanbul', 'Europe/Paris'];
			const READ = ${JSON.stringify(READ)};
			const read = (kk) => READ.map(([text]) => { try { return new kk(text).toISOString(); } catch (error) { return error.message; } });
			const titles = Object.keys(MOCKS).filter((title) => /every Date|one timezone|one language|only resolvedOptions|no language|always prints/.test(title));
			for (const title of titles) {
				const kk = load();
				const putBack = MOCKS[title]();
				read(kk);
				try { kk.prepare({ timezones: ['America/New_York'], locales: ['de'] }); } catch {}
				putBack();
				read(kk).forEach((answer, i) => {
					count++;
					if (answer !== READ[i][1]) { wrong.push(title + ' > ' + READ[i][0] + ': ' + answer + ', not ' + READ[i][1]); }
				});
			}`);
		expect(wrong).toEqual([]);
		expect(count).toBe(7 * READ.length);
	});

	// (the names in the last text are kept, as it is matched against several templates in a row)
	test('the text that was the last one while it was there', () => {
		const READ = [
			// (October in Irish has two words)
			['15 Deireadh Fómhair 2024', '2024-10-14T21:00:00.000Z'],
			['15 janv. 2024', '2024-01-14T21:00:00.000Z'],
			['23 Ağustos 2024 10:30', '2024-08-23T07:30:00.000Z'],
		];
		const { wrong, count } = run(`
			const READ = ${JSON.stringify(READ)};
			const read = (kk, text) => { try { return new kk(text).toISOString(); } catch (error) { return error.message; } };
			const titles = Object.keys(MOCKS).filter((title) => /one language|no language|always prints/.test(title));
			for (const title of titles) {
				for (const [text, expected] of READ) {
					const kk = load();
					const putBack = MOCKS[title]();
					read(kk, text);
					putBack();
					const answer = read(kk, text);
					count++;
					if (answer !== expected) { wrong.push(title + ' > ' + text + ': ' + answer + ', not ' + expected); }
				}
			}`);
		expect(wrong).toEqual([]);
		expect(count).toBe(3 * READ.length);
	});

	test('when the timezone of the system changed while it was there', () => {
		const { wrong, count } = run(`
			Object.entries(MOCKS).forEach(([title, mock], i) => {
				process.env.TZ = 'Asia/Tokyo';
				const kk = withDates(load());
				ask('timezone', kk, 0);
				const putBack = mock();
				process.env.TZ = ${JSON.stringify(ZONE)};
				for (const name of names) { ask(name, kk, 0); }
				putBack();
				check(kk, i, title);
			});`);
		expect(wrong).toEqual([]);
		expect(count).toBe(MOCK_COUNT * CALL_COUNT);
	});
});
