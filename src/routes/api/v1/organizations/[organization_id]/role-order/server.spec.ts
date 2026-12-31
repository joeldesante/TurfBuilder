import { describe, it, expect, vi, beforeEach } from 'vitest';

import { PUT } from './+server';

const service = vi.hoisted(() => ({ reorderRoles: vi.fn() }));
const event = (body: unknown) =>
	({
		params: { organization_id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' },
		locals: { user: { id: 'u1' } },
		request: new Request('http://x', { method: 'PUT', body: JSON.stringify(body) })
	}) as never;

vi.mock('$lib/server/services/organizations/roles.service', () => service);

beforeEach(() => vi.clearAllMocks());

describe('role order', () => {
	it('saves the order', async () => {
		expect((await PUT(event({ role_ids: ['a1b2c3d4-e5f6-7890-abcd-ef1234567890'] }))).status).toBe(
			204
		);
		expect(service.reorderRoles).toHaveBeenCalledWith(
			'u1',
			'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
			['a1b2c3d4-e5f6-7890-abcd-ef1234567890']
		);
	});

	it('refuses a body that is not a list of ids', async () => {
		await expect(PUT(event({ role_ids: ['nope'] }))).rejects.toMatchObject({ status: 400 });
	});
});
