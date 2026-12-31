import { error } from '@sveltejs/kit';
import { requestedPage } from '$lib/shared/utils/pagination.util';
import { listMembers } from '$lib/server/services/organizations/members.service';
import { listInviteLinks } from '$lib/server/services/organizations/invite-links.service';

export async function load({ locals, url }) {
	if (!locals.user) throw error(401, 'Unauthorized');

	const userId = locals.user.id;
	const orgId = locals.organization!.id;

	const [members, invites] = await Promise.all([
		listMembers(userId, orgId, requestedPage(url)),
		// Viewing members does not take access to invites: without it there are none to show.
		listInviteLinks(userId, orgId).catch((e) => {
			if (e?.status !== 403) throw e;
			return { links: [], slugInviteEnabled: false };
		})
	]);

	return {
		members: members.items,
		totalCount: members.totalCount,
		page: members.page,
		pageSize: members.pageSize,
		inviteLinks: invites.links,
		slugInviteEnabled: invites.slugInviteEnabled
	};
}
