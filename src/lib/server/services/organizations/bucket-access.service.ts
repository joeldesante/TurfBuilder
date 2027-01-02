import { error } from '@sveltejs/kit';
import type { PoolClient } from 'pg';
import { withOrgTransaction } from '$lib/server/services/platform/database.service';
import { requireBucketOrg } from '$lib/server/services/access/list-access.service';
import { permissionChange } from '$lib/server/utils/permission-change.util';
import {
	abacResource,
	holdsAction,
	setGrantActions
} from '$lib/server/services/access/abac.service';
import {
	BUCKET_PERMISSIONS,
	ROLE_PERMISSIONS
} from '$lib/shared/registries/role-permissions.registry';
import type { PermissionState } from '$lib/shared/types/roles.types';
import type {
	BucketAccess,
	BucketAccessEntry,
	BucketGrantee,
	GrantRow
} from '$lib/shared/types/bucket-access.types';

const buckets = abacResource('bucket');
const roles = abacResource('role');
const members = abacResource('member');
const permissions = abacResource<'change'>('permission');

/*
 * What roles and members may do in one bucket, over what they may do across the
 * organization. Only those who manage roles get here, and policies.toml limits
 * them to roles and members ranked below their own.
 */

/** The permissions whose every action is among `actions`. */
function keysIn(actions: Set<string>): string[] {
	return BUCKET_PERMISSIONS.filter((key) => {
		const { type, verbs } = ROLE_PERMISSIONS[key];
		return actions.has('*') || verbs.every((verb) => actions.has(`${type}:${verb}`));
	});
}

/** Each member's most senior rank; those with no ranked role are left out. */
async function loadRanks(client: PoolClient, orgId: string): Promise<Map<string, number>> {
	const result = await client.query<{ user_id: string; weight: number }>(
		`SELECT rm.user_id, MIN(r.weight) AS weight FROM public.abac_role_member rm
		   JOIN public.abac_role r ON r.id = rm.role_id AND r.organization_id = rm.organization_id
		  WHERE rm.organization_id = $1 AND r.system_key IS DISTINCT FROM 'everyone'
		  GROUP BY rm.user_id`,
		[orgId]
	);
	return new Map(result.rows.map((row) => [row.user_id, row.weight]));
}

/** The facts policies.toml judges a change to a member's bucket access by. */
function memberContext(userId: string, memberUserId: string, weight: number | undefined) {
	return {
		bucket_access: true,
		...(weight === undefined ? {} : { member_weight: weight }),
		...(memberUserId === userId ? { own_access: true } : {})
	};
}

/** Whether the caller may do what a permission allows, in this bucket. */
async function holds(userId: string, orgId: string, bucketId: string, key: string) {
	const { type, verbs } = ROLE_PERMISSIONS[key];
	const each = await Promise.all(
		verbs.map((verb) => holdsAction(userId, orgId, type, verb, { bucket_id: bucketId }))
	);
	return each.every(Boolean);
}

/** Everyone the Access tab lists or can add, or null for those who may not manage it. */
export async function getBucketAccess(
	userId: string,
	bucketId: string
): Promise<BucketAccess | null> {
	const orgId = await requireBucketOrg(userId, bucketId);
	await buckets.require(userId, orgId, bucketId, 'read');
	if (!(await roles.can(userId, orgId, null, 'update'))) return null;
	const seesMembers = await members.can(userId, orgId, null, 'read');

	const found = await withOrgTransaction(orgId, async (client) => {
		const roleRows = await client.query<{
			id: string;
			name: string;
			system_key: 'admin' | 'everyone' | null;
		}>(
			`SELECT id, name, system_key FROM public.abac_role
			 WHERE organization_id = $1
			 ORDER BY system_key IS NOT DISTINCT FROM 'everyone', weight, created_at, id`,
			[orgId]
		);
		const people = seesMembers
			? await client.query<{ id: string; name: string; email: string }>(
					`SELECT u.id, u.name, u.email FROM auth.member m
					   JOIN auth."user" u ON u.id = m.user_id
					  WHERE m.organization_id = $1
					  ORDER BY u.name, u.id`,
					[orgId]
				)
			: { rows: [] };
		const grants = await client.query<GrantRow>(
			`SELECT grantee_type, grantee_id, bucket_id, actions, denied FROM public.abac_grant
			 WHERE organization_id = $1 AND resource_id IS NULL
			   AND (bucket_id IS NULL OR bucket_id = $2)`,
			[orgId, bucketId]
		);
		return {
			roles: roleRows.rows,
			people: people.rows,
			grants: grants.rows,
			ranks: await loadRanks(client, orgId)
		};
	});

	function entry(
		grantee: BucketGrantee,
		name: string,
		system_key: BucketAccessEntry['system_key']
	): Omit<BucketAccessEntry, 'editable'> {
		const mine = found.grants.filter(
			(g) => g.grantee_type === grantee.type && g.grantee_id === grantee.id
		);
		const here = mine.filter((g) => g.bucket_id);
		const permissions = keysIn(new Set(here.flatMap((g) => g.actions)));
		const denied = keysIn(new Set(here.flatMap((g) => g.denied ?? [])));
		const inherited = keysIn(new Set(mine.filter((g) => !g.bucket_id).flatMap((g) => g.actions)));
		return {
			...grantee,
			name,
			system_key,
			permissions,
			denied,
			inherited,
			listed: !!(permissions.length || denied.length || inherited.length)
		};
	}

	const roleEntries = await Promise.all(
		found.roles.map(async (role) => ({
			...entry({ type: 'role', id: role.id }, role.name, role.system_key),
			editable: await roles.can(userId, orgId, role.id, 'update', { bucket_access: true })
		}))
	);
	const memberEntries = await Promise.all(
		found.people.map(async (person) => ({
			...entry({ type: 'user', id: person.id }, person.name, null),
			email: person.email,
			editable: await roles.can(
				userId,
				orgId,
				null,
				'update',
				memberContext(userId, person.id, found.ranks.get(person.id))
			)
		}))
	);
	const held = await Promise.all(
		BUCKET_PERMISSIONS.map((key) => holds(userId, orgId, bucketId, key))
	);

	return {
		entries: [...roleEntries, ...memberEntries],
		noAllow: BUCKET_PERMISSIONS.filter((_, i) => !held[i])
	};
}

