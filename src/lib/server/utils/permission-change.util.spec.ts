import { describe, expect, it } from 'vitest';
import { permissionChange } from './permission-change.util';

describe('permissionChange', () => {
	const change = (keys: string[], state: 'allow' | 'inherit' | 'deny', rows: object[] = []) =>
		permissionChange(keys, state, rows, rows);

	it('gives what is allowed', () => {
		expect(change(['list.read'], 'allow').gives).toEqual(['list:read']);
	});

	it('gives nothing by denying', () => {
		expect(change(['list.read'], 'deny')).toEqual({ gives: [], parent_denied: false });
	});

	it('gives back what was waiting on a lifted Deny', () => {
		const rows = [{ denied: ['list:read'], actions: ['list:update'] }];
		expect(change(['list.read'], 'inherit', rows).gives).toEqual(['list:read', 'list:update']);
	});

	it('gives nothing by clearing what was not denied', () => {
		expect(change(['list.read'], 'inherit').gives).toEqual([]);
	});

	it('says when the permission above is denied', () => {
		const rows = [{ denied: ['list:read'] }];
		expect(change(['list.update'], 'allow', rows).parent_denied).toBe(true);
	});
});
