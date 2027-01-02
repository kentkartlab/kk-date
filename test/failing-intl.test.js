const { describe, test, expect } = require('@jest/globals');
const { loadWith } = require('./helpers/fresh-copies');
const { runInZone } = require('./helpers/run-in-zone');
const { implementations } = require('./helpers/temporal');

// Intl can fail for a moment: without memory ("Array buffer allocation failed", "Internal error. Icu error."), or when the stack is full. Both are a RangeError,
// like the one that says that there is no such timezone. A failure is no answer: the call throws or is right, and all later ones are right. (The Intl
// that has failed stays in its place here. For one that is taken away again, see mocks-put-back.test.js; for the names of all languages,
// interrupted-tables.test.js.)
const [[, Temporal]] = implementations;
const WINTER = Date.UTC(2024, 0, 15, 10, 30);
const SUMMER = Date.UTC(2024, 6, 15, 10, 30);

const ERRORS = {
	'a full stack': "new RangeError('Maximum call stack size exceeded')",
	'no memory': "new RangeError('Array buffer allocation failed')",
	'an error of ICU': "new RangeError('Internal error. Icu error.')",
	'an error of a mock': "new TypeError('x is not a function')",
	'an error without a message': 'new Error()',
	'no error at all': "'broken'",
};

// The process is in Kathmandu
const CALLS = {
	'the id of another timezone in a text': (kk) => new kk('2024-07-20 11:00 (Europe/Berlin)').toISOString(),
	'and in front of it': (kk) => new kk('Europe/Berlin 2024-07-20 11:00').toISOString(),
	'and in brackets, as in RFC 9557': (kk) => new kk('2024-07-20T11:00[Europe/Berlin]').toISOString(),
	'the id of this one': (kk) => new kk('2024-07-20 11:00 (Asia/Katmandu)').toISOString(),
	'the option timezone': (kk) => new kk('2024-07-20 11:00', { timezone: 'America/New_York' }).toISOString(),
	'format() in another timezone': (kk) => new kk(SUMMER).tz('America/New_York').format('YYYY-MM-DD HH:mm Z'),
	'names of a timezone': (kk) => new kk(WINTER).tz('Europe/Berlin').config({ locale: 'de' }).format('z, zzz'),
	'names in German': (kk) => new kk(WINTER).config({ locale: 'de' }).format('dddd D. MMMM, dd MMM'),
	'isDST() in summer': (kk) => kk.isDST('Europe/Berlin', new Date(SUMMER)),
	'isDST() in winter': (kk) => kk.isDST('Europe/Berlin', new Date(WINTER)),
	'getTimezoneInfo()': (kk) => JSON.stringify(kk.getTimezoneInfo('Europe/Berlin', new Date(SUMMER))),
	'getTimezoneAbbreviation()': (kk) => kk.getTimezoneAbbreviation('America/New_York', new Date(SUMMER)),
	'the list of timezones': (kk) => kk.getAvailableTimezones().includes('Pacific/Apia'),
	'a timezone that exists': (kk) => kk.checkTimezone('Pacific/Apia'),
	'one that does not': (kk) => kk.checkTimezone('Mars/Olympus'),
	'toLocaleString()': (kk) => new kk(WINTER).toLocaleString('de', { timeZone: 'Asia/Tokyo' }),
	'fromNow()': (kk) => new kk(SUMMER - 3 * 86400000).config({ locale: 'de' }).fromNow(),
	'add() across a clock change': (kk) => new kk(WINTER).tz('America/New_York').add(2, 'months').toISOString(),
	'isValid() with a name': (kk) => kk.isValid('Monday, 15 January 2024 CET', 'dddd, D MMMM YYYY z', true),
};

