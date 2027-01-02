import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({ deleteContacts: vi.fn() }));

const ORG = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
const body = { all: false, ids: ['11111111-1111-4111-8111-111111111111'] };

vi.mock('$lib/server/services/contacts/contact-bulk.service', () => ({
	deleteContacts: mocks.deleteContacts
}));

import { POST } from './+server';

function call(payload: unknown, locals: unknown = { user: { id: 'u1' } }) {
	const request = new Request('http://localhost', {
		method: 'POST',
		body: JSON.stringify(payload)
	});
	return Promise.resolve().then(() =>
		POST({ params: { organization_id: ORG }, locals, request } as never)
	);
}

beforeEach(() => {
	vi.clearAllMocks();
	mocks.deleteContacts.mockResolvedValue({ deleted: 1 });
});

describe('POST contact-deletions', () => {
	it('answers 401 when signed out', async () => {
		await expect(call(body, { user: null })).rejects.toMatchObject({ status: 401 });
	});

	it('answers 400 for an empty selection, and deletes nothing', async () => {
		await expect(call({ all: false, ids: [] })).rejects.toMatchObject({ status: 400 });
		expect(mocks.deleteContacts).not.toHaveBeenCalled();
	});

	it('answers how many were deleted', async () => {
		const response = await call(body);

		expect(await response.json()).toEqual({ deleted: 1 });
		expect(mocks.deleteContacts).toHaveBeenCalledWith('u1', ORG, body);
	});
});
