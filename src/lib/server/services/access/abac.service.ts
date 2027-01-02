// @abac-public-file the access check itself
import type { OrgAccess } from '$lib/server/types/abac.types';
import { isActionAllowed, judge, loadAbacPolicies } from '$lib/server/utils/abac-policies.util';
import { error } from '@sveltejs/kit';
import type { PoolClient } from 'pg';
import { getRequestEvent } from '$app/server';
import { POOL, withOrgTransaction } from '$lib/server/services/platform/database.service';
import { logger } from '$lib/server/utils/logger.util';
import { requiredActions } from '$lib/shared/registries/role-permissions.registry';
import {
	AbacResource,
	AbacResourceGrantee,
	AbacSubject,
	type AbacGrantRow,
	type AbacHandle,
	type AbacJudgement,
	type AbacSystemHandle,
	type CrudVerb
} from '$lib/server/types/abac.types';

export { isActionAllowed, loadAbacPolicies };

/** Read once when the module loads, so a broken policies.toml fails at startup. */
const POLICIES = loadAbacPolicies();

/**
 * Facts about one resource that policies may test, by resource type. A type
 * missing here has no attributes. Each loader reads one row and returns
 * plain values; keep them to what a policy needs.
 */
const ATTRIBUTE_LOADERS: Record<
	string,
	(client: PoolClient, orgId: string, resourceId: string) => Promise<Map<string, unknown>>
> = {
	turf: (client, orgId, turfId) =>
		loadContent(
			client,
			`SELECT (t.expires_at IS NOT NULL AND t.expires_at <= now()) AS expired, l.bucket AS bucket_id
			 FROM universe.turf t
			 JOIN universe.list l ON l.id = t.list_id AND l.org_id = t.org_id
			 WHERE t.id = $1 AND t.org_id = $2`,
			orgId,
			turfId
		),
	list: (client, orgId, listId) =>
		loadContent(
			client,
			`SELECT (expires_at IS NOT NULL AND expires_at <= now()) AS expired, bucket AS bucket_id
			 FROM universe.list
			 WHERE id = $1 AND org_id = $2`,
			orgId,
			listId
		),
	survey: (client, orgId, surveyId) =>
		loadContent(
			client,
			`SELECT bucket_id FROM universe.survey WHERE id = $1 AND org_id = $2`,
			orgId,
			surveyId
		),
	script: (client, orgId, scriptId) =>
		loadContent(
			client,
			`SELECT bucket AS bucket_id FROM universe.script WHERE id = $1 AND org_id = $2`,
			orgId,
			scriptId
		),
	role: loadRoleRank,
	member: loadMemberRank
};

/**
 * The current request's memo of grant and role loads, or null outside a
 * request (specs, scripts), where every check queries the database.
 */
function requestMemo(): Map<string, Promise<unknown>> | null {
	try {
		const { locals } = getRequestEvent();
		return (locals.abacMemo ??= new Map());
	} catch {
		return null;
	}
}

/** `load()` once per request for `key`; every call outside a request. */
function memoized<T>(key: string, load: () => Promise<T>): Promise<T> {
	const memo = requestMemo();
	if (!memo) return load();

	const hit = memo.get(key) as Promise<T> | undefined;
	if (hit) return hit;

	const value = load();
	memo.set(key, value);
	// A failed load is not kept, so a retry in the same request queries again.
	value.catch(() => memo.delete(key));
	return value;
}

/**
 * Every system-wide grant the user holds: rows with no org. Loaded once for all
 * types, since the infra menu checks each of them on every page. No org is set
 * on this connection, which is what lets RLS show these rows.
 */
function loadSystemGrants(userId: string): Promise<(AbacGrantRow & { resource_type: string })[]> {
	return memoized(`system-grants:${userId}`, async () => {
		const result = await POOL.query<AbacGrantRow & { resource_type: string }>(
			`SELECT resource_type, grantee_type, grantee_id, actions
			 FROM public.abac_grant
			 WHERE organization_id IS NULL AND grantee_type = 'user' AND grantee_id = $1`,
			[userId]
		);
		return result.rows;
	});
}

