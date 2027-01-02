import { listBucketSurveys } from '$lib/server/services/canvassing/surveys.service';

export async function load({ params, parent, locals }) {
	const { bucket } = await parent();

	const surveys = await listBucketSurveys(locals.user!.id, bucket.id);
	return {
		surveys: surveys.map(({ id, name, description }) => ({ id, name, description })),
		bucketSlug: params.slug,
		listId: params.id
	};
}
