import type { RequestHandler } from './$types';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { parseBody } from '$lib/server/utils/request.util';
import { contactSelectionSchema } from '$lib/shared/schemas/contact-selection.schema';
import { exportContacts } from '$lib/server/services/contacts/contact-bulk.service';

/**
 * The selected contacts as a CSV file.
 *
 * @auth contact:read
 * @body all {boolean} required - false with `ids`, or true with `schemaId`, `search`, `filters`, `excludedIds`
 * @returns the CSV. 400 for an invalid body or id, 401 when signed out, 403 without access, 404 when the caller is not a member
 */
export const POST: RequestHandler = async ({ params, locals, request }) => {
	const userId = requireUser(locals);
	const orgId = parseId(params.organization_id, 'organization');
	const selection = await parseBody(request, contactSelectionSchema);
	const date = new Date().toISOString().slice(0, 10);

	return new Response(await exportContacts(userId, orgId, selection), {
		headers: {
			'content-type': 'text/csv; charset=utf-8',
			'content-disposition': `attachment; filename="contacts-${date}.csv"`,
			'cache-control': 'no-store'
		}
	});
};
