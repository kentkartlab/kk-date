const moment = require('moment-timezone');
const kk_date = require('../../index');
const { DAY, Model, tokensAt } = require('./calendar-model');
const { comparisons } = require('./compare-with-model');
const { periodsOfMoment } = require('./periods-of-moment');
const { implementations } = require('./temporal');

// For versions-of-the-timezone-data.test.js, in a file of its own because it runs in a process of its own: a test of Jest takes four times as long for
// two million questions.

const [FIRST_YEAR, LAST_YEAR] = [1900, 2037]; // (moment-timezone has no later ones)
const HOUR = 3600000;
const TEMPLATE = 'YYYY-MM-DD HH:mm:ss Z';
const DISAMBIGUATIONS = ['compatible', 'earlier', 'later'];

const iso = (ms) => new Date(ms).toISOString().replace('.000Z', 'Z');

const shownAt = (ms, offset) => {
	const { YYYY, MM, DD, HH, mm, ss, Z } = tokensAt(ms, offset, 0);
	return `${YYYY}-${MM}-${DD} ${HH}:${mm}:${ss} ${Z}`;
};

/** When the offset changes, and the ones before and behind it */
const changesOf = ({ periods }) => periods.slice(1).map(({ from, offset }, i) => ({ at: from, before: periods[i].offset, after: offset }));

/** The wall clocks next to a change: before, inside and behind the time that is skipped or repeated */
function wallsNextTo({ at, before, after }) {
	const [start, end] = [at + Math.min(before, after), at + Math.max(before, after)];
	return [start - 1000, start, start + Math.floor((end - start) / 2000) * 1000, end - 1000, end];
}

/** The instant a wall clock stands for with a value of `disambiguation` */
function readingOf(model, wall, disambiguation) {
	if (disambiguation === 'compatible') {
		return model.instantOf(wall);
	}
	const instants = model.instantsOf(wall);
	const readings = instants.length === 0 ? model.readingsInGap(wall) : instants;
	return disambiguation === 'earlier' ? readings[0] : readings[readings.length - 1];
}

/** What is asked about a change: [what, the answer of kk-date, a function (model) => the expected one] */
function questionsAbout(timezone, change) {
	const questions = [];
	for (const wall of wallsNextTo(change)) {
		const text = iso(wall).slice(0, 19).replace('T', ' ');
		for (const disambiguation of DISAMBIGUATIONS) {
			const answer = new kk_date(text, { timezone, disambiguation }).getTime();
			questions.push([`"${text}" ${disambiguation}`, answer, (model) => readingOf(model, wall, disambiguation)]);
		}
	}
	for (const ms of [change.at - 1000, change.at]) {
		const at = (instant) => new kk_date(new Date(instant)).tz(timezone);
		const [dayBefore, dayAfter] = [ms - DAY, ms + DAY];
		questions.push(
			[`${iso(ms)}`, at(ms).format(TEMPLATE), (model) => shownAt(ms, model.offsetAt(ms))],
			[`${iso(ms)} + 1 hour`, at(ms).add(1, 'hours').format(TEMPLATE), (model) => shownAt(ms + HOUR, model.offsetAt(ms + HOUR))],
			[`${iso(dayBefore)} + 1 day`, at(dayBefore).add(1, 'days').getTime(), (model) => model.add(dayBefore, 1, 'days')],
			[`${iso(dayAfter)} - 1 day`, at(dayAfter).add(-1, 'days').getTime(), (model) => model.add(dayAfter, -1, 'days')],
			[`start of the day of ${iso(ms)}`, at(ms).startOf('days').getTime(), (model) => model.startOf(ms, 'days', 0)],
			[`end of the day of ${iso(ms)}`, at(ms).endOf('days').getTime(), (model) => model.endOf(ms, 'days', 0)],
		);
	}
	return questions;
}

/** The offsets on the days around an instant, as a text: two models with the same ones have the same answers there */
const offsetsNear = (model, ms) =>
	model.periods
		.slice(model.periodAt(ms - 4 * DAY), model.periodAt(ms + 4 * DAY) + 1)
		.map(({ from, offset }, i) => `${i === 0 ? '' : from} ${offset}`)
		.join();

/** The offset of kk-date and of the engine: on both sides of every change, and in the middle of every month */
function compareOffsets(models) {
	const checks = comparisons();
	for (const [timezone, model] of models) {
		const instants = model.changes.flatMap((at) => [at - 1, at]);
		for (let month = 0; month < (LAST_YEAR - FIRST_YEAR + 1) * 12; month++) {
			instants.push(Date.UTC(FIRST_YEAR, month, 15, 12));
		}
		for (const ms of instants) {
			checks.same(() => `${timezone} ${iso(ms)}`, kk_date.getTimezoneOffset(timezone, new Date(ms)) / HOUR, model.offsetAt(ms) / HOUR);
		}
	}
	return checks;
}

