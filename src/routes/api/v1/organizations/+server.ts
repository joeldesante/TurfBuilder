import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireUser } from '$lib/server/services/access/list-access.service';
import { parseBody } from '$lib/server/utils/request.util';
import { createOrganization } from '$lib/server/services/organizations/organizations.service';
import { listOrgs } from '$lib/server/services/platform/platform-organizations.service';
import { createOrganizationSchema } from '$lib/shared/schemas/organizations.schema';
import { requestedPage } from '$lib/shared/utils/pagination.util';
import { orgFiltersFromUrl } from '$lib/shared/schemas/platform-organizations.schema';

/**
 * Every organization on the instance, one page at a time. Deleted ones only with `status=deleted`.
 *
 * @auth system grant of `platform_organization:read`
 * @query q {string} - Optional. Matches name or slug
 * @query status {'all'|'active'|'inactive'|'suspended'|'deleted'} - Optional. Active and inactive mean used, or not, in the last 90 days
 * @query sort {'newest'|'oldest'|'members'|'recently_active'|'name'} - Optional. Default newest
 * @query page {number} - Optional. 1-based page of 100
 * @returns `{ items: PlatformOrgRow[], totalCount, page, pageSize }`. 401 when signed out, 403 without the grant
 */
export const GET: RequestHandler = async ({ locals, url }) => {
	const userId = requireUser(locals);
	return json(await listOrgs(userId, orgFiltersFromUrl(url), requestedPage(url)));
};

/**
 * Creates a new organization with the caller as its owner.
 *
 * Goes through better-auth so the default roles are created too. Fails with 403 when
 * creation is disabled in system settings and 409 when the slug is taken.
 *
 * @auth user
 * @body name {string} - Display name of the organization
 * @body slug {string} - URL slug, unique across organizations
 * @body category {'political'|'nonprofit'|'commercial'} - What kind of organization it is
 * @body description {string} - What the organization does, up to 1000 characters
 * @body is_candidate {boolean} - Optional. A candidate or campaign for office; political only
 * @body campaign_registration {string} - FEC ID or registration link. Required when `is_candidate` and political
 * @returns 201 `{ id, name, slug, created_at }`. 400 for an invalid body, 401 when signed out, 403 when creation is disabled, 409 for a taken slug
 */
export const POST: RequestHandler = async ({ locals, request }) => {
	const userId = requireUser(locals);

	const body = await parseBody(request, createOrganizationSchema);

	return json(await createOrganization(userId, body, request.headers), { status: 201 });
};
