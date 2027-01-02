import { error } from '@sveltejs/kit';
import type { PoolClient } from 'pg';
import { withOrgTransaction } from '$lib/server/services/platform/database.service';
import {
	requireActiveMembership,
	requireMemberOrg,
	requireRoleOrg
} from '$lib/server/services/access/list-access.service';
import { permissionChange } from '$lib/server/utils/permission-change.util';
import {
	abacResource,
	holdsAction,
	setRoleActions
} from '$lib/server/services/access/abac.service';
import {
	ROLE_PERMISSIONS,
	LINKED_PERMISSIONS,
	isRolePermission
} from '$lib/shared/registries/role-permissions.registry';
import { queryMembersPage } from '$lib/server/services/organizations/members.service';
import type { MemberSort } from '$lib/shared/types/member-sort.types';
import type { RoleDetails } from '$lib/shared/schemas/roles.schema';
import type {
	PermissionState,
	Role,
	RoleAbilities,
	RoleCandidates,
	RoleChoice,
	RoleMemberPage,
	RoleRow
} from '$lib/shared/types/roles.types';

const roles = abacResource<'assign'>('role');
const members = abacResource('member');
const permissions = abacResource<'change'>('permission');

/*
 * The roles staff manage: the Administrator role, which can only be looked at,
 * the ones they make, and Everyone, which every member has and the others
 * override.
 *
 * Who may change which role is decided by policies.toml: none ranked above the
 * caller, and no built-in one. On top of that, only actions the caller holds
 * can be handed out, so managing roles is not enough to become an admin.
 */

const COLUMNS = 'id, name, description, weight, system_key';

/** Holds the role until the transaction ends, so two changes to it take turns. */
async function lockRole(client: PoolClient, orgId: string, roleId: string): Promise<void> {
	const result = await client.query(
		`SELECT 1 FROM public.abac_role WHERE id = $1 AND organization_id = $2 FOR UPDATE`,
		[roleId, orgId]
	);
	if (!result.rowCount) throw error(404, 'Role not found');
}

/** Duplicate names are refused by the database. */
function nameTaken(e: unknown): never {
	if ((e as { code?: string }).code === '23505') {
		throw error(409, 'A role with that name already exists.');
	}
	throw e;
}

/** The org's roles, highest first and Everyone last, with what each says. */
export async function listRoles(userId: string, orgId: string): Promise<Role[]> {
	await requireActiveMembership(userId, orgId);
	await roles.require(userId, orgId, null, 'read');

	return withOrgTransaction(orgId, async (client) => {
		const found = await client.query<RoleRow>(
			`SELECT ${COLUMNS} FROM public.abac_role
			 WHERE organization_id = $1
			 ORDER BY system_key IS NOT DISTINCT FROM 'everyone', weight, created_at, id`,
			[orgId]
		);
		const grants = await client.query<{
			grantee_id: string;
			resource_type: string;
			actions: string[];
			denied: string[];
		}>(
			`SELECT grantee_id, resource_type, actions, denied FROM public.abac_grant
			 WHERE organization_id = $1 AND grantee_type = 'role' AND resource_id IS NULL
			   AND bucket_id IS NULL`,
			[orgId]
		);
		const held = new Set(
			grants.rows.flatMap((g) => g.actions.map((action) => `${g.grantee_id} ${action}`))
		);
		const refused = new Set(
			grants.rows.flatMap((g) => (g.denied ?? []).map((action) => `${g.grantee_id} ${action}`))
		);
		const editable = await Promise.all(
			found.rows.map((role) => roles.can(userId, orgId, role.id, 'update'))
		);
		const deletable = await Promise.all(
			found.rows.map((role) => roles.can(userId, orgId, role.id, 'delete'))
		);

		return found.rows.map((role, i) => ({
			...role,
			editable: editable[i],
			deletable: deletable[i],
			// The admin role's one grant is of everything, so every switch is on.
			permissions: Object.entries(ROLE_PERMISSIONS)
				.filter(
					([, p]) =>
						held.has(`${role.id} *`) ||
						p.verbs.every((verb) => held.has(`${role.id} ${p.type}:${verb}`))
				)
				.map(([key]) => key),
			denied: Object.entries(ROLE_PERMISSIONS)
				.filter(([, p]) => p.verbs.every((verb) => refused.has(`${role.id} ${p.type}:${verb}`)))
				.map(([key]) => key)
		}));
	});
}

