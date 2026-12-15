import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('$env/dynamic/private', () => ({
	env: { DATABASE_URL: 'postgresql://test:test@localhost/test' }
}));

// A function expression, not an arrow: the Pool mock is called with `new`.
vi.mock('pg', () => ({
	Pool: vi.fn(function () {
		return { query: vi.fn(), connect: vi.fn(), on: vi.fn(), end: vi.fn() };
	})
}));

const svc = vi.hoisted(() => ({ removeMember: vi.fn() }));
vi.mock('$lib/server/services/organizations/members.service', () => svc);

import { DELETE } from './+server';

const MEMBER = 'c1b2c3d4-e5f6-7890-abcd-ef1234567890';

beforeEach(() => vi.clearAllMocks());

describe('DELETE /api/v1/members/[member_id]', () => {
	it('answers 401 when signed out', async () => {
		await expect(
			DELETE({ params: { member_id: MEMBER }, locals: {} } as never)
		).rejects.toMatchObject({ status: 401 });
	});

	it('answers 400 for a member id that is not a uuid', async () => {
		await expect(
			DELETE({ params: { member_id: 'x' }, locals: { user: { id: 'u1' } } } as never)
		).rejects.toMatchObject({ status: 400 });
		expect(svc.removeMember).not.toHaveBeenCalled();
	});

	it('removes the member and answers 204', async () => {
		const res = await DELETE({
			params: { member_id: MEMBER },
			locals: { user: { id: 'u1' } }
		} as never);

		expect(res.status).toBe(204);
		expect(svc.removeMember).toHaveBeenCalledWith('u1', MEMBER);
	});
});
