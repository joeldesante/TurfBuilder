import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { listUserMemberships } from '$lib/server/services/platform/platform-users.service';

/**
 * The organizations the user belongs to, with their role and last activity in each.
 *
 * @auth system grant of `platform_user:read`
 * @returns `UserMembership[]`. 400 for an invalid id, 401 when signed out, 403 without the grant
 */
export const GET: RequestHandler = async ({ params, locals }) => {
	const userId = requireUser(locals);
	return json(await listUserMemberships(userId, parseId(params.user_id, 'user')));
};
