import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { requestedPage } from '$lib/shared/utils/pagination.util';
import { listUserAudit } from '$lib/server/services/platform/platform-users.service';

/**
 * Changes infra admins made to the user, newest first, 25 to a page.
 *
 * @auth infra access
 * @query page {number} - Optional. 1-based
 * @returns `{ items: AuditEntry[], totalCount, page, pageSize }`. 400 for an invalid id, 403 without infra access
 */
export const GET: RequestHandler = async ({ params, locals, url }) => {
	const userId = requireUser(locals);
	return json(await listUserAudit(userId, parseId(params.user_id, 'user'), requestedPage(url)));
};
