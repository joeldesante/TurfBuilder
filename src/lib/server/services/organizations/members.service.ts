import { error } from '@sveltejs/kit';
import type { PoolClient } from 'pg';
import { withOrgTransaction } from '$lib/server/services/platform/database.service';
import { requireMemberOrg, requireActiveMembership } from '$lib/server/services/access/list-access.service';
import { recordEvent } from '$lib/server/services/platform/activity.service';
import { clampPage, pageOffset, PAGE_SIZE } from '$lib/shared/utils/pagination.util';
import type { Page } from '$lib/shared/utils/pagination.util';

export interface MemberRow {
	/** The user's id. */
	id: string;
	name: string;
	email: string;
	member_id: string;
	/** better-auth's member role: owner, admin, or member. */
	member_role: string;
	joined_at: Date;
	/** The last day the member used this org (YYYY-MM-DD), or null. */
	last_active_day: string | null;
}

/** One page of the org's members by name. For callers that already hold an org transaction. */
export async function queryMembersPage(
	client: PoolClient,
	orgId: string,
	requested: number,
	q?: string
): Promise<Page<MemberRow>> {
	// An optional search by name or email, with LIKE's own wildcards escaped.
	const pattern = q?.trim()
		? `%${q
				.trim()
				.toLowerCase()
				.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
		: null;
	const search = `($2::text IS NULL OR lower(u.name) LIKE $2 OR lower(u.email) LIKE $2)`;

	const countResult = await client.query<{ count: string }>(
		`SELECT COUNT(*)::text AS count FROM auth.member m JOIN auth."user" u ON u.id = m.user_id
		 WHERE m.organization_id = $1 AND ${search}`,
		[orgId, pattern]
	);
	const totalCount = parseInt(countResult.rows[0].count, 10);
	const page = clampPage(requested, totalCount);

	const rows = await client.query<MemberRow>(
		`SELECT u.id, u.name, u.email,
		        m.id AS member_id, m.role AS member_role, m.created_at AS joined_at,
		        (SELECT to_char(max(d.day), 'YYYY-MM-DD') FROM user_activity_day d
		         WHERE d.user_id = m.user_id AND d.org_key = m.organization_id::text) AS last_active_day
		   FROM auth.member m
		   JOIN auth."user" u ON u.id = m.user_id
		  WHERE m.organization_id = $1 AND ${search}
		  ORDER BY lower(u.name), u.id
		  LIMIT $3 OFFSET $4`,
		[orgId, pattern, PAGE_SIZE, pageOffset(page)]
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
	q?: string
): Promise<Page<MemberRow>> {
	await requireActiveMembership(userId, orgId);

	return withOrgTransaction(orgId, (client) => queryMembersPage(client, orgId, requested, q));
}

/**
 * Removes someone from their organization. They cannot remove themselves.
 * 409 when the member is its only owner.
 */
export async function removeMember(userId: string, memberId: string): Promise<void> {
	const { orgId, memberUserId, memberRole } = await requireMemberOrg(userId, memberId);
	if (memberUserId === userId) {
		throw error(400, 'You cannot remove yourself from the organization.');
	}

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
			if ((owners.rowCount ?? 0) <= 1) {
				throw error(409, 'This is the only owner. Transfer ownership to someone else first.');
			}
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
