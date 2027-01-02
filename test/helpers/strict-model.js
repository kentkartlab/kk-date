// A second strict isValid(), written from docs/API-REFERENCE.md and docs/FORMATTING-GUIDE.md, not from src/: it divides a text among the parts of a
// template in every way there is, and asks the calendar of Date (in UTC) about each of them. It is short and slow, and shares nothing with
// kk-date but the documents. It also writes the texts, so that nothing of a test comes from format().

const DAY = 86400000;
const pad = (number, length = 2) => String(number).padStart(length, '0');
/** The English rule: 1st, 2nd, 3rd, 4th, 11th, 21st, 111th. */
const ordinal = (number) => {
	const rest = number % 100;
	return `${number}${(rest < 10 || rest > 20) && rest % 10 >= 1 && rest % 10 <= 3 ? ['st', 'nd', 'rd'][(rest % 10) - 1] : 'th'}`;
};

// (Date takes the years 0 to 99 for 1900 to 1999, and 400 years have the same days again)
const dayNumber = (year, month, day) => Date.UTC(2000 + (year % 400), month - 1, day) / DAY;
const weekdayOf = (year, month, day) => new Date(dayNumber(year, month, day) * DAY).getUTCDay();
const daysInMonth = (year, month) => dayNumber(year, month + 1, 1) - dayNumber(year, month, 1);
const daysInYear = (year) => (daysInMonth(year, 2) === 29 ? 366 : 365);
const dayOfYear = (year, month, day) => dayNumber(year, month, day) - dayNumber(year, 1, 1) + 1;

// The two ways to count weeks: the weekday they start on, and the day of January that is always in week 1
const ISO_WEEKS = [1, 4];
const localeWeeks = (weekStartDay) => [weekStartDay, 1];
/** The first day of week 1 as a day of the year, which can be 0 or less. */
const firstWeek = (year, [start, january]) => january - ((weekdayOf(year, 1, january) - start + 7) % 7);
const weeksInYear = (year, weeks) => (daysInYear(year) + firstWeek(year + 1, weeks) - firstWeek(year, weeks)) / 7;
function weekOf(year, month, day, weeks) {
	const week = Math.floor((dayOfYear(year, month, day) - firstWeek(year, weeks)) / 7) + 1;
	if (week === 0) {
		return { year: year - 1, week: weeksInYear(year - 1, weeks) };
	}
	return week > weeksInYear(year, weeks) ? { year: year + 1, week: 1 } : { year, week };
}

// What the tokens of a timezone write: in Istanbul, and in UTC as in ISO 8601
const ISTANBUL = { Z: '+03:00', ZZ: '+0300', z: 'GMT+3', zz: 'GMT+3', zzz: 'GMT+03:00' };
const UTC = { Z: 'Z', ZZ: 'Z', z: 'UTC', zz: 'UTC', zzz: 'Coordinated Universal Time' };

/** What the tokens write for an instant: `ms` is a wall clock, as the time of Date in UTC. */
function fieldsAt(ms, weekStartDay = 0, zone = ISTANBUL) {
	const date = new Date(ms);
	const [year, month, day] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
	return {
		ms,
		zone,
		year,
		month,
		day,
		weekday: date.getUTCDay(),
		weekStartDay,
		dayOfYear: dayOfYear(year, month, day),
		quarter: Math.ceil(month / 3),
		isoWeek: weekOf(year, month, day, ISO_WEEKS),
		week: weekOf(year, month, day, localeWeeks(weekStartDay)),
		hour: date.getUTCHours(),
		minute: date.getUTCMinutes(),
		second: date.getUTCSeconds(),
		fraction: `${pad(date.getUTCMilliseconds(), 3)}000000`,
	};
}

// (those of other languages are read as well)
const SUFFIXES = ['st', 'nd', 'rd', 'th', '.', 'er', 'ème', 'te', 'º', 'ª', '-й', 'वां', '日', '일', 'z', 'день'];
const SUFFIX = `(?:${SUFFIXES.join('|').replace('.', '\\.')})`;
const OFFSET = '[+-](?:0\\d|1[0-3])(?::?[0-5]\\d)?|[+-]14(?::?00)?|Z';
const MERIDIEM = '[AaPp]\\.?[Mm]?\\.?';
const UP_TO_53 = '[1-9]|[1-4]\\d|5[0-3]';
const UP_TO_366 = '[1-9]|[1-9]\\d|[12]\\d\\d|3[0-5]\\d|36[0-6]';

