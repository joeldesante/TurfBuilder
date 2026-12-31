// @abac-public-file only asks what the caller may do; every page checks again itself
import { holdsAction } from '$lib/server/services/access/abac.service';
import { getBucketNavigation } from '$lib/server/services/contacts/buckets.service';
import type { NavAccess } from '$lib/shared/types/nav-access.types';

/** The actions each sidebar link's page needs, all of them. */
const NEEDS: Record<Exclude<keyof NavAccess, 'dashboard'>, string[]> = {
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

/** The dashboard is open to anyone who can open something else on the staff side. */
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
	const links = Object.fromEntries(entries) as Omit<NavAccess, 'dashboard'>;
	// A grant inside one bucket opens no org-wide link, but the bucket itself is listed.
	const dashboard =
		Object.values(links).some(Boolean) || (await getBucketNavigation(userId, orgId)).length > 0;
	return { ...links, dashboard };
}
