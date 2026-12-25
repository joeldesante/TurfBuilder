import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { startImpersonation } from '$lib/server/services/access/impersonation.service';
import { analytics } from '$lib/server/services/platform/analytics/analytics.service';

/**
 * Signs the caller in as the user for an hour. The response sets the new
 * session cookie; the caller's own session is restored by
 * DELETE /api/v1/impersonations/current.
 *
 * @auth system grant of `platform_user:impersonate`
 * @returns `{ userId, expiresAt }`. 400 for an invalid id or yourself, 403 without the grant or for an infra admin, 404 for an unknown user, 409 for a deleted account
 */
export const POST: RequestHandler = async ({ params, locals, request }) => {
	const userId = requireUser(locals);
	const targetUserId = parseId(params.user_id, 'user');
	const result = await startImpersonation(userId, targetUserId, request.headers);
	analytics.capture(userId, 'user_impersonation_started', {
		target_user_id: targetUserId
	});
	return json(result, { status: 201 });
};
