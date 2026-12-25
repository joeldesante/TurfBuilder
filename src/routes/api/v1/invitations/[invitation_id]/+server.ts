import type { RequestHandler } from './$types';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { cancelInvitation } from '$lib/server/services/platform/platform-organizations.service';

/**
 * Cancels a pending email invitation.
 *
 * @auth system grant of `platform_organization:update`
 * @returns 204. 400 for an invalid id, 403 without the grant, 404 when there is no pending invitation with that id
 */
export const DELETE: RequestHandler = async ({ params, locals }) => {
	const userId = requireUser(locals);
	await cancelInvitation(userId, parseId(params.invitation_id, 'invitation'));
	return new Response(null, { status: 204 });
};
