import { describe, expect, it } from 'vitest';
import { cn } from '$lib/shared/utils/cn.util';

describe('cn', () => {
	it('joins class names and skips empty values', () => {
		expect(cn('a', false, null, undefined, '', ['b', ['c']])).toBe('a b c');
	});

	it('lets the last class win over an earlier conflicting one', () => {
		expect(cn('bg-transparent px-4', 'bg-pink-500')).toBe('px-4 bg-pink-500');
	});

	it('keeps classes that do not conflict', () => {
		expect(cn('flex gap-2', 'items-center')).toBe('flex gap-2 items-center');
	});
});
