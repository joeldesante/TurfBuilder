import { requestedPage } from '$lib/shared/utils/pagination.util';
import { auditFiltersFromUrl } from '$lib/shared/schemas/audit.schema';
import { listAuditEvents } from '$lib/server/services/platform/audit.service';

export async function load({ locals, url }) {
	const filters = auditFiltersFromUrl(url);
	return { filters, page: await listAuditEvents(locals.user!.id, filters, requestedPage(url)) };
}
