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
