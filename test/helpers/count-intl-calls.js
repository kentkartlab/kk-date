/**
 * Counts the Intl.DateTimeFormat calls that format a date (format and formatToParts): the way to
 * prove that a cache or a calculation replaces them, without measuring time.
 *
 * @returns {{count: () => number, reset: () => void, restore: () => void}}
 */
function countIntlCalls() {
	const formatToParts = jest.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts');
	// `format` is an accessor that returns a bound function: one read per call
	const format = jest.spyOn(Intl.DateTimeFormat.prototype, 'format', 'get');
	return {
		count: () => formatToParts.mock.calls.length + format.mock.calls.length,
		reset: () => {
			formatToParts.mockClear();
			format.mockClear();
		},
		restore: () => {
			formatToParts.mockRestore();
			format.mockRestore();
		},
	};
}

module.exports = { countIntlCalls };
