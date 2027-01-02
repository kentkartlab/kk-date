const { describe, test, expect, beforeAll, beforeEach, afterAll } = require('@jest/globals');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const kk_date = require('../index');
const { format_types } = require('../constants');
const { formatTokenRegex } = require('../src/format/compile');
const { implementations } = require('./helpers/temporal');

// Every function of index.d.ts is called the way it is declared: with all arguments, with the necessary ones only,
// and with undefined and null for each of them. (types.test.js compiles what a user writes.)

const DECLARATIONS = path.join(__dirname, '..', 'index.d.ts');
const program = ts.createProgram([DECLARATIONS], {
	strict: true,
	exactOptionalPropertyTypes: true,
	target: ts.ScriptTarget.ES2022,
	module: ts.ModuleKind.CommonJS,
	moduleResolution: ts.ModuleResolutionKind.Node10,
	types: [],
});
const checker = program.getTypeChecker();
const file = program.getSourceFile(DECLARATIONS);
const root = checker.resolveExternalModuleSymbol(checker.getSymbolAtLocation(file));
const instance = checker.getDeclaredTypeOfSymbol(root);
const typeOf = (symbol) => checker.getTypeOfSymbolAtLocation(symbol, file);

const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const ENGINE_TEMPORAL = globalThis.Temporal;
const reset = (timezone) => {
	kk_date.config({ timezone, locale: 'en', weekStartDay: 0, strict: false, disambiguation: 'compatible' });
	kk_date.setUserTimezone(timezone);
	kk_date.caching({ status: false, defaultTtl: 1300 });
};
beforeAll(() => {
	globalThis.Temporal = implementations.at(-1)[1];
});
beforeEach(() => reset('UTC'));
afterAll(() => {
	reset(SYSTEM_TIMEZONE);
	if (ENGINE_TEMPORAL === undefined) {
		delete globalThis.Temporal;
	} else {
		globalThis.Temporal = ENGINE_TEMPORAL;
	}
});

// An argument for each parameter, by its name
const ARGUMENTS = {
	amount: 2,
	check_error: true,
	date: '2024-08-25',
	date_string: '2024-08-23',
	duration: kk_date.duration(90, 'minutes'),
	end: '2024-08-25',
	format: 'YYYY-MM-DD',
	is_decimal: true,
	is_strict: true,
	locales: 'tr',
	options: {},
	sourceTimezone: 'UTC',
	start: '2024-08-20',
	targetTimezone: 'Asia/Tokyo',
	template: 'YYYY-MM-DD',
	time: 90,
	timezone: 'Asia/Tokyo',
	type: 'days',
	unit: 'days',
	value: '5',
};

const membersOf = (type) => (type.isUnion() ? type.types : [type]);
const literalsOf = (type) => membersOf(type).flatMap(({ value }) => (value === undefined ? [] : [value]));

// { name, call, signatures: [{ parameters: [{ name, type, isOptional, example }], returned }] } for all there is to call
function declaredFunctions() {
	const describeSignature = (signature) => ({
		parameters: signature.getParameters().map((parameter) => {
			const type = typeOf(parameter);
			const name = parameter.getName();
			if (!(name in ARGUMENTS)) {
				throw new Error(`An example for the parameter ${name} is missing in this test`);
			}
			// (where only 'X' and 'x' are possible, one of them)
			const literals = literalsOf(type);
			const isOnlyLiterals = literals.length === membersOf(type).length;
			const example = isOnlyLiterals && !literals.includes(ARGUMENTS[name]) ? literals[0] : ARGUMENTS[name];
			return { name, type, isOptional: checker.isOptionalParameter(parameter.valueDeclaration), example };
		}),
		returned: signature.getReturnType(),
	});
	const functions = [];
	const add = (name, call, signatures) => {
		if (signatures.length > 0) {
			// (without the one of a list of any, which stands for all others)
			const written = signatures.filter(({ declaration }) => !declaration.parameters.some((parameter) => parameter.dotDotDotToken !== undefined));
			functions.push({ name, call, signatures: written.map(describeSignature) });
		}
	};
	const constructors = typeOf(root).getConstructSignatures();
	add('new kk_date', (args) => new kk_date(...args), constructors);
	add('new kk_date.immutable', (args) => new kk_date.immutable(...args), constructors);
	for (const Class of [kk_date, kk_date.immutable]) {
		for (const method of instance.getProperties()) {
			const name = method.getName();
			add(
				`${Class === kk_date ? 'date' : 'immutable'}.${name}`,
				(args) => new Class('2024-08-23 10:30')[name](...args),
				typeOf(method).getCallSignatures(),
			);
		}
	}
	for (const statics of checker.getExportsOfModule(root)) {
		if ((statics.flags & ts.SymbolFlags.Function) !== 0) {
			const name = statics.getName();
			add(`kk_date.${name}`, (args) => kk_date[name](...args), typeOf(statics).getCallSignatures());
		}
	}
	return functions;
}
const FUNCTIONS = declaredFunctions();

