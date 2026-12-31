import { z } from 'zod';
import type { RequestHandler } from './$types';
import { parseBody } from '$lib/server/utils/request.util';
import { parseGrantee } from '$lib/server/utils/grantee.util';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { setBucketPermission } from '$lib/server/services/organizations/bucket-access.service';

const effect = z.object({ effect: z.enum(['allow', 'deny']) });

/**
 * Sets a permission to Allow or Deny for a role or user in one bucket.
 *
 * @auth `bucket:read` and `role:update`, for a role or member ranked below the caller's; allowing also takes holding the actions
 * @body effect {'allow'|'deny'} - What the bucket says about the permission
 * @returns 204. 400 for an invalid body, 403 without the grant, 404 for an unknown bucket, role, member or permission, 409 when the permission it depends on is denied
 */
export const PUT: RequestHandler = async ({ params, locals, request }) => {
	const userId = requireUser(locals);
	const bucketId = parseId(params.bucket_id, 'bucket');
	const grantee = parseGrantee(params.grantee_type, params.grantee_id, parseId);
	const body = await parseBody(request, effect);
	await setBucketPermission(userId, bucketId, grantee, params.permission!, body.effect);
	return new Response(null, { status: 204 });
};

/**
 * Sets a permission back to Inherit in one bucket.
 *
 * @auth `bucket:read` and `role:update`, for a role or member ranked below the caller's
 * @returns 204. 403 without the grant, 404 for an unknown bucket, role, member or permission
 */
export const DELETE: RequestHandler = async ({ params, locals }) => {
	const userId = requireUser(locals);
	const bucketId = parseId(params.bucket_id, 'bucket');
	const grantee = parseGrantee(params.grantee_type, params.grantee_id, parseId);
	await setBucketPermission(userId, bucketId, grantee, params.permission!, 'inherit');
	return new Response(null, { status: 204 });
};
