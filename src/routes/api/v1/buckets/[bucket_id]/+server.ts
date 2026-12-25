import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import type { RequestHandler } from './$types';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { bucketFiltersSchema } from '$lib/shared/schemas/filters.schema';
import {
	deleteBucket,
	getBucket,
	replaceBucket,
	updateBucket
} from '$lib/server/services/contacts/buckets.service';
import { analytics } from '$lib/server/services/platform/analytics/analytics.service';

const slugSchema = z
	.string()
	.trim()
	.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase letters, numbers, and hyphens');

const putSchema = z.object({
	name: z.string().trim().min(1),
	slug: slugSchema,
	filters: bucketFiltersSchema
});

const patchSchema = putSchema.partial();

/**
 * One bucket.
 *
 * @auth staff
 * @returns The bucket, with `filters` null if it was made before the filter editor and its old filter could not be converted. 400 for an invalid id, 401 when signed out, 403 without staff access, 404 when it is not in the caller's organizations
 */
export const GET: RequestHandler = async ({ params, locals }) => {
	const userId = requireUser(locals);
	const bucketId = parseId(params.bucket_id, 'bucket');

	return json(await getBucket(userId, bucketId));
};

/**
 * Replaces a bucket's name, slug, and filters. All three are required.
 *
 * @auth staff
 * @body name {string} - Display name of the bucket
 * @body slug {string} - URL slug, unique within the organization
 * @body filters {object} - What the bucket selects: `{ v: 2, people, locations }`
 * @returns The bucket. 400 for an invalid id or body, 401 when signed out, 403 without staff access, 404 when it is not in the caller's organizations, 409 for a taken slug
 */
export const PUT: RequestHandler = async ({ params, locals, request }) => {
	const userId = requireUser(locals);
	const bucketId = parseId(params.bucket_id, 'bucket');

	const body = putSchema.safeParse(await request.json().catch(() => null));
	if (!body.success) throw error(400, body.error.issues[0].message);

	const bucket = await replaceBucket(userId, bucketId, body.data);
	analytics.capture(userId, 'bucket_updated', {
		bucket_id: bucketId,
		update_mode: 'replace',
		changed_fields: Object.keys(body.data)
	});

	return json(bucket);
};

/**
 * Updates the given fields of a bucket and leaves the rest as they are.
 *
 * @auth staff
 * @body name {string} - Optional. Display name of the bucket
 * @body slug {string} - Optional. URL slug, unique within the organization
 * @body filters {object} - Optional. What the bucket selects: `{ v: 2, people, locations }`
 * @returns The bucket. 400 for an invalid id or body, 401 when signed out, 403 without staff access, 404 when it is not in the caller's organizations, 409 for a taken slug
 */
export const PATCH: RequestHandler = async ({ params, locals, request }) => {
	const userId = requireUser(locals);
	const bucketId = parseId(params.bucket_id, 'bucket');

	const body = patchSchema.safeParse(await request.json().catch(() => null));
	if (!body.success) throw error(400, body.error.issues[0].message);

	const bucket = await updateBucket(userId, bucketId, body.data);
	analytics.capture(userId, 'bucket_updated', {
		bucket_id: bucketId,
		update_mode: 'partial',
		changed_fields: Object.keys(body.data)
	});

	return json(bucket);
};

/**
 * Deletes a bucket. The bucket is marked deleted, not removed: it disappears from every list and its pages answer 404, while its lists, surveys, scripts, and turfs stay as they are. Its slug can be used again.
 *
 * @auth staff
 * @returns 204. 400 for an invalid id, 401 when signed out, 403 without staff access, 404 when it is not in the caller's organizations or is already deleted
 */
export const DELETE: RequestHandler = async ({ params, locals }) => {
	const userId = requireUser(locals);
	const bucketId = parseId(params.bucket_id, 'bucket');

	await deleteBucket(userId, bucketId);
	analytics.capture(userId, 'bucket_deleted', { bucket_id: bucketId });

	return new Response(null, { status: 204 });
};