const throws = (call, args) => {
	try {
		call(args);
		return false;
	} catch {
		return true;
	}
};
const written = (name, args) => `${name}(${args.map((arg) => (arg === undefined ? 'undefined' : JSON.stringify(arg))).join(', ')})`;

test('there is something to compare', () => {
	expect(FUNCTIONS.length).toBeGreaterThan(80);
	expect(FUNCTIONS.map(({ name }) => name)).toEqual(expect.arrayContaining(['new kk_date', 'date.format', 'immutable.add', 'kk_date.prepare']));
});

describe('the parameters', () => {
	test('a call with all of them, and one with the necessary ones, do not throw', () => {
		const failing = [];
		for (const { name, call, signatures } of FUNCTIONS) {
			for (const { parameters } of signatures) {
				for (const given of [parameters, parameters.filter(({ isOptional }) => !isOptional)]) {
					const args = given.map(({ example }) => example);
					if (throws(call, args)) {
						failing.push(written(name, args));
					}
				}
			}
		}
		expect(failing).toEqual([]);
	});

	// These functions do not throw without the argument, but the result is of no use: isDST() is false for a timezone that
	// does not exist, and getTimezoneAbbreviation() gives it back.
	const USELESS = ['kk_date.getTimezoneAbbreviation()', 'kk_date.isDST()'];

	test('a call without a necessary one throws', () => {
		const accepted = [];
		for (const { name, call, signatures } of FUNCTIONS) {
			const fewest = Math.min(...signatures.map(({ parameters }) => parameters.filter(({ isOptional }) => !isOptional).length));
			for (let count = 0; count < fewest; count++) {
				const args = signatures[0].parameters.slice(0, count).map(({ example }) => example);
				if (!throws(call, args)) {
					accepted.push(written(name, args));
				}
			}
		}
		expect(accepted.sort()).toEqual(USELESS);
	});

	// What does not throw either, and is not declared: any value is true or false for these three, and see USELESS.
	const NOT_DECLARED = [
		'date.valueOfLocal(null)',
		'date.diff("2024-08-25", "days", null)',
		'kk_date.isValid("2024-08-23", "YYYY-MM-DD", null)',
		'kk_date.isDST(undefined, "2024-08-25")',
		'kk_date.isDST(null, "2024-08-25")',
		'kk_date.getTimezoneAbbreviation(undefined, "2024-08-25")',
		'kk_date.getTimezoneAbbreviation(null, "2024-08-25")',
	].sort();

	test('they take undefined and null exactly when the code does', () => {
		const throwing = [];
		const undeclared = [];
		let asked = 0;
		for (const { name, call, signatures } of FUNCTIONS) {
			for (const { parameters } of signatures) {
				parameters.forEach((_, position) => {
					for (const nothing of [undefined, null]) {
						const args = parameters.map((parameter) => parameter.example);
						args[position] = nothing;
						const flag = nothing === null ? ts.TypeFlags.Null : ts.TypeFlags.Undefined;
						// (by any of its signatures with the same arguments in front)
						const isDeclared = signatures.some(
							(other) =>
								other.parameters.length > position &&
								other.parameters.slice(0, position).every((parameter, i) => parameter.name === parameters[i].name) &&
								membersOf(other.parameters[position].type).some((member) => (member.flags & flag) !== 0),
						);
						asked++;
						if (throws(call, args) === isDeclared) {
							(isDeclared ? throwing : undeclared).push(written(name, args));
						}
					}
				});
			}
		}
		expect(asked).toBeGreaterThan(150);
		expect(throwing).toEqual([]);
		const isOfImmutable = (text) => text.startsWith('immutable.');
		expect(undeclared.filter((text) => !isOfImmutable(text)).sort()).toEqual(NOT_DECLARED);
		expect(undeclared.filter(isOfImmutable).sort()).toEqual(
			NOT_DECLARED.filter((text) => text.startsWith('date.')).map((text) => text.replace('date.', 'immutable.')),
		);
	});
});

