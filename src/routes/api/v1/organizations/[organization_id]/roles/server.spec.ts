import { describe, it, expect, vi, beforeEach } from 'vitest';

import { GET, POST } from './+server';

const service = vi.hoisted(() => ({ listRoles: vi.fn(), createRole: vi.fn() }));
const event = {
	params: { organization_id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' },
	locals: { user: { id: 'u1' } }
} as never;

vi.mock('$lib/server/services/organizations/roles.service', () => service);

beforeEach(() => vi.clearAllMocks());

describe('organization roles', () => {
	it('lists and creates roles', async () => {
		service.listRoles.mockResolvedValue([]);
		service.createRole.mockResolvedValue({ id: 'r1' });

		expect((await GET(event)).status).toBe(200);
		expect((await POST(event)).status).toBe(201);
		expect(service.createRole).toHaveBeenCalledWith('u1', 'a1b2c3d4-e5f6-7890-abcd-ef1234567890');
	});
});
