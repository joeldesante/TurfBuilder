import { describe, it, expect, vi, beforeEach } from 'vitest';

const { client } = vi.hoisted(() => ({ client: { query: vi.fn() } }));

const changed = (mock: typeof grantRoleActions) =>
	(mock.mock.calls as unknown as unknown[][]).map((call) => [call[3], call[4]]);

vi.mock('$lib/server/services/platform/database.service', () => ({
	withOrgTransaction: (_org: string, run: (c: typeof client) => unknown) => run(client)
}));
vi.mock('$lib/server/services/access/list-access.service', () => ({
	requireActiveMembership: vi.fn(),
	requireRoleOrg: vi.fn(async () => 'org-1'),
	requireMemberOrg: vi.fn(async () => ({ orgId: 'org-1', memberUserId: 'u2' }))
}));

import {
	abacHandle,
	grantRoleActions,
	holdsAction,
	revokeRoleActions
} from '$lib/server/testing/abac.mock';
import {
	getRoleAbilities,
	listRoleMembers,
	listRoles,
	reorderRoles,
	setRoleMember,
	setRolePermission
} from './roles.service';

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

describe('the admin role', () => {
	it('shows every switch on', async () => {
		client.query.mockImplementation(async (sql: string) => {
			if (sql.includes('FROM public.abac_grant')) {
				return { rows: [{ grantee_id: 'r1', resource_type: '*', actions: ['*'] }] };
			}
			return { rows: [{ id: 'r1', system_key: 'admin' }] };
		});
		const [admin] = await listRoles('u1', 'org-1');
		expect(admin.permissions).toContain('role.manage');
		expect(admin.permissions).toContain('bucket.read');
	});
});

describe('listRoleMembers', () => {
	it('narrows the members query to the role and says who can be removed', async () => {
		client.query.mockImplementation(async (sql: string) => {
			if (sql.includes('COUNT(*)')) return { rows: [{ count: '1' }] };
			if (sql.includes('MIN(r.weight)')) return { rows: [{ user_id: 'u2', weight: 2 }] };
			return { rows: [{ id: 'u2', name: 'Ada' }] };
		});
		const found = await listRoleMembers('u1', 'r1', 9, 'ad', 'newest');
		expect(found).toMatchObject({ totalCount: 1, page: 1 });
		expect(found.items).toEqual([expect.objectContaining({ id: 'u2', removable: true })]);
		expect(client.query.mock.calls[0][1]).toEqual(['org-1', '%ad%', 'r1']);
	});

	it('needs permission to view members', async () => {
		abacHandle('member').require.mockRejectedValueOnce({ status: 403 });
		await expect(listRoleMembers('u1', 'r1', 1)).rejects.toMatchObject({ status: 403 });
		expect(client.query).not.toHaveBeenCalled();
	});
});

describe('getRoleAbilities', () => {
	it('offers only the switches the caller holds', async () => {
		holdsAction.mockResolvedValueOnce(false);
		const { canCreate, grantable } = await getRoleAbilities('u1', 'org-1');
		expect(canCreate).toBe(true);
		expect(grantable).not.toContain('bucket.create');
		expect(grantable).toContain('bucket.read');
	});
});

describe('setRoleMember', () => {
	/** The role asked about has `key`; `others` people besides the member hold it. */
	function role(key: string | null, others = 1) {
		client.query.mockImplementation(async (sql: string) => {
			if (sql.includes('FOR UPDATE')) return { rows: [{ system_key: key }] };
			if (sql.includes('SELECT 1 FROM public.abac_role_member')) {
				return { rowCount: others, rows: [] };
			}
			if (sql.includes('FROM public.abac_grant')) {
				return { rows: [{ resource_type: 'bucket', actions: ['bucket:read'] }] };
			}
			return { rows: [{ id: 'r0', weight: 3, system_key: null }] };
		});
	}
	const wrote = (verb: string) =>
		client.query.mock.calls.some((c) => String(c[0]).startsWith(verb));

	it('assigns a role, telling the policies how high the member ranks', async () => {
		role(null);
		await setRoleMember('u1', 'r1', 'm2', true);
		expect(abacHandle('role').require).toHaveBeenCalledWith('u1', 'org-1', 'r1', 'assign', {
			member_weight: 3
		});
		expect(wrote('INSERT')).toBe(true);
	});

	it('refuses a role that grants more than the caller holds', async () => {
		role(null);
		holdsAction.mockResolvedValueOnce(false);
		await expect(setRoleMember('u1', 'r1', 'm2', true)).rejects.toMatchObject({ status: 403 });
		expect(wrote('INSERT')).toBe(false);
	});

	it('keeps the last administrator', async () => {
		role('admin', 0);
		await expect(setRoleMember('u1', 'r1', 'm2', false)).rejects.toMatchObject({ status: 409 });
		expect(wrote('DELETE')).toBe(false);
	});

	it('never assigns the everyone role', async () => {
		role('everyone');
		await expect(setRoleMember('u1', 'r1', 'm2', true)).rejects.toMatchObject({ status: 404 });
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
		expect(checked).toEqual([null, 'r3', 'r2']);
		expect(client.query.mock.calls.at(-1)?.[1]).toEqual(['org-1', ['r1', 'r3', 'r2']]);
	});

	it('tells the policies where each role would move to', async () => {
		client.query.mockResolvedValue({
			rows: [
				{ id: 'r1', weight: 2 },
				{ id: 'r2', weight: 5 },
				{ id: 'r3', weight: 9 }
			]
		});
		await reorderRoles('u1', 'org-1', ['r1', 'r3', 'r2']);
		expect(abacHandle('role').require).toHaveBeenCalledWith('u1', 'org-1', 'r3', 'update', {
			new_weight: 5
		});
	});

	it('refuses a list that is out of date', async () => {
		await expect(reorderRoles('u1', 'org-1', ['r1', 'r1', 'r2'])).rejects.toMatchObject({
			status: 409
		});
	});
});
