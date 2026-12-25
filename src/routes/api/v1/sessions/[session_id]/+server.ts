import type { RequestHandler } from './$types';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { revokeSession } from '$lib/server/services/platform/platform-users.service';

/**
 * Ends one session.
 *
 * @auth system grant of `platform_user:update`
 * @returns 204. 400 for an invalid id, 401 when signed out, 403 without the grant, 404 for an unknown session
 */
export const DELETE: RequestHandler = async ({ params, locals }) => {
	const userId = requireUser(locals);
	await revokeSession(userId, parseId(params.session_id, 'session'));
	return new Response(null, { status: 204 });
};
