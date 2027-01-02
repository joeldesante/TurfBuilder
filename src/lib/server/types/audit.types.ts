import type { AuditEntry } from '$lib/shared/types/audit.types';

export interface AuditRow {
	id: string;
	actor_id: string | null;
	actor_name: string | null;
	actor_email: string | null;
	action: string;
	target_type: AuditEntry['targetType'];
	target_id: string | null;
	metadata: Record<string, unknown>;
	ip: string | null;
	user_agent: string | null;
	created_at: Date;
}
