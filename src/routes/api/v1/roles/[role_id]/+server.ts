import type { RequestHandler } from './$types';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { parseBody } from '$lib/server/utils/request.util';
import { deleteRole, updateRole } from '$lib/server/services/organizations/roles.service';
import { updateRoleSchema } from '$lib/shared/schemas/roles.schema';

/**
 * Renames a role or changes its description.
 *
 * @auth `role:update`, on a role not ranked above the caller's
 * @body name {string} - Optional
 * @body description {string} - Optional
 * @returns 204. 400 for an invalid id or body, 403 without the grant, 404 for an unknown role, 409 for a name in use
 */
export const PATCH: RequestHandler = async ({ params, locals, request }) => {
	const userId = requireUser(locals);
	const roleId = parseId(params.role_id, 'role');
	await updateRole(userId, roleId, await parseBody(request, updateRoleSchema));
	return new Response(null, { status: 204 });
};

/**
 * Deletes a role and its grants.
 *
 * @auth `role:delete`, on a role not ranked above the caller's
 * @returns 204. 400 for an invalid id, 403 without the grant, 404 for an unknown role
 */
export const DELETE: RequestHandler = async ({ params, locals }) => {
	const userId = requireUser(locals);
	await deleteRole(userId, parseId(params.role_id, 'role'));
	return new Response(null, { status: 204 });
};
