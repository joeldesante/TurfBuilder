import { describe, it, expect, vi } from 'vitest';

import { GET } from './+server';

const service = vi.hoisted(() => ({ listRoleMembers: vi.fn(async () => ({ items: [] })) }));
const id = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

vi.mock('$lib/server/services/organizations/roles.service', () => service);

describe('the members of a role', () => {
	it('returns the requested page', async () => {
		const response = await GET({
			params: { role_id: id },
			locals: { user: { id: 'u1' } },
			url: new URL('http://x?page=2')
		} as never);
		expect(await response.json()).toEqual({ items: [] });
		expect(service.listRoleMembers).toHaveBeenCalledWith('u1', id, 2, undefined, undefined);
	});
});