/** The most senior rank of each of those users; those with no ranked role are left out. */
async function loadRanks(client: PoolClient, orgId: string, userIds: string[]) {
	const result = await client.query<{ user_id: string; weight: number }>(
		`SELECT rm.user_id, MIN(r.weight) AS weight FROM public.abac_role_member rm
		   JOIN public.abac_role r ON r.id = rm.role_id AND r.organization_id = rm.organization_id
		  WHERE rm.organization_id = $1 AND rm.user_id = ANY($2)
		    AND r.system_key IS DISTINCT FROM 'everyone'
		  GROUP BY rm.user_id`,
		[orgId, userIds]
	);
	return new Map(result.rows.map((r) => [r.user_id, r.weight]));
}

/** One page of the people assigned a role, searched and ordered as the members page is. */
export async function listRoleMembers(
	userId: string,
	roleId: string,
	requested: number,
	q?: string,
	sort?: MemberSort
): Promise<RoleMemberPage> {
	const orgId = await requireRoleOrg(userId, roleId);
	await roles.require(userId, orgId, roleId, 'read');
	await members.require(userId, orgId, null, 'read');

	const { found, ranks } = await withOrgTransaction(orgId, async (client) => {
		const found = await queryMembersPage(client, orgId, requested, q, {
			sort,
			withRoles: true,
			roleId
		});
		const ids = found.items.map((m) => m.id);
		return { found, ranks: await loadRanks(client, orgId, ids) };
	});

	const items = await Promise.all(
		found.items.map(async (person) => {
			const weight = ranks.get(person.id);
			const context = {
				...(weight === undefined ? {} : { member_weight: weight }),
				...(person.id === userId ? { removing_self: true } : {})
			};
			return {
				id: person.id,
				member_id: person.member_id,
				name: person.name,
				email: person.email,
				member_role: person.member_role,
				joined_at: person.joined_at,
				account_created_at: person.account_created_at,
				roles: person.roles,
				last_active_day: person.last_active_day,
				removable: await roles.can(userId, orgId, roleId, 'assign', context)
			};
		})
	);
	const canAdd =
		(await roles.can(userId, orgId, roleId, 'assign')) && (await mayGive(userId, orgId, roleId));
	return { ...found, items, canAdd };
}

/** The members without a role whom the caller may give it to, searched by name or email. */
export async function listRoleCandidates(
	userId: string,
	roleId: string,
	q?: string
): Promise<RoleCandidates> {
	const orgId = await requireRoleOrg(userId, roleId);
	await roles.require(userId, orgId, roleId, 'assign');
	await members.require(userId, orgId, null, 'read');
	if (!(await mayGive(userId, orgId, roleId))) return { items: [], more: false };

	const { found, ranks } = await withOrgTransaction(orgId, async (client) => {
		const found = await queryMembersPage(client, orgId, 1, q, { notRoleId: roleId });
		const ids = found.items.map((m) => m.id);
		return { found, ranks: await loadRanks(client, orgId, ids) };
	});

	const may = await Promise.all(
		found.items.map((person) => {
			const weight = ranks.get(person.id);
			const context = weight === undefined ? {} : { member_weight: weight };
			return roles.can(userId, orgId, roleId, 'assign', context);
		})
	);
	return {
		items: found.items
			.filter((_, i) => may[i])
			.map(({ member_id, name, email }) => ({ member_id, name, email })),
		more: found.totalCount > found.items.length
	};
}

/** Whether the caller may add roles, and which switches they may turn on. */
export async function getRoleAbilities(userId: string, orgId: string): Promise<RoleAbilities> {
	await requireActiveMembership(userId, orgId);
	await roles.require(userId, orgId, null, 'read');

	const held = await Promise.all(
		Object.entries(ROLE_PERMISSIONS).map(async ([key, { type, verbs }]) => {
			const each = await Promise.all(verbs.map((verb) => holdsAction(userId, orgId, type, verb)));
			return each.every(Boolean) ? [key] : [];
		})
	);
	return {
		canCreate: await roles.can(userId, orgId, null, 'create'),
		grantable: held.flat()
	};
}

/** Adds a role with no permissions below every other one. */
export async function createRole(userId: string, orgId: string): Promise<Role> {
	await requireActiveMembership(userId, orgId);
	await roles.require(userId, orgId, null, 'create');

	return withOrgTransaction(orgId, async (client) => {
		// "New role", "New role 2", ...: names are unique in an org.
		const taken = await client.query<{ name: string }>(
			`SELECT name FROM public.abac_role WHERE organization_id = $1`,
			[orgId]
		);
		const names = new Set(taken.rows.map((r) => r.name));
		let name = 'New role';
		for (let n = 2; names.has(name); n++) name = `New role ${n}`;

		const result = await client
			.query<RoleRow>(
				`INSERT INTO public.abac_role (organization_id, name, weight)
				 SELECT $1, $2, COALESCE(MAX(weight), 0) + 1
				 FROM public.abac_role WHERE organization_id = $1
				 RETURNING ${COLUMNS}`,
				[orgId, name]
			)
			.catch(nameTaken);
		return { ...result.rows[0], editable: true, deletable: true, permissions: [], denied: [] };
	});
}

