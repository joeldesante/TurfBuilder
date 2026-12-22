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
