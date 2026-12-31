import { error } from '@sveltejs/kit';
import { parseId } from '$lib/server/services/access/list-access.service';
import { listRoleChoices } from '$lib/server/services/organizations/roles.service';
import { getMember } from '$lib/server/services/organizations/members.service';

export async function load({ locals, params }) {
	if (!locals.user || !locals.organization) throw error(401, 'Unauthorized');

	const memberId = parseId(params.member_id, 'member');
	const [userId, orgId] = [locals.user.id, locals.organization.id];
	const member = await getMember(userId, orgId, memberId);
	// Without access to roles there is nothing to choose from.
	const roleChoices = await listRoleChoices(userId, orgId, memberId).catch((e) => {
		if (e?.status !== 403) throw e;
		return [];
	});
	return { member, roleChoices };
}
