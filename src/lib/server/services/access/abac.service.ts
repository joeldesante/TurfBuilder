// @abac-public-file the access check itself
import { parse as tomlParse } from 'toml';
import { readFileSync } from 'fs';
import { join } from 'path';
import { error } from '@sveltejs/kit';
import type { PoolClient } from 'pg';
import { getRequestEvent } from '$app/server';
import { POOL, withOrgTransaction } from '$lib/server/services/platform/database.service';
import { logger } from '$lib/server/utils/logger.util';
import {
	AbacResource,
	AbacResourceGrantee,
	AbacSubject,
	abacPolicyFileSchema,
	policiesEnvironment,
	type AbacGrantRow,
	type AbacHandle,
	type AbacPolicy,
	type AbacSystemHandle,
	type CrudVerb
} from '$lib/server/types/abac.types';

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
	turf: (client, orgId, turfId) => loadExpiry(client, 'universe.turf', orgId, turfId),
	list: (client, orgId, listId) => loadExpiry(client, 'universe.list', orgId, listId),
	role: loadRoleRank,
	member: loadMemberRank
};

export function loadAbacPolicies(): Array<AbacPolicy> {
	const policiesPath = join(process.cwd(), 'policies.toml');
	const policiesFileContents = readFileSync(policiesPath, 'utf-8');

	// Check the policy file is valid
	const policiesConfig = abacPolicyFileSchema.parse(tomlParse(policiesFileContents));

	const policies = policiesConfig.policy.map((p): AbacPolicy => {
		return {
			name: p.name,
			effect: p.effect,
			actions: p.actions,
			condition: policiesEnvironment.parse(p.condition)
		};
	});

	return policies;
}

/**
 * Decides whether a subject may perform an action on a resource.
 *
 * @param policies Policies to evaluate, as returned by `loadAbacPolicies`.
 * @param subject The actor making the request.
 * @param resource The resource the action targets.
 * @param action The action being attempted.
 * @returns `true` if the request is allowed, `false` if it is denied or no policy matched.
 */
export function isActionAllowed(
	policies: Array<AbacPolicy>,
	subject: AbacSubject,
	resource: AbacResource,
	action: string
): boolean {
	let policyMatches: Array<'allow' | 'deny'> = [];
	for (let index = 0; index < policies.length; index++) {
		const policy = policies[index];
		if (policy.actions.includes('*') == false && policy.actions.includes(action) == false) {
			continue;
		}

		const policyMatched = policy.condition({
			subject,
			resource,
			action
		});

		// Note, this will only put ALLOWED or DENIED into the matches array if the policy matches...
		// This might seem obvious, but I apparently forgot this and thought I had an issue where all
		// non-matching polices would make every action a DENY... its not the case.
		// If the policy matches, only then does it say ALLOW or DENY... DUH...
		// at that point if a deny is in the match list its because it's meant to be there... Trust brotha...
		if (policyMatched) {
			policyMatches.push(policy.effect);
		}
	}

	return policyMatches.length > 0 && policyMatches.includes('deny') === false;
}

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
 * Grants on this resource and on every resource of its type (or of every type),
 * with those of the bucket the check is inside, if any.
 */
