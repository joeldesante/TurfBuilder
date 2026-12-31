import { describe, it, expect } from 'vitest';
import {
	ROLE_PERMISSIONS,
	LINKED_PERMISSIONS,
	dependentsOf,
	isRolePermission
} from './role-permissions.registry';

describe('role permissions', () => {
	it('never gives two switches the same action', () => {
		const actions = Object.values(ROLE_PERMISSIONS).flatMap((p) =>
			p.verbs.map((verb) => `${p.type}:${verb}`)
		);
		expect(new Set(actions).size).toBe(actions.length);
	});

	it('only requires and links switches that exist', () => {
		const required = Object.values(ROLE_PERMISSIONS).flatMap((p) => p.requires ?? []);
		const linked = Object.entries(LINKED_PERMISSIONS).flatMap(([k, v]) => [k, ...v]);
		expect([...required, ...linked].every(isRolePermission)).toBe(true);
	});

	it('finds the dependents of a switch', () => {
		expect(dependentsOf('bucket.read')).toEqual(['bucket.update', 'bucket.delete']);
		expect(isRolePermission('toString')).toBe(false);
	});
});
