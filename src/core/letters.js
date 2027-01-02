// Regular expressions with the letters (\p{L}), marks (\p{M}) and digits (\p{Nd}) of all languages.

/**
 * One that is made when it is first used. Written as /…/, V8 makes the list of all letters two times for each of them while kk-date is loaded, also
 * for one in a function that is never called. That was a third of the time to load kk-date, and dates in digits need none of them.
 * (test/loading.test.js)
 */
class LatePattern {
	constructor(source, flags) {
		this.source = source;
		this.flags = flags; // (matchAll() looks for the g)
		this.regex = null;
	}

	made() {
		if (this.regex === null) {
			this.regex = new RegExp(this.source, this.flags);
		}
		return this.regex;
	}

	test(text) {
		return this.made().test(text);
	}

	exec(text) {
		return this.made().exec(text);
	}

	// What text.match(), text.matchAll() and text.replace() call. (Not search() and split(), which nobody uses)
	[Symbol.match](text) {
		return this.made()[Symbol.match](text);
	}

	[Symbol.matchAll](text) {
		return this.made()[Symbol.matchAll](text);
	}

	[Symbol.replace](text, value) {
		return this.made()[Symbol.replace](text, value);
	}
}

/**
 * @param {string} source - as it would stand in /…/: late(String.raw`^\p{L}+$`, 'u')
 * @param {string} flags
 * @returns {LatePattern} for test() and exec(), and for match(), matchAll() and replace() of a text
 */
const late = (source, flags) => new LatePattern(source, flags);

const LETTER_REGEX = late(String.raw`\p{L}`, 'u');
const WORD_REGEX = late(String.raw`[\p{L}\p{M}]+`, 'gu');
const DIGIT_REGEX = late(String.raw`\p{Nd}`, 'u');

module.exports = { late, LETTER_REGEX, WORD_REGEX, DIGIT_REGEX };
