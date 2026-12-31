import { describe, it, expect, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ exportContacts: vi.fn(async () => 'A\r\n') }));

vi.mock('$lib/server/services/contacts/contact-bulk.service', () => ({
	exportContacts: mocks.exportContacts
}));

import { POST } from './+server';

const ORG = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

describe('POST contact-exports', () => {
	it('answers the CSV as a download', async () => {
		const body = { all: true, schemaId: null, search: '', filters: null, excludedIds: [] };
		const request = new Request('http://localhost', { method: 'POST', body: JSON.stringify(body) });

		const response = await POST({
			params: { organization_id: ORG },
			locals: { user: { id: 'u1' } },
			request
		} as never);

		expect(response.headers.get('content-type')).toContain('text/csv');
		expect(response.headers.get('content-disposition')).toContain('attachment');
		expect(await response.text()).toBe('A\r\n');
		expect(mocks.exportContacts).toHaveBeenCalledWith('u1', ORG, body);
	});
});
