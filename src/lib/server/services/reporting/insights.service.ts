import { withOrgTransaction } from '$lib/server/services/platform/database.service';
import { requireActiveMembership } from '$lib/server/services/access/list-access.service';
import { abacResource } from '$lib/server/services/access/abac.service';

const people = abacResource('person');
const locations = abacResource('location');

/** Counts for the staff insight pages. */

/** How many people and locations the organization has now. 404 unless the caller is a member, 403 without staff access. */
export async function getUniverseStats(
	userId: string,
	orgId: string
): Promise<{ people: number; locations: number }> {
	await requireActiveMembership(userId, orgId);
	await people.require(userId, orgId, null, 'read');
	await locations.require(userId, orgId, null, 'read');

	return withOrgTransaction(orgId, async (client) => {
		const result = await client.query<{ people: string; locations: string }>(
			`SELECT
			   (SELECT COUNT(*) FROM universe.org_person WHERE org_id = $1 AND valid_to IS NULL)::text AS people,
			   (SELECT COUNT(*) FROM universe.org_contact WHERE org_id = $1 AND valid_to IS NULL)::text AS locations`,
			[orgId]
		);
		return {
			people: parseInt(result.rows[0].people, 10),
			locations: parseInt(result.rows[0].locations, 10)
		};
	});
}
