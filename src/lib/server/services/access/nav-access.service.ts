// @abac-public-file only asks what the caller may do; every page checks again itself
import { holdsAction } from '$lib/server/services/access/abac.service';
import type { NavAccess } from '$lib/shared/types/nav-access.types';

/** The actions each sidebar link's page needs, all of them. */
const NEEDS: Record<keyof NavAccess, string[]> = {
	dashboard: ['location:read', 'map_layer:read'],
	createBucket: ['bucket:create'],
	contacts: ['contact:read', 'contact_schema:read'],
	contactSchemas: ['contact_schema:read'],
	mapEditor: ['map_editor:read'],
	metrics: ['person:read', 'location:read'],
	members: ['member:read'],
	roles: ['role:read'],
	bucketFilters: ['bucket:update'],
	bucketSettings: ['bucket:update'],
	people: ['person:read'],
	locations: ['location:read'],
	scripts: ['script:read'],
	surveys: ['survey:read'],
	lists: ['list:read']
};

export async function getNavAccess(userId: string, orgId: string): Promise<NavAccess> {
	const entries = await Promise.all(
		Object.entries(NEEDS).map(async ([link, actions]) => {
			const held = await Promise.all(
				actions.map((action) => {
					const [type, verb] = action.split(':');
					return holdsAction(userId, orgId, type, verb);
				})
			);
			return [link, held.every(Boolean)];
		})
	);
	return Object.fromEntries(entries) as NavAccess;
}
