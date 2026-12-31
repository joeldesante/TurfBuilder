import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setGrantActions } from '$lib/server/services/access/abac.service';
import { abacHandle } from '$lib/server/testing/abac.mock';
import { clearBucketAccess, getBucketAccess, setBucketPermission } from './bucket-access.service';

const { mockClient } = vi.hoisted(() => ({ mockClient: { query: vi.fn() } }));

const role = { type: 'role' as const, id: 'r1' };

vi.mock('$lib/server/services/platform/database.service', () => ({
	withOrgTransaction: vi.fn((_org: string, fn: (client: unknown) => unknown) => fn(mockClient))
}));
vi.mock('$lib/server/services/access/list-access.service', () => ({
	requireBucketOrg: vi.fn(async () => 'org')
}));

/** One role, allowed list:read across the org and denied survey:read in the bucket. */
function stub(denied: string[] = []) {
	mockClient.query.mockImplementation(async (sql: string) => {
		if (sql.startsWith('SELECT id, name, system_key')) {
			return { rows: [{ id: 'r1', name: 'Organizer', system_key: null }] };
		}
		if (sql.startsWith('SELECT grantee_type')) {
			const grant = { grantee_type: 'role', grantee_id: 'r1' };
			return {
				rows: [
					{ ...grant, bucket_id: null, actions: ['list:read'], denied: [] },
					{ ...grant, bucket_id: 'b1', actions: [], denied: ['survey:read'] }
				]
			};
		}
		if (sql.startsWith('SELECT bucket_id')) {
			return { rows: [{ bucket_id: 'b1', actions: [], denied }] };
		}
		if (sql.startsWith('SELECT 1')) return { rows: [{}], rowCount: 1 };
		return { rows: [], rowCount: 0 };
	});
}

beforeEach(() => {
	vi.clearAllMocks();
	stub();
});

describe('getBucketAccess', () => {
	it('lists what a role inherits and what the bucket sets', async () => {
		const access = await getBucketAccess('u1', 'b1');

		expect(access!.entries[0]).toMatchObject({
			name: 'Organizer',
			listed: true,
			editable: true,
			inherited: ['list.read'],
			denied: ['survey.read']
		});
	});

	it('gives nothing to someone who does not manage roles', async () => {
		abacHandle('role').can.mockResolvedValueOnce(false);

		expect(await getBucketAccess('u1', 'b1')).toBeNull();
	});
});

describe('setBucketPermission', () => {
	it('denies a permission in that bucket', async () => {
		await setBucketPermission('u1', 'b1', role, 'list.read', 'deny');

		const verbs = vi.mocked(setGrantActions).mock.calls.map((call) => call[5]);
		expect(verbs).toEqual([['read']]);
		expect(vi.mocked(setGrantActions).mock.calls[0].slice(2, 4)).toEqual([role, 'b1']);
	});

	it('asks about the role as bucket access', async () => {
		await setBucketPermission('u1', 'b1', role, 'list.read', 'deny');

		expect(abacHandle('role').require).toHaveBeenCalledWith('u1', 'org', 'r1', 'update', {
			bucket_access: true
		});
	});

	it('tells the policies what is given out, and in which bucket', async () => {
		abacHandle('permission').require.mockRejectedValueOnce({ status: 403 });

		await expect(setBucketPermission('u1', 'b1', role, 'list.read', 'allow')).rejects.toMatchObject(
			{ status: 403 }
		);
		expect(abacHandle('permission').require).toHaveBeenCalledWith('u1', 'org', null, 'change', {
			gives: ['list:read'],
			parent_denied: false,
			gives_in: 'b1'
		});
		expect(setGrantActions).not.toHaveBeenCalled();
	});

	it('refuses a permission a bucket cannot set', async () => {
		await expect(
			setBucketPermission('u1', 'b1', role, 'bucket.create', 'allow')
		).rejects.toMatchObject({ status: 404 });
	});
});

describe('clearBucketAccess', () => {
	it('tells the policies what clearing gives back', async () => {
		stub(['survey:read']);

		await clearBucketAccess('u1', 'b1', role);

		expect(abacHandle('permission').require).toHaveBeenCalledWith('u1', 'org', null, 'change', {
			gives: ['survey:read'],
			gives_in: 'b1'
		});
	});
});
