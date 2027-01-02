// Compiled by types.test.js with the settings of different projects: an ES module takes everything from the package by name.
import kk_date, { type DateInput, duration, immutable } from '../../index.js';

const tomorrow = (date: DateInput): immutable => new immutable(date).add(1, 'days');
export const text: string = tomorrow('2024-08-23').format('DD.MM.YYYY');
export const hours: number = duration(2, 'days').asHours();
export const now: kk_date = new kk_date();
