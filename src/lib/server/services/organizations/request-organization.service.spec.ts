import { describe, it, expect, vi, beforeEach } from 'vitest';

const m = vi.hoisted(() => ({
	pool: { query: vi.fn() },
	client: { query: vi.fn() }
}));

vi.mock('$lib/server/services/platform/database.service', () => ({
	POOL: m.pool,
	withOrgTransaction: async (_org: string, fn: (c: unknown) => unknown) => fn(m.client)
}));

import {
	resolveRequestOrganization,
	requireRequestOrganization
} from '$lib/server/services/organizations/request-organization.service';

const ORG = {
	id: 'org-1',
	name: 'Riverside',
	slug: 'riverside',
	suspended_at: null as Date | null
};

/** The member check answers `member`. */
function membership(member = true) {
	m.client.query.mockResolvedValue({ rowCount: member ? 1 : 0, rows: [] });
}

beforeEach(() => {
	vi.clearAllMocks();
	m.pool.query.mockResolvedValue({ rows: [ORG] });
	membership();
});

describe('resolveRequestOrganization', () => {
	it('returns the org for a member', async () => {
		expect(await resolveRequestOrganization('u1', 'riverside')).toEqual({
			id: 'org-1',
			name: 'Riverside',
			slug: 'riverside'
		});
	});

	it('returns null for an unknown or deleted slug and for a non-member', async () => {
		m.pool.query.mockResolvedValueOnce({ rows: [] });
		expect(await resolveRequestOrganization('u1', 'gone')).toBeNull();
		expect(m.pool.query.mock.calls[0][0]).toContain('deleted_at IS NULL');

		membership(false);
		expect(await resolveRequestOrganization('u1', 'riverside')).toBeNull();
	});

	it('answers 403 for a suspended org', async () => {
		m.pool.query.mockResolvedValue({ rows: [{ ...ORG, suspended_at: new Date() }] });

		await expect(resolveRequestOrganization('u1', 'riverside')).rejects.toMatchObject({
			status: 403
		});
	});
});

describe('requireRequestOrganization', () => {
	it('answers 404 for an unknown org or a non-member, and 403 for a suspended one', async () => {
		m.pool.query.mockResolvedValueOnce({ rows: [] });
		await expect(requireRequestOrganization('u1', 'org-1')).rejects.toMatchObject({ status: 404 });

		membership(false);
		await expect(requireRequestOrganization('u1', 'org-1')).rejects.toMatchObject({ status: 404 });

		m.pool.query.mockResolvedValueOnce({ rows: [{ ...ORG, suspended_at: new Date() }] });
		await expect(requireRequestOrganization('u1', 'org-1')).rejects.toMatchObject({ status: 403 });
	});

	it('returns the org for a member', async () => {
		expect(await requireRequestOrganization('u1', 'org-1')).toMatchObject({ id: 'org-1' });
	});
});
