import { listPendingReviews } from '$lib/server/services/contacts/suggestions.service';

export async function load({ locals }) {
	const { suggestions, edits } = await listPendingReviews(locals.user!.id, locals.organization!.id);

	return {
		suggestions,
		edits
	};
}
