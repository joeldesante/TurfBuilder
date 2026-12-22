import type { RequestHandler } from './$types';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { removeMember } from '$lib/server/services/organizations/members.service';

/**
 * Removes someone from their organization. Staff cannot remove themselves.
 *
 * @auth signed in
 * @returns 204. 400 for an invalid id or when removing yourself, 401 when signed out, 404 for a member the caller cannot see, 409 for the only owner
 */
export const DELETE: RequestHandler = async ({ params, locals }) => {
	const userId = requireUser(locals);
	await removeMember(userId, parseId(params.member_id, 'member'));
	return new Response(null, { status: 204 });
};
