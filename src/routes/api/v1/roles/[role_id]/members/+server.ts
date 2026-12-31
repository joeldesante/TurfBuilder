import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { parseId, requireUser } from '$lib/server/services/access/list-access.service';
import { listRoleMembers } from '$lib/server/services/organizations/roles.service';
import { MEMBER_SORTS } from '$lib/shared/types/member-sort.types';
import { requestedPage } from '$lib/shared/utils/pagination.util';

/**
 * The people assigned a role, one page at a time, by name unless `sort` says otherwise.
 *
 * @auth `role:read` and `member:read`
 * @query page {number} - Optional. 1-based page of 100; out-of-range values are clamped to the nearest page
 * @query q {string} - Optional. Only people whose name or email contains this
 * @query sort {string} - Optional. `name`, `newest` or `oldest`
 * @returns `{ items: Array<{ id, member_id, name, email, joined_at, account_created_at, roles, last_active_day, removable }>, totalCount, page, pageSize }`. 400 for an invalid id, 401 when signed out, 403 without the grants, 404 for an unknown role
 */
export const GET: RequestHandler = async ({ params, locals, url }) => {
	const userId = requireUser(locals);
	const roleId = parseId(params.role_id, 'role');
	const q = url.searchParams.get('q')?.slice(0, 200) || undefined;
	const sort = MEMBER_SORTS.find((s) => s === url.searchParams.get('sort'));
	return json(await listRoleMembers(userId, roleId, requestedPage(url), q, sort));
};
