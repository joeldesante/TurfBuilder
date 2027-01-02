import { describe, it, expect, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ startContactExport: vi.fn(async () => ({ id: 'e1' })) }));

const ORG = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

vi.mock('$lib/server/services/contacts/contact-exports.service', () => ({
	startContactExport: mocks.startContactExport
}));

import { POST } from './+server';

describe('POST contact-exports', () => {
	it('answers 201 with the started export', async () => {
		const body = { all: true, schemaId: null, search: '', filters: null, excludedIds: [] };
		const request = new Request('http://localhost', { method: 'POST', body: JSON.stringify(body) });

		const response = await POST({
			params: { organization_id: ORG },
			locals: { user: { id: 'u1' } },
			request
		} as never);

		expect(response.status).toBe(201);
		expect(await response.json()).toEqual({ id: 'e1' });
		expect(mocks.startContactExport).toHaveBeenCalledWith('u1', ORG, body);
	});
});
