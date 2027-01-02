import { describe, it, expect, vi, beforeEach } from 'vitest';
const { mockClient, request } = vi.hoisted(() => ({
	mockClient: { query: vi.fn(), release: vi.fn() },
	// The current request's locals, or null for "no request" (getRequestEvent throws).
	request: { locals: null as Record<string, unknown> | null }
}));

const ORG = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

const USER = 'b1b2c3d4-e5f6-7890-abcd-ef1234567890';

const ROLE = 'c1b2c3d4-e5f6-7890-abcd-ef1234567890';

const SURVEY = 'd1b2c3d4-e5f6-7890-abcd-ef1234567890';

const TURF = 'e1b2c3d4-e5f6-7890-abcd-ef1234567890';

const surveys = abacResource('survey');

const turfs = abacResource<'canvass'>('turf');

const lists = abacResource('list');

const settings = abacSystemResource('system_setting');

const LIST = 'f1b2c3d4-e5f6-7890-abcd-ef1234567890';

// vitest.setup.server.ts replaces this module for every other spec.
vi.unmock('$lib/server/services/access/abac.service');

vi.mock('$env/dynamic/private', () => ({
	env: { DATABASE_URL: 'postgresql://test:test@localhost/test' }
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

import {
	abacResource,
	abacSystemResource,
	isActionAllowed,
	loadAbacPolicies
} from '$lib/server/services/access/abac.service';
import {
	AbacResource,
	AbacResourceGrantee,
	AbacSubject
} from '$lib/server/types/abac-entities.types';
import type { AbacGrantRow, Grant } from '$lib/server/types/abac.types';

/** Grant rows as the database returns them: each says which type it is about. */
function typed(rows: unknown[]) {
	return rows.map((row) => ({ resource_type: '*', ...(row as object) }));
}

/**
 * Answers the grant query with `grants`, the role query with `roleIds`, and
 * the turf or list attribute query with `expired` (no row when undefined).
 */
function stub(grants: Grant[], roleIds: string[] = [], expired?: boolean) {
	mockClient.query.mockImplementation((sql: string) => {
		if (sql.includes('FROM public.abac_grant')) return Promise.resolve({ rows: typed(grants) });
		if (sql.includes('FROM public.abac_role_member')) {
			return Promise.resolve({ rows: roleIds.map((role_id) => ({ role_id })) });
		}
		if (sql.includes('FROM universe.turf') || sql.includes('FROM universe.list')) {
			return Promise.resolve({ rows: expired === undefined ? [] : [{ expired }] });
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
		await expect(surveys.require(USER, ORG, SURVEY, 'delete')).rejects.toMatchObject({
			status: 403
		});
	});

	it('denies a role the user does not hold', async () => {
		stub([{ grantee_type: 'role', grantee_id: ROLE, actions: ['*'] }], []);
		await expect(surveys.require(USER, ORG, SURVEY, 'update')).rejects.toMatchObject({
			status: 403
		});
	});

	it('answers 404 for a denied read of one resource, so it is not revealed', async () => {
		await expect(surveys.require(USER, ORG, SURVEY, 'read')).rejects.toMatchObject({ status: 404 });
	});

	it('answers 403 for a denied type-level check', async () => {
		await expect(surveys.require(USER, ORG, null, 'create')).rejects.toMatchObject({ status: 403 });
	});

	it('reads only the grants to the user and the roles they hold', async () => {
		stub([], [ROLE]);
		await surveys.require(USER, ORG, SURVEY, 'read').catch(() => {});
		const [sql, values] = queriesOf('FROM public.abac_grant')[0];
		expect(sql).toContain(`grantee_type = 'user' AND grantee_id = $2`);
		expect(values).toEqual([ORG, USER, [ROLE]]);
	});

	const granted = (about: Partial<AbacGrantRow>) =>
		({
			resource_type: 'survey',
			grantee_type: 'user',
			grantee_id: USER,
			actions: ['survey:update'],
			...about
		}) as Grant;

	it.each([
		['its type', {}, true],
		['every type', { resource_type: '*' }, true],
		['the resource', { resource_id: SURVEY }, true],
		['another type', { resource_type: 'list' }, false],
		['another resource', { resource_id: LIST }, false],
		['a bucket it is not in', { bucket_id: LIST }, false]
	])('counts a grant on %s: %o', async (_name, about, expected) => {
		stub([granted(about)]);
		expect(await surveys.can(USER, ORG, SURVEY, 'update')).toBe(expected);
	});

	it('matches an id written in capitals, as a URL may have it', async () => {
		stub([granted({ resource_id: SURVEY })]);
		expect(await surveys.can(USER, ORG, SURVEY.toUpperCase(), 'update')).toBe(true);
	});
});

describe('rank over several roles', () => {
	const ADMIN_ISH = 'a2b2c3d4-e5f6-7890-abcd-ef1234567890';

	/** The user holds roles of weight 5 and 2, plus 'everyone'; the role asked about is `weight`. */
	function holds(weight: number) {
		mockClient.query.mockImplementation(async (sql: string) => {
			if (sql.includes('FROM public.abac_grant')) {
				return {
					rows: typed([{ grantee_type: 'role', grantee_id: ROLE, actions: ['role:update'] }])
				};
			}
			if (sql.includes('FROM public.abac_role_member')) {
				return {
					rows: [
						{ role_id: ROLE, weight: 5, system_key: null },
						{ role_id: ADMIN_ISH, weight: 2, system_key: null },
						{ role_id: SURVEY, weight: 0, system_key: 'everyone' }
					]
				};
			}
			if (sql.includes('FROM public.abac_role')) {
				return { rows: [{ weight, built_in: false }] };
			}
			return { rows: [] };
		});
	}

	it('uses the most senior role held, and never everyone', async () => {
		holds(2);
		await expect(abacResource('role').require(USER, ORG, LIST, 'update')).resolves.toBeUndefined();

		holds(1);
		await expect(abacResource('role').require(USER, ORG, LIST, 'update')).rejects.toMatchObject({
			status: 403
		});
	});
});

describe('memo', () => {
	it('loads once for checks on different types made together', async () => {
		request.locals = {};
		stub([{ grantee_type: 'user', grantee_id: USER, actions: ['*'] }]);

		await Promise.all([
			surveys.can(USER, ORG, null, 'read'),
			lists.can(USER, ORG, null, 'update'),
			turfs.can(USER, ORG, null, 'read')
		]);

		expect(queriesOf('FROM public.abac_grant')).toHaveLength(1);
		expect(queriesOf('FROM public.abac_role_member')).toHaveLength(1);
	});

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

		await surveys.grant(mockClient as never, ORG, SURVEY, { type: 'user', id: USER }, [
			'read',
			'update'
		]);

		const [, values] = queriesOf('INSERT INTO public.abac_grant')[0];
		expect(values).toEqual([ORG, 'survey', SURVEY, 'user', USER, ['survey:read', 'survey:update']]);

		await surveys.require(USER, ORG, SURVEY, 'read');
		expect(queriesOf('FROM public.abac_grant')).toHaveLength(2);
	});
});

describe('expired turf', () => {
	const canvasser: Grant = {
		grantee_type: 'user',
		grantee_id: USER,
		actions: ['turf:read', 'turf:canvass']
	};

	it('lets a canvasser read and canvass a turf that has not expired', async () => {
		stub([canvasser], [], false);
		await expect(turfs.require(USER, ORG, TURF, 'read')).resolves.toBeUndefined();
		await expect(turfs.require(USER, ORG, TURF, 'canvass')).resolves.toBeUndefined();
	});

	it('hides an expired turf from a canvasser and refuses canvassing it', async () => {
		stub([canvasser], [], true);
		await expect(turfs.require(USER, ORG, TURF, 'read')).rejects.toMatchObject({ status: 404 });
		await expect(turfs.require(USER, ORG, TURF, 'canvass')).rejects.toMatchObject({ status: 403 });
	});

	it('lets a role holding turf:access_expired keep its other grants', async () => {
		stub(
			[{ grantee_type: 'role', grantee_id: ROLE, actions: ['turf:read', 'turf:access_expired'] }],
			[ROLE],
			true
		);
		await expect(turfs.require(USER, ORG, TURF, 'read')).resolves.toBeUndefined();
	});

	it('lets a user granted turf:access_expired directly through', async () => {
		stub(
			[canvasser, { grantee_type: 'user', grantee_id: USER, actions: ['turf:access_expired'] }],
			[],
			true
		);
		await expect(turfs.require(USER, ORG, TURF, 'read')).resolves.toBeUndefined();
	});

	it('does not grant anything by turf:access_expired alone', async () => {
		stub([{ grantee_type: 'user', grantee_id: USER, actions: ['turf:access_expired'] }], [], true);
		await expect(turfs.require(USER, ORG, TURF, 'read')).rejects.toMatchObject({ status: 404 });
	});

	it('lets a grant of every action through', async () => {
		stub([{ grantee_type: 'role', grantee_id: ROLE, actions: ['*'] }], [ROLE], true);
		await expect(turfs.require(USER, ORG, TURF, 'update')).resolves.toBeUndefined();
	});

	it('ignores an exemption held by a role the user does not hold', async () => {
		stub(
			[canvasser, { grantee_type: 'role', grantee_id: ROLE, actions: ['turf:access_expired'] }],
			[],
			true
		);
		await expect(turfs.require(USER, ORG, TURF, 'read')).rejects.toMatchObject({ status: 404 });
	});

	it('loads no attributes for a type-level check', async () => {
		stub([{ grantee_type: 'role', grantee_id: ROLE, actions: ['turf:read'] }], [ROLE], true);
		await expect(turfs.require(USER, ORG, null, 'read')).resolves.toBeUndefined();
		expect(queriesOf('FROM universe.turf')).toHaveLength(0);
	});

	it('loads no attributes for a type without a loader', async () => {
		stub([{ grantee_type: 'user', grantee_id: USER, actions: ['survey:read'] }]);
		await surveys.require(USER, ORG, SURVEY, 'read');
		expect(queriesOf('FROM universe.turf')).toHaveLength(0);
	});
});

describe('expired list', () => {
	const reader: Grant = { grantee_type: 'user', grantee_id: USER, actions: ['list:read'] };

	it('lets a reader read a list that has not expired', async () => {
		stub([reader], [], false);
		await expect(lists.require(USER, ORG, LIST, 'read')).resolves.toBeUndefined();
		expect(queriesOf('FROM universe.list')[0][1]).toEqual([LIST, ORG]);
	});

	it('hides an expired list from someone without list:access_expired', async () => {
		stub([reader], [], true);
		await expect(lists.require(USER, ORG, LIST, 'read')).rejects.toMatchObject({ status: 404 });
	});

	it('lets a role holding list:access_expired keep its other grants', async () => {
		stub(
			[{ grantee_type: 'role', grantee_id: ROLE, actions: ['list:read', 'list:access_expired'] }],
			[ROLE],
			true
		);
		await expect(lists.require(USER, ORG, LIST, 'read')).resolves.toBeUndefined();
	});

	it('does not accept the turf exemption for a list', async () => {
		stub(
			[reader, { grantee_type: 'user', grantee_id: USER, actions: ['turf:access_expired'] }],
			[],
			true
		);
		await expect(lists.require(USER, ORG, LIST, 'read')).rejects.toMatchObject({ status: 404 });
	});
});

describe('system resources', () => {
	const all = {
		resource_type: '*',
		grantee_type: 'user',
		grantee_id: USER,
		actions: ['*']
	} as Grant;

	it('allows a user holding a system grant of the action', async () => {
		stub([
			{
				resource_type: 'system_setting',
				grantee_type: 'user',
				grantee_id: USER,
				actions: ['system_setting:read']
			} as Grant
		]);
		await expect(settings.require(USER, 'read')).resolves.toBeUndefined();
		await expect(settings.require(USER, 'update')).rejects.toMatchObject({ status: 403 });
	});

	it('allows a system grant of every action', async () => {
		stub([all]);
		await expect(settings.require(USER, 'update')).resolves.toBeUndefined();
	});

	it('denies a user with no system grant, answering 403 for a read too', async () => {
		await expect(settings.require(USER, 'read')).rejects.toMatchObject({ status: 403 });
		expect(await settings.can(USER, 'read')).toBe(false);
	});

	it('reads only grants with no org, and never sets an org', async () => {
		stub([all]);
		await settings.require(USER, 'read');

		const [sql, values] = queriesOf('FROM public.abac_grant')[0];
		expect(sql).toContain('organization_id IS NULL');
		expect(values).toEqual([USER]);
		expect(queriesOf('app.current_org_id')).toHaveLength(0);
	});

	it('ignores a grant on another type', async () => {
		stub([
			{
				resource_type: 'email_log',
				grantee_type: 'user',
				grantee_id: USER,
				actions: ['*']
			} as Grant
		]);
		expect(await settings.can(USER, 'read')).toBe(false);
	});

	it('does not share loaded grants with a check inside an org', async () => {
		request.locals = {};
		stub([all]);
		await settings.require(USER, 'read');

		stub([]);
		await expect(surveys.require(USER, ORG, SURVEY, 'update')).rejects.toMatchObject({
			status: 403
		});
	});

	it('writes a grant with no org and forgets this request’s loads', async () => {
		request.locals = {};
		await settings.can(USER, 'read');
		await settings.grant(mockClient as never, USER, ['read', 'update']);

		const [sql, values] = queriesOf('INSERT INTO public.abac_grant')[0];
		expect(sql).toContain('VALUES (NULL, $1, NULL');
		expect(values).toEqual([
			'system_setting',
			USER,
			['system_setting:read', 'system_setting:update']
		]);

		await settings.can(USER, 'read');
		expect(queriesOf('FROM public.abac_grant')).toHaveLength(2);
	});
});

/** What policies.toml says about managing roles, for someone granted all of it. */
function allowed(rank: number, weight: number, action = 'role:update', builtIn = false) {
	const role = new AbacResource(
		'role-1',
		[new AbacResourceGrantee('mine', 'role', ['role:update', 'role:delete', '*'])],
		new Map<string, unknown>([
			['weight', weight],
			['built_in', builtIn]
		])
	);
	return isActionAllowed(loadAbacPolicies(), new AbacSubject('u1', ['mine'], rank), role, action);
}

describe('role policies', () => {
	it('reaches roles at and below the subject, not above', () => {
		expect(allowed(4, 3)).toBe(false);
		expect(allowed(4, 4)).toBe(true);
		expect(allowed(4, 9)).toBe(true);
		expect(allowed(4, 3, 'role:delete')).toBe(false);
	});

	it('lets an admin reach every role but the built-in ones', () => {
		expect(allowed(0, 1)).toBe(true);
		expect(allowed(0, 0, 'role:update', true)).toBe(false);
		expect(allowed(0, 0, 'role:delete', true)).toBe(false);
	});
});

describe('removing a member', () => {
	/** The user holds a role of weight 2; the member asked about ranks `weight`. */
	function holds(weight: number | null) {
		mockClient.query.mockImplementation(async (sql: string) => {
			if (sql.includes('FROM public.abac_grant')) {
				return {
					rows: typed([{ grantee_type: 'role', grantee_id: ROLE, actions: ['member:delete'] }])
				};
			}
			if (sql.includes('FROM auth.member m\n')) return { rows: [{ weight }] };
			if (sql.includes('FROM public.abac_role_member')) {
				return { rows: [{ role_id: ROLE, weight: 2, system_key: null }] };
			}
			return { rows: [] };
		});
	}

	const remove = () => abacResource('member').require(USER, ORG, LIST, 'delete');

	it.each([0, 2])('refuses one ranked %s, at or above the subject', async (weight) => {
		holds(weight);
		await expect(remove()).rejects.toMatchObject({ status: 403 });
	});

	it.each([5, null])('allows one ranked %s', async (weight) => {
		holds(weight);
		await expect(remove()).resolves.toBeUndefined();
	});
});

describe('moving a role', () => {
	/** Someone of rank 4 moves a role of weight `from` to the place weighing `to`. */
	function moves(from: number, to: number) {
		const role = new AbacResource(
			'role-1',
			[new AbacResourceGrantee('mine', 'role', ['role:update'])],
			new Map<string, unknown>([
				['weight', from],
				['new_weight', to]
			])
		);
		const subject = new AbacSubject('u1', ['mine'], 4);
		return isActionAllowed(loadAbacPolicies(), subject, role, 'role:update');
	}

	it('refuses one from below that would pass the subject', () => {
		expect(moves(7, 4)).toBe(false);
		expect(moves(7, 2)).toBe(false);
	});

	it('allows moves that stay below the subject, and the subject’s own role moving down', () => {
		expect(moves(7, 5)).toBe(true);
		expect(moves(5, 9)).toBe(true);
		expect(moves(4, 7)).toBe(true);
	});
});

describe('assigning a role', () => {
	/** A subject of rank 2, granted role:assign, on a role ranked `weight`. */
	function assignable(weight: number) {
		const role = new AbacResource(
			'role-1',
			[new AbacResourceGrantee('mine', 'role', ['role:assign'])],
			new Map<string, unknown>([['weight', weight]])
		);
		const subject = new AbacSubject('u1', ['mine'], 2);
		return isActionAllowed(loadAbacPolicies(), subject, role, 'role:assign');
	}

	it('lets the owner assign their own rank', () => {
		const role = new AbacResource(
			'role-1',
			[new AbacResourceGrantee('mine', 'role', ['role:assign'])],
			new Map<string, unknown>([['weight', 0]])
		);
		const owner = new AbacSubject('u1', ['mine'], 0, true);
		expect(isActionAllowed(loadAbacPolicies(), owner, role, 'role:assign')).toBe(true);
	});

	it('keeps the owner from leaving the Administrator role, and only that', () => {
		const may = (builtIn: boolean, attributes: [string, boolean][]) =>
			isActionAllowed(
				loadAbacPolicies(),
				new AbacSubject('u1', ['mine'], 0, true),
				new AbacResource(
					'role-1',
					[new AbacResourceGrantee('mine', 'role', ['role:assign'])],
					new Map<string, unknown>([['weight', 0], ['built_in', builtIn], ...attributes])
				),
				'role:assign'
			);
		expect(may(true, [['removing_self', true]])).toBe(false);
		expect(may(false, [['removing_self', true]])).toBe(true);
		expect(may(true, [])).toBe(true);
	});

	it('reaches only roles ranked below the subject', () => {
		expect(assignable(1)).toBe(false);
		expect(assignable(2)).toBe(false);
		expect(assignable(3)).toBe(true);
	});
});

describe('allow, deny and inherit', () => {
	const EVERYONE = 'e0000000-0000-0000-0000-000000000001';
	const BUCKET = 'b0000000-0000-0000-0000-000000000001';
	const OTHER = 'a0000000-0000-0000-0000-000000000002';

	type Row = Partial<Grant> & { denied?: string[]; bucket_id?: string };
	const role = (grantee_id: string, row: Row) => ({
		grantee_type: 'role',
		grantee_id,
		actions: [],
		denied: [],
		...row
	});
	const member = (row: Row) => ({
		...role(USER, row),
		grantee_type: 'user'
	});
	const allow = { actions: ['list:read'] };
	const deny = { denied: ['list:read'] };

	/** Whether someone holding ROLE, OTHER and Everyone may read lists in the bucket. */
	function may(grants: unknown[], admin = false) {
		mockClient.query.mockImplementation(async (sql: string) => {
			if (sql.includes('FROM public.abac_grant')) return { rows: typed(grants) };
			if (sql.includes('FROM public.abac_role_member')) {
				return {
					rows: [
						{ role_id: ROLE, weight: 1, system_key: null },
						{ role_id: OTHER, weight: 2, system_key: admin ? 'admin' : null },
						{ role_id: EVERYONE, weight: 0, system_key: 'everyone' }
					]
				};
			}
			return { rows: [] };
		});
		return lists.can(USER, ORG, null, 'read', { bucket_id: BUCKET });
	}

	it('lets an allow beat a deny between roles', async () => {
		expect(await may([role(ROLE, deny), role(OTHER, allow)])).toBe(true);
	});

	it('lets a role override what Everyone is set to, both ways', async () => {
		expect(await may([role(EVERYONE, allow), role(ROLE, deny)])).toBe(false);
		expect(await may([role(EVERYONE, deny), role(ROLE, allow)])).toBe(true);
	});

	it('lets a bucket setting override the organization one, both ways', async () => {
		expect(await may([role(ROLE, allow), role(ROLE, { ...deny, bucket_id: BUCKET })])).toBe(false);
		expect(await may([role(ROLE, deny), role(ROLE, { ...allow, bucket_id: BUCKET })])).toBe(true);
	});

	it('lets a member setting override their roles, both ways', async () => {
		const bucket = { bucket_id: BUCKET };
		expect(await may([role(ROLE, { ...allow, ...bucket }), member({ ...deny, ...bucket })])).toBe(
			false
		);
		expect(await may([role(ROLE, { ...deny, ...bucket }), member({ ...allow, ...bucket })])).toBe(
			true
		);
	});

	it('never denies an administrator', async () => {
		const grants = [role(OTHER, { actions: ['*'] }), member({ ...deny, bucket_id: BUCKET })];
		expect(await may(grants, true)).toBe(true);
	});
});

describe('inside a bucket', () => {
	const BUCKET = 'b0000000-0000-0000-0000-000000000001';

	/** Every content row says it is in BUCKET. */
	function inBucket() {
		mockClient.query.mockImplementation(async (sql: string) => {
			if (sql.includes('FROM universe.')) return { rows: [{ bucket_id: BUCKET }] };
			return { rows: [] };
		});
	}
	/** Whether a grant that only counts inside BUCKET reaches the check. */
	async function reaches(type: string, verb: string, check: () => Promise<boolean>) {
		const grant = {
			resource_type: type,
			grantee_type: 'user',
			grantee_id: USER,
			actions: [`${type}:${verb}`],
			bucket_id: BUCKET
		};
		const answer = mockClient.query.getMockImplementation()!;
		mockClient.query.mockImplementation(async (sql: string) =>
			sql.includes('FROM public.abac_grant') ? { rows: [grant] } : answer(sql)
		);
		return check();
	}

	it('counts the grants of the bucket a resource is in', async () => {
		inBucket();
		const check = () => surveys.can(USER, ORG, SURVEY, 'read');
		expect(await reaches('survey', 'read', check)).toBe(true);
	});

	it('takes the bucket from the check when it is about no one resource', async () => {
		const check = () => lists.can(USER, ORG, null, 'create', { bucket_id: BUCKET });
		expect(await reaches('list', 'create', check)).toBe(true);
	});

	it('finds the bucket of the list a check is about', async () => {
		inBucket();
		const check = () => turfs.can(USER, ORG, null, 'create', { list_id: LIST });
		expect(await reaches('turf', 'create', check)).toBe(true);
	});
});

describe('setting bucket access', () => {
	function may(rank: number, attributes: Record<string, unknown>, owner = false) {
		const subject = new AbacSubject('u1', ['mine'], rank, owner);
		const role = new AbacResource(
			'',
			[new AbacResourceGrantee('mine', 'role', ['role:update'])],
			new Map(Object.entries({ bucket_access: true, ...attributes }))
		);
		return isActionAllowed(loadAbacPolicies(), subject, role, 'role:update');
	}

	it.each([
		['a lower role', { weight: 3 }, true],
		['their own rank', { weight: 2 }, false],
		['a higher role', { weight: 1 }, false],
		['Everyone', { weight: 0, system_key: 'everyone' }, true],
		['a lower member', { member_weight: 3 }, true],
		['an equal member', { member_weight: 2 }, false],
		['a member with no ranked role', {}, true],
		['themselves', { own_access: true }, false]
	])('%s', (_name, attributes, expected) => {
		expect(may(2, attributes)).toBe(expected);
	});

	it('leaves the owner free to', () => {
		expect(may(0, { weight: 0 }, true)).toBe(true);
	});
});

describe('rules moved out of the services', () => {
	const permissions = abacResource<'change'>('permission');
	/** Everyone who may manage roles, holding list:read and nothing else. */
	function holding(actions: string[], denied: string[] = []) {
		mockClient.query.mockImplementation(async (sql: string) => {
			if (sql.includes('FROM public.abac_grant')) {
				return { rows: typed([{ grantee_type: 'user', grantee_id: USER, actions, denied }]) };
			}
			return { rows: [] };
		});
	}

	it('lets someone give out what they hold', async () => {
		holding(['list:read']);
		const facts = { gives: ['list:read'] };
		await expect(permissions.require(USER, ORG, null, 'change', facts)).resolves.toBeUndefined();
	});

	it('refuses giving out what they do not hold, and says why', async () => {
		holding(['list:read']);
		const facts = { gives: ['list:read', 'list:delete'] };
		await expect(permissions.require(USER, ORG, null, 'change', facts)).rejects.toMatchObject({
			status: 403,
			body: { message: 'You can only give out permissions you have yourself.' }
		});
	});

	it('refuses a change under a denied permission', async () => {
		holding([]);
		const facts = { gives: [], parent_denied: true };
		await expect(permissions.require(USER, ORG, null, 'change', facts)).rejects.toMatchObject({
			status: 409
		});
	});

	it('denies Edit to someone denied View', async () => {
		holding(['list:update'], ['list:read']);
		expect(await lists.can(USER, ORG, null, 'update')).toBe(false);
	});

	it('leaves Edit alone when View is merely not set', async () => {
		holding(['list:update']);
		expect(await lists.can(USER, ORG, null, 'update')).toBe(true);
	});

	it.each([
		['admin', true, false],
		['admin', false, true],
		[null, true, true]
	])('role %s with sole holder %s can lose them: %s', (system_key, sole_holder, expected) => {
		const role = new AbacResource(
			'',
			[new AbacResourceGrantee('mine', 'role', ['role:assign'])],
			new Map<string, unknown>([
				['system_key', system_key ?? ''],
				['sole_holder', sole_holder]
			])
		);
		const subject = new AbacSubject('u1', ['mine'], 0, true);
		expect(isActionAllowed(loadAbacPolicies(), subject, role, 'role:assign')).toBe(expected);
	});
});
