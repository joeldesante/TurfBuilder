import { parseId } from '$lib/server/services/access/list-access.service';
import { requestedPage } from '$lib/shared/utils/pagination.util';
import {
	getOrg,
	listOrgActivity,
	listOrgAudit,
	listOrgInvitations,
	listOrgMembers
} from '$lib/server/services/platform/platform-organizations.service';
import { getOrgActivitySeries } from '$lib/server/services/reporting/platform-metrics.service';
import type { OrgTab } from '$pages/infra/orgs/InfraOrgDetailPage.svelte';

const TABS: OrgTab[] = ['overview', 'members', 'invitations', 'activity', 'audit'];

export async function load({ locals, params, url }) {
	const userId = locals.user!.id;
	const orgId = parseId(params.org_id, 'organization');
	const requestedTab = url.searchParams.get('tab') as OrgTab | null;
	const tab: OrgTab = requestedTab && TABS.includes(requestedTab) ? requestedTab : 'overview';
	const page = requestedPage(url);

	const org = await getOrg(userId, orgId);

	return {
		org,
		tab,
		members: tab === 'members' ? await listOrgMembers(userId, orgId, page) : null,
		invitations: tab === 'invitations' ? await listOrgInvitations(userId, orgId) : null,
		activity: tab === 'activity' ? await listOrgActivity(userId, orgId, page) : null,
		audit: tab === 'audit' ? await listOrgAudit(userId, orgId, page) : null,
		activitySeries: tab === 'overview' ? await getOrgActivitySeries(userId, orgId) : []
	};
}
