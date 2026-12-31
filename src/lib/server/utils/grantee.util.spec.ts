import { describe, expect, it, vi } from 'vitest';
import { parseGrantee } from './grantee.util';

describe('parseGrantee', () => {
	const parseId = vi.fn((value: string | undefined) => value!);

	it.each(['role', 'user'])('reads a %s', (type) => {
		expect(parseGrantee(type, 'abc', parseId)).toEqual({ type, id: 'abc' });
	});

	it('refuses any other kind', () => {
		expect(() => parseGrantee('team', 'abc', parseId)).toThrow();
	});
});
