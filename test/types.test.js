const { describe, test, expect } = require('@jest/globals');
const path = require('node:path');
const ts = require('typescript');
const kk_date = require('../index');

// index.d.ts is written by hand: nothing but these tests keeps it in step with the code.
const DECLARATIONS = path.join(__dirname, '..', 'index.d.ts');
const USAGE = path.join(__dirname, 'types', 'usage.ts');
const OPTIONS = {
	strict: true,
	noEmit: true,
	skipLibCheck: false,
	target: ts.ScriptTarget.ES2022,
	module: ts.ModuleKind.CommonJS,
	moduleResolution: ts.ModuleResolutionKind.Node10,
	types: [],
};

const program = ts.createProgram([DECLARATIONS, USAGE], OPTIONS);
const checker = program.getTypeChecker();

test('what the documentation allows compiles, and what it does not is an error', () => {
	const own = ts.getPreEmitDiagnostics(program).filter(({ file }) => file === undefined || !file.fileName.includes('node_modules'));
	const messages = own.map(({ file, start, messageText }) => {
		const line = file === undefined ? 0 : file.getLineAndCharacterOfPosition(start).line + 1;
		return `${path.basename(file?.fileName ?? '')}:${line} ${ts.flattenDiagnosticMessageText(messageText, ' ')}`;
	});
	expect(messages).toEqual([]);
	// (an "@ts-expect-error" above a line that compiles is an error itself)
	expect(program.getSourceFile(USAGE).text.match(/@ts-expect-error/g).length).toBeGreaterThan(15);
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
				} catch {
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
