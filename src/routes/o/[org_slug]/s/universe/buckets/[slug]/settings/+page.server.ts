import { error } from '@sveltejs/kit';
import { getBucketAbilities } from '$lib/server/services/contacts/buckets.service';
import { getBucketAccess } from '$lib/server/services/organizations/bucket-access.service';

export async function load({ locals, parent }) {
	if (!locals.user) throw error(401, 'Unauthorized');

	const { bucket } = await parent();
	const [abilities, access] = await Promise.all([
		getBucketAbilities(locals.user.id, bucket.id),
		getBucketAccess(locals.user.id, bucket.id)
	]);
	return { ...abilities, access };
}
