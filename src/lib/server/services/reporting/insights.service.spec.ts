import { describe, it, expect, vi, beforeEach } from 'vitest';

const m = vi.hoisted(() => ({
	client: { query: vi.fn(async () => ({ rowCount: 1, rows: [{ people: 0, locations: 0 }] })) }
}));
const ORG = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

vi.mock('$lib/server/services/platform/database.service', () => ({
	withOrgTransaction: async (_org: string, fn: (c: unknown) => unknown) => fn(m.client)
}));
vi.mock('$lib/server/services/access/list-access.service', () => ({
	requireActiveMembership: vi.fn(async () => ({ role: 'member' })),
	requireSurveyOrg: vi.fn(async () => ORG)
}));

import { abacHandle } from '$lib/server/testing/abac.mock';
import {
	getSurveyResults,
	getUniverseStats
} from '$lib/server/services/reporting/insights.service';

beforeEach(() => {
	vi.clearAllMocks();
});

describe('access', () => {
	it('getUniverseStats checks read on every person and every location', async () => {
		await getUniverseStats('u1', ORG).catch(() => {});

		expect(abacHandle('person').require).toHaveBeenCalledWith('u1', ORG, null, 'read');
		expect(abacHandle('location').require).toHaveBeenCalledWith('u1', ORG, null, 'read');
	});

	it('getSurveyResults checks read on every response, not just the survey', async () => {
		abacHandle('response').require.mockRejectedValueOnce(new Error('denied'));

		await expect(getSurveyResults('u1', 's1', {} as never)).rejects.toThrow('denied');
		expect(abacHandle('response').require).toHaveBeenCalledWith('u1', ORG, null, 'read');
		expect(m.client.query).not.toHaveBeenCalled();
	});
});
