import { describe, it, expect, vi, beforeEach } from 'vitest';

import { PUT, DELETE } from './+server';

const service = vi.hoisted(() => ({ setRolePermission: vi.fn() }));
const event = {
	params: { role_id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890', permission: 'bucket.read' },
	locals: { user: { id: 'u1' } }
} as never;

vi.mock('$lib/server/services/organizations/roles.service', () => service);

beforeEach(() => vi.clearAllMocks());

describe('a role permission', () => {
	it('is allowed, denied and inherited', async () => {
		const put = (effect: string) =>
			PUT({
				...(event as object),
				request: new Request('http://x', { method: 'PUT', body: JSON.stringify({ effect }) })
			} as never);

		expect((await put('allow')).status).toBe(204);
		expect((await put('deny')).status).toBe(204);
		expect((await DELETE(event)).status).toBe(204);

		expect(service.setRolePermission.mock.calls.map((call) => call[3])).toEqual([
			'allow',
			'deny',
			'inherit'
		]);
	});
});