describe('the settings', () => {
	// The object among the types of a parameter
	const settingsOf = (name) => {
		const { signatures } = FUNCTIONS.find((one) => one.name === name);
		const { type } = signatures.at(-1).parameters.find((parameter) => parameter.name === 'options');
		return membersOf(type).find((member) => (member.flags & ts.TypeFlags.Object) !== 0);
	};
	const CALLS = {
		'new kk_date': (options) => new kk_date('2024-08-23', options),
		'date.config': (options) => new kk_date('2024-08-23').config(options),
		'kk_date.config': (options) => kk_date.config(options),
		'kk_date.caching': (options) => kk_date.caching(options),
		'kk_date.prepare': (options) => kk_date.prepare(options),
	};

	test.each(Object.entries(CALLS))('%s has the names the code asks for, and no other', (name, call) => {
		const names = new Set();
		call(new Proxy({}, { get: (_, asked) => void names.add(asked) }));
		const declared = settingsOf(name).getProperties();
		expect(declared.map((property) => property.getName()).sort()).toEqual([...names].sort());
		expect(declared.length).toBeGreaterThan(1);
	});

	test.each(Object.entries(CALLS))('%s: undefined and null are no value for each of them', (name, call) => {
		const wrong = [];
		for (const property of settingsOf(name).getProperties()) {
			const setting = property.getName();
			const members = membersOf(typeOf(property)).reduce((flags, member) => flags | member.flags, 0);
			for (const [nothing, flag] of [
				[undefined, ts.TypeFlags.Undefined],
				[null, ts.TypeFlags.Null],
			]) {
				call({ [setting]: nothing });
				if ((members & flag) === 0) {
					wrong.push(`${setting}: ${nothing}`);
				}
			}
			// (and the name is one that has an effect: something else in its place is an error)
			expect(() => call({ [setting]: Symbol('wrong') })).toThrow(/^(?!Cannot convert)/);
		}
		expect(wrong).toEqual([]);
	});

	test('the values there are to choose from', () => {
		const declared = (setting) => literalsOf(typeOf(settingsOf('kk_date.config').getProperty(setting)));
		const possible = ['compatible', 'earlier', 'later', 'reject', 'first', 'last', 'raise', 'start', 'end', ''];
		const isAccepted = (setting) => (value) => !throws(kk_date.config, { [setting]: value });
		expect(declared('disambiguation').sort()).toEqual(possible.filter(isAccepted('disambiguation')).sort());
		expect(declared('weekStartDay').sort()).toEqual([-1, 0, 0.5, 1, 2, 3, 4, 5, 6, 7].filter(isAccepted('weekStartDay')));
	});
});