/**
 * Facts about something kept in a bucket: which one, and for those that expire,
 * whether it has, by the database clock (the same one findWritableTurf uses).
 * No row, no attributes. `sql` is always a literal from ATTRIBUTE_LOADERS.
 */
async function loadContent(
	client: PoolClient,
	sql: string,
	orgId: string,
	resourceId: string
): Promise<Map<string, unknown>> {
	const result = await client.query<Record<string, unknown>>(sql, [resourceId, orgId]);
	return new Map(Object.entries(result.rows[0] ?? {}));
}

/**
 * The bucket a check is inside, or null for none. A bucket is inside itself.
 * A check about no one resource says where it is with `bucket_id`, or with the
 * `list_id` or `turf_id` it is about.
 */
async function bucketOf(
	orgId: string,
	type: string,
	resourceId: string | null,
	attributes: Map<string, unknown>,
	context: Record<string, unknown>
): Promise<string | null> {
	if (type === 'bucket' && resourceId) return resourceId;
	const known = context.bucket_id ?? attributes.get('bucket_id');
	if (known) return known as string;

	for (const container of ['list', 'turf']) {
		const id = context[`${container}_id`] as string | undefined;
		if (id) {
			const found = await loadAttributes(orgId, container, id);
			return (found.get('bucket_id') as string | undefined) ?? null;
		}
	}
	return null;
}

/** The resource's attributes, or none for a type-level check or a type without a loader. */
function loadAttributes(
	orgId: string,
	type: string,
	resourceId: string | null
): Promise<Map<string, unknown>> {
	const loader = ATTRIBUTE_LOADERS[type];
	if (!loader || resourceId === null) return Promise.resolve(new Map());
	return memoized(`attributes:${orgId}:${type}:${resourceId}`, () =>
		withOrgTransaction(orgId, (client) => loader(client, orgId, resourceId))
	);
}

/** Where one role sits, and whether it came with the org. */
async function loadRoleRank(
	client: PoolClient,
	orgId: string,
	roleId: string
): Promise<Map<string, unknown>> {
	const result = await client.query<{ weight: number; built_in: boolean; system_key: string }>(
		`SELECT weight, system_key IS NOT NULL AS built_in, COALESCE(system_key, '') AS system_key
		 FROM public.abac_role
		 WHERE id = $1 AND organization_id = $2`,
		[roleId, orgId]
	);
	const row = result.rows[0];
	return row
		? new Map<string, unknown>([
				['weight', row.weight],
				['built_in', row.built_in],
				['system_key', row.system_key]
			])
		: new Map();
}

/**
 * How high a member ranks: the lowest weight among their roles. No attributes
 * for someone with no ranked role, so anyone may reach them.
 */
async function loadMemberRank(
	client: PoolClient,
	orgId: string,
	memberId: string
): Promise<Map<string, unknown>> {
	const result = await client.query<{ weight: number | null }>(
		`SELECT MIN(r.weight) AS weight
		 FROM auth.member m
		 JOIN public.abac_role_member rm
		   ON rm.user_id = m.user_id AND rm.organization_id = m.organization_id
		 JOIN public.abac_role r
		   ON r.id = rm.role_id AND r.organization_id = rm.organization_id
		 WHERE m.id = $1 AND m.organization_id = $2 AND r.system_key IS DISTINCT FROM 'everyone'`,
		[memberId, orgId]
	);
	const weight = result.rows[0]?.weight;
	return typeof weight === 'number' ? new Map([['weight', weight]]) : new Map();
}

/**
 * Everything the user's checks in the org are decided from: the roles they hold,
 * with the rank those give (every member holds 'everyone', which ranks nobody),
 * and every grant to them or to one of those roles. Loaded once per request on
 * one connection, however many types are checked. Policies only ever look at
 * the subject's own grants, so no others are read.
 */
