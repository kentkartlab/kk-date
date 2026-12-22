// Hand-written validators of the predefined numeric templates.

const { num2, num4, asString } = require('../core/digits');
const { isRealDate } = require('../calendar/fields');

/*
 * ---------------------------------------------------------------------------
 * Template validators (static isValid hot path).
 *
 * Every validator replicates its legacy regex in `constants.format_types_regex`
 * bit-for-bit when `is_strict` is false — including the deliberate quirks
 * (hour 20-29 day-overflow support, `HH:mm` accepting an optional `:ss` tail,
 * the empty-year-alternative that also matches 2-digit years). They are plain
 * charCode/integer checks so they beat the multi-alternation regexes without
 * allocating.
 *
 * `is_strict` layers wall-clock semantics on top of the shape check (moment
 * strict parity): 4-digit years only (1700-2199), real calendar days with leap
 * years, hours 00-23 plus exactly `24:00[:00[.000]]`, and no `:ss` tail on
 * `HH:mm`. Strict always accepts a subset of the default mode.
 * ---------------------------------------------------------------------------
 */

/**
 * Hour policy shared by all time validators. `hourMax` mirrors the legacy
 * regex of the template (29 for the `([01]\d|2[0-9])` day-overflow templates,
 * 23 for the compact/ISO ones). Strict additionally enforces wall-clock hours,
 * allowing hour 24 only when every finer field is absent (-1) or zero.
 */
function checkHour(hour, minute, second, ms, is_strict, hourMax) {
	if (hour < 0 || hour > hourMax) {
		return false;
	}
	if (is_strict && hour > 23) {
		return hour === 24 && minute <= 0 && second <= 0 && ms <= 0;
	}
	return true;
}

// "YYYY(sep)MM(sep)DD" occupying s[0..9] (4-digit year 1700-2199).
function ymd4At(s, sep, is_strict) {
	if (s.charCodeAt(4) !== sep || s.charCodeAt(7) !== sep) {
		return false;
	}
	const y = num4(s, 0);
	if (y < 1700 || y > 2199) {
		return false;
	}
	const m = num2(s, 5);
	const d = num2(s, 8);
	if (m < 1 || m > 12 || d < 1 || d > 31) {
		return false;
	}
	return !is_strict || isRealDate(y, m, d);
}

// Legacy 2-digit-year "YY(sep)MM(sep)DD" occupying s[0..7] (default mode only).
function ymd2At(s, sep) {
	if (s.charCodeAt(2) !== sep || s.charCodeAt(5) !== sep) {
		return false;
	}
	if (num2(s, 0) < 0) {
		return false;
	}
	const m = num2(s, 3);
	const d = num2(s, 6);
	return m >= 1 && m <= 12 && d >= 1 && d <= 31;
}

// "DD(sep)MM(sep)YYYY" occupying s[0..9].
function dmy4At(s, sep, is_strict) {
	if (s.charCodeAt(2) !== sep || s.charCodeAt(5) !== sep) {
		return false;
	}
	const d = num2(s, 0);
	const m = num2(s, 3);
	const y = num4(s, 6);
	if (y < 1700 || y > 2199) {
		return false;
	}
	if (m < 1 || m > 12 || d < 1 || d > 31) {
		return false;
	}
	return !is_strict || isRealDate(y, m, d);
}

// Legacy 2-digit-year "DD(sep)MM(sep)YY" occupying s[0..7] (default mode only).
function dmy2At(s, sep) {
	if (s.charCodeAt(2) !== sep || s.charCodeAt(5) !== sep) {
		return false;
	}
	const d = num2(s, 0);
	const m = num2(s, 3);
	if (num2(s, 6) < 0) {
		return false;
	}
	return m >= 1 && m <= 12 && d >= 1 && d <= 31;
}

// "HH:mm:ss" at offset i, optionally followed by ".SSS".
function hmsAt(s, i, is_strict, hourMax, hasMs) {
	if (s.charCodeAt(i + 2) !== 58 || s.charCodeAt(i + 5) !== 58) {
		return false;
	}
	const h = num2(s, i);
	const mi = num2(s, i + 3);
	const se = num2(s, i + 6);
	if (mi < 0 || mi > 59 || se < 0 || se > 59) {
		return false;
	}
	let ms = -1;
	if (hasMs) {
		if (s.charCodeAt(i + 8) !== 46) {
			return false;
		}
		const hiMs = num2(s, i + 9);
		const loMs = s.charCodeAt(i + 11) - 48;
		if (hiMs < 0 || loMs < 0 || loMs > 9) {
			return false;
		}
		ms = hiMs * 10 + loMs;
	}
	return checkHour(h, mi, se, ms, is_strict, hourMax);
}

