import { requestedPage } from '$lib/shared/utils/pagination.util';
import { orgFiltersFromUrl } from '$lib/shared/schemas/platform-organizations.schema';
import { listOrgs } from '$lib/server/services/platform/platform-organizations.service';

export async function load({ locals, url }) {
	const filters = orgFiltersFromUrl(url);
	return { filters, page: await listOrgs(locals.user!.id, filters, requestedPage(url)) };
}
