const { test, expect, beforeEach, afterAll } = require('@jest/globals');
const kk_date = require('../index');
const { iso6391_languages, other_languages } = require('../constants');

// dd prints the shortest name of a weekday. Intl does not have it: where the first letters of its other names are not the usual ones, or two days
// would have the same, the names of CLDR are in a table (src/locale/min-weekdays.js). A row that is missing or a day off is nothing any other
// name would show.

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
beforeEach(() => kk_date.config({ timezone: 'UTC', locale: 'en' }));
afterAll(() => kk_date.config({ timezone: SYSTEM_TIMEZONE, locale: 'en' }));

const DAYS = [0, 1, 2, 3, 4, 5, 6];
/** 18 August 2024 was a Sunday */
const dateOf = (weekday) => `2024-08-${18 + (weekday % 7)}`;
const printed = (locale) => {
	kk_date.config({ locale });
	return DAYS.map((day) => new kk_date(dateOf(day)).format('dd'));
};
const isSupported = (locale) => Intl.DateTimeFormat.supportedLocalesOf(locale).length > 0;

test('in the more common languages it is that of CLDR', () => {
	// dates/calendars/gregorian/days/stand-alone/short, from Sunday on
	const NAMES = {
		en: 'Su Mo Tu We Th Fr Sa',
		de: 'So Mo Di Mi Do Fr Sa',
		ar: 'أحد إثنين ثلاثاء أربعاء خميس جمعة سبت',
		ckb: '١ش ٢ش ٣ش ٤ش ٥ش ھ ش',
		ha: 'Lh Li Ta Lr Al Ju As',
		he: 'א׳ ב׳ ג׳ ד׳ ה׳ ו׳ ש׳',
		hi: 'र सो मं बु गु शु श',
		hy: 'կր եկ եք չք հգ ու շբ',
		lv: 'Sv Pr Ot Tr Ce Pk Se',
		pt: 'dom. seg. ter. qua. qui. sex. sáb.',
		sn: 'Sv Mu Cp Ct Cn Cs Mg',
		th: 'อา. จ. อ. พ. พฤ. ศ. ส.',
		tr: 'Pa Pt Sa Ça Pe Cu Ct',
		vi: 'CN T2 T3 T4 T5 T6 T7',
		yue: '日 一 二 三 四 五 六',
		bn: 'রঃ সোঃ মঃ বুঃ বৃঃ শুঃ শনি',
		fa: '۱ش ۲ش ۳ش ۴ش ۵ش ج ش',
		gd: 'Dò Lu Mà Ci Da hA Sa',
		gu: 'ર સો મં બુ ગુ શુ શ',
		km: 'អា ច អ ពុ ព្រ សុ ស',
		ku: 'yş dş sş çş pş în şm',
		ky: 'жш. дш. шш. шр. бш. жм. иш.',
		lo: 'ອາ. ຈ. ອ. ພ. ພຫ. ສຸ. ສ.',
		ml: 'ഞാ തി ചൊ ബു വ്യാ വെ ശ',
		mr: 'र सो मं बु गु शु श',
		my: 'နွေ လာ ဂါ ဟူး တေး ကြာ နေ',
		pa: 'ਐਤ ਸੋਮ ਮੰਗ ਬੁੱਧ ਵੀਰ ਸ਼ੁੱਕ ਸ਼ਨੀ',
		si: 'ඉරි සඳු අඟ බදා බ්‍රහ සිකු සෙන',
		ta: 'ஞா தி செ பு வி வெ ச',
		te: 'ఆది సోమ మం బుధ గురు శుక్ర శని',
		tk: 'ýb db sb çb pb an şb',
		xh: 'Caw Mvu Lwesb Tha Sin Hla Mgq',
	};
	const languages = Object.keys(NAMES).filter(isSupported);
	expect(languages.map((language) => [language, printed(language).join(' ')])).toEqual(languages.map((language) => [language, NAMES[language]]));
	expect(languages.length).toBeGreaterThan(25);
});

test('in every language the seven are different, each belongs to its day, and isValid() knows which one', () => {
	const WIDTHS = ['long', 'short', 'narrow'];
	// (without accents and vowel signs: Arabic writes Monday with a hamza and without it)
	const plain = (name) => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
	const first = (name) => plain(name).replace(/[^\p{L}\p{N}]/gu, '')[0];
	// (Saturday is the first day for Persian and Kurdish, which count from it: "۱ش" is one day after Saturday. Kaingang counts from Sunday)
	const numberIn = (name) => {
		const digit = /\p{Nd}/u.exec(name)?.[0];
		return digit === undefined ? null : digit.codePointAt(0) % 16;
	};
	const wrong = [];
	let count = 0;
	for (const locale of [...Object.keys(iso6391_languages), ...other_languages].filter(isSupported)) {
		const names = printed(locale);
		if (new Set(names).size < 7) {
			wrong.push(`${locale}: ${names}`);
		}
		const formatters = WIDTHS.map((weekday) => new Intl.DateTimeFormat(locale, { weekday, timeZone: 'UTC', calendar: 'gregory' }));
		for (const day of DAYS) {
			count++;
			const name = names[day];
			const others = formatters.map((formatter) => formatter.format(Date.parse(dateOf(day))));
			const number = numberIn(name);
			const isOfDay =
				others.some((other) => first(other) === first(name) || plain(other).includes(plain(name))) || number === day || number === day + 1;
			const valid = DAYS.filter((other) => kk_date.isValid(`${dateOf(other)} ${name}`, 'YYYY-MM-DD dd', true));
			if (!isOfDay || valid.join() !== String(day)) {
				wrong.push(`${locale} ${name} (${others.join(', ')}): ${valid}`);
			}
		}
	}
	expect(wrong).toEqual([]);
	expect(count).toBeGreaterThan(7 * 200);
});
