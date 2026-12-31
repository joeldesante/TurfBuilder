import { describe, it, expect, vi, beforeEach } from 'vitest';

const { client } = vi.hoisted(() => ({ client: { query: vi.fn() } }));

vi.mock('$lib/server/services/platform/database.service', () => ({
	withOrgTransaction: (_org: string, run: (c: typeof client) => unknown) => run(client)
}));
vi.mock('$lib/server/services/access/list-access.service', () => ({
	requireActiveMembership: vi.fn(),
	requireMemberOrg: vi.fn()
}));
vi.mock('$lib/server/services/platform/activity.service', () => ({ recordEvent: vi.fn() }));

import { abacHandle } from '$lib/server/testing/abac.mock';
import { getMember } from './members.service';

beforeEach(() => {
	vi.clearAllMocks();
	client.query.mockImplementation(async (sql: string) => {
		if (sql.includes('FROM auth.member m')) return { rows: [{ member_id: 'm1', user_id: 'u2' }] };
		return { rows: [] };
	});
});

const ran = (table: string) => client.query.mock.calls.some((c) => String(c[0]).includes(table));

describe('getMember', () => {
	it('leaves out roles and turfs for someone who may not view them', async () => {
		abacHandle('role').can.mockResolvedValueOnce(false);
		abacHandle('turf').can.mockResolvedValueOnce(false);
		const member = await getMember('u1', 'org-1', 'm1');
		expect(member.roles).toBeNull();
		expect(member.canvassing.turfs).toBeNull();
		expect(ran('abac_role_member')).toBe(false);
		expect(ran('universe.turf_user')).toBe(false);
	});

	it('does not let people remove themselves', async () => {
		expect((await getMember('u2', 'org-1', 'm1')).removable).toBe(false);
		expect((await getMember('u1', 'org-1', 'm1')).removable).toBe(true);
	});

	it('404s for someone who is not in the org', async () => {
		client.query.mockResolvedValue({ rows: [] });
		await expect(getMember('u1', 'org-1', 'm1')).rejects.toMatchObject({ status: 404 });
	});
});