function loadGrants(
	orgId: string,
	type: string,
	resourceId: string | null,
	bucketId: string | null
): Promise<AbacGrantRow[]> {
	return memoized(`grants:${orgId}:${type}:${resourceId ?? '*'}:${bucketId ?? '-'}`, () =>
		withOrgTransaction(orgId, async (client) => {
			const result = await client.query<AbacGrantRow>(
				`SELECT grantee_type, grantee_id, actions, denied, resource_id, bucket_id
				 FROM public.abac_grant
				 WHERE organization_id = $1
				   AND resource_type IN ($2, '*')
				   AND (resource_id IS NULL OR resource_id = $3)
				   AND (bucket_id IS NULL OR bucket_id = $4)`,
				[orgId, type, resourceId, bucketId]
			);
			return result.rows;
		})
	);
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
 * `expired` for a row with an `expires_at` column, from the database clock
 * (the same one findWritableTurf uses). No row, no attributes. `table` is
 * always a literal from ATTRIBUTE_LOADERS, never input.
 */
async function loadExpiry(
	client: PoolClient,
	table: 'universe.turf' | 'universe.list',
	orgId: string,
	resourceId: string
): Promise<Map<string, unknown>> {
	const result = await client.query<{ expired: boolean }>(
		`SELECT (expires_at IS NOT NULL AND expires_at <= now()) AS expired
		 FROM ${table}
		 WHERE id = $1 AND org_id = $2`,
		[resourceId, orgId]
	);
	const row = result.rows[0];
	return row ? new Map([['expired', row.expired]]) : new Map();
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
	const result = await client.query<{ weight: number; built_in: boolean }>(
		`SELECT weight, system_key IS NOT NULL AS built_in
		 FROM public.abac_role
		 WHERE id = $1 AND organization_id = $2`,
		[roleId, orgId]
	);
	const row = result.rows[0];
	return row
		? new Map<string, unknown>([
				['weight', row.weight],
				['built_in', row.built_in]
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

interface HeldRoles {
	ids: string[];
	rank: number;
	owner: boolean;
	/** The role every member holds, or '' for none. */
	everyoneId: string;
	admin: boolean;
}

/**
 * The roles the user holds in the org, and the rank they give. Every member
 * holds 'everyone', which ranks nobody.
 */
function loadRoles(orgId: string, userId: string): Promise<HeldRoles> {
	return memoized(`roles:${orgId}:${userId}`, () =>
		withOrgTransaction(orgId, async (client) => {
			const result = await client.query<{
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
			const weights = result.rows.flatMap((row) =>
				row.system_key !== 'everyone' && typeof row.weight === 'number' ? [row.weight] : []
			);
			return {
				ids: result.rows.map((row) => row.role_id),
				rank: Math.min(Number.MAX_SAFE_INTEGER, ...weights),
				owner: result.rows.some((row) => row.owner === true),
				everyoneId: result.rows.find((row) => row.system_key === 'everyone')?.role_id ?? '',
				admin: result.rows.some((row) => row.system_key === 'admin')
			};
		})
	);
}

async function decide(
	userId: string,
	orgId: string,
	type: string,
	resourceId: string | null,
	action: string,
	context: Record<string, unknown> = {}
): Promise<boolean> {
	// A bucket is inside itself; anything else says which one it is in.
	const bucketId =
		type === 'bucket' ? resourceId : ((context.bucket_id as string | undefined) ?? null);
	const [grants, held, attributes] = await Promise.all([
		loadGrants(orgId, type, resourceId, bucketId),
		loadRoles(orgId, userId),
		loadAttributes(orgId, type, resourceId)
	]);

	return evaluate(
		new AbacSubject(userId, held.ids, held.rank, held.owner, held.admin, held.everyoneId),
		resourceId ?? `${type}:*`,
		grants,
		new Map([...attributes, ...Object.entries(context)]),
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
): boolean {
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
	return isActionAllowed(POLICIES, subject, resource, action);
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
	const can = (
		userId: string,
		orgId: string,
		resourceId: string | null,
		verb: string,
		context?: Record<string, unknown>
	) => decide(userId, orgId, type, resourceId, `${type}:${verb}`, context);

	return {
		type,

		can,

		async require(userId, orgId, resourceId, verb, context) {
			if (await can(userId, orgId, resourceId, verb, context)) return;
			const action = `${type}:${verb}`;

			logger.info({ organizationId: orgId, action }, 'Access denied by policy');
			// Someone who may not read a resource is not told it exists.
			if (verb === 'read' && resourceId !== null) throw error(404, 'Not found');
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
		return evaluate(new AbacSubject(userId, []), `${type}:*`, grants, new Map(), `${type}:${verb}`);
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
	verb: string
): Promise<boolean> {
	return decide(userId, orgId, type, null, `${type}:${verb}`);
}

/** Gives a role `verbs` on every resource of a type, inside the caller's transaction. */
export async function grantRoleActions(
	client: PoolClient,
	orgId: string,
	roleId: string,
	type: string,
	verbs: string[]
): Promise<void> {
	await client.query(
		`INSERT INTO public.abac_grant
		   (organization_id, resource_type, resource_id, grantee_type, grantee_id, actions)
		 VALUES ($1, $2, NULL, 'role', $3, $4)
		 ON CONFLICT (organization_id, resource_type, resource_id, bucket_id, grantee_type, grantee_id)
		 DO UPDATE SET actions = ARRAY(
		   SELECT DISTINCT unnest(public.abac_grant.actions || EXCLUDED.actions)
		 )`,
		[orgId, type, roleId, verbs.map((verb) => `${type}:${verb}`)]
	);
	requestMemo()?.clear();
}

/** Takes `verbs` on a type away from a role. A grant left with no actions is removed. */
export async function revokeRoleActions(
	client: PoolClient,
	orgId: string,
	roleId: string,
	type: string,
	verbs: string[]
): Promise<void> {
	const target = `organization_id = $1 AND resource_type = $2 AND resource_id IS NULL
		   AND bucket_id IS NULL AND grantee_type = 'role' AND grantee_id = $3`;
	const values = [orgId, type, roleId, verbs.map((verb) => `${type}:${verb}`)];

	// The delete goes first: a grant may not be left holding an empty list.
	await client.query(
		`DELETE FROM public.abac_grant
		 WHERE ${target} AND actions <@ $4::text[] AND cardinality(denied) = 0`,
		values
	);
	await client.query(
		`UPDATE public.abac_grant
		 SET actions = ARRAY(SELECT a FROM unnest(actions) a WHERE a <> ALL($4::text[]))
		 WHERE ${target}`,
		values
	);
	requestMemo()?.clear();
}