/** The bucket's org, once the caller is known to be allowed to change this role or member. */
async function requireChange(
	userId: string,
	bucketId: string,
	grantee: BucketGrantee
): Promise<string> {
	const orgId = await requireBucketOrg(userId, bucketId);
	await buckets.require(userId, orgId, bucketId, 'read');
	await roles.require(userId, orgId, null, 'update');

	if (grantee.type === 'role') {
		const role = await withOrgTransaction(orgId, (client) =>
			client.query(`SELECT 1 FROM public.abac_role WHERE id = $1 AND organization_id = $2`, [
				grantee.id,
				orgId
			])
		);
		if (!role.rowCount) throw error(404, 'Role not found');
		await roles.require(userId, orgId, grantee.id, 'update', { bucket_access: true });
		return orgId;
	}

	const member = await withOrgTransaction(orgId, async (client) => {
		const result = await client.query(
			`SELECT 1 FROM auth.member WHERE user_id = $1 AND organization_id = $2`,
			[grantee.id, orgId]
		);
		return { found: !!result.rowCount, ranks: await loadRanks(client, orgId) };
	});
	if (!member.found) throw error(404, 'Member not found');
	const context = memberContext(userId, grantee.id, member.ranks.get(grantee.id));
	await roles.require(userId, orgId, null, 'update', context);
	return orgId;
}

/** The grantee's grants that count in this bucket: its own, and the organization's. */
async function storedFor(
	client: PoolClient,
	orgId: string,
	bucketId: string,
	grantee: BucketGrantee
) {
	const result = await client.query<Omit<GrantRow, 'grantee_type' | 'grantee_id'>>(
		`SELECT bucket_id, actions, denied FROM public.abac_grant
		 WHERE organization_id = $1 AND grantee_type = $3 AND grantee_id = $4
		   AND resource_id IS NULL AND (bucket_id IS NULL OR bucket_id = $2)`,
		[orgId, bucketId, grantee.type, grantee.id]
	);
	return { here: result.rows.filter((row) => row.bucket_id), all: result.rows };
}

/** Sets what a role or member may do about one permission in a bucket. Safe to repeat. */
export async function setBucketPermission(
	userId: string,
	bucketId: string,
	grantee: BucketGrantee,
	key: string,
	state: PermissionState
): Promise<void> {
	if (!BUCKET_PERMISSIONS.includes(key)) throw error(404, 'Permission not found');
	const orgId = await requireChange(userId, bucketId, grantee);

	await withOrgTransaction(orgId, async (client) => {
		const { here, all } = await storedFor(client, orgId, bucketId, grantee);
		const change = permissionChange([key], state, here, all);
		if (state !== 'deny') {
			const facts = { ...change, gives_in: bucketId };
			await permissions.require(userId, orgId, null, 'change', facts);
		}

		const { type, verbs } = ROLE_PERMISSIONS[key];
		await setGrantActions(client, orgId, grantee, bucketId, type, verbs, state);
	});
}

/** Puts a role or member back to what they may do across the organization. */
export async function clearBucketAccess(
	userId: string,
	bucketId: string,
	grantee: BucketGrantee
): Promise<void> {
	const orgId = await requireChange(userId, bucketId, grantee);

	await withOrgTransaction(orgId, async (client) => {
		const { here, all } = await storedFor(client, orgId, bucketId, grantee);
		const { gives } = permissionChange(BUCKET_PERMISSIONS, 'inherit', here, all);
		await permissions.require(userId, orgId, null, 'change', { gives, gives_in: bucketId });
		await client.query(
			`DELETE FROM public.abac_grant
			 WHERE organization_id = $1 AND bucket_id = $2 AND grantee_type = $3 AND grantee_id = $4`,
			[orgId, bucketId, grantee.type, grantee.id]
		);
	});
}
