import type { RequestHandler } from './$types';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { setRolePermission } from '$lib/server/services/organizations/roles.service';

const set =
	(enabled: boolean): RequestHandler =>
	async ({ params, locals }) => {
		const userId = requireUser(locals);
		const roleId = parseId(params.role_id, 'role');
		await setRolePermission(userId, roleId, params.permission!, enabled);
		return new Response(null, { status: 204 });
	};

/**
 * Turns a permission on for a role.
 *
 * @auth `role:update`, on a role not ranked above the caller's, for actions the caller holds
 * @returns 204. 403 without the grant, 404 for an unknown role or permission, 409 when the permission it depends on is off
 */
export const PUT = set(true);

/**
 * Turns a permission off for a role, along with the ones that depend on it.
 *
 * @auth `role:update`, on a role not ranked above the caller's
 * @returns 204. 403 without the grant, 404 for an unknown role or permission
 */
export const DELETE = set(false);
