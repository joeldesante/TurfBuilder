import { describe, it, expect, vi, beforeEach } from 'vitest';
const { mockClient } = vi.hoisted(() => ({
	mockClient: { query: vi.fn(), release: vi.fn() }
}));

const ORG = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

const TURF = 'b1b2c3d4-e5f6-7890-abcd-ef1234567890';

const DOOR = 'c1b2c3d4-e5f6-7890-abcd-ef1234567890';

const ENTITY = 'd1b2c3d4-e5f6-7890-abcd-ef1234567890';

const LOCATION = { name: 'Shop', latitude: 1, longitude: 2 } as never;

vi.mock('$env/dynamic/private', () => ({
	env: { DATABASE_URL: 'postgresql://test:test@localhost/test' }
}));

// A function expression, not an arrow: the Pool mock is called with `new`.
vi.mock('pg', () => ({
	Pool: vi.fn(function () {
		return {
			query: mockClient.query,
			connect: vi.fn().mockResolvedValue(mockClient),
			on: vi.fn(),
			end: vi.fn()
		};
	})
}));

import { abacHandle } from '$lib/server/testing/abac.mock';
import {
	requireTurfMembership,
	getTurfMap,
	listDoorStatuses,
	getDoor,
	recordVisit,
	suggestLocation,
	updateSuggestedLocation,
	withdrawSuggestedLocation,
	proposeLocationEdit
} from '$lib/server/services/canvassing/canvass.service';

/** Finds the org, the turf and the door's turf; answers everything else with no rows. */
function stub() {
	mockClient.query.mockImplementation((sql: string) => {
		if (sql.includes('FROM auth.member')) {
			return Promise.resolve({ rowCount: 1, rows: [{ organization_id: ORG }] });
		}
		if (sql.includes('SELECT 1 FROM universe.turf WHERE'))
			return Promise.resolve({ rowCount: 1, rows: [{}] });
		if (sql.includes('SELECT turf_id FROM universe.turf_location')) {
			return Promise.resolve({ rowCount: 1, rows: [{ turf_id: TURF }] });
		}
		return Promise.resolve({ rowCount: 0, rows: [] });
	});
}

beforeEach(() => {
	vi.clearAllMocks();
	stub();
});

describe('access', () => {
	it.each([
		['requireTurfMembership', () => requireTurfMembership('u1', TURF), 'read'],
		['getTurfMap', () => getTurfMap('u1', TURF), 'read'],
		['listDoorStatuses', () => listDoorStatuses('u1', TURF), 'read'],
		['getDoor', () => getDoor('u1', DOOR), 'read'],
		[
			'recordVisit',
			() => recordVisit('u1', DOOR, { contactStatus: 'not_home', questions: [] } as never),
			'canvass'
		],
		['suggestLocation', () => suggestLocation('u1', TURF, LOCATION), 'canvass'],
		['updateSuggestedLocation', () => updateSuggestedLocation('u1', TURF, ENTITY, {}), 'canvass'],
		['withdrawSuggestedLocation', () => withdrawSuggestedLocation('u1', TURF, ENTITY), 'canvass'],
		[
			'proposeLocationEdit',
			() => proposeLocationEdit('u1', DOOR, { note: 'Wrong door' } as never),
			'canvass'
		]
	])('%s checks turf %s on the turf', async (_name, run, verb) => {
		// Most of these go on to fail on the empty stub; only the check matters here.
		await run().catch(() => {});

		expect(abacHandle('turf').require).toHaveBeenCalledWith('u1', ORG, TURF, verb);
	});

	it('records nothing when the check fails', async () => {
		abacHandle('turf').require.mockRejectedValueOnce(new Error('denied'));

		await expect(
			recordVisit('u1', DOOR, { contactStatus: 'contacted', questions: [] } as never)
		).rejects.toThrow('denied');
		expect(
			mockClient.query.mock.calls.some((c) => String(c[0]).includes('turf_location_attempt'))
		).toBe(false);
	});
});
