/**
 * Texts of every kind the constructor reads, and some it does not: for tests that compare two ways to get the same answer. What the answers are is
 * tested elsewhere.
 */
const TEXTS = [
	...[
		'2024-08-23',
		'2024-08-23 10:30',
		'2024-08-23T02:30:15',
		'2024-08-23 24:00',
		'2024-03-10 02:30',
		'2024-11-03 01:30',
		'2024-02-30',
		'23.08.2024 25:15',
	],
	...[
		'2024-08-23T10:30:00Z',
		'2024-08-23T10:30:00.123456+05:30',
		'2024-W34-5',
		'2024-236T10:00',
		'2024-03-31T02:30[Europe/Berlin]',
		'+002024-08-23T10:30',
	],
	...[
		'23.08.2024',
		'23/08/2024',
		'08/23/2024 2:30 PM',
		'1.2.24',
		'20240823',
		'20240823103015',
		'2024/8/5',
		'05-08-2024 00:15',
		'1724409045',
		'1724409045000',
	],
	...['14:30', '9:05', '2:30 pm', '23:59:59.999', '26:15', 'Friday', 'cuma', '15 March', 'March 15', 'Aug 2024', "Aug '24", '2024-08', '05'],
	...[
		'23 August 2024',
		'August 23rd, 2024 10:30',
		'Fri, 23 Aug 2024 10:30:00 +0300',
		'Friday, 23 August 2024',
		'Thursday, 23 August 2024',
		'Fri Aug 23 2024',
	],
	...['Fri Aug 23 2024 10:30:00 GMT+0300 (GMT+03:00)', 'Fri, 23 Aug 2024 10:30:00 GMT', '23 August 2024 10:30 EST', 'Aug 23, 2024, 2:30 p.m.'],
	...[
		'23 Ağustos 2024 Cuma 10:30',
		'23 Ağustos',
		'Ağustos 23, 2024',
		'23. srpna 2024',
		'23 августа 2024 г.',
		'5 августа 2024 02:30',
		'23 de agosto de 2024',
	],
	...[
		'2024年8月23日 10:30',
		'2024년 8월 23일',
		'23 août 2024',
		'15 févr. 2024',
		'vendredi 23 août 2024',
		'٢٣ أغسطس ٢٠٢٤',
		'freitag, 23. august 2024',
		'tháng 1 5 2024',
	],
	...['23 listopada 2024', '15 Abrëll 2024', '15 Bealtaine 2024', 'mardi 5 mars 2024 02:30', 'segunda-feira, 15 janeiro 2024'],
	...[
		'2024-08-23 10:30 (Europe/Berlin)',
		'2024-08-23 10:30 (UTC)',
		'2024-08-23 10:30 (Eastern Time)',
		'2024-08-23 10:30 (my remark)',
		'Tarih: 23.08.2024 10:30',
	],
	...[
		'Version 1.2.10',
		'Marketing 2024',
		'31.02.2024 10:30',
		'2024-13-01',
		'23 Foo 2024',
		'foo',
		'',
		'10.10.10.10:53',
		'2024-08-23 10:30 PM AM',
		'99',
	],
];

/** The common and the other languages of these texts, see loadWith() in fresh-copies.js. */
const LANGUAGES_OF_TEXTS = [
	['en', 'de', 'tr', 'fr', 'hr', 'pl', 'cs', 'ru', 'ja', 'ko', 'ar', 'fa', 'vi', 'he', 'pt', 'es', 'el', 'lt'],
	['lb', 'ga'],
];

/** Templates for format() and isValid(): every token at least once. */
const TEMPLATES = [
	...[
		'YYYY-MM-DD HH:mm:ss.SSS Z',
		'DD.MM.YY hh:mm A',
		'D MMMM YYYY dddd',
		'ddd, DD MMM YYYY',
		'dd D/M h:mm a',
		'GGGG-[W]WW-E',
		'gggg w ww wo e d do',
	],
	...[
		'Do MMMM',
		'MMMM D',
		'Q Qo Mo Wo',
		'DDD DDDD DDDo',
		'H k kk m s',
		'S SS SSSS ZZ',
		'z zz',
		'X x',
		'dddd',
		'HH:mm',
		'YYYYMMDD',
		'YYYYMD',
		'[saat] HH:mm',
		'GG gg W',
	],
];

const TIMEZONES = [
	...['UTC', 'Europe/Istanbul', 'America/New_York', 'America/Santiago', 'Asia/Kolkata', 'Pacific/Apia', 'Australia/Lord_Howe', 'America/St_Johns'],
	...['Europe/Berlin', 'europe/BERLIN', '+05:30', 'Africa/Casablanca', 'Asia/Gaza', 'America/Toronto'],
];

const LANGUAGES = ['en', 'de', 'tr', 'fr', 'hr', 'pl', 'ru', 'ja', 'ar', 'fa', 'vi', 'he', 'pt-BR', 'el', 'lt', 'xx'];

/**
 * A generator of random numbers that is the same in every run and in every engine (mulberry32).
 *
 * @param {number} seed
 * @returns {{below: (n: number) => number, pick: (list: Array<*>) => *}}
 */
function randomOf(seed) {
	let state = seed;
	const next = () => {
		state = (state + 0x6d2b79f5) | 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
	const below = (n) => Math.floor(next() * n);
	return { below, pick: (list) => list[below(list.length)] };
}

module.exports = { TEXTS, LANGUAGES_OF_TEXTS, TEMPLATES, TIMEZONES, LANGUAGES, randomOf };
