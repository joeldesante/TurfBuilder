import { describe, it, expect, vi } from 'vitest';

const { listRoles } = vi.hoisted(() => ({ listRoles: vi.fn(async () => []) }));
vi.mock('$lib/server/services/organizations/roles.service', () => ({ listRoles }));

import { load } from './+page.server';

describe('roles page load', () => {
	it("loads the org's roles", async () => {
		const data = await load({
			locals: { user: { id: 'u1' }, organization: { id: 'o1' } }
		} as never);

		expect(data).toEqual({ organizationId: 'o1', roles: [] });
		expect(listRoles).toHaveBeenCalledWith('u1', 'o1');
	});
});
