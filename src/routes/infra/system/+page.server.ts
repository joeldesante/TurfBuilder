import { getSystemHealth } from '$lib/server/services/platform/system-health.service';

export async function load({ locals }) {
	return { health: await getSystemHealth(locals.user!.id) };
}