// token -> the texts it takes, the field they are ('' for one that is compared with no other), and what it writes for an instant
const TOKENS = {
	YYYY: ['\\d{4}', 'year', ({ year }) => pad(year, 4)],
	YY: ['\\d\\d', 'shortYear', ({ year }) => pad(year % 100)],
	Q: ['[1-4]', 'quarter', ({ quarter }) => quarter],
	Qo: [`[1-4]${SUFFIX}?`, 'quarter', ({ quarter }) => ordinal(quarter)],
	M: ['[1-9]|1[0-2]', 'month', ({ month }) => month],
	MM: ['0[1-9]|1[0-2]', 'month', ({ month }) => pad(month)],
	Mo: [`(?:0?[1-9]|1[0-2])${SUFFIX}?`, 'month', ({ month }) => ordinal(month)],
	D: ['[1-9]|[12]\\d|3[01]', 'day', ({ day }) => day],
	DD: ['0[1-9]|[12]\\d|3[01]', 'day', ({ day }) => pad(day)],
	Do: [`(?:[1-9]|[12]\\d|3[01])${SUFFIX}`, 'day', ({ day }) => ordinal(day)],
	DDD: [UP_TO_366, 'dayOfYear', ({ dayOfYear }) => dayOfYear],
	DDDD: ['(?!000)[0-2]\\d\\d|3[0-5]\\d|36[0-6]', 'dayOfYear', ({ dayOfYear }) => pad(dayOfYear, 3)],
	DDDo: [`(?:${UP_TO_366})${SUFFIX}?`, 'dayOfYear', ({ dayOfYear }) => ordinal(dayOfYear)],
	d: ['[0-6]', 'weekdayNumber', ({ weekday }) => weekday],
	do: [`[0-6]${SUFFIX}?`, 'weekdayNumber', ({ weekday }) => ordinal(weekday)],
	E: ['[1-7]', 'isoWeekday', ({ weekday }) => weekday || 7],
	e: ['[0-6]', 'localeWeekday', ({ weekday, weekStartDay }) => (weekday - weekStartDay + 7) % 7],
	w: [UP_TO_53, 'week', ({ week }) => week.week],
	ww: ['0[1-9]|[1-4]\\d|5[0-3]', 'week', ({ week }) => pad(week.week)],
	wo: [`(?:${UP_TO_53})${SUFFIX}?`, 'week', ({ week }) => ordinal(week.week)],
	W: [UP_TO_53, 'isoWeek', ({ isoWeek }) => isoWeek.week],
	WW: ['0[1-9]|[1-4]\\d|5[0-3]', 'isoWeek', ({ isoWeek }) => pad(isoWeek.week)],
	Wo: [`(?:${UP_TO_53})${SUFFIX}?`, 'isoWeek', ({ isoWeek }) => ordinal(isoWeek.week)],
	gggg: ['\\d{4}', 'weekYear', ({ week }) => pad(week.year, 4)],
	gg: ['\\d\\d', 'shortWeekYear', ({ week }) => pad(week.year % 100)],
	GGGG: ['\\d{4}', 'isoWeekYear', ({ isoWeek }) => pad(isoWeek.year, 4)],
	GG: ['\\d\\d', 'shortIsoWeekYear', ({ isoWeek }) => pad(isoWeek.year % 100)],
	H: ['\\d|1\\d|2[0-4]', 'hour', ({ hour }) => hour],
	HH: ['[01]\\d|2[0-4]', 'hour', ({ hour }) => pad(hour)],
	h: ['[1-9]|1[0-2]', '', ({ hour }) => hour % 12 || 12],
	hh: ['0[1-9]|1[0-2]', '', ({ hour }) => pad(hour % 12 || 12)],
	k: ['[1-9]|1\\d|2[0-4]', '', ({ hour }) => hour || 24],
	kk: ['0[1-9]|1\\d|2[0-4]', '', ({ hour }) => pad(hour || 24)],
	m: ['\\d|[1-5]\\d', 'minute', ({ minute }) => minute],
	mm: ['[0-5]\\d', 'minute', ({ minute }) => pad(minute)],
	s: ['\\d|[1-5]\\d', 'second', ({ second }) => second],
	ss: ['[0-5]\\d', 'second', ({ second }) => pad(second)],
	A: [MERIDIEM, '', ({ hour }) => (hour < 12 ? 'AM' : 'PM')],
	a: [MERIDIEM, '', ({ hour }) => (hour < 12 ? 'am' : 'pm')],
	Z: [OFFSET, '', ({ zone }) => zone.Z],
	ZZ: [OFFSET, '', ({ zone }) => zone.ZZ],
	// (one word, and any text with a letter: neither of them begins with a digit)
	z: ['(?!\\d)[\\p{L}\\p{M}\\d:+-]+', '', ({ zone }) => zone.z],
	zz: ['(?!\\d)[\\p{L}\\p{M}\\d:+-]+', '', ({ zone }) => zone.zz],
	zzz: ['(?!\\d)[^\\p{L}]*\\p{L}.*', '', ({ zone }) => zone.zzz],
	X: ['[+-]?\\d{1,13}(?:\\.\\d{1,3})?', 'unixSeconds', ({ ms }) => Math.floor(ms / 1000)],
	x: ['[+-]?\\d{1,16}', 'unixMs', ({ ms }) => ms],
};
for (let digits = 1; digits <= 9; digits++) {
	TOKENS['S'.repeat(digits)] = [`\\d{${digits}}`, 'fraction', ({ fraction }) => fraction.slice(0, digits)];
}
// Date ends 100,000,000 days before and after 1970
const LARGEST = { unixSeconds: 8640000000000, unixMs: 8640000000000000 };

