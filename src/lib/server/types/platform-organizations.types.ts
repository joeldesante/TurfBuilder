export interface OrgRowRecord {
	id: string;
	name: string;
	slug: string;
	created_at: Date;
	suspended_at: Date | null;
	deleted_at: Date | null;
	member_count: string;
	pending_invitations: string;
	owner: { id: string; name: string } | null;
	last_active_day: string | Date | null;
	events_30d: string;
}
