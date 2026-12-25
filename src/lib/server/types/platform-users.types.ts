export interface UserRowRecord {
	id: string;
	name: string;
	email: string;
	username: string;
	image: string | null;
	email_verified: boolean;
	two_factor_enabled: boolean;
	suspended: boolean;
	created_at: Date;
	last_active_day: string | Date | null;
	org_count: string;
}
