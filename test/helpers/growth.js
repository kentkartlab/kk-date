/**
 * How the time of something grows with the length of its text: one whole text is compared with four of a quarter of its length, which have
 * as many characters together. 1: the time grows with the length; 4: with its square. More than 2 is too much.
 *
 * Both are measured directly after one another, for about the same time: a computer that is busy or slow for a second makes both of them
 * slower. (The best time of the whole texts and the best of the quarters can come from different moments: on a computer that was slow for a
 * moment, 9 times the time for 4 times the length was measured where it takes 4 times the time.) The middle one of all comparisons counts:
 * neither a single bad one nor a single good one decides.
 *
 * @param {(length: number) => number} timeOf - measures a text of this length; the texts of two lengths have to differ, as the last answers
 *   are kept
 * @param {number} length
 * @param {{ step: number, comparisons?: number, isEnough?: (ms: number) => boolean }} options - step: how much the lengths differ, at least;
 *   isEnough: a whole text that takes that long is not measured again
 * @returns {{ growth: number, whole: number }} the growth, and the best time of a whole text
 */
function growthOf(timeOf, length, { step, comparisons = 15, isEnough = () => false }) {
	const growths = [];
	let whole = Number.POSITIVE_INFINITY;
	for (let i = 0; i < comparisons; i++) {
		// (all lengths differ: 0, 16, 32 ... steps less for the whole, 0, 1, 2 ... for the quarters, which is as much for four of them)
		const measureWhole = () => timeOf(length - 16 * step * i);
		const measureQuarters = () => [0, 1, 2, 3].reduce((sum, j) => sum + timeOf(length / 4 - step * (4 * i + j)), 0);
		// (in turn: what comes first can pay for the other, as with the garbage collector)
		let quarters;
		let ms;
		if (i % 2 === 0) {
			ms = measureWhole();
			quarters = measureQuarters();
		} else {
			quarters = measureQuarters();
			ms = measureWhole();
		}
		whole = Math.min(whole, ms);
		growths.push(ms / quarters);
		// (five that are all fine, or a text that takes that long, need no more)
		if (isEnough(ms) || (i === 4 && growths.every((growth) => growth <= 2))) {
			break;
		}
	}
	growths.sort((a, b) => a - b);
	return { growth: growths[Math.floor(growths.length / 2)], whole };
}

module.exports = { growthOf };
