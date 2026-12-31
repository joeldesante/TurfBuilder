import { redirect } from '@sveltejs/kit';
import {
	isOrgCreationAllowed,
	listMyOrganizations
} from '$lib/server/services/organizations/organizations.service';

export async function load({ locals }) {
	// The layout redirects too, but loads run side by side.
	if (!locals.user) throw redirect(303, '/auth/signin');

	const [organizations, allowCreation] = await Promise.all([
		listMyOrganizations(locals.user.id),
		isOrgCreationAllowed()
	]);
	return { organizations, allowCreation };
}