const NAME_TOKENS = {
	MMMM: ['monthName', { month: 'long' }],
	MMM: ['monthName', { month: 'short' }],
	dddd: ['weekdayName', { weekday: 'long' }],
	ddd: ['weekdayName', { weekday: 'short' }],
	// (the first two letters: only for languages in which these are the names of seven days)
	dd: ['weekdayName', { weekday: 'short' }],
};
const isName = (token) => token in NAME_TOKENS;

const nameTables = new Map();
/** The names of a token in a language, from Intl: of the twelve months, or of the days from Sunday. */
function namesOf(token, locale) {
	const key = `${token} ${locale}`;
	if (!nameTables.has(key)) {
		const formatter = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', calendar: 'gregory', ...NAME_TOKENS[token][1] });
		const dates = token[0] === 'M' ? [...Array(12)].map((_, i) => Date.UTC(2024, i, 15)) : [...Array(7)].map((_, i) => Date.UTC(2024, 0, 7 + i));
		const names = dates.map((date) => formatter.format(date)).map((name) => (token === 'dd' ? name.slice(0, 2) : name));
		nameTables.set(key, names);
	}
	return nameTables.get(key);
}

/** The text of a token for an instant. */
function write(token, fields, locale = 'en') {
	if (isName(token)) {
		return namesOf(token, locale)[token[0] === 'M' ? fields.month - 1 : fields.weekday];
	}
	return String(TOKENS[token][2](fields));
}

const readers = new Map();
/** What a text means for a token: a number, or undefined when it is none of its texts. */
function read(token, text, locale) {
	const key = isName(token) ? `${token} ${locale}` : token;
	if (!readers.has(key)) {
		const known = new Map();
		if (isName(token)) {
			for (const [i, name] of namesOf(token, locale).entries()) {
				known.set(name, token[0] === 'M' ? i + 1 : i);
			}
			readers.set(key, (name) => known.get(name));
		} else {
			const [source, field] = TOKENS[token];
			const pattern = new RegExp(`^(?:${source})$`, 'u');
			readers.set(key, (piece) => {
				if (!known.has(piece)) {
					const number = field.startsWith('unix') ? Number(piece) : Number.parseInt(piece, 10);
					known.set(piece, pattern.test(piece) && !(Math.abs(number) > LARGEST[field]) ? number : undefined);
				}
				return known.get(piece);
			});
		}
	}
	return readers.get(key)(text);
}

/** The year two digits stand for: 1969 to 2068, or the one next to a year that is known (up to 50 before it, 49 behind it). */
function nearYear(short, known) {
	if (known === undefined) {
		return short > 68 ? 1900 + short : 2000 + short;
	}
	let year = known - 50;
	while (year % 100 !== short) {
		year++;
	}
	return year;
}

/**
 * Whether values are those of a date and a time that exist.
 *
 * @param {Array<[string, number]>} values - token and number, in the order of the text
 * @param {number} weekStartDay
 */