const wall = (ms, zone) => {
	const date = Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone);
	return `${date.toPlainDate()} ${date.toPlainTime().toString({ smallestUnit: 'minute' })} ${date.offset}`;
};
const iso = (text, zone) => new Date(Temporal.PlainDateTime.from(text).toZonedDateTime(zone).epochMilliseconds).toISOString();
const printed = (options) => new Intl.DateTimeFormat('de', { timeZone: 'UTC', ...options }).format(WINTER);
const nameOf = (locale, timeZone, timeZoneName, ms) =>
	new Intl.DateTimeFormat(locale, { timeZone, timeZoneName }).formatToParts(ms).find(({ type }) => type === 'timeZoneName').value;
const HOUR = 3600000;
const EXPECTED = {
	'the id of another timezone in a text': 'Invalid Date',
	'and in front of it': 'Invalid Date',
	'and in brackets, as in RFC 9557': iso('2024-07-20T11:00', 'Europe/Berlin'),
	'the id of this one': iso('2024-07-20T11:00', 'Asia/Kathmandu'),
	'the option timezone': iso('2024-07-20T11:00', 'America/New_York'),
	'format() in another timezone': wall(SUMMER, 'America/New_York'),
	'names of a timezone': `${nameOf('en-US', 'Europe/Berlin', 'short', WINTER)}, ${nameOf('de', 'Europe/Berlin', 'long', WINTER)}`,
	'names in German': `${printed({ weekday: 'long' })} 15. ${printed({ month: 'long' })}, ${printed({ weekday: 'short' })} ${printed({ month: 'short' })}`,
	'isDST() in summer': 'true',
	'isDST() in winter': 'false',
	'getTimezoneInfo()': JSON.stringify({
		timezone: 'Europe/Berlin',
		offset: 2 * HOUR,
		isDST: true,
		abbreviation: nameOf('en-US', 'Europe/Berlin', 'short', SUMMER),
		standardOffset: HOUR,
		daylightOffset: 2 * HOUR,
	}),
	'getTimezoneAbbreviation()': 'EDT',
	'the list of timezones': 'true',
	'a timezone that exists': 'true',
	'one that does not': 'Invalid timezone: Mars/Olympus',
	'toLocaleString()': new Date(WINTER).toLocaleString('de', { timeZone: 'Asia/Tokyo' }),
	'fromNow()': new Intl.RelativeTimeFormat('de').format(-3, 'day'),
	'add() across a clock change': iso('2024-03-15T05:30', 'America/New_York'),
	'isValid() with a name': 'true',
};
const THROWING = Object.keys(EXPECTED).filter((name) => EXPECTED[name].startsWith('Invalid'));

test('the expected values', () => {
	expect(Object.keys(EXPECTED)).toEqual(Object.keys(CALLS));
	expect(THROWING).toHaveLength(3);
	expect(EXPECTED).toMatchObject({
		'the id of this one': '2024-07-20T05:15:00.000Z',
		'the option timezone': '2024-07-20T15:00:00.000Z',
		'format() in another timezone': '2024-07-15 06:30 -04:00',
		'names in German': 'Montag 15. Januar, Mo Jan',
		'add() across a clock change': '2024-03-15T09:30:00.000Z',
	});
});

// The answer of a call and whether it was thrown. Every copy of the library is a new one
const SCRIPT = `
	${loadWith(['de', 'tr'])}
	const [WINTER, SUMMER] = ${JSON.stringify([WINTER, SUMMER])};
	const CALLS = { ${Object.entries(CALLS).map(([name, call]) => `${JSON.stringify(name)}: ${call}`)} };
	const EXPECTED = ${JSON.stringify(EXPECTED)};
	const THROWING = ${JSON.stringify(THROWING)};
	const ask = (name, kk) => { try { return [String(CALLS[name](kk)), false]; } catch (error) { return [String(error?.message ?? error), true]; } };
	const wrong = [];
	let count = 0;
	// (what is thrown during the failure can be the error of Intl, or one of kk-date)
	const isWrong = (name, [answer, isThrown], isLater) => {
		count++;
		return isThrown && !isLater ? false : answer !== EXPECTED[name] || isThrown !== THROWING.includes(name);
	};
	const note = (title, name, answer) => wrong.push(title + ' > ' + name + ': ' + String(answer[0]).slice(0, 90) + ', not ' + EXPECTED[name]);`;

