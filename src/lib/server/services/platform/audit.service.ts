import { getRequestEvent } from '$app/server';
import type { PoolClient } from 'pg';
import { POOL } from '$lib/server/services/platform/database.service';
import { clampPage, pageOffset, PAGE_SIZE, type Page } from '$lib/shared/utils/pagination.util';
import type { AuditEntry, AuditFilters, AuditTarget } from '$lib/shared/types/audit.types';
import type { AuditRow } from '$lib/server/types/audit.types';
import { abacSystemResource } from '$lib/server/services/access/abac.service';

const auditLog = abacSystemResource('audit_log');

/** The caller's IP and user agent, when called while handling a request. */
function requestMeta(): { ip: string | null; userAgent: string | null } {
	try {
		const event = getRequestEvent();
		let ip: string | null = null;
		try {
			ip = event.getClientAddress();
		} catch {
			ip = null;
		}
		return { ip, userAgent: event.request.headers.get('user-agent') };
	} catch {
		return { ip: null, userAgent: null };
	}
}

/**
 * Records a change an infra admin made. Pass the transaction client the
 * change was made on, so the change and its record commit together or not at
 * all. Changes with effects outside the database (sending an email, starting a
 * better-auth session) cannot share a transaction; those are recorded once the
 * effect has happened, and a failure to record surfaces as an error.
 *
 * @abac-public writes a record of a change its caller already checked
 */
export async function audit(
	actorId: string,
	action: string,
	target: AuditTarget,
	metadata: Record<string, unknown> = {},
	db: PoolClient | typeof POOL = POOL
): Promise<void> {
	const { ip, userAgent } = requestMeta();
	await db.query(
		`INSERT INTO infra_audit_log (actor_id, action, target_type, target_id, metadata, ip, user_agent)
		 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		[actorId, action, target.type, target.id ?? null, JSON.stringify(metadata), ip, userAgent]
	);
}

function whereClause(filters: AuditFilters) {
	const clauses: string[] = [];
	const params: unknown[] = [];
	const add = (sql: string, value: unknown) => {
		params.push(value);
		clauses.push(sql.replace('?', `$${params.length}`));
	};

	if (filters.actorId) add('l.actor_id = ?', filters.actorId);
	if (filters.action) add('l.action = ?', filters.action);
	if (filters.targetType) add('l.target_type = ?', filters.targetType);
	if (filters.targetId) add('l.target_id = ?', filters.targetId);
	if (filters.from) add('l.created_at >= ?::date', filters.from);
	if (filters.to) add(`l.created_at < ?::date + interval '1 day'`, filters.to);

	return { sql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', params };
}

function toEntry(row: AuditRow): AuditEntry {
	return {
		id: String(row.id),
		actorId: row.actor_id,
		actorName: row.actor_name,
		actorEmail: row.actor_email,
		action: row.action,
		targetType: row.target_type,
		targetId: row.target_id,
		metadata: row.metadata ?? {},
		ip: row.ip,
		userAgent: row.user_agent,
		createdAt: row.created_at.toISOString()
	};
}

/**
 * One page of the audit log, newest first. No access check; callers have made one.
 *
 * @abac-public internal: the calling service checked access
 */
export async function queryAuditPage(
	filters: AuditFilters,
	requested: number,
	pageSize = PAGE_SIZE
): Promise<Page<AuditEntry>> {
	const where = whereClause(filters);

	const count = await POOL.query<{ count: string }>(
		`SELECT COUNT(*) AS count FROM infra_audit_log l ${where.sql}`,
		where.params
	);
	const totalCount = Number(count.rows[0]?.count ?? 0);
	const page = clampPage(requested, totalCount, pageSize);

	const result = await POOL.query<AuditRow>(
		`SELECT l.id, l.actor_id, u.name AS actor_name, u.email AS actor_email, l.action,
		        l.target_type, l.target_id, l.metadata, l.ip, l.user_agent, l.created_at
		 FROM infra_audit_log l
		 LEFT JOIN auth.user u ON u.id = l.actor_id
		 ${where.sql}
		 ORDER BY l.created_at DESC, l.id DESC
		 LIMIT $${where.params.length + 1} OFFSET $${where.params.length + 2}`,
		[...where.params, pageSize, pageOffset(page, pageSize)]
	);

	return { items: result.rows.map(toEntry), totalCount, page, pageSize };
}

/** The audit log, for the audit page. 403 without a system grant. */
export async function listAuditEvents(
	userId: string,
	filters: AuditFilters,
	page: number
): Promise<Page<AuditEntry>> {
	await auditLog.require(userId, 'read');
	return queryAuditPage(filters, page);
}

/** Changes made to one user or org, for its detail page. 403 without a system grant. */
export async function listAuditEventsFor(
	userId: string,
	target: Required<AuditTarget>,
	page: number
): Promise<Page<AuditEntry>> {
	await auditLog.require(userId, 'read');
	return queryAuditPage({ targetType: target.type, targetId: target.id ?? undefined }, page, 25);
}
