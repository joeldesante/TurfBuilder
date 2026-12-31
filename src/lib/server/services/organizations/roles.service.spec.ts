import { describe, it, expect, vi, beforeEach } from 'vitest';

const { client } = vi.hoisted(() => ({ client: { query: vi.fn() } }));

const changed = (mock: typeof grantRoleActions) =>
	(mock.mock.calls as unknown as unknown[][]).map((call) => [call[3], call[4]]);

vi.mock('$lib/server/services/platform/database.service', () => ({
	withOrgTransaction: (_org: string, run: (c: typeof client) => unknown) => run(client)
}));
vi.mock('$lib/server/services/access/list-access.service', () => ({
	requireActiveMembership: vi.fn(),
	requireRoleOrg: vi.fn(async () => 'org-1')
}));

import {
	abacHandle,
	grantRoleActions,
	holdsAction,
	revokeRoleActions
} from '$lib/server/testing/abac.mock';
import { listRoles, reorderRoles, setRolePermission } from './roles.service';

function stub({ parent = 1 } = {}) {
	client.query.mockImplementation(async (sql: string) => {
		if (sql.includes('SELECT 1 FROM public.abac_grant')) return { rowCount: parent, rows: [] };
		return { rowCount: 1, rows: [] };
	});
}

beforeEach(() => {
	vi.clearAllMocks();
	stub();
});

describe('setRolePermission', () => {
	it('grants the actions of the switch', async () => {
		await setRolePermission('u1', 'role-1', 'bucket.read', true);
		expect(abacHandle('role').require).toHaveBeenCalledWith('u1', 'org-1', 'role-1', 'update');
		expect(changed(grantRoleActions)).toEqual([['bucket', ['read']]]);
	});

	it('also removes the switches that depend on one turned off', async () => {
		await setRolePermission('u1', 'role-1', 'bucket.read', false);
		expect(changed(revokeRoleActions)).toEqual([
			['bucket', ['read']],
			['bucket', ['update']],
			['bucket', ['delete']]
		]);
	});

	it('saves contact importing with contact creation', async () => {
		await setRolePermission('u1', 'role-1', 'contact.create', true);
		expect(changed(grantRoleActions).map(([type]) => type)).toEqual(['contact', 'contact_import']);
	});

	it('refuses an unknown switch', async () => {
		await expect(setRolePermission('u1', 'role-1', '*', true)).rejects.toMatchObject({
			status: 404
		});
	});

	it('refuses to hand out what the caller does not hold', async () => {
		holdsAction.mockResolvedValueOnce(false);
		await expect(setRolePermission('u1', 'role-1', 'bucket.read', true)).rejects.toMatchObject({
			status: 403
		});
		expect(grantRoleActions).not.toHaveBeenCalled();
	});

	it('changes nothing when the policies refuse the role', async () => {
		abacHandle('role').require.mockRejectedValueOnce({ status: 403 });
		await expect(setRolePermission('u1', 'role-1', 'bucket.read', false)).rejects.toMatchObject({
			status: 403
		});
		expect(revokeRoleActions).not.toHaveBeenCalled();
	});

	it('refuses a setting whose parent is off', async () => {
		stub({ parent: 0 });
		await expect(setRolePermission('u1', 'role-1', 'bucket.update', true)).rejects.toMatchObject({
			status: 409
		});
	});
});

describe('listRoles', () => {
	it('turns grants into switches and marks what the caller may change', async () => {
		client.query.mockImplementation(async (sql: string) => {
			if (sql.includes('FROM public.abac_grant')) {
				return {
					rows: [{ grantee_id: 'r2', resource_type: 'bucket', actions: ['bucket:read'] }]
				};
			}
			return { rows: [{ id: 'r1' }, { id: 'r2' }] };
		});
		abacHandle('role').can.mockResolvedValueOnce(false);

		const roles = await listRoles('u1', 'org-1');

		expect(roles.map((r) => [r.editable, r.permissions])).toEqual([
			[false, []],
			[true, ['bucket.read']]
		]);
	});
});

describe('reorderRoles', () => {
	beforeEach(() => {
		client.query.mockResolvedValue({ rows: [{ id: 'r1' }, { id: 'r2' }, { id: 'r3' }] });
	});

	it('asks to update each role that moves', async () => {
		await reorderRoles('u1', 'org-1', ['r1', 'r3', 'r2']);
		const checked = abacHandle('role').require.mock.calls.map((call) => call[2]);
		expect(checked).toEqual([null, 'r2', 'r3']);
		expect(client.query.mock.calls.at(-1)?.[1]).toEqual(['org-1', ['r1', 'r3', 'r2']]);
	});

	it('refuses a list that is out of date', async () => {
		await expect(reorderRoles('u1', 'org-1', ['r1', 'r1', 'r2'])).rejects.toMatchObject({
			status: 409
		});
	});
});
