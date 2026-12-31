// getDashboard's access check and bucket lookup. The queries themselves are
// covered in dashboard.service.spec.ts.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const m = vi.hoisted(() => ({
	client: { query: vi.fn(async () => ({ rows: [{}] })) },
	findBucketBySlug: vi.fn()
}));
const ORG = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

vi.mock('$lib/server/services/platform/database.service', () => ({
	withOrgTransaction: async (_org: string, fn: (c: unknown) => unknown) => fn(m.client)
}));
vi.mock('$lib/server/services/contacts/buckets.service', () => ({
	findBucketBySlug: m.findBucketBySlug
}));

vi.mock('$lib/server/services/access/list-access.service', () => ({
	requireActiveMembership: vi.fn()
}));
import { abacHandle } from '$lib/server/testing/abac.mock';
import { getDashboard } from '$lib/server/services/reporting/dashboard.service';

beforeEach(() => {
	vi.clearAllMocks();
});

describe('getDashboard', () => {
	it('covers the whole universe without a bucket', async () => {
		const dashboard = await getDashboard('u1', ORG, null, 'all');

		expect(m.findBucketBySlug).not.toHaveBeenCalled();
		expect(dashboard).toHaveProperty('progress');
		expect(dashboard).toHaveProperty('points');
	});

	it('looks the bucket up by slug in the org', async () => {
		m.findBucketBySlug.mockResolvedValue(null);

		await getDashboard('u1', ORG, 'voters', '30d');

		expect(m.findBucketBySlug).toHaveBeenCalledWith(m.client, ORG, 'voters');
	});

	it('is empty, and reads nothing, without location read', async () => {
		abacHandle('location').can.mockResolvedValueOnce(false);

		await expect(getDashboard('u1', ORG, null, 'all')).resolves.toEqual({
			progress: null,
			points: []
		});
		expect(abacHandle('location').can).toHaveBeenCalledWith('u1', ORG, null, 'read');
		expect(m.client.query).not.toHaveBeenCalled();
	});

	it('checks bucket read on a named bucket', async () => {
		m.findBucketBySlug.mockResolvedValue({ id: 'b1', filters: {} });

		await getDashboard('u1', ORG, 'voters', '30d').catch(() => {});

		expect(abacHandle('bucket').require).toHaveBeenCalledWith('u1', ORG, 'b1', 'read');
	});
});
