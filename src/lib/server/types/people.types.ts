export interface OrgPersonRow {
	id: string;
	first_name: string | null;
	last_name: string | null;
	email: string | null;
	phone: string | null;
	dob: string | null;
}

/** A person's current version, as their profile page shows it. */
export interface PersonProfileRow {
	id: string;
	first_name: string | null;
	middle_name: string | null;
	last_name: string | null;
	suffix: string | null;
	preferred_name: string | null;
	dob: string | null;
	phone: string | null;
	email: string | null;
	gender: string | null;
}

export interface ImportResult {
	imported: number;
	skipped: number;
	/** The rows left out and why, numbered from 1 after the header. */
	errors: { row: number; reason: string }[];
}
