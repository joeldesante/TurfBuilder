import { getNavAccess } from '$lib/server/services/access/nav-access.service';

export async function load({ parent, locals }) {
	// The layout redirects anyone signed out or outside the organization.
	await parent();

	const navAccess = await getNavAccess(locals.user!.id, locals.organization!.id);
	return { canOpenDashboard: navAccess.dashboard };
}