describe('one failing use of Intl, at every position of a call', () => {
	// Everything of Intl counts and can fail
	const INTL = `
		let uses = 0;
		let failing = -1;
		let failure = null;
		const use = () => { if (uses++ === failing) { throw failure(); } };
		// (two formatters with the same options answer the same, and to make them is most of the time this takes)
		const made = new Map();
		const counted = (call) => new Proxy(call, {
			construct: (target, [locale, options]) => {
				use();
				const key = [target.name, locale, JSON.stringify(options)].join(' ');
				if (!made.has(key)) { made.set(key, new target(locale, options)); }
				return made.get(key);
			},
			apply: (target, self, args) => { use(); return Reflect.apply(target, self, args); },
		});
		const { prototype } = Intl.DateTimeFormat;
		for (const name of ['formatToParts', 'resolvedOptions']) { prototype[name] = counted(prototype[name]); }
		const { get } = Object.getOwnPropertyDescriptor(prototype, 'format');
		Object.defineProperty(prototype, 'format', { configurable: true, get: counted(get) });
		Intl.DateTimeFormat.supportedLocalesOf = counted(Intl.DateTimeFormat.supportedLocalesOf);
		for (const name of ['DateTimeFormat', 'RelativeTimeFormat', 'Locale', 'supportedValuesOf']) { Intl[name] = counted(Intl[name]); }`;

	// (at each position for the first ones, and at every third one for the others)
	test.each(Object.entries(ERRORS).map(([title, error], i) => [title, error, i < 3 ? 1 : 3]))('%s', (title, error, step) => {
		const result = runInZone(
			'Asia/Kathmandu',
			`${SCRIPT}
			failure = () => ${error};
			const positions = {};
			for (const name of Object.keys(CALLS)) {
				for (let position = 0; ; position += ${step}) {
					const kk = load();
					kk.setTimezone('Asia/Kathmandu');
					uses = 0;
					failing = position;
					const during = ask(name, kk);
					const isReached = uses > position;
					failing = -1;
					if (!isReached || position >= 40) { break; }
					positions[name] = position + 1;
					if (isWrong(name, during, false)) { note(position + ' during', name, during); }
					const later = ask(name, kk);
					if (isWrong(name, later, true)) { note(position + ' later', name, later); }
				}
			}
			return { wrong: wrong.slice(0, 30), count, positions };`,
			SUMMER,
			INTL,
		);
		expect([title, result.wrong]).toEqual([title, []]);
		// (every call has used Intl, and all together 100 times or more)
		expect(Object.keys(result.positions)).toHaveLength(Object.keys(CALLS).length);
		expect(result.count).toBeGreaterThan((2 * 100) / step);
	});
});

// One function needs more room than the next one: formatToParts() has none any more, but format() has. An engine without it has only the short name of a
// timezone, but with a full stack nothing is known. (V8 and Safari, and Firefox, whose error is no RangeError)
test('with a full stack, the long name of a timezone is not the short one', () => {
	const { answers } = runInZone(
		'Asia/Kathmandu',
		`${SCRIPT}
		const name = (kk) => attempt(() => new kk(WINTER).tz('Europe/Berlin').format('zzz'));
		const attempt = (call) => { try { return call(); } catch (error) { return 'Error: ' + error.message; } };
		return { answers: [new RangeError('Maximum call stack size exceeded'), Object.assign(new Error('too much recursion'), { name: 'InternalError' })].map((error) => {
			const kk = load();
			failure = error;
			const during = name(kk);
			failure = null;
			return [during, name(kk)];
		}) };`,
		SUMMER,
		`let failure = null;
		const { prototype } = Intl.DateTimeFormat;
		prototype.formatToParts = new Proxy(prototype.formatToParts, {
			apply: (target, self, args) => { if (failure !== null) { throw failure; } return Reflect.apply(target, self, args); },
		});`,
	);
	const later = nameOf('en', 'Europe/Berlin', 'long', WINTER);
	expect(later).not.toBe(nameOf('en-US', 'Europe/Berlin', 'short', WINTER));
	expect(answers).toEqual([
		['Error: Maximum call stack size exceeded', later],
		['Error: too much recursion', later],
	]);
});

