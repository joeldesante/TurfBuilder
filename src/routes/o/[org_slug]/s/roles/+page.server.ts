import { error } from '@sveltejs/kit';
import { getRoleAbilities, listRoles } from '$lib/server/services/organizations/roles.service';

export async function load({ locals }) {
	if (!locals.user || !locals.organization) throw error(401, 'Unauthorized');

	const { id } = locals.organization;
	const [roles, abilities] = await Promise.all([
		listRoles(locals.user.id, id),
		getRoleAbilities(locals.user.id, id)
	]);
	return { organizationId: id, roles, ...abilities };
}
