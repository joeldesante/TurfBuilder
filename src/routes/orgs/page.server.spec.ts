import { describe, it, expect, vi, beforeEach } from 'vitest';

const { isOrgCreationAllowed, listMyOrganizations } = vi.hoisted(() => ({
	isOrgCreationAllowed: vi.fn(),
	listMyOrganizations: vi.fn()
}));
const run = (user: { id: string } | null = { id: 'u1' }) =>
	load({ locals: { user } } as unknown as Parameters<typeof load>[0]);

vi.mock('$lib/server/services/organizations/organizations.service', () => ({
	isOrgCreationAllowed,
	listMyOrganizations
}));

import { load } from './+page.server';

beforeEach(() => vi.clearAllMocks());

describe('orgs page load', () => {
	it("returns the caller's organizations and whether they may create one", async () => {
		const organizations = [{ id: 'o1', name: 'One', slug: 'one' }];
		listMyOrganizations.mockResolvedValue(organizations);
		isOrgCreationAllowed.mockResolvedValue(true);

		expect(await run()).toEqual({ organizations, allowCreation: true });
		expect(listMyOrganizations).toHaveBeenCalledWith('u1');
	});

	it('sends a signed-out visitor to sign in', async () => {
		await expect(run(null)).rejects.toMatchObject({ location: '/auth/signin' });
		expect(listMyOrganizations).not.toHaveBeenCalled();
	});
});
