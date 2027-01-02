import { describe, expect, it } from 'vitest';
import {
	fillHtmlTemplate,
	fillTemplate,
	templateVariables,
	unknownVariables
} from './email-template.util';

describe('fillTemplate', () => {
	it('replaces variables and blanks unknown ones', () => {
		expect(fillTemplate('Hi {{name}}, {{missing}}!', { name: 'Ada' })).toBe('Hi Ada, !');
	});

	it('replaces every occurrence', () => {
		expect(fillTemplate('{{a}}{{a}}', { a: 'x' })).toBe('xx');
	});

	it('leaves braces that are not variables alone', () => {
		expect(fillTemplate('{ {a} } {{ a }}', { a: 'x' })).toBe('{ {a} } {{ a }}');
	});
});

describe('fillHtmlTemplate', () => {
	it('escapes values so they cannot add markup', () => {
		expect(fillHtmlTemplate('<p>Hi {{name}}</p>', { name: '<a href="x">Ada & Co\'s</a>' })).toBe(
			'<p>Hi &lt;a href=&quot;x&quot;&gt;Ada &amp; Co&#39;s&lt;/a&gt;</p>'
		);
	});

	it('escapes values inside attributes', () => {
		expect(fillHtmlTemplate('<a href="{{url}}">', { url: 'https://x.org/?a=1&b="2"' })).toBe(
			'<a href="https://x.org/?a=1&amp;b=&quot;2&quot;">'
		);
	});

	it('leaves the template markup alone and blanks unknown variables', () => {
		expect(fillHtmlTemplate('<b>{{missing}}</b>', {})).toBe('<b></b>');
	});
});

describe('templateVariables', () => {
	it('lists each variable once, in order of first use', () => {
		expect(templateVariables('{{b}} {{a}} {{b}}')).toEqual(['b', 'a']);
	});
});

describe('unknownVariables', () => {
	it('finds variables across the subject and the body that are not provided', () => {
		expect(unknownVariables(['Hi {{name}}', '<a href="{{url}}">{{typo}}</a>'], ['name', 'url'])).toEqual(['typo']);
	});

	it('is empty when everything is provided', () => {
		expect(unknownVariables(['{{a}}'], ['a'])).toEqual([]);
	});
});
