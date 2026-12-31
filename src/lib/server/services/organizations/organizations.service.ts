import { getSetting } from '$lib/server/services/platform/system-settings.service';
import { requireRule } from '$lib/server/services/access/rules.service';
import { error } from '@sveltejs/kit';
import { getAuth } from '$lib/auth';
import { POOL } from '$lib/server/services/platform/database.service';
import { requireActiveMembership } from '$lib/server/services/access/list-access.service';
import { analytics } from '$lib/server/services/platform/analytics/analytics.service';
import { abacResource } from '$lib/server/services/access/abac.service';
import type { OrganizationSummary } from '$lib/shared/types/organizations.types';
import type { PlatformOrgDetail } from '$lib/shared/types/platform-organizations.types';
import type { Organization, OrganizationInput } from '$lib/server/types/organizations.types';
import type { CreateOrganizationInput } from '$lib/shared/schemas/organizations.schema';
import { logger } from '$lib/server/utils/logger.util';

const UNIQUE_VIOLATION = '23505';

const COLUMNS = 'o.id, o.name, o.slug, o.created_at';

/** The organization itself; its id is the resource id. */
const organizations = abacResource('organization');

/**
 * Whether no organization uses `slug`. Deleted and suspended organizations keep their slug, so
 * those count as taken. Slugs are public in every org URL, so this reveals nothing new.
 *
 * @abac-public reveals only whether a slug is taken, which every org URL shows anyway
 */
export async function isSlugAvailable(slug: string): Promise<boolean> {
	const taken = await POOL.query(`SELECT 1 FROM auth.organization WHERE slug = $1`, [slug]);
	return !taken.rowCount;
}

/**
 * The organizations the caller belongs to, in the order they joined them. Ones
 * deleted from the infra panel stay in the table but are left out.
 *
 * @abac-public only the caller's own memberships
 */
export async function listMyOrganizations(userId: string): Promise<OrganizationSummary[]> {
	const result = await POOL.query<OrganizationSummary>(
		`SELECT o.id, o.name, o.slug FROM auth.member m
		   JOIN auth.organization o ON o.id = m.organization_id
		  WHERE m.user_id = $1 AND o.deleted_at IS NULL
		  ORDER BY m.created_at, o.id`,
		[userId]
	);
	return result.rows;
}

/** Whether people may create organizations themselves (the `organizations.allow_creation` system setting). *
 * @abac-public an instance setting, the same for everyone
 */
export async function isOrgCreationAllowed(): Promise<boolean> {
	return (await getSetting('organizations.allow_creation')) === 'true';
}

/**
 * Creates an organization with the caller as its owner. Goes through
 * better-auth, which also creates the default roles, so it needs the request's
 * headers to identify the session. 403 when creation is disabled in system
 * settings, 409 when the slug is taken.
 *
 * The profile answers (category, description, campaign registration) are saved
 * on the new row afterwards. The candidate answers are kept only for political
 * organizations.
 *
 * @abac-public any signed-in user may create an org unless system settings turn creation off
 */
export async function createOrganization(
	userId: string,
	input: CreateOrganizationInput,
	headers: Headers
): Promise<Organization> {
	requireRule('organization:create', { creation_allowed: await isOrgCreationAllowed() });

	if (!(await isSlugAvailable(input.slug))) {
		throw error(409, 'An organization with that slug already exists');
	}

	const auth = await getAuth();
	const created = await auth.api.createOrganization({
		headers,
		body: { name: input.name, slug: input.slug }
	});

	const isCandidate = input.category === 'political' && input.is_candidate;
	try {
		await POOL.query(
			`UPDATE auth.organization
			 SET category = $2, description = $3, is_candidate = $4, campaign_registration = $5
			 WHERE id = $1`,
			[
				created.id,
				input.category,
				input.description,
				isCandidate,
				isCandidate ? input.campaign_registration || null : null
			]
		);
	} catch (err) {
		// The organization exists and works without its profile, and retrying would hit the
		// taken slug, so the request still succeeds.
		logger.error(
			{ err, organizationId: created.id },
			'Saving the new organization profile failed; the organization was created without it'
		);
	}

	analytics.capture(userId, 'organization_created', {
		organization_id: created.id,
		category: input.category
	});

	return {
		id: created.id,
		name: created.name,
		slug: created.slug,
		created_at: String(created.createdAt)
	};
}

/**
 * One organization. 404 unless the caller is a member.
 *
 * @abac-public every member reads their own org's name and slug; membership is the check
 */
export async function getOrganization(
	userId: string,
	orgId: string
): Promise<Organization & { platform?: PlatformOrgDetail }> {
	await requireActiveMembership(userId, orgId);

	const result = await POOL.query<Organization>(
		`SELECT ${COLUMNS} FROM auth.organization o WHERE o.id = $1`,
		[orgId]
	);
	if (result.rowCount === 0) throw error(404, 'Organization not found');
	return result.rows[0];
}

/** Replaces an organization's name and slug. 403 without `organization:update`, 409 when the slug is taken. */
export async function replaceOrganization(
	userId: string,
	orgId: string,
	input: OrganizationInput
): Promise<Organization> {
	return updateOrganization(userId, orgId, input);
}

/** Updates the given fields of an organization and leaves the rest as they are. 403 without `organization:update`, 409 when the slug is taken. */
export async function updateOrganization(
	userId: string,
	orgId: string,
	input: Partial<OrganizationInput>
): Promise<Organization> {
	await requireActiveMembership(userId, orgId);
	await organizations.require(userId, orgId, orgId, 'update');

	try {
		const result = await POOL.query<Organization>(
			`UPDATE auth.organization o
			 SET name = COALESCE($2, o.name), slug = COALESCE($3, o.slug)
			 WHERE o.id = $1
			 RETURNING ${COLUMNS}`,
			[orgId, input.name ?? null, input.slug ?? null]
		);
		if (result.rowCount === 0) throw error(404, 'Organization not found');
		return result.rows[0];
	} catch (e) {
		if ((e as { code?: string })?.code === UNIQUE_VIOLATION) {
			throw error(409, 'An organization with that slug already exists');
		}
		throw e;
	}
}
