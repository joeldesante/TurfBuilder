import { error } from '@sveltejs/kit';
import type { BucketGrantee } from '$lib/shared/types/bucket-access.types';

/** The role or user a URL names. 404 for any other kind, 400 for an id that is not a UUID. */
export function parseGrantee(
	type: string | undefined,
	id: string | undefined,
	parseId: (value: string | undefined, name: string) => string
): BucketGrantee {
	if (type !== 'role' && type !== 'user') throw error(404, 'Not found');
	return { type, id: parseId(id, type) };
}
