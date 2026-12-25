import type { RequestHandler } from './$types';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { parseBody } from '$lib/server/utils/request.util';
import { suspendOrgSchema } from '$lib/shared/schemas/platform-organizations.schema';
import { suspendOrg, unsuspendOrg } from '$lib/server/services/platform/platform-organizations.service';

/**
 * Suspends the organization: its members see a suspended page instead of it. Nothing is deleted.
 *
 * @auth system grant of `platform_organization:update`
 * @body reason {string} - Why, for the audit log
 * @returns 204. 400 for an invalid body, 403 without the grant, 404 for an unknown org, 409 when already suspended or deleted
 */
export const PUT: RequestHandler = async ({ params, locals, request }) => {
	const userId = requireUser(locals);
	const orgId = parseId(params.organization_id, 'organization');
	const { reason } = await parseBody(request, suspendOrgSchema);
	await suspendOrg(userId, orgId, reason);
	return new Response(null, { status: 204 });
};

/**
 * Lifts the suspension.
 *
 * @auth system grant of `platform_organization:update`
 * @returns 204. 400 for an invalid id, 403 without the grant, 404 for an unknown org, 409 when not suspended
 */
export const DELETE: RequestHandler = async ({ params, locals }) => {
	const userId = requireUser(locals);
	await unsuspendOrg(userId, parseId(params.organization_id, 'organization'));
	return new Response(null, { status: 204 });
};
