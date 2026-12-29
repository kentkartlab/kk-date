// The present time. Tests replace it in more than one way: Date.now() alone (jest.spyOn(Date, 'now')), the class Date (by one whose
// constructor has a fixed time, or by a function without now()), or both (fake timers).

const NativeDate = Date;

// In a class of a test, Date.now() can be that of the engine, which it has inherited
const hasOwnClock = () => typeof Date.now === 'function' && !/\[native code\]/.test(Function.prototype.toString.call(Date.now));

/**
 * @returns {Date}
 */
const presentDate = () => (Date === NativeDate || hasOwnClock() ? new Date(Date.now()) : new Date());

/**
 * @returns {number} in milliseconds
 */
const presentMs = () => (Date === NativeDate ? Date.now() : presentDate().getTime());

module.exports = { presentMs, presentDate };
