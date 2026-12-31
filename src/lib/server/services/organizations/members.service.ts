import { error } from '@sveltejs/kit';
import { requireRule } from '$lib/server/services/access/rules.service';
import type { PoolClient } from 'pg';
import { withOrgTransaction } from '$lib/server/services/platform/database.service';
import {
	requireMemberOrg,
	requireActiveMembership
} from '$lib/server/services/access/list-access.service';
import { recordEvent } from '$lib/server/services/platform/activity.service';
import { clampPage, pageOffset, PAGE_SIZE } from '$lib/shared/utils/pagination.util';
import type { Page } from '$lib/shared/utils/pagination.util';
import { abacResource } from '$lib/server/services/access/abac.service';
import type { MemberDetails, MemberRow } from '$lib/server/types/members.types';
import type { MemberSort } from '$lib/shared/types/member-sort.types';

const members = abacResource('member');
const roles = abacResource('role');
const turfs = abacResource('turf');

/** Each ends in the user id, so pages cannot repeat or skip a row. */
const ORDER_BY: Record<MemberSort, string> = {
	name: 'lower(u.name), u.id',
	newest: 'm.created_at DESC, u.id',
	oldest: 'm.created_at, u.id'
};

const ROLE_NAMES = `ARRAY(
	SELECT r.name FROM public.abac_role_member rm
	  JOIN public.abac_role r ON r.id = rm.role_id AND r.organization_id = rm.organization_id
	 WHERE rm.organization_id = m.organization_id AND rm.user_id = m.user_id
	   AND r.system_key IS DISTINCT FROM 'everyone'
	 ORDER BY r.weight, r.name)`;