describe('the results', () => {
	// What does not fit, by its place in the value
	function misfits(value, type, place) {
		const { flags } = type;
		const wrong = (is) => (is ? [] : [`${place}: ${typeof value} ${JSON.stringify(value)} is no ${checker.typeToString(type)}`]);
		// (what format() returns depends on its template: see the test below, and usage.ts)
		if ((flags & ts.TypeFlags.Conditional) !== 0) {
			return misfits(value, checker.getBaseConstraintOfType(type), place);
		}
		if (type.isUnion() && (flags & ts.TypeFlags.BooleanLike) === 0) {
			return wrong(type.types.some((one) => misfits(value, one, place).length === 0));
		}
		if ((flags & ts.TypeFlags.StringLike) !== 0) {
			return wrong(typeof value === 'string');
		}
		if ((flags & ts.TypeFlags.NumberLike) !== 0) {
			return wrong(typeof value === 'number' && !Number.isNaN(value));
		}
		if ((flags & ts.TypeFlags.BigIntLike) !== 0) {
			return wrong(typeof value === 'bigint');
		}
		if ((flags & ts.TypeFlags.BooleanLike) !== 0) {
			return wrong(typeof value === 'boolean');
		}
		if ((flags & ts.TypeFlags.Void) !== 0) {
			return wrong(value === undefined);
		}
		const name = type.isTypeParameter() || type.symbol === root ? 'KkDate' : type.symbol.getName();
		if (name === 'KkDate') {
			return wrong(value instanceof kk_date);
		}
		if (name === 'Date') {
			return wrong(value instanceof Date);
		}
		if (checker.isArrayType(type)) {
			const [element] = checker.getTypeArguments(type);
			return Array.isArray(value) && value.length > 0 ? value.flatMap((one, i) => misfits(one, element, `${place}[${i}]`)) : wrong(false);
		}
		const properties = type.getProperties();
		const found = properties.flatMap((property) => {
			const inside = `${place}.${property.getName()}`;
			const [signature] = typeOf(property).getCallSignatures();
			return signature === undefined
				? misfits(value[property.getName()], typeOf(property), inside)
				: misfits(value[property.getName()](), signature.getReturnType(), `${inside}()`);
		});
		if (Object.getPrototypeOf(value) === Object.prototype) {
			const declared = properties.map((property) => property.getName()).sort();
			const real = Object.keys(value).sort();
			if (declared.join() !== real.join()) {
				found.push(`${place} has ${real}, not ${declared}`);
			}
		}
		return found;
	}

	test('every function returns what it says', () => {
		const wrong = [];
		let calls = 0;
		for (const { name, call, signatures } of FUNCTIONS) {
			for (const { parameters, returned } of signatures) {
				const args = parameters.map(({ example }) => example);
				reset('UTC');
				wrong.push(...misfits(call(args), returned, written(name, args)));
				calls++;
			}
		}
		expect(wrong).toEqual([]);
		expect(calls).toBeGreaterThan(90);
	});

	test('format() and diff_range() give numbers for the formats the types say, and texts for all others', () => {
		const typeNamed = (name) => checker.getDeclaredTypeOfSymbol(checker.getExportsOfModule(root).find((one) => one.getName() === name));
		const formats = literalsOf(typeNamed('FormatType'));
		const date = new kk_date('2024-08-23');
		const typesOf = (format) => [date.format(format), ...date.diff_range('2024-08-24', 'days', format)].map((value) => typeof value);
		const numbers = formats.filter((format) => typesOf(format).includes('number'));
		expect(numbers.sort()).toEqual(['X', 'x']);
		expect(numbers.map(typesOf)).toEqual([Array(3).fill('number'), Array(3).fill('number')]);
		expect(formats.length).toBeGreaterThan(90);
		// the same two in the declaration
		const conditions = ['Printed', 'PrintedList'].map((name) => new RegExp(`type ${name}<Template> = Template extends (.*)\\n`).exec(file.text)[1]);
		expect(conditions).toEqual(["'X' | 'x'", "'X' | 'x'"]);
	});

	test('the properties of an instance are what they say', () => {
		const date = new kk_date('2024-08-23').tz('Asia/Tokyo').config({ locale: 'tr', weekStartDay: 1 });
		const properties = instance.getProperties().filter((member) => typeOf(member).getCallSignatures().length === 0);
		expect(properties.map((property) => property.getName()).sort()).toEqual(Object.keys(date).sort());
		const declared = Object.fromEntries(properties.map((property) => [property.getName(), checker.typeToString(typeOf(property))]));
		expect(declared).toMatchObject({ date: 'Date', detected_format: 'string | null' });
		expect(date.date).toBeInstanceOf(Date);
		expect([date.detected_format, new kk_date('2024-08-23T10:30:45.123').detected_format]).toEqual(['YYYY-MM-DD', null]);
		const settings = checker.getNonNullableType(typeOf(properties.find((property) => property.getName() === 'temp_config')));
		expect(
			settings
				.getProperties()
				.map((property) => property.getName())
				.sort(),
		).toEqual(Object.keys(date.temp_config).sort());
	});

	test('the formats that are proposed are all there are', () => {
		const alias = checker.getExportsOfModule(root).find((member) => member.getName() === 'FormatType');
		const proposed = literalsOf(checker.getDeclaredTypeOfSymbol(alias));
		const tokens = formatTokenRegex.source
			.replace(/^\(.*?\)\|/, '')
			.replace('S{1,9}', 'S|SS|SSS')
			.split('|');
		const combined = ['YYYY-MM-DD HH:mm:ss.SSS', 'YYYY-MM-DDTHH:mm:ssZ'];
		expect(proposed.sort()).toEqual([...new Set([...Object.keys(format_types), ...tokens, ...combined])].sort());
		// numbers are the results of 'X' and 'x', and of no other
		const date = new kk_date('2024-08-23');
		expect(proposed.filter((format) => typeof date.format(format) !== 'string')).toEqual(['X', 'x']);
	});
});

