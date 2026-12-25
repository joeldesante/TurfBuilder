import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireUser } from '$lib/server/services/access/list-access.service';
import { requestedPage } from '$lib/shared/utils/pagination.util';
import { emailLogFiltersFromUrl } from '$lib/shared/schemas/email-log.schema';
import { listEmailLog } from '$lib/server/services/platform/email-log.service';

/**
 * Every email the app tried to send, newest first, 100 to a page.
 *
 * @auth system grant of `email_log:read`
 * @query status {string} - Optional: sent, skipped, or failed
 * @query template {string} - Optional template key
 * @query recipient {string} - Optional exact address
 * @query page {number} - Page number, from 1
 * @returns `Page<EmailLogEntry>`. 401 when signed out, 403 without the grant
 */
export const GET: RequestHandler = async ({ locals, url }) => {
	const userId = requireUser(locals);
	return json(await listEmailLog(userId, emailLogFiltersFromUrl(url), requestedPage(url)));
};
