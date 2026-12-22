/**
 * The implementations of Temporal to test with: the polyfill everywhere, and the engine's own where it
 * has one (Node.js 26).
 *
 * @type {Array<[string, typeof import('@js-temporal/polyfill').Temporal]>}
 */
const implementations = [['polyfill', require('@js-temporal/polyfill').Temporal]];
if (globalThis.Temporal !== undefined) {
	implementations.push(['engine', globalThis.Temporal]);
}

module.exports = { implementations };
