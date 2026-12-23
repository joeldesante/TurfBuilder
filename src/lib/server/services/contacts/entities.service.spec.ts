import { describe, it, expect, vi, beforeEach } from 'vitest';

const m = vi.hoisted(() => ({
	client: { query: vi.fn() }
}));
const ORG = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

const ENTITY = 'e1b2c3d4-e5f6-7890-abcd-ef1234567890';

vi.mock('$lib/server/services/platform/database.service', () => ({
	withOrgTransaction: async (_org: string, fn: (c: unknown) => unknown) => fn(m.client)
}));
vi.mock('$lib/server/services/access/list-access.service', () => ({
	requireActiveMembership: vi.fn(async () => ({ role: 'member' }))
}));

import { abacHandle } from '$lib/server/testing/abac.mock';
import { getEntity } from '$lib/server/services/contacts/entities.service';

/** The entity is of `type`; every later query finds nothing. */
function entityOfType(type: string) {
	m.client.query.mockImplementation(async (sql: string) =>
		sql.includes('FROM universe.org_entity')
			? { rowCount: 1, rows: [{ type_slug: type }] }
			: { rowCount: 0, rows: [] }
	);
}

beforeEach(() => {
	vi.clearAllMocks();
});

describe('getEntity access', () => {
	it('checks person read on a person', async () => {
		entityOfType('person');
		await getEntity('u1', ORG, ENTITY, null).catch(() => {});

		expect(abacHandle('person').require).toHaveBeenCalledWith('u1', ORG, ENTITY, 'read');
		expect(abacHandle('location').require).not.toHaveBeenCalled();
	});

	it('checks location read on anything else', async () => {
		entityOfType('business');
		await getEntity('u1', ORG, ENTITY, null).catch(() => {});

		expect(abacHandle('location').require).toHaveBeenCalledWith('u1', ORG, ENTITY, 'read');
	});

	it('reads no record when the check fails', async () => {
		entityOfType('person');
		abacHandle('person').require.mockRejectedValueOnce(new Error('denied'));

		await expect(getEntity('u1', ORG, ENTITY, null)).rejects.toThrow('denied');
		expect(m.client.query).toHaveBeenCalledTimes(1);
	});
});
