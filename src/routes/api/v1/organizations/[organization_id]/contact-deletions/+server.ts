import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { parseBody } from '$lib/server/utils/request.util';
import { contactSelectionSchema } from '$lib/shared/schemas/contact-selection.schema';
import { deleteContacts } from '$lib/server/services/contacts/contact-bulk.service';

/**
 * Deletes the selected contacts. History, lists and turfs keep the versions they recorded.
 *
 * @auth contact:delete
 * @body all {boolean} required - false with `ids`, or true with `schemaId`, `search`, `filters`, `excludedIds`
 * @returns `{ deleted }`. 400 for an invalid body or id, 401 when signed out, 403 without access, 404 when the caller is not a member
 */
export const POST: RequestHandler = async ({ params, locals, request }) => {
	const userId = requireUser(locals);
	const orgId = parseId(params.organization_id, 'organization');
	const selection = await parseBody(request, contactSelectionSchema);

	return json(await deleteContacts(userId, orgId, selection));
};
