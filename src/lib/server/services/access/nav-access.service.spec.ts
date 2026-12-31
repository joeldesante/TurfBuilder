import { describe, it, expect } from 'vitest';
import { holdsAction } from '$lib/server/testing/abac.mock';
import { getNavAccess } from './nav-access.service';

describe('getNavAccess', () => {
	it('offers a link only when every action its page needs is held', async () => {
		const held = ['location:read', 'script:read'];
		holdsAction.mockImplementation((async (
			_user: string,
			_org: string,
			type: string,
			verb: string
		) => held.includes(`${type}:${verb}`)) as never);

		const access = await getNavAccess('u1', 'org-1');

		expect(access.locations).toBe(true);
		expect(access.scripts).toBe(true);
		expect(access.dashboard).toBe(false);
		expect(access.roles).toBe(false);
	});
});
