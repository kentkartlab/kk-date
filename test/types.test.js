const { describe, test, expect } = require('@jest/globals');
const path = require('node:path');
const ts = require('typescript');
const kk_date = require('../index');

// index.d.ts is written by hand: nothing but these tests keeps it in step with the code.
const DECLARATIONS = path.join(__dirname, '..', 'index.d.ts');
const USAGE = path.join(__dirname, 'types', 'usage.ts');
const ES_MODULE = path.join(__dirname, 'types', 'module.mts');
const OPTIONS = {
	strict: true,
	// (an optional property then only takes undefined when its type says so)
	exactOptionalPropertyTypes: true,
	noEmit: true,
	skipLibCheck: false,
	target: ts.ScriptTarget.ES2022,
	module: ts.ModuleKind.CommonJS,
	moduleResolution: ts.ModuleResolutionKind.Node10,
	types: [],
};

const program = ts.createProgram([DECLARATIONS, USAGE], OPTIONS);
const checker = program.getTypeChecker();

function errorsOf(compiled) {
	const own = ts.getPreEmitDiagnostics(compiled).filter(({ file }) => file === undefined || !file.fileName.includes('node_modules'));
	return own.map(({ file, start, messageText }) => {
		const line = file === undefined ? 0 : file.getLineAndCharacterOfPosition(start).line + 1;
		return `${path.basename(file?.fileName ?? '')}:${line} ${ts.flattenDiagnosticMessageText(messageText, ' ')}`;
	});
}

test('what the documentation allows compiles, and what it does not is an error', () => {
	expect(errorsOf(program)).toEqual([]);
	// (an "@ts-expect-error" above a line that compiles is an error itself)
	expect(program.getSourceFile(USAGE).text.match(/@ts-expect-error/g).length).toBeGreaterThan(15);
});

test.each([
	['Node.js', { module: ts.ModuleKind.Node16, moduleResolution: ts.ModuleResolutionKind.Node16 }],
	['a bundler', { module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler }],
	['one without strict', { module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, strict: false }],
])('an ES module compiles in a project for %s', (_, settings) => {
	const compiled = ts.createProgram([ES_MODULE], { strict: true, noEmit: true, target: ts.ScriptTarget.ES2022, types: [], ...settings });
	expect(errorsOf(compiled)).toEqual([]);
	// (it did look at the package)
	expect(compiled.getSourceFile(DECLARATIONS)).toBeDefined();
});

describe('the types have what the code has, and nothing else', () => {
	const file = program.getSourceFile(DECLARATIONS);
	const symbol = checker.resolveExternalModuleSymbol(checker.getSymbolAtLocation(file));
	const names = (symbols) => symbols.map((member) => member.getName()).sort();
	const isInternal = (name) => name.startsWith('_') || name === 'constructor';

	test('methods and properties of an instance', () => {
		const declared = names(checker.getDeclaredTypeOfSymbol(symbol).getProperties());
		const real = [...Object.getOwnPropertyNames(kk_date.prototype), ...Object.keys(new kk_date(0))].filter((name) => !isInternal(name));
		expect(declared).toEqual(real.sort());
		expect(declared.length).toBeGreaterThan(35);
	});

	test('static functions', () => {
		const declared = names(checker.getExportsOfModule(symbol).filter((member) => (member.flags & ts.SymbolFlags.Value) !== 0));
		expect(declared.filter((name) => name !== 'prototype')).toEqual(Object.keys(kk_date).sort());
	});

	// Every method is asked for every unit of the table and for others; its parameter has to name exactly those it takes.
	test('the units each method takes', () => {
		const { timeInMilliseconds } = require('../constants');
		const asked = [...Object.keys(timeInMilliseconds), 'day', 'month', 'quarter', 'isoWeeks', 'weekdays', 'decades', 'microseconds'];
		const calls = {
			add: (date, unit) => date.add(1, unit),
			diff: (date, unit) => date.diff('2024-08-24', unit),
			diff_range: (date, unit) => date.diff_range('2024-08-23', unit),
			isBetween: (date, unit) => date.isBetween('2024-08-20', '2024-08-24', unit),
			...Object.fromEntries(
				['isBefore', 'isSameOrBefore', 'isSame', 'isSameOrAfter', 'isAfter'].map((method) => [
					method,
					(date, unit) => date[method]('2024-08-24', unit),
				]),
			),
			startOf: (date, unit) => date.startOf(unit),
			endOf: (date, unit) => date.endOf(unit),
			set: (date, unit) => date.set(unit, 1),
			get: (date, unit) => date.get(unit),
			duration: (_, unit) => kk_date.duration(1, unit),
		};
		const instance = checker.getDeclaredTypeOfSymbol(symbol);
		const declaredFor = (name) => {
			const member = name === 'duration' ? checker.getExportsOfModule(symbol).find((one) => one.getName() === name) : instance.getProperty(name);
			const parameters = checker.getTypeOfSymbolAtLocation(member, file).getCallSignatures()[0].getParameters();
			const unit = parameters.find((parameter) => ['type', 'unit'].includes(parameter.getName()));
			return checker
				.getNonNullableType(checker.getTypeOfSymbolAtLocation(unit, file))
				.types.map(({ value }) => value)
				.sort();
		};
		const taken = (call) =>
			asked.filter((unit) => {
				try {
					call(new kk_date('2024-08-23 10:30'), unit);
					return true;
				} catch ({ message }) {
					expect(message).toMatch(/^Invalid unit for \w+: .*\. Must be one of: milliseconds, /);
					return false;
				}
			});
		const names = Object.keys(calls);
		expect(Object.fromEntries(names.map((name) => [name, declaredFor(name)]))).toEqual(
			Object.fromEntries(names.map((name) => [name, taken(calls[name]).sort()])),
		);
		expect(declaredFor('add')).toEqual(Object.keys(timeInMilliseconds).sort());
	});

	test('the formats the constructor takes', () => {
		const alias = checker.getExportsOfModule(symbol).find((member) => member.getName() === 'ParseFormatType');
		const declared = checker.getDeclaredTypeOfSymbol(alias).types.map(({ value }) => value);
		const { format_types } = require('../constants');
		const taken = Object.keys(format_types).filter((format) => {
			try {
				new kk_date('no date', format);
			} catch (error) {
				return !error.message.startsWith('Unsupported Format');
			}
			return true;
		});
		expect(declared.sort()).toEqual(taken.sort());
	});
});
