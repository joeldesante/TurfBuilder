import { describe, it, expect, vi, beforeEach } from 'vitest';

const { client } = vi.hoisted(() => ({ client: { query: vi.fn() } }));

const changed = () =>
	(setRoleActions.mock.calls as unknown as unknown[][]).map((call) => [call[3], call[4], call[5]]);

vi.mock('$lib/server/services/platform/database.service', () => ({
	withOrgTransaction: (_org: string, run: (c: typeof client) => unknown) => run(client)
}));
vi.mock('$lib/server/services/access/list-access.service', () => ({
	requireActiveMembership: vi.fn(),
	requireRoleOrg: vi.fn(async () => 'org-1'),
	requireMemberOrg: vi.fn(async () => ({ orgId: 'org-1', memberUserId: 'u2' }))
}));

import { abacHandle, holdsAction, setRoleActions } from '$lib/server/testing/abac.mock';
import {
	getRoleAbilities,
	listRoleCandidates,
	listRoleMembers,
	listRoles,
	reorderRoles,
	setRoleMember,
	setRolePermission
} from './roles.service';

/** `denied` is what the role's grants deny. */
function stub(denied: string[] = []) {
	client.query.mockImplementation(async (sql: string) => {
		if (sql.includes('SELECT actions, denied')) return { rows: [{ actions: [], denied }] };
		return { rowCount: 1, rows: [] };
	});
}

beforeEach(() => {
	vi.clearAllMocks();
	stub();
});

describe('setRolePermission', () => {
	it('allows the actions of the permission', async () => {
		await setRolePermission('u1', 'role-1', 'bucket.read', 'allow');
		expect(abacHandle('role').require).toHaveBeenCalledWith('u1', 'org-1', 'role-1', 'update');
		expect(changed()).toEqual([['bucket', ['read'], 'allow']]);
	});

	it('saves contact importing with contact creation', async () => {
		await setRolePermission('u1', 'role-1', 'contact.create', 'allow');
		expect(changed().map(([type]) => type)).toEqual(['contact', 'contact_import']);
	});

	it('refuses an unknown permission', async () => {
		await expect(setRolePermission('u1', 'role-1', '*', 'allow')).rejects.toMatchObject({
			status: 404
		});
	});

	const asked = () => abacHandle('permission').require.mock.calls.map((call) => call[4]);

	it('tells the policies what allowing gives out', async () => {
		await setRolePermission('u1', 'role-1', 'bucket.read', 'allow');
		expect(asked()).toEqual([{ gives: ['bucket:read'], parent_denied: false }]);
	});

	it('tells the policies what lifting a Deny gives back, and when a parent is denied', async () => {
		stub(['bucket:read']);
		await setRolePermission('u1', 'role-1', 'bucket.read', 'inherit');
		await setRolePermission('u1', 'role-1', 'bucket.update', 'allow');
		expect(asked()).toEqual([
			{ gives: ['bucket:read'], parent_denied: false },
			{ gives: ['bucket:update'], parent_denied: true }
		]);
	});

	it('writes nothing when the policies refuse', async () => {
		abacHandle('permission').require.mockRejectedValueOnce({ status: 403 });
		await expect(setRolePermission('u1', 'role-1', 'bucket.read', 'allow')).rejects.toMatchObject({
			status: 403
		});
		expect(setRoleActions).not.toHaveBeenCalled();
	});

	it('asks nothing about handing out when denying', async () => {
		await setRolePermission('u1', 'role-1', 'bucket.read', 'deny');
		expect(asked()).toEqual([]);
		expect(changed()).toEqual([['bucket', ['read'], 'deny']]);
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
			if (sql.includes('FROM public.abac_grant')) return { rows: [] };
			return { rows: [{ id: 'u2', name: 'Ada' }] };
		});
		const found = await listRoleMembers('u1', 'r1', 9, 'ad', 'newest');
		expect(found).toMatchObject({ totalCount: 1, page: 1 });
		expect(found.items).toEqual([expect.objectContaining({ id: 'u2', removable: true })]);
		expect(client.query.mock.calls[0][1]).toEqual(['org-1', '%ad%', 'r1']);
	});

	it('offers only those without the role whom the caller may give it to', async () => {
		client.query.mockImplementation(async (sql: string) => {
			if (sql.includes('COUNT(*)')) return { rows: [{ count: '2' }] };
			if (sql.includes('MIN(r.weight)') || sql.includes('FROM public.abac_grant')) {
				return { rows: [] };
			}
			return {
				rows: [
					{ id: 'u2', member_id: 'm2', name: 'Ada', email: 'ada@example.com' },
					{ id: 'u3', member_id: 'm3', name: 'Bo', email: 'bo@example.com' }
				]
			};
		});
		abacHandle('role').can.mockResolvedValueOnce(false);

		const found = await listRoleCandidates('u1', 'r1');

		expect(found.items).toEqual([{ member_id: 'm3', name: 'Bo', email: 'bo@example.com' }]);
		expect(client.query.mock.calls.some(([sql]) => String(sql).includes('NOT EXISTS'))).toBe(true);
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

	it('tells the policies what the role hands out', async () => {
		role(null);
		abacHandle('permission').require.mockRejectedValueOnce({ status: 403 });
		await expect(setRoleMember('u1', 'r1', 'm2', true)).rejects.toMatchObject({ status: 403 });
		expect(abacHandle('permission').require).toHaveBeenCalledWith('u1', 'org-1', null, 'change', {
			gives: ['bucket:read']
		});
		expect(wrote('INSERT')).toBe(false);
	});

	it('tells the policies when the member is the only one with the role', async () => {
		role('admin', 0);
		await setRoleMember('u1', 'r1', 'm2', false);
		expect(abacHandle('role').require).toHaveBeenLastCalledWith('u1', 'org-1', 'r1', 'assign', {
			member_weight: 3,
			sole_holder: true
		});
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
