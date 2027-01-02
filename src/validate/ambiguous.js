// Texts that can be divided among the tokens of a template in several ways ("Hm": 1:11 or 11:1), also in very many ("MMMMddddMMMM", "HmHmHmHm…").

const { LETTER_REGEX } = require('../core/letters');
const { tokensOf } = require('../format/compile');

const NAME_TOKEN_REGEX = /^(?:MMMM?|dddd?|dd)$/;
// What the names of timezones have besides letters: "heure d’été d’Europe centrale", "Midden-Europese zomertijd", "GMT−03:00"
const ZONE_NAME_SIGNS = '\\p{M}\\p{Nd}\\p{Cf}\\p{P} +~\\u2212\\u00b4\\u06fd';
// (as short as it can be: what is behind it may be the name of a month or a weekday, with more than one word)
const ZONE_NAME_SRC = `([${ZONE_NAME_SIGNS}]*\\p{L}[\\p{L}${ZONE_NAME_SIGNS}]*?)`;
let keptVariableTokens = null;

// The tokens of variable length, what they consist of, and in how many ways one can end in a text (as a power of two). Not made
// before a template needs them: a set of all letters takes as long as loading a file.
function variableTokens() {
	if (keptVariableTokens === null) {
		const anyOf = (characters) => new RegExp(`[\\p{L}\\p{M}${characters}]`, 'u');
		keptVariableTokens = [
			[NAME_TOKEN_REGEX, anyOf('.'), 8],
			[/^zzz$/, anyOf(ZONE_NAME_SIGNS), 8],
			[/^zz?$/, anyOf('+\\-:\\d'), 8],
			[/^[Xx]$/, /[+\-.\d]/, 5],
			[/o$/, anyOf('\\d.ºª\\-'), 3],
			[/^ZZ?$/, /[+\-:\dZ]/, 2],
			[/^[Aa]$/, /[APMapm.]/, 2],
			[/^(?:DDD|[MDHhkmswW])$/, /\d/, 2],
		];
	}
	return keptVariableTokens;
}

// A regular expression tries every way when a text does not match: up to about a hundred thousand
const MAX_WAYS = 15;
const MAX_NAMES = 12;
// Two dates with everything there is have 40 tokens. Each of them costs a pattern of its own (0.2 ms)
const MAX_TOKENS = 128;

/**
 * Two tokens share a text when the first one can consist of everything between them: "MMMMdddd", but not "MMMM dddd".
 *
 * @param {string} template
 * @returns {{canShare: boolean, isAmbiguous: boolean}} canShare: whether two tokens do; isAmbiguous: whether a regular expression could
 * need very long for a text that does not match the template
 */
function sharingOf(template) {
	let ways = 0;
	let names = 0;
	// the last token of variable length, until something comes that it cannot contain
	let open = null;
	const pass = (text) => {
		if (open !== null && [...text].some((character) => !open[1].test(character))) {
			open = null;
		}
	};
	let end = 0;
	for (const match of tokensOf(template)) {
		const token = match[0];
		pass(template.slice(end, match.index));
		end = match.index + token.length;
		if (match[1] !== undefined) {
			pass(token.slice(1, -1));
			continue;
		}
		const variable = variableTokens().find(([name]) => name.test(token));
		if (variable === undefined) {
			pass('0'); // (all others are numbers)
			continue;
		}
		ways += open === null ? 0 : open[2];
		names += NAME_TOKEN_REGEX.test(token) ? 1 : 0;
		open = variable;
	}
	return { canShare: ways > 0, isAmbiguous: ways > MAX_WAYS || names > MAX_NAMES };
}

/**
 * @param {number[]} lengths - from the longest to the shortest
 * @returns {string} a pattern for a text of one of these lengths: "[^]{3,5}|[^]{8,8}" for 8, 5, 4 and 3
 */
function anyOfLengths(lengths) {
	const ranges = [];
	for (const length of lengths) {
		const last = ranges[ranges.length - 1];
		if (last !== undefined && last.from === length + 1) {
			last.from = length;
		} else {
			ranges.push({ from: length, to: length });
		}
	}
	return ranges.map(({ from, to }) => `[^]{${from},${to}}`).join('|');
}

/**
 * The same as new RegExp(`^${parts.join('')}$`, 'u').exec(text), as an array. That one tries the ends of the first part one
 * after the other, for each of them those of the second part, and so on. Here it is first found out, from the last part to the
 * first, from where the rest of the text can match at all: no part is tried twice at the same place.
 *
 * @param {string[]} parts - patterns: of each token with the text in front of it, and of the text at the end
 * @param {string} text
 * @returns {Array<string|undefined>|null} null also for more tokens than any date has
 */
