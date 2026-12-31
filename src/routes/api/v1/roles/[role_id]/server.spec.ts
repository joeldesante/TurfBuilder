import { describe, it, expect, vi, beforeEach } from 'vitest';

import { PATCH, DELETE } from './+server';

const service = vi.hoisted(() => ({ updateRole: vi.fn(), deleteRole: vi.fn() }));
const event = (body?: unknown) =>
	({
		params: { role_id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' },
		locals: { user: { id: 'u1' } },
		request: new Request('http://x', { method: 'PATCH', body: JSON.stringify(body) })
	}) as never;

vi.mock('$lib/server/services/organizations/roles.service', () => service);

beforeEach(() => vi.clearAllMocks());

describe('a role', () => {
	it('is renamed and deleted', async () => {
		expect((await PATCH(event({ name: ' Lead ' }))).status).toBe(204);
		expect((await DELETE(event())).status).toBe(204);
		expect(service.updateRole).toHaveBeenCalledWith('u1', 'a1b2c3d4-e5f6-7890-abcd-ef1234567890', {
			name: 'Lead'
		});
		expect(service.deleteRole).toHaveBeenCalledWith('u1', 'a1b2c3d4-e5f6-7890-abcd-ef1234567890');
	});

	it('refuses an empty name', async () => {
		await expect(PATCH(event({ name: ' ' }))).rejects.toMatchObject({ status: 400 });
	});
});
