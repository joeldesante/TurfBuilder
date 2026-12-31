import { getDashboard } from '$lib/server/services/reporting/dashboard.service';
import { listMapLayers } from '$lib/server/services/maps/map-layers.service';
import { requireRule } from '$lib/server/services/access/rules.service';
import { parseRange } from '$lib/dashboard-range';

export async function load({ parent, locals, url }) {
	const { navAccess } = await parent();
	requireRule('staff_dashboard:open', { any_access: navAccess.dashboard });

	// ?bucket=<slug>; none (or an unknown slug) means the entire universe.
	// ?range=7d|30d; none (or unknown) means all time.
	// The map layers are only listed here (names and colors); the map fetches a layer's shapes
	// when it is turned on.
	const [dashboard, mapLayers] = await Promise.all([
		getDashboard(
			locals.user!.id,
			locals.organization!.id,
			url.searchParams.get('bucket'),
			parseRange(url.searchParams.get('range'))
		),
		listMapLayers(locals.user!.id, locals.organization!.id)
	]);
	return { ...dashboard, mapLayers };
}