/** One page of the org's members, by name unless `sort` says otherwise. For callers that already hold an org transaction. */
export async function queryMembersPage(
	client: PoolClient,
	orgId: string,
	requested: number,
	q?: string,
	{
		sort = 'name',
		withRoles = false,
		roleId,
		notRoleId
	}: { sort?: MemberSort; withRoles?: boolean; roleId?: string; notRoleId?: string } = {}
): Promise<Page<MemberRow>> {
	// An optional search by name or email, with LIKE's own wildcards escaped.
	const pattern = q?.trim()
		? `%${q
				.trim()
				.toLowerCase()
				.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
		: null;
	// Narrowed to one role's members, or to everyone else, which takes a third parameter.
	const role = roleId ?? notRoleId;
	const filters = role ? [orgId, pattern, role] : [orgId, pattern];
	const held = role
		? ` AND ${roleId ? '' : 'NOT '}EXISTS (
			SELECT 1 FROM public.abac_role_member held
			 WHERE held.organization_id = m.organization_id AND held.user_id = m.user_id
			   AND held.role_id = $3)`
		: '';
	const search = `($2::text IS NULL OR lower(u.name) LIKE $2 OR lower(u.email) LIKE $2)${held}`;

	const countResult = await client.query<{ count: string }>(
		`SELECT COUNT(*)::text AS count FROM auth.member m JOIN auth."user" u ON u.id = m.user_id
		 WHERE m.organization_id = $1 AND ${search}`,
		filters
	);
	const totalCount = parseInt(countResult.rows[0].count, 10);
	const page = clampPage(requested, totalCount);

	const rows = await client.query<MemberRow>(
		`SELECT u.id, u.name, u.email,
		        m.id AS member_id, m.role AS member_role, m.created_at AS joined_at,
		        u.created_at AS account_created_at,
		        ${withRoles ? ROLE_NAMES : 'NULL::text[]'} AS roles,
		        (SELECT to_char(max(d.day), 'YYYY-MM-DD') FROM user_activity_day d
		         WHERE d.user_id = m.user_id AND d.org_key = m.organization_id::text) AS last_active_day
		   FROM auth.member m
		   JOIN auth."user" u ON u.id = m.user_id
		  WHERE m.organization_id = $1 AND ${search}
		  ORDER BY ${ORDER_BY[sort]}
		  LIMIT $${filters.length + 1} OFFSET $${filters.length + 2}`,
		[...filters, PAGE_SIZE, pageOffset(page)]
	);

	return { items: rows.rows, totalCount, page, pageSize: PAGE_SIZE };
}

/**
 * One page of the org's members. 404 unless the caller is a member.
 */
export async function listMembers(
	userId: string,
	orgId: string,
	requested: number,
	q?: string,
	sort?: MemberSort
): Promise<Page<MemberRow>> {
	await requireActiveMembership(userId, orgId);
	await members.require(userId, orgId, null, 'read');
	const withRoles = await roles.can(userId, orgId, null, 'read');

	return withOrgTransaction(orgId, (client) =>
		queryMembersPage(client, orgId, requested, q, { sort, withRoles })
	);
}

/** One member of the org. 404 for anyone who may not view them, or who is not in this org. */
export async function getMember(
	userId: string,
	orgId: string,
	memberId: string
): Promise<MemberDetails> {
	await requireActiveMembership(userId, orgId);
	await members.require(userId, orgId, memberId, 'read');

	const [seesRoles, seesTurfs] = await Promise.all([
		roles.can(userId, orgId, null, 'read'),
		turfs.can(userId, orgId, null, 'read')
	]);

	const found = await withOrgTransaction(orgId, async (client) => {
		const result = await client.query<
			Omit<MemberDetails, 'removable' | 'roles' | 'activity' | 'canvassing'> & {
				user_id: string;
			}
		>(
			`SELECT m.id AS member_id, u.id AS user_id, u.name,
			        COALESCE(u.display_username, u.username) AS username, u.email,
			        u.email_verified, u.image,
			        COALESCE(u.two_factor_enabled, false) AS two_factor_enabled,
			        m.created_at AS joined_at, u.created_at AS account_created_at
			   FROM auth.member m
			   JOIN auth."user" u ON u.id = m.user_id
			  WHERE m.id = $1 AND m.organization_id = $2`,
			[memberId, orgId]
		);
		const person = result.rows[0];
		if (!person) return null;
		const values = [orgId, person.user_id];

		const assigned = seesRoles
			? await client.query<{ name: string }>(
					`SELECT r.name FROM public.abac_role_member rm
					   JOIN public.abac_role r ON r.id = rm.role_id AND r.organization_id = rm.organization_id
					  WHERE rm.organization_id = $1 AND rm.user_id = $2
					    AND r.system_key IS DISTINCT FROM 'everyone'
					  ORDER BY r.weight, r.name`,
					values
				)
			: null;

		// A day with a mark and no recorded events still counts once.
		const activity = await client.query<{ day: string; count: number }>(
			`SELECT to_char(day, 'YYYY-MM-DD') AS day, GREATEST(SUM(n), 1)::int AS count
			   FROM (
			     SELECT day, 0 AS n FROM user_activity_day WHERE org_key = $1::text AND user_id = $2
			     UNION ALL
			     SELECT (occurred_at AT TIME ZONE 'UTC')::date, 1 FROM activity_event
			      WHERE org_id = $1::uuid AND user_id = $2
			   ) marks
			  WHERE day > (now() AT TIME ZONE 'UTC')::date - 371
			  GROUP BY day ORDER BY day`,
			values
		);

		const totals = await client.query<Omit<MemberDetails['canvassing'], 'turfs'>>(
			`SELECT
			   (SELECT COUNT(*) FROM universe.turf_location_attempt
			     WHERE org_id = $1 AND user_id = $2)::int AS "doorAttempts",
			   (SELECT COUNT(*) FROM universe.turf_location_attempt
			     WHERE org_id = $1 AND user_id = $2 AND contact_made)::int AS "contactsMade",
			   (SELECT COUNT(*) FROM universe.location_suggestion
			     WHERE org_id = $1 AND user_id = $2)::int AS "locationSuggestions",
			   (SELECT COUNT(*) FROM universe.location_edit_suggestion
			     WHERE org_id = $1 AND user_id = $2)::int AS "editSuggestions"`,
			values
		);

		const joined = seesTurfs
			? await client.query<{ id: string; code: string; joined_at: Date; bucket_id: string }>(
					`SELECT t.id, t.code, tu.created_at AS joined_at, l.bucket AS bucket_id
					   FROM universe.turf_user tu
					   JOIN universe.turf t ON t.id = tu.turf_id AND t.org_id = tu.org_id
					   JOIN universe.list l ON l.id = t.list_id AND l.org_id = t.org_id
					  WHERE tu.org_id = $1 AND tu.user_id = $2
					  ORDER BY tu.created_at DESC LIMIT 100`,
					values
				)
			: null;

		return {
			person,
			roles: assigned?.rows.map((r) => r.name) ?? null,
			activity: activity.rows,
			canvassing: {
				...totals.rows[0],
				turfs: (joined?.rows ?? null) as
					| { id: string; code: string; joined_at: Date; bucket_id: string }[]
					| null
			}
		};
	});
	if (!found) throw error(404, 'Member not found');

	// A bucket may hide its turfs from someone who sees turfs elsewhere.
	const joined = found.canvassing.turfs;
	let shown: MemberDetails['canvassing']['turfs'] = null;
	if (joined) {
		const may = await Promise.all(
			joined.map(({ bucket_id }) => turfs.can(userId, orgId, null, 'read', { bucket_id }))
		);
		shown = joined
			.filter((_, i) => may[i])
			.map(({ id, code, joined_at }) => ({ id, code, joined_at }));
	}

	const { user_id, ...person } = found.person;
	// Nobody removes themselves, whatever they are granted.
	const removable = user_id !== userId && (await members.can(userId, orgId, memberId, 'delete'));
	return {
		...person,
		roles: found.roles,
		activity: found.activity,
		canvassing: { ...found.canvassing, turfs: shown },
		removable
	};
}

/**
 * Removes someone from their organization. They cannot remove themselves.
 * 409 when the member is its only owner.
 */
export async function removeMember(userId: string, memberId: string): Promise<void> {
	const { orgId, memberUserId, memberRole } = await requireMemberOrg(userId, memberId);
	await members.require(userId, orgId, memberId, 'delete');
	requireRule('membership:remove_self', { self: memberUserId === userId });

	await withOrgTransaction(orgId, async (client) => {
		if (
			memberRole
				.split(',')
				.map((r) => r.trim())
				.includes('owner')
		) {
			// Locked so two removals of the last two owners take turns.
			const owners = await client.query(
				`SELECT id FROM auth.member
				 WHERE organization_id = $1 AND 'owner' = ANY(string_to_array(replace(role, ' ', ''), ','))
				 FOR UPDATE`,
				[orgId]
			);
			requireRule('ownership:give_up', { sole_owner: (owners.rowCount ?? 0) <= 1 });
		}

		await client.query(`DELETE FROM auth.member WHERE id = $1 AND organization_id = $2`, [
			memberId,
			orgId
		]);
	});

	await recordEvent('member.left', {
		userId: memberUserId,
		orgId,
		metadata: { removedBy: userId }
	});
}
