/**
 * Makes Intl behave like that of an engine without the data of most languages, e.g. the Node.js of Alpine Linux, which
 * only has English: supportedLocalesOf() does not list the others, and a formatter of one of them is made, without an
 * error, in the language of the system.
 *
 * @param {(tag: string) => string|undefined} find - the tag the engine takes for a requested one (in its canonical spelling),
 * undefined when it has none
 * @param {string} system - the language of the system
 * @returns {() => void} gives the engine its languages back
 */
function engineWithLanguages(find, system) {
	const originals = Object.getOwnPropertyDescriptors(Intl);
	for (const name of ['DateTimeFormat', 'RelativeTimeFormat']) {
		const Original = Intl[name];
		// (getCanonicalLocales() throws for a tag that is none, like the constructors)
		const create = ([tags, options]) => new Original(Intl.getCanonicalLocales(tags).map(find).find(Boolean) ?? system, options);
		// (one function, as in an engine: kk-date knows by it whether Intl is another one)
		const supportedLocalesOf = (tags) => Intl.getCanonicalLocales(tags).filter((tag) => find(tag) !== undefined);
		Intl[name] = new Proxy(Original, {
			construct: (_, args) => create(args),
			apply: (_, _self, args) => create(args),
			get: (target, key) => (key === 'supportedLocalesOf' ? supportedLocalesOf : target[key]),
		});
	}
	return () => Object.defineProperties(Intl, originals);
}

module.exports = { engineWithLanguages };
