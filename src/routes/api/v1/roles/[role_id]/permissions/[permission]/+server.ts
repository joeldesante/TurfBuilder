import { z } from 'zod';
import type { RequestHandler } from './$types';
import { parseBody } from '$lib/server/utils/request.util';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { setRolePermission } from '$lib/server/services/organizations/roles.service';

const effect = z.object({ effect: z.enum(['allow', 'deny']) });

/**
 * Sets a permission to Allow or Deny for a role.
 *
 * @auth `role:update`, on a role not ranked above the caller's; allowing also takes holding the actions
 * @body effect {'allow'|'deny'} - What the role says about the permission
 * @returns 204. 400 for an invalid body, 403 without the grant, 404 for an unknown role or permission, 409 when the permission it depends on is denied
 */
export const PUT: RequestHandler = async ({ params, locals, request }) => {
	const userId = requireUser(locals);
	const roleId = parseId(params.role_id, 'role');
	const body = await parseBody(request, effect);
	await setRolePermission(userId, roleId, params.permission!, body.effect);
	return new Response(null, { status: 204 });
};

/**
 * Sets a permission back to Inherit.
 *
 * @auth `role:update`, on a role not ranked above the caller's; lifting a Deny also takes holding the actions
 * @returns 204. 403 without the grant, 404 for an unknown role or permission
 */
export const DELETE: RequestHandler = async ({ params, locals }) => {
	const userId = requireUser(locals);
	const roleId = parseId(params.role_id, 'role');
	await setRolePermission(userId, roleId, params.permission!, 'inherit');
	return new Response(null, { status: 204 });
};
