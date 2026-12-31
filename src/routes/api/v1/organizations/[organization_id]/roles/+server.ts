import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { createRole, listRoles } from '$lib/server/services/organizations/roles.service';

/**
 * The organization's roles, highest first.
 *
 * @auth `role:read`
 * @returns `Role[]`. 400 for an invalid id, 401 when signed out, 403 without the grant, 404 when the caller is not a member
 */
export const GET: RequestHandler = async ({ params, locals }) => {
	const userId = requireUser(locals);
	return json(await listRoles(userId, parseId(params.organization_id, 'organization')));
};

/**
 * Adds a role with a placeholder name and no permissions.
 *
 * @auth `role:create`
 * @returns 201 with the new `Role`
 */
export const POST: RequestHandler = async ({ params, locals }) => {
	const userId = requireUser(locals);
	const orgId = parseId(params.organization_id, 'organization');
	return json(await createRole(userId, orgId), { status: 201 });
};