function exists(values, weekStartDay) {
	const fields = {};
	// 24 is the end of a day: nothing but zeros behind it, and the last minutes, seconds and fractions are zeros wherever they are
	let isEndOfDay = false;
	for (const [token, value] of values) {
		const field = isName(token) ? NAME_TOKENS[token][0] : TOKENS[token][1];
		if (field === 'hour') {
			isEndOfDay = value === 24;
		} else if (isEndOfDay && value > 0 && ['minute', 'second', 'fraction'].includes(field)) {
			return false;
		}
		// (of the same field in two notations, the last one counts)
		if (field === 'monthName') {
			fields.month = value;
		} else {
			fields[field] = value;
		}
		if (/^(?:year|weekYear|isoWeekYear)$/.test(field)) {
			delete fields[`short${field[0].toUpperCase()}${field.slice(1)}`];
		}
	}
	if (isEndOfDay && (fields.minute > 0 || fields.second > 0 || fields.fraction > 0)) {
		return false;
	}

	const { month, day } = fields;
	const year = fields.shortYear === undefined ? fields.year : nearYear(fields.shortYear, fields.year);
	// (without a year, there is a 29 February)
	if (month !== undefined && day !== undefined && day > daysInMonth(year ?? 2000, month)) {
		return false;
	}
	if (fields.dayOfYear === 366 && year !== undefined && daysInYear(year) === 365) {
		return false;
	}

	const weekdays = [fields.weekdayNumber, fields.isoWeekday % 7, (fields.localeWeekday + weekStartDay) % 7, fields.weekdayName];
	if (year !== undefined && month !== undefined && day !== undefined) {
		weekdays.push(weekdayOf(year, month, day));
	}
	if (new Set(weekdays.filter((weekday) => weekday >= 0)).size > 1) {
		return false;
	}

	const weekYear = (fields.shortWeekYear === undefined ? fields.weekYear : nearYear(fields.shortWeekYear, fields.weekYear ?? year)) ?? year;
	if (weekYear !== undefined && fields.week > weeksInYear(weekYear, localeWeeks(weekStartDay))) {
		return false;
	}
	const isoYear = fields.shortIsoWeekYear === undefined ? fields.isoWeekYear : nearYear(fields.shortIsoWeekYear, fields.isoWeekYear ?? year);
	if (fields.isoWeek !== 53 || (isoYear ?? year) === undefined || weeksInYear(isoYear ?? year, ISO_WEEKS) === 53) {
		return true;
	}
	// The first three days of January can be in week 53 of the year before: when that has one, and the text says that it is or can be such a day
	const isJanuary = !(month > 1 || day > 3 || fields.dayOfYear > 3 || fields.quarter > 1);
	const says = (month ?? day ?? fields.dayOfYear ?? fields.quarter) !== undefined;
	return isoYear === undefined && isJanuary && says && weeksInYear(year - 1, ISO_WEEKS) === 53;
}

// What format() writes for the tokens that take nearly any text. (For zzz it can also be a name in the language of the text, which is not known here)
const SHORT_ZONE = /^(?:UTC|GMT(?:[+-]1?\d(?::\d\d)?)?|[ACEMP][SD]T|AK[SD]T|HA?[SD]T)$/;
const WRITTEN = { A: /^[AP]M$/, a: /^[ap]m$/, z: SHORT_ZONE, zz: SHORT_ZONE, zzz: /^GMT(?:[+-]\d\d:\d\d)?$/ };
const isWritten = (token, piece) => !(token in WRITTEN) || WRITTEN[token].test(piece);
const hasLetters = (token) => isName(token) || token in WRITTEN || token === 'Z' || token === 'ZZ';

/** The tokens of a template next to each other, with the text between them: [number of the first one, number of the second one, text] */
function neighboursIn(parts) {
	const tokens = parts.flatMap(({ token }, i) => (token === undefined ? [] : [i]));
	const textBetween = (from, to) =>
		parts
			.slice(from + 1, to)
			.map(({ text }) => text)
			.join('');
	return tokens.slice(1).map((second, i) => [tokens[i], second, textBetween(tokens[i], second)]);
}

/** Whether a token could take letters or digits of the next one: a name next to other letters, and whatever is behind a timezone. */
function isTight(parts) {
	const hasNames = parts.some(({ token }) => token !== undefined && isName(token));
	return neighboursIn(parts).some(([first, second, text]) => {
		const tokens = [parts[first].token, parts[second].token];
		const areNext = text === '' || /[\p{L}\p{M}\p{Nd}]/u.test(text);
		return areNext && ((hasNames && tokens.every(hasLetters)) || tokens[0][0] === 'z');
	});
}