describe('the comments', () => {
	test('the examples in them give what they say', () => {
		const lines = fs.readFileSync(DECLARATIONS, 'utf8').split('\n');
		const examples = lines.map((line) => /^\s*\* (date\..*?)\s+\/\/ → (.*)$/.exec(line)).filter((match) => match !== null);
		// the two dates the examples are about
		kk_date.setTimezone('Europe/Istanbul');
		const run = (code) =>
			new Function('date', `return ${code}`)(
				code.includes('fromNow') ? new kk_date(new Date(Date.now() - 5 * 60000)) : new kk_date('2024-01-15 10:30'),
			);
		const shown = (value) => (typeof value === 'string' ? JSON.stringify(value) : String(value));
		// (a remark may follow, behind two spaces)
		const said = examples.map(([, code, result]) => `${code} → ${result.replace(/ {2}\(.*$/, '')}`);
		expect(examples.map(([, code]) => `${code} → ${shown(run(code))}`)).toEqual(said);
		expect(examples.length).toBeGreaterThan(9);
	});
});

// (that of setTimezone() said that it throws "for anything but a valid IANA zone name")
describe('the comments about a timezone', () => {
	const source = ts.createSourceFile(DECLARATIONS, fs.readFileSync(DECLARATIONS, 'utf8'), ts.ScriptTarget.ES2022, true);

	/** What the comment of a function says about its parameter `timezone`, and about its errors. */
	function commentsOf(name) {
		const found = [];
		const visit = (node) => {
			if ((ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) && node.name.getText() === name) {
				const tags = ts.getJSDocTags(node);
				const text = (tag) => ts.getTextOfJSDocComment(tag.comment).replace(/\s+/g, ' ');
				found.push({
					timezone: tags.filter((tag) => ts.isJSDocParameterTag(tag) && tag.name.getText() === 'timezone').map(text),
					errors: tags.filter((tag) => tag.tagName.getText() === 'throws').map(text),
				});
			}
			ts.forEachChild(node, visit);
		};
		visit(source);
		return found;
	}

	test.each([
		['checkTimezone', (timezone) => kk_date.checkTimezone(timezone)],
		['setTimezone', (timezone) => kk_date.setTimezone(timezone)],
		['tz', (timezone) => new kk_date('2024-08-23').tz(timezone)],
	])('%s() takes an offset, and says so', (name, call) => {
		expect(() => call('+03:00')).not.toThrow();
		expect(() => call('Mars/Olympus')).toThrow('Invalid timezone: Mars/Olympus');
		expect(commentsOf(name)).toEqual([
			{
				timezone: [expect.stringMatching(/IANA timezone identifier, or an offset such as '\+03:00'/)],
				errors: [expect.stringMatching(/Invalid timezone: ….*for a timezone the engine does not know$/)],
			},
		]);
	});
});

