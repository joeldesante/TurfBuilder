import type { RequestHandler } from './$types';
import { requireUser } from '$lib/server/services/access/list-access.service';
import { testStorageConnection } from '$lib/server/services/platform/system-tests.service';

/**
 * Writes and deletes a small probe object, to prove the bucket works with the current settings.
 *
 * @auth system grant of `system_setting:update`
 * @returns 204. 403 without the grant, 409 when storage is not set up, 502 when the bucket cannot be reached
 */
export const POST: RequestHandler = async ({ locals }) => {
	await testStorageConnection(requireUser(locals));
	return new Response(null, { status: 204 });
};
