const { beforeEach, afterEach } = require('@jest/globals');

// Noon UTC on Wednesday, 17 January 2024. No timezone changes its clocks in the weeks around it, so in every one of them
// today has all of its hours: a midnight, and each time once.
const ORDINARY_DAY = Date.UTC(2024, 0, 17, 12);

/**
 * Lets the tests of a file, or of the describe block it is called in, run on an ordinary day. A time alone is a time of
 * today. Where the clocks change today, '00:03' may not exist, and a year or a day can be over in the middle of a test.
 */
function pinToOrdinaryDay() {
	beforeEach(() => {
		jest.useFakeTimers({ now: ORDINARY_DAY });
	});
	afterEach(() => {
		jest.useRealTimers();
	});
}

module.exports = { ORDINARY_DAY, pinToOrdinaryDay };
