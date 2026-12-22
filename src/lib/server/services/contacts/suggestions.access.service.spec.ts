// The staff review functions' access checks. The SQL gates are covered in
// suggestions.service.spec.ts and e2e/canvass.spec.ts.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const m = vi.hoisted(() => ({
	client: { query: vi.fn(async () => ({ rowCount: 0, rows: [] })) }
}));

vi.mock('$lib/server/services/platform/database.service', () => ({
	withOrgTransaction: async (_org: string, fn: (c: unknown) => unknown) => fn(m.client)
}));
vi.mock('$lib/server/services/access/list-access.service', () => ({
	requireActiveMembership: vi.fn(async () => ({ role: 'member' })),
	requireSuggestionOrg: vi.fn(async () => ORG),
	requireLocationEditOrg: vi.fn(async () => ORG)
}));

import { abacHandle } from '$lib/server/testing/abac.mock';
import {
	listPendingReviews,
	approveSuggestion,
	rejectSuggestion,
	approveLocationEdit,
	rejectLocationEdit
} from '$lib/server/services/contacts/suggestions.service';

const ORG = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

beforeEach(() => {
	vi.clearAllMocks();
});

describe('access', () => {
	it.each([
		['listPendingReviews', () => listPendingReviews('u1', ORG), 'read'],
		['approveSuggestion', () => approveSuggestion('u1', 's1'), 'create'],
		['rejectSuggestion', () => rejectSuggestion('u1', 's1'), 'delete'],
		['approveLocationEdit', () => approveLocationEdit('u1', 'e1'), 'update'],
		['rejectLocationEdit', () => rejectLocationEdit('u1', 'e1'), 'update']
	])('%s checks location %s on the type', async (_name, run, verb) => {
		await (run as () => Promise<unknown>)().catch(() => {});

		expect(abacHandle('location').require).toHaveBeenCalledWith('u1', ORG, null, verb);
	});

	it('reviews nothing when the check fails', async () => {
		abacHandle('location').require.mockRejectedValueOnce(new Error('denied'));

		await expect(rejectSuggestion('u1', 's1')).rejects.toThrow('denied');
		expect(m.client.query).not.toHaveBeenCalled();
	});
});
