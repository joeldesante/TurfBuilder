import { error } from '@sveltejs/kit';
import type { PoolClient } from 'pg';
import { withOrgTransaction } from '$lib/server/services/platform/database.service';
import {
	requireActiveMembership,
	requireRoleOrg
} from '$lib/server/services/access/list-access.service';
import {
	abacResource,
	grantRoleActions,
	holdsAction,
	revokeRoleActions
} from '$lib/server/services/access/abac.service';
import {
	ROLE_PERMISSIONS,
	LINKED_PERMISSIONS,
	dependentsOf,
	isRolePermission
} from '$lib/shared/registries/role-permissions.registry';
import type { RoleDetails } from '$lib/shared/schemas/roles.schema';
import type { Role, RoleRow } from '$lib/shared/types/roles.types';

const roles = abacResource('role');

/*
 * The roles staff manage: the admin role, which can only be looked at, and the
 * ones they make. The 'everyone' role is not listed or editable here.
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

/** The org's roles, highest first, with the switches each has on. */
export async function listRoles(userId: string, orgId: string): Promise<Role[]> {
	await requireActiveMembership(userId, orgId);
	await roles.require(userId, orgId, null, 'read');

	return withOrgTransaction(orgId, async (client) => {
		const found = await client.query<RoleRow>(
			`SELECT ${COLUMNS} FROM public.abac_role
			 WHERE organization_id = $1 AND system_key IS DISTINCT FROM 'everyone'
			 ORDER BY weight, created_at, id`,
			[orgId]
		);
		const grants = await client.query<{
			grantee_id: string;
			resource_type: string;
			actions: string[];
		}>(
			`SELECT grantee_id, resource_type, actions FROM public.abac_grant
			 WHERE organization_id = $1 AND grantee_type = 'role' AND resource_id IS NULL`,
			[orgId]
		);
		const held = new Set(
			grants.rows.flatMap((g) => g.actions.map((action) => `${g.grantee_id} ${action}`))
		);
		const editable = await Promise.all(
			found.rows.map((role) => roles.can(userId, orgId, role.id, 'update'))
		);

		return found.rows.map((role, i) => ({
			...role,
			editable: editable[i],
			permissions: Object.entries(ROLE_PERMISSIONS)
				.filter(([, p]) => p.verbs.every((verb) => held.has(`${role.id} ${p.type}:${verb}`)))
				.map(([key]) => key)
		}));
	});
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
		return { ...result.rows[0], editable: true, permissions: [] };
	});
}

/** Renames a role or changes its description. */
export async function updateRole(
	userId: string,
	roleId: string,
	input: Partial<RoleDetails>
): Promise<void> {
	const orgId = await requireRoleOrg(userId, roleId);
	await roles.require(userId, orgId, roleId, 'update');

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
 * the caller must stay where they are (policies.toml).
 */
export async function reorderRoles(
	userId: string,
	orgId: string,
	roleIds: string[]
): Promise<void> {
	await requireActiveMembership(userId, orgId);
	await roles.require(userId, orgId, null, 'update');

	await withOrgTransaction(orgId, async (client) => {
		const current = await client.query<{ id: string }>(
			`SELECT id FROM public.abac_role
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
			if (roleIds[i] !== role.id) await roles.require(userId, orgId, role.id, 'update');
		}

		await client.query(
			`UPDATE public.abac_role r SET weight = o.position
			 FROM unnest($2::uuid[]) WITH ORDINALITY AS o(id, position)
			 WHERE r.id = o.id AND r.organization_id = $1`,
			[orgId, roleIds]
		);
	});
}

/** Turns one switch on or off for a role. Both directions are safe to repeat. */
export async function setRolePermission(
	userId: string,
	roleId: string,
	key: string,
	enabled: boolean
): Promise<void> {
	if (!isRolePermission(key)) throw error(404, 'Permission not found');
	const orgId = await requireRoleOrg(userId, roleId);
	await roles.require(userId, orgId, roleId, 'update');

	const linked = [key, ...(LINKED_PERMISSIONS[key] ?? [])];
	// Turning a switch off also turns off the ones that depend on it.
	const keys = enabled ? linked : linked.flatMap((k) => [k, ...dependentsOf(k)]);

	if (enabled) {
		for (const { type, verbs } of keys.map((k) => ROLE_PERMISSIONS[k])) {
			for (const verb of verbs) {
				if (!(await holdsAction(userId, orgId, type, verb))) {
					throw error(403, 'You can only give out permissions you have yourself.');
				}
			}
		}
	}

	await withOrgTransaction(orgId, async (client) => {
		await lockRole(client, orgId, roleId);

		const { requires } = ROLE_PERMISSIONS[key];
		if (enabled && requires) {
			const needed = ROLE_PERMISSIONS[requires];
			const result = await client.query(
				`SELECT 1 FROM public.abac_grant
				 WHERE organization_id = $1 AND resource_type = $2 AND resource_id IS NULL
				   AND grantee_type = 'role' AND grantee_id = $3 AND actions @> $4::text[]`,
				[orgId, needed.type, roleId, needed.verbs.map((verb) => `${needed.type}:${verb}`)]
			);
			if (!result.rowCount) throw error(409, 'Turn on the setting above this one first.');
		}

		const change = enabled ? grantRoleActions : revokeRoleActions;
		for (const k of keys) {
			await change(client, orgId, roleId, ROLE_PERMISSIONS[k].type, ROLE_PERMISSIONS[k].verbs);
		}
	});
}
