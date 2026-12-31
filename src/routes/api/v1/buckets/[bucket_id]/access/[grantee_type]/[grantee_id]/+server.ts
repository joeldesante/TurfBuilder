import type { RequestHandler } from './$types';
import { parseGrantee } from '$lib/server/utils/grantee.util';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { clearBucketAccess } from '$lib/server/services/organizations/bucket-access.service';

/**
 * Removes everything a bucket sets for a role or user.
 *
 * @auth `bucket:read` and `role:update`, for a role or member ranked below the caller's
 * @returns 204. 403 without the grant, 404 for an unknown bucket, role or member
 */
export const DELETE: RequestHandler = async ({ params, locals }) => {
	const userId = requireUser(locals);
	const bucketId = parseId(params.bucket_id, 'bucket');
	const grantee = parseGrantee(params.grantee_type, params.grantee_id, parseId);
	await clearBucketAccess(userId, bucketId, grantee);
	return new Response(null, { status: 204 });
};
