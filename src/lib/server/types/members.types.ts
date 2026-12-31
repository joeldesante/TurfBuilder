/** One member as their own page shows them. */
export interface MemberDetails {
	member_id: string;
	name: string;
	/** Null for accounts made without one. */
	username: string | null;
	email: string;
	email_verified: boolean;
	image: string | null;
	two_factor_enabled: boolean;
	joined_at: Date;
	account_created_at: Date;
	/** Names of their assigned roles; null when the caller may not view roles. */
	roles: string[] | null;
	/** Days with activity in this org over the last year. */
	activity: { day: string; count: number }[];
	canvassing: {
		doorAttempts: number;
		contactsMade: number;
		locationSuggestions: number;
		editSuggestions: number;
		/** Null when the caller may not view turfs: a turf's code lets people join it. */
		turfs: { id: string; code: string; joined_at: Date }[] | null;
	};
	/** Whether the caller may remove them. */
	removable: boolean;
}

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
	/** When their account was made. */
	account_created_at: Date;
	/** Names of their assigned roles, highest first; null when not asked for. */
	roles: string[] | null;
}