// What an application written with the types of 5.2.0 has to change, as the changelog says
describe('what an application writes, for TypeScript', () => {
	const EXAMPLE = path.join(__dirname, 'types', 'example-of-a-test.ts');
	const OPTIONS = {
		strict: true,
		exactOptionalPropertyTypes: true,
		noEmit: true,
		target: ts.ScriptTarget.ES2022,
		module: ts.ModuleKind.CommonJS,
		moduleResolution: ts.ModuleResolutionKind.Node10,
		types: [],
	};

	/** The errors of a text that is compiled as if it were a file next to usage.ts. */
	function errorsOf(code) {
		const host = ts.createCompilerHost(OPTIONS);
		const isExample = (name) => path.resolve(name) === EXAMPLE;
		const { getSourceFile, fileExists } = host;
		host.getSourceFile = (name, ...rest) =>
			isExample(name)
				? ts.createSourceFile(name, `import kk_date = require('../../index');\n${code}`, OPTIONS.target)
				: getSourceFile.call(host, name, ...rest);
		host.fileExists = (name) => isExample(name) || fileExists.call(host, name);
		const program = ts.createProgram([EXAMPLE], OPTIONS, host);
		return ts.getPreEmitDiagnostics(program).map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, ' '));
	}

	test('a subclass whose constructor needs a date is no "typeof kk_date", as new kk_date() is one of its signatures', () => {
		const list = (body) => `class Trip extends kk_date { ${body} }\nexport const classes: (typeof kk_date)[] = [kk_date, kk_date.immutable, Trip];`;
		expect(errorsOf(list(''))).toEqual([]);
		expect(errorsOf(list('constructor(departure: kk_date.DateInput) { super(departure); }'))).toEqual([
			expect.stringMatching(/^Type 'typeof Trip' is not assignable to type 'typeof KkDate'\./),
		]);
	});

	// (usage.ts has it for every other setting)
	test('prepare() takes a list of timezones that may be missing, also with exactOptionalPropertyTypes', () => {
		const prepare = (type) => `declare const timezones: ${type};\nkk_date.prepare({ timezones, locales: ['de'] });`;
		expect(errorsOf(prepare('string[] | undefined'))).toEqual([]);
		expect(errorsOf(prepare('string | undefined'))).toEqual([
			expect.stringContaining("Type 'string' is not assignable to type 'readonly string[]'."),
		]);
	});

	test.each(['toLocaleDateString', 'toLocaleString', 'toLocaleTimeString'])('a subclass with a %s() of its own needs both parameters', (method) => {
		const own = (parameters) => `export class Own extends kk_date { ${method}(${parameters}): string { return ''; } }`;
		const both = 'locales?: kk_date.Locales | Intl.DateTimeFormatOptions | null, options?: Intl.DateTimeFormatOptions | null';
		expect(errorsOf(own(both))).toEqual([]);
		expect(errorsOf(own('options?: Intl.DateTimeFormatOptions'))).toEqual([
			expect.stringMatching(new RegExp(`^Property '${method}' in type 'Own' is not assignable to the same property in base type 'KkDate'\\.`)),
		]);
	});
});

// A user calls them with a text as well: up to 5.1.1 the types only had `date?: Date`
describe('the types of the static timezone functions', () => {
	const DATES = ["'2024-08-23'", '1724407200000', 'new Date()', 'new kk_date()', '{ toDate: () => new Date() }'];
	const NO_DATES = ['true', '[2024, 7, 23]', '{}'];
	const CALLS = {
		getTimezoneInfo: (date) => `kk_date.getTimezoneInfo('Asia/Tokyo', ${date});`,
		isDST: (date) => `kk_date.isDST('Asia/Tokyo', ${date});`,
		getTimezoneAbbreviation: (date) => `kk_date.getTimezoneAbbreviation('Asia/Tokyo', ${date});`,
		getTimezoneOffset: (date) => `kk_date.getTimezoneOffset('Asia/Tokyo', ${date});`,
		convertToTimezone: (date) => `kk_date.convertToTimezone(${date}, 'Asia/Tokyo');`,
	};
	const OPTIONS = {
		strict: true,
		noEmit: true,
		target: ts.ScriptTarget.ES2022,
		module: ts.ModuleKind.CommonJS,
		moduleResolution: ts.ModuleResolutionKind.Node10,
		types: [],
	};

	// The lines that do not compile, in a file that only exists here
	function rejectedLines(lines) {
		const name = path.join(__dirname, 'types', 'dates.ts').split(path.sep).join('/');
		const host = ts.createCompilerHost(OPTIONS);
		const { getSourceFile } = host;
		const source = ["import kk_date = require('../../index');", ...lines].join('\n');
		host.getSourceFile = (file, ...args) =>
			file === name ? ts.createSourceFile(file, source, OPTIONS.target, true) : getSourceFile.call(host, file, ...args);
		const program = ts.createProgram([name], OPTIONS, host);
		const errors = ts.getPreEmitDiagnostics(program).map(({ file, start }) => file.getLineAndCharacterOfPosition(start).line - 1);
		return lines.filter((_, i) => errors.includes(i));
	}

	const linesOf = (name, dates) => dates.map(CALLS[name]);
	let rejected;
	beforeAll(() => {
		rejected = rejectedLines(Object.keys(CALLS).flatMap((name) => linesOf(name, [...DATES, ...NO_DATES])));
	}, 60000);

	test.each(Object.keys(CALLS))('%s() takes every kind of date, and nothing else', (name) => {
		expect(rejected.filter((line) => line.includes(`.${name}(`))).toEqual(linesOf(name, NO_DATES));
	});
});