function loadAccess(orgId: string, userId: string): Promise<OrgAccess> {
	return memoized(`access:${orgId}:${userId}`, () =>
		withOrgTransaction(orgId, async (client) => {
			const roles = await client.query<{
				role_id: string;
				weight: number;
				system_key: string | null;
				owner: boolean;
			}>(
				`SELECT m.role_id, r.weight, r.system_key,
				        EXISTS (SELECT 1 FROM auth.member am
				                 WHERE am.organization_id = m.organization_id AND am.user_id = m.user_id
				                   AND 'owner' = ANY(string_to_array(replace(am.role, ' ', ''), ','))) AS owner
				 FROM public.abac_role_member m
				 JOIN public.abac_role r ON r.id = m.role_id AND r.organization_id = m.organization_id
				 WHERE m.organization_id = $1 AND m.user_id = $2`,
				[orgId, userId]
			);
			const ids = roles.rows.map((row) => row.role_id);
			const grants = await client.query<AbacGrantRow>(
				`SELECT grantee_type, grantee_id, resource_type, actions, denied, resource_id, bucket_id
				 FROM public.abac_grant
				 WHERE organization_id = $1
				   AND ((grantee_type = 'user' AND grantee_id = $2)
				     OR (grantee_type = 'role' AND grantee_id = ANY($3)))`,
				[orgId, userId, ids]
			);
			const weights = roles.rows.flatMap((row) =>
				row.system_key !== 'everyone' && typeof row.weight === 'number' ? [row.weight] : []
			);
			return {
				held: {
					ids,
					rank: Math.min(Number.MAX_SAFE_INTEGER, ...weights),
					owner: roles.rows.some((row) => row.owner === true),
					everyoneId: roles.rows.find((row) => row.system_key === 'everyone')?.role_id ?? '',
					admin: roles.rows.some((row) => row.system_key === 'admin')
				},
				grants: grants.rows
			};
		})
	);
}

/**
 * The grants that bear on one check: those on every resource of its type (or of
 * every type), those on this one resource, and those of the bucket the check is
 * inside. Types the action cannot do without count only across their type.
 */
function grantsFor(
	grants: AbacGrantRow[],
	type: string,
	needs: string[],
	resourceId: string | null,
	bucketId: string | null
): AbacGrantRow[] {
	const types = new Set(['*', type, ...needs.map((needed) => needed.split(':')[0])]);
	// The database writes uuids in lower case; an id from a URL may not be.
	const resource = resourceId?.toLowerCase();
	const bucket = bucketId?.toLowerCase();
	return grants.filter(
		(grant) =>
			types.has(grant.resource_type!) &&
			(!grant.resource_id ||
				(grant.resource_id === resource && [type, '*'].includes(grant.resource_type!))) &&
			(!grant.bucket_id || grant.bucket_id === bucket)
	);
}

async function decide(
	userId: string,
	orgId: string,
	type: string,
	resourceId: string | null,
	action: string,
	context: Record<string, unknown> = {}
): Promise<AbacJudgement> {
	const [{ held, grants: all }, attributes] = await Promise.all([
		loadAccess(orgId, userId),
		loadAttributes(orgId, type, resourceId)
	]);
	const bucketId = await bucketOf(orgId, type, resourceId, attributes, context);
	// What the action cannot do without may be of another type, with its own grants.
	const needs = requiredActions(action);
	const grants = grantsFor(all, type, needs, resourceId, bucketId);

	const facts = new Map([...attributes, ...Object.entries(context), ['needs', needs]]);
	// Handing permissions out: which of them the subject has, for the policies to compare.
	const gives = context.gives as string[] | undefined;
	if (gives) {
		const where = context.gives_in ? { bucket_id: context.gives_in } : {};
		const held = await Promise.all(
			gives.map(async (given) => {
				const [givenType] = given.split(':');
				return (await decide(userId, orgId, givenType, null, given, where)).allowed;
			})
		);
		facts.set(
			'holds',
			gives.filter((_, i) => held[i])
		);
	}

	return evaluate(
		new AbacSubject(userId, held.ids, held.rank, held.owner, held.admin, held.everyoneId),
		resourceId ?? `${type}:*`,
		grants,
		facts,
		action
	);
}

