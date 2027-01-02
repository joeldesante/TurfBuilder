import { describe, it, expect, vi, beforeEach } from 'vitest';

const svc = vi.hoisted(() => ({
	listMembers: vi.fn(),
	listInviteLinks: vi.fn()
}));
const ORG_ID = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

const locals = {
	user: { id: 'u1' },
	organization: { id: ORG_ID }
};
vi.mock('$lib/server/services/organizations/members.service', () => ({
	listMembers: svc.listMembers
}));
vi.mock('$lib/server/services/organizations/invite-links.service', () => ({
	listInviteLinks: svc.listInviteLinks
}));

import { load } from './+page.server';

function event(page?: string) {
	const url = new URL('https://x/o/acme/s/members');
	if (page !== undefined) url.searchParams.set('page', page);
	return { locals, url } as unknown as Parameters<typeof load>[0];
}

beforeEach(() => {
	vi.clearAllMocks();
	svc.listMembers.mockResolvedValue({ items: [], totalCount: 0, page: 1, pageSize: 100 });
	svc.listInviteLinks.mockResolvedValue({ links: [{ id: 'l1' }], slugInviteEnabled: true });
});

describe('members page load', () => {
	it('returns the page of members and the paging', async () => {
		const members = [{ id: 'u1', name: 'Alice', member_id: 'm1' }];
		svc.listMembers.mockResolvedValue({ items: members, totalCount: 250, page: 3, pageSize: 100 });

		const result = await load(event('3'));

		expect(svc.listMembers).toHaveBeenCalledWith('u1', ORG_ID, 3, '', 'name');
		expect(result).toMatchObject({ members, totalCount: 250, page: 3, pageSize: 100 });
	});

	it('loads the invite links', async () => {
		const result = await load(event());

		expect(svc.listInviteLinks).toHaveBeenCalledWith('u1', ORG_ID);
		expect(result).toMatchObject({ inviteLinks: [{ id: 'l1' }], slugInviteEnabled: true });
	});

	it('passes the search and a known sort on', async () => {
		const url = new URL('https://x/o/acme/s/members?q=%20al%20&sort=newest&page=2');
		await load({ locals, url } as unknown as Parameters<typeof load>[0]);

		expect(svc.listMembers).toHaveBeenCalledWith('u1', ORG_ID, 2, 'al', 'newest');
	});
});
