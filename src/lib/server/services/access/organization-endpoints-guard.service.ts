import { isHttpError } from '@sveltejs/kit';
import { APIError } from 'better-auth/api';
import { POOL } from '$lib/server/services/platform/database.service';
import { abacResource } from '$lib/server/services/access/abac.service';
import { getSetting } from '$lib/server/services/platform/system-settings.service';
import { requireRule } from '$lib/server/services/access/rules.service';
import type { RequestShape } from '$lib/server/types/organization-status-guard.types';

const organizations = abacResource('organization');
const members = abacResource('member');
const invites = abacResource('invite_link');

/** A refusal's status as better-auth names it; any other is FORBIDDEN. */
const STATUS = { 400: 'BAD_REQUEST', 404: 'NOT_FOUND', 409: 'CONFLICT' } as const;

/** The check each endpoint takes in one organization. Those not here need none beyond being open. */
const CHECKS: Record<string, (userId: string, orgId: string) => Promise<void>> = {
	'/organization/update': (userId, orgId) => organizations.require(userId, orgId, orgId, 'update'),
	'/organization/invite-member': (userId, orgId) => invites.require(userId, orgId, null, 'create'),
	'/organization/cancel-invitation': (userId, orgId) =>
		invites.require(userId, orgId, null, 'delete'),
	'/organization/list-invitations': (userId, orgId) => invites.require(userId, orgId, null, 'read'),
	'/organization/list-members': (userId, orgId) => members.require(userId, orgId, null, 'read'),
	'/organization/get-full-organization': (userId, orgId) =>
		members.require(userId, orgId, null, 'read')
};

/**
 * Every organization the request names, by id, slug or invitation, in the query
 * and in the body; the session's active one when it names none. All of them are
 * checked, since which one better-auth acts on differs by endpoint.
 */
async function namedOrganizations(
	request: RequestShape,
	activeOrganizationId: string | null
): Promise<string[]> {
	const found = new Set<string>();
	for (const input of [request.query ?? {}, request.body ?? {}]) {
		const { organizationId, organizationSlug, invitationId } = input;
		if (typeof organizationId === 'string' && organizationId) found.add(organizationId);
		if (typeof organizationSlug === 'string' && organizationSlug) {
			const result = await POOL.query<{ id: string }>(
				`SELECT id FROM auth.organization WHERE slug = $1`,
				[organizationSlug]
			);
			if (result.rows[0]) found.add(result.rows[0].id);
		}
		if (typeof invitationId === 'string' && invitationId) {
			const result = await POOL.query<{ id: string }>(
				`SELECT organization_id AS id FROM auth.invitation WHERE id::text = $1`,
				[invitationId]
			);
			if (result.rows[0]) found.add(result.rows[0].id);
		}
	}
	if (!found.size && activeOrganizationId) found.add(activeOrganizationId);
	return [...found];
}

/** Removing someone takes what removing them in the app takes. */
async function checkRemoval(userId: string, orgId: string, memberIdOrEmail: unknown) {
	const result = await POOL.query<{ id: string; user_id: string }>(
		`SELECT m.id, m.user_id FROM auth.member m
		   JOIN auth."user" u ON u.id = m.user_id
		  WHERE m.organization_id = $1 AND (m.id::text = $2 OR lower(u.email) = lower($2))`,
		[orgId, String(memberIdOrEmail ?? '')]
	);
	const member = result.rows[0];
	// Nobody to remove; better-auth says so.
	if (!member) return;
	await members.require(userId, orgId, member.id, 'delete');
	requireRule('membership:remove_self', { self: member.user_id === userId });
}

/**
 * Holds better-auth's organization endpoints to the app's policies, on top of
 * better-auth's own role check. policies.toml lists which endpoints are open at
 * all, so one a better-auth upgrade adds stays closed until it is listed.
 */
export async function requireOrganizationEndpoint(
	request: RequestShape,
	userId: string | null,
	activeOrganizationId: string | null
): Promise<void> {
	try {
		requireRule('auth_endpoint:use', { path: request.path });
		if (request.path === '/organization/leave') {
			requireRule('membership:remove_self', { self: true });
		}
		if (request.path === '/organization/create') {
			const allowed = (await getSetting('organizations.allow_creation')) === 'true';
			requireRule('organization:create', { creation_allowed: allowed });
		}
		// Signed out, better-auth refuses the request itself.
		if (!userId) return;

		const removal = request.path === '/organization/remove-member';
		const check = CHECKS[request.path];
		if (!removal && !check) return;

		for (const orgId of await namedOrganizations(request, activeOrganizationId)) {
			if (removal) await checkRemoval(userId, orgId, request.body?.memberIdOrEmail);
			else await check(userId, orgId);
		}
	} catch (e) {
		if (!isHttpError(e)) throw e;
		const status = STATUS[e.status as keyof typeof STATUS] ?? 'FORBIDDEN';
		throw new APIError(status, { message: e.body.message });
	}
}
