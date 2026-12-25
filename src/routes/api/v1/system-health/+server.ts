import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireUser } from '$lib/server/services/access/list-access.service';
import { getSystemHealth } from '$lib/server/services/platform/system-health.service';

/**
 * How the running instance is doing: Node and Postgres versions, database size and largest tables,
 * connection pool use, and whether mail, storage, and Chromium are set up.
 *
 * @auth system grant of `system_health:read`
 * @returns `SystemHealth`. 401 when signed out, 403 without the grant
 */
export const GET: RequestHandler = async ({ locals }) => {
	return json(await getSystemHealth(requireUser(locals)));
};
