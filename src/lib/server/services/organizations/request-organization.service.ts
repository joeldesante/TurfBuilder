// @abac-public-file resolves the request's org from its slug, before any access check
import { requireRule } from '$lib/server/services/access/rules.service';
import { error } from '@sveltejs/kit';
import { POOL, withOrgTransaction } from '$lib/server/services/platform/database.service';
import type { OrgRow, RequestOrganization } from '$lib/server/types/request-organization.types';

/** The organization as the caller sees it, or null when they are not a member. */
async function withMembership(userId: string, org: OrgRow): Promise<RequestOrganization | null> {
	const resolved = await withOrgTransaction(org.id, async (client) => {
		const member = await client.query(
			`SELECT 1 FROM auth.member WHERE organization_id = $1 AND user_id = $2`,
			[org.id, userId]
		);
		return member.rowCount === 0 ? null : true;
	});
	if (!resolved) return null;

	return {
		id: org.id,
		name: org.name,
		slug: org.slug
	};
}

/**
 * The organization at `/o/{slug}` for `hooks.server.ts`, or null when there is
 * none by that slug (a deleted one counts as none) or the caller is not a
 * member. 403 for a suspended one.
 */
export async function resolveRequestOrganization(
	userId: string,
	slug: string
): Promise<RequestOrganization | null> {
	const found = await POOL.query<OrgRow>(
		`SELECT id, name, slug, suspended_at FROM auth.organization WHERE slug = $1 AND deleted_at IS NULL`,
		[slug]
	);
	const org = found.rows[0];
	if (!org) return null;

	requireRule('organization:enter', { suspended: !!org.suspended_at });

	return withMembership(userId, org);
}

/**
 * `resolveRequestOrganization` by id, for /api/v1 routes that need the
 * org. 404 unless the caller is a member of a live organization,
 * 403 when it is suspended.
 */
export async function requireRequestOrganization(
	userId: string,
	orgId: string
): Promise<RequestOrganization> {
	const found = await POOL.query<OrgRow>(
		`SELECT id, name, slug, suspended_at FROM auth.organization WHERE id = $1 AND deleted_at IS NULL`,
		[orgId]
	);
	const org = found.rows[0];
	if (!org) throw error(404, 'Organization not found');
	requireRule('organization:enter', { suspended: !!org.suspended_at });

	const resolved = await withMembership(userId, org);
	if (!resolved) throw error(404, 'Organization not found');
	return resolved;
}
