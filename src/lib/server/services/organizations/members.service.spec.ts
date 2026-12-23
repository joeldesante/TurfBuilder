import { describe, it, expect, vi, beforeEach } from 'vitest';
const { mockClient } = vi.hoisted(() => ({
	mockClient: { query: vi.fn(), release: vi.fn() }
}));

const { recordEvent } = vi.hoisted(() => ({
	recordEvent: vi.fn(async () => undefined)
}));

const ORG = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

const rows = [{ id: 'r1' }];

// ---------------------------------------------------------------------------
// Changing one member
// ---------------------------------------------------------------------------

const MEMBER = 'c1b2c3d4-e5f6-7890-abcd-ef1234567890';

vi.mock('$env/dynamic/private', () => ({
	env: { DATABASE_URL: 'postgresql://test:test@localhost/test' }
}));

// A function expression, not an arrow: the Pool mock is called with `new`.
vi.mock('pg', () => ({
	Pool: vi.fn(function () {
		return {
			query: mockClient.query,
			connect: vi.fn().mockResolvedValue(mockClient),
			on: vi.fn(),
			end: vi.fn()
		};
	})
}));
vi.mock('$lib/server/services/platform/activity.service', () => ({ recordEvent }));

/**
 * Answers membership, the in-org lookups, the COUNT with `total`, and
 * everything else with `rest`. `member` false makes the caller a non-member.
 */
function stub(
	total: number,
	rest: (sql: string) => unknown = () => ({ rowCount: rows.length, rows }),
	member = true,
	status: 'active' | 'suspended' | 'deleted' = 'active'
) {
	mockClient.query.mockImplementation((sql: string) => {
		// Membership with the org's status (requireActiveMembership, findInMemberOrgs).
		if (sql.includes('JOIN auth.organization o ON o.id = m.organization_id')) {
			return Promise.resolve(
				member
					? {
							rowCount: 1,
							rows: [
								{
									organization_id: ORG,
									role: 'member',
									suspended: status === 'suspended',
									deleted: status === 'deleted'
								}
							]
						}
					: { rowCount: 0, rows: [] }
			);
		}
		if (sql.includes('FROM auth.member WHERE user_id')) {
			return Promise.resolve(
				member ? { rowCount: 1, rows: [{ organization_id: ORG }] } : { rowCount: 0, rows: [] }
			);
		}
		if (sql.includes('SELECT organization_id FROM auth.member')) {
			return Promise.resolve(
				member ? { rowCount: 1, rows: [{ organization_id: ORG }] } : { rowCount: 0, rows: [] }
			);
		}
		if (sql.startsWith('SELECT 1 FROM')) return Promise.resolve({ rowCount: 1, rows: [{}] });
		if (sql.includes('COUNT(*)'))
			return Promise.resolve({ rowCount: 1, rows: [{ count: String(total) }] });
		return Promise.resolve(rest(sql));
	});
}

/** [sql, params] of the first query containing `fragment`. */
function sqlRun(fragment: string) {
	return mockClient.query.mock.calls.find((c) => String(c[0]).includes(fragment));
}

function flat(sql: unknown) {
	return String(sql).replace(/\s+/g, ' ');
}

import { listMembers, removeMember } from '$lib/server/services/organizations/members.service';
import { abacHandle } from '$lib/server/testing/abac.mock';

beforeEach(() => {
	vi.clearAllMocks();
	stub(250);
});

