import { withOrgTransaction } from '$lib/server/services/platform/database.service';
import { requireActiveMembership } from '$lib/server/services/access/list-access.service';
import { abacResource } from '$lib/server/services/access/abac.service';
import type { SearchResults } from '$lib/server/types/search.types';

const EMPTY: SearchResults = { surveys: [], turfs: [], members: [], locations: [], people: [] };

const surveyAccess = abacResource('survey');
const turfAccess = abacResource('turf');
const memberAccess = abacResource('member');
const locationAccess = abacResource('location');
const personAccess = abacResource('person');

/** A prefix-matching tsquery: "hello wor" becomes "hello:* & wor:*". */
function prefixQuery(q: string): string {
	return q
		.split(/\s+/)
		.map((w) => w.replace(/[^\w]/g, ''))
		.filter(Boolean)
		.map((w) => `${w}:*`)
		.join(' & ');
}

/**
 * Searches the org for `q` (at least two characters, or nothing is returned).
 * Surveys and turfs are judged bucket by bucket; every other kind is searched
 * only when the caller may read that type as a whole. 404 unless the caller is a member.
 */
export async function searchOrganization(
	userId: string,
	orgId: string,
	q: string
): Promise<SearchResults> {
	await requireActiveMembership(userId, orgId);
	const text = q.trim();
	if (text.length < 2) return EMPTY;

	const [mayMembers, mayLocations, mayPeople] = await Promise.all([
		memberAccess.can(userId, orgId, null, 'read'),
		locationAccess.can(userId, orgId, null, 'read'),
		personAccess.can(userId, orgId, null, 'read')
	]);

	return withOrgTransaction(orgId, async (client) => {
		const slug = await client.query<{ slug: string }>(
			`SELECT slug FROM auth.organization WHERE id = $1`,
			[orgId]
		);
		const orgSlug = slug.rows[0].slug;
		const tsquery = prefixQuery(text);
		const none = { rows: [] as never[] };

		const surveys = tsquery
			? await client.query<{
					id: string;
					title: string;
					subtitle: string;
					bucket_slug: string;
					bucket_id: string;
				}>(
					`SELECT s.id, s.name AS title, COALESCE(s.description, '') AS subtitle, b.slug AS bucket_slug, b.id AS bucket_id
						   FROM universe.survey s
						   JOIN universe.bucket b ON b.id = s.bucket_id AND b.org_id = s.org_id AND b.deleted_at IS NULL
						  WHERE s.org_id = $1
						    AND to_tsvector('simple', s.name || ' ' || COALESCE(s.description, ''))
						        @@ to_tsquery('simple', $2)
						  LIMIT 50`,
					[orgId, tsquery]
				)
			: none;

		const turfs = await client.query<{
			id: string;
			title: string;
			list_id: string;
			bucket_slug: string;
			bucket_id: string;
		}>(
			`SELECT t.id, t.code AS title, t.list_id, b.slug AS bucket_slug, b.id AS bucket_id
					   FROM universe.turf t
					   JOIN universe.list l ON l.id = t.list_id AND l.org_id = t.org_id
					   JOIN universe.bucket b ON b.id = l.bucket AND b.org_id = t.org_id AND b.deleted_at IS NULL
					  WHERE t.org_id = $1 AND t.code ILIKE '%' || $2 || '%'
					  LIMIT 50`,
			[orgId, text]
		);

		/** The first five the caller may read, each judged by the bucket it is in. */
		const readable = async <T extends { bucket_id: string }>(
			access: typeof surveyAccess,
			rows: T[]
		) => {
			const may = await Promise.all(
				rows.map((row) => access.can(userId, orgId, null, 'read', { bucket_id: row.bucket_id }))
			);
			return rows.filter((_, i) => may[i]).slice(0, 5);
		};

		const members = !mayMembers
			? none
			: await client.query<{ id: string; title: string; subtitle: string }>(
					`SELECT u.id, u.name AS title, u.email AS subtitle
					   FROM auth.member m
					   JOIN auth.user u ON u.id = m.user_id
					  WHERE m.organization_id = $1
					    AND (u.name ILIKE '%' || $2 || '%' OR u.email ILIKE '%' || $2 || '%')
					  LIMIT 5`,
					[orgId, text]
				);

		const locations =
			mayLocations && tsquery
				? await client.query<{ id: string; title: string; subtitle: string }>(
						`SELECT entity_id AS id, COALESCE(name, address_line_1, '') AS title,
						        COALESCE(address_line_1 || ', ' || city, address_line_1, city, '') AS subtitle
						   FROM universe.v_contacts
						  WHERE to_tsvector('simple', COALESCE(name, '') || ' ' || COALESCE(address_line_1, '') || ' ' || COALESCE(city, ''))
						        @@ to_tsquery('simple', $1)
						  LIMIT 5`,
						[tsquery]
					)
				: none;

		const people = !mayPeople
			? none
			: await client.query<{ id: string; title: string; subtitle: string }>(
					`SELECT vp.id,
			        COALESCE(
			          NULLIF(TRIM(COALESCE(vp.first_name, '') || ' ' || COALESCE(vp.last_name, '')), ''),
			          'Unknown') AS title,
			        COALESCE(vp.email, '') AS subtitle
			   FROM universe.v_people vp
			  WHERE vp.first_name ILIKE '%' || $1 || '%'
			     OR vp.last_name  ILIKE '%' || $1 || '%'
			     OR vp.email      ILIKE '%' || $1 || '%'
			  LIMIT 5`,
					[text]
				);

		const base = `/o/${orgSlug}/s`;
		return {
			surveys: (await readable(surveyAccess, surveys.rows)).map((r) => ({
				id: r.id,
				title: r.title,
				subtitle: r.subtitle,
				href: `${base}/universe/buckets/${r.bucket_slug}/surveys/${r.id}`
			})),
			turfs: (await readable(turfAccess, turfs.rows)).map((r) => ({
				id: r.id,
				title: r.title,
				subtitle: '',
				href: `${base}/universe/buckets/${r.bucket_slug}/lists/${r.list_id}/turfs/${r.id}`
			})),
			members: members.rows.map((r) => ({ ...r, href: `${base}/members/${r.id}` })),
			locations: locations.rows.map((r) => ({ ...r, href: `${base}/universe/entity/${r.id}` })),
			people: people.rows.map((r) => ({ ...r, href: `${base}/universe/people/${r.id}` }))
		};
	});
}
