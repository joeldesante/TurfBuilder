import type { RequestHandler } from './$types';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { parseBody } from '$lib/server/utils/request.util';
import { reorderRoles } from '$lib/server/services/organizations/roles.service';
import { roleOrderSchema } from '$lib/shared/schemas/roles.schema';

/**
 * Sets the rank of the organization's roles.
 *
 * @auth `role:update`; roles ranked above the caller cannot move
 * @body role_ids {string[]} - Every role staff made, highest first
 * @returns 204. 400 for an invalid id or body, 403 without the grant, 409 when the list is out of date
 */
export const PUT: RequestHandler = async ({ params, locals, request }) => {
	const userId = requireUser(locals);
	const orgId = parseId(params.organization_id, 'organization');
	const { role_ids } = await parseBody(request, roleOrderSchema);
	await reorderRoles(userId, orgId, role_ids);
	return new Response(null, { status: 204 });
};