/**
 * Whether no name that is a single word of letters has the letters of a timezone directly next to it that format() does not write. (A name of several
 * words, or with a digit, ends where it ends: "9月", "Thứ Năm")
 */
function areApart(parts, pieces) {
	return neighboursIn(parts).every(([first, second, text]) => {
		const pair = [first, second].map((i) => ({ token: parts[i].token, piece: pieces[i] }));
		const isWord = pair.some(({ token, piece }) => isName(token) && /^[\p{L}\p{M}.]+$/u.test(piece));
		const isOther = pair.some(({ token, piece }) => token[0] === 'z' && !isWritten(token, piece));
		const doLettersMeet = /[\p{L}\p{M}]$/u.test(pieces[first]) && /^[\p{L}\p{M}]/u.test(pieces[second]);
		return !(text === '' && isWord && isOther && doLettersMeet);
	});
}

/** Whether format() writes AM or PM at the end: with h or hh, but without A or a. */
const endsInHalf = (tokens) => (tokens.includes('h') || tokens.includes('hh')) && !tokens.includes('A') && !tokens.includes('a');

/**
 * Whether one of all ways to divide a text among the parts of a template is right. Where letters of two tokens are next to each other, only those
 * ways count that are nearest to what format() writes for A, a and the timezones: with the fewest characters it does not write.
 *
 * @param {Array<{token: string}|{text: string}>} parts - of the template: its tokens, and what is between them
 * @param {string} text
 * @param {{locale?: string, weekStartDay?: number}} [settings] - locale: that of the names in the text
 * @returns {boolean}
 */
function isRight(parts, text, { locale = 'en', weekStartDay = 0 } = {}) {
	const values = [];
	const pieces = [];
	const tight = isTight(parts);
	let least = Number.POSITIVE_INFINITY;
	let isNearestRight = false;
	const judge = () => {
		if (!tight) {
			return exists(values, weekStartDay);
		}
		const other = parts.reduce((sum, { token }, i) => sum + (token === undefined || isWritten(token, pieces[i]) ? 0 : pieces[i].length), 0);
		if (other <= least) {
			isNearestRight = (other === least && isNearestRight) || (areApart(parts, pieces) && exists(values, weekStartDay));
			least = other;
		}
		return false;
	};
	const divide = (part, rest) => {
		if (part === parts.length) {
			return rest === '' && judge();
		}
		const { token, text: literal } = parts[part];
		if (token === undefined) {
			return rest.startsWith(literal) && divide(part + 1, rest.slice(literal.length));
		}
		for (let length = 1; length <= rest.length; length++) {
			const value = read(token, rest.slice(0, length), locale);
			if (value !== undefined) {
				values.push([token, value]);
				pieces[part] = rest.slice(0, length);
				const isDivision = divide(part + 1, rest.slice(length));
				values.pop();
				if (isDivision) {
					return true;
				}
			}
		}
		return false;
	};
	const answer = (written) => divide(0, written) || isNearestRight;
	return answer(text) || (/ [AP]M$/.test(text) && endsInHalf(parts.map(({ token }) => token)) && answer(text.slice(0, -3)));
}

/** The template of parts: with everything that is no token in brackets, so that tokens next to one another stay two. */
const templateOf = (parts) => parts.map(({ token, text }) => token ?? `[${text}]`).join('');

/** What format() has to write for an instant. */
function textOf(parts, fields, locale = 'en') {
	const tokens = parts.map(({ token }) => token);
	return parts.map(({ token, text }) => text ?? write(token, fields, locale)).join('') + (endsInHalf(tokens) ? ` ${write('A', fields)}` : '');
}

/** A generator of numbers that are the same on every run. */
function randomNumbers(seed) {
	let state = seed;
	return (limit) => {
		state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
		return (state >>> 8) % limit;
	};
}

module.exports = {
	TOKENS: [...Object.keys(TOKENS), ...Object.keys(NAME_TOKENS)],
	NAME_TOKENS: Object.keys(NAME_TOKENS),
	ORDINAL_TOKENS: Object.keys(TOKENS).filter((token) => token.endsWith('o')),
	SUFFIXES,
	UTC,
	fieldsAt,
	namesOf,
	ordinal,
	write,
	endsInHalf,
	isRight,
	templateOf,
	textOf,
	randomNumbers,
};
