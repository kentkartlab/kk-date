// Formatted texts of recently formatted dates.

const { DecimalList } = require('../core/numbers');

// Formatting a date is cheap enough that a Map costs more than it saves when the dates do not repeat:
// it grows, rehashes and leaves garbage. This is a table of a fixed size instead. Every key has one
// slot, a new entry replaces the old one there, and a lookup or a store is a few array accesses.
const SLOT_BITS = 13;
const SLOTS = 1 << SLOT_BITS;

const instants = new DecimalList(SLOTS).fill(Number.NaN);
const settings = new DecimalList(SLOTS).fill(0);
const texts = new Array(SLOTS).fill('');

/**
 * The slot of a key. Multiplying by 2^32 / the golden ratio spreads regular instants (every minute,
 * every day) evenly over the table.
 *
 * @param {number} instant - ms
 * @param {number} setting - integer that stands for the template and everything else the text depends on
 * @returns {number}
 */
function slotOf(instant, setting) {
	return Math.imul((instant | 0) ^ Math.imul(setting | 0, 0x5bd1e995), 0x9e3779b1) >>> (32 - SLOT_BITS);
}

/**
 * @param {number} slot - slotOf(instant, setting)
 * @param {number} instant
 * @param {number} setting
 * @returns {string|undefined}
 */
function getText(slot, instant, setting) {
	return instants[slot] === instant && settings[slot] === setting ? texts[slot] : undefined;
}

/**
 * @param {number} slot - slotOf(instant, setting)
 * @param {number} instant
 * @param {number} setting
 * @param {string} text
 */
function storeText(slot, instant, setting, text) {
	instants[slot] = instant;
	settings[slot] = setting;
	texts[slot] = text;
}

function clearTexts() {
	instants.fill(Number.NaN);
	texts.fill('');
}

module.exports = { SLOTS, slotOf, getText, storeText, clearTexts };
