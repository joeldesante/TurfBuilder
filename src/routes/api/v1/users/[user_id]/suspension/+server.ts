import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { parseBody } from '$lib/server/utils/request.util';
import { suspendUserSchema } from '$lib/shared/schemas/platform-users.schema';
import { suspendUser, unsuspendUser } from '$lib/server/services/platform/platform-users.service';

/**
 * Suspends the user: they are signed out now and cannot sign in until it ends.
 *
 * @auth system grant of `platform_user:update`
 * @body reason {string} - Shown to the user when they try to sign in
 * @body expiresAt {string|null} - Optional. ISO date-time it ends; none means until lifted
 * @returns `PlatformUserDetail`. 400 for an invalid body or yourself, 403 without the grant, 404 for an unknown user, 409 for an infra admin or a deleted account
 */
export const PUT: RequestHandler = async ({ params, locals, request }) => {
	const userId = requireUser(locals);
	const targetId = parseId(params.user_id, 'user');
	return json(await suspendUser(userId, targetId, await parseBody(request, suspendUserSchema)));
};

/**
 * Lifts the suspension.
 *
 * @auth system grant of `platform_user:update`
 * @returns `PlatformUserDetail`. 400 for an invalid id, 403 without the grant, 404 for an unknown user, 409 when not suspended
 */
export const DELETE: RequestHandler = async ({ params, locals }) => {
	const userId = requireUser(locals);
	return json(await unsuspendUser(userId, parseId(params.user_id, 'user')));
};