/** Renames a role or changes its description. */
export async function updateRole(
	userId: string,
	roleId: string,
	input: Partial<RoleDetails>
): Promise<void> {
	const orgId = await requireRoleOrg(userId, roleId);
	await roles.require(userId, orgId, roleId, 'update', { details: true });

	await withOrgTransaction(orgId, async (client) => {
		await lockRole(client, orgId, roleId);
		await client
			.query(
				`UPDATE public.abac_role
				 SET name = COALESCE($3, name), description = COALESCE($4, description)
				 WHERE id = $1 AND organization_id = $2`,
				[roleId, orgId, input.name ?? null, input.description ?? null]
			)
			.catch(nameTaken);
	});
}

/** Removes a role, its members and its grants. */
export async function deleteRole(userId: string, roleId: string): Promise<void> {
	const orgId = await requireRoleOrg(userId, roleId);
	await roles.require(userId, orgId, roleId, 'delete');

	await withOrgTransaction(orgId, async (client) => {
		await lockRole(client, orgId, roleId);
		await client.query(`DELETE FROM public.abac_role WHERE id = $1 AND organization_id = $2`, [
			roleId,
			orgId
		]);
	});
}

/**
 * Sets the order of the roles staff made, highest first. Roles ranked above
 * the caller stay where they are, and none may be moved up to them (policies.toml).
 */
export async function reorderRoles(
	userId: string,
	orgId: string,
	roleIds: string[]
): Promise<void> {
	await requireActiveMembership(userId, orgId);
	await roles.require(userId, orgId, null, 'update');

	await withOrgTransaction(orgId, async (client) => {
		const current = await client.query<{ id: string; weight: number }>(
			`SELECT id, weight FROM public.abac_role
			 WHERE organization_id = $1 AND system_key IS NULL
			 ORDER BY weight, created_at, id FOR UPDATE`,
			[orgId]
		);
		const ids = current.rows.map((r) => r.id);
		if (
			new Set(roleIds).size !== ids.length ||
			roleIds.length !== ids.length ||
			!ids.every((id) => roleIds.includes(id))
		) {
			throw error(409, 'The roles have changed. Reload the page and try again.');
		}

		// Moving a role changes it, so each one that moves must be open to the caller.
		for (const [i, role] of current.rows.entries()) {
			if (roleIds[i] === role.id) continue;
			// The role arriving here takes this place's weight, which the policies judge.
			await roles.require(userId, orgId, roleIds[i], 'update', { new_weight: role.weight });
		}

		await client.query(
			`UPDATE public.abac_role r SET weight = o.position
			 FROM unnest($2::uuid[]) WITH ORDINALITY AS o(id, position)
			 WHERE r.id = o.id AND r.organization_id = $1`,
			[orgId, roleIds]
		);
	});
}

/** Sets what a role says about one permission. Safe to repeat. */
export async function setRolePermission(
	userId: string,
	roleId: string,
	key: string,
	state: PermissionState
): Promise<void> {
	if (!isRolePermission(key)) throw error(404, 'Permission not found');
	const orgId = await requireRoleOrg(userId, roleId);
	await roles.require(userId, orgId, roleId, 'update');

	const keys = [key, ...(LINKED_PERMISSIONS[key] ?? [])];

	await withOrgTransaction(orgId, async (client) => {
		await lockRole(client, orgId, roleId);

		const stored = await client.query<{ actions: string[]; denied: string[] }>(
			`SELECT actions, denied FROM public.abac_grant
			 WHERE organization_id = $1 AND grantee_type = 'role' AND grantee_id = $2
			   AND resource_id IS NULL AND bucket_id IS NULL`,
			[orgId, roleId]
		);
		const change = permissionChange(keys, state, stored.rows, stored.rows);
		if (state !== 'deny') await permissions.require(userId, orgId, null, 'change', change);

		for (const k of keys) {
			const { type, verbs } = ROLE_PERMISSIONS[k];
			await setRoleActions(client, orgId, roleId, type, verbs, state);
		}
	});
}

