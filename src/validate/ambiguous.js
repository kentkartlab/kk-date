// Matching of templates whose tokens can share the same text in very many ways ("MMMMddddMMMM", "HmHmHmHm…").

const { tokensOf } = require('../format/compile');

const NAME_TOKEN_REGEX = /^(?:MMMM?|dddd?|dd)$/;
// What the names of timezones have besides letters: "heure d’été d’Europe centrale", "Midden-Europese zomertijd", "GMT−03:00"
const ZONE_NAME_SIGNS = '\\p{M}\\p{Nd}\\p{Cf}\\p{P} +~\\u2212\\u00b4\\u06fd';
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
			[/^[Xx]$/, /[+\-.\d]/, 4],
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

/**
 * Whether a regular expression could need very long for a text that does not match the template. Two tokens share a
 * text when the first one can consist of everything between them: "MMMMdddd", but not "MMMM dddd".
 *
 * @param {string} template
 * @returns {boolean}
 */
function isAmbiguous(template) {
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
	return ways > MAX_WAYS || names > MAX_NAMES;
}

/**
 * The same as new RegExp(`^${parts.join('')}$`, 'u').exec(text), as an array. That one tries the ends of the first part one
 * after the other, for each of them those of the second part, and so on. Here it is first found out, from the last part to the
 * first, from where the rest of the text can match at all: no part is tried twice at the same place.
 *
 * @param {string[]} parts - patterns
 * @param {string} text
 * @returns {Array<string|undefined>|null}
 */
function matchParts(parts, text) {
	// where the characters start (one can be two units long)
	const places = [];
	for (let at = 0; at < text.length; at += text.codePointAt(at) > 0xffff ? 2 : 1) {
		places.push(at);
	}
	places.push(text.length);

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
		const matches = (from, to) => {
			const at = from * count + to;
			known[at] = known[at] || (pattern.test(text.slice(places[from], places[to])) ? 1 : 2);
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
		const rests = starts[i + 1].filter((to) => places[to] >= from).map((to) => `[^]{${count - 1 - to}}`);
		const [whole, ...groups] = new RegExp(`^${parts[i]}(?=(?:${rests.join('|')})$)`, 'u').exec(text.slice(from));
		match.push(...groups);
		from += whole.length;
	}
	return match;
}

module.exports = { isAmbiguous, matchParts, ZONE_NAME_SIGNS };
