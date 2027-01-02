import { describe, expect, it } from 'vitest';
import { categorize, wordCounts } from './report-text.util';

const rows = (...responses: string[]) => responses.map((response) => ({ response }));

describe('wordCounts', () => {
	it('counts words, most used first, without filler words', () => {
		expect(wordCounts(['The roads and the schools', 'Roads!'])).toEqual([
			['roads', 2],
			['schools', 1]
		]);
	});
});

describe('categorize', () => {
	it('matches synonyms, typos and negated opposites', () => {
		const [worried, rest] = categorize(
			rows('Concerned here', 'so woried', 'I am not very calm', 'Fine'),
			['Worried'],
			false
		);
		expect(worried.matches.map((m) => m.found)).toEqual(['concerned', 'woried', 'not very calm']);
		expect(rest.matches.map((m) => m.response)).toEqual(['Fine']);
	});

	it('takes only the keyword in strict mode', () => {
		const [worried] = categorize(rows('Concerned', 'Worried'), ['Worried'], true);
		expect(worried.matches.map((m) => m.response)).toEqual(['Worried']);
	});
});
