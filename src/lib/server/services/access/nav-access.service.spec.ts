import { describe, it, expect, vi, beforeEach } from 'vitest';

const getBucketNavigation = vi.hoisted(() => vi.fn(async (): Promise<{ id: string }[]> => []));
vi.mock('$lib/server/services/contacts/buckets.service', () => ({ getBucketNavigation }));

import { holdsAction } from '$lib/server/testing/abac.mock';
import { ruleRefusal } from '$lib/server/services/access/rules.service';
import { getNavAccess } from './nav-access.service';

function holding(...held: string[]) {
	holdsAction.mockImplementation((async (
		_user: string,
		_org: string,
		type: string,
		verb: string
	) => held.includes(`${type}:${verb}`)) as never);
}

beforeEach(() => {
	getBucketNavigation.mockResolvedValue([]);
});

describe('getNavAccess', () => {
	it('offers a link only when every action its page needs is held', async () => {
		holding('location:read', 'script:read');

		const access = await getNavAccess('u1', 'org-1');

		expect(access.locations).toBe(true);
		expect(access.scripts).toBe(true);
		expect(access.dashboard).toBe(true);
		expect(access.roles).toBe(false);
	});

	it('closes the dashboard to someone with nothing on the staff side', async () => {
		holding();

		const access = await getNavAccess('u1', 'org-1');

		expect(access.dashboard).toBe(false);
		expect(ruleRefusal('staff_dashboard:open', { any_access: access.dashboard })?.status).toBe(403);
	});

	it('opens the dashboard to someone who can only reach a bucket', async () => {
		holding();
		getBucketNavigation.mockResolvedValue([{ id: 'b1' }]);

		const access = await getNavAccess('u1', 'org-1');

		expect(access.dashboard).toBe(true);
		expect(ruleRefusal('staff_dashboard:open', { any_access: access.dashboard })).toBeNull();
	});
});
