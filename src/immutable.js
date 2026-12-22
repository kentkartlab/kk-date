// kk_date.immutable: the same class, whose methods return a new instance instead of changing theirs.

/**
 * @param {typeof KkDate} KkDate
 * @returns {typeof KkDate}
 */
function createImmutable(KkDate) {
	class ImmutableKkDate extends KkDate {
		/**
		 * @returns {Date} a copy: changing it does not change the instance
		 */
		getDate() {
			return new Date(super.getDate().getTime());
		}
	}
	for (const name of ['add', 'set', 'startOf', 'endOf', 'tz', 'config']) {
		const change = KkDate.prototype[name];
		Object.defineProperty(ImmutableKkDate.prototype, name, {
			value(...args) {
				return change.apply(this.clone(), args);
			},
			writable: true,
			configurable: true,
		});
	}
	return ImmutableKkDate;
}

module.exports = { createImmutable };