function matchParts(parts, text) {
	if (parts.length > MAX_TOKENS + 1) {
		return null;
	}
	// where the characters start (one can be two units long), and how many letters are in front of each
	const places = [0];
	const letters = [0];
	for (const character of text) {
		places.push(places[places.length - 1] + character.length);
		letters.push(letters[letters.length - 1] + (LETTER_REGEX.test(character) ? 1 : 0));
	}

	const count = places.length;
	// For each pattern, whether it matches from one place to another one: 1 for yes, 2 for no, 0 when it was not asked. (The same one comes back
	// for every token of its kind)
	const answers = new Map();
	// starts[i]: the numbers of the places from which the parts from i on match the rest of the text
	const starts = [];
	starts[parts.length] = [count - 1];
	for (let i = parts.length - 1; i >= 0; i--) {
		if (!answers.has(parts[i])) {
			answers.set(parts[i], { pattern: new RegExp(`^(?:${parts[i]})$`, 'u'), known: new Uint8Array(count * count) });
		}
		const { pattern, known } = answers.get(parts[i]);
		// (the pattern would go through each piece of a text without a letter to find none)
		const canMatch = parts[i] === ZONE_NAME_SRC ? (from, to) => letters[to] > letters[from] : () => true;
		const matches = (from, to) => {
			const at = from * count + to;
			known[at] = known[at] || (canMatch(from, to) && pattern.test(text.slice(places[from], places[to])) ? 1 : 2);
			return known[at] === 1;
		};
		const ends = starts[i + 1];
		starts[i] = [];
		for (let from = 0; from < count; from++) {
			if (ends.some((to) => to >= from && matches(from, to))) {
				starts[i].push(from);
			}
		}
		if (starts[i].length === 0) {
			return null;
		}
	}
	if (starts[0][0] !== 0) {
		return null;
	}
	const match = [text];
	let from = 0;
	for (let i = 0; i < parts.length; i++) {
		// Of all these ends, the pattern itself says which one it prefers
		const rests = anyOfLengths(starts[i + 1].filter((to) => places[to] >= from).map((to) => count - 1 - to));
		const [whole, ...groups] = new RegExp(`^${parts[i]}(?=(?:${rests})$)`, 'u').exec(text.slice(from));
		match.push(...groups);
		from += whole.length;
	}
	return match;
}

// How many fields may be looked at for one text: that takes about 0.1 s for numbers, and up to 1.5 s for a template made to be slow. (A text of 128
// digits has more divisions for "HmHmHm…" than a computer can count. What format() writes for all 20 fields without anything between them needs
// less: 2,000,000 were the most for 500,000 such texts.)
const MAX_WORK = 3000000;

/**
 * Whether one of all divisions of a text among the parts of a template is right. (matchParts() and a regular expression only give the first one.)
 *
 * @param {RegExp[]} patterns - of the parts, see matchParts(): each for a text that is nothing but this part, with one group for its token
 * @param {string} text
 * @param {number} fields - how many of them isRight() looks at
 * @param {(part: number, group: string, end: number) => boolean} isPossible - whether a token can have a text at all, whatever the others have.
 * end: the place behind it
 * @param {(match: Array<string|undefined>) => boolean} isRight - is given each division as matchParts() returns it (always the same array)
 * @param {() => boolean} [giveUp] - is asked for the answer when there are too many divisions to look at all of them
 * @returns {boolean}
 */
function hasDivision(patterns, text, fields, isPossible, isRight, giveUp = () => false) {
	let work = MAX_WORK;
	// by part and place: what the part can take from there on, when the rest of the text matches behind it
	const known = patterns.map(() => []);
	const piecesOf = (part, from) => {
		if (known[part][from] === undefined) {
			const pieces = [];
			const isLast = part === patterns.length - 1;
			for (let to = isLast ? text.length : from; to <= text.length && work > 0; to++) {
				work -= 5 + (to - from) / 8; // (what comparing them takes)
				const match = patterns[part].exec(text.slice(from, to));
				if (match !== null && (isLast || (isPossible(part, match[1], to) && piecesOf(part + 1, to).length > 0))) {
					pieces.push({ to, group: match[1] });
				}
			}
			known[part][from] = pieces;
		}
		return known[part][from];
	};
	const match = [text];
	const walk = (part, from) => {
		if (part === patterns.length) {
			work -= fields;
			return isRight(match);
		}
		return piecesOf(part, from).some(({ to, group }) => {
			match[part + 1] = group;
			return work > 0 && walk(part + 1, to);
		});
	};
	return walk(0, 0) || (work <= 0 && giveUp());
}

module.exports = { sharingOf, matchParts, hasDivision, ZONE_NAME_SRC };
