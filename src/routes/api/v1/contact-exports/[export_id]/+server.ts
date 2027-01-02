import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { getContactExport } from '$lib/server/services/contacts/contact-exports.service';

/**
 * One contact export, for polling until its file is ready.
 *
 * @auth contact:read
 * @returns `{ id, status, row_count, error, url }`. `url` is a short-lived download link once `status` is `completed`. 400 for an invalid id, 401 when signed out, 403 without access, 404 when the export is in none of the caller's organizations
 */
export const GET: RequestHandler = async ({ params, locals }) => {
	const userId = requireUser(locals);
	const exportId = parseId(params.export_id, 'export');

	return json(await getContactExport(userId, exportId));
};