describe('listMembers', () => {
	it('returns the page with the total', async () => {
		expect(await listMembers('u1', ORG, 2)).toEqual({
			items: rows,
			totalCount: 250,
			page: 2,
			pageSize: 100
		});
	});

	it('answers 403 for a suspended org and reads nothing', async () => {
		stub(250, undefined, true, 'suspended');

		await expect(listMembers('u1', ORG, 1)).rejects.toMatchObject({ status: 403 });
		expect(sqlRun('LIMIT $3 OFFSET $4')).toBeUndefined();
	});

	it('answers 404 for a deleted org, as if it did not exist', async () => {
		stub(250, undefined, true, 'deleted');

		await expect(listMembers('u1', ORG, 1)).rejects.toMatchObject({ status: 404 });
	});

	it('answers 404 for a non-member', async () => {
		stub(250, undefined, false);

		await expect(listMembers('u1', ORG, 1)).rejects.toMatchObject({ status: 404 });
	});

	it('counts and pages within the org', async () => {
		await listMembers('u1', ORG, 3);

		expect(flat(sqlRun('COUNT(*)')![0])).toContain('WHERE m.organization_id = $1');
		expect(sqlRun('COUNT(*)')![1]).toEqual([ORG, null]);
		expect(sqlRun('LIMIT $3 OFFSET $4')![1]).toEqual([ORG, null, 100, 200]);
	});

	it('searches name and email, with LIKE wildcards escaped, in the count and the page alike', async () => {
		await listMembers('u1', ORG, 1, ' Ka_th% ');

		expect(sqlRun('COUNT(*)')![1]).toEqual([ORG, '%ka\\_th\\%%']);
		expect(sqlRun('LIMIT $3 OFFSET $4')![1]).toEqual([ORG, '%ka\\_th\\%%', 100, 0]);
		expect(flat(sqlRun('LIMIT $3 OFFSET $4')![0])).toContain('lower(u.email) LIKE $2');
	});

	it('clamps a page past the end', async () => {
		expect((await listMembers('u1', ORG, 99)).page).toBe(3);
	});

	it('orders with an id tiebreak, so pages cannot repeat or skip a row', async () => {
		await listMembers('u1', ORG, 1);

		expect(flat(sqlRun('LIMIT $3 OFFSET $4')![0])).toContain('ORDER BY lower(u.name), u.id LIMIT');
	});
});

/**
 * Answers the member lookup (requireMemberOrg) with a member of ORG, the
 * caller's own membership, and everything else with `rest`.
 */
function stubMember(
	rest: (sql: string, values?: unknown[]) => unknown = () => ({ rowCount: 1, rows: [] }),
	member: { user_id: string; role: string } | null = { user_id: 'u2', role: 'member' }
) {
	mockClient.query.mockImplementation((sql: string, values?: unknown[]) => {
		if (sql.includes('JOIN auth.member caller')) {
			return Promise.resolve(
				member
					? { rowCount: 1, rows: [{ organization_id: ORG, ...member }] }
					: { rowCount: 0, rows: [] }
			);
		}
		if (sql.includes('JOIN auth.organization o ON o.id = m.organization_id')) {
			return Promise.resolve({
				rowCount: 1,
				rows: [{ organization_id: ORG, role: 'member', suspended: false, deleted: false }]
			});
		}
		return Promise.resolve(rest(sql, values));
	});
}

function ran(fragment: string) {
	return mockClient.query.mock.calls.some((c) => String(c[0]).includes(fragment));
}

describe('removeMember', () => {
	it('refuses to let staff remove themselves', async () => {
		stubMember(undefined, { user_id: 'u1', role: 'member' });

		await expect(removeMember('u1', MEMBER)).rejects.toMatchObject({ status: 400 });
		expect(ran('DELETE FROM auth.member')).toBe(false);
	});

	it('refuses to remove the only owner', async () => {
		stubMember(
			(sql) =>
				sql.includes('FOR UPDATE')
					? { rowCount: 1, rows: [{ id: MEMBER }] }
					: { rowCount: 0, rows: [] },
			{
				user_id: 'u2',
				role: 'owner'
			}
		);

		await expect(removeMember('u1', MEMBER)).rejects.toMatchObject({ status: 409 });
		expect(ran('DELETE FROM auth.member')).toBe(false);
	});

	it('removes the membership and records that they left', async () => {
		stubMember();

		await removeMember('u1', MEMBER);

		expect(ran('DELETE FROM auth.member WHERE id')).toBe(true);
		expect(recordEvent).toHaveBeenCalledWith('member.left', {
			userId: 'u2',
			orgId: ORG,
			metadata: { removedBy: 'u1' }
		});
	});
});

describe('access', () => {
	it('listMembers checks member read on the type', async () => {
		stub(1);
		await listMembers('u1', ORG, 1);

		expect(abacHandle('member').require).toHaveBeenCalledWith('u1', ORG, null, 'read');
	});
});
