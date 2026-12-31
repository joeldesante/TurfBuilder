import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
	query: vi.fn(),
	requireActiveMembership: vi.fn()
}));

vi.mock('$lib/server/services/platform/database.service', () => ({
	withOrgTransaction: (_orgId: string, run: (client: unknown) => unknown) =>
		run({ query: mocks.query })
}));
vi.mock('$lib/server/services/access/list-access.service', () => ({
	requireActiveMembership: mocks.requireActiveMembership
}));
vi.mock('$lib/server/utils/logger.util', () => ({ logger: { info: vi.fn() } }));

import { deleteContacts, exportContacts } from './contact-bulk.service';
import { abacHandle } from '$lib/server/testing/abac.mock';

const ORG = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

const byIds = { all: false as const, ids: [A, B] };
const allBut = {
	all: true as const,
	schemaId: null,
	search: 'main',
	filters: null,
	excludedIds: [B]
};

beforeEach(() => {
	vi.clearAllMocks();
	mocks.query.mockResolvedValue({ rows: [] });
});

describe('deleteContacts', () => {
	it('checks contact delete, closes the named contacts and retires their addresses', async () => {
		mocks.query.mockResolvedValueOnce({ rows: [{ address_entity_id: 'addr' }] });

		await expect(deleteContacts('u1', ORG, byIds)).resolves.toEqual({ deleted: 1 });

		expect(abacHandle('contact').require).toHaveBeenCalledWith('u1', ORG, null, 'delete');
		const [sql, params] = mocks.query.mock.calls[0];
		expect(sql).toContain('c.entity_id = ANY(');
		expect(params).toContainEqual([A, B]);
		expect(mocks.query.mock.calls[1][0]).toContain('UPDATE universe.org_address');
		expect(mocks.query.mock.calls[1][1]).toEqual([ORG, ['addr']]);
	});

	it('applies the search and leaves out the unticked ones for all matching', async () => {
		await expect(deleteContacts('u1', ORG, allBut)).resolves.toEqual({ deleted: 0 });

		const [sql, params] = mocks.query.mock.calls[0];
		expect(sql).toContain('ILIKE');
		expect(sql).toContain('c.entity_id <> ALL(');
		expect(params).toEqual(expect.arrayContaining(['%main%', [B], ORG]));
		expect(mocks.query).toHaveBeenCalledTimes(1);
	});
});

describe('exportContacts', () => {
	it('writes one column per field name, then the address', async () => {
		const row = {
			schema_id: 's1',
			schema_name: 'Voter',
			identifier: 'Ada',
			metadata: { f1: 'Ada', f2: false },
			address_line_1: '1 Main St',
			address_line_2: null,
			city: 'Arlington',
			state_or_region: 'VA',
			postal_code: '22201',
			country_code: 'US',
			latitude: 38.9,
			longitude: -77.1
		};
		mocks.query.mockResolvedValueOnce({ rows: [row] }).mockResolvedValueOnce({
			rows: [
				{ id: 'f1', schema_id: 's1', name: 'Name' },
				{ id: 'f2', schema_id: 's1', name: 'Member' }
			]
		});

		const csv = await exportContacts('u1', ORG, byIds);

		expect(abacHandle('contact').require).toHaveBeenCalledWith('u1', ORG, null, 'read');
		expect(csv.slice(1).split('\r\n')).toEqual([
			'Identifier,Schema,Name,Member,Latitude,Longitude,Address line 1,Address line 2,City,State or region,Postal code,Country code',
			'Ada,Voter,Ada,No,38.9,-77.1,1 Main St,,Arlington,VA,22201,US',
			''
		]);
	});
});