/** Runs the policies against what was loaded for one check. */
function evaluate(
	subject: AbacSubject,
	resourceId: string,
	grants: AbacGrantRow[],
	attributes: Map<string, unknown>,
	action: string
): AbacJudgement {
	const resource = new AbacResource(
		resourceId,
		grants.map(
			(g) =>
				new AbacResourceGrantee(
					g.grantee_id,
					g.grantee_type,
					g.actions,
					g.denied ?? [],
					!!g.bucket_id,
					!!g.resource_id
				)
		),
		attributes
	);
	return judge(POLICIES, subject, resource, action);
}

/**
 * The access check for one resource type. Declare it once at the top of a
 * service and call `require` in every exported function:
 *
 * ```ts
 * const surveys = abacResource('survey');
 * await surveys.require(userId, orgId, surveyId, 'update');
 * ```
 *
 * Actions are `<type>:<verb>`. The verbs are the CRUD four plus any extra the
 * type parameter names: `abacResource<'canvass'>('turf')`.
 */
export function abacResource<Extra extends string = never>(
	type: string
): AbacHandle<CrudVerb | Extra> {
	const check = (
		userId: string,
		orgId: string,
		resourceId: string | null,
		verb: string,
		context?: Record<string, unknown>
	) => decide(userId, orgId, type, resourceId, `${type}:${verb}`, context);
	const can = async (...args: Parameters<typeof check>) => (await check(...args)).allowed;

	return {
		type,

		can,

		async require(userId, orgId, resourceId, verb, context) {
			const { allowed, refusal } = await check(userId, orgId, resourceId, verb, context);
			if (allowed) return;
			const action = `${type}:${verb}`;

			logger.info({ organizationId: orgId, action }, 'Access denied by policy');
			// Someone who may not read a resource is not told it exists.
			if (verb === 'read' && resourceId !== null) throw error(404, 'Not found');
			if (refusal) throw error(refusal.status, refusal.message);
			throw error(403, 'You do not have permission to do this');
		},

		async grant(client, orgId, resourceId, grantee, verbs) {
			await client.query(
				`INSERT INTO public.abac_grant
				   (organization_id, resource_type, resource_id, grantee_type, grantee_id, actions)
				 VALUES ($1, $2, $3, $4, $5, $6)
				 ON CONFLICT (organization_id, resource_type, resource_id, bucket_id, grantee_type, grantee_id)
				 DO UPDATE SET actions = ARRAY(
				   SELECT DISTINCT unnest(public.abac_grant.actions || EXCLUDED.actions)
				 )`,
				[orgId, type, resourceId, grantee.type, grantee.id, verbs.map((verb) => `${type}:${verb}`)]
			);
			// Grants changed, so nothing loaded earlier in this request still holds.
			requestMemo()?.clear();
		}
	};
}

/**
 * The access check for a platform resource type that belongs to no org, such
 * as system settings. The same policies decide, from system-wide grants only:
 *
 * ```ts
 * const systemSettings = abacSystemResource('system_setting');
 * await systemSettings.require(userId, 'update');
 * ```
 */
