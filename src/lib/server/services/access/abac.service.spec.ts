import { describe, it, expect, vi, beforeEach } from 'vitest';

// vitest.setup.server.ts replaces this module for every other spec.
vi.unmock('$lib/server/services/access/abac.service');

vi.mock('$env/dynamic/private', () => ({
	env: { DATABASE_URL: 'postgresql://test:test@localhost/test' }
}));

const { mockClient, request } = vi.hoisted(() => ({
	mockClient: { query: vi.fn(), release: vi.fn() },
	// The current request's locals, or null for "no request" (getRequestEvent throws).
	request: { locals: null as Record<string, unknown> | null }
}));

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

vi.mock('$app/server', () => ({
	getRequestEvent: () => {
		if (!request.locals) throw new Error('Not in a request');
		return { locals: request.locals };
	}
}));

import { abacResource } from '$lib/server/services/access/abac.service';

const ORG = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
const USER = 'b1b2c3d4-e5f6-7890-abcd-ef1234567890';
const ROLE = 'c1b2c3d4-e5f6-7890-abcd-ef1234567890';
const SURVEY = 'd1b2c3d4-e5f6-7890-abcd-ef1234567890';

const surveys = abacResource('survey');

type Grant = { grantee_type: 'user' | 'role'; grantee_id: string; actions: string[] };

/** Answers the grant query with `grants` and the role query with `roleIds`. */
function stub(grants: Grant[], roleIds: string[] = []) {
	mockClient.query.mockImplementation((sql: string) => {
		if (sql.includes('FROM public.abac_grant')) return Promise.resolve({ rows: grants });
		if (sql.includes('FROM public.abac_role_member')) {
			return Promise.resolve({ rows: roleIds.map((role_id) => ({ role_id })) });
		}
		return Promise.resolve({ rows: [] });
	});
}

function queriesOf(fragment: string) {
	return mockClient.query.mock.calls.filter((c) => String(c[0]).includes(fragment));
}

beforeEach(() => {
	vi.clearAllMocks();
	request.locals = null;
	stub([]);
});

describe('require', () => {
	it('allows a user granted the action on the resource', async () => {
		stub([{ grantee_type: 'user', grantee_id: USER, actions: ['survey:update'] }]);
		await expect(surveys.require(USER, ORG, SURVEY, 'update')).resolves.toBeUndefined();
	});

	it('allows a user through a role they hold', async () => {
		stub([{ grantee_type: 'role', grantee_id: ROLE, actions: ['survey:delete'] }], [ROLE]);
		await expect(surveys.require(USER, ORG, SURVEY, 'delete')).resolves.toBeUndefined();
	});

	it('allows a grant of every action', async () => {
		stub([{ grantee_type: 'role', grantee_id: ROLE, actions: ['*'] }], [ROLE]);
		await expect(surveys.require(USER, ORG, SURVEY, 'delete')).resolves.toBeUndefined();
	});

	it('denies an action the grant does not name with 403', async () => {
		stub([{ grantee_type: 'user', grantee_id: USER, actions: ['survey:read'] }]);
		await expect(surveys.require(USER, ORG, SURVEY, 'delete')).rejects.toMatchObject({ status: 403 });
	});

	it('denies a role the user does not hold', async () => {
		stub([{ grantee_type: 'role', grantee_id: ROLE, actions: ['*'] }], []);
		await expect(surveys.require(USER, ORG, SURVEY, 'update')).rejects.toMatchObject({ status: 403 });
	});

	it('answers 404 for a denied read of one resource, so it is not revealed', async () => {
		await expect(surveys.require(USER, ORG, SURVEY, 'read')).rejects.toMatchObject({ status: 404 });
	});

	it('answers 403 for a denied type-level check', async () => {
		await expect(surveys.require(USER, ORG, null, 'create')).rejects.toMatchObject({ status: 403 });
	});

	it('reads grants on the resource, its type and every type', async () => {
		await surveys.require(USER, ORG, SURVEY, 'read').catch(() => {});
		const [sql, values] = queriesOf('FROM public.abac_grant')[0];
		expect(sql).toContain(`resource_type IN ($2, '*')`);
		expect(values).toEqual([ORG, 'survey', SURVEY]);
	});
});

describe('memo', () => {
	it('loads grants and roles once per request', async () => {
		request.locals = {};
		stub([{ grantee_type: 'user', grantee_id: USER, actions: ['*'] }]);

		await surveys.require(USER, ORG, SURVEY, 'read');
		await surveys.require(USER, ORG, SURVEY, 'update');

		expect(queriesOf('FROM public.abac_grant')).toHaveLength(1);
		expect(queriesOf('FROM public.abac_role_member')).toHaveLength(1);
	});

	it('loads every time outside a request', async () => {
		stub([{ grantee_type: 'user', grantee_id: USER, actions: ['*'] }]);

		await surveys.require(USER, ORG, SURVEY, 'read');
		await surveys.require(USER, ORG, SURVEY, 'update');

		expect(queriesOf('FROM public.abac_grant')).toHaveLength(2);
	});
});

describe('grant', () => {
	it('writes the actions for the type and forgets this request’s loads', async () => {
		request.locals = {};
		stub([{ grantee_type: 'user', grantee_id: USER, actions: ['*'] }]);
		await surveys.require(USER, ORG, SURVEY, 'read');

		await surveys.grant(mockClient as never, ORG, SURVEY, { type: 'user', id: USER }, ['read', 'update']);

		const [, values] = queriesOf('INSERT INTO public.abac_grant')[0];
		expect(values).toEqual([ORG, 'survey', SURVEY, 'user', USER, ['survey:read', 'survey:update']]);

		await surveys.require(USER, ORG, SURVEY, 'read');
		expect(queriesOf('FROM public.abac_grant')).toHaveLength(2);
	});
});