/**
 * What kk-date answers next to every change the engine or moment-timezone has, and what follows from the offsets of the one and the other.
 *
 * @returns {object} engine, moment: the comparisons; those with the data of moment-timezone where its offsets are the same on the days around the
 *   change. otherAnswers: for each timezone how many answers are others because its offsets are
 */
function compareCalculations(models) {
	const result = { engine: comparisons(), moment: comparisons(), otherChanges: {}, otherAnswers: {} };
	for (const [timezone, model] of models) {
		const other = new Model(timezone, FIRST_YEAR, LAST_YEAR, periodsOfMoment);
		const changes = new Map([...changesOf(other), ...changesOf(model)].map((change) => [change.at, change]));
		for (const change of changes.values()) {
			const isSame = offsetsNear(model, change.at) === offsetsNear(other, change.at);
			result.otherChanges[timezone] = (result.otherChanges[timezone] ?? 0) + (isSame ? 0 : 1);
			for (const [what, answer, expected] of questionsAbout(timezone, change)) {
				result.engine.same(() => `${timezone} ${what}`, answer, expected(model));
				if (isSame) {
					result.moment.same(() => `${timezone} ${what}`, answer, expected(other));
				} else if (answer !== expected(other)) {
					result.otherAnswers[timezone] = (result.otherAnswers[timezone] ?? 0) + 1;
				}
			}
			// (the library itself: its numbers for offsets with seconds are rounded)
			for (const ms of [change.at - 1000, change.at]) {
				const date = moment.tz(ms, timezone);
				if (date.utcOffset() * 60000 === model.offsetAt(ms)) {
					result.moment.same(() => `${timezone} ${iso(ms)}`, new kk_date(new Date(ms)).tz(timezone).format(TEMPLATE), date.format(TEMPLATE));
				}
			}
		}
	}
	result.otherChanges = Object.fromEntries(Object.entries(result.otherChanges).filter(([, count]) => count > 0));
	return result;
}

/** kk-date and an implementation of Temporal, which has the data of the same engine: the offsets, and what a text means */
function compareWithTemporal(Temporal, models, every) {
	const checks = comparisons();
	let count = 0;
	for (const [timezone, model] of models) {
		for (const change of changesOf(model)) {
			// (the polyfill takes 50 times as long as kk-date)
			if (count++ % every !== 0) {
				continue;
			}
			for (const ms of [change.at - 1, change.at]) {
				const { offsetNanoseconds } = Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(timezone);
				checks.same(() => `${timezone} ${iso(ms)}`, kk_date.getTimezoneOffset(timezone, new Date(ms)) / HOUR, offsetNanoseconds / 1e6 / HOUR);
			}
			const text = iso(wallsNextTo(change)[2]).slice(0, 19);
			for (const disambiguation of DISAMBIGUATIONS) {
				const expected = Temporal.PlainDateTime.from(text).toZonedDateTime(timezone, { disambiguation }).epochMilliseconds;
				checks.same(() => `${timezone} ${text} ${disambiguation}`, new kk_date(text, { timezone, disambiguation }).getTime(), expected);
			}
		}
	}
	return checks;
}

/** The changes an engine has in its own list. The model looks for them every six days */
function compareListsOfChanges(Temporal, models) {
	const checks = comparisons();
	const end = Date.UTC(LAST_YEAR + 1, 0, 1);
	for (const [timezone, model] of models) {
		const list = [];
		let date = Temporal.Instant.fromEpochMilliseconds(Date.UTC(FIRST_YEAR, 0, 1)).toZonedDateTimeISO(timezone);
		for (date = date.getTimeZoneTransition('next'); date !== null && date.epochMilliseconds < end; date = date.getTimeZoneTransition('next')) {
			list.push(iso(date.epochMilliseconds));
		}
		checks.same(timezone, model.changes.map(iso).join(), list.join());
	}
	return checks;
}

/** All of it: what was compared, and the first differences */
function compareTimezoneData() {
	const models = new Map(Intl.supportedValuesOf('timeZone').map((timezone) => [timezone, new Model(timezone, FIRST_YEAR, LAST_YEAR)]));
	const [[, polyfill], own] = implementations;
	return {
		timezones: models.size,
		changes: [...models.values()].reduce((sum, { changes }) => sum + changes.length, 0),
		offsets: compareOffsets(models),
		...compareCalculations(models),
		polyfill: compareWithTemporal(polyfill, models, 17),
		...(own === undefined ? {} : { temporal: compareWithTemporal(own[1], models, 1), lists: compareListsOfChanges(own[1], models) }),
	};
}

module.exports = { compareTimezoneData };