export function abacSystemResource<Extra extends string = never>(
	type: string
): AbacSystemHandle<CrudVerb | Extra> {
	const can = async (userId: string, verb: string) => {
		const grants = (await loadSystemGrants(userId)).filter(
			(grant) => grant.resource_type === type || grant.resource_type === '*'
		);
		return evaluate(new AbacSubject(userId, []), `${type}:*`, grants, new Map(), `${type}:${verb}`)
			.allowed;
	};

	return {
		type,

		can,

		async require(userId, verb) {
			if (await can(userId, verb)) return;
			logger.info({ action: `${type}:${verb}` }, 'System access denied by policy');
			throw error(403, 'You do not have permission to do this');
		},

		async grant(client, userId, verbs) {
			await client.query(
				`INSERT INTO public.abac_grant
				   (organization_id, resource_type, resource_id, grantee_type, grantee_id, actions)
				 VALUES (NULL, $1, NULL, 'user', $2, $3)
				 ON CONFLICT (organization_id, resource_type, resource_id, bucket_id, grantee_type, grantee_id)
				 DO UPDATE SET actions = ARRAY(
				   SELECT DISTINCT unnest(public.abac_grant.actions || EXCLUDED.actions)
				 )`,
				[type, userId, verbs.map((verb) => `${type}:${verb}`)]
			);
			requestMemo()?.clear();
		}
	};
}

/**
 * Whether the user may perform `type:verb` on every resource of the type, for
 * code that handles types it does not own, such as the roles page.
 */
export function holdsAction(
	userId: string,
	orgId: string,
	type: string,
	verb: string,
	context: Record<string, unknown> = {}
): Promise<boolean> {
	return decide(userId, orgId, type, null, `${type}:${verb}`, context).then((j) => j.allowed);
}

/**
 * Sets what a role or user says about `verbs` on every resource of a type,
 * across the organization or in one bucket, inside the caller's transaction: allow them, deny them, or leave them to be inherited.
 * A grant left saying nothing is removed.
 */
export async function setGrantActions(
	client: PoolClient,
	orgId: string,
	grantee: { type: 'role' | 'user'; id: string },
	bucketId: string | null,
	type: string,
	verbs: string[],
	state: 'allow' | 'inherit' | 'deny'
): Promise<void> {
	const target = `organization_id = $1 AND resource_type = $2 AND resource_id IS NULL
		   AND bucket_id IS NOT DISTINCT FROM $5::uuid AND grantee_type = $6 AND grantee_id = $3`;
	const actions = verbs.map((verb) => `${type}:${verb}`);
	const values = [orgId, type, grantee.id, actions, bucketId, grantee.type];
	requestMemo()?.clear();

	// The delete goes first: a grant may not be left saying nothing.
	await client.query(
		`DELETE FROM public.abac_grant
		 WHERE ${target} AND actions <@ $4::text[] AND denied <@ $4::text[]`,
		values
	);
	await client.query(
		`UPDATE public.abac_grant
		 SET actions = ARRAY(SELECT a FROM unnest(actions) a WHERE a <> ALL($4::text[])),
		     denied = ARRAY(SELECT a FROM unnest(denied) a WHERE a <> ALL($4::text[]))
		 WHERE ${target}`,
		values
	);
	if (state !== 'inherit') {
		await client.query(
			`INSERT INTO public.abac_grant
			   (organization_id, resource_type, resource_id, grantee_type, grantee_id, actions, denied, bucket_id)
			 VALUES ($1, $2, NULL, $6, $3, $4, $5, $7)
			 ON CONFLICT (organization_id, resource_type, resource_id, bucket_id, grantee_type, grantee_id)
			 DO UPDATE SET actions = public.abac_grant.actions || EXCLUDED.actions,
			               denied = public.abac_grant.denied || EXCLUDED.denied`,
			[
				orgId,
				type,
				grantee.id,
				state === 'allow' ? actions : [],
				state === 'deny' ? actions : [],
				grantee.type,
				bucketId
			]
		);
	}
	requestMemo()?.clear();
}

/** `setGrantActions` for what a role says across the organization. */
export function setRoleActions(
	client: PoolClient,
	orgId: string,
	roleId: string,
	type: string,
	verbs: string[],
	state: 'allow' | 'inherit' | 'deny'
): Promise<void> {
	return setGrantActions(client, orgId, { type: 'role', id: roleId }, null, type, verbs, state);
}
