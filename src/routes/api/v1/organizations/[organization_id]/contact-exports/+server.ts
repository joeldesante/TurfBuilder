import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { parseBody } from '$lib/server/utils/request.util';
import { contactSelectionSchema } from '$lib/shared/schemas/contact-selection.schema';
import { startContactExport } from '$lib/server/services/contacts/contact-exports.service';

/**
 * Starts a CSV download of the selected contacts. A separate function writes the file;
 * poll `GET /api/v1/contact-exports/[export_id]` for the link.
 *
 * @auth contact:read
 * @body all {boolean} required - false with `ids`, or true with `schemaId`, `search`, `filters`, `excludedIds`
 * @returns 201 with `{ id, status, row_count, error, url }`. 400 for an invalid body or id, 401 when signed out, 403 without access, 404 when the caller is not a member, 503 when storage or functions are not set up
 */
export const POST: RequestHandler = async ({ params, locals, request }) => {
	const userId = requireUser(locals);
	const orgId = parseId(params.organization_id, 'organization');
	const selection = await parseBody(request, contactSelectionSchema);

	return json(await startContactExport(userId, orgId, selection), { status: 201 });
};