/** The member's highest rank, and the ids of the roles they have. */
async function loadAssigned(client: PoolClient, orgId: string, userId: string) {
	const result = await client.query<{ id: string; weight: number; system_key: string | null }>(
		`SELECT r.id, r.weight, r.system_key FROM public.abac_role_member rm
		   JOIN public.abac_role r ON r.id = rm.role_id AND r.organization_id = rm.organization_id
		  WHERE rm.organization_id = $1 AND rm.user_id = $2`,
		[orgId, userId]
	);
	const weights = result.rows.flatMap((r) => (r.system_key === 'everyone' ? [] : [r.weight]));
	return {
		ids: new Set(result.rows.map((r) => r.id)),
		/** Left out for someone with no ranked role, whom anyone may reach. */
		context: weights.length ? { member_weight: Math.min(...weights) } : {}
	};
}

/** What giving the role would hand out. */
async function roleGives(orgId: string, roleId: string): Promise<{ gives: string[] }> {
	const grants = await withOrgTransaction(orgId, (client) =>
		client.query<{ actions: string[] }>(
			`SELECT actions FROM public.abac_grant
			 WHERE organization_id = $1 AND grantee_type = 'role' AND grantee_id = $2
			   AND resource_id IS NULL AND bucket_id IS NULL`,
			[orgId, roleId]
		)
	);
	return { gives: grants.rows.flatMap(({ actions }) => actions) };
}

/** Whether the caller may hand out what the role grants. */
async function mayGive(userId: string, orgId: string, roleId: string): Promise<boolean> {
	return permissions.can(userId, orgId, null, 'change', await roleGives(orgId, roleId));
}

/** Every assignable role, marked with whether the member has it. Needs `role:read`. */
export async function listRoleChoices(
	userId: string,
	orgId: string,
	memberId: string
): Promise<RoleChoice[]> {
	await requireActiveMembership(userId, orgId);
	await roles.require(userId, orgId, null, 'read');
	const member = await requireMemberOrg(userId, memberId);
	if (member.orgId !== orgId) throw error(404, 'Member not found');

	const { found, assigned } = await withOrgTransaction(orgId, async (client) => ({
		found: await client.query<{ id: string; name: string }>(
			`SELECT id, name FROM public.abac_role
			 WHERE organization_id = $1 AND system_key IS DISTINCT FROM 'everyone'
			 ORDER BY weight, created_at, id`,
			[orgId]
		),
		assigned: await loadAssigned(client, orgId, member.memberUserId)
	}));

	return Promise.all(
		found.rows.map(async ({ id, name }) => {
			const has = assigned.ids.has(id);
			const context =
				has && member.memberUserId === userId
					? { ...assigned.context, removing_self: true }
					: assigned.context;
			const changeable =
				(await roles.can(userId, orgId, id, 'assign', context)) &&
				(has || (await mayGive(userId, orgId, id)));
			return { id, name, assigned: has, changeable };
		})
	);
}

/** Gives a member a role, or takes it away. Both are safe to repeat. */
export async function setRoleMember(
	userId: string,
	roleId: string,
	memberId: string,
	assigned: boolean
): Promise<void> {
	const orgId = await requireRoleOrg(userId, roleId);
	const member = await requireMemberOrg(userId, memberId);
	if (member.orgId !== orgId) throw error(404, 'Member not found');

	const current = await withOrgTransaction(orgId, (client) =>
		loadAssigned(client, orgId, member.memberUserId)
	);
	const context =
		!assigned && member.memberUserId === userId
			? { ...current.context, removing_self: true }
			: current.context;
	await roles.require(userId, orgId, roleId, 'assign', context);
	if (assigned) {
		const gives = await roleGives(orgId, roleId);
		await permissions.require(userId, orgId, null, 'change', gives);
	}

	await withOrgTransaction(orgId, async (client) => {
		const locked = await client.query<{ system_key: string | null }>(
			`SELECT system_key FROM public.abac_role WHERE id = $1 AND organization_id = $2 FOR UPDATE`,
			[roleId, orgId]
		);
		const key = locked.rows[0]?.system_key;
		if (!locked.rows[0] || key === 'everyone') throw error(404, 'Role not found');

		const values = [roleId, member.memberUserId, orgId];
		if (assigned) {
			await client.query(
				`INSERT INTO public.abac_role_member (role_id, user_id, organization_id)
				 VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
				values
			);
			return;
		}
		// Asked while the role is locked, so two removals cannot both find the other still there.
		const others = await client.query(
			`SELECT 1 FROM public.abac_role_member
			 WHERE role_id = $1 AND user_id <> $2 AND organization_id = $3 LIMIT 1`,
			values
		);
		await roles.require(userId, orgId, roleId, 'assign', {
			...context,
			sole_holder: !others.rowCount
		});
		await client.query(
			`DELETE FROM public.abac_role_member
			 WHERE role_id = $1 AND user_id = $2 AND organization_id = $3`,
			values
		);
	});
}
