import { describe, it, expect } from 'vitest';
import { toCsv } from './csv.util';

const body = (csv: string) => csv.slice(1);

describe('toCsv', () => {
	it('starts with a byte order mark and ends every line', () => {
		const csv = toCsv(['A', 'B'], [['1', '2']]);
		expect(csv.charCodeAt(0)).toBe(0xfeff);
		expect(body(csv)).toBe('A,B\r\n1,2\r\n');
	});

	it('quotes commas, quotes and line breaks', () => {
		expect(body(toCsv(['A'], [['a,b'], ['say "hi"'], ['one\ntwo']]))).toBe(
			'A\r\n"a,b"\r\n"say ""hi"""\r\n"one\ntwo"\r\n'
		);
	});

	it('writes booleans as words and missing values as empty', () => {
		expect(body(toCsv(['A', 'B', 'C', 'D'], [[true, false, null, undefined]]))).toBe(
			'A,B,C,D\r\nYes,No,,\r\n'
		);
	});

	it('stops text from being read as a formula, but leaves numbers alone', () => {
		expect(body(toCsv(['A', 'B', 'C', 'D'], [['=1+1', '@x', '-77.1', -38.9]]))).toBe(
			"A,B,C,D\r\n'=1+1,'@x,-77.1,-38.9\r\n"
		);
	});
});
