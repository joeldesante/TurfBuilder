import { describe, it, expect, vi, beforeEach } from 'vitest';

const m = vi.hoisted(() => ({
	client: { query: vi.fn() },
	requireActiveMembership: vi.fn(async () => ({ role: 'member' }))
}));
const ORG = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

vi.mock('$lib/server/services/platform/database.service', () => ({
	withOrgTransaction: async (_org: string, fn: (c: unknown) => unknown) => fn(m.client)
}));
vi.mock('$lib/server/services/access/list-access.service', () => ({
	requireActiveMembership: m.requireActiveMembership
}));

import { abacHandle } from '$lib/server/testing/abac.mock';
import { joinTurfByCode } from '$lib/server/services/lists/turfs.service';

beforeEach(() => {
	vi.clearAllMocks();
	m.client.query.mockImplementation(async (sql: string) =>
		sql.includes('FROM universe.turf')
			? { rowCount: 1, rows: [{ id: 't1' }] }
			: { rowCount: 1, rows: [] }
	);
});

describe('joinTurfByCode', () => {
	it('answers for non-members before reading any turf', async () => {
		m.requireActiveMembership.mockRejectedValueOnce(
			Object.assign(new Error('nope'), { status: 404 })
		);

		await expect(joinTurfByCode('u1', ORG, 'ABC123')).rejects.toMatchObject({ status: 404 });
		expect(m.client.query).not.toHaveBeenCalled();
	});

	it('answers 404 for a code no turf in the org has, and joins nothing', async () => {
		m.client.query.mockResolvedValue({ rowCount: 0, rows: [] });

		await expect(joinTurfByCode('u1', ORG, 'ABC123')).rejects.toMatchObject({ status: 404 });
		expect(m.client.query.mock.calls.some((c) => String(c[0]).includes('INSERT'))).toBe(false);
	});

	it('looks the code up in the org and no longer writes turf_user', async () => {
		expect(await joinTurfByCode('u1', ORG, 'ABC123')).toEqual({ id: 't1' });

		expect(m.client.query.mock.calls[0][1]).toEqual(['ABC123', ORG]);
		expect(m.client.query.mock.calls.some((c) => String(c[0]).includes('turf_user'))).toBe(false);
	});

	it('grants the caller read and canvass on the turf and nothing on its survey', async () => {
		m.client.query.mockImplementation(async (sql: string) =>
			sql.includes('FROM universe.turf')
				? { rowCount: 1, rows: [{ id: 't1', survey_id: 's1' }] }
				: { rowCount: 1, rows: [] }
		);

		await joinTurfByCode('u1', ORG, 'ABC123');

		const caller = { type: 'user', id: 'u1' };
		expect(abacHandle('turf').grant).toHaveBeenCalledWith(m.client, ORG, 't1', caller, [
			'read',
			'canvass'
		]);
		// turfs.service declares no survey handle, so this is the only grant it can make.
		expect(abacHandle('turf').grant).toHaveBeenCalledTimes(1);
	});
});