// "HH:mm" at offset i.
function hmAt(s, i, is_strict, hourMax) {
	if (s.charCodeAt(i + 2) !== 58) {
		return false;
	}
	const h = num2(s, i);
	const mi = num2(s, i + 3);
	if (mi < 0 || mi > 59) {
		return false;
	}
	return checkHour(h, mi, -1, -1, is_strict, hourMax);
}

const format_validators = new Map();
{
	const DASH = 45;
	const DOT = 46;
	const SLASH = 47;
	const SPACE = 32;
	const COLON = 58;
	const UPPER_T = 84;

	const dateYmd = (sep) => (input, is_strict) => {
		const s = asString(input);
		if (s.length === 10) {
			return ymd4At(s, sep, is_strict);
		}
		return s.length === 8 && !is_strict && ymd2At(s, sep);
	};
	const dateDmy = (sep) => (input, is_strict) => {
		const s = asString(input);
		if (s.length === 10) {
			return dmy4At(s, sep, is_strict);
		}
		return s.length === 8 && !is_strict && dmy2At(s, sep);
	};
	// Rare legacy shape: 2-digit year datetime ("YY?MM?DD HH:mm[:ss]" / "DD?MM?YY ..."), kept out
	// of the hot validators so their primary path stays straight-line. Default mode only.
	const shortYearDateTime = (s, sep, dayFirst, withSeconds) => {
		if (s.charCodeAt(8) !== SPACE || s.charCodeAt(2) !== sep || s.charCodeAt(5) !== sep) {
			return false;
		}
		const y = num2(s, dayFirst ? 6 : 0);
		const m = num2(s, 3);
		const d = num2(s, dayFirst ? 0 : 6);
		if (y < 0 || m < 1 || m > 12 || d < 1 || d > 31 || s.charCodeAt(11) !== COLON) {
			return false;
		}
		const h = num2(s, 9);
		const mi = num2(s, 12);
		if (h < 0 || h > 29 || mi < 0 || mi > 59) {
			return false;
		}
		if (!withSeconds) {
			return true;
		}
		if (s.charCodeAt(14) !== COLON) {
			return false;
		}
		const se = num2(s, 15);
		return se >= 0 && se <= 59;
	};

	// The four space-separated datetime families are the longest hot inputs; each gets its own
	// straight-line literal (single length check, unconditional field reads, one range gate) —
	// that structure is what keeps them ahead of the legacy regexes.
	const dateTimeYmdSec = (sep) => (input, is_strict) => {
		const s = asString(input);
		if (s.length !== 19) {
			return s.length === 17 && !is_strict && shortYearDateTime(s, sep, false, true);
		}
		if (
			s.charCodeAt(4) !== sep ||
			s.charCodeAt(7) !== sep ||
			s.charCodeAt(10) !== SPACE ||
			s.charCodeAt(13) !== COLON ||
			s.charCodeAt(16) !== COLON
		) {
			return false;
		}
		const y = num4(s, 0);
		const m = num2(s, 5);
		const d = num2(s, 8);
		const h = num2(s, 11);
		const mi = num2(s, 14);
		const se = num2(s, 17);
		if (y < 1700 || y > 2199 || m < 1 || m > 12 || d < 1 || d > 31 || h < 0 || h > 29 || mi < 0 || mi > 59 || se < 0 || se > 59) {
			return false;
		}
		if (is_strict) {
			if (h > 23 && !(h === 24 && mi === 0 && se === 0)) {
				return false;
			}
			return isRealDate(y, m, d);
		}
		return true;
	};
	const dateTimeYmdMin = (sep) => (input, is_strict) => {
		const s = asString(input);
		if (s.length !== 16) {
			return s.length === 14 && !is_strict && shortYearDateTime(s, sep, false, false);
		}
		if (s.charCodeAt(4) !== sep || s.charCodeAt(7) !== sep || s.charCodeAt(10) !== SPACE || s.charCodeAt(13) !== COLON) {
			return false;
		}
		const y = num4(s, 0);
		const m = num2(s, 5);
		const d = num2(s, 8);
		const h = num2(s, 11);
		const mi = num2(s, 14);
		if (y < 1700 || y > 2199 || m < 1 || m > 12 || d < 1 || d > 31 || h < 0 || h > 29 || mi < 0 || mi > 59) {
			return false;
		}
		if (is_strict) {
			if (h > 23 && !(h === 24 && mi === 0)) {
				return false;
			}
			return isRealDate(y, m, d);
		}
		return true;
	};
	const dateTimeDmySec = (sep) => (input, is_strict) => {
		const s = asString(input);
		if (s.length !== 19) {
			return s.length === 17 && !is_strict && shortYearDateTime(s, sep, true, true);
		}
		if (
			s.charCodeAt(2) !== sep ||
			s.charCodeAt(5) !== sep ||
			s.charCodeAt(10) !== SPACE ||
			s.charCodeAt(13) !== COLON ||
			s.charCodeAt(16) !== COLON
		) {
			return false;
		}
		const d = num2(s, 0);
		const m = num2(s, 3);
		const y = num4(s, 6);
		const h = num2(s, 11);
		const mi = num2(s, 14);
		const se = num2(s, 17);
		if (y < 1700 || y > 2199 || m < 1 || m > 12 || d < 1 || d > 31 || h < 0 || h > 29 || mi < 0 || mi > 59 || se < 0 || se > 59) {
			return false;
		}
		if (is_strict) {
			if (h > 23 && !(h === 24 && mi === 0 && se === 0)) {
				return false;
			}
			return isRealDate(y, m, d);
		}
		return true;
	};
	const dateTimeDmyMin = (sep) => (input, is_strict) => {
		const s = asString(input);
		if (s.length !== 16) {
			return s.length === 14 && !is_strict && shortYearDateTime(s, sep, true, false);
		}
		if (s.charCodeAt(2) !== sep || s.charCodeAt(5) !== sep || s.charCodeAt(10) !== SPACE || s.charCodeAt(13) !== COLON) {
			return false;
		}
		const d = num2(s, 0);
		const m = num2(s, 3);
		const y = num4(s, 6);
		const h = num2(s, 11);
		const mi = num2(s, 14);
		if (y < 1700 || y > 2199 || m < 1 || m > 12 || d < 1 || d > 31 || h < 0 || h > 29 || mi < 0 || mi > 59) {
			return false;
		}
		if (is_strict) {
			if (h > 23 && !(h === 24 && mi === 0)) {
				return false;
			}
			return isRealDate(y, m, d);
		}
		return true;
	};

	format_validators.set('YYYY-MM-DD', dateYmd(DASH));
	format_validators.set('YYYY.MM.DD', dateYmd(DOT));
	format_validators.set('DD.MM.YYYY', dateDmy(DOT));
	format_validators.set('DD-MM-YYYY', dateDmy(DASH));
	format_validators.set('YYYY-MM-DD HH:mm:ss', dateTimeYmdSec(DASH));
	format_validators.set('YYYY.MM.DD HH:mm:ss', dateTimeYmdSec(DOT));
	format_validators.set('YYYY-MM-DD HH:mm', dateTimeYmdMin(DASH));
	format_validators.set('YYYY.MM.DD HH:mm', dateTimeYmdMin(DOT));
	format_validators.set('DD.MM.YYYY HH:mm:ss', dateTimeDmySec(DOT));
	format_validators.set('DD-MM-YYYY HH:mm:ss', dateTimeDmySec(DASH));
	format_validators.set('DD.MM.YYYY HH:mm', dateTimeDmyMin(DOT));
	format_validators.set('DD-MM-YYYY HH:mm', dateTimeDmyMin(DASH));
	format_validators.set('MM/DD/YYYY', (input, is_strict) => {
		const s = asString(input);
		if (s.length !== 10 || s.charCodeAt(2) !== SLASH || s.charCodeAt(5) !== SLASH) {
			return false;
		}
		const m = num2(s, 0);
		const d = num2(s, 3);
		const y = num4(s, 6);
		if (y < 1700 || y > 2199 || m < 1 || m > 12 || d < 1 || d > 31) {
			return false;
		}
		return !is_strict || isRealDate(y, m, d);
	});
	format_validators.set('DD/MM/YYYY', (input, is_strict) => {
		const s = asString(input);
		return s.length === 10 && dmy4At(s, SLASH, is_strict);
	});
	format_validators.set('YYYY-DD-MM', (input, is_strict) => {
		const s = asString(input);
		if (s.length !== 10 || s.charCodeAt(4) !== DASH || s.charCodeAt(7) !== DASH) {
			return false;
		}
		const y = num4(s, 0);
		const d = num2(s, 5);
		const m = num2(s, 8);
		if (y < 1700 || y > 2199 || m < 1 || m > 12 || d < 1 || d > 31) {
			return false;
		}
		return !is_strict || isRealDate(y, m, d);
	});
	format_validators.set('YYYY-MM', (input) => {
		const s = asString(input);
		if (s.length !== 7 || s.charCodeAt(4) !== DASH) {
			return false;
		}
		const y = num4(s, 0);
		const m = num2(s, 5);
		return y >= 1700 && y <= 2199 && m >= 1 && m <= 12;
	});
	format_validators.set('YYYYMMDD', (input, is_strict) => {
		const s = asString(input);
		if (s.length === 8) {
			const y = num4(s, 0);
			const m = num2(s, 4);
			const d = num2(s, 6);
			if (y < 1700 || y > 2199 || m < 1 || m > 12 || d < 1 || d > 31) {
				return false;
			}
			return !is_strict || isRealDate(y, m, d);
		}
		if (s.length === 6 && !is_strict) {
			if (num2(s, 0) < 0) {
				return false;
			}
			const m = num2(s, 2);
			const d = num2(s, 4);
			return m >= 1 && m <= 12 && d >= 1 && d <= 31;
		}
		return false;
	});
	format_validators.set('YYYYMMDDHHmmss', (input, is_strict) => {
		const s = asString(input);
		let timeAt;
		let y;
		let m;
		let d;
		if (s.length === 14) {
			y = num4(s, 0);
			m = num2(s, 4);
			d = num2(s, 6);
			if (y < 1700 || y > 2199) {
				return false;
			}
			timeAt = 8;
		} else if (s.length === 12 && !is_strict) {
			y = num2(s, 0);
			m = num2(s, 2);
			d = num2(s, 4);
			if (y < 0) {
				return false;
			}
			timeAt = 6;
		} else {
			return false;
		}
		if (m < 1 || m > 12 || d < 1 || d > 31) {
			return false;
		}
		const h = num2(s, timeAt);
		const mi = num2(s, timeAt + 2);
		const se = num2(s, timeAt + 4);
		if (h < 0 || h > 23 || mi < 0 || mi > 59 || se < 0 || se > 59) {
			return false;
		}
		return !is_strict || isRealDate(y, m, d);
	});
	format_validators.set('YYYY-MM-DDTHH:mm:ss', (input, is_strict) => {
		const s = asString(input);
		if (
			s.length !== 19 ||
			s.charCodeAt(10) !== UPPER_T ||
			s.charCodeAt(4) !== DASH ||
			s.charCodeAt(7) !== DASH ||
			s.charCodeAt(13) !== COLON ||
			s.charCodeAt(16) !== COLON
		) {
			return false;
		}
		const y = num4(s, 0);
		const m = num2(s, 5);
		const d = num2(s, 8);
		const h = num2(s, 11);
		const mi = num2(s, 14);
		const se = num2(s, 17);
		// The legacy T-format regex caps hours at 23 (no day-overflow support here).
		if (y < 1700 || y > 2199 || m < 1 || m > 12 || d < 1 || d > 31 || h < 0 || h > 23 || mi < 0 || mi > 59 || se < 0 || se > 59) {
			return false;
		}
		return !is_strict || isRealDate(y, m, d);
	});
	format_validators.set('HH:mm:ss', (input, is_strict) => {
		const s = asString(input);
		return s.length === 8 && hmsAt(s, 0, is_strict, 29, false);
	});
	format_validators.set('HH:mm:ss.SSS', (input, is_strict) => {
		const s = asString(input);
		return s.length === 12 && hmsAt(s, 0, is_strict, 29, true);
	});
	format_validators.set('HH:mm', (input, is_strict) => {
		const s = asString(input);
		if (s.length === 5) {
			return hmAt(s, 0, is_strict, 29);
		}
		// Legacy quirk: the HH:mm regex tolerates an optional :ss tail (default mode only).
		return s.length === 8 && !is_strict && hmsAt(s, 0, false, 29, false);
	});
	format_validators.set('HH', (input, is_strict) => {
		const s = asString(input);
		if (s.length !== 2) {
			return false;
		}
		const h = num2(s, 0);
		// strict: wall-clock hours plus a bare 24 (= 24:00, every finer field absent) like moment
		return h >= 0 && h <= (is_strict ? 24 : 29);
	});
	format_validators.set('mm:ss', (input) => {
		const s = asString(input);
		if (s.length !== 5 || s.charCodeAt(2) !== COLON) {
			return false;
		}
		const mi = num2(s, 0);
		const se = num2(s, 3);
		return mi >= 0 && mi <= 59 && se >= 0 && se <= 59;
	});
	format_validators.set('mm', (input) => {
		const s = asString(input);
		if (s.length !== 2) {
			return false;
		}
		const v = num2(s, 0);
		return v >= 0 && v <= 59;
	});
	format_validators.set('ss', format_validators.get('mm'));
	format_validators.set('YYYY', (input) => {
		const s = asString(input);
		if (s.length !== 4) {
			return false;
		}
		const y = num4(s, 0);
		return y >= 1700 && y <= 2199;
	});
	format_validators.set('MM', (input) => {
		const s = asString(input);
		if (s.length !== 2) {
			return false;
		}
		const m = num2(s, 0);
		return m >= 1 && m <= 12;
	});
	format_validators.set('DD', (input) => {
		const s = asString(input);
		if (s.length !== 2) {
			return false;
		}
		const d = num2(s, 0);
		return d >= 1 && d <= 31;
	});
}

module.exports = { checkHour, format_validators };
