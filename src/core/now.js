// The present time. Tests replace it in more than one way: Date.now() alone (jest.spyOn(Date, 'now')), the class Date (by one whose
// constructor has a fixed time, or by a function without now()), or both (fake timers).

const isOfEngine = (value) => /\[native code\]/.test(Function.prototype.toString.call(value));
// Null when a test has replaced it before kk-date was loaded. (The text of a Proxy is that of the engine, too)
const NativeDate = isOfEngine(Date) && Date.prototype.constructor === Date ? Date : null;

// In a class of a test, Date.now() can be that of the engine, which it has inherited
const hasOwnClock = () => typeof Date.now === 'function' && !isOfEngine(Date.now);

/**
 * @returns {Date}
 */
const presentDate = () => (Date === NativeDate || hasOwnClock() ? new Date(Date.now()) : new Date());

/**
 * @returns {number} in milliseconds
 */
const presentMs = () => (Date === NativeDate ? Date.now() : presentDate().getTime());

module.exports = { presentMs, presentDate };
