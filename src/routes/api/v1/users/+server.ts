import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireUser } from '$lib/server/services/access/list-access.service';
import { requestedPage } from '$lib/shared/utils/pagination.util';
import { userFiltersFromUrl } from '$lib/shared/schemas/platform-users.schema';
import { listUsers } from '$lib/server/services/platform/platform-users.service';

/**
 * Every user on the instance, one page at a time.
 *
 * @auth system grant of `platform_user:read`
 * @query q {string} - Optional. Matches name, email, or username
 * @query status {'all'|'unverified'|'suspended'|'two_factor'|'no_orgs'|'never_active'} - Optional
 * @query sort {'newest'|'oldest'|'recently_active'|'name'} - Optional. Default newest
 * @query page {number} - Optional. 1-based page of 100
 * @returns `{ items: PlatformUserRow[], totalCount, page, pageSize }`. 401 when signed out, 403 without the grant
 */
export const GET: RequestHandler = async ({ locals, url }) => {
	const userId = requireUser(locals);
	return json(await listUsers(userId, userFiltersFromUrl(url), requestedPage(url)));
};