// "Invalid Date" would say that there is no such timezone, and the application would drop a right text. Nobody knows that while Intl fails, whatever
// notation the timezone has. (Every formatter with a timezone fails here, also that for UTC: otherwise it is a no)
test('a text whose timezone Intl cannot be asked about throws the error of Intl, in every notation', () => {
	const TEXTS = ['2024-07-20T11:00[Asia/Tokyo]', '2024-07-20 11:00 (Asia/Tokyo)'];
	const UNKNOWN = ['2024-07-20T11:00[Asia/Atlantis]', '2024-07-20T11:00+09:00[Asia/Atlantis]'];
	const { during, later } = runInZone(
		'UTC',
		`const errorOf = (text) => { try { return new kk_date(text, { timezone: 'Asia/Seoul' }).toISOString(); } catch (error) { return error?.message ?? String(error); } };
		const answers = () => ${JSON.stringify([...TEXTS, ...UNKNOWN])}.map(errorOf);
		kk_date.checkTimezone('Asia/Seoul');
		const during = [${Object.values(ERRORS).join()}].map((error) => { failure = [error]; return answers(); });
		failure = [];
		return { during, later: answers() };`,
		SUMMER,
		`let failure = [];
		Intl.DateTimeFormat = new Proxy(Intl.DateTimeFormat, {
			construct: (target, [locale, options]) => {
				if (options?.timeZone !== undefined) { for (const error of failure) { throw error; } }
				return new target(locale, options);
			},
		});`,
	);
	const messages = [
		'Maximum call stack size exceeded',
		'Array buffer allocation failed',
		'Internal error. Icu error.',
		'x is not a function',
		'',
		'broken',
	];
	expect(during).toEqual(messages.map((message) => [message, message, message, message]));
	// (Seoul and Tokyo have the same time)
	expect(later).toEqual(['2024-07-20T02:00:00.000Z', '2024-07-20T02:00:00.000Z', 'Invalid Date', 'Invalid Date']);
});

// The real thing: a call is made with a little more room on the stack each time, so that it is full in every function it goes through
test('a full stack, at every depth of a call', () => {
	const result = runInZone(
		'Asia/Kathmandu',
		`${SCRIPT}
		// Fills the stack, goes back so many calls, and makes the call there
		const withRoomFor = (frames, call) => {
			let left = frames;
			let result = null;
			const descend = () => {
				try {
					descend();
				} catch (error) {
					if (left-- > 0) { throw error; }
					try { result = call(); } catch (another) { result = [another.message, true]; }
				}
			};
			descend();
			return result;
		};
		const full = {};
		for (const name of ['the id of another timezone in a text', 'names of a timezone', 'isDST() in summer', 'getTimezoneInfo()', 'format() in another timezone', 'the list of timezones']) {
			full[name] = 0;
			for (let frames = 0, right = 0; frames < 600 && right < 5; frames += frames < 200 ? 1 : 4) {
				const kk = load();
				kk.setTimezone('Asia/Kathmandu');
				const during = withRoomFor(frames, () => ask(name, kk));
				const isFull = during[1] && /stack/.test(during[0]);
				full[name] += isFull ? 1 : 0;
				right = isFull ? 0 : right + 1;
				if (isWrong(name, during, false)) { note(frames + ' during', name, during); }
				const later = ask(name, kk);
				if (isWrong(name, later, true)) { note(frames + ' later', name, later); }
			}
		}
		return { wrong: wrong.slice(0, 30), count, full: Object.values(full) };`,
		SUMMER,
	);
	expect(result.wrong).toEqual([]);
	// (how much room a call needs depends on the engine)
	expect(Math.min(...result.full)).toBeGreaterThan(3);
	expect(result.full.reduce((sum, times) => sum + times)).toBeGreaterThan(60);
});
